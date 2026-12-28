import test from 'node:test';
import assert from 'node:assert/strict';
import { parseLog, parseStatus, layoutGraph } from '../src/repo.js';
import { tokenize, resolvePath } from '../src/shell.js';
import { fresh, sh } from './helpers.js';

test('tokenize handles quotes, escapes and operators', () => {
  const t = tokenize(`echo "a b" 'c d' e\\ f >> out.txt && ls`);
  assert.deepEqual(t.map((x) => x.v), ['echo', 'a b', 'c d', 'e f', '>>', 'out.txt', '&&', 'ls']);
  assert.throws(() => tokenize('echo "oops'), /unterminated/);
});

test('resolvePath normalises ., .. and ~', () => {
  assert.equal(resolvePath('/demo', 'a/../b/./c'), '/demo/b/c');
  assert.equal(resolvePath('/demo/x', '..'), '/demo');
  assert.equal(resolvePath('/demo/x', '~/y'), '/demo/y');
  assert.equal(resolvePath('/demo', '/'), '/');
  assert.equal(resolvePath('/demo', '../../..'), '/');
});

test('parseLog reads ids, parents, refs and messages', () => {
  const text = [
    '3fd1bc5 81f1e92 b51ee5d (HEAD -> main, tag: v1) Merge branch \'feature\'',
    'b51ee5d d7acd7b (feature) add b and extend a',
    '81f1e92 d7acd7b main adds c',
    'd7acd7b first note',
    '',
  ].join('\n');
  const c = parseLog(text);
  assert.equal(c.length, 4);
  assert.deepEqual(c[0].parents, ['81f1e92', 'b51ee5d']);
  assert.equal(c[0].head, true);
  assert.deepEqual(c[0].branches, ['main']);
  assert.deepEqual(c[0].tags, ['v1']);
  assert.equal(c[0].message, "Merge branch 'feature'");
  assert.deepEqual(c[1].branches, ['feature']);
  assert.deepEqual(c[3].parents, []);
  assert.equal(c[3].message, 'first note');
});

test('parseLog does not mistake a hex-looking message word for a parent', () => {
  const c = parseLog('aaaaaaa bbbbbbb cafe123 fix the thing\nbbbbbbb first');
  assert.deepEqual(c[0].parents, ['bbbbbbb']);
  assert.equal(c[0].message, 'cafe123 fix the thing');
});

test('parseStatus reads sections and the merge note', () => {
  const s = parseStatus([
    'On branch main', '', 'You are in the middle of a merge (1 unresolved conflict: fix the files, then \'minigit add\' them).', '',
    'Changes staged for commit:', '        new file:  n.txt', '',
    'Changes not staged for commit:', '        modified:  a.txt', '',
    'Untracked files:', '        z.txt', '',
  ].join('\n'));
  assert.equal(s.branch, 'main');
  assert.equal(s.merging, true);
  assert.deepEqual(s.staged, [{ label: 'new file', path: 'n.txt' }]);
  assert.deepEqual(s.unstaged, [{ label: 'modified', path: 'a.txt' }]);
  assert.deepEqual(s.untracked, [{ label: 'untracked', path: 'z.txt' }]);
});

test('layoutGraph puts a branch and a merge in separate lanes and keeps every edge', () => {
  const commits = parseLog([
    '3fd1bc5 81f1e92 b51ee5d (HEAD -> main) Merge', 'b51ee5d d7acd7b (feature) feat', '81f1e92 d7acd7b main side', 'd7acd7b root',
  ].join('\n'));
  const g = layoutGraph(commits);
  assert.equal(g.nodes.length, 4);
  assert.equal(g.edges.length, 4);
  const lane = Object.fromEntries(g.nodes.map((n) => [n.id, n.lane]));
  assert.equal(lane['3fd1bc5'], lane['81f1e92']);
  assert.notEqual(lane['b51ee5d'], lane['3fd1bc5']);
  assert.equal(lane['d7acd7b'], lane['3fd1bc5']);
  assert.ok(g.lanes >= 2);
});

test('layoutGraph copes with no commits and a single commit', () => {
  assert.equal(layoutGraph([]).nodes.length, 0);
  assert.equal(layoutGraph(parseLog('abcdef0 only')).edges.length, 0);
});

test('shell: files, redirects, quoting, cd and errors', async () => {
  const { shell, machine } = await fresh();
  assert.equal((await sh(shell, 'echo "hello world" > a.txt')).text, '');
  assert.equal(machine.readText('/demo/a.txt'), 'hello world\n');
  await sh(shell, 'echo more >> a.txt');
  assert.equal((await sh(shell, 'cat a.txt')).text, 'hello world\nmore\n');
  await sh(shell, 'mkdir -p sub/deep && cd sub/deep && pwd');
  assert.equal(shell.cwd, '/demo/sub/deep');
  await sh(shell, 'cd ~');
  assert.equal(shell.cwd, '/demo');
  assert.match((await sh(shell, 'cat nope.txt')).text, /No such file/);
  assert.match((await sh(shell, 'frob')).text, /command not found/);
  assert.match((await sh(shell, 'git status')).text, /only has minigit/);
  assert.match((await sh(shell, 'ls | wc')).text, /pipes are not supported/);
  assert.equal((await sh(shell, 'false_cmd && echo no')).text.includes('no\n'), false);
  assert.equal((await sh(shell, 'echo one; echo two')).text, 'one\ntwo\n');
  assert.equal((await sh(shell, 'printf "a\\nb\\n"')).text, 'a\nb\n');
});

test('shell: ls, globbing, mv, cp, rm and refusing to delete the demo folder', async () => {
  const { shell, machine } = await fresh();
  await sh(shell, 'echo 1 > a.txt && echo 2 > b.txt && mkdir d && echo 3 > c.md');
  assert.equal((await sh(shell, 'ls')).text, 'd/  a.txt  b.txt  c.md\n');
  assert.equal((await sh(shell, 'echo *.txt')).text, 'a.txt b.txt\n');
  await sh(shell, 'mv a.txt d && cp b.txt d/b2.txt && cp -r d e');
  assert.equal(machine.readText('/demo/d/a.txt'), '1\n');
  assert.equal(machine.readText('/demo/e/b2.txt'), '2\n');
  assert.match((await sh(shell, 'rm d')).text, /use rm -r/);
  await sh(shell, 'rm -r d e');
  assert.equal(machine.exists('/demo/d'), false);
  assert.match((await sh(shell, 'rm -rf ~')).text, /refusing/);
  assert.equal(machine.isDir('/demo'), true);
});

test('shell: tab completion for commands, minigit subcommands and files', async () => {
  const { shell } = await fresh();
  await sh(shell, 'echo x > notes.txt');
  assert.equal(shell.complete('min').text, 'minigit ');
  assert.equal(shell.complete('minigit chec').text, 'minigit checkout ');
  assert.equal(shell.complete('cat no').text, 'cat notes.txt ');
  assert.ok(shell.complete('minigit c').options.length > 1);
});
