/* render.js: camera, layered battlefield, scope, light and weather. Reads a Mission, never changes it. */
(function (root) {
  'use strict';
  const DS = root.DS, Art = DS.Art;
  const { clamp, lerp, damp, smooth, TAU } = DS;

  /* ---- battlefield: everything that can be painted once per level -------------------- */
  class Battlefield {
    constructor(mission, quality) {
      const d = mission.def, env = d.env, q = quality;
      this.m = mission; this.env = env;
      const back = Art.backdrop(env, d.seed, Math.round(1920 * Math.min(1, q + 0.2)), Math.round(720 * Math.min(1, q + 0.2)));
      this.back = back.c; this.horizon = back.horizon;
      this.mid = Art.midBank(env, d.seed, 1700, 260);
      this.sand = Art.sand(env, d.seed);
      this.storm = d.fog > 0.02 || d.id === 0 ? Art.stormSheet(Art.mix(env.haze, env.sky[1], 0.35), d.seed) : null;
      const S = 2 + q * 0.7;
      this.sprites = new Map();
      mission.props.forEach((p, i) => {
        if (p.k === 'wall' || p.k === 'ruin') p.w = p.w || 26;
        this.sprites.set(p, { back: DS.Props.sprite(p, env, S, d.seed * 13 + i * 7), front: DS.Props.sprite(p, env, S, d.seed * 13 + i * 7, 'front') });
      });
      const C = (box, fn, seed) => DS.Props.custom(box, env, S, seed || 5, fn);
      this.things = {
        drum: C([-14, -38, 14, 6], (p) => { p.surface(-11, -34, 22, 36, '#9c3a26', { streaks: 6 }); for (const y of [-34, -23, -12, -1]) p.surface(-12, y, 24, 2.4, '#b4523a'); p.g.fillStyle = '#e8cf9a'; p.poly([[0, -21], [5, -13], [-5, -13]], '#e8cf9a'); }),
        generator: C([-36, -46, 36, 6], (p) => { p.surface(-30, -36, 60, 32, '#6f6a45', { streaks: 6 }); p.surface(-32, -39, 64, 5, '#837d55'); for (let i = 0; i < 7; i++) p.recess(-24 + i * 4, -29, 2, 16); p.surface(10, -29, 14, 11, '#3a3a34'); p.g.fillStyle = '#ffb84a'; p.g.fillRect(12, -27, 3, 2); p.g.fillStyle = '#c9432e'; p.g.fillRect(17, -27, 3, 2); p.beam(20, -38, 20, -45, 3, '#3b352e'); p.surface(-30, -4, 60, 7, '#2f2a25'); }),
        radio: C([-24, -68, 24, 6], (p) => { p.surface(-17, -39, 34, 40, '#4f5a45', { streaks: 4 }); p.surface(-19, -41, 38, 4, '#66725a'); p.g.fillStyle = '#c9e6a5'; p.g.fillRect(-12, -33, 13, 7); p.g.fillStyle = '#1d211b'; for (const x of [6, 12]) { p.g.beginPath(); p.g.arc(x, -30, 2.4, 0, 7); p.g.fill(); } for (let i = 0; i < 5; i++) p.recess(-12 + i * 5, -20, 3, 12); p.beam(12, -40, 17, -66, 1.2, '#2a2824'); }),
        ammo: C([-36, -42, 36, 6], (p) => { for (const [x, y] of [[-31, -17], [0, -17], [-16, -34]]) { p.surface(x, y, 31, 17, '#66683f', { streaks: 3 }); p.surface(x, y, 31, 3, '#7d7f52'); p.g.fillStyle = '#d9c46a'; p.g.fillRect(x + 8, y + 8, 14, 3); } })
      };
      this.truck = C([-104, -96, 104, 4], (p) => DS.Props.drawTruck(p, false), 9);
      this.burnt = C([-104, -96, 104, 4], (p) => DS.Props.drawTruck(p, true), 9);
      if (d.phases.some((p) => p.heli)) this.heli = C([-100, -50, 170, 50], paintHeli, 3);
      if (d.walk) this.walk = this.paintWalk(d, S);
      this.scatter = this.makeScatter(d);
      this.path = new Path2D(); this.edge = new Path2D();
      const g = mission.ground; this.path.moveTo(-900, 900);
      for (let x = -900; x <= d.world + 1100; x += 9) { this.path.lineTo(x, g(x)); x === -900 ? this.edge.moveTo(x, g(x)) : this.edge.lineTo(x, g(x)); }
      this.path.lineTo(d.world + 1100, 900); this.path.closePath();
    }
    makeScatter(d) {
      const r = DS.rng(d.seed + 77), list = [];
      for (let i = 0; i < d.world / 17; i++) {
        const x = r.range(-200, d.world + 300), deep = r() < 0.5 ? r() * 90 : 0;
        list.push({ x, y: this.m.ground(x) + deep, s: r.range(1, deep ? 5 : 3.4), k: r() < 0.24 && !deep ? 'grass' : 'stone', c: r(), seed: r() * 9 });
      }
      return list;
    }
    /** The bombed-out building the player climbs on level 4. */
    paintWalk(d, S) {
      const w = d.walk, g0 = this.m.ground, x0 = w[1][0] - 20, x1 = w[4][0] + 24, base = g0(x0) + 40;
      const F = (x) => this.m.floor(x), hi0 = w[2][0], hi1 = w[3][0];
      return DS.Props.custom([x0, F(hi0) - 150, x1, base + 90], this.env, S, 17, (p) => {
        const g = p.g, top = F(hi0) - 128;
        p.poly([[hi0 - 40, base + 70], [hi0 - 40, top + 40], [hi0 - 12, top + 10], [hi0 + 40, top], [hi0 + 78, top + 26], [hi0 + 120, top + 22], [hi0 + 150, top + 62], [hi1 - 34, top + 58], [hi1 + 4, top + 92], [hi1 + 10, base + 90]]);
        p.surface(hi0 - 44, top, hi1 - hi0 + 60, 260, '#94785a', { path: 1, streaks: 0 });
        p.recess(hi0 + 20, F(hi0 + 20) - 92, 44, 54); p.recess(hi0 + 24, F(hi0) + 24, 46, 60); p.recess(hi1 - 90, F(hi1) + 26, 40, 60);
        p.cracks(hi0 - 30, top + 40, 240, 150, 14); p.holes(hi0 - 30, top + 30, 250, 170, 34);
        const slab = (a, b, c, th) => { p.poly([[a, F(a)], [b, F(b)], [b, F(b) + th], [a, F(a) + th]]); p.surface(Math.min(a, b), Math.min(F(a), F(b)) - 2, Math.abs(b - a), Math.abs(F(a) - F(b)) + th + 4, c, { path: 1 }); };
        for (let i = 0; i < 26; i++) { const x = lerp(w[1][0], hi0, p.r()), s = 5 + p.r() * 12, y = F(x) + 4 + p.r() * 34; p.poly([[x, y], [x + s, y - s * 0.4], [x + s * 1.5, y + s * 0.6], [x + s * 0.2, y + s]], Art.mix('#a28261', '#503827', p.r())); }
        for (let i = 0; i < 26; i++) { const x = lerp(hi1, w[4][0], p.r()), s = 5 + p.r() * 12, y = F(x) + 4 + p.r() * 34; p.poly([[x, y], [x + s, y - s * 0.4], [x + s * 1.5, y + s * 0.6], [x + s * 0.2, y + s]], Art.mix('#a28261', '#503827', p.r())); }
        slab(w[1][0], hi0, '#a88b69', 12); slab(hi1, w[4][0], '#a88b69', 12); slab(hi0 - 6, hi1 + 6, '#b99b77', 14);
        g.strokeStyle = '#4b3a2f'; g.lineWidth = 1.3; for (let i = 0; i < 6; i++) { g.beginPath(); g.moveTo(hi1 + 6, F(hi1) + 3 + i * 2); g.quadraticCurveTo(hi1 + 16, F(hi1) + i * 2, hi1 + 20 + p.r() * 14, F(hi1) + 12 + p.r() * 14); g.stroke(); }
      });
    }
  }

  function paintHeli(p) {
    const g = p.g, c = '#4d4c3b';
    g.beginPath(); g.moveTo(40, -20); g.lineTo(150, -14); g.lineTo(152, -5); g.lineTo(44, 14); g.closePath(); p.surface(40, -22, 114, 38, c, { path: 1, streaks: 0 });
    p.poly([[138, -14], [154, -42], [163, -42], [158, -6], [146, -4]]); p.surface(136, -44, 28, 42, c, { path: 1 }); p.poly([[128, -10], [148, -11], [146, -6], [128, -6]], '#2f2e25');
    g.beginPath(); g.moveTo(-84, 8); g.quadraticCurveTo(-84, -14, -52, -24); g.lineTo(38, -28); g.quadraticCurveTo(58, -24, 58, 0); g.quadraticCurveTo(54, 24, 20, 27); g.lineTo(-52, 27); g.quadraticCurveTo(-82, 24, -84, 8); g.closePath(); p.surface(-86, -30, 146, 60, c, { path: 1, streaks: 12 });
    g.beginPath(); g.moveTo(-18, -26); g.quadraticCurveTo(-14, -46, 4, -46); g.lineTo(30, -42); g.lineTo(42, -26); g.closePath(); p.surface(-20, -48, 64, 24, '#5d5b47', { path: 1 }); p.recess(-10, -40, 10, 9); p.beam(4, -46, 4, -50, 6, '#2c2a24');
    g.beginPath(); g.moveTo(-82, 4); g.quadraticCurveTo(-78, -14, -52, -21); g.lineTo(-38, -21); g.lineTo(-40, 6); g.closePath(); const d = g.createLinearGradient(-80, -20, -40, 8); d.addColorStop(0, '#d8cdb4'); d.addColorStop(0.35, '#5c7076'); d.addColorStop(1, '#17201f'); g.fillStyle = d; g.fill(); g.strokeStyle = '#24231d'; g.lineWidth = 2; g.stroke(); g.beginPath(); g.moveTo(-60, -18); g.lineTo(-62, 6); g.stroke();
    p.recess(-22, -16, 40, 34); g.fillStyle = '#3c3b2f'; g.fillRect(18, -16, 14, 34); g.fillStyle = 'rgba(190,60,40,.85)'; g.beginPath(); g.arc(46, -4, 6, 0, 7); g.fill();
    p.surface(-58, 26, 26, 7, '#24221d'); p.beam(-58, 31, -84, 33, 3, '#191714'); p.surface(-14, 28, 34, 8, '#3a392d'); p.beam(-44, 27, -50, 42, 2, '#2b2924'); p.beam(22, 27, 28, 42, 2, '#2b2924'); p.beam(-66, 43, 48, 43, 3, '#2b2924');
    p.holes(-50, -18, 90, 40, 8);
  }

  /* ---- renderer ------------------------------------------------------------------------ */
  class Renderer {
    constructor(canvas) {
      this.canvas = canvas; this.g = canvas.getContext('2d', { alpha: false });
      this.cam = { x: 700, y: -260 }; this.look = 700; this.lift = 0; this.scope = 0; this.zoom = 3.2; this.time = 0;
      this.scale = Math.min(root.devicePixelRatio || 1, 1.5); this.slow = 0; this.cine = null; this.nvg = false; this.lightning = 0;
      this.grain = this.makeGrain();
      this.resize();
    }
    makeGrain() { const c = Art.canvas(160, 160), g = c.getContext('2d'), i = g.createImageData(160, 160); for (let k = 0; k < i.data.length; k += 4) { const v = Math.random() * 255; i.data[k] = i.data[k + 1] = i.data[k + 2] = v; i.data[k + 3] = 255; } g.putImageData(i, 0, 0); return c; }
    resize() {
      const r = this.canvas.getBoundingClientRect(); this.w = Math.max(200, r.width); this.h = Math.max(200, r.height);
      this.canvas.width = Math.round(this.w * this.scale); this.canvas.height = Math.round(this.h * this.scale);
      this.base = Math.max(0.42, Math.min(this.h / 600, this.w / 720));
    }
    /** Lower the internal resolution if this device cannot hold a smooth frame rate. */
    adapt(ms) {
      this.slow = lerp(this.slow, ms, 0.04);
      if (this.slow > 23 && this.scale > 0.8 && this.time > (this.nextAdapt || 2)) { this.scale = Math.max(0.75, this.scale - 0.2); this.nextAdapt = this.time + 2; this.dirty = true; }
    }
    load(m, quality) { this.field = new Battlefield(m, quality); this.m = m; this.look = m.player.x + 380; this.lift = 0; this.scope = 0; this.cine = null; this.nvg = false; this.snap = true; this.camera(0.016); this.fx = new DS.Effects(m.def.env, m.ground); }

    halfW() { return this.w / this.base / 2; }
    camera(dt) {
      const m = this.m, hw = this.halfW();
      this.look = clamp(this.look, Math.min(-60 + hw, 500), Math.max(500, m.def.world + 120 - hw));
      const ty = m.ground(this.look) * 0.8 - Math.min(150, this.h / this.base * 0.2) + this.lift;
      const k = this.snap ? 1 : 1 - Math.exp(-dt * 14); this.snap = false;
      this.free = this.free || { x: this.look, y: ty };
      this.free.x = lerp(this.free.x, this.look, k); this.free.y = lerp(this.free.y, ty, k * 0.6 + (k === 1 ? 0.4 : 0));
      this.scope = clamp(this.scope + (m.scoped ? dt : -dt) * 6.5, 0, 1);
      const s = smooth(0, 1, this.scope), a = m.aimPoint();
      this.cam.x = lerp(this.free.x, a.x, s); this.cam.y = lerp(this.free.y, a.y, s);
      this.z = this.base * lerp(1, this.zoom, s);
      if (this.cine) { const c = this.cine, e = smooth(0, 0.25, c.t); this.cam.x = lerp(this.cam.x, c.x, e); this.cam.y = lerp(this.cam.y, c.y, e); this.z = lerp(this.z, this.base * c.z, e); }
    }
    toWorld(sx, sy) { return { x: this.cam.x + (sx - this.w / 2) / this.z, y: this.cam.y + (sy - this.h / 2) / this.z }; }
    toScreen(x, y) { return { x: (x - this.cam.x) * this.z + this.w / 2, y: (y - this.cam.y) * this.z + this.h / 2 }; }
    scopeRadius() { return Math.min(this.w, this.h) * 0.465; }

    draw(dt, o) {
      // Resizing clears the canvas, so it only happens right before a repaint.
      if (this.dirty) { this.dirty = false; this.resize(); }
      const g = this.g, m = this.m, f = this.field, env = f.env, w = this.w, h = this.h;
      this.time += dt; this.fx.update(dt, m); this.camera(dt);
      const scoped = this.scope > 0.55 && !this.cine, nvg = scoped && this.nvg && m.def.nvg;
      const sh = this.fx.shake * (scoped ? 0.55 : 1), jx = (Math.random() - 0.5) * sh, jy = (Math.random() - 0.5) * sh;
      g.setTransform(this.scale, 0, 0, this.scale, 0, 0);
      g.save();
      const R = this.scopeRadius();
      if (scoped) { g.fillStyle = '#050403'; g.fillRect(0, 0, w, h); g.beginPath(); g.arc(w / 2, h / 2, R, 0, TAU); g.clip(); }
      const z = this.z, cx = this.cam.x, cy = this.cam.y;
      this.view = { x0: cx - w / 2 / z, x1: cx + w / 2 / z };
      this.drawBack(g, jx, jy);

      g.save(); g.translate(w / 2 + jx, h / 2 + jy); g.scale(z, z); g.translate(-cx, -cy);
      this.world(g, nvg);
      g.restore();

      const fog = m.fogNow();
      if (fog > 0.01) this.weather(g, fog * (scoped ? 0.93 : 1), 0);
      if (!scoped) {
        g.save(); g.translate(w / 2 + jx, h / 2 + jy); g.scale(z, z); g.translate(-cx, -cy); this.player(g); g.restore();
        if (fog > 0.01) this.weather(g, fog * 0.32, 1);
      }
      this.motes(g, dt, fog);
      if (env.lightning) this.storm(g, dt);
      if (this.fx.flash > 0) { g.fillStyle = `rgba(255,226,170,${this.fx.flash})`; g.fillRect(0, 0, w, h); }
      if (nvg) this.nightVision(g);
      g.globalAlpha = nvg ? 0.16 : 0.03; g.fillStyle = g.createPattern(this.grain, 'repeat'); g.save(); g.translate(-Math.random() * 160, -Math.random() * 160); g.fillRect(0, 0, w + 160, h + 160); g.restore(); g.globalAlpha = 1;
      g.restore();
      this.labels(g);
      if (scoped) this.scopeOverlay(g, R, o, nvg);
      else if (o && o.reticle && !this.cine) this.crosshair(g, o);
      if (this.cine) { g.fillStyle = '#080605'; const b = h * 0.11 * smooth(0, 0.2, this.cine.t); g.fillRect(0, 0, w, b); g.fillRect(0, h - b, w, b); }
    }

    drawBack(g, jx, jy) {
      const w = this.w, h = this.h, f = this.field, m = this.m, k = this.z / this.base, cx = this.cam.x, cy = this.cam.y;
      const bw = f.back.width, bh = f.back.height, zb = 1 + (k - 1) * 0.5;
      const s = Math.max((w * 1.16) / bw, (h * 0.66) / f.horizon);
      const t = clamp(cx / m.def.world, 0, 1), bx = t * (bw * s - w) + w / 2;
      const hy = h / 2 + (-84 - (cy + 150) * (0.3 + (k - 1) * 0.14)) * this.base * zb;
      g.fillStyle = f.env.sky[0]; g.fillRect(0, 0, w, h);
      g.fillStyle = f.env.lit; g.fillRect(0, hy, w, h - hy);
      g.imageSmoothingQuality = 'medium';
      g.drawImage(f.back, w / 2 - bx * zb + jx * 0.3, hy - f.horizon * s * zb + jy * 0.3, bw * s * zb, bh * s * zb);
      const par = 0.5, mw = 4300, mh = 330, mx = w / 2 + (-900 - cx * par) * this.z, my = h / 2 + (-134 - cy * 0.72 - 42) * this.z + jy * 0.6;
      g.drawImage(f.mid, mx + jx * 0.6, my, mw * this.z, mh * this.z);
      const d = g.createLinearGradient(0, hy - 60, 0, h); d.addColorStop(0, Art.alpha(f.env.haze, 0)); d.addColorStop(0.45, Art.alpha(f.env.haze, f.env.night ? 0.14 : 0.3)); d.addColorStop(1, Art.alpha(f.env.haze, 0.06)); g.fillStyle = d; g.fillRect(0, hy - 60, w, h);
    }

    sprite(g, s, x, y) { g.drawImage(s.c, x + s.x, y + s.y, s.w, s.h); }
    /** Cover sits on top of the sand, so crop its buried base and drift some sand against it. */
    planted(g, p) {
      const f = this.field, s = f.sprites.get(p).back, k = s.c.width / s.w, h = Math.min(s.h, 5 - s.y);
      g.drawImage(s.c, 0, 0, s.c.width, h * k, p.x + s.x, p.y + s.y, s.w, h);
      if (p.up || !f.pattern) return;
      g.fillStyle = f.pattern; g.beginPath(); g.ellipse(p.x, p.y + 7, (p.w || 60) * 0.72, 5.5, 0, 0, TAU); g.fill();
    }
    shadow(g, x, y, rx, a) { g.fillStyle = `rgba(20,8,6,${a})`; g.beginPath(); g.ellipse(x - this.field.env.side * rx * 0.42, y + 1.5, rx, Math.min(7, rx * 0.13 + 1.4), 0, 0, TAU); g.fill(); }

    world(g, nvg) {
      const m = this.m, f = this.field, env = f.env, v = this.view, t = this.time;
      const seen = (x, r) => x > v.x0 - r && x < v.x1 + r;
      const COVER = { sandbag: 1, barrier: 1, hesco: 1, rock: 1, crates: 1, parapet: 1, wall: 1, wreck: 1 };
      for (const p of m.props) if (!COVER[p.k] && seen(p.x, 330)) { this.sprite(g, f.sprites.get(p).back, p.x, p.y); if (p.k === 'flag') this.flag(g, p, t); }
      for (const e of m.enemies) if (e.win && seen(e.x, 60)) { g.save(); g.beginPath(); g.rect(e.win.x - e.win.w / 2, e.win.y - e.win.h, e.win.w, e.win.h); g.clip(); this.enemy(g, e, nvg); g.restore(); }
      if (f.walk && seen(575, 420)) this.sprite(g, f.walk, 0, 0);

      // Ground: textured sand, a sunlit lip and layered depth.
      if (!f.pattern) { f.pattern = g.createPattern(f.sand, 'repeat'); f.pattern.setTransform(new DOMMatrix().scale(0.42)); }
      g.fillStyle = f.pattern; g.fill(f.path);
      for (const [dy, a] of [[20, 0.1], [52, 0.13], [100, 0.16], [170, 0.2]]) { g.save(); g.translate(0, dy); g.fillStyle = Art.alpha(env.deep, a); g.fill(f.path); g.restore(); }
      g.strokeStyle = Art.alpha(env.night ? '#a9c0f0' : '#ffe9b8', env.night ? 0.3 : 0.5); g.lineWidth = 1.8; g.stroke(f.edge);
      for (const k of this.fx.marks) { const d = g.createRadialGradient(k.x, k.y, 0, k.x, k.y, k.r); d.addColorStop(0, 'rgba(18,10,8,.75)'); d.addColorStop(1, 'rgba(18,10,8,0)'); g.fillStyle = d; g.save(); g.clip(f.path); g.fillRect(k.x - k.r, k.y - 10, k.r * 2, k.r); g.restore(); }
      for (const s of f.scatter) if (seen(s.x, 10)) this.pebble(g, s, env);
      for (const p of m.props) if (seen(p.x, 330) && (p.k === 'palm' || p.k === 'gate' || (COVER[p.k] && !p.pc && !p.up))) this.shadow(g, p.x, p.y, (p.w || 70) * 0.62, 0.32);

      this.range(g, m);
      for (const o of m.things) if (seen(o.x, 60)) this.thing(g, o);
      this.markers(g, m, t);
      for (const tr of m.trucks) if (seen(tr.x, 130)) this.truck(g, tr);
      for (const e of m.enemies) if (!e.win && !e.gone && seen(e.x, 90)) { if (!e.plat) this.shadow(g, e.x, m.ground(e.x), 24, 0.36); this.enemy(g, e, nvg); }
      for (const p of m.props) { const s = f.sprites.get(p); if (s.front && seen(p.x, 80)) this.sprite(g, s.front, p.x, p.y); }
      for (const p of m.props) if (COVER[p.k] && !p.pc && seen(p.x, 120)) this.planted(g, p);
      if (m.heli && !m.heli.gone) this.helicopter(g, m.heli);
      this.lights(g, m, nvg);
      this.bullets(g, m);
      this.fx.draw(g, v);
    }

    pebble(g, s, env) {
      if (s.k === 'grass') { g.strokeStyle = Art.mix(env.night ? '#33405a' : '#8d7a42', env.deep, s.c * 0.5); g.lineWidth = 0.8; g.beginPath(); for (let i = 0; i < 7; i++) { const a = (i - 3) * 0.24 + Math.sin(this.time * 1.8 + s.seed + i) * 0.07; g.moveTo(s.x + i - 3, s.y + 1); g.quadraticCurveTo(s.x + i - 3 + a * 6, s.y - s.s * 2.6, s.x + i - 3 + a * 17, s.y - s.s * 4.4); } g.stroke(); return; }
      g.fillStyle = Art.alpha(env.deep, 0.55); g.beginPath(); g.ellipse(s.x - env.side * s.s * 0.5, s.y + s.s * 0.35, s.s * 1.3, s.s * 0.5, 0, 0, TAU); g.fill();
      g.fillStyle = Art.mix(env.deep, env.lit, 0.35 + s.c * 0.4); g.beginPath(); g.ellipse(s.x, s.y, s.s, s.s * 0.66, s.seed, 0, TAU); g.fill();
      g.fillStyle = Art.alpha(env.lit, 0.4); g.beginPath(); g.ellipse(s.x + env.side * s.s * 0.25, s.y - s.s * 0.2, s.s * 0.5, s.s * 0.26, s.seed, 0, TAU); g.fill();
    }
    flag(g, p, t) { const y = p.y - 136, c = p.k && this.m.def.id === 1 ? '#a08a52' : '#7d2a20'; for (let i = 0; i < 9; i++) { const a = Math.sin(t * 4 - i * 0.7) * i * 0.6, b = Math.sin(t * 4 - (i + 1) * 0.7) * (i + 1) * 0.6; g.fillStyle = Art.mix(c, '#1a0d0a', 0.16 + 0.16 * Math.cos(t * 4 - i * 0.7)); g.beginPath(); g.moveTo(p.x + 1 + i * 5, y + a); g.lineTo(p.x + 6.4 + i * 5, y + b); g.lineTo(p.x + 6.4 + i * 5, y + 27 + b); g.lineTo(p.x + 1 + i * 5, y + 27 + a); g.fill(); } }

    enemy(g, e, nvg) {
      const o = { x: e.x, y: e.y, face: e.face, aim: e.aimA + e.recoil * 0.08, crouch: e.crouch, duck: e.duck, walk: e.walk, moving: e.moving, recoil: e.recoil, flash: e.flash, type: e.type, t: this.time };
      if (!e.alive) { o.dead = e.deadT; o.fall = e.fall; o.spin = e.tumble; }
      DS.Soldier.draw(g, o, nvg ? NVG_ENV : this.field.env);
      if (e.alive && e.charge > 0.05) { const a = e.aimA, p = DS.pose(e.crouch, e.duck), x = e.x + e.face * (p.shX + 26), y = e.y + p.shY - 8 - Math.sin(a) * 26, r = 5 + e.charge * 22; g.globalCompositeOperation = 'lighter'; g.globalAlpha = e.charge * (0.7 + 0.3 * Math.sin(this.time * 30)); g.drawImage(this.fx.sprites.hot, x - r, y - r, r * 2, r * 2); g.fillStyle = '#fff6da'; g.fillRect(x - r * 1.5, y - 0.5, r * 3, 1); g.fillRect(x - 0.5, y - r, 1, r * 2); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    }
    player(g) {
      const m = this.m, u = m.player, f = this.field, a = m.aimPoint(), gun = m.gun(a.x, a.y);
      if (u.x < this.view.x0 - 90 || u.x > this.view.x1 + 90) return;
      this.shadow(g, u.x, u.y, 25, 0.36);
      const ang = u.face > 0 ? -gun.a : -(Math.PI - gun.a), wrap = Math.atan2(Math.sin(ang), Math.cos(ang));
      const low = m.scoped || Math.abs(u.vx) < 30 ? 0 : 0.4;
      const o = { x: u.x, y: u.y, face: u.face, aim: clamp(wrap, -1.1, 1.1) * (1 - u.duck * 0.8) - low + u.recoil * 0.1, crouch: u.stance, duck: u.duck, walk: u.walk, moving: clamp(Math.abs(u.vx) / 60, 0, 1), recoil: u.recoil, flash: u.flash, bolt: clamp(u.boltT / DS.PHYS.BOLT_TIME, 0, 1), reload: u.reloadT > 0 ? 1 - u.reloadT / DS.PHYS.RELOAD_TIME : 0, type: 'player', t: this.time };
      if (u.hp <= 0) { o.dead = m.endT; o.fall = -1; }
      DS.Soldier.draw(g, o, f.env);
      for (const p of m.props) if (p.pc) { if (!p.up) this.shadow(g, p.x, p.y, 36, 0.3); this.planted(g, p); }
    }

    range(g, m) {
      for (const p of m.plates) {
        const gy = m.ground(p.base), top = gy - p.h - (p.rise || 0) - 30;
        g.lineWidth = 2.6; g.strokeStyle = '#4b3c30'; g.beginPath();
        if (p.sway) { for (const s of [-1, 1]) { g.moveTo(p.base + s * (p.sway + 34), m.ground(p.base + s * (p.sway + 34)) + 6); g.lineTo(p.base + s * (p.sway + 26), top); } g.moveTo(p.base - p.sway - 32, top); g.lineTo(p.base + p.sway + 32, top); g.stroke(); g.lineWidth = 1; g.beginPath(); g.moveTo(p.x - 7, top); g.lineTo(p.x - 7, p.y - 10); g.moveTo(p.x + 7, top); g.lineTo(p.x + 7, p.y - 10); g.stroke(); }
        else { for (const s of [-1, 1]) { g.moveTo(p.x + s * 27, gy + 6); g.lineTo(p.x + s * 18, p.y - 27); } g.moveTo(p.x - 24, p.y - 26); g.lineTo(p.x + 24, p.y - 26); g.stroke(); g.lineWidth = 1; g.beginPath(); g.moveTo(p.x - 6, p.y - 26); g.lineTo(p.x - 6, p.y - 10); g.moveTo(p.x + 6, p.y - 26); g.lineTo(p.x + 6, p.y - 10); g.stroke(); }
        g.save(); g.translate(p.x, p.y - p.r); g.rotate(Math.sin(this.time * 17) * p.swing * 0.9); g.translate(0, p.r);
        for (const [r, c] of [[1, '#d9cbb0'], [0.72, '#b5452e'], [0.44, '#e6d9bd'], [0.17, '#b5452e']]) { g.fillStyle = p.hit ? Art.mix(c, '#5b4c3d', 0.55) : c; g.beginPath(); g.arc(0, 0, p.r * r, 0, TAU); g.fill(); }
        g.strokeStyle = 'rgba(40,24,16,.6)'; g.lineWidth = 1.2; g.beginPath(); g.arc(0, 0, p.r, 0, TAU); g.stroke();
        if (p.hit) { g.fillStyle = '#221712'; g.beginPath(); g.arc(p.r * 0.2, -p.r * 0.1, 2.2, 0, TAU); g.fill(); }
        g.restore();
      }
    }
    thing(g, o) {
      if (o.up > 12) { g.fillStyle = '#4f3b2a'; g.fillRect(o.x - 22, o.y - 1, 44, 4); g.fillRect(o.x - 19, o.y, 3.4, o.up + 6); g.fillRect(o.x + 16, o.y, 3.4, o.up + 6); g.fillStyle = 'rgba(255,225,170,.25)'; g.fillRect(o.x - 22, o.y - 1, 44, 1); }
      const s = this.field.things[o.k];
      if (o.alive) this.sprite(g, s, o.x, o.y);
      else { g.save(); g.translate(o.x, o.y); if (o.k !== 'radio') g.scale(1, 0.42); g.rotate(o.k === 'radio' ? 0.12 : -0.05); g.filter = 'none'; this.sprite(g, s, 0, 0); g.globalAlpha = 0.72; g.fillStyle = '#120b08'; g.fillRect(-o.w / 2, -o.h, o.w, o.h); g.restore(); }
    }
    markers(g, m, t) {
      for (const k of m.pickups) if (!k.taken) {
        const y = k.y - 11 - Math.sin(t * 2.4) * 2; g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.4; g.drawImage(this.fx.sprites.glow, k.x - 34, y - 34, 68, 68); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over';
        g.fillStyle = k.k === 'med' ? '#d9ccb0' : '#5f6440'; g.fillRect(k.x - 13, y - 8, 26, 17); g.fillStyle = 'rgba(20,10,5,.3)'; g.fillRect(k.x - 13, y + 2, 26, 7); g.fillStyle = '#3a2f22'; g.fillRect(k.x - 5, y - 11, 10, 3);
        if (k.k === 'med') { g.fillStyle = '#b5372a'; g.fillRect(k.x - 1.8, y - 5, 3.6, 10); g.fillRect(k.x - 5, y - 1.8, 10, 3.6); } else { g.fillStyle = '#e0bb55'; for (let i = 0; i < 4; i++) g.fillRect(k.x - 8 + i * 4.4, y - 3, 2.2, 8); }
      }
      for (const o of m.objectives) if (o.t === 'reach' && !o.done) {
        const y = m.floor(o.x);
        if (o.icon === 'case') { g.fillStyle = '#5a3a22'; g.fillRect(o.x - 13, y - 17, 26, 17); g.fillStyle = '#7b5232'; g.fillRect(o.x - 13, y - 17, 26, 4); g.fillStyle = '#d9b25c'; g.fillRect(o.x - 2, y - 13, 4, 4); g.strokeStyle = '#3a2415'; g.lineWidth = 1.6; g.strokeRect(o.x - 5, y - 21, 10, 4); }
        const b = y - 104 - Math.sin(t * 3) * 5; g.fillStyle = '#f2e6cb'; g.beginPath(); g.moveTo(o.x - 10, b); g.lineTo(o.x + 10, b); g.lineTo(o.x, b + 13); g.closePath(); g.fill();
      }
    }
    truck(g, t) {
      if (t.escaped) return;
      this.shadow(g, t.x, t.y, 100, 0.4); const j = t.speed > 5 ? Math.sin(this.time * 23) * 0.7 : 0;
      this.sprite(g, t.burning ? this.field.burnt : this.field.truck, t.x, t.y - 8 + j);
      if (t.alive) DS.Soldier.kit('rifle', this.field.env) && this.driver(g, t, j);
      for (const x of [-68, 38, 68]) DS.Props.wheel(g, t.x + x, t.y - 11, t.wheel);
      if (t.alive) { g.globalCompositeOperation = 'lighter'; g.globalAlpha = 0.6; g.drawImage(this.fx.sprites.glow, t.x - 148, t.y - 78, 110, 80); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; }
    }
    driver(g, t, j) { const K = DS.Soldier.kit('rifle', this.field.env); g.fillStyle = K.skin; g.beginPath(); g.arc(t.x - 60, t.y - 65 + j, 5, 0, TAU); g.fill(); g.fillStyle = K.wrap; g.beginPath(); g.arc(t.x - 59, t.y - 67 + j, 5.4, Math.PI * 0.9, TAU); g.fill(); g.fillRect(t.x - 64, t.y - 63 + j, 9, 5); }
    helicopter(g, c) {
      const f = this.field; g.save(); g.translate(c.x, c.y); g.rotate(-c.tilt);
      this.sprite(g, f.heli, 0, 0);
      if (!c.alive) { g.fillStyle = 'rgba(14,8,6,.45)'; g.fillRect(-70, -26, 128, 52); }
      const L = 128 * Math.abs(Math.cos(c.rotor)); g.fillStyle = 'rgba(28,24,20,.2)'; g.beginPath(); g.ellipse(4, -52, 132, 5, 0, 0, TAU); g.fill(); g.fillStyle = 'rgba(24,20,17,.75)'; g.fillRect(4 - L, -53, L * 2, 2.4);
      g.save(); g.translate(156, -34); g.fillStyle = 'rgba(28,24,20,.25)'; g.beginPath(); g.arc(0, 0, 20, 0, TAU); g.fill(); g.rotate(c.rotor * 1.4); g.fillStyle = 'rgba(24,20,17,.8)'; g.fillRect(-20, -1.2, 40, 2.4); g.restore();
      if (c.gunFlash > 0) { g.globalCompositeOperation = 'lighter'; g.drawImage(this.fx.sprites.hot, -104, 18, 32, 32); g.globalCompositeOperation = 'source-over'; }
      g.globalCompositeOperation = 'lighter'; if (Math.sin(this.time * 6) > 0.4) { g.globalAlpha = 0.8; g.drawImage(this.fx.sprites.fire, 150, -52, 18, 18); g.globalAlpha = 1; } g.restore();
      g.globalCompositeOperation = 'source-over';
    }

    lights(g, m, nvg) {
      const S = this.fx.sprites, env = this.field.env;
      g.globalCompositeOperation = 'lighter';
      if ((env.night || env.lamps) && !m.powerCut) for (const p of m.props) if (p.k === 'lamp' && p.x > this.view.x0 - 160 && p.x < this.view.x1 + 160) {
        const x = p.x - 21, y = p.y - 138; g.globalAlpha = 0.95; g.drawImage(S.glow, x - 46, y - 46, 92, 92); g.globalAlpha = 0.3;
        const d = g.createLinearGradient(0, y, 0, p.y); d.addColorStop(0, 'rgba(255,210,130,.9)'); d.addColorStop(1, 'rgba(255,190,110,.12)'); g.fillStyle = d; g.beginPath(); g.moveTo(x - 5, y); g.lineTo(x - 74, p.y); g.lineTo(x + 74, p.y); g.lineTo(x + 5, y); g.fill(); g.drawImage(S.glow, x - 100, p.y - 22, 200, 44); g.globalAlpha = 1;
      }
      for (const l of m.lights) {
        if (!l.on) continue;
        const hx = l.hit || 480, hy = m.floor(hx) - 10, r = 95;
        const d = g.createLinearGradient(l.x, l.y, hx, hy); d.addColorStop(0, 'rgba(225,235,255,.6)'); d.addColorStop(1, 'rgba(190,210,255,.1)'); g.fillStyle = d;
        g.beginPath(); g.moveTo(l.x, l.y - 4); g.lineTo(hx - r * 0.7, hy - 74); g.lineTo(hx - r * 0.2, hy + 14); g.lineTo(hx + r, hy + 6); g.lineTo(l.x, l.y + 5); g.closePath(); g.fill();
        g.globalAlpha = 0.6; g.drawImage(S.cold, hx - r * 1.5, hy - 34, r * 3, 72); g.globalAlpha = 1; g.drawImage(S.cold, l.x - 34, l.y - 34, 68, 68); g.fillStyle = '#fff'; g.beginPath(); g.arc(l.x, l.y, 7, 0, TAU); g.fill();
      }
      g.globalCompositeOperation = 'source-over';
      for (const l of m.lights) { g.fillStyle = '#26231f'; g.fillRect(l.x + 2, l.y - 10, 15, 20); g.fillRect(l.x + 6, l.y + 8, 5, 12); if (!l.on) { g.fillStyle = '#4a453d'; g.beginPath(); g.arc(l.x, l.y, 8, 0, TAU); g.fill(); } }
    }

    bullets(g, m) {
      for (const b of m.bullets) {
        const v = Math.hypot(b.vx, b.vy), ux = b.vx / v, uy = b.vy / v;
        if (b.rocket) { g.save(); g.translate(b.x, b.y); g.rotate(Math.atan2(b.vy, b.vx)); g.fillStyle = '#5c5a3c'; g.beginPath(); g.moveTo(11, 0); g.lineTo(2, -4.5); g.lineTo(-9, -2); g.lineTo(-9, 2); g.lineTo(2, 4.5); g.fill(); g.globalCompositeOperation = 'lighter'; g.drawImage(this.fx.sprites.fire, -36, -12, 28, 24); g.restore(); continue; }
        const near = this.cine && this.cine.bullet === b, len = Math.min(b.own === 'p' ? 190 : 110, Math.abs(b.x - b.sx));
        const d = g.createLinearGradient(b.x - ux * len, b.y - uy * len, b.x, b.y), c = b.own === 'p' ? '255,238,200' : '255,150,80'; d.addColorStop(0, `rgba(${c},0)`); d.addColorStop(1, `rgba(${c},${near ? 0.35 : 0.95})`);
        g.strokeStyle = d; g.lineWidth = near ? 3 : b.own === 'p' ? 1.7 : 1.9; g.beginPath(); g.moveTo(b.x - ux * len, b.y - uy * len); g.lineTo(b.x, b.y); g.stroke();
        if (near) {
          g.save(); g.translate(b.x, b.y); g.rotate(Math.atan2(b.vy, b.vx));
          for (let i = 1; i < 6; i++) { g.strokeStyle = `rgba(255,244,220,${0.34 - i * 0.055})`; g.lineWidth = 0.6; g.beginPath(); g.ellipse(-i * 7 - (this.time * 60) % 7, 0, 1.6 + i * 0.5, 3 + i * 1.9, 0, 0, TAU); g.stroke(); }
          const q = g.createLinearGradient(0, -2, 0, 2); q.addColorStop(0, '#ffe7ae'); q.addColorStop(0.45, '#c98b46'); q.addColorStop(1, '#5a3014'); g.fillStyle = q; g.beginPath(); g.moveTo(8, 0); g.quadraticCurveTo(4, -1.9, -1, -1.9); g.lineTo(-6, -1.6); g.lineTo(-6, 1.6); g.lineTo(-1, 1.9); g.quadraticCurveTo(4, 1.9, 8, 0); g.fill(); g.restore();
        }
      }
    }

    /* ---- atmosphere ---------------------------------------------------------------------- */
    weather(g, fog, layer) {
      const f = this.field, env = f.env, w = this.w, h = this.h, k = this.z / this.base;
      g.fillStyle = Art.alpha(Art.mix(env.haze, env.sky[1], 0.3), clamp(fog * fog * 0.98, 0, 0.94)); g.fillRect(0, 0, w, h);
      if (!f.storm) return;
      const wind = this.m.def.wind.x || 1, dir = wind < 0 ? -1 : 1;
      for (let i = 0; i < 2; i++) {
        const S = (1.1 + i * 0.7) * (0.8 + k * 0.35) * Math.max(1, h / 520), W = 1024 * S, H = 384 * S, sp = (120 + i * 190) * (0.5 + fog) * dir;
        let x = ((this.time * sp + i * 300 + layer * 500 - this.cam.x * this.z * 0.12 * (i + 1)) % W + W) % W - W;
        g.globalAlpha = clamp(fog * (0.72 - i * 0.12), 0, 1);
        for (; x < w; x += W) g.drawImage(f.storm, x, h * (0.62 - i * 0.2) - H * 0.5 + Math.sin(this.time * 0.4 + i) * 18, W + 1, H);
      }
      g.globalAlpha = 1;
    }
    motes(g, dt, fog) {
      const w = this.w, h = this.h, n = Math.round(clamp(w / 26, 16, 52) * (0.7 + fog * 1.5)), e = this.field.env, wx = this.m.windNow().x || 0.6;
      this.dust = this.dust || []; while (this.dust.length < n) this.dust.push({ x: Math.random(), y: Math.random(), d: 0.3 + Math.random(), s: Math.random() * 6 });
      const v = (wx * 0.012 + Math.sign(wx) * (0.014 + fog * 0.75)), c = Art.rgb(e.night ? '#9fb4e0' : '#ffe8bd');
      g.lineCap = 'round';
      for (let i = 0; i < n; i++) { const p = this.dust[i]; p.x = (p.x + v * p.d * dt + 1) % 1; p.y = (p.y + Math.sin(this.time * 0.7 + p.s) * 0.01 * dt + 1) % 1; g.strokeStyle = `rgba(${c[0]},${c[1]},${c[2]},${0.1 + 0.26 * p.d})`; g.lineWidth = p.d * 1.7; g.beginPath(); g.moveTo(p.x * w, p.y * h); g.lineTo(p.x * w - v * p.d * w * 0.05 - 0.5, p.y * h); g.stroke(); }
      g.lineCap = 'butt';
    }
    storm(g, dt) {
      this.lightning = Math.max(0, this.lightning - dt * 2.6);
      if (Math.random() < dt * 0.13) { this.lightning = 1; if (this.onThunder) this.onThunder(); }
      if (this.lightning > 0) { const a = this.lightning * (Math.sin(this.time * 60) > -0.2 ? 0.34 : 0.1); g.fillStyle = `rgba(255,220,170,${a})`; g.fillRect(0, 0, this.w, this.h); }
    }
    nightVision(g) {
      const w = this.w, h = this.h; g.globalCompositeOperation = 'color-dodge'; g.fillStyle = '#6f6f6f'; g.fillRect(0, 0, w, h);
      g.globalCompositeOperation = 'color'; g.fillStyle = '#3fae52'; g.fillRect(0, 0, w, h); g.globalCompositeOperation = 'source-over';
      g.fillStyle = 'rgba(0,26,8,.2)'; const o = (this.time * 30) % 4; for (let y = o; y < h; y += 4) g.fillRect(0, y, w, 1.3);
    }

    /* ---- screen-space overlays ------------------------------------------------------------- */
    labels(g) {
      const m = this.m, F = "'Saira Condensed', 'Arial Narrow', sans-serif"; g.textAlign = 'center';
      const scoped = this.scope > 0.55, R = this.scopeRadius(), inside = (p) => !scoped || Math.hypot(p.x - this.w / 2, p.y - this.h / 2) < R - 14;
      if (m.state === 'play' && !this.cine) for (const e of m.enemies) {
        if (!e.alive || (!e.spotted && e.aware < 0.3)) continue;
        const p = this.toScreen(e.x, e.y - 84 + e.crouch * 14); if (!inside(p) || p.x < 0 || p.x > this.w) continue;
        if (e.aware >= 1) { g.fillStyle = '#e4472b'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - 6, p.y - 10); g.lineTo(p.x + 6, p.y - 10); g.fill(); }
        else if (e.aware > 0.12) { g.lineWidth = 3; g.strokeStyle = 'rgba(20,12,8,.6)'; g.beginPath(); g.arc(p.x, p.y - 8, 8, 0, TAU); g.stroke(); g.strokeStyle = e.aware > 0.5 ? '#f0a33c' : '#f2e6cb'; g.beginPath(); g.arc(p.x, p.y - 8, 8, -Math.PI / 2, -Math.PI / 2 + e.aware * TAU); g.stroke(); g.fillStyle = '#f2e6cb'; g.font = `700 12px ${F}`; g.fillText('?', p.x, p.y - 4); }
        else { g.fillStyle = 'rgba(242,230,203,.85)'; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - 5, p.y - 7); g.lineTo(p.x + 5, p.y - 7); g.fill(); }
      }
      for (const t of this.fx.texts) {
        const p = this.toScreen(t.x, t.y), a = clamp((1.5 - t.t) * 2.4, 0, 1) * clamp(t.t * 12, 0, 1), y = p.y - 24 - t.t * 26; if (!inside(p)) continue;
        g.globalAlpha = a; g.lineJoin = 'round'; g.strokeStyle = 'rgba(18,10,6,.8)'; g.lineWidth = 4; g.font = `700 ${t.big ? 21 : 17}px ${F}`; g.strokeText(t.label, p.x, y); g.fillStyle = '#f7ecd3'; g.fillText(t.label, p.x, y);
        if (t.pts) { g.font = `600 17px ${F}`; g.strokeText('+' + t.pts, p.x, y + 19); g.fillStyle = '#ff9254'; g.fillText('+' + t.pts, p.x, y + 19); } g.globalAlpha = 1;
      }
    }
    crosshair(g, o) {
      const p = this.toScreen(this.m.aimPoint().x, this.m.aimPoint().y), r = 9 + this.m.player.recoil * 14 + Math.abs(this.m.player.vx) * 0.05, col = o.onTarget ? '#ff6a45' : '#fbf1da';
      for (const [c, w] of [['rgba(15,8,5,.7)', 5], [col, 2.4]]) { g.strokeStyle = c; g.lineWidth = w; g.beginPath(); for (const [x, y] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { g.moveTo(p.x + x * r, p.y + y * r); g.lineTo(p.x + x * (r + 11), p.y + y * (r + 11)); } g.stroke(); }
      g.fillStyle = col; g.fillRect(p.x - 1.5, p.y - 1.5, 3, 3); this.hitMark(g, p.x, p.y, o);
    }
    hitMark(g, x, y, o) { if (!(o.hitT > 0)) return; const k = o.hitT, r = 7 + (1 - k) * 6; g.strokeStyle = o.hitKill ? `rgba(255,92,56,${k})` : `rgba(255,248,230,${k})`; g.lineWidth = 2.6; g.beginPath(); for (const [a, b] of [[1, 1], [-1, 1], [1, -1], [-1, -1]]) { g.moveTo(x + a * r, y + b * r); g.lineTo(x + a * (r + 9), y + b * (r + 9)); } g.stroke(); }

    scopeOverlay(g, R, o, nvg) {
      const w = this.w, h = this.h, x = w / 2, y = h / 2, m = this.m, u = m.player, a = smooth(0.55, 1, this.scope), ink = nvg ? 'rgba(190,255,200,.95)' : m.def.env.night ? 'rgba(255,110,80,.9)' : 'rgba(12,8,6,.92)';
      // Tube shading and lens falloff.
      let d = g.createRadialGradient(x, y, R * 0.62, x, y, R); d.addColorStop(0, 'rgba(0,0,0,0)'); d.addColorStop(0.72, 'rgba(0,0,0,.2)'); d.addColorStop(0.93, 'rgba(0,0,0,.72)'); d.addColorStop(1, '#000'); g.fillStyle = d; g.beginPath(); g.arc(x, y, R + 1, 0, TAU); g.fill();
      const kick = u.recoil; if (kick > 0.05) { d = g.createRadialGradient(x, y + kick * R * 0.3, R * (1 - kick * 0.45), x, y, R * 1.05); d.addColorStop(0, 'rgba(0,0,0,0)'); d.addColorStop(1, `rgba(0,0,0,${kick})`); g.fillStyle = d; g.beginPath(); g.arc(x, y, R + 1, 0, TAU); g.fill(); }
      g.strokeStyle = '#1b1714'; g.lineWidth = 9; g.beginPath(); g.arc(x, y, R + 5, 0, TAU); g.stroke();
      d = g.createLinearGradient(x - R, y - R, x + R, y + R); d.addColorStop(0, 'rgba(235,210,170,.55)'); d.addColorStop(0.3, 'rgba(120,100,80,.12)'); d.addColorStop(0.7, 'rgba(0,0,0,0)'); d.addColorStop(1, 'rgba(200,170,130,.3)'); g.strokeStyle = d; g.lineWidth = 2; g.beginPath(); g.arc(x, y, R + 9, 0, TAU); g.stroke();
      // Mil reticle.
      g.save(); g.beginPath(); g.arc(x, y, R - 2, 0, TAU); g.clip(); g.globalAlpha = a; g.strokeStyle = ink; g.fillStyle = ink; g.lineWidth = 1.15; const gap = 7, mil = R / 9;
      g.beginPath(); g.moveTo(x - R, y); g.lineTo(x - gap, y); g.moveTo(x + gap, y); g.lineTo(x + R, y); g.moveTo(x, y - R); g.lineTo(x, y - gap); g.moveTo(x, y + gap); g.lineTo(x, y + R); g.stroke();
      g.lineWidth = 4; g.beginPath(); for (const [a1, b1] of [[-1, 0], [1, 0], [0, 1]]) { g.moveTo(x + a1 * R, y + b1 * R); g.lineTo(x + a1 * R * 0.62, y + b1 * R * 0.62); } g.stroke();
      g.lineWidth = 1.15; g.beginPath(); for (let i = 1; i < 6; i++) { const q = i % 2 ? 3.4 : 6; for (const s of [-1, 1]) { g.moveTo(x + s * i * mil, y - q); g.lineTo(x + s * i * mil, y + q); g.moveTo(x - q, y + s * i * mil); g.lineTo(x + q, y + s * i * mil); } } g.stroke();
      g.beginPath(); g.arc(x, y, 1.5, 0, TAU); g.fill(); g.globalAlpha = 1;
      if (o && o.holdover !== null && o.holdover !== undefined) { const p = this.toScreen(m.aimPoint().x, o.holdover); g.strokeStyle = 'rgba(255,96,58,.95)'; g.lineWidth = 2; g.beginPath(); g.arc(p.x, p.y, 5.5, 0, TAU); g.stroke(); g.fillStyle = 'rgba(255,96,58,.95)'; g.beginPath(); g.arc(p.x, p.y, 1.6, 0, TAU); g.fill(); }
      this.hitMark(g, x, y, o || {}); g.restore();
      // Data printed on the edge of the lens.
      const F = "'Saira Condensed', 'Arial Narrow', sans-serif", tone = nvg ? '#b9f7c3' : '#f4e8cd', txt = (s, X, Y, al, size) => { g.font = `600 ${size || 15}px ${F}`; g.textAlign = al; g.lineWidth = 3; g.strokeStyle = 'rgba(0,0,0,.7)'; g.strokeText(s, X, Y); g.fillStyle = tone; g.fillText(s, X, Y); };
      const q = R * 0.6; if (o && o.range) txt(o.range + ' m', x + q * 0.95, y - q * 0.75, 'left', 19); txt((this.zoom * 2).toFixed(1) + '×', x - q * 0.95, y - q * 0.75, 'right', 17);
      const wn = m.windNow(), sp = Math.hypot(wn.x, wn.y); if (sp > 0.3) { g.save(); g.translate(x + q * 1.0, y + q * 0.72); g.rotate(Math.atan2(wn.y, wn.x)); g.strokeStyle = tone; g.lineWidth = 2.4; g.beginPath(); g.moveTo(-13, 0); g.lineTo(12, 0); g.moveTo(5, -6); g.lineTo(13, 0); g.lineTo(5, 6); g.stroke(); g.restore(); txt(sp.toFixed(1) + ' m/s', x + q * 1.0, y + q * 0.72 + 27, 'center', 14); }
      const br = u.breath; if (br < 0.995) { g.lineWidth = 4; g.strokeStyle = 'rgba(0,0,0,.5)'; g.beginPath(); g.arc(x, y, R - 13, Math.PI * 0.62, Math.PI * 0.38, true); g.stroke(); g.strokeStyle = u.winded ? '#ff6a45' : tone; g.beginPath(); g.arc(x, y, R - 13, Math.PI * 0.62, Math.PI * (0.62 - 0.24 * br), true); g.stroke(); }
    }
  }
  const NVG_ENV = { haze: '#aabbcc', tint: 'rgba(230,240,230,.45)', side: 1 };
  DS.Renderer = Renderer;
})(window);
