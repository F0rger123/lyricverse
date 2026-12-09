//! Spotify Web API link (optional).
//!
//! Sign-in is Authorization Code with PKCE (no client secret). The owner pastes their own
//! Client ID in PC settings. Redirect URI is exactly `http://127.0.0.1:7540/callback`.
//! Tokens live in `spotify.json` next to `pairing.json` and are never logged.
//!
//! Used for: browsing the library from the phone, playing a specific song/playlist, queue,
//! shuffle, repeat, like, and a second clock that corrects the Windows media position.
//! Plain play/pause/next/prev/seek stay on the Windows media session (no login needed).

use crate::media::MediaHandle;
use crate::types::*;
use base64::Engine;
use parking_lot::Mutex;
use reqwest::Method;
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use sha2::Digest;
use std::path::PathBuf;
use std::sync::atomic::{AtomicI64, AtomicU64, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tokio::io::{AsyncReadExt, AsyncWriteExt};

/// The owner's Spotify app ("Personal" Web API tier). A PKCE public client id, not a secret.
/// Used whenever no other Client ID was entered in settings.
pub const DEFAULT_CLIENT_ID: &str = "9dbca70a42154582995ece625cdd4f21";
pub const REDIRECT_URI: &str = "http://127.0.0.1:7540/callback";
pub const CALLBACK_PORT: u16 = 7540;
pub const SCOPES: &str = "user-read-playback-state user-modify-playback-state user-read-currently-playing user-library-read user-library-modify playlist-read-private playlist-read-collaborative user-read-recently-played";
const API: &str = "https://api.spotify.com/v1";
const PREMIUM_MSG: &str = "Playing a specific song needs Spotify Premium. Play/pause/skip still work.";
const CONNECT_TIMEOUT: Duration = Duration::from_secs(180);
const POLL_EVERY: Duration = Duration::from_secs(3);

/// Sends a JSON string to every phone.
pub type Broadcast = Arc<dyn Fn(&str) + Send + Sync>;

#[derive(Serialize, Deserialize, Default, Clone)]
#[serde(rename_all = "camelCase")]
struct Stored {
    #[serde(default)]
    client_id: String,
    #[serde(default)]
    refresh_token: Option<String>,
    #[serde(default)]
    user: Option<String>,
    #[serde(default)]
    user_id: Option<String>,
}

#[derive(Debug)]
struct ApiErr {
    status: u16,
    reason: String,
    message: String,
}

impl ApiErr {
    fn local(msg: &str) -> Self {
        ApiErr { status: 0, reason: String::new(), message: msg.to_string() }
    }
    fn user_text(&self) -> String {
        if self.status == 403 && (self.reason == "PREMIUM_REQUIRED" || self.message.to_lowercase().contains("premium")) {
            return PREMIUM_MSG.into();
        }
        if self.status == 404 && self.reason == "NO_ACTIVE_DEVICE" {
            return "Open Spotify on this PC first, then try again.".into();
        }
        if self.status == 0 {
            return self.message.clone();
        }
        if self.message.is_empty() {
            format!("Spotify error {}", self.status)
        } else {
            format!("Spotify: {}", self.message)
        }
    }
}

struct Inner {
    file: PathBuf,
    stored: Mutex<Stored>,
    /// (access token, expires at epoch ms). Memory only.
    token: Mutex<Option<(String, i64)>>,
    refresh_lock: tokio::sync::Mutex<()>,
    status: Mutex<SpotifyStatus>,
    emit: Emitter,
    broadcast: Mutex<Option<Broadcast>>,
    media: MediaHandle,
    connect_gen: AtomicU64,
    /// No API calls before this epoch ms (429 Retry-After).
    backoff_until: AtomicI64,
    /// Current Spotify track id (for "liked").
    track_id: Mutex<Option<String>>,
    http: reqwest::Client,
}

#[derive(Clone)]
pub struct Spotify {
    inner: Arc<Inner>,
}

fn random_string(n: usize) -> String {
    const CH: &[u8] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-._~";
    (0..n).map(|_| CH[rand::random_range(0..CH.len())] as char).collect()
}

fn b64url(bytes: &[u8]) -> String {
    base64::engine::general_purpose::URL_SAFE_NO_PAD.encode(bytes)
}

fn s(v: &Value, k: &str) -> String {
    v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string()
}

/// Smallest image at least 64 px wide (Spotify lists largest first); else the largest.
fn pick_image(images: Option<&Value>) -> Option<String> {
    let arr = images?.as_array()?;
    let mut best: Option<(i64, String)> = None;
    for im in arr {
        let url = s(im, "url");
        if url.is_empty() {
            continue;
        }
        let w = im.get("width").and_then(|w| w.as_i64()).unwrap_or(640);
        if w >= 64 && best.as_ref().map(|b| w < b.0).unwrap_or(true) {
            best = Some((w, url));
        }
    }
    best.map(|b| b.1).or_else(|| arr.first().map(|i| s(i, "url")).filter(|u| !u.is_empty()))
}

fn artists(v: &Value) -> String {
    v.get("artists")
        .and_then(|a| a.as_array())
        .map(|a| a.iter().map(|x| s(x, "name")).filter(|n| !n.is_empty()).collect::<Vec<_>>().join(", "))
        .unwrap_or_default()
}

fn track_item(t: &Value, fallback_image: Option<&String>) -> Option<LibItem> {
    if t.is_null() || s(t, "type") != "track" || s(t, "uri").is_empty() || t.get("is_local").and_then(|l| l.as_bool()) == Some(true) {
        return None;
    }
    let image = pick_image(t.get("album").and_then(|a| a.get("images"))).or_else(|| fallback_image.cloned());
    Some(LibItem {
        uri: s(t, "uri"),
        kind: "track".into(),
        id: s(t, "id"),
        name: s(t, "name"),
        sub: artists(t),
        image_url: image,
        duration_ms: t.get("duration_ms").and_then(|d| d.as_i64()),
    })
}

fn playlist_item(p: &Value) -> Option<LibItem> {
    if p.is_null() || s(p, "uri").is_empty() {
        return None;
    }
    let owner = p.get("owner").map(|o| s(o, "display_name")).unwrap_or_default();
    // Feb 2026 API renamed playlist `tracks` to `items`; accept both.
    let total = p
        .get("items")
        .or_else(|| p.get("tracks"))
        .and_then(|t| t.get("total"))
        .and_then(|t| t.as_i64());
    let sub = match (owner.is_empty(), total) {
        (false, Some(n)) => format!("{owner} · {n} songs"),
        (true, Some(n)) => format!("{n} songs"),
        (false, None) => owner,
        (true, None) => "Playlist".into(),
    };
    Some(LibItem {
        uri: s(p, "uri"),
        kind: "playlist".into(),
        id: s(p, "id"),
        name: s(p, "name"),
        sub,
        image_url: pick_image(p.get("images")),
        duration_ms: None,
    })
}

fn album_item(a: &Value) -> Option<LibItem> {
    if a.is_null() || s(a, "uri").is_empty() {
        return None;
    }
    Some(LibItem {
        uri: s(a, "uri"),
        kind: "album".into(),
        id: s(a, "id"),
        name: s(a, "name"),
        sub: artists(a),
        image_url: pick_image(a.get("images")),
        duration_ms: None,
    })
}

fn artist_item(a: &Value) -> Option<LibItem> {
    if a.is_null() || s(a, "uri").is_empty() {
        return None;
    }
    Some(LibItem {
        uri: s(a, "uri"),
        kind: "artist".into(),
        id: s(a, "id"),
        name: s(a, "name"),
        sub: "Artist".into(),
        image_url: pick_image(a.get("images")),
        duration_ms: None,
    })
}

fn dedupe(items: Vec<LibItem>) -> Vec<LibItem> {
    let mut seen = std::collections::HashSet::new();
    items.into_iter().filter(|i| seen.insert(i.uri.clone())).collect()
}

/// Next page offset from a Spotify paging object.
fn next_offset(page: &Value, offset: u32, limit: u32) -> Option<u32> {
    match page.get("next") {
        Some(Value::String(_)) => Some(offset + limit),
        _ => None,
    }
}

fn effective_id(stored: &Stored) -> String {
    if stored.client_id.trim().is_empty() {
        DEFAULT_CLIENT_ID.to_string()
    } else {
        stored.client_id.trim().to_string()
    }
}

fn read_stored(path: &PathBuf) -> Stored {
    std::fs::read(path).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

impl Spotify {
    pub fn new(config_dir: PathBuf, emit: Emitter, media: MediaHandle) -> Spotify {
        let file = config_dir.join("spotify.json");
        let stored = read_stored(&file);
        let status = SpotifyStatus {
            configured: true,
            connected: stored.refresh_token.is_some(),
            user: stored.user.clone(),
            ..Default::default()
        };
        let http = reqwest::Client::builder()
            .user_agent("Lyricverse (https://github.com/F0rger123/lyricverse)")
            .timeout(Duration::from_secs(10))
            .build()
            .expect("http client");
        Spotify {
            inner: Arc::new(Inner {
                file,
                stored: Mutex::new(stored),
                token: Mutex::new(None),
                refresh_lock: tokio::sync::Mutex::new(()),
                status: Mutex::new(status),
                emit,
                broadcast: Mutex::new(None),
                media,
                connect_gen: AtomicU64::new(0),
                backoff_until: AtomicI64::new(0),
                track_id: Mutex::new(None),
                http,
            }),
        }
    }

    /// Where status changes go to phones. Set once the phone hub exists.
    pub fn set_broadcast(&self, b: Broadcast) {
        *self.inner.broadcast.lock() = Some(b);
    }

    /// Start the background poller (only calls Spotify while connected and Spotify is the
    /// Windows media source). Safe to call from outside a tokio runtime.
    pub fn start(&self) {
        let me = self.clone();
        tauri::async_runtime::spawn(async move {
            if me.status().connected {
                // Check the saved sign-in still works and fill in the user name.
                if let Err(e) = me.load_profile().await {
                    log::warn!("spotify: {}", e.user_text());
                }
            }
            loop {
                tokio::time::sleep(POLL_EVERY).await;
                let playing_spotify = me.inner.media.current().map(|n| n.source == "spotify").unwrap_or(false);
                if !me.status().connected || !playing_spotify {
                    *me.inner.media.ext.lock() = None;
                    continue;
                }
                if now_ms() < me.inner.backoff_until.load(Ordering::Relaxed) {
                    continue;
                }
                if let Err(e) = me.poll_player().await {
                    if e.status != 429 {
                        log::debug!("spotify poll: {}", e.user_text());
                    }
                }
            }
        });
    }

    pub fn config_file(&self) -> PathBuf {
        self.inner.file.clone()
    }

    pub fn status(&self) -> SpotifyStatus {
        self.inner.status.lock().clone()
    }

    fn update_status(&self, f: impl FnOnce(&mut SpotifyStatus)) {
        let (changed, st) = {
            let mut g = self.inner.status.lock();
            let before = g.clone();
            f(&mut g);
            (*g != before, g.clone())
        };
        if changed {
            let v = serde_json::to_value(&st).unwrap_or_default();
            (self.inner.emit)("spotify:status", v.clone());
            if let Some(b) = self.inner.broadcast.lock().clone() {
                b(&json!({ "t": "spotify", "status": v }).to_string());
            }
        }
    }

    fn save(&self) {
        let st = self.inner.stored.lock().clone();
        if let Some(dir) = self.inner.file.parent() {
            let _ = std::fs::create_dir_all(dir);
        }
        let _ = std::fs::write(&self.inner.file, serde_json::to_string_pretty(&st).unwrap_or_default());
    }

    /// Client ID in use: the one entered in settings, else the built-in one.
    pub fn client_id(&self) -> String {
        effective_id(&self.inner.stored.lock())
    }

    /// Override the built-in Client ID. Empty string goes back to the built-in one.
    pub fn set_client_id(&self, client_id: &str) -> Result<SpotifyStatus, String> {
        let id = client_id.trim().to_string();
        if !id.is_empty() && !(id.len() >= 16 && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric())) {
            return Err("That doesn't look like a Spotify Client ID (32 letters and numbers).".into());
        }
        let changed = {
            let mut st = self.inner.stored.lock();
            let new = Stored { client_id: id.clone(), ..Default::default() };
            let changed = effective_id(&st) != effective_id(&new);
            if changed {
                *st = new;
            } else {
                st.client_id = id.clone();
            }
            changed
        };
        if changed {
            *self.inner.token.lock() = None;
            self.save();
            self.update_status(|s| {
                *s = SpotifyStatus { configured: true, ..Default::default() };
            });
        } else {
            self.save();
        }
        Ok(self.status())
    }

    pub fn disconnect(&self) -> SpotifyStatus {
        self.inner.connect_gen.fetch_add(1, Ordering::SeqCst);
        {
            let mut st = self.inner.stored.lock();
            st.refresh_token = None;
            st.user = None;
            st.user_id = None;
        }
        *self.inner.token.lock() = None;
        *self.inner.media.ext.lock() = None;
        self.save();
        self.update_status(|s| *s = SpotifyStatus { configured: true, ..Default::default() });
        self.status()
    }

    // ------------------------------------------------------------------------- sign-in

    /// Open the browser to Spotify's consent page and wait (up to 3 minutes) for the redirect.
    /// A second call cancels the first.
    pub async fn connect(&self) -> Result<SpotifyStatus, String> {
        let client_id = self.client_id();
        let gen = self.inner.connect_gen.fetch_add(1, Ordering::SeqCst) + 1;

        // The previous attempt (if any) notices the new generation within 300 ms and frees the port.
        let mut listener = None;
        for _ in 0..10 {
            match tokio::net::TcpListener::bind(("127.0.0.1", CALLBACK_PORT)).await {
                Ok(l) => {
                    listener = Some(l);
                    break;
                }
                Err(_) => tokio::time::sleep(Duration::from_millis(200)).await,
            }
        }
        let listener = listener.ok_or_else(|| {
            format!("Port {CALLBACK_PORT} on this PC is busy, so Spotify can't send the sign-in back. Close whatever uses it and try again.")
        })?;

        let verifier = random_string(64);
        let challenge = b64url(&sha2::Sha256::digest(verifier.as_bytes()));
        let state = random_string(24);
        let url = format!(
            "https://accounts.spotify.com/authorize?client_id={}&response_type=code&redirect_uri={}&code_challenge_method=S256&code_challenge={}&scope={}&state={}",
            urlencoding::encode(&client_id),
            urlencoding::encode(REDIRECT_URI),
            challenge,
            urlencoding::encode(SCOPES),
            state
        );
        crate::open_url(&url)?;

        let deadline = tokio::time::Instant::now() + CONNECT_TIMEOUT;
        let code = loop {
            if self.inner.connect_gen.load(Ordering::SeqCst) != gen {
                return Err("Cancelled.".into());
            }
            if tokio::time::Instant::now() >= deadline {
                return Err("Timed out waiting for Spotify sign-in (3 minutes). Try again.".into());
            }
            let Ok(Ok((mut sock, _))) = tokio::time::timeout(Duration::from_millis(300), listener.accept()).await else {
                continue;
            };
            let mut buf = vec![0u8; 8192];
            let mut n = 0;
            while n < buf.len() {
                match tokio::time::timeout(Duration::from_secs(3), sock.read(&mut buf[n..])).await {
                    Ok(Ok(0)) | Err(_) | Ok(Err(_)) => break,
                    Ok(Ok(k)) => {
                        n += k;
                        if buf[..n].windows(4).any(|w| w == b"\r\n\r\n") {
                            break;
                        }
                    }
                }
            }
            let req = String::from_utf8_lossy(&buf[..n]).to_string();
            let path = req.split_whitespace().nth(1).unwrap_or("").to_string();
            if !path.starts_with("/callback") {
                let _ = sock.write_all(b"HTTP/1.1 404 Not Found\r\nContent-Length: 0\r\nConnection: close\r\n\r\n").await;
                continue;
            }
            let query = path.split_once('?').map(|x| x.1).unwrap_or("");
            let mut q = std::collections::HashMap::new();
            for pair in query.split('&') {
                if let Some((k, v)) = pair.split_once('=') {
                    q.insert(k.to_string(), urlencoding::decode(v).map(|c| c.into_owned()).unwrap_or_default());
                }
            }
            let (ok, msg, result) = if q.get("state").map(|s| s.as_str()) != Some(state.as_str()) {
                (false, "This sign-in link is out of date. Go back to Lyricverse and press Connect again.", None)
            } else if let Some(err) = q.get("error") {
                let m = if err == "access_denied" { "You said no on Spotify's page, so nothing was connected." } else { "Spotify said no. Go back to Lyricverse and try again." };
                (false, m, Some(Err(if err == "access_denied" { "Spotify access was declined.".to_string() } else { format!("Spotify sign-in failed: {err}") })))
            } else if let Some(c) = q.get("code") {
                (true, "Spotify is connected. You can close this tab and go back to Lyricverse.", Some(Ok(c.clone())))
            } else {
                (false, "Something was missing from Spotify's reply. Try again.", None)
            };
            let html = callback_page(ok, msg);
            let resp = format!(
                "HTTP/1.1 200 OK\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{}",
                html.len(),
                html
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.flush().await;
            match result {
                Some(Ok(c)) => break c,
                Some(Err(e)) => return Err(e),
                None => continue,
            }
        };
        drop(listener);

        // Exchange the code.
        let t0 = now_ms();
        let resp = self
            .inner
            .http
            .post("https://accounts.spotify.com/api/token")
            .form(&[
                ("grant_type", "authorization_code"),
                ("code", code.as_str()),
                ("redirect_uri", REDIRECT_URI),
                ("client_id", client_id.as_str()),
                ("code_verifier", verifier.as_str()),
            ])
            .send()
            .await
            .map_err(|e| format!("Can't reach Spotify (offline or network problem): {e}"))?;
        let status = resp.status();
        let v: Value = resp.json().await.unwrap_or(Value::Null);
        if !status.is_success() {
            let desc = s(&v, "error_description");
            return Err(format!("Spotify sign-in failed: {}", if desc.is_empty() { s(&v, "error") } else { desc }));
        }
        let access = s(&v, "access_token");
        let refresh = s(&v, "refresh_token");
        let expires = v.get("expires_in").and_then(|e| e.as_i64()).unwrap_or(3600);
        if access.is_empty() || refresh.is_empty() {
            return Err("Spotify sign-in failed: no token in the reply.".into());
        }
        *self.inner.token.lock() = Some((access, t0 + expires * 1000));
        self.inner.stored.lock().refresh_token = Some(refresh);
        self.save();
        self.update_status(|s| {
            s.configured = true;
            s.connected = true;
            s.premium = true;
        });
        self.load_profile().await.map_err(|e| e.user_text())?;
        Ok(self.status())
    }

    async fn load_profile(&self) -> Result<(), ApiErr> {
        let me = self.api(Method::GET, "/me", &[], None).await?.unwrap_or(Value::Null);
        let name = Some(s(&me, "display_name")).filter(|n| !n.is_empty()).or_else(|| Some(s(&me, "id")).filter(|n| !n.is_empty()));
        let id = Some(s(&me, "id")).filter(|n| !n.is_empty());
        // `product` was removed from /me for development-mode apps in Feb 2026. When it's
        // missing we assume Premium until a playback call says otherwise.
        let product = me.get("product").and_then(|p| p.as_str()).map(|p| p.to_string());
        {
            let mut st = self.inner.stored.lock();
            st.user = name.clone();
            st.user_id = id;
        }
        self.save();
        self.update_status(|s| {
            s.user = name;
            s.connected = true;
            if let Some(p) = product {
                s.premium = p == "premium";
            }
        });
        Ok(())
    }

    // ------------------------------------------------------------------------- tokens + requests

    async fn access_token(&self) -> Result<String, ApiErr> {
        if let Some((t, exp)) = self.inner.token.lock().clone() {
            if exp - now_ms() > 60_000 {
                return Ok(t);
            }
        }
        let _g = self.inner.refresh_lock.lock().await;
        if let Some((t, exp)) = self.inner.token.lock().clone() {
            if exp - now_ms() > 60_000 {
                return Ok(t);
            }
        }
        let (client_id, refresh) = {
            let st = self.inner.stored.lock();
            (effective_id(&st), st.refresh_token.clone())
        };
        let Some(refresh) = refresh else {
            return Err(ApiErr::local("Spotify isn't connected."));
        };
        let t0 = now_ms();
        let resp = self
            .inner
            .http
            .post("https://accounts.spotify.com/api/token")
            .form(&[("grant_type", "refresh_token"), ("refresh_token", refresh.as_str()), ("client_id", client_id.as_str())])
            .send()
            .await
            .map_err(|e| ApiErr::local(&format!("Can't reach Spotify (offline or network problem): {e}")))?;
        let status = resp.status().as_u16();
        let v: Value = resp.json().await.unwrap_or(Value::Null);
        if status == 400 || status == 401 {
            // invalid_grant: revoked, expired (refresh tokens last 180 days), or the Client ID
            // changed. Not a crash: forget the token, report connected:false, UI shows "Reconnect".
            log::info!("spotify: refresh refused ({}), signed out", s(&v, "error"));
            drop(_g);
            self.disconnect();
            return Err(ApiErr::local("Spotify sign-in expired. Reconnect Spotify."));
        }
        if status >= 300 {
            return Err(ApiErr { status, reason: s(&v, "error"), message: s(&v, "error_description") });
        }
        let access = s(&v, "access_token");
        let expires = v.get("expires_in").and_then(|e| e.as_i64()).unwrap_or(3600);
        let new_refresh = s(&v, "refresh_token");
        if !new_refresh.is_empty() && new_refresh != refresh {
            self.inner.stored.lock().refresh_token = Some(new_refresh);
            self.save();
        }
        *self.inner.token.lock() = Some((access.clone(), t0 + expires * 1000));
        Ok(access)
    }

    /// One Web API call. Refreshes the token on 401 (once), records 429 Retry-After.
    /// Returns the JSON body, or None for empty replies (204 etc.).
    async fn api(&self, method: Method, path: &str, query: &[(&str, String)], body: Option<Value>) -> Result<Option<Value>, ApiErr> {
        let wait = self.inner.backoff_until.load(Ordering::Relaxed) - now_ms();
        if wait > 0 {
            return Err(ApiErr { status: 429, reason: String::new(), message: format!("Spotify asked to slow down. Try again in {} s.", (wait + 999) / 1000) });
        }
        for attempt in 0..2 {
            let token = self.access_token().await?;
            let mut rb = self.inner.http.request(method.clone(), format!("{API}{path}")).bearer_auth(&token).query(query);
            rb = match &body {
                Some(b) => rb.json(b),
                None if method == Method::PUT || method == Method::POST || method == Method::DELETE => rb.header("Content-Length", "0"),
                None => rb,
            };
            let resp = rb.send().await.map_err(|e| ApiErr::local(&format!("Can't reach Spotify (offline or network problem): {e}")))?;
            let status = resp.status().as_u16();
            if status == 401 && attempt == 0 {
                *self.inner.token.lock() = None;
                continue;
            }
            if status == 429 {
                let secs = resp.headers().get("retry-after").and_then(|h| h.to_str().ok()).and_then(|h| h.trim().parse::<i64>().ok()).unwrap_or(5);
                self.inner.backoff_until.store(now_ms() + secs.clamp(1, 3600) * 1000, Ordering::Relaxed);
                return Err(ApiErr { status, reason: String::new(), message: format!("Spotify asked to slow down. Try again in {secs} s.") });
            }
            let text = resp.text().await.unwrap_or_default();
            let v: Option<Value> = if text.trim().is_empty() { None } else { serde_json::from_str(&text).ok() };
            if status >= 300 {
                let e = v.as_ref().and_then(|v| v.get("error")).cloned().unwrap_or(Value::Null);
                let (reason, message) = match &e {
                    Value::Object(_) => (s(&e, "reason"), s(&e, "message")),
                    Value::String(m) => (String::new(), m.clone()),
                    _ => (String::new(), String::new()),
                };
                let err = ApiErr { status, reason, message };
                if err.user_text() == PREMIUM_MSG {
                    self.update_status(|s| s.premium = false);
                }
                return Err(err);
            }
            return Ok(v);
        }
        Err(ApiErr::local("Spotify sign-in expired. Press Connect again."))
    }

    async fn get(&self, path: &str, query: &[(&str, String)]) -> Result<Value, ApiErr> {
        Ok(self.api(Method::GET, path, query, None).await?.unwrap_or(Value::Null))
    }

    // ------------------------------------------------------------------------- polling

    /// GET /me/player: shuffle, repeat, current track and an accurate position sample.
    async fn poll_player(&self) -> Result<(), ApiErr> {
        let sent = now_ms();
        let v = self.api(Method::GET, "/me/player", &[], None).await?;
        let recv = now_ms();
        let Some(v) = v else {
            *self.inner.media.ext.lock() = None;
            return Ok(());
        };
        let shuffle = v.get("shuffle_state").and_then(|x| x.as_bool()).unwrap_or(false);
        let repeat = Some(s(&v, "repeat_state")).filter(|r| !r.is_empty()).unwrap_or_else(|| "off".into());
        let item = v.get("item").cloned().unwrap_or(Value::Null);
        let playing = v.get("is_playing").and_then(|x| x.as_bool()).unwrap_or(false);
        if let Some(p) = v.get("progress_ms").and_then(|p| p.as_i64()) {
            // `progress_ms` is the position when the server answered; the middle of the round
            // trip is the best local estimate of that moment. (The reply's `timestamp` field is
            // when playback state last *changed*, not when progress was measured.)
            *self.inner.media.ext.lock() = Some(ExtClock {
                title: s(&item, "name"),
                duration_ms: item.get("duration_ms").and_then(|d| d.as_i64()).unwrap_or(0),
                position_ms: p,
                at_ms: sent + (recv - sent) / 2,
                playing,
            });
        }
        let id = Some(s(&item, "id")).filter(|i| !i.is_empty() && s(&item, "type") == "track");
        let changed = *self.inner.track_id.lock() != id;
        let mut liked = self.status().liked;
        if changed {
            *self.inner.track_id.lock() = id.clone();
            liked = match &id {
                Some(id) => self.is_saved(id).await.ok(),
                None => None,
            };
        }
        self.update_status(|s| {
            s.shuffle = shuffle;
            s.repeat = repeat;
            s.liked = liked;
        });
        Ok(())
    }

    async fn is_saved(&self, track_id: &str) -> Result<bool, ApiErr> {
        let uri = format!("spotify:track:{track_id}");
        let v = match self.get("/me/library/contains", &[("uris", uri)]).await {
            Ok(v) => v,
            Err(e) if e.status == 404 || e.status == 400 => self.get("/me/tracks/contains", &[("ids", track_id.to_string())]).await?,
            Err(e) => return Err(e),
        };
        Ok(v.as_array().and_then(|a| a.first()).and_then(|b| b.as_bool()).unwrap_or(false))
    }

    // ------------------------------------------------------------------------- commands

    pub async fn play(&self, uri: &str, context_uri: Option<&str>) -> Result<(), String> {
        let is_track = uri.starts_with("spotify:track:") || uri.starts_with("spotify:episode:");
        let ctx = context_uri.filter(|c| !c.is_empty());
        let body = if !is_track {
            json!({ "context_uri": uri })
        } else {
            match ctx {
                Some(c) if !c.starts_with("spotify:artist:") => json!({ "context_uri": c, "offset": { "uri": uri } }),
                _ => json!({ "uris": [uri] }),
            }
        };
        match self.api(Method::PUT, "/me/player/play", &[], Some(body.clone())).await {
            Ok(_) => {}
            Err(e) if e.status == 404 => {
                // No active device: find Spotify on this PC and start there.
                let dev = self.local_device().await.map_err(|e| e.user_text())?;
                let Some(dev) = dev else {
                    return Err("Open Spotify on this PC first, then try again.".into());
                };
                self.api(Method::PUT, "/me/player/play", &[("device_id", dev)], Some(body)).await.map_err(|e| e.user_text())?;
            }
            Err(e) => return Err(e.user_text()),
        }
        self.update_status(|s| s.premium = true);
        Ok(())
    }

    /// The Spotify app on this PC (by name), else any computer, else the first device.
    async fn local_device(&self) -> Result<Option<String>, ApiErr> {
        let v = self.get("/me/player/devices", &[]).await?;
        let list = v.get("devices").and_then(|d| d.as_array()).cloned().unwrap_or_default();
        let pc = crate::phone::pc_name().to_lowercase();
        let usable: Vec<&Value> = list.iter().filter(|d| !d.get("is_restricted").and_then(|r| r.as_bool()).unwrap_or(false)).collect();
        let pick = usable
            .iter()
            .find(|d| s(d, "name").to_lowercase() == pc)
            .or_else(|| usable.iter().find(|d| s(d, "type").eq_ignore_ascii_case("computer")))
            .or_else(|| usable.first());
        Ok(pick.map(|d| s(d, "id")).filter(|i| !i.is_empty()))
    }

    pub async fn queue(&self, uri: &str) -> Result<(), String> {
        self.api(Method::POST, "/me/player/queue", &[("uri", uri.to_string())], None).await.map(|_| ()).map_err(|e| e.user_text())
    }

    pub async fn shuffle(&self, on: bool) -> Result<(), String> {
        self.api(Method::PUT, "/me/player/shuffle", &[("state", on.to_string())], None).await.map_err(|e| e.user_text())?;
        self.update_status(|s| s.shuffle = on);
        Ok(())
    }

    pub async fn repeat(&self, mode: &str) -> Result<(), String> {
        if !["off", "track", "context"].contains(&mode) {
            return Err(format!("Unknown repeat mode {mode}"));
        }
        self.api(Method::PUT, "/me/player/repeat", &[("state", mode.to_string())], None).await.map_err(|e| e.user_text())?;
        let m = mode.to_string();
        self.update_status(|s| s.repeat = m);
        Ok(())
    }

    /// Like/unlike the current Spotify track.
    pub async fn like(&self, on: bool) -> Result<(), String> {
        if self.inner.track_id.lock().is_none() {
            let _ = self.poll_player().await;
        }
        let Some(id) = self.inner.track_id.lock().clone() else {
            return Err("Nothing is playing on Spotify.".into());
        };
        let method = if on { Method::PUT } else { Method::DELETE };
        let uri = format!("spotify:track:{id}");
        match self.api(method.clone(), "/me/library", &[("uris", uri)], None).await {
            Ok(_) => {}
            Err(e) if e.status == 404 || e.status == 400 => {
                // Older API shape.
                self.api(method, "/me/tracks", &[("ids", id.clone())], None).await.map_err(|e| e.user_text())?;
            }
            Err(e) => return Err(e.user_text()),
        }
        self.update_status(|s| s.liked = Some(on));
        Ok(())
    }

    // ------------------------------------------------------------------------- library

    pub async fn lib(&self, req: LibRequest) -> Result<LibResult, String> {
        self.lib_inner(req).await.map_err(|e| e.user_text())
    }

    async fn lib_inner(&self, req: LibRequest) -> Result<LibResult, ApiErr> {
        match req {
            LibRequest::Home => {
                let (q1, q2) = ([("limit", "30".to_string())], [("limit", "20".to_string())]);
                let (recent, lists) = tokio::join!(self.get("/me/player/recently-played", &q1), self.get("/me/playlists", &q2));
                let mut items: Vec<LibItem> = Vec::new();
                if let Ok(lists) = &lists {
                    items.extend(lists.get("items").and_then(|i| i.as_array()).into_iter().flatten().filter_map(playlist_item).take(12));
                }
                if let Ok(r) = &recent {
                    let tracks = r.get("items").and_then(|i| i.as_array()).into_iter().flatten().filter_map(|e| track_item(&e["track"], None));
                    items.extend(dedupe(tracks.collect()).into_iter().take(12));
                }
                if items.is_empty() {
                    if let (Err(e), _) | (_, Err(e)) = (recent, lists) {
                        return Err(e);
                    }
                }
                Ok(LibResult { title: "Home".into(), items, next: None, context_uri: None })
            }
            LibRequest::Playlists { offset } => {
                let off = offset.unwrap_or(0);
                let v = self.get("/me/playlists", &[("limit", "50".into()), ("offset", off.to_string())]).await?;
                let items = v.get("items").and_then(|i| i.as_array()).into_iter().flatten().filter_map(playlist_item).collect();
                Ok(LibResult { title: "Playlists".into(), items, next: next_offset(&v, off, 50), context_uri: None })
            }
            LibRequest::Playlist { id, offset } => {
                let off = offset.unwrap_or(0);
                let q = [("limit", "100".to_string()), ("offset", off.to_string()), ("additional_types", "track".to_string())];
                let items_path = format!("/playlists/{id}/items");
                let meta_path = format!("/playlists/{id}");
                let meta_q = [("fields", "name,uri,images".to_string())];
                let (page, meta) = tokio::join!(self.get(&items_path, &q), self.get(&meta_path, &meta_q));
                let page = match page {
                    Ok(p) => p,
                    // Older API shape.
                    Err(e) if e.status == 404 => self.get(&format!("/playlists/{id}/tracks"), &q).await?,
                    Err(e) if e.status == 403 => {
                        return Err(ApiErr::local("Spotify only lets this app list songs in playlists you own. You can still play the whole playlist."))
                    }
                    Err(e) => return Err(e),
                };
                let meta = meta.unwrap_or(Value::Null);
                let cover = pick_image(meta.get("images"));
                let items = page
                    .get("items")
                    .and_then(|i| i.as_array())
                    .into_iter()
                    .flatten()
                    .filter_map(|e| track_item(e.get("item").filter(|x| !x.is_null()).or_else(|| e.get("track")).unwrap_or(&Value::Null), cover.as_ref()))
                    .collect();
                let title = Some(s(&meta, "name")).filter(|n| !n.is_empty()).unwrap_or_else(|| "Playlist".into());
                Ok(LibResult { title, items, next: next_offset(&page, off, 100), context_uri: Some(format!("spotify:playlist:{id}")) })
            }
            LibRequest::Album { id } => {
                let v = self.get(&format!("/albums/{id}"), &[]).await?;
                let cover = pick_image(v.get("images"));
                let album_artists = artists(&v);
                let items = v
                    .get("tracks")
                    .and_then(|t| t.get("items"))
                    .and_then(|i| i.as_array())
                    .into_iter()
                    .flatten()
                    .filter_map(|t| {
                        let mut it = track_item(t, cover.as_ref())?;
                        if it.sub.is_empty() {
                            it.sub = album_artists.clone();
                        }
                        Some(it)
                    })
                    .collect();
                Ok(LibResult { title: s(&v, "name"), items, next: None, context_uri: Some(s(&v, "uri")).filter(|u| !u.is_empty()) })
            }
            LibRequest::Liked { offset } => {
                let off = offset.unwrap_or(0);
                let v = self.get("/me/tracks", &[("limit", "50".into()), ("offset", off.to_string())]).await?;
                let items = v.get("items").and_then(|i| i.as_array()).into_iter().flatten().filter_map(|e| track_item(&e["track"], None)).collect();
                let ctx = self.inner.stored.lock().user_id.clone().map(|u| format!("spotify:user:{u}:collection"));
                Ok(LibResult { title: "Liked Songs".into(), items, next: next_offset(&v, off, 50), context_uri: ctx })
            }
            LibRequest::Recent => {
                let v = self.get("/me/player/recently-played", &[("limit", "50".into())]).await?;
                let items = v.get("items").and_then(|i| i.as_array()).into_iter().flatten().filter_map(|e| track_item(&e["track"], None)).collect();
                Ok(LibResult { title: "Recently played".into(), items: dedupe(items), next: None, context_uri: None })
            }
            LibRequest::Queue => {
                let v = self.get("/me/player/queue", &[]).await?;
                let mut items: Vec<LibItem> = Vec::new();
                if let Some(c) = v.get("currently_playing").and_then(|c| track_item(c, None)) {
                    items.push(c);
                }
                items.extend(v.get("queue").and_then(|q| q.as_array()).into_iter().flatten().filter_map(|t| track_item(t, None)));
                Ok(LibResult { title: "Up next".into(), items, next: None, context_uri: None })
            }
            LibRequest::Search { q } => {
                let q = q.trim().to_string();
                if q.is_empty() {
                    return Ok(LibResult { title: "Search".into(), items: vec![], next: None, context_uri: None });
                }
                // Search limit is 10 per type since Feb 2026.
                let v = self.get("/search", &[("q", q.clone()), ("type", "track,artist,album,playlist".into()), ("limit", "10".into())]).await?;
                let list = |k: &str| v.get(k).and_then(|x| x.get("items")).and_then(|i| i.as_array()).cloned().unwrap_or_default();
                let mut items: Vec<LibItem> = Vec::new();
                items.extend(list("tracks").iter().filter_map(|t| track_item(t, None)));
                items.extend(list("artists").iter().filter_map(artist_item).take(4));
                items.extend(list("albums").iter().filter_map(album_item).take(6));
                items.extend(list("playlists").iter().filter_map(playlist_item).take(6));
                Ok(LibResult { title: format!("“{q}”"), items, next: None, context_uri: None })
            }
        }
    }
}

fn callback_page(ok: bool, msg: &str) -> String {
    let (mark, color) = if ok { ("Connected", "#d4f04c") } else { ("Not connected", "#ff4fa3") };
    format!(
        r#"<!doctype html><html><head><meta charset="utf-8"><title>Lyricverse · Spotify</title>
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>html,body{{margin:0;height:100%;background:#150c2c;color:#f3efff;font-family:system-ui,Segoe UI,sans-serif}}
main{{height:100%;display:grid;place-items:center;text-align:center;padding:24px;box-sizing:border-box}}
h1{{font-size:44px;margin:0 0 12px;color:{color};letter-spacing:-.02em}}p{{color:#a497c9;font-size:18px;max-width:440px;line-height:1.5;margin:0 auto}}
small{{display:block;margin-top:28px;color:#5a1fd1;font-weight:700;letter-spacing:.2em;text-transform:uppercase}}</style></head>
<body><main><div><h1>{mark}</h1><p>{msg}</p><small>Lyricverse</small></div></main></body></html>"#
    )
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn images() {
        let v = json!([{"url":"a","width":640},{"url":"b","width":300},{"url":"c","width":64},{"url":"d","width":32}]);
        assert_eq!(pick_image(Some(&v)).as_deref(), Some("c"));
        let v = json!([{"url":"x","width":null}]);
        assert_eq!(pick_image(Some(&v)).as_deref(), Some("x"));
    }
    #[test]
    fn lib_request_shape() {
        let r: LibRequest = serde_json::from_str(r#"{"kind":"playlist","id":"abc","offset":100}"#).unwrap();
        assert!(matches!(r, LibRequest::Playlist { ref id, offset: Some(100) } if id == "abc"));
        let r: LibRequest = serde_json::from_str(r#"{"kind":"home"}"#).unwrap();
        assert!(matches!(r, LibRequest::Home));
    }
    #[test]
    fn pkce() {
        // RFC 7636 appendix B example.
        let c = b64url(&sha2::Sha256::digest(b"dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"));
        assert_eq!(c, "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM");
    }
}
