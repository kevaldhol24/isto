import { Ops, ID_RE, KEY_RE, MAX_BATCH_BYTES } from './ops';
import { KNOBS, ADVANCED_KEYS, checkLive, getPath } from '../../src/live-knobs.js';
import { exportTuning } from '../../src/tuning.js';
import ADMIN_PAGE from './admin.html';
import YATRA from '../../game/fonts/yatra-one-latin-400-normal.woff2';
import HIND_400 from '../../game/fonts/hind-vadodara-latin-400-normal.woff2';
import HIND_600 from '../../game/fonts/hind-vadodara-latin-600-normal.woff2';
import HIND_700 from '../../game/fonts/hind-vadodara-latin-700-normal.woff2';

/**
 * Ishto's ops Worker, the same pattern as TootRapids' relay and Getaway's ops Worker (D-015, D-018):
 * - `POST /games`   anonymous game summaries from the game (game/stats.js);
 * - `POST /forget`  deletes one install's games (Settings → "Delete my stats");
 * - `GET  /config`  the published live tuning (cached a minute), merged over tuning.json by the game;
 * - `/admin`        the admin page (server/src/admin.html, one self-contained page), and
 *   `/admin/api/...` its API, only with the `x-admin-key` header = the `ADMIN_KEY` secret. Same-origin only.
 */
export { Ops };

interface Env {
  OPS: DurableObjectNamespace<Ops>;
  /** The admin key (a Worker secret, set by the deploy workflow). Unset or short = the admin page is off. */
  ADMIN_KEY?: string;
  /** Comma-separated origins allowed to send games. */
  ORIGINS?: string;
}

/** The Android app's page origin (Capacitor): always allowed to send games. */
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost'];
const DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const FONTS: Record<string, ArrayBuffer> = { 'yatra.woff2': YATRA, 'hind-400.woff2': HIND_400, 'hind-600.woff2': HIND_600, 'hind-700.woff2': HIND_700 };

const allowedOrigins = (env: Env) => (env.ORIGINS ?? '').split(',').map((o) => o.trim()).filter(Boolean);
const ops = (env: Env) => env.OPS.get(env.OPS.idFromName('ops'));

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const origin = req.headers.get('Origin') ?? '';
    if (url.pathname === '/') return Response.redirect(url.origin + '/admin', 302);
    if (url.pathname === '/health') return new Response('Ishto ops: running\n');
    if (url.pathname === '/games' || url.pathname === '/forget' || url.pathname === '/config') return liveApi(req, env, url, origin);
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return admin(req, env, url);
    return new Response('Not found\n', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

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

/** The game's own values for everything the admin page can change (what a knob shows when nothing is published). */
function builtIn(): Record<string, unknown> {
  const t = exportTuning() as Record<string, unknown>;
  const out: Record<string, unknown> = {};
  for (const k of KNOBS) out[k.path] = getPath(t, k.path);
  for (const k of ADVANCED_KEYS) out[k] = t[k];
  return out;
}

/**
 * The admin page (`/admin`; the page itself holds nothing secret), its fonts, and its API (`/admin/api/...`, only with
 * the `x-admin-key` header matching the `ADMIN_KEY` secret). Five wrong keys from one address lock it out for
 * 15 minutes, doubling. Same-origin only: no CORS headers, so no other site's page can call it.
 */
async function admin(req: Request, env: Env, url: URL): Promise<Response> {
  const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });
  if (url.pathname === '/admin' || url.pathname === '/admin/') {
    return new Response(ADMIN_PAGE, {
      headers: {
        'content-type': 'text/html; charset=utf-8',
        'cache-control': 'no-store',
        'x-robots-tag': 'noindex',
        'x-frame-options': 'DENY',
        'referrer-policy': 'no-referrer',
        'content-security-policy': "default-src 'self'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src 'self' data:; font-src 'self'; frame-ancestors 'none'",
      },
    });
  }
  const font = url.pathname.startsWith('/admin/fonts/') ? FONTS[url.pathname.slice('/admin/fonts/'.length)] : undefined;
  if (font) return new Response(font, { headers: { 'content-type': 'font/woff2', 'cache-control': 'public, max-age=31536000, immutable' } });
  if (!url.pathname.startsWith('/admin/api/')) return new Response('Not found\n', { status: 404 });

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
  if (path === 'stats' && req.method === 'GET') return json(await o.stats(n('days', 30), url.searchParams.get('p') ?? 'all'));
  if (path === 'games' && req.method === 'GET') return json(await o.games(n('days', 3650), Number(url.searchParams.get('skip')) || 0, n('lim', 5000)));
  if (path === 'config' && req.method === 'GET') {
    const v = Number(url.searchParams.get('v'));
    if (v) return json({ config: await o.version(v) });
    return json({ config: await o.config(), history: await o.history(), knobs: KNOBS, advanced: ADVANCED_KEYS, builtIn: builtIn() });
  }
  if (path === 'check' && req.method === 'POST') return json(checkLive((await body()).values));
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
    const r = (await o.publish(old.values, v === 0 ? 'Back to the built-in tuning' : `Back to v${v}`)) as { v?: number; problems: string[] };
    configCache = null;
    return json(r);
  }
  return json({ error: 'not-found' }, 404);
}
