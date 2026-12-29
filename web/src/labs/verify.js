// verify.js - section 6: the same file name from the real C program and from Git's published formula.
import { gitBlobName, minigitBlobName } from '../lab.js';

const $ = (id) => document.getElementById(id);
const quote = (s) => `'${s.replace(/'/g, `'\\''`)}'`;

export function initVerify(app) {
  let seq = 0;
  async function update() {
    const text = $('gtext').value;
    const my = ++seq;
    $('g-cmd').textContent = `git init -q --object-format=sha256 /tmp/t && printf '%s' ${quote(text)} | git -C /tmp/t hash-object --stdin`;
    if (!text) { $('g-mini').textContent = ''; $('g-web').textContent = ''; $('g-verdict').textContent = 'Type something first.'; return; }
    const [mini, web] = await Promise.all([minigitBlobName(app.module, text), gitBlobName(text)]);
    if (my !== seq) return;
    $('g-mini').textContent = mini || 'minigit could not add that';
    $('g-web').textContent = web;
    const same = !!mini && mini === web;
    $('g-mini').classList.toggle('ok', same);
    $('g-web').classList.toggle('ok', same);
    $('g-verdict').textContent = same ? 'Same name. Run the command below with real Git to see it agree.' : 'The names differ. That would be a bug, so the tests compare them 1,295 times.';
  }
  $('gtext').addEventListener('input', () => { clearTimeout(update.t); update.t = setTimeout(update, 120); });
  return { update };
}
