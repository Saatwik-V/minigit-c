// proof.js - opens a tile to the raw output behind its number. The text files are copies of docs/results/ (a test keeps
// them identical), loaded only when someone asks for them.
const SOURCES = {
  checks: () => import('./evidence/test-run.txt?raw').then((m) => compilerBlock(m.default, 'make CC=gcc test')),
  git: () => import('./evidence/test-run.txt?raw').then((m) => linesWith(m.default, /py_vs_git|^# (recorded|machine|commit)/)),
  mutants: () => import('./evidence/mutation-check.txt?raw').then((m) => m.default),
};

/** The part of a recorded test run under "## <title>", up to the line giving its exit status. */
export function compilerBlock(text, title) {
  const from = text.indexOf(`## ${title}\n`);
  if (from === -1) return '';
  const to = text.indexOf('\n(exit status', from);
  return text.slice(from, text.indexOf('\n', to + 1) + 1);
}

export const linesWith = (text, pattern) => text.split('\n').filter((l) => pattern.test(l)).join('\n');

export function startProof() {
  for (const details of document.querySelectorAll('details[data-evidence]')) {
    details.addEventListener('toggle', async () => {
      const pre = details.querySelector('pre');
      if (!details.open || pre.textContent) return;
      try { pre.textContent = await SOURCES[details.dataset.evidence](); }
      catch { pre.textContent = 'Could not load the file. It is in docs/results/ in the repository.'; }
    });
  }
}
