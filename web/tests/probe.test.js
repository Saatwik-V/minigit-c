import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Probe, blobIdFrom, diffIds } from '../src/probe.js';
import { moduleP } from './helpers.js';

const mod = await moduleP;

test('blobIdFrom reads the id for a path out of ls-files -s', () => {
  const id = 'a'.repeat(64);
  assert.equal(blobIdFrom(`100644 ${id} notes.txt\n`, 'notes.txt'), id);
  assert.equal(blobIdFrom(`100644 ${id} other.txt\n`, 'notes.txt'), null);
  assert.equal(blobIdFrom('', 'notes.txt'), null);
});

test('diffIds marks the positions that differ and counts them', () => {
  assert.deepEqual(diffIds(null, 'abcd'), { changed: [false, false, false, false], count: 0 });
  assert.deepEqual(diffIds('abcd', 'abxd'), { changed: [false, false, true, false], count: 1 });
});

test('the hero names known texts exactly as the page promises', async () => {
  const p = new Probe(mod);
  assert.equal(await p.name('hello'), '8aec4e4876f854f688d0ebfc8f37598f38e5fd6903cccc850ca36591175aeb60');
  assert.equal(await p.name('hellp'), 'd100bac96988c588c6441f69848d58e8fbf45f68a580b3fb69d03f942f882803');
  assert.equal(await p.name(''), '473a0f4c3be8a93681a267e3b1e9a7dcda1185436fe141f7749120a303721813');
  assert.equal(await p.name('hello'), '8aec4e4876f854f688d0ebfc8f37598f38e5fd6903cccc850ca36591175aeb60', 'going back gives the old name back');
});

const haveGit = spawnSync('git', ['--version']).status === 0;
test('the hero agrees with real Git in SHA-256 mode on several texts', { skip: !haveGit && 'git is not installed' }, async () => {
  const dir = mkdtempSync(join(tmpdir(), 'probe-git-'));
  execFileSync('git', ['init', '-q', '--object-format=sha256', dir]);
  const p = new Probe(mod);
  for (const text of ['hello', 'Hello', 'a\nb\n', 'tab\there', 'naïve café 🙂', 'x'.repeat(5000)]) {
    const want = execFileSync('git', ['-C', dir, 'hash-object', '--stdin'], { input: text }).toString().trim();
    assert.equal(await p.name(text), want, JSON.stringify(text.slice(0, 20)));
  }
});
