import test from 'node:test';
import assert from 'node:assert/strict';
import { rollPlan, springSteps } from '../src/motion.js';

test('rollPlan only ever uses the old and the new real characters', () => {
  const plan = rollPlan('abcd', 'abzq');
  assert.deepEqual(plan.map((p) => p.changed), [false, false, true, true]);
  assert.deepEqual(plan.map((p) => p.from + p.to), ['aa', 'bb', 'cz', 'dq']);
  assert.ok(plan[3].delay > plan[2].delay, 'left to right');
  assert.deepEqual(rollPlan(null, 'ab').map((p) => p.changed), [false, false], 'nothing rolls the first time');
});

test('springSteps starts at 0, overshoots a little and settles exactly on 1', () => {
  const s = springSteps();
  assert.equal(s[0], 0);
  assert.equal(s.at(-1), 1);
  assert.ok(Math.max(...s) > 1 && Math.max(...s) < 1.25);
  assert.ok(s.length < 121, 'settles within two seconds');
});
