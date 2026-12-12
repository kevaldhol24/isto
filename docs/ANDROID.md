# Android app: how it is built

The Android app is a thin **Capacitor 9** shell around the same web game GitHub Pages serves. The game code is not forked: `app/build-web.js` copies `index.html`, `game/`, `src/`, `tuning.json`, the manifest and the legal pages into `app/www`, and Capacitor packs that into the APK/AAB. Why Capacitor and not a TWA: D-014. Publishing steps: `docs/PLAYSTORE.md`.

## Layout
| Path | What |
|---|---|
| `app/package.json` | Capacitor dependencies and **the app version** (`version` → Android `versionName`). Node 24+. |
| `app/capacitor.config.json` | App ID `com.kditlabs.ishto`, name, splash, system bars. |
| `app/build-web.js` | Copies the game into `app/www` and adds `capacitor.js` (Capacitor's runtime) to `index.html`. |
| `app/android/` | The Android Studio project (committed). Signing and version code in `app/build.gradle`; portrait lock, permissions in `AndroidManifest.xml`; icons, splash and colours in `res/`. |
| `app/brand/icon-parts.cjs` | The icon art (SVG on Android's 108-unit adaptive grid). `node app/brand/make-icons.cjs` renders every launcher, Play and web icon PNG. |
| `app/brand/make-store-art.cjs` | Renders the Play feature graphic and framed screenshots into `store/` (needs the game served on :8765, see the file). |
| `game/native.js` | The only app-aware game code. No-op in a browser. Back button, `platform`, `isNative`. |
| `store/` | Store listing text, Data safety answers, graphics, release notes. |
| `.github/workflows/android.yml` | CI: tests, debug APK, release AAB (signed when secrets exist), APK checks, emulator smoke test, GitHub Release + Play upload on tags. |

## What differs in the app
- **Offline first.** Everything is bundled, fonts included (`game/fonts/`, self-hosted for the web too).
- **Live tuning.** The app loads its bundled `tuning.json`, then the live config from the stats Worker (`GET /config`, see `game/stats.js` / `server/`), exactly like the web game. It can't read `tuning.json` from GitHub Pages: Pages sends no CORS header for the app's `https://localhost` origin (found by the emulator smoke test).
- **Back button.** Closes an open sheet, pauses a running game, goes back to home from other screens; on home it sends the app to the background (the game is saved).
- **Portrait lock** in the manifest (Android 16+ ignores it on tablets and foldables; the game already shows its turn-upright card there).
- **Edge to edge.** Capacitor's System Bars plugin with `insetsHandling: native`: the WebView honours `viewport-fit=cover` and `env(safe-area-inset-*)`, which `styles.css` already uses.
- **Haptics** use `navigator.vibrate`, so the manifest has the `VIBRATE` permission.
- **Permissions:** `INTERNET` (tuning, stats when enabled) and `VIBRATE`. Nothing else.

## Commands
```bash
cd app
npm ci                 # Capacitor (needs Node 24+)
npm run sync           # copy the game into the app + cap sync android
npm run open           # open in Android Studio (Run ▶ on a phone or emulator)
cd android && ./gradlew assembleDebug     # debug APK at app/build/outputs/apk/debug/
./gradlew bundleRelease -PversionCode=5   # release AAB (signed if ISHTO_KEYSTORE_* are set)
```
Local signing: put `ISHTO_KEYSTORE_FILE`, `ISHTO_KEYSTORE_PASSWORD`, `ISHTO_KEY_ALIAS`, `ISHTO_KEY_PASSWORD` in `~/.gradle/gradle.properties` or the environment.

Cloud Claude sessions have no Android SDK and can't download build artifacts: verify app changes through the CI run (APK check + emulator smoke test logs).

## Versioning
- `versionName` = `app/package.json` `version`. A tag `vX.Y.Z` must match it or CI fails.
- `versionCode` = 100 + the workflow run number, so it always goes up.

## Updating Capacitor
`cd app && npm i @capacitor/core@latest @capacitor/android@latest @capacitor/app@latest @capacitor/splash-screen@latest -D @capacitor/cli@latest && npx cap migrate`, then check Google Play's target SDK rule (new apps and updates must target a recent API level every August).
