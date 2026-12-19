// WF-7 W2-B07 — W2-S1-03 (merged W4-S3-02, W4-S2-10, W4-S5-13, W6-S4-10):
// Bounded <=18 pale aqua droplets per clear (<=0.62 peak alpha, rim-contained, local-break onset),
// odd-index Lite tufa & vent indication, hard MAX_FX=180 ceiling, 7-era accents, and >=36 Springs win puffs.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B07_SHOTS_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function parseRows(rows) {
  const b = EMPTY();
  rows.forEach((line, r) => {
    for (let c = 0; c < 9; c++) b[r * 9 + c] = Number(line[c]);
  });
  return b;
}

const FOUR_VENTS_33 = [
  '183456120',
  '000000000',
  '345682340',
  '000000000',
  '561234860',
  '000000008',
  '000000001',
  '000000001',
  '000000001',
];

const MIXED_33 = [
  '177776120',
  '000000000',
  '345812340',
  '000000000',
  '561234560',
  '000000002',
  '000000002',
  '000000002',
  '000000002',
];

function crossingTopLeft() {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  for (let r = 1; r < 9; r++) b[r * 9] = 1 + (r % 6);
  return b;
}

function crossingBottomRight() {
  const b = EMPTY();
  for (let c = 0; c < 8; c++) b[8 * 9 + c] = 1 + (c % 6);
  for (let r = 0; r < 8; r++) b[r * 9 + 8] = 1 + (r % 6);
  return b;
}

function control9NonBonus() {
  const b = EMPTY();
  for (let c = 0; c < 8; c++) b[c] = 1 + (c % 6);
  b[80] = 1; // prevents empty-board bonus -> 1 + 18*1*4 = 73 pts at heat 12
  return b;
}

async function runClearWorkload(page, { mode, board, tray, heat, score, groups, placed, slot, r, c, effects, motion, sound = false }) {
  return page.evaluate((cfg) => {
    setSetting('effects', cfg.effects);
    setSetting('motion', cfg.motion);
    setSetting('sound', cfg.sound);
    newGame({ mode: cfg.mode });
    window.__game.setState({
      board: cfg.board.slice(),
      tray: cfg.tray.map(id => (id ? { id } : null)),
      score: cfg.score,
      heat: cfg.heat,
      groups: cfg.groups,
      placed: cfg.placed,
      springs: 0,
      clearRun: 0,
      boilHold: cfg.heat >= 12 ? 1 : 0,
    });
    // Warm canonical tile sprites at the active setting/DPR before measuring clear-burst allocations.
    draw(performance.now());
    const spritesBefore = PERF.spriteAllocs;
    const emitted = [];
    const origAddFx = addFx;
    addFx = (f) => {
      const out = origAddFx(f);
      emitted.push({
        type: out.type,
        code: out.code,
        cellIdx: out.cellIdx,
        delay: out.delay || 0,
        t0: out.t0,
        x: out.x,
        y: out.y,
        vent: !!out.vent,
        plank: !!out.plank,
      });
      return out;
    };
    let res;
    try {
      res = doPlace(cfg.slot, cfg.r, cfg.c);
    } finally {
      addFx = origAddFx;
    }
    const flash = FX.find(f => f.type === 'flash') || null;
    const fxAfter = FX.length;
    const drops = emitted.filter(e => e.type === 'drop');
    const shards = emitted.filter(e => e.type === 'shard');
    const steams = emitted.filter(e => e.type === 'steam');
    const pc = res.at || [cfg.r, cfg.c];
    const antic = (!reducedMotion() && (res.G >= 2 || res.bonus)) ? 42 : 0;

    // Verify no drop or shard starts before its own cleared cell's local break time.
    let earlyDrops = 0, earlyShards = 0;
    const b = LAY.board, cell = b.cell;
    const cellFromXY = (x, y) => {
      const cc = Math.max(0, Math.min(8, Math.floor((x - b.gx) / cell)));
      const rr = Math.max(0, Math.min(8, Math.floor((y - b.gy) / cell)));
      return rr * 9 + cc;
    };
    const codeByIdx = new Map((res.cleared || []).map(x => [x.i, x.code]));
    const minBreakOf = idx => {
      const d = Math.min(0.25, (Math.abs(idx % 9 - pc[1]) + Math.abs(Math.floor(idx / 9) - pc[0])) * 0.03);
      const code = codeByIdx.get(idx) || 1;
      const breakFrac = code === 8 ? 0.22 : 0.14;
      return antic + Math.floor((d + breakFrac * (1 - d)) * 620);
    };
    for (const d of drops) {
      const idx = d.cellIdx != null ? d.cellIdx : cellFromXY(d.x, d.y);
      if (d.delay < minBreakOf(idx) - 1) earlyDrops++;
    }
    for (const sh of shards) {
      const idx = sh.cellIdx != null ? sh.cellIdx : cellFromXY(sh.x, sh.y);
      if (sh.delay < minBreakOf(idx) - 1) earlyShards++;
    }

    // Sample drawFx across the full flight of droplets (16 time slices from +40ms to +760ms) to measure
    // exact max rendered drop opacity, fill color, and board-rim containment!
    let maxDropAlpha = 0, outsideRimDrops = 0, dropEllipses = 0, whiteDrops = 0;
    const origEllipse = ctx.ellipse.bind(ctx);
    const baseT = flash ? flash.t0 : performance.now();
    ctx.ellipse = function (...args) {
      dropEllipses++;
      const al = ctx.globalAlpha;
      if (al > maxDropAlpha) maxDropAlpha = al;
      const fs = String(ctx.fillStyle || '').toLowerCase();
      if (fs === '#ffffff' || fs === 'rgb(255, 255, 255)') whiteDrops++;
      // Extract rendered screen-space center from current transform (accounts for DPR)
      const m = ctx.getTransform();
      const px = m.e / DPR, py = m.f / DPR;
      if (px < b.x - 0.5 || px > b.x + b.size + 0.5 || py < b.y - 0.5 || py > b.y + b.size + 0.5) outsideRimDrops++;
      return origEllipse(...args);
    };
    try {
      for (const dt of [60, 100, 140, 180, 220, 260, 320, 380, 440, 520, 620, 720]) {
        UI.fxFrozen = baseT + dt;
        draw(baseT + dt);
      }
    } finally {
      UI.fxFrozen = null;
      ctx.ellipse = origEllipse;
    }

    // Check drop arm coverage (distinct rows/cols represented) and odd-index tufa/vent coverage.
    const dropCells = drops.map(d => d.cellIdx != null ? d.cellIdx : cellFromXY(d.x, d.y));
    const dropRows = [...new Set(dropCells.map(i => Math.floor(i / 9)))];
    const dropCols = [...new Set(dropCells.map(i => i % 9))];
    const tufaCleared = (res.cleared || []).filter(x => x.code === 7).map(x => x.i);
    const ventCleared = (res.cleared || []).filter(x => x.code === 8).map(x => x.i);
    const tufaShardCells = new Set(shards.filter(s => s.code === 7).map(s => s.cellIdx != null ? s.cellIdx : cellFromXY(s.x, s.y)));
    const ventSteamCells = new Set(steams.filter(s => s.vent).map(s => s.cellIdx != null ? s.cellIdx : cellFromXY(s.x, s.y)));

    return {
      ok: !!res.ok,
      G: res.G || 0,
      points: res.points || 0,
      clearedCount: (res.cleared || []).length,
      o9Fits: fitsAnywhere(S.board, 'o9'),
      dropCount: drops.length,
      shardCount: shards.length,
      steamCount: steams.length,
      fxAfter,
      earlyDrops,
      earlyShards,
      maxDropAlpha: +maxDropAlpha.toFixed(4),
      outsideRimDrops,
      dropEllipses,
      whiteDrops,
      dropRows,
      dropCols,
      tufaCleared,
      tufaMissingShards: tufaCleared.filter(i => !tufaShardCells.has(i)),
      ventCleared,
      ventMissingSteam: ventCleared.filter(i => !ventSteamCells.has(i)),
      flashStatic: !!(flash && flash.staticOnly),
      flashCells: flash ? flash.cells.length : 0,
      spriteDelta: PERF.spriteAllocs - spritesBefore,
      spriteCount: spriteCache.size,
    };
  }, { mode, board, tray, heat, score, groups, placed, slot, r, c, effects, motion, sound });
}

export const tests = [
  {
    name: 'W2-S1-03 (vfx-spray-union, clear_spray_budget, ceramic-spray-budget, tb-w4s2-spray-budget, thermal_audio_water_budget, spray-budget): all 4 verified workloads + bottom-row mirror enforce <=18 drops, <=0.62 alpha, rim containment, local-break timing, and Lite odd-index material parity',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);

      const cases = [
        { tag: '9-ctrl', mode: 'classic', board: control9NonBonus(), tray: ['o1', 'o4', 'i2h'], heat: 12, score: 0, groups: 0, placed: 0, slot: 0, r: 0, c: 8, wantG: 1, wantPts: 73, wantClr: 9, bothArms: false },
        { tag: '17-cross', mode: 'classic', board: crossingTopLeft(), tray: ['o1', 'i2h', 'o4'], heat: 3, score: 480, groups: 12, placed: 40, slot: 0, r: 0, c: 0, wantG: 2, wantPts: 838, wantClr: 17, bothArms: true },
        { tag: '17-mirror', mode: 'classic', board: crossingBottomRight(), tray: ['o1', 'i2h', 'o4'], heat: 3, score: 480, groups: 12, placed: 40, slot: 0, r: 8, c: 8, wantG: 2, wantPts: 838, wantClr: 17, bothArms: true },
        { tag: '33-4vent', mode: 'springs', board: parseRows(FOUR_VENTS_33), tray: ['i5v', 'o1', 'o9'], heat: 12, score: 0, groups: 0, placed: 0, slot: 0, r: 0, c: 8, wantG: 4, wantPts: 2997, wantClr: 33, bothArms: true, checkO9: true },
        { tag: '33-mixed', mode: 'springs', board: parseRows(MIXED_33), tray: ['i5v', 'o1', 'o9'], heat: 12, score: 0, groups: 0, placed: 0, slot: 0, r: 0, c: 8, wantG: 4, wantPts: 2837, wantClr: 33, bothArms: true, checkO9: true },
      ];

      for (const cs of cases) {
        for (const [effects, motion] of [['full', 'full'], ['lite', 'full'], ['full', 'reduced']]) {
          const r = await runClearWorkload(p, { ...cs, effects, motion, sound: false });
          const lbl = `${cs.tag} (${effects}/${motion})`;
          t.equal([r.ok, r.G, r.points, r.clearedCount], [true, cs.wantG, cs.wantPts, cs.wantClr], `${lbl}: verified workload gain & union`);
          if (cs.checkO9) t.equal(r.o9Fits, true, `${lbl}: o9 still playable`);
          t.expect(r.fxAfter <= 180, `${lbl}: active FX ${r.fxAfter} <= 180`);
          t.equal(r.spriteDelta, 0, `${lbl}: +0 warm sprite allocations`);
          t.expect(r.spriteCount <= 22, `${lbl}: spriteCache ${r.spriteCount} <= 22`);

          if (motion === 'reduced') {
            t.equal([r.dropCount, r.dropEllipses, r.shardCount, r.steamCount], [0, 0, 0, 0], `${lbl}: zero spray/travel under reduced motion`);
            t.equal([r.flashStatic, r.flashCells], [true, cs.wantClr], `${lbl}: static material & group confirmation preserved`);
          } else {
            t.expect(r.dropCount > 0 && r.dropCount <= 18, `${lbl}: drops emitted ${r.dropCount} in 1..18`);
            t.expect(r.maxDropAlpha > 0 && r.maxDropAlpha <= 0.6201, `${lbl}: peak drop alpha ${r.maxDropAlpha} <= 0.62`);
            t.equal(r.whiteDrops, 0, `${lbl}: zero #FFFFFF droplets`);
            t.equal(r.outsideRimDrops, 0, `${lbl}: zero droplets outside board rim onto HUD/tray`);
            t.equal(r.earlyDrops, 0, `${lbl}: zero drops emitted before local cell fracture onset`);
            t.equal(r.earlyShards, 0, `${lbl}: zero shards emitted before local cell fracture onset`);
            if (cs.bothArms) {
              t.expect(r.dropRows.length >= 2 && r.dropCols.length >= 2, `${lbl}: drops cover both arms (rows=${r.dropRows.length}, cols=${r.dropCols.length})`);
            }
            if (r.tufaCleared.length) {
              t.equal(r.tufaMissingShards, [], `${lbl}: every cleared tufa (including odd indices in Lite) emits crumble shard`);
            }
            if (r.ventCleared.length) {
              t.equal(r.ventMissingSteam, [], `${lbl}: every cleared vent (including odd indices in Lite) emits vent steam`);
            }
          }
        }
      }

      // Capture matched Full & Reduced burst frames of the 17-cell crossing for visual inspection.
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: crossingTopLeft(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, heat: 3, groups: 12, placed: 40 });
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'freezeFx', 220);
      await saveShot(t, 's103-17cross-full-220ms');
      await t.game('act', 'unfreezeFx');

      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: crossingTopLeft(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, heat: 3, groups: 12, placed: 40 });
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'freezeFx', 60);
      await saveShot(t, 's103-17cross-reduced-60ms');
      await t.game('act', 'unfreezeFx');
    },
  },
  {
    name: 'W2-S1-03 (spray-budget & ceramic-spray-budget): hard MAX_FX=180 ceiling under protected-only flood, 7 era accents intact, and ordinary full Springs victory keeps >=36 puffs',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'full');

      // 1. Hard MAX_FX=180 ceiling even under a protected-only flood (210 non-tertiary flashes/beams).
      await t.game('newGame', { mode: 'classic' });
      const flood = await p.evaluate(() => {
        FX.length = 0;
        for (let k = 0; k < 210; k++) {
          addFx({ type: 'ripple', g: { type: 'row', i: k % 9 }, x: 100, y: 100, dur: 900, r: 50, tag: k });
        }
        return { len: FX.length, newestTag: FX[FX.length - 1]?.tag };
      });
      t.equal(flood.len, 180, 'protected-only flood stays strictly capped at MAX_FX=180');
      t.equal(flood.newestTag, 209, 'newest primary read survives protected flood eviction');

      // 2. Ordinary full Springs victory keeps >=36 winSteam puffs and stays <=180 FX.
      await t.game('newGame', { mode: 'springs' });
      const bWin = EMPTY();
      for (let c = 1; c < 9; c++) bWin[c] = 1;
      bWin[5] = 8;
      await t.game('setState', { board: bWin, springs: 46, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }] });
      await t.game('act', 'place', 0, 0, 0);
      const winFx = await p.evaluate(() => ({
        won: S.won,
        total: FX.length,
        steam: FX.filter(f => f.type === 'steam').length,
        drops: FX.filter(f => f.type === 'drop').length,
      }));
      t.equal(winFx.won, true, 'Springs 47/47 wins');
      t.expect(winFx.steam >= 36, `ordinary full Springs victory preserves >=36 steam puffs (${winFx.steam})`);
      t.expect(winFx.total <= 180 && winFx.drops <= 18, `Springs win stays within caps (total=${winFx.total}, drops=${winFx.drops})`);

      // 3. All 7 era accents survive (7 distinct ripple tints, Roaring flicker, Frontier planks).
      const eraSummary = await p.evaluate(() => {
        const out = {};
        const origRand = Math.random;
        Math.random = () => 0.1;
        try {
          for (const [era, id] of [[0, 'ancient'], [1, 'frontier'], [2, 'gilded-spa'], [3, 'roaring'], [4, 'midcentury'], [5, 'revival'], [6, 'modern']]) {
            newGame({ mode: 'classic' });
            const bd = new Array(81).fill(0);
            for (let c = 0; c < 8; c++) bd[c] = 1;
            window.__game.setState({ board: bd, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 0, heat: 3, placed: 5, era });
            doPlace(0, 0, 8);
            const rip = FX.find(f => f.type === 'ripple');
            const beam = FX.find(f => f.type === 'beam');
            const shards = FX.filter(f => f.type === 'shard');
            const drops = FX.filter(f => f.type === 'drop');
            out[id] = {
              rip: rip?.tint || '',
              beam: beam?.tint || '',
              flicker: !!rip?.flicker,
              anyPlank: shards.some(s => s.plank),
              drops: drops.length,
            };
          }
        } finally {
          Math.random = origRand;
        }
        return out;
      });
      t.equal(new Set(Object.values(eraSummary).map(v => v.rip)).size, 7, '7 distinct era ripple tints survive');
      t.equal(Object.keys(eraSummary).filter(k => eraSummary[k].flicker), ['roaring'], 'Roaring marquee flicker survives');
      t.equal(Object.keys(eraSummary).filter(k => eraSummary[k].anyPlank), ['frontier'], 'Frontier timber planks survive');
      for (const [id, v] of Object.entries(eraSummary)) {
        t.expect(v.drops > 0 && v.drops <= 18, `era ${id}: drops ${v.drops} in 1..18`);
      }
    },
  },
];
