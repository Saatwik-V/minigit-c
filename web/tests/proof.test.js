// The numbers on the page are claims. These check them against the recorded output in docs/results/.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { compilerBlock, linesWith } from '../src/proof.js';

const read = (p) => readFileSync(new URL(p, import.meta.url), 'utf8');
const html = read('../index.html');
const run = read('../../docs/results/test-run.txt');
const mutants = read('../../docs/results/mutation-check.txt');
const show = (n) => n.toLocaleString('en-US');

test('the evidence shipped with the page is the evidence in docs/results', () => {
  assert.equal(read('../src/evidence/test-run.txt'), run);
  assert.equal(read('../src/evidence/mutation-check.txt'), mutants);
});

test('every number on the page matches the recorded run', () => {
  const block = compilerBlock(run, 'make CC=gcc test');
  const sum = (re) => [...block.matchAll(re)].reduce((n, m) => n + Number(m[1]), 0);
  const unit = sum(/^test_\w+\s+(\d+) checks, 0 failed/gm);
  const integration = sum(/^it_\w+\.sh: (\d+) checks, 0 failed/gm);
  const python = sum(/^py_\w+\.py: (\d+) checks, 0 failed/gm);
  const git = Number(/py_vs_git\.py: (\d+) checks, 0 failed/.exec(block)[1]);
  assert.ok(html.includes(`>${show(unit + integration + python)}<`));
  assert.ok(html.includes(`${show(unit)} unit, ${show(integration)} integration, ${show(python)} Python`));
  assert.ok(html.includes(`in ${show(git)} comparisons`));
  const killed = Number(/killed: (\d+)/.exec(mutants)[1]);
  assert.ok(!/SURVIVED/.test(mutants));
  assert.ok(html.includes(`>${killed} of ${killed}<`));
});

test('"about 5,000 lines of C" is still true', () => {
  const dir = new URL('../../src/', import.meta.url);
  const lines = readdirSync(dir).filter((f) => /\.[ch]$/.test(f)).reduce((n, f) => n + readFileSync(new URL(f, dir), 'utf8').split('\n').length - 1, 0);
  assert.ok(lines > 4500 && lines < 5500, `src/ has ${lines} lines`);
});

test('the evidence excerpts are not empty', () => {
  assert.match(compilerBlock(run, 'make CC=gcc test'), /test_fuzz[\s\S]*exit status of make: 0/);
  assert.match(linesWith(run, /py_vs_git/), /1295 checks, 0 failed/);
});
