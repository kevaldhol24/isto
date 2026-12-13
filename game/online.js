// Online rooms: the connection to a room on the ishto Worker (web/src/room.ts, D-021).
// The room throws the shells and checks every move; this file only carries messages and
// queues the room's game events (threw / moved) so the game can play them one at a time.
import { TUNING } from '../src/tuning.js';

const TKEY = 'ishto.onlineToken';
const rid = () => (crypto.randomUUID ? crypto.randomUUID() : [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join(''));

/** A random secret for this device: lets a player back into their seat after a reload. Not linked to anything else. */
export function onlineToken() {
  try {
    let t = localStorage.getItem(TKEY);
    if (!t) { t = rid(); localStorage.setItem(TKEY, t); }
    return t;
  } catch { return rid(); }
}

/** The room server: this page's own origin when the game is served by the Worker, else the configured address. */
export function serverBase() {
  const cfg = String(TUNING.online?.server || '').replace(/\/$/, '');
  const here = location.origin;
  if (here === cfg || /^http:\/\/(localhost|127\.0\.0\.1):8788$/.test(here)) return here;
  return cfg;
}

export const CODE_RE = /^[A-HJKMNP-Z2-9]{5}$/;
export const cleanCode = (s) => String(s || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5);

/** Creates a room and answers its code, or throws. */
export async function createRoom(rules) {
  const res = await fetch(serverBase() + '/api/rooms', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(rules) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok || !j.code) throw new Error(j.error || 'create-failed');
  return j.code;
}

/** Does a room with this code exist? */
export async function roomExists(code) {
  try { const res = await fetch(serverBase() + '/api/room/' + code); return res.ok; } catch { return null; }
}

/**
 * One connection to one room. Reconnects by itself (the room keeps the seat for this device's token).
 * on: { room(snapshot), you(pid), presence(m), error(code), status(state), event() }
 */
export class RoomLink {
  constructor(code, hello, on) {
    this.code = code; this.hello = hello; this.on = on;
    this.ws = null; this.closed = false; this.tries = 0; this.state = 'connecting'; this.lastSeq = -1;
    this.events = []; this.waiters = [];
    this.connect();
    this.ping = setInterval(() => this.send({ t: 'ping' }), 25000);
  }

  connect() {
    if (this.closed) return;
    const url = serverBase().replace(/^http/, 'ws') + '/api/room/' + this.code;
    let ws;
    try { ws = new WebSocket(url); } catch { this.retry(); return; }
    this.ws = ws;
    this.setState('connecting');
    ws.onopen = () => { this.tries = 0; this.setState('open'); this.send({ t: 'hello', token: onlineToken(), ...this.hello }); };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'room') this.on.room?.(m);
      else if (m.t === 'you') { this.pid = m.pid; this.on.you?.(m.pid); }
      else if (m.t === 'presence') this.on.presence?.(m);
      else if (m.t === 'error') this.on.error?.(m.code);
      else if (m.t === 'threw' || m.t === 'moved') this.push(m);
    };
    ws.onclose = (e) => {
      if (this.ws !== ws) return;
      this.ws = null;
      if (e.code === 4001) { this.closed = true; this.setState('replaced'); return; } // this player opened the room elsewhere
      if (e.code === 4004) { this.closed = true; this.setState('gone'); return; }
      this.retry();
    };
  }

  retry() {
    if (this.closed) return;
    this.setState('reconnecting');
    const ms = Math.min(8000, 500 * 2 ** this.tries++);
    setTimeout(() => this.connect(), ms);
  }

  setState(s) { this.state = s; this.on.status?.(s); }

  send(m) {
    if (this.ws && this.ws.readyState === 1) { this.ws.send(JSON.stringify(m)); return true; }
    return false;
  }

  // ---- game events, in order
  push(m) { this.lastSeq = m.seq; const w = this.waiters.shift(); if (w) w(m); else this.events.push(m); this.on.event?.(m); }
  /** The next game event from the room (waits for it). */
  next() { return this.events.length ? Promise.resolve(this.events.shift()) : new Promise((r) => this.waiters.push(r)); }
  /** Drops queued events and releases anyone still waiting (an old game loop), after a rebuild from a snapshot. */
  clearEvents() { this.events.length = 0; this.waiters.splice(0).forEach((w) => w({ t: 'stale' })); }

  leave() { this.send({ t: 'leave' }); this.close(); }
  close() {
    this.closed = true;
    clearInterval(this.ping);
    try { this.ws?.close(1000); } catch { /* ignore */ }
    this.ws = null;
  }
}

/**
 * Quick match (D-022): waits in the matchmaker's queue for a table of n, then hands over a room code.
 * on: { queue(waiting), matched(code), status(state) }
 */
export class MatchLink {
  /** Quick match is 2 players (D-023). `me` = {rating, streak}: a computer stand-in is matched to it. */
  constructor(me, on) {
    this.me = me; this.on = on; this.closed = false; this.tries = 0; this.since = Date.now();
    this.connect();
    this.ping = setInterval(() => this.ws?.readyState === 1 && this.ws.send('{"t":"ping"}'), 25000);
  }
  connect() {
    if (this.closed) return;
    let ws;
    try { ws = new WebSocket(serverBase().replace(/^http/, 'ws') + '/api/match'); } catch { this.retry(); return; }
    this.ws = ws;
    ws.onopen = () => { this.tries = 0; this.on.status?.('open'); ws.send(JSON.stringify({ t: 'find', n: 2, rating: this.me.rating, streak: this.me.streak, since: this.since })); };
    ws.onmessage = (e) => {
      let m; try { m = JSON.parse(e.data); } catch { return; }
      if (m.t === 'queue') this.on.queue?.(m);
      if (m.t === 'matched') { this.closed = true; clearInterval(this.ping); this.on.matched?.(m.code, !!m.bot); }
    };
    ws.onclose = () => { if (this.ws === ws) { this.ws = null; this.retry(); } };
  }
  retry() {
    if (this.closed) return;
    this.on.status?.('reconnecting');
    setTimeout(() => this.connect(), Math.min(8000, 500 * 2 ** this.tries++));
  }
  cancel() {
    this.closed = true; clearInterval(this.ping);
    try { if (this.ws?.readyState === 1) this.ws.send('{"t":"cancel"}'); this.ws?.close(1000); } catch { /* ignore */ }
    this.ws = null;
  }
}
