/* soldier.js: jointed, animated 2D soldiers. Limbs are solved with two-bone IK and shaded per limb. */
(function (root) {
  'use strict';
  const DS = root.DS, Art = DS.Art;
  const { clamp, lerp, smooth } = DS;

  const KITS = {
    player: { cloth: ['#a48a60', '#7f6844', '#c4ab7e', '#5c4a30'], vest: '#6b5a3d', skin: '#b98660', boot: '#6b5136', head: 'hood', wrap: '#8f7a55', gun: 'sniper', pack: true },
    rifle: { cloth: ['#5d5a40', '#474631', '#74704f', '#33321f'], vest: '#2e2c24', skin: '#9a6b49', boot: '#2f261e', head: 'wrap', wrap: '#7d3327', gun: 'ak' },
    camo: { cloth: ['#a97a50', '#87593a', '#c39763', '#6b452d'], vest: '#8a6240', skin: '#a97650', boot: '#6f4c33', head: 'hood', wrap: '#a27249', gun: 'ak' },
    sniper: { cloth: ['#6f6548', '#575038', '#8a7d5a', '#3e3827'], vest: '#4a432f', skin: '#9a6b49', boot: '#352a20', head: 'hood', wrap: '#6b6042', gun: 'sniper' },
    plate: { cloth: ['#4e5148', '#3a3d36', '#64675b', '#2a2c27'], vest: '#22241f', skin: '#9a6b49', boot: '#201c18', head: 'helmet', wrap: '#3a3c36', gun: 'ak', plate: true },
    heavy: { cloth: ['#4a463f', '#363330', '#5f5a50', '#262422'], vest: '#1d1c1a', skin: '#8d6142', boot: '#1c1815', head: 'visor', wrap: '#2c2a27', gun: 'mg', plate: true, bulk: 1.22 },
    rpg: { cloth: ['#6a5a3c', '#51452e', '#85724d', '#3a311f'], vest: '#3a3325', skin: '#9a6b49', boot: '#30271d', head: 'wrap', wrap: '#33322c', gun: 'rpg', pack: true },
    officer: { cloth: ['#4d5a3c', '#48553a', '#536142'], vest: '#2f3324', skin: '#a97650', boot: '#17120f', head: 'beret', wrap: '#8e2a22', gun: 'pistol', gold: true }
  };
  KITS.camosniper = Object.assign({}, KITS.camo, { gun: 'sniper' });

  const cache = new Map();
  /** Kit colours adjusted for the level's light (night, dusk, storm). */
  function kit(type, env) {
    const key = type + (env ? env.haze + env.tint : '');
    if (cache.has(key)) return cache.get(key);
    const k = Object.assign({}, KITS[type] || KITS.rifle);
    const m = env && env.tint ? env.tint.match(/[\d.]+/g).map(Number) : null;
    const t = (hex) => (m ? Art.mix(hex, '#' + m.slice(0, 3).map((v) => Math.round(v).toString(16).padStart(2, '0')).join(''), m[3] * 0.85) : hex);
    k.cloth = k.cloth.map(t); for (const f of ['vest', 'skin', 'boot', 'wrap']) k[f] = t(k[f]);
    k.metal = t('#2b2a28'); k.wood = t('#7a4a2a'); k.tan = t('#8d7850'); k.goldC = t('#d6b25a'); k.ink = t('#1a120e');
    k.camo = Art.camo(k.cloth, type.length * 7 + 3, type !== 'officer');
    const ctx = document.createElement('canvas').getContext('2d');
    k.pattern = ctx.createPattern(k.camo, 'repeat'); k.pattern.setTransform(new DOMMatrix().scale(0.2));
    k.side = env ? env.side : 1; k.night = !!(env && env.night);
    k.light = k.night ? 'rgba(170,195,255,' : 'rgba(255,226,172,';
    cache.set(key, k);
    return k;
  }

  /** Two-bone inverse kinematics: returns the middle joint. */
  function joint(ax, ay, bx, by, l1, l2, bend) {
    const dx = bx - ax, dy = by - ay, d = clamp(Math.hypot(dx, dy), 0.01, l1 + l2 - 0.05);
    const a = (l1 * l1 - l2 * l2 + d * d) / (2 * d), h = Math.sqrt(Math.max(0, l1 * l1 - a * a));
    const ux = dx / d, uy = dy / d;
    return [ax + ux * a + uy * h * bend, ay + uy * a - ux * h * bend];
  }

  function taper(g, x1, y1, r1, x2, y2, r2) {
    const a = Math.atan2(y2 - y1, x2 - x1);
    g.beginPath(); g.arc(x1, y1, r1, a + Math.PI / 2, a - Math.PI / 2); g.arc(x2, y2, r2, a - Math.PI / 2, a + Math.PI / 2); g.closePath();
  }
  function limb(g, K, x1, y1, r1, x2, y2, r2, fill, dim) {
    taper(g, x1, y1, r1, x2, y2, r2);
    g.fillStyle = fill; g.fill();
    const a = Math.atan2(y2 - y1, x2 - x1); let nx = -Math.sin(a), ny = Math.cos(a);
    if (nx * K.lx + ny * -0.7 < 0) { nx = -nx; ny = -ny; }
    const mx = (x1 + x2) / 2, my = (y1 + y2) / 2, r = Math.max(r1, r2);
    const d = g.createLinearGradient(mx + nx * r, my + ny * r, mx - nx * r, my - ny * r);
    d.addColorStop(0, K.light + (dim ? 0.05 : 0.34) + ')'); d.addColorStop(0.42, 'rgba(0,0,0,' + (dim ? 0.24 : 0) + ')'); d.addColorStop(1, 'rgba(18,8,4,' + (dim ? 0.66 : 0.52) + ')');
    g.fillStyle = d; g.fill();
  }
  function shade(g, K, x, y, w, h) {
    const d = g.createLinearGradient(K.lx > 0 ? x + w : x, y, K.lx > 0 ? x : x + w, y + h);
    d.addColorStop(0, K.light + '.32)'); d.addColorStop(0.45, 'rgba(0,0,0,0)'); d.addColorStop(1, 'rgba(18,8,4,.5)');
    g.fillStyle = d; g.fill();
  }

  /* ---- weapons, drawn along +x from the shoulder ------------------------------------- */
  const HOLD = { sniper: [11, 3, 25, 2.4], ak: [9, 3.4, 22, 1.8], mg: [9, 4, 22, 3], rpg: [6, 5, 16, 5], pistol: [17, 1, 16, 2] };
  function gunShape(g, K, type, o) {
    const m = K.metal, box = (x, y, w, h, c) => { g.fillStyle = c; g.fillRect(x, y, w, h); };
    const top = (x, y, w, h) => { g.fillStyle = K.light + '.3)'; g.fillRect(x, y, w, h); };
    if (type === 'sniper') {
      const c = K.tan;
      g.fillStyle = c; g.beginPath(); g.moveTo(-6, -1.6); g.lineTo(4, -2.4); g.lineTo(9, -1.6); g.lineTo(27, -1.6); g.lineTo(28, 1.6); g.lineTo(13, 2.4); g.lineTo(11.4, 7); g.lineTo(8.4, 6.6); g.lineTo(8.6, 2.6); g.lineTo(2, 3); g.lineTo(-5, 5.8); g.lineTo(-7, 5.4); g.closePath(); g.fill();
      g.fillStyle = 'rgba(20,10,4,.35)'; g.beginPath(); g.moveTo(-6, 1.6); g.lineTo(27, 0.6); g.lineTo(28, 1.6); g.lineTo(13, 2.4); g.lineTo(-5, 5.8); g.closePath(); g.fill();
      top(-5, -2.2, 32, 0.7);
      box(10, -3.4, 15, 2.2, m); box(25, -2.6, 26, 1.6, m); top(25, -2.6, 26, 0.45); box(49, -3.3, 11, 3, m); top(49, -3.3, 11, 0.7);
      box(14, 1.6, 4.6, 5.4, m);
      box(12.6, -5.2, 1.6, 2, m); box(20.4, -5.2, 1.6, 2, m); box(8, -7.6, 18, 2.9, '#1c1b19'); box(6, -8.2, 4, 4.1, '#1c1b19'); box(24, -8.6, 5, 4.9, '#1c1b19'); top(8, -7.6, 18, 0.7);
      g.fillStyle = K.night ? 'rgba(120,150,220,.6)' : 'rgba(255,170,90,.75)'; g.fillRect(28.6, -8, 0.9, 3.7);
      const b = o.bolt || 0, back = Math.sin(clamp((0.92 - b) / 0.7, 0, 1) * Math.PI) * 7 * (b > 0 ? 1 : 0);
      box(9.5 - back, -2.6, 2.6 + back, 1.3, '#8d8a80'); g.strokeStyle = '#6d6a62'; g.lineWidth = 1.1; g.beginPath(); g.moveTo(9.6 - back, -2); g.lineTo(8.4 - back, 1.4); g.stroke();
      g.strokeStyle = m; g.lineWidth = 1; g.beginPath(); g.moveTo(29, 1); g.lineTo(39, 2.6); g.moveTo(29, 1.6); g.lineTo(38, 3.8); g.stroke();
    } else if (type === 'ak' || type === 'mg') {
      const w = K.wood; g.fillStyle = w; g.beginPath(); g.moveTo(-6, -1); g.lineTo(5, -1.6); g.lineTo(5, 1.6); g.lineTo(-5, 4.6); g.closePath(); g.fill();
      box(4, -2.4, 14, 4, m); top(4, -2.4, 14, 0.7); box(17, -2.2, 9, 3.2, w); box(26, -1.6, 13, 1.4, m); box(36, -3.4, 1.1, 2, m); box(38, -1.9, 3, 2, m);
      g.fillStyle = w; g.beginPath(); g.moveTo(8, 1.4); g.lineTo(11, 1.4); g.lineTo(9.6, 6.6); g.lineTo(7, 6.2); g.closePath(); g.fill();
      if (type === 'ak') { g.strokeStyle = m; g.lineWidth = 3; g.beginPath(); g.moveTo(14.4, 1.4); g.quadraticCurveTo(15.4, 6, 18.6, 9); g.stroke(); } else { box(11, 1.4, 9, 8, '#3c3b2c'); box(26, -2.4, 16, 2.6, m); }
    } else if (type === 'rpg') {
      box(-16, -3.4, 46, 3.8, '#4a4632'); top(-16, -3.4, 46, 0.9); box(-19, -4.4, 5, 5.8, '#37342a'); box(4, 0, 2.6, 6, m); box(14, 0, 2.4, 5.4, m); box(2, -3.6, 12, 4.2, K.wood);
      if (o.loaded !== false) { g.fillStyle = '#5c5a3c'; g.beginPath(); g.moveTo(30, -2.6); g.lineTo(35, -5); g.lineTo(41, -4.4); g.lineTo(48, -1.5); g.lineTo(41, 1.4); g.lineTo(35, 2); g.lineTo(30, -0.4); g.closePath(); g.fill(); }
    } else { box(15, -2, 9, 2.4, m); box(15, 0, 2.8, 4, m); }
  }

  function headShape(g, K, x, y, tilt, o) {
    g.save(); g.translate(x, y); g.rotate(tilt); const C = K.pattern;
    // Face and neck.
    g.fillStyle = K.skin; g.beginPath(); g.moveTo(-3.6, 4.6); g.lineTo(-3.4, -3); g.quadraticCurveTo(0, -6, 4.2, -2.6); g.lineTo(5, 0.2); g.lineTo(6, 1.4); g.lineTo(4.9, 2.2); g.lineTo(4.6, 4.6); g.quadraticCurveTo(2, 6.6, -1.2, 6); g.closePath(); g.fill(); shade(g, K, -5, -5, 11, 11);
    g.fillStyle = K.ink; g.fillRect(3, -0.7, 1.7, 1); g.fillRect(2.5, -1.8, 2.6, 0.6);
    const wrapFace = () => { g.fillStyle = K.wrap; g.beginPath(); g.moveTo(-4.6, 0.4); g.lineTo(4.4, 0.9); g.lineTo(6.6, 2); g.lineTo(5, 5.6); g.quadraticCurveTo(1, 8, -4, 6.8); g.closePath(); g.fill(); shade(g, K, -5, 0, 12, 8); g.strokeStyle = 'rgba(20,8,4,.4)'; g.lineWidth = 0.5; g.beginPath(); g.moveTo(-4, 3); g.quadraticCurveTo(1, 4.6, 5.4, 3); g.stroke(); };
    if (K.head === 'hood') {
      wrapFace();
      g.fillStyle = C; g.beginPath(); g.moveTo(-6.4, 8); g.quadraticCurveTo(-8.6, -2, -4.6, -6.4); g.quadraticCurveTo(0, -9.6, 5, -5.6); g.lineTo(6, -2.8); g.quadraticCurveTo(1.4, -3.6, 1, 0.6); g.quadraticCurveTo(1.2, 4.6, 2.6, 7.4); g.closePath(); g.fill(); shade(g, K, -8, -8, 15, 16);
      g.strokeStyle = 'rgba(24,12,6,.45)'; g.lineWidth = 0.6; g.beginPath(); g.moveTo(-5, -4); g.quadraticCurveTo(-3, 1, -4, 6); g.moveTo(-1, -7); g.quadraticCurveTo(-2.4, -2, -1.4, 4); g.stroke();
    } else if (K.head === 'wrap') {
      wrapFace();
      g.fillStyle = K.wrap; g.beginPath(); g.moveTo(-6, 1.6); g.quadraticCurveTo(-7.6, -5.6, -2, -7.6); g.quadraticCurveTo(4.4, -8.6, 5.6, -2.4); g.quadraticCurveTo(0, -3.8, -6, 1.6); g.closePath(); g.fill(); shade(g, K, -7, -8, 13, 11);
      g.strokeStyle = 'rgba(20,8,4,.45)'; g.lineWidth = 0.6; for (let i = 0; i < 3; i++) { g.beginPath(); g.moveTo(-6 + i, -1 - i * 1.7); g.quadraticCurveTo(0, -4.4 - i * 1.6, 5.4 - i * 0.6, -2.8 - i * 1.6); g.stroke(); }
      g.fillStyle = K.wrap; g.beginPath(); g.moveTo(-5, 1); g.quadraticCurveTo(-9, 4, -8 + Math.sin(o.t * 3) * 0.8, 9); g.lineTo(-4.6, 6); g.closePath(); g.fill();
    } else if (K.head === 'beret') {
      g.fillStyle = K.ink; g.beginPath(); g.moveTo(-4.4, 2); g.lineTo(-4.6, -3.6); g.lineTo(-1, -3.6); g.lineTo(-1.6, 1); g.closePath(); g.fill();
      g.fillStyle = K.wrap; g.beginPath(); g.moveTo(-5.4, -2.6); g.quadraticCurveTo(-8.8, -5, -5, -7.6); g.quadraticCurveTo(2, -10, 5.6, -4.6); g.lineTo(5, -2.8); g.closePath(); g.fill(); shade(g, K, -8, -9, 14, 7); g.fillStyle = K.goldC; g.beginPath(); g.arc(3.4, -5, 1.1, 0, 7); g.fill();
      g.fillStyle = K.ink; g.fillRect(1.8, -1.6, 4, 1.8);
    } else {
      if (K.head === 'visor') { g.fillStyle = K.wrap; g.beginPath(); g.moveTo(-4.6, 0); g.lineTo(6.4, 0); g.lineTo(5.6, 6); g.lineTo(-3, 7); g.closePath(); g.fill(); }
      g.fillStyle = K.head === 'visor' ? K.vest : C; g.beginPath(); g.moveTo(-6.6, 2.4); g.quadraticCurveTo(-8, -7.6, 0, -8.2); g.quadraticCurveTo(6.6, -8, 6.4, -2); g.lineTo(7.4, -1.4); g.lineTo(1.4, -1.2); g.lineTo(-1, 2); g.closePath(); g.fill(); shade(g, K, -8, -8, 15, 11);
      g.fillStyle = '#15120f'; g.fillRect(1.2, -5, 6, 3); g.fillStyle = 'rgba(255,190,120,.5)'; g.fillRect(4, -4.7, 2.6, 0.9);
      g.strokeStyle = K.ink; g.lineWidth = 0.7; g.beginPath(); g.moveTo(-1, 1.6); g.lineTo(2.4, 6); g.stroke();
    }
    g.restore();
  }

  /**
   * o: { x, y, face, aim, crouch, duck, walk, moving, recoil, flash, reload 0..1, bolt 0..1,
   *      dead (seconds since death, or undefined), fall, type, t, detail }
   */
  function draw(g, o, env) {
    const K = kit(o.type, env);
    K.lx = K.side * o.face;
    const bulk = K.bulk || 1, dead = o.dead !== undefined ? smooth(0, 0.55, o.dead) : 0;
    g.save(); g.translate(o.x, o.y); g.scale(o.face, 1);
    if (dead) {
      const dir = o.fall * o.face, e = clamp(o.dead / 0.62, 0, 1), k = e * e * (1 + 0.06 * Math.sin(Math.min(1, Math.max(0, (o.dead - 0.62) * 5)) * Math.PI));
      if (o.spin) { g.translate(0, -30); g.rotate(o.dead * 3.4 * dir); g.translate(0, 30); }
      else { g.translate(0, -5.5 * k); g.rotate(dir * k * 1.5); }
    }
    const buckle = dead * (1 - smooth(0.5, 0.9, o.dead || 0)) * 0.5;
    const c = Math.max(o.crouch, buckle), P = DS.pose(c, o.duck), mv = o.moving * (1 - o.crouch * 0.3);
    const bob = Math.abs(Math.cos(o.walk)) * 1.8 * mv, breathe = Math.sin(o.t * 1.7 + o.x) * 0.35 * (1 - dead);
    const hx = P.hipX, hy = P.hipY + bob, sx = P.shX + breathe * 0.2 - o.recoil * 1.6 + mv * 1.6, sy = P.shY + bob + breathe;
    // Feet.
    const foot = (ph, rest) => { const cx = Math.cos(ph) * 14, up = Math.max(0, Math.sin(ph)) * 7; return [lerp(rest, cx - 1, mv), -2.6 - up * mv]; };
    let fA = foot(o.walk, lerp(7, 13, c)), fB = foot(o.walk + Math.PI, lerp(-7, -19, c)); fB[1] -= 3.4 * c * (1 - mv);
    if (dead) { fA = [lerp(fA[0], 6, dead), lerp(fA[1], -4, dead)]; fB = [lerp(fB[0], -4, dead), lerp(fB[1], -7, dead)]; }
    const kA = joint(hx + 1, hy, fA[0], fA[1], 17.5, 17.5, 1), kB = joint(hx - 1, hy, fB[0], fB[1], 17.5, 17.5, 1);
    const boot = (f, dim, toe) => { g.save(); g.translate(f[0], f[1]); g.rotate(toe); g.beginPath(); g.moveTo(-3.4, -5); g.lineTo(2.6, -5); g.lineTo(3.4, -1.4); g.quadraticCurveTo(8, -0.6, 8, 2.6); g.lineTo(-3.8, 2.6); g.closePath(); g.fillStyle = K.boot; g.fill(); shade(g, K, -4, -5, 12, 8); if (dim) { g.fillStyle = 'rgba(10,4,2,.38)'; g.fill(); } g.fillStyle = 'rgba(10,5,3,.7)'; g.fillRect(-3.8, 1.8, 11.8, 1); g.restore(); };
    const toeA = Math.max(0, -Math.sin(o.walk)) * 0 - Math.max(0, Math.sin(o.walk)) * 0.3 * mv, toeB = lerp(0, 1.0, c * (1 - mv)) - Math.max(0, Math.sin(o.walk + Math.PI)) * 0.3 * mv;
    // Weapon frame.
    const H = HOLD[K.gun], rl = o.reload || 0;
    let aim = -o.aim; // canvas y grows downwards
    if (rl) aim += Math.sin(rl * Math.PI) * 0.2;
    if (dead) aim = lerp(aim, 1.2, dead);
    const gx = sx + 3, gy = sy - 0.4, ca = Math.cos(aim), sa = Math.sin(aim);
    const at = (x, y) => [gx + ca * (x - o.recoil * 4) - sa * y, gy + sa * (x - o.recoil * 4) + ca * y];
    let grip = at(H[0], H[1]), fore = at(H[2], H[3]);
    if (o.bolt > 0 && K.gun === 'sniper') { const b = o.bolt, w = smooth(1, 0.9, b) * smooth(0, 0.16, b), back = Math.sin(clamp((0.92 - b) / 0.7, 0, 1) * Math.PI) * 7, q = at(9 - back, 0); grip = [lerp(grip[0], q[0], w), lerp(grip[1], q[1], w)]; }
    if (rl) { const mag = at(16, 7), belt = [hx + 5, hy - 4], q = rl < 0.3 ? smooth(0, 0.3, rl) : 1, z = Math.sin(clamp((rl - 0.3) / 0.4, 0, 1) * Math.PI), end = smooth(0.84, 1, rl); const tx = lerp(mag[0], belt[0], z), ty = lerp(mag[1], belt[1], z); fore = [lerp(lerp(fore[0], tx, q), fore[0], end), lerp(lerp(fore[1], ty, q), fore[1], end)]; }
    if (dead) { grip = [lerp(grip[0], sx + 12, dead), lerp(grip[1], sy + 12, dead)]; fore = [lerp(fore[0], sx + 15, dead), lerp(fore[1], sy - 10, dead)]; }
    const eF = joint(sx + 1, sy + 1, fore[0], fore[1], 12.5, 13, -1), eG = joint(sx - 1, sy + 1, grip[0], grip[1], 12, 12, -1);
    const R = 1 * bulk;

    // Far side of the body.
    limb(g, K, hx - 1, hy, 5.4 * R, kB[0], kB[1], 4.1 * R, K.pattern, true); limb(g, K, kB[0], kB[1], 4 * R, fB[0], fB[1] - 3, 2.9 * R, K.pattern, true); boot(fB, true, toeB);
    limb(g, K, sx + 1, sy + 1, 3.9 * R, eF[0], eF[1], 3 * R, K.pattern, true);
    if (K.pack) { g.save(); g.translate((hx + P.neckX) / 2, (hy + P.neckY) / 2); g.rotate(P.lean); g.beginPath(); g.moveTo(-5, -11); g.quadraticCurveTo(-15, -11, -15, -2); g.lineTo(-14, 8); g.quadraticCurveTo(-9, 11, -5, 9); g.closePath(); g.fillStyle = K.vest; g.fill(); shade(g, K, -15, -11, 11, 21); g.strokeStyle = 'rgba(18,10,5,.5)'; g.lineWidth = 0.8; g.beginPath(); g.moveTo(-14.6, -2); g.lineTo(-6, -1); g.moveTo(-10, -10); g.lineTo(-10, 9); g.stroke(); g.fillStyle = K.pattern; g.beginPath(); g.ellipse(-10, 11.4, 6, 3, 0.1, 0, 7); g.fill(); shade(g, K, -16, 8, 12, 6); g.restore(); }
    // Near leg.
    limb(g, K, hx + 1, hy, 6 * R, kA[0], kA[1], 4.5 * R, K.pattern); limb(g, K, kA[0], kA[1], 4.4 * R, fA[0], fA[1] - 3, 3.1 * R, K.pattern); boot(fA, false, toeA);
    g.beginPath(); g.ellipse(kA[0] + 1.6, kA[1] + 0.4, 3.2, 4.2, 0.2, 0, 7); g.fillStyle = K.vest; g.fill(); shade(g, K, kA[0] - 2, kA[1] - 4, 7, 8);
    // Torso and vest.
    limb(g, K, P.neckX + (sx - P.shX) - 0.5, P.neckY + bob + 4, 6.4 * R, hx, hy - 1, 6.4 * R, K.pattern);
    g.save(); g.translate(hx, hy); g.rotate(P.lean + (sx - P.shX) * 0.03);
    g.beginPath(); g.moveTo(-6.6 * R, -20); g.quadraticCurveTo(0, -23, 5.6 * R, -19.6); g.lineTo(7.4 * R, -7); g.lineTo(6.6 * R, -3.4); g.lineTo(-6.8 * R, -3.4); g.lineTo(-7.4 * R, -9); g.closePath(); g.fillStyle = K.vest; g.fill(); shade(g, K, -7, -22, 15, 19);
    if (K.gold) { g.fillStyle = K.goldC; for (let i = 0; i < 3; i++) g.fillRect(4 + i * 0.7, -17 + i * 2.4, 2.4, 1.3); g.fillStyle = K.ink; g.fillRect(-7, -5, 14, 2.4); g.fillStyle = K.goldC; g.fillRect(4, -5, 2.6, 2.4); }
    else { for (let i = 0; i < 3; i++) { g.beginPath(); g.rect(-2.6 + i * 3.4, -11.4, 3, 6.6); g.fillStyle = K.vest; g.fill(); g.fillStyle = K.light + '.16)'; g.fillRect(-2.6 + i * 3.4, -11.4, 3, 1.4); g.strokeStyle = 'rgba(10,5,2,.6)'; g.lineWidth = 0.5; g.stroke(); } g.fillStyle = 'rgba(10,5,2,.5)'; g.fillRect(-7, -4.6, 14, 1.6); g.fillStyle = K.metal; g.fillRect(-4.6, -19, 2.4, 5); g.strokeStyle = K.metal; g.lineWidth = 0.5; g.beginPath(); g.moveTo(-3.6, -19); g.lineTo(-4.6, -27); g.stroke(); }
    if (K.plate) { g.beginPath(); g.moveTo(-1, -19.4); g.lineTo(6 * R, -18.6); g.lineTo(7.6 * R, -10); g.lineTo(0, -10); g.closePath(); g.fillStyle = Art.mix(K.vest, '#8b8874', 0.32); g.fill(); shade(g, K, -1, -20, 9, 10); }
    g.restore();
    headShape(g, K, P.headX + (sx - P.shX) - o.recoil * 1, P.headY + bob + breathe, dead ? 0.5 * dead : clamp(P.lean * 0.35 - o.aim * 0.4, -0.5, 0.6), o);
    // Weapon with the near arm over it.
    g.save(); const q = at(0, 0); g.translate(q[0], q[1]); g.rotate(aim); gunShape(g, K, K.gun, o);
    if (o.flash > 0 && K.gun !== 'pistol') { const m = K.gun === 'sniper' ? 62 : K.gun === 'rpg' ? 50 : 42; g.globalCompositeOperation = 'lighter'; const s = 1 + o.flash; const d = g.createRadialGradient(m + 6, -1.6, 0, m + 6, -1.6, 17 * s); d.addColorStop(0, 'rgba(255,246,205,1)'); d.addColorStop(0.3, 'rgba(255,186,84,.8)'); d.addColorStop(1, 'rgba(255,110,20,0)'); g.fillStyle = d; g.beginPath(); g.moveTo(m, -1.6); for (let i = 0; i <= 10; i++) { const a = -1.2 + i * 0.24, r = (i % 2 ? 25 : 11) * s * (i === 5 ? 1.5 : 1); g.lineTo(m + Math.cos(a) * r, -1.6 + Math.sin(a) * r); } g.closePath(); g.fill(); g.globalCompositeOperation = 'source-over'; }
    g.restore();
    limb(g, K, eF[0], eF[1], 2.9 * R, fore[0], fore[1], 2.1, K.pattern, true); g.fillStyle = K.boot; g.beginPath(); g.arc(fore[0], fore[1], 2.7, 0, 7); g.fill();
    limb(g, K, sx - 1, sy + 1, 4.3 * R, eG[0], eG[1], 3.2 * R, K.pattern); limb(g, K, eG[0], eG[1], 3.1 * R, grip[0], grip[1], 2.2, K.pattern); g.fillStyle = K.boot; g.beginPath(); g.arc(grip[0], grip[1], 2.7, 0, 7); g.fill();
    g.restore();
  }

  DS.Soldier = { draw, kit, clear: () => cache.clear() };
})(window);
