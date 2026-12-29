<picture>
  <source media="(max-width: 640px)" srcset="docs/assets/banner-phone.svg">
  <img src="docs/assets/banner.svg" width="100%" alt="minigit: a small Git-style version control system written in C">
</picture>

<p align="center">
<br>
<b>Born in an OS course</b> &nbsp;·&nbsp; PES University &nbsp;·&nbsp; extended into a tested, documented tool &nbsp;·&nbsp; <a href="docs/README.md">Read the docs</a>
</p>

## What it is

minigit is a version control system in about 5,000 lines of C with no dependencies.
It keeps history the way Git does: every file, directory and commit is an object
named by the SHA-256 of its content, branches are small files pointing at commits,
and history is a graph. It started as the object store, index and commit code of
a PES University OS lab ("PES-VCS") and was then rebuilt and extended: real
`status`, branches, checkout, diff, three-way merge, fsck and gc, with a test
suite that compares it against real Git.

<picture>
  <source media="(max-width: 640px)" srcset="docs/assets/flow-phone.svg">
  <img src="docs/assets/flow.svg" width="100%" alt="Objects, trees, index, commit, then log and refs">
</picture>

## Try it in your browser

**[minigit-demo.vercel.app](https://minigit-demo.vercel.app)** runs this program in your browser: the C sources in `src/`, unchanged,
compiled to WebAssembly with `zig cc`, working on an in-memory folder. It is six short hands-on sections, one idea each:

| Section | What you do | What runs |
|---|---|---|
| Save | Write a note and save it; change one letter and watch about three quarters of the 64-character name change | `init`, `add`, `commit` |
| Inside | Open the commit, the folder and the files your save is made of | `cat-file -p` |
| Branch | Branch, change the same line on both sides, merge, and settle the conflict yourself | `checkout -b`, `merge`, `log --parents` |
| Break it | Click any byte of a stored file to flip a bit, or delete it, then ask minigit to check | `fsck` |
| Terminal | A real shell in an empty folder: pipes, redirects, `$(...)`, history with `!!`, `grep`, `diff` and the real `minigit` | everything |
| Proof | Type any text: minigit's name for it is compared with Git's formula computed in your browser; the test numbers open to the recorded output | `add`, `ls-files -s` |

Nothing is uploaded or saved. A "Guide me" tour walks through the page, and the arrow keys move between sections.
(`git hash-object` in SHA-256 mode gives the same names; `web/tests/lab.test.js` checks this against real Git when it is installed.)

<a href="https://minigit-demo.vercel.app"><img src="docs/assets/web-demo.webp" width="100%" alt="The minigit browser demo: the headline Git, rebuilt in C, a note saved as Buy oat milk, and the 64-cell colour fingerprint of its name with 62 of 64 characters changed after adding one letter"></a>

<sub>The first section after changing `Buy oat milk` to `Buy oat milkk`: 62 of the 64 characters of the name differ. Two differences from the native build: WebAssembly has no file permission bits or symlinks, and `fsync` does nothing because there is no disk. How it is built and tested: [web/README.md](web/README.md).</sub>

<a href="https://minigit-demo.vercel.app"><img src="docs/assets/web-stages.webp" width="100%" alt="Four sections of the demo: the objects in a save, a merge conflict being settled, a damaged object found by fsck, and the proof section with the test numbers"></a>

<sub>Inside, Branch, Break it and Proof.</sub>

## Watch the walkthrough

https://github.com/user-attachments/assets/16d0b423-8ce2-44bd-8ee0-52bf3b2acae8

<sub>About 90 seconds: the problem, the approach, how it fits together, then proof from the tests that compare minigit with real Git.</sub>

### The browser demo

https://github.com/user-attachments/assets/452716a5-629f-4020-8742-3ec8c34a8e9d

<sub>About 56 seconds, no sound, a screen recording of the live page: save a note and change one letter, open the stored objects, merge and settle a conflict, damage a file and let `fsck` find it, then the terminal and the proof section.</sub>

## What it can do

| | |
|---|---|
| **Record history** | `init`, `add`, `commit`, `status`, `log` (`--oneline --parents --all -n`), `.minigitignore` |
| **Look inside** | `cat-file`, `ls-files`, `rev-parse` (understands `HEAD~2`, `main^2`, unique hash prefixes), `diff` (working tree, `--cached`, or two commits) |
| **Branch** | `branch`, `tag`, `checkout` (branches, commits, detached HEAD) that refuses to overwrite your uncommitted work |
| **Combine** | `merge`: fast-forward or true three-way merge, conflict markers, resolve with `add`, `commit`, or `merge --abort` |
| **Keep it healthy** | `fsck` verifies every object, link and ref; `gc` deletes unreachable objects (mark and sweep, `--dry-run`) |

Object bytes match Git's SHA-256 format, so the same content gives the same commit
id in minigit and in `git init --object-format=sha256` (tested, see below).

## Quick start

Needs a C compiler, `make` and `python3` (for two tests). No OpenSSL, no Homebrew packages.

```bash
git clone https://github.com/Saatwik-V/minigit-c.git && cd minigit-c
make                      # builds build/minigit with -Wall -Wextra -Wpedantic -Werror
make test                 # unit + integration + Python tests
make demo                 # a scripted tour (the saved output is docs/results/demo.txt)
make install PREFIX=$HOME/.local
```

Then, in any folder:

```console
$ minigit init
$ echo hello > a.txt && minigit add a.txt && minigit commit -m "first"
$ minigit checkout -b feature        # work on a branch
$ minigit diff                       # see changes
$ minigit checkout main && minigit merge feature
$ minigit log --oneline --all
```

Step-by-step instructions for Ubuntu and for macOS (Apple Silicon), including how to
run single tests and the sanitizer build: [docs/03-build-run-test.md](docs/03-build-run-test.md).

<details>
<summary>A real session: a merge conflict, resolved (from <code>docs/results/demo.txt</code>)</summary>

```console
$ minigit merge left
CONFLICT (content): Merge conflict in notes.txt
Automatic merge failed; fix the conflicts, 'minigit add' each file, then 'minigit commit'.
(Or give up with 'minigit merge --abort'.)
(exit status 1)

$ cat notes.txt
<<<<<<< HEAD
MAIN
=======
LEFT
>>>>>>> left
line two, edited on main
...
$ minigit commit -m "refused while the conflict is unresolved"
error: you have unresolved merge conflicts:
    notes.txt
Fix them, run 'minigit add <file>' for each, then commit again.
(exit status 1)
```

</details>

## How it is tested

The tests are the main quality claim of this project. Five layers, each catching what the others cannot:

| Layer | What | Command |
|---|---|---|
| Unit tests | 13 C programs, one per module, including malformed and hostile input | `make test-unit` |
| Integration tests | 5 shell scripts drive the real binary: exit codes, messages, a full branch/merge/gc story | `make test-integration` |
| Differential test | same content in minigit and in **real Git** (SHA-256 mode): object ids, diffs, merged trees and conflict output must be identical | `tests/py_vs_git.py` |
| Fuzzing | seeded random round-trips and mutated bytes for every parser; random command sequences checked against a model | `tests/test_fuzz.c`, `tests/py_model_fuzz.py` |
| Sanitizers | the whole suite under AddressSanitizer and UBSan, with leak checking | `make test-asan` |

Plus `python3 scripts/mutation-check.py`, which breaks the code on purpose in 16
ways and checks that the tests notice.

### Measured results

Everything below was run on Ubuntu 24.04 (x86-64, gcc 13.3 and clang 18.1, git 2.43);
the raw output is in [docs/results/](docs/results/). macOS (Apple Silicon) is tested by GitHub Actions on every push, not on a laptop by hand (see Limitations).

| Check | Result |
|---|---|
| `make test` (gcc and clang) | 68,156 unit + 359 integration + 5,418 Python checks, 0 failed |
| `make test-asan` (gcc) | same suite under ASan + UBSan: 0 failed, no sanitizer report |
| Differential test vs git 2.43 | 1,295 comparisons, 0 differences (also seeds 1-5 and 99) |
| Mutation check | 16 of 16 injected bugs caught |
| Builds | warning-free at `-O0 -O1 -O2 -O3 -Os` with gcc and clang |

Bugs found by the new tests and tools, in the original code and in the new code: heap over-read in
`commit_parse` (ASan), overflow past 1,024 files in a directory, a 5.6 MB struct
on the stack that segfaults under `clang -O2` ([evidence](docs/results/original-stack-overflow.txt)),
a tree parser accepting a mode that gives one tree two ids (fuzzer), `add .` failing
when a file became a directory (differential test), a leak in merge (LeakSanitizer).
Full list: [docs/00-gap-analysis.md](docs/00-gap-analysis.md).

Timings on a 2-CPU VM ([docs/results/bench.txt](docs/results/bench.txt)): `status` over
2,000 files 0.03 s; diff of a 20,000-line file with 400 changes 0.05 s; `log` over
302 commits 0.02 s. Adding 2,000 files takes 1.7 s because every object is `fsync`ed
for crash safety (a deliberate trade-off, see [design decisions](docs/04-design-decisions.md)).

## Documentation

Start at [docs/README.md](docs/README.md). In short:

| Read | To learn |
|---|---|
| [docs/01-overview-and-architecture.md](docs/01-overview-and-architecture.md) | how Git works inside, and how minigit implements it (with diagrams) |
| [docs/02-what-changed.md](docs/02-what-changed.md) | every change, why, and the commit hashes |
| [docs/03-build-run-test.md](docs/03-build-run-test.md) | build, run and test, step by step |
| [docs/04-design-decisions.md](docs/04-design-decisions.md) | trade-offs, alternatives, limitations |
| [docs/05-interview-guide.md](docs/05-interview-guide.md) | pitches, 30 questions with answers, glossary |

## Limitations

* Local only: no clone, fetch or push. No rebase, stash, reset, rename detection, annotated tags or config.
* Not on-disk compatible with Git: object *ids and bytes* match, but objects are stored uncompressed, with no pack files, and the index and refs are simplified. `git` cannot open a `.minigit` directory.
* Not built for big repositories (one file per object, `status` re-hashes files, diff memory is capped).
* **macOS is tested by GitHub Actions, not by hand.** The CI workflow builds and runs the whole suite on `macos-latest` (Apple Silicon) with gcc and clang, and it is green. Nobody has yet run it on a physical Mac, so if a step in the docs fails on yours, that is a bug worth reporting. The first CI run found three real macOS problems, now fixed (see `docs/02-what-changed.md`).
* The Clang sanitizer build was not run locally (no sanitizer runtime in the build environment); the GCC one was.

## Project layout

```
src/        the library (object, tree, index, commit, refs, diff, merge, gc, ...) and the commands (cmd_*.c, main.c)
tests/      test_*.c (unit), it_*.sh (integration), py_*.py (differential + model fuzz), lib.sh, testlib.h
scripts/    demo.sh, bench.sh, mutation-check.py, check-no-secrets.sh, record-test-run.sh
web/        the browser demo: WebAssembly build script, in-memory file system runner, page and tests
docs/       numbered documents, results/ (raw outputs), assets/ (diagrams), course-report/ (the original lab submission)
.github/    CI workflow
```

## Credits

The PES University Operating Systems course provided the lab skeleton ("PES-VCS":
headers, test files, a SHA-256 compression function, and the `tree_parse` and
`commit_parse` helpers). The original submission, with its report and screenshots,
is preserved in [docs/course-report/](docs/course-report/). In that lab I implemented the object
store, tree-from-index, index and commit creation. The extension
(branching, diff, merge, fsck, gc, the test suite, CI and documentation) is mine.

## Licence

MIT, see [LICENSE](LICENSE).
