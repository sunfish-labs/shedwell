# Native apps plan: Capacitor (iOS, Android) and Tauri (Mac, Windows)

Shedwell is already an installable PWA. Native wrappers are worth doing for three reasons: store discovery,
**background playback** (a PWA's audio stops when the phone locks or you switch apps), and deeper OS
integration (open `.html`/irealb files from other apps, share sheet, media controls on the lock screen).
Both wrappers reuse the same `dist/` build, so the web app stays the single codebase.

Status: plan only. No native prototype has been built yet (see "First steps" for the order).

## Summary

| | Capacitor (iOS, Android) | Tauri 2 (macOS, Windows, Linux) |
|---|---|---|
| Web engine | iOS: WKWebView (Safari engine). Android: system WebView (Chromium) | macOS: WKWebView. Windows: WebView2 (Chromium/Edge). Linux: WebKitGTK |
| Code changes | Small: bundle `dist/` with `BASE=/`, skip the service worker in the shell, add native plugins below | Small: same `dist/`, Rust shell is ~boilerplate; file associations in `tauri.conf.json` |
| App size | ~5–10 MB + 1.4 MB samples | ~5–10 MB (no bundled Chromium, unlike Electron) |
| Background audio | Needs native work (see below) | Not an issue on desktop; disable App Nap on macOS |
| Cost to publish | Apple Developer Program $99/year; Google Play $25 once | Mac App Store or notarized download: same $99/year Apple account. Windows: Microsoft Store listing (individual accounts are currently free), or a code-signing certificate (roughly $100–400/year, or Azure Trusted Signing at a few dollars a month) for a signed installer |

Prices are as last published by each vendor that I know of; confirm them before paying.

## What changes in the code

1. **Base path and service worker.** Build with `BASE=/`. Inside a native shell the files are local, so the
   service worker adds nothing; register it only when `!window.Capacitor && !window.__TAURI__`.
2. **Storage.** IndexedDB works in both shells, but iOS can evict WebView storage under pressure. Mirror the
   library to a file (Capacitor Filesystem / Tauri fs plugin) on each save, and restore from it at startup.
3. **Audio session (iOS).** Set `AVAudioSession` category `.playback` in the native app delegate so the
   ringer switch does not mute playback. The web code already tries `navigator.audioSession.type = 'playback'`;
   native code makes it reliable.
4. **File import and sharing.** Register document types for `.html`/`.txt`/`.json` and an "Open in Shedwell"
   share target, then pass the text to the existing `importText()` path. Do *not* claim the `irealb://` URL
   scheme: another app owns it, and two apps claiming one scheme gives users unpredictable behaviour.
5. **Media controls.** The page already sets Media Session metadata. On Android that needs a foreground
   service with a media notification (below); on iOS, `MPNowPlayingInfoCenter` via a small plugin.
6. **Haptics, keep-awake.** Keep the screen awake while playing (Capacitor `@capacitor-community/keep-awake`).

## Audio latency

Shedwell schedules every note ahead of time on the AudioContext clock (look-ahead scheduler), so *output
latency* only delays the whole band equally; it does not make timing uneven. What latency affects is how fast
the band responds to a tap (play, tempo change) and how well a user can play along with a metronome feel.

- **iOS WKWebView:** typically 10–25 ms output latency, similar to Safari. Fine.
- **Android WebView:** varies by device, commonly 20–80 ms; some budget phones are worse. Acceptable for
  practice playback. If needed later, a native engine (Oboe/AAudio) plugin could render the same `NoteEvent`
  list the arranger already produces, since arrangement is pure data and separate from audio output.
- **Desktop (Tauri):** WKWebView and WebView2 are close to their browsers: ~10–20 ms.

The app shows a latency-compensation slot in the engine (`latency`); expose it as a setting if users report
drift against external sound.

## Background playback

This is the main reason to go native on phones.

- **iOS:** add `audio` to `UIBackgroundModes` and keep an active `.playback` audio session. Web Audio inside
  WKWebView is still suspended when the app goes to the background on some iOS versions. The robust fix is to
  render audio natively while backgrounded: either (a) render the next few choruses to a buffer with
  `OfflineAudioContext` and hand it to `AVAudioPlayer`, or (b) a native sampler fed by the arranger's event
  list. Start with (a): it reuses all existing code and only loses live tempo/key changes while locked.
- **Android:** a foreground service with a `MediaSession` notification keeps the process alive; WebView audio
  continues while that service runs. Needs the `FOREGROUND_SERVICE_MEDIA_PLAYBACK` permission on Android 14+.
- **macOS:** disable App Nap while playing (`NSProcessInfo beginActivity`), or timers in the hidden window are
  throttled. The scheduler runs in a Worker, which helps, but App Nap can still delay it.
- **Windows:** WebView2 keeps running when minimized. Nothing needed.

## Store requirements

- **Apple App Store:** guideline 4.2 rejects apps that are "just a website". Shedwell qualifies through
  offline use, background audio, file import and local storage, but say so in review notes. Needs a privacy
  "nutrition label" (Shedwell collects no data), screenshots for 6.9" and 13" displays, and a support URL.
  Do not mention other apps' names in the listing.
- **Google Play:** target the current required API level, complete the Data safety form (no data collected),
  content rating questionnaire, and closed testing with at least 12 testers for 14 days for new personal
  developer accounts before production access.
- **Mac App Store / notarized download:** sandbox entitlements (user-selected file read/write), hardened
  runtime, notarization. Outside the store, a notarized DMG is enough.
- **Microsoft Store:** MSIX package from Tauri's bundler; store signing is done by Microsoft.

## First steps (in order)

1. Capacitor shell for iOS with `.playback` audio session and `BASE=/` build; test ringer-switch and lock.
2. Background audio via OfflineAudioContext pre-render on iOS.
3. Android shell with foreground media service.
4. File import (document types, share target) on both.
5. Tauri shell for macOS and Windows with file associations; App Nap handling.
6. Store listings and review notes.
