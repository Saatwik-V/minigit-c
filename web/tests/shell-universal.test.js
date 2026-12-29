import test from 'node:test';
import assert from 'node:assert/strict';
import { fresh, sh } from './helpers.js';

test('pipes: the output of one command feeds the next', async () => {
  const { shell } = await fresh();
  await sh(shell, 'printf "b\\na\\nc\\na\\n" > letters.txt');
  assert.equal((await sh(shell, 'cat letters.txt | sort | uniq')).text, 'a\nb\nc\n');
  assert.equal((await sh(shell, 'cat letters.txt | sort -r | head -n 2')).text, 'c\nb\n');
  assert.equal((await sh(shell, 'cat letters.txt | wc -l')).text.trim(), '4');
  assert.equal((await sh(shell, 'grep -c a letters.txt')).text.trim(), '2');
});

test('minigit output can be piped like Git output', async () => {
  const { shell } = await fresh();
  await sh(shell, 'minigit init');
  await sh(shell, 'echo one > a.txt && minigit add a.txt && minigit commit -m "first"');
  await sh(shell, 'echo two >> a.txt && minigit add a.txt && minigit commit -m "second"');
  const log = await sh(shell, 'minigit log --oneline | wc -l');
  assert.equal(log.text.trim(), '2');
  assert.match((await sh(shell, 'minigit log --oneline | grep second')).text, /second/);
  assert.match((await sh(shell, 'minigit log --oneline | head -n 1')).text, /second/);
});

test('git runs minigit and says so', async () => {
  const { shell } = await fresh();
  const r = await sh(shell, 'git init');
  assert.equal(r.code, 0);
  assert.match(r.text, /minigit, not Git/);
  assert.match((await sh(shell, 'git status')).text, /branch|nothing|clean/i);
});

test('|| , && , ; and $? behave like a shell', async () => {
  const { shell } = await fresh();
  assert.equal((await sh(shell, 'false || echo recovered')).text, 'recovered\n');
  assert.equal((await sh(shell, 'true || echo skipped')).text, '');
  assert.equal((await sh(shell, 'ls nope; echo $?')).text.trim().split('\n').pop(), '1');
  assert.equal((await sh(shell, 'false && echo no ; echo yes')).text, 'yes\n');
});

test('variables: NAME=value, export, $NAME, ${NAME}, and single quotes keep the dollar', async () => {
  const { shell } = await fresh();
  await sh(shell, 'MSG=hello');
  assert.equal((await sh(shell, 'echo $MSG world')).text, 'hello world\n');
  assert.equal((await sh(shell, 'echo "${MSG}!"')).text, 'hello!\n');
  assert.equal((await sh(shell, "echo '$MSG'")).text, '$MSG\n');
  await sh(shell, 'export NOTE=milk');
  await sh(shell, 'echo "$NOTE" > $MSG.txt');
  assert.equal((await sh(shell, 'cat hello.txt')).text, 'milk\n');
});

test('grep, find, tree, ls -l and cat -n work on files', async () => {
  const { shell } = await fresh();
  await sh(shell, 'mkdir -p src/lib && printf "alpha\\nBeta\\ngamma\\n" > src/a.txt && echo beta > src/lib/b.txt');
  assert.equal((await sh(shell, 'grep -i beta src/a.txt')).text, 'Beta\n');
  assert.equal((await sh(shell, 'grep -n gamma src/a.txt')).text, '3:gamma\n');
  assert.match((await sh(shell, 'grep -r beta src')).text, /src\/lib\/b\.txt:beta/);
  assert.equal((await sh(shell, 'grep nomatch src/a.txt')).code, 1);
  assert.match((await sh(shell, 'find . -name "*.txt"')).text, /\.\/src\/lib\/b\.txt/);
  assert.match((await sh(shell, 'tree')).text, /└── |├── /);
  assert.match((await sh(shell, 'ls -l src')).text, /-rw-r--r--\s+\d+\s+a\.txt/);
  assert.match((await sh(shell, 'cat -n src/a.txt')).text, /\s+1\s+alpha/);
});

test('history lists what was typed and a redirect to /dev/null discards output', async () => {
  const { shell } = await fresh();
  shell.historyList = () => ['echo one', 'echo two', 'history'];
  assert.equal((await sh(shell, 'history')).text, '   1  echo one\n   2  echo two\n   3  history\n');
  assert.equal((await sh(shell, 'echo hidden > /dev/null')).text, '');
});

test('errors still read like a shell, and unknown commands are named', async () => {
  const { shell } = await fresh();
  assert.match((await sh(shell, 'cat nope.txt | wc -l')).text, /No such file/);
  assert.match((await sh(shell, 'frobnicate --now')).text, /frobnicate: command not found/);
  assert.match((await sh(shell, 'echo hi |')).text, /syntax error/);
});

test('redirects: < , 2> , 2>&1 and /dev/null', async () => {
  const { shell } = await fresh();
  await sh(shell, 'echo hello > in.txt');
  assert.equal((await sh(shell, 'cat < in.txt')).text, 'hello\n');
  assert.equal((await sh(shell, 'cat nope 2>/dev/null; echo done')).text, 'done\n');
  await sh(shell, 'cat nope 2> err.txt');
  assert.match((await sh(shell, 'cat err.txt')).text, /No such file/);
  assert.match((await sh(shell, 'cat nope 2>&1 | wc -l')).text, /1/);
  assert.match((await sh(shell, 'cat < missing.txt')).text, /No such file/);
});

test('command substitution with $(...) and backticks', async () => {
  const { shell } = await fresh();
  assert.equal((await sh(shell, 'echo here: $(pwd)')).text, 'here: /demo\n');
  assert.equal((await sh(shell, 'echo `echo inner`')).text, 'inner\n');
  await sh(shell, 'minigit init');
  await sh(shell, 'echo a > a.txt && minigit add a.txt && minigit commit -m one');
  assert.match((await sh(shell, 'echo "head is $(minigit rev-parse HEAD)"')).text, /head is [0-9a-f]{7,}/);
  assert.match((await sh(shell, 'echo "$(unknowncmd)"')).text, /not found/);
});

test('syntax errors are explained and never run half a command', async () => {
  const { shell } = await fresh();
  for (const bad of ['echo "open', "echo 'open", 'echo >', '| wc', '&& ls', 'ls ||']) {
    const r = await sh(shell, bad);
    assert.match(r.text, /sh: /, bad);
    assert.ok(r.code !== 0, bad);
  }
  assert.equal((await sh(shell, '> blank.txt')).code, 0);
  assert.match((await sh(shell, 'ls')).text, /blank\.txt/);
});

test('VAR=value prefix applies to one command only; tee, diff and xargs work', async () => {
  const { shell } = await fresh();
  assert.equal((await sh(shell, 'GREETING=hi echo $GREETING')).code, 0);
  assert.equal((await sh(shell, 'echo "[$GREETING]"')).text, '[]\n');
  await sh(shell, 'echo one | tee t.txt');
  assert.equal((await sh(shell, 'cat t.txt')).text, 'one\n');
  await sh(shell, 'printf "a\\nb\\n" > x.txt; printf "a\\nc\\n" > y.txt');
  const d = await sh(shell, 'diff x.txt y.txt');
  assert.equal(d.code, 1);
  assert.equal(d.text, '< b\n> c\n');
  assert.equal((await sh(shell, 'diff x.txt x.txt')).code, 0);
  assert.equal((await sh(shell, 'echo x.txt | xargs cat')).text, 'a\nb\n');
});
