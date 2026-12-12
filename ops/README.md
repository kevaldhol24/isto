# Ops: anonymous game stats

The game sends one small summary per finished game (`game/stats.js`), if the player
leaves "Share anonymous game stats" on in Settings. `ops/index.html` turns them into
the numbers we tune from. Design and privacy rules: D-014 and D-015 in `docs/DECISIONS.md`;
what players are told: `privacy.html`.

## Turn it on (Cloudflare, like Getaway)
The stats and live tuning live on the `ishto-ops` Cloudflare Worker (`server/`, D-015).
1. In this repository: Settings → Secrets and variables → Actions → add `CLOUDFLARE_API_TOKEN` ("Workers Scripts: Edit"),
   `CLOUDFLARE_ACCOUNT_ID` (the same values as in Getaway) and `ADMIN_KEY` (a new password, 16+ characters).
2. Deploy: push to the `deploy/ops` branch (`git push origin main:deploy/ops`) or Actions → Ops deploy → Run workflow.
3. The game already points at `https://ishto-ops.keval-dhol08.workers.dev` (`stats.endpoint` in `tuning.json`).
   Games queued on players' devices are sent once the Worker is up.
4. Open `https://kevaldhol24.github.io/isto/ops/` → Data source → the Worker URL and your admin key → Load games.
   They stay in that browser only.

Bump `stats.appVersion` with each release so the page can compare versions.

## Live tuning
The **Live tuning** box at the bottom of the ops page publishes a JSON object (same shape as `tuning.json`, only
`skill`, `adaptive`, `pacing`, `weights`, `personalities`, `calibration`). Every game applies it at its next start on
top of `tuning.json`. Check, publish with a note, and go back to any earlier version (v0 = `tuning.json` only).

## Reading the page
- **What to tune**: plain-language suggestions with the `tuning.json` change to try. Wait for a few hundred games.
- **Player win rate by difficulty**: actual vs what the ratings predicted (settled players only). "Bot weaker 70" = that bot plays ~70 rating points below its rating against people → re-run `sim/calibrate.js` or move its preset.
- **Are the ratings right?** Calibration plot: dots on the dashed line = the rating maths matches reality.
- **Adaptive matching**: each regular player's win rate after their first 10 games; should bunch around the target (55%).
- **Shell odds check**: every throw counted vs the real cowrie odds. Proof the shells are never rigged (D-003).
- Also: by table size, by character, rating spread and drift, game length, first-player advantage, platforms, versions.

## Offline
Export the loaded records (Export button), then `node sim/ops-report.js games.json` prints the same numbers.
`node sim/ops-report.js --demo` and `ops/?demo` show made-up data.

## Deleting a player's data
Players can press Settings → "Delete my stats" (the Worker's `/forget`). Settings also shows a short "Stats ID" if
someone emails a request instead.
