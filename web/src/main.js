// main.js - wires the page together: one in-memory machine, the story that drives it, and the terminal for your own lines.
import '@fontsource-variable/bricolage-grotesque';
import '@fontsource-variable/jetbrains-mono';
import './style.css';
import './stage.css';
import './proof.css';
import { Machine, loadModule } from './minigit.js';
import { Shell } from './shell.js';
import { TOUR } from './tour.js';
import { Terminal } from './terminal.js';
import { Stage } from './stage.js';
import { Director, activeBeat } from './story.js';
import { fingerprint, flipBit, commitClock } from './objects.js';
import { startHero } from './hero.js';
import { startProof } from './proof.js';
import { reducedMotion } from './motion.js';
import { esc } from './graph.js';

const $ = (id) => document.getElementById(id);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** The one effect each tour step may use (see docs/UI-REDESIGN.md). */
const EFFECTS = ['none', 'particles', 'spring', 'spring', 'join', 'none', 'join', 'none'];

let module;
let machine;
let shell;
let ready = false;
let current = -1;
// Every fresh machine starts its commit clock at the page-load time, so replaying the story gives the same ids.
const START = Math.floor(Date.now() / 1000);
let asked = null; // the beat Back/Next is heading to while the page is still scrolling there

function newMachine() {
  machine = new Machine(module);
  machine.env = commitClock(START);
  machine.mkdirp('/demo');
  shell = new Shell(machine);
}

const terminal = new Terminal({ getShell: () => shell, onUserLine: userLine });
const stage = new Stage({ getMachine: () => machine, getShell: () => shell });
const director = new Director({ count: TOUR.length, runStep, reset, onState });

async function runStep(i, { animate }) {
  const fx = EFFECTS[i];
  const moving = animate && !reducedMotion();
  $('out').setAttribute('aria-live', animate ? 'polite' : 'off');
  for (const cmd of TOUR[i].commands) {
    await terminal.run(cmd);
    terminal.remember(cmd);
    if (animate) await stage.render({ fx });
    if (moving) await sleep(160);
  }
}

async function reset() {
  stage.close();
  stage.damaged.clear();
  newMachine();
  terminal.clear();
  terminal.history.length = 0;
  terminal.histPos = 0;
  $('ps').textContent = terminal.prompt();
}

function onState() {
  const busy = !!director.running;
  $('stage').classList.toggle('busy', busy);
  $('paused').hidden = !director.free;
  // after a catch-up, draw once: the graph moves from what was on screen straight to the result
  if (!busy && ready) stage.render();
  syncControls();
}

function syncControls() {
  const busy = !!director.running;
  const last = $('beats').children.length - 1;
  $('dock-count').textContent = current < 0 ? 'Start' : current >= TOUR.length ? 'Your turn' : `Step ${current + 1} of ${TOUR.length}`;
  // aria-disabled, not disabled: a disabled button would throw keyboard focus back to the top of the page
  const off = (id, value) => $(id).setAttribute('aria-disabled', String(value));
  off('tour-back', !ready || busy || current <= 0);
  off('tour-next', !ready || busy || current >= last);
  off('tour-run', !ready || busy || director.free || current < 0 || current >= TOUR.length);
  const blob = ready && stage.blobs().length > 0;
  $('tamper').disabled = !blob || busy;
  $('tamper').textContent = stage.damaged.size ? 'Put the byte back' : 'Change one bit of a stored file';
}

async function userLine(line) {
  if (line.trim() === 'reset') return startOver();
  const before = fingerprint(machine);
  const cwd = shell.cwd;
  await terminal.run(line);
  if (fingerprint(machine) !== before || shell.cwd !== cwd) director.takeOver();
  await stage.render({ fx: 'free' });
  syncControls();
}

async function startOver() {
  await director.restart();
  terminal.note('Started over with an empty folder.');
  scrollToBeat(0);
}

async function tamper() {
  const root = stage.root();
  const undo = stage.damaged.size > 0;
  const id = undo ? [...stage.damaged][0] : stage.blobs()[0];
  if (!root || !id || !flipBit(machine, root, id)) return;
  if (undo) stage.damaged.delete(id); else stage.damaged.add(id);
  terminal.note(undo ? `The page flipped the bit back in ${id.slice(0, 7)}.` : `The page flipped one bit inside the stored object ${id.slice(0, 7)}. Now ask minigit:`);
  await terminal.run('minigit fsck');
  await stage.render();
  syncControls();
}

// ── beats and scrolling ──────────────────────────────────────────────────────────────────────────────────────────────
function buildBeats() {
  const beats = TOUR.map((s, i) => `<li class="beat" id="beat-${i + 1}">
      <h3>${esc(s.title)}</h3><p>${esc(s.why)}</p>
      <pre aria-label="Commands this step runs">${s.commands.map((c) => '$ ' + esc(c)).join('\n')}</pre>
      ${i === TOUR.length - 1 ? '<button type="button" class="btn ghost" id="tamper" disabled>Change one bit of a stored file</button>' : ''}
    </li>`);
  $('beats').innerHTML = beats.join('') + $('yours-template').innerHTML;
}

/** True on narrow screens, where the stage sits above the text instead of beside it. */
const stacked = () => $('stage-wrap').getBoundingClientRect().width > window.innerWidth * 0.8;

/**
 * The top of the readable area: under the header, plus the stage when stacked. Measured by height, not position, because
 * before the stage has stuck it is still further down the page than where it will end up.
 */
const readingTop = () => document.querySelector('.top').offsetHeight + (stacked() ? $('stage-wrap').offsetHeight : 0);

/** The height on screen at which a beat counts as "being read". */
const readingLine = () => readingTop() + (window.innerHeight - readingTop()) * 0.45;

function follow() {
  const tops = [...$('beats').children].map((el) => el.getBoundingClientRect().top);
  const at = activeBeat(tops, readingLine());
  asked = null;
  if (at === current) return;
  current = at;
  [...$('beats').children].forEach((el, i) => el.classList.toggle('active', i === at));
  if (at >= 0 && ready) director.goto(at + 1);
  syncControls();
}

function scrollToBeat(i) {
  const el = $('beats').children[i];
  if (!el) return;
  asked = i;
  window.scrollBy({ top: el.getBoundingClientRect().top - readingTop() - (stacked() ? 12 : 110), behavior: reducedMotion() ? 'auto' : 'smooth' });
}

let settle = 0;
// wait for the scroll to pause, so passing through five beats does not replay five beats
const onScroll = () => { clearTimeout(settle); settle = setTimeout(follow, 90); };

function showTab(name) {
  $('stage').dataset.tab = name;
  for (const b of document.querySelectorAll('[data-tab-button]')) b.setAttribute('aria-pressed', String(b.dataset.tabButton === name));
}

function wire() {
  const press = (id, fn) => $(id).addEventListener('click', (ev) => { if (ev.currentTarget.getAttribute('aria-disabled') !== 'true') fn(); });
  press('tour-back', () => scrollToBeat((asked ?? current) - 1));
  press('tour-next', () => scrollToBeat((asked ?? current) + 1));
  press('tour-run', () => director.replay());
  press('resume', () => director.resume());
  press('btn-clear', () => terminal.clear());
  press('btn-reset', startOver);
  press('tamper', tamper);
  for (const b of document.querySelectorAll('[data-tab-button]')) b.addEventListener('click', () => showTab(b.dataset.tabButton));
  for (const b of document.querySelectorAll('[data-run]')) {
    b.addEventListener('click', () => { showTab('term'); terminal.remember(b.dataset.run); userLine(b.dataset.run); });
  }
  document.querySelector('.skip').addEventListener('click', (ev) => {
    ev.preventDefault();
    showTab('term');
    scrollToBeat(TOUR.length);
    $('cmd').focus({ preventScroll: true });
  });
  // the dock and, on narrow screens, the stage stick over the text: never leave the focused control underneath them
  const uncover = (el) => {
    if (document.activeElement !== el) return;
    const box = el.getBoundingClientRect();
    const under = box.bottom - document.querySelector('.dock').getBoundingClientRect().top;
    const over = readingTop() - box.top;
    if (under > 0) window.scrollBy({ top: under + 16, behavior: 'instant' });
    else if (over > 0) window.scrollBy({ top: -over - 16, behavior: 'instant' });
  };
  document.querySelector('.column').addEventListener('focusin', (ev) => {
    const el = ev.target;
    if (el.closest('.dock') || !el.matches(':focus-visible')) return;
    uncover(el);
    // the browser may still be scrolling the control into view: check again once it has stopped
    const asked = performance.now();
    addEventListener('scrollend', () => { if (performance.now() - asked < 1500) uncover(el); }, { once: true });
  });
  addEventListener('scroll', onScroll, { passive: true });
  addEventListener('resize', onScroll);
}

async function boot() {
  buildBeats();
  wire();
  startProof();
  syncControls();
  try {
    module = await loadModule('./minigit.wasm');
  } catch (e) {
    const why = 'Could not start minigit: ' + (e && e.message ? e.message : e) + '. This page needs WebAssembly.';
    terminal.note(why);
    $('hash-delta').textContent = why;
    $('cmd').placeholder = 'minigit could not start';
    return;
  }
  startHero(module);
  newMachine();
  ready = true;
  $('cmd').disabled = false;
  $('cmd').placeholder = 'type a command';
  $('ps').textContent = terminal.prompt();
  await stage.render();
  follow();
}

boot();
