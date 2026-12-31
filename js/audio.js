/* audio.js: every sound is synthesised with Web Audio, so there is nothing to download.
 * Buses: effects, ambience and music, each with its own volume. */
(function (root) {
  'use strict';
  const DS = root.DS;
  const { clamp } = DS;
  let ac = null, master, fxBus, ambBus, musBus, echo, noiseBuf, brownBuf;
  const vol = { sfx: 0.8, music: 0.55, mute: false };
  const Sound = (DS.Sound = { volumes: vol });

  function buffer(seconds, brown) {
    const n = Math.floor(ac.sampleRate * seconds), b = ac.createBuffer(1, n, ac.sampleRate), d = b.getChannelData(0); let last = 0;
    for (let i = 0; i < n; i++) { const w = Math.random() * 2 - 1; if (brown) { last = (last + 0.02 * w) / 1.02; d[i] = last * 3.4; } else d[i] = w; }
    return b;
  }
  function canyon() {
    // Outdoor tail: a few discrete slapbacks inside a long, dark decay.
    const n = ac.sampleRate * 3, b = ac.createBuffer(2, n, ac.sampleRate);
    for (let c = 0; c < 2; c++) { const d = b.getChannelData(c); let lp = 0; for (let i = 0; i < n; i++) { const t = i / ac.sampleRate; let e = Math.exp(-t * 2.3) * 0.35; for (const [at, g] of [[0.17, 0.8], [0.39, 0.6], [0.71, 0.42], [1.2, 0.25]]) if (t > at) e += Math.exp(-(t - at) * 9) * g; lp += ((Math.random() * 2 - 1) - lp) * (0.4 * Math.exp(-t) + 0.05); d[i] = lp * e; } }
    return b;
  }
  /** Browsers only allow audio after a click or key press, so this is called from the first one. */
  Sound.unlock = function () {
    if (!ac) {
      const AC = root.AudioContext || root.webkitAudioContext; if (!AC) return;
      try { ac = new AC(); } catch (e) { return; }
      const comp = ac.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 5; comp.release.value = 0.2;
      master = ac.createGain(); master.connect(comp); comp.connect(ac.destination);
      fxBus = ac.createGain(); ambBus = ac.createGain(); musBus = ac.createGain(); for (const b of [fxBus, ambBus, musBus]) b.connect(master);
      noiseBuf = buffer(2); brownBuf = buffer(6, true);
      echo = ac.createConvolver(); echo.buffer = canyon(); const wet = ac.createGain(); wet.gain.value = 0.9; echo.connect(wet); wet.connect(fxBus);
      Sound.apply(); if (wantAmb) Sound.ambience(...wantAmb); Music.start();
    }
    if (ac.state === 'suspended') ac.resume().catch(() => {});
  };
  Sound.apply = function () { if (!ac) return; const t = ac.currentTime; master.gain.setTargetAtTime(vol.mute ? 0 : 1, t, 0.03); fxBus.gain.setTargetAtTime(vol.sfx, t, 0.03); ambBus.gain.setTargetAtTime(vol.sfx * 0.85, t, 0.03); musBus.gain.setTargetAtTime(vol.music * 0.62, t, 0.05); };
  Sound.suspend = (on) => { if (ac) (on ? ac.suspend() : ac.resume()).catch(() => {}); };

  /* ---- building blocks ---- */
  function env(g, t, a, peak, d) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(0.0001, t + a + d); }
  function noise(o) {
    const t = ac.currentTime + (o.at || 0), s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain();
    s.buffer = o.brown ? brownBuf : noiseBuf; s.playbackRate.value = o.rate || 1; f.type = o.type || 'lowpass'; f.Q.value = o.q || 0.7; f.frequency.setValueAtTime(o.f, t); if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t + o.d);
    env(g, t, o.a || 0.002, o.v, o.d); s.connect(f); f.connect(g); out(g, o); s.start(t, Math.random() * 1.2); s.stop(t + (o.a || 0) + o.d + 0.05);
  }
  function tone(o) {
    const t = ac.currentTime + (o.at || 0), s = ac.createOscillator(), g = ac.createGain();
    s.type = o.type || 'sine'; s.frequency.setValueAtTime(o.f, t); if (o.f2) s.frequency.exponentialRampToValueAtTime(o.f2, t + (o.sweep || o.d)); env(g, t, o.a || 0.002, o.v, o.d); s.connect(g); out(g, o); s.start(t); s.stop(t + (o.a || 0) + o.d + 0.05);
  }
  function out(g, o) { let n = g; if (o.pan && ac.createStereoPanner) { const p = ac.createStereoPanner(); p.pan.value = clamp(o.pan, -1, 1); g.connect(p); n = p; } n.connect(o.bus || fxBus); if (o.echo) { const e = ac.createGain(); e.gain.value = o.echo; n.connect(e); e.connect(echo); } }
  const click = (at, f, v, d) => noise({ at, type: 'bandpass', f, q: 5, v, d: d || 0.03 });

  /* ---- effects ---- */
  const FX = {
    shot() { noise({ f: 9000, f2: 500, v: 1.0, d: 0.16, echo: 0.75 }); noise({ type: 'highpass', f: 2600, v: 0.5, d: 0.045 }); noise({ f: 900, f2: 90, v: 0.9, d: 0.42, brown: false, echo: 0.4 }); tone({ f: 150, f2: 36, v: 0.95, d: 0.3 }); },
    bolt() { click(0.24, 2200, 0.4); click(0.31, 3400, 0.3, 0.05); noise({ at: 0.33, type: 'bandpass', f: 1500, f2: 2600, q: 2, v: 0.14, d: 0.12 }); tone({ at: 0.46, type: 'triangle', f: 3900, f2: 3300, v: 0.05, d: 0.18 }); noise({ at: 0.6, type: 'bandpass', f: 2400, f2: 1300, q: 2, v: 0.15, d: 0.12 }); click(0.74, 1700, 0.5, 0.05); click(0.8, 2900, 0.3); },
    reload() { click(0.12, 1500, 0.45, 0.05); noise({ at: 0.2, type: 'bandpass', f: 1200, f2: 700, q: 1.4, v: 0.2, d: 0.18 }); noise({ at: 0.75, type: 'bandpass', f: 600, q: 0.8, v: 0.13, d: 0.25 }); noise({ at: 1.35, type: 'bandpass', f: 900, f2: 1600, q: 1.4, v: 0.22, d: 0.14 }); click(1.52, 1300, 0.65, 0.06); tone({ at: 1.52, f: 190, f2: 90, v: 0.25, d: 0.07 }); click(1.92, 2300, 0.4); click(2.12, 1800, 0.5, 0.05); },
    dry() { click(0, 2700, 0.45, 0.025); },
    metal() { for (const [f, v] of [[1870, 0.26], [2790, 0.2], [4130, 0.13], [5570, 0.08]]) tone({ f: f * (0.96 + Math.random() * 0.08), v, d: 0.85, type: 'sine', echo: 0.4 }); noise({ type: 'highpass', f: 3000, v: 0.4, d: 0.04 }); },
    body() { noise({ f: 700, f2: 160, v: 0.75, d: 0.12 }); tone({ f: 160, f2: 55, v: 0.6, d: 0.12 }); noise({ type: 'bandpass', f: 1800, v: 0.16, d: 0.06 }); },
    head() { tone({ f: 1320, v: 0.17, d: 0.2 }); tone({ at: 0.06, f: 1980, v: 0.15, d: 0.3 }); },
    mark() { tone({ f: 900, v: 0.1, d: 0.06, type: 'triangle' }); },
    sand(d) { noise({ f: 1700, f2: 300, v: d * 0.42, d: 0.19 }); },
    stone(d) { noise({ type: 'bandpass', f: 2300, f2: 900, v: d * 0.55, d: 0.13, echo: 0.2 }); if (Math.random() < 0.6) tone({ at: 0.02, f: 2500 + Math.random() * 1400, f2: 700, v: 0.09 * d, d: 0.42, type: 'triangle', echo: 0.4 }); },
    glass() { for (let i = 0; i < 9; i++) tone({ at: Math.random() * 0.22, f: 2600 + Math.random() * 4600, v: 0.09, d: 0.12 + Math.random() * 0.2, type: 'triangle' }); noise({ type: 'highpass', f: 4200, v: 0.35, d: 0.22 }); },
    explode() { noise({ f: 2600, f2: 60, v: 1.2, d: 1.3, echo: 0.7 }); noise({ f: 220, f2: 40, v: 1.3, d: 1.9, brown: true }); tone({ f: 92, f2: 24, v: 1.1, d: 0.95 }); for (let i = 0; i < 8; i++) click(0.35 + Math.random() * 1.2, 800 + Math.random() * 2500, 0.13, 0.06); },
    far(big, pan) { noise({ f: big ? 2600 : 1700, f2: 260, v: big ? 0.55 : 0.32, d: big ? 0.26 : 0.13, echo: big ? 0.6 : 0.35, pan }); tone({ f: 130, f2: 50, v: 0.24, d: 0.12, pan }); },
    whiz() { noise({ type: 'bandpass', f: 4200, f2: 900, q: 4, v: 0.5, d: 0.13, pan: Math.random() - 0.5 }); },
    hurt() { noise({ f: 420, f2: 90, v: 0.9, d: 0.2 }); tone({ f: 110, f2: 45, v: 0.8, d: 0.24 }); tone({ f: 3100, v: 0.045, d: 1.1 }); },
    alert() { tone({ f: 620, v: 0.16, d: 0.09, type: 'square', echo: 0.3 }); tone({ at: 0.1, f: 830, v: 0.18, d: 0.2, type: 'square', echo: 0.3 }); noise({ type: 'bandpass', f: 1500, q: 2, v: 0.13, d: 0.3 }); },
    suspicious() { tone({ f: 392, v: 0.13, d: 0.18, type: 'triangle' }); tone({ at: 0.12, f: 415, v: 0.13, d: 0.3, type: 'triangle' }); },
    alarm() { for (let i = 0; i < 3; i++) { tone({ at: i * 0.95, f: 340, f2: 720, a: 0.12, v: 0.13, d: 0.48, type: 'sawtooth', echo: 0.5 }); tone({ at: i * 0.95 + 0.48, f: 720, f2: 340, a: 0.04, v: 0.13, d: 0.42, type: 'sawtooth', echo: 0.5 }); } },
    radio() { noise({ type: 'bandpass', f: 1900, q: 1.5, v: 0.16, d: 0.09 }); click(0.1, 1100, 0.2); for (let i = 0; i < 2; i++) tone({ at: 0.13 + i * 0.07, f: 1250, v: 0.05, d: 0.045, type: 'square' }); },
    objective() { [523, 659, 784].forEach((f, i) => tone({ at: i * 0.09, f, v: 0.15, d: 0.36, type: 'triangle', echo: 0.25 })); },
    breathIn() { noise({ type: 'bandpass', f: 700, f2: 1500, q: 1.2, a: 0.22, v: 0.09, d: 0.2 }); },
    breathOut() { noise({ type: 'bandpass', f: 1300, f2: 500, q: 1.1, a: 0.08, v: 0.1, d: 0.42 }); },
    step() { noise({ f: 900 + Math.random() * 300, f2: 240, v: 0.12, d: 0.09 }); },
    scope() { noise({ type: 'bandpass', f: 1800, f2: 3000, q: 1.6, v: 0.09, d: 0.08 }); click(0.05, 3300, 0.12); },
    ui() { click(0, 1600, 0.3, 0.03); tone({ f: 240, v: 0.12, d: 0.05, type: 'triangle' }); },
    hover() { click(0, 2600, 0.08, 0.015); },
    pickup() { click(0, 1200, 0.3, 0.05); tone({ at: 0.04, f: 660, v: 0.12, d: 0.12, type: 'triangle' }); tone({ at: 0.13, f: 990, v: 0.12, d: 0.2, type: 'triangle' }); },
    rocket(pan) { noise({ f: 3000, f2: 500, a: 0.03, v: 0.6, d: 1.3, pan, echo: 0.3 }); noise({ type: 'bandpass', f: 800, f2: 2400, q: 1, a: 0.3, v: 0.3, d: 1.6 }); },
    heart() { tone({ f: 62, f2: 40, v: 0.75, d: 0.13 }); tone({ at: 0.19, f: 56, f2: 36, v: 0.55, d: 0.16 }); },
    thunder() { noise({ at: 0.25, f: 420, f2: 45, v: 1.3, a: 0.05, d: 2.8, brown: true, echo: 0.6 }); noise({ at: 0.2, f: 2400, f2: 180, v: 0.35, d: 0.6, echo: 0.5 }); },
    thud() { tone({ f: 100, f2: 40, v: 0.5, d: 0.13 }); noise({ f: 700, f2: 150, v: 0.32, d: 0.18 }); },
    star(i) { const f = [523, 659, 880][i] || 523; tone({ f, v: 0.24, d: 0.6, type: 'triangle', echo: 0.4 }); tone({ f: f * 2, v: 0.09, d: 0.5, echo: 0.4 }); noise({ type: 'highpass', f: 5000, v: 0.07, d: 0.2 }); },
    win() { [[293.7, 0], [440, 0.16], [587.3, 0.32], [740, 0.48]].forEach(([f, at]) => { tone({ at, f, v: 0.15, d: 1.3, a: 0.03, type: 'sawtooth', bus: musBus, echo: 0.3 }); tone({ at, f: f / 2, v: 0.17, d: 1.4, a: 0.03, type: 'triangle', bus: musBus }); }); },
    lose() { [[220, 0], [207.6, 0.4], [146.8, 0.85]].forEach(([f, at]) => { tone({ at, f, v: 0.17, d: 1.5, a: 0.05, type: 'sawtooth', bus: musBus, echo: 0.4 }); tone({ at, f: f / 2, v: 0.2, d: 1.8, a: 0.05, bus: musBus }); }); }
  };
  Sound.play = function (name, ...args) { if (ac && ac.state === 'running' && FX[name]) FX[name](...args); };

  /* ---- ambience: looping wind plus night insects or storm grit ---- */
  let amb = [], wantAmb = null, gust = null, rotor = null;
  Sound.ambience = function (kind, storm) {
    wantAmb = [kind, storm]; if (!ac) return;
    for (const n of amb) { try { n.stop(); } catch (e) { /* already stopped */ } } amb = [];
    const layer = (buf, type, f, q, v, lfoRate, lfoDepth) => { const s = ac.createBufferSource(), b = ac.createBiquadFilter(), g = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(); s.buffer = buf; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = v; l.frequency.value = lfoRate; lg.gain.value = lfoDepth; l.connect(lg); lg.connect(b.frequency); s.connect(b); b.connect(g); g.connect(ambBus); s.start(0, Math.random() * 2); l.start(); amb.push(s, l); return g; };
    const night = kind === 'night', k = storm || 0;
    layer(brownBuf, 'lowpass', night ? 260 : 420, 0.6, night ? 0.32 : 0.42, 0.09, 150);
    gust = layer(noiseBuf, 'bandpass', night ? 380 : 620, 2.4, (night ? 0.02 : 0.035) + k * 0.12, 0.13, 260);
    if (k > 0.2) { layer(noiseBuf, 'highpass', 3600, 0.6, k * 0.035, 0.21, 900); layer(noiseBuf, 'bandpass', 950, 5, k * 0.06, 0.31, 420); }
    if (night && !k) for (const [f, r] of [[4300, 17], [4750, 23], [3900, 13]]) { const o = ac.createOscillator(), a = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(), s = ac.createOscillator(), sg = ac.createGain(), m = ac.createGain(); o.frequency.value = f; l.type = 'square'; l.frequency.value = r; lg.gain.value = 0.004; a.gain.value = 0.004; s.frequency.value = 0.2 + Math.random() * 0.35; sg.gain.value = 0.5; m.gain.value = 0.5; l.connect(lg); lg.connect(a.gain); s.connect(sg); sg.connect(m.gain); o.connect(a); a.connect(m); m.connect(ambBus); for (const n of [o, l, s]) { n.start(); amb.push(n); } }
  };
  Sound.gust = (f) => { if (ac && gust) gust.gain.setTargetAtTime(0.025 + f * 0.16, ac.currentTime, 0.5); };
  Sound.rotor = function (level) {
    if (!ac) return;
    if (level <= 0) { if (rotor) { const r = rotor; r.g.gain.setTargetAtTime(0, ac.currentTime, 0.2); setTimeout(() => { r.s.stop(); r.l.stop(); }, 900); rotor = null; } return; }
    if (!rotor) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), a = ac.createGain(), l = ac.createOscillator(), lg = ac.createGain(), g = ac.createGain(); s.buffer = brownBuf; s.loop = true; f.type = 'lowpass'; f.frequency.value = 700; l.type = 'sawtooth'; l.frequency.value = 12.5; lg.gain.value = 0.7; a.gain.value = 0.5; g.gain.value = 0; l.connect(lg); lg.connect(a.gain); s.connect(f); f.connect(a); a.connect(g); g.connect(fxBus); s.start(); l.start(); rotor = { s, l, g }; }
    rotor.g.gain.setTargetAtTime(level, ac.currentTime, 0.15);
  };

  /* ---- music: a small step sequencer. Mood 0 menu, 1 stealth, 2 combat ---- */
  const Music = { mood: 0, step: 0, next: 0, timer: null, night: false };
  const hz = (n) => 440 * Math.pow(2, (n - 69) / 12);
  const ROOTS = [38, 38, 34, 36, 38, 38, 41, 33];
  function pad(t, n, d, v, cut) { const s = ac.createOscillator(), s2 = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); s.type = s2.type = 'sawtooth'; s.frequency.value = hz(n); s2.frequency.value = hz(n) * 1.006; f.type = 'lowpass'; f.frequency.setValueAtTime(cut * 0.4, t); f.frequency.linearRampToValueAtTime(cut, t + d * 0.45); f.frequency.linearRampToValueAtTime(cut * 0.35, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + d * 0.3); g.gain.linearRampToValueAtTime(0.0001, t + d * 1.08); s.connect(f); s2.connect(f); f.connect(g); g.connect(musBus); for (const o of [s, s2]) { o.start(t); o.stop(t + d * 1.1); } }
  function horn(t, n, d, v) { const s = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); s.type = 'sawtooth'; s.frequency.value = hz(n); f.type = 'lowpass'; f.Q.value = 1.2; f.frequency.setValueAtTime(200, t); f.frequency.linearRampToValueAtTime(1100, t + 0.09); f.frequency.linearRampToValueAtTime(420, t + d); g.gain.setValueAtTime(0.0001, t); g.gain.linearRampToValueAtTime(v, t + 0.06); g.gain.setValueAtTime(v, t + d * 0.6); g.gain.linearRampToValueAtTime(0.0001, t + d); s.connect(f); f.connect(g); g.connect(musBus); const e = ac.createGain(); e.gain.value = 0.25; g.connect(e); e.connect(echo); s.start(t); s.stop(t + d + 0.05); }
  function drum(t, f, v, d) { const s = ac.createOscillator(), g = ac.createGain(); s.frequency.setValueAtTime(f * 1.9, t); s.frequency.exponentialRampToValueAtTime(f, t + 0.07); g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + d); s.connect(g); g.connect(musBus); s.start(t); s.stop(t + d); }
  function snare(t, v) { const s = ac.createBufferSource(), f = ac.createBiquadFilter(), g = ac.createGain(); s.buffer = noiseBuf; f.type = 'bandpass'; f.frequency.value = 2500; f.Q.value = 0.6; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.11); s.connect(f); f.connect(g); g.connect(musBus); s.start(t, Math.random()); s.stop(t + 0.13); }
  Music.start = function () { if (this.timer) return; this.next = ac.currentTime + 0.1; this.timer = setInterval(() => this.tick(), 60); };
  Music.tick = function () {
    if (!ac || ac.state !== 'running') return;
    if (this.next < ac.currentTime - 0.5) this.next = ac.currentTime + 0.05;
    while (this.next < ac.currentTime + 0.25) { this.play(this.step, this.next); this.next += 60 / (this.mood === 2 ? 104 : 84) / 4; this.step = (this.step + 1) % 256; }
  };
  Music.play = function (i, t) {
    const s = i % 16, bar = Math.floor(i / 16), r = ROOTS[Math.floor(bar / 2) % 8], m = this.mood, bt = 60 / (m === 2 ? 104 : 84) / 4;
    if (s === 0 && bar % 2 === 0) { pad(t, r, bt * 32, 0.12, m === 2 ? 700 : 420); pad(t, r + 7, bt * 32, 0.05, 600); if (m !== 1) pad(t, r + 15 + (r === 34 || r === 41 || r === 33 ? 1 : 0), bt * 32, 0.035, 900); }
    if (m === 0) {
      if (s === 0 || s === 10) drum(t, 48, 0.42, 0.7); if (s === 6 && bar % 2) drum(t, 62, 0.24, 0.5);
      if (bar % 2 && s > 11) snare(t, 0.03 + (s - 11) * 0.012);
      const tune = { 0: [62, 6], 6: [65, 2], 8: [64, 4], 12: [60, 4], 16: [62, 10], 28: [57, 4], 32: [58, 6], 38: [62, 2], 40: [65, 6], 48: [64, 12] }[i % 64]; if (tune && bar % 8 >= 4) horn(t, tune[0] - 12, tune[1] * bt, 0.1);
    } else if (m === 1) {
      if (s === 0 && bar % 2 === 0) drum(t, 42, 0.36, 1.1); if (s === 4 || s === 12) snare(t, 0.012);
      if (bar % 4 === 3 && s % 4 === 2) drum(t, 88, 0.07, 0.2); if (bar % 8 === 5 && s === 0) horn(t, r + 12, bt * 12, 0.05);
    } else {
      if ([0, 3, 6, 8, 11, 14].includes(s)) drum(t, s % 8 === 0 ? 46 : 68, s % 8 === 0 ? 0.55 : 0.26, 0.4);
      snare(t, s % 4 === 0 ? 0.11 : s % 2 ? 0.026 : 0.045);
      if (s % 2 === 0) { const n = r + 12 + [0, 0, 3, 0, 7, 0, 5, 3][s / 2]; horn(t, n, bt * 1.7, 0.055); }
      if (s === 0 && bar % 4 === 0) horn(t, r + 24, bt * 10, 0.09); if (s === 0 && bar % 4 === 2) horn(t, r + 27, bt * 10, 0.08);
    }
  };
  Sound.mood = (m) => { Music.mood = m; };
})(window);
