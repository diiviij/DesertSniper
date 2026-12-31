/* main.js: game flow. Connects input, the mission, the renderer, sound and the screens. */
(function (root) {
  'use strict';
  const DS = root.DS, { UI, Save, Sound } = DS, { clamp, damp } = DS;
  const $ = (id) => document.getElementById(id);
  const canvas = $('view');

  const game = (DS.game = {
    mission: null, mode: 'menu', scoped: false, back: 'menu', hitT: 0, hitKill: false, view: null, input: null, last: 0, heartT: 0,

    init() {
      this.view = new DS.Renderer(canvas); this.input = new DS.Input(canvas); this.input.onPause = () => (this.mode === 'play' ? this.pause() : null); this.input.onTouch = (t) => UI.keys(t);
      this.view.onThunder = () => this.mode === 'play' && Sound.play('thunder'); this.quality = Math.min(root.innerWidth, root.innerHeight) < 560 ? 0.75 : 1;
      UI.init((to) => this.go(to)); UI.keys(this.input.touch);
      root.addEventListener('resize', () => { this.view.dirty = true; }); root.addEventListener('pointerdown', () => Sound.unlock(), { capture: true }); root.addEventListener('keydown', () => Sound.unlock(), { capture: true });
      document.addEventListener('visibilitychange', () => { if (document.hidden && this.mode === 'play') this.pause(); Sound.suspend(document.hidden); });
      root.addEventListener('blur', () => { if (this.mode === 'play') this.pause(); });
      document.addEventListener('keydown', (e) => { if (e.code === 'Escape' && this.mode !== 'play') { if (UI.screen === 'pause') this.go('resume'); else if (['settings', 'help'].includes(UI.screen)) this.go('close'); else if (['levels', 'brief'].includes(UI.screen)) this.go(UI.screen === 'brief' ? 'levels' : 'menu'); } });
      $('strip').addEventListener('pointerdown', (e) => { if (this.mode !== 'play' || this.scoped) return; const r = e.target.getBoundingClientRect(); this.view.look = ((e.clientX - r.left) / r.width) * this.mission.def.world; e.preventDefault(); });
      $('deploy').addEventListener('click', () => this.deploy()); $('btnPause').addEventListener('click', () => this.pause());
      setTimeout(() => { this.showMenu(); requestAnimationFrame((t) => this.frame(t)); }, 30);
    },

    /* ---- navigation ---- */
    go(to) {
      if (to === 'start') this.brief(Math.min(10, Save.data.unlocked));
      else if (to === 'menu') this.showMenu();
      else if (to === 'levels') { this.leave(); UI.levels((id) => this.brief(id)); }
      else if (to === 'settings' || to === 'help') { this.back = UI.screen; UI.show(to); }
      else if (to === 'close') { if (this.back === 'pause') UI.show('pause'); else this.showMenu(); }
      else if (to === 'resume') this.resume();
      else if (to === 'restart') this.start(this.mission.def.id);
      else if (to === 'quit') { this.leave(); UI.levels((id) => this.brief(id)); }
    },
    leave() { this.mode = 'menu'; this.input.enabled = false; UI.hud(false); Sound.rotor(0); Sound.mood(0); $('damage').removeAttribute('style'); document.body.classList.remove('scoped', 'nvg'); },
    showMenu() {
      this.leave();
      if (!this.mission || this.mission.def.id !== 0) { this.mission = new DS.Mission(DS.MENU_SCENE); this.mission.player.crouch = true; this.view.load(this.mission, this.quality); this.view.look = 745; this.view.snap = true; Sound.ambience('day', 0); }
      UI.menu();
    },
    brief(id) {
      const def = DS.LEVELS[id - 1], b = $('deploy'); this.leave(); b.disabled = true; b.textContent = 'Loading terrain'; this.pending = null;
      UI.brief(def, new DS.Mission(def).issued);
      setTimeout(() => {
        if (UI.screen !== 'brief' || $('bName').textContent !== def.name) return;
        this.prepare(id); this.pending = id; b.disabled = false; b.textContent = 'Deploy';
        // The briefing picture is the real battlefield, seen from the air.
        const c = $('bArt'), v = this.view, m = this.mission, g = c.getContext('2d'); const keep = { w: v.w, h: v.h, base: v.base, scale: v.scale, g: v.g };
        Object.assign(v, { w: c.width, h: c.height, base: 0.62, scale: 1, g }); v.look = m.def.world * 0.62; v.lift = -70; v.snap = true; v.draw(0.016, null); Object.assign(v, keep); v.look = m.player.x + 380; v.lift = 0; v.snap = true;
        b.focus({ preventScroll: true });
      }, 60);
    },
    prepare(id) { const m = new DS.Mission(DS.LEVELS[id - 1]); this.mission = m; DS.Soldier.clear(); this.view.load(m, this.quality); m.events.on((t, d) => this.event(t, d)); },
    deploy() { if (!this.pending) return; const id = this.pending; this.pending = null; this.begin(id); },
    start(id) { this.prepare(id); this.begin(id); },
    begin(id) {
      const m = this.mission, env = m.def.env; this.mode = 'play'; this.scoped = false; this.cine = null; this.shots = 0; this.hitT = 0; this.ended = false; this.did = {}; this.view.zoom = 3.2;
      this.input.clear(); this.input.enabled = true; UI.show(null); UI.hud(true); UI.objectives(m); UI.radio(m.radio, 7); Sound.ambience(env.amb, m.def.fog); Sound.mood(m.def.phases[0].alert ? 2 : 1); document.body.classList.toggle('nvg', !!m.def.nvg); document.body.classList.remove('scoped');
      if (m.player && m.def.id > 1) m.player.crouch = true;
    },
    pause() { if (this.mode !== 'play' || this.ended) return; this.mode = 'pause'; this.input.enabled = false; this.input.clear(); $('pName').textContent = `Mission ${this.mission.def.id}: ${this.mission.def.name}`; UI.show('pause'); $('touch').classList.add('hidden'); Sound.rotor(0); },
    resume() { this.mode = 'play'; this.input.clear(); this.input.enabled = true; UI.show(null); $('touch').classList.remove('hidden'); this.last = performance.now(); },

    /* ---- mission events: sound and interface ---- */
    event(type, d) {
      const m = this.mission; this.view.fx.handle(type, d);
      if (!Save.data.settings.shake) this.view.fx.shake = 0;
      const pan = d.x ? clamp((d.x - m.player.x) / 2600, 0.15, 0.85) : 0, near = d.x ? clamp(1.25 - Math.abs(d.x - this.view.cam.x) / 1500, 0.2, 1) : 1;
      switch (type) {
        case 'shot': Sound.play('shot'); if (m.player.mag > 0) Sound.play('bolt'); setTimeout(() => this.mission === m && this.view.fx.handle('casing', { x: m.player.x + m.player.face * 14, y: m.player.y - (m.player.crouch ? 44 : 55), face: m.player.face }), 380); this.shotBullet = d.bullet; break;
        case 'hit': Sound.play(d.surface === 'metal' ? 'metal' : d.surface === 'glass' ? 'glass' : 'body'); if (d.head) Sound.play('head'); this.hitT = 1; this.hitKill = !!d.kill; break;
        case 'impact': Sound.play(d.surface === 'sand' ? 'sand' : d.surface === 'metal' ? 'metal' : 'stone', near); break;
        case 'explode': Sound.play('explode'); break; case 'glass': Sound.play('glass'); break; case 'thud': Sound.play('thud'); break; case 'step': Sound.play('step'); break;
        case 'reload': Sound.play('reload'); break; case 'dry': Sound.play('dry'); break; case 'breath': Sound.play(d.on ? 'breathIn' : 'breathOut'); break; case 'pickup': Sound.play('pickup'); break;
        case 'enemyShot': Sound.play('far', d.big, pan); break; case 'whiz': Sound.play('whiz'); break; case 'hurt': Sound.play('hurt'); break;
        case 'rocket': Sound.play('rocket', pan); UI.warn('Rocket incoming, move!', 2.4); break;
        case 'suspicious': Sound.play('suspicious'); break; case 'alert': Sound.play('alert'); Sound.mood(2); break;
        case 'alarm': Sound.play('alarm'); UI.warn('Alarm raised', 2); Sound.mood(2); break; case 'reinforce': UI.radio('They have called for reinforcements. Watch the east.', 5); break;
        case 'flee': UI.warn('Target is running!', 2.4); break; case 'power': UI.radio('Power is out. Every light on the site is down.', 4); Sound.play('glass'); break;
        case 'phase': UI.objectives(m); if (d.text) UI.radio(d.text, 7); if (!m.enemies.some((e) => e.alive && e.aware >= 1)) Sound.mood(1); break;
        case 'progress': UI.objectives(m); break; case 'objective': UI.objectives(m); Sound.play('objective'); break;
        case 'won': this.ended = true; this.endAt = 1.7; Sound.mood(1); Sound.play('win'); UI.objectives(m); break;
        case 'lost': this.ended = true; this.endAt = 2; Sound.mood(1); Sound.play('lose'); UI.warn(m.player.hp <= 0 ? 'You are down' : m.reason, 3); break;
      }
    },

    /* ---- per-frame control ---- */
    setScope(on) {
      const m = this.mission, v = this.view, i = this.input; if (this.scoped === on) return; this.scoped = on; document.body.classList.toggle('scoped', on); Sound.play('scope');
      if (!on) { const mx = i.touch ? v.w / 2 : i.x, my = i.touch ? v.h / 2 : i.y; v.look = m.aim.x - (mx - v.w / 2) / v.base; const ty = m.ground(v.look) * 0.8 - Math.min(150, (v.h / v.base) * 0.2); v.lift = clamp(m.aim.y - (my - v.h / 2) / v.base - ty, -330, 90); v.free = { x: clamp(v.look, Math.min(-60 + v.halfW(), 500), Math.max(500, m.def.world + 120 - v.halfW())), y: ty + v.lift }; }
    },
    control(dt) {
      const m = this.mission, v = this.view, i = this.input, s = Save.data.settings, q = i.take(), e = q.edge, u = m.player, out = { left: i.held.left, right: i.held.right, breath: i.held.breath, reload: e.reload, crouchToggle: e.crouch, fire: e.fire };
      if (m.state !== 'play') { this.setScope(false); return {}; }
      if (s.scopeHold && !i.touch && (e.scopeUp || (e.scope && i.held.scope))) this.setScope(!!i.held.scope); else if (e.scope) this.setScope(!this.scoped);
      if (u.reloadT > 0 && this.scoped) { this.setScope(false); this.rescope = true; } else if (u.reloadT <= 0 && this.rescope) { this.rescope = false; if (s.scopeHold && !i.touch ? i.held.scope : !e.scope) this.setScope(true); }
      if (e.nvg && m.def.nvg) { v.nvg = !v.nvg; this.did.nvg = true; Sound.play('mark'); }
      if (e.zoom) v.zoom = v.zoom < 3 ? 3.6 : v.zoom < 4.4 ? 5.2 : 2.2; if (q.wheel) v.zoom = clamp(v.zoom * Math.pow(1.12, q.wheel), 2, 6);
      const w = v.w, h = v.h, edge = (p, size, band) => { const a = size * band; return p < a ? -((a - p) / a) : p > size - a ? (p - size + a) / a : 0; };
      if (this.scoped) {
        const k = (s.sens * (i.touch ? 1.5 : 1)) / (v.base * v.zoom); m.aim.x += q.dx * k; m.aim.y += q.dy * k;
        if (!i.touch && i.inside) { const f = (520 / v.zoom) * dt; m.aim.x += edge(i.x, w, 0.06) * f; m.aim.y += edge(i.y, h, 0.06) * f; }
        m.aim.x = clamp(m.aim.x, u.x + 160, m.def.world + 200); m.aim.y = clamp(m.aim.y, -620, 60);
      } else {
        if (i.touch) { v.look += (q.dx * 2.1 * s.sens) / v.base; v.lift = clamp(v.lift + (q.dy * 1.1 * s.sens) / v.base, -330, 90); }
        else if (i.inside) { const p = edge(i.x, w, 0.17); v.look += Math.sign(p) * p * p * 1900 * dt * s.sens; v.lift = clamp(v.lift + edge(i.y, h, 0.09) * 380 * dt, -330, 90); if (Math.abs(p) > 0.4) this.did.pan = true; }
        if (out.left || out.right) { v.look = damp(v.look, u.x + Math.min(380, v.halfW() * 0.55), 3, dt); v.lift = damp(v.lift, 0, 3, dt); }
        const a = v.toWorld(i.touch ? w / 2 : i.x, i.touch ? h / 2 : i.y); if (v.scope < 0.4) { m.aim.x = a.x; m.aim.y = a.y; }
      }
      out.scope = this.scoped;
      // Mark enemies the player has found with the scope.
      if (this.scoped && m.fogNow() < 0.8) for (const en of m.enemies) if (en.alive && !en.spotted) { const near = Math.hypot(en.x - m.aim.x, en.y - 36 - m.aim.y) < 66; en.seeT = near ? en.seeT + dt : 0; if (en.seeT > 0.3) { en.spotted = true; Sound.play('mark'); } }
      if (e.fire && u.boltT <= 0 && u.reloadT <= 0 && u.mag > 0) { this.did.fire = true; this.plan = m.predict(m.aimPoint()); }
      if (this.scoped) this.did.scope = true; if (out.breath && this.scoped) this.did.breath = true; if (e.crouch) this.did.crouch = true; if (e.reload) this.did.reload = true;
      return out;
    },
    /** Follow the round when it is about to settle the mission or bring down a commander. */
    maybeCine(bullet) {
      const p = this.plan, m = this.mission; this.plan = null; if (!p || !p.hit || p.t < 0.2 || !Save.data.settings.cine) return;
      const h = p.hit, kills = h.kind === 'enemy' ? h.part === 'head' || (!h.e.plated && h.e.hp <= 110 && h.part === 'torso') : h.kind === 'plate' || h.kind === 'thing' || (h.kind === 'heli' && m.heli.hp <= 2 && h.part !== 'hull') || (h.kind === 'truck' && h.part !== 'hull');
      if (!kills) return; const left = m.objectives.filter((o) => !o.done), last = left.length === 1 && left[0].t !== 'survive' && left[0].t !== 'reach' && (left[0].n || 1) - left[0].count <= 1;
      const counts = last && (left[0].t !== 'kill' || (h.kind === 'enemy' && (!left[0].tag || h.e.tag === left[0].tag))) && (left[0].t !== 'destroy' || (h.o && h.o.tag === left[0].tag)) && (left[0].t !== 'heli' || h.kind === 'heli') && (left[0].t !== 'truck' || h.kind === 'truck');
      if (counts || (h.kind === 'enemy' && h.e.type === 'officer')) this.cine = { bullet, x: bullet.x, y: bullet.y, z: 2.6, t: 0, after: 0, due: p.t };
    },
    coach() {
      const m = this.mission, d = this.did, t = this.input.touch, u = m.player; if (m.state !== 'play') return UI.coach('');
      if (m.def.id === 1 && m.phase === 0) {
        const seesPlate = m.plates.some((p) => !p.hit && p.x > this.view.view.x0 && p.x < this.view.view.x1);
        if (!seesPlate && !this.scoped) return UI.coach(t ? 'Drag across the screen to look downrange' : 'Push the mouse to the right edge to look downrange');
        if (!d.scope || (!this.scoped && u.reloadT <= 0)) return UI.coach(t ? 'Put the crosshair on a plate, then tap the scope button' : 'Put the crosshair on a plate, then right click or press Space to scope in');
        if (!d.breath) return UI.coach(t ? 'Hold Steady to hold your breath' : 'Hold Shift to hold your breath and steady the reticle');
        if (!d.fire) return UI.coach(t ? 'Put the orange ring on the plate and tap Fire' : 'Put the orange ring on the plate and click to fire');
      }
      if (m.def.id === 2 && m.time < 14 && !m.player.crouch) return UI.coach(t ? 'Tap Kneel to take cover behind the sandbags' : 'Press C to kneel behind the sandbags');
      if (m.def.id === 2 && m.time < 9) return UI.coach('You are kneeling. Leave the scope to hide completely');
      if (m.def.nvg && this.scoped && !d.nvg) return UI.coach(t ? 'Tap NV for night vision' : 'Press N for night vision');
      UI.coach('');
    },

    frame(now) {
      requestAnimationFrame((t) => this.frame(t));
      const raw = now - this.last; this.last = now; const dt = clamp(raw / 1000, 0.001, 0.05), m = this.mission; if (!m) return;
      if (['levels', 'settings', 'help', 'brief', 'load'].includes(UI.screen) ) return;
      this.step(dt); if (this.mode === 'play' && raw < 200) this.view.adapt(raw);
    },
    step(dt) {
      const m = this.mission, v = this.view; let opts = null;
      if (this.mode === 'play') {
        let slow = 1, inp;
        if (this.cine) {
          const c = this.cine, b = c.bullet; c.t += dt; slow = 0.2; if (b.dead) { c.after += dt; slow = 0.3; if (c.after > 1.05) this.cine = null; } else if (b.age > c.due + 0.08) this.cine = null; // the target moved and the round went past
          
          c.x = damp(c.x, b.x + (b.dead ? 0 : 30), 26, dt); c.y = damp(c.y, b.y - (b.dead ? 8 : 0), 26, dt); c.z = b.dead ? 2.9 : 2.5; v.cine = this.cine; this.input.take(); inp = { scope: this.scoped };
        } else { v.cine = null; inp = this.control(dt); }
        const gdt = dt * slow, n = Math.ceil(gdt / 0.0175); this.shotBullet = null;
        for (let i = 0; i < n; i++) { m.update(gdt / n, inp); inp = Object.assign({}, inp, { fire: false, reload: false, crouchToggle: false }); }
        if (this.shotBullet) this.maybeCine(this.shotBullet); this.plan = null;
        this.hitT = Math.max(0, this.hitT - dt * 2.4);
        const training = Save.data.settings.holdover, showDot = this.scoped && (training === 'always' || (training === 'training' && m.def.id <= 2)), a = m.aimPoint(), p = this.scoped || this.mode === 'play' ? m.predict(a) : null;
        opts = { reticle: true, holdover: showDot ? p.y : null, range: Math.round(Math.abs(a.x - m.player.x) * 0.2), hitT: this.hitT, hitKill: this.hitKill, onTarget: !!(p.hit && p.hit.kind === 'enemy' && Math.abs(p.hit.x - a.x) < 45) };
        v.draw(gdt, opts); UI.update(m, dt, v.view); this.coach();
        Sound.gust(m.fogNow()); if (m.heli) Sound.rotor(m.heli.landed ? 0 : clamp(1.3 - Math.abs(m.heli.x - 1200) / 3200, 0.15, 0.9));
        if (m.player.hp > 0 && m.player.hp < 35) { this.heartT -= dt; if (this.heartT <= 0) { this.heartT = 0.95; Sound.play('heart'); } }
        if (this.ended && !this.cine) { this.endAt -= dt; if (this.endAt <= 0) this.finish(); }
      } else if (this.mode === 'menu') {
        m.time += dt; m.player.x = 866; m.player.y = m.floor(866); m.player.stance = 1; m.player.duck = 0; m.aim.x = 1900 + Math.sin(m.time * 0.21) * 320; m.aim.y = -120; v.look = 745 + Math.sin(m.time * 0.08) * 40; v.lift = 40; v.scope = 0; m.scoped = false; v.draw(dt, null);
      }
    },
    finish() {
      const m = this.mission; this.mode = 'done'; this.input.enabled = false; UI.hud(false); UI.coach(''); Sound.rotor(0); Sound.mood(0); document.body.classList.remove('scoped'); $('damage').removeAttribute('style');
      const best = Save.record(m), id = m.def.id;
      UI.result(m, best, { next: () => { if (id === 10) UI.finale(); else this.brief(id + 1); }, again: () => this.start(id), list: () => this.go('levels') });
    }
  });
  game.init();
})(window);
