// Bots. Every bot has choose(state, rules, roll, moves, rng) -> pawn index.
import { cloneState, movePawn, step, extraThrow, hasWon, target, legalMoves, throwOdds, THROWS as THROW_VALUES, HOME, PAWNS, PATHS, SAFE } from './engine.js';
import { evaluate, reachFor, hitChance, FEATURES } from './eval.js';
import { mixSeed, mulberry32 } from './rng.js';
import { pick } from './weights.js';

/** Picks any legal move. */
export const randomBot = () => ({
  name: 'random',
  choose: (s, rules, roll, moves, rng) => moves[(rng() * moves.length) | 0],
});

/** The heuristic used in the first browser prototype (Dec 2026), kept as a baseline. */
export const prototypeBot = () => ({
  name: 'prototype',
  choose(s, rules, roll, moves, rng) {
    const reach = reachFor(rules.p);
    const pl = s.cur, seat = s.seat[pl];
    const threat = (cell) => {
      let r = 0;
      for (let o = 0; o < s.n; o++) if (o !== pl) r += hitChance(s, rules, o, cell, reach);
      return Math.min(r, 1);
    };
    let best = moves[0], bs = -1e9;
    for (const k of moves) {
      const f = s.pos[pl * PAWNS + k], t = target(s, rules, pl, f, roll);
      let sc = t * 2;
      if (t === HOME) sc += 60;
      else {
        const cell = PATHS[seat][t];
        if (!SAFE[cell]) {
          for (let o = 0; o < s.n; o++) {
            if (o === pl) continue;
            for (let j = o * PAWNS; j < o * PAWNS + PAWNS; j++) {
              const q = s.pos[j];
              if (q > 0 && q < HOME && PATHS[s.seat[o]][q] === cell) sc += 45 + q * 2;
            }
          }
        }
        sc -= threat(cell) * (25 + t * 2);
        if (SAFE[cell]) sc += 6;
      }
      if (f > 0 && f < HOME) sc += threat(PATHS[seat][f]) * (25 + f * 2);
      sc += rng() * 2;
      if (sc > bs) { bs = sc; best = k; }
    }
    return best;
  },
});

/** Score every legal move with the weighted evaluation (one move deep). */
export function scoreMoves(s, rules, roll, moves, ws) {
  const w = pick(ws, s.n);
  const reach = reachFor(rules.p);
  const buf = new Float64Array(FEATURES.length);
  const pl = s.cur;
  const out = new Float64Array(moves.length);
  for (let i = 0; i < moves.length; i++) {
    const t = cloneState(s);
    movePawn(t, rules, moves[i], roll);
    out[i] = hasWon(t, pl) ? 1e6 : evaluate(t, rules, pl, w, reach, buf);
  }
  return out;
}

/** Greedy bot on weighted features. */
export const heuristicBot = (w, name = 'heuristic') => ({
  name,
  w,
  choose(s, rules, roll, moves) {
    const sc = scoreMoves(s, rules, roll, moves, w);
    let b = 0;
    for (let i = 1; i < sc.length; i++) if (sc[i] > sc[b]) b = i;
    return moves[b];
  },
});

/**
 * Monte-Carlo rollout bot. For each candidate move it plays `rollouts` games to the
 * end with a fast policy for every player and keeps the move that wins most often.
 * Rollouts use common random numbers: rollout r uses the same dice for every move,
 * which makes the comparison between moves much less noisy.
 */
export const rolloutBot = ({ rollouts = 64, policyWeights, name = 'expert', maxThrows = 600 } = {}) => {
  const policy = heuristicBot(policyWeights, 'policy');
  const pols = [policy, policy, policy, policy];
  return {
    name,
    choose(s, rules, roll, moves, rng) {
      const pl = s.cur;
      const capRules = { ...rules, maxThrows: s.throws + maxThrows };
      const wins = new Float64Array(moves.length);
      const baseSeed = (rng() * 4294967296) >>> 0;
      for (let r = 0; r < rollouts; r++) {
        const seed = mixSeed(baseSeed, r);
        for (let i = 0; i < moves.length; i++) {
          const t = cloneState(s);
          const captured = movePawn(t, rules, moves[i], roll);
          if (hasWon(t, pl)) { wins[i] += 1; continue; }
          if (!(extraThrow(roll) || (captured && rules.captureBonus))) t.cur = (t.cur + 1) % t.n;
          const dice = mulberry32(seed);
          const brng = mulberry32(seed ^ 0x5bd1e995);
          while (t.winner === -1) step(t, capRules, pols, dice, brng);
          if (t.winner === pl) wins[i] += 1;
          else if (t.winner === -2) wins[i] += 0.5 * heuristicShare(t, pl);
        }
      }
      let b = 0;
      for (let i = 1; i < wins.length; i++) if (wins[i] > wins[b]) b = i;
      this.lastWinRates = Array.from(wins, (x) => x / rollouts);
      return moves[b];
    },
  };
};

// For a rollout that hit the throw cap, credit by share of total progress.
function heuristicShare(s, pl) {
  let mine = 0, all = 0;
  for (let o = 0; o < s.n; o++) for (let j = o * PAWNS; j < o * PAWNS + PAWNS; j++) {
    all += s.pos[j];
    if (o === pl) mine += s.pos[j];
  }
  return all ? (mine / all) * 2 / s.n : 0;
}

/**
 * Expectimax search bot (deterministic, no sampling noise).
 * After each candidate move it averages over every possible next throw (with the real
 * shell odds), lets the player to move respond: itself by searching on, opponents by
 * their greedy best reply (opponent model = heuristic policy), and scores the leaves
 * with the root player's evaluation. depth = number of throws looked ahead.
 */
export const searchBot = ({ depth = 2, weights, oppWeights = weights, name = 'search' } = {}) => {
  const buf = new Float64Array(FEATURES.length);
  const WIN = 1e5;
  function apply(s, rules, k, roll) {
    const t = cloneState(s);
    const cap = movePawn(t, rules, k, roll);
    if (hasWon(t, t.cur)) { t.winner = t.cur; return t; }
    if (!(extraThrow(roll) || (cap && rules.captureBonus))) t.cur = (t.cur + 1) % t.n;
    return t;
  }
  function value(s, rules, root, d, odds, reach) {
    if (s.winner >= 0) return s.winner === root ? WIN : -WIN;
    if (d === 0) return evaluate(s, rules, root, pick(weights, s.n), reach, buf);
    let v = 0;
    for (const roll of THROW_VALUES) {
      const pr = odds[roll];
      const moves = legalMoves(s, rules, roll);
      let val;
      if (!moves.length) {
        const t = cloneState(s);
        if (!extraThrow(roll)) t.cur = (t.cur + 1) % t.n;
        val = value(t, rules, root, d - 1, odds, reach);
      } else if (s.cur === root) {
        val = -Infinity;
        for (const k of moves) val = Math.max(val, value(apply(s, rules, k, roll), rules, root, d - 1, odds, reach));
      } else {
        let k = moves[0];
        if (moves.length > 1) {
          const sc = scoreMoves(s, rules, roll, moves, oppWeights);
          let b = 0;
          for (let i = 1; i < sc.length; i++) if (sc[i] > sc[b]) b = i;
          k = moves[b];
        }
        val = value(apply(s, rules, k, roll), rules, root, d - 1, odds, reach);
      }
      v += pr * val;
    }
    return v;
  }
  return {
    name,
    choose(s, rules, roll, moves) {
      const odds = throwOdds(rules.p), reach = reachFor(rules.p);
      let best = moves[0], bv = -Infinity;
      const vals = [];
      for (const k of moves) {
        const v = value(apply(s, rules, k, roll), rules, s.cur, depth, odds, reach);
        vals.push(v);
        if (v > bv) { bv = v; best = k; }
      }
      this.lastValues = vals;
      return best;
    },
  };
};
