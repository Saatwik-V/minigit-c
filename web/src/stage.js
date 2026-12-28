// stage.js - what the repository looks like now: history graph, object store, files, conflicts and the object inspector.
// Everything drawn here is read from the program's output or from the files it wrote.
import { parseLog, parseStatus, layoutGraph } from './repo.js';
import { graphHtml, esc } from './graph.js';
import { listObjects, parseConflict } from './objects.js';
import { springSteps, reducedMotion } from './motion.js';

const $ = (id) => document.getElementById(id);
const SPRING = springSteps();
const SPRING_MS = (SPRING.length * 1000) / 60;
const spring = (el, frame) => el.animate(SPRING.map(frame), { duration: SPRING_MS, fill: 'backwards' });

export class Stage {
  constructor({ getMachine, getShell }) {
    this.getMachine = getMachine;
    this.getShell = getShell;
    this.types = new Map(); // id -> blob | tree | commit (an id names its content, so this never goes stale)
    this.order = [];        // object ids in the order they appeared
    this.rows = new Map();  // commit id -> y, from the last drawing
    this.damaged = new Set();
    this.opener = null;
    this.#listen();
  }

  root() { return this.getShell().repoRoot(); }
  blobs() { return this.order.filter((id) => this.types.get(id) === 'blob'); }

  /** @param {{fx?:'none'|'particles'|'spring'|'join'|'free'}} [o] the one effect this redraw is allowed */
  async render({ fx = 'none' } = {}) {
    const machine = this.getMachine();
    const root = this.root();
    if (reducedMotion()) fx = 'none';
    if (!root) return this.#renderEmpty();

    const [log, status, lsFiles] = [
      await machine.run(['log', '--oneline', '--parents', '--all'], root),
      await machine.run(['status'], root),
      await machine.run(['ls-files'], root),
    ];
    const st = parseStatus(status.out);
    const commits = log.code === 0 ? parseLog(log.out) : [];

    $('branch').textContent = st.detached ? 'detached HEAD' : (st.branch || 'main');
    $('branch').hidden = false;
    this.#drawGraph(commits, fx);
    await this.#drawStore(machine, root, fx);
    this.#drawFiles(machine, root, st, new Set(lsFiles.out.split('\n').filter(Boolean)));
  }

  #renderEmpty() {
    const shell = this.getShell();
    this.rows = new Map();
    this.order = [];
    $('branch').hidden = true;
    $('conflict').hidden = true;
    $('store').textContent = '';
    $('store-count').textContent = '';
    $('graph').innerHTML = '<p class="empty">No repository yet. <code>minigit init</code> makes one.</p>';
    const loose = this.#walk(shell.cwd, shell.cwd).filter((f) => !f.dir);
    $('files').innerHTML = loose.map((f) => `<li>${esc(f.rel)} <span class="tagbadge">untracked</span></li>`).join('') || '<li class="files-empty">No files yet.</li>';
  }

  #drawGraph(commits, fx) {
    const before = this.rows;
    const layout = layoutGraph(commits);
    this.rows = new Map(layout.nodes.map((n) => [n.id, n.cy]));
    const box = $('graph');
    box.innerHTML = layout.nodes.length ? graphHtml(layout) : '<p class="empty">No commits yet. A commit will appear here.</p>';
    const fresh = layout.nodes.filter((n) => !before.has(n.id));
    if (fx === 'join' || fx === 'free') {
      // both parent lines of a new merge commit draw towards it together
      for (const n of fresh.filter((c) => c.parents.length > 1)) {
        for (const path of box.querySelectorAll(`path[data-from="${n.id}"]`)) {
          path.animate([{ strokeDasharray: '1 1', strokeDashoffset: -1 }, { strokeDasharray: '1 1', strokeDashoffset: 0 }], { duration: 900, easing: 'ease-in-out' });
        }
      }
    }
    if (fx === 'spring' || fx === 'free') {
      for (const n of layout.nodes) {
        const from = before.get(n.id);
        for (const el of box.querySelectorAll(`[data-id="${n.id}"]`)) {
          if (from === undefined) {
            el.style.transformOrigin = el.tagName === 'g' ? `${n.cx}px ${n.cy}px` : 'left center';
            spring(el, (s) => ({ transform: `scale(${0.3 + 0.7 * s})`, opacity: Math.min(1, s * 2) }));
          } else if (from !== n.cy) spring(el, (s) => ({ transform: `translateY(${(from - n.cy) * (1 - s)}px)` }));
        }
      }
    }
  }

  async #drawStore(machine, root, fx) {
    const present = listObjects(machine, root);
    const have = new Set(present);
    const known = new Set(this.order);
    const fresh = present.filter((id) => !known.has(id));
    for (const id of fresh) {
      if (!this.types.has(id)) this.types.set(id, (await machine.run(['cat-file', '-t', id], root)).out.trim() || 'object');
    }
    const rank = { blob: 0, tree: 1, commit: 2 };
    fresh.sort((a, b) => rank[this.types.get(a)] - rank[this.types.get(b)]);
    this.order = [...this.order.filter((id) => have.has(id)), ...fresh];
    $('store').innerHTML = this.order.map((id) => {
      const type = this.types.get(id);
      return `<li><button type="button" class="obj ${type}${this.damaged.has(id) ? ' damaged' : ''}" data-obj="${id}" aria-label="${type} ${id}"><i></i>${id.slice(0, 7)}</button></li>`;
    }).join('');
    $('store-count').textContent = this.order.length ? `${this.order.length} object${this.order.length === 1 ? '' : 's'}` : '';
    const newest = $('store').lastElementChild;
    if (newest && fresh.length) $('store').scrollTo(1e6, 1e6);
    // the damaged object must be on screen, or the tamper demonstration shows nothing
    const bad = $('store').querySelector('.damaged');
    if (bad) $('store').scrollTo(bad.offsetLeft - $('store').offsetLeft, bad.offsetTop - $('store').offsetTop);
    if (fx === 'particles' || fx === 'free') this.#fly(fresh.slice(-12));
  }

  /** One dot per object that was really just created, from the command line to its place in the store. */
  #fly(ids) {
    const source = [$('cmd'), $('dock-count')].find((el) => el.offsetParent !== null);
    if (!source) return;
    const a = source.getBoundingClientRect();
    ids.forEach((id, i) => {
      const chip = $('store').querySelector(`[data-obj="${id}"]`);
      if (!chip || chip.offsetParent === null) return;
      const b = chip.getBoundingClientRect();
      const dot = document.createElement('span');
      dot.className = 'particle ' + this.types.get(id);
      dot.style.left = `${b.left + 4}px`;
      dot.style.top = `${b.top + b.height / 2 - 4}px`;
      document.body.appendChild(dot);
      const timing = { duration: 620, delay: i * 110, easing: 'cubic-bezier(.3,.6,.2,1)', fill: 'both' };
      chip.animate([{ opacity: 0 }, { opacity: 0, offset: 0.95 }, { opacity: 1 }], timing);
      dot.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(1.8)` }, { transform: 'none' }], timing).onfinish = () => dot.remove();
    });
  }

  #walk(dir, root, depth = 0) {
    const out = [];
    for (const e of this.getMachine().list(dir) || []) {
      if (e.name === '.minigit') continue;
      const path = dir + '/' + e.name;
      out.push({ path, rel: path.slice(root.length + 1), dir: e.dir });
      if (e.dir && depth < 3) out.push(...this.#walk(path, root, depth + 1));
    }
    return out;
  }

  #drawFiles(machine, root, st, tracked) {
    const staged = new Set(st.staged.map((x) => x.path));
    const modified = new Set(st.unstaged.map((x) => x.path));
    const untracked = new Set(st.untracked.map((x) => x.path));
    let conflict = null;
    const rows = this.#walk(root, root).filter((f) => !f.dir).map((f) => {
      const badges = [];
      const text = st.merging && modified.has(f.rel) ? machine.readText(f.path) : null;
      const parsed = text && parseConflict(text);
      if (parsed) { badges.push('conflict'); conflict ||= { file: f.rel, ...parsed }; }
      else {
        if (staged.has(f.rel)) badges.push('staged');
        if (modified.has(f.rel)) badges.push('changed');
        if (untracked.has(f.rel)) badges.push('untracked');
        if (!badges.length && tracked.has(f.rel)) badges.push('saved');
      }
      return `<li>${esc(f.rel)} ${badges.map((b) => `<span class="tagbadge ${b}">${b}</span>`).join(' ')}</li>`;
    });
    $('files').innerHTML = rows.join('') || '<li class="files-empty">The folder is empty.</li>';

    const card = $('conflict');
    card.hidden = !st.merging;
    if (!st.merging) return;
    card.innerHTML = conflict
      ? `<p><b>${esc(conflict.file)}</b> has two versions of one line.</p>
         <div class="sides"><figure><figcaption>${esc(conflict.oursName)}</figcaption><pre>${esc(conflict.ours)}</pre></figure>
         <figure><figcaption>${esc(conflict.theirsName)}</figcaption><pre>${esc(conflict.theirs)}</pre></figure></div>`
      : '<p>A merge is in progress. Run <code>minigit add</code> on the fixed file, then <code>minigit commit</code>.</p>';
  }

  // ── pointing at a name, and opening it ───────────────────────────────────────────────────────────────────────────
  async open(id, opener) {
    const root = this.root();
    if (!root) return;
    const machine = this.getMachine();
    const type = await machine.run(['cat-file', '-t', id], root);
    const body = await machine.run(['cat-file', '-p', id], root);
    const full = this.order.find((x) => x.startsWith(id)) || id;
    if (opener) this.opener = opener;
    $('inspect-title').textContent = `${type.out.trim() || 'object'} ${full}`;
    $('inspect-cmd').textContent = `$ minigit cat-file -p ${id.slice(0, 7)}`;
    $('inspect-body').innerHTML = esc(body.out || body.err).replace(/[0-9a-f]{64}/g, (h) => `<button type="button" class="hash" data-obj="${h}">${h}</button>`);
    $('inspect').hidden = false;
    $('inspect-close').focus({ preventScroll: true });
  }

  close() {
    if ($('inspect').hidden) return;
    $('inspect').hidden = true;
    const back = this.opener;
    this.opener = null;
    if (back?.isConnected) back.focus({ preventScroll: true });
  }

  #light(id) {
    for (const el of document.querySelectorAll('[data-obj]')) {
      const other = el.dataset.obj;
      el.classList.toggle('lit', !!id && (other.startsWith(id) || id.startsWith(other)));
    }
  }

  #listen() {
    const target = (ev) => (ev.target instanceof Element ? ev.target.closest('[data-obj]') : null);
    document.addEventListener('pointerover', (ev) => this.#light(target(ev)?.dataset.obj));
    document.addEventListener('focusin', (ev) => this.#light(target(ev)?.dataset.obj));
    // a focused chip at the edge of the sideways-scrolling store (phones) is brought fully into view
    $('store').addEventListener('focusin', (ev) => ev.target.scrollIntoView({ block: 'nearest', inline: 'nearest' }));
    document.addEventListener('click', (ev) => {
      const el = target(ev);
      if (el) this.open(el.dataset.obj, el.closest('#inspect') ? null : el);
    });
    document.addEventListener('keydown', (ev) => { if (ev.key === 'Escape') this.close(); });
    $('inspect-close').addEventListener('click', () => this.close());
  }
}
