import test from 'node:test';
import assert from 'node:assert/strict';
import { Machine } from '../src/minigit.js';
import { moduleP } from './helpers.js';

const mod = await moduleP;

test('init, add, commit and log run the real program', async () => {
  const m = new Machine(mod);
  m.mkdirp('/demo');
  m.writeFile('/demo/a.txt', 'hello\n');
  assert.equal((await m.run(['init'], '/demo')).code, 0);
  assert.equal((await m.run(['add', 'a.txt'], '/demo')).code, 0);
  const c = await m.run(['commit', '-m', 'first'], '/demo');
  assert.equal(c.code, 0);
  assert.match(c.out, /root-commit/);
  const l = await m.run(['log', '--oneline'], '/demo');
  assert.match(l.out, /first/);
});
