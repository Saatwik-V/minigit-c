# minigit web demo redesign

Scope: `web/` only. The C sources, `minigit.wasm` and `wasm/build.sh` are not touched.

## 1. Audit of the page before the redesign: 4.5 / 10

The front-door idea (type a letter, the whole name changes) is strong and real. Almost everything after it is hard to follow.

| What a first-time visitor hits | Why it matters |
|---|---|
| At 1440x900 the "Run these commands" button sits at the bottom edge, and the terminal and history it changes are entirely below the fold | You press Run and see nothing happen. This is the worst failure |
| On a 390 px phone the graph is three screens below the Run button | The same failure, worse |
| **Next stays enabled while a step is running** (sampled 20 of 20 times) | A visitor can skip ahead and run steps over each other |
| "The folder is empty. Make a file with … ." is torn into three columns | A visible layout bug |
| Four equal boxes (hero, tour card, terminal, history) | Nothing says where to look |
| The history panel is mostly blank for the first steps and small afterwards | The graph is the best proof and is the least prominent thing |
| Objects appear only as "12 objects in .minigit" | The central idea, objects named by content, is never shown |
| The tour never says which object is which, or lets you open one | Nothing for an interviewer to dig into |
| Test counts, the Git comparison and the planted bugs are not on the page at all | A recruiter cannot tell it is tested |
| On a phone the 64-character name is cut off at the bottom of the first screen | The hero's payoff is partly hidden |

## 2. Information architecture

One page, four places, reachable from a sticky header.

1. **Name** (first screen): headline, one text box, the 64-character name.
2. **Story**: eight beats in a reading column, beside one sticky **stage** that holds the history graph, the object store,
   the files and the terminal. The thing a beat changes is always on screen.
3. **Your turn**: the last part of the story column. The same stage, now yours.
4. **Proof**: the numbers, each opening to the raw evidence, and the limits.

Why one stage and one repository: the terminal is not a second demo. You can stop anywhere and type against the history
the story just built. Once you type a command of your own, scrolling stops running commands (your work is never wiped
behind your back) until you press "Resume the story".

On a phone the stage is a fixed window at the top with three tabs (Graph, Terminal, Files), beats scroll beneath it, and
a dock at the bottom carries Back, the step number and Next.

## 3. Story beats, one effect each

| Beat | What it shows | Signature effect | What the effect explains |
|---|---|---|---|
| Name | content becomes a name | changed characters roll from the old real character to the new one | exactly which characters changed |
| 1 Create | `.minigit` is just a folder | none | (quiet) |
| 2 First snapshot | blob, tree, commit | one particle per new object flies into the store | a commit creates real objects |
| 3 Branch | a branch is a label | the new branch label and node settle on a spring | the label moved, the history did not |
| 4 Change main | two histories drift apart | same spring (same meaning) | a second line of history |
| 5 Merge | two parents | both parent lines draw into the merge commit together | one commit joins two histories |
| 6 Conflict | two versions of one line | none; the two lines from the real file sit side by side | (quiet, so it can be read) |
| 7 Resolve | one line again | the merge lines draw again | the resolution is itself a merge commit |
| 8 Verify | `fsck` re-hashes everything | "Tamper with one byte": the damaged object turns red | the check is real and catches damage |

Across all beats: pointing at or focusing any name lights it up everywhere it appears (graph, store, inspector), and
clicking it prints the real `cat-file` output. A commit lists its tree and parent; a tree lists its blobs. You can walk
the chain by hand.

Characters shown in the roll are only ever the old and new real characters. A random "decrypting" scramble would put
characters on screen that the program never returned, so there is none.

## 4. Design tokens

**Idea: ink labels on specimens.** Every object carries a name taken from what it is made of, so the name is the display
type and everything else stays quiet.

| Token | Value | Use |
|---|---|---|
| night | `#1f1230` | first screen and stage |
| night-2 | `#2c1b40` | raised surfaces on night |
| paper | `#f5f3f8` | reading column, proof |
| ink | `#1d1428` | text on paper |
| changed | `#ff5c93` on night, `#b5134f` on paper | only for what changed, and the primary action |
| verified | `#7ce7b4` on night, `#0d6e4a` on paper | only for checked and clean |

Plum, because the other demos are cobalt/yellow and teal, and the current forest green sits close to the teal one. Two
meaning colours only; lane colours appear only in the graph.

Type: **JetBrains Mono** is the display face (the name is the picture), **Bricolage Grotesque** does headlines and text.
Fraunces is removed. Scale 0.8 / 0.875 / 1 / 1.25 / 1.6 / 2.4 / 3.6 rem. Spacing on a 4 px grid. Radius 4 px for objects
and controls, 12 px for the stage only. Motion: 160 ms feedback, 420 ms state change, `cubic-bezier(.2,.7,.2,1)`; node
settle is a damped spring (stiffness 180, damping 18).

## 5. Dependencies

No new runtime dependency.

| Package | Licence | Why |
|---|---|---|
| `@bjorn3/browser_wasi_shim` 0.4.2 | MIT or Apache-2.0 | already there; runs the program |
| `@fontsource-variable/bricolage-grotesque` 6.0.1 | OFL-1.1 | already there; text |
| `@fontsource-variable/jetbrains-mono` 6.0.1 | OFL-1.1 | already there; names and code |
| `@fontsource-variable/fraunces` | OFL-1.1 | **removed** |

Springs are about 30 lines, scroll position is one `requestAnimationFrame` read, particles are a handful of elements
animated with the Web Animations API. A motion library would cost more bytes than it saves. GSAP's licence is not one of
the permitted ones. Font licence files are copied to `web/public/licenses/`.

## 6. Risks and how they are tested

| Risk | Test |
|---|---|
| Scrolling runs commands in the wrong order, or twice | the story director is plain logic with Node tests: forward, back, jump, interrupted |
| Scrolling back shows different commit ids | the commit clock is fixed per page load; a test replays and compares ids |
| Scroll wipes the visitor's own work | a test for the hand-over; browser check |
| Numbers on the page drift from the evidence | a test reads the page and `docs/results/` and compares them |
| Layout shift, overflow on a phone | Playwright screenshots at 1440x900 and 390x844, `scrollWidth` check, Lighthouse CLS |
| Jank | only `transform` and `opacity` animate (and one SVG stroke); frame times measured in Chrome |
| Motion sensitivity | `prefers-reduced-motion`: no roll, particles, springs, drawing or smooth scroll; checked in a browser |
| Keyboard | manual walkthrough scripted with Playwright; visible focus everywhere |

## 7. Self-critique, and what was cut

* **Magnetic buttons: cut.** They explain nothing and make a target move while you aim at it.
* **Dragging or nudging graph nodes: cut.** It fights click-to-inspect and touch scrolling. Springs stay for insertion only.
* **Liquid glass with refraction: cut.** The phone dock gets a plain blurred, mostly opaque background. Refraction over
  hashes would cost readability.
* **Liquid or distortion filter on merge: cut.** Warping a graph is the opposite of explaining it. The two parent lines
  drawing in says "these joined".
* **WebGL particles: cut.** A commit creates three to five objects. Five elements do not need a GPU.
* **Bento grid: kept but restrained.** A grid of identical rounded cards is the default look. Tiles differ in size by
  weight of evidence, open in place to raw output, and the limits are a tile that is never collapsed.
* **Hash-derived colours per object: cut.** Pretty, but a second colour system competing with the lanes.
* **Fraunces headline: cut.** A high-contrast serif over a dark field is a familiar template, and the hash should be the
  only loud thing on the first screen.

## 8. Result

### Before and after

| Before | After |
|---|---|
| ![Before, desktop](assets/redesign/before-desktop.png) | ![After, first screen](assets/redesign/after-desktop-first.png) |
| | ![After, a story beat](assets/redesign/after-desktop-story.png) |
| | ![After, proof](assets/redesign/after-desktop-proof.png) |
| ![Before, phone](assets/redesign/before-phone.png) | ![After, phone first screen](assets/redesign/after-phone-first.png) |
| | ![After, phone story](assets/redesign/after-phone-story.png) |

### Measured

Lighthouse 12, run locally against `vite preview` on a MacBook Air M4. Scores for the deployed site will differ.

| | Performance | Accessibility | LCP | Layout shift | Blocking time |
|---|---|---|---|---|---|
| Mobile, after (3 runs) | 100 | 100 | 1.5 s | 0 | 0 ms |
| Desktop, after (before the font preload) | 100 | 100 | 0.8 s | 0 | 0 ms |
| Mobile, `main` (1 run) | 84 | 100 | 4.4 s | | |

* **Frame times** while the story played: median and 95th percentile 16.7 ms at 1440 px, and at 390 px with the CPU slowed
  4x. This is Chrome emulation on a fast laptop, **not a real mid-range phone**.
* **axe-core** (WCAG 2.0 and 2.1, A and AA): no violations on the story, conflict, inspector and opened-proof states.
* `npm test`: 31 of 31 (the original 17 plus 14 new), against the committed wasm. `make test` passes on this Mac; its
  Git comparison runs 1,275 checks there, not the 1,295 of the recorded Ubuntu run that the page quotes and names.
* No console errors. No horizontal scroll at 320, 390, 844, 900, 1280 or 1440 px.
* Keyboard: the whole page is reachable with Tab; Back, Next, object opening and Escape work.

### Where the build departed from the plan

* The graph uses no `HEAD` ring: it repeated the `HEAD` label beside it (the "remove one accessory" cut).
* Phone landscape needed its own layout (side by side), which the plan did not foresee.

### Honest rating: 7.5 / 10

The first screen and the single stage are clear improvements. What holds it back:

* **Desktop has a lot of empty space** in the reading column and in the graph panel during the first three steps.
* **Object chips mean little until clicked.** Seven hex characters and a shape are honest, but a first-time visitor has
  to discover that they open.
* **The graph is small.** Seven commits in a narrow column; on phones it scrolls inside a 56% window.
* **Scroll-driven commands can surprise.** Scrolling back rebuilds the repository. Typing your own command pauses that,
  but a command that only reads does not, by design.
* **Not tested on real phones, Safari or Firefox.** Everything above is Chrome on macOS. `scrollend` is missing in some
  Safari versions, where a focused control could stay under the dock until the next scroll.
* **The merge "join" animation is brief** (0.9 s) and easy to miss if you are reading the text column.
* The project walkthrough video in the README still shows the project, not this page; it was not re-recorded.
