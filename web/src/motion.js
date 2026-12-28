// motion.js - the few animations the page uses. Each one is driven by real data handed to it; none invents a value.
export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

/**
 * What the name display has to do to get from `before` to `after`: one entry per position. A position that changed rolls
 * from the old real character to the new one; nothing in between is ever shown. Delays run left to right.
 */
export function rollPlan(before, after, spread = 320) {
  return [...after].map((to, i) => {
    const from = before ? before[i] : to;
    const changed = from !== to;
    return { from, to, changed, delay: changed ? Math.round((i / Math.max(1, after.length - 1)) * spread) : 0 };
  });
}

/**
 * A damped spring from 0 to 1 sampled at 60 Hz, so the browser can play it as ordinary keyframes on the compositor
 * (no per-frame JavaScript). Ends exactly on 1.
 */
export function springSteps({ stiffness = 180, damping = 18, mass = 1 } = {}) {
  const dt = 1 / 60;
  const out = [0];
  let x = 0;
  let v = 0;
  for (let i = 0; i < 120; i++) {
    v += ((-stiffness * (x - 1) - damping * v) / mass) * dt;
    x += v * dt;
    out.push(x);
    if (Math.abs(x - 1) < 0.002 && Math.abs(v) < 0.02) break;
  }
  out[out.length - 1] = 1;
  return out;
}
