# Ishto: roadmap

Work top to bottom. Tick boxes as you go and keep **Current status** up to date.

## Current status (12 Dec 2026)
- Browser prototype played by Keval: "good game, I liked it" (`prototype/index.html`, own rules copy and the old bot).
- **B1 (bot foundation) done:** rules engine, simulation harness, tuned heuristic, expectimax expert, skill knob, personalities, calibration, adaptive matching. Numbers in `docs/BOT.md`.
- **Next:** put the new engine and skill bot into the prototype so Keval can feel the levels (B2).

## B1: Bot foundation
- [x] Rules engine with tests, deterministic, ~25k games/s
- [x] Parallel arena with seat rotation, common random numbers and confidence intervals
- [x] Heuristic evaluation (9 features) tuned by self-play (CEM): beats the prototype bot 62%
- [x] Expert: expectimax 2 throws deep: beats the tuned greedy bot 57%
- [x] Skill knob 0–100, spread evenly in rating; personalities: balanced, camper, runner, hunter
- [x] Adaptive matching (hidden rating, 55% target) checked with simulated players

## B2: Feel it in play (next)
- [ ] Wire `src/` into the prototype page (engine + `skillBot`), replacing its own copy of the rules
- [ ] Difficulty picker (Easy / Medium / Hard / Expert + slider) and an "Adaptive" mode using `src/adaptive.js` with the profile in localStorage
- [ ] Show the bot's personality in the UI (name + one-line style)
- [ ] Keval playtests each level: does Easy feel human or dumb? Does Expert feel unfair?
- [ ] Confirm house rules with Keval (D-002), especially locked pawns circling

## B3: Stronger top end
- [ ] The best bot is only ~45 rating above the greedy one: dice luck caps how much skill can show. Try: tuned leaf weights for the search bot, depth 3 with move ordering, endgame tables for the race to home
- [ ] Measure 3 and 4 player games separately (weights were tuned for 2 players)
- [ ] Human-likeness: think-time, occasional "obvious" mistakes only at low skill, never at high skill

## B4: Game (after the bot)
- [ ] Choose client stack (D-001): web (PWA / portals) vs Godot 4.3 like Keval's other games
- [ ] Art direction: original board, cowries, pawns; Gujarati motifs
- [ ] Progression / XP that feeds the hidden rating
- [ ] Online play later
