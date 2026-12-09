//! Lyrics lookup, fastest first:
//! cache (memory, then disk) -> LRCLIB /api/get (exact, with and without album)
//! -> LRCLIB /api/search + NetEase Cloud Music + lyrics.ovh, all at once.
//! Synced lyrics win over plain. The whole lookup gives up after about 4 seconds.
//! Results (including "none", for 7 days) are cached on disk so repeat plays are instant.

use crate::types::{now_ms, LyricsResult, SyncedLine};
use futures_util::stream::{FuturesUnordered, StreamExt};
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::future::Future;
use std::path::PathBuf;
use std::pin::Pin;
use std::sync::OnceLock;
use std::time::Duration;
use tokio::time::Instant;

const UA: &str = "Lyricverse (https://github.com/F0rger123/lyricverse)";
/// Whole lookup budget. After this, whatever was found (or "none") is returned.
const BUDGET: Duration = Duration::from_millis(4000);
/// Phase 1 (exact LRCLIB lookups) gets at most this long before the wide search starts anyway.
const EXACT_BUDGET: Duration = Duration::from_millis(1600);
const NONE_TTL_MS: i64 = 7 * 24 * 3600 * 1000;
/// Synced lyrics whose reported song length differs from the playing track by more than this
/// are for another version (radio edit, extended mix, live...) and would be out of time.
/// They are dropped (plain text is kept) and the lookup goes on to the next source.
const MAX_SYNC_DURATION_DIFF_S: f64 = 4.0;

static CLIENT: Lazy<reqwest::Client> = Lazy::new(|| {
    reqwest::Client::builder()
        .user_agent(UA)
        .timeout(Duration::from_secs(4))
        .connect_timeout(Duration::from_secs(3))
        .build()
        .expect("http client")
});
static CACHE: Lazy<Mutex<HashMap<String, LyricsResult>>> = Lazy::new(|| Mutex::new(HashMap::new()));
static CACHE_DIR: OnceLock<PathBuf> = OnceLock::new();

/// Where the disk cache lives (the app cache dir). Call once at startup; without it only memory is used.
pub fn set_cache_dir(dir: PathBuf) {
    let dir = dir.join("lyrics");
    let _ = std::fs::create_dir_all(&dir);
    let _ = CACHE_DIR.set(dir);
}

#[derive(Deserialize, Debug, Clone)]
#[serde(rename_all = "camelCase")]
struct Lrclib {
    #[serde(default)]
    duration: Option<f64>,
    #[serde(default)]
    instrumental: bool,
    #[serde(default)]
    plain_lyrics: Option<String>,
    #[serde(default)]
    synced_lyrics: Option<String>,
}

/// Parse LRC text: "[mm:ss.xx] text", several timestamps per line allowed.
/// Lines without a time tag (and metadata tags like [ar:...]) are skipped.
/// Timed lines with empty text are kept with text "" (they mark instrumental gaps).
pub fn parse_lrc(lrc: &str) -> Vec<SyncedLine> {
    static TAG: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]").unwrap());
    let mut out = Vec::new();
    for raw in lrc.lines() {
        let mut rest = raw.trim();
        let mut times = Vec::new();
        while let Some(c) = TAG.captures(rest) {
            let m: i64 = c[1].parse().unwrap_or(0);
            let s: i64 = c[2].parse().unwrap_or(0);
            let frac = c.get(3).map(|f| {
                let t = f.as_str();
                let v: i64 = t.parse().unwrap_or(0);
                match t.len() {
                    1 => v * 100,
                    2 => v * 10,
                    _ => v,
                }
            });
            times.push(m * 60_000 + s * 1000 + frac.unwrap_or(0));
            rest = rest[c.get(0).unwrap().end()..].trim_start();
        }
        if times.is_empty() {
            continue;
        }
        // strip enhanced-LRC word tags like <00:12.34>
        static WORD: Lazy<Regex> = Lazy::new(|| Regex::new(r"<\d+:\d+(?:[.:]\d+)?>").unwrap());
        let text = WORD.replace_all(rest, "").trim().to_string();
        for t in times {
            out.push(SyncedLine { time_ms: t, text: text.clone() });
        }
    }
    out.sort_by_key(|l| l.time_ms);
    out
}

pub fn clean_title(t: &str) -> String {
    static RES: Lazy<Vec<Regex>> = Lazy::new(|| {
        [
            r"(?i)\s*[\(\[]\s*(feat\.?|ft\.?|featuring|with)\s[^\)\]]*[\)\]]",
            r"(?i)\s*[\(\[][^\)\]]*(official|video|audio|lyric|lyrics|visuali[sz]er|remaster|hd|hq|4k|m/v|mv|explicit|clean)[^\)\]]*[\)\]]",
            r"(?i)\s+-\s+(\d{4}\s+)?(digital(ly)?\s+)?remaster(ed)?(\s+\d{4})?(\s+version)?\s*$",
            r"(?i)\s+-\s+(single|album|radio)\s+(version|edit)\s*$",
            r"(?i)\s+(feat\.?|ft\.?|featuring)\s.*$",
            r"(?i)\s*\|.*$",
            r#"^["“']|["”']$"#,
        ]
        .iter()
        .map(|r| Regex::new(r).unwrap())
        .collect()
    });
    let mut s = t.to_string();
    for r in RES.iter() {
        s = r.replace_all(&s, "").to_string();
    }
    s.trim().to_string()
}

pub fn clean_artist(a: &str) -> String {
    static RES: Lazy<Vec<Regex>> = Lazy::new(|| {
        [r"(?i)\s+-\s+topic\s*$", r"(?i)vevo\s*$", r"(?i)\s*official\s*$"].iter().map(|r| Regex::new(r).unwrap()).collect()
    });
    let mut s = a.to_string();
    for r in RES.iter() {
        s = r.replace_all(&s, "").to_string();
    }
    s.trim().to_string()
}

fn primary_artist(a: &str) -> String {
    static SPLIT: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)\s*(,|&|;| x | feat\.? | ft\.? | featuring | and )\s*").unwrap());
    SPLIT.split(a).next().unwrap_or(a).trim().to_string()
}

/// (title, artist) pairs to try, best guess first.
pub fn candidates(title: &str, artist: &str) -> Vec<(String, String)> {
    let mut out: Vec<(String, String)> = Vec::new();
    let ca = clean_artist(artist);
    // YouTube style "Artist - Title"
    if let Some((a, t)) = title.split_once(" - ") {
        let (a, t) = (a.trim(), t.trim());
        if !a.is_empty() && !t.is_empty() {
            out.push((clean_title(t), clean_artist(a)));
        }
    }
    out.push((clean_title(title), ca.clone()));
    let pa = primary_artist(&ca);
    if pa != ca {
        out.push((clean_title(title), pa));
    }
    let mut seen = std::collections::HashSet::new();
    out.retain(|(t, a)| !t.is_empty() && seen.insert(format!("{}|{}", t.to_lowercase(), a.to_lowercase())));
    out
}

// ----------------------------------------------------------------------------- result helpers

fn mk(synced: Option<Vec<SyncedLine>>, plain: Option<String>, instrumental: bool, source: &str) -> LyricsResult {
    let kind = if instrumental {
        "instrumental"
    } else if synced.is_some() {
        "synced"
    } else if plain.is_some() {
        "plain"
    } else {
        "none"
    };
    LyricsResult { synced, plain, instrumental, source: source.into(), kind: kind.into(), cached: false }
}

pub fn none_result() -> LyricsResult {
    mk(None, None, false, "none")
}

/// True when the result's length (seconds) is known, the track's is known, and they differ too much.
fn duration_mismatch(result_secs: Option<f64>, track_secs: i64) -> bool {
    match result_secs {
        Some(d) if d > 0.0 && track_secs > 0 => (d - track_secs as f64).abs() > MAX_SYNC_DURATION_DIFF_S,
        _ => false,
    }
}

/// `secs`: length of the playing track (0 = unknown). Synced lyrics for a different length are dropped.
fn from_lrclib(r: &Lrclib, source: &str, secs: i64) -> Option<LyricsResult> {
    if r.instrumental {
        return Some(mk(None, None, true, source));
    }
    let timing_ok = !duration_mismatch(r.duration, secs);
    if !timing_ok {
        log::info!("lyrics: {source} synced lyrics are for a {:?} s version, track is {secs} s; not using their timing", r.duration);
    }
    let synced = r
        .synced_lyrics
        .as_deref()
        .filter(|_| timing_ok)
        .map(parse_lrc)
        .filter(|v| v.iter().any(|l| !l.text.is_empty()));
    let plain = r.plain_lyrics.clone().filter(|p| !p.trim().is_empty());
    if synced.is_none() && plain.is_none() {
        return None;
    }
    Some(mk(synced, plain, false, source))
}

fn is_final(r: &LyricsResult) -> bool {
    r.synced.is_some() || r.instrumental
}

// ----------------------------------------------------------------------------- LRCLIB

async fn lrclib_get(title: &str, artist: &str, album: &str, secs: i64) -> Result<Option<LyricsResult>, String> {
    let mut q: Vec<(&str, String)> = vec![("track_name", title.into()), ("artist_name", artist.into())];
    if !album.is_empty() {
        q.push(("album_name", album.into()));
    }
    if secs > 0 {
        q.push(("duration", secs.to_string()));
    }
    let resp = CLIENT.get("https://lrclib.net/api/get").query(&q).send().await.map_err(|e| e.to_string())?;
    if resp.status().as_u16() == 404 {
        return Ok(None);
    }
    if !resp.status().is_success() {
        return Err(format!("lrclib get {}", resp.status()));
    }
    let r: Lrclib = resp.json().await.map_err(|e| e.to_string())?;
    Ok(from_lrclib(&r, "lrclib", secs))
}

/// LRCLIB search with the cleaned title. Picks the best duration match within +-3 s
/// (any duration when we don't know the song length), preferring synced lyrics.
async fn lrclib_search(title: &str, artist: &str, secs: i64) -> Result<Option<LyricsResult>, String> {
    let resp = CLIENT
        .get("https://lrclib.net/api/search")
        .query(&[("track_name", title), ("artist_name", artist)])
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("lrclib search {}", resp.status()));
    }
    let list: Vec<Lrclib> = resp.json().await.map_err(|e| e.to_string())?;
    let mut best: Option<(f64, &Lrclib)> = None;
    for r in &list {
        let dd = match (r.duration, secs > 0) {
            (Some(d), true) => (d - secs as f64).abs(),
            _ => 1.5,
        };
        if secs > 0 && dd > 3.0 {
            continue;
        }
        let mut score = -dd;
        if r.synced_lyrics.as_deref().map(|s| !s.trim().is_empty()).unwrap_or(false) {
            score += 20.0;
        }
        if r.instrumental {
            score += 5.0;
        }
        if best.map(|b| score > b.0).unwrap_or(true) {
            best = Some((score, r));
        }
    }
    Ok(best.and_then(|(_, r)| from_lrclib(r, "lrclib-search", secs)))
}

// ----------------------------------------------------------------------------- NetEase Cloud Music

/// Lowercased, letters and digits only (any script), for loose title/artist comparison.
pub fn norm(s: &str) -> String {
    s.chars().filter(|c| c.is_alphanumeric()).flat_map(|c| c.to_lowercase()).collect()
}

/// Drop NetEase credit lines ("作词 : X", "Composed by: Y") and return the rest.
fn strip_credits(lines: Vec<SyncedLine>) -> Vec<SyncedLine> {
    static CREDIT: Lazy<Regex> = Lazy::new(|| {
        Regex::new(
            r"(?i)^\s*(作词|作詞|作曲|编曲|編曲|制作人|製作人|监制|監製|混音|母带|录音|錄音|和声|和聲|吉他|贝斯|鼓|弦乐|弦樂|键盘|出品|发行|企划|统筹|OP|SP|词|曲|lyrics?( by)?|written by|composed? by|composer|lyricist|produced by|producer|arranged by|arranger|mix(ed|ing)?( by)?|master(ed|ing)?( by)?|recording|vocal producer)\s*[:：]",
        )
        .unwrap()
    });
    // Generic "label : name" lines (人声录音 : X, 吉他 : Y) are credits only in the leading block.
    static LABEL: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\s*[^\s:：]{1,10}(\s[^\s:：]{1,10})?\s*[:：]\s*\S").unwrap());
    let mut lead = true;
    lines
        .into_iter()
        .filter(|l| {
            if CREDIT.is_match(&l.text) {
                return false;
            }
            if lead && !l.text.is_empty() {
                if LABEL.is_match(&l.text) {
                    return false;
                }
                lead = false;
            }
            true
        })
        .collect()
}

async fn netease(title: &str, artist: &str, secs: i64) -> Result<Option<LyricsResult>, String> {
    #[derive(Deserialize)]
    struct Artist {
        #[serde(default)]
        name: String,
    }
    #[derive(Deserialize)]
    struct Song {
        id: u64,
        #[serde(default)]
        name: String,
        #[serde(default)]
        artists: Vec<Artist>,
        #[serde(default)]
        duration: i64,
    }
    #[derive(Deserialize, Default)]
    struct SR {
        #[serde(default)]
        songs: Vec<Song>,
    }
    #[derive(Deserialize)]
    struct Search {
        #[serde(default)]
        result: Option<SR>,
    }
    #[derive(Deserialize)]
    struct Lrc {
        #[serde(default)]
        lyric: Option<String>,
    }
    #[derive(Deserialize)]
    struct LyricResp {
        #[serde(default)]
        lrc: Option<Lrc>,
        #[serde(default)]
        nolyric: bool,
    }

    let q = format!("{title} {artist}");
    let resp = CLIENT
        .get("https://music.163.com/api/search/get")
        .query(&[("s", q.as_str()), ("type", "1"), ("limit", "8")])
        .header("Referer", "https://music.163.com/")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("netease search {}", resp.status()));
    }
    let s: Search = resp.json().await.map_err(|e| e.to_string())?;
    let songs = s.result.unwrap_or_default().songs;
    let (nt, na) = (norm(title), norm(artist));
    let mut best: Option<(f64, &Song)> = None;
    for song in &songs {
        let st = norm(&clean_title(&song.name));
        let title_ok = !st.is_empty() && (st == nt || st.contains(&nt) || nt.contains(&st));
        if !title_ok {
            continue;
        }
        let artist_ok = song.artists.iter().any(|a| {
            let n = norm(&a.name);
            !n.is_empty() && (na.contains(&n) || n.contains(&na))
        });
        let dd = if secs > 0 && song.duration > 0 { (song.duration as f64 / 1000.0 - secs as f64).abs() } else { 2.0 };
        if duration_mismatch(Some(song.duration as f64 / 1000.0), secs) {
            continue;
        }
        if !artist_ok && dd > 1.5 {
            continue;
        }
        let score = (if st == nt { 10.0 } else { 0.0 }) + (if artist_ok { 10.0 } else { 0.0 }) - dd;
        if best.map(|b| score > b.0).unwrap_or(true) {
            best = Some((score, song));
        }
    }
    let Some((_, song)) = best else { return Ok(None) };
    let resp = CLIENT
        .get("https://music.163.com/api/song/lyric")
        .query(&[("id", song.id.to_string().as_str()), ("lv", "1"), ("kv", "1"), ("tv", "-1")])
        .header("Referer", "https://music.163.com/")
        .send()
        .await
        .map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Err(format!("netease lyric {}", resp.status()));
    }
    let l: LyricResp = resp.json().await.map_err(|e| e.to_string())?;
    let lrc = l.lrc.and_then(|x| x.lyric).unwrap_or_default();
    if l.nolyric || lrc.contains("纯音乐，请欣赏") || lrc.contains("纯音乐, 请欣赏") {
        return Ok(Some(mk(None, None, true, "netease")));
    }
    let lines = strip_credits(parse_lrc(&lrc));
    let has_text = lines.iter().any(|l| !l.text.is_empty());
    // All lines at 0 means untimed text dressed up as LRC.
    let timed = lines.iter().filter(|l| !l.text.is_empty()).any(|l| l.time_ms > 0);
    if !has_text {
        return Ok(None);
    }
    if timed {
        let plain = lines.iter().map(|l| l.text.as_str()).filter(|t| !t.is_empty()).collect::<Vec<_>>().join("\n");
        Ok(Some(mk(Some(lines), Some(plain), false, "netease")))
    } else {
        let plain = lines.iter().map(|l| l.text.as_str()).filter(|t| !t.is_empty()).collect::<Vec<_>>().join("\n");
        Ok(Some(mk(None, Some(plain), false, "netease")))
    }
}

// ----------------------------------------------------------------------------- lyrics.ovh

async fn lyrics_ovh(title: &str, artist: &str) -> Result<Option<LyricsResult>, String> {
    #[derive(Deserialize)]
    struct Ovh {
        lyrics: Option<String>,
    }
    let url = format!("https://api.lyrics.ovh/v1/{}/{}", urlencoding::encode(artist), urlencoding::encode(title));
    // lyrics.ovh can hang for a long time on songs it doesn't know; it is the last resort anyway.
    let resp = CLIENT.get(url).timeout(Duration::from_millis(2500)).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Ok(None);
    }
    let r: Ovh = resp.json().await.map_err(|e| e.to_string())?;
    Ok(r
        .lyrics
        .filter(|l| !l.trim().is_empty())
        .map(|l| mk(None, Some(l.replace("\r\n", "\n").trim().to_string()), false, "lyrics.ovh")))
}

/// Ask one source directly (for diagnostics / the smoke test).
/// `source`: "lrclib", "lrclib-search", "netease" or "lyrics.ovh".
pub async fn probe_source(source: &str, title: &str, artist: &str, duration_ms: i64) -> Result<Option<LyricsResult>, String> {
    let secs = (duration_ms as f64 / 1000.0).round() as i64;
    match source {
        "lrclib" => lrclib_get(title, artist, "", secs).await,
        "lrclib-search" => lrclib_search(title, artist, secs).await,
        "netease" => netease(title, artist, secs).await,
        "lyrics.ovh" => lyrics_ovh(title, artist).await,
        _ => Err(format!("unknown source {source}")),
    }
}

// ----------------------------------------------------------------------------- cache

/// Cache key: version | normalized artist | title | duration bucket (5 s).
/// v2: synced lyrics are checked against the track length, so v1 entries (which may hold
/// lyrics for another version of the song) are not reused.
pub fn cache_key(title: &str, artist: &str, duration_ms: i64) -> String {
    let c = candidates(title, artist);
    let (t, a) = c.first().cloned().unwrap_or_else(|| (title.to_string(), artist.to_string()));
    let secs = (duration_ms as f64 / 1000.0).round() as i64;
    format!("v2|{}|{}|{}", norm(&a), norm(&t), (secs + 2) / 5)
}

fn fnv64(s: &str) -> u64 {
    let mut h: u64 = 0xcbf29ce484222325;
    for b in s.as_bytes() {
        h ^= *b as u64;
        h = h.wrapping_mul(0x100000001b3);
    }
    h
}

#[derive(Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
struct DiskEntry {
    key: String,
    saved_at: i64,
    result: LyricsResult,
}

fn disk_path(key: &str) -> Option<PathBuf> {
    CACHE_DIR.get().map(|d| d.join(format!("{:016x}.json", fnv64(key))))
}

fn disk_get(key: &str) -> Option<LyricsResult> {
    let p = disk_path(key)?;
    let e: DiskEntry = serde_json::from_slice(&std::fs::read(&p).ok()?).ok()?;
    if e.key != key {
        return None;
    }
    if e.result.kind == "none" && now_ms() - e.saved_at > NONE_TTL_MS {
        let _ = std::fs::remove_file(p);
        return None;
    }
    Some(e.result)
}

fn disk_put(key: &str, r: &LyricsResult) {
    let Some(p) = disk_path(key) else { return };
    let e = DiskEntry { key: key.to_string(), saved_at: now_ms(), result: r.clone() };
    if let Ok(b) = serde_json::to_vec(&e) {
        let tmp = p.with_extension("tmp");
        if std::fs::write(&tmp, b).is_ok() {
            let _ = std::fs::rename(tmp, p);
        }
    }
}

/// Forget a cached result (e.g. the owner says "wrong lyrics, try again").
pub fn forget(title: &str, artist: &str, duration_ms: i64) {
    let key = cache_key(title, artist, duration_ms);
    CACHE.lock().remove(&key);
    if let Some(p) = disk_path(&key) {
        let _ = std::fs::remove_file(p);
    }
}

// ----------------------------------------------------------------------------- the lookup

type Fut = Pin<Box<dyn Future<Output = (u8, Result<Option<LyricsResult>, String>)> + Send>>;

/// Priority of a result (lower is better). Used to decide when to stop waiting.
fn rank(r: &LyricsResult) -> u8 {
    match (r.instrumental, r.synced.is_some(), r.source.as_str()) {
        (true, _, _) => 0,
        (_, true, "lrclib" | "lrclib-search") => 1,
        (_, true, _) => 2,
        (_, false, "lrclib" | "lrclib-search") => 3,
        (_, false, "netease") => 4,
        _ => 5,
    }
}

/// Look up lyrics. Never errors: returns kind "none" when nothing was found in time.
pub async fn fetch(title: &str, artist: &str, album: &str, duration_ms: i64) -> LyricsResult {
    let key = cache_key(title, artist, duration_ms);
    if let Some(r) = CACHE.lock().get(&key) {
        let mut r = r.clone();
        r.cached = true;
        return r;
    }
    if let Some(r) = disk_get(&key) {
        CACHE.lock().insert(key.clone(), r.clone());
        let mut r = r;
        r.cached = true;
        return r;
    }

    let (result, complete) = lookup(title, artist, album, duration_ms).await;
    // A "none" is only remembered when every source really answered (not a timeout or network error).
    if result.kind != "none" || complete {
        CACHE.lock().insert(key.clone(), result.clone());
        disk_put(&key, &result);
    }
    result
}

/// Returns (best result, whether every source answered without error).
async fn lookup(title: &str, artist: &str, album: &str, duration_ms: i64) -> (LyricsResult, bool) {
    let secs = (duration_ms as f64 / 1000.0).round() as i64;
    let cands = candidates(title, artist);
    if cands.is_empty() {
        return (none_result(), true);
    }
    let deadline = Instant::now() + BUDGET;
    let mut complete = true;
    let mut best: Option<LyricsResult> = None;
    let consider = |best: &mut Option<LyricsResult>, r: LyricsResult| {
        if best.as_ref().map(|b| rank(&r) < rank(b)).unwrap_or(true) {
            *best = Some(r);
        }
    };

    // Phase 1: exact LRCLIB lookups (with album, without album), all at once.
    {
        let mut futs: FuturesUnordered<Fut> = FuturesUnordered::new();
        let (t0, a0) = cands[0].clone();
        if !album.is_empty() {
            let (t, a, al) = (t0.clone(), a0.clone(), album.to_string());
            futs.push(Box::pin(async move { (1, lrclib_get(&t, &a, &al, secs).await) }));
        }
        let (t, a) = (t0.clone(), a0.clone());
        futs.push(Box::pin(async move { (1, lrclib_get(&t, &a, "", secs).await) }));
        if let Some((t1, a1)) = cands.get(1).cloned() {
            futs.push(Box::pin(async move { (1, lrclib_get(&t1, &a1, "", secs).await) }));
        }
        let exact_deadline = Instant::now() + EXACT_BUDGET;
        loop {
            match tokio::time::timeout_at(exact_deadline, futs.next()).await {
                Ok(Some((_, Ok(Some(r))))) => {
                    if is_final(&r) {
                        return (r, true);
                    }
                    consider(&mut best, r);
                }
                Ok(Some((_, Ok(None)))) => {}
                Ok(Some((_, Err(e)))) => {
                    log::warn!("lyrics: {e}");
                    complete = false;
                }
                Ok(None) => break,
                Err(_) => {
                    complete = false;
                    break;
                }
            }
        }
        // Anything still running from phase 1 is dropped; the wide search covers it.
    }

    // Phase 2: LRCLIB search, NetEase and lyrics.ovh together. `cap` is the best rank each can give.
    let mut futs: FuturesUnordered<Fut> = FuturesUnordered::new();
    let mut pending: Vec<u8> = Vec::new();
    for (t, a) in cands.iter().take(2) {
        let (t, a) = (t.clone(), a.clone());
        futs.push(Box::pin(async move { (1, lrclib_search(&t, &a, secs).await) }));
        pending.push(1);
    }
    {
        let (t, a) = cands[0].clone();
        futs.push(Box::pin(async move { (2, netease(&t, &a, secs).await) }));
        pending.push(2);
    }
    if best.is_none() {
        let (t, a) = cands[0].clone();
        futs.push(Box::pin(async move { (5, lyrics_ovh(&t, &a).await) }));
        pending.push(5);
    }
    loop {
        // Stop once nothing still running could beat what we have.
        if let Some(b) = &best {
            let br = rank(b);
            if pending.iter().all(|cap| *cap >= br) {
                break;
            }
        }
        match tokio::time::timeout_at(deadline, futs.next()).await {
            Ok(Some((cap, res))) => {
                if let Some(i) = pending.iter().position(|c| *c == cap) {
                    pending.remove(i);
                }
                match res {
                    Ok(Some(r)) => consider(&mut best, r),
                    Ok(None) => {}
                    Err(e) => {
                        log::warn!("lyrics: {e}");
                        // lyrics.ovh failing (it often times out) doesn't make a "none" uncertain.
                        if cap != 5 {
                            complete = false;
                        }
                    }
                }
            }
            Ok(None) => break,
            Err(_) => {
                log::warn!("lyrics: gave up after {} ms", BUDGET.as_millis());
                // lyrics.ovh is often slow; if it is the only one still out, the answer stands.
                if pending.iter().any(|c| *c != 5) {
                    complete = false;
                }
                break;
            }
        }
    }
    (best.unwrap_or_else(none_result), complete)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn lrc() {
        let l = parse_lrc("[ar:Someone]\n[00:12.34]Hello\n[01:02.5][01:30.00] Again\n[02:00.00]\nno tag");
        assert_eq!(l.len(), 4);
        assert_eq!(l[0].time_ms, 12_340);
        assert_eq!(l[1].time_ms, 62_500);
        assert_eq!(l[1].text, "Again");
        assert_eq!(l[2].time_ms, 90_000);
        assert_eq!(l[3].text, "");
    }
    #[test]
    fn credits() {
        let l = strip_credits(parse_lrc("[00:00.00] 作词 : A
[00:01.00] 人声录音 : B
[00:02.00]Producer: C
[00:10.00]第一句
[00:20.00]Me: a real line"));
        assert_eq!(l.len(), 2);
        assert_eq!(l[0].text, "第一句");
        assert_eq!(l[1].text, "Me: a real line");
    }
    #[test]
    fn duration_check() {
        let r = Lrclib {
            duration: Some(215.0),
            instrumental: false,
            plain_lyrics: Some("a
b".into()),
            synced_lyrics: Some("[00:01.00]a
[00:02.00]b".into()),
        };
        let ok = from_lrclib(&r, "lrclib", 212).unwrap();
        assert_eq!(ok.kind, "synced");
        // 6 s longer version: timing dropped, plain kept, kind "plain".
        let bad = from_lrclib(&r, "lrclib", 209).unwrap();
        assert_eq!(bad.kind, "plain");
        assert!(bad.synced.is_none());
        assert!(!is_final(&bad));
        // Unknown track length: can't check, keep it.
        assert_eq!(from_lrclib(&r, "lrclib", 0).unwrap().kind, "synced");
        assert!(duration_mismatch(Some(200.0), 195));
        assert!(!duration_mismatch(Some(200.0), 196));
        assert!(!duration_mismatch(None, 196));
    }
    #[test]
    fn titles() {
        assert_eq!(clean_title("Here Comes the Sun - Remastered 2009"), "Here Comes the Sun");
        assert_eq!(clean_title("Song (feat. X) [Official Video]"), "Song");
        assert_eq!(clean_artist("Queen - Topic"), "Queen");
        let c = candidates("Rick Astley - Never Gonna Give You Up (Official Music Video)", "Rick Astley");
        assert_eq!(c[0], ("Never Gonna Give You Up".to_string(), "Rick Astley".to_string()));
    }
}
