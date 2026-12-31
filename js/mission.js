/* mission.js: one running mission. Pure simulation with no DOM access, so the same code
 * that players run can be driven by the automated play-tests in /test. */
(function (root) {
  'use strict';
  const DS = root.DS;
  const { clamp, lerp, damp } = DS;

  const G = 110;             // gravity, world units per second squared (0.2 m per unit, exaggerated for play)
  const MUZZLE_V = 4250;     // 850 m/s
  const ZERO = 1500;         // the scope is zeroed at 300 m
  const WIND_K = 8;
  const MAG = 5, BOLT_TIME = 1.0, RELOAD_TIME = 2.3;
  const GUN_LEN = 60;
  DS.PHYS = { G, MUZZLE_V, ZERO, MAG, BOLT_TIME, RELOAD_TIME, METRES: 0.2 };

  /** Ground height for a level, sampled into a table and softened. */
  DS.makeGround = function (def) {
    const step = 5, n = Math.ceil((def.world + 1200) / step), off = 500;
    const raw = new Float32Array(n), out = new Float32Array(n);
    const s = def.seed * 1.7;
    for (let i = 0; i < n; i++) {
      const x = i * step - off;
      let y;
      if (x < 900) y = lerp(-230, -150, Math.pow(clamp(x / 900, 0, 1), 1.25)) - (x < 0 ? -x * 0.12 : 0);
      else if (x < 1380) { const t = (x - 900) / 480; y = -150 * (1 - (t * 1.5 - 0.5 * t * t)); }
      else y = 0;
      const roll = DS.smooth(1250, 1700, x);
      y += roll * (Math.sin(x / 230 + s) * 9 + Math.sin(x / 97 + s * 2) * 3.5) + Math.sin(x / 41 + s) * 1.1;
      raw[i] = y;
    }
    const r = 10;
    for (let i = 0; i < n; i++) { let a = 0, c = 0; for (let j = Math.max(0, i - r); j <= Math.min(n - 1, i + r); j++) { a += raw[j]; c++; } out[i] = a / c; }
    return function (x) {
      const f = clamp((x + off) / step, 0, n - 1.001), i = Math.floor(f);
      return out[i] + (out[i + 1] - out[i]) * (f - i);
    };
  };

  /** Solid boxes for each prop kind that stops bullets, relative to the prop's base centre. */
  const SOLID = {
    sandbag: { w: 60, h: 33 }, barrier: { w: 44, h: 34 }, crates: { w: 46, h: 38 }, rock: { w: 70, h: 40 },
    hesco: { w: 80, h: 46 }, wall: { w: 26, h: 80 }, parapet: { w: 26, h: 44 }, wreck: { w: 96, h: 34 }
  };
  const TOWER_HALF = 34;
  /** Window openings on ruin buildings: [centre offset, sill height, width, height]. */
  DS.ruinWindows = (p) => [[-p.w * 0.22, p.h * 0.52, 46, 50], [p.w * 0.22, p.h * 0.52, 46, 50]];

  const HP = { rifle: 100, camo: 100, sniper: 100, camosniper: 100, rpg: 100, officer: 100, plate: 260, heavy: 260 };
  const POINTS = { rifle: 100, camo: 140, sniper: 200, camosniper: 220, rpg: 180, officer: 300, plate: 160, heavy: 200 };

  function segCircle(x1, y1, x2, y2, cx, cy, r) {
    const dx = x2 - x1, dy = y2 - y1, fx = x1 - cx, fy = y1 - cy;
    const a = dx * dx + dy * dy, b = 2 * (fx * dx + fy * dy), c = fx * fx + fy * fy - r * r;
    if (c <= 0) return 0;
    const disc = b * b - 4 * a * c;
    if (disc < 0 || a === 0) return -1;
    const t = (-b - Math.sqrt(disc)) / (2 * a);
    return t >= 0 && t <= 1 ? t : -1;
  }
  function segBox(x1, y1, x2, y2, b) {
    const dx = x2 - x1, dy = y2 - y1;
    let t0 = 0, t1 = 1;
    for (const [p, d, lo, hi] of [[x1, dx, b.x0, b.x1], [y1, dy, b.y0, b.y1]]) {
      if (Math.abs(d) < 1e-9) { if (p < lo || p > hi) return -1; continue; }
      let a = (lo - p) / d, c = (hi - p) / d;
      if (a > c) [a, c] = [c, a];
      if (a > t0) t0 = a;
      if (c < t1) t1 = c;
      if (t0 > t1) return -1;
    }
    return t0;
  }

  class Mission {
    constructor(def, opts) {
      opts = opts || {};
      this.def = def;
      this.diff = def.diff;
      this.random = DS.rng(opts.seed || def.seed * 97 + 5);
      this.noise = DS.makeNoise(def.seed);
      this.events = new DS.Emitter();
      this.ground = DS.makeGround(def);
      this.time = 0;
      this.state = 'play';           // play | won | lost
      this.endT = 0;
      this.uid = 1;

      this.props = def.props.map((p) => this.placeProp(p));
      this.solids = this.props.filter((p) => p.box).map((p) => p.box);
      this.enemies = []; this.plates = []; this.things = []; this.trucks = [];
      this.lights = []; this.pickups = []; this.bullets = []; this.queue = [];
      this.heli = null;

      const issued = Math.ceil(this.roundsNeeded() * this.diff.ammoMargin) + (def.extra || 0);
      this.player = {
        x: def.start || 330, y: 0, face: 1, crouch: false, stance: 0, duck: 0, hp: 100, vx: 0, walk: 0,
        mag: MAG, reserve: Math.max(0, issued - MAG), boltT: 0, reloadT: 0, breath: 1, holding: false, winded: false,
        recoil: 0, flash: 0, hurtT: 9, sinceShot: 9, lit: 0
      };
      this.player.y = this.floor(this.player.x);
      this.issued = issued;
      this.aim = { x: this.player.x + 700, y: this.player.y - 60 };
      this.sway = { x: 0, y: 0 };
      this.scoped = false;

      this.stats = { shots: 0, hits: 0, heads: 0, kills: 0, score: 0, streak: 0, bestStreak: 0, longest: 0, damage: 0 };
      this.alarm = false; this.alarmT = -1; this.reinforced = false;
      this.phase = -1;
      this.nextPhase();
    }

    emit(type, data) { this.events.emit(type, data); }

    /* ---- setup ---------------------------------------------------------------------- */
    placeProp(p) {
      const q = Object.assign({ id: null }, p);
      q.y = this.ground(p.x) - (p.up || 0);
      const s = SOLID[p.k];
      if (s && !p.soft) {
        const w = p.w || s.w, h = p.h || s.h;
        q.box = { x0: p.x - w / 2, x1: p.x + w / 2, y0: q.y - h, y1: q.y + 30, pc: !!p.pc, prop: q };
      }
      if (p.k === 'ruin') q.windows = DS.ruinWindows(q).map(([dx, sill, w, h]) => ({ x: p.x + dx, y: q.y - sill, w, h }));
      return q;
    }

    /** Rounds needed if every shot lands. The issue is this times the level's ammo margin. */
    roundsNeeded() {
      let n = 0;
      const count = (e) => (e.type === 'heavy' ? 1.5 : 1);
      for (const ph of this.def.phases) {
        for (const e of ph.enemies || []) n += count(e);
        n += (ph.plates || []).length + (ph.things || []).filter((t) => t.tag).length;
        n += (ph.trucks || []).length * 1.6 + (ph.heli ? 6 : 0);
        n -= (ph.pickups || []).filter((k) => k.k === 'ammo').length * 2;
      }
      for (const e of (this.def.reinforce || { enemies: [] }).enemies) n += count(e) * 0.5;
      return n;
    }

    /** Walking height for the player: ground plus any ruin floor on this level. */
    floor(x) {
      const w = this.def.walk, g = this.ground(x);
      if (!w) return g;
      for (let i = 1; i < w.length; i++) if (x <= w[i][0]) return g - lerp(w[i - 1][1], w[i][1], clamp((x - w[i - 1][0]) / (w[i][0] - w[i - 1][0]), 0, 1));
      return g;
    }

    nextPhase() {
      this.phase++;
      this.phaseT = 0;
      const ph = this.def.phases[this.phase];
      if (!ph) return this.finish(true);
      this.objectives = ph.objs.map((o) => Object.assign({ done: false, count: 0 }, o));
      for (const e of ph.enemies || []) this.queue.push({ at: e.at || 0, make: () => this.addEnemy(e, ph.alert) });
      for (const p of ph.plates || []) this.plates.push(Object.assign({ id: this.uid++, base: p.x, y: this.ground(p.x) - p.h, hit: false, swing: 0, phase: this.random() * 6 }, p));
      for (const t of ph.things || []) this.addThing(t);
      for (const l of ph.lights || []) {
        const t = this.props.find((p) => p.id === l.on);
        this.lights.push({ id: this.uid++, x: t.x - 30, y: t.y - t.h - 62, rate: l.rate, phase: l.phase, on: true, a: Math.PI, r: 11 });
      }
      for (const k of ph.pickups || []) this.pickups.push({ k: k.k, x: k.x, y: this.floor(k.x), taken: false });
      for (const t of ph.trucks || []) this.queue.push({ at: t.at, make: () => this.addTruck(t) });
      if (ph.heli) this.queue.push({ at: 2.5, make: () => this.addHeli() });
      if (this.phase > 0) this.emit('phase', { text: ph.radio });
      else this.emit('start', { text: ph.radio });
      if (ph.radio) this.radio = ph.radio;
      if (this.phase === this.def.phases.length - 1 && ph.objs[0].icon === 'exit') this.raiseAll();
    }

    addThing(t) {
      const size = { drum: [22, 34], generator: [60, 38], radio: [34, 40], ammo: [62, 34] }[t.k];
      this.things.push({ id: this.uid++, k: t.k, tag: t.tag, x: t.x, y: this.ground(t.x) - (t.up || 0), up: t.up || 0, w: size[0], h: size[1], alive: true });
    }

    addEnemy(d, alert) {
      const e = {
        id: this.uid++, type: d.type, tag: d.tag, x: d.x, y: 0, face: -1, hp: HP[d.type], maxHp: HP[d.type],
        plated: d.type === 'plate' || d.plated, patrol: d.patrol || null, dir: this.random() < 0.5 ? -1 : 1,
        state: 'guard', aware: 0, alive: true, deadT: 0, fall: 1, low: d.low ? 0.7 : 0, crouch: d.low ? 1 : 0, duck: 0,
        aimA: -0.5, walk: this.random() * 6, moving: 0, pause: this.random() * 2.5, fireT: 0, burst: 0, recoil: 0,
        flash: 0, hidden: 0, to: d.to || null, flee: d.flee, runner: d.runner, plat: null, win: null, spotted: false, seeT: 0, charge: 0, lostT: 0
      };
      if (d.on) {
        const p = this.props.find((q) => q.id === d.on);
        const top = p.k === 'tower' ? p.h : p.h;
        const half = p.k === 'tower' ? TOWER_HALF : p.w / 2 - 14;
        e.plat = { y: p.y - top, x0: p.x - half, x1: p.x + half, k: p.k };
      }
      if (d.win) {
        const p = this.props.find((q) => q.id === d.win), w = p.windows[d.wi];
        e.win = w; e.x = w.x; e.plat = { y: w.y + 26, x0: w.x, x1: w.x, k: 'window' };
      }
      e.y = e.plat ? e.plat.y : this.ground(e.x);
      if (alert || d.to || d.runner || this.alarm) { e.aware = 1; e.state = 'combat'; e.fireT = 1.5 + this.random() * 1.5; }
      if (d.runner) e.state = 'flee';
      this.enemies.push(e);
      return e;
    }

    addTruck(t) {
      const x = this.def.world + 260;
      this.trucks.push({ id: this.uid++, x, y: this.ground(x), speed: t.speed * Math.pow(this.diff.speed, 0.4), hp: 3, alive: true, wheel: 0, stopT: 0, escaped: false });
      this.emit('truck', {});
    }
    addHeli() {
      this.heli = { id: this.uid++, x: this.def.world + 500, y: -420, vx: 0, vy: 0, hp: 6, alive: true, tilt: 0, rotor: 0, gunT: 3, burst: 0, t: 0, deadT: 0, landed: false };
      this.emit('heli', {});
    }

    /* ---- geometry queries -------------------------------------------------------------- */
    body(e) {
      const p = DS.pose(e.crouch, e.duck), f = e.face;
      return {
        head: [e.x + f * p.headX, e.y + p.headY, 6.6],
        torso: [e.x + f * p.neckX, e.y + p.neckY + 2, e.x + f * p.hipX, e.y + p.hipY, 9],
        legs: [e.x + f * p.hipX, e.y + p.hipY, e.x + 2 * f, e.y - 4, 7]
      };
    }
    playerBody() {
      const u = this.player;
      return this.body({ x: u.x, y: u.y, face: u.face, crouch: u.stance, duck: u.duck });
    }
    /** Gun pivot and muzzle for the player's current pose and aim point. */
    gun(ax, ay) {
      const u = this.player, p = DS.pose(u.stance, u.duck);
      const f = ax >= u.x ? 1 : -1;
      const px = u.x + f * (p.shX + 3), py = u.y + p.shY - 1;
      const a = Math.atan2(ay - py, ax - px);
      return { px, py, a, mx: px + Math.cos(a) * GUN_LEN, my: py + Math.sin(a) * GUN_LEN, face: f };
    }
    launch(ax, ay) {
      const g = this.gun(ax, ay);
      const a = Math.atan2(ay - g.my, ax - g.mx) - Math.cos(g.a) * (G * ZERO) / (2 * MUZZLE_V * MUZZLE_V);
      return { x: g.mx, y: g.my, vx: Math.cos(a) * MUZZLE_V, vy: Math.sin(a) * MUZZLE_V };
    }

    blocked(x1, y1, x2, y2, skipPc) {
      for (const b of this.solids) { if (skipPc && b.pc) continue; if (segBox(x1, y1, x2, y2, b) >= 0) return true; }
      const n = Math.ceil(Math.abs(x2 - x1) / 45);
      for (let i = 1; i < n; i++) { const t = i / n, x = lerp(x1, x2, t); if (lerp(y1, y2, t) > this.ground(x) + 2) return true; }
      return false;
    }
    canSee(e) {
      const h = this.playerBody().head;
      const p = DS.pose(0, 0);
      return !this.blocked(h[0], h[1] - 2, e.x - 8, e.y + p.headY, false);
    }

    windNow() {
      const w = this.def.wind, t = this.time;
      const g = 1 + w.gust * this.noise(t * 0.35, 3.3) * 1.4;
      const flip = w.flip ? clamp(this.noise(t * 0.07, 9.1) * 4, -1, 1) : 1;
      return { x: w.x * g * flip, y: w.y * g * flip };
    }
    /** 0 = clear air, 1 = nothing visible. */
    fogNow() {
      const d = this.def;
      if (!d.fog) return 0;
      const pulse = d.fogGust ? this.noise(this.time * 0.12, 21.7) * 1.7 * d.fogGust : 0;
      return clamp(d.fog + pulse, 0, 0.93);
    }

    /* ---- frame ------------------------------------------------------------------------- */
    update(dt, input) {
      this.time += dt;
      this.phaseT += dt;
      if (this.state !== 'play') { this.endT += dt; input = {}; }
      for (let i = this.queue.length - 1; i >= 0; i--) if (this.phaseT >= this.queue[i].at) { this.queue[i].make(); this.queue.splice(i, 1); }
      this.updatePlayer(dt, input);
      for (const e of this.enemies) this.updateEnemy(e, dt);
      this.updateAlarm(dt);
      this.updateRange(dt);
      this.updateLights(dt);
      this.updateTrucks(dt);
      if (this.heli) this.updateHeli(dt);
      this.updateBullets(dt);
      if (this.state === 'play') this.updateObjectives(dt);
    }

    updatePlayer(dt, input) {
      const u = this.player, dead = u.hp <= 0;
      u.sinceShot += dt; u.hurtT += dt;
      u.recoil = damp(u.recoil, 0, 9, dt); u.flash = Math.max(0, u.flash - dt * 12);
      this.scoped = !!input.scope && !dead && u.reloadT <= 0;
      if (input.crouchToggle) { u.crouch = !u.crouch; this.emit('stance', {}); }
      if (input.crouch !== undefined) u.crouch = input.crouch;
      const move = dead ? 0 : (input.right ? 1 : 0) - (input.left ? 1 : 0);
      const speed = (u.crouch ? 78 : 165) * (this.scoped ? 0.4 : 1) * (u.reloadT > 0 ? 0.7 : 1);
      u.vx = damp(u.vx, move * speed, 12, dt);
      if (Math.abs(u.vx) < 1) u.vx = 0;
      const old = u.walk;
      u.x = clamp(u.x + u.vx * dt, 40, 935);
      u.y = this.floor(u.x);
      u.walk += Math.abs(u.vx) * dt * 0.075;
      if (Math.floor(old / Math.PI) !== Math.floor(u.walk / Math.PI) && u.vx) this.emit('step', { x: u.x, y: u.y });
      u.stance = damp(u.stance, u.crouch || dead ? 1 : 0, 11, dt);
      // Kneeling without the scope tucks the player fully behind cover; scoping in peeks over it.
      const peek = this.scoped || u.sinceShot < 0.35;
      u.duck = damp(u.duck, u.crouch && !peek && !dead ? 1 : 0, 10, dt);
      const facing = this.scoped || !move ? (this.aim.x >= u.x ? 1 : -1) : move;
      u.face = facing;

      const wantHold = !!input.breath && this.scoped && !u.winded;
      if (wantHold && !u.holding) this.emit('breath', { on: true });
      if (!wantHold && u.holding) this.emit('breath', { on: false });
      u.holding = wantHold;
      u.breath = clamp(u.breath + (u.holding ? -dt / 3.6 : dt / 5), 0, 1);
      if (u.breath <= 0) u.winded = true;
      if (u.winded && u.breath > 0.35) u.winded = false;
      this.updateSway(dt);

      if (u.boltT > 0) { u.boltT -= dt; if (u.boltT <= 0) this.emit('ready', {}); }
      if (u.reloadT > 0) {
        u.reloadT -= dt;
        if (u.reloadT <= 0) { const n = Math.min(MAG - u.mag, u.reserve); u.mag += n; u.reserve -= n; u.reloadT = 0; this.emit('reloaded', {}); }
      }
      if (dead) return;
      if (input.reload) this.reload();
      if (input.fire) this.fire();
      for (const k of this.pickups) if (!k.taken && Math.abs(k.x - u.x) < 26) this.take(k);
    }

    take(k) {
      const u = this.player;
      if (k.k === 'med') { if (u.hp >= 100) return; u.hp = Math.min(100, u.hp + 45); }
      if (k.k === 'ammo') u.reserve += 6;
      k.taken = true;
      this.emit('pickup', { k: k.k, x: k.x, y: k.y });
    }

    updateSway() {
      const u = this.player, t = this.time;
      let amp = 7.5 * this.diff.sway * lerp(1, 0.5, u.stance) * (1 + Math.min(1, Math.abs(u.vx) / 80) * 2);
      if (u.holding) amp *= 0.12;
      if (u.winded) amp *= 1.9;
      if (u.hurtT < 1.2) amp *= 1 + (1.2 - u.hurtT) * 1.6;
      const s = this.sway;
      s.amp = s.amp === undefined ? amp : lerp(s.amp, amp, 0.08);
      s.x = (Math.sin(t * 0.83) + 0.45 * Math.sin(t * 2.1 + 1)) * s.amp * 0.8;
      s.y = (Math.sin(t * 1.27 + 0.6) + 0.4 * Math.sin(t * 2.9)) * s.amp - u.recoil * 26;
    }
    /** Where the reticle really points once sway and recoil are added. */
    aimPoint() {
      const k = this.scoped ? 1 : 2.4;
      return { x: this.aim.x + this.sway.x * k, y: this.aim.y + this.sway.y * k };
    }

    reload() {
      const u = this.player;
      if (u.reloadT > 0 || u.mag >= MAG || u.reserve <= 0 || u.boltT > 0) return false;
      u.reloadT = RELOAD_TIME;
      this.emit('reload', {});
      return true;
    }

    fire() {
      const u = this.player;
      if (u.boltT > 0 || u.reloadT > 0) return;
      if (u.mag <= 0) { if (!this.reload()) this.emit('dry', {}); return; }
      const p = this.aimPoint(), l = this.launch(p.x, p.y);
      u.mag--; u.boltT = BOLT_TIME; u.recoil = 1; u.flash = 1; u.sinceShot = 0;
      this.stats.shots++;
      const b = { id: this.uid++, own: 'p', x: l.x, y: l.y, sx: l.x, sy: l.y, vx: l.vx, vy: l.vy, age: 0, hits: 0 };
      this.bullets.push(b);
      this.emit('shot', { x: l.x, y: l.y, a: Math.atan2(l.vy, l.vx), bullet: b });
      const cover = 1 - this.def.fog * 0.6;
      for (const e of this.enemies) if (e.alive) this.notice(e, this.diff.hearing * cover * (1.35 - Math.abs(e.x - u.x) / 5200));
      if (u.mag === 0 && u.reserve > 0) this.autoReload = true;
    }

    /** Flight of a round fired right now, without moving anything. Used by the holdover dot and the bullet camera. */
    predict(p) {
      const l = this.launch(p.x, p.y), w = this.windNow();
      const b = { x: l.x, y: l.y, vx: l.vx, vy: l.vy };
      const dt = 1 / 60;
      let atAim = null;
      for (let i = 0; i < 90; i++) {
        const x0 = b.x, y0 = b.y;
        b.vx += w.x * WIND_K * dt; b.vy += (G + w.y * WIND_K) * dt;
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (!atAim && ((x0 <= p.x && b.x >= p.x) || (x0 >= p.x && b.x <= p.x))) atAim = lerp(y0, b.y, (p.x - x0) / (b.x - x0 || 1));
        const h = this.trace(x0, y0, b.x, b.y);
        if (h) return { hit: h, y: atAim === null ? h.y : atAim, t: i * dt };
      }
      return { hit: null, y: atAim === null ? p.y : atAim, t: 1.5 };
    }

    /** First thing a player's round touches between two points. */
    trace(x1, y1, x2, y2) {
      let best = 2, res = null;
      const test = (t, make) => { if (t >= 0 && t < best) { best = t; res = make(); } };
      const lo = Math.min(x1, x2) - 60, hi = Math.max(x1, x2) + 60;
      for (const b of this.solids) if (!b.pc && b.x1 > lo && b.x0 < hi) test(segBox(x1, y1, x2, y2, b), () => ({ kind: 'solid', prop: b.prop }));
      for (const e of this.enemies) {
        if (!e.alive || e.x < lo || e.x > hi) continue;
        const b = this.body(e);
        const inWindow = (t) => !e.win || lerp(y1, y2, t) < e.win.y;
        let t = segCircle(x1, y1, x2, y2, ...b.head);
        if (t >= 0 && inWindow(t)) test(t, () => ({ kind: 'enemy', e, part: 'head' }));
        for (const part of ['torso', 'legs']) {
          const [ax, ay, bx, by, r] = b[part];
          for (let i = 0; i <= 3; i++) {
            t = segCircle(x1, y1, x2, y2, lerp(ax, bx, i / 3), lerp(ay, by, i / 3), r);
            if (t >= 0 && inWindow(t)) test(t, () => ({ kind: 'enemy', e, part }));
          }
        }
        if (e.win) test(segBox(x1, y1, x2, y2, { x0: e.win.x - e.win.w / 2, x1: e.win.x + e.win.w / 2, y0: e.win.y, y1: e.win.y + 40 }), () => ({ kind: 'solid', prop: { k: 'wall' } }));
      }
      for (const p of this.plates) if (!p.hit) test(segCircle(x1, y1, x2, y2, p.x, p.y, p.r), () => ({ kind: 'plate', p }));
      for (const o of this.things) if (o.alive) test(segBox(x1, y1, x2, y2, { x0: o.x - o.w / 2, x1: o.x + o.w / 2, y0: o.y - o.h, y1: o.y }), () => ({ kind: 'thing', o }));
      for (const l of this.lights) if (l.on) test(segCircle(x1, y1, x2, y2, l.x, l.y, l.r), () => ({ kind: 'light', l }));
      for (const t of this.trucks) if (t.alive && !t.escaped) {
        test(segBox(x1, y1, x2, y2, { x0: t.x - 84, x1: t.x - 46, y0: t.y - 72, y1: t.y - 46 }), () => ({ kind: 'truck', t, part: 'driver' }));
        test(segBox(x1, y1, x2, y2, { x0: t.x - 40, x1: t.x - 6, y0: t.y - 32, y1: t.y - 14 }), () => ({ kind: 'truck', t, part: 'fuel' }));
        test(segBox(x1, y1, x2, y2, { x0: t.x - 88, x1: t.x + 92, y0: t.y - 80, y1: t.y - 12 }), () => ({ kind: 'truck', t, part: 'hull' }));
      }
      const c = this.heli;
      if (c && c.alive) {
        test(segCircle(x1, y1, x2, y2, c.x - 62, c.y + 4, 21), () => ({ kind: 'heli', part: 'cockpit' }));
        test(segCircle(x1, y1, x2, y2, c.x + 4, c.y - 32, 19), () => ({ kind: 'heli', part: 'engine' }));
        test(segBox(x1, y1, x2, y2, { x0: c.x - 74, x1: c.x + 58, y0: c.y - 26, y1: c.y + 30 }), () => ({ kind: 'heli', part: 'hull' }));
      }
      const n = Math.max(1, Math.ceil(Math.abs(x2 - x1) / 12));
      for (let i = 1; i <= n; i++) { const t = i / n; if (t >= best) break; if (lerp(y1, y2, t) > this.ground(lerp(x1, x2, t))) { test(t, () => ({ kind: 'ground' })); break; } }
      if (!res) return null;
      res.x = lerp(x1, x2, best); res.y = lerp(y1, y2, best);
      return res;
    }

    updateBullets(dt) {
      const w = this.windNow();
      for (const b of this.bullets) {
        b.age += dt;
        const x0 = b.x, y0 = b.y;
        if (b.own === 'p') { b.vx += w.x * WIND_K * dt; b.vy += (G + w.y * WIND_K) * dt; }
        if (b.rocket) b.vy += 20 * dt;
        b.x += b.vx * dt; b.y += b.vy * dt;
        if (b.own === 'p') {
          const h = this.trace(x0, y0, b.x, b.y);
          if (h) { b.dead = true; b.x = h.x; b.y = h.y; this.impact(b, h); }
        } else this.enemyBullet(b, x0, y0);
        if (b.age > 3.5 || b.y < -2600 || b.x > this.def.world + 1400 || b.x < -500) { if (!b.dead && b.own === 'p') this.miss(); b.dead = true; }
      }
      this.bullets = this.bullets.filter((b) => !b.dead);
      const u = this.player;
      if (this.autoReload && u.boltT <= 0) { this.autoReload = false; this.reload(); }
    }

    miss() { this.stats.streak = 0; }

    impact(b, h) {
      const s = this.stats, v = Math.hypot(b.vx, b.vy), dx = b.vx / v, dy = b.vy / v;
      const range = Math.abs(h.x - b.sx) * 0.2;
      const scored = (base, label, opts) => {
        s.hits++; s.streak++; s.bestStreak = Math.max(s.bestStreak, s.streak);
        if (range > s.longest) s.longest = range;
        const pts = Math.round((base + range * 0.15) * (1 + Math.min(4, s.streak - 1) * 0.15) / 5) * 5;
        s.score += pts;
        this.emit('hit', Object.assign({ x: h.x, y: h.y, dx, dy, pts, label, range }, opts));
      };
      if (h.kind === 'enemy') {
        const e = h.e, head = h.part === 'head';
        const dmg = head ? 999 : h.part === 'legs' ? 65 : e.plated ? 40 : 110;
        e.hp -= dmg;
        if (e.hp <= 0) {
          s.kills++; if (head) s.heads++;
          scored(POINTS[e.type] * (head ? 2 : 1), head ? 'Headshot' : e.type === 'officer' ? 'Target down' : 'Hit', { surface: 'body', kill: true, head });
          this.kill(e, dx);
        } else { scored(20, e.plated || e.maxHp > 200 ? 'Armour hit' : 'Wounded', { surface: e.maxHp > 200 || e.plated ? 'metal' : 'body' }); this.notice(e, 1); e.recoil = 1; }
      } else if (h.kind === 'plate') {
        h.p.hit = true; h.p.swing = 1;
        scored(100, 'Steel', { surface: 'metal', kill: true });
      } else if (h.kind === 'thing') {
        scored(120, { drum: 'Drum', generator: 'Generator', radio: 'Radio', ammo: 'Ammunition' }[h.o.k] + ' destroyed', { surface: 'metal', kill: true });
        this.destroy(h.o);
      } else if (h.kind === 'light') { h.l.on = false; scored(60, 'Light out', { surface: 'glass' }); this.emit('glass', { x: h.x, y: h.y }); }
      else if (h.kind === 'truck') {
        const t = h.t; t.hp -= h.part === 'hull' ? 1 : 3;
        if (t.hp <= 0) { scored(h.part === 'hull' ? 180 : 260, h.part === 'driver' ? 'Driver down' : 'Truck stopped', { surface: 'metal', kill: true }); this.stopTruck(t, h.part !== 'driver'); }
        else scored(30, 'Hull hit', { surface: 'metal' });
      } else if (h.kind === 'heli') {
        const c = this.heli; c.hp -= h.part === 'hull' ? 0.5 : 2;
        if (c.hp <= 0) { scored(1000, 'Gunship down', { surface: 'metal', kill: true }); c.alive = false; this.emit('explode', { x: c.x, y: c.y - 20, r: 90 }); }
        else scored(h.part === 'hull' ? 30 : 150, h.part === 'hull' ? 'Hull hit' : h.part === 'engine' ? 'Engine hit' : 'Cockpit hit', { surface: 'metal' });
      } else {
        this.miss();
        this.emit('impact', { x: h.x, y: h.y, dx, dy, surface: h.kind === 'ground' ? 'sand' : h.prop.k === 'crates' ? 'wood' : h.prop.k === 'wreck' ? 'metal' : h.prop.k === 'sandbag' ? 'sand' : 'stone' });
      }
      for (const e of this.enemies) if (e.alive && Math.abs(e.x - h.x) < 170 && Math.abs(e.y - h.y) < 160) this.notice(e, 0.32 + this.diff.hearing);
    }

    kill(e, dx) {
      e.alive = false; e.fall = dx >= 0 ? 1 : -1; e.deadT = 0; e.vy = 0;
      e.tumble = e.plat && (e.plat.k === 'tower' || e.plat.k === 'hut') && this.random() < 0.55;
      if (e.tumble) { e.vx = e.fall * 46; e.vy = -30; }
      for (const o of this.enemies) if (o.alive && Math.abs(o.x - e.x) < 420) this.notice(o, 0.2 + this.diff.hearing * 0.6);
      this.emit('kill', { e });
    }

    destroy(o) {
      if (!o.alive) return;
      o.alive = false;
      const boom = o.k !== 'radio';
      if (boom) this.explode(o.x, o.y - 18, o.k === 'ammo' ? 170 : 125, 'p');
      else this.emit('sparks', { x: o.x, y: o.y - 26 });
      if (o.tag === 'power') { for (const l of this.lights) l.on = false; this.powerCut = true; this.emit('power', {}); }
    }

    explode(x, y, r, owner) {
      this.emit('explode', { x, y, r });
      for (const e of this.enemies) if (e.alive && Math.hypot(e.x - x, e.y - 30 - y) < r) { this.stats.kills++; this.stats.score += POINTS[e.type]; this.emit('blast', { x: e.x, y: e.y - 60, pts: POINTS[e.type] }); this.kill(e, e.x - x); }
      for (const o of this.things) if (o.alive && Math.hypot(o.x - x, o.y - 18 - y) < r) this.destroy(o);
      if (owner === 'e') {
        const u = this.player, d = Math.hypot(u.x - x, u.y - 30 - y);
        if (d < r) this.hurt(lerp(52, 12, d / r), x);
      }
    }

    enemyBullet(b, x0, y0) {
      const u = this.player;
      let best = 2, what = null;
      for (const s of this.solids) { const t = segBox(x0, y0, b.x, b.y, s); if (t >= 0 && t < best && b.age > 0.05) { best = t; what = 'solid'; } }
      if (u.hp > 0) {
        const p = this.playerBody();
        let t = segCircle(x0, y0, b.x, b.y, ...p.head);
        if (t >= 0 && t < best) { best = t; what = 'player'; }
        for (const part of ['torso', 'legs']) { const q = p[part]; for (let i = 0; i <= 3; i++) { t = segCircle(x0, y0, b.x, b.y, lerp(q[0], q[2], i / 3), lerp(q[1], q[3], i / 3), q[4]); if (t >= 0 && t < best) { best = t; what = 'player'; } } }
      }
      const n = Math.ceil(Math.abs(b.x - x0) / 16);
      if (b.age > 0.05) for (let i = 1; i <= n; i++) { const t = i / n; if (t >= best) break; const x = lerp(x0, b.x, t); if (lerp(y0, b.y, t) > this.floor(x) + 1) { best = t; what = 'ground'; break; } }
      if (!b.whiz && Math.abs(b.x - u.x) < 90) { b.whiz = true; if (what !== 'player') this.emit('whiz', { x: b.x, y: b.y }); }
      if (!what) return;
      b.dead = true; b.x = lerp(x0, b.x, best); b.y = lerp(y0, b.y, best);
      if (b.rocket) return this.explode(b.x, b.y, 105, 'e');
      if (what === 'player') this.hurt(b.dmg, b.sx);
      else this.emit('impact', { x: b.x, y: b.y, dx: -1, dy: 0, surface: 'sand', enemy: true });
    }

    hurt(dmg, fromX) {
      const u = this.player;
      if (u.hp <= 0 || this.state !== 'play') return;
      u.hp = Math.max(0, u.hp - dmg); u.hurtT = 0; this.stats.damage += dmg;
      this.emit('hurt', { dmg, from: fromX });
      if (u.hp <= 0) this.finish(false, 'You were killed in action.');
    }

    /* ---- enemies ------------------------------------------------------------------------ */
    notice(e, amount) {
      if (!e.alive || e.state === 'flee' && e.runner) return;
      const was = e.aware;
      e.aware = Math.min(1, e.aware + Math.max(0, amount));
      if (was < 0.5 && e.aware >= 0.5 && e.aware < 1) this.emit('suspicious', { e });
      if (was < 1 && e.aware >= 1) { this.emit('alert', { e }); if (this.alarmT < 0) this.alarmT = 2.4 - this.diff.speed * 0.6; e.fireT = this.diff.react + this.random() * 0.8; }
    }
    raiseAll() { for (const e of this.enemies) if (e.alive) { e.aware = 1; e.state = 'combat'; } }

    updateAlarm(dt) {
      if (this.alarm || this.alarmT < 0) return;
      this.alarmT -= dt;
      if (this.alarmT > 0) return;
      if (!this.enemies.some((e) => e.alive && e.aware >= 1)) { this.alarmT = -1; return; }
      this.alarm = true;
      this.emit('alarm', {});
      for (const e of this.enemies) if (e.alive) this.notice(e, 1);
      const r = this.def.reinforce;
      if (r && !this.reinforced) {
        this.reinforced = true;
        r.enemies.forEach((d, i) => this.queue.push({ at: this.phaseT + r.delay + i * 5, make: () => this.addEnemy(d, true) }));
        this.emit('reinforce', {});
      }
    }

    updateEnemy(e, dt) {
      e.recoil = damp(e.recoil, 0, 10, dt); e.flash = Math.max(0, e.flash - dt * 14);
      if (!e.alive) {
        e.deadT += dt;
        if (e.tumble) {
          e.vy += 420 * dt; e.x += e.vx * dt; e.y += e.vy * dt;
          const g = this.ground(e.x);
          if (e.y >= g) { e.y = g; e.tumble = false; e.plat = null; e.vx = 0; this.emit('thud', { x: e.x, y: g }); }
        }
        return;
      }
      const u = this.player, seen = u.hp > 0 && this.see(e, dt);
      if (e.state === 'flee' || (e.flee && this.alarm)) return this.runAway(e, dt);
      if (e.aware >= 1) {
        e.state = 'combat';
        if (!seen) { e.lostT += dt; if (e.lostT > 16 && !this.alarm) { e.aware = 0.7; e.state = 'guard'; e.lostT = 0; } } else e.lostT = 0;
        this.fight(e, dt, seen);
      } else this.patrol(e, dt);
      e.y = e.plat ? e.plat.y : this.ground(e.x);
    }

    /** Vision check plus awareness build-up. Returns whether the enemy can see the player. */
    see(e, dt) {
      e.lookT = (e.lookT || 0) - dt;
      if (e.lookT <= 0) { e.lookT = 0.18; e.los = this.canSee(e); }
      if (!e.los) { if (e.aware < 1) e.aware = Math.max(0, e.aware - dt * 0.035); return false; }
      if (e.aware >= 1 || this.state !== 'play') return true;
      const u = this.player, d = Math.abs(e.x - u.x);
      const facing = (u.x - e.x) * e.face > 0 ? 1 : 0.1;
      const pose = lerp(1, 0.42, u.stance) * lerp(1, 0.5, u.duck) * (Math.abs(u.vx) > 20 ? 1.6 : 1);
      const dark = this.def.env.night ? (u.lit ? 4.5 : this.powerCut ? 0.16 : 0.38) : 1;
      const air = 1 - this.fogNow() * 0.75;
      const rate = this.diff.awareness * (this.def.aware || 1) * clamp(1.75 - d / 2600, 0.3, 1.4) * facing * pose * dark * air;
      this.notice(e, rate * dt);
      return true;
    }

    step(e, x, speed, dt) {
      const d = x - e.x;
      if (Math.abs(d) < 3) { e.moving = damp(e.moving, 0, 10, dt); return true; }
      const v = Math.sign(d) * speed;
      e.x += Math.abs(v * dt) > Math.abs(d) ? d : v * dt;
      e.face = Math.sign(d);
      e.moving = damp(e.moving, 1, 8, dt);
      e.walk += speed * dt * 0.085;
      return false;
    }

    patrol(e, dt) {
      e.duck = damp(e.duck, 0, 8, dt);
      e.crouch = damp(e.crouch, e.low ? 1 : 0, 8, dt);
      if (e.aware >= 0.5) {
        e.moving = damp(e.moving, 0, 8, dt);
        e.face = this.player.x < e.x ? -1 : 1;
        e.aimA = damp(e.aimA, -0.05, 5, dt);
        return;
      }
      e.aimA = damp(e.aimA, -0.55, 5, dt);
      if (e.pause > 0) {
        e.pause -= dt; e.moving = damp(e.moving, 0, 8, dt);
        if (!e.patrol && e.pause <= 0) { e.face = e.face < 0 && this.random() < 0.45 ? 1 : -1; e.pause = 1.6 + this.random() * 2.6; }
        return;
      }
      if (!e.patrol) { e.pause = 1; return; }
      if (this.step(e, e.dir > 0 ? e.patrol[1] : e.patrol[0], 34 * this.diff.speed, dt)) { e.dir *= -1; e.pause = 1 + this.random() * 2.2; }
    }

    runAway(e, dt) {
      if (e.state !== 'flee') { e.state = 'flee'; e.pause = 0.7; this.emit('flee', { e }); }
      e.crouch = damp(e.crouch, 0, 8, dt); e.duck = damp(e.duck, 0, 8, dt); e.aimA = -0.6;
      if (e.pause > 0) { e.pause -= dt; return; }
      if (e.x > this.def.world + 20) { e.alive = false; e.gone = true; return this.finish(false, 'The target escaped.'); }
      this.step(e, this.def.world + 60, 68 * Math.pow(this.diff.speed, 0.55), dt);
      e.y = this.ground(e.x);
    }

    findCover(e) {
      if (e.plat) return null;
      let best = null, bd = 420;
      for (const b of this.solids) {
        if (b.pc || b.x0 < 1300 || b.y1 - b.y0 > 90) continue;
        const x = b.x1 + 13, d = Math.abs((e.to || e.x) - x);
        if (d < bd && !this.enemies.some((o) => o !== e && o.alive && o.coverX === x)) { bd = d; best = x; }
      }
      return best;
    }

    fight(e, dt, seen) {
      const u = this.player, D = this.diff;
      if (e.coverX === undefined) { e.coverX = this.findCover(e); if (e.coverX === null && e.to) e.coverX = e.to; }
      if (e.coverX !== null && Math.abs(e.x - e.coverX) > 3 && e.type !== 'heavy') {
        e.crouch = damp(e.crouch, 0, 8, dt); e.duck = damp(e.duck, 0, 8, dt); e.aimA = damp(e.aimA, -0.5, 6, dt);
        this.step(e, e.coverX, 82 * Math.pow(D.speed, 0.6), dt);
        return;
      }
      if (e.type === 'heavy' && e.to && Math.abs(e.x - e.to) > 4) { this.step(e, e.to, 46, dt); if (this.random() < dt * 0.25) this.shoot(e, D.spread * 1.8); return; }
      e.moving = damp(e.moving, 0, 9, dt);
      e.face = u.x < e.x ? -1 : 1;
      const p = DS.pose(e.crouch, 0), py = e.y + p.shY, ty = u.y - 40;
      const a = Math.atan2(-(ty - py), Math.abs(u.x - e.x));
      e.aimA = damp(e.aimA, a, 7, dt);

      const covered = e.coverX !== null || (e.win !== null) || (e.plat && e.plat.k === 'hut');
      e.fireT -= dt;
      const sniper = e.type === 'sniper' || e.type === 'camosniper';
      if (e.hidden > 0) {
        e.hidden -= dt; e.charge = 0;
        e.crouch = damp(e.crouch, 1, 9, dt); e.duck = damp(e.duck, 1, 9, dt);
        if (e.hidden <= 0) e.fireT = Math.max(e.fireT, 0.55 + D.react * 0.4);
        return;
      }
      e.crouch = damp(e.crouch, e.low && !covered ? 1 : 0, 9, dt); e.duck = damp(e.duck, 0, 9, dt);
      if (sniper || e.type === 'rpg') e.charge = seen ? clamp(1 - e.fireT / 1.4, 0, 1) : 0;
      if (e.fireT > 0) return;
      if (!seen && this.random() > 0.25) { e.fireT = 0.7 + this.random(); return; }
      const moving = Math.abs(u.vx) > 60 ? 1.7 : 1;
      if (e.type === 'rpg') { this.rocket(e); e.fireT = D.fireEvery * 3.2; e.hidden = covered ? 2.4 : 0; return; }
      if (sniper) { this.shoot(e, D.spread * 0.42 * moving, 2.6); e.fireT = D.fireEvery * 2.3; e.hidden = covered ? 1.6 + this.random() * 1.4 : 0; e.charge = 0; return; }
      if (e.burst <= 0) e.burst = e.type === 'heavy' ? 4 : 1 + Math.floor(this.random() * 2.4);
      this.shoot(e, D.spread * moving * (this.def.env.night && !u.lit ? 1.35 : 1) * (1 + this.fogNow() * 0.8), e.type === 'heavy' ? 1.15 : 1);
      e.burst--;
      if (e.burst > 0) e.fireT = 0.14;
      else { e.fireT = D.fireEvery * (0.75 + this.random() * 0.6); if (covered && this.random() < 0.7) e.hidden = 0.9 + this.random() * 1.5; }
    }

    shoot(e, spread, dmgK) {
      const u = this.player, h = this.playerBody().head;
      const p = DS.pose(e.crouch, 0), x = e.x + e.face * 40, y = e.y + p.shY - 2;
      const ty = lerp(h[1], u.y - 34, u.stance > 0.5 ? 0.15 : 0.7) + DS.gauss(this.random) * spread;
      const a = Math.atan2(ty - y, u.x - x), v = 2700;
      this.bullets.push({ id: this.uid++, own: 'e', x, y, sx: x, sy: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, dmg: this.diff.damage * (dmgK || 1) });
      e.recoil = 1; e.flash = 1;
      this.emit('enemyShot', { x, y, big: e.type === 'sniper' || e.type === 'camosniper' });
    }

    rocket(e) {
      const u = this.player, p = DS.pose(e.crouch, 0), x = e.x + e.face * 34, y = e.y + p.shY - 6;
      const v = 640, d = Math.abs(u.x - x), t = d / v;
      const ty = u.y - 12 - 10 * t * t;
      const a = Math.atan2(ty - y, u.x - x);
      this.bullets.push({ id: this.uid++, own: 'e', rocket: true, x, y, sx: x, sy: y, vx: Math.cos(a) * v, vy: Math.sin(a) * v, age: 0, targetX: u.x });
      e.recoil = 1; e.flash = 1;
      this.emit('rocket', { x, y, targetX: u.x });
    }

    /* ---- range plates, lights, vehicles --------------------------------------------------- */
    updateRange(dt) {
      for (const p of this.plates) {
        p.swing = damp(p.swing, 0, 1.6, dt);
        if (p.sway && !p.hit) {
          p.phase += p.rate * dt;
          p.x = p.base + Math.sin(p.phase) * p.sway;
          p.y = this.ground(p.base) - p.h - (Math.sin(p.phase * 1.7) * 0.5 + 0.5) * (p.rise || 0);
        }
      }
    }
    updateLights(dt) {
      const u = this.player; u.lit = 0;
      for (const l of this.lights) {
        if (!l.on) continue;
        const hunted = this.alarm;
        l.phase += dt * l.rate;
        const tx = hunted ? u.x : 480 + Math.sin(l.phase) * 430, ty = this.floor(tx) - 26;
        const want = Math.atan2(ty - l.y, tx - l.x);
        const w = want < 0 ? want + DS.TAU : want;
        l.a = damp(l.a, w, hunted ? 1.6 : 4, dt);
        const h = this.playerBody().head;
        let d = Math.atan2(h[1] - l.y, h[0] - l.x); if (d < 0) d += DS.TAU;
        // The pool of light is judged by where the beam centre lands on the ridge.
        l.hit = this.beamX(l);
        if (Math.abs(l.hit - u.x) < 95 && !this.blocked(l.x, l.y, h[0], h[1], false)) u.lit = 1;
      }
    }
    beamX(l) {
      const dx = Math.cos(l.a), dy = Math.sin(l.a);
      for (let x = 1000; x > 0; x -= 12) { const t = (x - l.x) / dx; if (l.y + dy * t >= this.floor(x) - 26) return x; }
      return 0;
    }

    updateTrucks(dt) {
      for (const t of this.trucks) {
        if (!t.alive) { t.stopT += dt; t.speed = damp(t.speed, 0, 1.4, dt); }
        if (t.escaped) continue;
        t.x -= t.speed * dt; t.wheel -= t.speed * dt / 13; t.y = this.ground(t.x);
        if (t.alive && t.x < 1440) { t.escaped = true; this.finish(false, 'The convoy got through.'); }
      }
    }
    stopTruck(t, boom) {
      t.alive = false;
      if (boom) { t.burning = true; this.explode(t.x + 10, t.y - 30, 130, 'p'); }
      else this.emit('sparks', { x: t.x - 60, y: t.y - 60 });
    }

    updateHeli(dt) {
      const c = this.heli, u = this.player;
      c.t += dt; c.rotor += dt * (c.alive ? 34 : 16);
      if (!c.alive) {
        c.deadT += dt;
        if (!c.landed) {
          c.vy += 190 * dt; c.x += (c.vx + 40) * dt; c.y += c.vy * dt; c.tilt += dt * 1.5;
          const g = this.ground(c.x) - 30;
          if (c.y >= g) { c.y = g; c.landed = true; this.explode(c.x, c.y, 170, 'p'); }
        }
        return;
      }
      const tx = 2150 + Math.sin(c.t * 0.23) * 620, ty = -330 + Math.sin(c.t * 0.61) * 55;
      const ax = clamp((tx - c.x) * 0.7, -240, 240);
      c.vx = damp(c.vx, ax, 1.2, dt); c.vy = damp(c.vy, (ty - c.y) * 0.8, 1.5, dt);
      c.x += c.vx * dt; c.y += c.vy * dt;
      c.tilt = damp(c.tilt, clamp(c.vx / 900, -0.22, 0.22), 3, dt);
      c.gunT -= dt;
      c.warn = c.gunT < 1 && c.burst <= 0;
      if (c.gunT <= 0 && c.x < 3500) {
        if (c.burst <= 0) { c.burst = 9; c.aimX = u.x; }
        const sx = c.x - 58, sy = c.y + 30;
        const a = Math.atan2(u.y - 40 + DS.gauss(this.random) * 38 - sy, lerp(c.aimX, u.x, 0.35) - sx);
        this.bullets.push({ id: this.uid++, own: 'e', x: sx, y: sy, sx, sy, vx: Math.cos(a) * 2500, vy: Math.sin(a) * 2500, age: 0, dmg: this.diff.damage * 0.85 });
        this.emit('enemyShot', { x: sx, y: sy, heli: true });
        c.burst--; c.gunFlash = 1;
        c.gunT = c.burst > 0 ? 0.1 : 3.1;
      }
      c.gunFlash = Math.max(0, (c.gunFlash || 0) - dt * 16);
    }

    /* ---- objectives ------------------------------------------------------------------------ */
    updateObjectives(dt) {
      const u = this.player;
      for (const o of this.objectives) {
        if (o.done) continue;
        const was = o.count;
        const tag = (q) => !o.tag || q.tag === o.tag;
        if (o.t === 'kill') o.count = this.enemies.filter((e) => !e.alive && !e.gone && tag(e)).length;
        else if (o.t === 'hit') o.count = this.plates.filter((p) => p.hit && tag(p)).length;
        else if (o.t === 'destroy') o.count = this.things.filter((t) => !t.alive && t.tag === o.tag).length;
        else if (o.t === 'truck') o.count = this.trucks.filter((t) => !t.alive).length;
        else if (o.t === 'heli') o.count = this.heli && !this.heli.alive && this.heli.landed ? 1 : 0;
        else if (o.t === 'survive') { o.count = Math.min(o.sec, this.phaseT); if (o.count >= o.sec) o.done = true; }
        else if (o.t === 'reach') { if (Math.abs(u.x - o.x) < 24) o.count = 1; }
        if (o.n && o.count > o.n) o.count = o.n;
        if (o.t !== 'survive' && o.count >= (o.n || 1) && o.t !== 'none') o.done = true;
        if (o.done) { this.stats.score += 250 * this.def.id; this.emit('objective', { o }); }
        else if (o.count !== was && o.t !== 'survive') this.emit('progress', { o });
      }
      if (this.objectives.every((o) => o.done)) return this.nextPhase();
      if (u.mag <= 0 && u.reserve <= 0 && !this.bullets.some((b) => b.own === 'p') && this.needsRounds() && !this.pickups.some((k) => k.k === 'ammo' && !k.taken)) {
        this.outT = (this.outT || 0) + dt;
        if (this.outT > 1.2) this.finish(false, 'You ran out of ammunition.');
      }
    }
    needsRounds() {
      return this.objectives.some((o) => !o.done && !['reach', 'survive'].includes(o.t)) || this.def.phases.slice(this.phase + 1).some((p) => p.objs.some((o) => o.t !== 'reach'));
    }

    accuracy() { return this.stats.shots ? Math.round((this.stats.hits / this.stats.shots) * 100) : 0; }

    finish(won, reason) {
      if (this.state !== 'play') return;
      this.state = won ? 'won' : 'lost';
      this.reason = reason || '';
      this.endT = 0;
      if (won) this.result = this.tally();
      this.emit(won ? 'won' : 'lost', { reason });
    }

    eliteMet() {
      const e = this.def.stars.elite, s = this.stats;
      return { acc: () => this.accuracy() >= e.v, hp: () => this.player.hp >= e.v, time: () => this.time <= e.v, heads: () => s.heads >= e.v, alarm: () => !this.alarm }[e.t]();
    }

    tally() {
      const s = this.stats, n = this.def.id, acc = this.accuracy();
      const rows = [
        ['Targets and objectives', s.score],
        ['Mission complete', 500 * n],
        ['Accuracy bonus', Math.round(acc * 4 * (1 + n * 0.25) / 5) * 5],
        ['Health bonus', Math.round(this.player.hp * (1 + n * 0.2) / 5) * 5],
        ['Unused rounds', (this.player.mag + this.player.reserve) * 15]
      ];
      const accStar = acc >= this.def.stars.acc, elite = this.eliteMet();
      return { rows, total: rows.reduce((a, r) => a + r[1], 0), acc, accStar, elite, stars: 1 + (accStar ? 1 : 0) + (elite ? 1 : 0), time: this.time };
    }
  }
  DS.Mission = Mission;
})(typeof window !== 'undefined' ? window : globalThis);
