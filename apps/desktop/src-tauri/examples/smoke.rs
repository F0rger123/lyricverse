//! Standalone smoke test: starts the backend without a window, prints events for a few seconds.
//! cargo run --example smoke
use lyricverse_lib::{lyrics, phone, spotify, types::Emitter, types::LibRequest, Core};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

#[tokio::main]
async fn main() {
    static FRAMES: AtomicUsize = AtomicUsize::new(0);
    let emit: Emitter = Arc::new(|name: &str, payload: serde_json::Value| {
        if name == "audio:frame" {
            let n = FRAMES.fetch_add(1, Ordering::Relaxed);
            if n.is_multiple_of(30) || payload["beat"] == true {
                let mut p = payload.clone();
                let spec: Vec<f64> = p["spectrum"].as_array().unwrap().iter().map(|v| (v.as_f64().unwrap() * 100.0).round() / 100.0).collect();
                p["spectrum"] = serde_json::json!(format!("{spec:?}"));
                println!("[audio:frame #{n}] {p}");
            }
        } else if name == "media:update" {
            let mut p = payload.clone();
            if let Some(a) = p.get_mut("artDataUrl") {
                if let Some(s) = a.as_str() { *a = serde_json::json!(format!("{}... ({} chars)", &s[..30.min(s.len())], s.len())); }
            }
            println!("[{name}] {p}");
        } else {
            println!("[{name}] {payload}");
        }
    });
    let dir = std::env::temp_dir().join("lyricverse-smoke");
    lyrics::set_cache_dir(dir.join("cache"));
    let core = Core::start(dir, "0.1.0".into(), emit);
    let port = phone::serve(core.hub.clone()).await.expect("serve");
    println!("phone server port {port}");

    tokio::time::sleep(Duration::from_millis(1500)).await;
    println!("media_current = {}", serde_json::to_string(&core.media.current().map(|mut n| { n.art_data_url = n.art_data_url.map(|s| format!("{} chars", s.len())); n })).unwrap());
    let v = core.volume.get();
    println!("volume_get = {}", serde_json::to_string(&v).unwrap());
    // set-to-same-value only
    core.volume.set(v.master, "master");

    let hello = reqwest::get(format!("http://127.0.0.1:{port}/hello")).await.unwrap();
    let (st, cors) = (hello.status(), hello.headers().get("access-control-allow-origin").cloned());
    println!("GET /hello -> {} cors={:?} body={}", st, cors, hello.text().await.unwrap());

    // WebSocket: wrong pin, then right pin + ping + a forwarded message.
    {
        use futures_util::{SinkExt, StreamExt};
        use tokio_tungstenite::tungstenite::Message;
        let url = format!("ws://127.0.0.1:{port}/ws");
        let (mut ws, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
        ws.send(Message::Text(r#"{"t":"hello","pin":"000000x","device":"Test","protocol":1}"#.into())).await.unwrap();
        println!("ws wrong pin -> {:?}", ws.next().await.map(|m| m.map(|m| m.to_string())));
        let pin = core.hub.pairing_info().pin;
        let (mut ws, _) = tokio_tungstenite::connect_async(&url).await.unwrap();
        ws.send(Message::Text(format!(r#"{{"t":"hello","pin":"{pin}","device":"Smoke Phone","protocol":1}}"#).into())).await.unwrap();
        ws.send(Message::Text(r#"{"t":"ping"}"#.into())).await.unwrap();
        println!("ws ping -> {:?}", ws.next().await.map(|m| m.map(|m| m.to_string())));
        ws.send(Message::Text(r#"{"t":"style","id":"poster"}"#.into())).await.unwrap();
        tokio::time::sleep(Duration::from_millis(200)).await;
        println!("phone_clients = {}", serde_json::to_string(&core.hub.clients()).unwrap());
        core.hub.send(core.hub.clients()[0].client_id, r#"{"t":"pong"}"#);
        println!("ws phone_send -> {:?}", ws.next().await.map(|m| m.map(|m| m.to_string())));
        ws.close(None).await.ok();
        tokio::time::sleep(Duration::from_millis(200)).await;
    }

    let info = core.hub.pairing_info();
    println!("pairing_info = {}", serde_json::to_string(&info).unwrap());

    // ---- Lyrics: 6 varied songs, cold (cache cleared) then warm.
    let songs: [(&str, &str, &str, i64); 7] = [
        ("Here Comes the Sun - Remastered 2009", "The Beatles", "Abbey Road (Remastered)", 185_733),
        ("YYZ", "Rush", "Moving Pictures", 266_000),
        ("起风了", "买辣椒也用券", "起风了", 325_000),
        ("STAY (with Justin Bieber)", "The Kid LAROI, Justin Bieber", "F*CK LOVE 3: OVER YOU", 141_805),
        ("Blinding Lights", "The Weeknd", "After Hours", 200_040),
        ("Rick Astley - Never Gonna Give You Up (Official Music Video)", "Rick Astley", "", 0),
        ("Zzqx Nonexistent Song Qq", "Nobody Artist Zz", "", 187_000),
    ];
    for (t, a, al, d) in songs {
        lyrics::forget(t, a, d);
        let t0 = std::time::Instant::now();
        let l = lyrics::fetch(t, a, al, d).await;
        let cold = t0.elapsed().as_millis();
        let t1 = std::time::Instant::now();
        let w = lyrics::fetch(t, a, al, d).await;
        let warm = t1.elapsed().as_millis();
        println!(
            "lyrics {:<62} -> kind={:<12} source={:<13} lines={:<4} cold={cold}ms warm={warm}ms(cached={}) first={:?}",
            format!("{t} / {a}"),
            l.kind,
            l.source,
            l.synced.as_ref().map(|s| s.len()).unwrap_or(0),
            w.cached,
            l.synced.as_ref().and_then(|s| s.iter().find(|x| !x.text.is_empty())).map(|x| (x.time_ms, x.text.clone()))
        );
    }

    // ---- Each source on its own (the chain above usually stops at LRCLIB).
    for (src, t, a, d) in [
        ("netease", "起风了", "买辣椒也用券", 325_000i64),
        ("netease", "Blinding Lights", "The Weeknd", 200_040),
        ("netease", "孤勇者", "陈奕迅", 256_000),
        ("lrclib-search", "Here Comes the Sun", "The Beatles", 185_733),
        ("lyrics.ovh", "Blinding Lights", "The Weeknd", 0),
    ] {
        let t0 = std::time::Instant::now();
        let r = lyrics::probe_source(src, t, a, d).await;
        let ms = t0.elapsed().as_millis();
        match r {
            Ok(Some(l)) => println!(
                "source {src:<13} {:<34} -> kind={:<12} lines={:<3} {ms}ms first={:?}",
                format!("{t} / {a}"),
                l.kind,
                l.synced.as_ref().map(|s| s.len()).unwrap_or(0),
                l.synced.as_ref().and_then(|s| s.iter().find(|x| !x.text.is_empty())).map(|x| (x.time_ms, x.text.clone()))
                    .or_else(|| l.plain.as_ref().map(|p| (0, p.lines().next().unwrap_or("").to_string())))
            ),
            Ok(None) => println!("source {src:<13} {t} / {a} -> not found {ms}ms"),
            Err(e) => println!("source {src:<13} {t} / {a} -> error {e} {ms}ms"),
        }
    }

    // ---- Position drift: Lyricverse position vs a fresh Windows timeline snapshot.
    position_drift(&core).await;

    // ---- Spotify: list 5 playlists with the installed app's saved sign-in. Opt-in only
    // (LYRICVERSE_SMOKE_SPOTIFY=1): a token refresh from here could rotate the app's refresh token.
    let use_app_signin = std::env::var("LYRICVERSE_SMOKE_SPOTIFY").map(|v| v == "1").unwrap_or(false);
    let app_cfg = std::env::var("APPDATA").map(std::path::PathBuf::from).unwrap_or_default().join("com.f0rger.lyricverse");
    let sp_file = app_cfg.join("spotify.json");
    println!("spotify status (smoke core) = {}", serde_json::to_string(&core.spotify.status()).unwrap());
    if !use_app_signin {
        println!("skipping Spotify playlists (set LYRICVERSE_SMOKE_SPOTIFY=1 to use the app's sign-in)");
    } else if sp_file.exists() {
        let sp = spotify::Spotify::new(app_cfg, Arc::new(|_: &str, _: serde_json::Value| {}), core.media.clone());
        match sp.lib(LibRequest::Playlists { offset: None }).await {
            Ok(r) => {
                for it in r.items.iter().take(5) {
                    println!("  playlist: {} ({})", it.name, it.sub);
                }
            }
            Err(e) => println!("  spotify playlists failed: {e}"),
        }
    } else {
        println!("no {} (not signed in to Spotify), skipping playlists", sp_file.display());
    }

    // Let the tempo tracker settle (it needs ~4-6 s of music). SMOKE_AUDIO_SECS to change.
    let tail: u64 = std::env::var("SMOKE_AUDIO_SECS").ok().and_then(|v| v.parse().ok()).unwrap_or(10);
    tokio::time::sleep(Duration::from_secs(tail)).await;
    println!("total audio frames: {}", FRAMES.load(Ordering::Relaxed));
}

/// Sample for ~14 s. Each time Windows publishes a new timeline snapshot (Spotify does so about
/// every 4.5 s), that snapshot is the truth at that instant. Compare:
///   naive  = the raw Position from the previous snapshot (no extrapolation)
///   ours   = Lyricverse NowPlaying extrapolated to the same instant (what the UI shows)
#[cfg(windows)]
async fn position_drift(core: &Core) {
    use windows::Media::Control::GlobalSystemMediaTransportControlsSessionManager as Manager;
    let Some(np) = core.media.current() else {
        println!("drift: nothing playing, skipped");
        return;
    };
    if !np.playing {
        println!("drift: {} is paused, skipped (start playback to measure)", np.source_app);
        return;
    }
    let app = np.source_app.clone();
    let res = tokio::task::spawn_blocking({
        let media = core.media.clone();
        move || -> Vec<(i64, i64, i64)> {
            let mgr = Manager::RequestAsync().and_then(|o| o.join()).ok();
            let Some(mgr) = mgr else { return vec![] };
            let Ok(ss) = mgr.GetSessions() else { return vec![] };
            let mut sess = None;
            for i in 0..ss.Size().unwrap_or(0) {
                if let Ok(s) = ss.GetAt(i) {
                    if s.SourceAppUserModelId().map(|h| h.to_string()).unwrap_or_default() == app {
                        sess = Some(s);
                    }
                }
            }
            let Some(s) = sess else { return vec![] };
            let mut out = Vec::new();
            let mut last: Option<(i64, i64)> = None;
            let t0 = std::time::Instant::now();
            while t0.elapsed() < Duration::from_secs(14) {
                if let Ok(tl) = s.GetTimelineProperties() {
                    let start = tl.StartTime().map(|t| t.Duration).unwrap_or(0);
                    let pos = (tl.Position().map(|t| t.Duration).unwrap_or(0) - start) / 10_000;
                    let upd = (tl.LastUpdatedTime().map(|d| d.UniversalTime).unwrap_or(0) - 116_444_736_000_000_000) / 10_000;
                    let now = lyricverse_lib::types::now_ms();
                    if let Some((lp, lu)) = last {
                        if (pos, upd) != (lp, lu) {
                            let truth = pos + (now - upd);
                            let naive = lp;
                            let ours = media
                                .current()
                                .map(|n| if n.playing { n.position_ms + (now - n.position_at) } else { n.position_ms })
                                .unwrap_or(0);
                            out.push((truth, naive - truth, ours - truth));
                        }
                    }
                    last = Some((pos, upd));
                }
                std::thread::sleep(Duration::from_millis(15));
            }
            out
        }
    })
    .await
    .unwrap_or_default();
    if res.is_empty() {
        println!("drift: no new timeline snapshot in 14 s from {}", np.source_app);
    }
    for (truth, naive, ours) in res {
        println!("drift @ {:>7} ms: no-extrapolation error {:>6} ms | Lyricverse error {:>4} ms", truth, naive, ours);
    }
}

#[cfg(not(windows))]
async fn position_drift(_core: &Core) {}
