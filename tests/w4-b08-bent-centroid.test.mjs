// WF-7 Wave 4, Batch W4-B08 — W4-S1-04 (ceramic-bent-weight):
// Non-regression guardrail for occupied-cell centroid dry impact (already implemented in
// Wave 3 f01fe52 / W4-S1-05 & Wave 2 56921de / W3-S5-06):
// Verifies v5a (1.1, 1.1) and mirror v5b (1.9, 1.1) vs symmetric i5h (2.5, 0.5) on a clear
// board away from walls across desktop and mobile: exact dry WATER.ripple origin, live WebGL
// ripple energy centroid, landing squash-and-stretch pivot (boundedLandTransform + live
// ctx.getTransform()), scheduled impact pan + StereoPannerNode.pan.value, index-space res.at
// & clearing delayOf asymmetry with preserved group-centered clear water responses, unchanged
// rectangular pickup/ghost/keyboard aim coordinates, and identical occupancy muted, reduced-
// motion, and without WebGL (?gl=0).
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const EMPTY = () => new Array(81).fill(0);

function writeTrace(name, data) {
  const dir = process.env.W4_B08_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

async function saveShot(t, name) {
  const dir = process.env.W4_B08_SHOTS;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W4-S1-04 (ceramic-bent-weight): v5a (1.1,1.1) vs i5h (2.5,0.5) dry ripple, WebGL ripple center, landing pivot, StereoPannerNode pan, clearing delayOf & group water, rectangular aim preservation, muted & reduced-motion frames',
    url: 'index.html?gl=force',
    viewports: BOTH,
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };

      await t.game('act', 'loadAllArt');
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });

      // 1. All 40 PIECE_IDS match exact arithmetic mean of occupied cell centers (dc + 0.5, dr + 0.5).
      const catalogCheck = await p.evaluate(() => {
        const mismatches = [];
        const samples = {};
        for (const id of PIECE_IDS) {
          const pc = PIECES[id];
          const [cx, cy] = pieceCentroid(pc);
          let sx = 0, sy = 0;
          for (const [dr, dc] of pc.cells) { sx += dc + 0.5; sy += dr + 0.5; }
          const mx = sx / pc.cells.length, my = sy / pc.cells.length;
          if (Math.abs(cx - mx) > 1e-9 || Math.abs(cy - my) > 1e-9) {
            mismatches.push({ id, got: [cx, cy], want: [mx, my] });
          }
          if (['v5a', 'v5b', 'v5c', 'v5d', 'i5h', 'i5v', 'l4a', 'c3a'].includes(id)) {
            samples[id] = [+cx.toFixed(4), +cy.toFixed(4)];
          }
        }
        return { total: PIECE_IDS.length, mismatches, samples };
      });
      trace.catalogCheck = catalogCheck;
      t.equal(catalogCheck.total, 40, 'all 40 catalog shapes checked');
      t.equal(catalogCheck.mismatches, [], `pieceCentroid matches exact occupied cell average for all 40 pieces`);
      t.equal(catalogCheck.samples.v5a, [1.1, 1.1], 'v5a occupied centroid is [1.1, 1.1]');
      t.equal(catalogCheck.samples.v5b, [1.9, 1.1], 'v5b occupied centroid is [1.9, 1.1]');
      t.equal(catalogCheck.samples.v5c, [1.1, 1.9], 'v5c occupied centroid is [1.1, 1.9]');
      t.equal(catalogCheck.samples.v5d, [1.9, 1.9], 'v5d occupied centroid is [1.9, 1.9]');
      t.equal(catalogCheck.samples.i5h, [2.5, 0.5], 'i5h occupied centroid is [2.5, 0.5]');

      // Helper: runs one dry placement and captures ripple, WebGL ripple energy center,
      // boundedLandTransform + actual rendered ctx.getTransform() pivot, sfx pan, StereoPannerNode,
      // and exact board occupancy.
      const runDryPlacement = async ({ id, r, c, sound = true, motion = 'full', measureGl = false, leaveFrozenAt = null }) => {
        await t.game('act', 'setting', 'sound', sound);
        await t.game('act', 'setting', 'motion', motion);
        await t.game('newGame', { mode: 'classic', seed: 19 });
        await t.game('act', 'hideToast');
        await t.game('setState', {
          board: EMPTY(),
          tray: [{ id }, { id: 'i5h' }, { id: 'o1' }],
          score: 0, heat: 0, groups: 0, placed: 0,
        });
        await t.waitFrames(2);

        return p.evaluate(({ pid, row, col, doGl, freezeQ }) => {
          const b = LAY.board, cell = b.cell;
          const prevWaterPhase = FX_CLK.waterPhase;
          FX_CLK.waterPhase = 2.0;
          UI.fxFrozen = null;
          FX.length = 0; WATER.clear();
          dirty = true; draw(performance.now());
          const sp0 = PERF.spriteAllocs;

          // Baseline WebGL water framebuffer with zero ripples at fixed waterPhase
          let baseGl = null;
          const sz = WATER.size;
          if (doGl && WATER.on && WATER.gl && sz) {
            baseGl = new Uint8Array(sz * sz * 4);
            WATER.last = 0; WATER.draw(performance.now(), b, 0, 0);
            WATER.gl.readPixels(0, 0, sz, sz, WATER.gl.RGBA, WATER.gl.UNSIGNED_BYTE, baseGl);
          }

          window.__game.act('clearCues');
          const ripples = [];
          const origRip = WATER.ripple;
          WATER.ripple = (x, y, s) => { ripples.push({ x, y, s }); return origRip(x, y, s); };
          const sfxCalls = [];
          const panners = [];
          const origSfx = sfx;
          const origCreatePanner = AU.ctx && AU.ctx.createStereoPanner ? AU.ctx.createStereoPanner.bind(AU.ctx) : null;
          let activeCue = '';
          if (AU.ctx && origCreatePanner) {
            Object.defineProperty(AU.ctx, 'createStereoPanner', {
              configurable: true,
              writable: true,
              value: () => {
                const node = origCreatePanner();
                const rec = { cue: activeCue, pan: 0 };
                panners.push(rec);
                const origDesc = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
                Object.defineProperty(node.pan, 'value', {
                  configurable: true,
                  get() { return origDesc.get.call(this); },
                  set(v) { rec.pan = +Number(v).toFixed(4); return origDesc.set.call(this, v); },
                });
                return node;
              },
            });
          }
          sfx = (name, opt) => {
            const prev = activeCue;
            activeCue = name;
            sfxCalls.push({ name, pan: opt && Number.isFinite(opt.pan) ? +opt.pan.toFixed(4) : 0, n: opt?.n || 0 });
            try { return origSfx(name, opt); } finally { activeCue = prev; }
          };

          let res;
          try {
            res = doPlace(0, row, col);
          } finally {
            WATER.ripple = origRip;
            sfx = origSfx;
            if (AU.ctx && origCreatePanner) {
              Object.defineProperty(AU.ctx, 'createStereoPanner', { configurable: true, writable: true, value: origCreatePanner });
            }
          }

          const lf = FX.find(f => f.type === 'land') || null;
          const tr32 = lf ? boundedLandTransform(lf, 0.32, cell, S.board) : null;

          // Measure ACTUAL canvas transform pivot applied during draw() at q = 0.32 (peak compression)
          let drawPivotLocal = null;
          let drawScale = null;
          if (lf && !lf.staticOnly && !reducedMotion()) {
            const t32 = lf.t0 + 0.32 * lf.dur;
            let captured = null;
            const origDT = drawTile;
            drawTile = function (code, x, y, s, alpha, variant) {
              if (!captured) {
                const m = ctx.getTransform();
                const sx = m.a / DPR, sy = m.d / DPR;
                if (Math.abs(sx - 1) > 1e-4 && Math.abs(sy - 1) > 1e-4) {
                  const cgx = (m.e / DPR) / (1 - sx);
                  const cgy = ((m.f / DPR) - tr32.dy) / (1 - sy);
                  captured = {
                    pxLocal: +(((cgx - b.gx) / cell) - col).toFixed(4),
                    pyLocal: +(((cgy - b.gy) / cell) - row).toFixed(4),
                    sx: +sx.toFixed(5),
                    sy: +sy.toFixed(5),
                  };
                }
              }
              return origDT.call(this, code, x, y, s, alpha, variant);
            };
            try {
              UI.fxFrozen = t32;
              dirty = true; draw(t32);
            } finally {
              drawTile = origDT;
              UI.fxFrozen = null;
            }
            if (captured) {
              drawPivotLocal = [captured.pxLocal, captured.pyLocal];
              drawScale = [captured.sx, captured.sy];
            }
          }

          // Measure live WebGL water ripple pixel-energy centroid at age = 140 ms (entire wavefront inside 9x9 basin)
          let glRippleLocal = null;
          let glTotalEnergy = 0;
          if (doGl && baseGl && WATER.on && WATER.gl && WATER.ripples.length) {
            const ripT = WATER.ripples[0].t0 + 140;
            const curGl = new Uint8Array(sz * sz * 4);
            UI.fxFrozen = ripT;
            WATER.last = 0; WATER.draw(ripT, b, 0, 0);
            WATER.gl.readPixels(0, 0, sz, sz, WATER.gl.RGBA, WATER.gl.UNSIGNED_BYTE, curGl);
            UI.fxFrozen = null;
            let wx = 0, wy = 0, wSum = 0;
            for (let py = 0; py < sz; py++) {
              // WebGL readPixels row 0 is bottom -> top-down uv.y = 1 - (py + 0.5) / sz
              const gyCell = (1 - (py + 0.5) / sz) * 9;
              for (let px = 0; px < sz; px++) {
                const idx = (py * sz + px) * 4;
                const d = Math.abs(curGl[idx] - baseGl[idx]) + Math.abs(curGl[idx + 1] - baseGl[idx + 1]) + Math.abs(curGl[idx + 2] - baseGl[idx + 2]);
                if (d >= 3) {
                  const gxCell = ((px + 0.5) / sz) * 9;
                  wx += gxCell * d;
                  wy += gyCell * d;
                  wSum += d;
                }
              }
            }
            glTotalEnergy = wSum;
            if (wSum > 0) glRippleLocal = [+((wx / wSum) - col).toFixed(3), +((wy / wSum) - row).toFixed(3)];
          }

          // Optionally freeze frame for visual inspection screenshot
          if (freezeQ != null && lf) {
            const tFreeze = lf.t0 + freezeQ * lf.dur;
            UI.fxFrozen = tFreeze;
            dirty = true; draw(tFreeze);
          } else {
            FX_CLK.waterPhase = prevWaterPhase;
            UI.fxFrozen = null;
          }

          const occupied = [];
          for (let i = 0; i < 81; i++) if (S.board[i]) occupied.push(i);
          const pc = PIECES[pid];
          let avgX = 0, avgY = 0;
          for (const [dr, dc] of pc.cells) { avgX += dc + 0.5; avgY += dr + 0.5; }
          avgX /= pc.cells.length; avgY /= pc.cells.length;

          const rip = ripples[0] || null;
          const storedRip = WATER.ripples[0] || null;
          const placeSfx = sfxCalls.find(x => x.name === 'place') || null;
          const placePanner = panners.find(x => x.cue === 'place') || null;
          return {
            ok: !!res.ok,
            waterOn: WATER.on,
            occupied,
            notchCell: S.board[(row + 1) * 9 + (col + 1)],
            expectedLocal: [+avgX.toFixed(4), +avgY.toFixed(4)],
            rippleCount: ripples.length,
            rippleLocal: rip ? [+(rip.x * 9 - col).toFixed(4), +(rip.y * 9 - row).toFixed(4)] : null,
            rippleStrength: rip ? +rip.s.toFixed(4) : null,
            storedRippleLocal: storedRip ? [+(storedRip.x * 9 - col).toFixed(4), +(storedRip.y * 9 - row).toFixed(4)] : null,
            glRippleLocal,
            glTotalEnergy,
            atLocal: res.at ? [+(res.at[0] - row).toFixed(4), +(res.at[1] - col).toFixed(4)] : null,
            landStaticOnly: lf ? !!lf.staticOnly : null,
            landDur: lf ? lf.dur : null,
            landPivotLocal: tr32 ? [+(tr32.px - col).toFixed(4), +(tr32.py - row).toFixed(4)] : null,
            drawPivotLocal,
            drawScale,
            pan: placeSfx ? placeSfx.pan : null,
            pannerPan: placePanner ? placePanner.pan : null,
            pannerCount: panners.length,
            heard: window.__game.act('heardCues').slice(),
            spriteDelta: PERF.spriteAllocs - sp0,
            sprites: spriteCache.size,
          };
        }, { pid: id, row: r, col: c, doGl: measureGl, freezeQ: leaveFrozenAt });
      };

      // 2. Primary V5A at (3,3) away from walls vs symmetric I5H at (4,2) & mirror V5B at (3,3).
      const v5aLive = await runDryPlacement({ id: 'v5a', r: 3, c: 3, sound: true, motion: 'full', measureGl: true, leaveFrozenAt: 0.32 });
      await saveShot(t, `w4-s1-04-v5a-live-${t.viewport}`);
      await p.evaluate(() => { UI.fxFrozen = null; FX_CLK.waterPhase = null; });

      const v5bLive = await runDryPlacement({ id: 'v5b', r: 3, c: 3, sound: true, motion: 'full', measureGl: false });
      const i5hLive = await runDryPlacement({ id: 'i5h', r: 4, c: 2, sound: true, motion: 'full', measureGl: true, leaveFrozenAt: 0.32 });
      await saveShot(t, `w4-s1-04-i5h-live-${t.viewport}`);
      await p.evaluate(() => { UI.fxFrozen = null; FX_CLK.waterPhase = null; });

      const v5aMuted = await runDryPlacement({ id: 'v5a', r: 3, c: 3, sound: false, motion: 'full', measureGl: false });
      const i5hMuted = await runDryPlacement({ id: 'i5h', r: 4, c: 2, sound: false, motion: 'full', measureGl: false });
      const v5aStill = await runDryPlacement({ id: 'v5a', r: 3, c: 3, sound: true, motion: 'reduced', measureGl: false, leaveFrozenAt: 0.18 });
      await saveShot(t, `w4-s1-04-v5a-still-reduced-${t.viewport}`);
      await p.evaluate(() => { UI.fxFrozen = null; FX_CLK.waterPhase = null; setSetting('motion', 'full'); setSetting('sound', true); });

      trace.dryPlacements = { v5aLive, v5bLive, i5hLive, v5aMuted, i5hMuted, v5aStill };

      const wantV5aCells = [30, 31, 32, 39, 48];
      const wantI5hCells = [38, 39, 40, 41, 42];
      const wantV5aPan = +(((3 + 1.1) - 4.5) / 4.5 * 0.6).toFixed(4); // -0.0533
      const wantV5bPan = +(((3 + 1.9) - 4.5) / 4.5 * 0.6).toFixed(4); // +0.0533

      t.equal(v5aLive.waterOn, true, 'WebGL water active under ?gl=force');
      t.equal(v5aLive.occupied, wantV5aCells, 'v5a at (3,3) occupies exact 5 cells [30,31,32,39,48]');
      t.equal(v5aLive.notchCell, 0, 'v5a notch (4,4) stays empty');
      t.equal(v5aLive.rippleLocal, [1.1, 1.1], `v5a dry WATER.ripple starts at [1.1, 1.1] (got ${JSON.stringify(v5aLive.rippleLocal)})`);
      t.equal(v5aLive.storedRippleLocal, [1.1, 1.1], `v5a WATER.ripples[0] stores [1.1, 1.1] (got ${JSON.stringify(v5aLive.storedRippleLocal)})`);
      t.equal(v5aLive.rippleStrength, 0.24, 'v5a 5-cell dry ripple strength is 0.14 + 0.02*5 = 0.24');
      t.expect(v5aLive.glRippleLocal && Math.hypot(v5aLive.glRippleLocal[0] - 1.1, v5aLive.glRippleLocal[1] - 1.1) < 0.15
        && Math.hypot(v5aLive.glRippleLocal[0] - 1.1, v5aLive.glRippleLocal[1] - 1.1) < Math.hypot(v5aLive.glRippleLocal[0] - 1.5, v5aLive.glRippleLocal[1] - 1.5),
        `v5a live WebGL ripple pixel energy centers near (1.1,1.1) not notch (1.5,1.5): got ${JSON.stringify(v5aLive.glRippleLocal)} (energy=${v5aLive.glTotalEnergy})`);
      t.equal(v5aLive.atLocal, [0.6, 0.6], `v5a res.at index-space origin is [0.6, 0.6] (got ${JSON.stringify(v5aLive.atLocal)})`);
      t.equal(v5aLive.landPivotLocal, [1.1, 1.1], `v5a boundedLandTransform pivot is [1.1, 1.1] (got ${JSON.stringify(v5aLive.landPivotLocal)})`);
      t.expect(v5aLive.drawPivotLocal && Math.abs(v5aLive.drawPivotLocal[0] - 1.1) < 0.005 && Math.abs(v5aLive.drawPivotLocal[1] - 1.1) < 0.005,
        `v5a live ctx.getTransform() landing pivot matches [1.1, 1.1]: got ${JSON.stringify(v5aLive.drawPivotLocal)}`);
      t.expect(Math.abs(v5aLive.pan - wantV5aPan) < 0.001, `v5a scheduled place pan is ${wantV5aPan}: got ${v5aLive.pan}`);
      t.expect(v5aLive.pannerPan != null && Math.abs(v5aLive.pannerPan - wantV5aPan) < 0.001,
        `v5a live StereoPannerNode.pan.value matches occupied centroid (${wantV5aPan}): got ${v5aLive.pannerPan}`);

      // Mirror v5b flips pan & ripple X symmetrically around 1.5 -> 1.9 (+0.0533)
      t.equal(v5bLive.rippleLocal, [1.9, 1.1], `v5b dry ripple starts at [1.9, 1.1] (got ${JSON.stringify(v5bLive.rippleLocal)})`);
      t.equal(v5bLive.atLocal, [0.6, 1.4], `v5b res.at index-space origin is [0.6, 1.4] (got ${JSON.stringify(v5bLive.atLocal)})`);
      t.equal(v5bLive.landPivotLocal, [1.9, 1.1], `v5b landing pivot is [1.9, 1.1] (got ${JSON.stringify(v5bLive.landPivotLocal)})`);
      t.expect(Math.abs(v5bLive.pan - wantV5bPan) < 0.001 && v5bLive.pannerPan != null && Math.abs(v5bLive.pannerPan - wantV5bPan) < 0.001,
        `v5b mirror pan & StereoPannerNode flip to +${wantV5bPan}: got pan=${v5bLive.pan}, node=${v5bLive.pannerPan}`);

      // Symmetric i5h comparison stays centered at (2.5, 0.5) & pan 0
      t.equal(i5hLive.occupied, wantI5hCells, 'i5h at (4,2) occupies exact 5 cells [38,39,40,41,42]');
      t.equal(i5hLive.rippleLocal, [2.5, 0.5], `i5h dry ripple stays centered at [2.5, 0.5] (got ${JSON.stringify(i5hLive.rippleLocal)})`);
      t.expect(i5hLive.glRippleLocal && Math.hypot(i5hLive.glRippleLocal[0] - 2.5, i5hLive.glRippleLocal[1] - 0.5) < 0.15,
        `i5h live WebGL ripple pixel energy centers at (2.5,0.5): got ${JSON.stringify(i5hLive.glRippleLocal)}`);
      t.equal(i5hLive.atLocal, [0, 2], `i5h res.at index-space origin is [0, 2] (got ${JSON.stringify(i5hLive.atLocal)})`);
      t.equal(i5hLive.landPivotLocal, [2.5, 0.5], `i5h landing pivot stays centered at [2.5, 0.5]`);
      t.expect(i5hLive.drawPivotLocal && Math.abs(i5hLive.drawPivotLocal[0] - 2.5) < 0.005 && Math.abs(i5hLive.drawPivotLocal[1] - 0.5) < 0.005,
        `i5h live ctx.getTransform() landing pivot stays centered at [2.5, 0.5]: got ${JSON.stringify(i5hLive.drawPivotLocal)}`);
      t.equal([i5hLive.pan, i5hLive.pannerCount], [0, 0], 'symmetric centered i5h schedules pan=0 with zero StereoPannerNode');

      // Muted & reduced-motion still-frame parity
      t.equal(v5aMuted.occupied, wantV5aCells, 'muted v5a preserves exact 5 occupied cells');
      t.equal(v5aMuted.rippleLocal, [1.1, 1.1], 'muted v5a preserves [1.1, 1.1] dry ripple');
      t.equal(v5aMuted.landPivotLocal, [1.1, 1.1], 'muted v5a preserves [1.1, 1.1] landing pivot');
      t.equal(v5aMuted.heard, [], 'muted v5a schedules zero heard audio');
      t.equal(i5hMuted.occupied, wantI5hCells, 'muted i5h preserves exact 5 occupied cells');
      t.equal(i5hMuted.rippleLocal, [2.5, 0.5], 'muted i5h preserves [2.5, 0.5] dry ripple');
      t.equal(i5hMuted.heard, [], 'muted i5h schedules zero heard audio');
      t.equal(v5aStill.occupied, wantV5aCells, 'reduced-motion v5a preserves exact 5 occupied cells');
      t.equal([v5aStill.landStaticOnly, v5aStill.landDur, v5aStill.rippleCount], [true, 140, 0],
        'reduced-motion v5a uses 140 ms static landing confirmation with zero water ripples');
      t.equal(v5aStill.atLocal, [0.6, 0.6], 'reduced-motion v5a keeps [0.6, 0.6] index-space res.at');
      t.expect(Math.abs(v5aStill.pan - wantV5aPan) < 0.001, 'reduced-motion v5a keeps occupied-centroid pan');
      t.expect(v5aLive.spriteDelta === 0 && v5aLive.sprites <= 22, `zero warm sprite allocs (${v5aLive.spriteDelta}, total=${v5aLive.sprites})`);

      // 3. Clearing placement with v5a at (3,3) completing row 3:
      //    delayOf uses index-space [3.6, 3.6] (left cell (3,2) closer than right cell (3,6)),
      //    existing group-centered clear WATER.ripple is preserved at row 3 center (4.5/9, 3.5/9),
      //    and surviving cells (4,3)/(5,3) still land around full-mask centroid [1.1, 1.1].
      await t.game('newGame', { mode: 'classic', seed: 23 });
      await t.game('act', 'hideToast');
      const clearBoard = EMPTY();
      for (const c of [0, 1, 2, 6, 7, 8]) clearBoard[3 * 9 + c] = 1 + (c % 6);
      await t.game('setState', {
        board: clearBoard,
        tray: [{ id: 'v5a' }, { id: 'i5h' }, { id: 'o1' }],
        score: 0, heat: 0, groups: 0, placed: 0,
      });
      const clearCheck = await p.evaluate(() => {
        FX.length = 0; WATER.clear();
        const ripples = [];
        const origRip = WATER.ripple;
        WATER.ripple = (x, y, s) => { ripples.push({ x, y, s }); return origRip(x, y, s); };
        let res;
        try { res = doPlace(0, 3, 3); } finally { WATER.ripple = origRip; }
        const fl = FX.find(f => f.type === 'flash');
        const lf = FX.find(f => f.type === 'land');
        const tr = lf ? boundedLandTransform(lf, 0.32, LAY.board.cell, S.board) : null;
        return {
          ok: res.ok,
          G: res.G,
          at: res.at ? [+res.at[0].toFixed(4), +res.at[1].toFixed(4)] : null,
          delayLeft32: fl && fl.delayOf ? +fl.delayOf(3 * 9 + 2).toFixed(4) : null,
          delayRight36: fl && fl.delayOf ? +fl.delayOf(3 * 9 + 6).toFixed(4) : null,
          ripples: ripples.map(r => ({ gx: +(r.x * 9).toFixed(4), gy: +(r.y * 9).toFixed(4), s: +r.s.toFixed(4) })),
          survCells: tr ? tr.surv : [],
          survPivotLocal: tr ? [+(tr.px - 3).toFixed(4), +(tr.py - 3).toFixed(4)] : null,
        };
      });
      trace.clearCheck = clearCheck;
      t.equal([clearCheck.ok, clearCheck.G], [true, 1], 'v5a at (3,3) completes row 3');
      t.equal(clearCheck.at, [3.6, 3.6], `clearing v5a res.at is [3.6, 3.6] (got ${JSON.stringify(clearCheck.at)})`);
      t.equal([clearCheck.delayLeft32, clearCheck.delayRight36], [0.066, 0.09],
        `delayOf uses occupied centroid [3.6,3.6] so (3,2) leads (3,6) (0.066 < 0.090, vs bounding-box tie 0.090): got [${clearCheck.delayLeft32}, ${clearCheck.delayRight36}]`);
      t.equal(clearCheck.ripples.length, 1, 'single-row clear emits 1 group-centered water ripple');
      t.equal([clearCheck.ripples[0].gx, clearCheck.ripples[0].gy], [4.5, 3.5],
        `group-centered clear water response stays at row 3 center [4.5, 3.5] (got [${clearCheck.ripples[0].gx}, ${clearCheck.ripples[0].gy}])`);
      t.equal(clearCheck.survCells, [[4, 3], [5, 3]], 'only surviving v5a leg cells (4,3) and (5,3) land');
      t.equal(clearCheck.survPivotLocal, [1.1, 1.1], 'partial-clear surviving leg retains full-mask centroid pivot [1.1, 1.1]');

      // 4. Rectangular pickup offsets, dragBody/dragGhost/pointerTarget/centeredAt & keyboard aim coordinates stay unchanged!
      await t.game('newGame', { mode: 'classic', seed: 29 });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: EMPTY(),
        tray: [{ id: 'v5a' }, { id: 'i5h' }, { id: 'o1' }],
        score: 0, heat: 0, groups: 0, placed: 0,
      });
      await t.waitFrames(2);
      const aimCheck = await p.evaluate(() => {
        const b = LAY.board, cell = b.cell;
        const probeAim = (slot, id, targetR, targetC) => {
          const pc = PIECES[id];
          // Rectangular center of piece placed at (targetR, targetC)
          const rectCx = b.gx + (targetC + pc.wd / 2) * cell;
          const rectCy = b.gy + (targetR + pc.h / 2) * cell;
          const d = { slot, touch: false, moved: true, x: rectCx, y: rectCy, t1: performance.now() - 1000, grabOx: 0, grabOy: 0, pressDy: 0 };
          const [tlx, tly] = dragTopLeft(d, pc);
          const db = dragBody(d, performance.now());
          const dg = dragGhost(d);
          const ptTgt = pointerTarget(slot, { x: rectCx, y: rectCy });
          const cent = centeredAt(slot, { r: 4, c: 4 });
          UI.cur = null;
          selectSlot(slot, true);
          const kbdCur = UI.cur ? { r: UI.cur.r, c: UI.cur.c } : null;
          const kbdGh = UI.ghost ? { r: UI.ghost.r, c: UI.ghost.c, valid: UI.ghost.valid } : null;
          cancelCurrentAim({ animate: false });
          UI.cur = null;
          return {
            topLeftErr: [+(tlx - (b.gx + targetC * cell)).toFixed(4), +(tly - (b.gy + targetR * cell)).toFixed(4)],
            dragBodyErr: [+(db.x - (b.gx + targetC * cell)).toFixed(4), +(db.y - (b.gy + targetR * cell)).toFixed(4)],
            dragGhost: dg ? { r: dg.r, c: dg.c, valid: dg.valid } : null,
            pointerTarget: ptTgt ? { r: ptTgt.r, c: ptTgt.c, valid: ptTgt.valid } : null,
            centeredAt44: cent,
            kbdCur,
            kbdGh,
          };
        };
        const v5aAim = probeAim(0, 'v5a', 3, 3);
        const i5hAim = probeAim(1, 'i5h', 4, 2);
        return { v5aAim, i5hAim };
      });
      // Real keyboard select + Enter commit for v5a confirms exact board occupancy with zero aim shift
      await p.keyboard.press('1');
      await p.keyboard.press('Enter');
      const kbdBoard = await p.evaluate(() => {
        const occ = [];
        for (let i = 0; i < 81; i++) if (S.board[i]) occ.push(i);
        return occ;
      });
      trace.aimCheck = { ...aimCheck, kbdBoard };

      t.equal(aimCheck.v5aAim.topLeftErr, [0, 0], 'v5a dragTopLeft preserves rectangular pickup offset');
      t.equal(aimCheck.v5aAim.dragBodyErr, [0, 0], 'v5a dragBody preserves rectangular center convergence');
      t.equal(aimCheck.v5aAim.dragGhost, { r: 3, c: 3, valid: true }, 'v5a dragGhost resolves (3,3) unchanged');
      t.equal(aimCheck.v5aAim.pointerTarget, { r: 3, c: 3, valid: true }, 'v5a pointerTarget resolves (3,3) unchanged');
      t.equal(aimCheck.v5aAim.centeredAt44, { r: 3, c: 3 }, 'v5a centeredAt(4,4) resolves (3,3) unchanged');
      t.equal(aimCheck.v5aAim.kbdCur, { r: 3, c: 3 }, 'v5a keyboard selectSlot centers on (3,3) unchanged');
      t.equal(aimCheck.i5hAim.topLeftErr, [0, 0], 'i5h dragTopLeft preserves rectangular pickup offset');
      t.equal(aimCheck.i5hAim.dragBodyErr, [0, 0], 'i5h dragBody preserves rectangular center convergence');
      t.equal(aimCheck.i5hAim.dragGhost, { r: 4, c: 2, valid: true }, 'i5h dragGhost resolves (4,2) unchanged');
      t.equal(aimCheck.i5hAim.pointerTarget, { r: 4, c: 2, valid: true }, 'i5h pointerTarget resolves (4,2) unchanged');
      t.equal(aimCheck.i5hAim.centeredAt44, { r: 4, c: 2 }, 'i5h centeredAt(4,4) resolves (4,2) unchanged');
      t.equal(aimCheck.i5hAim.kbdCur, { r: 4, c: 2 }, 'i5h keyboard selectSlot centers on (4,2) unchanged');
      t.equal(kbdBoard, wantV5aCells, 'real keyboard 1 + Enter places v5a into exact cells [30,31,32,39,48]');

      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'sound', true);
      writeTrace(`w4-s1-04-bent-centroid-gl-${t.viewport}`, trace);
    },
  },
  {
    name: 'W4-S1-04 (ceramic-bent-weight, no-GL): v5a & i5h without WebGL keep identical occupancy, (1.1,1.1) landing pivot, index-space res.at, scheduled pan, aim coordinates & 2D still-water frame',
    url: 'index.html?gl=0',
    viewports: BOTH,
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };

      await t.game('act', 'loadAllArt');
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });

      const runNoGl = async (id, r, c, sound, freezeQ = null) => {
        await t.game('act', 'setting', 'sound', sound);
        await t.game('newGame', { mode: 'classic', seed: 37 });
        await t.game('act', 'hideToast');
        await t.game('setState', {
          board: EMPTY(),
          tray: [{ id }, { id: 'i5h' }, { id: 'o1' }],
          score: 0, heat: 0, groups: 0, placed: 0,
        });
        await t.waitFrames(2);
        return p.evaluate(({ pid, row, col, fq }) => {
          const b = LAY.board, cell = b.cell;
          const sp0 = PERF.spriteAllocs;
          window.__game.act('clearCues');
          const sfxCalls = [];
          const panners = [];
          const origSfx = sfx;
          const origCreatePanner = AU.ctx && AU.ctx.createStereoPanner ? AU.ctx.createStereoPanner.bind(AU.ctx) : null;
          let activeCue = '';
          if (AU.ctx && origCreatePanner) {
            Object.defineProperty(AU.ctx, 'createStereoPanner', {
              configurable: true,
              writable: true,
              value: () => {
                const node = origCreatePanner();
                const rec = { cue: activeCue, pan: 0 };
                panners.push(rec);
                const origDesc = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
                Object.defineProperty(node.pan, 'value', {
                  configurable: true,
                  get() { return origDesc.get.call(this); },
                  set(v) { rec.pan = +Number(v).toFixed(4); return origDesc.set.call(this, v); },
                });
                return node;
              },
            });
          }
          sfx = (name, opt) => {
            const prev = activeCue;
            activeCue = name;
            sfxCalls.push({ name, pan: opt && Number.isFinite(opt.pan) ? +opt.pan.toFixed(4) : 0 });
            try { return origSfx(name, opt); } finally { activeCue = prev; }
          };

          // Also verify aim target before placing
          const pc = PIECES[pid];
          const rectCx = b.gx + (col + pc.wd / 2) * cell;
          const rectCy = b.gy + (row + pc.h / 2) * cell;
          const dg = dragGhost({ slot: 0, touch: false, moved: true, x: rectCx, y: rectCy });
          const ptTgt = pointerTarget(0, { x: rectCx, y: rectCy });

          let res;
          try {
            res = doPlace(0, row, col);
          } finally {
            sfx = origSfx;
            if (AU.ctx && origCreatePanner) {
              Object.defineProperty(AU.ctx, 'createStereoPanner', { configurable: true, writable: true, value: origCreatePanner });
            }
          }

          const lf = FX.find(f => f.type === 'land') || null;
          const tr32 = lf ? boundedLandTransform(lf, 0.32, cell, S.board) : null;
          let drawPivotLocal = null;
          if (lf) {
            const t32 = lf.t0 + 0.32 * lf.dur;
            const origDT = drawTile;
            let captured = null;
            drawTile = function (code, x, y, s, alpha, variant) {
              if (!captured) {
                const m = ctx.getTransform();
                const sx = m.a / DPR, sy = m.d / DPR;
                if (Math.abs(sx - 1) > 1e-4 && Math.abs(sy - 1) > 1e-4) {
                  const cgx = (m.e / DPR) / (1 - sx);
                  const cgy = ((m.f / DPR) - tr32.dy) / (1 - sy);
                  captured = [+(((cgx - b.gx) / cell) - col).toFixed(4), +(((cgy - b.gy) / cell) - row).toFixed(4)];
                }
              }
              return origDT.call(this, code, x, y, s, alpha, variant);
            };
            try {
              UI.fxFrozen = t32;
              dirty = true; draw(t32);
            } finally {
              drawTile = origDT;
              if (fq == null) UI.fxFrozen = null;
            }
            drawPivotLocal = captured;
          }

          const occupied = [];
          for (let i = 0; i < 81; i++) if (S.board[i]) occupied.push(i);
          const placeSfx = sfxCalls.find(x => x.name === 'place') || null;
          const placePanner = panners.find(x => x.cue === 'place') || null;
          return {
            ok: !!res.ok,
            waterOn: WATER.on,
            waterGlNull: WATER.gl === null,
            waterRipples: WATER.ripples.length,
            occupied,
            notchCell: S.board[(row + 1) * 9 + (col + 1)],
            atLocal: res.at ? [+(res.at[0] - row).toFixed(4), +(res.at[1] - col).toFixed(4)] : null,
            landPivotLocal: tr32 ? [+(tr32.px - col).toFixed(4), +(tr32.py - row).toFixed(4)] : null,
            drawPivotLocal,
            pan: placeSfx ? placeSfx.pan : null,
            pannerPan: placePanner ? placePanner.pan : null,
            pannerCount: panners.length,
            heard: window.__game.act('heardCues').slice(),
            dragGhost: dg ? { r: dg.r, c: dg.c, valid: dg.valid } : null,
            pointerTarget: ptTgt ? { r: ptTgt.r, c: ptTgt.c, valid: ptTgt.valid } : null,
            spriteDelta: PERF.spriteAllocs - sp0,
            sprites: spriteCache.size,
          };
        }, { pid: id, row: r, col: c, fq: freezeQ });
      };

      const v5aNoGl = await runNoGl('v5a', 3, 3, true, 0.32);
      await saveShot(t, `w4-s1-04-v5a-nogl-${t.viewport}`);
      await p.evaluate(() => { UI.fxFrozen = null; });

      const v5aNoGlMuted = await runNoGl('v5a', 3, 3, false);
      const i5hNoGl = await runNoGl('i5h', 4, 2, true);
      trace.noGl = { v5aNoGl, v5aNoGlMuted, i5hNoGl };

      const wantV5aCells = [30, 31, 32, 39, 48];
      const wantI5hCells = [38, 39, 40, 41, 42];
      const wantV5aPan = +(((3 + 1.1) - 4.5) / 4.5 * 0.6).toFixed(4); // -0.0533

      t.equal([v5aNoGl.waterOn, v5aNoGl.waterGlNull, v5aNoGl.waterRipples], [false, true, 0],
        'WebGL is disabled under ?gl=0 with zero water ripples');
      t.equal(v5aNoGl.occupied, wantV5aCells, 'no-GL v5a occupies exact 5 cells [30,31,32,39,48]');
      t.equal(v5aNoGl.notchCell, 0, 'no-GL v5a notch (4,4) stays empty');
      t.equal(v5aNoGl.atLocal, [0.6, 0.6], `no-GL v5a res.at stays [0.6, 0.6] (got ${JSON.stringify(v5aNoGl.atLocal)})`);
      t.equal(v5aNoGl.landPivotLocal, [1.1, 1.1], `no-GL v5a landing pivot stays [1.1, 1.1]`);
      t.expect(v5aNoGl.drawPivotLocal && Math.abs(v5aNoGl.drawPivotLocal[0] - 1.1) < 0.005 && Math.abs(v5aNoGl.drawPivotLocal[1] - 1.1) < 0.005,
        `no-GL v5a live ctx.getTransform() pivot matches [1.1, 1.1]: got ${JSON.stringify(v5aNoGl.drawPivotLocal)}`);
      t.expect(Math.abs(v5aNoGl.pan - wantV5aPan) < 0.001 && v5aNoGl.pannerPan != null && Math.abs(v5aNoGl.pannerPan - wantV5aPan) < 0.001,
        `no-GL v5a pan & StereoPannerNode match occupied centroid (${wantV5aPan}): got pan=${v5aNoGl.pan}, node=${v5aNoGl.pannerPan}`);
      t.equal(v5aNoGl.dragGhost, { r: 3, c: 3, valid: true }, 'no-GL v5a dragGhost resolves (3,3) unchanged');
      t.equal(v5aNoGl.pointerTarget, { r: 3, c: 3, valid: true }, 'no-GL v5a pointerTarget resolves (3,3) unchanged');

      t.equal(v5aNoGlMuted.occupied, wantV5aCells, 'no-GL muted v5a keeps identical 5 occupied cells');
      t.equal(v5aNoGlMuted.heard, [], 'no-GL muted v5a emits zero heard audio');
      t.equal(i5hNoGl.occupied, wantI5hCells, 'no-GL i5h keeps identical 5 occupied cells [38,39,40,41,42]');
      t.equal(i5hNoGl.atLocal, [0, 2], 'no-GL i5h res.at stays centered [0, 2]');
      t.equal(i5hNoGl.landPivotLocal, [2.5, 0.5], 'no-GL i5h landing pivot stays centered [2.5, 0.5]');
      t.equal([i5hNoGl.pan, i5hNoGl.pannerCount], [0, 0], 'no-GL symmetric i5h schedules pan=0 with zero panner');
      t.expect(v5aNoGl.spriteDelta === 0 && v5aNoGl.sprites <= 22, `no-GL zero warm sprite allocs (${v5aNoGl.spriteDelta}, total=${v5aNoGl.sprites})`);

      await t.game('act', 'setting', 'sound', true);
      writeTrace(`w4-s1-04-bent-centroid-nogl-${t.viewport}`, trace);
    },
  },
];
