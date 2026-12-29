// main.js - wires the six sections to one compiled copy of the real minigit program.
import './style.css';
import { loadModule } from './minigit.js';
import { createChrome, startTour } from './ui/chrome.js';
import { startProof } from './proof.js';
import { initSave } from './labs/save.js';
import { initInside } from './labs/inside.js';
import { initBranch } from './labs/branch.js';
import { initBreak } from './labs/breakit.js';
import { initPlay } from './labs/play.js';
import { initVerify } from './labs/verify.js';

const $ = (id) => document.getElementById(id);

const STAGES = [
  { id: 'save', label: 'Save' },
  { id: 'inside', label: 'Inside' },
  { id: 'branch', label: 'Branch' },
  { id: 'break', label: 'Break it' },
  { id: 'terminal', label: 'Terminal' },
  { id: 'proof', label: 'Proof' },
];

const TOUR = [
  { stage: 'save', target: '#save-form', title: 'Save something', text: 'Write a note and press Save it. The real minigit program, compiled from C, commits it inside your browser.' },
  { stage: 'save', target: '#fp', title: 'Its name', text: 'This is the name minigit gave your save: 64 characters, a SHA-256 fingerprint of everything inside. One cell for each character.' },
  { stage: 'inside', target: '#objs', title: 'Four small files', text: 'A save is a commit, a folder and two files. Click any of them to read what minigit stored.' },
  { stage: 'branch', target: '#steps', title: 'Branch and merge', text: 'Work on two branches at once, then join them. Choose the eggs line on main to cause a real merge conflict.' },
  { stage: 'break', target: '#hex', title: 'Damage a file', text: 'Click any byte to flip a bit, then check the repository. minigit notices because the name no longer matches the contents.' },
  { stage: 'terminal', target: '#term-body', title: 'Your turn', text: 'Type your own commands. The history draws itself on the right.' },
  { stage: 'proof', target: '.same', title: 'Check it against Git', text: 'The same file gets the same name from minigit and from Git\'s published formula. The tests make this comparison 1,295 times against real Git.' },
];

const app = { module: null, save: null, saveVersion: 0 };
let chrome;
const labs = {};

async function ensureSave() {
  if (!app.save) await labs.save.save($('note').value.trim() || 'Buy oat milk');
}

function onShow(id) {
  if (!app.module) return;
  if (id === 'inside') ensureSave().then(() => labs.inside.render());
  if (id === 'branch') labs.branch.enter();
  if (id === 'break') ensureSave().then(() => labs.brk.enter());
  if (id === 'terminal') labs.play.focus();
  if (id === 'proof') labs.verify.update();
}

async function boot() {
  chrome = createChrome({ stages: STAGES, onShow: (id) => onShow(id) });
  startProof();
  const tour = () => startTour(TOUR, chrome);
  $('tour-btn').addEventListener('click', tour);
  $('tour-btn-2').addEventListener('click', tour);
  try {
    app.module = await loadModule('./minigit.wasm');
  } catch (e) {
    $('save-msg').textContent = 'minigit could not start: ' + (e && e.message ? e.message : e) + '. This page needs WebAssembly.';
    return;
  }
  labs.save = initSave(app);
  labs.inside = initInside(app);
  labs.branch = initBranch(app);
  labs.brk = initBreak(app);
  labs.play = initPlay(app);
  labs.verify = initVerify(app);
  labs.save.ready();
  labs.play.ready();
  onShow(chrome.current);
}

boot();
