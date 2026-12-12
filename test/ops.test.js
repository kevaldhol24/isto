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
