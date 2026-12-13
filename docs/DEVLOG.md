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

## 2026-12-13: Quick match 1 v 1, computer opponent at your level after 30 s
**Phase:** online · **PR:** quick-bots
**What:**
- Quick match is 2 players only; the table-size picker and "Play the computer instead" button are gone.
- `web/src/match.ts`: `find` carries rating and streak (and when the search began, so a reconnect keeps its place). A DO alarm fires at the oldest searcher's 30 s mark; anyone still alone gets a quick room with one computer seat from `levelBot()` (`pickOpponent`, `targetWin 0.5`). `queue` messages carry `fillIn` for the countdown.
- `web/src/room.ts`: computer seats (`BotSeat`): created with the room, take a colour left over at start, always "on", play with `skillBot` after `botThink` pauses. A quick room needs a person to start; it closes if every person leaves.
- Game: countdown hint while searching, the bot shown as its character with rating, no timer ring on its turns, and the game is rated like a computer game (D-023). Stats record the seat as kind `bot`.
- `TUNING.online.matchFillSeconds 30`, `botThink {throw 1700, move 1300, jitter 700}`; `matchBotSeconds` removed. New `test/match.test.js`: the stand-in's expected win is 0.5 ± 0.06 at low, middle and high ratings (200 picks each).
**Why:** Keval: "if in 30s no player found then we start with both and bot must be at same level as player" and "find match online must be 2 player only" (D-023).
**How:** `wrangler dev` + headless Chrome: two people searching were paired at once (both screens show each other); one person alone saw the countdown, got Chintu (rating 1229, skill 56) against their 1200 after 30 s, played to the end (Chintu won, rating 1200 → 1163), no console errors. No bot weights or rules changed, so no recalibration.
**Result / feedback:** `npm test` 21/21, `tsc --noEmit` clean.
**Next:** report or hide offensive names; Play Data safety answers for the online name.

## 2026-12-13: Quick match with strangers
**Phase:** online · **PR:** quick-match
**What:**
- Shipped: PRs #10 and #11 merged; the game and online rooms are live at https://ishto.keval-dhol08.workers.dev (site.yml deploy passed, Pages redirects). Ops Worker redeployed so it accepts stats from the new address.
- `web/src/match.ts`: `Matchmaker` Durable Object at `/api/match` (WebSocket; plain GET = how many wait at each size). Queue by table size, oldest first; opens a quick room per full table.
- `web/src/room.ts`: quick rooms (`create(code, rules, n)`) start by themselves when n have joined, or after `matchJoinSeconds` with whoever arrived (2+), else close with `match-lost`. Start refactored into `begin()`. Host controls and "again" are off in quick rooms.
- Game: Quick match card on the Play online screen (2, 3 or 4 players), a searching screen with the count and Cancel, "Play the computer instead" after `matchBotSeconds`, straight into the game when matched, "Find another match" on the final sheet. `TUNING.online.matchJoinSeconds`, `matchBotSeconds`.
**Why:** Keval chose "Rooms plus quick match" (D-022).
**How:** `wrangler dev` + headless Chrome: a 2-player quick match played to the end (same final positions on both screens), and a 3-player match where one player's room connection is blocked: the other two waited, then the room started with 2 after 15 s.
**Result / feedback:** `npm test` green, `tsc --noEmit` clean.
**Next:** a way to report or hide offensive names if quick match gets busy; Play Data safety answers for the online name.

## 2026-12-13: Online multiplayer: friends' rooms on Cloudflare
**Phase:** online · **PR:** online-rooms
**What:**
- `web/src/room.ts`: `Room` Durable Object (one per code), WebSockets with hibernation. Lobby (join up to 4, colours, host starts, leave), the game refereed with the real engine, room-thrown shells, timeouts / away / left players played by the heuristic bot, "again" back to the lobby, idle rooms deleted after `idleHours`.
- `web/src/index.ts`: `POST /api/rooms` (new 5-character code, no 0/O/1/I/L), `GET /api/room/<code>` (exists, or WebSocket), origin check (the Worker, the Android app, localhost).
- `game/online.js`: room link with auto-reconnect and an ordered event queue; device token. `game/main.js`: Play online screen (name, colour, create, join by code, room rules), lobby (big code, Share invite via the share sheet or clipboard, players, colours, Start), online turns in the game loop, board turned so your seat is at the bottom, away markers, resync from snapshots, `?room=CODE` invite links, final sheet "Back to the room". Online games aren't rated and aren't saved locally.
- Fixes found on the way: leaving a game mid-animation or with the timer running threw errors (also for games against the computer).
- Admin: online games counted and labelled. Privacy page: online rooms section.
**Why:** Keval: "let's build multiplayer with cloudflare relay"; chose friends' rooms by code first (D-021).
**How:** `wrangler dev` + three headless Chrome players (separate storage): full 3-player games to the end with identical final positions on every screen, one player reloading mid-game and rejoining, a player leaving mid-game (their turns played within about a second), back to the room and a new game. Screens checked at 360 and 390 wide.
**Result / feedback:** `npm test` 20/20, `tsc --noEmit` clean.
- Online, each player sees the board from their own seat (view rotation in drawing and tapping only; the engine's cells never change).
**Next:** quick match with strangers; update the Play Data safety answers for the online name before the online build goes to the store.

## 2026-12-13: The game moves to Cloudflare
**Phase:** launch · **PR:** cloudflare-site
**What:**
- `web/`: the `ishto` Worker. Static assets from `web/public` (copied by `web/build.js`: game, engine, tuning, legal pages; `_headers` for caching), `/health`. Address https://ishto.keval-dhol08.workers.dev.
- `.github/workflows/site.yml` replaces `pages.yml`: tests → build → `wrangler deploy` → checks the live address answers → only then GitHub Pages becomes a redirect (index, privacy, terms, 404) to Cloudflare that keeps the path, query and hash.
- Ops Worker `ORIGINS` allows the new address (takes effect at the next ops deploy). Play listing URLs point to Cloudflare.
**Why:** Keval: "move the game itself to cloudflare instead of github pages", then online multiplayer with a Cloudflare relay (same Worker, D-020).
**How:** Checked with `wrangler dev`: home and a game against the computer at 390 wide, no console errors; `/health`; cache headers.
**Result / feedback:** `npm test` green, `tsc --noEmit` clean in `web/`.
**Next:** online rooms in the same Worker.

## 2026-12-13: Read-only stats dashboard; the ops Worker only receives stats
**Phase:** launch · **PR:** ops-stats-dashboard
**What:**
- Removed live tuning everywhere: the game no longer fetches `/config`, the Worker has no `/config` / publish / check / rollback, `src/live-knobs.js` and `stats.liveTuning` are gone (D-019).
- Game record v2: each player carries its own shell counts (`players[i].rolls`), saved with the game so a resumed game keeps them.
- New `/admin` page, read-only: **Overview** (players, games, players' win rate, typical game, games per day with win-rate line, a fair-or-not strip per difficulty, latest games), **Players** (ranked by rating; games, won, lost, win rate, streak, favourite difficulty, cowrie luck, platform, last played; search by the Stats ID shown in the game's Settings; tap for every game with opponents, result, rating change, length, their cowries and luck), **Difficulty** (verdict per difficulty against `TUNING.stats.targets` with a 95% range, by personality and table size, first-player advantage, rating spread), **Cowries** (throws vs the odds with a chi-square check, how often the luckiest thrower won, players' luck in wins vs losses, luck per game). Range and platform filters, JSON export.
- `src/stats-aggregate.js`: `luck`, `gameRow`, `playerTable`, `difficultyVerdicts`, `shellReport`. Demo records are v2.
**Why:** Keval: "old session has screwed up the admin portal… I need to monitor player which game they play how many times they win losses. Player ranks. And the cowrie possibility in each game so with data we know is our game engine is too much hard easy or moderate… No need to control anything from there. Just send stats to our ops that's it." Play Store secrets: later.
**How:** Luck = z-score of a player's total steps against the odds for that many throws (0 average, ±1 noticeable). Verdict = win rate outside target ± tolerance after `minGames`. Tested with `wrangler dev` and 594 demo games from 60 players posted through `/games`; screenshots at 1400 and 390 wide of every view, wrong-key gate; no console errors besides the expected 401. `/config` now 404.
**Result / feedback:** `npm test` 20/20, `tsc --noEmit` clean. No bot or rule change, so no calibration run.
**Next:** deploy the Worker (push to `deploy/ops`) after merge. Then: move the game to Cloudflare, and online multiplayer with a Cloudflare relay (Keval's next asks).

## 2026-12-12: Admin portal rebuilt inside the Cloudflare Worker (TootRapids way)
**Phase:** launch · **PR:** admin-worker
**What:**
- Removed the GitHub Pages ops page (`ops/`) and its copy in `pages.yml`. Nothing about ops is on Pages now.
- New admin page served by the Worker at `https://ishto-ops.keval-dhol08.workers.dev/admin` (`server/src/admin.html`), modelled on TootRapids' admin: key gate (kept for the browser session), rail with **Watch** (Overview, Bots & ratings, Matching, Fairness, filters for range and platform) and **Change** (Tuning, Advanced, History), a dock with the unpublished changes, a note, Check and Publish, and "Go back to this" in History. `/` redirects to `/admin`.
- Stats are computed in the Durable Object (`stats()`), so the page never downloads raw games (Export still can).
- `src/live-knobs.js`: every live-tunable number with its label, limits and note. The page builds its forms from it and the Worker rejects anything outside it.
- `ops/aggregate.js` → `src/stats-aggregate.js`, `ops/demo.js` → `sim/demo-stats.js`.
**Why:** Keval was disappointed with the Pages ops page: "check the toot-rapids repo how we did… a proper deployed on cloudflare only and configurable from there only… https://kevaldhol24.github.io/isto/ops/ this is not needed at all" (D-018).
**How:** Fonts are imported into the Worker as Data modules (`[[rules]]` in `wrangler.toml`, which must sit after the top-level keys or TOML swallows `name`/`main`). Tested with `wrangler dev` and 965 demo games posted through `/games`: sign-in (wrong key shows an error), every view at 1400 and 390 wide, publish two changes, Check, History, Go back to v0. No console errors besides the expected 401.
**Result / feedback:** `npm test` 18/18, `tsc --noEmit` clean.
**Next:** Keval signs in at /admin with `ADMIN_KEY`.

## 2026-12-12: Every push to main publishes a downloadable APK
**Phase:** P1 · **PR:** see below
**What:** The Android workflow now creates a GitHub pre-release (`v<version>-preview.<build>`, debug APK + AAB) on every push to `main`, not only on tags or "Run workflow".
**Why:** Keval found no APK/AAB under Releases: the release only happened on a manual run, which Claude can't start from a cloud session.
**Next:** signing secrets, then a signed `v1.0.0`.
## 2026-12-12: Fix: the site was never deployed; Worker address now shows a status page
**Phase:** launch · **PR:** ops-root
**What:**
- GitHub Pages had no deployments at all: Pages is set to "GitHub Actions" (like Getaway) but the repo had no Pages workflow, so nothing was ever published. Added `.github/workflows/pages.yml` (runs `npm test`, copies the static site to `_site`, deploys) on every push to `main`.
- The Worker's address (`/`) only returned the text "Ishto ops", which looked broken. It now shows a status page (running, live tuning version, admin key set) with a button to the dashboard; `/admin` and `/ops` redirect to the dashboard on GitHub Pages.
**Why:** Keval: "https://ishto-ops.keval-dhol08.workers.dev/ there is nothing here… everything is messed up." My mistake: I assumed branch-based Pages without being able to check it (D-007 said so), and never verified the site served.
**Result / feedback:** Worker status page and redirect checked with `wrangler dev`. Pages deploy checked from the Actions run.
**Next:** Keval to confirm the game loads at https://kevaldhol24.github.io/isto/ and the dashboard at /ops/.

## 2026-12-12: First GitHub release (preview APK), Maven mirror
**Phase:** P1 · **PR:** see below
**What:**
- CI: Gradle init script puts Google's mirror of Maven Central first (Maven Central answered HTTP 429 and broke the first build on `main`). Gradle cache via setup-java.
- Tags no longer fail without signing secrets: they make a **pre-release** with the debug APK and an unsigned AAB, and skip the Play upload. Tags may have a suffix (`v1.0.0-preview.1`); the part before the dash must match `app/package.json`.
- "Run workflow" can publish the GitHub Release itself (`github_release` input); cloud sessions can't push tags or start workflows.
**Why:** Keval: "we need app icon and release on repo". Upload-key secrets aren't set yet.
**Next:** Keval adds the `ISHTO_*` secrets, then tag `v1.0.0` for the signed Play bundle.

## 2026-12-12: Android app and Google Play pipeline
**Phase:** P1 (publish) · **PR:** #3 (claude/project-thread-j28cbu)
**What:**
- `app/`: Capacitor 9 Android project (target/compile SDK 37, min 26), app ID `com.kditlabs.ishto`. `app/build-web.js` copies the game into the app; no game fork (D-016).
- `game/native.js`: Android back button (close sheet → pause game → home → background), `platform`, `isNative`. No-op on the web. Live tuning in the app comes from the stats Worker's `/config` (stats PR), not from Pages: the emulator smoke test showed Pages blocks the app's cross-origin fetch.
- Fonts self-hosted in `game/fonts/` (Yatra One, Hind Vadodara; OFL; latin + latin-ext), Google Fonts link removed from `index.html`.
- New icon (cowrie on Kutch maroon with a stitched ring): adaptive + themed (monochrome) launcher icons, Play 512 icon, PWA PNG and maskable icons, all rendered from `app/brand/icon-parts.cjs`. Android 12+ splash on the night colour.
- `.github/workflows/android.yml`: tests → debug APK + release AAB (signed when the `ISHTO_*` secrets exist), APK content check (`aapt2 dump badging`), emulator smoke test (fails on JS errors at start-up), GitHub Release on `v*` tags, optional upload to a Play track with a service account.
- `store/`: listing text, Data safety and content rating answers (`listing.md`), feature graphic, six framed 1080×1920 screenshots, release notes. `docs/PLAYSTORE.md`: Keval's step-by-step (account, upload key, secrets, Console forms, 12 testers × 14 days, production). `docs/ANDROID.md`: how the app is built.
**Why:** Keval: "do all we need to publish the game on playstore also add app build pipeline".
**How:** Cloud sessions have no Android SDK and can't download Actions artifacts, so the app is verified by CI only (APK check + emulator logcat). Capacitor CLI 9 needs Node 24: locally used `npm i node-linux-x64@24`. Store screenshots: Playwright at 390×780 @3x with tips off and a seeded profile, raw shots in `store/raw/`, framed by `app/brand/make-store-art.cjs`. Stats/legal pages come from the stats PR (#4): privacy URL `https://kevaldhol24.github.io/isto/privacy.html`.
**Result / feedback:** CI green on PR #3: debug APK + unsigned AAB (`com.kditlabs.ishto`, targetSdk 37, INTERNET + VIBRATE only), and the emulator smoke test (API 34) boots the game (`[ishto] ready on android`) with no JS errors. It first caught the blocked Pages tuning fetch (fixed). Hosted emulators crashed rendering WebView on API 35 with swiftshader; API 34 + swangle works. `npm test` 15/15. Not yet run on a real phone.
**Next:** Keval: Play Console account, upload key + GitHub secrets, confirm app ID, then the first internal test. Fill Data safety per `store/listing.md` depending on whether stats are on.

## 2026-12-12: Stats on Cloudflare like Getaway, live tuning, Delete my stats
**Phase:** launch prep · **PR:** stats-ops (#4)
**What:**
- `server/`: `ishto-ops` Cloudflare Worker (copied and adapted from Getaway's `getaway-ops`): SQLite Durable Object with `games`, `installs`, `daycount`, `configs`, `locks`; `POST /games`, `POST /forget`, `GET /config`, `/admin/api/{games,summary,config,check,rollback,ping}`; caps 150 games per install per day and 25k per day; daily alarm deletes games older than 3 years.
- `.github/workflows/ops-deploy.yml`: deploy on push to `deploy/ops` (secrets `CLOUDFLARE_API_TOKEN`, `CLOUDFLARE_ACCOUNT_ID`, `ADMIN_KEY`).
- Game: `game/stats.js` posts `{id, key, recs}` to the Worker; install key for "Delete my stats" (new Settings row); live tuning fetched after `tuning.json` (2.5 s timeout). `TUNING.stats` now `{enabled: true, endpoint: https://ishto-ops.keval-dhol08.workers.dev, liveTuning: true, appVersion}`.
- Ops page: loads games through the admin API with the admin key; new **Live tuning** box (check, publish with note, history, go back to any version).
- Supabase schema removed; privacy policy updated (Cloudflare, Delete my stats, live settings download).
**Why:** Keval: "can we do same as we do for Getaway and publish on Cloudflare?" Getaway keeps the game on GitHub Pages and runs stats, live tuning and admin on a Cloudflare Worker (D-015).
**How:** Typed with `@cloudflare/workers-types` (`npx tsc --noEmit` clean). Durable Object RPC returns are cast at the call site (complex return types collapse to `never`).
**Result / feedback:** Ran the Worker locally with `wrangler dev`: inserts, duplicate ignored, wrong origin 403, wrong admin key 401, publish/validation/`/config`, forget with wrong and right key. End to end in Playwright: finished a game → record arrived → ops page loaded it → published live tuning (targetWin 0.57) → reloaded game applied it → "Delete my stats" removed it. `npm test` 18/18.
**Next:** Keval adds the three secrets to the isto repo; then deploy with `git push origin main:deploy/ops`.
**Later the same day:** Keval added the secrets and gave the contact email (hello@kditlabs.com, now in privacy.html and terms.html). PR #4 merged and the Worker deployed from `deploy/ops`.

## 2026-12-12: Published (PR 1 + PR 2 merged), anonymous game stats, ops page, privacy and terms
**Phase:** G1 → launch prep · **PR:** stats-ops
**What:**
- Merged PR 1 (bot foundation) and PR 2 (game look) into `main` at Keval's request; GitHub Pages serves `main`.
- `game/stats.js`: one anonymous summary per finished game (random install id, difficulty, bot skills/ratings, player rating before/after, winner, throws, seconds, throw-value counts, timeouts, per-player captures). Queued in localStorage, sent in batches when online. **Off until `tuning.json` has `stats.enabled` + endpoint** (D-014). Settings switch "Share anonymous game stats" (default on) clears the queue when turned off, and shows a short Stats ID for deletion requests.
- `ops/`: `schema.sql` (Supabase table, insert-only RLS, `ops_export(secret)` for reading), `aggregate.js` (shared by browser and Node), `demo.js` (made-up data from the real rating code), `index.html` (dashboard), `README.md` (setup and how to read it). `sim/ops-report.js` prints the same from an export.
- Dashboard: win rate by difficulty vs rating prediction with suggested rating shift, calibration plot + Brier score, adaptive per-player spread and losing runs, table size, characters, rating spread and drift, game length, first-player advantage, shell odds chi-square, platforms, versions, and "what to tune" suggestions with the `tuning.json` change.
- `privacy.html` and `terms.html`, linked from the home screen and Settings.
**Why:** Keval: "merge it and then build a stats ops like probability winning rates etc so we can tune in future, build privacy policy page". Play Store packaging is handled in a separate thread.
**How:** Prediction-vs-actual only uses settled players (gamesPlayed > 10), otherwise lagging provisional ratings make every bot look mis-rated. Supabase writes use the public anon key with insert-only row-level security; reading needs the ops secret through a security-definer function, so no admin key is ever in a browser.
**Result / feedback:** Playwright: finished a game with a mocked Supabase endpoint; the row arrived in the right shape and the queue emptied. Ops page checked with demo data at 1280 and 390 wide, no console errors. `npm test` 18/18 (3 new ops tests).
**Next:** Keval picks the stats backend (Supabase recommended) and gives the contact email (placeholder `CONTACT_EMAIL` in privacy.html and terms.html).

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
