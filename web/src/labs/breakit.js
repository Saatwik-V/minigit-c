// breakit.js - section 4: change one bit of a stored file (or delete it), then let the real `minigit fsck` find it.
import { cloneMachine, readSave, mg, DIR } from '../lab.js';
import { esc } from '../graph.js';

const $ = (id) => document.getElementById(id);
const MAX = 192;
const LABEL = { commit: 'Commit', tree: 'Folder', blob: 'File' };

export function initBreak(app) {
  let work = null;
  let objects = [];
  let version = -1;
  let sel = 0;
  let original = null;
  let flips = new Set();
  let deleted = false;

  const pathOf = (o) => `${DIR}/.minigit/objects/${o.id.slice(0, 2)}/${o.id.slice(2)}`;

  async function enter() {
    if (!app.save || version === app.saveVersion) return;
    version = app.saveVersion;
    work = cloneMachine(app.module, app.save.m);
    objects = await readSave(work, app.save.id);
    $('obj-pick').innerHTML = objects.map((o, i) => `<button type="button" role="tab" data-i="${i}" aria-selected="false">${o.type === 'blob' ? esc(o.name) : LABEL[o.type]}</button>`).join('');
    select(0);
    verdict(null);
  }

  function select(i) {
    sel = i;
    const o = objects[i];
    original = new Uint8Array(work.readFile(pathOf(o)));
    flips = new Set();
    deleted = false;
    for (const b of $('obj-pick').children) b.setAttribute('aria-selected', String(b.dataset.i === String(i)));
    draw();
  }

  function draw() {
    const o = objects[sel];
    const bytes = work.readFile(pathOf(o)) || original;
    $('hex-path').textContent = `.minigit/objects/${o.id.slice(0, 2)}/${o.id.slice(2, 22)}…  ·  ${original.length} bytes${original.length > MAX ? `, first ${MAX} shown` : ''}`;
    const n = Math.min(bytes.length, MAX);
    let html = '';
    for (let i = 0; i < n; i++) {
      const b = bytes[i];
      const ch = b > 31 && b < 127 ? esc(String.fromCharCode(b)) : '·';
      html += `<button type="button" data-b="${i}" class="${flips.has(i) ? 'flip' : ''}" aria-label="Byte ${i + 1}, ${b.toString(16).padStart(2, '0')}${flips.has(i) ? ', changed' : ''}">${b.toString(16).padStart(2, '0')}<small>${ch}</small></button>`;
    }
    $('hex').innerHTML = html;
    $('hex').classList.toggle('gone', deleted);
    $('b-repair').disabled = !(flips.size || deleted);
    $('b-delete').disabled = deleted;
  }

  function verdict(out) {
    const box = $('verdict');
    box.classList.remove('ok', 'bad');
    if (!out) { $('v-mark').textContent = '?'; $('v-title').textContent = 'Not checked yet'; $('v-out').textContent = 'minigit fsck re-reads every stored file and recomputes its name.'; return; }
    const m = /checked (\d+) objects?: (\d+) errors?/.exec(out);
    const errors = m ? Number(m[2]) : 1;
    const first = out.split('\n').find((l) => l.startsWith('error:')) || '';
    box.classList.add(errors ? 'bad' : 'ok');
    $('v-mark').textContent = errors ? '!' : '✓';
    $('v-title').textContent = errors ? `Damage found (${errors} ${errors === 1 ? 'error' : 'errors'})` : 'The repository is healthy';
    $('v-out').textContent = `$ minigit fsck\n${out.trimEnd()}${errors && /corrupt/.test(first) ? '\n\nminigit read the file, recomputed its fingerprint and got a different name than the one it is stored under.' : ''}${errors && /missing|no such|cannot/.test(first) ? '\n\nThe name is still referenced, but the file behind it is gone.' : ''}`;
  }

  $('obj-pick').addEventListener('click', (e) => { const b = e.target.closest('button'); if (b) { select(Number(b.dataset.i)); verdict(null); } });
  $('hex').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-b]');
    if (!b || deleted) return;
    const i = Number(b.dataset.b);
    const bytes = work.readFile(pathOf(objects[sel]));
    bytes[i] ^= 1;
    if (flips.has(i)) flips.delete(i); else flips.add(i);
    draw();
    $('hex').querySelector(`[data-b="${i}"]`)?.focus();
    verdict(null);
  });
  $('b-delete').addEventListener('click', () => { work.remove(pathOf(objects[sel])); deleted = true; flips.clear(); draw(); verdict(null); });
  $('b-repair').addEventListener('click', () => { work.writeFile(pathOf(objects[sel]), new Uint8Array(original)); flips = new Set(); deleted = false; draw(); verdict(null); });
  $('b-check').addEventListener('click', async () => {
    $('b-check').disabled = true;
    const r = await mg(work, 'fsck');
    verdict(r.out + r.err);
    $('b-check').disabled = false;
  });
  return { enter };
}
