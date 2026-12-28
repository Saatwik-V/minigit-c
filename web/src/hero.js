// hero.js - the first screen: type text, see the name minigit gives it.
import { Probe, diffIds } from './probe.js';
import { rollPlan, reducedMotion } from './motion.js';

const $ = (id) => document.getElementById(id);
let shownId = null;
let seq = 0;

/** Draw the 64 characters as two halves of 32 (CSS breaks each half again on narrow screens). */
function drawName(id) {
  const box = $('hash');
  if (!box.querySelector('.nh-c')) {
    box.innerHTML = [0, 1, 2, 3].map(() => `<span class="nh-row" aria-hidden="true">${'<span class="nh-c"></span>'.repeat(16)}</span>`).join('');
  }
  const cells = box.querySelectorAll('.nh-c');
  const { changed } = diffIds(shownId, id);
  const animate = shownId && !reducedMotion();
  rollPlan(shownId, id).forEach((p, i) => {
    const cell = cells[i];
    cell.classList.toggle('chg', changed[i]);
    if (!animate || !p.changed) { cell.textContent = p.to; return; }
    cell.innerHTML = `<i>${p.to}</i><i class="old">${p.from}</i>`;
    const timing = { duration: 260, delay: p.delay, easing: 'cubic-bezier(.2,.7,.2,1)', fill: 'both' };
    cell.firstChild.animate([{ transform: 'translateY(100%)' }, { transform: 'none' }], timing);
    // once it has rolled, drop the old character (unless a newer keystroke has already redrawn the cell)
    const inner = cell.firstChild;
    cell.lastChild.animate([{ transform: 'none' }, { transform: 'translateY(-100%)' }], timing).onfinish = () => {
      if (cell.firstChild === inner) cell.textContent = p.to;
    };
  });
  box.setAttribute('aria-label', `SHA-256 name ${id}`);
}

export function startHero(module) {
  const probe = new Probe(module);
  const input = $('probe');
  async function name() {
    const text = input.value;
    const mine = ++seq;
    const bytes = new TextEncoder().encode(text).length;
    $('probe-size').textContent = `${bytes} byte${bytes === 1 ? '' : 's'}`;
    let id;
    try { id = await probe.name(text); }
    catch (e) { if (mine === seq) $('hash-delta').textContent = 'minigit could not name that: ' + (e && e.message ? e.message : e); return; }
    if (mine !== seq) return;
    const { count } = diffIds(shownId, id);
    drawName(id);
    $('hash-delta').innerHTML = !shownId ? 'Change one letter.' : count === 0 ? 'Same text, same name.' : `<b>${count} of 64</b> characters changed.`;
    shownId = id;
  }
  input.disabled = false;
  input.addEventListener('input', name);
  name();
}
