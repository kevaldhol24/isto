#!/usr/bin/env node
// Tune heuristic weights by self-play with the cross-entropy method (CEM).
// Each candidate plays paired games against the current champion and a baseline pool;
// the best candidates move the search distribution. 'prog' stays fixed at 1 (scale).
// Usage: node sim/tune.js --gens 25 --pop 24 --pairs 3000 [--players 2] [--from hand]
import { arena } from './arena.js';
import { FEATURES } from '../src/eval.js';
import { resolveWeights } from '../src/registry.js';
import { mulberry32 } from '../src/rng.js';

const args = Object.fromEntries(process.argv.slice(2).reduce((a, x, i, arr) => (x.startsWith('--') ? [...a, [x.slice(2), arr[i + 1]]] : a), []));
const gens = +(args.gens ?? 25), pop = +(args.pop ?? 24), pairs = +(args.pairs ?? 3000), players = +(args.players ?? 2);
const elite = Math.max(3, Math.round(pop / 4));
const botType = args.bot ?? 'heuristic';   // 'search' tunes the leaf evaluation of the depth-2 search bot
const mk = (w) => (botType === 'search' ? { type: 'search', depth: 2, weights: w } : { type: 'heuristic', weights: w });
const rng = mulberry32(+(args.seed ?? 42));
const gauss = () => Math.sqrt(-2 * Math.log(rng() + 1e-12)) * Math.cos(2 * Math.PI * rng());

const fromW = resolveWeights(args.from ?? 'hand');
let mean = Array.from(fromW.two ? (players === 2 ? fromW.two : fromW.multi) : fromW);
console.log('tuning', botType, 'from', args.from ?? 'hand');
let sd = mean.map((m, i) => (i === 0 ? 0 : Math.max(0.5, Math.abs(m) * 0.6)));
let champ = mean.slice();
const fmt = (w) => '[' + w.map((x) => x.toFixed(2)).join(', ') + ']';

async function score(w, seed) {
  // vs champion (2 or more seats of champion), plus vs prototype as an anchor
  const specs = [mk(w), ...Array(players - 1).fill(mk(champ))];
  const r1 = await arena({ specs, pairs, seed });
  const anchor = botType === 'search' ? { type: 'heuristic', weights: 'tuned' } : { type: 'prototype' };
  const r2 = await arena({ specs: [mk(w), ...Array(players - 1).fill(anchor)], pairs: pairs / 2, seed: seed + 1 });
  return 0.7 * r1.wins[0] / r1.games + 0.3 * r2.wins[0] / r2.games;
}

for (let g = 0; g < gens; g++) {
  const cands = [];
  for (let k = 0; k < pop; k++) cands.push(mean.map((m, i) => (i === 0 ? 1 : m + sd[i] * gauss())));
  cands.push(champ.slice());
  const seed = 1000 + g * 17;
  const scored = [];
  for (const c of cands) scored.push({ c, s: await score(c, seed) });
  scored.sort((a, b) => b.s - a.s);
  const top = scored.slice(0, elite);
  mean = mean.map((_, i) => top.reduce((a, t) => a + t.c[i], 0) / elite);
  sd = sd.map((v, i) => (i === 0 ? 0 : Math.max(0.05, 0.6 * v + 0.4 * Math.sqrt(top.reduce((a, t) => a + (t.c[i] - mean[i]) ** 2, 0) / elite))));
  // Promote a new champion only if it beats the old one head to head on fresh seeds.
  const best = top[0].c;
  if (best !== cands[cands.length - 1]) {
    const h = await arena({ specs: [mk(best), ...Array(players - 1).fill(mk(champ))], pairs: pairs * 2, seed: 9000 + g });
    const wr = h.wins[0] / h.games;
    if (wr > 1 / players + 0.006) { champ = best.slice(); console.log(`gen ${g}: new champion (${(100 * wr).toFixed(1)}% vs old)`); }
    else console.log(`gen ${g}: kept champion (challenger ${(100 * wr).toFixed(1)}%)`);
  }
  console.log(`  top score ${top[0].s.toFixed(4)} mean ${fmt(mean)} champion ${fmt(champ)}`);
}
console.log('FEATURES', FEATURES.join(','));
console.log('CHAMPION', JSON.stringify(champ.map((x) => +x.toFixed(3))));
