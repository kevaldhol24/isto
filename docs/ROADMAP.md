# Ishto: roadmap

Work top to bottom. Tick boxes as you go and keep **Current status** up to date.

## Current status (13 Dec 2026)
- Browser prototype played by Keval: "good game, I liked it" (`prototype/index.html`, own rules copy and the old bot).
- **B1 (bot foundation) done:** rules engine, simulation harness, tuned heuristic, expectimax expert, skill knob, personalities, calibration, adaptive matching. Numbers in `docs/BOT.md`.
- **G1 (game look) in review:** full polished web game on GitHub Pages using the real engine and bots: home, setup, play, results, how-to, settings, characters, animations, sound. Retunable through `tuning.json`.
- **G1 feedback round 1 done:** tap-the-piece moves, Ludo-style seats round the board with a turn timer ring, rules removed from play. Round 2: portrait only (D-012), route arrows off the grid lines, softer crosses. Chess.com-style rating replaces levels (D-013).
- **Published:** PR 1 + 2 merged to `main` (GitHub Pages). Stats on a Cloudflare Worker (like Getaway) + privacy/terms in PR #4. Admin portal rebuilt inside the Worker at `/admin` the TootRapids way (D-018); the GitHub Pages `/ops/` page is gone.
- **P1 (Google Play) prepared:** Android app (Capacitor, `app/`), signed-bundle CI, store listing and graphics in `store/`. Waiting on Keval's account steps in `docs/PLAYSTORE.md` (tick its Status list as steps are done).
- **Admin is read-only stats (D-019):** players, ranks, wins/losses, every game with its cowrie throws, difficulty verdicts. Nothing is tuned live any more.
- **Hosting moved to Cloudflare (D-020):** https://ishto.keval-dhol08.workers.dev; Pages redirects there.
- **Online play (D-021):** friends' rooms by code on the `ishto` Worker; the room referees with the real engine.
- **Quick match (D-022, D-023):** 1 v 1 with a stranger; after 30 s, a computer opponent at your rating instead.
- **Next:** Play Store secrets later.

## B1: Bot foundation
- [x] Rules engine with tests, deterministic, ~25k games/s
- [x] Parallel arena with seat rotation, common random numbers and confidence intervals
- [x] Heuristic evaluation (9 features) tuned by self-play (CEM): beats the prototype bot 62%
- [x] Expert: expectimax 2 throws deep: beats the tuned greedy bot 57%
- [x] Skill knob 0–100, spread evenly in rating; personalities: balanced, camper, runner, hunter
- [x] Adaptive matching (hidden rating, 55% target) checked with simulated players

## B2 / G1: Feel it in play
- [x] Game uses `src/` directly (engine + `skillBot`); prototype kept only for reference
- [x] Difficulty picker (Adaptive / Easy / Medium / Hard / Expert); adaptive profile in localStorage
- [x] Bot personalities as characters with names, roles and short lines
- [x] Polished look, animations, sound, haptics, tips, save and resume, pass and play
- [x] Everything retunable from `tuning.json` (D-008)
- [ ] Keval playtests each level on his phone: does Easy feel human or dumb? Does Expert feel unfair?
- [ ] Confirm house rules with Keval (D-002), especially locked pawns circling
- [ ] Hook `ishto.stats` up to real analytics when we choose a service (needs a privacy note)

## P1: Publish on Google Play
- [x] Android app shell (Capacitor 9, offline, back button) (D-016)
- [x] Icons, splash, self-hosted fonts
- [x] CI: debug APK, signed AAB, emulator smoke test, GitHub Release, optional Play upload
- [x] Store listing text, screenshots, feature graphic, Data safety / content rating answers
- [ ] Keval: Play Console account, upload key + secrets, first internal test (`docs/PLAYSTORE.md`)
- [ ] Closed test with 12 testers for 14 days, then production
- [ ] Later: in-app review prompt, Play Games sign-in / achievements, iOS (Capacitor can add it)

## B3: Stronger top end
- [ ] The best bot is only ~45 rating above the greedy one: dice luck caps how much skill can show. Try: tuned leaf weights for the search bot, depth 3 with move ordering, endgame tables for the race to home
- [ ] Measure 3 and 4 player games separately (weights were tuned for 2 players)
- [ ] Human-likeness: think-time, occasional "obvious" mistakes only at low skill, never at high skill

## B4: Game (after the bot)
- [ ] Choose client stack (D-001): web (PWA / portals) vs Godot 4.3 like Keval's other games
- [ ] Art direction: original board, cowries, pawns; Gujarati motifs
- [ ] Progression / XP that feeds the hidden rating
- [ ] Online play later
