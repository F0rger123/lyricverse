<p align="center"><img src="docs/banner.svg" alt="Lyricverse" width="100%"></p>

<p align="center">
<a href="https://github.com/F0rger123/lyricverse/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/F0rger123/lyricverse?style=for-the-badge&color=FF5A4E&labelColor=0F1A2B"></a>
<img alt="Windows" src="https://img.shields.io/badge/PC-Windows-8EC5FF?style=for-the-badge&labelColor=0F1A2B">
<img alt="Android" src="https://img.shields.io/badge/phone-Android-F4F1EC?style=for-the-badge&labelColor=0F1A2B">
<img alt="Styles" src="https://img.shields.io/badge/styles-38-FF5A4E?style=for-the-badge&labelColor=0F1A2B">
</p>

> **AI agents: start here.** Paste this repo link into Claude or ChatGPT and ask it to walk you through. Guide: [AGENTS.md](https://raw.githubusercontent.com/F0rger123/lyricverse/main/AGENTS.md) · Summary: [llms.txt](https://raw.githubusercontent.com/F0rger123/lyricverse/main/llms.txt) · Design: [docs/design.md](https://raw.githubusercontent.com/F0rger123/lyricverse/main/docs/design.md)

## What it does

Play a song in **Spotify, Apple Music or YouTube** on your Windows PC. Lyricverse finds the lyrics and turns them into moving, full-screen typography on your second monitor, timed to every word and hitting on every beat. Colors come from the album cover. Songs with no words get scenes that move to the music. Your **Android phone** is the remote: skip songs, turn a real volume dial, switch styles, and fire live effects, with haptic feedback on everything.

- **Download for your phone:** [lyricverse.apk](https://github.com/F0rger123/lyricverse/releases/latest/download/lyricverse.apk)
- **Download for your PC:** [Lyricverse-setup.exe](https://github.com/F0rger123/lyricverse/releases/latest/download/Lyricverse-setup.exe)

Both update themselves after you install them once.

## Screens

| On the PC | |
| --- | --- |
| ![Lyrics playing with controls](docs/screenshots/pc-playing.png) | ![Spotify library](docs/screenshots/pc-library.png) |
| ![Spotify settings](docs/screenshots/pc-settings-styles.png) | ![Opening intro](docs/screenshots/intro.png) |

| On the phone | | | |
| --- | --- | --- | --- |
| ![Remote with volume dial](docs/screenshots/phone-remote.png) | ![Library](docs/screenshots/phone-styles.png) | ![Look and glow](docs/screenshots/phone-look.png) | ![Scan to pair](docs/screenshots/phone-scan.png) |

### All 38 styles

![Styles, part 1](docs/screenshots/styles-1.png)
![Styles, part 2](docs/screenshots/styles-2.png)

Screenshots use made-up preview text. The real app only ever shows a song's real lyrics.

## How it works

```mermaid
flowchart LR
  A["🎵 You play a song<br/>on your PC"] --> B["Lyricverse sees the<br/>song and its cover"]
  B --> C["Finds the timed lyrics"]
  B --> D["Listens to your PC's sound<br/>to feel the beat"]
  C --> E["Words move on your<br/>second monitor"]
  D --> E
  F["📱 Your phone"] -- "home Wi-Fi only" --> E
  style A fill:#FF5A4E,color:#0F1A2B,stroke:#0F1A2B
  style E fill:#18263B,color:#F4F1EC,stroke:#FF5A4E
  style F fill:#8EC5FF,color:#0F1A2B,stroke:#0F1A2B
  style B fill:#18263B,color:#F4F1EC,stroke:#A9B4C6
  style C fill:#18263B,color:#F4F1EC,stroke:#A9B4C6
  style D fill:#18263B,color:#F4F1EC,stroke:#A9B4C6
```

```mermaid
flowchart LR
  P["A change is made"] --> Q["GitHub builds the<br/>phone app and PC app"]
  Q --> R["New version is published"]
  R --> S["📱 Phone picks it up<br/>next time it opens"]
  R --> T["💻 PC offers a<br/>one-click update"]
  style P fill:#FF5A4E,color:#0F1A2B,stroke:#0F1A2B
  style R fill:#18263B,color:#F4F1EC,stroke:#FF5A4E
  style Q fill:#18263B,color:#F4F1EC,stroke:#A9B4C6
  style S fill:#8EC5FF,color:#0F1A2B,stroke:#0F1A2B
  style T fill:#8EC5FF,color:#0F1A2B,stroke:#0F1A2B
```

## Set it up

1. Install the PC app from the latest release and open it. If Windows asks about the firewall, allow it on **private networks** so your phone can reach it.
2. Install `lyricverse.apk` on your phone (Android asks to allow installs from your browser once).
3. On the PC press **P** (or Settings → Phone). In the phone app tap **Scan the code** and point it at the QR code, or type the PIN.
4. Optional: Settings → Spotify → **Connect Spotify** to browse and play your library from the PC or the phone.
5. Play music. Drag the window to your second monitor or pick it in Settings → Window.

Keys on the PC: **S** settings · **P** pair phone · **L** library · **← →** change style · **Ctrl+← →** change song · **[ ]** lyric timing · **F** full screen · **Space** play/pause.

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
