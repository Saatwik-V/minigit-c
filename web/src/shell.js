// shell.js - a very small shell for the demo: enough to make files and run `minigit`. Pure logic over a Machine, no DOM.
const HOME = '/demo';

export const COMMANDS = ['minigit', 'git', 'ls', 'cat', 'echo', 'printf', 'pwd', 'cd', 'mkdir', 'touch', 'rm', 'mv', 'cp', 'grep', 'head', 'tail', 'wc', 'tee', 'diff', 'xargs', 'sort', 'uniq', 'find', 'tree', 'history', 'export', 'env', 'which', 'whoami', 'date', 'clear', 'help', 'reset'];
export const SUBCOMMANDS = ['init', 'add', 'status', 'commit', 'log', 'diff', 'branch', 'checkout', 'merge', 'tag', 'cat-file', 'fsck', 'gc', 'ls-files', 'rev-parse', 'help'];

/** Split a command line into words and operators. Understands '...', "..." and backslash, and (when `expand` is true) leaves $NAME, ${NAME} and $? as markers for Shell.fill. */
export function tokenize(line, expand = null) {
  const tokens = [];
  let cur = null;
  let quoted = false;
  const push = () => { if (cur !== null) { tokens.push({ t: 'word', v: cur, quoted }); cur = null; quoted = false; } };
  const variable = (i) => {
    // returns [text, nextIndex] for a $ at line[i]
    const m = /^\$(?:\{(\w+)\}|(\w+)|(\?))/.exec(line.slice(i));
    if (!expand || !m) return ['$', i + 1];
    // left as a marker: the value is looked up when the command runs, so  false; echo $?  sees the right status
    return [`\u0001${m[1] || m[2] || m[3]}\u0002`, i + m[0].length];
  };
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'") {
      const end = line.indexOf("'", i + 1);
      if (end === -1) throw new Error('unterminated quote');
      cur = (cur ?? '') + line.slice(i + 1, end); quoted = true; i = end;
    } else if (c === '"') {
      let j = i + 1; let s = '';
      while (j < line.length && line[j] !== '"') {
        if (line[j] === '\\' && j + 1 < line.length && '"\\$`'.includes(line[j + 1])) { s += line[j + 1]; j += 2; }
        else if (line[j] === '$') { const [t, n] = variable(j); s += t; j = n; }
        else s += line[j++];
      }
      if (j >= line.length) throw new Error('unterminated quote');
      cur = (cur ?? '') + s; quoted = true; i = j;
    } else if (c === '\\' && i + 1 < line.length) { cur = (cur ?? '') + line[++i]; }
    else if (c === '$') { const [t, n] = variable(i); cur = (cur ?? '') + t; i = n - 1; }
    else if (c === '#' && cur === null) break;
    else if (c === ' ' || c === '\t') push();
    else if (c === '&' && line[i + 1] === '&') { push(); tokens.push({ t: 'op', v: '&&' }); i++; }
    else if (c === ';') { push(); tokens.push({ t: 'op', v: ';' }); }
    else if (c === '|' && line[i + 1] === '|') { push(); tokens.push({ t: 'op', v: '||' }); i++; }
    else if (c === '|') { push(); tokens.push({ t: 'op', v: '|' }); }
    else if (c === '>') {
      const err = cur === '2' && !quoted;
      if (err) cur = null; else push();
      if (err && line.slice(i + 1, i + 3) === '&1') { tokens.push({ t: 'op', v: '2>&1' }); i += 2; }
      else if (line[i + 1] === '>') { tokens.push({ t: 'op', v: err ? '2>>' : '>>' }); i++; }
      else tokens.push({ t: 'op', v: err ? '2>' : '>' });
    }
    else if (c === '<') { push(); tokens.push({ t: 'op', v: '<' }); }
    else if (c === '&') { push(); }   // a lone & would run the command in the background; there is nothing to wait for here
    else cur = (cur ?? '') + c;
  }
  push();
  return tokens;
}

/** Normalise a path against a working directory. "~" means the demo folder. */
export function resolvePath(cwd, p) {
  if (p === '~' || p.startsWith('~/')) p = HOME + p.slice(1);
  const parts = (p.startsWith('/') ? p : cwd + '/' + p).split('/');
  const out = [];
  for (const part of parts) {
    if (part === '' || part === '.') continue;
    if (part === '..') out.pop(); else out.push(part);
  }
  return '/' + out.join('/');
}

function numbered(text) {
  const ls = text.split('\n'); const trailing = ls[ls.length - 1] === ''; if (trailing) ls.pop();
  return ls.map((l, i) => `${String(i + 1).padStart(6)}  ${l}\n`).join('');
}

function escapes(s) {
  return s.replace(/\\(n|t|\\)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : '\\'));
}

export class Shell {
  /** @param {import('./minigit.js').Machine} machine */
  constructor(machine) {
    this.machine = machine;
    this.cwd = HOME;
    this.vars = { HOME, USER: 'you', SHELL: '/bin/sh' };
    this.status = 0;
    this.subs = [];
    /** The page sets this to give `history` the lines that were typed. */
    this.historyList = () => [];
  }

  /** Where the repository the person is working in lives: the nearest folder at or above the cwd with a .minigit. */
  repoRoot() {
    let dir = this.cwd;
    for (;;) {
      if (this.machine.isDir(dir + '/.minigit')) return dir;
      if (dir === '/') break;
      dir = dir.slice(0, dir.lastIndexOf('/')) || '/';
    }
    return this.machine.isDir(HOME + '/.minigit') ? HOME : null;
  }

  /** Expand * and ? in a word against the folder it names. Words with no match stay as typed. */
  glob(word, cwd) {
    if (!/[*?]/.test(word)) return [word];
    const slash = word.lastIndexOf('/');
    const dirPart = slash === -1 ? '' : word.slice(0, slash + 1);
    const pat = word.slice(slash + 1);
    if (/[*?]/.test(dirPart)) return [word];
    const entries = this.machine.list(resolvePath(cwd, dirPart || '.'));
    if (!entries) return [word];
    const re = new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$');
    const hits = entries.filter((e) => re.test(e.name) && (pat.startsWith('.') || !e.name.startsWith('.'))).map((e) => dirPart + e.name);
    return hits.length ? hits : [word];
  }

  /** Run $(...) and `...` first and leave a marker where each result goes. Inside double quotes the result keeps its newlines. */
  async substitute(line) {
    let out = '';
    let sq = false; let dq = false;
    for (let i = 0; i < line.length; i++) {
      const c = line[i];
      if (c === '\\' && !sq) { out += c + (line[i + 1] ?? ''); i++; continue; }
      if (c === "'" && !dq) { sq = !sq; out += c; continue; }
      if (c === '"' && !sq) { dq = !dq; out += c; continue; }
      let inner = null; let end = i;
      if (!sq && c === '$' && line[i + 1] === '(') {
        let depth = 1; let j = i + 2;
        while (j < line.length && depth) { if (line[j] === '(') depth++; else if (line[j] === ')') depth--; j++; }
        if (depth) throw new Error('unterminated $(');
        inner = line.slice(i + 2, j - 1); end = j - 1;
      } else if (!sq && c === '`') {
        const j = line.indexOf('`', i + 1);
        if (j === -1) throw new Error('unterminated `');
        inner = line.slice(i + 1, j); end = j;
      }
      if (inner === null) { out += c; continue; }
      const r = await this.exec(inner);
      let text = r.chunks.filter((x) => x.stream === 'out').map((x) => x.text).join('').replace(/\n+$/, '');
      const errText = r.chunks.filter((x) => x.stream === 'err').map((x) => x.text).join('');
      if (errText) this.pendingErr = (this.pendingErr || '') + errText;
      if (!dq) text = text.replace(/\s+/g, ' ');
      this.subs.push(text);
      out += `\u0003${this.subs.length - 1}\u0004`;
      i = end;
    }
    return out;
  }

  /** Replace the variable markers in one word with their values. */
  fill(word) { return word.replace(/\u0001([^\u0002]*)\u0002/g, (_, n) => this.expand(n)).replace(/\u0003(\d+)\u0004/g, (_, i) => this.subs[+i]); }

  /** What $NAME means in this shell. */
  expand(name) {
    if (name === '?') return this.status;
    if (name === 'PWD') return this.cwd;
    return this.vars[name] ?? '';
  }

  /**
   * Run one line. Returns the output in order, plus flags for things only the page can do.
   * Understands ;  &&  ||  |  >  >>  $VAR, quotes and * ? patterns.
   * @returns {Promise<{chunks:{stream:'out'|'err'|'note',text:string}[], clear?:boolean, reset?:boolean, ranMinigit?:boolean}>}
   */
  async exec(line) {
    const result = { chunks: [], ranMinigit: false };
    const say = (stream, text) => { if (text) result.chunks.push({ stream, text }); };
    let tokens;
    try { this.pendingErr = ''; line = await this.substitute(line); if (this.pendingErr) say('err', this.pendingErr); tokens = tokenize(line, true); } catch (e) { say('err', `sh: ${e.message}\n`); this.status = 2; return result; }

    // split into command lists on && || ;
    const groups = [];
    let cur = [];
    let join = ';';
    for (const t of tokens) {
      if (t.t === 'op' && (t.v === '&&' || t.v === ';' || t.v === '||')) {
        if (!cur.length && t.v !== ';') { say('err', `sh: syntax error near '${t.v}'\n`); this.status = 2; result.code = 2; return result; }
        groups.push({ words: cur, join }); cur = []; join = t.v;
      } else cur.push(t);
    }
    if (!cur.length && join !== ';') { say('err', `sh: syntax error: nothing after '${join}'\n`); this.status = 2; result.code = 2; return result; }
    groups.push({ words: cur, join });

    let code = 0;
    for (const g of groups) {
      if (g.join === '&&' && code !== 0) continue;
      if (g.join === '||' && code === 0) continue;
      if (!g.words.length) continue;
      // a pipeline: stages joined by |
      const stages = [[]];
      for (const t of g.words) { if (t.t === 'op' && t.v === '|') stages.push([]); else stages[stages.length - 1].push(t); }
      let stdin = null;
      for (let si = 0; si < stages.length; si++) {
        const last = si === stages.length - 1;
        const st = stages[si];
        if (!st.length) { say('err', "sh: syntax error near '|'\n"); code = 2; break; }
        // redirections:  < FILE   > FILE   >> FILE   2> FILE   2>> FILE   2>&1
        const redir = { in: null, out: null, err: null };
        const words = [];
        let badOp = null;
        for (let k = 0; k < st.length; k++) {
          const t = st[k];
          if (t.t !== 'op') { words.push(t); continue; }
          if (t.v === '2>&1') { redir.err = { merge: true }; continue; }
          const target = st[k + 1];
          if (!target || target.t !== 'word') { badOp = t.v; break; }
          k++;
          const tv = this.fill(target.v);
          const path = tv === '/dev/null' ? null : resolvePath(this.cwd, tv);
          if (t.v === '<') redir.in = { path: resolvePath(this.cwd, tv), raw: tv };
          else if (t.v === '>' || t.v === '>>') redir.out = { mode: t.v, path };
          else redir.err = { mode: t.v === '2>>' ? '>>' : '>', path };
        }
        if (badOp) { say('err', `sh: syntax error near '${badOp}'\n`); code = 2; break; }
        if (redir.in) {
          const text = this.machine.readText(redir.in.path);
          if (text === null) { say('err', `sh: ${redir.in.raw}: No such file or directory\n`); code = 1; this.status = 1; continue; }
          stdin = text;
        }
        const args = [];
        for (const w of words) {
          const v = this.fill(w.v);
          if (w.quoted) args.push(v); else args.push(...this.glob(v, this.cwd));
        }
        // NAME=value before a command sets it for that command only; on its own it sets it for the session
        const pre = {};
        while (args.length && /^[A-Za-z_]\w*=/.test(args[0]) && !words[Object.keys(pre).length]?.quoted) {
          const mm = /^([A-Za-z_]\w*)=(.*)$/s.exec(args.shift());
          pre[mm[1]] = mm[2];
        }
        if (!args.length) {
          Object.assign(this.vars, pre);
          if (redir.out && redir.out.path) this.machine.writeFile(redir.out.path, '', { append: redir.out.mode === '>>' });
          code = 0; this.status = 0; stdin = ''; continue;
        }
        const saved = {};
        for (const k of Object.keys(pre)) { saved[k] = this.vars[k]; this.vars[k] = pre[k]; }
        let name = args.shift();
        if (name === 'sudo' && args.length) name = args.shift();
        let r;
        try { r = await this.run(name, args, result, stdin); }
        finally { for (const k of Object.keys(pre)) { if (saved[k] === undefined) delete this.vars[k]; else this.vars[k] = saved[k]; } }
        code = r.code;
        this.status = code;
        const noRedir = !redir.out && !redir.err;
        if (r.chunks && r.chunks.some((c) => c.stream === 'note')) for (const c of r.chunks) if (c.stream === 'note') say('note', c.text);
        if (last && noRedir && r.chunks) { for (const c of r.chunks) if (c.stream !== 'note') result.chunks.push(c); continue; }
        const real = r.chunks ? r.chunks.filter((c) => c.stream !== 'note') : [{ stream: 'out', text: r.out }, { stream: 'err', text: r.err }];
        let o = real.filter((c) => c.stream === 'out').map((c) => c.text).join('');
        let e = real.filter((c) => c.stream === 'err').map((c) => c.text).join('');
        if (redir.err?.merge) { o = real.map((c) => c.text).join(''); e = ''; }
        else if (redir.err) {
          if (redir.err.path && !this.machine.writeFile(redir.err.path, e, { append: redir.err.mode === '>>' })) say('err', `sh: cannot write ${redir.err.path}\n`);
          e = '';
        }
        say('err', e);
        if (redir.out) {
          if (redir.out.path && !this.machine.writeFile(redir.out.path, o, { append: redir.out.mode === '>>' })) { say('err', `sh: cannot write ${redir.out.path}\n`); code = 1; }
          stdin = '';
        } else if (last) say('out', o);
        else stdin = o;
      }
    }
    this.status = code;
    result.code = code;
    return result;
  }

  async run(name, args, result, stdin = null) {
    const m = this.machine;
    const out = (s) => ({ code: 0, out: s, err: '' });
    const fail = (s, code = 1) => ({ code, out: '', err: s });
    const abs = (p) => resolvePath(this.cwd, p);
    switch (name) {
      case 'minigit': case 'git': {
        const r = await m.run(args, this.cwd);
        result.ranMinigit = true;
        // keep the real order of stdout and stderr lines
        const chunks = r.mixed.map((c) => ({ stream: c.stream, text: c.text }));
        if (name === 'git' && !this.gitNoted) { this.gitNoted = true; chunks.unshift({ stream: 'note', text: 'This page has minigit, not Git, so a git command runs the matching minigit command.\n' }); }
        return { code: r.code, out: '', err: '', chunks };
      }
      case 'pwd': return out(this.cwd + '\n');
      case 'echo': {
        let nl = true; let esc = false;
        while (args[0] === '-n' || args[0] === '-e') { if (args[0] === '-n') nl = false; else esc = true; args.shift(); }
        let s = args.join(' ');
        if (esc) s = escapes(s);
        return out(s + (nl ? '\n' : ''));
      }
      case 'printf': {
        if (!args.length) return fail('printf: usage: printf FORMAT [ARGUMENT]...\n');
        const rest = args.slice(1);
        const s = escapes(args[0]).replace(/%s/g, () => rest.shift() ?? '');
        return out(s);
      }
      case 'cat': {
        const number = args.includes('-n');
        const files = args.filter((a) => a !== '-n' && a !== '-' && a !== '-A' && a !== '-b' && a !== '-s');
        if (!files.length && stdin !== null) return out(number ? numbered(stdin) : stdin);
        if (!files.length) return fail('cat: give it a file name\n');
        let o = ''; let e = ''; let code = 0;
        for (const a of files) {
          if (m.isDir(abs(a))) { e += `cat: ${a}: Is a directory\n`; code = 1; continue; }
          const t = m.readText(abs(a));
          if (t === null) { e += `cat: ${a}: No such file or directory\n`; code = 1; } else o += t;
        }
        return { code, out: number ? numbered(o) : o, err: e };
      }
      case 'ls': {
        const flags = args.filter((a) => a.startsWith('-')).join('');
        const all = flags.includes('a');
        const long = flags.includes('l');
        const paths = args.filter((a) => !a.startsWith('-'));
        if (!paths.length) paths.push('.');
        let o = ''; let e = ''; let code = 0;
        for (const p of paths) {
          const list = m.list(abs(p));
          if (list === null) {
            if (m.isFile(abs(p))) { o += p + '\n'; continue; }
            e += `ls: cannot access '${p}': No such file or directory\n`; code = 1; continue;
          }
          if (paths.length > 1) o += `${p}:\n`;
          const shownList = list.filter((x) => all || !x.name.startsWith('.'));
          if (long) {
            const dirPath = abs(p);
            o += shownList.map((x) => `${x.dir ? 'drwxr-xr-x' : '-rw-r--r--'}  ${String(x.dir ? (m.list(dirPath + '/' + x.name) || []).length : (m.readFile(dirPath + '/' + x.name) || []).length).padStart(6)}  ${x.dir ? x.name + '/' : x.name}\n`).join('');
          } else {
            const names = shownList.map((x) => (x.dir ? x.name + '/' : x.name));
            o += names.length ? names.join('  ') + '\n' : '';
          }
        }
        return { code, out: o, err: e };
      }
      case 'cd': {
        const dest = abs(args[0] ?? '~');
        if (!m.isDir(dest)) return fail(`cd: ${args[0]}: No such directory\n`);
        this.cwd = dest;
        return out('');
      }
      case 'mkdir': {
        const p = args.includes('-p');
        const paths = args.filter((a) => !a.startsWith('-'));
        if (!paths.length) return fail('mkdir: give it a folder name\n');
        let e = '';
        for (const a of paths) {
          const t = abs(a);
          if (m.exists(t)) { if (!p) e += `mkdir: ${a}: already exists\n`; continue; }
          const parent = t.slice(0, t.lastIndexOf('/')) || '/';
          if (!p && !m.isDir(parent)) { e += `mkdir: ${a}: parent folder does not exist (use mkdir -p)\n`; continue; }
          if (!m.mkdirp(t)) e += `mkdir: cannot create ${a}\n`;
        }
        return { code: e ? 1 : 0, out: '', err: e };
      }
      case 'touch': {
        let e = '';
        for (const a of args) { const t = abs(a); if (!m.exists(t) && !m.writeFile(t, '')) e += `touch: cannot create ${a}\n`; }
        return { code: e ? 1 : 0, out: '', err: e };
      }
      case 'rm': {
        const flags = args.filter((a) => a.startsWith('-')).join('');
        const recursive = /r|R/.test(flags);
        const force = flags.includes('f');
        const paths = args.filter((a) => !a.startsWith('-'));
        if (!paths.length) return fail('rm: give it a file name\n');
        let e = '';
        for (const a of paths) {
          const t = abs(a);
          if (t === '/' || t === HOME) { e += `rm: refusing to remove ${a}\n`; continue; }
          if (!m.exists(t)) { if (!force) e += `rm: ${a}: No such file or directory\n`; continue; }
          if (m.isDir(t) && !recursive) { e += `rm: ${a}: is a folder (use rm -r)\n`; continue; }
          if (this.cwd === t || this.cwd.startsWith(t + '/')) this.cwd = HOME;
          m.remove(t, { recursive });
        }
        return { code: e ? 1 : 0, out: '', err: e };
      }
      case 'mv': {
        if (args.length !== 2) return fail('mv: usage: mv FROM TO\n');
        return m.move(abs(args[0]), abs(args[1])) ? out('') : fail(`mv: cannot move ${args[0]}\n`);
      }
      case 'cp': {
        const recursive = args.some((a) => a === '-r' || a === '-R');
        const paths = args.filter((a) => !a.startsWith('-'));
        if (paths.length !== 2) return fail('cp: usage: cp FROM TO\n');
        const from = abs(paths[0]);
        let to = abs(paths[1]);
        if (m.isDir(from) && !recursive) return fail(`cp: ${paths[0]} is a folder (use cp -r)\n`);
        if (m.isDir(to)) to = to + '/' + from.split('/').pop();
        const copy = (src, dst) => {
          if (m.isDir(src)) { m.mkdirp(dst); for (const e of m.list(src)) copy(src + '/' + e.name, dst + '/' + e.name); return true; }
          const data = m.readFile(src);
          return data === null ? false : m.writeFile(dst, new Uint8Array(data));
        };
        return copy(from, to) ? out('') : fail(`cp: cannot copy ${paths[0]}\n`);
      }
      case 'history': {
        const list = this.historyList();
        return out(list.map((l, i) => `${String(i + 1).padStart(4)}  ${l}\n`).join(''));
      }
      case 'whoami': return out('you\n');
      case 'hostname': return out('minigit-demo\n');
      case 'date': return out(new Date().toString() + '\n');
      case 'uname': return out(args.includes('-a') ? 'WebAssembly minigit-demo (the real program, in your browser tab)\n' : 'WebAssembly\n');
      case 'true': return out('');
      case 'false': return { code: 1, out: '', err: '' };
      case 'env': case 'printenv': return out(Object.entries({ ...this.vars, PWD: this.cwd }).map(([k, v]) => `${k}=${v}\n`).join(''));
      case 'export': {
        for (const a of args) { const mm = /^([A-Za-z_]\w*)=(.*)$/s.exec(a); if (mm) this.vars[mm[1]] = mm[2]; }
        return out('');
      }
      case 'unset': for (const a of args) delete this.vars[a]; return out('');
      case 'which': case 'type': {
        let o = ''; let code = 0;
        for (const a of args) { if (COMMANDS.includes(a) || a === 'git') o += `${a} is built into this page\n`; else { o += `${a}: not found\n`; code = 1; } }
        return { code, out: o, err: '' };
      }
      case 'man': return fail(`man: there are no manual pages here. Try:  ${args[0] === 'git' ? 'minigit help' : (args[0] || 'minigit') + ' --help'}   or  help\n`);
      case 'head': case 'tail': {
        let n = 10; const files = [];
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '-n') n = parseInt(args[++i], 10);
          else if (/^-n\d+$/.test(args[i])) n = parseInt(args[i].slice(2), 10);
          else if (/^-\d+$/.test(args[i])) n = parseInt(args[i].slice(1), 10);
          else files.push(args[i]);
        }
        if (!Number.isFinite(n) || n < 0) return fail(`${name}: invalid number of lines\n`);
        const pick = (text) => { const ls = text.split('\n'); if (ls[ls.length - 1] === '') ls.pop(); return (name === 'head' ? ls.slice(0, n) : ls.slice(Math.max(0, ls.length - n))).map((l) => l + '\n').join(''); };
        if (!files.length) return stdin === null ? fail(`${name}: give it a file name\n`) : out(pick(stdin));
        let o = ''; let e = ''; let code = 0;
        for (const f of files) {
          const t = m.readText(abs(f));
          if (t === null) { e += `${name}: ${f}: No such file or directory\n`; code = 1; continue; }
          if (files.length > 1) o += `==> ${f} <==\n`;
          o += pick(t);
        }
        return { code, out: o, err: e };
      }
      case 'tee': {
        const append = args.includes('-a');
        const files = args.filter((a) => !a.startsWith('-'));
        if (stdin === null) return fail('tee: nothing to copy; use it after a pipe, like  ls | tee list.txt\n');
        for (const f of files) m.writeFile(abs(f), stdin, { append });
        return out(stdin);
      }
      case 'diff': {
        const [a, b] = args.filter((x) => !x.startsWith('-'));
        if (!a || !b) return fail('diff: usage: diff FILE1 FILE2\n', 2);
        const ta = m.readText(abs(a)); const tb = m.readText(abs(b));
        if (ta === null) return fail(`diff: ${a}: No such file or directory\n`, 2);
        if (tb === null) return fail(`diff: ${b}: No such file or directory\n`, 2);
        if (ta === tb) return out('');
        const la = ta.split('\n'); const lb = tb.split('\n');
        if (la.at(-1) === '') la.pop();
        if (lb.at(-1) === '') lb.pop();
        const n = la.length; const k = lb.length;
        const dp = Array.from({ length: n + 1 }, () => new Array(k + 1).fill(0));
        for (let i = n - 1; i >= 0; i--) for (let j = k - 1; j >= 0; j--) dp[i][j] = la[i] === lb[j] ? dp[i + 1][j + 1] + 1 : Math.max(dp[i + 1][j], dp[i][j + 1]);
        let i = 0; let j = 0; let o = '';
        while (i < n || j < k) {
          if (i < n && j < k && la[i] === lb[j]) { i++; j++; }
          else if (i < n && (j === k || dp[i + 1][j] >= dp[i][j + 1])) o += `< ${la[i++]}\n`;
          else o += `> ${lb[j++]}\n`;
        }
        return { code: 1, out: o, err: '' };
      }
      case 'xargs': {
        if (stdin === null) return fail('xargs: use it after a pipe, like  ls | xargs cat\n');
        const items = stdin.split(/\s+/).filter(Boolean);
        if (!args.length) return out(items.join(' ') + '\n');
        const r = await this.exec([...args, ...items.map((x) => (/^[\w./-]+$/.test(x) ? x : JSON.stringify(x)))].join(' '));
        const o = r.chunks.filter((c) => c.stream === 'out').map((c) => c.text).join('');
        const e = r.chunks.filter((c) => c.stream === 'err').map((c) => c.text).join('');
        return { code: r.code, out: o, err: e };
      }
      case 'wc': {
        const flags = args.filter((a) => /^-[lwcm]+$/.test(a)).join('');
        const files = args.filter((a) => !/^-[lwcm]+$/.test(a));
        const count = (t) => [t.split('\n').length - (t.endsWith('\n') || t === '' ? 1 : 0), (t.match(/\S+/g) || []).length, new TextEncoder().encode(t).length];
        const fmt = (c, label) => {
          const want = flags ? [flags.includes('l'), flags.includes('w'), flags.includes('c') || flags.includes('m')] : [true, true, true];
          return c.filter((_, i) => want[i]).map((x) => String(x).padStart(want.filter(Boolean).length > 1 ? 7 : 0)).join(' ') + (label ? ' ' + label : '') + '\n';
        };
        if (!files.length) return stdin === null ? fail('wc: give it a file name\n') : out(fmt(count(stdin), ''));
        let o = ''; let e = ''; let code = 0;
        for (const f of files) { const t = m.readText(abs(f)); if (t === null) { e += `wc: ${f}: No such file or directory\n`; code = 1; } else o += fmt(count(t), f); }
        return { code, out: o, err: e };
      }
      case 'sort': {
        const rev = args.includes('-r'); const num = args.includes('-n'); const uniq = args.includes('-u');
        const files = args.filter((a) => !a.startsWith('-'));
        let text = stdin;
        if (files.length) { text = ''; for (const f of files) { const t = m.readText(abs(f)); if (t === null) return fail(`sort: ${f}: No such file or directory\n`); text += t; } }
        if (text === null) return fail('sort: give it a file name\n');
        let ls = text.split('\n'); if (ls[ls.length - 1] === '') ls.pop();
        ls.sort(num ? (a, b) => parseFloat(a) - parseFloat(b) || (a < b ? -1 : a > b ? 1 : 0) : (a, b) => (a < b ? -1 : a > b ? 1 : 0));
        if (rev) ls.reverse();
        if (uniq) ls = ls.filter((l, i) => i === 0 || l !== ls[i - 1]);
        return out(ls.map((l) => l + '\n').join(''));
      }
      case 'uniq': {
        const count = args.includes('-c');
        const files = args.filter((a) => !a.startsWith('-'));
        const text = files.length ? m.readText(abs(files[0])) : stdin;
        if (text === null) return fail(files.length ? `uniq: ${files[0]}: No such file or directory\n` : 'uniq: give it a file name\n');
        const ls = text.split('\n'); if (ls[ls.length - 1] === '') ls.pop();
        const rows = [];
        for (const l of ls) { const last = rows[rows.length - 1]; if (last && last.l === l) last.n++; else rows.push({ l, n: 1 }); }
        return out(rows.map((r) => (count ? String(r.n).padStart(4) + ' ' : '') + r.l + '\n').join(''));
      }
      case 'grep': {
        let ignore = false; let number = false; let invert = false; let countOnly = false; let recursive = false; let fixed = false; let word = false;
        const rest = [];
        for (const a of args) {
          if (/^-[a-zA-Z]+$/.test(a)) { for (const f of a.slice(1)) { if (f === 'i') ignore = true; else if (f === 'n') number = true; else if (f === 'v') invert = true; else if (f === 'c') countOnly = true; else if (f === 'r' || f === 'R') recursive = true; else if (f === 'F') fixed = true; else if (f === 'w') word = true; else if (f === 'E') { /* the same here */ } else return fail(`grep: unknown option -${f}\n`, 2); } }
          else rest.push(a);
        }
        const pattern = rest.shift();
        if (pattern === undefined) return fail('grep: usage: grep [-invcrFw] PATTERN [FILE...]\n', 2);
        let re;
        try { const src = fixed ? pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') : pattern; re = new RegExp(word ? `\\b(?:${src})\\b` : src, ignore ? 'i' : ''); } catch { return fail(`grep: invalid pattern: ${pattern}\n`, 2); }
        const sources = [];
        if (!rest.length) { if (stdin === null) return fail('grep: give it a file name\n', 2); sources.push({ label: null, text: stdin }); }
        const walk = (p, label) => {
          if (m.isDir(p)) { for (const e of m.list(p)) if (!e.name.startsWith('.')) walk(p + '/' + e.name, label + '/' + e.name); }
          else { const t = m.readText(p); if (t !== null) sources.push({ label, text: t }); }
        };
        let e = '';
        for (const f of rest) {
          const p = abs(f);
          if (!m.exists(p)) { e += `grep: ${f}: No such file or directory\n`; continue; }
          if (m.isDir(p)) { if (!recursive) { e += `grep: ${f}: Is a directory\n`; continue; } walk(p, f.replace(/\/+$/, '')); }
          else sources.push({ label: f, text: m.readText(p) });
        }
        const prefix = sources.length > 1 || recursive || rest.length > 1;
        let o = ''; let any = false;
        for (const src of sources) {
          const ls = src.text.split('\n'); if (ls[ls.length - 1] === '') ls.pop();
          let n = 0;
          ls.forEach((l, i) => {
            if (re.test(l) === invert) return;
            n++; any = true;
            if (!countOnly) o += (src.label !== null && prefix ? src.label + ':' : '') + (number ? `${i + 1}:` : '') + l + '\n';
          });
          if (countOnly) o += (src.label !== null && prefix ? src.label + ':' : '') + n + '\n';
        }
        return { code: any || countOnly ? 0 : e ? 2 : 1, out: o, err: e };
      }
      case 'find': {
        let start = '.'; let pat = null; let type = null;
        for (let i = 0; i < args.length; i++) {
          if (args[i] === '-name') pat = args[++i];
          else if (args[i] === '-type') type = args[++i];
          else if (!args[i].startsWith('-')) start = args[i];
        }
        if (!m.exists(abs(start))) return fail(`find: '${start}': No such file or directory\n`);
        const re = pat ? new RegExp('^' + pat.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '.*').replace(/\?/g, '.') + '$') : null;
        const lines = [];
        const walk = (p, shownPath) => {
          const isDir = m.isDir(p);
          const base = shownPath.split('/').pop();
          if ((!re || re.test(base)) && (!type || (type === 'd') === isDir)) lines.push(shownPath);
          if (isDir) for (const e of m.list(p)) walk(p + '/' + e.name, shownPath.replace(/\/$/, '') + '/' + e.name);
        };
        walk(abs(start), start);
        return out(lines.map((l) => l + '\n').join(''));
      }
      case 'tree': {
        const root = abs(args.find((a) => !a.startsWith('-')) || '.');
        if (!m.isDir(root)) return fail('tree: not a folder\n');
        const lines = [args.find((a) => !a.startsWith('-')) || '.'];
        const walk = (p, pre) => {
          const es = (m.list(p) || []).filter((e) => !e.name.startsWith('.'));
          es.forEach((e, i) => { const lastOne = i === es.length - 1; lines.push(pre + (lastOne ? '└── ' : '├── ') + e.name + (e.dir ? '/' : '')); if (e.dir) walk(p + '/' + e.name, pre + (lastOne ? '    ' : '│   ')); });
        };
        walk(root, '');
        return out(lines.join('\n') + '\n');
      }
      case 'basename': return args.length ? out(args[0].replace(/\/+$/, '').split('/').pop() + '\n') : fail('basename: give it a path\n');
      case 'dirname': return args.length ? out((args[0].replace(/\/+$/, '').split('/').slice(0, -1).join('/') || (args[0].startsWith('/') ? '/' : '.')) + '\n') : fail('dirname: give it a path\n');
      case 'sleep': return out('');
      case 'seq': { const [a, b] = args.length === 1 ? [1, +args[0]] : [+args[0], +args[1]]; let o = ''; for (let i = a; i <= b && i - a < 10000; i++) o += i + '\n'; return out(o); }
      case 'clear': result.clear = true; return out('');
      case 'reset': result.reset = true; return out('');
      case 'help': return out(HELP);
      case 'vi': case 'vim': case 'nano': case 'code': case 'edit':
        return fail(`${name}: there is no editor here. Write a file with:  echo "some text" > file.txt\n`, 127);
      case 'exit': case 'logout': return fail('This is a sandbox you cannot leave. Type  reset  to start over.\n');
      default: return fail(`${name}: command not found. Type  help  to see what is here.\n`, 127);
    }
  }

  /** Tab completion for the text before the cursor. @returns {{text:string, options:string[]}} */
  complete(before) {
    const m = /^(.*?)([^\s]*)$/s.exec(before);
    const head = m[1]; const word = m[2];
    const words = head.trim() ? head.trim().split(/\s+/) : [];
    let candidates = [];
    if (words.length === 0) candidates = COMMANDS;
    else if (words.length === 1 && (words[0] === 'minigit' || words[0] === 'git')) candidates = SUBCOMMANDS;
    else {
      const slash = word.lastIndexOf('/');
      const dirPart = slash === -1 ? '' : word.slice(0, slash + 1);
      const list = this.machine.list(resolvePath(this.cwd, dirPart || '.')) || [];
      candidates = list.filter((e) => !e.name.startsWith('.') || word.slice(slash + 1).startsWith('.')).map((e) => dirPart + e.name + (e.dir ? '/' : ''));
    }
    const hits = candidates.filter((c) => c.startsWith(word));
    if (!hits.length) return { text: before, options: [] };
    let common = hits[0];
    for (const h of hits) { while (!h.startsWith(common)) common = common.slice(0, -1); }
    const done = hits.length === 1 && !hits[0].endsWith('/') ? common + ' ' : common;
    return { text: head + done, options: hits.length > 1 ? hits : [] };
  }
}

export const HELP = `minigit demo. Type minigit commands, or use these to make files:

  echo "text" > file.txt     write a file      (>> adds a line)
  cat file.txt               show a file       (-n numbers the lines)
  ls -l  cd  pwd  mkdir -p  rm -r  mv  cp -r  touch  find  tree
  grep -n  head  tail  wc  sort  uniq    (work on files, or after a |)
  minigit log --oneline | head -n 3      pipes, && , || and ; all work
  NAME=value  export  env  $NAME         variables
  history  !!  !3                        what you typed, and run it again
  git status                             runs minigit, with a note
  clear                                  clear the screen
  reset                                  throw everything away and start again

  minigit help               every minigit command
  Tab completes, Up and Down walk through earlier commands.
`;
