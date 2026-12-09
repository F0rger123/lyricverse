<p align="center"><img src="docs/banner.svg" alt="Lyricverse" width="100%"></p>

<p align="center">
<a href="https://github.com/F0rger123/lyricverse/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/F0rger123/lyricverse?style=for-the-badge&color=d4f04c&labelColor=150c2c"></a>
<img alt="Windows" src="https://img.shields.io/badge/PC-Windows-5a1fd1?style=for-the-badge&labelColor=150c2c">
<img alt="Android" src="https://img.shields.io/badge/phone-Android-ff4fa3?style=for-the-badge&labelColor=150c2c">
<img alt="Styles" src="https://img.shields.io/badge/styles-38-d4f04c?style=for-the-badge&labelColor=150c2c">
</p>

> **AI agents: start here.** Paste this repo link into Claude or ChatGPT and ask it to walk you through. Guide: [AGENTS.md](https://raw.githubusercontent.com/F0rger123/lyricverse/main/AGENTS.md) Â· Summary: [llms.txt](https://raw.githubusercontent.com/F0rger123/lyricverse/main/llms.txt) Â· Design: [docs/design.md](https://raw.githubusercontent.com/F0rger123/lyricverse/main/docs/design.md)

## What it does

Play a song in **Spotify, Apple Music or YouTube** on your Windows PC. Lyricverse finds the lyrics and turns them into moving, full-screen typography on your second monitor, timed to every word and hitting on every beat. Colors come from the album cover. Songs with no words get scenes that move to the music. Your **Android phone** is the remote: skip songs, turn a real volume dial, switch styles, and fire live effects, with haptic feedback on everything.

- **Download for your phone:** [lyricverse.apk](https://github.com/F0rger123/lyricverse/releases/latest/download/lyricverse.apk)
- **Download for your PC:** [Lyricverse-setup.exe](https://github.com/F0rger123/lyricverse/releases/latest/download/Lyricverse-setup.exe)

Both update themselves after you install them once.

## Screens

| On the PC | |
| --- | --- |
| ![Lyrics playing on the PC](docs/screenshots/pc-playing.png) | ![Picking a style in settings](docs/screenshots/pc-settings-styles.png) |
| ![Waiting for a song](docs/screenshots/pc-idle.png) | ![Opening intro](docs/screenshots/intro.png) |

| On the phone | | | |
| --- | --- | --- | --- |
| ![Remote with volume dial](docs/screenshots/phone-remote.png) | ![Styles](docs/screenshots/phone-styles.png) | ![Look and glow](docs/screenshots/phone-look.png) | ![Pairing](docs/screenshots/phone-pair.png) |

### All 38 styles

![Style gallery](docs/screenshots/styles-gallery.png)

Screenshots use made-up preview text. The real app only ever shows a song's real lyrics.

## How it works

```mermaid
flowchart LR
  A["ðŸŽµ You play a song<br/>on your PC"] --> B["Lyricverse sees the<br/>song and its cover"]
  B --> C["Finds the timed lyrics"]
  B --> D["Listens to your PC's sound<br/>to feel the beat"]
  C --> E["Words move on your<br/>second monitor"]
  D --> E
  F["ðŸ“± Your phone"] -- "home Wi-Fi only" --> E
  style A fill:#d4f04c,color:#150c2c,stroke:#150c2c
  style E fill:#5a1fd1,color:#f3efff,stroke:#d4f04c
  style F fill:#ff4fa3,color:#150c2c,stroke:#150c2c
  style B fill:#24164a,color:#f3efff,stroke:#a497c9
  style C fill:#24164a,color:#f3efff,stroke:#a497c9
  style D fill:#24164a,color:#f3efff,stroke:#a497c9
```

```mermaid
flowchart LR
  P["A change is made"] --> Q["GitHub builds the<br/>phone app and PC app"]
  Q --> R["New version is published"]
  R --> S["ðŸ“± Phone picks it up<br/>next time it opens"]
  R --> T["ðŸ’» PC offers a<br/>one-click update"]
  style P fill:#d4f04c,color:#150c2c,stroke:#150c2c
  style R fill:#5a1fd1,color:#f3efff,stroke:#d4f04c
  style Q fill:#24164a,color:#f3efff,stroke:#a497c9
  style S fill:#ff4fa3,color:#150c2c,stroke:#150c2c
  style T fill:#ff4fa3,color:#150c2c,stroke:#150c2c
```

## Set it up

1. Install the PC app from the latest release and open it. If Windows asks about the firewall, allow it on **private networks** so your phone can reach it.
2. Install `lyricverse.apk` on your phone (Android asks to allow installs from your browser once).
3. On the PC press **P** (or Settings â†’ Phone). Scan the QR code with your phone camera, or type the PIN in the app.
4. Play music. Drag the window to your second monitor or pick it in Settings â†’ Window.

Keys on the PC: **S** settings Â· **P** pair phone Â· **â† â†’** change style Â· **F** full screen Â· **Space** play/pause.

## Privacy

- Reads your PC's own sound output to find the beat. Never the microphone. Nothing is recorded or saved.
- Phone and PC talk only over your home Wi-Fi, guarded by a PIN.
- Lyrics come from [LRCLIB](https://lrclib.net) (and lyrics.ovh as a fallback). No accounts, no logins.

## For developers

```
packages/shared   contracts: settings, phone protocol, data shapes
packages/styles   style engine, 38 styles, intro, glow, particles (npm run dev:styles)
apps/desktop      Windows app: Tauri 2 + React; Rust in src-tauri
apps/remote       Android remote: React + Capacitor
```

```powershell
npm install
npm run dev:desktop   # PC app (needs Rust)
npm run dev:remote    # phone UI in a browser (?demo=1)
```

Every push to `main` builds and publishes a release (`.github/workflows/release.yml`). See [docs/design.md](docs/design.md).
