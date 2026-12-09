//! Lyrics lookup: LRCLIB get, LRCLIB search, then lyrics.ovh. Cached in memory.

use crate::types::{LyricsResult, SyncedLine};
use once_cell::sync::Lazy;
use parking_lot::Mutex;
use regex::Regex;
use serde::Deserialize;
use std::collections::HashMap;
use std::time::Duration;

const UA: &str = "Lyricverse/0.1 (https://github.com/F0rger123/lyricverse)";

static CLIENT: Lazy<reqwest::Client> = Lazy::new(|| {
    reqwest::Client::builder()
        .user_agent(UA)
        .timeout(Duration::from_secs(8))
        .build()
        .expect("http client")
});
static CACHE: Lazy<Mutex<HashMap<String, LyricsResult>>> = Lazy::new(|| Mutex::new(HashMap::new()));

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

fn from_lrclib(r: &Lrclib, source: &str) -> Option<LyricsResult> {
    if r.instrumental {
        return Some(LyricsResult { synced: None, plain: None, instrumental: true, source: source.into() });
    }
    let synced = r.synced_lyrics.as_deref().map(parse_lrc).filter(|v| v.iter().any(|l| !l.text.is_empty()));
    let plain = r.plain_lyrics.clone().filter(|p| !p.trim().is_empty());
    if synced.is_none() && plain.is_none() {
        return None;
    }
    Some(LyricsResult { synced, plain, instrumental: false, source: source.into() })
}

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
    Ok(from_lrclib(&r, "lrclib"))
}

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
            _ => 5.0,
        };
        if secs > 0 && dd > 15.0 {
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
    Ok(best.and_then(|(_, r)| from_lrclib(r, "lrclib-search")))
}

async fn lyrics_ovh(title: &str, artist: &str) -> Result<Option<LyricsResult>, String> {
    #[derive(Deserialize)]
    struct Ovh {
        lyrics: Option<String>,
    }
    let url = format!(
        "https://api.lyrics.ovh/v1/{}/{}",
        urlencoding::encode(artist),
        urlencoding::encode(title)
    );
    let resp = CLIENT.get(url).send().await.map_err(|e| e.to_string())?;
    if !resp.status().is_success() {
        return Ok(None);
    }
    let r: Ovh = resp.json().await.map_err(|e| e.to_string())?;
    Ok(r.lyrics.filter(|l| !l.trim().is_empty()).map(|l| LyricsResult {
        synced: None,
        plain: Some(l.replace("\r\n", "\n").trim().to_string()),
        instrumental: false,
        source: "lyrics.ovh".into(),
    }))
}

pub async fn fetch(title: &str, artist: &str, album: &str, duration_ms: i64) -> LyricsResult {
    let secs = (duration_ms as f64 / 1000.0).round() as i64;
    let key = format!("{}|{}|{}|{}", title.to_lowercase(), artist.to_lowercase(), album.to_lowercase(), secs / 2);
    if let Some(r) = CACHE.lock().get(&key) {
        return r.clone();
    }
    let cands = candidates(title, artist);
    let mut had_error = false;
    let mut plain_fallback: Option<LyricsResult> = None;
    let mut found: Option<LyricsResult> = None;

    'outer: {
        for (t, a) in &cands {
            match lrclib_get(t, a, album, secs).await {
                Ok(Some(r)) if r.synced.is_some() || r.instrumental => {
                    found = Some(r);
                    break 'outer;
                }
                Ok(Some(r)) => {
                    plain_fallback.get_or_insert(r);
                }
                Ok(None) => {}
                Err(e) => {
                    log::warn!("lyrics: {e}");
                    had_error = true;
                }
            }
        }
        for (t, a) in &cands {
            match lrclib_search(t, a, secs).await {
                Ok(Some(r)) if r.synced.is_some() || r.instrumental => {
                    found = Some(r);
                    break 'outer;
                }
                Ok(Some(r)) => {
                    plain_fallback.get_or_insert(r);
                }
                Ok(None) => {}
                Err(e) => {
                    log::warn!("lyrics: {e}");
                    had_error = true;
                }
            }
        }
        if plain_fallback.is_some() {
            break 'outer;
        }
        for (t, a) in &cands {
            match lyrics_ovh(t, a).await {
                Ok(Some(r)) => {
                    found = Some(r);
                    break 'outer;
                }
                Ok(None) => {}
                Err(_) => had_error = true,
            }
        }
    }

    let result = found.or(plain_fallback).unwrap_or(LyricsResult {
        synced: None,
        plain: None,
        instrumental: false,
        source: "none".into(),
    });
    if result.source != "none" || !had_error {
        CACHE.lock().insert(key, result.clone());
    }
    result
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
    fn titles() {
        assert_eq!(clean_title("Here Comes the Sun - Remastered 2009"), "Here Comes the Sun");
        assert_eq!(clean_title("Song (feat. X) [Official Video]"), "Song");
        assert_eq!(clean_artist("Queen - Topic"), "Queen");
        let c = candidates("Rick Astley - Never Gonna Give You Up (Official Music Video)", "Rick Astley");
        assert_eq!(c[0], ("Never Gonna Give You Up".to_string(), "Rick Astley".to_string()));
    }
}
