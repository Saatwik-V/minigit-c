// terminal.js - the terminal: prints what the program says, keeps history, never runs two lines at once.
import { esc } from './graph.js';

const $ = (id) => document.getElementById(id);

/** A name in the output that can be pointed at and opened. */
const obj = (id) => `<button type="button" class="hash" data-obj="${id}">${id}</button>`;

export function decorate(line, stream) {
  const e = esc(line);
  if (/^(error|fatal):/.test(line) || (stream === 'err' && /^(sh|cat|ls|cd|rm|mv|cp|mkdir|touch|printf|git|vi|vim|nano|code|edit|exit|logout|help|[\w-]+): /.test(line) && !/^CONFLICT/.test(line))) {
    return `<span class="err">${e.replace(/[0-9a-f]{64}/g, obj)}</span>`;
  }
  if (/^CONFLICT/.test(line) || /^(&lt;{7}|={7}|&gt;{7})/.test(e) || stream === 'err') return `<span class="warn">${e}</span>`;
  if (/^(diff --git|index |--- |\+\+\+ )/.test(line)) return `<span class="meta">${e}</span>`;
  if (/^@@/.test(line)) return `<span class="hunk">${e}</span>`;
  if (/^\+/.test(line)) return `<span class="add">${e}</span>`;
  if (/^-/.test(line)) return `<span class="del">${e}</span>`;
  const refs = (s) => s.replace(/\(([^()]*)\)/, (_, inner) => '(' + inner.split(', ').map((r) =>
    r.startsWith('HEAD') ? `<span class="head">${r}</span>` : r.startsWith('tag: ') ? `<span class="tag">${r}</span>` : r).join(', ') + ')');
  const short = /^([0-9a-f]{7})((?: [0-9a-f]{7})*)(\s.*)$/.exec(e);
  if (short) return `${obj(short[1])}${short[2].replace(/[0-9a-f]{7}/g, obj)}${refs(short[3])}`;
  const made = /^(\[[^\]]*?)([0-9a-f]{7})(\])(.*)$/.exec(e);
  if (made) return `${made[1]}${obj(made[2])}${made[3]}${made[4]}`;
  return refs(e.replace(/[0-9a-f]{64}/g, obj));
}

function coalesce(chunks) {
  const out = [];
  for (const c of chunks) {
    const last = out[out.length - 1];
    if (last && last.stream === c.stream) last.text += c.text; else out.push({ stream: c.stream, text: c.text });
  }
  return out;
}

export class Terminal {
  /** @param {{getShell:() => import('./shell.js').Shell, onUserLine:(line:string) => void}} hooks */
  constructor({ getShell, onUserLine }) {
    this.getShell = getShell;
    this.history = [];
    this.histPos = 0;
    this.queue = Promise.resolve();
    const input = $('cmd');
    this.draft = '';
    $('form').addEventListener('submit', (ev) => {
      ev.preventDefault();
      const raw = input.value;
      input.value = '';
      this.draft = '';
      const line = this.bang(raw);
      if (line === null) return;
      this.remember(line);
      onUserLine(line);
    });
    input.addEventListener('keydown', (ev) => {
      const shell = this.getShell();
      if (ev.key === 'ArrowUp') {
        ev.preventDefault();
        if (this.histPos === this.history.length) this.draft = input.value;
        if (this.histPos > 0) input.value = this.history[--this.histPos];
      } else if (ev.key === 'ArrowDown') {
        ev.preventDefault();
        this.histPos = Math.min(this.history.length, this.histPos + 1);
        input.value = this.histPos === this.history.length ? this.draft : this.history[this.histPos];
      }
      // Tab completes only when there is something to complete, so an empty prompt never traps the keyboard
      else if (ev.key === 'Tab' && !ev.shiftKey && input.value && shell) {
        ev.preventDefault();
        const r = shell.complete(input.value.slice(0, input.selectionStart));
        if (r.options.length) this.print(`${this.prompt()} ${input.value}\n${r.options.join('  ')}\n`);
        input.value = r.text + input.value.slice(input.selectionStart);
      } else if (ev.ctrlKey && ev.key.toLowerCase() === 'l') { ev.preventDefault(); this.clear(); }
      else if (ev.ctrlKey && ev.key.toLowerCase() === 'c') { ev.preventDefault(); this.print(`${this.prompt()} ${input.value}^C\n`); input.value = ''; }
    });
    $('term-body').addEventListener('click', (ev) => { if (!ev.target.closest('button') && !getSelection().toString() && !input.disabled) input.focus({ preventScroll: true }); });
  }

  /** !! and !3 and !prefix, as in a real shell. Returns the line to run, or null if there is nothing to run. */
  bang(line) {
    const t = line.trim();
    const m = /^!(!|\d+|[A-Za-z].*)$/.exec(t);
    if (!m) return line;
    const h = this.history;
    const hit = m[1] === '!' ? h[h.length - 1] : /^\d+$/.test(m[1]) ? h[+m[1] - 1] : [...h].reverse().find((x) => x.startsWith(m[1]));
    if (hit === undefined) {
      this.add('cmd', `<span class="ps">${esc(this.prompt())}</span> ${esc(line)}`);
      this.print(`sh: ${t}: event not found\n`, 'err');
      return null;
    }
    return hit;
  }

  remember(line) {
    if (line.trim()) this.history.push(line);
    this.histPos = this.history.length;
  }
  prompt() {
    const shell = this.getShell();
    return `${shell.cwd === '/' ? '/' : shell.cwd.split('/').pop()} $`;
  }
  scrollDown() { const b = $('term-body'); b.scrollTop = b.scrollHeight; }
  clear() { $('out').textContent = ''; }
  add(className, html) {
    const div = document.createElement('div');
    div.className = 'line ' + className;
    div.innerHTML = html;
    const out = $('out');
    out.appendChild(div);
    while (out.childElementCount > 1500) out.firstElementChild.remove();   // keep the page light after a long session
    this.scrollDown();
  }
  print(text, stream = 'out') {
    const body = text.endsWith('\n') ? text.slice(0, -1) : text;
    const lines = body.split('\n');
    const MAX = 400;
    for (const line of lines.slice(0, MAX)) this.add('', decorate(line, stream));
    if (lines.length > MAX) this.add('sys', esc(`... ${lines.length - MAX} more lines not shown. Add  | head  or  | grep  to narrow it down.`));
  }
  note(text) { this.add('sys', esc(text)); }

  /** Run one line in the shell and print the result. Lines queue behind each other. */
  run(line) {
    const next = this.queue.then(async () => {
      const shell = this.getShell();
      this.add('cmd', `<span class="ps">${esc(this.prompt())}</span> ${esc(line)}`);
      if (!line.trim()) return {};
      let r;
      try { r = await shell.exec(line); } catch (e) { this.print(`sh: ${e && e.message ? e.message : e}\n`, 'err'); return {}; }
      if (r.clear) this.clear();
      for (const c of coalesce(r.chunks)) { if (c.stream === 'note') this.note(c.text); else this.print(c.text, c.stream); }
      $('ps').textContent = this.prompt();
      return r;
    });
    this.queue = next.catch(() => {});
    return next;
  }
}
