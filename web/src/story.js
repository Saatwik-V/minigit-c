// story.js - which tour steps should have run for what is on screen. Plain logic, no DOM.

/** Index of the last beat whose top has passed the reading line, or -1 before the first one. */
export function activeBeat(tops, line) {
  let i = -1;
  while (i + 1 < tops.length && tops[i + 1] <= line) i++;
  return i;
}

/**
 * Keeps the repository equal to "steps 0..target-1 have run, once each, in order".
 * Going forward runs the missing steps. Going back, or replaying, starts from an empty folder and runs them again.
 * Once the visitor changes the repository themselves it stops (`free`), so their work is never thrown away by scrolling.
 *
 * A step is never interrupted half way: the target is re-read between steps, so the latest request wins.
 */
export class Director {
  /** @param {{count:number, runStep:(i:number, o:{animate:boolean}) => Promise<void>, reset:() => Promise<void>, onState:() => void}} hooks */
  constructor({ count, runStep, reset, onState = () => {} }) {
    Object.assign(this, { count, runStep, reset, onState });
    this.applied = 0;
    this.target = 0;
    this.free = false;
    this.dirty = false;
    this.running = null;
  }

  goto(n) { this.target = Math.max(0, Math.min(this.count, n)); return this.#drive(); }
  replay() { if (!this.free && this.applied > 0) this.dirty = true; return this.#drive(); }
  takeOver() { if (!this.free) { this.free = true; this.onState(); } }
  resume() { this.free = false; this.dirty = true; return this.#drive(); }
  restart() { this.free = false; this.target = 0; this.dirty = true; return this.#drive(); }

  #pending() { return !this.free && (this.dirty || this.applied !== this.target); }

  #drive() {
    if (this.running) return this.running;
    if (!this.#pending()) { this.onState(); return Promise.resolve(); }
    this.running = (async () => {
      await null; // so that `running` is set before anything reads it
      this.onState();
      try {
        while (this.#pending()) {
          if (this.dirty || this.applied > this.target) {
            this.dirty = false;
            await this.reset();
            this.applied = 0;
            continue;
          }
          const i = this.applied;
          await this.runStep(i, { animate: this.target - i === 1 });
          this.applied = i + 1;
        }
      } finally {
        this.running = null;
        this.onState();
      }
    })();
    return this.running;
  }
}
