//! Standalone smoke test: starts the backend without a window, prints events for a few seconds.
//! cargo run --example smoke
use lyricverse_lib::{lyrics, phone, types::Emitter, Core};
use std::sync::atomic::{AtomicUsize, Ordering};
use std::sync::Arc;
use std::time::Duration;

#[tokio::main]
async fn main() {
    static FRAMES: AtomicUsize = AtomicUsize::new(0);
    let emit: Emitter = Arc::new(|name: &str, payload: serde_json::Value| {
        if name == "audio:frame" {
            let n = FRAMES.fetch_add(1, Ordering::Relaxed);
            if n % 30 == 0 || payload["beat"] == true {
                let mut p = payload.clone();
                let spec: Vec<f64> = p["spectrum"].as_array().unwrap().iter().take(6).map(|v| (v.as_f64().unwrap() * 100.0).round() / 100.0).collect();
                p["spectrum"] = serde_json::json!(format!("{spec:?}..."));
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

    let l = lyrics::fetch("Never Gonna Give You Up", "Rick Astley", "", 213_000).await;
    println!("lyrics: source={} synced_lines={:?} plain_len={:?} first={:?}", l.source, l.synced.as_ref().map(|s| s.len()), l.plain.as_ref().map(|p| p.len()), l.synced.as_ref().and_then(|s| s.get(1)));
    let l = lyrics::fetch("Rick Astley - Never Gonna Give You Up (Official Music Video)", "Rick Astley", "", 0).await;
    println!("lyrics (yt title): source={} synced_lines={:?}", l.source, l.synced.as_ref().map(|s| s.len()));

    tokio::time::sleep(Duration::from_millis(3000)).await;
    println!("total audio frames: {}", FRAMES.load(Ordering::Relaxed));
}
