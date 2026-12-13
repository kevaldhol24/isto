import test from 'node:test';
import assert from 'node:assert/strict';
import { normalize, aggregate, suggestions, wilson } from '../src/stats-aggregate.js';
import { demoRecords } from '../sim/demo-stats.js';

test('ops aggregation on demo records', () => {
  const recs = normalize(demoRecords({ installs: 120, seed: 3 }));
  const A = aggregate(recs, { targetWin: 0.55 });
  assert.equal(A.overview.games, recs.length);
  assert.ok(A.shells[0].pValue > 0.001, 'fair shells must pass the odds check');
  assert.ok(Math.abs(A.adaptive.overall.rate - 0.55) < 0.08, 'adaptive settles near target');
  assert.ok(Array.isArray(suggestions(A)));
});

test('nested rows are flattened', () => {
  const [r] = demoRecords({ installs: 1 });
  const { id, iid, app, plat, ...data } = r;
  const flat = normalize([{ id, iid, app, plat, created_at: r.ts, data }]);
  assert.equal(flat[0].iid, iid);
  assert.equal(flat[0].players.length, r.players.length);
});

test('wilson interval', () => {
  const [lo, hi] = wilson(55, 100);
  assert.ok(lo > 0.44 && lo < 0.46 && hi > 0.64 && hi < 0.65);
});

test('luck is 0 for an average set of throws and signed otherwise', async () => {
  const { luck } = await import('../src/stats-aggregate.js');
  assert.equal(luck(null, 0.4), null);
  assert.ok(Math.abs(luck({ 1: 3456, 2: 3456, 3: 1536, 4: 256, 8: 1296 }, 0.4)) < 0.01);
  assert.ok(luck({ 8: 10 }, 0.4) > 2);
  assert.ok(luck({ 1: 10 }, 0.4) < -1);
});

test('player table, difficulty verdicts and shell report on demo records', async () => {
  const { playerTable, difficultyVerdicts, shellReport, gameRow } = await import('../src/stats-aggregate.js');
  const recs = normalize(demoRecords({ installs: 80, seed: 5 }));
  const P = playerTable(recs);
  assert.equal(P.reduce((a, p) => a + p.games, 0), recs.length);
  for (const p of P) assert.equal(p.wins + p.losses, p.botGames);
  const ranked = P.filter((p) => p.rank != null);
  for (let i = 1; i < ranked.length; i++) assert.ok(ranked[i - 1].rating >= ranked[i].rating);
  const V = difficultyVerdicts(recs, { targets: { adaptive: 0.55, expert: 0.3 }, tolerance: 0.07, minGames: 30 });
  assert.equal(V.find((v) => v.diff === 'adaptive').verdict, 'ok');
  assert.ok(['ok', 'hard', 'easy', 'few'].includes(V[1].verdict));
  const S = shellReport(recs);
  assert.ok(S.byP[0].fair, 'fair shells must pass');
  assert.equal(S.luckGames, recs.length);
  assert.ok(S.luckDecided > 0 && S.luckDecided < 1);
  const g = gameRow(recs[0]);
  assert.ok(['won', 'lost', 'pass'].includes(g.result) && g.rolls && g.opponents.length === recs[0].n - 1);
});
