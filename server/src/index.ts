import { Ops, ID_RE, KEY_RE, MAX_BATCH_BYTES, checkConfig } from './ops';

/**
 * Ishto's ops Worker (same pattern as Getaway's getaway-ops, D-015):
 * - `POST /games`   anonymous game summaries from the game (game/stats.js);
 * - `POST /forget`  deletes one install's games (Settings → "Delete my stats");
 * - `GET  /config`  the published live tuning (cached a minute), merged over tuning.json by the game;
 * - `/admin/api/...` the ops page's API (ops/index.html on GitHub Pages), only with the `ADMIN_KEY` secret.
 */
export { Ops };

interface Env {
  OPS: DurableObjectNamespace<Ops>;
  /** The admin key (a Worker secret, set by the deploy workflow). Unset or short = the admin API is off. */
  ADMIN_KEY?: string;
  /** Comma-separated origins allowed to send games and to call the admin API. */
  ORIGINS?: string;
}

/** The Android app's page origin (Capacitor): always allowed to send games. */
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost'];
const DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

const allowedOrigins = (env: Env) => (env.ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
const ops = (env: Env) => env.OPS.get(env.OPS.idFromName('ops'));

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') ?? '';
    // The dashboard lives on GitHub Pages (it shares ops/aggregate.js with the game repo); this Worker is its API.
    if (url.pathname === '/admin' || url.pathname === '/admin/' || url.pathname === '/ops') return Response.redirect(DASHBOARD, 302);
    if (url.pathname === '/') return statusPage(env);
    if (url.pathname === '/games' || url.pathname === '/forget' || url.pathname === '/config') return liveApi(req, env, url, origin);
    if (url.pathname.startsWith('/admin/api/')) return adminApi(req, env, url, origin);
    return new Response('Not found\n', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

const DASHBOARD = 'https://kevaldhol24.github.io/isto/ops/';

/** A human-readable page at the Worker's address: it's running, live tuning in use, and where the dashboard is. */
async function statusPage(env: Env): Promise<Response> {
  let live = 'none (the game uses tuning.json)';
  try {
    const c = (await ops(env).config()) as { v?: number; at?: string; note?: string } | null;
    if (c?.v) live = `v${c.v} from ${String(c.at).slice(0, 16).replace('T', ' ')} UTC${c.note ? ` (${c.note.replace(/[<>&"]/g, '')})` : ''}`;
  } catch { live = 'unknown'; }
  const adminOn = !!env.ADMIN_KEY && env.ADMIN_KEY.length >= 16;
  const html = `<!DOCTYPE html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>Ishto ops server</title>
<style>body{margin:0;min-height:100vh;display:grid;place-items:center;background:#170a06;color:#f6ead6;font:16px/1.5 system-ui,sans-serif}main{max-width:520px;padding:28px}h1{color:#f3b53a;margin:0 0 6px}p{color:#d8c6b0}.ok{color:#6fdc95;font-weight:600}a.btn{display:inline-block;margin-top:14px;background:#f3b53a;color:#2a1406;padding:10px 18px;border-radius:10px;font-weight:700;text-decoration:none}code{background:#ffffff14;padding:1px 6px;border-radius:5px}</style></head>
<body><main><h1>Ishto ops server</h1><p class="ok">● Running</p>
<p>This address receives anonymous game stats from Ishto and serves live tuning. It has no pages of its own: the dashboard is on GitHub Pages and reads from here with your admin key.</p>
<p>Live tuning in use: ${live}<br>Admin key set: ${adminOn ? 'yes' : 'no (add the ADMIN_KEY secret and redeploy)'}</p>
<a class="btn" href="${DASHBOARD}">Open the ops dashboard</a></main></body></html>`;
  return new Response(html, { headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
}

/** `/config` is read at every game start: kept a minute in this Worker instance, dropped on publish. */
let configCache: { at: number; body: string } | null = null;

async function liveApi(req: Request, env: Env, url: URL, origin: string): Promise<Response> {
  const allowed = allowedOrigins(env);
  const ok = !origin || !allowed.length || allowed.includes(origin) || APP_ORIGINS.includes(origin) || DEV_ORIGIN.test(origin);
  const cors: Record<string, string> = {
    'Access-Control-Allow-Origin': origin || '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type',
    'Access-Control-Max-Age': '86400',
    Vary: 'Origin',
  };
  const reply = (body: unknown, status = 200) => new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (!ok) return reply({ error: 'forbidden' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (url.pathname === '/config') {
    if (req.method !== 'GET') return reply({ error: 'method' }, 405);
    if (!configCache || Date.now() - configCache.at > 60_000) configCache = { at: Date.now(), body: JSON.stringify((await ops(env).config()) ?? null) };
    return reply(`{"now":${Date.now()},"config":${configCache.body}}`);
  }
  if (req.method !== 'POST') return reply({ error: 'method' }, 405);
  const text = await req.text();
  if (text.length > MAX_BATCH_BYTES) return reply({ error: 'too-big' }, 413);
  let b: { id?: unknown; key?: unknown; recs?: unknown };
  try { b = JSON.parse(text); } catch { return reply({ error: 'bad' }, 400); }
  if (!ID_RE.test(String(b.id)) || !KEY_RE.test(String(b.key))) return reply({ error: 'bad-id' }, 400);
  if (url.pathname === '/forget') {
    const done = await ops(env).forget(String(b.id), String(b.key));
    return done === 'ok' ? reply({ ok: true }) : reply({ error: done }, 403);
  }
  const r = await ops(env).take(String(b.id), String(b.key), Array.isArray(b.recs) ? b.recs : []);
  return r.status === 'wrong-key' ? reply({ error: r.status }, 403) : reply({ ok: true, took: r.took, full: r.status === 'full' });
}

async function hash(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** Compares two strings in the same time whatever they hold (through their hashes). */
async function sameKey(a: string, b: string): Promise<boolean> {
  const [x, y] = await Promise.all([hash(a), hash(b)]);
  let d = 0;
  for (let i = 0; i < x.length; i++) d |= x.charCodeAt(i) ^ y.charCodeAt(i);
  return d === 0;
}

/**
 * The ops page's API, only with the `x-admin-key` header matching `ADMIN_KEY`. Five wrong keys from one address lock
 * it out for 15 minutes, doubling. CORS only for the listed origins (the ops page on GitHub Pages) and local dev.
 */
async function adminApi(req: Request, env: Env, url: URL, origin: string): Promise<Response> {
  const allowed = allowedOrigins(env);
  const originOk = !origin || allowed.includes(origin) || DEV_ORIGIN.test(origin);
  const cors: Record<string, string> = originOk && origin ? {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'content-type, x-admin-key',
    'Access-Control-Max-Age': '600',
    Vary: 'Origin',
  } : {};
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  if (!originOk) return json({ error: 'forbidden' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });
  if (!env.ADMIN_KEY || env.ADMIN_KEY.length < 16) return json({ error: 'off' }, 503);
  const ip = req.headers.get('cf-connecting-ip') ?? 'unknown';
  const o = ops(env);
  const until = await o.locked(ip);
  if (until) return json({ error: 'locked', until }, 429);
  if (!(await sameKey(req.headers.get('x-admin-key') ?? '', env.ADMIN_KEY))) {
    await o.failed(ip);
    return json({ error: 'wrong-key' }, 401);
  }
  await o.passed(ip);
  const path = url.pathname.slice('/admin/api/'.length);
  const body = async (): Promise<Record<string, unknown>> => { try { return (await req.json()) as Record<string, unknown>; } catch { return {}; } };
  const n = (k: string, d: number) => { const v = Number(url.searchParams.get(k)); return Number.isFinite(v) && v > 0 ? v : d; };

  if (path === 'ping') return json({ ok: true });
  if (path === 'summary' && req.method === 'GET') return json(await o.summary(n('days', 30)));
  if (path === 'games' && req.method === 'GET') return json(await o.games(n('days', 3650), Number(url.searchParams.get('skip')) || 0, n('lim', 2000)));
  if (path === 'config' && req.method === 'GET') {
    const v = Number(url.searchParams.get('v'));
    if (v) return json({ config: await o.version(v) });
    return json({ config: await o.config(), history: await o.history() });
  }
  if (path === 'check' && req.method === 'POST') return json(checkConfig((await body()).values));
  if (path === 'config' && req.method === 'POST') {
    const b = await body();
    const r = (await o.publish(b.values, String(b.note ?? ''))) as { v?: number; problems: string[] };
    if (r.v) configCache = null;
    return json(r, r.v ? 200 : 422);
  }
  if (path === 'rollback' && req.method === 'POST') {
    const v = Number((await body()).v);
    // Version 0 = back to the game's own tuning.json (an empty config).
    const old = v === 0 ? { values: {} } : await o.version(v);
    if (!old) return json({ error: 'not-found' }, 404);
    const r = (await o.publish(old.values, v === 0 ? 'Back to tuning.json' : `Back to v${v}`)) as { v?: number; problems: string[] };
    configCache = null;
    return json(r);
  }
  return json({ error: 'not-found' }, 404);
}
