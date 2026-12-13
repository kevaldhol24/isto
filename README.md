# Ishto

Ishto (also called Chowka Bara or Ashta Chamma) is a traditional Gujarati race game for 2 to 4 players. You throw four cowrie shells and race four pawns round a 5x5 board to the centre, capturing opponents on the way.

**Play:** https://ishto.keval-dhol08.workers.dev/ (Cloudflare Worker in `web/`, deployed from `main`; the old GitHub Pages address redirects there).

This repo has:
- the **game** (`index.html`, `game/`): a static web app with no build step,
- a dependency-free **rules engine** (`src/engine.js`) that runs in Node and the browser,
- **bots** from random to a two-throw lookahead expert, with a **0–100 skill knob**, **personalities** and **quiet difficulty matching** (`src/`),
- a **simulation harness** that plays tens of thousands of games to tune and measure the bots (`sim/`),
- `tuning.json`: retune bots and difficulty after launch without code changes,
- the **Android app** for Google Play (`app/`, Capacitor) and its build pipeline (`.github/workflows/android.yml`); see `docs/ANDROID.md` and `docs/PLAYSTORE.md`,
- the first browser prototype (`prototype/index.html`, reference only).

```
python3 -m http.server 8000   # play locally at http://localhost:8000/
npm test
node sim/arena.js --pairs 2000 skill:50 skill:80
```

Start with `CLAUDE.md`, then `docs/ROADMAP.md`. Rules: `docs/RULES.md`. Bot design and measured results: `docs/BOT.md`.
