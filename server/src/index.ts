import { Ops, ID_RE, KEY_RE, MAX_BATCH_BYTES } from './ops';
import ADMIN_PAGE from './admin.html';
import YATRA from '../../game/fonts/yatra-one-latin-400-normal.woff2';
import HIND_400 from '../../game/fonts/hind-vadodara-latin-400-normal.woff2';
import HIND_600 from '../../game/fonts/hind-vadodara-latin-600-normal.woff2';
import HIND_700 from '../../game/fonts/hind-vadodara-latin-700-normal.woff2';

/**
 * Ishto's ops Worker (D-015, D-018, D-019). It only receives stats and shows them; nothing in the game is changed from here.
 * - `POST /games`   anonymous game summaries from the game (game/stats.js);
 * - `POST /forget`  deletes one install's games (Settings → "Delete my stats");
 * - `/admin`        the read-only stats page (server/src/admin.html, one self-contained page), and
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
    if (url.pathname === '/games' || url.pathname === '/forget') return liveApi(req, env, url, origin);
    if (url.pathname === '/admin' || url.pathname.startsWith('/admin/')) return admin(req, env, url);
    return new Response('Not found\n', { status: 404 });
  },
} satisfies ExportedHandler<Env>;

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
  const n = (k: string, d: number) => { const v = Number(url.searchParams.get(k)); return Number.isFinite(v) && v > 0 ? v : d; };

  if (req.method !== 'GET') return json({ error: 'method' }, 405);
  if (path === 'ping') return json({ ok: true });
  if (path === 'stats') return json(await o.stats(n('days', 30), url.searchParams.get('p') ?? 'all'));
  if (path === 'players') return json(await o.players(n('days', 3650), url.searchParams.get('p') ?? 'all'));
  if (path === 'player') {
    const id = url.searchParams.get('id') ?? '';
    const r = ID_RE.test(id) ? await o.player(id) : null;
    return r ? json(r) : json({ error: 'not-found' }, 404);
  }
  if (path === 'games') return json(await o.games(n('days', 3650), Number(url.searchParams.get('skip')) || 0, n('lim', 5000)));
  return json({ error: 'not-found' }, 404);
}
