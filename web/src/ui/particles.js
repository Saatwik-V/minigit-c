// particles.js - one canvas of dust that reacts to the pointer and can be sent somewhere. It only decorates:
// nothing on the page reads a value from it.

export const reducedMotion = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export class Particles {
  /**
   * @param {HTMLCanvasElement} canvas
   * @param {{count?:number, color?:string, hot?:string}} opts
   */
  constructor(canvas, { count = 140, color = '255,255,255', hot = '255,200,107' } = {}) {
    this.c = canvas;
    this.ctx = canvas.getContext('2d');
    this.color = color;
    this.hot = hot;
    this.p = [];
    this.mouse = { x: -999, y: -999 };
    this.bursts = [];
    this.running = false;
    this.count = count;
    this.resize();
    for (let i = 0; i < count; i++) this.p.push(this.make());
    addEventListener('resize', () => this.resize());
    canvas.parentElement.addEventListener('pointermove', (e) => {
      const r = canvas.getBoundingClientRect();
      this.mouse.x = e.clientX - r.left; this.mouse.y = e.clientY - r.top;
    });
    canvas.parentElement.addEventListener('pointerleave', () => { this.mouse.x = this.mouse.y = -999; });
    document.addEventListener('visibilitychange', () => (document.hidden ? this.stop() : this.start()));
  }

  resize() {
    const r = this.c.getBoundingClientRect();
    this.dpr = Math.min(2, devicePixelRatio || 1);
    this.w = Math.max(1, r.width); this.h = Math.max(1, r.height);
    this.c.width = this.w * this.dpr; this.c.height = this.h * this.dpr;
    this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const q of this.p) { q.hx = Math.min(q.hx, this.w); q.hy = Math.min(q.hy, this.h); }
  }

  make() {
    const x = Math.random() * (this.w || 1); const y = Math.random() * (this.h || 1);
    return { x, y, hx: x, hy: y, vx: 0, vy: 0, r: 0.6 + Math.random() * 1.4, a: 0.15 + Math.random() * 0.5, ph: Math.random() * 6.28, hot: 0 };
  }

  /** Send a puff of dust from one point to another (for example from a button to the thing it just made). */
  burst(from, to, n = 36) {
    if (reducedMotion()) return;
    for (let i = 0; i < n; i++) {
      this.bursts.push({ x: from.x, y: from.y, tx: to.x + (Math.random() - 0.5) * 26, ty: to.y + (Math.random() - 0.5) * 26,
        t: -Math.random() * 0.25, v: 0.9 + Math.random() * 0.8, r: 1 + Math.random() * 1.6, ox: (Math.random() - 0.5) * 80, oy: -Math.random() * 90 });
    }
    this.start();
  }

  start() { if (this.running || reducedMotion()) { if (reducedMotion()) this.draw(0); return; } this.running = true; this.last = performance.now(); requestAnimationFrame((t) => this.frame(t)); }
  stop() { this.running = false; }

  frame(t) {
    if (!this.running) return;
    const dt = Math.min(0.05, (t - this.last) / 1000); this.last = t;
    this.draw(dt, t / 1000);
    requestAnimationFrame((n) => this.frame(n));
  }

  draw(dt, time = 0) {
    const { ctx, w, h } = this;
    ctx.clearRect(0, 0, w, h);
    for (const q of this.p) {
      const wx = q.hx + Math.sin(time * 0.3 + q.ph) * 9; const wy = q.hy + Math.cos(time * 0.25 + q.ph) * 9;
      q.vx += (wx - q.x) * 2.2 * dt; q.vy += (wy - q.y) * 2.2 * dt;
      const dx = q.x - this.mouse.x; const dy = q.y - this.mouse.y; const d2 = dx * dx + dy * dy;
      if (d2 < 120 * 120) { const f = (1 - Math.sqrt(d2) / 120) * 900 * dt; const d = Math.sqrt(d2) || 1; q.vx += (dx / d) * f; q.vy += (dy / d) * f; q.hot = 1; }
      q.vx *= 0.9; q.vy *= 0.9; q.x += q.vx; q.y += q.vy; q.hot *= 0.95;
      ctx.fillStyle = q.hot > 0.1 ? `rgba(${this.hot},${q.a + q.hot * 0.5})` : `rgba(${this.color},${q.a})`;
      ctx.beginPath(); ctx.arc(q.x, q.y, q.r + q.hot, 0, 6.283); ctx.fill();
    }
    this.bursts = this.bursts.filter((b) => b.t < 1);
    for (const b of this.bursts) {
      b.t += dt * b.v; if (b.t < 0) continue;
      const e = 1 - Math.pow(1 - Math.min(1, b.t), 3);
      const x = b.x + (b.tx - b.x) * e + Math.sin(e * 3.14) * b.ox; const y = b.y + (b.ty - b.y) * e + Math.sin(e * 3.14) * b.oy;
      ctx.fillStyle = `rgba(${this.hot},${(1 - b.t) * 0.9})`;
      ctx.beginPath(); ctx.arc(x, y, b.r, 0, 6.283); ctx.fill();
    }
  }
}
