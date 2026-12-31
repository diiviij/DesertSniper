/* levels.js: the ten missions as data. No DOM access.
 *
 * Difficulty: every mission has threat = 2^(n-1), so each is twice the last (1x to 512x).
 * SCALE splits that doubling over the enemy and weapon numbers below. The exponents add up
 * to 1, so the combined multiplier doubles exactly once per level. Layout, weather and
 * objectives come on top of that.
 */
(function (root) {
  'use strict';
  const DS = root.DS;

  const SCALE = { awareness: 0.2, accuracy: 0.15, damage: 0.1, fireRate: 0.12, reaction: 0.08, speed: 0.1, ammo: 0.15, sway: 0.1 };

  DS.difficulty = function (n) {
    const by = (key) => Math.pow(2, (n - 1) * SCALE[key]);
    return {
      threat: Math.pow(2, n - 1),
      awareness: 0.062 * by('awareness'),   // detection per second for a fully exposed player
      hearing: 0.13 * by('awareness'),      // awareness added by one gunshot
      spread: 78 / by('accuracy'),          // enemy aim error in world units (lower hits more)
      damage: 6.5 * by('damage'),
      fireEvery: 3.3 / by('fireRate'),
      react: 1.5 / by('reaction'),
      speed: 1.0 * by('speed'),
      ammoMargin: 3.4 / by('ammo'),         // rounds issued per round strictly needed
      sway: 1.0 * by('sway')
    };
  };
  DS.difficulty.SCALE = SCALE;

  /* Shorthand constructors keep the mission tables readable. */
  const P = (k, x, o) => Object.assign({ k, x }, o);
  const E = (type, x, o) => Object.assign({ type, x }, o);
  const cover = (x) => P('sandbag', x, { pc: true, w: 64, h: 42 });

  /* ---- light and atmosphere presets ------------------------------------------------ */
  const ENV = {
    morning: {
      sky: ['#4f7fa8', '#a9c3c9', '#f3dcb0'], sun: { x: 0.72, y: 0.16, color: '#fff0c4', size: 26, power: 0.9 },
      lit: '#e8bd80', shade: '#8a5f45', haze: '#ecd2a6', hazeDist: 1500, clouds: 0.35, side: 1, ground: '#d2a467', deep: '#7a4f30', tint: null, amb: 'day'
    },
    noon: {
      sky: ['#2f6fae', '#7fb0d0', '#e6dfc6'], sun: { x: 0.3, y: 0.42, color: '#fffbe6', size: 24, power: 0.7 },
      lit: '#f0ca8d', shade: '#a2714c', haze: '#e6dcc0', hazeDist: 2100, clouds: 0.5, side: -1, ground: '#dbb074', deep: '#85593a', tint: null, amb: 'day'
    },
    storm: {
      sky: ['#a5743f', '#c4935a', '#d9ae74'], sun: { x: 0.6, y: 0.3, color: '#ffe3ae', size: 34, power: 0.45 },
      lit: '#d6a263', shade: '#93663f', haze: '#cf9f64', hazeDist: 520, clouds: 0.9, side: 1, ground: '#c8955a', deep: '#744928', tint: 'rgba(196,140,76,.2)', amb: 'day'
    },
    afternoon: {
      sky: ['#3f6d93', '#a3b2ab', '#f0cf97'], sun: { x: 0.2, y: 0.2, color: '#ffe5ac', size: 28, power: 0.95 },
      lit: '#e2ae6e', shade: '#76503d', haze: '#e3c28f', hazeDist: 1300, clouds: 0.6, side: -1, mesa: 1, ground: '#c99a60', deep: '#6d462d', tint: 'rgba(120,70,30,.07)', amb: 'day'
    },
    golden: {
      sky: ['#46618a', '#c79a78', '#ffc878'], sun: { x: 0.62, y: 0.08, color: '#ffdf9a', size: 34, power: 1.25 },
      lit: '#efa75c', shade: '#5f3f3f', haze: '#f2b672', hazeDist: 1250, clouds: 0.7, side: 1, ground: '#cf9252', deep: '#5e3828', tint: 'rgba(110,50,20,.14)', amb: 'day'
    },
    night: {
      sky: ['#070d1f', '#10203c', '#2b4260'], sun: { x: 0.68, y: 0.44, color: '#dfe9ff', size: 19, power: 0.32 },
      lit: '#52668a', shade: '#131b30', haze: '#263a57', hazeDist: 1500, clouds: 0.25, side: 1, stars: true, night: true, ground: '#3c4a66', deep: '#0c1122', tint: 'rgba(9,16,42,.62)', amb: 'night'
    },
    canyon: {
      sky: ['#5d5a78', '#b98d86', '#eebf97'], sun: { x: 0.35, y: 0.12, color: '#ffd9b0', size: 28, power: 0.8 },
      lit: '#d38f63', shade: '#5b3638', haze: '#d9a585', hazeDist: 1500, clouds: 0.8, side: -1, mesa: 1.8, ground: '#bd8355', deep: '#522f28', tint: 'rgba(90,35,35,.14)', amb: 'day'
    },
    darkstorm: {
      sky: ['#4a2f1f', '#7e5231', '#9a683d'], sun: { x: 0.45, y: 0.28, color: '#ffc583', size: 40, power: 0.3 },
      lit: '#a3703f', shade: '#543421', haze: '#885a34', hazeDist: 330, clouds: 1, side: -1, ground: '#97683c', deep: '#432817', tint: 'rgba(70,36,14,.4)', amb: 'night', lightning: true
    },
    dusk: {
      sky: ['#23294a', '#7a4a5c', '#e87f4d'], sun: { x: 0.8, y: 0.04, color: '#ffc27a', size: 40, power: 1.2 },
      lit: '#c56f48', shade: '#33233a', haze: '#a95b4d', hazeDist: 1200, clouds: 0.8, side: 1, mesa: 1.2, ground: '#a0644a', deep: '#331d28', tint: 'rgba(48,20,52,.34)', amb: 'day', lamps: true
    },
    crimson: {
      sky: ['#1b1a33', '#742f3c', '#f6733a'], sun: { x: 0.55, y: 0.05, color: '#ffb35c', size: 58, power: 1.5 },
      lit: '#d56a3a', shade: '#2c1a2c', haze: '#b8503a', hazeDist: 1050, clouds: 0.95, side: 1, mesa: 0.8, ground: '#a55a3a', deep: '#2f1720', tint: 'rgba(64,16,30,.34)', amb: 'day', lamps: true
    }
  };

  /* ---- missions -------------------------------------------------------------------- */
  const LEVELS = [
    {
      name: 'Desert Training', place: 'Firing range Kilo', env: ENV.morning, seed: 3, world: 3000, wind: { x: 0, y: 0, gust: 0 }, fog: 0,
      brief: 'Qualify on the range before you go downrange. Put rounds on steel, track the moving plates, then finish on the fuel drum.',
      note: 'Scope in, let the reticle settle, then fire. Hold your breath for a steady shot.',
      props: [cover(520), cover(800), P('hut', 2750, { w: 210, h: 120 }), P('flag', 1330), P('crates', 1620), P('rock', 2050, { w: 110, h: 34, soft: true }), P('wreck', 2880), P('palm', 2480), P('palm', 1230)],
      phases: [
        { radio: 'Range is hot. Three steel plates, left to right. Scope in and take your time.', objs: [{ t: 'hit', tag: 'static', n: 3, text: 'Hit the steel plates' }],
          plates: [{ x: 1500, h: 60, r: 17, tag: 'static' }, { x: 1830, h: 66, r: 16, tag: 'static' }, { x: 2230, h: 74, r: 16, tag: 'static' }] },
        { radio: 'Good. Now they move. A round needs time to get there, so aim ahead of the plate.', objs: [{ t: 'hit', tag: 'moving', n: 2, text: 'Hit the moving plates' }],
          plates: [{ x: 1750, h: 78, r: 17, tag: 'moving', sway: 110, rate: 0.7, rise: 26 }, { x: 2350, h: 92, r: 17, tag: 'moving', sway: 150, rate: 0.6, rise: 34 }] },
        { radio: 'Last one. Past 300 metres the round drops, so hold a little high. Light up that drum.', objs: [{ t: 'destroy', tag: 'drum', n: 1, text: 'Destroy the fuel drum' }],
          things: [{ k: 'drum', x: 2620, tag: 'drum' }] }
      ],
      stars: { acc: 60, elite: { t: 'acc', v: 85, text: 'Finish with 85% accuracy' } }
    },
    {
      name: 'Sandstorm Outpost', place: 'Outpost Safir', env: ENV.storm, seed: 8, world: 3300, wind: { x: -2, y: 0.8, gust: 0.5 }, fog: 0.4, fogGust: 0.3,
      brief: 'A four-man outpost is hiding inside a rolling sandstorm. Visibility comes and goes, so shoot in the lulls.',
      note: 'Kneel behind the sandbags. Leave the scope to drop out of sight completely.',
      props: [cover(430), cover(780), P('hut', 1980, { w: 230, h: 118, id: 'h1' }), P('tent', 2420), P('sandbag', 1690), P('sandbag', 2640), P('tower', 2900, { h: 150, id: 't1' }), P('flag', 2150), P('crates', 2520), P('rock', 1420, { w: 90, h: 30, soft: true }), P('palm', 2330)],
      phases: [{ radio: 'Four guards at the outpost. Wait for the dust to thin before you fire.', objs: [{ t: 'kill', n: 4, text: 'Eliminate the outpost guards' }],
        enemies: [E('rifle', 1740, { patrol: [1725, 1880] }), E('rifle', 1980, { on: 'h1', patrol: [1910, 2050] }), E('rifle', 2560, { patrol: [2440, 2740] }), E('rifle', 2900, { on: 't1' })] }],
      stars: { acc: 55, elite: { t: 'hp', v: 80, text: 'Finish with 80% health' } }
    },
    {
      name: 'Enemy Checkpoint', place: 'Route Amber', env: ENV.noon, seed: 15, world: 3500, wind: { x: 1, y: -1.2, gust: 0.4 }, fog: 0,
      brief: 'The checkpoint on Route Amber controls every road north. Remove the six guards and knock out the radio before it calls for help.',
      note: 'Fuel drums take out anyone standing near them. One round can do the work of three.',
      props: [cover(380), cover(600), cover(830), P('gate', 2050), P('barrier', 1660), P('barrier', 1860), P('truck', 2330), P('hut', 2760, { w: 250, h: 126, id: 'h1' }), P('sandbag', 2500), P('sandbag', 2960), P('tower', 3180, { h: 170, id: 't1' }), P('flag', 2620), P('palm', 3060), P('rock', 1500, { w: 80, h: 28, soft: true })],
      phases: [{ radio: 'Six hostiles and one radio set. Watch the drums by the barrier.', objs: [{ t: 'kill', n: 6, text: 'Eliminate the checkpoint guards' }, { t: 'destroy', tag: 'radio', n: 1, text: 'Destroy the radio set' }],
        things: [{ k: 'drum', x: 1955 }, { k: 'drum', x: 1978 }, { k: 'radio', x: 2620, up: 46, tag: 'radio' }],
        enemies: [E('rifle', 1720, { patrol: [1700, 1840] }), E('rifle', 2010, { patrol: [1990, 2100] }), E('rifle', 2200, { patrol: [2140, 2420] }), E('rifle', 2760, { on: 'h1', patrol: [2670, 2850] }), E('rifle', 3010), E('rifle', 3180, { on: 't1' })] }],
      stars: { acc: 60, elite: { t: 'time', v: 90, text: 'Clear it in under 90 seconds' } }
    },
    {
      name: 'Abandoned Military Base', place: 'Camp Ozymand', env: ENV.afternoon, seed: 22, world: 3700, wind: { x: 2, y: 1.6, gust: 0.4 }, fog: 0.05,
      brief: 'Fight your way through a bombed-out base. Climb the ruin to recover the map case, clear the squatters from its windows and rooftops, then fall back.',
      note: 'The perimeter wall hides some targets from ground level. Take the high floor to see over it.',
      walk: [[0, 0], [300, 0], [450, 78], [700, 78], [850, 0], [960, 0]], start: 150,
      props: [cover(235), P('parapet', 690, { pc: true, w: 26, h: 44, up: 78 }), cover(905), P('wall', 1560, { w: 26, h: 78 }), P('ruin', 1980, { w: 300, h: 190, id: 'r1' }), P('hangar', 2560, { w: 340, h: 170 }), P('barrier', 1760), P('crates', 2330), P('wreck', 1680), P('hut', 3080, { w: 230, h: 120, id: 'h1' }), P('sandbag', 2860), P('sandbag', 3280), P('fence', 3480, { w: 200 })],
      phases: [
        { radio: 'The map case is on the upper floor. Sentries are awake, so move between cover.', objs: [{ t: 'reach', x: 575, text: 'Recover the map case upstairs', icon: 'case' }, { t: 'kill', tag: 'sentry', n: 2, text: 'Eliminate the sentries' }],
          enemies: [E('rifle', 1800, { patrol: [1780, 1900], tag: 'sentry' }), E('rifle', 2380, { patrol: [2360, 2480], tag: 'sentry' })] },
        { radio: 'They know someone is here. Check the windows and the roofline.', objs: [{ t: 'kill', tag: 'squat', n: 5, text: 'Clear the base' }],
          enemies: [E('rifle', 1915, { win: 'r1', wi: 0, tag: 'squat' }), E('rifle', 2045, { win: 'r1', wi: 1, tag: 'squat' }), E('rifle', 2700, { patrol: [2600, 2840], tag: 'squat' }), E('rifle', 3080, { on: 'h1', patrol: [3000, 3160], tag: 'squat' }), E('heavy', 3330, { patrol: [3300, 3420], tag: 'squat' })] },
        { radio: 'Base is clear. Get back to the start point for pickup.', objs: [{ t: 'reach', x: 110, text: 'Return to the extraction point', icon: 'exit' }] }
      ],
      stars: { acc: 60, elite: { t: 'hp', v: 65, text: 'Finish with 65% health' } }
    },
    {
      name: 'Desert Watchtower', extra: 3, place: 'The Three Sisters', env: ENV.golden, seed: 31, world: 3900, wind: { x: 1, y: -2.2, gust: 0.4 }, fog: 0,
      brief: 'Three towers watch the valley and every guard wears a plate carrier. Body shots will not stop them. Clear the towers, then take the colonel before he runs.',
      note: 'Only headshots drop plated guards. If the alarm sounds, the colonel runs for the east road.',
      props: [cover(330), cover(610), cover(840), P('tower', 1850, { h: 190, id: 't1' }), P('tower', 2520, { h: 215, id: 't2' }), P('tower', 3250, { h: 235, id: 't3' }), P('sandbag', 2160), P('tent', 2820), P('hut', 2980, { w: 200, h: 112 }), P('crates', 2660), P('sandbag', 3420), P('rock', 1540, { w: 120, h: 32, soft: true }), P('palm', 2280), P('flag', 3090)],
      phases: [
        { radio: 'One guard per tower, all plated. Heads only.', objs: [{ t: 'kill', tag: 'tower', n: 3, text: 'Headshot the tower guards' }],
          enemies: [E('plate', 1850, { on: 't1', tag: 'tower' }), E('plate', 2520, { on: 't2', tag: 'tower' }), E('plate', 3250, { on: 't3', tag: 'tower' })] },
        { radio: 'The colonel is out to inspect the line. Plated escort. Do not let him reach the road.', objs: [{ t: 'kill', tag: 'hvt', n: 1, text: 'Eliminate the colonel' }, { t: 'kill', tag: 'escort', n: 2, text: 'Eliminate the escort' }],
          enemies: [E('officer', 2900, { patrol: [2500, 3000], tag: 'hvt', flee: true, plated: true }), E('plate', 2200, { patrol: [2185, 2400], tag: 'escort' }), E('plate', 3440, { patrol: [3080, 3440], tag: 'escort' })] }
      ],
      stars: { acc: 60, elite: { t: 'heads', v: 5, text: 'Land 5 headshots' } }
    },
    {
      name: 'Night Operations', place: 'Depot Nightjar', env: ENV.night, seed: 44, world: 3800, wind: { x: -1, y: 1.8, gust: 0.4 }, fog: 0.05, nvg: true,
      brief: 'The depot sleeps under two searchlights. Cut the power, then clear the compound in the dark.',
      note: 'Night vision works inside the scope. Stay out of the beams or stay behind cover.',
      props: [cover(320), cover(580), cover(830), P('tower', 1950, { h: 180, id: 't1' }), P('tower', 3150, { h: 205, id: 't2' }), P('hangar', 2540, { w: 330, h: 160 }), P('truck', 2130), P('sandbag', 1700), P('sandbag', 2320), P('hut', 2880, { w: 210, h: 116, id: 'h1' }), P('sandbag', 3010), P('lamp', 2250), P('lamp', 2760), P('fence', 3450, { w: 260 }), P('crates', 3110)],
      phases: [
        { radio: 'Two searchlights, one generator behind the hangar. Kill the power first.', objs: [{ t: 'destroy', tag: 'power', n: 1, text: 'Destroy the generator' }],
          lights: [{ on: 't1', rate: 0.42, phase: 0 }, { on: 't2', rate: 0.33, phase: 2.2 }], things: [{ k: 'generator', x: 2790, up: 8, tag: 'power' }],
          enemies: [E('rifle', 1950, { on: 't1', tag: 'g' }), E('rifle', 3150, { on: 't2', tag: 'g' }), E('rifle', 1740, { patrol: [1725, 1900], tag: 'g' }), E('rifle', 2360, { patrol: [2340, 2620], tag: 'g' }), E('rifle', 2880, { on: 'h1', patrol: [2810, 2950], tag: 'g' }), E('heavy', 3050, { patrol: [3035, 3260], tag: 'g' })] },
        { radio: 'Lights out. They cannot see you now. Finish the job.', objs: [{ t: 'kill', tag: 'g', n: 6, text: 'Clear the depot' }] }
      ],
      stars: { acc: 60, elite: { t: 'hp', v: 60, text: 'Finish with 60% health' } }
    },
    {
      name: 'Hidden Enemy Camp', extra: 4, place: 'Scorpion Canyon', env: ENV.canyon, seed: 57, world: 4000, wind: { x: 2, y: -2.4, gust: 0.5 }, fog: 0.08, aware: 1.05,
      brief: 'A camouflaged camp is dug into the canyon floor. Find seven hidden fighters and burn their ammunition. They are watching for you.',
      note: 'Sweep slowly with the scope. Holding the reticle on a hidden fighter marks them on the map.',
      props: [cover(300), cover(560), cover(820), P('camonet', 1900, { w: 200 }), P('rock', 1650, { w: 90, h: 42 }), P('rock', 2180, { w: 100, h: 44 }), P('camonet', 2480, { w: 230 }), P('rock', 2720, { w: 84, h: 40 }), P('tent', 2950, { camo: true }), P('rock', 3180, { w: 110, h: 46 }), P('camonet', 3420, { w: 210 }), P('rock', 3650, { w: 90, h: 42 }), P('crates', 2560), P('palm', 1420), P('wreck', 2310)],
      phases: [{ radio: 'Seven fighters under camouflage. If one of them spots you, the whole canyon will know.', objs: [{ t: 'kill', tag: 'camo', n: 7, text: 'Find and eliminate the fighters' }, { t: 'destroy', tag: 'cache', n: 1, text: 'Destroy the ammunition cache' }],
        things: [{ k: 'ammo', x: 3040, tag: 'cache' }], pickups: [{ k: 'med', x: 160 }, { k: 'med', x: 690 }],
        enemies: [E('camo', 1712, { tag: 'camo' }), E('camo', 1930, { tag: 'camo', low: true }), E('camo', 2245, { tag: 'camo', patrol: [2240, 2330] }), E('camo', 2500, { tag: 'camo', low: true }), E('camo', 2780, { tag: 'camo', patrol: [2775, 2900] }), E('camosniper', 3250, { tag: 'camo' }), E('camo', 3440, { tag: 'camo', patrol: [3380, 3560] })] }],
      reinforce: { delay: 14, enemies: [E('rifle', 3990, { to: 2790 }), E('rifle', 4040, { to: 3260 })] },
      stars: { acc: 65, elite: { t: 'alarm', text: 'Never raise the alarm' } }
    },
    {
      name: 'Extreme Sandstorm', place: 'The Devil\u2019s Anvil', env: ENV.darkstorm, seed: 66, world: 4100, wind: { x: -3, y: 4.2, gust: 0.9, flip: true }, fog: 0.52, fogGust: 0.36,
      brief: 'The worst storm in a decade covers a weapons convoy. Clear the road crew, then stop three trucks before they cross the flats.',
      note: 'The wind changes direction, so check the arrow before every shot. Hit the driver or the fuel tank.',
      props: [cover(320), cover(590), cover(840), P('sandbag', 1700), P('wreck', 1860), P('barrier', 2100), P('hut', 2380, { w: 220, h: 116, id: 'h1' }), P('sandbag', 2640), P('tent', 2860), P('barrier', 3050), P('tower', 3300, { h: 160, id: 't1' }), P('sandbag', 3520), P('rock', 1480, { w: 100, h: 30, soft: true })],
      phases: [
        { radio: 'Road crew first. You will only get seconds of clear air at a time.', objs: [{ t: 'kill', tag: 'crew', n: 6, text: 'Eliminate the road crew' }], pickups: [{ k: 'med', x: 200 }],
          enemies: [E('rifle', 1760, { patrol: [1735, 1840], tag: 'crew' }), E('rifle', 2150, { patrol: [2130, 2260], tag: 'crew' }), E('rifle', 2380, { on: 'h1', patrol: [2310, 2450], tag: 'crew' }), E('heavy', 2700, { patrol: [2680, 2800], tag: 'crew' }), E('rifle', 3110, { patrol: [3090, 3220], tag: 'crew' }), E('sniper', 3300, { on: 't1', tag: 'crew' })] },
        { radio: 'Convoy coming through the dust from the east. Three trucks. Stop all of them.', objs: [{ t: 'truck', n: 3, text: 'Stop the convoy' }], pickups: [{ k: 'ammo', x: 470 }],
          trucks: [{ at: 2, speed: 52 }, { at: 13, speed: 58 }, { at: 24, speed: 64 }] }
      ],
      stars: { acc: 60, elite: { t: 'hp', v: 50, text: 'Finish with 50% health' } }
    },
    {
      name: 'Enemy Stronghold', place: 'Fort Basilisk', env: ENV.dusk, seed: 73, world: 4300, wind: { x: 2, y: -3.2, gust: 0.6 }, fog: 0.08,
      brief: 'Break the fortress in stages. Silence its radio mast and power, strip its defences, kill the commander, then get out alive.',
      note: 'Rocket crews aim at where you are standing. When you see the warning, leave that cover.',
      props: [cover(210), cover(430), cover(640), cover(850), P('hesco', 1760, { w: 80, h: 46 }), P('tower', 1960, { h: 185, id: 't1' }), P('bunker', 2300, { w: 260, h: 96, id: 'b1' }), P('antenna', 2560), P('hesco', 2720, { w: 80, h: 46 }), P('tent', 2900), P('hut', 3140, { w: 260, h: 134, id: 'h1' }), P('hesco', 3380, { w: 80, h: 46 }), P('tower', 3600, { h: 215, id: 't2' }), P('truck', 3480), P('sandbag', 2060), P('lamp', 2460), P('lamp', 3000), P('flag', 3300), P('fence', 3900, { w: 300 })],
      phases: [
        { radio: 'Radio mast and generator first. No calls, no lights.', objs: [{ t: 'destroy', tag: 'mast', n: 1, text: 'Destroy the mast relay' }, { t: 'destroy', tag: 'power', n: 1, text: 'Destroy the generator' }],
          things: [{ k: 'radio', x: 2560, up: 52, tag: 'mast' }, { k: 'generator', x: 2640, up: 8, tag: 'power' }], lights: [{ on: 't1', rate: 0.5, phase: 1 }], pickups: [{ k: 'med', x: 90 }],
          enemies: [E('sniper', 1960, { on: 't1', tag: 'def' }), E('rifle', 2150, { patrol: [2130, 2230], tag: 'def' }), E('rifle', 2300, { on: 'b1', patrol: [2210, 2390], tag: 'def' }), E('heavy', 2790, { patrol: [2775, 2880], tag: 'def' })] },
        { radio: 'Now strip the defences. Snipers in the towers, armour on the ground.', objs: [{ t: 'kill', tag: 'def', n: 7, text: 'Eliminate the defenders' }], pickups: [{ k: 'ammo', x: 320 }, { k: 'med', x: 740 }],
          enemies: [E('sniper', 3600, { on: 't2', tag: 'def' }), E('rpg', 3140, { on: 'h1', patrol: [3060, 3220], tag: 'def' }), E('rifle', 4000, { to: 3440, tag: 'def' })] },
        { radio: 'The commander is making a break for it. Take the shot!', objs: [{ t: 'kill', tag: 'hvt', n: 1, text: 'Eliminate the commander' }],
          enemies: [E('officer', 2420, { tag: 'hvt', runner: true, plated: false }), E('rifle', 4050, { to: 2780 })] },
        { radio: 'Target down. Whole garrison is awake. Get to the extraction point!', objs: [{ t: 'reach', x: 70, text: 'Reach the extraction point', icon: 'exit' }], enemies: [E('rifle', 4060, { to: 2160 })] }
      ],
      stars: { acc: 60, elite: { t: 'hp', v: 45, text: 'Finish with 45% health' } }
    },
    {
      name: 'Ultimate Desert Sniper', place: 'Last Light Ridge', env: ENV.crimson, seed: 91, world: 4400, wind: { x: 3, y: 3.4, gust: 0.8, flip: true }, fog: 0.1, fogGust: 0.12,
      brief: 'Your position is known and the warlord is throwing everything at the ridge. Hold until sundown, win the sniper duel, then bring down his gunship.',
      note: 'Change cover often. The gunship is armoured, so hit the engine under the rotor or the cockpit glass.',
      props: [cover(200), cover(410), cover(630), cover(850), P('wreck', 1620), P('sandbag', 1800), P('barrier', 2020), P('ruin', 2330, { w: 280, h: 180, id: 'r1' }), P('hesco', 2560, { w: 80, h: 46 }), P('rock', 2820, { w: 100, h: 44 }), P('tower', 3080, { h: 200, id: 't1' }), P('sandbag', 3300), P('ruin', 3620, { w: 260, h: 200, id: 'r2' }), P('barrier', 3860), P('lamp', 2200), P('palm', 1440)],
      phases: [
        { radio: 'They are coming up the valley. Hold the ridge until the light goes.', objs: [{ t: 'survive', sec: 70, text: 'Hold the ridge' }], alert: true, pickups: [{ k: 'med', x: 90 }, { k: 'ammo', x: 520 }],
          enemies: [E('rifle', 2700, { to: 1860 }), E('rifle', 3000, { to: 2080 }), E('rifle', 3300, { at: 7, to: 2620 }), E('heavy', 3500, { at: 15, to: 2090 }), E('rifle', 3700, { at: 22, to: 2900 }), E('rpg', 4000, { at: 28, to: 3360 }), E('rifle', 3700, { at: 36, to: 1870 }), E('rifle', 3700, { at: 41, to: 2060 }), E('sniper', 4000, { at: 47, to: 2910 }), E('heavy', 3800, { at: 54, to: 2300 })] },
        { radio: 'Counter-snipers. Two of them. Look for the glint in the windows.', objs: [{ t: 'kill', tag: 'duel', n: 2, text: 'Win the sniper duel' }], pickups: [{ k: 'med', x: 740 }],
          enemies: [E('sniper', 2270, { win: 'r1', wi: 0, tag: 'duel' }), E('sniper', 3680, { win: 'r2', wi: 1, tag: 'duel' }), E('rifle', 4000, { at: 4, to: 2080 }), E('heavy', 4000, { at: 8, to: 2560 })] },
        { radio: 'Gunship inbound! The warlord is on board. Bring it down.', objs: [{ t: 'heli', n: 1, text: 'Shoot down the gunship' }], pickups: [{ k: 'ammo', x: 300 }, { k: 'med', x: 520 }], heli: true,
          enemies: [E('rifle', 4000, { at: 9, to: 1860 }), E('rpg', 4000, { at: 14, to: 2910 }), E('rifle', 4000, { at: 20, to: 2620 })] }
      ],
      stars: { acc: 55, elite: { t: 'hp', v: 40, text: 'Finish with 40% health' } }
    }
  ];

  LEVELS.forEach((def, i) => { def.id = i + 1; def.diff = DS.difficulty(i + 1); });
  DS.ENV = ENV;
  DS.LEVELS = LEVELS;

  /** Quiet scene behind the main menu. */
  DS.MENU_SCENE = {
    id: 0, name: '', env: Object.assign({}, ENV.golden, { sun: Object.assign({}, ENV.golden.sun, { x: 0.8, y: 0.1 }) }), seed: 31, world: 3900, wind: { x: 1, y: 0, gust: 0.3 }, fog: 0, diff: DS.difficulty(1), start: 860,
    props: [cover(905), P('tower', 1850, { h: 190 }), P('tower', 2520, { h: 215 }), P('tent', 2820), P('hut', 2100, { w: 200, h: 112 }), P('palm', 1330), P('palm', 1420), P('rock', 1040, { w: 120, h: 32, soft: true })],
    phases: [{ objs: [{ t: 'none' }] }], stars: { acc: 0, elite: { t: 'hp', v: 0, text: '' } }
  };
})(typeof window !== 'undefined' ? window : globalThis);
