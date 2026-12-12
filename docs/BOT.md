# The Ishto bot

Goal: there are no online players at launch, so the computer opponent has to feel like a real opponent. It should be beatable but not easy, and it should never feel like it always wins or always loses. Plan agreed with Keval (12 Dec 2026): build a strong bot first, measure it, weaken it on purpose, add personalities, match players quietly, and **never cheat the shells**.

All numbers below come from `sim/` runs (logs in `sim/results/`), 2 players, p = 0.4, capture-to-enter on, unless stated. "Pairs" = each seed played in both seats with the same dice.

## 1. How a bot sees the board (`src/eval.js`)
Nine features, all from one player's point of view:

| Feature | Meaning |
|---|---|
| `prog` | squares travelled by my pawns (home = 24) |
| `home` | my pawns home |
| `deploy` | my pawns out on the track |
| `safe` | my pawns parked on crosses |
| `risk` | expected progress I lose to captures next turn |
| `threat` | expected opponent progress I can capture next turn |
| `opp` | average opponent progress |
| `unlock` | I have a capture (inner ring open) |
| `stall` | my pawns piling up at the gate while locked |

`risk` and `threat` use a **reach table**: the exact chance that a pawn d squares behind can land on a square this turn, with the real shell odds and chained 4/8 extra throws. So the bot knows a 2 is likely, a 4 is rare, and an 8 then a 1 gets you 9 squares.

## 2. The bots (`src/bots.js`)
| Bot | How it picks a move | Strength |
|---|---|---|
| `random` | any legal move | loses ~97% to the prototype bot |
| `prototype` | hand-written scores (the first browser page) | rating 1420 |
| `heuristic` (tuned) | best weighted feature score after the move (1 move deep) | rating 1500 (the reference) |
| `search` (expert) | expectimax: every possible next throw with its real probability, my best reply or the opponent's likely reply, 2 throws deep | rating ~1544 |
| `rollout` | Monte-Carlo: play many random futures per move | rejected (D-004): too noisy, lost 82% to `heuristic` |

**Self-play tuning** (`sim/tune.js`, cross-entropy method): candidates play paired games against the current champion and an anchor bot; the best quarter moves the search distribution. 2-player and 3–4-player games got separate weights, because the 2-player weights did worse than the prototype bot in 4-player games (22.6% vs about 25%).

Head to head (95% intervals about ±1 point):
- tuned vs hand-set weights: **61.2%** (20,000 games)
- tuned vs prototype: **61.9%** (10,000). At p = 0.5: 62.9%
- search vs tuned: **56.8%** (6,000). Search vs prototype: **70.5%** (6,000)
- 4 players, tuned vs 3 prototypes: **28.9%** (25% = equal; 12,000 games). 3 players: 40.4% (33% = equal)
- 4 players, search vs 3 tuned: 26.0% (3,200). Search adds little with 4 players, because 2 throws deep only reaches the next player.

**Luck matters a lot.** Even the best bot wins only about 56% against the greedy one. The whole range from random play to the expert spans about 700 rating points. That's why a skill knob can make games close without anything dramatic.

## 3. Skill knob (`src/skill.js`)
Inside, the bot has a **level** from 0 to 100:
- **Levels 0–80:** the tuned heuristic scores every move, and a move is drawn from a softmax over those scores. Low levels have a high temperature plus an occasional purely random pick (60% at level 0, 0% at 80). The weak bot mostly takes the second-best move when two moves are close, which looks human. It doesn't throw games with absurd moves.
- **Levels 80–100:** a growing share of decisions use the search bot (0% at 80, 100% at 100).

The levels are bunched (levels 0–40 are all very weak). So the **public skill 0–100** is mapped to levels so that every 10 points is the same rating gap, about 67 points (`sim/calibrate.js` → `src/calibration.js`):

| Public skill | Level | Rating | Chance a skill-50 player wins |
|---|---|---|---|
| 0 | 0 | 870 | 87% |
| 20 | 24 | 1005 | 76% |
| 40 | 41 | 1140 | 60% |
| 50 | 48 | 1207 | 50% |
| 60 | 54 | 1274 | 40% |
| 80 | 66 | 1409 | 24% |
| 90 | 72 | 1477 | 17% |
| 100 | 100 | 1544 | 13% |

Rating maths: rating A beats rating B with chance 1 / (1 + 10^((B − A)/400)).

Suggested presets for the UI: Easy = 20, Medium = 50, Hard = 80, Expert = 100.

4-player check (one bot at a level against three level-80 bots, 25% = equal): level 0 0.3%, 40 1.4%, 60 7.8%, 70 20%, 90 26%, 100 26.4%. Weak play gets punished harder with 4 players.

## 4. Personalities
Multipliers on the tuned weights (`PERSONALITIES` in `src/skill.js`):

| Personality | Style | vs balanced (level 80) |
|---|---|---|
| balanced | tuned weights | 50% |
| camper | Keval's style: get pawns out, sit on crosses, wait for opponents to walk into range | 45.3% (−32 rating) |
| runner | races home, avoids fights | 47.4% (−18) |
| hunter | chases captures, takes risks | 49.2% (−6) |

In a 4-way game (12,000 games): balanced 27.8%, hunter 25.8%, runner 24.0%, camper 22.3%.

**About Keval's camping strategy:** it's sound, but the numbers say it's slightly too passive. Pawns waiting on a cross aren't moving, and opponents can often step past a 1–4 throw zone (8s jump it). It works best mixed in when a capture is on offer, which is what the balanced weights do. The camper stays as a personality because it *feels* different to play against. Matching compensates for its lower strength.

## 5. Quiet matching (`src/adaptive.js`)
- Each player has a hidden rating. New players start at about skill 45 (rating 1170). It moves after every game by K × (result − expected). K is 120 at first, falling to 40 after about 10 games.
- `pickOpponent` aims for the player winning about **55%** (slightly in their favour). It adds ±40 rating of random spread so games vary, and eases off after 3+ losses in a row or pushes after 3+ wins. A rubber band on the last 10 results pulls toward the target. It picks a random personality and corrects for that personality's strength.
- For 3 and 4 players, the expected result uses a Bradley-Terry model (equal ratings give 1/n).

Simulated players, 40 each, 60 games each (`sim/adaptive-sim.js`):

| Player | First 10 games | Games 11–60 | Longest losing run |
|---|---|---|---|
| beginner (level 30) | 42% | 52.8% | 7 |
| casual (level 55) | 60% | 55.5% | 5 |
| good (level 75) | 73% | 59.7% | 6 |
| expert (level 95) | 79% | 61.1% | 6 |
| learner (30 → 80 over 40 games) | 48% | 65.6% | 6 |

(Re-run 2026-12-12 after the rating change: start 1200, step size kStart 80 → kMin 32.)

Every kind settles near the target. The exception is very strong players: they hit the **ceiling** because the best bot is only about 45 rating above the greedy one. Raising the ceiling is B3 in the roadmap.

## 5b. The player's rating (chess.com style, D-013)
- The player sees an Elo-style **rating**, on the same scale as the bots' calibrated ratings. Everyone starts at **1200** (`TUNING.adaptive.startRating`).
- **Every game against the computer is rated**, on any difficulty. Each bot carries its rating (`botRating(skill, personality)` in `src/adaptive.js`), shown next to its name. Approximate fixed-difficulty ratings (balanced personality): Easy ~1005, Medium ~1207, Hard ~1409, Expert ~1544. Weakest possible bot ~870.
- Update: `K × (result − expected)`, expected from Bradley-Terry for 3–4 players (vs the bots' average rating). K starts at 80 and drops 5 a game to 32 (about ±16 a game once settled). The first 10 games are **provisional** (shown as `1163?`).
- Adaptive mode still picks the bot from this same rating, so nothing changed in matching except the start point and step sizes.
- Because Ishto has far more luck than chess, ratings sit in a narrow band (~850–1550) and swing more game to game.

## 6. Known limits and next steps
- The ceiling (above). Ideas: tune the search bot's leaf weights (one generation took 13 minutes on 4 cores and found nothing better; see `sim/results/tune-search-2p.log`), go deeper with pruning, endgame tables for the race home.
- Ratings come from bot-vs-bot games. Human ratings need playtest data. The starting rating and the 55% target are guesses to tune.
- The adaptive ratings are calibrated on 2-player games. 4-player matching uses the same scale, which is an approximation.
- If the rules change (D-002), re-run tuning and calibration.
