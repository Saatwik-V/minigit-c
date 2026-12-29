// lab.js - the small helpers every section uses to drive the real minigit program. No DOM.
import { Machine } from './minigit.js';
import { commitClock } from './objects.js';

/** One fixed commit time for the "save" section, so the same note gets the same name on every computer. */
export const PIN = 1798500000;
const pinned = () => (args) => (args[0] === 'commit' || args[0] === 'merge' ? { MINIGIT_DATE: PIN } : {});

export const DIR = '/demo';

/** A fresh in-memory computer with a /demo folder. `clock` is 'pinned' (every commit at PIN) or 'ticking' (one second apart). */
export function makeMachine(module, clock = 'pinned') {
  const m = new Machine(module);
  m.env = clock === 'pinned' ? pinned() : commitClock(PIN);
  m.mkdirp(DIR);
  return m;
}

/** Run `minigit <args>` in /demo. */
export const mg = (m, ...args) => m.run(args, DIR);

/** The text of a command line as the page shows it. */
export const shown = (args) => 'minigit ' + args.map((a) => (/[\s"']/.test(a) ? JSON.stringify(a) : a)).join(' ');

export const NOTE_FILE = 'note.txt';
export const LIST_FILE = 'list.txt';
export const LIST_TEXT = 'milk\neggs\n';

/** Make a repository with one commit holding the note and a small list. Everything is the real program's work. */
export async function saveNote(module, text) {
  const m = makeMachine(module);
  m.writeFile(`${DIR}/${NOTE_FILE}`, text + '\n');
  m.writeFile(`${DIR}/${LIST_FILE}`, LIST_TEXT);
  const steps = [['init'], ['add', '.'], ['commit', '-m', 'Save a note']];
  for (const s of steps) {
    const r = await mg(m, ...s);
    if (r.code !== 0) throw new Error(r.err || `minigit ${s[0]} failed`);
  }
  const id = (await mg(m, 'rev-parse', 'HEAD')).out.trim();
  return { m, id };
}

/** Just the name a note would get, from a throwaway computer. */
export async function nameFor(module, text) {
  return (await saveNote(module, text)).id;
}

/** How many of the 64 characters differ, and which positions. */
export function diffChars(a, b) {
  const at = [];
  for (let i = 0; i < 64; i++) if (a[i] !== b[i]) at.push(i);
  return at;
}

/**
 * The objects a save is made of, read through `minigit cat-file`: the commit, its folder (tree) and the files in it.
 * @returns {Promise<{id:string,type:'commit'|'tree'|'blob',title:string,note:string,name?:string}[]>}
 */
export async function readSave(m, headId) {
  const commit = (await mg(m, 'cat-file', '-p', headId)).out;
  const treeId = /^tree ([0-9a-f]{64})/m.exec(commit)[1];
  const message = commit.split('\n\n')[1]?.trim() || '';
  const list = [{ id: headId, type: 'commit', name: message, depth: 0 }, { id: treeId, type: 'tree', name: 'folder', depth: 1 }];
  const tree = (await mg(m, 'cat-file', '-p', treeId)).out;
  for (const line of tree.split('\n')) {
    const e = /^(\d+) blob ([0-9a-f]{64})\t(.+)$/.exec(line);
    if (e) list.push({ id: e[2], type: 'blob', name: e[3], depth: 2 });
  }
  return list;
}

/** Copy every file of one machine into a new one, so a section can wreck its copy and leave the original alone. */
export function cloneMachine(module, from, clock = 'pinned') {
  const to = makeMachine(module, clock);
  const walk = (dir) => {
    for (const e of from.list(dir) || []) {
      const p = (dir === '/' ? '' : dir) + '/' + e.name;
      if (e.dir) { to.mkdirp(p); walk(p); } else to.writeFile(p, new Uint8Array(from.readFile(p)));
    }
  };
  walk('/');
  return to;
}

/** Git's own formula for a file's name in a SHA-256 repository: sha256("blob <size>\0" + contents). Done by the browser. */
export async function gitBlobName(text) {
  const body = new TextEncoder().encode(text);
  const head = new TextEncoder().encode(`blob ${body.length}\0`);
  const all = new Uint8Array(head.length + body.length);
  all.set(head); all.set(body, head.length);
  const digest = await crypto.subtle.digest('SHA-256', all);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/** The name minigit gives a file's contents, taken from the index after a real `minigit add`. */
export async function minigitBlobName(module, text) {
  const m = makeMachine(module);
  m.writeFile(`${DIR}/f.txt`, text);
  await mg(m, 'init');
  await mg(m, 'add', 'f.txt');
  const r = await mg(m, 'ls-files', '-s');
  return /^\d+ ([0-9a-f]{64}) f\.txt$/m.exec(r.out)?.[1] ?? '';
}
