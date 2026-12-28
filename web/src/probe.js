// probe.js - the hero: type some text, see the name minigit gives it.
// The name comes from the real program (add + ls-files -s) running on a scratch in-memory folder.
import { Machine } from './minigit.js';

/** Parse `ls-files -s` output ("100644 <id> <path>") and return the id for `path`, or null. */
export function blobIdFrom(out, path) {
  for (const line of out.split('\n')) {
    const m = /^\d+ ([0-9a-f]{64}) (.+)$/.exec(line);
    if (m && m[2] === path) return m[1];
  }
  return null;
}

/** Compare two ids position by position. `before` may be null (nothing to compare with yet). */
export function diffIds(before, after) {
  const changed = [];
  let n = 0;
  for (let i = 0; i < after.length; i++) {
    const c = !!before && before[i] !== after[i];
    changed.push(c);
    if (c) n++;
  }
  return { changed, count: n };
}

/** A scratch repository that names whatever text it is given. */
export class Probe {
  constructor(module) { this.machine = new Machine(module); this.ready = null; }

  async #init() {
    if (!this.ready) this.ready = (async () => { this.machine.mkdirp('/p'); await this.machine.run(['init'], '/p'); })();
    return this.ready;
  }

  /** @returns {Promise<string>} the 64-hex name minigit gives a file holding exactly `text` */
  async name(text) {
    await this.#init();
    this.machine.writeFile('/p/notes.txt', text);
    const add = await this.machine.run(['add', 'notes.txt'], '/p');
    if (add.code !== 0) throw new Error(add.err.trim() || 'minigit add failed');
    const ls = await this.machine.run(['ls-files', '-s'], '/p');
    const id = blobIdFrom(ls.out, 'notes.txt');
    if (!id) throw new Error('minigit gave no name');
    return id;
  }
}
