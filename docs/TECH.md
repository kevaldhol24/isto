# Tech: code map, commands, tests

Plain JavaScript (ES modules), **no dependencies**, Node 20+. The same files run in Node (simulation) and in a browser (the game). See D-001.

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
| `prototype/index.html` | The first playable page (single file, own copy of the rules and the old bot). Not yet wired to `src/`. |
| `test/` | `node:test` tests. |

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
