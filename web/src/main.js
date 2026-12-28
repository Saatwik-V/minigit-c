import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/jetbrains-mono';
import '@fontsource-variable/fraunces';
import './style.css';
import { Machine, loadModule } from './minigit.js';
import { Shell } from './shell.js';
import { TOUR } from './tour.js';
import { parseLog, parseStatus, layoutGraph } from './repo.js';
import { graphHtml, esc } from './graph.js';
import { Probe, diffIds } from './probe.js';

const $ = (id) => document.getElementById(id);
const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let module;
let machine;
let shell;
const history = [];
let histPos = 0;
let queue = Promise.resolve();
let busy = false;
let prevIds = new Set();

// ── terminal ─────────────────────────────────────────────────────────────────────────────────────────────────────────
function decorate(line, stream) {
  const e = esc(line);
  if (/^(error|fatal):/.test(line) || (stream === 'err' && /^(sh|cat|ls|cd|rm|mv|cp|mkdir|touch|printf|git|vi|vim|nano|code|edit|exit|logout|help|[\w-]+): /.test(line) && !/^CONFLICT/.test(line))) {
    return `<span class="err">${e}</span>`;
  }
  if (/^CONFLICT/.test(line) || /^(&lt;{7}|={7}|&gt;{7})/.test(e) || stream === 'err') return `<span class="warn">${e}</span>`;
  if (/^(diff --git|index |--- |\+\+\+ )/.test(line)) return `<span class="meta">${e}</span>`;
  if (/^@@/.test(line)) return `<span class="hunk">${e}</span>`;
  if (/^\+/.test(line)) return `<span class="add">${e}</span>`;
  if (/^-/.test(line)) return `<span class="del">${e}</span>`;
  const refs = (s) => s.replace(/\(([^()]*)\)/, (_, inner) => '(' + inner.split(', ').map((r) =>
    r.startsWith('HEAD') ? `<span class="head">${r}</span>` : r.startsWith('tag: ') ? `<span class="tag">${r}</span>` : r).join(', ') + ')');
  const full = /^(commit )([0-9a-f]{64})(.*)$/.exec(e);
  if (full) return `${full[1]}<span class="hash">${full[2]}</span>${refs(full[3])}`;
  const short = /^([0-9a-f]{7})((?: [0-9a-f]{7})*)(.*)$/.exec(e);
  if (short && /\(|\s/.test(short[3] || ' ')) return `<span class="hash">${short[1]}</span>${short[2]}${refs(short[3])}`;
  const made = /^(\[[^\]]*?)([0-9a-f]{7})(\])(.*)$/.exec(e);
  if (made) return `${made[1]}<span class="hash">${made[2]}</span>${made[3]}${made[4]}`;
  return e;
}

function coalesce(chunks) {
  const out = [];
  for (const c of chunks) {
    const last = out[out.length - 1];
    if (last && last.stream === c.stream) last.text += c.text; else out.push({ stream: c.stream, text: c.text });
  }
  return out;
}

function printText(text, stream = 'out') {
  const body = text.endsWith('\n') ? text.slice(0, -1) : text;
  for (const line of body.split('\n')) {
    const div = document.createElement('div');
    div.className = 'line';
    div.innerHTML = decorate(line, stream);
    $('out').appendChild(div);
  }
}
function printSys(text) {
  const div = document.createElement('div');
  div.className = 'line sys';
  div.textContent = text;
  $('out').appendChild(div);
}
function promptText() {
  const name = shell.cwd === '/' ? '/' : shell.cwd.split('/').pop();
  return `${name} $`;
}
function scrollDown() { const b = $('term-body'); b.scrollTop = b.scrollHeight; }

async function execute(line) {
  const prompt = promptText();
  const cmdDiv = document.createElement('div');
  cmdDiv.className = 'line cmd';
  cmdDiv.innerHTML = `<span class="ps">${esc(prompt)}</span> ${esc(line)}`;
  $('out').appendChild(cmdDiv);
  if (!line.trim()) { scrollDown(); return; }
  let r;
  try { r = await shell.exec(line); } catch (e) { printText(`sh: ${e && e.message ? e.message : e}\n`, 'err'); scrollDown(); return; }
  if (r.reset) { await resetAll(); return; }
  if (r.clear) $('out').innerHTML = '';
  for (const c of coalesce(r.chunks)) printText(c.text, c.stream);
  $('ps').textContent = promptText();
  await refreshRepo();
  scrollDown();
}

/** Queue a line so commands never overlap, even if the person types while a tour step is running. */
function runLine(line) {
  queue = queue.then(async () => { busy = true; syncButtons(); try { await execute(line); } finally { busy = false; syncButtons(); } });
  return queue;
}

// ── repository view ──────────────────────────────────────────────────────────────────────────────────────────────────
function walk(dir, root, depth = 0) {
  const out = [];
  for (const e of machine.list(dir) || []) {
    if (e.name === '.minigit') continue;
    const path = dir + '/' + e.name;
    out.push({ path, rel: path.slice(root.length + 1), name: e.name, dir: e.dir, depth });
    if (e.dir && depth < 3) out.push(...walk(path, root, depth + 1));
  }
  return out;
}
function countObjects(root) {
  const base = root + '/.minigit/objects';
  let n = 0;
  for (const d of machine.list(base) || []) for (const f of (d.dir ? machine.list(base + '/' + d.name) : []) || []) if (!f.dir && !f.name.startsWith('tmp')) n++;
  return n;
}

async function refreshRepo() {
  const root = shell.repoRoot();
  const graphEl = $('graph');
  const filesEl = $('files');
  if (!root) {
    $('branch').hidden = true; $('merge-note').hidden = true; $('store').textContent = '';
    graphEl.innerHTML = '<p class="empty">No repository yet. Run <code>minigit init</code> and the history will draw itself here.</p>';
    const loose = walk(shell.cwd, shell.cwd).filter((f) => !f.dir);
    filesEl.innerHTML = loose.length ? loose.map((f) => `<li><span class="name">${esc(f.rel)}</span><span class="tagbadge untracked">untracked</span></li>`).join('') : '<li class="files-empty">No files yet.</li>';
    return;
  }
  const log = await machine.run(['log', '--oneline', '--parents', '--all'], root);
  const st = parseStatus((await machine.run(['status'], root)).out);
  const tracked = new Set(((await machine.run(['ls-files'], root)).out || '').split('\n').filter(Boolean));
  const commits = log.code === 0 ? parseLog(log.out) : [];
  const layout = layoutGraph(commits);
  const now = new Set(commits.map((c) => c.id));
  const fresh = new Set([...now].filter((id) => !prevIds.has(id)));
  prevIds = now;
  graphEl.innerHTML = commits.length ? graphHtml(layout, prevIds.size === fresh.size && fresh.size > 3 ? new Set() : fresh)
    : '<p class="empty">No commits yet. Stage a file and commit it; the history draws itself here.</p>';

  const b = $('branch');
  b.hidden = false;
  b.textContent = st.detached ? 'detached HEAD' : (st.branch || 'main');
  const note = $('merge-note');
  note.hidden = !st.merging;
  if (st.merging) note.textContent = 'A merge is in progress. Fix the marked file, run minigit add on it, then minigit commit.';

  const staged = new Map(st.staged.map((x) => [x.path, x.label]));
  const modified = new Set(st.unstaged.map((x) => x.path));
  const untracked = new Set(st.untracked.map((x) => x.path));
  const rows = walk(root, root).map((f) => {
    if (f.dir) return `<li style="padding-left:${f.depth * 14}px"><span class="name dir">${esc(f.name)}/</span></li>`;
    const badges = [];
    const text = st.merging && modified.has(f.rel) ? machine.readText(f.path) : null;
    if (text && text.includes('<<<<<<<')) badges.push('<span class="tagbadge conflict">conflict</span>');
    else {
      if (staged.has(f.rel)) badges.push(`<span class="tagbadge staged">staged</span>`);
      if (modified.has(f.rel)) badges.push('<span class="tagbadge modified">changed</span>');
      if (untracked.has(f.rel)) badges.push('<span class="tagbadge untracked">untracked</span>');
      if (!badges.length && tracked.has(f.rel)) badges.push('<span class="tagbadge untracked">saved</span>');
    }
    return `<li style="padding-left:${f.depth * 14}px"><span class="name">${esc(f.name)}</span><span>${badges.join(' ')}</span></li>`;
  });
  filesEl.innerHTML = rows.length ? rows.join('') : '<li class="files-empty">The folder is empty. Make a file with <code>echo "hi" &gt; a.txt</code>.</li>';
  const n = countObjects(root);
  $('store').textContent = n ? `${n} objects in .minigit` : '';
}

// ── tour ─────────────────────────────────────────────────────────────────────────────────────────────────────────────
let step = 0;
const done = new Set();

function renderTour() {
  const s = TOUR[step];
  $('tour-count').textContent = `Step ${step + 1} of ${TOUR.length}`;
  $('tour-title').textContent = s.title;
  $('tour-why').textContent = s.why;
  $('tour-cmds').textContent = s.commands.map((c) => '$ ' + c).join('\n');
  $('tour-bar').innerHTML = TOUR.map((_, i) => `<li class="${done.has(i) ? 'done' : i === step ? 'now' : ''}"></li>`).join('');
  syncButtons();
}
function syncButtons() {
  const run = $('tour-run');
  if (!run) return;
  const ready = !!shell && !busy;
  run.disabled = !ready;
  run.textContent = done.has(step) ? 'Run again' : 'Run these commands';
  run.classList.toggle('primary', !done.has(step));
  run.classList.toggle('quiet', done.has(step));
  $('tour-back').disabled = step === 0 || busy;
  const next = $('tour-next');
  next.disabled = step === TOUR.length - 1 || busy;
  next.classList.toggle('primary', done.has(step) && step < TOUR.length - 1);
  next.classList.toggle('quiet', !(done.has(step) && step < TOUR.length - 1));
  next.textContent = step === TOUR.length - 1 ? 'Last step' : 'Next step';
  $('btn-clear').disabled = !shell;
  $('btn-reset').disabled = !shell;
}

async function typeAndRun(cmd) {
  const input = $('cmd');
  if (!reduced) {
    input.value = '';
    const delay = Math.max(4, Math.min(16, 300 / cmd.length));
    for (const ch of cmd) { input.value += ch; await sleep(delay); }
    await sleep(120);
  }
  input.value = '';
  history.push(cmd); histPos = history.length;
  await runLine(cmd);
  if (!reduced) await sleep(140);
}
let touring = false;
async function runStep() {
  if (touring || busy) return;
  touring = true;
  $('tour-run').disabled = true;
  const at = step;
  for (const cmd of TOUR[at].commands) await typeAndRun(cmd);
  done.add(at);
  touring = false;
  renderTour();
  if (step === at && at < TOUR.length - 1) $('tour-next').focus();
}

// ── hero: the name minigit gives the text ───────────────────────────────────────────────────────────────────────────────
let probe;
let probeSeq = 0;
let shownId = null;
function drawHash(id, changed) {
  const rows = [];
  for (let r = 0; r < 4; r++) {
    let html = '';
    for (let i = r * 16; i < r * 16 + 16; i++) html += `<span class="nh-c${changed && changed[i] ? ' chg' : ''}">${id[i]}</span>`;
    rows.push(`<span class="nh-row">${html}</span>`);
  }
  $('hash').innerHTML = rows.join('');
  $('hash').setAttribute('aria-label', `SHA-256 name ${id}`);
}
async function nameText() {
  const text = $('probe').value;
  const seq = ++probeSeq;
  const bytes = new TextEncoder().encode(text).length;
  $('probe-size').textContent = `${bytes} byte${bytes === 1 ? '' : 's'}`;
  let id;
  try { id = await probe.name(text); }
  catch (e) { if (seq === probeSeq) $('hash-delta').textContent = 'minigit could not name that: ' + (e && e.message ? e.message : e); return; }
  if (seq !== probeSeq) return;
  const { changed, count } = diffIds(shownId, id);
  drawHash(id, shownId ? changed : null);
  $('hash-delta').innerHTML = !shownId ? 'Type anything. One character is enough.'
    : count === 0 ? 'Same text, same name.' : `<b>${count} of 64</b> characters changed.`;
  shownId = id;
}
function startProbe() {
  probe = new Probe(module);
  $('probe').disabled = false;
  nameText();
  $('probe').addEventListener('input', nameText);
}

// ── start / reset ────────────────────────────────────────────────────────────────────────────────────────────────────
function newMachine() {
  machine = new Machine(module);
  machine.mkdirp('/demo');
  shell = new Shell(machine);
}
async function resetAll() {
  newMachine();
  prevIds = new Set();
  $('out').innerHTML = '';
  history.length = 0; histPos = 0;
  step = 0; done.clear();
  $('ps').textContent = promptText();
  printSys('Started over with an empty folder.');
  await refreshRepo();
  renderTour();
}

async function boot() {
  renderTour();
  const input = $('cmd');
  try {
    module = await loadModule('./minigit.wasm');
  } catch (e) {
    printSys('Could not start minigit: ' + (e && e.message ? e.message : e));
    printSys('This page needs WebAssembly. A current Chrome, Edge, Firefox or Safari will work.');
    input.placeholder = 'minigit could not start';
    return;
  }
  newMachine();
  input.disabled = false;
  input.placeholder = 'type a command, or press Run above';
  $('ps').textContent = promptText();
  printSys('This is the real minigit, compiled from C to WebAssembly. Press "Run these commands" above, or type your own. "help" lists what works.');
  await runLine('minigit --version');
  syncButtons();
  startProbe();
}

// ── input handling ───────────────────────────────────────────────────────────────────────────────────────────────────
$('form').addEventListener('submit', (ev) => {
  ev.preventDefault();
  const input = $('cmd');
  const line = input.value;
  input.value = '';
  if (line.trim() && history[history.length - 1] !== line) history.push(line);
  histPos = history.length;
  runLine(line);
});
$('cmd').addEventListener('keydown', (ev) => {
  const input = ev.currentTarget;
  if (ev.key === 'ArrowUp') { ev.preventDefault(); if (histPos > 0) input.value = history[--histPos]; }
  else if (ev.key === 'ArrowDown') { ev.preventDefault(); histPos = Math.min(history.length, histPos + 1); input.value = history[histPos] ?? ''; }
  else if (ev.key === 'Tab' && !ev.shiftKey && shell) {
    ev.preventDefault();
    const r = shell.complete(input.value.slice(0, input.selectionStart));
    if (r.options.length) { printText(`${promptText()} ${input.value}\n${r.options.join('  ')}\n`); scrollDown(); }
    input.value = r.text + input.value.slice(input.selectionStart);
  } else if (ev.ctrlKey && ev.key.toLowerCase() === 'l') { ev.preventDefault(); $('out').innerHTML = ''; }
  else if (ev.ctrlKey && ev.key.toLowerCase() === 'c') { ev.preventDefault(); printText(`${promptText()} ${input.value}^C\n`); input.value = ''; scrollDown(); }
});
$('term-body').addEventListener('click', () => { if (!getSelection().toString() && !$('cmd').disabled) $('cmd').focus(); });
$('btn-clear').addEventListener('click', () => { $('out').innerHTML = ''; $('cmd').focus(); });
$('btn-reset').addEventListener('click', () => { runLine('reset'); });
$('tour-run').addEventListener('click', runStep);
$('tour-back').addEventListener('click', () => { if (step > 0) { step--; renderTour(); } });
$('tour-next').addEventListener('click', () => { if (step < TOUR.length - 1) { step++; renderTour(); } });

boot();
