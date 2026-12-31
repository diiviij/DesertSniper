/* ui.js: menus, briefing, HUD and result screens. Holds no game rules. */
(function (root) {
  'use strict';
  const DS = root.DS, Art = DS.Art, Save = DS.Save, Sound = DS.Sound;
  const $ = (id) => document.getElementById(id);
  const el = (tag, text, cls) => { const e = document.createElement(tag); if (text !== undefined) e.textContent = text; if (cls) e.className = cls; return e; };
  const num = (n) => Math.round(n).toLocaleString('en-US');
  const clock = (s) => Math.floor(s / 60) + ':' + String(Math.floor(s % 60)).padStart(2, '0');
  const STAR = 'M12 1.8l3.1 6.5 7.1 1-5.2 5 1.3 7.1L12 18l-6.3 3.4L7 14.3l-5.2-5 7.1-1z';
  const star = (on) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), p = document.createElementNS('http://www.w3.org/2000/svg', 'path'); s.setAttribute('viewBox', '0 0 24 24'); if (on) s.classList.add('on'); p.setAttribute('d', STAR); s.append(p); return s; };
  const pairs = (dl, rows) => { dl.replaceChildren(...rows.map(([a, b]) => { const d = el('div'); d.append(el('dt', a), el('dd', b)); return d; })); };
  const flat = (dl, rows) => { dl.replaceChildren(...rows.flatMap(([a, b]) => [el('dt', a), el('dd', b)])); };

  const UI = (DS.UI = {
    screen: 'load', go: null, thumbs: {},
    init(go) {
      this.go = go;
      document.addEventListener('click', (e) => { const b = e.target.closest('button'); if (!b) return; Sound.unlock(); if (b.closest('#touch')) return; Sound.play('ui'); b.blur(); if (b.dataset.go) go(b.dataset.go); });
      document.addEventListener('pointerover', (e) => { if (e.pointerType === 'mouse' && e.target.closest && e.target.closest('#screens button')) Sound.play('hover'); });
      this.settings();
    },
    show(name) { this.screen = name; for (const s of document.querySelectorAll('.screen')) s.classList.toggle('hidden', s.id !== name); document.body.classList.toggle('playing', !name); if (name) $(name).scrollTop = 0; const p = name && $(name).querySelector('.primary, .back'); if (p && root.matchMedia('(hover:hover)').matches) p.focus({ preventScroll: true }); },

    menu() {
      const d = Save.data, n = Math.min(10, d.unlocked), def = DS.LEVELS[n - 1], c = d.career;
      $('startSub').textContent = `Mission ${n}: ${def.name}`;
      const r = Save.rank();
      pairs($('career'), [['Rank', r.name], ['Stars', `${Save.stars()} of 30`], ['Career score', num(Save.total())], ['Accuracy', c.shots ? Math.round(c.hits / c.shots * 100) + '%' : 'No shots yet'], ['Longest hit', c.longest ? c.longest + ' m' : 'None yet']]);
      this.show('menu');
    },

    levels(pick) {
      const d = Save.data;
      $('levelsSum').textContent = `${Save.stars()} of 30 stars. Each mission is twice as dangerous as the last.`;
      $('grid').replaceChildren(...DS.LEVELS.map((def) => {
        const got = d.levels[def.id], open = def.id <= d.unlocked, b = el('button', undefined, 'card' + (def.id === d.unlocked && !got ? ' next' : ''));
        b.disabled = !open; b.setAttribute('aria-label', `Mission ${def.id}, ${def.name}${open ? '' : ', locked'}`);
        const pic = el('span', undefined, 'pic'); pic.style.background = `linear-gradient(${def.env.sky.join(',')} 62%,${def.env.lit} 62%,${def.env.shade})`; if (this.thumbs[def.id]) pic.style.backgroundImage = this.thumbs[def.id]; pic.dataset.id = def.id; pic.append(el('span', String(def.id), 'num'));
        const info = el('span', undefined, 'info'), a = el('small'), z = el('small'), st = el('span', undefined, 'stars'); for (let i = 0; i < 3; i++) st.append(star(got && got.stars > i));
        a.append(el('span', def.place), el('span', `Threat ${def.diff.threat}×`)); z.append(st, el('span', !open ? 'Locked' : got ? 'Best ' + num(got.score) : 'Not cleared'));
        info.append(el('b', def.name), a, z); b.append(pic, info); b.addEventListener('click', () => pick(def.id)); return b;
      }));
      this.show('levels'); this.paintThumbs();
    },
    paintThumbs() {
      const next = DS.LEVELS.find((l) => !this.thumbs[l.id]); if (!next || this.painting) return; this.painting = true;
      setTimeout(() => { this.painting = false; this.thumbs[next.id] = `url(${Art.backdrop(next.env, next.env.side > 0 ? 31 : 32, 420, 260).c.toDataURL('image/jpeg', 0.85)})`; const p = document.querySelector(`.pic[data-id="${next.id}"]`); if (p) p.style.background = `${this.thumbs[next.id]} center/cover`; if (this.screen === 'levels') this.paintThumbs(); }, 20);
    },

    brief(def, rounds, field) {
      $('bName').textContent = def.name; $('bPlace').textContent = `Mission ${def.id}, ${def.place}`; $('bText').textContent = def.brief; $('bNote').textContent = def.note;
      $('bObjs').replaceChildren(...def.phases.flatMap((p) => p.objs).map((o) => el('li', o.text + (o.n > 1 ? ` (${o.n})` : '') + (o.sec ? ` for ${o.sec} seconds` : ''))));
      const s = def.stars; $('bStars').replaceChildren(...['Complete the mission', `Finish with ${s.acc}% accuracy`, s.elite.text].map((t) => el('li', t)));
      const w = Math.hypot(def.wind.x, def.wind.y);
      pairs($('bStats'), [['Rounds', String(rounds)], ['Wind', w < 0.5 ? 'Calm' : (def.wind.gust > 0.7 ? 'Violent' : w > 2.5 ? 'Strong' : 'Light')], ['Visibility', def.env.night ? 'Night' : def.fog > 0.45 ? 'Very poor' : def.fog > 0.2 ? 'Poor' : 'Clear'], ['Threat', def.diff.threat + '×']]);
      const c = $('bArt'), g = c.getContext('2d'); g.fillStyle = def.env.shade; g.fillRect(0, 0, c.width, c.height);
      if (field) field(g, c.width, c.height);
      this.show('brief');
    },

    /* ---- HUD ---------------------------------------------------------------------------- */
    hud(on) { $('hud').classList.toggle('hidden', !on); $('touch').classList.toggle('hidden', !on); if (on) { this.last = {}; $('rounds').replaceChildren(...Array.from({ length: DS.PHYS.MAG }, () => el('i'))); this.radioT = 0; this.warnT = 0; } },
    set(key, value, fn) { if (this.last[key] !== value) { this.last[key] = value; fn(value); } },
    objectives(m) {
      $('objectives').replaceChildren(...m.objectives.map((o) => { const li = el('li', undefined, o.done ? 'done' : ''); li.append(el('span', o.text)); if (o.n > 1) li.append(el('b', `${Math.floor(o.count)}/${o.n}`)); return li; }));
    },
    radio(text, secs) { if (!text) return; $('radio').lastElementChild.textContent = text; $('radio').classList.remove('hidden'); this.radioT = secs || 6; Sound.play('radio'); },
    warn(text, secs) { $('warn').textContent = text; $('warn').classList.remove('hidden'); this.warnT = secs || 1.8; },
    coach(text) { this.set('coach', text || '', (t) => { $('coach').textContent = t; $('coach').classList.toggle('hidden', !t); }); },
    update(m, dt, view) {
      const u = m.player, s = m.stats;
      if (this.radioT > 0 && (this.radioT -= dt) <= 0) $('radio').classList.add('hidden');
      if (this.warnT > 0 && (this.warnT -= dt) <= 0) $('warn').classList.add('hidden');
      this.shown = this.shown === undefined || s.score < this.shown ? s.score : DS.damp(this.shown, s.score, 9, dt);
      this.set('score', num(s.score - this.shown < 3 ? s.score : this.shown), (v) => { $('score').textContent = v; });
      this.set('acc', s.shots ? m.accuracy() : -1, (v) => { $('accuracy').textContent = v < 0 ? 'No shots fired' : `Accuracy ${v}%`; });
      this.set('hp', Math.ceil(u.hp), (v) => { $('hpText').textContent = v; $('hpBar').style.width = v + '%'; document.querySelector('.bl').classList.toggle('low', v <= 35); });
      this.set('mag', u.mag, (v) => { $('mag').textContent = v; [...$('rounds').children].forEach((r, i) => r.classList.toggle('out', i >= v)); });
      this.set('res', u.reserve, (v) => { $('reserve').textContent = v; });
      const left = u.mag + u.reserve;
      this.set('note', u.reloadT > 0 ? 'Reloading' : left === 0 ? 'Out of ammunition' : u.mag === 0 ? 'Reload' : left <= 4 ? 'Low ammunition' : '', (v) => { $('ammoNote').textContent = v; });
      const pose = !u.crouch ? 0 : u.duck > 0.5 ? 2 : 1;
      this.set('pose', pose, (v) => { $('stanceText').textContent = ['Standing', 'Kneeling, exposed', 'Kneeling, hidden'][v]; $('stance').firstElementChild.setAttribute('d', ['M24 6v1M24 14v16M24 30l-6 14M24 30l6 14M24 18l14 2', 'M20 12v1M20 20v12M20 32h12v12M20 32l-4 12H6M20 24l18 0', 'M30 24v1M24 28l-10 6M14 34h12v10M14 34l-2 10H4M24 30l16 0'][v]); });
      const live = m.enemies.filter((e) => e.alive), top = live.reduce((a, e) => Math.max(a, e.aware), 0);
      this.set('status', !live.length ? 'none' : m.alarm ? 'alarm' : top >= 1 ? 'alert' : top > 0.4 ? 'sus' : 'ok', (v) => { const e = $('status'); e.className = v === 'sus' ? 'sus' : v === 'alarm' || v === 'alert' ? 'alert' : ''; e.classList.toggle('hidden', v === 'none'); e.lastElementChild.textContent = { ok: 'Undetected', sus: 'Someone is suspicious', alert: 'Spotted', alarm: 'Alarm raised' }[v] || ''; });
      const sv = m.objectives.find((o) => o.t === 'survive' && !o.done);
      this.set('timer', sv ? clock(Math.ceil(sv.sec - sv.count)) : '', (v) => { $('timer').textContent = v; $('timer').classList.toggle('hidden', !v); });
      $('damage').style.setProperty('--hit', Math.max(0, 1 - u.hurtT * 1.8).toFixed(2)); $('damage').style.setProperty('--low', u.hp < 40 ? (0.75 * (1 - u.hp / 40) + 0.15).toFixed(2) : 0);
      this.strip(m, view);
    },
    strip(m, view) {
      const c = $('strip'), g = c.getContext('2d'), W = c.width, H = c.height, x = (v) => 10 + (v / m.def.world) * (W - 20), y = (v) => H - 14 + v * 0.14;
      g.clearRect(0, 0, W, H); g.fillStyle = 'rgba(23,15,10,.6)'; g.fillRect(0, 0, W, H);
      g.fillStyle = 'rgba(207,178,135,.4)'; g.beginPath(); g.moveTo(0, H); for (let i = 0; i <= 60; i++) { const v = (i / 60) * m.def.world; g.lineTo(x(v), y(m.ground(v))); } g.lineTo(W, H); g.fill();
      const a = x(Math.max(0, view.x0)), b = x(Math.min(m.def.world, view.x1)); g.strokeStyle = 'rgba(242,230,203,.85)'; g.lineWidth = 2.5; g.strokeRect(a, 2, Math.max(8, b - a), H - 4);
      const dot = (v, yy, col, r) => { g.fillStyle = col; g.beginPath(); g.arc(x(v), y(yy) - 8, r, 0, 7); g.fill(); };
      const dia = (v, yy, col) => { g.fillStyle = col; g.save(); g.translate(x(v), y(yy) - 9); g.rotate(Math.PI / 4); g.fillRect(-5, -5, 10, 10); g.restore(); };
      for (const o of m.things) if (o.alive && o.tag) dia(o.x, o.y, '#ffb44a'); for (const p of m.plates) if (!p.hit) dia(p.x, p.y + 60, '#ffb44a');
      for (const k of m.pickups) if (!k.taken) dot(k.x, k.y, '#a9bd6a', 4.5); for (const o of m.objectives) if (o.t === 'reach' && !o.done) dia(o.x, m.floor(o.x), '#a9bd6a');
      for (const e of m.enemies) if (e.alive && (e.spotted || e.aware >= 1)) dot(e.x, e.y, e.aware >= 1 ? '#ff4b2b' : '#ff9a72', 6);
      for (const t of m.trucks) if (t.alive && !t.escaped && t.x < m.def.world) dot(t.x, t.y, '#ff4b2b', 8); if (m.heli && m.heli.alive && m.heli.x < m.def.world) dot(m.heli.x, m.heli.y, '#ff4b2b', 9);
      g.fillStyle = '#f2e6cb'; const px = x(m.player.x), py = y(m.player.y); g.beginPath(); g.moveTo(px, py - 2); g.lineTo(px - 7, py - 17); g.lineTo(px + 7, py - 17); g.fill();
    },

    /* ---- results -------------------------------------------------------------------------- */
    result(m, best, act) {
      const won = m.state === 'won', def = m.def, s = m.stats, r = m.result, nav = $('rNav');
      $('rTitle').textContent = won ? 'Mission complete' : 'Mission failed'; $('rSub').textContent = won ? `${def.name}, ${def.place}` : m.reason;
      const e = def.stars, crit = [['Mission complete', won], [`${e.acc}% accuracy`, won && r.accStar], [e.elite.text.replace(/^Finish with /, ''), won && r.elite]];
      $('rStars').classList.toggle('hidden', !won); $('rStars').replaceChildren(...crit.map(([t, on], i) => { const d = el('div', undefined, on ? 'on' : ''), v = star(on); v.style.animationDelay = 0.25 + i * 0.3 + 's'; d.append(v, el('span', t)); if (on) setTimeout(() => this.screen === 'result' && Sound.play('star', i), 250 + i * 300); return d; }));
      flat($('rRows'), won ? r.rows.map(([a, b]) => [a, num(b)]) : [['Score so far', num(s.score)], ['Rounds left', String(m.player.mag + m.player.reserve)]]); $('rRows').classList.toggle('hidden', false);
      flat($('rStats'), [['Accuracy', m.accuracy() + '%'], ['Eliminated', String(s.kills)], ['Headshots', String(s.heads)], ['Best streak', String(s.bestStreak)], ['Longest hit', Math.round(s.longest) + ' m'], ['Time', clock(m.time)]]);
      $('rTotal').classList.toggle('hidden', !won); if (won) $('rTotal').replaceChildren(el('span', best ? 'Total, new best' : 'Total'), el('b', num(r.total)));
      const btn = (t, fn, p) => { const b = el('button', t, p ? 'primary' : ''); b.addEventListener('click', fn); return b; };
      nav.replaceChildren(...(won ? [btn(def.id < 10 ? 'Next mission' : 'Finish campaign', act.next, true), btn('Play again', act.again), btn('Mission select', act.list)] : [btn('Try again', act.again, true), btn('Mission select', act.list)]));
      this.show('result');
    },
    finale() { const c = Save.data.career, r = Save.rank(); $('fRank').textContent = `Final rank: ${r.name}.` + (Save.stars() < 30 ? ` You hold ${Save.stars()} of 30 stars.` : ' All 30 stars earned.'); pairs($('fStats'), [['Career score', num(Save.total())], ['Stars', `${Save.stars()}/30`], ['Accuracy', (c.shots ? Math.round(c.hits / c.shots * 100) : 0) + '%'], ['Eliminated', num(c.kills)], ['Headshots', num(c.heads)], ['Longest hit', c.longest + ' m']]); this.show('finale'); },

    keys(touch) {
      flat($('keys'), touch ? [['Drag', 'Look around, or move the reticle when scoped'], ['Scope', 'Raise or lower the scope'], ['Fire', 'Shoot'], ['Steady', 'Hold your breath while scoped'], ['Arrows', 'Move along the ridge'], ['Kneel', 'Kneel or stand'], ['Zoom', 'Change magnification'], ['NV', 'Night vision, on night missions'], ['Map', 'Tap the strip at the top to look there']]
        : [['Mouse', 'Aim. Push to the screen edge to look farther'], ['Left click', 'Fire'], ['Right click or Space', 'Scope'], ['Shift', 'Hold your breath while scoped'], ['Mouse wheel', 'Zoom'], ['A and D', 'Move along the ridge'], ['C or S', 'Kneel or stand'], ['R', 'Reload'], ['N', 'Night vision, on night missions'], ['Esc or P', 'Pause'], ['Map', 'Click the strip at the top to look there']]);
    },
    settings() {
      const s = Save.data.settings, bind = (id, read, write) => { const i = $(id); read(i); const o = i.parentElement.querySelector('output'), show = () => { if (o) o.textContent = i.value + (id === 'sSens' ? '%' : ''); }; show(); i.addEventListener('input', () => { write(i); show(); Object.assign(Sound.volumes, { sfx: s.sfx, music: s.music, mute: s.mute }); Sound.unlock(); Sound.apply(); Save.write(); }); };
      $('form').addEventListener('submit', (e) => e.preventDefault());
      bind('sSfx', (i) => { i.value = Math.round(s.sfx * 100); }, (i) => { s.sfx = i.value / 100; }); $('sSfx').addEventListener('change', () => Sound.play('bolt'));
      bind('sMusic', (i) => { i.value = Math.round(s.music * 100); }, (i) => { s.music = i.value / 100; });
      bind('sMute', (i) => { i.checked = s.mute; }, (i) => { s.mute = i.checked; }); bind('sSens', (i) => { i.value = Math.round(s.sens * 100); }, (i) => { s.sens = i.value / 100; });
      bind('sHold', (i) => { i.value = s.scopeHold ? 'hold' : 'toggle'; }, (i) => { s.scopeHold = i.value === 'hold'; }); bind('sHoldover', (i) => { i.value = s.holdover; }, (i) => { s.holdover = i.value; });
      bind('sCine', (i) => { i.checked = s.cine; }, (i) => { s.cine = i.checked; }); bind('sShake', (i) => { i.checked = s.shake; }, (i) => { s.shake = i.checked; });
      Object.assign(Sound.volumes, { sfx: s.sfx, music: s.music, mute: s.mute });
      const b = $('reset'), n = $('resetNote'); let armed = 0;
      b.addEventListener('click', () => { if (!armed) { armed = 1; b.textContent = 'Yes, erase it'; b.classList.add('sure'); n.textContent = 'This erases every star, score and unlocked mission.'; setTimeout(() => { armed = 0; b.textContent = 'Reset progress'; b.classList.remove('sure'); if (n.textContent.startsWith('This')) n.textContent = ''; }, 5000); } else { Save.reset(); armed = 0; b.textContent = 'Reset progress'; b.classList.remove('sure'); n.textContent = 'Progress erased.'; } });
    }
  });
})(window);
