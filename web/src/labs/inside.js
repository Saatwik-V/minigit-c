// inside.js - section 2: the four stored files behind a save, each opened with `minigit cat-file`.
import { mg, readSave, DIR } from '../lab.js';
import { esc } from '../graph.js';

const $ = (id) => document.getElementById(id);

const KIND = {
  commit: { label: 'Commit', tag: 'C', bg: 'var(--mint)', blurb: 'A snapshot plus who saved it and why. It points to one folder and, later, to the commit before it.' },
  tree: { label: 'Folder', tag: 'T', bg: 'var(--blue)', blurb: 'A folder is a list: each name next to the fingerprint of what it holds.' },
  blob: { label: 'File', tag: 'F', bg: 'var(--amber)', blurb: 'The exact contents of one file. Two files with the same text share one stored copy.' },
};

export function initInside(app) {
  let shown = -1;
  let objects = [];

  async function render() {
    if (!app.save) return;
    if (shown === app.saveVersion) return;
    shown = app.saveVersion;
    objects = await readSave(app.save.m, app.save.id);
    $('objs').innerHTML = objects.map((o, i) => {
      const k = KIND[o.type];
      const cls = o.type === 'tree' ? 'tree' : o.type === 'blob' ? 'kid' : '';
      const title = o.type === 'commit' ? `Commit: “${esc(o.name)}”` : o.type === 'tree' ? 'Folder' : esc(o.name);
      return `<button type="button" class="obj ${cls}" role="treeitem" data-i="${i}" aria-selected="false"><span class="k" style="background:${k.bg}">${k.tag}</span><span class="t"><b>${title}</b><span>${k.label}</span> <code>${o.id.slice(0, 10)}…</code></span></button>`;
    }).join('');
    await open(0);
  }

  async function open(i) {
    const o = objects[i];
    if (!o) return;
    for (const b of $('objs').children) b.setAttribute('aria-selected', String(b.dataset.i === String(i)));
    const args = ['cat-file', '-p', o.id];
    const r = await mg(app.save.m, ...args);
    const size = app.save.m.readFile(`${DIR}/.minigit/objects/${o.id.slice(0, 2)}/${o.id.slice(2)}`)?.length ?? 0;
    const body = esc(r.out.trimEnd()).replace(/[0-9a-f]{64}/g, (id) => (objects.some((x) => x.id === id) ? `<button type="button" class="hash" data-obj="${id}" title="Open this one">${id}</button>` : id));
    const k = KIND[o.type];
    $('obj-detail').innerHTML = `<h3>${k.label}${o.type === 'blob' ? `: ${esc(o.name)}` : ''}</h3><p class="sub">${k.blurb}</p>
      <pre><span class="cmd">$ minigit ${args.join(' ')}</span>\n${body}</pre>
      <div class="meta"><span>Its name: <code class="hash" style="border:0">${o.id}</code></span><span>${size} bytes on disk</span></div>
      <div class="meta"><span>Stored at <code>.minigit/objects/${o.id.slice(0, 2)}/${o.id.slice(2, 12)}…</code></span></div>`;
  }

  $('objs').addEventListener('click', (e) => { const b = e.target.closest('.obj'); if (b) open(Number(b.dataset.i)); });
  $('obj-detail').addEventListener('click', (e) => {
    const h = e.target.closest('[data-obj]');
    if (!h) return;
    const i = objects.findIndex((o) => o.id === h.dataset.obj);
    if (i >= 0) { open(i); $('objs').children[i]?.focus(); }
  });
  return { render };
}
