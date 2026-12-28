import test from 'node:test';
import assert from 'node:assert/strict';
import { Director, activeBeat } from '../src/story.js';
import { commitClock, listObjects, flipBit, parseConflict, fingerprint } from '../src/objects.js';
import { TOUR } from '../src/tour.js';
import { fresh, sh } from './helpers.js';

function recorder(count = 4) {
  const calls = [];
  const d = new Director({
    count,
    runStep: async (i, { animate }) => { calls.push(animate ? `${i}!` : `${i}`); },
    reset: async () => { calls.push('reset'); },
  });
  return { d, calls };
}

test('activeBeat is the last beat that passed the reading line', () => {
  assert.equal(activeBeat([500, 900, 1300], 400), -1);
  assert.equal(activeBeat([100, 400, 900], 400), 1);
  assert.equal(activeBeat([-900, -500, -100], 400), 2);
});

test('the director runs each missing step once, animating only a single step forward', async () => {
  const { d, calls } = recorder();
  await d.goto(1);
  await d.goto(1);
  await d.goto(4);
  assert.deepEqual(calls, ['0!', '1', '2', '3!']);
});

test('going back or replaying starts over and runs the steps again', async () => {
  const { d, calls } = recorder();
  await d.goto(3);
  calls.length = 0;
  await d.goto(2);
  assert.deepEqual(calls, ['reset', '0', '1!']);
  calls.length = 0;
  await d.replay();
  assert.deepEqual(calls, ['reset', '0', '1!']);
});

test('the latest request wins, and a step is never cut in half', async () => {
  const { d, calls } = recorder();
  const first = d.goto(4);
  await null;
  await null;
  d.goto(1);
  await first;
  assert.equal(d.applied, 1);
  assert.equal(calls.filter((c) => c === 'reset').length, 1);
});

test('after the visitor takes over, scrolling runs nothing until they resume', async () => {
  const { d, calls } = recorder();
  await d.goto(2);
  d.takeOver();
  calls.length = 0;
  await d.goto(4);
  await d.goto(0);
  await d.replay();
  assert.deepEqual(calls, []);
  await d.goto(3);
  await d.resume();
  assert.deepEqual(calls, ['reset', '0', '1', '2!']);
  d.takeOver();
  await d.restart();
  assert.equal(d.free, false);
  assert.equal(d.applied, 0);
});

test('replaying the tour with the commit clock gives identical commits, however often it is read in between', async () => {
  const run = async (peek) => {
    const { shell, machine } = await fresh();
    machine.env = commitClock(1700000000);
    for (const step of TOUR) {
      for (const cmd of step.commands) {
        await sh(shell, cmd);
        if (peek) { await machine.run(['status'], '/demo'); await machine.run(['log', '--oneline'], '/demo'); }
      }
    }
    return (await machine.run(['log', '--oneline', '--all'], '/demo')).out;
  };
  assert.equal(await run(false), await run(true));
});

test('the tamper button is real: one flipped bit makes fsck fail, and flipping it back repairs it', async () => {
  const { shell, machine } = await fresh();
  await sh(shell, 'minigit init && echo hi > a.txt && minigit add a.txt && minigit commit -m one');
  const ids = listObjects(machine, '/demo');
  assert.equal(ids.length, 3);
  const before = fingerprint(machine);
  assert.equal(flipBit(machine, '/demo', ids[0]), true);
  assert.notEqual(fingerprint(machine), before);
  const bad = await sh(shell, 'minigit fsck');
  assert.match(bad.text, new RegExp(`corrupt object .* ${ids[0]}`));
  flipBit(machine, '/demo', ids[0]);
  assert.equal(fingerprint(machine), before);
  assert.match((await sh(shell, 'minigit fsck')).text, /0 errors/);
});

test('parseConflict reads both versions from the file the merge really wrote', async () => {
  const { shell, machine } = await fresh();
  for (const step of TOUR.slice(0, 6)) for (const cmd of step.commands) await sh(shell, cmd);
  assert.deepEqual(parseConflict(machine.readText('/demo/clash.txt')), { oursName: 'HEAD', ours: 'main wins\n', theirs: 'left wins\n', theirsName: 'left' });
  assert.equal(parseConflict('no markers\n'), null);
});
