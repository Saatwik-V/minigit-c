// minigit.js - runs the real minigit program (C compiled to WebAssembly) against an in-memory file system.
// Works in the browser and in Node (the tests use it), so both exercise exactly the same code.
import { WASI, Fd, File, Directory, OpenFile, PreopenDirectory, ConsoleStdout } from '@bjorn3/browser_wasi_shim';

const enc = new TextEncoder();
const dec = new TextDecoder();

/** A throwaway computer: one in-memory folder tree plus the compiled minigit program. */
export class Machine {
  /** @param {WebAssembly.Module} module compiled minigit.wasm */
  constructor(module) {
    this.module = module;
    this.root = new Directory(new Map());
    this.author = 'You <you@example.com>';
    /** Extra environment for the next run; the page uses it to pin the commit clock so a replay gives the same ids. */
    this.env = (args) => ({});
  }

  // ── file system helpers (plain JS over the same tree the program sees) ────────────────────────────────────────────
  /** Split "/a/b" into ["a","b"]; the path must already be absolute and normalised. */
  static parts(path) { return path.split('/').filter(Boolean); }

  /** @returns {Directory|File|null} */
  lookup(path) {
    let node = this.root;
    for (const part of Machine.parts(path)) {
      if (!(node instanceof Directory)) return null;
      node = node.contents.get(part);
      if (!node) return null;
    }
    return node;
  }
  exists(path) { return this.lookup(path) !== null; }
  isDir(path) { return this.lookup(path) instanceof Directory; }
  isFile(path) { return this.lookup(path) instanceof File; }

  mkdirp(path) {
    let node = this.root;
    for (const part of Machine.parts(path)) {
      let next = node.contents.get(part);
      if (!next) { next = new Directory(new Map()); next.parent = node; node.contents.set(part, next); }
      else if (!(next instanceof Directory)) return false;
      node = next;
    }
    return true;
  }
  /** Write a text or byte file, creating missing parent folders. Returns false if a parent is a file. */
  writeFile(path, data, { append = false } = {}) {
    const parts = Machine.parts(path);
    const name = parts.pop();
    if (!name || !this.mkdirp('/' + parts.join('/'))) return false;
    const dir = this.lookup('/' + parts.join('/'));
    const bytes = typeof data === 'string' ? enc.encode(data) : data;
    const existing = dir.contents.get(name);
    if (existing instanceof Directory) return false;
    if (existing && append) {
      const joined = new Uint8Array(existing.data.length + bytes.length);
      joined.set(existing.data); joined.set(bytes, existing.data.length);
      existing.data = joined;
    } else if (existing) existing.data = new Uint8Array(bytes);
    else dir.contents.set(name, new File(bytes));
    return true;
  }
  readFile(path) { const f = this.lookup(path); return f instanceof File ? f.data : null; }
  readText(path) { const b = this.readFile(path); return b === null ? null : dec.decode(b); }
  /** Names in a folder, sorted, folders first. */
  list(path) {
    const dir = this.lookup(path);
    if (!(dir instanceof Directory)) return null;
    return [...dir.contents.entries()]
      .map(([name, node]) => ({ name, dir: node instanceof Directory }))
      .sort((a, b) => (a.dir === b.dir ? a.name.localeCompare(b.name) : a.dir ? -1 : 1));
  }
  remove(path, { recursive = false } = {}) {
    const parts = Machine.parts(path);
    const name = parts.pop();
    const dir = this.lookup('/' + parts.join('/'));
    if (!name || !(dir instanceof Directory)) return false;
    const node = dir.contents.get(name);
    if (!node) return false;
    if (node instanceof Directory && node.contents.size && !recursive) return false;
    return dir.contents.delete(name);
  }
  /** Move or rename; refuses to overwrite a folder. */
  move(from, to) {
    const src = this.lookup(from);
    if (!src) return false;
    let dest = to;
    if (this.isDir(to)) dest = to.replace(/\/$/, '') + '/' + Machine.parts(from).pop();
    if (this.isDir(dest)) return false;
    const dparts = Machine.parts(dest);
    const dname = dparts.pop();
    if (!this.mkdirp('/' + dparts.join('/'))) return false;
    const ddir = this.lookup('/' + dparts.join('/'));
    if (src instanceof Directory) src.parent = ddir;
    ddir.contents.set(dname, src);
    this.remove(from);
    return true;
  }

  // ── running the program ───────────────────────────────────────────────────────────────────────────────────────────
  /**
   * Run `minigit <args>` as if started in `cwd`.
   * @returns {{code:number, out:string, err:string, mixed:{stream:'out'|'err', text:string}[]}}
   */
  async run(args, cwd = '/', extraEnv = {}) {
    const mixed = [];
    const sink = (stream) => new ConsoleStdout((bytes) => mixed.push({ stream, text: dec.decode(bytes, { stream: false }) }));
    const stdin = new OpenFile(new File(new Uint8Array(0)));
    const fds = [stdin, sink('out'), sink('err'), new PreopenDirectory('/', this.root.contents)];
    const env = [`MG_CWD=${cwd}`, `PWD=${cwd}`, `MINIGIT_AUTHOR=${this.author}`, ...Object.entries({ ...this.env(args), ...extraEnv }).map(([k, v]) => `${k}=${v}`)];
    const wasi = new WASI(['minigit', ...args], env, fds, { debug: false });
    const instance = await WebAssembly.instantiate(this.module, { wasi_snapshot_preview1: wasi.wasiImport });
    let code;
    try { code = wasi.start(instance); }
    catch (e) { return { code: 70, out: '', err: `minigit stopped unexpectedly (${e && e.message ? e.message : e})\n`, mixed: [] }; }
    const join = (stream) => mixed.filter((m) => m.stream === stream).map((m) => m.text).join('');
    return { code, out: join('out'), err: join('err'), mixed };
  }
}

/** Compile the wasm bytes once; reuse the Module for every command. */
export async function loadModule(source) {
  if (source instanceof WebAssembly.Module) return source;
  if (typeof source === 'string') {
    const res = await fetch(source);
    if (!res.ok) throw new Error(`could not load ${source} (${res.status})`);
    if (WebAssembly.compileStreaming && res.headers.get('content-type') === 'application/wasm') return WebAssembly.compileStreaming(res);
    return WebAssembly.compile(await res.arrayBuffer());
  }
  return WebAssembly.compile(source);
}
