#!/usr/bin/env node
// Does quiet matching work? Simulated players of fixed (or improving) strength play
// 60 games each against pickOpponent(); we report their win rate once it settles.
// Usage: node sim/adaptive-sim.js [--players 40] [--games 60]
import { newProfile, recordGame, pickOpponent } from '../src/adaptive.js';
import { makeBot } from '../src/registry.js';
import { playGame, makeRules, newGame } from '../src/engine.js';
import { mulberry32, mixSeed } from '../src/rng.js';

const args = process.argv.slice(2);
const N = +(args[args.indexOf('--players') + 1] || 40), G = +(args[args.indexOf('--games') + 1] || 60);
const R = makeRules();
const kinds = [
  { name: 'beginner (level 30)', level: () => 30 },
  { name: 'casual (level 55)', level: () => 55 },
  { name: 'good (level 75)', level: () => 75 },
  { name: 'expert (level 95)', level: () => 95 },
  { name: 'learner (30 -> 80)', level: (g) => 30 + 50 * Math.min(1, g / 40) },
];
for (const kind of kinds) {
  let early = 0, earlyN = 0, late = 0, lateN = 0, ratingSum = 0, worstStreak = 0;
  for (let p = 0; p < N; p++) {
    const prof = newProfile(), rng = mulberry32(mixSeed(p, 991));
    let streak = 0;
    for (let g = 0; g < G; g++) {
      const opp = pickOpponent(prof, { rng });
      const human = makeBot({ type: 'skill', level: kind.level(g) });
      const bot = makeBot({ type: 'skill', skill: opp.skill, personality: opp.personality });
      const humanFirst = g % 2 === 0;
      const seed = mixSeed(p * 1000 + g, 5);
      const s = playGame(humanFirst ? [human, bot] : [bot, human], R, mulberry32(seed), mulberry32(seed + 1), newGame(2));
      const won = s.winner === (humanFirst ? 0 : 1);
      recordGame(prof, { botRating: opp.rating, won });
      streak = won ? 0 : streak + 1; worstStreak = Math.max(worstStreak, streak);
      if (g < 10) { early += won; earlyN++; } else { late += won; lateN++; }
    }
    ratingSum += prof.rating;
  }
  console.log(`${kind.name.padEnd(22)} first 10 games ${(100 * early / earlyN).toFixed(0)}% won · games 11-${G} ${(100 * late / lateN).toFixed(1)}% won · final rating ~${Math.round(ratingSum / N)} · longest losing run ${worstStreak}`);
}
