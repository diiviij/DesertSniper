/* fx.js: particles, tracers, explosions and floating score text. Listens to mission events. */
(function (root) {
  'use strict';
  const DS = root.DS, Art = DS.Art;
  const { clamp, lerp } = DS;
  const MAX = 420;

  class Effects {
    constructor(env, ground) {
      this.env = env; this.ground = ground; this.list = []; this.texts = []; this.marks = []; this.waves = [];
      this.shake = 0; this.flash = 0;
      const n = !!env.night, k = (hex) => (env.tint ? Art.mix(hex, n ? '#1a2644' : env.haze, n ? 0.6 : 0.3) : hex);
      this.sprites = {
        dust: Art.puff(Art.mix(env.ground, env.lit, 0.7), 3, true), smoke: Art.puff(k('#4a4039'), 5, true), white: Art.puff(k('#c9bda8'), 6, true),
        fire: Art.puff('#ff9a3c', 8, true), hot: Art.puff('#fff0bf', 2, false), blood: Art.puff(k('#6e1a14'), 4, true), glow: Art.puff('#ffd08a', 2, false), cold: Art.puff('#cfe0ff', 2, false), green: Art.puff('#7fae5c', 7, true)
      };
    }
    add(o) { if (this.list.length >= MAX) this.list.shift(); o.t = 0; o.rot = o.rot === undefined ? Math.random() * 6.3 : o.rot; this.list.push(o); }
    puff(sprite, x, y, o) { this.add(Object.assign({ k: 'puff', sprite, x, y, vx: 0, vy: 0, life: 1, s0: 6, s1: 30, a: 0.8, drag: 2, g: 0, spin: (Math.random() - 0.5) * 0.8 }, o)); }
    chunk(x, y, vx, vy, color, size, life) { this.add({ k: 'chunk', x, y, vx, vy, color, size, life: life || 1.4, spin: (Math.random() - 0.5) * 18 }); }
    spark(x, y, vx, vy, life) { this.add({ k: 'spark', x, y, vx, vy, life: life || 0.35 }); }
    text(x, y, label, pts, big) { this.texts.push({ x, y, label, pts, big, t: 0 }); }

    burst(surface, x, y, dx, dy, small) {
      const R = Math.random, n = small ? 0.5 : 1;
      if (surface === 'sand') {
        for (let i = 0; i < 7 * n; i++) this.puff('dust', x, y, { vx: (R() - 0.5) * 60 - dx * 20, vy: -30 - R() * 110 * n, life: 0.7 + R() * 0.9, s0: 5, s1: 24 + R() * 30 * n, a: 0.8, g: 60 });
        for (let i = 0; i < 9 * n; i++) this.chunk(x, y, (R() - 0.5) * 150, -60 - R() * 190 * n, Art.mix(this.env.ground, this.env.deep, R()), 0.8 + R() * 1.6, 1);
      } else if (surface === 'body') {
        for (let i = 0; i < 6; i++) this.puff('blood', x, y, { vx: dx * (30 + R() * 130), vy: dy * 40 + (R() - 0.6) * 60, life: 0.4 + R() * 0.4, s0: 2, s1: 9 + R() * 12, a: 0.75, g: 90 });
        for (let i = 0; i < 4; i++) this.puff('dust', x, y, { vx: (R() - 0.5) * 50, vy: (R() - 0.7) * 50, life: 0.5, s0: 3, s1: 15, a: 0.4 });
      } else {
        const c = surface === 'wood' ? '#8a6236' : surface === 'metal' ? '#3b352f' : '#b39c7d';
        for (let i = 0; i < 5 * n; i++) this.puff(surface === 'metal' ? 'white' : 'dust', x, y, { vx: -dx * R() * 70 + (R() - 0.5) * 40, vy: -R() * 50, life: 0.5 + R() * 0.5, s0: 4, s1: 20, a: 0.55 });
        for (let i = 0; i < 7 * n; i++) this.chunk(x, y, -dx * R() * 170 + (R() - 0.5) * 100, -R() * 170, c, 0.7 + R() * 2, 1.1);
        if (surface === 'metal' || surface === 'stone') for (let i = 0; i < (surface === 'metal' ? 13 : 5); i++) this.spark(x, y, -dx * R() * 320 + (R() - 0.5) * 260, (R() - 0.7) * 320, 0.18 + R() * 0.3);
      }
    }
    explosion(x, y, r) {
      const R = Math.random, k = r / 120;
      this.shake = Math.max(this.shake, 15 * k); this.flash = Math.max(this.flash, 0.35);
      this.waves.push({ x, y, r: r * 2.1, t: 0 });
      this.puff('hot', x, y, { life: 0.28, s0: 90 * k, s1: 280 * k, a: 1, add: true });
      for (let i = 0; i < 15; i++) { const a = R() * 6.3, v = 40 + R() * 150 * k; this.puff('fire', x, y, { vx: Math.cos(a) * v, vy: Math.sin(a) * v - 50, life: 0.4 + R() * 0.5, s0: 26 * k, s1: 85 * k * (0.6 + R() * 0.7), a: 1, add: true, drag: 3.4 }); }
      for (let i = 0; i < 20; i++) { const a = R() * 6.3, v = R() * 110 * k; this.puff('smoke', x, y - 10, { vx: Math.cos(a) * v, vy: Math.sin(a) * v * 0.7 - 40 - R() * 50, life: 1.8 + R() * 2.6, s0: 24 * k, s1: 130 * k * (0.6 + R() * 0.7), a: 0.78, g: -14, drag: 1.7 }); }
      for (let i = 0; i < 26; i++) { const a = -R() * 3.14, v = 120 + R() * 380 * k; this.chunk(x, y, Math.cos(a) * v, Math.sin(a) * v, R() < 0.5 ? '#2a211c' : Art.mix(this.env.ground, '#3a2618', R()), 1 + R() * 3.4, 2.2); }
      for (let i = 0; i < 24; i++) { const a = -R() * 3.14, v = 150 + R() * 460; this.spark(x, y, Math.cos(a) * v, Math.sin(a) * v, 0.4 + R() * 0.6); }
      const g = this.ground(x); if (g - y < 90) { this.marks.push({ x, y: g, r: r * 0.55 }); for (let i = 0; i < 9; i++) this.puff('dust', x + (R() - 0.5) * r, g, { vx: (R() - 0.5) * 340 * k, vy: -R() * 40, life: 1 + R(), s0: 15, s1: 80 * k, a: 0.6, drag: 3 }); }
    }

    handle(type, d) {
      const R = Math.random;
      if (type === 'shot') {
        const c = Math.cos(d.a), s = Math.sin(d.a);
        for (let i = 0; i < 8; i++) this.puff('white', d.x + c * i * 3, d.y + s * i * 3, { vx: c * (60 + R() * 170) + (R() - 0.5) * 30, vy: s * 100 + (R() - 0.6) * 40, life: 0.5 + R() * 0.7, s0: 5, s1: 26 + R() * 22, a: 0.36, drag: 4, g: -10 });
        for (let i = 0; i < 6; i++) this.puff('dust', d.x + c * R() * 30, d.y + 38, { vx: (R() - 0.3) * 100, vy: -R() * 26, life: 0.8 + R() * 0.6, s0: 8, s1: 44, a: 0.32, drag: 2.6 });
        this.shake = Math.max(this.shake, 6.5);
      } else if (type === 'hit') {
        this.burst(d.surface === 'glass' ? 'metal' : d.surface, d.x, d.y, d.dx, d.dy); this.text(d.x, d.y - 34, d.label, d.pts, d.kill);
      } else if (type === 'impact') this.burst(d.surface, d.x, d.y, d.dx, d.dy, d.enemy);
      else if (type === 'explode') this.explosion(d.x, d.y, d.r);
      else if (type === 'blast') this.text(d.x, d.y, 'Caught in the blast', d.pts, true);
      else if (type === 'sparks' || type === 'glass') { for (let i = 0; i < 24; i++) this.spark(d.x, d.y, (R() - 0.5) * 360, (R() - 0.7) * 320, 0.3 + R() * 0.5); for (let i = 0; i < 7; i++) this.puff('smoke', d.x, d.y, { vy: -30 - R() * 40, vx: (R() - 0.5) * 30, life: 1.4 + R(), s0: 7, s1: 40, a: 0.6 }); }
      else if (type === 'enemyShot') this.puff('white', d.x, d.y, { vx: -40, life: 0.5, s0: 4, s1: 18, a: 0.3 });
      else if (type === 'rocket') for (let i = 0; i < 12; i++) this.puff('white', d.x + 34 + R() * 20, d.y, { vx: 80 + R() * 130, vy: (R() - 0.5) * 40, life: 1 + R(), s0: 8, s1: 52, a: 0.6, drag: 2.4 });
      else if (type === 'hurt') this.shake = Math.max(this.shake, 5 + d.dmg * 0.25);
      else if (type === 'thud') this.burst('sand', d.x, d.y, 0, 0, true);
      else if (type === 'step') this.puff('dust', d.x, d.y, { vx: (R() - 0.5) * 20, vy: -6, life: 0.6, s0: 3, s1: 15, a: 0.32 });
      else if (type === 'pickup') this.text(d.x, d.y - 80, d.k === 'med' ? 'Medkit used' : '6 rounds found', 0, true);
      else if (type === 'casing') this.chunk(d.x, d.y, -d.face * (60 + R() * 30), -120 - R() * 40, '#d3a344', 1.5, 1.6);
    }

    update(dt, m) {
      const wind = m ? m.windNow() : { x: 0, y: 0 };
      for (const p of this.list) {
        p.t += dt; p.rot += (p.spin || 0) * dt;
        if (p.k === 'puff') { const d = Math.exp(-p.drag * dt); p.vx = p.vx * d + wind.x * 5 * dt * 6; p.vy = p.vy * d + (p.g || 0) * dt; p.x += p.vx * dt; p.y += p.vy * dt; }
        else { p.vy += (p.k === 'spark' ? 260 : 420) * dt; p.x += p.vx * dt; p.y += p.vy * dt; if (p.k === 'chunk') { const g = this.ground(p.x); if (p.y > g) { p.y = g; p.vy *= -0.3; p.vx *= 0.4; p.spin *= 0.4; } } }
      }
      this.list = this.list.filter((p) => p.t < p.life);
      for (const t of this.texts) t.t += dt; this.texts = this.texts.filter((t) => t.t < 1.5);
      for (const w of this.waves) w.t += dt * 2.6; this.waves = this.waves.filter((w) => w.t < 1);
      this.shake *= Math.exp(-dt * 7); this.flash = Math.max(0, this.flash - dt * 2.2);
      if (this.marks.length > 14) this.marks.shift();
      if (m) this.ambient(dt, m);
    }
    ambient(dt, m) {
      const R = Math.random;
      for (const t of m.trucks) {
        if (!t.escaped && t.speed > 8 && R() < dt * 26) this.puff('dust', t.x + 80 + R() * 20, t.y - 2, { vx: 26 + R() * 30, vy: -12 - R() * 16, life: 1.3 + R(), s0: 9, s1: 62, a: 0.46 });
        if (t.burning && R() < dt * 20) { this.puff('smoke', t.x + (R() - 0.3) * 70, t.y - 50, { vx: 8, vy: -56 - R() * 30, life: 2.4 + R(), s0: 14, s1: 86, a: 0.7, g: -8 }); this.puff('fire', t.x + (R() - 0.4) * 90, t.y - 36, { vy: -46 - R() * 40, life: 0.5 + R() * 0.3, s0: 20, s1: 6, a: 0.95, add: true }); }
      }
      for (const o of m.things) if (!o.alive && o.k !== 'radio' && R() < dt * 9) { this.puff('smoke', o.x + (R() - 0.5) * 20, o.y - 10, { vy: -46 - R() * 24, vx: 8, life: 2.4 + R(), s0: 10, s1: 64, a: 0.55, g: -8 }); this.puff('fire', o.x + (R() - 0.5) * 22, o.y - 6, { vy: -30 - R() * 26, life: 0.45, s0: 15, s1: 4, a: 0.9, add: true }); }
      const c = m.heli;
      if (c && (c.hp <= 3 || !c.alive) && R() < dt * 30) { this.puff('smoke', c.x + 16, c.y - 24, { vx: 40, vy: -16, life: 1.6 + R(), s0: 12, s1: 70, a: 0.7 }); if (!c.alive) this.puff('fire', c.x + (R() - 0.5) * 60, c.y - 10, { vy: -30, life: 0.5, s0: 28, s1: 6, a: 1, add: true }); }
      for (const b of m.bullets) if (b.rocket) this.puff('white', b.x, b.y, { vx: 20, life: 0.9 + R() * 0.5, s0: 6, s1: 26, a: 0.6 });
      for (const o of m.objectives) if (o.t === 'reach' && !o.done && o.icon === 'exit' && R() < dt * 16) this.puff('green', o.x, m.floor(o.x) - 4, { vx: 10 + R() * 12, vy: -60 - R() * 50, life: 2.2 + R(), s0: 7, s1: 66, a: 0.62, g: -10 });
    }

    draw(g, view) {
      for (const p of this.list) {
        if (p.x < view.x0 - 120 || p.x > view.x1 + 120) continue;
        const t = p.t / p.life;
        if (p.k === 'puff') {
          const s = lerp(p.s0, p.s1, 1 - (1 - t) * (1 - t));
          g.globalAlpha = p.a * (1 - t) * Math.min(1, p.t * 22 + 0.3);
          if (p.add) g.globalCompositeOperation = 'lighter';
          g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.drawImage(this.sprites[p.sprite], -s, -s, s * 2, s * 2); g.restore();
          if (p.add) g.globalCompositeOperation = 'source-over';
        } else if (p.k === 'chunk') {
          g.globalAlpha = clamp((1 - t) * 3, 0, 1); g.fillStyle = p.color; g.save(); g.translate(p.x, p.y); g.rotate(p.rot); g.fillRect(-p.size, -p.size * 0.5, p.size * 2, p.size); g.restore();
        } else {
          g.globalAlpha = 1 - t; g.strokeStyle = t < 0.4 ? '#fff0c0' : '#ff9d42'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(p.x, p.y); g.lineTo(p.x - p.vx * 0.022, p.y - p.vy * 0.022); g.stroke();
        }
      }
      g.globalAlpha = 1;
      for (const w of this.waves) { g.strokeStyle = `rgba(255,236,200,${(1 - w.t) * 0.55})`; g.lineWidth = 9 * (1 - w.t) + 1; g.beginPath(); g.ellipse(w.x, w.y, w.r * Math.sqrt(w.t), w.r * Math.sqrt(w.t) * 0.8, 0, 0, 7); g.stroke(); }
    }
  }
  DS.Effects = Effects;
})(window);
