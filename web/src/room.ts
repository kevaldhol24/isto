import { DurableObject } from 'cloudflare:workers';
import { newGame, legalMoves, movePawn, hasWon, extraThrow, SEATS_FOR, PAWNS, HOME } from '../../src/engine.js';
import { makeBot } from '../../src/registry.js';
import { TUNING } from '../../src/tuning.js';

/**
 * One online room (D-021): a SQLite Durable Object per room code, with hibernating WebSockets.
 *
 * The room is the referee, not just a relay: it runs the real engine (src/engine.js), throws the shells itself
 * with crypto randomness at the table's odds (never rigged, D-003), checks every move, and plays the turn of
 * anyone who runs out of time or leaves. Clients only send "throw" and "move k"; every client replays the same
 * events through the same engine, and each event carries the resulting positions so a client can resync.
 *
 * Client -> room: hello {token, name, color?} · color {c} · start · throw · move {k} · leave · again · ping
 * Room -> client: room {snapshot} · threw {pl, shells, roll, moves} · moved {pl, k, roll, captured, ...state}
 *                 presence {pl|pid, on} · error {code} · pong
 */

const ON = TUNING.online as { matchJoinSeconds: number; turnSeconds: number; graceSeconds: number; awaySeconds: number; leftSeconds: number; maxPlayers: number; idleHours: number; botThink: { throw: number; move: number; jitter: number } };
const NAME_MAX = 14;
const autoBot = makeBot({ type: 'heuristic' });

type Step = 'throw' | 'move';
/** A computer opponent in a quick-match room (D-023): it plays at the player's level and is shown as a computer. */
export interface BotSeat { personality: string; skill: number; rating: number }
interface Player { pid: string; key: string; name: string; color: number; on: boolean; left: boolean; bot?: BotSeat }
interface GameState { n: number; seat: number[]; pos: number[]; kills: number[]; cur: number; winner: number; throws: number }
interface State {
  code: string;
  phase: 'lobby' | 'play' | 'done';
  host: string;
  players: Player[];
  rules: Record<string, unknown>;
  game: GameState | null;
  step: Step;
  roll: number;
  shells: boolean[];
  moves: number[];
  deadline: number;
  seq: number;
  touched: number;
  games: number;
  /** Quick match: the room starts by itself when this many have joined (or at startBy with 2+). */
  quick?: { n: number; startBy: number };
}

type Msg = Record<string, unknown> & { t?: string };

async function sha(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}
const rand = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;
const cleanName = (v: unknown) => String(v ?? '').replace(/[\u0000-\u001f<>]/g, '').trim().slice(0, NAME_MAX);

function toEngine(g: GameState) {
  const s = newGame(g.n, g.seat);
  s.pos.set(g.pos); s.kills.set(g.kills); s.cur = g.cur; s.winner = g.winner; s.throws = g.throws;
  return s;
}
function fromEngine(s: ReturnType<typeof newGame>): GameState {
  return { n: s.n, seat: [...s.seat], pos: [...s.pos], kills: [...s.kills], cur: s.cur, winner: s.winner, throws: s.throws };
}

export class Room extends DurableObject {
  private st: State | null = null;
  private brains = new Map<string, ReturnType<typeof makeBot>>();
  private brain(p: Player) {
    let b = this.brains.get(p.pid);
    if (!b) { b = makeBot({ type: 'skill', skill: p.bot!.skill, personality: p.bot!.personality }); this.brains.set(p.pid, b); }
    return b;
  }

  private async load(): Promise<State | null> {
    if (!this.st) this.st = (await this.ctx.storage.get<State>('room')) ?? null;
    return this.st;
  }
  private async save(): Promise<void> {
    if (!this.st) return;
    this.st.touched = Date.now();
    await this.ctx.storage.put('room', this.st);
  }

  /** Called by the Worker when a player creates a room with this code. False if the code is taken. */
  async create(code: string, rules: Record<string, unknown>, quick?: number, bots: BotSeat[] = []): Promise<boolean> {
    if (await this.load()) return false;
    // Computer seats get their colour when the game starts, after the people have chosen theirs.
    const players: Player[] = bots.slice(0, 3).map((b, i) => ({ pid: `bot-${i}`, key: '', name: b.personality, color: -1, on: true, left: false, bot: b }));
    this.st = { code, phase: 'lobby', host: '', players, rules, game: null, step: 'throw', roll: 0, shells: [], moves: [], deadline: 0, seq: 0, touched: Date.now(), games: 0 };
    if (quick) this.st.quick = { n: quick, startBy: Date.now() + ON.matchJoinSeconds * 1000 };
    await this.save();
    await this.ctx.storage.setAlarm(quick ? this.st.quick!.startBy : Date.now() + ON.idleHours * 3_600_000);
    return true;
  }

  /** Deals seats and starts the game (host's Start, or a full quick-match room). */
  private async begin() {
    const S = this.st!;
    // People first in seat order, then computer players, which take the colours left over.
    S.players.sort((a, b) => +!!a.bot - +!!b.bot);
    for (const p of S.players) if (p.color < 0) p.color = [0, 1, 2, 3].find((c) => !S.players.some((x) => x.color === c))!;
    const n = S.players.length;
    const s = newGame(n, (SEATS_FOR as Record<number, number[]>)[n]);
    s.cur = (rand() * n) | 0; // who throws first is drawn by the room
    S.game = fromEngine(s);
    S.phase = 'play'; S.step = 'throw'; S.roll = 0; S.shells = []; S.moves = [];
    for (const p of S.players) p.left = false;
    S.seq++;
    S.deadline = this.deadlineFor(S.game.cur);
    await this.save();
    this.broadcast(this.snapshot());
    await this.schedule();
  }

  async exists(): Promise<boolean> { return !!(await this.load()); }

  async fetch(req: Request): Promise<Response> {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected a WebSocket', { status: 426 });
    if (!(await this.load())) return new Response('No such room', { status: 404 });
    const pair = new WebSocketPair();
    this.ctx.acceptWebSocket(pair[1]);
    return new Response(null, { status: 101, webSocket: pair[0] });
  }

  // ---- sockets

  private pidOf(ws: WebSocket): string | null {
    return (ws.deserializeAttachment() as { pid?: string } | null)?.pid ?? null;
  }
  private send(ws: WebSocket, m: Msg) { try { ws.send(JSON.stringify(m)); } catch { /* closed */ } }
  private broadcast(m: Msg) { const s = JSON.stringify(m); for (const ws of this.ctx.getWebSockets()) { try { ws.send(s); } catch { /* closed */ } } }

  /** Everything a client needs to draw the room, or rebuild a game in progress. */
  private snapshot(): Msg {
    const S = this.st!;
    return {
      t: 'room', code: S.code, phase: S.phase, host: S.host, rules: S.rules, seq: S.seq, games: S.games,
      players: S.players.map((p) => ({ pid: p.pid, name: p.name, color: p.color, on: p.on, left: p.left, ...(p.bot ? { bot: { character: p.bot.personality, skill: p.bot.skill, rating: p.bot.rating } } : {}) })),
      quick: S.quick?.n ?? 0, game: S.game, step: S.step, roll: S.roll, shells: S.shells, moves: S.moves,
      left: S.phase === 'play' ? Math.max(0, S.deadline - Date.now()) : 0,
    };
  }

  async webSocketMessage(ws: WebSocket, raw: string | ArrayBuffer): Promise<void> {
    const S = await this.load();
    if (!S) { ws.close(4004, 'gone'); return; }
    if (typeof raw !== 'string' || raw.length > 2000) return;
    let m: Msg;
    try { m = JSON.parse(raw); } catch { return; }
    const pid = this.pidOf(ws);
    const err = (code: string) => this.send(ws, { t: 'error', code });

    if (m.t === 'ping') { this.send(ws, { t: 'pong' }); return; }
    if (m.t === 'sync') { this.send(ws, this.snapshot()); return; }

    if (m.t === 'hello') {
      const token = String(m.token ?? '');
      if (!/^[a-z0-9-]{16,64}$/i.test(token)) return err('bad-token');
      const key = await sha(token + ':' + S.code);
      let p = S.players.find((x) => x.key === key);
      if (!p) {
        if (S.phase !== 'lobby') return err('started');
        if (S.players.length >= (S.quick?.n ?? ON.maxPlayers)) return err('full');
        const used = new Set(S.players.map((x) => x.color));
        const want = Number(m.color);
        const color = Number.isInteger(want) && want >= 0 && want < 4 && !used.has(want) ? want : [0, 1, 2, 3].find((c) => !used.has(c))!;
        p = { pid: key.slice(0, 10), key, name: cleanName(m.name) || `Player ${S.players.length + 1}`, color, on: true, left: false };
        S.players.push(p);
        if (!S.host || S.host.startsWith('bot-')) S.host = p.pid;
      } else {
        const name = cleanName(m.name);
        if (name && S.phase === 'lobby') p.name = name;
        p.on = true;
      }
      // One socket per player: an older tab of the same player is closed.
      for (const other of this.ctx.getWebSockets()) if (other !== ws && this.pidOf(other) === p.pid) { try { other.close(4001, 'replaced'); } catch { /* ignore */ } }
      ws.serializeAttachment({ pid: p.pid });
      await this.save();
      this.send(ws, { t: 'you', pid: p.pid });
      if (S.quick && S.phase === 'lobby' && S.players.length >= S.quick.n) { await this.begin(); return; }
      this.broadcast(this.snapshot());
      await this.schedule();
      return;
    }

    if (!pid) return err('hello-first');
    const me = S.players.findIndex((x) => x.pid === pid);
    if (me < 0) return err('not-in-room');

    switch (m.t) {
      case 'color': {
        const c = Number(m.c);
        if (S.phase !== 'lobby' || !Number.isInteger(c) || c < 0 || c > 3 || S.players.some((x) => x.color === c)) return err('color');
        S.players[me].color = c;
        await this.save(); this.broadcast(this.snapshot());
        return;
      }
      case 'start': {
        if (S.phase !== 'lobby') return err('started');
        if (S.quick) return err('quick');
        if (pid !== S.host) return err('not-host');
        if (S.players.length < 2) return err('need-two');
        await this.begin();
        return;
      }
      case 'throw': {
        if (S.phase !== 'play' || S.step !== 'throw' || S.game!.cur !== me) return err('not-your-throw');
        await this.doThrow();
        return;
      }
      case 'move': {
        if (S.phase !== 'play' || S.step !== 'move' || S.game!.cur !== me) return err('not-your-move');
        const k = Number(m.k);
        // Pawns on the same square are the same move; accept any pawn of a listed square.
        const g = toEngine(S.game!);
        const pick = S.moves.find((j) => j === k || g.pos[me * PAWNS + j] === g.pos[me * PAWNS + k]);
        if (pick == null || !Number.isInteger(k) || k < 0 || k >= PAWNS || g.pos[me * PAWNS + k] >= HOME) return err('bad-move');
        await this.doMove(pick);
        return;
      }
      case 'leave': {
        if (S.phase === 'lobby') {
          S.players.splice(me, 1);
          if (S.host === pid) S.host = S.players[0]?.pid ?? '';
        } else {
          S.players[me].left = true;
          if (S.phase === 'play' && S.game!.cur === me) S.deadline = Math.min(S.deadline, Date.now() + ON.leftSeconds * 1000);
          if (S.host === pid) S.host = S.players.find((x) => !x.left && !x.bot)?.pid ?? S.host;
          if (S.players.every((x) => x.left || x.bot)) {
            // Only computer players left: nobody to play for, so the room closes.
            ws.serializeAttachment(null);
            try { ws.close(1000, 'left'); } catch { /* ignore */ }
            await this.ctx.storage.deleteAll(); this.st = null;
            return;
          }
        }
        ws.serializeAttachment(null);
        await this.save();
        this.broadcast(this.snapshot());
        await this.schedule();
        try { ws.close(1000, 'left'); } catch { /* ignore */ }
        return;
      }
      case 'again': {
        if (S.phase !== 'done') return err('not-done');
        if (S.quick) return err('quick');
        if (pid !== S.host) return err('not-host');
        S.players = S.players.filter((p) => !p.left);
        S.phase = 'lobby'; S.game = null; S.seq++;
        await this.save(); this.broadcast(this.snapshot());
        return;
      }
    }
  }

  async webSocketClose(ws: WebSocket): Promise<void> { await this.gone(ws); }
  async webSocketError(ws: WebSocket): Promise<void> { await this.gone(ws); }

  private async gone(ws: WebSocket) {
    const S = await this.load();
    const pid = this.pidOf(ws);
    if (!S || !pid) return;
    if (this.ctx.getWebSockets().some((o) => o !== ws && this.pidOf(o) === pid)) return; // another tab took over
    const p = S.players.find((x) => x.pid === pid);
    if (!p) return;
    p.on = false;
    await this.save();
    this.broadcast({ t: 'presence', pid, on: false });
    if (S.phase === 'play' && S.game!.cur === S.players.indexOf(p)) {
      S.deadline = Math.min(S.deadline, Date.now() + ON.awaySeconds * 1000);
      await this.save();
    }
    await this.schedule();
  }

  // ---- the game

  private deadlineFor(i: number): number {
    const p = this.st!.players[i];
    if (p.bot) { const T = ON.botThink; return Date.now() + (this.st!.step === 'move' ? T.move : T.throw) + rand() * T.jitter; }
    return Date.now() + (p.left ? ON.leftSeconds : !p.on ? ON.awaySeconds : ON.turnSeconds + ON.graceSeconds) * 1000;
  }

  private async doThrow() {
    const S = this.st!;
    const g = toEngine(S.game!);
    const p = Number(S.rules.p ?? 0.4);
    const shells = [0, 1, 2, 3].map(() => rand() < p);
    const up = shells.filter(Boolean).length, roll = up || 8;
    g.throws++;
    const moves = legalMoves(g, S.rules, roll);
    const pl = g.cur;
    S.seq++;
    S.roll = roll; S.shells = shells; S.moves = moves;
    if (moves.length) {
      S.step = 'move';
      S.game = fromEngine(g);
      S.deadline = this.deadlineFor(pl);
    } else {
      // No move: the turn passes (a 4 or 8 still throws again).
      if (!extraThrow(roll)) g.cur = (g.cur + 1) % g.n;
      S.step = 'throw';
      S.game = fromEngine(g);
      S.deadline = this.deadlineFor(g.cur);
    }
    await this.save();
    this.broadcast({ t: 'threw', seq: S.seq, pl, shells, roll, moves, cur: S.game.cur, throws: S.game.throws });
    await this.schedule();
  }

  private async doMove(k: number) {
    const S = this.st!;
    const g = toEngine(S.game!);
    const pl = g.cur, roll = S.roll;
    const captured = movePawn(g, S.rules, k, roll);
    let winner = -1;
    if (hasWon(g, pl)) { g.winner = pl; winner = pl; }
    else if (!(extraThrow(roll) || (captured && S.rules.captureBonus))) g.cur = (g.cur + 1) % g.n;
    S.seq++;
    S.game = fromEngine(g);
    S.step = 'throw'; S.moves = [];
    if (winner >= 0) { S.phase = 'done'; S.games++; S.deadline = 0; }
    else S.deadline = this.deadlineFor(g.cur);
    await this.save();
    this.broadcast({ t: 'moved', seq: S.seq, pl, k, roll, captured, pos: S.game.pos, kills: S.game.kills, cur: S.game.cur, winner });
    await this.schedule();
  }

  /** One alarm: the current turn's deadline while playing, else the idle clean-up. */
  private async schedule() {
    const S = this.st!;
    const idle = S.touched + ON.idleHours * 3_600_000;
    const at = S.phase === 'play' && S.deadline ? Math.min(S.deadline, idle) : S.quick && S.phase === 'lobby' ? Math.min(S.quick.startBy, idle) : idle;
    await this.ctx.storage.setAlarm(at);
  }

  async alarm(): Promise<void> {
    const S = await this.load();
    if (!S) return;
    if (Date.now() >= S.touched + ON.idleHours * 3_600_000 && !this.ctx.getWebSockets().length) {
      await this.ctx.storage.deleteAll();
      this.st = null;
      return;
    }
    if (S.quick && S.phase === 'lobby' && Date.now() >= S.quick.startBy - 50) {
      // Someone matched never arrived: start with who's here, or close the room.
      const here = S.players.filter((p) => p.on);
      if (here.length >= 2 && here.some((p) => !p.bot)) { S.players = here; if (!here.some((p) => p.pid === S.host)) S.host = here[0].pid; await this.begin(); }
      else { this.broadcast({ t: 'error', code: 'match-lost' }); for (const ws of this.ctx.getWebSockets()) { try { ws.close(4004, 'gone'); } catch { /* ignore */ } } await this.ctx.storage.deleteAll(); this.st = null; }
      return;
    }
    if (S.phase === 'play' && S.deadline && Date.now() >= S.deadline - 50) {
      // A computer player's turn, or a person out of time (or away): the room plays it, choosing a move (never the shells).
      if (S.step === 'throw') await this.doThrow();
      else {
        const g = toEngine(S.game!);
        const P = S.players[g.cur];
        const k = S.moves.length === 1 ? S.moves[0] : (P.bot ? this.brain(P) : autoBot).choose(g, S.rules, S.roll, S.moves, rand);
        await this.doMove(k);
      }
      return;
    }
    await this.schedule();
  }
}
