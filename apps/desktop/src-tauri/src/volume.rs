//! Windows Core Audio: master volume and the music app's own session volume.
//! COM runs on one dedicated thread; other code talks to it through a channel.

use crate::types::{AppVolume, Emitter, NowPlaying, VolumeState};
use parking_lot::Mutex;
use std::sync::mpsc;
use std::sync::Arc;
use std::time::Duration;

pub enum VolCmd {
    Set(f32, String),
    Mute(bool, String),
}

#[derive(Clone)]
pub struct VolumeHandle {
    pub state: Arc<Mutex<VolumeState>>,
    tx: mpsc::Sender<VolCmd>,
}

impl VolumeHandle {
    pub fn get(&self) -> VolumeState {
        self.state.lock().clone()
    }
    /// target: "master" | "app"
    pub fn set(&self, level: f32, target: &str) {
        let _ = self.tx.send(VolCmd::Set(level.clamp(0.0, 1.0), target.to_string()));
    }
    pub fn mute(&self, muted: bool, target: &str) {
        let _ = self.tx.send(VolCmd::Mute(muted, target.to_string()));
    }
}

/// Process-name tokens to look for, plus a friendly name, for the media app id.
pub fn app_match(source_app: &str) -> Option<(Vec<String>, String)> {
    let a = source_app.to_lowercase();
    if a.is_empty() {
        return None;
    }
    let table: [(&str, &[&str], &str); 9] = [
        ("spotify", &["spotify.exe"], "Spotify"),
        ("applemusic", &["applemusic.exe", "amplibraryagent.exe"], "Apple Music"),
        ("itunes", &["itunes.exe"], "iTunes"),
        ("msedge", &["msedge.exe"], "Edge"),
        ("chrome", &["chrome.exe"], "Chrome"),
        ("firefox", &["firefox.exe"], "Firefox"),
        ("brave", &["brave.exe"], "Brave"),
        ("opera", &["opera.exe", "opera_gx.exe"], "Opera"),
        ("vivaldi", &["vivaldi.exe"], "Vivaldi"),
    ];
    for (needle, exes, name) in table {
        if a.contains(needle) {
            return Some((exes.iter().map(|s| s.to_string()).collect(), name.to_string()));
        }
    }
    // Generic: "Foo.exe" or "Vendor.App_xyz!App"
    let base = a.split('!').next().unwrap_or(&a).to_string();
    let base = base.rsplit('\\').next().unwrap_or(&base).to_string();
    let stem = base.trim_end_matches(".exe").to_string();
    let stem = stem.split('_').next().unwrap_or(&stem).to_string();
    let stem = stem.rsplit('.').next().unwrap_or(&stem).to_string();
    if stem.is_empty() {
        return None;
    }
    let mut name = stem.clone();
    if let Some(f) = name.get_mut(0..1) {
        f.make_ascii_uppercase();
    }
    Some((vec![format!("{stem}.exe")], name))
}

pub fn start(emit: Emitter, media: Arc<Mutex<Option<NowPlaying>>>) -> VolumeHandle {
    let state = Arc::new(Mutex::new(VolumeState::default()));
    let (tx, rx) = mpsc::channel();
    let st = state.clone();
    std::thread::Builder::new()
        .name("volume".into())
        .spawn(move || {
            #[cfg(windows)]
            win::run(emit, st, media, rx);
            #[cfg(not(windows))]
            {
                let _ = (emit, st, media);
                while rx.recv().is_ok() {}
            }
        })
        .expect("spawn volume thread");
    VolumeHandle { state, tx }
}

#[cfg(windows)]
mod win {
    use super::*;
    use std::collections::HashMap;
    use windows::core::{Interface, PWSTR};
    use windows::Win32::Foundation::CloseHandle;
    use windows::Win32::Media::Audio::Endpoints::IAudioEndpointVolume;
    use windows::Win32::Media::Audio::{
        eMultimedia, eRender, AudioSessionStateActive, IAudioSessionControl2, IAudioSessionManager2,
        IMMDeviceEnumerator, ISimpleAudioVolume, MMDeviceEnumerator,
    };
    use windows::Win32::System::Com::{CoCreateInstance, CoInitializeEx, CLSCTX_ALL, COINIT_MULTITHREADED};
    use windows::Win32::System::Threading::{
        OpenProcess, QueryFullProcessImageNameW, PROCESS_NAME_WIN32, PROCESS_QUERY_LIMITED_INFORMATION,
    };

    fn process_name(pid: u32, cache: &mut HashMap<u32, String>) -> String {
        if let Some(n) = cache.get(&pid) {
            return n.clone();
        }
        let name = unsafe {
            match OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid) {
                Ok(h) => {
                    let mut buf = [0u16; 1024];
                    let mut len = buf.len() as u32;
                    let r = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
                    let _ = CloseHandle(h);
                    if r.is_ok() {
                        let full = String::from_utf16_lossy(&buf[..len as usize]);
                        full.rsplit('\\').next().unwrap_or("").to_lowercase()
                    } else {
                        String::new()
                    }
                }
                Err(_) => String::new(),
            }
        };
        cache.insert(pid, name.clone());
        name
    }

    struct Ctx {
        enumerator: IMMDeviceEnumerator,
        pid_names: HashMap<u32, String>,
    }

    impl Ctx {
        fn new() -> Option<Self> {
            let enumerator: IMMDeviceEnumerator =
                unsafe { CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL).ok()? };
            Some(Ctx { enumerator, pid_names: HashMap::new() })
        }

        fn endpoint(&self) -> Option<(IAudioEndpointVolume, IAudioSessionManager2)> {
            unsafe {
                let dev = self.enumerator.GetDefaultAudioEndpoint(eRender, eMultimedia).ok()?;
                let ep: IAudioEndpointVolume = dev.Activate(CLSCTX_ALL, None).ok()?;
                let sm: IAudioSessionManager2 = dev.Activate(CLSCTX_ALL, None).ok()?;
                Some((ep, sm))
            }
        }

        /// Matching app sessions, active ones first.
        fn app_sessions(&mut self, sm: &IAudioSessionManager2, exes: &[String]) -> Vec<ISimpleAudioVolume> {
            let mut active = Vec::new();
            let mut idle = Vec::new();
            unsafe {
                let Ok(en) = sm.GetSessionEnumerator() else { return vec![] };
                let n = en.GetCount().unwrap_or(0);
                for i in 0..n {
                    let Ok(ctl) = en.GetSession(i) else { continue };
                    let Ok(ctl2) = ctl.cast::<IAudioSessionControl2>() else { continue };
                    let pid = ctl2.GetProcessId().unwrap_or(0);
                    if pid == 0 {
                        continue;
                    }
                    let name = process_name(pid, &mut self.pid_names);
                    if std::env::var_os("LYRICVERSE_DEBUG_AUDIO").is_some() {
                        eprintln!("audio session pid={pid} exe={name} want={exes:?}");
                    }
                    if !exes.iter().any(|e| *e == name) {
                        continue;
                    }
                    let Ok(sv) = ctl.cast::<ISimpleAudioVolume>() else { continue };
                    if ctl.GetState().map(|s| s == AudioSessionStateActive).unwrap_or(false) {
                        active.push(sv);
                    } else {
                        idle.push(sv);
                    }
                }
            }
            active.extend(idle);
            active
        }
    }

    pub fn run(
        emit: Emitter,
        state: Arc<Mutex<VolumeState>>,
        media: Arc<Mutex<Option<NowPlaying>>>,
        rx: mpsc::Receiver<VolCmd>,
    ) {
        unsafe {
            let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
        }
        let mut ctx: Option<Ctx> = None;
        let mut last: Option<VolumeState> = None;
        let mut ticks: u64 = 0;
        loop {
            let mut cmds = Vec::new();
            match rx.recv_timeout(Duration::from_millis(250)) {
                Ok(c) => cmds.push(c),
                Err(mpsc::RecvTimeoutError::Timeout) => {}
                Err(mpsc::RecvTimeoutError::Disconnected) => return,
            }
            while let Ok(c) = rx.try_recv() {
                cmds.push(c);
            }
            ticks += 1;
            if ctx.is_none() {
                ctx = Ctx::new();
            }
            let Some(c) = ctx.as_mut() else { continue };
            if ticks % 240 == 0 {
                c.pid_names.clear(); // pids get reused; refresh every minute
            }
            let Some((ep, sm)) = c.endpoint() else {
                ctx = None;
                continue;
            };
            let source_app = media.lock().as_ref().map(|n| n.source_app.clone()).unwrap_or_default();
            let matched = app_match(&source_app);
            let sessions = matched
                .as_ref()
                .map(|(exes, _)| c.app_sessions(&sm, exes))
                .unwrap_or_default();

            for cmd in cmds {
                unsafe {
                    match cmd {
                        VolCmd::Set(level, t) if t == "app" => {
                            for s in &sessions {
                                let _ = s.SetMasterVolume(level, std::ptr::null());
                            }
                        }
                        VolCmd::Set(level, _) => {
                            let _ = ep.SetMasterVolumeLevelScalar(level, std::ptr::null());
                        }
                        VolCmd::Mute(m, t) if t == "app" => {
                            for s in &sessions {
                                let _ = s.SetMute(m, std::ptr::null());
                            }
                        }
                        VolCmd::Mute(m, _) => {
                            let _ = ep.SetMute(m, std::ptr::null());
                        }
                    }
                }
            }

            let master = unsafe { ep.GetMasterVolumeLevelScalar().unwrap_or(0.0) };
            let master_muted = unsafe { ep.GetMute().map(|b| b.as_bool()).unwrap_or(false) };
            let app = match (&matched, sessions.first()) {
                (Some((_, name)), Some(s)) => unsafe {
                    Some(AppVolume {
                        name: name.clone(),
                        level: s.GetMasterVolume().unwrap_or(1.0),
                        muted: s.GetMute().map(|b| b.as_bool()).unwrap_or(false),
                    })
                },
                _ => None,
            };
            let vs = VolumeState { master, master_muted, app };
            let changed = match &last {
                None => true,
                Some(l) => {
                    (l.master - vs.master).abs() > 0.002
                        || l.master_muted != vs.master_muted
                        || match (&l.app, &vs.app) {
                            (None, None) => false,
                            (Some(a), Some(b)) => {
                                a.name != b.name || a.muted != b.muted || (a.level - b.level).abs() > 0.002
                            }
                            _ => true,
                        }
                }
            };
            *state.lock() = vs.clone();
            if changed {
                emit("volume:update", serde_json::to_value(&vs).unwrap_or_default());
                last = Some(vs);
            }
        }
    }
}
