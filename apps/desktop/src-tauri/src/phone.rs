//! Phone server: HTTP + WebSocket on 0.0.0.0:7531 (falls back to 7532..7539).
//! GET /hello -> {app, pcName, version, protocol}; /ws speaks packages/shared/src/protocol.ts.

use crate::media::MediaHandle;
use crate::spotify::Spotify;
use crate::types::{Emitter, LibRequest, PairingInfo, PhoneClient};
use crate::volume::VolumeHandle;
use axum::extract::ws::{Message, WebSocket, WebSocketUpgrade};
use axum::extract::State;
use axum::http::header;
use axum::response::IntoResponse;
use axum::routing::get;
use axum::Router;
use futures_util::{SinkExt, StreamExt};
use parking_lot::{Mutex, RwLock};
use serde_json::{json, Value};
use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU16, AtomicU32, Ordering};
use std::sync::Arc;
use std::time::Duration;
use tokio::sync::mpsc;

pub const PROTOCOL: u32 = 1;
pub const BASE_PORT: u16 = 7531;

struct Client {
    device: String,
    tx: mpsc::UnboundedSender<String>,
}

pub struct Hub {
    clients: Mutex<HashMap<u32, Client>>,
    next_id: AtomicU32,
    pin: RwLock<String>,
    port: AtomicU16,
    pairing_file: PathBuf,
    pub version: String,
    emit: Emitter,
    media: MediaHandle,
    volume: VolumeHandle,
    spotify: Spotify,
}

fn random_pin() -> String {
    format!("{:06}", rand::random_range(0..1_000_000u32))
}

fn load_or_create_pin(path: &PathBuf) -> String {
    if let Ok(s) = std::fs::read_to_string(path) {
        if let Ok(v) = serde_json::from_str::<Value>(&s) {
            if let Some(p) = v.get("pin").and_then(|p| p.as_str()) {
                if p.len() == 6 && p.chars().all(|c| c.is_ascii_digit()) {
                    return p.to_string();
                }
            }
        }
    }
    let pin = random_pin();
    save_pin(path, &pin);
    pin
}

fn save_pin(path: &PathBuf, pin: &str) {
    if let Some(dir) = path.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    let _ = std::fs::write(path, serde_json::to_string_pretty(&json!({ "pin": pin })).unwrap_or_default());
}

pub fn pc_name() -> String {
    std::env::var("COMPUTERNAME")
        .ok()
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "PC".into())
}

/// LAN IPv4 addresses, best first (192.168.x, then 10.x, then 172.16-31.x, then others).
pub fn lan_ips() -> Vec<String> {
    let list = local_ip_address::list_afinet_netifas().unwrap_or_default();
    let virtual_words = [
        "vethernet", "virtualbox", "vmware", "hyper-v", "wsl", "loopback", "bluetooth", "docker", "vbox", "npcap",
        "pseudo", "teredo", "isatap",
    ];
    let mut good = Vec::new();
    let mut fallback = Vec::new();
    for (name, ip) in list {
        let std::net::IpAddr::V4(v4) = ip else { continue };
        if v4.is_loopback() || v4.is_link_local() || v4.is_unspecified() {
            continue;
        }
        let lname = name.to_lowercase();
        if virtual_words.iter().any(|w| lname.contains(w)) {
            fallback.push(v4);
        } else {
            good.push(v4);
        }
    }
    if good.is_empty() {
        good = fallback;
    }
    let rank = |ip: &std::net::Ipv4Addr| {
        let o = ip.octets();
        if o[0] == 192 && o[1] == 168 {
            0
        } else if o[0] == 10 {
            1
        } else if o[0] == 172 && (16..=31).contains(&o[1]) {
            2
        } else {
            3
        }
    };
    good.sort_by_key(rank);
    let mut out: Vec<String> = good.iter().map(|i| i.to_string()).collect();
    out.dedup();
    out
}

impl Hub {
    pub fn new(config_dir: PathBuf, version: String, emit: Emitter, media: MediaHandle, volume: VolumeHandle, spotify: Spotify) -> Arc<Self> {
        let pairing_file = config_dir.join("pairing.json");
        let pin = load_or_create_pin(&pairing_file);
        Arc::new(Hub {
            clients: Mutex::new(HashMap::new()),
            next_id: AtomicU32::new(1),
            pin: RwLock::new(pin),
            port: AtomicU16::new(0),
            pairing_file,
            version,
            emit,
            media,
            volume,
            spotify,
        })
    }

    pub fn port(&self) -> u16 {
        self.port.load(Ordering::Relaxed)
    }

    pub fn broadcast(&self, json: &str) {
        for c in self.clients.lock().values() {
            let _ = c.tx.send(json.to_string());
        }
    }

    pub fn send(&self, client_id: u32, json: &str) -> bool {
        self.clients.lock().get(&client_id).map(|c| c.tx.send(json.to_string()).is_ok()).unwrap_or(false)
    }

    pub fn clients(&self) -> Vec<PhoneClient> {
        let mut v: Vec<PhoneClient> = self
            .clients
            .lock()
            .iter()
            .map(|(id, c)| PhoneClient { client_id: *id, device: c.device.clone() })
            .collect();
        v.sort_by_key(|c| c.client_id);
        v
    }

    pub fn pairing_info(&self) -> PairingInfo {
        let pc = pc_name();
        let ips = lan_ips();
        let port = self.port();
        let pin = self.pin.read().clone();
        let host = ips.first().cloned().unwrap_or_else(|| "127.0.0.1".into());
        let deep_link = format!("lyricverse://pair?h={}&p={}&k={}&n={}", host, port, pin, urlencoding::encode(&pc));
        PairingInfo { pc_name: pc, ips, port, pin, deep_link }
    }

    /// New random PIN; disconnects every phone.
    pub fn reset_pin(&self) -> PairingInfo {
        let pin = random_pin();
        save_pin(&self.pairing_file, &pin);
        *self.pin.write() = pin;
        // Dropping the senders makes each writer task close its socket.
        self.clients.lock().clear();
        self.pairing_info()
    }
}

pub async fn serve(hub: Arc<Hub>) -> Result<u16, String> {
    let mut listener = None;
    for port in BASE_PORT..=BASE_PORT + 8 {
        if let Ok(l) = tokio::net::TcpListener::bind(("0.0.0.0", port)).await {
            listener = Some((l, port));
            break;
        }
    }
    let (listener, port) = listener.ok_or("ports 7531-7539 are all busy")?;
    hub.port.store(port, Ordering::Relaxed);
    let app = Router::new().route("/hello", get(hello)).route("/ws", get(ws)).with_state(hub);
    tokio::spawn(async move {
        if let Err(e) = axum::serve(listener, app).await {
            log::error!("phone server stopped: {e}");
        }
    });
    Ok(port)
}

async fn hello(State(hub): State<Arc<Hub>>) -> impl IntoResponse {
    (
        [(header::ACCESS_CONTROL_ALLOW_ORIGIN, "*"), (header::CACHE_CONTROL, "no-store")],
        axum::Json(json!({
            "app": "lyricverse",
            "pcName": pc_name(),
            "version": hub.version,
            "protocol": PROTOCOL,
        })),
    )
}

async fn ws(State(hub): State<Arc<Hub>>, up: WebSocketUpgrade) -> impl IntoResponse {
    up.on_upgrade(move |socket| handle_socket(hub, socket))
}

fn err_msg(code: &str, message: &str) -> String {
    json!({ "t": "error", "code": code, "message": message }).to_string()
}

async fn handle_socket(hub: Arc<Hub>, socket: WebSocket) {
    let (mut sink, mut stream) = socket.split();

    // 1. First message must be hello with the right pin.
    let first = tokio::time::timeout(Duration::from_secs(10), async {
        while let Some(Ok(m)) = stream.next().await {
            match m {
                Message::Text(t) => return Some(t.to_string()),
                Message::Close(_) => return None,
                _ => continue,
            }
        }
        None
    })
    .await
    .ok()
    .flatten();
    let Some(first) = first else { return };
    let hello: Value = serde_json::from_str(&first).unwrap_or(Value::Null);
    if hello.get("t").and_then(|t| t.as_str()) != Some("hello") {
        let _ = sink.send(Message::Text(err_msg("protocol", "first message must be hello").into())).await;
        let _ = sink.close().await;
        return;
    }
    let pin = hello.get("pin").map(|p| match p {
        Value::String(s) => s.trim().to_string(),
        Value::Number(n) => format!("{:06}", n.as_u64().unwrap_or(0)),
        _ => String::new(),
    });
    if pin.as_deref() != Some(hub.pin.read().as_str()) {
        let _ = sink.send(Message::Text(err_msg("bad-pin", "Wrong pairing code").into())).await;
        let _ = sink.close().await;
        return;
    }
    let device = hello.get("device").and_then(|d| d.as_str()).unwrap_or("Phone").to_string();

    // 2. Register.
    let id = hub.next_id.fetch_add(1, Ordering::Relaxed);
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    hub.clients.lock().insert(id, Client { device: device.clone(), tx: tx.clone() });
    (hub.emit)("phone:connected", json!({ "clientId": id, "device": device }));
    // Spotify link state, sent shortly after so it lands after the UI's welcome/state.
    {
        let tx = tx.clone();
        let st = hub.spotify.status();
        tokio::spawn(async move {
            tokio::time::sleep(Duration::from_millis(400)).await;
            let _ = tx.send(json!({ "t": "spotify", "status": st }).to_string());
        });
    }

    let mut writer = tokio::spawn(async move {
        while let Some(msg) = rx.recv().await {
            if sink.send(Message::Text(msg.into())).await.is_err() {
                return;
            }
        }
        let _ = sink.close().await;
    });

    // 3. Read loop.
    loop {
        tokio::select! {
            _ = &mut writer => break,
            m = stream.next() => {
                let Some(Ok(m)) = m else { break };
                let text = match m {
                    Message::Text(t) => t.to_string(),
                    Message::Close(_) => break,
                    _ => continue,
                };
                let Ok(v) = serde_json::from_str::<Value>(&text) else { continue };
                handle_msg(&hub, id, &tx, v).await;
            }
        }
    }
    writer.abort();
    hub.clients.lock().remove(&id);
    (hub.emit)("phone:disconnected", json!({ "clientId": id }));
}

async fn handle_msg(hub: &Arc<Hub>, id: u32, tx: &mpsc::UnboundedSender<String>, v: Value) {
    let t = v.get("t").and_then(|t| t.as_str()).unwrap_or("");
    let target = v.get("target").and_then(|t| t.as_str()).unwrap_or("master").to_string();
    match t {
        "ping" => {
            let _ = tx.send(json!({ "t": "pong" }).to_string());
        }
        "hello" => {}
        "transport" => {
            let action = v.get("action").and_then(|a| a.as_str()).unwrap_or("").to_string();
            let media = hub.media.clone();
            tokio::spawn(async move {
                let _ = media.command(&action).await;
            });
        }
        "seek" => {
            let ms = v.get("ms").and_then(|m| m.as_f64()).unwrap_or(0.0) as i64;
            let media = hub.media.clone();
            tokio::spawn(async move {
                let _ = media.seek(ms).await;
            });
        }
        "volume" => {
            if let Some(level) = v.get("level").and_then(|l| l.as_f64()) {
                hub.volume.set(level as f32, &target);
            }
        }
        "mute" => {
            if let Some(m) = v.get("muted").and_then(|m| m.as_bool()) {
                hub.volume.mute(m, &target);
            }
        }
        // Spotify: handled here, never forwarded to the UI.
        "lib" => {
            let rid = v.get("rid").cloned().unwrap_or(Value::Null);
            let req = v.get("req").cloned().map(serde_json::from_value::<LibRequest>);
            let sp = hub.spotify.clone();
            let tx = tx.clone();
            tokio::spawn(async move {
                let reply = match req {
                    Some(Ok(req)) => match sp.lib(req).await {
                        Ok(r) => json!({ "t": "lib", "rid": rid, "result": r }),
                        Err(e) => json!({ "t": "lib", "rid": rid, "result": null, "error": e }),
                    },
                    _ => json!({ "t": "lib", "rid": rid, "result": null, "error": "bad library request" }),
                };
                let _ = tx.send(reply.to_string());
            });
        }
        "play" | "queueAdd" | "shuffle" | "repeat" | "like" => {
            let sp = hub.spotify.clone();
            let tx = tx.clone();
            let t = t.to_string();
            tokio::spawn(async move {
                let str_of = |k: &str| v.get(k).and_then(|x| x.as_str()).unwrap_or("").to_string();
                let bool_of = |k: &str| v.get(k).and_then(|x| x.as_bool()).unwrap_or(false);
                let res = match t.as_str() {
                    "play" => {
                        let ctx = str_of("contextUri");
                        sp.play(&str_of("uri"), Some(ctx.as_str()).filter(|c| !c.is_empty())).await
                    }
                    "queueAdd" => sp.queue(&str_of("uri")).await,
                    "shuffle" => sp.shuffle(bool_of("on")).await,
                    "repeat" => sp.repeat(&str_of("mode")).await,
                    _ => sp.like(bool_of("on")).await,
                };
                if let Err(e) = res {
                    let _ = tx.send(err_msg("other", &e));
                }
            });
        }
        // Everything else (including syncNudge) belongs to the UI.
        _ => {
            (hub.emit)("phone:message", json!({ "clientId": id, "msg": v }));
        }
    }
}
