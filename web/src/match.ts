import { DurableObject } from 'cloudflare:workers';
import type { Room, BotSeat } from './room';
import { TUNING } from '../../src/tuning.js';
import { pickOpponent } from '../../src/adaptive.js';

/**
 * Quick match (D-022, D-023): one Durable Object holds everyone looking for a 2-player game.
 * When two are waiting, it opens a quick room (web/src/room.ts) for them, tells each its code, and the room
 * starts by itself as they arrive. First come, first matched.
 *
 * If nobody turns up within TUNING.online.matchFillSeconds, the waiting player gets a room with one computer
 * opponent at their own level: its skill is picked from the player's rating for an even game (targetWin 0.5).
 * The bot is shown as a computer player, never disguised as a person.
 *
 * The queue is the open WebSockets themselves (their attachments), so it survives hibernation and
 * a player who closes the page simply drops out of it.
 *
 * Client -> matchmaker: find {rating?, streak?, since?}  ·  cancel  ·  ping
 * Matchmaker -> client: queue {n, waiting, fillIn}  ·  matched {code, bot}  ·  pong
 */

interface Env { ROOMS: DurableObjectNamespace<Room> }
interface Seat { n: number; since: number; rating: number; streak: number }

const N = 2; // quick match is 2 players only (Keval, 13 Dec 2026)
const ON = TUNING.online as { matchFillSeconds: number };
const fillMs = () => ON.matchFillSeconds * 1000;
const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ALPHABET[b % ALPHABET.length]).join('');
const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
const num = (v: unknown, lo: number, hi: number, d: number) => { const x = Number(v); return Number.isFinite(x) ? Math.max(lo, Math.min(hi, Math.round(x))) : d; };

/** A computer opponent at the player's level: an even game by rating (the bot only chooses moves; shells stay fair). */
export function levelBot(rating: number, streak = 0): BotSeat {
  const o = pickOpponent({ rating, streak, history: [] }, { targetWin: 0.5, rng: rand });
  return { personality: o.personality, skill: o.skill, rating: o.rating };
}

export class Matchmaker extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response(JSON.stringify(this.waiting().length), { headers: { 'content-type': 'application/json' } });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private seat(ws: WebSocket): Seat | null { return (ws.deserializeAttachment() as Seat | null) ?? null; }
  private send(ws: WebSocket, m: unknown) { try { ws.send(JSON.stringify(m)); } catch { /* closed */ } }

  /** Everyone waiting, longest first. */
  private waiting() {
    return this.ctx.getWebSockets().map((ws) => ({ ws, s: this.seat(ws)! })).filter((x) => x.s).sort((a, b) => a.s.since - b.s.since);
  }
  private tell() {
    const w = this.waiting();
    for (const { ws, s } of w) this.send(ws, { t: 'queue', n: N, waiting: w.length, fillIn: Math.max(0, s.since + fillMs() - Date.now()) });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 500) return;
    let m: { t?: string; rating?: unknown; streak?: unknown; since?: unknown };
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'ping') { this.send(ws, { t: 'pong' }); return; }
    if (m.t === 'cancel') { ws.serializeAttachment(null); this.tell(); return; }
    if (m.t !== 'find') return;
    const now = Date.now();
    // A reconnecting client keeps its place: it may say when it started looking (at most one fill period back).
    const since = this.seat(ws)?.since ?? num(m.since, now - fillMs(), now, now);
    ws.serializeAttachment({ n: N, since, rating: num(m.rating, 0, 4000, 1000), streak: num(m.streak, -50, 50, 0) } satisfies Seat);
    await this.match();
  }

  /** Pairs the longest-waiting players; anyone alone past the fill time gets a computer opponent. */
  private async match() {
    let w = this.waiting();
    while (w.length >= N) {
      const group = w.slice(0, N);
      if (!(await this.open(group.map((x) => x.ws), []))) break;
      w = this.waiting();
    }
    const now = Date.now();
    for (const x of w) {
      if (now - x.s.since < fillMs() - 50) continue;
      await this.open([x.ws], [levelBot(x.s.rating, x.s.streak)]);
    }
    const left = this.waiting();
    if (left.length) await this.ctx.storage.setAlarm(left[0].s.since + fillMs());
    this.tell();
  }

  private async open(humans: WebSocket[], bots: BotSeat[]): Promise<boolean> {
    const rules = { ...TUNING.rules }; // quick match always plays the default rules (realistic shells, D-003)
    let code = '';
    for (let i = 0; i < 6 && !code; i++) {
      const c = newCode();
      if (await this.env.ROOMS.get(this.env.ROOMS.idFromName(c)).create(c, rules, N, bots)) code = c;
    }
    if (!code) return false;
    for (const ws of humans) { ws.serializeAttachment(null); this.send(ws, { t: 'matched', code, n: N, bot: bots.length > 0 }); try { ws.close(1000, 'matched'); } catch { /* ignore */ } }
    return true;
  }

  async alarm(): Promise<void> { await this.match(); }
  async webSocketClose(ws: WebSocket): Promise<void> { const s = this.seat(ws); ws.serializeAttachment(null); if (s) this.tell(); }
  async webSocketError(ws: WebSocket): Promise<void> { await this.webSocketClose(ws); }
}
