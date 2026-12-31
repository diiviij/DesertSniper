/* core.js: shared namespace, maths, seeded randomness, noise, events. No DOM access. */
(function (root) {
  'use strict';
  const DS = (root.DS = root.DS || {});

  DS.TAU = Math.PI * 2;
  DS.clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  DS.lerp = (a, b, t) => a + (b - a) * t;
  DS.smooth = (a, b, v) => { const t = DS.clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
  /** Frame-rate independent approach towards a target. */
  DS.damp = (a, b, rate, dt) => a + (b - a) * (1 - Math.exp(-rate * dt));

  /** Small seeded generator, so every battlefield is identical on every visit. */
  DS.rng = function (seed) {
    let s = (seed * 2654435761) >>> 0 || 1;
    const next = () => {
      s |= 0; s = (s + 0x6d2b79f5) | 0;
      let t = Math.imul(s ^ (s >>> 15), 1 | s);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    next.range = (a, b) => a + (b - a) * next();
    next.pick = (list) => list[Math.floor(next() * list.length)];
    return next;
  };

  DS.gauss = function (random) {
    return Math.sqrt(-2 * Math.log(1 - random() * 0.9999)) * Math.cos(DS.TAU * random());
  };

  /** Gradient noise in roughly [-1, 1]. Pass a period to make it tile. */
  DS.makeNoise = function (seed) {
    const random = DS.rng(seed + 11);
    const perm = new Uint8Array(512);
    const p = Array.from({ length: 256 }, (_, i) => i);
    for (let i = 255; i > 0; i--) { const j = Math.floor(random() * (i + 1)); [p[i], p[j]] = [p[j], p[i]]; }
    for (let i = 0; i < 512; i++) perm[i] = p[i & 255];
    const gx = new Float32Array(256), gy = new Float32Array(256);
    for (let i = 0; i < 256; i++) { const a = (i / 256) * DS.TAU; gx[i] = Math.cos(a); gy[i] = Math.sin(a); }
    const wrap = (v, n) => ((v % n) + n) % n;
    const noise = function (x, y, period) {
      const n = period || 256;
      const xi = Math.floor(x), yi = Math.floor(y), fx = x - xi, fy = y - yi;
      const x0 = wrap(xi, n), x1 = wrap(xi + 1, n), y0 = wrap(yi, n), y1 = wrap(yi + 1, n);
      const u = fx * fx * fx * (fx * (fx * 6 - 15) + 10), v = fy * fy * fy * (fy * (fy * 6 - 15) + 10);
      const h00 = perm[perm[x0 & 255] + (y0 & 255)], h10 = perm[perm[x1 & 255] + (y0 & 255)];
      const h01 = perm[perm[x0 & 255] + (y1 & 255)], h11 = perm[perm[x1 & 255] + (y1 & 255)];
      const a = gx[h00] * fx + gy[h00] * fy, b = gx[h10] * (fx - 1) + gy[h10] * fy;
      const c = gx[h01] * fx + gy[h01] * (fy - 1), d = gx[h11] * (fx - 1) + gy[h11] * (fy - 1);
      const top = a + (b - a) * u, low = c + (d - c) * u;
      return (top + (low - top) * v) * 1.5;
    };
    noise.fbm = function (x, y, octaves, period) {
      let sum = 0, amp = 0.5, f = 1;
      for (let i = 0; i < octaves; i++) { sum += amp * noise(x * f, y * f, period ? period * f : 0); f *= 2; amp *= 0.5; }
      return sum;
    };
    return noise;
  };

  /** Minimal event emitter: the simulation announces, sound / effects / HUD listen. */
  DS.Emitter = class {
    constructor() { this.handlers = []; }
    on(fn) { this.handlers.push(fn); return this; }
    emit(type, data) { for (const fn of this.handlers) fn(type, data || {}); }
  };

  /**
   * Body layout shared by hit detection and drawing, so what you see is what you hit.
   * crouch 0..1 = standing to kneeling, duck 0..1 = kneeling to tucked behind cover.
   */
  DS.pose = function (crouch, duck) {
    const L = DS.lerp;
    const hipX = L(-1, L(-5, -8, duck), crouch), hipY = -L(35, L(24, 15, duck), crouch);
    const lean = L(0.05, L(0.1, 1.08, duck), crouch);
    const sx = Math.sin(lean), cy = Math.cos(lean);
    const neckX = hipX + sx * 22, neckY = hipY - cy * 22;
    return {
      lean, hipX, hipY, neckX, neckY,
      shX: hipX + sx * 18.5, shY: hipY - cy * 18.5,
      headX: neckX + 2 + sx * 3, headY: neckY - L(7.5, 5.5, crouch * duck)
    };
  };
})(typeof window !== 'undefined' ? window : globalThis);
