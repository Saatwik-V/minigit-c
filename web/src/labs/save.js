// save.js - section 1: write a note, save it with the real program, see its name; change one letter, see the name change.
import { saveNote, nameFor, diffChars } from '../lab.js';
import { buildFingerprint, paintFingerprint } from '../ui/fingerprint.js';
import { Particles } from '../ui/particles.js';

const $ = (id) => document.getElementById(id);

export function initSave(app) {
  const cells = buildFingerprint($('fp'));
  const dust = new Particles($('dust'), { count: 120, color: '170,190,255', hot: '109,247,193' });
  dust.start();
  let token = 0;

  async function save(text) {
    $('save-btn').disabled = true;
    const mine = ++token;
    try {
      const s = await saveNote(app.module, text);
      if (mine !== token) return;
      app.save = { ...s, text };
      app.saveVersion++;
      const from = $('save-btn').getBoundingClientRect();
      const to = $('fp').getBoundingClientRect();
      const host = $('dust').getBoundingClientRect();
      dust.burst({ x: from.left + from.width / 2 - host.left, y: from.top - host.top }, { x: to.left + to.width / 2 - host.left, y: to.top + to.height / 2 - host.top }, 46);
      $('fp-title').textContent = 'The name of your save';
      paintFingerprint(cells, s.id);
      $('fp-id').textContent = s.id;
      $('fp').setAttribute('aria-label', `The name of your save: ${s.id}`);
      $('fp-copy').hidden = false;
      $('save-msg').innerHTML = `Saved as <b>${s.id.slice(0, 7)}</b>. minigit named it after a fingerprint of everything inside the save. Each cell is one of its 64 characters.`;
      $('tweak-card').hidden = false;
      $('tweak').value = text;
      $('tweak-msg').textContent = 'Edit the text above. minigit will name it again.';
    } catch (e) {
      $('save-msg').textContent = 'minigit could not save that: ' + (e.message || e);
    } finally { $('save-btn').disabled = false; }
  }

  $('save-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const text = $('note').value.trim() || 'Buy oat milk';
    $('note').value = text;
    save(text);
  });

  let wait = 0;
  let seq = 0;
  $('tweak').addEventListener('input', () => {
    clearTimeout(wait);
    wait = setTimeout(async () => {
      const text = $('tweak').value.trim();
      const my = ++seq;
      if (!app.save) return;
      if (text === app.save.text) {
        paintFingerprint(cells, app.save.id, { animate: false });
        $('fp-title').textContent = 'The name of your save';
        $('fp-id').textContent = app.save.id;
        $('tweak-msg').textContent = 'Same text, same name. That is the point.';
        return;
      }
      const id = await nameFor(app.module, text || ' ');
      if (my !== seq) return;
      const changed = diffChars(app.save.id, id);
      paintFingerprint(cells, id, { against: app.save.id });
      $('fp-title').textContent = 'The name if you had saved this instead';
      $('fp-id').textContent = id;
      $('fp').setAttribute('aria-label', `The name for the edited text: ${id}. ${changed.length} of 64 characters differ.`);
      $('tweak-msg').innerHTML = `<b>${changed.length} of 64</b> characters changed. The ringed cells differ from your save.`;
    }, 140);
  });

  $('fp-copy').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText($('fp-id').textContent); $('fp-copy').textContent = 'Copied'; setTimeout(() => ($('fp-copy').textContent = 'Copy'), 1400); } catch { /* clipboard blocked */ }
  });

  return {
    ready() { $('note').disabled = false; $('save-btn').disabled = false; $('save-msg').textContent = 'Ready. This is the real program, not a recording.'; },
    save,
  };
}
