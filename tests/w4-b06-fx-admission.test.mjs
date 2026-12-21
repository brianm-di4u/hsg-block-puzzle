// WF-7 W4-B06 — W3-S5-10 (merging W4-S1-10, W6-S6-18):
// Enforce strict MAX_FX=180 admission ceiling even under all-protected floods, prune expired &
// coalesce superseded primary effects before eviction, protect >=36 normal full winSteam() puffs
// and latest actionable gain/materials/arms/next-aim across Full/Lite/Reduced and sound on/muted.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const OUT_DIR = process.env.W4_B06_OUT_DIR || '';

function saveTrace(t, name, data) {
  const dir = OUT_DIR ? path.join(OUT_DIR, 'traces') : t.shotDir;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2));
}

async function saveFrame(t, name) {
  const dir = OUT_DIR ? path.join(OUT_DIR, 'frames', t.viewport) : t.shotDir;
  fs.mkdirSync(dir, { recursive: true });
  const outPath = path.join(dir, name);
  await t.page.screenshot({ path: outPath });
  return outPath;
}

function parseRows(rows) {
  const b = EMPTY();
  rows.forEach((line, r) => {
    for (let c = 0; c < 9; c++) b[r * 9 + c] = Number(line[c]);
  });
  return b;
}

function crossingBoard() {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  for (let r = 1; r < 9; r++) b[r * 9] = 1 + ((r + 2) % 6);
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

function springsWinBoard() {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  b[5] = 8;
  return b;
}

export const tests = [
  {
    name: 'W3-S5-10 thermal_pool_admission & tbqa_effect_cap: mixed flood, 181-popup & 181-keep floods, expired pruning, fresh crossing + immediate aim, and >=36 winSteam puffs',
    async run(t) {
      const p = t.page;
      await t.seed(321);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'hideToast');
      await p.waitForFunction(() => window.__game.isIdle() && !tileArtPending(), null, { timeout: 10000 });
      await p.evaluate(() => { warmSprites(); draw(performance.now()); });

      const report = await p.evaluate(async (crossBoard) => {
        const snapStats = () => {
          const st = window.__game.act('perf').fxStats || null;
          return st ? { ...st } : null;
        };
        const diffStats = (a, b) => (!a || !b ? null : {
          emitted: b.emitted - a.emitted,
          admitted: b.admitted - a.admitted,
          expired: b.expired - a.expired,
          coalesced: b.coalesced - a.coalesced,
          evicted: b.evicted - a.evicted,
          rejected: b.rejected - a.rejected,
          removed: (b.expired - a.expired) + (b.coalesced - a.coalesced) + (b.evicted - a.evicted) + (b.rejected - a.rejected),
          active: FX.length,
        });

        // Sequence 1: Existing mixed effect flood (flash + banner + 220 tertiary)
        FX.length = 0;
        const s1a = snapStats();
        const fl0 = addFx({ type: 'flash', cells: [{ i: 0, code: 1 }], dur: 3000 });
        const bn0 = addFx({ type: 'banner', text: 'Cascade!', sub: '4 groups', level: 4, dur: 3000 });
        let peak1 = FX.length;
        for (let k = 0; k < 220; k++) {
          addFx({ type: k % 3 === 0 ? 'steam' : k % 3 === 1 ? 'drop' : 'shard', code: 1, x: 100, y: 100, vx: 1, vy: -1, r: 2, s: 6, rot: 0, vr: 1, h: 40, w: 20, ph: 0, dur: 3000 });
          if (FX.length > peak1) peak1 = FX.length;
        }
        const seq1 = {
          peak: peak1,
          active: FX.length,
          retainedIds: [fl0.fxId ?? null, bn0.fxId ?? null],
          primaryKept: FX.includes(fl0) && FX.includes(bn0),
          counts: diffStats(s1a, snapStats()),
        };

        // Sequence 2: Expired-entry pruning before admission (180 expired popups + fresh addFx without draw())
        FX.length = 0;
        const s2a = snapStats();
        const past = performance.now() - 5000;
        for (let k = 0; k < 180; k++) {
          const item = addFx({ type: 'popup', text: 'exp-' + k, x: 120, y: 120, col: '#FFFFFF', size: 16, dur: 200 });
          item.t0 = past;
        }
        const liveAfterExp = addFx({ type: 'drop', x: 120, y: 120, vx: 10, vy: -10, r: 3, alpha: 0.5, dur: 800 });
        const seq2 = {
          activeAfterPrune: FX.length,
          liveDropRetained: FX.includes(liveAfterExp),
          liveDropId: liveAfterExp.fxId ?? null,
          counts: diffStats(s2a, snapStats()),
        };

        // Sequence 3: Direct primary feedback coalescing (duplicate gain, material, Valley of Vapors)
        FX.length = 0;
        const s3a = snapStats();
        const g1 = addFx({ type: 'popup', text: '+100', x: 150, y: 150, col: '#FFFFFF', size: 22, dur: 2000, gain: [[1, 'placement']] });
        const g2 = addFx({ type: 'popup', text: '+838', x: 150, y: 150, col: '#FFFFFF', size: 22, dur: 2000, gain: [[1, 'placement'], [162, 'groups'], [675, 'empty board bonus']] });
        const v1 = popup('Valley of Vapors', 150, 150, '#F7CF62', 24, { dur: 2500, rise: false, keep: true });
        const v2 = popup('Valley of Vapors', 150, 150, '#F7CF62', 24, { dur: 2500, rise: false, keep: true });
        const seq3 = {
          active: FX.length,
          gainCount: FX.filter(f => f.type === 'popup' && f.gain).length,
          gainRetainedId: FX.find(f => f.type === 'popup' && f.gain)?.fxId ?? null,
          newestGainId: g2.fxId ?? null,
          olderGainDropped: !FX.includes(g1),
          valleyCount: FX.filter(f => f.type === 'popup' && f.text === 'Valley of Vapors').length,
          valleyRetainedId: FX.find(f => f.type === 'popup' && f.text === 'Valley of Vapors')?.fxId ?? null,
          newestValleyId: v2.fxId ?? null,
          olderValleyDropped: !FX.includes(v1),
          counts: diffStats(s3a, snapStats()),
        };

        // Sequence 4: Separate synthetic 181-popup flood -> fresh 17-cell crossing + immediate aim -> winSteam()
        window.__game.setState({
          board: crossBoard.slice(),
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 480,
          heat: 3,
          bestHeat: 3,
          groups: 12,
          placed: 40,
          era: 2,
          undoLeft: 1,
        });
        FX.length = 0;
        const s4a = snapStats();
        let peakFlood = 0, lastPop = null;
        for (let k = 0; k < 181; k++) {
          lastPop = addFx({ type: 'popup', text: 'p' + k, x: 100 + (k % 5), y: 100, col: '#FFFFFF', size: 16, dur: 4000, tag: k });
          if (FX.length > peakFlood) peakFlood = FX.length;
        }
        const floodLen = FX.length;
        const floodNewestKept = FX.includes(lastPop);
        const floodNewestId = lastPop.fxId ?? null;

        // Fresh 17-cell crossing on top of the 180-popup saturated pool
        const spritesBefore = PERF.spriteAllocs;
        const sCrossA = snapStats();
        const crossRes = doPlace(0, 0, 0);
        const crossTurn = UI.turnSeq;
        const crossLen = FX.length;
        const crossGainPopups = FX.filter(f => f.type === 'popup' && f.gain);
        const crossBanners = FX.filter(f => f.type === 'banner');
        const crossBeams = FX.filter(f => f.type === 'beam' && f.turn === crossTurn);
        const crossRipples = FX.filter(f => f.type === 'ripple' && f.turn === crossTurn);
        const crossDrops = FX.filter(f => f.type === 'drop' && f.turn === crossTurn);
        const crossFlash = FX.find(f => f.type === 'flash' && f.turn === crossTurn) || null;
        const crossCounts = diffStats(sCrossA, snapStats());

        // Immediate follow-up aim during release
        UI.kbd = true;
        UI.cur = { r: 0, c: 1 };
        selectSlot(1, true);
        const aimNow = performance.now();
        const aimShake = shakeOffset(aimNow);
        const aimState = {
          sel: UI.sel,
          valid: !!(UI.ghost && UI.ghost.valid),
          r: UI.ghost ? UI.ghost.r : null,
          c: UI.ghost ? UI.ghost.c : null,
          shakeX: aimShake[0],
          shakeY: aimShake[1],
        };
        draw(aimNow);
        const spritesAfterCrossAim = PERF.spriteAllocs - spritesBefore;

        // Springs win ceremony directly on top of the saturated pool
        const sWinA = snapStats();
        winSteam();
        const winLen = FX.length;
        const winPuffs = FX.filter(f => f.type === 'steam' && f.keep);
        const winValley = FX.filter(f => f.type === 'popup' && f.text === 'Valley of Vapors');
        const winGainStill = FX.filter(f => f.type === 'popup' && f.gain);
        const winCounts = diffStats(sWinA, snapStats());

        // Sequence 5: All-keep 181-popup stress flood -> winSteam() STILL retains >=36 puffs & <=180 active
        FX.length = 0;
        let peakKeepFlood = 0, lastKeepPop = null;
        for (let k = 0; k < 181; k++) {
          lastKeepPop = addFx({ type: 'popup', text: 'kp' + k, x: 100, y: 100, col: '#FFFFFF', size: 16, dur: 4000, keep: true, tag: k });
          if (FX.length > peakKeepFlood) peakKeepFlood = FX.length;
        }
        const keepFloodLen = FX.length;
        const keepFloodNewestKept = FX.includes(lastKeepPop);
        winSteam();
        const keepWinLen = FX.length;
        const keepWinPuffs = FX.filter(f => f.type === 'steam' && f.keep).length;
        const keepWinValley = FX.filter(f => f.type === 'popup' && f.text === 'Valley of Vapors').length;

        // Sequence 6: Expiry settlement — advance draw clock past longest dur and confirm 0 active effects remain
        const maxEnd = FX.reduce((m, f) => Math.max(m, (f.t0 || 0) + (f.dur || 0)), performance.now());
        UI.fxFrozen = null;
        drawFx(maxEnd + 50);
        const settledCount = FX.length;

        return {
          hasFxStats: !!s1a,
          seq1,
          seq2,
          seq3,
          seq4: {
            peakFlood,
            floodLen,
            floodNewestKept,
            floodNewestId,
            crossOk: crossRes.ok,
            crossPts: crossRes.points,
            crossLen,
            crossGainCount: crossGainPopups.length,
            crossGainText: crossGainPopups[0]?.text || '',
            crossGainId: crossGainPopups[0]?.fxId ?? null,
            crossBannerCount: crossBanners.length,
            crossBeamCount: crossBeams.length,
            crossRippleCount: crossRipples.length,
            crossDropCount: crossDrops.length,
            crossFlashCells: crossFlash ? crossFlash.cells.length : 0,
            crossFlashId: crossFlash?.fxId ?? null,
            crossCounts,
            aimState,
            spritesAfterCrossAim,
            winLen,
            winPuffCount: winPuffs.length,
            winValleyCount: winValley.length,
            winValleyId: winValley[0]?.fxId ?? null,
            winGainCount: winGainStill.length,
            winCounts,
            totalCounts: diffStats(s4a, snapStats()),
          },
          seq5: { peakKeepFlood, keepFloodLen, keepFloodNewestKept, keepWinLen, keepWinPuffs, keepWinValley },
          seq6: { settledCount, spriteCount: spriteCache.size },
        };
      }, crossingBoard());

      t.equal(report.hasFxStats, true, 'act("perf") exposes fxStats counters');
      t.expect(report.seq1.peak <= 180 && report.seq1.active <= 180, `mixed flood bounded <=180 (peak=${report.seq1.peak}, active=${report.seq1.active})`);
      t.equal(report.seq1.primaryKept, true, 'mixed flood preserves primary flash & banner');
      t.expect(report.seq1.retainedIds.every(id => Number.isInteger(id) && id > 0), `mixed flood retains explicit primary fxIds (${report.seq1.retainedIds.join(',')})`);

      t.equal(report.seq2.activeAfterPrune, 1, `expired 180 popups pruned before admitting new drop (got active=${report.seq2.activeAfterPrune})`);
      t.equal(report.seq2.liveDropRetained, true, 'fresh drop admitted cleanly after expired-entry pruning');
      t.expect(report.seq2.counts && report.seq2.counts.expired >= 180, `expired counter records >=180 pruned entries (${report.seq2.counts?.expired})`);

      t.equal([report.seq3.gainCount, report.seq3.olderGainDropped, report.seq3.gainRetainedId === report.seq3.newestGainId], [1, true, true], 'duplicate gain popups coalesce to newest single event');
      t.equal([report.seq3.valleyCount, report.seq3.olderValleyDropped, report.seq3.valleyRetainedId === report.seq3.newestValleyId], [1, true, true], 'duplicate Valley of Vapors popups coalesce to newest single event');

      t.expect(report.seq4.peakFlood <= 180 && report.seq4.floodLen <= 180, `181-popup flood strictly <=180 (peak=${report.seq4.peakFlood}, len=${report.seq4.floodLen})`);
      t.equal(report.seq4.floodNewestKept, true, '181st popup survives protected flood');
      t.equal([report.seq4.crossOk, report.seq4.crossPts], [true, 838], 'fresh 17-cell crossing scores exact +838');
      t.expect(report.seq4.crossLen <= 180, `crossing after 181-popup flood stays <=180 (${report.seq4.crossLen})`);
      t.equal([report.seq4.crossGainCount, report.seq4.crossGainText], [1, '+838'], 'fresh crossing primary gain appears once (+838)');
      t.equal([report.seq4.crossBannerCount, report.seq4.crossBeamCount, report.seq4.crossRippleCount, report.seq4.crossFlashCells], [1, 2, 2, 17], 'fresh crossing preserves banner, both arms, and 17-cell flash');
      t.expect(report.seq4.crossDropCount > 0 && report.seq4.crossDropCount <= 18, `fresh crossing drops survive stale 181-popup pool in 1..18 (${report.seq4.crossDropCount})`);
      t.equal([report.seq4.aimState.sel, report.seq4.aimState.valid, report.seq4.aimState.shakeX, report.seq4.aimState.shakeY], [1, true, 0, 0], 'immediate follow-up aim during release is active with 0 shake');
      t.equal(report.seq4.spritesAfterCrossAim, 0, '0 warm sprite allocations during crossing + aim');
      t.expect(report.seq4.winLen <= 180, `winSteam after 181-popup flood stays <=180 (${report.seq4.winLen})`);
      t.expect(report.seq4.winPuffCount >= 36, `winSteam retains >=36 puffs even after 181-popup flood (got ${report.seq4.winPuffCount})`);
      t.equal([report.seq4.winValleyCount, report.seq4.winGainCount], [1, 1], 'winSteam keeps Valley of Vapors once and preserves crossing gain');

      t.expect(report.seq5.peakKeepFlood <= 180 && report.seq5.keepFloodLen <= 180, `181 all-keep popup flood strictly <=180 (${report.seq5.peakKeepFlood}/${report.seq5.keepFloodLen})`);
      t.equal(report.seq5.keepFloodNewestKept, true, '181st keep popup survives all-keep flood');
      t.expect(report.seq5.keepWinLen <= 180 && report.seq5.keepWinPuffs >= 36 && report.seq5.keepWinValley === 1,
        `winSteam after 181 all-keep flood retains >=36 puffs & Valley of Vapors <=180 (len=${report.seq5.keepWinLen}, puffs=${report.seq5.keepWinPuffs}, valley=${report.seq5.keepWinValley})`);

      t.equal(report.seq6.settledCount, 0, 'all effects settle cleanly to 0 after expiry');
      t.expect(report.seq6.spriteCount <= 22, `spriteCache <= 22 (${report.seq6.spriteCount})`);

      saveTrace(t, `w4-b06-pool-admission-${t.viewport}.json`, { viewport: t.viewport, report });
    },
  },
  {
    name: 'W3-S5-10 thermal_spray_budget & ceramic-protected-admission: crossing, 33-cell 4-vent & mixed, Springs 47th win across Full/Lite/Reduced & sound on/muted + overlapping saturated bursts',
    async run(t) {
      const p = t.page;
      await t.seed(77);
      await t.game('act', 'setting', 'tipsSeen', true);
      await p.waitForFunction(() => !tileArtPending(), null, { timeout: 10000 });

      const workloads = [
        {
          tag: '17-crossing',
          mode: 'classic',
          board: crossingBoard(),
          tray: ['o1', 'i2h', 'o4'],
          heat: 3, score: 480, groups: 12, placed: 40, era: 2, springs: 0,
          move: [0, 0, 0],
          aimSlot: 1, aimAt: [0, 1],
          want: { G: 2, pts: 838, clr: 17, vents: 0, stones: 0, win: false },
        },
        {
          tag: '33-4vent',
          mode: 'springs',
          board: parseRows(FOUR_VENTS_33),
          tray: ['i5v', 'o1', 'o9'],
          heat: 12, score: 0, groups: 0, placed: 0, era: 0, springs: 0,
          move: [0, 0, 8],
          aimSlot: 2, aimAt: [1, 1],
          want: { G: 4, pts: 2997, clr: 33, vents: 4, stones: 0, win: false },
        },
        {
          tag: '33-mixed',
          mode: 'springs',
          board: parseRows(MIXED_33),
          tray: ['i5v', 'o1', 'o9'],
          heat: 12, score: 0, groups: 0, placed: 0, era: 0, springs: 0,
          move: [0, 0, 8],
          aimSlot: 2, aimAt: [1, 1],
          want: { G: 4, pts: 2837, clr: 33, vents: 1, stones: 4, win: false },
        },
        {
          tag: 'springs-47-win',
          mode: 'springs',
          board: springsWinBoard(),
          tray: ['o1', 'o1', 'o1'],
          heat: 6, score: 2000, groups: 20, placed: 50, era: 0, springs: 46,
          move: [0, 0, 0],
          aimSlot: -1, aimAt: null,
          want: { G: 1, pts: null, clr: 9, vents: 1, stones: 0, win: true },
        },
      ];

      const matrix = [];
      for (const wl of workloads) {
        const modes = wl.tag === 'springs-47-win'
          ? [['full', 'full', false], ['lite', 'full', false], ['full', 'reduced', false]]
          : [['full', 'full', false], ['full', 'full', true], ['lite', 'full', false], ['full', 'reduced', false], ['full', 'reduced', true]];
        for (const [effects, motion, soundOn] of modes) {
          await t.game('act', 'setting', 'effects', effects);
          await t.game('act', 'setting', 'motion', motion);
          await t.game('act', 'setting', 'sound', soundOn);
          if (soundOn) {
            await t.game('act', 'audio', 'click');
            await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });
          }

          const res = await p.evaluate((cfg) => {
            newGame({ mode: cfg.mode });
            window.__game.setState({
              board: cfg.board.slice(),
              tray: cfg.tray.map(id => ({ id })),
              score: cfg.score,
              heat: cfg.heat,
              bestHeat: cfg.heat,
              groups: cfg.groups,
              placed: cfg.placed,
              era: cfg.era,
              springs: cfg.springs,
              clearRun: 0,
              boilHold: cfg.heat >= 12 ? 1 : 0,
            });
            warmSprites();
            draw(performance.now());
            const sp0 = PERF.spriteAllocs;
            const st0 = { ...(window.__game.act('perf').fxStats || { emitted: 0, admitted: 0, expired: 0, coalesced: 0, evicted: 0, rejected: 0 }) };
            const emitted = [];
            const origAddFx = addFx;
            addFx = (f) => {
              const out = origAddFx(f);
              emitted.push({ type: out.type, code: out.code ?? null, vent: !!out.vent, keep: !!out.keep, cellIdx: out.cellIdx ?? null });
              return out;
            };
            let placeRes;
            try {
              placeRes = doPlace(...cfg.move);
            } finally {
              addFx = origAddFx;
            }
            const turnId = UI.turnSeq;
            const st1 = { ...(window.__game.act('perf').fxStats || st0) };
            const flash = FX.find(f => f.type === 'flash' && f.turn === turnId) || null;
            const dropsEmitted = emitted.filter(e => e.type === 'drop').length;
            const dropsRetained = FX.filter(f => f.type === 'drop' && f.turn === turnId).length;
            const tufaCleared = (placeRes.cleared || []).filter(x => x.code === 7).map(x => x.i);
            const ventCleared = (placeRes.cleared || []).filter(x => x.code === 8).map(x => x.i);
            const tufaShardCells = new Set(FX.filter(f => f.type === 'shard' && f.code === 7 && f.turn === turnId).map(f => f.cellIdx));
            const ventSteamCells = new Set(FX.filter(f => f.type === 'steam' && f.vent && f.turn === turnId).map(f => f.cellIdx));
            const gainPopups = FX.filter(f => f.type === 'popup' && f.gain);
            const winPuffs = FX.filter(f => f.type === 'steam' && f.keep).length;
            const valleyCount = FX.filter(f => f.type === 'popup' && f.text === 'Valley of Vapors').length;
            const beams = FX.filter(f => f.type === 'beam' && f.turn === turnId).length;
            const ripples = FX.filter(f => f.type === 'ripple' && f.turn === turnId).length;

            // Measure actual rendered droplet opacity & rim containment across arc
            let maxDropAlpha = 0, whiteDrops = 0, outsideRimDrops = 0, dropEllipses = 0;
            const b = LAY.board;
            const origEllipse = ctx.ellipse.bind(ctx);
            const baseT = flash ? flash.t0 : performance.now();
            ctx.ellipse = function (...args) {
              dropEllipses++;
              if (ctx.globalAlpha > maxDropAlpha) maxDropAlpha = ctx.globalAlpha;
              const fs = String(ctx.fillStyle || '').toLowerCase();
              if (fs === '#ffffff' || fs === 'rgb(255, 255, 255)') whiteDrops++;
              const m = ctx.getTransform();
              const px = m.e / DPR, py = m.f / DPR;
              if (px < b.x - 0.5 || px > b.x + b.size + 0.5 || py < b.y - 0.5 || py > b.y + b.size + 0.5) outsideRimDrops++;
              return origEllipse(...args);
            };
            try {
              for (const dt of [60, 120, 180, 240, 320, 420, 560]) {
                UI.fxFrozen = baseT + dt;
                draw(baseT + dt);
              }
            } finally {
              UI.fxFrozen = null;
              ctx.ellipse = origEllipse;
            }

            // Immediate follow-up aim if non-terminal
            let aimOk = true, aimShake = [0, 0];
            if (cfg.aimSlot >= 0 && cfg.aimAt) {
              UI.kbd = true;
              UI.cur = { r: cfg.aimAt[0], c: cfg.aimAt[1] };
              selectSlot(cfg.aimSlot, true);
              aimShake = shakeOffset(performance.now());
              aimOk = UI.sel === cfg.aimSlot && !!(UI.ghost && UI.ghost.valid);
              draw(performance.now());
            }

            return {
              ok: placeRes.ok,
              G: placeRes.G,
              points: placeRes.points,
              cleared: (placeRes.cleared || []).length,
              won: !!S.won,
              fxActive: FX.length,
              dropsEmitted,
              dropsRetained,
              dropEllipses,
              maxDropAlpha: +maxDropAlpha.toFixed(4),
              whiteDrops,
              outsideRimDrops,
              beams,
              ripples,
              flashStatic: !!(flash && flash.staticOnly),
              flashCells: flash ? flash.cells.length : 0,
              gainCount: gainPopups.length,
              gainText: gainPopups[0]?.text || '',
              tufaMissing: tufaCleared.filter(i => !tufaShardCells.has(i)),
              ventMissing: ventCleared.filter(i => !ventSteamCells.has(i)),
              winPuffs,
              valleyCount,
              aimOk,
              aimShake,
              spriteDelta: PERF.spriteAllocs - sp0,
              spriteCount: spriteCache.size,
              emittedDelta: st1.emitted - st0.emitted,
              admittedDelta: st1.admitted - st0.admitted,
              removedDelta: (st1.expired - st0.expired) + (st1.coalesced - st0.coalesced) + (st1.evicted - st0.evicted) + (st1.rejected - st0.rejected),
            };
          }, wl);

          const lbl = `${wl.tag} (${effects}/${motion}/sound=${soundOn})`;
          matrix.push({ lbl, ...res });
          t.equal([res.ok, res.G, res.cleared, res.won], [true, wl.want.G, wl.want.clr, wl.want.win], `${lbl}: verified workload identity`);
          if (wl.want.pts != null) t.equal(res.points, wl.want.pts, `${lbl}: exact points +${wl.want.pts}`);
          t.expect(res.fxActive <= 180, `${lbl}: active FX ${res.fxActive} <= 180`);
          t.equal(res.spriteDelta, 0, `${lbl}: 0 warm sprite allocations`);
          t.expect(res.spriteCount <= 22, `${lbl}: spriteCache <= 22 (${res.spriteCount})`);
          t.equal(res.gainCount, 1, `${lbl}: single reconciled primary gain popup`);
          if (wl.aimSlot >= 0) t.equal([res.aimOk, res.aimShake[0], res.aimShake[1]], [true, 0, 0], `${lbl}: immediate next aim valid with 0 shake`);

          if (motion === 'reduced') {
            t.equal([res.dropsEmitted, res.dropsRetained, res.dropEllipses], [0, 0, 0], `${lbl}: 0 droplets under reduced motion`);
            t.equal([res.flashStatic, res.flashCells], [true, wl.want.clr], `${lbl}: stationary confirmation retained`);
            if (wl.want.win) t.equal([res.winPuffs, res.valleyCount], [0, 1], `${lbl}: reduced Springs win keeps static Valley of Vapors with 0 steam`);
          } else {
            t.expect(res.dropsEmitted > 0 && res.dropsEmitted <= 18 && res.dropsRetained <= 18, `${lbl}: drops ${res.dropsEmitted}/${res.dropsRetained} in 1..18`);
            t.expect(res.maxDropAlpha > 0 && res.maxDropAlpha <= 0.6201, `${lbl}: peak drop alpha ${res.maxDropAlpha} <= 0.62`);
            t.equal([res.whiteDrops, res.outsideRimDrops], [0, 0], `${lbl}: aqua-only rim-contained drops`);
            t.equal([res.beams, res.ripples], [wl.want.G, wl.want.G], `${lbl}: every cleared arm/channel present`);
            if (wl.want.stones > 0) t.equal(res.tufaMissing, [], `${lbl}: every cleared stone emits crumble shard`);
            if (wl.want.vents > 0) t.equal(res.ventMissing, [], `${lbl}: every cleared vent emits vent steam`);
            if (wl.want.win) {
              const minPuffs = effects === 'lite' ? 36 : 36;
              t.expect(res.winPuffs >= minPuffs && res.valleyCount === 1, `${lbl}: Springs win retains >=${minPuffs} puffs (${res.winPuffs}) & Valley of Vapors`);
            }
          }
        }
      }

      // Now verify rapid overlapping 33-cell burst + protected-only 181-popup saturation -> fresh 33-cell 4-vent & 33-cell mixed clears preserve ALL 4 vents / ALL 4 stones & <=180 active!
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'full');
      const burstCheck = await p.evaluate(([b4v, bMix]) => {
        newGame({ mode: 'springs' });
        warmSprites();
        const sp0 = PERF.spriteAllocs;
        // Flood 181 protected popups first
        FX.length = 0;
        let peak = 0;
        for (let k = 0; k < 181; k++) {
          addFx({ type: 'popup', text: 'sat-' + k, x: 110, y: 110, col: '#FFFFFF', size: 15, dur: 4000 });
          if (FX.length > peak) peak = FX.length;
        }
        // Trigger 33-cell 4-vent clear directly over the 180-popup pool without clearing FX
        S.board = b4v.slice();
        S.tray = [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }];
        S.heat = 12; S.score = 0; S.springs = 0; S.groups = 0; S.placed = 0; S.clearRun = 0; S.over = false; S.won = false;
        const r4v = doPlace(0, 0, 8);
        const t4v = UI.turnSeq;
        if (FX.length > peak) peak = FX.length;
        const ventPlumes4v = FX.filter(f => f.type === 'steam' && f.vent && f.turn === t4v).length;
        const drops4v = FX.filter(f => f.type === 'drop' && f.turn === t4v).length;
        const beams4v = FX.filter(f => f.type === 'beam' && f.turn === t4v).length;
        const gains4v = FX.filter(f => f.type === 'popup' && f.gain).length;

        // Immediately overlap 33-cell mixed clear BEFORE 4-vent expires
        S.board = bMix.slice();
        S.tray = [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }];
        S.heat = 12; S.score = 0; S.springs = 0; S.groups = 0; S.placed = 0; S.clearRun = 0; S.over = false; S.won = false;
        const rMix = doPlace(0, 0, 8);
        const tMix = UI.turnSeq;
        if (FX.length > peak) peak = FX.length;
        const tufaShardsMix = new Set(FX.filter(f => f.type === 'shard' && f.code === 7 && f.turn === tMix).map(f => f.cellIdx)).size;
        const ventPlumesMix = FX.filter(f => f.type === 'steam' && f.vent && f.turn === tMix).length;
        const dropsMix = FX.filter(f => f.type === 'drop' && f.turn === tMix).length;
        const gainsMix = FX.filter(f => f.type === 'popup' && f.gain);

        // Immediate o9 follow-up aim
        UI.kbd = true;
        UI.cur = { r: 1, c: 1 };
        selectSlot(2, true);
        const o9Aim = UI.sel === 2 && !!(UI.ghost && UI.ghost.valid);
        draw(performance.now());
        return {
          peak,
          active: FX.length,
          r4vPts: r4v.points,
          ventPlumes4v,
          drops4v,
          beams4v,
          gains4v,
          rMixPts: rMix.points,
          tufaShardsMix,
          ventPlumesMix,
          dropsMix,
          gainsMixCount: gainsMix.length,
          gainsMixText: gainsMix[0]?.text || '',
          o9Aim,
          spriteDelta: PERF.spriteAllocs - sp0,
          spriteCount: spriteCache.size,
        };
      }, [parseRows(FOUR_VENTS_33), parseRows(MIXED_33)]);

      t.expect(burstCheck.peak <= 180 && burstCheck.active <= 180, `saturated overlapping 33-cell bursts stay <=180 (peak=${burstCheck.peak}, active=${burstCheck.active})`);
      t.equal([burstCheck.r4vPts, burstCheck.ventPlumes4v, burstCheck.beams4v, burstCheck.gains4v], [2997, 4, 4, 1],
        `4-vent clear over 181-popup flood preserves all 4 vent plumes, 4 arms, and single gain (vents=${burstCheck.ventPlumes4v}, drops=${burstCheck.drops4v})`);
      t.expect(burstCheck.drops4v > 0 && burstCheck.drops4v <= 18, `4-vent drops survive in 1..18 (${burstCheck.drops4v})`);
      t.equal([burstCheck.rMixPts, burstCheck.tufaShardsMix, burstCheck.ventPlumesMix, burstCheck.gainsMixCount, burstCheck.gainsMixText, burstCheck.o9Aim],
        [2837, 4, 1, 1, '+2,837', true],
        `overlapping mixed clear preserves all 4 stones, vent plume, single +2,837 gain, and o9 aim (tufa=${burstCheck.tufaShardsMix}, vent=${burstCheck.ventPlumesMix})`);
      t.expect(burstCheck.dropsMix > 0 && burstCheck.dropsMix <= 18, `overlapping mixed drops in 1..18 (${burstCheck.dropsMix})`);
      t.equal(burstCheck.spriteDelta, 0, '0 warm sprite allocations across saturated bursts');

      // Verify all 7 era accents survive even when triggered over a saturated 181-popup pool (ceramic-protected-admission)
      const eraOverFlood = await p.evaluate(() => {
        const out = {};
        setCosmeticCapture({ seed: 406 });
        try {
          for (const [era, id] of [[0, 'ancient'], [1, 'frontier'], [2, 'gilded-spa'], [3, 'roaring'], [4, 'midcentury'], [5, 'revival'], [6, 'modern']]) {
            newGame({ mode: 'classic' });
            const bd = new Array(81).fill(0);
            for (let c = 0; c < 8; c++) bd[c] = 1;
            window.__game.setState({ board: bd, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 0, heat: 3, placed: 5, era });
            FX.length = 0;
            for (let k = 0; k < 181; k++) addFx({ type: 'popup', text: 'e-' + k, x: 100, y: 100, col: '#FFFFFF', size: 15, dur: 4000 });
            doPlace(0, 0, 8);
            const tid = UI.turnSeq;
            const rip = FX.find(f => f.type === 'ripple' && f.turn === tid);
            const beam = FX.find(f => f.type === 'beam' && f.turn === tid);
            const drops = FX.filter(f => f.type === 'drop' && f.turn === tid);
            const shards = FX.filter(f => f.type === 'shard' && f.turn === tid);
            out[id] = { len: FX.length, rip: rip?.tint || '', beam: beam?.tint || '', flicker: !!rip?.flicker, drops: drops.length, hasPlank: shards.some(s => s.plank) };
          }
        } finally {
          setCosmeticCapture({ reset: true });
        }
        return out;
      });
      t.equal(new Set(Object.values(eraOverFlood).map(v => v.rip)).size, 7, 'all 7 era ripple accents survive saturated pool');
      t.equal(Object.keys(eraOverFlood).filter(k => eraOverFlood[k].flicker), ['roaring'], 'Roaring marquee flicker survives saturated pool');
      for (const [id, v] of Object.entries(eraOverFlood)) {
        t.expect(v.len <= 180 && v.drops > 0 && v.drops <= 18 && !!v.beam, `era ${id} over saturated pool: len=${v.len}<=180, drops=${v.drops} in 1..18`);
      }

      // Capture phase-matched frames for visual inspection (17-cell crossing Full + immediate aim, 33-cell 4-vent Full, 17-cell Reduced, Springs 47th win)
      await p.evaluate(() => { try { localStorage.removeItem(RUN_KEY); } catch {} RUN_ACK.springs = null; RUN_ACK.classic = null; });
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: crossingBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, heat: 3, bestHeat: 3, groups: 12, placed: 40, era: 2, undoLeft: 1 });
      await p.evaluate(() => { setCosmeticCapture({ seed: 406, waterPhase: 1.25 }); });
      await t.game('act', 'place', 0, 0, 0);
      await p.evaluate(() => { UI.kbd = true; UI.cur = { r: 0, c: 1 }; selectSlot(1, true); freezeFxEvent({ event: 'flash', offset: 180 }); });
      await saveFrame(t, 'w4-b06-17cross-full-aim-180ms.png');
      await p.evaluate(() => { UI.fxFrozen = null; });

      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: crossingBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, heat: 3, bestHeat: 3, groups: 12, placed: 40, era: 2, undoLeft: 1 });
      await t.game('act', 'place', 0, 0, 0);
      await p.evaluate(() => { freezeFxEvent({ event: 'flash', offset: 80 }); });
      await saveFrame(t, 'w4-b06-17cross-reduced-80ms.png');
      await p.evaluate(() => { UI.fxFrozen = null; });

      await t.game('act', 'setting', 'motion', 'full');
      await t.game('newGame', { mode: 'springs' });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: parseRows(FOUR_VENTS_33), tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }], heat: 12, score: 0, springs: 0, groups: 0, placed: 0, clearRun: 0 });
      await t.game('act', 'place', 0, 0, 8);
      await t.game('act', 'hideToast');
      await p.evaluate(() => { freezeFxEvent({ event: 'flash', offset: 180 }); });
      await saveFrame(t, 'w4-b06-33-4vent-full-180ms.png');
      await p.evaluate(() => { UI.fxFrozen = null; try { localStorage.removeItem(RUN_KEY); } catch {} RUN_ACK.springs = null; });

      await t.game('newGame', { mode: 'springs' });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: springsWinBoard(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], heat: 6, score: 2000, groups: 20, placed: 50, springs: 46 });
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'hideToast');
      await p.evaluate(() => {
        const vp = FX.find(f => f.type === 'popup' && f.text === 'Valley of Vapors');
        UI.fxFrozen = (vp ? vp.t0 : performance.now()) + 1100;
        draw(UI.fxFrozen);
      });
      await saveFrame(t, 'w4-b06-springs-win-full-1100ms.png');
      await p.evaluate(() => { UI.fxFrozen = null; setCosmeticCapture({ reset: true }); });

      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'effects', 'full');
      saveTrace(t, `w4-b06-spray-admission-${t.viewport}.json`, { viewport: t.viewport, matrix, burstCheck, eraOverFlood });
    },
  },
];
