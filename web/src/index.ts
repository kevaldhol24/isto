import { Room } from './room';
import { Matchmaker } from './match';
import { TUNING } from '../../src/tuning.js';

/**
 * Ishto on Cloudflare (D-020, D-021).
 * - Static assets: the game itself (web/public, made by web/build.js).
 * - `POST /api/rooms`         creates an online room and answers its code.
 * - `GET  /api/room/<CODE>`   WebSocket into that room (web/src/room.ts).
 * - `GET  /api/match`         WebSocket into quick match (web/src/match.ts); plain GET = players waiting.
 * - `/health`.
 */
export { Room, Matchmaker };

interface Env {
  ASSETS: Fetcher;
  ROOMS: DurableObjectNamespace<Room>;
  MATCH: DurableObjectNamespace<Matchmaker>;
}

// No 0/O, 1/I/L: codes are read aloud and typed on phones.
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const CODE_RE = /^[A-HJKMNP-Z2-9]{5}$/;
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ALPHABET[b % ALPHABET.length]).join('');

/** Pages allowed to open rooms: this Worker, the Android app, and local development. */
const APP_ORIGINS = ['https://localhost', 'capacitor://localhost'];
const DEV_ORIGIN = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;
const originOk = (origin: string, self: string) => !origin || origin === self || APP_ORIGINS.includes(origin) || DEV_ORIGIN.test(origin);

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname === '/health') return new Response('Ishto: running\n');
    if (url.pathname.startsWith('/api/')) return api(req, env, url);
    return env.ASSETS.fetch(req);
  },
} satisfies ExportedHandler<Env>;

async function api(req: Request, env: Env, url: URL): Promise<Response> {
  const origin = req.headers.get('Origin') ?? '';
  const cors: Record<string, string> = { 'Access-Control-Allow-Origin': origin || '*', 'Access-Control-Allow-Methods': 'POST, OPTIONS', 'Access-Control-Allow-Headers': 'content-type', Vary: 'Origin' };
  const json = (b: unknown, status = 200) => new Response(JSON.stringify(b), { status, headers: { ...cors, 'content-type': 'application/json', 'cache-control': 'no-store' } });
  if (!originOk(origin, url.origin)) return json({ error: 'forbidden' }, 403);
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors });

  if (url.pathname === '/api/rooms' && req.method === 'POST') {
    let body: { p?: unknown; kill?: unknown } = {};
    try { body = await req.json(); } catch { /* defaults */ }
    const p = Number(body.p) === 0.5 ? 0.5 : 0.4; // the two shell settings the game offers (D-003)
    const rules = { ...TUNING.rules, p, killToEnter: body.kill !== false };
    for (let i = 0; i < 6; i++) {
      const code = newCode();
      if (await env.ROOMS.get(env.ROOMS.idFromName(code)).create(code, rules)) return json({ code });
    }
    return json({ error: 'busy' }, 503);
  }

  if (url.pathname === '/api/match') return env.MATCH.get(env.MATCH.idFromName('match')).fetch(req);

  const m = url.pathname.match(/^\/api\/room\/([A-Za-z0-9]{5})$/);
  if (m) {
    const code = m[1].toUpperCase();
    if (!CODE_RE.test(code)) return json({ error: 'no-room' }, 404);
    if (req.headers.get('Upgrade') !== 'websocket') {
      // Plain GET: does the room exist? (the join screen checks before connecting)
      return (await env.ROOMS.get(env.ROOMS.idFromName(code)).exists()) ? json({ ok: true }) : json({ error: 'no-room' }, 404);
    }
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(req);
  }
  return json({ error: 'not-found' }, 404);
}
