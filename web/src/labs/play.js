// play.js - section 5: a real terminal for the real program, with the history drawn beside it.
import { makeMachine, mg } from '../lab.js';
import { Shell } from '../shell.js';
import { Terminal } from '../terminal.js';
import { parseLog, layoutGraph } from '../repo.js';
import { graphHtml } from '../graph.js';

const $ = (id) => document.getElementById(id);

const CHIPS = [
  ['minigit init', 'minigit init'],
  ['write a file', 'echo "hello" > notes.txt'],
  ['stage it', 'minigit add notes.txt'],
  ['commit', 'minigit commit -m "First note"'],
  ['status', 'minigit status'],
  ['log', 'minigit log --oneline --all'],
  ['new branch', 'minigit checkout -b idea'],
  ['pipe the log', 'minigit log --oneline | head -n 3'],
  ['check', 'minigit fsck'],
  ['history', 'history'],
  ['help', 'help'],
];

export function initPlay(app) {
  let machine;
  let shell;
  const terminal = new Terminal({ getShell: () => shell, onUserLine: userLine });

  function fresh() {
    machine = makeMachine(app.module, 'ticking');
    shell = new Shell(machine);
    shell.historyList = () => terminal.history;
    terminal.clear();
    terminal.history.length = 0;
    terminal.histPos = 0;
    $('ps').textContent = terminal.prompt();
    $('play-graph').innerHTML = '<p class="empty">Run <code>minigit init</code>, then commit something. The history draws itself here.</p>';
  }

  async function drawGraph() {
    const root = shell.repoRoot();
    if (!root) return;
    const r = await machine.run(['log', '--oneline', '--parents', '--all'], root);
    const commits = parseLog(r.out || '');
    if (commits.length) $('play-graph').innerHTML = graphHtml(layoutGraph(commits));
  }

  async function userLine(line) {
    if (line.trim() === 'reset') { fresh(); terminal.note('Started over with an empty folder.'); return; }
    await terminal.run(line);
    await drawGraph();
  }

  $('chips').innerHTML = CHIPS.map(([label, line]) => `<button type="button" data-run="${line.replace(/"/g, '&quot;')}">${label}</button>`).join('');
  $('chips').addEventListener('click', (e) => { const b = e.target.closest('button[data-run]'); if (!b) return; terminal.remember(b.dataset.run); userLine(b.dataset.run); });
  $('btn-clear').addEventListener('click', () => terminal.clear());
  $('btn-reset').addEventListener('click', () => { fresh(); terminal.note('Started over with an empty folder.'); });

  return {
    ready() {
      fresh();
      $('cmd').disabled = false;
      $('cmd').placeholder = 'type a command, or use a button above';
      terminal.note('An empty folder. Try the buttons above, or type your own commands. Type help to see what works.');
    },
    focus() { if (!$('cmd').disabled) $('cmd').focus({ preventScroll: true }); },
    machine: () => machine,
    mg: (...a) => mg(machine, ...a),
  };
}
