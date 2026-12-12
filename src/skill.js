// One bot with a 0..100 skill knob and a personality.
//
// Skill 0..80: the tuned heuristic scores every move, then a move is drawn from a
// softmax over those scores. Low skill = high temperature (close to random) plus
// an occasional outright random pick; at 80 it always plays the top-scored move.
// The weak bot mostly picks the 2nd-best move when two moves are close, which reads
// as human, rather than throwing games with absurd moves.
// Skill 80..100: a growing share of decisions (0% at 80, 100% at 100) use the
// expectimax search bot (2 throws deep) instead of the one-move-deep heuristic.
//
// See docs/BOT.md for the calibration table mapping skill -> rating -> win rate.
import { scoreMoves, searchBot } from './bots.js';
import { FEATURES } from './eval.js';
import { WEIGHTS } from './weights.js';
import { CALIBRATION } from './calibration.js';
import { TUNING } from './tuning.js';

const F = Object.fromEntries(FEATURES.map((f, i) => [f, i]));

/** Multipliers applied to the tuned weights. 'balanced' = tuned as-is. */
export const PERSONALITIES = {
  balanced: {},
  // Dhol's style: get pawns out, sit on crosses, wait for opponents to come into range.
  camper: { safe: 3, threat: 2.2, deploy: 1.6, risk: 1.3 },
  // Races home, ignores fights unless they are free.
  runner: { prog: 1.4, home: 1.6, threat: 0.3, opp: 0.6, risk: 0.8 },
  // Chases captures, takes risks to do it.
  hunter: { threat: 2.2, opp: 1.7, risk: 0.6, unlock: 1.4 },
};

export function personalityWeights(name = 'balanced', base = WEIGHTS.tuned) {
  const mult = PERSONALITIES[name];
  if (!mult) throw new Error('unknown personality ' + name);
  const apply = (arr) => {
    const w = Float64Array.from(arr);
    for (const [k, m] of Object.entries(mult)) w[F[k]] *= m;
    return w;
  };
  return base.two ? { two: apply(base.two), multi: apply(base.multi) } : apply(base);
}

/** Knob settings for a skill value. Exported so docs/tests can show them. */
export function skillParams(skill) {
  const T = TUNING.skill, top = T.heuristicTop;
  const s = Math.max(0, Math.min(100, skill));
  const g = Math.min(s, top) / top;                // 0..1 over the heuristic range
  return {
    temperature: s >= top ? 0 : T.tempBase + T.tempScale * (1 - g) ** 2, // in "squares of progress"
    randomPick: s >= top ? 0 : T.randomPickMax * (1 - g) ** 2,          // chance to ignore scores entirely
    searchShare: s <= top ? 0 : (s - top) / (100 - top),                // chance a decision uses search
  };
}

/**
 * Public skill (0..100, spread evenly in rating by sim/calibrate.js) -> internal level.
 * Falls back to identity before calibration exists.
 */
export function skillToLevel(skill) {
  const t = CALIBRATION?.skillToLevel;
  const k = Math.max(0, Math.min(100, skill));
  if (!t) return k;
  const i = Math.floor(k), f = k - i;
  return i >= 100 ? t[100] : t[i] + (t[i + 1] - t[i]) * f;
}

/** Rating (Elo-style, level 80 = 1500) of a public skill value. */
export function skillRating(skill) {
  const { table } = CALIBRATION;
  const lo = table[0].rating, hi = table[table.length - 1].rating;
  return lo + (hi - lo) * Math.max(0, Math.min(100, skill)) / 100;
}

/** spec.skill = public 0..100 knob; spec.level = raw internal level (used by calibration). */
export function skillBot({ skill = 50, level, personality = 'balanced' } = {}) {
  const w = personalityWeights(personality);
  const lvl = level ?? skillToLevel(skill);
  const prm = skillParams(lvl);
  const expert = prm.searchShare ? searchBot({ depth: TUNING.skill.searchDepth, weights: w, oppWeights: WEIGHTS.tuned, name: 'expert' }) : null;
  return {
    name: `skill:${level != null ? 'L' + level : skill}:${personality}`,
    skill, level: lvl, personality, params: prm,
    choose(s, rules, roll, moves, rng) {
      if (expert && rng() < prm.searchShare) return expert.choose(s, rules, roll, moves, rng);
      if (rng() < prm.randomPick) return moves[(rng() * moves.length) | 0];
      const sc = scoreMoves(s, rules, roll, moves, w);
      let mx = -Infinity;
      for (const v of sc) if (v > mx) mx = v;
      if (prm.temperature === 0) return moves[sc.indexOf(mx)];
      let tot = 0;
      const pr = Array.from(sc, (v) => { const e = Math.exp((v - mx) / prm.temperature); tot += e; return e; });
      let x = rng() * tot;
      for (let i = 0; i < pr.length; i++) { x -= pr[i]; if (x <= 0) return moves[i]; }
      return moves[moves.length - 1];
    },
  };
}
