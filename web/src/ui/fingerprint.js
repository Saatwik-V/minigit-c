// fingerprint.js - draws a 64-character name as an 8x8 board of coloured cells, one per character.
// The colour comes only from the character, so any change to the name changes the picture.
import { reducedMotion } from './particles.js';

export const HEX = '0123456789abcdef';
const colour = (ch) => `hsl(${(HEX.indexOf(ch) * 22.5 + 205) % 360} 88% 68%)`;

export function buildFingerprint(el) {
  el.innerHTML = Array.from({ length: 64 }, (_, i) => `<i class="empty" style="--i:${(i % 8) + Math.floor(i / 8)}">0</i>`).join('');
  return [...el.children];
}

/**
 * Show `id`. With `against`, cells that differ from it get a ring.
 * Cells flicker through random characters from left to right before settling on the real one.
 */
export function paintFingerprint(cells, id, { against = null, animate = true } = {}) {
  const timers = (cells._timers ||= []);
  timers.forEach(clearTimeout);
  timers.length = 0;
  const still = !animate || reducedMotion();
  cells.forEach((cell, i) => {
    const ch = id[i];
    const settle = () => {
      cell.textContent = ch;
      cell.classList.remove('empty');
      cell.style.background = colour(ch);
      cell.classList.toggle('diff', !!against && against[i] !== ch);
    };
    if (still) return settle();
    const flicker = (n) => {
      if (n <= 0) return settle();
      const r = HEX[(Math.random() * 16) | 0];
      cell.textContent = r; cell.classList.remove('empty'); cell.style.background = colour(r);
      timers.push(setTimeout(() => flicker(n - 1), 40));
    };
    timers.push(setTimeout(() => flicker(3 + (i % 5)), i * 9));
  });
}
