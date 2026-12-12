import test from 'node:test';
import assert from 'node:assert/strict';
import { runMatch } from '../sim/match.js';
import { skillParams, PERSONALITIES } from '../src/skill.js';
import { makeBot } from '../src/registry.js';

test('heuristic bot beats random by a wide margin', () => {
  const r = runMatch({ specs: [{ type: 'heuristic' }, { type: 'random' }], pairs: 300 });
  assert.ok(r.wins[0] / r.games > 0.85, `won ${r.wins[0]}/${r.games}`);
});

test('skill is monotone at the ends: 80 beats 0', () => {
  const r = runMatch({ specs: [{ type: 'skill', skill: 80 }, { type: 'skill', skill: 0 }], pairs: 300 });
  assert.ok(r.wins[0] / r.games > 0.8);
});

test('skill params', () => {
  assert.equal(skillParams(80).temperature, 0);
  assert.equal(skillParams(100).searchShare, 1);
  assert.equal(skillParams(80).searchShare, 0);
  assert.ok(skillParams(10).randomPick > skillParams(60).randomPick);
});

test('every personality builds and plays', () => {
  for (const p of Object.keys(PERSONALITIES)) {
    const r = runMatch({ specs: [{ type: 'skill', skill: 60, personality: p }, { type: 'random' }], pairs: 20 });
    assert.equal(r.games, 40);
    assert.ok(makeBot({ type: 'skill', skill: 30, personality: p }).name.includes(p));
  }
});
