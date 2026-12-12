# Ishto ops Worker

A Cloudflare Worker with one SQLite Durable Object (`Ops`), the same pattern as Getaway's `getaway-ops` (D-015):

- `POST /games`: anonymous game summaries from the game (`game/stats.js`), `{ id, key, recs: [...] }`. A record already stored (same id) is ignored, so retries are safe. Capped per install and per day.
- `POST /forget`: deletes one install's games (`{ id, key }`), the game's Settings → "Delete my stats".
- `GET /config`: the live tuning published from the admin page, cached a minute. The game merges `config.values` over `tuning.json` at start. Only `skill`, `adaptive`, `pacing`, `weights`, `personalities` and `calibration` can be changed live: never the shells or the rules.
- `GET /admin`: the admin page (`src/admin.html`, one self-contained file with the game's fonts at `/admin/fonts/`), the TootRapids pattern (D-018). Sign in with `ADMIN_KEY`. Watch: overview, bots and ratings, matching, fairness. Change: tuning (forms built from `src/live-knobs.js`), advanced JSON, history with "Go back to this". Changes wait in a dock until Check and Publish.
- `/admin/api/...`: the page's API, same origin only (no CORS), with the `x-admin-key` header: `ping`, `stats?days=&p=`, `games` (export), `config` (GET/POST), `check`, `rollback`. Five wrong keys lock an address out for 15 minutes, doubling.
- `/` redirects to `/admin`; `/health` answers `ok`.

## Deploy (from the cloud, no local tools)

`.github/workflows/ops-deploy.yml` runs on a push to the `deploy/ops` branch (`git push origin HEAD:deploy/ops`) or from
the Actions tab. Repository secrets (Settings → Secrets and variables → Actions), the same kind Getaway uses:

- `CLOUDFLARE_API_TOKEN`: a token with "Workers Scripts: Edit";
- `CLOUDFLARE_ACCOUNT_ID`;
- `ADMIN_KEY`: the admin page's password, 16+ characters.

The game sends to `https://ishto-ops.keval-dhol08.workers.dev` (`TUNING.stats.endpoint`, overridable in `tuning.json`).

## Local

```
cd server && npm install
echo 'ADMIN_KEY="any-16-plus-chars-key"' > .dev.vars
npx wrangler dev --port 8787
```
Then open `http://localhost:8787/admin` and sign in with that key. To send test games, point `tuning.json`'s
`stats.endpoint` at `http://localhost:8787`.

Free-plan budget: one row per finished game plus two small counters; `PER_INSTALL_DAY` and `ALL_DAY` in `src/ops.ts`
cap it. Games are kept `KEEP_DAYS` (3 years, as `privacy.html` says).
