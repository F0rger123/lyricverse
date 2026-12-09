//! Lyricverse PC backend.

mod app;
pub mod audio;
pub mod lyrics;
pub mod media;
pub mod phone;
pub mod spotify;
pub mod types;
pub mod volume;

pub use app::run;

use serde_json::json;
use std::path::PathBuf;
use std::sync::{Arc, OnceLock};
use types::*;

/// Everything the backend runs, independent of Tauri (so it can be smoke-tested standalone).
#[derive(Clone)]
pub struct Core {
    pub media: media::MediaHandle,
    pub volume: volume::VolumeHandle,
    pub hub: Arc<phone::Hub>,
    pub spotify: spotify::Spotify,
}

/// Open an http(s) link in the default browser.
pub fn open_url(url: &str) -> Result<(), String> {
    if !(url.starts_with("https://") || url.starts_with("http://")) {
        return Err("only http(s) links".into());
    }
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        std::process::Command::new("rundll32")
            .args(["url.dll,FileProtocolHandler", url])
            .creation_flags(0x0800_0000) // CREATE_NO_WINDOW
            .spawn()
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}

impl Core {
    /// Start media, volume, audio and Spotify background work and create the phone hub.
    /// Then call `phone::serve(core.hub.clone())` inside a tokio runtime.
    pub fn start(config_dir: PathBuf, version: String, emit: Emitter) -> Core {
        let hub_slot: Arc<OnceLock<Arc<phone::Hub>>> = Arc::new(OnceLock::new());

        let media = media::start(emit.clone());

        // Volume changes also go to every phone as {t:"volume", volume}.
        let slot = hub_slot.clone();
        let e2 = emit.clone();
        let vol_emit: Emitter = Arc::new(move |name: &str, payload: serde_json::Value| {
            if name == "volume:update" {
                if let Some(h) = slot.get() {
                    h.broadcast(&json!({ "t": "volume", "volume": payload }).to_string());
                }
            }
            e2(name, payload);
        });
        let volume = volume::start(vol_emit, media.current.clone());

        // Beats also go to every phone as {t:"beat", strength}.
        let slot = hub_slot.clone();
        audio::start(
            emit.clone(),
            Arc::new(move |strength: f32| {
                if let Some(h) = slot.get() {
                    h.broadcast(&json!({ "t": "beat", "strength": (strength * 100.0).round() / 100.0 }).to_string());
                }
            }),
        );

        let spotify = spotify::Spotify::new(config_dir.clone(), emit.clone(), media.clone());
        let slot = hub_slot.clone();
        spotify.set_broadcast(Arc::new(move |msg: &str| {
            if let Some(h) = slot.get() {
                h.broadcast(msg);
            }
        }));

        let hub = phone::Hub::new(config_dir, version, emit, media.clone(), volume.clone(), spotify.clone());
        let _ = hub_slot.set(hub.clone());
        spotify.start();
        Core { media, volume, hub, spotify }
    }
}
