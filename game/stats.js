// Anonymous game stats and live tuning (D-014, D-015).
// One small record per finished game goes to the ishto-ops Cloudflare Worker
// (server/), so the bot and the rating system can be retuned from real play.
// No names, no email, no device ids, no location. The player can switch sending
// off, or delete what was sent, in Settings. Records wait in a local queue and are
// sent in batches, so offline games are sent later. The same Worker serves the
// live tuning published from the admin page on the Worker (/admin) (liveTuning()).
import { TUNING } from '../src/tuning.js';

const QKEY = 'ishto.statsQueue', IKEY = 'ishto.installId', KKEY = 'ishto.installKey', MAX_QUEUE = 300;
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

/** A second random value only this device knows: proves a "Delete my stats" request comes from this install. */
function installKey() {
  try {
    let k = localStorage.getItem(KKEY);
    if (!k) { k = rid(); localStorage.setItem(KKEY, k); }
    return k;
  } catch { return 'no-storage-key-0000'; }
}

const base = () => String(TUNING.stats?.endpoint || '').replace(/\/$/, '');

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
  // The Worker ignores a record it already has (same id), so a retried batch is safe.
  const res = await fetch(base() + '/games', {
    method: 'POST', keepalive: true, headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ id: installId(), key: installKey(), recs: batch }),
  });
  return res.ok || res.status === 400 || res.status === 413; // a batch the server will never take is dropped, not retried forever
}

/** Settings → "Delete my stats": drops the queue and asks the Worker to delete every game from this install. */
export async function forgetMe() {
  clearQueue();
  if (!base()) return true;
  try {
    const res = await fetch(base() + '/forget', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ id: installId(), key: installKey() }) });
    return res.ok;
  } catch { return false; }
}

/** The live tuning published from the admin page on the Worker (/admin) (or null). Times out fast so a slow network never delays the game. */
export async function liveTuning(ms = 2500) {
  if (!base() || !TUNING.stats?.liveTuning) return null;
  try {
    const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), ms);
    const res = await fetch(base() + '/config', { signal: ctl.signal, cache: 'no-store' });
    clearTimeout(t);
    if (!res.ok) return null;
    const j = await res.json();
    return j?.config?.values || null;
  } catch { return null; }
}

addEventListener('online', () => flush());
