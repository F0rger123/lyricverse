//! Data shapes shared with the UI. They mirror packages/shared/src/media.ts exactly.
use serde::{Deserialize, Serialize};
use std::sync::Arc;

/// Something that can send an event (name + JSON payload) to the UI.
/// In the app this is `AppHandle::emit`; in tests it prints.
pub type Emitter = Arc<dyn Fn(&str, serde_json::Value) + Send + Sync>;

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct NowPlaying {
    pub source: String,
    pub source_app: String,
    pub title: String,
    pub artist: String,
    pub album: String,
    pub duration_ms: i64,
    pub position_ms: i64,
    pub position_at: i64,
    pub playing: bool,
    pub art_data_url: Option<String>,
    pub palette: Vec<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, Default)]
#[serde(rename_all = "camelCase")]
pub struct AudioFrame {
    pub energy: f32,
    pub bass: f32,
    pub mid: f32,
    pub treble: f32,
    pub beat: bool,
    pub beat_strength: f32,
    pub bpm: f32,
    pub spectrum: Vec<f32>,
    /// 0..1 position inside the current beat on the tempo grid (0 = on the beat). 0 when bpm is 0.
    #[serde(default)]
    pub beat_phase: f32,
    /// 0..1 how sure the tempo estimate is. 0 when bpm is 0.
    #[serde(default)]
    pub bpm_confidence: f32,
    /// 0..1 onset strength this frame (how much new sound just started), normalized to recent peaks.
    #[serde(default)]
    pub onset: f32,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct AppVolume {
    pub name: String,
    pub level: f32,
    pub muted: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase")]
pub struct VolumeState {
    pub master: f32,
    pub master_muted: bool,
    pub app: Option<AppVolume>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SyncedLine {
    pub time_ms: i64,
    pub text: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LyricsResult {
    pub synced: Option<Vec<SyncedLine>>,
    pub plain: Option<String>,
    pub instrumental: bool,
    pub source: String,
    /// "synced" | "plain" | "instrumental" | "none". Lets the UI switch to beat mode without guessing.
    #[serde(default)]
    pub kind: String,
    /// True when this came from the local cache (no network).
    #[serde(default)]
    pub cached: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PairingInfo {
    pub pc_name: String,
    pub ips: Vec<String>,
    pub port: u16,
    pub pin: String,
    pub deep_link: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PhoneClient {
    pub client_id: u32,
    pub device: String,
}

pub fn now_ms() -> i64 {
    std::time::SystemTime::now()
        .duration_since(std::time::UNIX_EPOCH)
        .map(|d| d.as_millis() as i64)
        .unwrap_or(0)
}

/// Spotify account link state. Mirrors SpotifyStatus in packages/shared/src/protocol.ts.
#[derive(Debug, Clone, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SpotifyStatus {
    pub configured: bool,
    pub connected: bool,
    pub user: Option<String>,
    pub premium: bool,
    pub shuffle: bool,
    /// "off" | "track" | "context"
    pub repeat: String,
    pub liked: Option<bool>,
}

impl Default for SpotifyStatus {
    fn default() -> Self {
        SpotifyStatus {
            configured: false,
            connected: false,
            user: None,
            premium: true,
            shuffle: false,
            repeat: "off".into(),
            liked: None,
        }
    }
}

/// Mirrors LibRequest in protocol.ts (tagged by `kind`).
#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum LibRequest {
    Home,
    Playlists {
        #[serde(default)]
        offset: Option<u32>,
    },
    Playlist {
        id: String,
        #[serde(default)]
        offset: Option<u32>,
    },
    Album {
        id: String,
    },
    Liked {
        #[serde(default)]
        offset: Option<u32>,
    },
    Recent,
    Queue,
    Search {
        q: String,
    },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibItem {
    pub uri: String,
    /// "track" | "playlist" | "album" | "artist"
    pub kind: String,
    pub id: String,
    pub name: String,
    pub sub: String,
    pub image_url: Option<String>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub duration_ms: Option<i64>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LibResult {
    pub title: String,
    pub items: Vec<LibItem>,
    pub next: Option<u32>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub context_uri: Option<String>,
}

/// A position sample from another clock (the Spotify Web API), used to correct the
/// Windows media timeline. `at_ms` is the epoch ms at which `position_ms` was true.
#[derive(Debug, Clone)]
pub struct ExtClock {
    pub title: String,
    pub duration_ms: i64,
    pub position_ms: i64,
    pub at_ms: i64,
    pub playing: bool,
}
