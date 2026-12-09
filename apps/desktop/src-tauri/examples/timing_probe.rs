//! Timing probe: prints the implied "song start" (positionAt - positionMs) of every media:update.
//! A steady value means a steady clock; jumps show where the position source disagrees.
//! cargo run --example timing_probe -- [config_dir] [seconds]
use lyricverse_lib::{types::Emitter, Core};
use std::sync::Arc;
use std::time::Duration;

#[tokio::main]
async fn main() {
    let args: Vec<String> = std::env::args().collect();
    let dir = args.get(1).map(std::path::PathBuf::from).unwrap_or_else(|| std::env::temp_dir().join("lyricverse-probe"));
    let secs: u64 = args.get(2).and_then(|s| s.parse().ok()).unwrap_or(40);
    let first = Arc::new(parking_lot::Mutex::new(None::<i64>));
    let f2 = first.clone();
    let emit: Emitter = Arc::new(move |name: &str, p: serde_json::Value| {
        if name != "media:update" || p.is_null() {
            return;
        }
        let at = p["positionAt"].as_i64().unwrap_or(0);
        let pos = p["positionMs"].as_i64().unwrap_or(0);
        let start = at - pos;
        let mut f = f2.lock();
        let base = *f.get_or_insert(start);
        println!(
            "t={:>6}  pos={:>7}  playing={:<5}  implied_start_delta={:>6} ms  {}",
            at % 1_000_000,
            pos,
            p["playing"],
            start - base,
            p["title"].as_str().unwrap_or("")
        );
    });
    let _core = Core::start(dir, "0.0.0-probe".into(), emit);
    tokio::time::sleep(Duration::from_secs(secs)).await;
}
