// repo.js - turns minigit's plain-text output into data the page can draw. Pure functions, no DOM.

const HEX = /^[0-9a-f]{7,}$/;

/**
 * Parse `minigit log --oneline --parents --all`.
 * Each line is: <id> [<parent ids>] [(<refs>)] <message>
 * @returns {{id:string, parents:string[], head:boolean, branches:string[], tags:string[], message:string}[]}
 */
export function parseLog(text) {
  const lines = text.split('\n').filter((l) => l.trim() !== '');
  const known = new Set(lines.map((l) => l.split(' ')[0]));
  return lines.map((line) => {
    const rest = line.split(' ');
    const id = rest.shift();
    const parents = [];
    // A parent is a leading 7+ hex word that is also a commit in this log; this keeps a message like "cafe123 fix" safe.
    while (rest.length && HEX.test(rest[0]) && known.has(rest[0]) && rest[0] !== id) parents.push(rest.shift());
    const out = { id, parents, head: false, branches: [], tags: [], message: '' };
    if (rest[0] && rest[0].startsWith('(')) {
      const words = [];
      while (rest.length) { const w = rest.shift(); words.push(w); if (w.endsWith(')')) break; }
      for (const ref of words.join(' ').slice(1, -1).split(', ')) {
        if (ref.startsWith('HEAD -> ')) { out.head = true; out.branches.push(ref.slice(8)); }
        else if (ref === 'HEAD') out.head = true;
        else if (ref.startsWith('tag: ')) out.tags.push(ref.slice(5));
        else if (ref) out.branches.push(ref);
      }
    }
    out.message = rest.join(' ');
    return out;
  });
}

/**
 * Parse `minigit status`.
 * @returns {{branch:string|null, merging:boolean, staged:{label:string,path:string}[], unstaged:{label:string,path:string}[],
 *            untracked:{label:string,path:string}[], clean:boolean}}
 */
export function parseStatus(text) {
  const s = { branch: null, detached: false, merging: false, staged: [], unstaged: [], untracked: [], clean: false };
  let section = null;
  for (const raw of text.split('\n')) {
    const on = /^On branch (.+)$/.exec(raw);
    if (on) { s.branch = on[1]; continue; }
    if (/^HEAD detached/.test(raw)) { s.detached = true; continue; }
    if (/in the middle of a merge/i.test(raw)) { s.merging = true; continue; }
    if (/^Changes staged for commit/.test(raw)) { section = 'staged'; continue; }
    if (/^Changes not staged for commit/.test(raw)) { section = 'unstaged'; continue; }
    if (/^Untracked files/.test(raw)) { section = 'untracked'; continue; }
    if (/^nothing to commit, working tree clean/.test(raw)) s.clean = true;
    if (raw.startsWith('\t') || raw.startsWith('        ')) {
      const body = raw.trim();
      const m = /^([a-z ]+):\s+(.+)$/.exec(body);
      const item = m ? { label: m[1], path: m[2] } : { label: 'untracked', path: body };
      if (section) s[section].push(item);
    } else if (raw.trim() === '') continue;
  }
  return s;
}

const LANE_W = 26;
const ROW_H = 58;
const PAD_X = 20;
const PAD_Y = 24;

/**
 * Give every commit a column ("lane") and work out the lines between commits. Newest commit first, as `log` prints them.
 * Fork lines stay in the child's lane and bend at the end; merge lines bend straight away and then run in the parent's lane.
 */
export function layoutGraph(commits) {
  const index = new Map(commits.map((c, i) => [c.id, i]));
  const waiting = [];
  const lane = [];
  commits.forEach((c, row) => {
    let l = waiting.indexOf(c.id);
    if (l === -1) { l = waiting.indexOf(null); if (l === -1) { l = waiting.length; waiting.push(null); } }
    lane[row] = l;
    for (let i = 0; i < waiting.length; i++) if (waiting[i] === c.id) waiting[i] = null;
    c.parents.forEach((p, k) => {
      if (!index.has(p)) return;
      const at = waiting.indexOf(p);
      if (at !== -1) {
        // someone else already expects this parent; if we are further left, take it so the main line stays straight
        if (k === 0 && at > l) { waiting[at] = null; waiting[l] = p; }
        return;
      }
      if (k === 0) waiting[l] = p;
      else { let j = waiting.indexOf(null); if (j === -1) { j = waiting.length; waiting.push(null); } waiting[j] = p; }
    });
  });
  const x = (ln) => PAD_X + ln * LANE_W;
  const y = (row) => PAD_Y + row * ROW_H;
  const nodes = commits.map((c, row) => ({ ...c, lane: lane[row], row, cx: x(lane[row]), cy: y(row) }));
  const edges = [];
  nodes.forEach((c) => {
    c.parents.forEach((p, k) => {
      const pi = index.get(p);
      if (pi === undefined) return;
      const parent = nodes[pi];
      let d;
      if (parent.cx === c.cx) d = `M${c.cx} ${c.cy}V${parent.cy}`;
      else if (k === 0) {
        // fork: run down this lane, then slide over to the parent's lane in the last stretch
        const bend = Math.max(c.cy, parent.cy - ROW_H * 0.55);
        d = `M${c.cx} ${c.cy}V${bend}C${c.cx} ${bend + ROW_H * 0.3} ${parent.cx} ${parent.cy - ROW_H * 0.25} ${parent.cx} ${parent.cy}`;
      } else {
        // merge: slide over to the other parent's lane right away, then run down it
        const bend = Math.min(parent.cy, c.cy + ROW_H * 0.55);
        d = `M${c.cx} ${c.cy}C${c.cx} ${c.cy + ROW_H * 0.3} ${parent.cx} ${bend - ROW_H * 0.25} ${parent.cx} ${bend}V${parent.cy}`;
      }
      edges.push({ d, lane: k === 0 ? c.lane : parent.lane, merge: k > 0, from: c.id, to: p });
    });
  });
  const lanes = Math.max(1, ...lane.map((l) => l + 1));
  return { nodes, edges, lanes, width: PAD_X * 2 + (lanes - 1) * LANE_W, height: PAD_Y * 2 + (commits.length - 1) * ROW_H, rowHeight: ROW_H, padY: PAD_Y };
}
