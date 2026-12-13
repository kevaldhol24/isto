# Tech: code map, commands, tests

Plain JavaScript (ES modules), **no dependencies, no build step** for the game (the Android shell in `app/` has its own npm dependencies), Node 20+. The same files run in Node (simulation) and in the browser (the game). See D-001 and D-007.

## Code map
| File | What |
|---|---|
| `src/engine.js` | Rules engine: paths, throws, legal moves, captures, turn order, `playGame`. Pure and deterministic given an RNG. State is a small object of typed arrays (cheap to clone). |
| `src/rng.js` | Seeded PRNG (`mulberry32`) and `mixSeed`. Same seed → same game everywhere. |
| `src/eval.js` | Position features (progress, home, risk, threat, …), the reach table (chance of hitting a square d away in one turn, chained 4/8 throws included), hand weights. |
| `src/weights.js` | Weight sets. `tuned` = output of `sim/tune.js`. |
| `src/bots.js` | `randomBot`, `prototypeBot` (the first page's heuristic), `heuristicBot` (greedy on weights), `searchBot` (expectimax, 2 throws deep), `rolloutBot` (Monte-Carlo; kept for reference, see D-004). |
| `src/skill.js` | `skillBot`: 0..100 skill knob + personalities. `skillToLevel`, `skillRating`. |
| `src/calibration.js` | **Generated** by `sim/calibrate.js`: level → rating table, skill → level map, personality offsets. |
| `src/adaptive.js` | Hidden player rating, `recordGame`, `pickOpponent` (quiet difficulty matching). |
| `src/registry.js` | Build bots from JSON specs (so they can cross worker threads). |
| `sim/match.js` | Single-thread match runner with seat rotation and common random numbers. |
| `sim/arena.js` | Parallel arena over all cores + CLI + Wilson confidence intervals. |
| `sim/tune.js` | Cross-entropy-method self-play tuning of weights (`--bot heuristic|search`). |
| `sim/calibrate.js` | Measures every skill level, writes `src/calibration.js` and `sim/results/calibration.json`. |
| `sim/adaptive-sim.js` | Simulated players vs `pickOpponent` to check the matching keeps games close. |
| `sim/results/` | Logs of the runs quoted in the docs. |
| `index.html` | The game's single page (GitHub Pages serves the repo root). |
| `game/main.js` | Game UI: screens, turn loop, input, animations, saving, adaptive hookup. Uses `src/` for all rules and bots. |
| `game/art.js` | All artwork as SVG in code: embroidered board, Sankheda pieces, cowries, character medallions. Board geometry (`B`, `cellCenter`). |
| `game/audio.js` | Sounds synthesised with Web Audio (no files) + vibration. |
| `game/styles.css` | All styling. Mobile portrait first; wide screens get board left, tray right. |
| `src/tuning.js` | Every retunable number + `applyTuning(json)` / `exportTuning()`. |
| `tuning.json` | Live tuning the game fetches at start-up (see "Retuning after launch"). |
| `manifest.webmanifest`, `game/icon.svg`, `.nojekyll` | Installable web app bits. |
| `game/online.js` | Online rooms client: WebSocket link with reconnect and an ordered event queue (D-021). |
| `web/` | The `ishto` Worker: serves the game (D-020), hosts online rooms (`src/room.ts`, D-021) and quick match (`src/match.ts`, D-022). |
| `game/native.js` | Android app glue (back button, platform). No-op in browsers. |
| `game/fonts/` | Self-hosted Yatra One + Hind Vadodara (OFL), used by web and app. |
| `game/icons/` | PWA / touch icons (rendered by `app/brand/make-icons.cjs`). |
| `app/` | Android app (Capacitor). See `docs/ANDROID.md`. |
| `store/` | Google Play listing text, answers and graphics. See `docs/PLAYSTORE.md`. |
| `.github/workflows/android.yml` | Builds the Android app (debug APK, signed AAB) and smoke-tests it. |
| `prototype/index.html` | The first playable page (old bot, old rules copy). Kept for reference only. |
| `test/` | `node:test` tests. |

## Running the game locally
ES modules need a web server (not `file://`):
```
python3 -m http.server 8000   # then open http://localhost:8000/
```
Debug handle in the console: `__ishto` (current game, setup, settings).

## Deploy (Cloudflare)
The game is served by the `ishto` Cloudflare Worker (`web/`, D-020) at `https://ishto.keval-dhol08.workers.dev`. Merge to `main` and `.github/workflows/site.yml` runs the tests, copies the game into `web/public` (`web/build.js`, no bundling) and deploys it as the Worker's static assets. GitHub Pages then only serves a redirect (`web/pages-redirect/index.html`, also as `privacy.html` and `terms.html`) so old links keep working.
Locally: `cd web && npm install && npm run dev` (http://localhost:8788), or plain `python3 -m http.server 8000` at the repo root as before.

## Retuning after launch
The game loads `tuning.json` at start-up and merges it over the defaults in `src/tuning.js` (`applyTuning`). You can change the bot weights, personalities, skill curve, difficulty presets, adaptive targets, pacing, default rules or the calibration table **without touching code**: edit `tuning.json`, push to `main`, and players get it on their next visit. Keys you leave out keep their defaults; malformed weights are ignored.
- Regenerate the full file from code: `node sim/export-tuning.js`.
- After changing weights or the skill curve, re-run `node sim/calibrate.js` and then `export-tuning` so the calibration in the file matches the bots.
- Game results are kept on the player's device (`localStorage` key `ishto.stats`, last 100 games) for a future analytics hookup. Nothing is sent anywhere yet.

## Commands
```
npm test                                        # rules + bot tests (~10 s)
node sim/arena.js --pairs 2000 skill:60 skill:80   # head to head, all cores
node sim/arena.js --pairs 1000 search heuristic:tuned heuristic:tuned heuristic:tuned   # 4 players
node sim/tune.js --gens 40 --pop 24 --pairs 4000     # retune heuristic weights (~8 min on 4 cores)
node sim/calibrate.js --pairs 4000                   # re-measure skill levels (~20 s)
node sim/adaptive-sim.js --players 40 --games 60     # check difficulty matching (~15 s)
```
Arena bot shorthand: `random`, `prototype`, `heuristic[:hand|tuned]`, `search[:depth]`, `expert[:rollouts]`, `skill:<0-100>[:personality]`. Options: `--pairs N`, `--seed N`, `--p 0.5`, `--no-kill`.

## How fair comparisons are made
- Every seed is played once per seat rotation with the **same dice stream** (dice and bot randomness use separate RNGs), so seat advantage and dice luck cancel out between the bots.
- Results report a 95% Wilson interval. 4000 pairs (8000 games) gives about ±1 percentage point.

## Speed (4-core cloud box)
- Greedy heuristic bots: ~25,000 2-player games/s across 4 threads.
- Search bot (depth 2): ~700 games/s. One decision takes about 1 ms, fine for phones.

## Gotchas
- After any change to rules, features, weights or bots, re-run `sim/calibrate.js`: the skill table is only valid for the bots it measured.
- `src/calibration.js` is generated; don't hand-edit it.
- The engine's `legalMoves` lists one pawn per square; UIs that let the player tap any pawn should map the tap to the pawn index on that square.

## Game stats and ops
- `game/stats.js` queues one anonymous record per finished game and posts batches to the `ishto-ops` Cloudflare Worker (`TUNING.stats.endpoint`). Respects the Settings switch; "Delete my stats" calls `/forget`. Record v2: each player has its own shell counts (`players[i].rolls`). Nothing is tuned from the Worker (D-019).
- `server/`: the Worker (TypeScript, one SQLite Durable Object). Its own `package.json` (wrangler); the game itself still has no dependencies or build. Deployed by `.github/workflows/ops-deploy.yml` on a push to `deploy/ops`. See `server/README.md`.
- Admin page: served by the Worker itself at `https://ishto-ops.keval-dhol08.workers.dev/admin` (`server/src/admin.html`, the TootRapids pattern, D-018). Sign in with `ADMIN_KEY`. Read-only (D-019): Overview, Players (ranked by rating, tap one for every game with its cowrie throws and luck), Difficulty (too hard / too easy / about right per difficulty, by personality and table size), Cowries (throws vs the odds, does luck decide games). Range and platform filters, JSON export.
- `src/stats-aggregate.js` does the stats maths (runs in the Worker and in Node: `node sim/ops-report.js <export.json | --demo>`). `playerTable`, `gameRow`, `difficultyVerdicts`, `shellReport` and `luck` feed the admin page. Verdict targets are `TUNING.stats.targets` (bundled into the Worker, so changing them needs an ops deploy).
- Legal pages: `privacy.html`, `terms.html` at the repo root. Update them if the stats record changes.

