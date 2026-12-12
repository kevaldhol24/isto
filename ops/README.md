# Ops: anonymous game stats

The game sends one small summary per finished game (`game/stats.js`), if the player
leaves "Share anonymous game stats" on in Settings. `ops/index.html` turns them into
the numbers we tune from. Design and privacy rules: D-014 in `docs/DECISIONS.md`;
what players are told: `privacy.html`.

## Turn it on (Supabase, free tier)
1. Create a project at supabase.com (any region; Mumbai is closest).
2. SQL editor → paste `ops/schema.sql` → **change the ops secret** in it → Run.
3. Project settings → API: copy the **Project URL** and the **anon public** key.
4. In `tuning.json` set:
   ```json
   "stats": { "enabled": true, "kind": "supabase", "endpoint": "https://xxxx.supabase.co", "key": "<anon key>", "table": "games", "appVersion": "1.0.0" }
   ```
   Push to `main`. Players' games start arriving on their next visit (queued games are sent too).
   The anon key is public by design: row-level security lets it insert only, never read.
5. Open `https://kevaldhol24.github.io/isto/ops/` → Data source → paste URL, anon key and your ops secret → Load.
   They stay in that browser only.

Bump `stats.appVersion` with each release so the page can compare versions.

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
Players see the first 8 characters of their install id in Settings ("Stats ID"). To delete:
`delete from games where iid like '<id>%';`
