/* save.js: progress and settings in this browser's local storage, with an in-memory fallback. */
(function (root) {
  'use strict';
  const DS = root.DS, KEY = 'desert-sniper.v1';
  const fresh = () => ({ unlocked: 1, levels: {}, career: { kills: 0, shots: 0, hits: 0, heads: 0, longest: 0, missions: 0, time: 0 }, settings: { sfx: 0.8, music: 0.55, mute: false, sens: 1, holdover: 'training', cine: true, shake: true, hold: true }, seen: {} });
  let data = fresh(), works = true;
  try { const raw = JSON.parse(root.localStorage.getItem(KEY) || 'null'); if (raw && typeof raw === 'object') { const f = fresh(); data = { unlocked: Math.min(10, Math.max(1, raw.unlocked | 0)), levels: raw.levels || {}, career: Object.assign(f.career, raw.career), settings: Object.assign(f.settings, raw.settings), seen: raw.seen || {} }; } } catch (e) { works = false; }

  const RANKS = [[0, 'Recruit'], [2500, 'Private'], [7000, 'Corporal'], [14000, 'Sergeant'], [24000, 'Staff Sergeant'], [37000, 'Lieutenant'], [52000, 'Captain'], [70000, 'Major'], [90000, 'Ghost of the Desert']];
  DS.Save = {
    get data() { return data; }, get works() { return works; },
    write() { try { root.localStorage.setItem(KEY, JSON.stringify(data)); } catch (e) { works = false; } },
    record(m) {
      const s = m.stats, c = data.career; c.kills += s.kills; c.shots += s.shots; c.hits += s.hits; c.heads += s.heads; c.longest = Math.max(c.longest, Math.round(s.longest)); c.time += Math.round(m.time);
      let best = false;
      if (m.state === 'won') {
        c.missions++; const id = m.def.id, old = data.levels[id] || { stars: 0, score: 0, acc: 0 }, r = m.result;
        best = r.total > old.score; data.levels[id] = { stars: Math.max(old.stars, r.stars), score: Math.max(old.score, r.total), acc: Math.max(old.acc, r.acc) }; data.unlocked = Math.max(data.unlocked, Math.min(10, id + 1));
      }
      this.write(); return best;
    },
    reset() { const s = data.settings; data = fresh(); data.settings = s; this.write(); },
    total() { return Object.values(data.levels).reduce((a, l) => a + l.score, 0); }, stars() { return Object.values(data.levels).reduce((a, l) => a + l.stars, 0); },
    rank() { const t = this.total(); let i = 0; while (i + 1 < RANKS.length && t >= RANKS[i + 1][0]) i++; return { name: RANKS[i][1], next: RANKS[i + 1] || null }; }
  };
})(window);
