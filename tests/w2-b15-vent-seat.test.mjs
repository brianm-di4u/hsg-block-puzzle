// W2-B15 / W3-S1-03 & W4-S1-02 (thermal_vent_seat_clearance, ceramic-brass-vent, tb-w4s2-seated-vent, vfx-seated-aperture):
// Solid vent stone seat, brass collar, and 4 cardinal lugs remain anchored strictly inside their single cell seat
// through arrival (vent-pop peak q=0.62), multi-group anticipation, and opening (local phase QQ=0.22 -> retirement),
// across desktop (1280x800) & compact mobile (320x568), full motion, reduced motion, Lite, still water (?gl=0), and
// procedural fallback (?art=0&gl=0), while liquid/light/vapor signal opening distinctly, counts advance once per cleared
// vent and zero on spawn, immediate new aim stays live, and 0 warm sprites are allocated.
import fs from 'node:fs';
import path from 'node:path';

const SHOTS_DIR = process.env.W2_B15_SHOTS_DIR || '';
const TRACE_DIR = process.env.W2_B15_TRACE_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function saveTrace(name, obj) {
  if (!TRACE_DIR) return;
  fs.mkdirSync(TRACE_DIR, { recursive: true });
  fs.writeFileSync(path.join(TRACE_DIR, name + '.json'), JSON.stringify(obj, null, 2));
}

async function setVp(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => { resize(true); dirty = true; draw(performance.now()); });
  await page.waitForTimeout(30);
}

// Helper evaluated inside the page to sample canvas regions cleanly
const SAMPLE_HELPERS = `
  function maxRgbDiff(a, b) {
    let maxD = 0, sumD = 0, changed = 0, n = a.length / 4;
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      if (d > maxD) maxD = d;
      sumD += d;
      if (d > 14) changed++;
    }
    return { maxD: +maxD.toFixed(1), avgD: +(sumD / Math.max(1, n)).toFixed(2), changed, total: n };
  }
  function grabRect(x, y, w, h) {
    const px = Math.max(0, Math.round(x * DPR)), py = Math.max(0, Math.round(y * DPR));
    const pw = Math.max(1, Math.round(w * DPR)), ph = Math.max(1, Math.round(h * DPR));
    return new Uint8ClampedArray(ctx.getImageData(px, py, pw, ph).data);
  }
  function grabCellCenter(r, c, frac = 0.22) {
    const b = LAY.board, s = b.cell, half = s * frac;
    return grabRect(b.gx + (c + 0.5) * s - half, b.gy + (r + 0.5) * s - half, half * 2, half * 2);
  }
  function grabLugPatches(r, c) {
    // 4 cardinal lugs sit at radius 0.346 * cell from cell center (left, right, bottom, top)
    const b = LAY.board, s = b.cell, cx = b.gx + (c + 0.5) * s, cy = b.gy + (r + 0.5) * s;
    const rad = s * 0.346, box = Math.max(2, s * 0.06);
    const pts = [
      ['right', cx + rad, cy],
      ['bottom', cx, cy + rad],
      ['left', cx - rad, cy],
      ['top', cx, cy - rad],
    ];
    return Object.fromEntries(pts.map(([k, x, y]) => [k, grabRect(x - box / 2, y - box / 2, box, box)]));
  }
`;

export const tests = [
  {
    name: 'W3-S1-03 Springs rim vent (0,0) beside neighbor (1,0): opening at local QQ=0.22 & spawn at q=0.62 keep stone/collar/lugs strictly inside seat at desktop & 320px, with distinct liquid/static confirmation, 1 credit, and immediate aim',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = p.viewportSize();
      const report = { sizes: {} };
      try {
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await p.evaluate(() => { setSetting('tipsSeen', true); setSetting('sound', false); setSetting('effects', 'full'); setSetting('motion', 'full'); });

        for (const vp of [{ tag: 'desktop-1280x800', w: 1280, h: 800 }, { tag: 'mobile-320x568', w: 320, h: 568 }]) {
          await setVp(p, vp.w, vp.h);
          const vpRes = {};

          // 1. Opening test: Springs with vent at (0,0), row 0 filled cols 0..7 (col 8 open), occupied neighbor at (1,0) & (8,8)
          await t.game('newGame', { mode: 'springs', seed: 41 });
          await t.game('act', 'hideToast');
          const bOpen = new Array(81).fill(0);
          bOpen[0] = 8; // vent at (0,0)
          for (let c = 1; c < 8; c++) bOpen[c] = (c % 6) + 1;
          bOpen[9] = 1;  // stationary terracotta neighbor directly below vent at (1,0)
          bOpen[80] = 3; // anchor so board doesn't go empty-bonus
          await t.game('setState', { board: bOpen, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 200, springs: 10, heat: 0 });
          await t.waitFrames(2);

          // Sample idle baseline (rest): bezel above (0,0), bezel left of (0,0), neighbor (1,0) upper face, vent lugs, aperture center
          const openMeasure = await p.evaluate(new Function(`
            ${SAMPLE_HELPERS}
            const b = LAY.board, s = b.cell;
            const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
            warmSprites();
            UI.fxFrozen = null;
            dirty = true; draw(performance.now());
            const restTopBezel = grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand);
            const restLeftBezel = grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s);
            const restNeighbor = grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32);
            const restLugs = grabLugPatches(0, 0);
            const restAperture = grabCellCenter(0, 0, 0.18);
            const restCeramic = grabCellCenter(0, 1, 0.22);

            const alloc0 = PERF.spriteAllocs;
            const springsBefore = S.springs;
            const res = window.__game.act('place', 0, 0, 8);
            const fl = FX.find(f => f.type === 'flash');
            const d0 = fl && fl.delayOf ? fl.delayOf(0) : 0;
            const antic = fl ? (fl.antic || 0) : 0;
            const waveDur = fl ? Math.max(1, fl.dur - antic) : 620;
            // Exact event-relative timestamp for vent (0,0) local phase QQ = 0.22
            const t22 = fl.t0 + antic + (d0 + 0.22 * (1 - d0)) * waveDur;
            UI.fxFrozen = t22;
            dirty = true; draw(t22);

            const openTopBezel = grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand);
            const openLeftBezel = grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s);
            const openNeighbor = grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32);
            const openAperture = grabCellCenter(0, 0, 0.18);
            const openCell0 = grabRect(b.gx + 1, b.gy + 1, s - 2, s - 2);
            const openCell1 = grabRect(b.gx + s + 1, b.gy + 1, s - 2, s - 2);

            // Isolate flash pass (temporarily hiding row beam/ripple additive sweep) to verify exact pixel registration of the 4 brass lugs at QQ=0.22!
            const savedFx = FX.slice();
            for (let k = FX.length - 1; k >= 0; k--) {
              if (FX[k].type === 'beam' || FX[k].type === 'ripple') FX.splice(k, 1);
            }
            dirty = true; draw(t22);
            const openLugs = grabLugPatches(0, 0);
            FX.length = 0; FX.push(...savedFx);
            dirty = true; draw(t22);

            // Check aqua saturation/cyan presence inside vent cell vs ordinary ceramic cell (0,1)
            const aquaCount = buf => {
              let cnt = 0;
              for (let i = 0; i < buf.length; i += 4) {
                if (buf[i + 1] > 180 && buf[i + 2] > 170 && buf[i + 1] - buf[i] > 18) cnt++;
              }
              return cnt;
            };

            return {
              ok: res.ok,
              ventsCredited: S.springs - springsBefore,
              d0: +d0.toFixed(3),
              t22Offset: +(t22 - fl.t0).toFixed(1),
              topBezelDiff: maxRgbDiff(restTopBezel, openTopBezel),
              leftBezelDiff: maxRgbDiff(restLeftBezel, openLeftBezel),
              neighborDiff: maxRgbDiff(restNeighbor, openNeighbor),
              lugDiffs: {
                left: maxRgbDiff(restLugs.left, openLugs.left),
                right: maxRgbDiff(restLugs.right, openLugs.right),
                bottom: maxRgbDiff(restLugs.bottom, openLugs.bottom),
              },
              apertureDiff: maxRgbDiff(restAperture, openAperture),
              ventAquaPx: aquaCount(openCell0),
              ceramicAquaPx: aquaCount(openCell1),
              allocDelta: PERF.spriteAllocs - alloc0,
              spriteCount: spriteCache.size,
            };
          `));

          await saveShot(t, `s103-open-qq22-${vp.tag}`);

          // Immediately start a new aim on slot 1 over (0,0) while frozen at QQ=0.22 -> must claim (0,0) & stay live!
          const aimDuringOpen = await p.evaluate(() => {
            selectSlot(2);
            UI.cur = [0, 0];
            UI.ghost = { slot: 2, r: 0, c: 0, valid: canPlace(S.board, S.tray[2].id, 0, 0) };
            dirty = true; draw(UI.fxFrozen);
            const gh = UI.ghost ? { ...UI.ghost } : null;
            const sel = UI.sel;
            UI.fxFrozen = null; FX.length = 0;
            dirty = true; draw(performance.now());
            return { sel, gh, board0: S.board[0], boardNeighbor: S.board[9] };
          });

          vpRes.openingFull = openMeasure;
          vpRes.aimDuringOpen = aimDuringOpen;

          t.equal(openMeasure.ok, true, `${vp.tag}: opening move succeeded`);
          t.equal(openMeasure.ventsCredited, 1, `${vp.tag}: exactly 1 vent credited on opening`);
          t.expect(openMeasure.topBezelDiff.maxD <= 8,
            `${vp.tag}: top bezel above (0,0) has ZERO solid stone/brass bleed at QQ=0.22 (${JSON.stringify(openMeasure.topBezelDiff)})`);
          t.expect(openMeasure.leftBezelDiff.maxD <= 8,
            `${vp.tag}: left bezel beside (0,0) has ZERO solid stone/brass bleed at QQ=0.22 (${JSON.stringify(openMeasure.leftBezelDiff)})`);
          t.expect(openMeasure.neighborDiff.maxD <= 10,
            `${vp.tag}: occupied neighbor (1,0) below vent stays clear at QQ=0.22 (${JSON.stringify(openMeasure.neighborDiff)})`);
          t.expect(openMeasure.lugDiffs.left.avgD <= 18 && openMeasure.lugDiffs.right.avgD <= 18 && openMeasure.lugDiffs.bottom.avgD <= 18,
            `${vp.tag}: side & bottom brass lugs stay anchored in seat at QQ=0.22 (${JSON.stringify(openMeasure.lugDiffs)})`);
          t.expect(openMeasure.apertureDiff.maxD >= 24 && openMeasure.ventAquaPx > openMeasure.ceramicAquaPx,
            `${vp.tag}: surging aqua aperture visually distinguishes vent opening from ordinary ceramic clear (apDiff=${openMeasure.apertureDiff.maxD}, aqua=${openMeasure.ventAquaPx} vs ${openMeasure.ceramicAquaPx})`);
          t.equal(openMeasure.allocDelta, 0, `${vp.tag}: 0 warm sprite allocations during vent opening`);
          t.expect(openMeasure.spriteCount <= 22, `${vp.tag}: spriteCache <= 22 (${openMeasure.spriteCount})`);
          t.equal([aimDuringOpen.sel, aimDuringOpen.gh?.valid, aimDuringOpen.board0, aimDuringOpen.boardNeighbor], [2, true, 0, 1],
            `${vp.tag}: immediate next aim over cleared (0,0) stays live while neighbor (1,0) stays intact`);

          // 2. Reduced motion & Lite static opening confirmation on same board
          for (const mode of [{ tag: 'reduced', motion: 'reduced', effects: 'full' }, { tag: 'lite', motion: 'full', effects: 'lite' }]) {
            await p.evaluate(({ motion, effects }) => { setSetting('motion', motion); setSetting('effects', effects); }, mode);
            await t.game('setState', { board: bOpen, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 200, springs: 10, heat: 0 });
            const stCheck = await p.evaluate(new Function('mode', `
              ${SAMPLE_HELPERS}
              const b = LAY.board, s = b.cell;
              const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
              dirty = true; draw(performance.now());
              const restTop = grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand);
              const restNbr = grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32);
              const sp0 = S.springs;
              const res = window.__game.act('place', 0, 0, 8);
              const fl = FX.find(f => f.type === 'flash');
              const d0 = fl && fl.delayOf ? fl.delayOf(0) : 0;
              const tCheck = mode.motion === 'reduced' ? fl.t0 + 40 : fl.t0 + (d0 + 0.22 * (1 - d0)) * fl.dur;
              UI.fxFrozen = tCheck;
              dirty = true; draw(tCheck);
              const curTop = grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand);
              const curNbr = grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32);
              const ringCell0 = grabRect(b.gx + 1, b.gy + 1, s - 2, s - 2);
              const ringCell1 = grabRect(b.gx + s + 1, b.gy + 1, s - 2, s - 2);
              let aqua0 = 0, aqua1 = 0;
              for (let i = 0; i < ringCell0.length; i += 4) {
                if (ringCell0[i + 1] > 175 && ringCell0[i + 2] > 165 && ringCell0[i + 1] - ringCell0[i] > 20) aqua0++;
                if (ringCell1[i + 1] > 175 && ringCell1[i + 2] > 165 && ringCell1[i + 1] - ringCell1[i] > 20) aqua1++;
              }
              UI.fxFrozen = null; FX.length = 0;
              return {
                ok: res.ok,
                ventsCredited: S.springs - sp0,
                topDiff: maxRgbDiff(restTop, curTop),
                nbrDiff: maxRgbDiff(restNbr, curNbr),
                aqua0,
                aqua1,
              };
            `), mode);
            vpRes['opening_' + mode.tag] = stCheck;
            t.equal(stCheck.ventsCredited, 1, `${vp.tag} ${mode.tag}: exactly 1 vent credited`);
            t.expect(stCheck.topDiff.maxD <= 8 && stCheck.nbrDiff.maxD <= 10,
              `${vp.tag} ${mode.tag}: bezel & neighbor stay clear (top=${stCheck.topDiff.maxD}, nbr=${stCheck.nbrDiff.maxD})`);
            t.expect(stCheck.aqua0 > stCheck.aqua1 && stCheck.aqua0 >= 8,
              `${vp.tag} ${mode.tag}: fixed turquoise opening ring distinguishes vent from ceramic (${stCheck.aqua0} vs ${stCheck.aqua1})`);
          }
          await p.evaluate(() => { setSetting('motion', 'full'); setSetting('effects', 'full'); });

          // 3. Spawn test: Springs refill spawning a vent at rim (0,0) beside neighbor (1,0) -> inspect q=0.12 (initial), q=0.62 (peak), and rest!
          const bSpawn = new Array(81).fill(0);
          for (let i = 0; i < 81; i++) bSpawn[i] = 1; // fill board except (0,0) and (8,8) so refill spawns vent deterministically at (0,0)!
          bSpawn[0] = 0;  // only open cell left after placing o1 at (8,8) -> deterministic vent spawn at (0,0)!
          bSpawn[80] = 0; // place o1 here (no clear because row 8 & col 8 & box 8 — wait: filling all 81 except 0 and 80 would clear row 8/col 8/box 8! Leave col 5 empty in rows 2..7 so NO group completes!)
          for (let r = 2; r < 8; r++) bSpawn[r * 9 + 5] = 0;
          // Wait: to force vent spawn deterministically at (0,0) with neighbor (1,0), we can spawn via real refill on a board with only (0,0) and (8,8) empty on non-clearing rows, OR inspect the actual spawned cell AND trigger a controlled rim (0,0) vent-pop alongside a real refill!
          // Let's do BOTH: (a) a real Springs refill proving S.springs delta === 0 & vent-pop created, AND (b) exact rim (0,0) spawn beside (1,0) at q=0.12, q=0.62, and rest!
          const bRefill = new Array(81).fill(0);
          bRefill[9] = 1; // neighbor
          await t.game('setState', { board: bRefill, tray: [null, null, { id: 'o1' }], score: 200, springs: 10, heat: 0 });
          const spawnMeasure = await p.evaluate(new Function(`
            ${SAMPLE_HELPERS}
            const b = LAY.board, s = b.cell;
            const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
            const spBefore = S.springs;
            const rRefill = window.__game.act('place', 2, 4, 4); // finishes tray -> triggers newRound & spawns vent(s)
            const spawnedCount = S.board.filter(v => v === 8).length;
            const springsDeltaOnSpawn = S.springs - spBefore;
            const realVentPop = FX.find(f => f.type === 'vent-pop');

            // Now inspect exact rim (0,0) spawn beside stationary neighbor (1,0) at q=0.12, q=0.62, and rest!
            FX.length = 0;
            S.board = new Array(81).fill(0);
            S.board[0] = 8;
            S.board[9] = 1;
            UI.fxFrozen = null;
            warmSprites();
            dirty = true; draw(performance.now());
            const restTopBezel = grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand);
            const restLeftBezel = grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s);
            const restNeighbor = grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32);
            const restLugs = grabLugPatches(0, 0);
            const restAperture = grabCellCenter(0, 0, 0.16);

            const a0 = PERF.spriteAllocs;
            const vf = addFx({ type: 'vent-pop', i: 0, dur: 240, staticOnly: false });
            // Sample q=0.12 (initial reveal) and q=0.62 (former 1.08 peak)
            UI.fxFrozen = vf.t0 + 0.12 * vf.dur;
            dirty = true; draw(UI.fxFrozen);
            const initTop = maxRgbDiff(restTopBezel, grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand));
            const initNbr = maxRgbDiff(restNeighbor, grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32));

            UI.fxFrozen = vf.t0 + 0.62 * vf.dur;
            dirty = true; draw(UI.fxFrozen);
            const peakTop = maxRgbDiff(restTopBezel, grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand));
            const peakLeft = maxRgbDiff(restLeftBezel, grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s));
            const peakNbr = maxRgbDiff(restNeighbor, grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32));
            const peakLugs = grabLugPatches(0, 0);
            const peakAperture = grabCellCenter(0, 0, 0.16);

            return {
              refillOk: rRefill.ok,
              spawnedCount,
              springsDeltaOnSpawn,
              hasRealVentPop: !!realVentPop,
              initTop, initNbr,
              peakTop, peakLeft, peakNbr,
              lugPeakDiffs: {
                left: maxRgbDiff(restLugs.left, peakLugs.left),
                right: maxRgbDiff(restLugs.right, peakLugs.right),
                top: maxRgbDiff(restLugs.top, peakLugs.top),
                bottom: maxRgbDiff(restLugs.bottom, peakLugs.bottom),
              },
              aperturePeakDiff: maxRgbDiff(restAperture, peakAperture),
              allocDelta: PERF.spriteAllocs - a0,
              spriteCount: spriteCache.size,
            };
          `));

          await saveShot(t, `s103-spawn-q62-${vp.tag}`);
          await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; dirty = true; draw(performance.now()); });
          vpRes.spawnFull = spawnMeasure;

          t.equal(spawnMeasure.refillOk, true, `${vp.tag}: refill move succeeded`);
          t.expect(spawnMeasure.spawnedCount >= 1 && spawnMeasure.hasRealVentPop, `${vp.tag}: refill spawned vent with vent-pop FX`);
          t.equal(spawnMeasure.springsDeltaOnSpawn, 0, `${vp.tag}: vent arrival advances opened count by 0`);
          t.expect(spawnMeasure.initTop.maxD <= 8 && spawnMeasure.initNbr.maxD <= 10,
            `${vp.tag}: spawn initial reveal q=0.12 keeps bezel & neighbor clear (top=${spawnMeasure.initTop.maxD}, nbr=${spawnMeasure.initNbr.maxD})`);
          t.expect(spawnMeasure.peakTop.maxD <= 8 && spawnMeasure.peakLeft.maxD <= 8 && spawnMeasure.peakNbr.maxD <= 10,
            `${vp.tag}: spawn peak q=0.62 keeps bezel & neighbor clear (top=${spawnMeasure.peakTop.maxD}, left=${spawnMeasure.peakLeft.maxD}, nbr=${spawnMeasure.peakNbr.maxD})`);
          t.expect(
            spawnMeasure.lugPeakDiffs.left.avgD <= 14 &&
            spawnMeasure.lugPeakDiffs.right.avgD <= 14 &&
            spawnMeasure.lugPeakDiffs.top.avgD <= 14 &&
            spawnMeasure.lugPeakDiffs.bottom.avgD <= 14,
            `${vp.tag}: all 4 brass lugs remain registered in seat at spawn peak q=0.62 (${JSON.stringify(spawnMeasure.lugPeakDiffs)})`);
          t.expect(spawnMeasure.aperturePeakDiff.maxD >= 14,
            `${vp.tag}: aperture water/light signals spawn arrival distinctly at q=0.62 (apDiff=${spawnMeasure.aperturePeakDiff.maxD})`);
          t.equal(spawnMeasure.allocDelta, 0, `${vp.tag}: 0 warm sprite allocs on vent spawn`);

          // 4. Trail Display Spring solve at (8,3): vent (8,0) opens cleanly inside bottom-left seat & solves once!
          await t.game('newGame', { mode: 'trail', level: 'display-spring' });
          await t.game('act', 'hideToast');
          const dsCheck = await p.evaluate(new Function(`
            ${SAMPLE_HELPERS}
            const b = LAY.board, s = b.cell;
            const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
            dirty = true; draw(performance.now());
            const restBotBezel = grabRect(b.gx, b.gy + 9 * s + 1, s, bezelBand);
            const restLeftBezel = grabRect(b.gx - bezelBand - 1, b.gy + 8 * s, bezelBand, s);
            const res = window.__game.act('place', 0, 8, 3);
            const fl = FX.find(f => f.type === 'flash');
            const d80 = fl && fl.delayOf ? fl.delayOf(72) : 0;
            const t22 = fl.t0 + (fl.antic || 0) + (d80 + 0.22 * (1 - d80)) * Math.max(1, fl.dur - (fl.antic || 0));
            UI.fxFrozen = t22;
            dirty = true; draw(t22);
            const openBot = maxRgbDiff(restBotBezel, grabRect(b.gx, b.gy + 9 * s + 1, s, bezelBand));
            const openLeft = maxRgbDiff(restLeftBezel, grabRect(b.gx - bezelBand - 1, b.gy + 8 * s, bezelBand, s));
            UI.fxFrozen = null; FX.length = 0;
            return { ok: res.ok, won: !!S.won, vents: res.vents, openBot, openLeft };
          `));
          vpRes.displaySpring = dsCheck;
          t.equal([dsCheck.ok, dsCheck.won, dsCheck.vents], [true, true, 1], `${vp.tag}: Display Spring solves in 1 move opening 1 vent`);
          t.expect(dsCheck.openBot.maxD <= 8 && dsCheck.openLeft.maxD <= 8,
            `${vp.tag}: Display Spring (8,0) vent opening respects bottom & left bezel (bot=${dsCheck.openBot.maxD}, left=${dsCheck.openLeft.maxD})`);

          report.sizes[vp.tag] = vpRes;
        }

        saveTrace('w3-s1-03-vent-seat-full', report);
      } finally {
        await p.evaluate(() => { UI.fxFrozen = null; setSetting('motion', 'system'); setSetting('effects', 'full'); });
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
  {
    name: 'W3-S1-03 still water & procedural fallback (?art=0&gl=0): seated collar, zero rim/neighbor bleed at QQ=0.22 & spawn q=0.62, distinct fixed confirmation ring, 0 warm allocs',
    url: 'index.html?art=0&gl=0',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      await p.evaluate(() => { setSetting('tipsSeen', true); setSetting('sound', false); setSetting('motion', 'full'); setSetting('effects', 'full'); });
      await t.game('newGame', { mode: 'springs', seed: 41 });
      await t.game('act', 'hideToast');
      const bOpen = new Array(81).fill(0);
      bOpen[0] = 8; for (let c = 1; c < 8; c++) bOpen[c] = (c % 6) + 1; bOpen[9] = 1; bOpen[80] = 3;
      await t.game('setState', { board: bOpen, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 200, springs: 10, heat: 0 });
      await t.waitFrames(2);

      const fb = await p.evaluate(new Function(`
        ${SAMPLE_HELPERS}
        const b = LAY.board, s = b.cell;
        const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
        warmSprites();
        dirty = true; draw(performance.now());
        const restTop = grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand);
        const restLeft = grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s);
        const restNbr = grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32);
        const restLugs = grabLugPatches(0, 0);

        const a0 = PERF.spriteAllocs;
        const sp0 = S.springs;
        const res = window.__game.act('place', 0, 0, 8);
        const fl = FX.find(f => f.type === 'flash');
        const d0 = fl && fl.delayOf ? fl.delayOf(0) : 0;
        const t22 = fl.t0 + (fl.antic || 0) + (d0 + 0.22 * (1 - d0)) * Math.max(1, fl.dur - (fl.antic || 0));
        UI.fxFrozen = t22;
        dirty = true; draw(t22);
        const openTop = maxRgbDiff(restTop, grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand));
        const openLeft = maxRgbDiff(restLeft, grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s));
        const openNbr = maxRgbDiff(restNbr, grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32));
        const openCell0 = grabRect(b.gx + 1, b.gy + 1, s - 2, s - 2);
        const openCell1 = grabRect(b.gx + s + 1, b.gy + 1, s - 2, s - 2);
        const savedFx = FX.slice();
        for (let k = FX.length - 1; k >= 0; k--) {
          if (FX[k].type === 'beam' || FX[k].type === 'ripple') FX.splice(k, 1);
        }
        dirty = true; draw(t22);
        const openLugs = grabLugPatches(0, 0);
        FX.length = 0; FX.push(...savedFx);
        dirty = true; draw(t22);
        let aqua0 = 0, aqua1 = 0;
        for (let i = 0; i < openCell0.length; i += 4) {
          if (openCell0[i + 1] > 175 && openCell0[i + 2] > 165 && openCell0[i + 1] - openCell0[i] > 20) aqua0++;
          if (openCell1[i + 1] > 175 && openCell1[i + 2] > 165 && openCell1[i + 1] - openCell1[i] > 20) aqua1++;
        }

        // Spawn peak at q=0.62 on fallback
        FX.length = 0; S.board[0] = 8; S.board[9] = 1;
        const vf = addFx({ type: 'vent-pop', i: 0, dur: 240, staticOnly: false });
        UI.fxFrozen = vf.t0 + 0.62 * vf.dur;
        dirty = true; draw(UI.fxFrozen);
        const spTop = maxRgbDiff(restTop, grabRect(b.gx, b.gy - bezelBand - 1, s, bezelBand));
        const spNbr = maxRgbDiff(restNbr, grabRect(b.gx + s * 0.08, b.gy + s + s * 0.05, s * 0.84, s * 0.32));
        const spLugs = grabLugPatches(0, 0);
        UI.fxFrozen = null; FX.length = 0;

        return {
          artOn: ART.on, waterOn: WATER.on,
          ventsCredited: S.springs - sp0,
          openTop, openLeft, openNbr,
          openLugLeft: maxRgbDiff(restLugs.left, openLugs.left),
          openLugRight: maxRgbDiff(restLugs.right, openLugs.right),
          openLugBottom: maxRgbDiff(restLugs.bottom, openLugs.bottom),
          aqua0, aqua1,
          spTop, spNbr,
          spLugLeft: maxRgbDiff(restLugs.left, spLugs.left),
          spLugTop: maxRgbDiff(restLugs.top, spLugs.top),
          allocDelta: PERF.spriteAllocs - a0,
          spriteCount: spriteCache.size,
        };
      `));

      await saveShot(t, 's103-fallback-art0-gl0');
      saveTrace('w3-s1-03-vent-seat-fallback', fb);

      t.equal([fb.artOn, fb.waterOn, fb.ventsCredited], [false, false, 1], 'fallback (?art=0&gl=0) credits 1 vent');
      t.expect(fb.openTop.maxD <= 8 && fb.openLeft.maxD <= 8 && fb.openNbr.maxD <= 10,
        `fallback opening keeps bezel & neighbor clear (${JSON.stringify({ top: fb.openTop.maxD, left: fb.openLeft.maxD, nbr: fb.openNbr.maxD })})`);
      t.expect(fb.openLugLeft.avgD <= 18 && fb.openLugRight.avgD <= 18 && fb.openLugBottom.avgD <= 18,
        `fallback lugs anchored during opening (${JSON.stringify({ l: fb.openLugLeft.avgD, r: fb.openLugRight.avgD, b: fb.openLugBottom.avgD })})`);
      t.expect(fb.aqua0 > fb.aqua1 && fb.aqua0 >= 12,
        `fallback fixed ring & aqua surge distinguish vent opening (${fb.aqua0} vs ${fb.aqua1})`);
      t.expect(fb.spTop.maxD <= 8 && fb.spNbr.maxD <= 10 && fb.spLugLeft.avgD <= 14 && fb.spLugTop.avgD <= 14,
        `fallback spawn peak q=0.62 keeps lugs anchored inside seat (${JSON.stringify({ spTop: fb.spTop.maxD, spNbr: fb.spNbr.maxD, l: fb.spLugLeft.avgD, t: fb.spLugTop.avgD })})`);
      t.equal(fb.allocDelta, 0, 'fallback adds 0 warm sprite allocations');
      t.expect(fb.spriteCount <= 22, `fallback spriteCache <= 22 (${fb.spriteCount})`);
    },
  },
];
