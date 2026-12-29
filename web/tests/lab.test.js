import test from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { moduleP } from './helpers.js';
import { saveNote, nameFor, diffChars, readSave, cloneMachine, gitBlobName, minigitBlobName, mg, DIR } from '../src/lab.js';

test('the same note always gets the same name, a different note a different one', async () => {
  const a = await nameFor(await moduleP, 'Buy oat milk');
  const b = await nameFor(await moduleP, 'Buy oat milk');
  assert.equal(a, b);
  assert.match(a, /^[0-9a-f]{64}$/);
  const c = await nameFor(await moduleP, 'Buy oat milkk');
  assert.notEqual(a, c);
});

test('changing one letter changes about three quarters of the 64 characters', async () => {
  const a = await nameFor(await moduleP, 'Buy oat milk');
  const c = await nameFor(await moduleP, 'Buy oat milkk');
  const n = diffChars(a, c).length;
  assert.ok(n > 40 && n <= 64, `differs in ${n}`);
});

test('readSave finds the commit, the folder and both files', async () => {
  const { m, id } = await saveNote(await moduleP, 'Buy oat milk');
  const objs = await readSave(m, id);
  assert.deepEqual(objs.map((o) => o.type), ['commit', 'tree', 'blob', 'blob']);
  assert.deepEqual(objs.filter((o) => o.type === 'blob').map((o) => o.name).sort(), ['list.txt', 'note.txt']);
});

test('a copy can be broken without touching the original, and fsck notices', async () => {
  const module = await moduleP;
  const { m, id } = await saveNote(module, 'Buy oat milk');
  assert.equal((await mg(m, 'fsck')).code, 0);
  const copy = cloneMachine(module, m);
  const path = `${DIR}/.minigit/objects/${id.slice(0, 2)}/${id.slice(2)}`;
  const bytes = new Uint8Array(copy.readFile(path));
  bytes[14] ^= 1;
  copy.writeFile(path, bytes);
  const bad = await mg(copy, 'fsck');
  assert.notEqual(bad.code, 0);
  assert.match(bad.out + bad.err, /corrupt object/);
  assert.equal((await mg(m, 'fsck')).code, 0, 'the original stays healthy');
});

test('minigit names a file the way Git does for SHA-256 repositories', async () => {
  const module = await moduleP;
  for (const t of ['one margherita', 'x', 'Buy oat milk\n', '']) {
    assert.equal(await minigitBlobName(module, t), await gitBlobName(t));
  }
});

test('the browser formula agrees with real git when git is installed', async (ctx) => {
  let git;
  try {
    const dir = mkdtempSync(join(tmpdir(), 'mg-sha256-'));
    execFileSync('git', ['init', '-q', '--object-format=sha256', dir]);
    git = (t) => execFileSync('git', ['-C', dir, 'hash-object', '--stdin'], { input: t }).toString().trim();
    git('');
  } catch { return ctx.skip('git with sha256 support not available'); }
  for (const t of ['one margherita', 'Buy oat milk\n']) assert.equal(await gitBlobName(t), git(t));
});

test('a same-line edit on both branches conflicts, different lines merge cleanly', async () => {
  const module = await moduleP;
  const run = async (mainEdit) => {
    const { m } = await saveNote(module, 'n');
    m.writeFile(`${DIR}/list.txt`, 'milk\neggs\nbread\njam\n');
    await mg(m, 'add', '.'); await mg(m, 'commit', '-m', 'list');
    await mg(m, 'checkout', '-b', 'idea');
    m.writeFile(`${DIR}/list.txt`, 'milk\neggs (a dozen)\nbread\njam\n');
    await mg(m, 'add', '.'); await mg(m, 'commit', '-m', 'dozen');
    await mg(m, 'checkout', 'main');
    m.writeFile(`${DIR}/list.txt`, mainEdit);
    await mg(m, 'add', '.'); await mg(m, 'commit', '-m', 'main');
    return mg(m, 'merge', 'idea');
  };
  const clash = await run('milk\neggs (free range)\nbread\njam\n');
  assert.match(clash.out + clash.err, /CONFLICT/);
  const clean = await run('milk\neggs\nbread\njam (berry)\n');
  assert.equal(clean.code, 0);
});
