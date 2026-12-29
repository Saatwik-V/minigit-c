# minigit web demo: design notes

Scope: `web/` only. The C sources, `minigit.wasm` and `wasm/build.sh` are not touched.

## What the page is for

A reader should be able to see, in about a minute and without reading code, that minigit is a real version control
system: it names things by their contents, it keeps history, it merges, and it notices damage. Every answer on the page
comes from the compiled C program running in the tab; nothing is mocked.

## Structure: six sections, one idea each

The first design scrolled through an eight-step story with many effects. It was hard to tell what was real and what was
decoration, so it was replaced by six sections you move between with tabs, Back/Next or the arrow keys.

| Section | The idea | The hands-on part |
|---|---|---|
| Save | A name is a fingerprint of the contents | Save a note, then change one letter: the 8x8 board of the name flickers and rings the cells that changed |
| Inside | A save is a few small files | Open the commit, folder and files with `cat-file -p` |
| Branch | Two people can change one list | Run branch, edit, merge, and settle a real conflict (keep main, keep idea, keep both) |
| Break it | Damage is noticed | Flip any bit of the stored file or delete it; `fsck` reports what it finds; put it back |
| Terminal | Everything else | A terminal in an empty folder, with command chips and a live history graph. The shell is JavaScript, the `minigit` commands are the real wasm; unknown commands say so instead of being guessed. Output is capped at 400 lines per command |
| Proof | It matches real Git | Type text and compare minigit's name with Git's SHA-256 formula computed by the browser; recorded test output opens under each number |

"Break it" works on a copy of the machine, so the Save and Branch sections are never affected by it.

## Design

- Dark ink-blue background, Archivo (variable) for headlines and text, JetBrains Mono for ids and terminal output.
- Hash digits are coloured by value so one changed character is visible at a glance; the changed cells get a ring.
- One shared chrome (`src/ui/chrome.js`): tabs, pager with progress, hash routing, keyboard arrows (ignored inside text
  fields), and a spotlight tour (`Guide me`) that places its card beside the target.
- Motion answers an action (save, tweak, flip, merge). The ambient dust and the idle shimmer stop under
  `prefers-reduced-motion`.
- Phone layout: sections stack, the tab bar is replaced by the pager.

## Tests

`web/tests/lab.test.js` covers the helpers behind each section: the same note always gets the same name; one letter
changes most of the name; the save has a commit, a folder and two files; a damaged copy fails `fsck` while the original
stays healthy; a same-line edit on both branches conflicts and different-line edits merge; minigit's file name equals
the SHA-256 Git formula and, when Git is installed, `git hash-object` in a SHA-256 repository. `proof.test.js` still
checks every number on the page against the recorded test output.

## Fonts and licences

| Package | Licence | Use |
|---|---|---|
| `@fontsource-variable/archivo` | OFL-1.1 | headlines and text |
| `@fontsource-variable/jetbrains-mono` | OFL-1.1 | ids and terminal |
