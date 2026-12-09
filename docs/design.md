# Lyricverse design

Lyricverse shows the lyrics of whatever is playing on a Windows PC as full-screen animated typography on a second monitor, synced to the words and the beat. An Android phone app is the remote.

## Parts

| Folder | What | Tech |
| --- | --- | --- |
| `packages/shared` | Data shapes, settings and the phone protocol. Source of truth for every contract. | TypeScript |
| `packages/styles` | Style engine: 32+ styles, stage (background, glow, particles, effects, transitions), intro animation, lyric timing helpers. Used by both apps. | TypeScript, DOM, Canvas 2D, CSS |
| `apps/desktop` | Windows PC app. `src/` is the React UI; `src-tauri/` is the Rust backend. | Tauri 2, React, Vite, Tailwind 4, Rust |
| `apps/remote` | Android phone remote (APK). | React, Vite, Tailwind 4, Capacitor (Android) |
| `.github/workflows` | Builds the APK, the web bundle for phone live updates, and the Windows installer on every push to `main`, then publishes a GitHub release. | GitHub Actions |

## How the PC app works

- **Now playing**: Windows media session API (`GlobalSystemMediaTransportControlsSessionManager`) gives title, artist, album, cover, position and play state for Spotify, Apple Music and browsers (YouTube). No logins. The same API sends play/pause/next/previous/seek.
- **Lyrics**: disk cache, then LRCLIB `/api/get` (with and without album), then LRCLIB `/api/search` + NetEase Cloud Music + lyrics.ovh at the same time. Synced beats plain; about 4 s budget in total. Results (and "none" for 7 days) are cached in the app cache folder. `LyricsResult.kind` says synced / plain / instrumental / none. No lyrics or instrumental: beat-only scenes.
- **Timing**: Windows gives a position snapshot that Spotify refreshes only every ~4.5 s; the backend extrapolates it (Position + time since LastUpdatedTime) and sends `positionMs` + `positionAt` (epoch ms) so the UI keeps counting between updates. With Spotify linked, the Web API position is used when it is newer.
- **Spotify (optional)**: Web API with PKCE sign-in (built-in Client ID, can be overridden), redirect `http://127.0.0.1:7540/callback`, tokens in `spotify.json` in the app config folder. Library browsing, play a song/playlist, queue, shuffle, repeat, like. Play/pause/skip/seek stay on the Windows media session.
- **Beat**: WASAPI loopback capture of the PC's own output (never the microphone, nothing saved). Band levels, spectrum, onset-based beat detection and a tempo estimate, about 60 frames per second.
- **Volume**: Windows Core Audio master volume, and the music app's own volume (audio session matching the player's process).
- **Album colors**: the cover is decoded in Rust and reduced to 5 colors.
- **Phone server**: HTTP + WebSocket on port 7531 on all LAN interfaces. `GET /hello` returns `{app:"lyricverse", pcName, version, protocol}` with `Access-Control-Allow-Origin: *`. `/ws` speaks `packages/shared/src/protocol.ts`. A 6 digit PIN, saved in the app config folder, guards it.
- **Window**: one borderless window that fills the chosen monitor. Settings panel slides over it. Tray icon with quick actions. Always on top, click-through and opacity are settings.
- **Updates**: Tauri updater reading `latest.json` from the newest GitHub release.

## How the phone app works

- Opens with an intro animation, then the remote.
- **Pairing**: the PC shows a QR code holding `lyricverse://pair?h=<ip>&p=<port>&k=<pin>&n=<name>`. Scanning it with the phone camera opens the app (Android deep link) and connects. Manual fallback: type the PC's IP and PIN. "Find my PC" tries `GET /hello` across common home subnets.
- **Remote**: now playing, play/pause/skip, seek, a rotary volume dial with a haptic tick per step, style card (swipe), effects pad (tap = flash, hold = freeze, swipe = change style, two-finger = burst).
- **Styles, Look, Glow, PC** tabs edit settings live by sending patches.
- **Haptics** on every control (Capacitor Haptics). Optional soft pulse on each beat.
- **Demo mode** when not connected so the app is explorable.
- **Updates**: on launch the app checks the newest GitHub release. The web bundle (`remote-web.zip`) is downloaded and applied silently on the next open (Capgo updater, self-hosted, no account). If the native shell itself is newer, it shows "Update app" which downloads the APK (one Android install tap).

## Releases

Every push to `main` creates release `v0.1.<run number>` with:
- `lyricverse.apk` (signed with the project key, same key every time so updates install over the old app)
- `remote-web.zip` and `remote-version.json` (phone live update)
- Windows NSIS installer, `latest.json` and signatures (PC auto-update)

Download links that never change:
- APK: `https://github.com/F0rger123/lyricverse/releases/latest/download/lyricverse.apk`

## Look

Brand colors: deep purple `#150c2c`, lime `#d4f04c`, purple `#5a1fd1`, ink `#f3efff`, muted `#a497c9`, pink `#ff4fa3`.
Fonts (Google Fonts, bundled locally via @fontsource where possible): Fraunces, Anton, Archivo Black, Bricolage Grotesque, Newsreader, Caveat, Space Mono, Unbounded.
Design mockups: `design/style-lab.html` (styles) and `design/remote.html` (phone).
