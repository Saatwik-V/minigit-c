import test from 'node:test';
import assert from 'node:assert/strict';
import { TOUR } from '../src/tour.js';
import { parseLog, parseStatus } from '../src/repo.js';
import { fresh, sh } from './helpers.js';

test('every tour step runs, in order, against the real program', async () => {
  const { shell, machine } = await fresh();
  const seen = {};
  for (const step of TOUR) {
    for (const cmd of step.commands) seen[cmd] = await sh(shell, cmd);
  }
  assert.match(seen['minigit init'].text, /Initialized empty minigit repository/);
  assert.match(seen['minigit commit -m "First note"'].text, /root-commit/);
  assert.match(seen['minigit merge idea'].text, /three-way/);
  assert.match(seen['minigit merge left'].text, /CONFLICT \(content\): Merge conflict in clash.txt/);
  assert.match(seen['cat clash.txt'].text, /<<<<<<< HEAD\nmain wins\n=======\nleft wins\n>>>>>>> left/);
  assert.match(seen['minigit fsck'].text, /checked \d+ objects: 0 errors, 0 dangling/);

  const log = await machine.run(['log', '--oneline', '--parents', '--all'], '/demo');
  const commits = parseLog(log.out);
  assert.equal(commits.length, 7);
  assert.equal(commits.filter((c) => c.parents.length === 2).length, 2, 'two merge commits');
  const head = commits.find((c) => c.head);
  assert.equal(head.message, 'Resolve the clash');
  const status = parseStatus((await machine.run(['status'], '/demo')).out);
  assert.equal(status.clean, true);
  assert.equal(status.merging, false);
});
