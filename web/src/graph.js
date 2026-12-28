// graph.js - draws the commit graph as SVG with HTML labels beside it.
export const LANE_COLORS = [
  ['#0f8a6e', '#0a6a54'],
  ['#d6336c', '#a3194a'],
  ['#2f6fdb', '#1d4fa8'],
  ['#e08a00', '#8a5300'],
  ['#7c4dff', '#5530c9'],
];
const colorOf = (lane) => LANE_COLORS[lane % LANE_COLORS.length];

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** @param {ReturnType<import('./repo.js').layoutGraph>} g  @param {Set<string>} fresh ids to animate in */
export function graphHtml(g, fresh = new Set()) {
  if (!g.nodes.length) return '';
  const edges = g.edges.map((e) => `<path class="edge" d="${e.d}" stroke="${colorOf(e.lane)[0]}"/>`).join('');
  const nodes = g.nodes.map((n) => {
    const c = colorOf(n.lane)[0];
    const ring = n.head ? `<circle class="ring" cx="${n.cx}" cy="${n.cy}" r="12"/>` : '';
    return `<g class="${fresh.has(n.id) ? 'new' : ''}"><title>${esc(n.id)} ${esc(n.message)}</title>${ring}<circle class="node" cx="${n.cx}" cy="${n.cy}" r="7.5" fill="${c}"/></g>`;
  }).join('');
  const rows = g.nodes.map((n) => {
    const [c, ci] = colorOf(n.lane);
    const flags = [
      n.head ? '<span class="flag head">HEAD</span>' : '',
      ...n.branches.map((b) => `<span class="flag">${esc(b)}</span>`),
      ...n.tags.map((t) => `<span class="flag tag">tag ${esc(t)}</span>`),
    ].join('');
    return `<div class="row ${fresh.has(n.id) ? 'new' : ''}" style="top:${n.cy - 24}px;left:${g.width + 4}px;--c:${c};--ci:${ci}">` +
      `<div class="row-top"><span class="hash">${esc(n.id)}</span>${flags}</div><div class="msg">${esc(n.message)}</div></div>`;
  }).join('');
  return `<div class="graph" style="height:${g.height}px"><svg width="${g.width}" height="${g.height}" aria-hidden="true">${edges}${nodes}</svg>${rows}</div>`;
}
