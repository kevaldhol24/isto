import test from 'node:test';
import assert from 'node:assert/strict';
import { pickOpponent, winChance } from '../src/adaptive.js';
import { CALIBRATION } from '../src/calibration.js';

// Quick match fills an empty seat with a computer player picked like web/src/match.ts levelBot (D-023):
// pickOpponent at targetWin 0.5, so the bot's rating should sit at the player's (within jitter + clamping).
test('quick-match stand-in is at the player\'s level', () => {
  const lo = CALIBRATION.table[0].rating, hi = CALIBRATION.table.at(-1).rating;
  let seed = 7;
  const rng = () => ((seed = (seed * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  for (const rating of [lo + 50, (lo + hi) / 2, hi - 50]) {
    const ws = Array.from({ length: 200 }, () => winChance(rating, pickOpponent({ rating, streak: 0, history: [] }, { targetWin: 0.5, rng }).rating));
    const mean = ws.reduce((a, b) => a + b, 0) / ws.length;
    assert.ok(Math.abs(mean - 0.5) < 0.06, `rating ${rating}: player's expected win ${mean.toFixed(3)}`);
  }
});
