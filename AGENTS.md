# AGENTS.md: guide for AI assistants

## 0. What this project is (say this to the person first)

Lyricverse is a Windows app that shows the lyrics of whatever song is playing (Spotify, Apple Music, YouTube) as big moving typography on a second monitor, timed to the words and the beat, in the album's colors. An Android app on their phone is the remote: play/pause/skip, a volume dial, styles, effects, with haptics. Both update themselves from this repo's GitHub releases.

## 1. Questions to ask the person

1. Do you just want to **use** it, or **change the code**?
2. Do you have a Windows PC and an Android phone on the same Wi-Fi?
3. (Developers) Do you have Node 22+, Rust, and for the phone app Android Studio / an Android SDK + JDK 21+?

## 2. Using it (no coding)

1. Download the Windows installer (`.exe`) from https://github.com/F0rger123/lyricverse/releases/latest and run it.
2. On the phone, open https://github.com/F0rger123/lyricverse/releases/latest/download/lyricverse.apk and install it.
3. Open the PC app, press **P**, scan the QR with the phone camera (or type the PIN in the phone app).
4. Play music. **Check it worked:** words appear on the PC within a few seconds; the phone shows the song.
- No connection? Windows Firewall must allow Lyricverse on private networks, and both devices must be on the same Wi-Fi (not guest Wi-Fi).

## 3. Developing

```powershell
npm install
npm run dev:styles     # style gallery at http://localhost:5190
npm run dev:desktop    # PC app (Tauri dev)
npm run dev:remote     # phone UI at http://localhost:5180/?demo=1
npm run build -w @lyricverse/desktop; npm run build -w @lyricverse/remote   # checks: both must pass
```
Debug APK: `cd apps/remote; npx cap sync android; cd android; .\gradlew.bat assembleDebug`.
Contracts live in `packages/shared` and `packages/styles/src/types.ts`; change both apps if you change them.
Pushing to `main` publishes a release to every user's phone and PC. If you change the Android native shell (plugins, manifest, gradle), bump `apps/remote/MIN_NATIVE` to the next version so phones are told to reinstall.

## 4. Never

- Never print, commit or upload signing keys or passwords (they live outside the repo and in GitHub secrets).
- Never push to `main` without the person's yes: it ships to their devices.
- Never add made-up lyrics to the shipped app; previews use style names or demo labels.
- Never spend money or enable paid services.
