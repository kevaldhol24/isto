import { DurableObject } from 'cloudflare:workers';
import type { Room } from './room';
import { TUNING } from '../../src/tuning.js';

/**
 * Quick match (D-022): one Durable Object holds everyone looking for a game, by table size (2, 3 or 4).
 * When enough are waiting, it opens a quick room (web/src/room.ts) for them, tells each player its code,
 * and the room starts by itself as they arrive. First come, first matched.
 *
 * The queue is the open WebSockets themselves (their attachments), so it survives hibernation and
 * a player who closes the page simply drops out of it.
 *
 * Client -> matchmaker: find {n}  ·  cancel  ·  ping
 * Matchmaker -> client: queue {n, waiting}  ·  matched {code}  ·  pong
 */

interface Env { ROOMS: DurableObjectNamespace<Room> }
interface Seat { n: number; since: number }

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const newCode = () => [...crypto.getRandomValues(new Uint8Array(5))].map((b) => ALPHABET[b % ALPHABET.length]).join('');

export class Matchmaker extends DurableObject<Env> {
  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response(JSON.stringify(this.counts()), { headers: { 'content-type': 'application/json' } });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  private seat(ws: WebSocket): Seat | null { return (ws.deserializeAttachment() as Seat | null) ?? null; }
  private send(ws: WebSocket, m: unknown) { try { ws.send(JSON.stringify(m)); } catch { /* closed */ } }

  /** Who is waiting at each table size. */
  private counts(): Record<number, number> {
    const c: Record<number, number> = { 2: 0, 3: 0, 4: 0 };
    for (const ws of this.ctx.getWebSockets()) { const s = this.seat(ws); if (s) c[s.n]++; }
    return c;
  }
  private tell(n: number) {
    const waiting = this.counts()[n];
    for (const ws of this.ctx.getWebSockets()) if (this.seat(ws)?.n === n) this.send(ws, { t: 'queue', n, waiting });
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    if (typeof raw !== 'string' || raw.length > 500) return;
    let m: { t?: string; n?: unknown };
    try { m = JSON.parse(raw); } catch { return; }
    if (m.t === 'ping') { this.send(ws, { t: 'pong' }); return; }
    if (m.t === 'cancel') { const s = this.seat(ws); ws.serializeAttachment(null); if (s) this.tell(s.n); return; }
    if (m.t !== 'find') return;
    const n = Number(m.n);
    if (![2, 3, 4].includes(n)) return;
    const old = this.seat(ws);
    ws.serializeAttachment({ n, since: old?.n === n ? old.since : Date.now() } satisfies Seat);
    if (old && old.n !== n) this.tell(old.n);
    await this.match(n);
  }

  /** Opens a room for the n longest-waiting players at this table size, as often as possible. */
  private async match(n: number) {
    for (;;) {
      const waiting = this.ctx.getWebSockets().map((ws) => ({ ws, s: this.seat(ws) })).filter((x) => x.s?.n === n).sort((a, b) => a.s!.since - b.s!.since);
      if (waiting.length < n) { this.tell(n); return; }
      const group = waiting.slice(0, n);
      let code = '';
      const rules = { ...TUNING.rules }; // quick match always plays the default rules (realistic shells, D-003)
      for (let i = 0; i < 6 && !code; i++) {
        const c = newCode();
        if (await this.env.ROOMS.get(this.env.ROOMS.idFromName(c)).create(c, rules, n)) code = c;
      }
      if (!code) { this.tell(n); return; }
      for (const { ws } of group) { ws.serializeAttachment(null); this.send(ws, { t: 'matched', code, n }); try { ws.close(1000, 'matched'); } catch { /* ignore */ } }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> { const s = this.seat(ws); ws.serializeAttachment(null); if (s) this.tell(s.n); }
  async webSocketError(ws: WebSocket): Promise<void> { await this.webSocketClose(ws); }
}
