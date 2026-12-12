# Dev log

One entry per task or session, **newest at the top**. Append; never rewrite history (fix mistakes with a new entry).

**Entry template**
```
## YYYY-MM-DD: <short title>
**Phase:** <id> · **Commits/PR:** <refs>
**What:** what was done (bullets)
**Why:** the reason / feedback / decision (link D-xxx)
**How:** notable implementation details, tools, gotchas
**Result / feedback:** test results, numbers (with game counts), Keval's feedback
**Next:** what's left or next up
```

## 2026-12-12: Android app and Google Play pipeline
**Phase:** P1 (publish) · **PR:** #3 (claude/project-thread-j28cbu)
**What:**
- `app/`: Capacitor 9 Android project (target/compile SDK 37, min 26), app ID `com.kditlabs.ishto`. `app/build-web.js` copies the game into the app; no game fork (D-014).
- `game/native.js`: Android back button (close sheet → pause game → home → background), `platform`, `isNative`. No-op on the web. Live tuning in the app comes from the stats Worker's `/config` (stats PR), not from Pages: the emulator smoke test showed Pages blocks the app's cross-origin fetch.
- Fonts self-hosted in `game/fonts/` (Yatra One, Hind Vadodara; OFL; latin + latin-ext), Google Fonts link removed from `index.html`.
- New icon (cowrie on Kutch maroon with a stitched ring): adaptive + themed (monochrome) launcher icons, Play 512 icon, PWA PNG and maskable icons, all rendered from `app/brand/icon-parts.cjs`. Android 12+ splash on the night colour.
- `.github/workflows/android.yml`: tests → debug APK + release AAB (signed when the `ISHTO_*` secrets exist), APK content check (`aapt2 dump badging`), emulator smoke test (fails on JS errors at start-up), GitHub Release on `v*` tags, optional upload to a Play track with a service account.
- `store/`: listing text, Data safety and content rating answers (`listing.md`), feature graphic, six framed 1080×1920 screenshots, release notes. `docs/PLAYSTORE.md`: Keval's step-by-step (account, upload key, secrets, Console forms, 12 testers × 14 days, production). `docs/ANDROID.md`: how the app is built.
**Why:** Keval: "do all we need to publish the game on playstore also add app build pipeline".
**How:** Cloud sessions have no Android SDK and can't download Actions artifacts, so the app is verified by CI only (APK check + emulator logcat). Capacitor CLI 9 needs Node 24: locally used `npm i node-linux-x64@24`. Store screenshots: Playwright at 390×780 @3x with tips off and a seeded profile, raw shots in `store/raw/`, framed by `app/brand/make-store-art.cjs`. Stats/legal pages come from the stats PR (#4): privacy URL `https://kevaldhol24.github.io/isto/privacy.html`.
**Result / feedback:** CI green on PR #3: debug APK + unsigned AAB (`com.kditlabs.ishto`, targetSdk 37, INTERNET + VIBRATE only), and the emulator smoke test (API 34) boots the game (`[ishto] ready on android`) with no JS errors. It first caught the blocked Pages tuning fetch (fixed). Hosted emulators crashed rendering WebView on API 35 with swiftshader; API 34 + swangle works. `npm test` 15/15. Not yet run on a real phone.
**Next:** Keval: Play Console account, upload key + GitHub secrets, confirm app ID, then the first internal test. Fill Data safety per `store/listing.md` depending on whether stats are on.

## 2026-12-12: Chess.com-style rating replaces levels
**Phase:** G1 · **PR:** game-look
**What:**
- The 1–100 "level" is gone. Players see an Elo-style rating on the bots' calibrated scale, starting at **1200**, marked provisional (`1163?`) for the first 10 games (D-013).
- **Every game against the computer is rated**, on any difficulty. Each bot's rating shows next to its name in the game, and under each difficulty in setup (Easy ~1005, Medium ~1207, Hard ~1409, Expert ~1544).
- Result sheet: old → new rating counting up, a green/red +/− chip, a rating chart and a note (provisional / best / opponent rating). Settings: rating, best, chart, "Reset my rating".
- Step sizes calmer: K 80 → 32 (was 120 → 40), 3–4 player games no longer ×1.5 (`multiFactor`). All in `TUNING.adaptive`.
**Why:** Keval asked how his level got to 36 after two games, then asked for a chess.com-style rating; picked "all bot games count".
**How:** `botRating()` and `isProvisional()` in `src/adaptive.js`; each bot's rating is stored in the game config. Old saved profiles carry over (same scale). Gotcha: a class called `.spark` already existed for home sparkles, so the chart is `.rchart`.
**Result / feedback:** `node sim/adaptive-sim.js` (40 players × 60 games each) still settles at 52.8–61.1% wins (table in BOT.md). Screenshots of setup, play, result and settings at 390×844. `npm test` 15/15.
**Next:** Keval's choices on timeout behaviour and pawn style.

## 2026-12-12: G1 feedback round 2: portrait only, route arrows, softer crosses
**Phase:** G1 · **PR:** game-look
**What:**
- Landscape layout removed (D-012). Every screen uses the phone-shaped portrait column, centred on wide screens (top bar now matches the board width). A phone turned sideways shows a "Turn your phone upright to play" card; the manifest asks for portrait and the game tries `screen.orientation.lock` where allowed (installed app / fullscreen).
- Route chevrons moved off the grid lines: each now sits inside its square, 30% of the way towards the next square.
- Safe-square crosses drawn at 72% opacity.
**Why:** Keval: "remove landscape, we only do vertical"; arrows overlapped the grid lines; crosses slightly too strong.
**Result / feedback:** Screenshots at 390×844, 1440×900 and 844×390 (rotate card). No console errors.
**Next:** Keval's choice on timeout behaviour and pawn style.

## 2026-12-12: G1 feedback round 1: tap the piece, Ludo layout, turn timer, landscape
**Phase:** G1 · **PR:** game-look
**What:**
- Moving: you tap the piece (or anywhere on its square), never the destination. Destination ring and route are previews only (hover on desktop, press-and-hold or keyboard focus elsewhere). Keys 1–4 still work (D-010).
- Players sit around the board like Ludo: top row above the board (left seat, top seat), bottom row below (you, right seat). In 2-player games you are bottom-left and the opponent top-right. The old header strip is gone.
- Turn timer: a ring round the active human player's avatar drains over `TUNING.pacing.turnSeconds` (15), turns orange near the end and pulses red at zero. `TUNING.pacing.onTimeout`: `'nudge'` (default: buzz, chime, reminder; nothing is played for you) or `'auto'` (throws or makes the heuristic move for you) (D-011).
- Landscape (rotated phone, tablet, desktop): players in a left column, board in the middle, tray on the right. Responsive CSS moved to the end of `styles.css` so it wins over base rules.
- In-game rules legend removed; How to play stays in the menu. First-time coach tips stay.
- "1 square" plural fixed.
**Why:** Keval: tapping both piece and destination was confusing and moved the wrong piece when two pieces could reach the same square; wants a Ludo-style vertical mobile layout with a timer border; landscape support; no rules on the play screen.
**How:** `optionFor(e)` maps a click to the piece's option or to the square under the pointer (`cellAt`). Timer uses rAF and only counts down while not paused, no sheet open and the tab visible.
**Result / feedback:** Headless Chromium at 390×844, 360×740, 844×390, 740×360, 1024×768 and 1440×900: full games with taps on pieces, no console errors. Timer checked in both modes with a 2 s override. `npm test` 15/15.
**Next:** Keval to pick timeout behaviour (nudge vs auto-play) and the pawn style.

## 2026-12-12: The game look (G1): polished web game on GitHub Pages
**Phase:** G1 · **PR:** game-look (stacked on bot-foundation)
**What:**
- `index.html` + `game/` (main, art, audio, styles): home with a 3D board hero, new-game setup (vs computer with 1–3 characters, or pass and play for 2–4), the play screen, results with level change and petals, how-to cards, settings, pause, save and resume.
- Art all in SVG code: Kutch-embroidered board (chain-stitch grid, mirrors, stitched crosses, lotus home medallion, route chevrons), Sankheda lacquered pieces, cowries with real mouth/back faces, brass thali tray, four character medallions (D-009).
- Motion: shells thrown in arcs with flips and bounces, landing on their real faces, counted shells ringed; pieces hop square by square; captures fly back with a spin and a board shake; sparkles at home; "Throw again" banners; bots' speech bubbles.
- Sound synthesised in Web Audio (shell rattle and clicks, wooden hops, capture knock, temple bell, win run) + vibration.
- Tap a glowing piece or its destination ring (red = capture, star = home); hover shows the route. Keys: Space throws, 1–4 picks.
- `src/tuning.js` + `tuning.json`: every tunable number overridable at load time (D-008). Test added.
**Why:** Keval: deploy on GitHub Pages; make the engine tunable after launch; "unleash yourself… a polished UI… take care of minute details".
**How:** No build: ES modules straight from `src/` (D-007). Pieces are DOM buttons positioned in board units (`--u`) and animated with the Web Animations API; the turn loop is one async function with a game token so restarts can't leak old loops.
**Result / feedback:** Tested in headless Chromium at 360×740, 390×844 and 1440×900: no console errors through full games (vs computer and 4-player pass and play), win screen, settings, how-to. Fixed during testing: tip card covering the tray, shells overlapping, wide-screen CSS order, lock chip covering pieces. `npm test` 15/15.
**Next:** Keval's phone playtest and feedback.

---

## 2026-12-12: Bot foundation: engine, simulation, tuned bots, skill and matching
**Phase:** B1 · **PR:** first PR of the repo
**What:**
- `src/engine.js` rules engine, `src/eval.js` features, `src/bots.js` (random, prototype, heuristic, search, rollout), `src/skill.js`, `src/adaptive.js`, generated `src/calibration.js`.
- `sim/` arena (parallel), CEM tuner, calibration, adaptive-matching simulation; logs in `sim/results/`.
- Docs set: RULES, BOT, TECH, DECISIONS, ROADMAP. Prototype page copied to `prototype/`.
**Why:** Keval: "if we nail the bot, the rest is just UI". No online players at launch, so the bot must feel challenging without always winning or always losing. He asked for a strong bot first, measured, then weakened on purpose, with personalities and quiet matching, and never rigged shells (D-003 to D-006).
**How:**
- Rollouts were too noisy (lost 82% to greedy at 32 rollouts/move), so the expert is expectimax over exact throw odds (D-004).
- Found a deadlock in the prototype's "block at the gate" rule; switched to circling (D-002).
- 2-player weights played 4-player games worse than the prototype bot (22.6% vs ~25%), so 3–4 player games get their own tuned weights (now 28.9% vs three prototypes).
- Tried tuning the search bot's leaf weights: 13 min per generation, no gain in gen 0; stopped, left for B3.
- Fair testing: each seed played in every seat rotation with the same dice.
**Result / feedback:** see `docs/BOT.md`. Headline: tuned heuristic beats the prototype bot 62% (20k games); search beats tuned greedy 57%; skill 0 vs skill 100 ≈ 2% vs 98%. Simulated players settle near a 54–60% win rate with adaptive matching. Keval's own style (camp on crosses) measured as the "camper" personality: slightly weaker than balanced (about 45% head to head).
Keval's feedback on the prototype: liked it; wants to understand and control bot difficulty.
**Next:** B2: wire the engine and skill bot into the prototype; Keval playtests the levels.
