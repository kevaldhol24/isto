# CLAUDE.md: start here

**Ishto** is a digital version of the Gujarati folk board game Ishto (Chowka Bara / Ashta Chamma), by KDIT Labs (Keval Dhol). 2 to 4 players race four pawns round a 5x5 board, moving by throws of four cowrie shells. Public-domain game: use original art and names.

**Current focus:** the polished web game (G1) is in Keval's hands for feedback; the bot must stay challenging without always winning or always losing. Deployed to Cloudflare from `main` (the `ishto` Worker in `web/` serves the files as-is, no build; D-020).

## Read before doing anything
1. `docs/ROADMAP.md`: current status and what's next. Update it as you work.
2. Top entries of `docs/DEVLOG.md` (newest first): what past sessions did and Keval's feedback.
3. `docs/DECISIONS.md`: what's decided and why. Don't silently reverse a decision; add a new entry.
4. As needed: `docs/ANDROID.md` (the Android app and its CI), `docs/PLAYSTORE.md` (Play Store steps and their status), `docs/RULES.md` (exact rules the engine implements), `docs/BOT.md` (bot design, measured strengths, difficulty system), `docs/TECH.md` (code map, commands, tests).

## How we work with Keval
- Keval is a solo developer. He plays the builds and gives feedback; Claude does design, code, simulation and testing.
- He wants direct, honest answers. Push back with reasons when needed. Discuss before big changes.
- He cares that the shell odds feel like real cowries (p = 0.4), not a coin flip.

## Ground rules
- **Never rig the shells.** Difficulty comes only from how well the bot chooses moves (D-003).
- **Log every session in `docs/DEVLOG.md`** (newest on top, template there), in the same commit as the work. Include Keval's feedback.
- Work on a branch and open a PR. Small, descriptive commits. Keep `npm test` green.
- Any change to rules, features, weights or bots: re-run `node sim/calibrate.js` and update the numbers in `docs/BOT.md`. Quote numbers from runs, with game counts.
- No dependencies and no build step unless there's a strong reason (the engine must drop into any client; the Worker serves the files as-is).
- Retunable numbers go in `src/tuning.js` (and `tuning.json`), not as constants in code.
- Visual changes: check phone portrait (360–390 wide) and desktop with headless Chromium screenshots before handing over.
- Cloud sessions can only download from GitHub, npm and PyPI. They can't build Android locally or download CI artifacts: check app changes through the Android CI run logs.
- The game must keep working as a plain web page. App-only code goes in `game/native.js` and must be a no-op in browsers.
