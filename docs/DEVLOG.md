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
