import test from 'node:test';
import assert from 'node:assert/strict';
import { PATHS, POS_OF, SAFE_CELLS, HOME, newGame, makeRules, legalMoves, movePawn, throwOdds, sampleThrow, playGame, step, target } from '../src/engine.js';
import { reachTable } from '../src/eval.js';
import { mulberry32 } from '../src/rng.js';
import { randomBot } from '../src/bots.js';

test('every path visits all 25 cells once and ends in the centre', () => {
  for (const p of PATHS) {
    assert.equal(p.length, 25);
    assert.equal(new Set(p).size, 25);
    assert.equal(p[HOME], 12);
    assert.ok(SAFE_CELLS.has(p[0]), 'starts on a cross');
    for (let i = 1; i < p.length; i++) {
      const [a, b] = [p[i - 1], p[i]];
      assert.equal(Math.abs(((a / 5) | 0) - ((b / 5) | 0)) + Math.abs((a % 5) - (b % 5)), 1, 'steps are orthogonal neighbours');
    }
  }
  assert.deepEqual(PATHS.map((p) => p[0]), [22, 10, 2, 14]);
  for (let s = 0; s < 4; s++) for (let c = 0; c < 25; c++) assert.equal(PATHS[s][POS_OF[s][c]], c);
});

test('throw odds sum to 1 and match sampling', () => {
  for (const p of [0.4, 0.5]) {
    const o = throwOdds(p);
    assert.ok(Math.abs(o[1] + o[2] + o[3] + o[4] + o[8] - 1) < 1e-12);
  }
  const o = throwOdds(0.4), rng = mulberry32(3), cnt = { 1: 0, 2: 0, 3: 0, 4: 0, 8: 0 }, N = 200000;
  for (let i = 0; i < N; i++) cnt[sampleThrow(rng, 0.4)]++;
  for (const v of [1, 2, 3, 4, 8]) assert.ok(Math.abs(cnt[v] / N - o[v]) < 0.005, `value ${v}`);
  assert.ok(Math.abs(o[8] - 0.1296) < 1e-9 && Math.abs(o[4] - 0.0256) < 1e-9);
});

test('capture on a plain square sends the pawn home to start and counts a kill', () => {
  const R = makeRules();
  const s = newGame(2);              // seats 0 (bottom) and 2 (top)
  // put player 1's pawn on the cell that is player 0's path index 3
  const cell = PATHS[0][3];
  s.pos[4] = POS_OF[2][cell];
  s.pos[0] = 1;
  const cap = movePawn(s, R, 0, 2);
  assert.equal(cap, 1);
  assert.equal(s.pos[4], 0);
  assert.equal(s.kills[0], 1);
});

test('no capture on a cross', () => {
  const R = makeRules();
  const s = newGame(2);
  s.pos[0] = 4;                      // player 0 at path 4 -> cell 14, the right cross
  s.pos[4] = POS_OF[2][PATHS[0][6]];
  s.cur = 1;
  // move player 1's pawn onto cell 14
  s.pos[4] = POS_OF[2][14] - 1;
  movePawn(s, R, 0, 1);
  assert.equal(s.pos[0], 4);
  assert.equal(s.kills[1], 0);
});

test('locked pawns circle the outer ring; with a kill they enter the inner ring', () => {
  const R = makeRules();
  const s = newGame(2);
  s.pos[0] = 14;
  assert.equal(target(s, R, 0, 14, 3), 1);
  movePawn(s, R, 0, 3);
  assert.equal(s.pos[0], 1);
  s.kills[0] = 1; s.pos[0] = 14;
  movePawn(s, R, 0, 3);
  assert.equal(s.pos[0], 17);
  const B = makeRules({ lockedPawns: 'block' });
  const t = newGame(2); t.pos.fill(14, 0, 4);
  assert.deepEqual(legalMoves(t, B, 3), []);
});

test('home needs the exact count; same-square pawns are one move', () => {
  const R = makeRules({ killToEnter: false });
  const s = newGame(2);
  s.pos.set([22, 22, 0, 24], 0);
  assert.deepEqual(legalMoves(s, R, 3), [2]);
  assert.deepEqual(legalMoves(s, R, 2), [0, 2]);
});

test('4, 8 and captures give another throw; others pass the turn', () => {
  const R = makeRules();
  const bots = [randomBot(), randomBot()];
  const s = newGame(2);
  const seq = (vals) => { let i = 0; return () => vals[i++ % vals.length]; };
  // rng returning 0.99 => shell down; 0.0 => up. Four downs = 8.
  step(s, R, bots, seq([0.99, 0.99, 0.99, 0.99]), mulberry32(1));
  assert.equal(s.cur, 0);
  step(s, R, bots, seq([0, 0.99, 0.99, 0.99]), mulberry32(1));
  assert.equal(s.cur, 1);
});

test('same seeds give the same game', () => {
  const R = makeRules();
  const a = playGame([randomBot(), randomBot()], R, mulberry32(9), mulberry32(10));
  const b = playGame([randomBot(), randomBot()], R, mulberry32(9), mulberry32(10));
  assert.deepEqual([a.winner, a.throws, [...a.pos]], [b.winner, b.throws, [...b.pos]]);
});

test('reach table: direct distances equal throw odds; 5 = 4 then 1', () => {
  const r = reachTable(0.4), o = throwOdds(0.4);
  assert.ok(Math.abs(r[1] - o[1]) < 1e-12);
  assert.ok(Math.abs(r[5] - o[4] * o[1]) < 1e-12);
  assert.ok(Math.abs(r[8] - (o[8] + o[4] * o[4])) < 1e-12);
});

test('thousands of random games all finish', () => {
  const R = makeRules();
  for (let g = 0; g < 2000; g++) {
    const n = 2 + (g % 3);
    const s = playGame(Array.from({ length: n }, randomBot), R, mulberry32(g), mulberry32(g + 1e6));
    assert.ok(s.winner >= 0, 'no draw at game ' + g);
  }
});

test('applyTuning changes weights, skill and adaptive values in place', async () => {
  const { applyTuning, TUNING, exportTuning } = await import('../src/tuning.js');
  const { WEIGHTS } = await import('../src/weights.js');
  const before = exportTuning();
  const changed = applyTuning({ adaptive: { targetWin: 0.6 }, weights: { tuned2: [1, 2, 3, 4, 5, 6, 7, 8, 9] }, junk: 1 });
  assert.ok(changed.includes('adaptive') && changed.includes('weights.tuned2'));
  assert.equal(TUNING.adaptive.targetWin, 0.6);
  assert.equal(TUNING.adaptive.jitter, before.adaptive.jitter, 'unlisted values keep their defaults');
  assert.equal(WEIGHTS.tuned.two[8], 9, 'the auto weight set sees the change');
  applyTuning({ adaptive: before.adaptive, weights: before.weights });
  assert.equal(WEIGHTS.tuned.two[8], before.weights.tuned2[8]);
});
