// Position evaluation for heuristic bots. All features are from one player's view.
import { HOME, LAST_OUTER, PAWNS, PATHS, POS_OF, SAFE, throwOdds } from './engine.js';

/**
 * reach[d] = chance that a pawn d squares behind a target can land exactly on it
 * during one turn, counting chained extra throws after a 4 or an 8.
 */
export function reachTable(p) {
  const o = throwOdds(p);
  const r = new Float64Array(HOME + 1);
  for (let d = 1; d <= HOME; d++) {
    let v = 0;
    for (const n of [1, 2, 3, 4, 8]) {
      if (n === d) v += o[n];
      else if ((n === 4 || n === 8) && n < d) v += o[n] * r[d - n];
    }
    r[d] = v;
  }
  return r;
}

const reachCache = new Map();
export function reachFor(p) {
  let r = reachCache.get(p);
  if (!r) { r = reachTable(p); reachCache.set(p, r); }
  return r;
}

/** Chance that player `by` can land on `cell` this coming turn (any one of its pawns). */
export function hitChance(s, rules, by, cell, reach) {
  if (SAFE[cell]) return 0;
  const seat = s.seat[by];
  const target = POS_OF[seat][cell];
  const locked = rules.killToEnter && s.kills[by] === 0;
  if (locked && target > LAST_OUTER) return 0;
  let miss = 1;
  for (let j = by * PAWNS, e = j + PAWNS; j < e; j++) {
    const q = s.pos[j];
    if (q >= HOME) continue;
    let d = target - q;
    if (d <= 0 && locked && q <= LAST_OUTER && rules.lockedPawns === 'circle') d += LAST_OUTER + 1;
    if (d > 0) miss *= 1 - reach[d];
  }
  return 1 - miss;
}

export const FEATURES = ['prog', 'home', 'deploy', 'safe', 'risk', 'threat', 'opp', 'unlock', 'stall'];

/** Compute the feature vector for player pl. Returns a Float64Array in FEATURES order. */
export function features(s, rules, pl, reach = reachFor(rules.p), out = new Float64Array(FEATURES.length)) {
  let prog = 0, home = 0, deploy = 0, safe = 0, risk = 0, threat = 0, opp = 0, stall = 0;
  const seat = s.seat[pl];
  const locked = rules.killToEnter && s.kills[pl] === 0;
  for (let j = pl * PAWNS, e = j + PAWNS; j < e; j++) {
    const q = s.pos[j];
    prog += q;
    if (q === HOME) { home++; continue; }
    if (q === 0) continue;
    deploy++;
    if (locked && q > LAST_OUTER - 4) stall += q - (LAST_OUTER - 4); // crowding the inner-ring gate while locked
    const cell = PATHS[seat][q];
    if (SAFE[cell]) { safe++; continue; }
    let miss = 1;
    for (let o = 0; o < s.n; o++) if (o !== pl) miss *= 1 - hitChance(s, rules, o, cell, reach);
    risk += (1 - miss) * (q + 2);
  }
  for (let o = 0; o < s.n; o++) {
    if (o === pl) continue;
    const oseat = s.seat[o];
    for (let j = o * PAWNS, e = j + PAWNS; j < e; j++) {
      const q = s.pos[j];
      opp += q;
      if (q === 0 || q === HOME) continue;
      const cell = PATHS[oseat][q];
      if (SAFE[cell]) continue;
      threat += hitChance(s, rules, pl, cell, reach) * (q + 2);
    }
  }
  out[0] = prog; out[1] = home; out[2] = deploy; out[3] = safe; out[4] = risk;
  out[5] = threat; out[6] = s.n > 1 ? opp / (s.n - 1) : 0; out[7] = rules.killToEnter && s.kills[pl] > 0 ? 1 : 0;
  out[8] = stall;
  return out;
}

/** Weighted sum. Positive weights reward a feature, negative ones punish it. */
export function evaluate(s, rules, pl, w, reach, buf) {
  const f = features(s, rules, pl, reach, buf);
  let v = 0;
  for (let i = 0; i < f.length; i++) v += f[i] * w[i];
  return v;
}

/** Hand-set starting weights (tuned versions live in src/weights.js). */
export const HAND_WEIGHTS = Float64Array.from([
  1.0,   // prog: squares travelled
  8,     // home: pawns home
  2,     // deploy: pawns out on the track
  1.5,   // safe: pawns parked on crosses
  -1.0,  // risk: expected progress lost to captures next turn
  0.5,   // threat: expected opponent progress I can take
  -0.8,  // opp: average opponent progress
  10,    // unlock: inner ring open (has a capture)
  -0.3,  // stall: pawns piling up at the gate while locked
]);
