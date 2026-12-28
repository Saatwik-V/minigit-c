// The in-browser file system is a JavaScript shim. This checks it behaves like a real one: the same commands run through
// Node's own disk-backed WASI host and through the shim must print identical text, including identical commit ids.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, appendFileSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Machine } from '../src/minigit.js';
import { moduleP, wasmPath } from './helpers.js';

const CLOCK = '1700000000';
const AUTHOR = 'You <you@example.com>';

const steps = [
  ['mg', 'init'],
  ['write', 'notes.txt', 'Hello, history\n'], ['mg', 'status'], ['mg', 'add', 'notes.txt'], ['mg', 'commit', '-m', 'First note'],
  ['mg', 'checkout', '-b', 'idea'], ['append', 'notes.txt', 'A second line\n'], ['mg', 'diff'], ['mg', 'add', 'notes.txt'], ['mg', 'commit', '-m', 'Extend the note'],
  ['mg', 'checkout', 'main'], ['write', 'todo.txt', 'buy milk\n'], ['mg', 'add', 'todo.txt'], ['mg', 'commit', '-m', 'Add a to-do list'],
  ['mg', 'merge', 'idea'], ['mg', 'log', '--oneline', '--parents', '--all'],
  ['mg', 'checkout', '-b', 'left'], ['write', 'clash.txt', 'left wins\n'], ['mg', 'add', 'clash.txt'], ['mg', 'commit', '-m', 'Left version'],
  ['mg', 'checkout', 'main'], ['write', 'clash.txt', 'main wins\n'], ['mg', 'add', 'clash.txt'], ['mg', 'commit', '-m', 'Main version'],
  ['mg', 'merge', 'left'], ['mg', 'status'], ['read', 'clash.txt'],
  ['write', 'clash.txt', 'both agree\n'], ['mg', 'add', 'clash.txt'], ['mg', 'commit', '-m', 'Resolve the clash'],
  ['mg', 'branch'], ['mg', 'tag', 'v1'], ['mg', 'tag'], ['mg', 'log'], ['mg', 'fsck'], ['mg', 'gc', '--dry-run'], ['mg', 'cat-file', '-p', 'HEAD'],
  ['mg', 'checkout', 'idea'], ['mg', 'ls-files'], ['mg', 'rev-parse', 'main~1'], ['mg', 'merge', '--abort'], ['mg', 'nonsense'],
];

function viaNodeWasi(dir, args) {
  const runner = new URL('./node-wasi-runner.mjs', import.meta.url).pathname;
  const r = spawnSync(process.execPath, ['--no-warnings', runner, wasmPath, dir, ...args],
    { encoding: 'utf8', env: { ...process.env, MINIGIT_AUTHOR: AUTHOR, MINIGIT_DATE: CLOCK } });
  return { code: r.status, out: r.stdout, err: r.stderr };
}

test('shim and a real disk give identical results for a full branch, merge and conflict session', async () => {
  const root = mkdtempSync(join(tmpdir(), 'mg-parity-'));
  const disk = join(root, 'fs');
  mkdirSync(join(disk, 'demo'), { recursive: true });
  const machine = new Machine(await moduleP);
  machine.mkdirp('/demo');
  let compared = 0;
  for (const [kind, a, b, c, d] of steps) {
    if (kind === 'write') { writeFileSync(join(disk, 'demo', a), b); machine.writeFile('/demo/' + a, b); continue; }
    if (kind === 'append') { appendFileSync(join(disk, 'demo', a), b); machine.writeFile('/demo/' + a, b, { append: true }); continue; }
    if (kind === 'read') { assert.equal(machine.readText('/demo/' + a), readFileSync(join(disk, 'demo', a), 'utf8')); continue; }
    const args = [a, b, c, d].filter((x) => x !== undefined);
    const real = viaNodeWasi(disk, args);
    const shim = await machine.run(args, '/demo', { MINIGIT_DATE: CLOCK });
    assert.deepEqual({ code: shim.code, out: shim.out, err: shim.err }, real, `minigit ${args.join(' ')}`);
    compared++;
  }
  assert.ok(compared >= 35, `compared ${compared} commands`);
});
