//! Now playing, via the Windows media session API (GlobalSystemMediaTransportControls).
//!
//! A background thread polls about 4 times a second, picks the best session, and emits
//! "media:update" (NowPlaying or null) when something meaningful changes, and at least
//! once a second while playing.
//!
//! Timing: Windows gives a timeline *snapshot* (Position + LastUpdatedTime). Spotify only
//! refreshes it about every 4.5 s and on events (seek, pause, new song), so the live position
//! is Position + (now - LastUpdatedTime) * rate while playing. Measured against Spotify this is
//! exact to about 1 ms between snapshots. `positionAt` is the epoch ms that `positionMs` is
//! true for, so the UI keeps extrapolating between events.
//!
//! The Windows clock is the source of truth. The Spotify Web API's `progress_ms` is often off by
//! hundreds of ms to seconds, so it is used only when Windows can't be trusted (see `pick_clock`).
//! Set LYRICVERSE_TIMING_LOG=1 to log which clock was used and how far apart they are
//! (stderr and %TEMP%\lyricverse-timing.log).

use crate::types::{now_ms, Emitter, ExtClock, NowPlaying};
use parking_lot::Mutex;
use std::sync::mpsc;
use std::sync::Arc;
use std::time::{Duration, Instant};
use tokio::sync::oneshot;

pub enum MediaCmd {
    Action(String, oneshot::Sender<Result<bool, String>>),
    Seek(i64, oneshot::Sender<Result<bool, String>>),
}

#[derive(Clone)]
pub struct MediaHandle {
    pub current: Arc<Mutex<Option<NowPlaying>>>,
    /// Latest position sample from the Spotify Web API (set by spotify.rs), if any.
    pub ext: Arc<Mutex<Option<ExtClock>>>,
    tx: mpsc::Sender<MediaCmd>,
}

impl MediaHandle {
    pub fn current(&self) -> Option<NowPlaying> {
        self.current.lock().clone()
    }

    /// action: "playpause" | "next" | "prev" | "play" | "pause"
    pub async fn command(&self, action: &str) -> Result<bool, String> {
        let (tx, rx) = oneshot::channel();
        self.tx
            .send(MediaCmd::Action(action.to_string(), tx))
            .map_err(|_| "media thread stopped".to_string())?;
        match tokio::time::timeout(Duration::from_secs(3), rx).await {
            Ok(Ok(r)) => r,
            _ => Err("media command timed out".into()),
        }
    }

    pub async fn seek(&self, ms: i64) -> Result<bool, String> {
        let (tx, rx) = oneshot::channel();
        self.tx
            .send(MediaCmd::Seek(ms, tx))
            .map_err(|_| "media thread stopped".to_string())?;
        match tokio::time::timeout(Duration::from_secs(3), rx).await {
            Ok(Ok(r)) => r,
            _ => Err("media seek timed out".into()),
        }
    }
}

/// Map a Windows app id (SourceAppUserModelId) to our MediaSource.
pub fn source_for(app_id: &str, title: &str, artist: &str) -> String {
    let a = app_id.to_lowercase();
    if a.contains("spotify") {
        return "spotify".into();
    }
    if a.contains("applemusic") || a.contains("appleinc.applemusic") || a.contains("itunes") {
        return "apple".into();
    }
    let is_browser = ["msedge", "chrome", "firefox", "brave", "opera", "vivaldi", "arc"]
        .iter()
        .any(|b| a.contains(b));
    if a.contains("youtube") {
        return "youtube".into();
    }
    if is_browser {
        let t = title.to_lowercase();
        let ar = artist.to_lowercase();
        let yt = ar.ends_with(" - topic")
            || ar.contains("vevo")
            || t.contains("official video")
            || t.contains("official music video")
            || t.contains("official audio")
            || t.contains("lyric video")
            || t.contains("(lyrics)")
            || t.contains("youtube");
        return if yt { "youtube".into() } else { "browser".into() };
    }
    "other".into()
}

fn app_preference(app_id: &str) -> i32 {
    let a = app_id.to_lowercase();
    if a.contains("spotify") || a.contains("applemusic") {
        20
    } else if ["msedge", "chrome", "firefox", "brave", "opera", "vivaldi"]
        .iter()
        .any(|b| a.contains(b))
    {
        10
    } else {
        0
    }
}

pub fn start(emit: Emitter) -> MediaHandle {
    let current = Arc::new(Mutex::new(None));
    let ext: Arc<Mutex<Option<ExtClock>>> = Arc::new(Mutex::new(None));
    let (tx, rx) = mpsc::channel();
    let cur = current.clone();
    let ext2 = ext.clone();
    std::thread::Builder::new()
        .name("media".into())
        .spawn(move || {
            #[cfg(windows)]
            win::run(emit, cur, ext2, rx);
            #[cfg(not(windows))]
            {
                let _ = (emit, cur, ext2);
                while let Ok(cmd) = rx.recv() {
                    match cmd {
                        MediaCmd::Action(_, r) | MediaCmd::Seek(_, r) => {
                            let _ = r.send(Err("unsupported platform".into()));
                        }
                    }
                }
            }
        })
        .expect("spawn media thread");
    MediaHandle { current, ext, tx }
}

// ---------------------------------------------------------------------------
// Which clock to trust.
// ---------------------------------------------------------------------------

/// The Windows timeline: `position_ms` is already extrapolated to `now`; `snapshot_at` is the
/// epoch ms of the last snapshot (0 = Windows gave none).
#[derive(Debug, Clone, Copy)]
pub struct WinClock {
    pub position_ms: i64,
    pub playing: bool,
    pub snapshot_at: i64,
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum ClockSource {
    /// The Windows media timeline (normal case).
    Windows,
    /// Web API: Windows has no timeline snapshot at all.
    WebNoSnapshot,
    /// Web API: Windows' play state has disagreed with a newer Web API sample for > 1.5 s
    /// (Windows is slow to report a resume or pause).
    WebPlayState,
    /// Web API: Windows says playing but its snapshot is more than 8 s old.
    WebStale,
}

impl ClockSource {
    pub fn name(self) -> &'static str {
        match self {
            ClockSource::Windows => "windows",
            ClockSource::WebNoSnapshot => "web:no-snapshot",
            ClockSource::WebPlayState => "web:play-state",
            ClockSource::WebStale => "web:stale-snapshot",
        }
    }
}

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub struct ClockPick {
    pub position_ms: i64,
    pub playing: bool,
    pub source: ClockSource,
}

/// How long Windows and the Web API may disagree on playing/paused before the Web API wins.
pub const PLAY_STATE_GRACE_MS: i64 = 1500;
/// A Windows snapshot older than this while playing is treated as stale (Spotify normally
/// refreshes it every ~4.5 s and on every event).
pub const STALE_SNAPSHOT_MS: i64 = 8000;

/// Web API position extrapolated to `now`.
pub fn ext_position(now: i64, x: &ExtClock) -> i64 {
    if x.playing {
        x.position_ms + (now - x.at_ms).max(0)
    } else {
        x.position_ms
    }
}

/// Pick the clock. Windows is exact (measured to ~1 ms) and is always used, except:
/// - no Windows snapshot at all -> Web API position (Windows play state kept);
/// - Windows' play state has disagreed with a *newer* Web API sample for more than 1.5 s
///   -> Web API position and play state;
/// - Windows says playing but its snapshot is older than 8 s, and a newer Web API sample agrees
///   it is playing -> Web API position.
///
/// `ext` must already be checked to be the same song and recent. `disagree_since` is the epoch ms
/// since which the play states have disagreed (only counting Web API samples newer than the
/// Windows snapshot), or None.
pub fn pick_clock(now: i64, win: WinClock, ext: Option<&ExtClock>, disagree_since: Option<i64>) -> ClockPick {
    let windows = ClockPick { position_ms: win.position_ms, playing: win.playing, source: ClockSource::Windows };
    let Some(x) = ext else { return windows };
    if win.snapshot_at <= 0 {
        return ClockPick { position_ms: ext_position(now, x), playing: win.playing, source: ClockSource::WebNoSnapshot };
    }
    let newer = x.at_ms > win.snapshot_at;
    if newer && x.playing != win.playing && disagree_since.map(|d| now - d > PLAY_STATE_GRACE_MS).unwrap_or(false) {
        return ClockPick { position_ms: ext_position(now, x), playing: x.playing, source: ClockSource::WebPlayState };
    }
    if newer && win.playing && x.playing && now - win.snapshot_at > STALE_SNAPSHOT_MS {
        return ClockPick { position_ms: ext_position(now, x), playing: true, source: ClockSource::WebStale };
    }
    windows
}

/// LYRICVERSE_TIMING_LOG=1: one line a second (and on every source change) with the source used
/// and the Web API minus Windows delta.
#[derive(Default)]
struct TimingLog {
    last_at: i64,
    last_source: Option<ClockSource>,
    file: Option<std::fs::File>,
    opened: bool,
}

impl TimingLog {
    #[cfg_attr(not(windows), allow(dead_code))]
    fn log(&mut self, now: i64, title: &str, win: &WinClock, ext: Option<&ExtClock>, pick: &ClockPick) {
        if self.last_source == Some(pick.source) && now - self.last_at < 1000 {
            return;
        }
        self.last_at = now;
        self.last_source = Some(pick.source);
        let ext_txt = match ext {
            Some(x) => format!(
                "web={} web_playing={} web_age={}ms delta(web-win)={:+}ms",
                ext_position(now, x),
                x.playing,
                now - x.at_ms,
                ext_position(now, x) - win.position_ms
            ),
            None => "web=none".into(),
        };
        let snap_age = if win.snapshot_at > 0 { format!("{}ms", now - win.snapshot_at) } else { "none".into() };
        let line = format!(
            "[timing] {now} source={} pos={} win={} win_playing={} snapshot_age={snap_age} {ext_txt} \"{title}\"",
            pick.source.name(),
            pick.position_ms,
            win.position_ms,
            win.playing,
        );
        eprintln!("{line}");
        if !self.opened {
            self.opened = true;
            self.file = std::fs::OpenOptions::new()
                .create(true)
                .append(true)
                .open(std::env::temp_dir().join("lyricverse-timing.log"))
                .ok();
        }
        if let Some(f) = self.file.as_mut() {
            use std::io::Write;
            let _ = writeln!(f, "{line}");
        }
    }
}

// ---------------------------------------------------------------------------
// Cover art: decode, resize, JPEG data URL, palette.
// ---------------------------------------------------------------------------

pub fn process_cover(bytes: &[u8]) -> Option<(String, Vec<String>)> {
    use base64::Engine;
    let img = image::load_from_memory(bytes).ok()?;
    let thumb = img.resize(256, 256, image::imageops::FilterType::Triangle);
    let rgb = thumb.to_rgb8();
    let mut out = Vec::new();
    {
        let mut enc = image::codecs::jpeg::JpegEncoder::new_with_quality(&mut out, 85);
        enc.encode_image(&rgb).ok()?;
    }
    let url = format!(
        "data:image/jpeg;base64,{}",
        base64::engine::general_purpose::STANDARD.encode(&out)
    );
    let small = img.resize_exact(48, 48, image::imageops::FilterType::Triangle).to_rgba8();
    let pixels: Vec<[f32; 3]> = small
        .pixels()
        .filter(|p| p[3] > 128)
        .map(|p| [p[0] as f32, p[1] as f32, p[2] as f32])
        .collect();
    Some((url, palette(&pixels, 5)))
}

/// Simple k-means on RGB pixels with farthest-point init. Returns hex strings sorted by population.
pub fn palette(pixels: &[[f32; 3]], k: usize) -> Vec<String> {
    if pixels.is_empty() {
        return vec![];
    }
    let d2 = |a: &[f32; 3], b: &[f32; 3]| {
        (a[0] - b[0]).powi(2) + (a[1] - b[1]).powi(2) + (a[2] - b[2]).powi(2)
    };
    // init: mean-ish first pixel, then farthest points
    let mut centers: Vec<[f32; 3]> = vec![pixels[pixels.len() / 2]];
    while centers.len() < k {
        let mut best = 0usize;
        let mut best_d = -1.0f32;
        for (i, p) in pixels.iter().enumerate() {
            let d = centers.iter().map(|c| d2(p, c)).fold(f32::MAX, f32::min);
            if d > best_d {
                best_d = d;
                best = i;
            }
        }
        centers.push(pixels[best]);
    }
    let mut counts = vec![0usize; k];
    for _ in 0..10 {
        let mut sums = vec![[0f32; 3]; k];
        counts = vec![0usize; k];
        for p in pixels {
            let (ci, _) = centers
                .iter()
                .enumerate()
                .map(|(i, c)| (i, d2(p, c)))
                .fold((0, f32::MAX), |acc, x| if x.1 < acc.1 { x } else { acc });
            counts[ci] += 1;
            for j in 0..3 {
                sums[ci][j] += p[j];
            }
        }
        for i in 0..k {
            if counts[i] > 0 {
                for j in 0..3 {
                    centers[i][j] = sums[i][j] / counts[i] as f32;
                }
            }
        }
    }
    let mut idx: Vec<usize> = (0..k).collect();
    idx.sort_by(|a, b| counts[*b].cmp(&counts[*a]));
    idx.iter()
        .map(|&i| {
            let c = centers[i];
            format!(
                "#{:02x}{:02x}{:02x}",
                c[0].round().clamp(0.0, 255.0) as u8,
                c[1].round().clamp(0.0, 255.0) as u8,
                c[2].round().clamp(0.0, 255.0) as u8
            )
        })
        .collect()
}

#[cfg(windows)]
mod win {
    use super::*;
    use windows::Media::Control::{
        GlobalSystemMediaTransportControlsSession as Session,
        GlobalSystemMediaTransportControlsSessionManager as Manager,
        GlobalSystemMediaTransportControlsSessionPlaybackStatus as Status,
    };
    use windows::Storage::Streams::DataReader;
    use windows::Win32::System::Com::{CoInitializeEx, COINIT_MULTITHREADED};

    /// WinRT DateTime ticks (100 ns since 1601-01-01) to Unix epoch ms.
    fn winrt_to_epoch_ms(ticks: i64) -> i64 {
        (ticks - 116_444_736_000_000_000) / 10_000
    }

    struct Picked {
        session: Session,
        app_id: String,
    }

    fn pick(mgr: &Manager, sticky: &str) -> Option<Picked> {
        let sessions = mgr.GetSessions().ok()?;
        let n = sessions.Size().ok()?;
        let current_id = mgr
            .GetCurrentSession()
            .ok()
            .and_then(|s| s.SourceAppUserModelId().ok())
            .map(|h| h.to_string())
            .unwrap_or_default();
        let mut best: Option<(i32, Picked)> = None;
        for i in 0..n {
            let Ok(s) = sessions.GetAt(i) else { continue };
            let app_id = s.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default();
            let status = s
                .GetPlaybackInfo()
                .and_then(|p| p.PlaybackStatus())
                .unwrap_or(Status::Closed);
            let mut score = app_preference(&app_id);
            if status == Status::Playing {
                score += 100;
            } else if status == Status::Paused {
                score += 30;
            }
            if !current_id.is_empty() && app_id == current_id {
                score += 5;
            }
            if !sticky.is_empty() && app_id == sticky {
                score += 15;
            }
            if best.as_ref().map(|b| score > b.0).unwrap_or(true) {
                best = Some((score, Picked { session: s, app_id }));
            }
        }
        best.map(|b| b.1)
    }

    fn read_thumbnail(props: &windows::Media::Control::GlobalSystemMediaTransportControlsSessionMediaProperties) -> Option<Vec<u8>> {
        let r = props.Thumbnail().ok()?;
        let stream = r.OpenReadAsync().ok()?.join().ok()?;
        let size = stream.Size().ok()? as u32;
        if size == 0 || size > 20_000_000 {
            return None;
        }
        let reader = DataReader::CreateDataReader(&stream).ok()?;
        let got = reader.LoadAsync(size).ok()?.join().ok()?;
        let mut buf = vec![0u8; got as usize];
        reader.ReadBytes(&mut buf).ok()?;
        Some(buf)
    }

    fn run_cmd(session: Option<&Session>, cmd: MediaCmd) {
        let (res, reply) = match cmd {
            MediaCmd::Action(a, reply) => {
                let res = match session {
                    None => Err("nothing is playing".to_string()),
                    Some(s) => {
                        let op = match a.as_str() {
                            "playpause" => s.TryTogglePlayPauseAsync(),
                            "next" => s.TrySkipNextAsync(),
                            "prev" => s.TrySkipPreviousAsync(),
                            "play" => s.TryPlayAsync(),
                            "pause" => s.TryPauseAsync(),
                            other => {
                                let _ = reply.send(Err(format!("unknown action {other}")));
                                return;
                            }
                        };
                        op.and_then(|o| o.join()).map_err(|e| e.message().to_string())
                    }
                };
                (res, reply)
            }
            MediaCmd::Seek(ms, reply) => {
                let res = match session {
                    None => Err("nothing is playing".to_string()),
                    Some(s) => {
                        let start = s
                            .GetTimelineProperties()
                            .and_then(|t| t.StartTime())
                            .map(|t| t.Duration)
                            .unwrap_or(0);
                        s.TryChangePlaybackPositionAsync(start + ms.max(0) * 10_000)
                            .and_then(|o| o.join())
                            .map_err(|e| e.message().to_string())
                    }
                };
                (res, reply)
            }
        };
        let _ = reply.send(res);
    }

    pub fn run(emit: Emitter, current: Arc<Mutex<Option<NowPlaying>>>, ext: Arc<Mutex<Option<ExtClock>>>, rx: mpsc::Receiver<MediaCmd>) {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let mut mgr: Option<Manager> = None;
        let mut last_mgr_try = Instant::now() - Duration::from_secs(10);
        let mut sticky = String::new();
        let mut last_emitted: Option<NowPlaying> = None;
        let mut emitted_none = false;
        let mut last_emit_at = Instant::now() - Duration::from_secs(10);
        // cover cache
        let mut cover_key = String::new();
        let mut cover: Option<(String, Vec<String>)> = None;
        let mut cover_tries = 0u32;
        let mut last_cover_try = Instant::now() - Duration::from_secs(10);
        // Timing source state.
        let mut disagree_since: Option<i64> = None;
        let timing_log = std::env::var("LYRICVERSE_TIMING_LOG").map(|v| v == "1").unwrap_or(false);
        let mut timing_logger = TimingLog::default();

        loop {
            // Handle commands (also acts as the 250 ms sleep).
            let mut cmds = Vec::new();
            match rx.recv_timeout(Duration::from_millis(250)) {
                Ok(c) => cmds.push(c),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => return,
            }
            while let Ok(c) = rx.try_recv() {
                cmds.push(c);
            }

            if mgr.is_none() && last_mgr_try.elapsed() > Duration::from_secs(3) {
                last_mgr_try = Instant::now();
                mgr = Manager::RequestAsync().and_then(|op| op.join()).ok();
            }
            let Some(m) = mgr.as_ref() else {
                for c in cmds {
                    run_cmd(None, c);
                }
                continue;
            };

            let picked = pick(m, &sticky);
            let had_cmds = !cmds.is_empty();
            for c in cmds {
                run_cmd(picked.as_ref().map(|p| &p.session), c);
            }
            if had_cmds {
                // let the player react before re-reading
                std::thread::sleep(Duration::from_millis(120));
            }

            let np = picked.as_ref().and_then(|p| {
                let s = &p.session;
                let props = s.TryGetMediaPropertiesAsync().ok()?.join().ok()?;
                let title = props.Title().map(|h| h.to_string()).unwrap_or_default();
                let artist = props.Artist().map(|h| h.to_string()).unwrap_or_default();
                let album = props.AlbumTitle().map(|h| h.to_string()).unwrap_or_default();
                if title.is_empty() && artist.is_empty() {
                    return None;
                }
                let playing = s
                    .GetPlaybackInfo()
                    .and_then(|i| i.PlaybackStatus())
                    .map(|st| st == Status::Playing)
                    .unwrap_or(false);
                let (mut duration_ms, mut position_ms) = (0i64, 0i64);
                let mut snapshot_at = 0i64;
                let mut rate = 1.0f64;
                if playing {
                    if let Ok(r) = s.GetPlaybackInfo().and_then(|i| i.PlaybackRate()).and_then(|r| r.Value()) {
                        if r > 0.0 && r < 4.0 {
                            rate = r;
                        }
                    }
                }
                let now;
                if let Ok(tl) = s.GetTimelineProperties() {
                    let start = tl.StartTime().map(|t| t.Duration).unwrap_or(0);
                    let end = tl.EndTime().map(|t| t.Duration).unwrap_or(0);
                    let pos = tl.Position().map(|t| t.Duration).unwrap_or(0);
                    let upd = tl.LastUpdatedTime().map(|d| d.UniversalTime).unwrap_or(0);
                    now = now_ms();
                    duration_ms = ((end - start) / 10_000).max(0);
                    position_ms = ((pos - start) / 10_000).max(0);
                    if upd > 0 {
                        snapshot_at = winrt_to_epoch_ms(upd);
                    }
                    if playing && snapshot_at > 0 {
                        let delta = now - snapshot_at;
                        if delta > 0 && delta < 6 * 3600 * 1000 {
                            position_ms += (delta as f64 * rate).round() as i64;
                        }
                    }
                } else {
                    now = now_ms();
                }
                // Windows is the clock. The Spotify Web API sample is only a fallback (pick_clock).
                let mut playing = playing;
                if source_for(&p.app_id, &title, &artist) == "spotify" {
                    let x = ext.lock().clone().filter(|x| {
                        !x.title.is_empty()
                            && x.title.trim().eq_ignore_ascii_case(title.trim())
                            && (duration_ms == 0 || x.duration_ms == 0 || (x.duration_ms - duration_ms).abs() <= 2500)
                            && now - x.at_ms < 30_000
                    });
                    // How long Windows and a newer Web API sample have disagreed on playing/paused.
                    let disagree = x.as_ref().map(|x| x.playing != playing && x.at_ms > snapshot_at).unwrap_or(false);
                    if disagree {
                        disagree_since.get_or_insert(now);
                    } else {
                        disagree_since = None;
                    }
                    let win = WinClock { position_ms, playing, snapshot_at };
                    let pick = pick_clock(now, win, x.as_ref(), disagree_since);
                    if timing_log {
                        timing_logger.log(now, &title, &win, x.as_ref(), &pick);
                    }
                    position_ms = pick.position_ms;
                    playing = pick.playing;
                } else {
                    disagree_since = None;
                }
                if duration_ms > 0 {
                    position_ms = position_ms.clamp(0, duration_ms);
                }

                // Cover: only redo when the track changes (retry a few times; players often
                // publish the thumbnail a moment after the title).
                let key = format!("{}|{}|{}|{}", p.app_id, title, artist, album);
                if key != cover_key {
                    cover_key = key;
                    cover = None;
                    cover_tries = 0;
                    last_cover_try = Instant::now() - Duration::from_secs(10);
                }
                if cover.is_none() && cover_tries < 6 && last_cover_try.elapsed() > Duration::from_millis(900) {
                    cover_tries += 1;
                    last_cover_try = Instant::now();
                    if let Some(bytes) = read_thumbnail(&props) {
                        cover = process_cover(&bytes);
                    }
                }
                let (art, pal) = cover.clone().map(|(a, p)| (Some(a), p)).unwrap_or((None, vec![]));
                Some(NowPlaying {
                    source: source_for(&p.app_id, &title, &artist),
                    source_app: p.app_id.clone(),
                    title,
                    artist,
                    album,
                    duration_ms,
                    position_ms,
                    position_at: now,
                    playing,
                    art_data_url: art,
                    palette: pal,
                })
            });

            if let Some(p) = &picked {
                if np.as_ref().map(|n| n.playing).unwrap_or(false) {
                    sticky = p.app_id.clone();
                }
            }
            *current.lock() = np.clone();

            // Decide whether to emit.
            let should = match (&np, &last_emitted) {
                (None, _) => !emitted_none,
                (Some(_), None) => true,
                (Some(n), Some(l)) => {
                    let meta_changed = n.title != l.title
                        || n.artist != l.artist
                        || n.album != l.album
                        || n.source_app != l.source_app
                        || n.playing != l.playing
                        || n.duration_ms != l.duration_ms
                        || n.art_data_url.is_some() != l.art_data_url.is_some();
                    let predicted = if l.playing {
                        l.position_ms + (n.position_at - l.position_at)
                    } else {
                        l.position_ms
                    };
                    // Small corrections go out right away too (seeks, Web API corrections);
                    // the UI only interpolates between updates, it never smooths them.
                    let jumped = (n.position_ms - predicted).abs() > 150;
                    let heartbeat = n.playing && last_emit_at.elapsed() >= Duration::from_millis(1000);
                    meta_changed || jumped || heartbeat || had_cmds
                }
            };
            if should {
                match &np {
                    None => {
                        emit("media:update", serde_json::Value::Null);
                        emitted_none = true;
                        last_emitted = None;
                    }
                    Some(n) => {
                        emit("media:update", serde_json::to_value(n).unwrap_or_default());
                        emitted_none = false;
                        last_emitted = Some(n.clone());
                    }
                }
                last_emit_at = Instant::now();
            }
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn ext(pos: i64, at: i64, playing: bool) -> ExtClock {
        ExtClock { title: "Song".into(), duration_ms: 200_000, position_ms: pos, at_ms: at, playing }
    }

    #[test]
    fn windows_wins_when_healthy() {
        let now = 1_000_000;
        // Web API is newer than the snapshot and 700 ms off: still Windows.
        let win = WinClock { position_ms: 50_000, playing: true, snapshot_at: now - 3000 };
        let x = ext(50_700 - 1000, now - 1000, true);
        let p = pick_clock(now, win, Some(&x), None);
        assert_eq!(p.source, ClockSource::Windows);
        assert_eq!(p.position_ms, 50_000);
        assert!(p.playing);
    }

    #[test]
    fn no_snapshot_uses_web() {
        let now = 1_000_000;
        let win = WinClock { position_ms: 0, playing: true, snapshot_at: 0 };
        let x = ext(10_000, now - 500, true);
        let p = pick_clock(now, win, Some(&x), None);
        assert_eq!(p.source, ClockSource::WebNoSnapshot);
        assert_eq!(p.position_ms, 10_500);
    }

    #[test]
    fn play_state_disagreement_needs_grace() {
        let now = 1_000_000;
        // Windows still says paused after a resume; the newer Web API sample says playing.
        let win = WinClock { position_ms: 30_000, playing: false, snapshot_at: now - 20_000 };
        let x = ext(30_400, now - 400, true);
        let early = pick_clock(now, win, Some(&x), Some(now - 1000));
        assert_eq!(early.source, ClockSource::Windows);
        let late = pick_clock(now, win, Some(&x), Some(now - 1600));
        assert_eq!(late.source, ClockSource::WebPlayState);
        assert!(late.playing);
        assert_eq!(late.position_ms, 30_800);
        // An older Web API sample never overrides a newer Windows snapshot (e.g. just paused).
        let win = WinClock { position_ms: 30_000, playing: false, snapshot_at: now - 100 };
        let x = ext(29_000, now - 2500, true);
        assert_eq!(pick_clock(now, win, Some(&x), Some(now - 5000)).source, ClockSource::Windows);
    }

    #[test]
    fn stale_snapshot_uses_web() {
        let now = 1_000_000;
        let win = WinClock { position_ms: 90_000, playing: true, snapshot_at: now - 9000 };
        let x = ext(89_000, now - 800, true);
        let p = pick_clock(now, win, Some(&x), None);
        assert_eq!(p.source, ClockSource::WebStale);
        assert_eq!(p.position_ms, 89_800);
        // 7 s old is fine.
        let win = WinClock { snapshot_at: now - 7000, ..win };
        assert_eq!(pick_clock(now, win, Some(&x), None).source, ClockSource::Windows);
        // Paused with an old snapshot is normal.
        let win = WinClock { playing: false, snapshot_at: now - 60_000, ..win };
        let x = ext(89_000, now - 800, false);
        assert_eq!(pick_clock(now, win, Some(&x), None).source, ClockSource::Windows);
    }
}
