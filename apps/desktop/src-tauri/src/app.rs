//! Tauri app: plugins, tray, commands, wiring to the backend modules.

use crate::types::*;
use crate::{lyrics, phone, Core};
use std::sync::Arc;
use tauri::menu::{CheckMenuItem, Menu, MenuItem, PredefinedMenuItem};
use tauri::tray::{MouseButton, MouseButtonState, TrayIconBuilder, TrayIconEvent};
use tauri::{AppHandle, Emitter as _, Manager, State};

struct TrayChecks {
    top: CheckMenuItem<tauri::Wry>,
    click: CheckMenuItem<tauri::Wry>,
}

fn show_main(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") {
        let _ = w.unminimize();
        let _ = w.show();
        let _ = w.set_focus();
    }
}

// ----------------------------------------------------------------------------- commands

#[tauri::command]
fn app_version(app: AppHandle) -> String {
    app.package_info().version.to_string()
}

#[tauri::command]
fn media_current(core: State<'_, Core>) -> Option<NowPlaying> {
    core.media.current()
}

#[tauri::command]
async fn media_command(core: State<'_, Core>, action: String) -> Result<bool, String> {
    core.media.command(&action).await
}

#[tauri::command]
async fn media_seek(core: State<'_, Core>, ms: i64) -> Result<bool, String> {
    core.media.seek(ms).await
}

#[tauri::command]
fn volume_get(core: State<'_, Core>) -> VolumeState {
    core.volume.get()
}

#[tauri::command]
fn volume_set(core: State<'_, Core>, level: f32, target: String) {
    core.volume.set(level, &target);
}

#[tauri::command]
fn volume_mute(core: State<'_, Core>, muted: bool, target: String) {
    core.volume.mute(muted, &target);
}

#[tauri::command]
async fn lyrics_fetch(title: String, artist: String, album: String, duration_ms: i64) -> Result<LyricsResult, String> {
    Ok(lyrics::fetch(&title, &artist, &album, duration_ms).await)
}

#[tauri::command]
fn phone_broadcast(core: State<'_, Core>, json: String) {
    core.hub.broadcast(&json);
}

#[tauri::command]
fn phone_send(core: State<'_, Core>, client_id: u32, json: String) -> bool {
    core.hub.send(client_id, &json)
}

#[tauri::command]
fn phone_clients(core: State<'_, Core>) -> Vec<PhoneClient> {
    core.hub.clients()
}

#[tauri::command]
async fn pairing_info(core: State<'_, Core>) -> Result<PairingInfo, String> {
    let hub = core.hub.clone();
    tauri::async_runtime::spawn_blocking(move || hub.pairing_info()).await.map_err(|e| e.to_string())
}

#[tauri::command]
async fn pairing_reset(core: State<'_, Core>) -> Result<PairingInfo, String> {
    let hub = core.hub.clone();
    tauri::async_runtime::spawn_blocking(move || hub.reset_pin()).await.map_err(|e| e.to_string())
}

#[tauri::command]
fn open_external(url: String) -> Result<(), String> {
    crate::open_url(&url)
}

// ----------------------------------------------------------------------------- spotify

#[tauri::command]
fn spotify_status(core: State<'_, Core>) -> SpotifyStatus {
    core.spotify.status()
}

#[tauri::command]
fn spotify_set_client_id(core: State<'_, Core>, client_id: String) -> Result<SpotifyStatus, String> {
    core.spotify.set_client_id(&client_id)
}

#[tauri::command]
async fn spotify_connect(core: State<'_, Core>) -> Result<SpotifyStatus, String> {
    let sp = core.spotify.clone();
    sp.connect().await
}

#[tauri::command]
fn spotify_disconnect(core: State<'_, Core>) -> SpotifyStatus {
    core.spotify.disconnect()
}

#[tauri::command]
async fn spotify_lib(core: State<'_, Core>, req: LibRequest) -> Result<LibResult, String> {
    let sp = core.spotify.clone();
    sp.lib(req).await
}

#[tauri::command]
async fn spotify_play(core: State<'_, Core>, uri: String, context_uri: Option<String>) -> Result<(), String> {
    let sp = core.spotify.clone();
    sp.play(&uri, context_uri.as_deref()).await
}

#[tauri::command]
async fn spotify_queue(core: State<'_, Core>, uri: String) -> Result<(), String> {
    let sp = core.spotify.clone();
    sp.queue(&uri).await
}

#[tauri::command]
async fn spotify_shuffle(core: State<'_, Core>, on: bool) -> Result<(), String> {
    let sp = core.spotify.clone();
    sp.shuffle(on).await
}

#[tauri::command]
async fn spotify_repeat(core: State<'_, Core>, mode: String) -> Result<(), String> {
    let sp = core.spotify.clone();
    sp.repeat(&mode).await
}

#[tauri::command]
async fn spotify_like(core: State<'_, Core>, on: bool) -> Result<(), String> {
    let sp = core.spotify.clone();
    sp.like(on).await
}

/// Keep the tray check marks in sync when the UI changes these settings.
#[tauri::command]
fn tray_set_checks(checks: State<'_, TrayChecks>, always_on_top: bool, click_through: bool) {
    let _ = checks.top.set_checked(always_on_top);
    let _ = checks.click.set_checked(click_through);
}

/// Whole-window opacity 0.2..1 (Tauri has no set-opacity; this uses a layered window).
#[tauri::command]
fn window_set_opacity(app: AppHandle, opacity: f64) -> Result<(), String> {
    #[cfg(windows)]
    {
        use windows::Win32::Foundation::{COLORREF, HWND};
        use windows::Win32::UI::WindowsAndMessaging::{
            GetWindowLongPtrW, SetLayeredWindowAttributes, SetWindowLongPtrW, GWL_EXSTYLE, LWA_ALPHA, WS_EX_LAYERED,
        };
        let w = app.get_webview_window("main").ok_or("no main window")?;
        let raw = w.hwnd().map_err(|e| e.to_string())?.0;
        let hwnd = HWND(raw);
        let alpha = (opacity.clamp(0.2, 1.0) * 255.0).round() as u8;
        unsafe {
            let ex = GetWindowLongPtrW(hwnd, GWL_EXSTYLE);
            if alpha == 255 {
                if ex & WS_EX_LAYERED.0 as isize != 0 {
                    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex & !(WS_EX_LAYERED.0 as isize));
                }
            } else {
                if ex & WS_EX_LAYERED.0 as isize == 0 {
                    SetWindowLongPtrW(hwnd, GWL_EXSTYLE, ex | WS_EX_LAYERED.0 as isize);
                }
                SetLayeredWindowAttributes(hwnd, COLORREF(0), alpha, LWA_ALPHA).map_err(|e| e.to_string())?;
            }
        }
    }
    Ok(())
}

#[tauri::command]
fn phone_port(core: State<'_, Core>) -> u16 {
    core.hub.port()
}

// ----------------------------------------------------------------------------- tray

fn build_tray(app: &tauri::App) -> tauri::Result<()> {
    let h = app.handle();
    let settings = MenuItem::with_id(h, "settings", "Open settings", true, None::<&str>)?;
    let pair = MenuItem::with_id(h, "pair", "Pair phone", true, None::<&str>)?;
    let next_style = MenuItem::with_id(h, "next-style", "Next style", true, None::<&str>)?;
    let next_mon = MenuItem::with_id(h, "next-monitor", "Move to next monitor", true, None::<&str>)?;
    let top = CheckMenuItem::with_id(h, "toggle-top", "Always on top", true, false, None::<&str>)?;
    let click = CheckMenuItem::with_id(h, "toggle-click", "Click-through", true, false, None::<&str>)?;
    let sep = PredefinedMenuItem::separator(h)?;
    let quit = MenuItem::with_id(h, "quit", "Quit", true, None::<&str>)?;
    let menu = Menu::with_items(h, &[&settings, &pair, &next_style, &next_mon, &top, &click, &sep, &quit])?;
    app.manage(TrayChecks { top: top.clone(), click: click.clone() });

    let mut tb = TrayIconBuilder::with_id("main")
        .tooltip("Lyricverse")
        .menu(&menu)
        .show_menu_on_left_click(false)
        .on_menu_event(|app, ev| {
            let id = ev.id().as_ref().to_string();
            match id.as_str() {
                "quit" => app.exit(0),
                "settings" | "pair" | "next-style" | "next-monitor" | "toggle-top" | "toggle-click" => {
                    if id == "settings" || id == "pair" {
                        show_main(app);
                    }
                    let _ = app.emit("tray:action", serde_json::json!({ "action": id }));
                }
                _ => {}
            }
        })
        .on_tray_icon_event(|tray, ev| {
            if let TrayIconEvent::Click { button: MouseButton::Left, button_state: MouseButtonState::Up, .. } = ev {
                show_main(tray.app_handle());
            }
        });
    if let Some(icon) = app.default_window_icon() {
        tb = tb.icon(icon.clone());
    }
    tb.build(app)?;
    Ok(())
}

// ----------------------------------------------------------------------------- run

/// Ask Windows to run this app on the high-performance GPU (per-app "Graphics settings" entry:
/// HKCU\Software\Microsoft\DirectX\UserGpuPreferences, value = exe path, "GpuPreference=2;").
/// Only written when there is no entry for this exe yet, so a choice made in Windows Settings is
/// never overwritten. User scope, no admin needed. The WebView itself (msedgewebview2.exe) is
/// moved to the fast GPU by `--force_high_performance_gpu` in tauri.conf.json.
#[cfg(windows)]
fn prefer_high_performance_gpu() {
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::System::Registry::{RegGetValueW, RegSetKeyValueW, HKEY_CURRENT_USER, REG_SZ, RRF_RT_REG_SZ};
    let Ok(exe) = std::env::current_exe() else { return };
    let exe = HSTRING::from(exe.as_os_str());
    let key = HSTRING::from(r"Software\Microsoft\DirectX\UserGpuPreferences");
    unsafe {
        let mut size = 0u32;
        if RegGetValueW(HKEY_CURRENT_USER, &key, &exe, RRF_RT_REG_SZ, None, None, Some(&mut size)).is_ok() {
            return; // already set (by us earlier, or by the user in Settings)
        }
        let data: Vec<u16> = "GpuPreference=2;".encode_utf16().chain(std::iter::once(0)).collect();
        let r = RegSetKeyValueW(
            HKEY_CURRENT_USER,
            &key,
            PCWSTR(exe.as_ptr()),
            REG_SZ.0,
            Some(data.as_ptr().cast()),
            (data.len() * 2) as u32,
        );
        if r.is_err() {
            log::warn!("could not set GPU preference: {r:?}");
        }
    }
}

pub fn run() {
    #[cfg(windows)]
    prefer_high_performance_gpu();
    tauri::Builder::default()
        .plugin(tauri_plugin_single_instance::init(|app, _args, _cwd| show_main(app)))
        .plugin(tauri_plugin_store::Builder::default().build())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(tauri_plugin_process::init())
        .setup(|app| {
            let handle = app.handle().clone();
            let emit: Emitter = Arc::new(move |name: &str, payload: serde_json::Value| {
                let _ = handle.emit(name, payload);
            });
            let config_dir = app
                .path()
                .app_config_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("lyricverse"));
            let version = app.package_info().version.to_string();
            let cache_dir = app
                .path()
                .app_cache_dir()
                .unwrap_or_else(|_| std::env::temp_dir().join("lyricverse-cache"));
            lyrics::set_cache_dir(cache_dir);
            let core = Core::start(config_dir, version, emit);
            let hub = core.hub.clone();
            tauri::async_runtime::spawn(async move {
                match phone::serve(hub).await {
                    Ok(port) => log::info!("phone server on port {port}"),
                    Err(e) => log::error!("phone server failed: {e}"),
                }
            });
            app.manage(core);
            build_tray(app)?;
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            app_version,
            media_current,
            media_command,
            media_seek,
            volume_get,
            volume_set,
            volume_mute,
            lyrics_fetch,
            phone_broadcast,
            phone_send,
            phone_clients,
            phone_port,
            pairing_info,
            pairing_reset,
            open_external,
            tray_set_checks,
            window_set_opacity,
            spotify_status,
            spotify_set_client_id,
            spotify_connect,
            spotify_disconnect,
            spotify_lib,
            spotify_play,
            spotify_queue,
            spotify_shuffle,
            spotify_repeat,
            spotify_like,
        ])
        .run(tauri::generate_context!())
        .expect("error while running Lyricverse");
}
