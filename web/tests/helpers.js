import { readFileSync } from 'node:fs';
import { Machine, loadModule } from '../src/minigit.js';
import { Shell } from '../src/shell.js';

/** MINIGIT_WASM lets CI point the suite at a freshly built binary; by default it tests the one the site ships. */
export const wasmPath = process.env.MINIGIT_WASM || new URL('../public/minigit.wasm', import.meta.url).pathname;
export const wasmBytes = readFileSync(wasmPath);
export const moduleP = loadModule(wasmBytes);

/** A fresh machine with the demo folder and a shell inside it. */
export async function fresh() {
  const machine = new Machine(await moduleP);
  machine.mkdirp('/demo');
  return { machine, shell: new Shell(machine) };
}
/** Run a shell line and return everything it printed, stdout and stderr together. */
export async function sh(shell, line) {
  const r = await shell.exec(line);
  return { ...r, text: r.chunks.map((c) => c.text).join('') };
}
