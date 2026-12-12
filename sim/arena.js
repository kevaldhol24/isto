#!/usr/bin/env node
// Parallel arena: node sim/arena.js --pairs 2000 --players 2 'random' 'heuristic:tuned'
// Bot shorthand: random | prototype | heuristic[:weights] | expert[:rollouts] | skill:<0-100>[:personality]
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { runMatch } from './match.js';
import { label } from '../src/registry.js';

export function parseSpec(str) {
  if (typeof str !== 'string') return str;
  const [type, a, b] = str.split(':');
  if (type === 'heuristic') return { type, weights: a || 'tuned' };
  if (type === 'expert') return { type, rollouts: a ? +a : 64 };
  if (type === 'search') return { type, depth: a ? +a : 2 };
  if (type === 'skill') return { type, skill: +a, personality: b || 'balanced' };
  return { type };
}

/** Wilson 95% interval for a proportion. */
export function wilson(k, n) {
  if (!n) return [0, 1];
  const z = 1.96, p = k / n, d = 1 + z * z / n;
  const c = (p + z * z / (2 * n)) / d, h = (z * Math.sqrt(p * (1 - p) / n + z * z / (4 * n * n))) / d;
  return [c - h, c + h];
}

/** Run a match across all cores. Resolves to the merged result. */
export function arena({ specs, rules = {}, pairs = 500, seed = 1, threads = os.cpus().length }) {
  specs = specs.map(parseSpec);
  const per = Math.ceil(pairs / threads);
  const jobs = [];
  for (let t = 0; t < threads; t++) {
    const start = t * per, cnt = Math.min(per, pairs - start);
    if (cnt <= 0) break;
    jobs.push(new Promise((res, rej) => {
      const w = new Worker(fileURLToPath(import.meta.url), { workerData: { specs, rules, pairs: cnt, seed, startIndex: start } });
      w.once('message', res); w.once('error', rej);
    }));
  }
  return Promise.all(jobs).then((parts) => {
    const out = { specs, labels: specs.map(label), wins: new Array(specs.length).fill(0), draws: 0, games: 0, throws: 0, captures: 0 };
    for (const p of parts) {
      p.wins.forEach((w, i) => { out.wins[i] += w; });
      out.draws += p.draws; out.games += p.games; out.throws += p.throws; out.captures += p.captures;
    }
    return out;
  });
}

export function report(r) {
  const lines = r.labels.map((l, i) => {
    const [lo, hi] = wilson(r.wins[i], r.games);
    return `  ${l.padEnd(28)} ${(100 * r.wins[i] / r.games).toFixed(1).padStart(5)}%  (95% CI ${(100 * lo).toFixed(1)}–${(100 * hi).toFixed(1)})`;
  });
  return `${r.games} games, avg ${(r.throws / r.games).toFixed(0)} throws, ${(r.captures / r.games).toFixed(1)} captures/game, draws ${r.draws}\n` + lines.join('\n');
}

if (!isMainThread) {
  parentPort.postMessage(runMatch(workerData));
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  let pairs = 500, seed = 1, p = 0.4, kill = true;
  const specs = [];
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--pairs') pairs = +args[++i];
    else if (args[i] === '--seed') seed = +args[++i];
    else if (args[i] === '--p') p = +args[++i];
    else if (args[i] === '--no-kill') kill = false;
    else specs.push(args[i]);
  }
  const t = Date.now();
  const r = await arena({ specs, pairs, seed, rules: { p, killToEnter: kill } });
  console.log(report(r));
  console.log(`  (${((Date.now() - t) / 1000).toFixed(1)}s)`);
}
