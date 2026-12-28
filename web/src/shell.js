// shell.js - a very small shell for the demo: enough to make files and run `minigit`. Pure logic over a Machine, no DOM.
const HOME = '/demo';

export const COMMANDS = ['minigit', 'ls', 'cat', 'echo', 'printf', 'pwd', 'cd', 'mkdir', 'touch', 'rm', 'mv', 'cp', 'clear', 'help', 'reset'];
export const SUBCOMMANDS = ['init', 'add', 'status', 'commit', 'log', 'diff', 'branch', 'checkout', 'merge', 'tag', 'cat-file', 'fsck', 'gc', 'ls-files', 'rev-parse', 'help'];

/** Split a command line into words and operators. Understands '...', "..." and backslash. */
export function tokenize(line) {
  const tokens = [];
  let cur = null;
  let quoted = false;
  const push = () => { if (cur !== null) { tokens.push({ t: 'word', v: cur, quoted }); cur = null; quoted = false; } };
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (c === "'") {
      const end = line.indexOf("'", i + 1);
      if (end === -1) throw new Error('unterminated quote');
      cur = (cur ?? '') + line.slice(i + 1, end); quoted = true; i = end;
    } else if (c === '"') {
      let j = i + 1; let s = '';
      while (j < line.length && line[j] !== '"') {
        if (line[j] === '\\' && j + 1 < line.length && '"\\$`'.includes(line[j + 1])) { s += line[j + 1]; j += 2; } else s += line[j++];
      }
      if (j >= line.length) throw new Error('unterminated quote');
      cur = (cur ?? '') + s; quoted = true; i = j;
    } else if (c === '\\' && i + 1 < line.length) { cur = (cur ?? '') + line[++i]; }
    else if (c === ' ' || c === '\t') push();
    else if (c === '&' && line[i + 1] === '&') { push(); tokens.push({ t: 'op', v: '&&' }); i++; }
    else if (c === ';') { push(); tokens.push({ t: 'op', v: ';' }); }
    else if (c === '|') { push(); tokens.push({ t: 'op', v: '|' }); }
    else if (c === '>') { push(); if (line[i + 1] === '>') { tokens.push({ t: 'op', v: '>>' }); i++; } else tokens.push({ t: 'op', v: '>' }); }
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

function escapes(s) {
  return s.replace(/\\(n|t|\\)/g, (_, c) => (c === 'n' ? '\n' : c === 't' ? '\t' : '\\'));
}

export class Shell {
  /** @param {import('./minigit.js').Machine} machine */
  constructor(machine) {
    this.machine = machine;
    this.cwd = HOME;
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

  /**
   * Run one line. Returns the output in order, plus flags for things only the page can do.
   * @returns {Promise<{chunks:{stream:'out'|'err',text:string}[], clear?:boolean, reset?:boolean, ranMinigit?:boolean}>}
   */
  async exec(line) {
    const result = { chunks: [], ranMinigit: false };
    const say = (stream, text) => { if (text) result.chunks.push({ stream, text }); };
    let tokens;
    try { tokens = tokenize(line); } catch (e) { say('err', `sh: ${e.message}\n`); return result; }
    if (tokens.some((t) => t.t === 'op' && t.v === '|')) { say('err', 'sh: pipes are not supported in this demo shell\n'); return result; }

    // split into commands on && and ;
    const groups = [];
    let cur = [];
    let join = ';';
    for (const t of tokens) {
      if (t.t === 'op' && (t.v === '&&' || t.v === ';')) { groups.push({ words: cur, join }); cur = []; join = t.v; }
      else cur.push(t);
    }
    groups.push({ words: cur, join });

    let code = 0;
    for (const g of groups) {
      if (g.join === '&&' && code !== 0) continue;
      if (!g.words.length) continue;
      // peel off a trailing redirection
      let redirect = null;
      const ops = g.words.findIndex((t) => t.t === 'op');
      let words = g.words;
      if (ops !== -1) {
        const op = g.words[ops];
        const target = g.words[ops + 1];
        if (!target || target.t !== 'word' || g.words.length > ops + 2) { say('err', `sh: syntax error near '${op.v}'\n`); code = 2; continue; }
        redirect = { mode: op.v, path: resolvePath(this.cwd, target.v) };
        words = g.words.slice(0, ops);
      }
      const args = [];
      for (const w of words) {
        if (w.t !== 'word') continue;
        if (w.quoted) args.push(w.v); else args.push(...this.glob(w.v, this.cwd));
      }
      const name = args.shift();
      const r = await this.run(name, args, result);
      code = r.code;
      if (redirect && r.chunks) {
        r.out = r.chunks.filter((c) => c.stream === 'out').map((c) => c.text).join('');
        r.err = r.chunks.filter((c) => c.stream === 'err').map((c) => c.text).join('');
        r.chunks = null;
      }
      if (redirect) {
        if (!this.machine.writeFile(redirect.path, r.out, { append: redirect.mode === '>>' })) { say('err', `sh: cannot write ${redirect.path}\n`); code = 1; }
        say('err', r.err);
      } else { say('out', r.out); say('err', r.err); }
      if (r.chunks) result.chunks.push(...r.chunks);
    }
    result.code = code;
    return result;
  }

  async run(name, args, result) {
    const m = this.machine;
    const out = (s) => ({ code: 0, out: s, err: '' });
    const fail = (s, code = 1) => ({ code, out: '', err: s });
    const abs = (p) => resolvePath(this.cwd, p);
    switch (name) {
      case 'minigit': {
        const r = await m.run(args, this.cwd);
        result.ranMinigit = true;
        // keep the real order of stdout and stderr lines
        return { code: r.code, out: '', err: '', chunks: r.mixed.map((c) => ({ stream: c.stream, text: c.text })) };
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
        if (!args.length) return fail('cat: give it a file name\n');
        let o = ''; let e = ''; let code = 0;
        for (const a of args) {
          if (m.isDir(abs(a))) { e += `cat: ${a}: Is a directory\n`; code = 1; continue; }
          const t = m.readText(abs(a));
          if (t === null) { e += `cat: ${a}: No such file or directory\n`; code = 1; } else o += t;
        }
        return { code, out: o, err: e };
      }
      case 'ls': {
        const flags = args.filter((a) => a.startsWith('-')).join('');
        const all = flags.includes('a');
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
          const names = list.filter((x) => all || !x.name.startsWith('.')).map((x) => (x.dir ? x.name + '/' : x.name));
          o += names.length ? names.join('  ') + '\n' : '';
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
      case 'clear': result.clear = true; return out('');
      case 'reset': result.reset = true; return out('');
      case 'help': return out(HELP);
      case 'git': return fail('git: this demo only has minigit. Try:  minigit status\n', 127);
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
    else if (words.length === 1 && words[0] === 'minigit') candidates = SUBCOMMANDS;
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
  cat file.txt               show a file
  ls  cd  pwd  mkdir  rm  mv  cp  touch
  clear                      clear the screen
  reset                      throw everything away and start again

  minigit help               every minigit command
  Tab completes, Up and Down walk through earlier commands.
`;
