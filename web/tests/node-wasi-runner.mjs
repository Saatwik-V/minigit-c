// Reference host for the parity test: runs minigit.wasm under Node's own WASI against a real directory.
// usage: node node-wasi-runner.mjs <wasm> <host-dir-mapped-to-/> <args...>
import { WASI } from 'node:wasi';
import { readFileSync } from 'node:fs';

const [, , wasmPath, dir, ...args] = process.argv;
const wasi = new WASI({
  version: 'preview1',
  args: ['minigit', ...args],
  env: { MG_CWD: '/demo', MINIGIT_AUTHOR: process.env.MINIGIT_AUTHOR, MINIGIT_DATE: process.env.MINIGIT_DATE },
  preopens: { '/': dir },
  returnOnExit: true,
});
const instance = await WebAssembly.instantiate(new WebAssembly.Module(readFileSync(wasmPath)), wasi.getImportObject());
process.exitCode = wasi.start(instance);
