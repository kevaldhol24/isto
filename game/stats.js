// Anonymous game stats (D-014).
// One small record per finished game, so the bot and the rating system can be
// retuned from real play. No names, no email, no device ids, no location.
// Nothing is sent until TUNING.stats.endpoint is set (in tuning.json), and the
// player can switch sending off in Settings. Records wait in a local queue and
// are sent in batches, so offline games are sent later.
import { TUNING } from '../src/tuning.js';

const QKEY = 'ishto.statsQueue', IKEY = 'ishto.installId', MAX_QUEUE = 300;
export const RECORD_VERSION = 1;

const rid = () => (crypto.randomUUID ? crypto.randomUUID() : 'x'.repeat(32).replace(/x/g, () => ((Math.random() * 16) | 0).toString(16)));
const readQ = () => { try { return JSON.parse(localStorage.getItem(QKEY) || '[]'); } catch { return []; } };
const writeQ = (q) => { try { localStorage.setItem(QKEY, JSON.stringify(q.slice(-MAX_QUEUE))); } catch { /* storage full or private mode */ } };

/** A random id for this install, so we can count players and games per player. Not linked to anything else. */
export function installId() {
  try {
    let id = localStorage.getItem(IKEY);
    if (!id) { id = rid(); localStorage.setItem(IKEY, id); }
    return id;
  } catch { return 'no-storage'; }
}

export const platform = () => (window.Capacitor?.getPlatform?.() || 'web');

let optedIn = () => true;
/** The game tells us whether the player allows sending (Settings switch). */
export function setConsentSource(fn) { optedIn = fn; }

const configured = () => !!(TUNING.stats?.enabled && TUNING.stats?.endpoint);

/** Queue one finished-game record and try to send. */
export function recordGame(rec) {
  if (!optedIn()) return;
  const q = readQ();
  q.push({ id: rid(), v: RECORD_VERSION, iid: installId(), ts: new Date().toISOString(), app: String(TUNING.stats?.appVersion ?? TUNING.version), plat: platform(), ...rec });
  writeQ(q);
  flush();
}

/** Forget anything waiting to be sent (used when the player switches stats off). */
export function clearQueue() { writeQ([]); }

let sending = false;
/** Send queued records. Safe to call any time; does nothing offline or unconfigured. */
export async function flush() {
  if (sending || !configured() || !optedIn() || navigator.onLine === false) return;
  const q = readQ();
  if (!q.length) return;
  sending = true;
  const batch = q.slice(0, 50);
  try {
    const ok = await send(batch);
    if (ok) {
      const sent = new Set(batch.map((r) => r.id));
      writeQ(readQ().filter((r) => !sent.has(r.id)));
      if (readQ().length) setTimeout(flush, 1000);
    }
  } catch { /* try again next time */ }
  sending = false;
}

async function send(batch) {
  const S = TUNING.stats;
  if (S.kind === 'supabase') {
    // Table `games` (see ops/schema.sql): columns id, iid, app, plat, data (jsonb). Insert-only for the public key.
    const rows = batch.map(({ id, iid, app, plat, ...rest }) => ({ id, iid, app, plat, data: rest }));
    const res = await fetch(S.endpoint.replace(/\/$/, '') + '/rest/v1/' + (S.table || 'games'), {
      method: 'POST', keepalive: true,
      headers: { 'content-type': 'application/json', apikey: S.key, authorization: 'Bearer ' + S.key, prefer: 'return=minimal' },
      body: JSON.stringify(rows),
    });
    return res.ok || res.status === 409;
  }
  // Generic: POST a JSON array to any endpoint (e.g. a Google Apps Script web app).
  const res = await fetch(S.endpoint, { method: 'POST', keepalive: true, headers: { 'content-type': 'text/plain' }, body: JSON.stringify(batch) });
  return res.ok || res.type === 'opaque';
}

addEventListener('online', () => flush());
