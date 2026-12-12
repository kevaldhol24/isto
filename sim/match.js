// Run matches between bot specs, single-threaded. Used by arena.js workers and tests.
import { playGame, newGame, makeRules, SEATS_FOR } from '../src/engine.js';
import { makeBot } from '../src/registry.js';
import { mulberry32, mixSeed } from '../src/rng.js';

/**
 * Play `pairs` seed-pairs. For each seed every rotation of seats is played with the same
 * dice stream (common random numbers), so seat advantage and dice luck cancel out.
 * specs: array of bot specs (length = players). Returns per-spec wins/draws/games/throws.
 */
export function runMatch({ specs, rules = {}, pairs = 100, seed = 1, startIndex = 0 }) {
  const R = makeRules(rules);
  const n = specs.length;
  const res = { wins: new Array(n).fill(0), draws: 0, games: 0, throws: 0, captures: 0 };
  for (let g = startIndex; g < startIndex + pairs; g++) {
    const gseed = mixSeed(seed, g);
    for (let rot = 0; rot < n; rot++) {
      // player slot i gets spec (i + rot) % n
      const order = specs.map((_, i) => (i + rot) % n);
      const bots = order.map((si) => makeBot(specs[si]));
      const s = playGame(bots, R, mulberry32(gseed), mulberry32(mixSeed(gseed, 77 + rot)), newGame(n, SEATS_FOR[n]));
      res.games++;
      res.throws += s.throws;
      for (let o = 0; o < n; o++) res.captures += s.kills[o];
      if (s.winner >= 0) res.wins[order[s.winner]]++;
      else res.draws++;
    }
  }
  return res;
}
