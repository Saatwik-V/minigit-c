# minigit in the browser

The demo site: the real minigit program, compiled from the unmodified C sources in `../src` to WebAssembly, running
on an in-memory file system. Every command you type starts the program fresh; nothing is uploaded or saved.

```
web/
  public/minigit.wasm   the compiled program (built by wasm/build.sh, committed because Vercel has no zig)
  wasm/                 build.sh, plus compat.c/.h: mkstemp, fchmod and fsync, which WebAssembly's libc lacks
  src/minigit.js        runs the wasm with an in-memory WASI file system (also used by the tests, in Node)
  src/shell.js          a tiny shell: echo, cat, ls, cd, mkdir, rm, mv, cp and minigit
  src/repo.js           parses `log --parents` and `status`, lays out the commit graph
  src/probe.js          the name minigit gives any text (add + ls-files -s on a scratch folder)
  src/hero.js           the first screen
  src/story.js          which tour steps should have run for what is on screen (pure, tested)
  src/tour.js           the eight steps: real commands
  src/stage.js          history graph, object store, files, conflict view and object inspector
  src/graph.js          the graph as SVG plus labels
  src/terminal.js       the terminal
  src/objects.js        reading the object store, the commit clock, the one-bit tamper (pure, tested)
  src/motion.js         the character roll and the spring
  src/proof.js          loads the recorded test output behind each number
  src/evidence/         copies of ../docs/results/ (a test keeps them identical)
  src/main.js           wires the above together
  tests/                node --test; includes a parity test against a real disk
```

When `docs/results/test-run.txt` or `mutation-check.txt` changes, copy it into `src/evidence/` and update the numbers in
`index.html`; `npm test` fails until they agree.

## Run it

```bash
cd web
npm ci
npm run dev        # http://localhost:5173
npm test           # parsers, shell, story logic, the whole tour, parity with a real disk, names checked against real Git, page numbers
npm run build      # static site in dist/
```

## Rebuild the WebAssembly file

```bash
pip install ziglang==0.17.1
bash web/wasm/build.sh
```

The output is not byte-for-byte reproducible, so CI builds a fresh binary from `src/`, runs the web tests against it,
and also runs them against the committed one.

## What is different from the native build

WebAssembly (WASI) has no file permission bits or symlinks, and there is no disk to `fsync`. The repository's own shell
integration tests, run against this build, pass except for the checks about the executable bit and symlink targets.
Everything else, including the SHA-256 object store and the three-way merge, is the same code.

## Deploying (Vercel, free Hobby plan)

Import the repository, set **Root Directory** to `web`. The framework preset is Vite; build command `npm run build`,
output directory `dist`. No environment variables are needed.
