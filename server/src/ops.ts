import { DurableObject } from 'cloudflare:workers';
import { checkLive, getPath } from '../../src/live-knobs.js';
import { normalize, aggregate, suggestions } from '../../src/stats-aggregate.js';
import { TUNING } from '../../src/tuning.js';

/**
 * One SQLite Durable Object keeps the game summaries, the published live tuning and the admin lockout.
 * Adapted from Getaway's ops Worker.
 *
 * Free-plan budget: every row written counts (about 100k a day for the account). Each finished game writes one row
 * plus two small counters, and games are capped per install and per day.
 */

export const ID_RE = /^[a-z0-9-]{8,64}$/i;
export const KEY_RE = /^[a-z0-9-]{16,64}$/i;
export const MAX_BATCH_BYTES = 200_000;
const MAX_REC_BYTES = 6_000;
const MAX_PER_BATCH = 60;
const PER_INSTALL_DAY = 150;   // nobody finishes more than this many games a day
const ALL_DAY = 25_000;        // keeps the account inside the free plan's daily writes
const KEEP_DAYS = 3 * 365;     // matches privacy.html ("up to 3 years")

const str = (v: unknown, max: number): string | null => (typeof v === 'string' && v ? v.slice(0, max) : null);
const day = (t: number): string => new Date(t).toISOString().slice(0, 10);

async function hash(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return [...new Uint8Array(d)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

export interface LiveConfig { v?: number; at?: string; note?: string; values: Record<string, unknown> }
const PLATS = ['all', 'web', 'android'];

type Row = Record<string, SqlStorageValue>;

// eslint-disable-next-line @typescript-eslint/no-empty-interface
interface Env { ADMIN_KEY?: string }

export class Ops extends DurableObject<Env> {
  private sql: SqlStorage;
  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    const x = (q: string) => this.sql.exec(q);
    x(`CREATE TABLE IF NOT EXISTS games (id TEXT PRIMARY KEY, t INTEGER NOT NULL, day TEXT NOT NULL, inst TEXT NOT NULL, app TEXT, plat TEXT, json TEXT NOT NULL)`);
    x(`CREATE INDEX IF NOT EXISTS games_day ON games (day)`);
    x(`CREATE TABLE IF NOT EXISTS installs (id TEXT PRIMARY KEY, key TEXT NOT NULL, first TEXT NOT NULL, last TEXT NOT NULL, dayN INTEGER NOT NULL DEFAULT 0)`);
    x(`CREATE TABLE IF NOT EXISTS daycount (day TEXT PRIMARY KEY, n INTEGER NOT NULL)`);
    x(`CREATE TABLE IF NOT EXISTS configs (v INTEGER PRIMARY KEY, at INTEGER NOT NULL, note TEXT, json TEXT NOT NULL)`);
    x(`CREATE TABLE IF NOT EXISTS locks (ip TEXT PRIMARY KEY, fails INTEGER NOT NULL, until INTEGER NOT NULL)`);
  }

  private all(q: string, ...b: SqlStorageValue[]): Row[] { return this.sql.exec(q, ...b).toArray() as Row[]; }
  private one(q: string, ...b: SqlStorageValue[]): Row | undefined { return this.all(q, ...b)[0]; }

  // ---- Games in ----

  /** Takes a batch from one install. Duplicates (a retried batch) are ignored; over a cap the rest is dropped. */
  async take(id: string, key: string, recs: unknown[]): Promise<{ status: 'ok' | 'wrong-key' | 'full'; took: number }> {
    const now = Date.now();
    const today = day(now);
    const keyHash = await hash(key);
    const inst = this.one(`SELECT key, last, dayN FROM installs WHERE id = ?`, id);
    if (inst && inst.key !== keyHash) return { status: 'wrong-key', took: 0 };
    const allToday = Number(this.one(`SELECT n FROM daycount WHERE day = ?`, today)?.n ?? 0);
    const mine = inst && inst.last === today ? Number(inst.dayN) : 0;
    const room = Math.max(0, Math.min(ALL_DAY - allToday, PER_INSTALL_DAY - mine));
    let took = 0;
    for (const r of recs.slice(0, Math.min(MAX_PER_BATCH, room))) {
      if (!r || typeof r !== 'object' || Array.isArray(r)) continue;
      const rec = r as Record<string, unknown>;
      const rid = str(rec.id, 64);
      if (!rid || !ID_RE.test(rid) || !Array.isArray(rec.players)) continue;
      // The install id is kept in its own column; the record itself never repeats it.
      const { iid: _iid, ...rest } = rec;
      const json = JSON.stringify(rest);
      if (json.length > MAX_REC_BYTES) continue;
      let t = Date.parse(String(rec.ts));
      if (!Number.isFinite(t) || t > now + 3_600_000 || t < now - 30 * 86_400_000) t = now;
      const res = this.sql.exec(`INSERT OR IGNORE INTO games (id, t, day, inst, app, plat, json) VALUES (?, ?, ?, ?, ?, ?, ?)`, rid, t, day(t), id, str(rec.app, 16), str(rec.plat, 12), json);
      took += res.rowsWritten > 0 ? 1 : 0;
    }
    if (inst) this.sql.exec(`UPDATE installs SET last = ?, dayN = ? WHERE id = ?`, today, mine + took, id);
    else this.sql.exec(`INSERT INTO installs (id, key, first, last, dayN) VALUES (?, ?, ?, ?, ?)`, id, keyHash, today, today, took);
    if (took) this.sql.exec(`INSERT INTO daycount (day, n) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET n = n + ?`, today, took, took);
    if (!(await this.ctx.storage.getAlarm())) await this.ctx.storage.setAlarm(now + 86_400_000);
    return { status: room > 0 ? 'ok' : 'full', took };
  }

  /** Daily clean-up: games past KEEP_DAYS, idle installs, old counters and lockouts. */
  async alarm(): Promise<void> {
    const cut = day(Date.now() - KEEP_DAYS * 86_400_000);
    this.sql.exec(`DELETE FROM games WHERE day < ?`, cut);
    this.sql.exec(`DELETE FROM installs WHERE last < ?`, cut);
    this.sql.exec(`DELETE FROM daycount WHERE day < ?`, day(Date.now() - 400 * 86_400_000));
    this.sql.exec(`DELETE FROM locks WHERE until < ? AND until > 0`, Date.now());
    await this.ctx.storage.setAlarm(Date.now() + 86_400_000);
  }

  /** The player's "Delete my stats": everything for this install goes, if the key matches. Unknown = done. */
  async forget(id: string, key: string): Promise<'ok' | 'wrong-key'> {
    const inst = this.one(`SELECT key FROM installs WHERE id = ?`, id);
    if (!inst) { this.sql.exec(`DELETE FROM games WHERE inst = ?`, id); return 'ok'; }
    if (inst.key !== (await hash(key))) return 'wrong-key';
    this.sql.exec(`DELETE FROM games WHERE inst = ?`, id);
    this.sql.exec(`DELETE FROM installs WHERE id = ?`, id);
    return 'ok';
  }

  // ---- Games out (the /admin page) ----

  /**
   * Everything the admin page's Watch views show, for one range and platform: the shared maths in
   * src/stats-aggregate.js (the same code the Node report and tests use), plus games and players per day.
   */
  stats(days: number, plat: string): unknown {
    if (!PLATS.includes(plat)) plat = 'all';
    const from = day(Date.now() - (Math.max(1, Math.min(3650, days)) - 1) * 86_400_000);
    const rows = this.all(`SELECT id, inst, app, plat, day, json FROM games WHERE day >= ?${plat === 'all' ? '' : ' AND plat = ?'} ORDER BY t`, ...(plat === 'all' ? [from] : [from, plat]));
    const recs = normalize(rows.map((r) => ({ ...(JSON.parse(String(r.json)) as object), id: r.id, iid: r.inst, app: r.app, plat: r.plat, day: r.day })));
    const live = this.config();
    const targetWin = Number(getPath(live?.values ?? {}, 'adaptive.targetWin') ?? TUNING.adaptive.targetWin);
    const A = aggregate(recs, { targetWin });
    const byDay = new Map<string, { games: number; players: Set<string> }>();
    for (const r of recs as { day: string; iid: string }[]) {
      const d = byDay.get(r.day) ?? byDay.set(r.day, { games: 0, players: new Set() }).get(r.day)!;
      d.games++; d.players.add(r.iid);
    }
    const perDay = [...byDay].map(([d, v]) => ({ day: d, games: v.games, players: v.players.size }));
    return { A, suggestions: suggestions(A), perDay, from, totalGames: Number(this.one(`SELECT COUNT(*) AS n FROM games`)?.n ?? 0), cap: ALL_DAY };
  }

  summary(days: number): unknown {
    const from = day(Date.now() - (Math.max(1, Math.min(3650, days)) - 1) * 86_400_000);
    return {
      games: Number(this.one(`SELECT COUNT(*) AS n FROM games`)?.n ?? 0),
      installs: Number(this.one(`SELECT COUNT(*) AS n FROM installs`)?.n ?? 0),
      perDay: this.all(`SELECT day, n FROM daycount WHERE day >= ? ORDER BY day`, from),
      cap: ALL_DAY,
    };
  }

  /** Raw games, oldest first (the admin page's Export, for `node sim/ops-report.js`). */
  games(days: number, skip: number, lim: number): { rows: unknown[]; total: number } {
    const from = day(Date.now() - (Math.max(1, Math.min(3650, days)) - 1) * 86_400_000);
    const total = Number(this.one(`SELECT COUNT(*) AS n FROM games WHERE day >= ?`, from)?.n ?? 0);
    const rows = this.all(`SELECT id, inst, app, plat, t, json FROM games WHERE day >= ? ORDER BY t, id LIMIT ? OFFSET ?`, from, Math.min(5000, Math.max(1, lim)), Math.max(0, skip))
      .map((r) => ({ ...(JSON.parse(String(r.json)) as object), id: r.id, iid: r.inst, app: r.app, plat: r.plat }));
    return { rows, total };
  }

  // ---- Live tuning ----

  config(): LiveConfig | null {
    const r = this.one(`SELECT json FROM configs ORDER BY v DESC LIMIT 1`);
    return r ? (JSON.parse(String(r.json)) as LiveConfig) : null;
  }

  history(): { v: number; at: number; note: string | null; keys: string[] }[] {
    return this.all(`SELECT v, at, note, json FROM configs ORDER BY v DESC LIMIT 50`).map((r) => ({ v: Number(r.v), at: Number(r.at), note: r.note as string | null, keys: Object.keys((JSON.parse(String(r.json)) as LiveConfig).values ?? {}) }));
  }

  version(v: number): LiveConfig | null {
    const r = this.one(`SELECT json FROM configs WHERE v = ?`, v);
    return r ? (JSON.parse(String(r.json)) as LiveConfig) : null;
  }

  /** Checks and publishes the next version. Nothing is saved while there are problems. */
  publish(raw: unknown, note: string): { v?: number; problems: string[]; config?: string } {
    const { values, problems } = checkLive(raw) as { values: Record<string, unknown>; problems: string[] };
    if (problems.length) return { problems };
    const v = Number(this.one(`SELECT MAX(v) AS v FROM configs`)?.v ?? 0) + 1;
    const at = Date.now();
    const config: LiveConfig = { v, at: new Date(at).toISOString(), note: note.slice(0, 200) || undefined, values };
    this.sql.exec(`INSERT INTO configs (v, at, note, json) VALUES (?, ?, ?, ?)`, v, at, config.note ?? null, JSON.stringify(config));
    return { v, problems, config: JSON.stringify(config) };
  }

  // ---- Admin lockout ----

  locked(ip: string): number {
    const until = Number(this.one(`SELECT until FROM locks WHERE ip = ?`, ip)?.until ?? 0);
    return until > Date.now() ? until : 0;
  }
  failed(ip: string): void {
    const fails = Number(this.one(`SELECT fails FROM locks WHERE ip = ?`, ip)?.fails ?? 0) + 1;
    const until = fails >= 5 ? Date.now() + 15 * 60_000 * 2 ** Math.min(6, Math.floor(fails / 5) - 1) : 0;
    this.sql.exec(`INSERT INTO locks (ip, fails, until) VALUES (?, ?, ?) ON CONFLICT(ip) DO UPDATE SET fails = ?, until = ?`, ip, fails, until, fails, until);
  }
  passed(ip: string): void { this.sql.exec(`DELETE FROM locks WHERE ip = ?`, ip); }
}
