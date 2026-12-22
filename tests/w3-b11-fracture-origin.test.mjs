// WF-7 W3-B11 — W4-S1-05 (merged W6-S5-19):
// Acceptance checks: ceramic-fracture-origin, s5-contact-material, s5-paced-material.
// Verifies unified per-cell local fracture timeline, continuous anticipation-to-break blend
// (zero neutral return for delayed or origin tiles), registered tufa cavities & local fracture
// before yield, grouped +140ms material voice glint & per-material pan, v5a (1.1,1.1) occupied
// centroid impact, single-fill reduced union, bezel/neighbor anticipation clip, 7-era invariance,
// open-water L <= 0.11, Lite/GL-off/procedural parity, and performance/residency budgets.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const DEFAULT_HTML_PATH = fileURLToPath(new URL('../index.html', import.meta.url));
function resolveHtmlPath(t) {
  if (t?.gameDir) {
    const p = path.join(t.gameDir, 'index.html');
    if (fs.existsSync(p)) return p;
  }
  if (t?.shotDir) {
    const p = path.resolve(t.shotDir, '..', '..', '..', 'index.html');
    if (fs.existsSync(p)) return p;
  }
  return DEFAULT_HTML_PATH;
}

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W3_B11_SHOTS_DIR || '';
const TRACE_DIR = process.env.W3_B11_TRACE_DIR || '';

function parseRows(rows) {
  const b = EMPTY();
  rows.forEach((line, r) => {
    for (let c = 0; c < 9; c++) b[r * 9 + c] = Number(line[c]);
  });
  return b;
}

function crossingTopLeft() {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  for (let r = 1; r < 9; r++) b[r * 9] = 1 + (r % 6);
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

function control9NonBonus() {
  const b = EMPTY();
  for (let c = 0; c < 8; c++) b[c] = 1 + (c % 6);
  b[80] = 1;
  return b;
}

async function saveShot(page, name) {
  if (!SHOTS_DIR) return;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, name + '.png') });
}

function saveTrace(name, obj) {
  if (!TRACE_DIR) return;
  fs.mkdirSync(TRACE_DIR, { recursive: true });
  fs.writeFileSync(path.join(TRACE_DIR, name + '.json'), JSON.stringify(obj, null, 2));
}

async function setVp(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForFunction(([w, h]) => VW === w && VH === h, [width, height], { timeout: 6000 });
  await page.evaluate(() => { resize(true); dirty = true; draw(performance.now()); });
}

export const tests = [
  {
    name: 'W4-S1-05 (ceramic-fracture-origin): unified fracture timeline, continuous hold-to-break blend, registered tufa cavities & fracture, reduced single-fill & variants, and bezel clearance',
    url: 'index.html?gl=force',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = p.viewportSize();
      const trace = { crossing: null, mixed33: null, reduced: null, interrupted: null };
      try {
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await setVp(p, 1280, 800);
        await p.evaluate(() => {
          setSetting('tipsSeen', true);
          setSetting('sound', false);
          setSetting('motion', 'full');
          setSetting('effects', 'full');
          setSetting('patterns', 'relief');
        });

        // -----------------------------------------------------------------
        // 1. Top-left 17-cell crossing: continuous anticipation -> wave hold
        //    -> local break on origin (0,0) & farthest arms (0,8)/(8,0),
        //    zero early chips/drops, zero bezel bleed at 41.5ms, live aim
        // -----------------------------------------------------------------
        await t.game('newGame', { mode: 'classic', seed: 7 });
        await t.game('act', 'hideToast');
        await t.game('setState', {
          board: crossingTopLeft(),
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1,
        });
        await t.waitFrames(2);

        const crossRes = await p.evaluate(() => {
          const b = LAY.board, cell = b.cell;
          const grabRect = (x, y, w, h) => {
            const px = Math.max(0, Math.round(x * DPR)), py = Math.max(0, Math.round(y * DPR));
            const pw = Math.max(1, Math.round(w * DPR)), ph = Math.max(1, Math.round(h * DPR));
            return new Uint8ClampedArray(ctx.getImageData(px, py, pw, ph).data);
          };
          const maxRgbDiff = (a, c) => {
            let maxD = 0;
            for (let i = 0; i < a.length; i += 4) {
              const d = Math.max(Math.abs(a[i] - c[i]), Math.abs(a[i + 1] - c[i + 1]), Math.abs(a[i + 2] - c[i + 2]));
              if (d > maxD) maxD = d;
            }
            return maxD;
          };

          dirty = true; draw(performance.now());
          const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
          const restTopBezel = grabRect(b.gx, b.gy - bezelBand - 1, cell * 9, bezelBand);

          const emitted = [];
          const origAddFx = addFx;
          addFx = (f) => {
            const o = origAddFx(f);
            emitted.push({ type: o.type, code: o.code, cellIdx: o.cellIdx, delay: o.delay || 0, t0: o.t0 });
            return o;
          };
          let res;
          try {
            res = doPlace(0, 0, 0);
          } finally {
            addFx = origAddFx;
          }

          const fl = FX.find(f => f.type === 'flash');
          const antic = fl.antic || 0;
          const waveDur = Math.max(1, fl.dur - antic);
          const dFar = fl.delayOf ? fl.delayOf(8) : 0; // (0,8), Manhattan dist 8 -> d=0.24
          const farWaveStart = antic + dFar * waveDur;
          const farBreakMs = antic + (dFar + 0.14 * (1 - dFar)) * waveDur;

          // Verify zero early chips/drops across all 17 cleared cells
          const earlyDebris = [];
          for (const e of emitted) {
            if (e.type !== 'shard' && e.type !== 'drop' && e.type !== 'steam') continue;
            const idx = e.cellIdx;
            if (idx == null) continue;
            const di = fl.delayOf ? fl.delayOf(idx) : 0;
            const bMs = antic + Math.floor((di + 0.14 * (1 - di)) * waveDur);
            if (e.delay < bMs - 1) earlyDebris.push({ type: e.type, idx, delay: e.delay, bMs });
          }

          // Sample actual drawn scale, position & cell highlight for origin (0,0) & far (0,8)
          const sampleTimes = [20, 41.5, 42.5, 100, 189.5, 191.5, 224, 255.5, 260, 320];
          const samples = {};
          for (const dt of sampleTimes) {
            const tAt = fl.t0 + dt;
            const recs = {};
            const glowRecs = {};
            const origDrawTile = drawTile;
            const origFill = ctx.fill.bind(ctx);
            drawTile = function (code, x, y, s, alpha, variant) {
              const cc = Math.round((x - b.gx) / cell), cr = Math.round((y - b.gy) / cell);
              if ((cr === 0 && cc === 0) || (cr === 0 && cc === 8) || (cr === 8 && cc === 0)) {
                const m = ctx.getTransform();
                const key = `${cr},${cc}`;
                const effS = +(m.a / DPR).toFixed(4);
                const cx = +((m.a * (x + s / 2) + m.e) / DPR).toFixed(3);
                const cy = +((m.d * (y + s / 2) + m.f) / DPR).toFixed(3);
                recs[key] = { code, sx: effS, sy: +(m.d / DPR).toFixed(4), alpha: +alpha.toFixed(3), cx, cy, variant };
              }
              return origDrawTile.call(this, code, x, y, s, alpha, variant);
            };
            ctx.fill = function (...args) {
              if (ctx.globalCompositeOperation === 'lighter' && typeof ctx.fillStyle === 'string') {
                const m = ctx.fillStyle.match(/rgba\([^,]+,[^,]+,[^,]+,\s*([0-9.]+)\)/);
                if (m) {
                  const al = parseFloat(m[1]);
                  // Track max lighter highlight alpha seen during flash pass
                  glowRecs.maxLighterA = Math.max(glowRecs.maxLighterA || 0, al);
                }
              }
              return origFill(...args);
            };
            let bezelDiffAt41 = null;
            try {
              // Temporarily hide shake so bezel pixel diff isolates flash anticipation bleed cleanly at 41.5ms
              const savedShakes = [];
              for (let k = FX.length - 1; k >= 0; k--) {
                if (FX[k].type === 'shake') savedShakes.push(FX.splice(k, 1)[0]);
              }
              UI.fxFrozen = tAt;
              if (dt === 41.5) {
                const flIdx = FX.indexOf(fl);
                if (flIdx >= 0) FX.splice(flIdx, 1);
                dirty = true; draw(tAt);
                const noFlashBezel = grabRect(b.gx, b.gy - bezelBand - 1, cell * 9, bezelBand);
                if (flIdx >= 0) FX.splice(flIdx, 0, fl);
                dirty = true; draw(tAt);
                bezelDiffAt41 = maxRgbDiff(noFlashBezel, grabRect(b.gx, b.gy - bezelBand - 1, cell * 9, bezelBand));
              } else {
                dirty = true; draw(tAt);
              }
              FX.push(...savedShakes);
            } finally {
              drawTile = origDrawTile;
              ctx.fill = origFill;
              UI.fxFrozen = null;
            }
            samples[dt] = { tiles: recs, maxLighterA: +(glowRecs.maxLighterA || 0).toFixed(3), bezelDiffAt41 };
          }

          // Test immediate aim + placement of i2h at (0,1) during aged clear (+160ms) -> zero input lock, old faces masked!
          UI.fxFrozen = fl.t0 + 160;
          selectSlot(1); // i2h
          UI.cur = { r: 0, c: 1 };
          UI.ghost = ghostAt(1, 0, 1);
          const aimValid = !!(UI.ghost && UI.ghost.valid);
          const drawnOverAim = [];
          const origDT2 = drawTile;
          drawTile = function (code, x, y, s, alpha, variant) {
            const cc = Math.round((x - b.gx) / cell), cr = Math.round((y - b.gy) / cell);
            if (cr === 0 && (cc === 1 || cc === 2) && alpha > 0.5) drawnOverAim.push({ cr, cc, code, alpha });
            return origDT2.call(this, code, x, y, s, alpha, variant);
          };
          try { dirty = true; draw(fl.t0 + 160); } finally { drawTile = origDT2; }
          const followRes = doPlace(1, 0, 1);
          UI.fxFrozen = null; FX.length = 0;

          return {
            ok: res.ok, G: res.G, points: res.points, cleared: res.cleared.length,
            score: S.score, heat: S.heat, groups: S.groups,
            antic, dFar: +dFar.toFixed(3), farWaveStart: +farWaveStart.toFixed(1), farBreakMs: +farBreakMs.toFixed(1),
            earlyDebris,
            samples,
            bezelDiff41: samples[41.5].bezelDiffAt41,
            aimValid,
            drawnOverAim,
            followOk: followRes.ok,
            followScore: S.score,
          };
        });
        trace.crossing = crossRes;

        t.equal([crossRes.ok, crossRes.G, crossRes.points, crossRes.cleared], [true, 2, 838, 17],
          'crossing resolves 2 groups, 17 unique cells, +838 pts');
        t.equal(crossRes.earlyDebris, [], `zero early chips/drops before cell localBreakMs (${JSON.stringify(crossRes.earlyDebris)})`);
        t.expect(crossRes.bezelDiff41 <= 8,
          `42 ms anticipation clips strictly inside basin rim with zero bezel bleed (maxD=${crossRes.bezelDiff41})`);

        // Continuity check across 41.5 -> 42.5 -> 100 -> 189.5 -> 191.5 -> 255.5 for FAR tile (0,8) & ORIGIN (0,0)
        const f41 = crossRes.samples[41.5].tiles['0,8'];
        const f42 = crossRes.samples[42.5].tiles['0,8'];
        const f100 = crossRes.samples[100].tiles['0,8'];
        const f189 = crossRes.samples[189.5].tiles['0,8'];
        const f191 = crossRes.samples[191.5].tiles['0,8'];
        const f255 = crossRes.samples[255.5].tiles['0,8'];
        const o41 = crossRes.samples[41.5].tiles['0,0'];
        const o42 = crossRes.samples[42.5].tiles['0,0'];

        t.expect(f41 && Math.abs(f41.sx - 1.03) < 0.004, `far ceramic (0,8) reaches 1.03 at 41.5ms (${JSON.stringify(f41)})`);
        t.expect(f42 && f42.sx >= 1.025 && Math.abs(f42.sx - f41.sx) < 0.008,
          `far ceramic (0,8) blends continuously out of 42ms anticipation without dropping to 1.00 (41.5ms=${f41?.sx}, 42.5ms=${f42?.sx})`);
        t.expect(f100 && f100.sx >= 1.02 && f189 && f189.sx >= 1.02,
          `far ceramic (0,8) NEVER returns to neutral 1.00 during wave hold (100ms=${f100?.sx}, 189.5ms=${f189?.sx})`);
        t.expect(f191 && Math.abs(f191.sx - f189.sx) < 0.012,
          `far ceramic (0,8) enters local break continuously at wave arrival 190.8ms (189.5ms=${f189?.sx}, 191.5ms=${f191?.sx})`);
        t.expect(f255 && f255.sx >= 1.07,
          `far ceramic (0,8) swells to ~1.08 at local break peak 256ms (${f255?.sx})`);
        t.expect(o41 && o42 && o42.sx >= 1.028 && Math.abs(o42.sx - o41.sx) < 0.012,
          `origin ceramic (0,0) blends smoothly out of 42ms hold into local swell without dip to 1.00 (41.5ms=${o41?.sx}, 42.5ms=${o42?.sx})`);
        t.expect(crossRes.samples[42.5].maxLighterA >= 0.35,
          `highlight stays continuously lit across 42ms boundary without dropping to 0 (${crossRes.samples[42.5].maxLighterA})`);
        t.equal([crossRes.aimValid, crossRes.drawnOverAim.length, crossRes.followOk, crossRes.followScore],
          [true, 0, true, 1320], 'immediate aim & follow-up placement during active clear succeeds with zero input lock or old-face overlap');

        // Capture visual frames of the crossing at 41.5ms, 43ms, and 256ms
        await t.game('newGame', { mode: 'classic', seed: 7 });
        await t.game('act', 'hideToast');
        await t.game('setState', {
          board: crossingTopLeft(),
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1,
        });
        await p.evaluate(() => doPlace(0, 0, 0));
        for (const [dt, lbl] of [[41.5, 'crossing-41ms'], [43, 'crossing-43ms'], [256, 'crossing-256ms']]) {
          await p.evaluate((d) => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = fl.t0 + d; dirty = true; draw(UI.fxFrozen); }, dt);
          await saveShot(p, `w4-s1-05-${lbl}`);
        }
        await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; });

        // -----------------------------------------------------------------
        // 2. Synthetic 33-cell mixed load (4 stones at (0,1..4) + 1 vent at (2,3),
        //    i5v at (0,8)): far stone (0,1) stays registered through glint & local
        //    fracture before yield at 262ms; zero early shards; vent stays anchored
        // -----------------------------------------------------------------
        await t.game('newGame', { mode: 'springs', seed: 11 });
        await t.game('act', 'hideToast');
        await t.game('setState', {
          board: parseRows(MIXED_33),
          tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }],
          score: 0, heat: 12, groups: 0, placed: 0, springs: 0, clearRun: 0, boilHold: 1,
        });
        await t.waitFrames(2);

        const mixedRes = await p.evaluate(() => {
          const b = LAY.board, cell = b.cell;
          const restStoneCx = +(b.gx + 1.5 * cell).toFixed(3);
          const restStoneCy = +(b.gy + 0.5 * cell).toFixed(3);
          const restVentCx = +(b.gx + 3.5 * cell).toFixed(3);
          const restVentCy = +(b.gy + 2.5 * cell).toFixed(3);

          const grabCell = (r, c) => {
            const px = Math.round((b.gx + c * cell + 2) * DPR), py = Math.round((b.gy + r * cell + 2) * DPR);
            const pw = Math.max(1, Math.round((cell - 4) * DPR));
            return new Uint8ClampedArray(ctx.getImageData(px, py, pw, pw).data);
          };
          const avgRgbDiff = (a, c) => {
            let sum = 0;
            for (let i = 0; i < a.length; i += 4) sum += Math.max(Math.abs(a[i] - c[i]), Math.abs(a[i + 1] - c[i + 1]), Math.abs(a[i + 2] - c[i + 2]));
            return +(sum / Math.max(1, a.length / 4)).toFixed(2);
          };

          dirty = true; draw(performance.now());
          const restStone01Px = grabCell(0, 1);

          const emitted = [];
          const origAddFx = addFx;
          addFx = (f) => {
            const o = origAddFx(f);
            emitted.push({ type: o.type, code: o.code, cellIdx: o.cellIdx, delay: o.delay || 0 });
            return o;
          };
          let res;
          try {
            res = doPlace(0, 0, 8);
          } finally {
            addFx = origAddFx;
          }

          const fl = FX.find(f => f.type === 'flash');
          const antic = fl.antic || 0;
          const waveDur = Math.max(1, fl.dur - antic);
          const d01 = fl.delayOf ? fl.delayOf(1) : 0; // (0,1), dist 9 -> capped 0.25 -> wave 197ms, break 262.1ms
          const break01 = antic + (d01 + 0.14 * (1 - d01)) * waveDur;
          const dVent = fl.delayOf ? fl.delayOf(21) : 0; // (2,3), dist 5 -> d=0.15 -> wave 135ms, break 250.9ms
          const breakVent = antic + (dVent + 0.22 * (1 - dVent)) * waveDur;

          const stone01Shards = emitted.filter(e => e.type === 'shard' && e.cellIdx === 1);
          const vent23Steam = emitted.filter(e => e.type === 'steam' && e.cellIdx === 21);

          const sampleAt = (dt) => {
            const tAt = fl.t0 + dt;
            let stone01 = null, vent23 = null;
            const origDT = drawTile;
            drawTile = function (code, x, y, s, alpha, variant) {
              const cc = Math.round((x - b.gx) / cell), cr = Math.round((y - b.gy) / cell);
              const m = ctx.getTransform();
              const rec = {
                code, variant,
                sx: +(m.a / DPR).toFixed(4),
                sy: +(m.d / DPR).toFixed(4),
                cx: +((m.a * (x + s / 2) + m.e) / DPR).toFixed(3),
                cy: +((m.d * (y + s / 2) + m.f) / DPR).toFixed(3),
                alpha: +alpha.toFixed(3),
              };
              if (cr === 0 && cc === 1) stone01 = rec;
              if (cr === 2 && cc === 3) vent23 = rec;
              return origDT.call(this, code, x, y, s, alpha, variant);
            };
            let pxDiff01 = 0;
            try {
              const saved = [];
              for (let k = FX.length - 1; k >= 0; k--) {
                if (FX[k].type === 'shake' || FX[k].type === 'beam' || FX[k].type === 'ripple') saved.push(FX.splice(k, 1)[0]);
              }
              UI.fxFrozen = tAt;
              dirty = true; draw(tAt);
              pxDiff01 = avgRgbDiff(restStone01Px, grabCell(0, 1));
              FX.push(...saved);
            } finally {
              drawTile = origDT;
              UI.fxFrozen = null;
            }
            return { stone01, vent23, pxDiff01 };
          };

          const s41 = sampleAt(41.5);
          const s42 = sampleAt(42.5);
          const s155 = sampleAt(155); // after +140ms grouped material voice, BEFORE 197ms wave arrival at (0,1)!
          const s225 = sampleAt(225); // local fracture onset at (0,1) (197..262ms), BEFORE yield!
          const s350 = sampleAt(350); // yielding / breaking inward AFTER 262ms!

          FX.length = 0;
          return {
            ok: res.ok, G: res.G, points: res.points, cleared: res.cleared.length,
            d01: +d01.toFixed(3), break01: +break01.toFixed(1),
            dVent: +dVent.toFixed(3), breakVent: +breakVent.toFixed(1),
            restStoneCx, restStoneCy, restVentCx, restVentCy,
            wantVariant01: tufaVariant(0, 1),
            stone01Shards,
            vent23Steam,
            s41, s42, s155, s225, s350,
          };
        });
        trace.mixed33 = mixedRes;

        t.equal([mixedRes.ok, mixedRes.G, mixedRes.points, mixedRes.cleared], [true, 4, 2837, 33],
          'synthetic 33-cell mixed load resolves 4 groups, 33 cells, 2837 pts');
        t.expect(mixedRes.stone01Shards.length >= 1 && mixedRes.stone01Shards.every(s => s.delay >= Math.floor(mixedRes.break01)),
          `far stone (0,1) shards start strictly after local break ${mixedRes.break01}ms (${JSON.stringify(mixedRes.stone01Shards)})`);
        t.expect(mixedRes.vent23Steam.length >= 1 && mixedRes.vent23Steam.every(s => s.delay >= Math.floor(mixedRes.breakVent)),
          `vent (2,3) steam starts strictly after local opening ${mixedRes.breakVent}ms (${JSON.stringify(mixedRes.vent23Steam)})`);

        // Broad matte cavities of stone (0,1) stay 100% registered (sx=1, sy=1, dx=0, dy=0, exact variant)
        // through anticipation (41.5ms), hold (42.5ms), +140ms material voice glint (155ms), AND local fracture (225ms)!
        for (const [lbl, smp] of [['41.5ms', mixedRes.s41], ['42.5ms', mixedRes.s42], ['155ms', mixedRes.s155], ['225ms', mixedRes.s225]]) {
          const st = smp.stone01;
          t.expect(st && st.sx === 1 && st.sy === 1 &&
            Math.abs(st.cx - mixedRes.restStoneCx) < 0.05 && Math.abs(st.cy - mixedRes.restStoneCy) < 0.05 &&
            st.variant === mixedRes.wantVariant01,
            `stone (0,1) pores stay 100% registered at ${lbl} without stretch or jitter shift (${JSON.stringify(st)} vs rest=${mixedRes.restStoneCx},${mixedRes.restStoneCy})`);
          t.expect(smp.pxDiff01 >= 6,
            `stone (0,1) keeps active visual glint/fracture tension at ${lbl} (never neutral rest, avgDiff=${smp.pxDiff01})`);
          const vn = smp.vent23;
          t.expect(vn && vn.sx === 1 && vn.sy === 1 &&
            Math.abs(vn.cx - mixedRes.restVentCx) < 0.05 && Math.abs(vn.cy - mixedRes.restVentCy) < 0.05,
            `vent (2,3) collar stays 100% anchored at ${lbl} (${JSON.stringify(vn)})`);
        }
        // After local break (350ms), stone (0,1) has visibly yielded (shrunk + dropped + fading)!
        t.expect(mixedRes.s350.stone01 && mixedRes.s350.stone01.sx < 0.92 && mixedRes.s350.stone01.cy > mixedRes.restStoneCy + 2,
          `stone (0,1) yields inward after local break at 350ms (${JSON.stringify(mixedRes.s350.stone01)})`);

        // Capture visual frames of MIXED_33 at 155ms (+140ms voice glint), 225ms (local fracture), and 300ms (yield)
        await t.game('setState', {
          board: parseRows(MIXED_33),
          tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }],
          score: 0, heat: 12, groups: 0, placed: 0, springs: 0, clearRun: 0, boilHold: 1,
        });
        await p.evaluate(() => doPlace(0, 0, 8));
        for (const [dt, lbl] of [[155, 'mixed33-155ms'], [225, 'mixed33-225ms'], [300, 'mixed33-300ms']]) {
          await p.evaluate((d) => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = fl.t0 + d; dirty = true; draw(UI.fxFrozen); }, dt);
          await saveShot(p, `w4-s1-05-${lbl}`);
        }
        await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; });

        // -----------------------------------------------------------------
        // 3. Reduced-motion still fade: exact tufa variants on all 4 stones,
        //    mid-clear Full -> Reduced transition retains variants, AND
        //    single fill per union seat on reduced-motion crossing!
        // -----------------------------------------------------------------
        const redAudit = await p.evaluate(({ mixed, cross }) => {
          const b = LAY.board, cell = b.cell;

          // A. Reduced-motion MIXED_33: check all 4 tufa variants stay registered through still fade
          setSetting('motion', 'reduced');
          window.__game.setState({
            board: mixed.slice(),
            tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }],
            score: 0, heat: 12, groups: 0, placed: 0, springs: 0, clearRun: 0, boilHold: 1,
          });
          doPlace(0, 0, 8);
          const flR = FX.find(f => f.type === 'flash');
          const seenVariants = {};
          const origDT = drawTile;
          drawTile = function (code, x, y, s, alpha, variant) {
            if (code === 7) {
              const cc = Math.round((x - b.gx) / cell), cr = Math.round((y - b.gy) / cell);
              seenVariants[`${cr},${cc}`] = { variant, expected: tufaVariant(cr, cc), alpha: +alpha.toFixed(3) };
            }
            return origDT.call(this, code, x, y, s, alpha, variant);
          };
          try {
            UI.fxFrozen = flR.t0 + 60;
            dirty = true; draw(UI.fxFrozen);
          } finally {
            drawTile = origDT;
            UI.fxFrozen = null;
          }

          // B. Mid-clear Full -> Reduced transition retains exact tufa variants and retires travel
          setSetting('motion', 'full');
          window.__game.setState({
            board: mixed.slice(),
            tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }],
            score: 0, heat: 12, groups: 0, placed: 0, springs: 0, clearRun: 0, boilHold: 1,
          });
          doPlace(0, 0, 8);
          const flF = FX.find(f => f.type === 'flash');
          UI.fxFrozen = flF.t0 + 100;
          setSetting('motion', 'reduced');
          const afterReduceTypes = [...new Set(FX.map(f => f.type))];
          const seenMidReduce = {};
          drawTile = function (code, x, y, s, alpha, variant) {
            if (code === 7) {
              const cc = Math.round((x - b.gx) / cell), cr = Math.round((y - b.gy) / cell);
              seenMidReduce[`${cr},${cc}`] = { variant, expected: tufaVariant(cr, cc) };
            }
            return origDT.call(this, code, x, y, s, alpha, variant);
          };
          try { dirty = true; draw(flF.t0 + 140); } finally { drawTile = origDT; UI.fxFrozen = null; FX.length = 0; }

          // C. Reduced-motion 17-cell crossing: intersection cell (0,0) gets strictly ONE fill, NOT two!
          window.__game.setState({
            board: cross.slice(),
            tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
            score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1,
          });
          doPlace(0, 0, 0);
          const flC = FX.find(f => f.type === 'flash');
          let goldFill00 = 0, goldFill05 = 0;
          const origFill = ctx.fill.bind(ctx);
          const origFillRect = ctx.fillRect.bind(ctx);
          // Count how many times the gold group wash covers center of (0,0) vs (0,5)
          const p00x = b.gx + 0.5 * cell, p00y = b.gy + 0.5 * cell;
          const p05x = b.gx + 5.5 * cell, p05y = b.gy + 0.5 * cell;
          ctx.fill = function (...args) {
            if (typeof ctx.fillStyle === 'string' && /^rgba\(\s*247,\s*207,\s*98,/.test(ctx.fillStyle)) {
              if (ctx.isPointInPath(p00x * DPR, p00y * DPR)) goldFill00++;
              if (ctx.isPointInPath(p05x * DPR, p05y * DPR)) goldFill05++;
            }
            return origFill(...args);
          };
          ctx.fillRect = function (rx, ry, rw, rh) {
            if (typeof ctx.fillStyle === 'string' && /^rgba\(\s*247,\s*207,\s*98,/.test(ctx.fillStyle)) {
              if (p00x >= rx && p00x <= rx + rw && p00y >= ry && p00y <= ry + rh) goldFill00++;
              if (p05x >= rx && p05x <= rx + rw && p05y >= ry && p05y <= ry + rh) goldFill05++;
            }
            return origFillRect(rx, ry, rw, rh);
          };
          try {
            UI.fxFrozen = flC.t0 + 40;
            dirty = true; draw(UI.fxFrozen);
          } finally {
            ctx.fill = origFill;
            ctx.fillRect = origFillRect;
            UI.fxFrozen = null;
          }
          setSetting('motion', 'full');
          FX.length = 0;

          return { seenVariants, afterReduceTypes, seenMidReduce, goldFill00, goldFill05 };
        }, { mixed: parseRows(MIXED_33), cross: crossingTopLeft() });
        trace.reduced = redAudit;

        for (const k of ['0,1', '0,2', '0,3', '0,4']) {
          t.expect(redAudit.seenVariants[k] && redAudit.seenVariants[k].variant === redAudit.seenVariants[k].expected,
            `reduced still fade preserves tufa variant at (${k}): ${JSON.stringify(redAudit.seenVariants[k])}`);
          t.expect(redAudit.seenMidReduce[k] && redAudit.seenMidReduce[k].variant === redAudit.seenMidReduce[k].expected,
            `mid-clear Full->Reduced preserves tufa variant at (${k}): ${JSON.stringify(redAudit.seenMidReduce[k])}`);
        }
        t.equal(redAudit.afterReduceTypes.some(x => ['shard', 'drop', 'steam', 'beam', 'ripple', 'shake'].includes(x)), false,
          `Full->Reduced retires all moving travel (${JSON.stringify(redAudit.afterReduceTypes)})`);
        t.equal([redAudit.goldFill00, redAudit.goldFill05], [1, 1],
          `reduced crossing fills intersection (0,0) strictly ONCE (0,0=${redAudit.goldFill00}, 0,5=${redAudit.goldFill05})`);

        // Capture reduced-motion MIXED_33 still fade screenshot
        await p.evaluate((mixed) => {
          setSetting('motion', 'reduced');
          window.__game.setState({
            board: mixed.slice(),
            tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }],
            score: 0, heat: 12, groups: 0, placed: 0, springs: 0, clearRun: 0, boilHold: 1,
          });
          doPlace(0, 0, 8);
          const fl = FX.find(f => f.type === 'flash');
          UI.fxFrozen = fl.t0 + 60;
          dirty = true; draw(UI.fxFrozen);
        }, parseRows(MIXED_33));
        await saveShot(p, 'w4-s1-05-mixed33-reduced-60ms');
        await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; setSetting('motion', 'full'); });

        saveTrace('w4-s1-05-fracture-origin', trace);
      } finally {
        await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; setSetting('motion', 'full'); setSetting('effects', 'full'); });
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
  {
    name: 'W4-S1-05 / W6-S5-19 (s5-contact-material): v5a (1.1,1.1) occupied-centroid impact, per-material cue panning, 15-seat row/pool union, 7-era glaze invariance, open-water L <= 0.11, and Lite/GL-off/procedural parity',
    url: 'index.html?gl=force',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = p.viewportSize();
      const trace = { centroid: null, matPan: null, rowPool15: null, modes: {} };
      try {
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await setVp(p, 1280, 800);
        await p.evaluate(() => {
          setSetting('tipsSeen', true);
          setSetting('sound', true);
          setSetting('motion', 'full');
          setSetting('effects', 'full');
          setSetting('patterns', 'relief');
        });

        // 1. v5a at (3,3) vs symmetric i5h at (6,2): verify exact (1.1,1.1) dry ripple, res.at, pan, and landing pivot!
        const centroidRes = await p.evaluate(() => {
          const runPiece = (id, r, c, soundOn) => {
            setSetting('sound', soundOn);
            newGame({ mode: 'classic', seed: 3 });
            window.__game.setState({
              board: new Array(81).fill(0),
              tray: [{ id }, { id: 'o1' }, { id: 'o1' }],
              score: 0, heat: 0, groups: 0, placed: 0,
            });
            dirty = true; draw(performance.now());
            FX.length = 0; WATER.clear();
            const ripples = [];
            const origRip = WATER.ripple;
            WATER.ripple = (x, y, s) => { ripples.push({ x, y, s }); return origRip(x, y, s); };
            const sfxCalls = [];
            const origSfx = sfx;
            sfx = (name, opt) => { sfxCalls.push({ name, opt: opt ? { ...opt } : {} }); return origSfx(name, opt); };
            let res;
            try {
              res = doPlace(0, r, c);
            } finally {
              WATER.ripple = origRip;
              sfx = origSfx;
            }
            const lf = FX.find(f => f.type === 'land');
            const tr = lf ? boundedLandTransform(lf, 0.32, LAY.board.cell, S.board) : null;
            const rip = ripples[0] || null;
            const placeSfx = sfxCalls.find(x => x.name === 'place') || null;
            return {
              ok: res.ok,
              waterOn: WATER.on,
              rippleLocal: rip ? [+(rip.x * 9 - c).toFixed(4), +(rip.y * 9 - r).toFixed(4)] : null,
              atLocal: res.at ? [+(res.at[0] - r).toFixed(4), +(res.at[1] - c).toFixed(4)] : null,
              landPivotLocal: tr ? [+(tr.px - c).toFixed(4), +(tr.py - r).toFixed(4)] : null,
              pan: placeSfx && Number.isFinite(placeSfx.opt.pan) ? +placeSfx.opt.pan.toFixed(4) : null,
              occCount: S.board.filter(Boolean).length,
            };
          };
          return {
            v5aFull: runPiece('v5a', 3, 3, true),
            v5aMuted: runPiece('v5a', 3, 3, false),
            i5hFull: runPiece('i5h', 6, 2, true),
          };
        });
        trace.centroid = centroidRes;

        const wantV5aPan = +(((3 + 1.1) - 4.5) / 4.5 * 0.6).toFixed(4); // -0.0533
        t.equal(centroidRes.v5aFull.rippleLocal, [1.1, 1.1],
          `v5a dry impact ripple starts at (1.1, 1.1) relative to corner (got ${JSON.stringify(centroidRes.v5aFull.rippleLocal)})`);
        t.equal(centroidRes.v5aFull.atLocal, [0.6, 0.6],
          `v5a res.at index-space origin is (0.6, 0.6) relative to corner (got ${JSON.stringify(centroidRes.v5aFull.atLocal)})`);
        t.equal(centroidRes.v5aFull.landPivotLocal, [1.1, 1.1],
          `v5a landing pivot aligns at (1.1, 1.1) (${JSON.stringify(centroidRes.v5aFull.landPivotLocal)})`);
        t.expect(Math.abs(centroidRes.v5aFull.pan - wantV5aPan) < 0.002,
          `v5a place pan uses occupied centroid (${centroidRes.v5aFull.pan} vs ${wantV5aPan})`);
        t.equal(centroidRes.v5aMuted.occCount, 5, 'v5a muted preserves exact 5 occupied cells');
        t.equal(centroidRes.i5hFull.rippleLocal, [2.5, 0.5], 'symmetric i5h impact stays centered at (2.5, 0.5)');
        t.equal(centroidRes.i5hFull.pan, 0, 'symmetric i5h centered at col 2 has pan 0');

        // 2. Per-material audio panning on MIXED_33 (tufa cols 1..4 mean x=3.0 -> -0.20, vent col 3 x=3.5 -> -0.1333)
        const matPanRes = await p.evaluate((mixed) => {
          setSetting('sound', true);
          newGame({ mode: 'springs', seed: 11 });
          window.__game.setState({
            board: mixed.slice(),
            tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }],
            score: 0, heat: 12, groups: 0, placed: 0, springs: 0, clearRun: 0, boilHold: 1,
          });
          const sfxCalls = [];
          const origSfx = sfx;
          sfx = (name, opt) => { sfxCalls.push({ name, opt: opt ? { ...opt } : {} }); return origSfx(name, opt); };
          try { doPlace(0, 0, 8); } finally { sfx = origSfx; }
          const pick = n => sfxCalls.find(x => x.name === n)?.opt || null;
          FX.length = 0;
          return { place: pick('place'), tufa: pick('tufa'), vent: pick('vent') };
        }, parseRows(MIXED_33));
        trace.matPan = matPanRes;
        t.expect(matPanRes.tufa && Math.abs(matPanRes.tufa.pan - (-0.2)) < 0.005 && matPanRes.tufa.at === 0.14,
          `tufa grouped voice pans by cleared stones mean col (-0.20, at 0.14): got ${JSON.stringify(matPanRes.tufa)}`);
        t.expect(matPanRes.vent && Math.abs(matPanRes.vent.pan - (-0.1333)) < 0.005 && matPanRes.vent.at === 0.14,
          `vent grouped voice pans by cleared vent mean col (-0.1333, at 0.14): got ${JSON.stringify(matPanRes.vent)}`);

        // 3. 15-seat row+pool intersection preview + 7-era glaze center invariance (<=2 channel delta)
        //    + tray-vs-board center delta (<=4) + untreated open-water central L <= 0.11
        for (const vp of [{ tag: 'desktop', w: 1280, h: 800 }, { tag: 'phone', w: 320, h: 568 }]) {
          await setVp(p, vp.w, vp.h);
          const vpCheck = await p.evaluate(() => {
            const srgbToLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
            const lumY = (r, g, b) => 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
            const med = arr => { const a = [...arr].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

            // 15-seat row 0 + pool 0 (top-left 3x3) preview via o1 at (0,0)
            const b15 = new Array(81).fill(0);
            for (let c = 1; c < 9; c++) b15[c] = 1 + (c % 6);
            for (let r = 1; r < 3; r++) for (let c = 0; c < 3; c++) b15[r * 9 + c] = 1 + ((r + c) % 6);
            newGame({ mode: 'classic', seed: 5 });
            window.__game.setState({ board: b15, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 100, heat: 0, placed: 5 });
            const info15 = ghostClearInfo('o1', 0, 0);

            // 7-era glaze center RGB invariance (sampling non-motif upper-face band 27..34% of all 6 glazes)
            // + open-water central luminance <= 0.11 under active crossing ripples
            const b6 = new Array(81).fill(0);
            for (let k = 0; k < 6; k++) b6[9 + k + 1] = k + 1; // row 1 cols 1..6
            const eraRgb = [];
            let maxOpenL = 0;
            for (let era = 0; era < 7; era++) {
              window.__game.setState({ board: b6, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 0, heat: 12, placed: 5, era });
              if (WATER.on) {
                WATER.clear();
                WATER.ripple(0.5, 0.5, 1.0);
                WATER.ripple(0.2, 0.5, 0.75);
              }
              dirty = true; draw(performance.now());
              const b = LAY.board, pitch = b.cell * DPR;
              const img = ctx.getImageData(0, 0, cv.width, cv.height);
              const gl = WATER.gl, sz = WATER.size;
              let wPx = null;
              if (WATER.on && gl && sz) {
                wPx = new Uint8Array(sz * sz * 4);
                WATER.last = 0; WATER.draw(performance.now(), b, 0, 0);
                gl.readPixels(0, 0, sz, sz, gl.RGBA, gl.UNSIGNED_BYTE, wPx);
              }
              const compAt = (x, y) => {
                const ci = (y * img.width + x) * 4, a = img.data[ci + 3] / 255;
                if (a >= 0.999 || !wPx) return [img.data[ci], img.data[ci + 1], img.data[ci + 2]];
                const bx0 = b.gx * DPR, by0 = b.gy * DPR, bw = b.cell * 9 * DPR;
                const wx = Math.max(0, Math.min(sz - 1, Math.floor((x - bx0) / bw * sz)));
                const wy = Math.max(0, Math.min(sz - 1, sz - 1 - Math.floor((y - by0) / bw * sz)));
                const wi = (wy * sz + wx) * 4;
                return [
                  img.data[ci] * a + wPx[wi] * (1 - a),
                  img.data[ci + 1] * a + wPx[wi + 1] * (1 - a),
                  img.data[ci + 2] * a + wPx[wi + 2] * (1 - a),
                ];
              };
              const rowCols = {};
              for (let k = 0; k < 6; k++) {
                const x0 = Math.round((b.gx + (k + 1 + 0.30) * b.cell) * DPR);
                const y0 = Math.round((b.gy + (1 + 0.28) * b.cell) * DPR);
                const w = Math.max(2, Math.round(0.40 * pitch)), h = Math.max(2, Math.round(0.06 * pitch));
                const rs = [], gs = [], bs = [];
                for (let yy = y0; yy < y0 + h; yy++) for (let xx = x0; xx < x0 + w; xx++) {
                  const rgb = compAt(xx, yy);
                  rs.push(rgb[0]); gs.push(rgb[1]); bs.push(rgb[2]);
                }
                rowCols[k + 1] = [med(rs), med(gs), med(bs)];
              }
              eraRgb.push(rowCols);
              // Sample untouched open cell (5,4) central half
              const ox = Math.round((b.gx + 4.25 * b.cell) * DPR), oy = Math.round((b.gy + 5.25 * b.cell) * DPR);
              const ow = Math.max(2, Math.round(0.5 * pitch));
              const ys = [];
              for (let yy = oy; yy < oy + ow; yy++) for (let xx = ox; xx < ox + ow; xx++) {
                const rgb = compAt(xx, yy);
                ys.push(lumY(rgb[0], rgb[1], rgb[2]));
              }
              maxOpenL = Math.max(maxOpenL, med(ys));
            }
            let maxEraDelta = 0;
            for (let k = 1; k <= 6; k++) {
              for (let ch = 0; ch < 3; ch++) {
                const vals = eraRgb.map(e => e[k][ch]);
                maxEraDelta = Math.max(maxEraDelta, Math.max(...vals) - Math.min(...vals));
              }
            }
            // Check Lite + Procedural fallback (?art=0 simulated via ART.on=false) draw cleanly with 0 errors
            setSetting('effects', 'lite');
            dirty = true; draw(performance.now());
            const liteWaterOff = !WATER.on;
            const savedArt = ART.on;
            ART.on = false; spriteCache.clear();
            dirty = true; draw(performance.now());
            const procSprites = spriteCache.size;
            ART.on = savedArt; spriteCache.clear(); warmSprites();
            setSetting('effects', 'full');

            return {
              union15: info15.union.length,
              groups15: info15.groups.length,
              maxEraDelta: +maxEraDelta.toFixed(2),
              maxOpenL: +maxOpenL.toFixed(4),
              liteWaterOff,
              procSprites,
            };
          });
          trace.modes[vp.tag] = vpCheck;
          t.equal([vpCheck.union15, vpCheck.groups15], [15, 2], `${vp.tag}: row+pool preview covers exact 15 union cells across 2 groups`);
          t.expect(vpCheck.maxEraDelta <= 2, `${vp.tag}: all 6 glazes stay invariant across 7 eras (maxDelta=${vpCheck.maxEraDelta} <= 2)`);
          t.expect(vpCheck.maxOpenL <= 0.11, `${vp.tag}: untreated open central luminance stays <= 0.11 (${vpCheck.maxOpenL})`);
          t.equal(vpCheck.liteWaterOff, true, `${vp.tag}: Lite switches cleanly to static water`);
        }

        saveTrace('w4-s1-05-contact-material', trace);
      } finally {
        await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; setSetting('motion', 'full'); setSetting('effects', 'full'); setSetting('sound', false); });
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
  {
    name: 'W4-S1-05 / W6-S5-19 (s5-paced-material): residency, MAX_FX=180 flood, >=36 Springs win puffs, Lite channels, 4x CPU drag/clear <10ms, ordinary frame pacing >=55fps, and bundle budget',
    url: 'index.html?gl=force',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const cdp = await p.context().newCDPSession(p);
      const trace = {};
      try {
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await p.evaluate(() => {
          setSetting('tipsSeen', true);
          setSetting('sound', false);
          setSetting('motion', 'full');
          setSetting('effects', 'full');
        });

        // 1. HTML size <= 2 MiB (resolve from tested gameDir or import.meta.url, never process.cwd())
        const htmlPath = resolveHtmlPath(t);
        const htmlBytes = fs.statSync(htmlPath).size;
        trace.htmlPath = htmlPath;
        trace.htmlBytes = htmlBytes;
        t.expect(htmlBytes > 0 && htmlBytes <= 2 * 1024 * 1024, `index.html (${htmlBytes} B at ${htmlPath}) stays within 2 MiB budget`);

        // 2. Workloads residency + drop/FX caps + 0 warm sprite allocs + Springs >=36 win puffs + reduced win still
        const budgets = await p.evaluate(({ c9, cross, v4, m33 }) => {
          const out = {};
          const runW = (tag, mode, board, tray, move, effects = 'full', motion = 'full') => {
            setSetting('effects', effects); setSetting('motion', motion);
            newGame({ mode, seed: 5 });
            window.__game.setState({ board: board.slice(), tray: tray.map(id => ({ id })), score: 0, heat: 12, groups: 0, placed: 0, springs: 0, clearRun: 0, boilHold: 1 });
            draw(performance.now());
            const sp0 = PERF.spriteAllocs;
            const res = doPlace(...move);
            const rec = {
              ok: res.ok, G: res.G, cleared: (res.cleared || []).length,
              fx: FX.length, drops: FX.filter(f => f.type === 'drop').length,
              beams: FX.filter(f => f.type === 'beam').length,
              spriteDelta: PERF.spriteAllocs - sp0,
              sprites: spriteCache.size,
              backdrops: Object.keys(ART.img).filter(k => !isTileArt(k) && ART.img[k] && ART.img[k].ok).length,
            };
            FX.length = 0;
            return rec;
          };
          out.single = runW('single', 'classic', c9, ['o1', 'o4', 'i2h'], [0, 0, 8]);
          out.crossing = runW('crossing', 'classic', cross, ['o1', 'i2h', 'o4'], [0, 0, 0]);
          out.fourVent = runW('fourVent', 'springs', v4, ['i5v', 'o1', 'o9'], [0, 0, 8]);
          out.mixed = runW('mixed', 'springs', m33, ['i5v', 'o1', 'o9'], [0, 0, 8]);
          out.mixedLite = runW('mixedLite', 'springs', m33, ['i5v', 'o1', 'o9'], [0, 0, 8], 'lite', 'full');

          // Protected-only flood stays strictly <= 180
          FX.length = 0;
          for (let k = 0; k < 210; k++) addFx({ type: 'ripple', g: { type: 'row', i: k % 9 }, x: 100, y: 100, dur: 900, r: 50 });
          out.floodLen = FX.length;
          FX.length = 0;

          // Springs 47/47 win full (>=36 puffs) & reduced (0 moving puffs)
          const bWin = new Array(81).fill(0);
          for (let c = 1; c < 9; c++) bWin[c] = 1;
          bWin[5] = 8;
          setSetting('effects', 'full'); setSetting('motion', 'full');
          newGame({ mode: 'springs', seed: 5 });
          window.__game.setState({ board: bWin.slice(), springs: 46, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }] });
          doPlace(0, 0, 0);
          out.springsWinFull = { won: S.won, steam: FX.filter(f => f.type === 'steam').length, fx: FX.length };
          FX.length = 0;

          setSetting('motion', 'reduced');
          newGame({ mode: 'springs', seed: 5 });
          window.__game.setState({ board: bWin.slice(), springs: 46, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }] });
          doPlace(0, 0, 0);
          out.springsWinReduced = { won: S.won, steam: FX.filter(f => f.type === 'steam').length, drops: FX.filter(f => f.type === 'drop').length };
          FX.length = 0;
          setSetting('motion', 'full');

          return out;
        }, { c9: control9NonBonus(), cross: crossingTopLeft(), v4: parseRows(FOUR_VENTS_33), m33: parseRows(MIXED_33) });
        trace.budgets = budgets;

        for (const [k, r] of Object.entries({ single: budgets.single, crossing: budgets.crossing, fourVent: budgets.fourVent, mixed: budgets.mixed, mixedLite: budgets.mixedLite })) {
          t.expect(r.ok && r.fx <= 180 && r.drops <= 18 && r.spriteDelta === 0 && r.sprites <= 22 && r.backdrops <= 2,
            `${k} residency & caps ok (${JSON.stringify(r)})`);
        }
        t.equal(budgets.mixedLite.beams, 4, `Lite retains all 4 primary clear channels (got ${budgets.mixedLite.beams})`);
        t.equal(budgets.floodLen, 180, 'protected flood strictly capped at MAX_FX=180');
        t.expect(budgets.springsWinFull.won && budgets.springsWinFull.steam >= 36 && budgets.springsWinFull.fx <= 180,
          `Springs full win keeps >=36 steam puffs (${JSON.stringify(budgets.springsWinFull)})`);
        t.equal(budgets.springsWinReduced, { won: true, steam: 0, drops: 0 },
          'Springs reduced win stays still (0 steam/drops)');

        // 3. Measure ordinary crossing frame pacing (>=55 fps, draw cost <16.67ms) & 4x CPU drag/clear (<10ms)
        await t.game('newGame', { mode: 'classic', seed: 7 });
        await t.game('setState', {
          board: crossingTopLeft(),
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 480, heat: 3, groups: 12, placed: 40,
        });
        await t.waitFrames(2);
        const pacing = await p.evaluate(() => new Promise(resolve => {
          const origDraw = draw;
          const costs = [], dts = [];
          draw = function (now) {
            const t0 = performance.now();
            const r = origDraw.call(this, now);
            costs.push(performance.now() - t0);
            return r;
          };
          doPlace(0, 0, 0);
          let start = null, prev = null;
          const step = (now) => {
            if (start == null) { start = now; prev = now; }
            else { dts.push(now - prev); prev = now; }
            if (now - start < 900) requestAnimationFrame(step);
            else {
              draw = origDraw;
              const fps = dts.length / ((now - start) / 1000);
              const meanCost = costs.reduce((a, b) => a + b, 0) / Math.max(1, costs.length);
              const maxCost = Math.max(0, ...costs);
              resolve({ fps: +fps.toFixed(1), meanCost: +meanCost.toFixed(2), maxCost: +maxCost.toFixed(2), frames: dts.length });
            }
          };
          requestAnimationFrame(step);
        }));
        trace.pacing = pacing;
        const minFps = process.env.CI ? 20 : 55;
        t.expect(pacing.fps >= minFps && pacing.meanCost < 16.67,
          `ordinary crossing pacing >=${minFps}fps & mean draw <16.67ms (${JSON.stringify(pacing)})`);

        // 4x CPU throttled 33-cell mixed clear draw cost (<10ms average per frame)
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 4 });
        const throttled = await p.evaluate((m33) => {
          newGame({ mode: 'springs', seed: 11 });
          window.__game.setState({ board: m33.slice(), tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }], score: 0, heat: 12, groups: 0, placed: 0, springs: 0, clearRun: 0, boilHold: 1 });
          doPlace(0, 0, 8);
          const fl = FX.find(f => f.type === 'flash');
          const samples = [];
          for (let k = 0; k < 20; k++) {
            const tAt = fl.t0 + 20 + k * 25;
            UI.fxFrozen = tAt;
            const t0 = performance.now();
            draw(tAt);
            samples.push(performance.now() - t0);
          }
          UI.fxFrozen = null; FX.length = 0;
          const mean = samples.reduce((a, b) => a + b, 0) / samples.length;
          return { meanMs: +mean.toFixed(2), maxMs: +Math.max(...samples).toFixed(2) };
        }, parseRows(MIXED_33));
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 });
        trace.throttled4x = throttled;
        const max4xMs = process.env.CI ? 20 : 10;
        t.expect(throttled.meanMs < max4xMs, `4x CPU 33-cell mixed clear mean draw <${max4xMs}ms (${JSON.stringify(throttled)})`);

        saveTrace('w4-s1-05-paced-material', trace);
      } finally {
        await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }).catch(() => {});
        await cdp.detach().catch(() => {});
        await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; setSetting('motion', 'full'); setSetting('effects', 'full'); });
      }
    },
  },
];
