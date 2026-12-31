/* art.js: procedural artwork. Skies and dune fields are rendered from a lit 3D height map,
 * then cached. Ground textures, camouflage and soft particle sprites are generated here too. */
(function (root) {
  'use strict';
  const DS = root.DS;
  const { clamp, lerp, smooth } = DS;

  const Art = (DS.Art = {});
  Art.canvas = (w, h) => { const c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w)); c.height = Math.max(1, Math.round(h)); return c; };
  const rgb = (Art.rgb = (hex) => { const n = parseInt(hex.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; });
  Art.mix = (a, b, t) => { const p = rgb(a), q = rgb(b); return '#' + p.map((v, i) => Math.round(lerp(v, q[i], t)).toString(16).padStart(2, '0')).join(''); };
  Art.alpha = (hex, a) => { const c = rgb(hex); return `rgba(${c[0]},${c[1]},${c[2]},${a})`; };

  /* ---- dune field ------------------------------------------------------------------ */
  const N = 512;
  function heightMap(seed, side) {
    const noise = DS.makeNoise(seed), h = new Float32Array(N * N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = x / N, v = y / N;
      const wx = noise(u * 4 + 7, v * 4, 4) * 0.42, wy = noise(u * 4, v * 4 + 9, 4) * 0.42;
      const a = 1 - Math.abs(noise(u * 5 + wx, v * 8 + wy, 40) * 1.5);
      const b = 1 - Math.abs(noise(u * 13 + wx * 2, v * 17 + wy * 2 + 5, 0) * 1.5);
      const swell = noise(u * 2 + 3, v * 2 + 1, 2) * 0.5 + 0.6;
      // Blend the edges so the map tiles in depth without a visible seam.
      const e = Math.min(1, Math.min(v, 1 - v) * 9, Math.min(u, 1 - u) * 9);
      h[y * N + x] = (Math.max(0, a) ** 2.1 * 27 * swell + Math.max(0, b) ** 2 * 5) * (0.35 + 0.65 * e);
    }
    for (let k = 0; k < 2; k++) blur(h);
    // March towards the sun to find self-shadowed slopes.
    const lit = new Float32Array(N * N);
    const lx = side * 0.86, ly = -0.32, rise = 0.34;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = y * N + x;
      const dx = h[y * N + ((x + 1) & 511)] - h[y * N + ((x - 1) & 511)], dy = h[((y + 1) & 511) * N + x] - h[((y - 1) & 511) * N + x];
      const nl = 1 / Math.sqrt(dx * dx * 0.25 + dy * dy * 0.25 + 1);
      let l = clamp((-dx * 0.5 * lx - dy * 0.5 * ly + 0.42) * nl * 1.15, 0, 1);
      let shadow = 1;
      for (let k = 2; k < 26; k += 2) {
        const o = h[((y + Math.round(ly * k)) & 511) * N + ((x + Math.round(lx * k)) & 511)];
        shadow = Math.min(shadow, 1 - clamp((o - h[i] - rise * k) / 2.2, 0, 1));
      }
      lit[i] = l * (0.25 + 0.75 * shadow);
    }
    // Smoother copies for the far field, where fine detail would only shimmer.
    const hFar = h.slice(), litFar = lit.slice();
    for (let k = 0; k < 7; k++) { blur(hFar); blur(litFar); }
    return { h, lit, hFar, litFar };
  }
  function blur(a) {
    const t = a.slice();
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const u = ((y - 1) & 511) * N, d = ((y + 1) & 511) * N, l = (x - 1) & 511, r = (x + 1) & 511, m = y * N;
      a[m + x] = (t[m + x] * 4 + (t[m + l] + t[m + r] + t[u + x] + t[d + x]) * 2 + t[u + l] + t[u + r] + t[d + l] + t[d + r]) / 16;
    }
  }

  /** Panorama canvas: sky, sun or moon, clouds, and a perspective dune field. */
  Art.backdrop = function (env, seed, W, H) {
    const c = Art.canvas(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), px = img.data;
    const noise = DS.makeNoise(seed + 40), horizon = Math.round(H * 0.6);
    const [s0, s1, s2] = env.sky.map(rgb), sunC = rgb(env.sun.color);
    const sx = env.sun.x * W, sy = horizon - env.sun.y * horizon;
    const lit = rgb(env.lit), shade = rgb(env.shade), haze = rgb(env.haze);
    const random = DS.rng(seed + 3);

    // Sky, evaluated on a half grid and doubled to keep load times short on phones.
    for (let y = 0; y < horizon + 12; y += 2) {
      const t = Math.min(1, y / horizon), k = t < 0.6 ? t / 0.6 : (t - 0.6) / 0.4;
      const a = t < 0.6 ? s0 : s1, b = t < 0.6 ? s1 : s2;
      for (let x = 0; x < W; x += 2) {
        const d = Math.hypot(x - sx, (y - sy) * 1.25) / W;
        const glow = (Math.exp(-d * 9) * 0.55 + Math.exp(-d * 34) * 0.7) * env.sun.power;
        const vx = x / W * 7, vy = t * t * 9;
        let cloud = noise.fbm(vx + noise(vx, vy) * 0.5, vy * 1.6, 4) + 0.5;
        cloud = smooth(0.62 - env.clouds * 0.2, 1.02, cloud + (t - 0.4) * 0.12) * env.clouds * (env.night ? 0.35 : 0.85);
        const disc = env.night || env.lightning ? 0 : smooth(env.sun.size * 1.05, env.sun.size * 0.8, Math.hypot(x - sx, y - sy)) * (1 - cloud * 0.6);
        const silver = Math.exp(-d * 5) * env.sun.power;
        const out = [0, 1, 2].map((i) => {
          let v = lerp(a[i], b[i], k);
          const cl = lerp(lerp(v, s2[i], 0.55), sunC[i], clamp(0.28 + silver * 0.8, 0, 1));
          v = lerp(v, cl * (0.86 + 0.14 * t), cloud * 0.75);
          v += (sunC[i] - v * 0.35) * glow;
          return disc ? lerp(v, env.clouds >= 0.9 && env.sun.power < 0.5 ? sunC[i] : [255, 253, 240][i], disc) : v;
        });
        for (let j = 0; j < 2; j++) for (let i2 = 0; i2 < 2; i2++) {
          if (x + i2 >= W) continue;
          const o = ((y + j) * W + x + i2) * 4, dith = random() * 3 - 1.5;
          px[o] = out[0] + dith; px[o + 1] = out[1] + dith; px[o + 2] = out[2] + dith; px[o + 3] = 255;
        }
      }
    }

    // Dune field: one ray per column, marched front to back.
    const map = heightMap(seed, env.side), F = W / (2 * Math.tan(0.86)), camH = 62;
    const mesa = env.mesa || 0;
    for (let x = 0; x < W; x++) {
      const ang = (x / W - 0.5) * 1.72, dx = Math.tan(ang) , camX = seed * 37.7;
      let top = H;
      const sunSide = Math.exp(-Math.abs(x - sx) / W * 4) * env.sun.power;
      const hz = [0, 1, 2].map((i) => lerp(haze[i], sunC[i], clamp(sunSide * 0.32, 0, 0.6)));
      for (let z = 74; z < 5200; z *= 1.0048) {
        const wx = camX + dx * z, wz = z + seed * 13;
        const fx = Math.floor(wx), fz = Math.floor(wz), u = wx - fx, v = wz - fz;
        const i00 = (fz & 511) * N + (fx & 511), i10 = (fz & 511) * N + ((fx + 1) & 511), i01 = ((fz + 1) & 511) * N + (fx & 511), i11 = ((fz + 1) & 511) * N + ((fx + 1) & 511);
        const mixAt = (A) => lerp(lerp(A[i00], A[i10], u), lerp(A[i01], A[i11], u), v), far = smooth(260, 900, z);
        let h = far < 1 ? lerp(mixAt(map.h), mixAt(map.hFar), far) : mixAt(map.hFar), rock = 0;
        if (mesa && z > 1100) {
          const m = noise(wx * 0.00135 + 3, wz * 0.0011) + noise(wx * 0.006, wz * 0.006) * 0.16;
          rock = smooth(0.2, 0.3, m) * smooth(1100, 1500, z);
          if (rock) h += rock * mesa * (120 + noise(wx * 0.004, wz * 0.004) * 50 + Math.round(noise(wx * 0.011, 4) * 3) * 9);
        }
        const py = Math.round(horizon + ((camH - h) * F) / z);
        if (py >= top) continue;
        const l0 = far < 1 ? lerp(mixAt(map.lit), mixAt(map.litFar), far) : mixAt(map.litFar);
        const fog = 1 - Math.exp(-z / env.hazeDist);
        const ripple = z < 520 ? Math.sin(wz * 2.1 + noise(wx * 0.09, wz * 0.09) * 7) * 0.05 * (1 - z / 520) : 0;
        for (let y = Math.max(0, py); y < top; y++) {
          let l = clamp(l0 + ripple + (random() - 0.5) * 0.05, 0, 1), r = lit, s = shade, dark = 1;
          if (rock > 0.05) {
            const face = noise(wx * 0.02 + 5, y * 0.012) * 0.5 + 0.5, strata = noise(3, y * 0.21 + noise(wx * 0.004, 1) * 2) * 0.16;
            l = clamp(face * 0.9 + strata + (env.side * (noise(wx * 0.009 + 1, 7) * 0.7)), 0, 1); dark = lerp(1, 0.74, rock);
          }
          const o = (y * W + x) * 4;
          for (let i = 0; i < 3; i++) px[o + i] = lerp(lerp(s[i], r[i], l) * dark, hz[i], fog);
          px[o + 3] = 255;
        }
        top = Math.max(0, py);
      }
    }
    g.putImageData(img, 0, 0);

    if (env.stars) {
      for (let i = 0; i < W * 0.6; i++) {
        const y = random() ** 1.4 * horizon * 0.85, b = random();
        g.fillStyle = `rgba(${200 + b * 55},${215 + b * 40},255,${(0.15 + b * 0.75) * (1 - y / horizon)})`;
        const s = b > 0.96 ? 2 : b > 0.7 ? 1.3 : 0.9; g.fillRect(random() * W, y, s, s);
      }
    }
    // Sun or moon disc with bloom.
    g.globalCompositeOperation = 'screen';
    const r = env.sun.size;
    let grd = g.createRadialGradient(sx, sy, 0, sx, sy, r * 9);
    grd.addColorStop(0, Art.alpha(env.sun.color, 0.55 * Math.min(1, env.sun.power))); grd.addColorStop(0.2, Art.alpha(env.sun.color, 0.2 * env.sun.power * 0.8)); grd.addColorStop(1, Art.alpha(env.sun.color, 0));
    g.save(); g.beginPath(); g.rect(0, 0, W, H); g.clip(); g.fillStyle = grd; g.fillRect(sx - r * 9, sy - r * 9, r * 18, r * 18); g.restore();
    g.globalCompositeOperation = 'source-over';
    if (env.night) {
      g.save(); g.beginPath(); g.rect(0, 0, W, horizon + 1); g.clip();
      grd = g.createRadialGradient(sx, sy, 0, sx, sy, r);
      grd.addColorStop(0, '#f3f7ff'); grd.addColorStop(0.82, '#dce6fa'); grd.addColorStop(1, Art.alpha(env.sun.color, 0));
      g.fillStyle = grd; g.beginPath(); g.arc(sx, sy, r, 0, DS.TAU); g.fill();
      g.fillStyle = 'rgba(150,168,200,.35)'; for (const [a, b, q] of [[-6, -4, 5], [5, 3, 4], [-2, 7, 3], [7, -7, 2.5]]) { g.beginPath(); g.arc(sx + a, sy + b, q, 0, DS.TAU); g.fill(); }
      g.restore();
    }
    return { c, horizon };
  };

  /** Closer dune bank between the panorama and the battlefield, transparent above its crest. */
  Art.midBank = function (env, seed, W, H) {
    const c = Art.canvas(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), px = img.data;
    const noise = DS.makeNoise(seed + 90), random = DS.rng(seed);
    const lit = rgb(env.lit), shade = rgb(env.shade), haze = rgb(env.haze);
    for (let x = 0; x < W; x++) {
      const crest = H * 0.4 - Math.max(0, 1 - Math.abs(noise(x * 0.0021 + 2, 1.5) * 1.4)) ** 1.6 * H * 0.3 - noise(x * 0.0075, 8) * H * 0.045;
      for (let y = Math.floor(crest); y < H; y++) {
        const d = y - crest;
        const fold = noise(x * 0.0042 + d * 0.014 * env.side, d * 0.011 + 3) * 1.15;
        let l = clamp(0.52 + fold - d * 0.0016 + (d < 5 ? 0.28 : 0), 0, 1);
        l = smooth(0.18, 0.86, l) + Math.sin(d * 0.42 + noise(x * 0.012, d * 0.03) * 8 + x * 0.05) * 0.035 + (random() - 0.5) * 0.07;
        const f = clamp(0.34 + d * 0.0011, 0.3, 0.6), o = (y * W + x) * 4;
        for (let i = 0; i < 3; i++) px[o + i] = lerp(lerp(shade[i], lit[i], clamp(l, 0, 1)) * 0.93, haze[i], f);
        px[o + 3] = d < 1 ? 160 : 255;
      }
    }
    g.putImageData(img, 0, 0);
    return c;
  };

  /** Tiling sand texture: grains, ripples and shallow hollows. */
  Art.sand = function (env, seed) {
    const S = 512, c = Art.canvas(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), px = img.data;
    const noise = DS.makeNoise(seed + 7), random = DS.rng(seed + 1), a = rgb(env.ground), b = rgb(env.deep), l = rgb(env.lit);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const n = noise.fbm(u * 6, v * 6, 4, 6), warp = noise(u * 5, v * 5 + 3, 5);
      const rip = Math.sin((v * 34 + warp * 1.7 + Math.sin(u * DS.TAU) * 0.35) * DS.TAU);
      let k = 0.52 + n * 0.2 + noise.fbm(u * 28, v * 28, 2, 28) * 0.16 + rip * 0.06 * (0.6 + n) + (random() - 0.5) * 0.2;
      const speck = random();
      if (speck > 0.996) k -= 0.5; else if (speck < 0.004) k += 0.5;
      const o = (y * S + x) * 4;
      for (let i = 0; i < 3; i++) px[o + i] = k > 0.5 ? lerp(a[i], l[i], clamp((k - 0.5) * 1.5, 0, 1)) : lerp(a[i], b[i], clamp((0.5 - k) * 0.95, 0, 1));
      px[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  };

  /** Neutral weathering texture laid over walls, metal and canvas. */
  let grain = null;
  Art.grain = function () {
    if (grain) return grain;
    const S = 256, c = Art.canvas(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), px = img.data, noise = DS.makeNoise(5), random = DS.rng(9);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const n = noise.fbm(x / S * 6, y / S * 6, 5, 6) + (random() - 0.5) * 0.3, o = (y * S + x) * 4;
      const dark = n < 0;
      px[o] = dark ? 40 : 255; px[o + 1] = dark ? 24 : 240; px[o + 2] = dark ? 12 : 214; px[o + 3] = clamp(Math.abs(n) * 150, 0, 120);
    }
    g.putImageData(img, 0, 0);
    return (grain = c);
  };

  /** Camouflage cloth. Colours run from base to darkest. */
  Art.camo = function (colors, seed, digital) {
    const S = 96, c = Art.canvas(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), noise = DS.makeNoise(seed), cs = colors.map(rgb);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const q = digital ? 3 : 1, u = Math.floor(x / q) * q / S, v = Math.floor(y / q) * q / S;
      let col = cs[0];
      if (noise(u * 6, v * 6, 6) > 0.16) col = cs[1];
      if (noise(u * 8 + 1, v * 8, 8) > 0.3) col = cs[2];
      if (cs[3] && noise(u * 9, v * 9 + 4, 9) > 0.46) col = cs[3];
      const weave = ((x + y) % 2) * 5 - 2, o = (y * S + x) * 4;
      for (let i = 0; i < 3; i++) img.data[o + i] = col[i] + weave;
      img.data[o + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  };

  /** Soft round or billowy sprites for dust, smoke, fire and light. */
  Art.puff = function (color, seed, billow) {
    const S = 128, c = Art.canvas(S, S), g = c.getContext('2d'), img = g.createImageData(S, S), noise = DS.makeNoise(seed || 1), k = rgb(color);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * 2 - 1, v = y / S * 2 - 1, d = Math.hypot(u, v);
      let a = clamp(1 - d, 0, 1) ** 1.6;
      const n = billow ? noise.fbm(u * 2.2 + 5, v * 2.2 + 5, 4) : 0;
      if (billow) a *= clamp(0.65 + n * 1.7, 0, 1);
      const o = (y * S + x) * 4, sh = 1 + n * 0.35 - v * (billow ? 0.12 : 0);
      for (let i = 0; i < 3; i++) img.data[o + i] = k[i] * sh;
      img.data[o + 3] = a * 255;
    }
    g.putImageData(img, 0, 0);
    return c;
  };

  /** Wide tiling dust sheet for storms. */
  Art.stormSheet = function (color, seed) {
    const W = 1024, H = 384, c = Art.canvas(W, H), g = c.getContext('2d'), img = g.createImageData(W, H), noise = DS.makeNoise(seed), k = rgb(color);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const u = x / W, v = y / H, w = noise(u * 4, v * 4, 4) * 0.4;
      const n = noise.fbm(u * 8 + w, v * 8, 4, 8), o = (y * W + x) * 4;
      const edge = smooth(0, 0.16, v) * smooth(1, 0.84, v);
      const s = 0.92 + n * 0.35;
      img.data[o] = k[0] * s; img.data[o + 1] = k[1] * s; img.data[o + 2] = k[2] * s;
      img.data[o + 3] = clamp(0.55 + n * 1.15, 0, 1) * 255 * edge;
    }
    g.putImageData(img, 0, 0);
    return c;
  };
})(window);
