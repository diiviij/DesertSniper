/* props.js: buildings, vehicles and cover. Each is painted once at high resolution, then reused. */
(function (root) {
  'use strict';
  const DS = root.DS, Art = DS.Art;
  const { lerp } = DS;

  /* Painter wraps a 2D context with the few materials the battlefield needs. */
  class Painter {
    constructor(g, env, seed) { this.g = g; this.env = env; this.side = env.side; this.r = DS.rng(seed); this.grain = g.createPattern(Art.grain(), 'repeat'); this.grain.setTransform(new DOMMatrix().scale(0.42)); }
    poly(pts, fill) { const g = this.g; g.beginPath(); pts.forEach((p, i) => (i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1]))); g.closePath(); if (fill) { g.fillStyle = fill; g.fill(); } }
    /** Weathered surface in the current path: base colour, sun falloff, grain. */
    surface(x, y, w, h, color, o) {
      o = o || {};
      const g = this.g, s = this.side;
      g.save(); if (!o.path) { g.beginPath(); g.rect(x, y, w, h); } g.clip();
      g.fillStyle = color; g.fillRect(x - 2, y - 2, w + 4, h + 4);
      let d = g.createLinearGradient(s > 0 ? x + w : x, 0, s > 0 ? x : x + w, 0);
      d.addColorStop(0, 'rgba(255,226,170,.30)'); d.addColorStop(0.35, 'rgba(255,226,170,0)'); d.addColorStop(1, 'rgba(38,16,10,.44)');
      g.fillStyle = d; g.fillRect(x - 2, y - 2, w + 4, h + 4);
      d = g.createLinearGradient(0, y, 0, y + h);
      d.addColorStop(0, 'rgba(255,235,195,.16)'); d.addColorStop(0.5, 'rgba(0,0,0,0)'); d.addColorStop(1, 'rgba(50,24,10,.36)');
      g.fillStyle = d; g.fillRect(x - 2, y - 2, w + 4, h + 4);
      g.globalAlpha = o.grain === undefined ? 0.5 : o.grain; g.fillStyle = this.grain; g.fillRect(x - 2, y - 2, w + 4, h + 4); g.globalAlpha = 1;
      if (o.streaks) for (let i = 0; i < o.streaks; i++) {
        const sx = x + this.r() * w, sw = 1 + this.r() * 5, sh = h * (0.2 + this.r() * 0.6);
        const q = g.createLinearGradient(0, y, 0, y + sh); q.addColorStop(0, 'rgba(45,22,10,.3)'); q.addColorStop(1, 'rgba(45,22,10,0)');
        g.fillStyle = q; g.fillRect(sx, y, sw, sh);
      }
      g.restore();
    }
    cracks(x, y, w, h, n) {
      const g = this.g; g.lineWidth = 0.7;
      for (let i = 0; i < n; i++) {
        let a = x + this.r() * w, b = y + this.r() * h, t = this.r() * 6;
        g.strokeStyle = 'rgba(40,20,12,.5)'; g.beginPath(); g.moveTo(a, b);
        for (let j = 0; j < 6; j++) { t += this.r() - 0.5; a += Math.cos(t) * 5; b += Math.abs(Math.sin(t)) * 6; g.lineTo(a, b); }
        g.stroke();
      }
    }
    holes(x, y, w, h, n) { const g = this.g; for (let i = 0; i < n; i++) { const a = x + this.r() * w, b = y + this.r() * h, r = 0.8 + this.r() * 1.6; g.fillStyle = 'rgba(255,230,190,.25)'; g.beginPath(); g.arc(a + 0.4, b + 0.5, r * 1.7, 0, 7); g.fill(); g.fillStyle = 'rgba(25,12,8,.8)'; g.beginPath(); g.arc(a, b, r, 0, 7); g.fill(); } }
    beam(x1, y1, x2, y2, w, color) {
      const g = this.g, a = Math.atan2(y2 - y1, x2 - x1), l = Math.hypot(x2 - x1, y2 - y1);
      g.save(); g.translate(x1, y1); g.rotate(a);
      const d = g.createLinearGradient(0, -w / 2, 0, w / 2); d.addColorStop(0, Art.mix(color, '#ffe6b8', 0.35)); d.addColorStop(0.45, color); d.addColorStop(1, Art.mix(color, '#1c0f0a', 0.6));
      g.fillStyle = d; g.fillRect(0, -w / 2, l, w); g.restore();
    }
    recess(x, y, w, h, glow) {
      const g = this.g, s = this.side;
      g.fillStyle = glow ? '#e9a34a' : '#160d0a'; g.fillRect(x, y, w, h);
      const d = g.createLinearGradient(x, y, x, y + h); d.addColorStop(0, 'rgba(0,0,0,.65)'); d.addColorStop(1, glow ? 'rgba(80,30,0,.25)' : 'rgba(110,70,40,.35)'); g.fillStyle = d; g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(0,0,0,.45)'; g.fillRect(x, y, w, 2.5); g.fillRect(s > 0 ? x + w - 2.5 : x, y, 2.5, h);
      g.fillStyle = 'rgba(255,225,175,.4)'; g.fillRect(x, y + h, w, 1.6);
    }
    bag(x, y, w, h, c) {
      const g = this.g; g.beginPath(); g.ellipse(x, y, w / 2, h / 2, (this.r() - 0.5) * 0.12, 0, 7);
      const d = g.createRadialGradient(x + this.side * w * 0.16, y - h * 0.3, 0.5, x, y, w * 0.58); d.addColorStop(0, Art.mix(c, '#fff0cf', 0.36)); d.addColorStop(0.55, c); d.addColorStop(1, Art.mix(c, '#24130c', 0.62));
      g.fillStyle = d; g.fill(); g.save(); g.clip(); g.globalAlpha = 0.5; g.fillStyle = this.grain; g.fillRect(x - w, y - h, w * 2, h * 2); g.restore();
      g.strokeStyle = 'rgba(40,22,12,.45)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(x - w * 0.42, y - h * 0.05); g.quadraticCurveTo(x, y + h * 0.1, x + w * 0.42, y - h * 0.05); g.stroke();
    }
  }

  /* Bounding boxes: [left, top, right, bottom] around the base centre. */
  const DEFS = {
    sandbag: { box: () => [-44, -52, 44, 12], draw(p, o) {
      const w = o.w || 60, h = o.h || 33, rows = Math.round(h / 8.4), c = '#b3925f';
      for (let r = 0; r < rows + 1; r++) { const y = 3 - r * (h / rows) * 0.98, inset = r * 1.6, n = Math.round(w / 16); for (let i = 0; i < n + 1; i++) { const x = -w / 2 + inset + (i + (r % 2 ? 0.1 : 0.55)) * ((w - inset * 2) / n); if (x > w / 2 - inset + 4) continue; p.bag(x, y, 19, 11.4, Art.mix(c, p.r() < 0.5 ? '#8d7046' : '#c2a470', p.r() * 0.6)); } }
    } },
    parapet: { box: () => [-24, -52, 24, 12], draw(p) { p.g.beginPath(); p.g.moveTo(-13, 10); p.g.lineTo(-13, -38); p.g.lineTo(-7, -44); p.g.lineTo(4, -41); p.g.lineTo(9, -45); p.g.lineTo(13, -36); p.g.lineTo(13, 10); p.g.closePath(); p.surface(-13, -46, 26, 56, '#a98d6c', { path: 1 }); p.cracks(-12, -40, 24, 36, 4); p.holes(-11, -36, 22, 30, 5); } },
    barrier: { box: () => [-30, -42, 30, 10], draw(p) { const g = p.g; g.beginPath(); g.moveTo(-23, 8); g.lineTo(-21, -7); g.lineTo(-10, -16); g.lineTo(-8, -34); g.lineTo(8, -34); g.lineTo(10, -16); g.lineTo(21, -7); g.lineTo(23, 8); g.closePath(); p.surface(-24, -35, 48, 44, '#a49a88', { path: 1 }); g.save(); g.beginPath(); g.rect(-8.5, -31, 17, 6); g.clip(); for (let i = -4; i < 5; i++) p.poly([[i * 7, -24], [i * 7 + 3.5, -24], [i * 7 + 8, -32], [i * 7 + 4.5, -32]], i % 2 ? 'rgba(170,52,34,.8)' : 'rgba(228,214,186,.7)'); g.restore(); p.cracks(-16, -28, 30, 26, 3); p.holes(-9, -30, 18, 24, 4); } },
    hesco: { box: () => [-48, -56, 48, 12], draw(p) { const g = p.g; for (const x of [-40, 0]) { p.surface(x, -46, 40, 56, '#a7875a'); g.strokeStyle = 'rgba(60,45,34,.6)'; g.lineWidth = 0.6; for (let i = 0; i <= 5; i++) { g.beginPath(); g.moveTo(x + i * 8, -46); g.lineTo(x + i * 8, 8); g.stroke(); g.beginPath(); g.moveTo(x, -46 + i * 10); g.lineTo(x + 40, -46 + i * 10); g.stroke(); } g.fillStyle = '#c69f66'; g.beginPath(); g.ellipse(x + 20, -46, 19, 5, 0, Math.PI, 0); g.fill(); } } },
    crates: { box: () => [-36, -70, 36, 10], draw(p) { const g = p.g, crate = (x, y, w, h, c) => { p.surface(x, y, w, h, c); g.strokeStyle = 'rgba(40,22,10,.6)'; g.lineWidth = 1; for (let i = 1; i < 4; i++) { g.beginPath(); g.moveTo(x, y + h * i / 4); g.lineTo(x + w, y + h * i / 4); g.stroke(); } p.beam(x, y + 1.6, x + w, y + 1.6, 3.2, Art.mix(c, '#3b2413', 0.2)); p.beam(x, y + h - 1.6, x + w, y + h - 1.6, 3.2, Art.mix(c, '#3b2413', 0.3)); p.beam(x + 1.6, y, x + 1.6, y + h, 3.2, c); p.beam(x + w - 1.6, y, x + w - 1.6, y + h, 3.2, c); g.fillStyle = 'rgba(30,18,10,.55)'; g.font = '700 6px sans-serif'; g.fillText('7.62', x + w / 2 - 7, y + h / 2 + 2); }; crate(-25, -21, 26, 29, '#7c6a44'); crate(2, -21, 24, 29, '#8a6b42'); crate(-14, -42, 26, 21, '#6f6742'); } },
    rock: { box: (o) => [-(o.w || 70) / 2 - 10, -(o.h || 40) - 8, (o.w || 70) / 2 + 10, 14], draw(p, o) {
      const w = o.w || 70, h = o.h || 40, g = p.g, pts = [];
      for (let i = 0; i <= 12; i++) { const t = i / 12; pts.push([(t - 0.5) * w * 1.08, 10 - (Math.pow(Math.sin(t * Math.PI), 0.42) * (h + 10)) * (0.9 + p.r() * 0.14)]); }
      pts.push([w / 2 + 6, 14], [-w / 2 - 6, 14]); p.poly(pts); p.surface(-w / 2 - 8, -h - 6, w + 16, h + 22, p.env.night ? '#6e6a72' : '#a07552', { path: 1, grain: 1 });
      p.poly(pts); g.save(); g.clip();
      for (let i = 0; i < 9; i++) { const x = (p.r() - 0.5) * w, y = -p.r() * h, s = 8 + p.r() * 18; p.poly([[x, y], [x + s, y + s * 0.3], [x + s * 0.7, y + s], [x - s * 0.2, y + s * 0.8]], p.r() < 0.5 ? 'rgba(45,22,14,.16)' : 'rgba(255,222,170,.1)'); }
      g.restore(); p.cracks(-w / 2.6, -h * 0.8, w * 0.75, h * 0.6, 5);
    } },
    wall: { box: (o) => [-o.w / 2 - 12, -o.h - 10, o.w / 2 + 60, 14], draw(p, o) { const g = p.g, w = o.w, h = o.h; p.poly([[w / 2 - 2, 12], [w / 2 - 2, -h * 0.72], [w / 2 + 14, -h * 0.55], [w / 2 + 26, -h * 0.2], [w / 2 + 50, 12]]); p.surface(w / 2 - 2, -h, 54, h + 14, '#8c6b4c', { path: 1 }); p.surface(-w / 2, -h, w, h + 12, '#bd9a6e', { streaks: 4 }); p.surface(-w / 2 - 3, -h - 4, w + 6, 7, '#c9a67a'); p.cracks(-w / 2, -h, w, h * 0.8, 6); p.holes(-w / 2 + 2, -h + 4, w - 4, h * 0.8, 9); } },
    hut: { box: (o) => [-o.w / 2 - 14, -o.h - 46, o.w / 2 + 14, 30], draw(p, o) {
      const g = p.g, w = o.w, h = o.h, c = '#c6a274', lit = p.env.night || p.env.lamps;
      p.surface(-w / 2, -h, w, h + 28, c, { streaks: 12 });
      for (let i = 0; i < 4; i++) { const x = -w / 2 + p.r() * (w - 34), y = -h * p.r() * 0.7; g.save(); g.beginPath(); g.ellipse(x + 16, y, 15, 9, p.r(), 0, 7); g.clip(); p.surface(x, y - 10, 34, 22, '#8a5f40', { grain: 1 }); g.strokeStyle = 'rgba(40,20,10,.35)'; g.lineWidth = 0.6; for (let j = 0; j < 5; j++) { g.beginPath(); g.moveTo(x, y - 9 + j * 4.4); g.lineTo(x + 34, y - 9 + j * 4.4); g.stroke(); } g.restore(); }
      p.surface(-w / 2 - 5, -h - 8, w + 10, 11, '#d0ad80');
      for (let x = -w / 2 + 14; x < w / 2 - 6; x += 23) { p.beam(x, -h + 9, x + 5, -h + 9, 5, '#5b3c25'); g.fillStyle = 'rgba(30,14,8,.35)'; g.fillRect(x - p.side * 5, -h + 11.5, 7, 6); }
      const door = p.r() < 0.5 ? -1 : 1; p.recess(door * w * 0.12 - 13, -58, 26, 86); p.surface(door * w * 0.12 - 13, -58, 15, 86, '#5e6a5c', { grain: 1 });
      for (const x of [-w * 0.36, w * 0.33]) { p.recess(x - 11, -h * 0.62, 22, 24, lit && p.r() < 0.75); g.strokeStyle = '#3a2718'; g.lineWidth = 1.6; g.strokeRect(x - 11, -h * 0.62, 22, 24); g.beginPath(); g.moveTo(x, -h * 0.62); g.lineTo(x, -h * 0.62 + 24); g.stroke(); }
      p.cracks(-w / 2 + 6, -h + 14, w - 12, h * 0.6, 7); p.holes(-w / 2 + 8, -h + 18, w - 16, h * 0.7, 12);
      g.strokeStyle = '#3b3029'; g.lineWidth = 1.2; g.beginPath(); g.moveTo(w * 0.4, -h - 6); g.lineTo(w * 0.4, -h - 40); g.moveTo(w * 0.4 - 8, -h - 34); g.lineTo(w * 0.4 + 8, -h - 34); g.moveTo(w * 0.4 - 6, -h - 29); g.lineTo(w * 0.4 + 6, -h - 29); g.stroke();
    } },
    ruin: { box: (o) => [-o.w / 2 - 34, -o.h - 34, o.w / 2 + 34, 30], draw(p, o) {
      const g = p.g, w = o.w, h = o.h, wins = DS.ruinWindows(o);
      const top = [[-w / 2, 28], [-w / 2, -h * 0.86], [-w * 0.42, -h * 0.98], [-w * 0.3, -h], [-w * 0.12, -h * 0.97], [-w * 0.06, -h * 0.84], [w * 0.05, -h * 0.88], [w * 0.1, -h * 1.02], [w * 0.36, -h * 1.05], [w * 0.4, -h * 0.9], [w / 2, -h * 0.82], [w / 2, 28]];
      g.strokeStyle = '#4b3a2f'; g.lineWidth = 1.3; for (let i = 0; i < 9; i++) { const x = -w * 0.44 + p.r() * w * 0.88; g.beginPath(); g.moveTo(x, -h * 0.86); g.quadraticCurveTo(x + 2, -h - 8, x + (p.r() - 0.5) * 20, -h - 10 - p.r() * 18); g.stroke(); }
      p.poly(top); p.surface(-w / 2 - 2, -h * 1.06, w + 4, h * 1.06 + 28, '#b59471', { path: 1, streaks: 0 });
      p.poly(top); g.save(); g.clip(); for (let i = 0; i < 16; i++) { const x = (p.r() - 0.5) * w, q = g.createLinearGradient(0, -h, 0, -h * 0.4); q.addColorStop(0, 'rgba(35,18,10,.38)'); q.addColorStop(1, 'rgba(35,18,10,0)'); g.fillStyle = q; g.fillRect(x, -h, 2 + p.r() * 9, h * 0.7); } g.restore();
      p.surface(-w / 2 - 4, -h * 0.47, w + 8, 9, '#c7a783');
      for (const [x, sill, ww, wh] of wins) { p.recess(x - ww / 2, -sill - wh, ww, wh); g.fillStyle = 'rgba(28,14,10,.4)'; g.beginPath(); g.ellipse(x, -sill - wh - 5, ww * 0.6, 12, 0, 0, 7); g.fill(); p.surface(x - ww / 2 - 4, -sill, ww + 8, 5, '#cfae88'); }
      p.recess(-22, -62, 40, 90); p.poly([[-26, -60], [-14, -70], [10, -72], [22, -60]], '#2a1a12');
      for (const x of [-w * 0.36, w * 0.34]) p.recess(x - 14, -58, 28, 30);
      p.cracks(-w / 2 + 6, -h * 0.9, w - 12, h * 0.8, 16); p.holes(-w / 2 + 8, -h * 0.84, w - 16, h * 0.75, 42);
      for (let i = 0; i < 24; i++) { const x = (p.r() - 0.5) * (w + 50), s = 4 + p.r() * 10; p.poly([[x, 8], [x + s * 0.4, 6 - s], [x + s, 5 - s * 0.6], [x + s * 1.2, 10]], Art.mix('#a58463', '#4e3626', p.r())); }
    } },
    tower: { box: (o) => [-58, -o.h - 98, 58, 26], draw(p, o) {
      const g = p.g, h = o.h, c = '#6e4c30';
      for (const x of [-15, 15]) p.beam(x * 1.1, 22, x, -h, 3.4, '#4b3322');
      for (const s of [-1, 1]) p.beam(s * 40, 22, s * 29, -h, 6, c);
      const n = Math.round(h / 48); for (let i = 0; i < n; i++) { const a = 4 - i * (h / n), b = a - h / n, wa = lerp(40, 29, i / n), wb = lerp(40, 29, (i + 1) / n); p.beam(-wa, a, wb, b, 3, '#7a5535'); p.beam(wa, a, -wb, b, 3, '#5f4129'); p.beam(-wb, b, wb, b, 4, c); }
      g.strokeStyle = '#35241a'; g.lineWidth = 1.4; for (const x of [46, 53]) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x - 10, -h); g.stroke(); } for (let y = 8; y > -h; y -= 9) { const k = -10 * (8 - y) / h; g.beginPath(); g.moveTo(46 + k, y); g.lineTo(53 + k, y); g.stroke(); }
      p.surface(-42, -h - 2, 84, 7, '#7d5a39');
      for (const x of [-37, 37]) p.beam(x, -h, x, -h - 74, 4, '#5a3d27');
      p.surface(-37, -h - 74, 74, 46, 'rgba(40,24,15,.32)', { grain: 0.2 });
      g.beginPath(); g.moveTo(-52, -h - 72); g.lineTo(-40, -h - 90); g.lineTo(40, -h - 90); g.lineTo(52, -h - 72); g.closePath(); p.surface(-52, -h - 92, 104, 22, '#8a8071', { path: 1 });
      g.strokeStyle = 'rgba(40,26,18,.5)'; g.lineWidth = 0.8; for (let x = -48; x < 50; x += 6) { g.beginPath(); g.moveTo(x, -h - 72); g.lineTo(x * 0.8, -h - 90); g.stroke(); }
    }, front(p, o) { const h = o.h; for (let i = 0; i < 2; i++) p.surface(-40, -h - 9 - i * 9.5, 80, 8, i ? '#8b6641' : '#75532f'); } },
    tent: { box: () => [-96, -86, 96, 20], draw(p, o) {
      const g = p.g, c = o.camo ? '#a37c55' : '#8f845f';
      g.strokeStyle = '#4a3a2a'; g.lineWidth = 0.8; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(s * 50, -66); g.lineTo(s * 92, 8); g.stroke(); }
      g.beginPath(); g.moveTo(-80, 16); g.quadraticCurveTo(-70, -30, -52, -66); g.quadraticCurveTo(0, -78, 52, -66); g.quadraticCurveTo(70, -30, 80, 16); g.closePath(); p.surface(-82, -78, 164, 96, c, { path: 1, streaks: 0 });
      g.strokeStyle = 'rgba(50,34,20,.4)'; g.lineWidth = 1; for (const x of [-34, 0, 34]) { g.beginPath(); g.moveTo(x, -71); g.quadraticCurveTo(x * 1.2, -30, x * 1.45, 14); g.stroke(); }
      p.poly([[-14, 16], [-2, -52], [16, 16]], '#1c120d'); p.poly([[16, 16], [-2, -52], [26, -8], [30, 16]], Art.mix(c, '#33241a', 0.4));
    } },
    camonet: { box: (o) => [-o.w / 2 - 16, -96, o.w / 2 + 16, 14], draw(p, o) {
      const g = p.g, w = o.w; for (const x of [-w * 0.42, -w * 0.05, w * 0.36]) p.beam(x, 10, x + 3, -76, 2.6, '#5b432d');
      const pts = [[-w / 2, -4], [-w * 0.42, -78], [-w * 0.24, -66], [-w * 0.05, -80], [w * 0.17, -67], [w * 0.36, -79], [w / 2, -2], [w * 0.4, -46], [w * 0.17, -52], [-w * 0.05, -60], [-w * 0.24, -50], [-w * 0.41, -44]];
      p.poly(pts, 'rgba(128,88,56,.92)'); p.poly(pts); g.save(); g.clip();
      for (let i = 0; i < 420; i++) { const x = (p.r() - 0.5) * w * 1.05, y = -p.r() * 84, s = 2 + p.r() * 5; g.fillStyle = p.r.pick(['#8d6241', '#a97e52', '#6b4a33', '#c29868', '#594030']); g.beginPath(); g.ellipse(x, y, s, s * 0.45, p.r() * 3, 0, 7); g.fill(); }
      g.restore();
    } },
    truck: { box: () => [-104, -92, 104, 16], draw(p) { drawTruck(p, false); for (const x of [-68, 38, 68]) wheel(p.g, x, -4, 0.3); } },
    wreck: { box: () => [-66, -58, 66, 14], draw(p) {
      const g = p.g; g.beginPath(); g.moveTo(-56, 2); g.lineTo(-54, -18); g.lineTo(-30, -23); g.lineTo(-16, -42); g.lineTo(20, -43); g.lineTo(34, -23); g.lineTo(54, -20); g.lineTo(56, 2); g.closePath(); p.surface(-58, -45, 116, 50, '#5d3b28', { path: 1, grain: 1.0, streaks: 6 });
      p.poly([[-24, -24], [-13, -38], [0, -38], [0, -24]], '#130b08'); p.poly([[4, -24], [4, -38], [18, -38], [27, -24]], '#130b08');
      for (const x of [-34, 34]) { g.fillStyle = '#1b1210'; g.beginPath(); g.arc(x, 3, 13, Math.PI, 0); g.fill(); g.fillStyle = '#453026'; g.beginPath(); g.arc(x, 5, 9, 0, 7); g.fill(); g.fillStyle = '#1f1511'; g.beginPath(); g.arc(x, 5, 5, 0, 7); g.fill(); } p.holes(-50, -20, 100, 18, 14);
    } },
    gate: { box: () => [-150, -96, 100, 22], draw(p) {
      const g = p.g; p.surface(30, -82, 48, 100, '#b6a07c', { streaks: 5 }); p.surface(24, -90, 60, 9, '#7d7462'); p.recess(37, -66, 34, 26); g.fillStyle = 'rgba(150,185,190,.28)'; g.fillRect(37, -66, 34, 26); p.surface(30, -24, 48, 8, '#a63a28', { grain: 1 });
      p.surface(8, -40, 13, 50, '#6d675c'); g.save(); g.translate(14, -36); g.rotate(-0.05); g.beginPath(); g.rect(-150, -3, 164, 6); g.clip(); for (let i = 0; i < 14; i++) { g.fillStyle = i % 2 ? '#a83a27' : '#dccfb4'; g.fillRect(-150 + i * 12, -3, 12, 6); } g.fillStyle = 'rgba(30,12,6,.3)'; g.fillRect(-150, 0.5, 170, 3); g.restore();
      p.surface(-118, -54, 34, 24, '#c9b893'); g.fillStyle = '#5b2017'; g.font = '700 13px sans-serif'; g.textAlign = 'center'; g.fillText('STOP', -101, -38, 28); p.beam(-101, -30, -101, 14, 3, '#5a5046');
    } },
    hangar: { box: (o) => [-o.w / 2 - 12, -o.h - 12, o.w / 2 + 12, 24], draw(p, o) {
      const g = p.g, w = o.w, h = o.h; const arc = () => { g.beginPath(); g.moveTo(-w / 2, 22); g.lineTo(-w / 2, -h * 0.38); g.bezierCurveTo(-w * 0.44, -h * 1.02, -w * 0.2, -h, 0, -h); g.bezierCurveTo(w * 0.2, -h, w * 0.44, -h * 1.02, w / 2, -h * 0.38); g.lineTo(w / 2, 22); g.closePath(); };
      arc(); p.surface(-w / 2 - 2, -h - 4, w + 4, h + 26, '#8c8371', { path: 1, streaks: 22, grain: 1 }); arc(); g.save(); g.clip(); g.strokeStyle = 'rgba(40,28,20,.28)'; g.lineWidth = 1; for (let x = -w / 2; x < w / 2; x += 7) { g.beginPath(); g.moveTo(x, 20); g.lineTo(x, -h); g.stroke(); } g.restore();
      p.recess(-w * 0.3, -h * 0.62, w * 0.6, h * 0.62 + 20); p.surface(-w * 0.3, -h * 0.62, w * 0.2, h * 0.62 + 20, '#7a705f', { grain: 1 }); g.fillStyle = 'rgba(222,204,170,.7)'; g.font = '800 26px sans-serif'; g.textAlign = 'center'; g.fillText('04', -w * 0.2, -h * 0.26); p.surface(-w * 0.32, -h * 0.66, w * 0.64, 6, '#5d5447'); p.holes(-w * 0.44, -h * 0.5, w * 0.9, h * 0.4, 20);
    } },
    bunker: { box: (o) => [-o.w / 2 - 30, -o.h - 16, o.w / 2 + 30, 24], draw(p, o) { const g = p.g, w = o.w, h = o.h; g.beginPath(); g.moveTo(-w / 2 - 22, 22); g.lineTo(-w / 2 + 6, -h); g.lineTo(w / 2 - 6, -h); g.lineTo(w / 2 + 22, 22); g.closePath(); p.surface(-w / 2 - 24, -h, w + 48, h + 24, '#978b78', { path: 1, streaks: 14 }); p.surface(-w / 2, -h - 7, w, 11, '#aca08b'); for (const x of [-w * 0.27, w * 0.24]) { p.recess(x - 30, -h * 0.62, 60, 14); p.surface(x - 34, -h * 0.62 - 6, 68, 6, '#b3a790'); } p.recess(-13, -50, 28, 72); p.cracks(-w / 2, -h * 0.9, w, h * 0.6, 9); p.holes(-w / 2, -h * 0.9, w, h * 0.7, 26); } },
    antenna: { box: () => [-60, -330, 60, 16], draw(p) { const g = p.g, H = 310; g.strokeStyle = 'rgba(50,36,28,.6)'; g.lineWidth = 0.8; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(0, -H * 0.8); g.lineTo(s * 56, 10); g.stroke(); } for (const s of [-1, 1]) p.beam(s * 9, 12, s * 3, -H, 2.4, '#7b4031'); for (let y = 0; y < H; y += 14) { const a = lerp(9, 3, y / H), b = lerp(9, 3, (y + 14) / H); p.beam(-a, -y, b, -y - 14, 1.4, y % 56 < 28 ? '#a5503c' : '#c9baa0'); p.beam(a, -y, -b, -y - 14, 1.4, y % 56 < 28 ? '#8b4030' : '#a99b84'); } g.fillStyle = '#c4b69c'; g.beginPath(); g.ellipse(-8, -H * 0.72, 5, 13, 0.2, 0, 7); g.fill(); g.beginPath(); g.ellipse(9, -H * 0.58, 4, 11, -0.2, 0, 7); g.fill(); } },
    lamp: { box: () => [-30, -150, 14, 14], draw(p) { p.beam(0, 10, 0, -138, 3.4, '#4d453c'); p.beam(1, -137, -22, -143, 2.6, '#4d453c'); p.poly([[-28, -141], [-14, -146], [-13, -141], [-26, -136]], '#2e2925'); } },
    flag: { box: () => [-8, -150, 60, 14], draw(p) { p.beam(0, 12, 0, -140, 2.6, '#8c8172'); p.g.fillStyle = '#c9b17c'; p.g.beginPath(); p.g.arc(0, -141, 2.4, 0, 7); p.g.fill(); } },
    fence: { box: (o) => [-o.w / 2 - 8, -76, o.w / 2 + 8, 14], draw(p, o) { const g = p.g, w = o.w; for (let x = -w / 2; x <= w / 2; x += 34) p.beam(x, 10, x, -62, 2.4, '#5c5348'); g.strokeStyle = 'rgba(66,56,46,.5)'; g.lineWidth = 0.5; g.beginPath(); for (let x = -w / 2 - 60; x < w / 2; x += 5) { g.moveTo(Math.max(-w / 2, x), Math.min(8, 8 - (Math.max(-w / 2, x) - x))); g.lineTo(Math.min(w / 2, x + 60), 8 - (Math.min(w / 2, x + 60) - x)); g.moveTo(Math.max(-w / 2, x), -52 + (Math.max(-w / 2, x) - x)); g.lineTo(Math.min(w / 2, x + 60), -52 + (Math.min(w / 2, x + 60) - x)); } g.stroke(); g.lineWidth = 0.9; g.beginPath(); for (let x = -w / 2; x < w / 2; x += 3) { g.lineTo(x, -66 + Math.sin(x * 0.7) * 5); } g.stroke(); } },
    palm: { box: () => [-76, -190, 76, 14], draw(p) {
      const g = p.g, lean = (p.r() - 0.5) * 34, H = 118 + p.r() * 34, X = (t) => lean * t * t, base = '#6d4d33';
      for (let i = 0; i < 26; i++) { const t = i / 26, w = lerp(7, 4.2, t); p.beam(X(t) - w, -H * t + 9, X(t) + w, -H * t + 8, H / 26 + 1.5, Art.mix(base, i % 2 ? '#4b3322' : '#94704a', 0.5)); }
      for (let i = 0; i < 17; i++) { const a = -0.35 - (i / 16) * 2.45 + (p.r() - 0.5) * 0.2, L = 48 + p.r() * 22, ex = lean + Math.cos(a) * L, ey = -H + Math.sin(a) * L * 0.62 + 26, cx = lean + Math.cos(a) * L * 0.55, cy = -H + Math.sin(a) * L * 0.85 - 4; g.strokeStyle = p.r.pick(['#5a6338', '#6f7442', '#464f2f', '#8a8650']); for (let k = 0; k < 22; k++) { const t = k / 22, bx = (1 - t) ** 2 * lean + 2 * t * (1 - t) * cx + t * t * ex, by = -((1 - t) ** 2) * H + 2 * t * (1 - t) * cy + t * t * ey, l = 15 * Math.sin(Math.PI * (0.15 + t * 0.8)); g.lineWidth = 1.1; g.beginPath(); g.moveTo(bx, by); g.lineTo(bx + Math.cos(a) * 5 - 1.5, by + l); g.stroke(); } }
    } }
  };

  function drawTruck(p, burnt) {
    const g = p.g, c = burnt ? '#2c211c' : '#7d7450';
    p.surface(-92, -16, 186, 9, '#2c2520');
    g.beginPath(); g.moveTo(-94, -12); g.lineTo(-92, -40); g.lineTo(-86, -46); g.lineTo(-78, -72); g.lineTo(-44, -73); g.lineTo(-44, -12); g.closePath(); p.surface(-96, -74, 54, 64, c, { path: 1 });
    p.poly([[-82, -47], [-75, -68], [-50, -68], [-50, -47]], burnt ? '#0d0806' : '#26333a'); if (!burnt) p.poly([[-79, -50], [-73, -66], [-64, -66], [-71, -50]], 'rgba(220,235,235,.35)');
    g.strokeStyle = 'rgba(30,20,12,.55)'; g.lineWidth = 0.9; g.strokeRect(-83, -45, 34, 28); g.fillStyle = '#e8d9ab'; g.fillRect(-94, -33, 4, 6);
    p.surface(-38, -36, 30, 20, burnt ? '#241a16' : '#5b5439');
    if (burnt) { g.strokeStyle = '#2a1e18'; g.lineWidth = 2.6; for (const x of [-34, -4, 28, 60, 90]) { g.beginPath(); g.moveTo(x, -30); g.quadraticCurveTo(x + 2, -76, x + 6, -80); g.stroke(); } p.surface(-38, -38, 132, 18, '#33261f'); }
    else { g.beginPath(); g.moveTo(-38, -30); g.lineTo(-38, -74); g.quadraticCurveTo(28, -90, 94, -74); g.lineTo(94, -30); g.closePath(); p.surface(-40, -86, 136, 58, '#968a60', { path: 1, streaks: 8 }); g.strokeStyle = 'rgba(48,38,20,.4)'; g.lineWidth = 1.4; for (const x of [-10, 20, 50, 78]) { g.beginPath(); g.moveTo(x, -31); g.quadraticCurveTo(x + 3, -60, x, -80); g.stroke(); } p.surface(-40, -32, 136, 14, c); }
  }

  function wheel(g, x, y, spin) {
    g.save(); g.translate(x, y); g.fillStyle = '#1c1613'; g.beginPath(); g.arc(0, 0, 14, 0, 7); g.fill(); g.fillStyle = '#3a312a'; g.beginPath(); g.arc(0, 0, 11, 0, 7); g.fill(); g.fillStyle = '#6d6450'; g.beginPath(); g.arc(0, 0, 6.4, 0, 7); g.fill();
    g.rotate(spin); g.fillStyle = '#251d18'; for (let i = 0; i < 5; i++) { g.rotate(DS.TAU / 5); g.beginPath(); g.arc(4, 0, 1.2, 0, 7); g.fill(); } g.restore();
  }

  /** Paint a prop into its own canvas and return a sprite with its placement offsets. */
  DS.Props = {
    sprite(prop, env, scale, seed, layer) {
      const def = DEFS[prop.k];
      if (!def || (layer === 'front' && !def.front)) return null;
      const [l, t, r, b] = def.box(prop), pad = 4;
      const c = Art.canvas((r - l + pad * 2) * scale, (b - t + pad * 2) * scale), g = c.getContext('2d');
      g.scale(scale, scale); g.translate(pad - l, pad - t);
      const p = new Painter(g, env, seed);
      (layer === 'front' ? def.front : def.draw)(p, prop);
      if (env.tint) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = env.tint; g.fillRect(l - pad, t - pad, r - l + pad * 2, b - t + pad * 2); }
      return { c, x: l - pad, y: t - pad, w: c.width / scale, h: c.height / scale };
    },
    custom(box, env, scale, seed, draw) {
      const [l, t, r, b] = box, c = Art.canvas((r - l) * scale, (b - t) * scale), g = c.getContext('2d');
      g.scale(scale, scale); g.translate(-l, -t); const p = new Painter(g, env, seed); draw(p);
      if (env.tint) { g.globalCompositeOperation = 'source-atop'; g.fillStyle = env.tint; g.fillRect(l, t, r - l, b - t); }
      return { c, x: l, y: t, w: r - l, h: b - t };
    },
    drawTruck, wheel
  };
})(window);
