// objects.js - reading the object store the program wrote. No DOM.

/** Every object in the repository at `root`, as 64-character ids, straight from .minigit/objects. */
export function listObjects(machine, root) {
  const base = root + '/.minigit/objects';
  const ids = [];
  for (const d of machine.list(base) || []) {
    if (!d.dir) continue;
    for (const f of machine.list(base + '/' + d.name) || []) {
      const id = d.name + f.name;
      if (!f.dir && /^[0-9a-f]{64}$/.test(id)) ids.push(id);
    }
  }
  return ids;
}

export const objectPath = (root, id) => `${root}/.minigit/objects/${id.slice(0, 2)}/${id.slice(2)}`;

/** Flip one bit of a stored object. Calling it again with the same id puts it back. */
export function flipBit(machine, root, id) {
  const bytes = machine.readFile(objectPath(root, id));
  if (!bytes || !bytes.length) return false;
  bytes[bytes.length - 1] ^= 1;
  return true;
}

/** The two versions inside the first conflict block of a file, or null if there is none. */
export function parseConflict(text) {
  const m = /^<{7} (.*)\n([\s\S]*?)^={7}\n([\s\S]*?)^>{7} (.*)$/m.exec(text || '');
  return m ? { oursName: m[1], ours: m[2], theirs: m[3], theirsName: m[4] } : null;
}

/** A string that changes whenever any file, folder or byte on the machine changes. */
export function fingerprint(machine, dir = '/') {
  let out = '';
  for (const e of machine.list(dir) || []) {
    const path = (dir === '/' ? '' : dir) + '/' + e.name;
    out += e.dir ? `${path}/\n${fingerprint(machine, path)}` : `${path}:${machine.readFile(path).join(',')}\n`;
  }
  return out;
}

/**
 * A commit clock for `machine.env`. It advances only when a commit or a merge runs, so looking at the repository (status,
 * log, cat-file) never changes which ids the next commit gets, and replaying the same commands gives the same ids.
 */
export function commitClock(start) {
  let n = 0;
  return (args) => (args[0] === 'commit' || args[0] === 'merge' ? { MINIGIT_DATE: start + n++ } : {});
}
