// graph.js - draws the commit graph as SVG with HTML labels beside it.
export const LANE_COLORS = ['#7ce7b4', '#ff5c93', '#a9c4ff', '#ffd27a', '#c9a0ff'];
const colorOf = (lane) => LANE_COLORS[lane % LANE_COLORS.length];

export function esc(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

/** @param {ReturnType<import('./repo.js').layoutGraph>} g */
export function graphHtml(g) {
  if (!g.nodes.length) return '';
  const edges = g.edges.map((e) => `<path class="edge" data-from="${e.from}" pathLength="1" d="${e.d}" stroke="${colorOf(e.lane)}"/>`).join('');
  const nodes = g.nodes.map((n) => {
    const ring = n.head ? `<circle class="ring" cx="${n.cx}" cy="${n.cy}" r="11"/>` : '';
    return `<g data-id="${n.id}" data-obj="${n.id}">${ring}<circle class="node" cx="${n.cx}" cy="${n.cy}" r="7" fill="${colorOf(n.lane)}"/></g>`;
  }).join('');
  const rows = g.nodes.map((n) => {
    const flags = [
      n.head ? '<span class="flag head">HEAD</span>' : '',
      ...n.branches.map((b) => `<span class="flag">${esc(b)}</span>`),
      ...n.tags.map((t) => `<span class="flag tag">tag ${esc(t)}</span>`),
    ].join('');
    return `<button type="button" class="row" data-id="${n.id}" data-obj="${n.id}" title="Open commit ${n.id}" style="top:${n.cy - 22}px;left:${g.width}px;--c:${colorOf(n.lane)}">` +
      `<span class="row-top"><span class="hash">${n.id}</span>${flags}</span><span class="msg">${esc(n.message)}</span></button>`;
  }).join('');
  return `<div class="graph" style="height:${g.height}px"><svg width="${g.width}" height="${g.height}" aria-hidden="true">${edges}${nodes}</svg>${rows}</div>`;
}
