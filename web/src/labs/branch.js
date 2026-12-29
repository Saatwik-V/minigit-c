// branch.js - section 3: two branches, a merge, and (if you choose) a conflict. Every button runs real minigit commands.
import { makeMachine, mg, shown, DIR, LIST_FILE } from '../lab.js';
import { parseLog, parseStatus, layoutGraph } from '../repo.js';
import { graphHtml, esc } from '../graph.js';
import { parseConflict } from '../objects.js';

const $ = (id) => document.getElementById(id);
const START = 'milk\neggs\nbread\njam\n';
const FILE = `${DIR}/${LIST_FILE}`;

export function initBranch(app) {
  let m;
  let stage = 0; // 0 start, 1 branch made, 2 idea worked, 3 main worked, 4 conflict open, 5 finished
  let ran = [];
  let branchName = 'main';
  let merged = null; // 'clean' | 'conflict'
  let busy = false;

  const cmd = async (...args) => {
    const r = await mg(m, ...args);
    ran.push({ cmd: shown(args), out: (r.out + r.err).trimEnd() });
    return r;
  };
  const write = (text) => m.writeFile(FILE, text);
  const commit = async (message) => { await cmd('add', LIST_FILE); return cmd('commit', '-m', message); };

  async function reset() {
    m = makeMachine(app.module, 'ticking');
    stage = 0; ran = []; merged = null; branchName = 'main';
    write(START);
    await cmd('init');
    await cmd('add', LIST_FILE);
    await cmd('commit', '-m', 'Start the list');
    ran = ran.slice(0); // keep the three setup commands visible: they are real too
    await draw();
  }

  const ACTIONS = {
    async branch() { await cmd('checkout', '-b', 'idea'); stage = 1; },
    async idea() { write('milk\neggs (a dozen)\nbread\njam\n'); await commit('Buy a dozen eggs'); stage = 2; },
    async mainJam() { await cmd('checkout', 'main'); write('milk\neggs\nbread\nstrawberry jam\n'); await commit('Choose strawberry jam'); stage = 3; },
    async mainEggs() { await cmd('checkout', 'main'); write('milk\neggs (free range)\nbread\njam\n'); await commit('Choose free range eggs'); stage = 3; },
    async merge() {
      const r = await cmd('merge', 'idea');
      if (r.code === 0) { merged = 'clean'; stage = 5; } else { merged = 'conflict'; stage = 4; }
    },
    async keepMain() { await settle((c) => c.ours); },
    async keepIdea() { await settle((c) => c.theirs); },
    async keepBoth() { await settle((c) => c.ours + c.theirs); },
  };

  async function settle(pick) {
    const text = m.readText(FILE);
    const c = parseConflict(text);
    if (!c) return;
    const block = /^<{7} .*\n[\s\S]*?^>{7} .*\n?/m;
    write(text.replace(block, pick(c)));
    await commit('Settle the list');
    stage = 5;
  }

  const STEPS = [
    { title: 'Make a branch', text: 'A branch is a movable label. Work on it does not touch main.', at: 0, buttons: [['Make the branch “idea”', 'branch']] },
    { title: 'Work on the branch', text: 'Change the eggs line while on “idea”.', at: 1, buttons: [['Change the eggs', 'idea']] },
    { title: 'Meanwhile, change main', text: 'Someone else edits the same list. Pick what they change.', at: 2, buttons: [['The jam line', 'mainJam'], ['The eggs line', 'mainEggs']] },
    { title: 'Merge the branch', text: 'minigit compares both sides with the version they started from.', at: 3, buttons: [['Merge “idea” into main', 'merge']] },
    { title: 'Settle it', text: '', at: 4, buttons: [] },
  ];

  function stepsHtml() {
    return STEPS.map((s, i) => {
      let cls = 'step';
      let text = s.text;
      let btns = '';
      if (i === 4) {
        if (stage === 4) { cls += ' now'; text = 'Both sides changed the same line, so minigit stopped and marked both versions in the file. Choose what the line should say.'; }
        else if (stage === 5) { cls += ' done'; text = merged === 'clean' ? 'Nothing to settle: the two sides changed different lines, so minigit joined them itself.' : 'Settled and committed. The merge commit has two parents.'; }
      } else if (stage === i) { cls += ' now'; btns = s.buttons.map(([label, key], k) => `<button type="button" class="btn ${k === 0 ? 'primary' : 'ghost'}" data-do="${key}">${esc(label)}</button>`).join(''); }
      else if (stage > i) cls += ' done';
      return `<div class="${cls}"><span class="n">${stage > i || (i === 4 && stage === 5) ? '✓' : i + 1}</span><div><b>${s.title}</b><span class="d">${text}</span></div><div class="btns">${btns}</div></div>`;
    }).join('');
  }

  async function draw() {
    const log = await mg(m, 'log', '--oneline', '--parents', '--all');
    const status = await mg(m, 'status');
    branchName = parseStatus(status.out).branch || branchName;
    const commits = parseLog(log.out);
    $('branch-graph').innerHTML = commits.length ? graphHtml(layoutGraph(commits)) : '';
    $('steps').innerHTML = stepsHtml();
    $('branch-on').textContent = `on ${branchName}`;
    const text = m.readText(FILE) || '';
    $('branch-file').innerHTML = esc(text).replace(/^(&lt;{7}.*)$/gm, '<span class="warn">$1</span>').replace(/^(={7})$/gm, '<span class="warn">$1</span>').replace(/^(&gt;{7}.*)$/gm, '<span class="warn">$1</span>');
    const box = $('resolve');
    const c = stage === 4 ? parseConflict(text) : null;
    box.hidden = !c;
    if (c) {
      box.innerHTML = `<div class="sides"><div class="side"><b>On main</b><code>${esc(c.ours.trimEnd())}</code></div><div class="side"><b>On idea</b><code>${esc(c.theirs.trimEnd())}</code></div></div>
        <div class="btns row wrap" style="margin:0"><button type="button" class="btn primary" data-do="keepMain">Keep main's line</button><button type="button" class="btn ghost" data-do="keepIdea">Keep idea's line</button><button type="button" class="btn ghost" data-do="keepBoth">Keep both</button></div>`;
    }
    $('branch-log').innerHTML = ran.map((r) => `<span class="c">$ ${esc(r.cmd)}</span>${r.out ? '\n' + esc(r.out) : ''}`).join('\n');
    $('branch-log').scrollTop = 1e6;
  }

  async function act(key) {
    if (busy || !ACTIONS[key]) return;
    busy = true;
    try { await ACTIONS[key](); await draw(); } finally { busy = false; }
  }
  const onClick = (e) => { const b = e.target.closest('[data-do]'); if (b) act(b.dataset.do); };
  $('steps').addEventListener('click', onClick);
  $('resolve').addEventListener('click', onClick);
  $('branch-reset').addEventListener('click', () => { if (!busy) reset(); });

  let started = false;
  return { async enter() { if (!started) { started = true; await reset(); } } };
}
