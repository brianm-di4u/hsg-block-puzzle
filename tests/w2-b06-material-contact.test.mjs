// W2-B06 / W1-S5-10: Scale-aware glazed ceramic shoulders, deterministic broad matte tufa variants,
// exposed-water wet contact & waterline restoration, and combined wake open-water luminance ceiling (L <= 0.11).
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B06_SHOTS_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W1-S5-10 compact & desktop glazed shoulder contrast, 7-era glaze invariance & binary occupancy',
    url: 'index.html?gl=force',
    async run(t) {
      await t.game('act', 'loadAllArt');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'patterns', 'relief');
      await t.game('act', 'hideToast');

      if (t.viewport === 'mobile') {
        await t.page.setViewportSize({ width: 320, height: 568 });
        await t.game('act', 'setting', 'tipsSeen', false);
      }
      await t.seed(321);
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'hideToast');
      await t.waitFrames(3);

      const bPres = EMPTY();
      for (let i = 0; i < 81; i++) bPres[i] = ((Math.floor(i / 9) + (i % 9)) % 2 === 0) ? (1 + (i % 6)) : 0;
      await t.game('setState', { board: bPres, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 0 });
      await t.waitFrames(2);
      await saveShot(t, t.viewport === 'mobile' ? 's510-pressure-320' : 's510-pressure-desktop');

      const sh = await t.page.evaluate(() => {
        const srgbToLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        const lumY = (r, g, b) => 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
        const median = arr => { const a = [...arr].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };

        FX.length = 0; WATER.clear(); dirty = true; draw(performance.now());
        const b = LAY.board, pitch = b.cell * DPR;
        const img = ctx.getImageData(0, 0, cv.width, cv.height);
        const gl = WATER.gl, sz = WATER.size;
        let wPx = null;
        if (WATER.on && gl && sz) {
          wPx = new Uint8Array(sz * sz * 4);
          WATER.last = 0; WATER.draw(performance.now(), b, 0, 0);
          gl.readPixels(0, 0, sz, sz, gl.RGBA, gl.UNSIGNED_BYTE, wPx);
        }

        const sampleComp = (x, y) => {
          const ci = (y * img.width + x) * 4;
          const a = img.data[ci + 3] / 255;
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

        // 1. One-CSS-pixel shoulder contrast (top 15% minus median 27-34% face band) across terracotta (1), cobalt (3), cream (5)
        const shoulders = {};
        const hPx = Math.round(pitch);
        const win = Math.max(1, Math.round(DPR));
        const topEnd = Math.max(win, Math.round(hPx * 0.15));
        const faceStart = Math.round(hPx * 0.27), faceEnd = Math.max(faceStart + 1, Math.round(hPx * 0.34));
        const cStart = Math.round(hPx * 0.25), cEnd = Math.round(hPx * 0.75);
        for (const code of [1, 3, 5]) {
          const cells = [];
          for (let i = 0; i < 81; i++) if (S.board[i] === code) cells.push([Math.floor(i / 9), i % 9]);
          const rowYs = [];
          for (let ry = 0; ry < hPx; ry++) {
            const vals = [];
            for (const [r, c] of cells) {
              const x0 = Math.round((b.gx + c * b.cell) * DPR);
              const y0 = Math.round((b.gy + r * b.cell) * DPR);
              for (let rx = cStart; rx < cEnd; rx++) {
                const rgb = sampleComp(x0 + rx, y0 + ry);
                vals.push(lumY(rgb[0], rgb[1], rgb[2]));
              }
            }
            rowYs.push(median(vals));
          }
          let peakTop = -1;
          for (let y = 0; y <= topEnd - win; y++) {
            let s = 0; for (let k = 0; k < win; k++) s += rowYs[y + k];
            peakTop = Math.max(peakTop, s / win);
          }
          const faceMed = median(rowYs.slice(faceStart, faceEnd));
          shoulders[code] = { peakTop: +peakTop.toFixed(4), faceMed: +faceMed.toFixed(4), contrast: +(peakTop - faceMed).toFixed(4) };
        }

        // 2. Binary occupancy separation at 0.07 cutoff (41 occupied vs 40 open)
        let occPass = 0, openPass = 0, maxOpen = 0, minOcc = 1;
        const dHalf = Math.round(0.25 * pitch);
        for (let i = 0; i < 81; i++) {
          const r = Math.floor(i / 9), c = i % 9;
          const cx = Math.round((b.gx + (c + 0.5) * b.cell) * DPR);
          const cy = Math.round((b.gy + (r + 0.5) * b.cell) * DPR);
          const ys = [];
          for (let y = cy - dHalf; y < cy + dHalf; y++) for (let x = cx - dHalf; x < cx + dHalf; x++) {
            const rgb = sampleComp(x, y);
            ys.push(lumY(rgb[0], rgb[1], rgb[2]));
          }
          const m = median(ys);
          if (S.board[i]) { if (m > 0.07) occPass++; if (m < minOcc) minOcc = m; }
          else { if (m < 0.07) openPass++; if (m > maxOpen) maxOpen = m; }
        }

        // 3. Six-glaze opaque center invariance across all 7 eras (<= 2) & board vs tray (<= 4) with patterns off
        const prevPat = SAVE.settings.patterns;
        SAVE.settings.patterns = 'off';
        invalidateTileCode('1'); invalidateTileCode('2'); invalidateTileCode('3');
        invalidateTileCode('4'); invalidateTileCode('5'); invalidateTileCode('6');
        S.board = new Array(81).fill(0);
        for (let k = 1; k <= 6; k++) S.board[4 * 9 + k] = k;
        S.tray = [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }]; // codes 3, 2, 1/5
        const sampleCenterRgb = (x0, y0, s) => {
          const d = ctx.getImageData(Math.round((x0 + s * 0.32) * DPR), Math.round((y0 + s * 0.32) * DPR), Math.max(1, Math.round(s * 0.36 * DPR)), Math.max(1, Math.round(s * 0.36 * DPR))).data;
          let r = 0, g = 0, bl = 0, n = d.length / 4;
          for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; }
          return [r / n, g / n, bl / n];
        };
        const eraSamples = [];
        for (let era = 0; era < 7; era++) {
          S.era = era; S.heat = era === 3 ? 12 : era * 2;
          dirty = true; draw(performance.now());
          const row = {};
          for (let k = 1; k <= 6; k++) row[k] = sampleCenterRgb(b.gx + k * b.cell, b.gy + 4 * b.cell, b.cell);
          eraSamples.push(row);
        }
        let maxEraDiff = 0;
        for (let k = 1; k <= 6; k++) {
          for (let e = 1; e < 7; e++) {
            for (let ch = 0; ch < 3; ch++) {
              maxEraDiff = Math.max(maxEraDiff, Math.abs(eraSamples[0][k][ch] - eraSamples[e][k][ch]));
            }
          }
        }
        let maxTrayDiff = 0;
        for (let sl = 0; sl < 3; sl++) {
          const id = S.tray[sl].id, code = PIECES[id].color;
          const gm = slotPieceGeom(sl, 0);
          const trayRgb = sampleCenterRgb(gm.x, gm.y, gm.s);
          const boardRgb = eraSamples[0][code];
          for (let ch = 0; ch < 3; ch++) maxTrayDiff = Math.max(maxTrayDiff, Math.abs(trayRgb[ch] - boardRgb[ch]));
        }
        SAVE.settings.patterns = prevPat;
        for (let k = 1; k <= 6; k++) invalidateTileCode(String(k));
        warmSprites();

        return { cellCss: +b.cell.toFixed(2), shoulders, occPass, openPass, maxOpen: +maxOpen.toFixed(4), minOcc: +minOcc.toFixed(4), maxEraDiff: +maxEraDiff.toFixed(2), maxTrayDiff: +maxTrayDiff.toFixed(2) };
      });

      t.log(`${t.viewport} (${sh.cellCss}px): shoulders=${JSON.stringify(sh.shoulders)}, occ=${sh.occPass}/41 open=${sh.openPass}/40, eraDiff=${sh.maxEraDiff}, trayDiff=${sh.maxTrayDiff}`);
      if (t.viewport === 'mobile') {
        // Baseline 320px measured 0.0615 (terracotta) and 0.0546 (cobalt)
        t.expect(sh.shoulders[1].contrast >= 0.105, `320px terracotta shoulder contrast improved above 0.0615 baseline (${sh.shoulders[1].contrast})`);
        t.expect(sh.shoulders[3].contrast >= 0.095, `320px cobalt shoulder contrast improved above 0.0546 baseline (${sh.shoulders[3].contrast})`);
        t.expect(Math.abs(sh.shoulders[1].faceMed - 0.1555) <= 0.012, `320px terracotta face center preserved (${sh.shoulders[1].faceMed})`);
        t.expect(Math.abs(sh.shoulders[3].faceMed - 0.1213) <= 0.012, `320px cobalt face center preserved (${sh.shoulders[3].faceMed})`);
        t.expect(sh.shoulders[5].faceMed <= 0.84, `320px cream face not whitened (${sh.shoulders[5].faceMed})`);
        await t.page.setViewportSize({ width: 390, height: 844 });
        await t.game('act', 'setting', 'tipsSeen', true);
      } else {
        t.expect(sh.shoulders[1].contrast >= 0.16, `desktop terracotta shoulder crisp (${sh.shoulders[1].contrast})`);
        t.expect(sh.shoulders[3].contrast >= 0.16, `desktop cobalt shoulder crisp (${sh.shoulders[3].contrast})`);
      }
      t.equal(sh.occPass, 41, 'all 41 occupied pressure cells > 0.07 Y');
      t.equal(sh.openPass, 40, 'all 40 open pressure cells < 0.07 Y');
      t.expect(sh.maxEraDiff <= 2, `all 6 glaze centers invariant <= 2 RGB across 7 eras (${sh.maxEraDiff})`);
      t.expect(sh.maxTrayDiff <= 4, `tray vs board glaze centers within <= 4 RGB (${sh.maxTrayDiff})`);
    },
  },
  {
    name: 'W1-S5-10 broad matte tufa variants break repeats, survive full/reduced clear & Undo, and preserve vent/cream distinction',
    async run(t) {
      await t.game('act', 'loadAllArt');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'patterns', 'off');

      const levelId = t.viewport === 'desktop' ? 'quapaw-bathhouse' : 'buckstaff-bathhouse';
      await t.game('newGame', { mode: 'trail', level: levelId });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);
      await saveShot(t, t.viewport === 'desktop' ? 's510-quapaw-tufa' : 's510-buckstaff-tufa');

      const tufaRes = await t.page.evaluate(() => {
        const srgbToLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        const lumY = (r, g, b) => 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
        const median = arr => { const a = [...arr].sort((x, y) => x - y); const m = a.length >> 1; return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2; };
        const pearson = (a, b) => {
          let sa = 0, sb = 0;
          for (let i = 0; i < a.length; i++) { sa += a[i]; sb += b[i]; }
          const ma = sa / a.length, mb = sb / b.length;
          let num = 0, da = 0, db = 0;
          for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
          return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 1;
        };

        // 1. Single canonical tufaVariant(r, c) exists and has ZERO 8-neighbor (orthogonal or diagonal) repeats across 9x9.
        const hasHelper = typeof tufaVariant === 'function';
        let adj8Same = 0;
        if (hasHelper) {
          for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
            const v0 = tufaVariant(r, c);
            for (const [dr, dc] of [[0, 1], [1, 0], [1, 1], [1, -1]]) {
              const nr = r + dr, nc = c + dc;
              if (nr >= 0 && nr < 9 && nc >= 0 && nc < 9 && tufaVariant(nr, nc) === v0) adj8Same++;
            }
          }
        }

        // 2. Measure cross-variant centered 60% core correlations on rendered board
        dirty = true; draw(performance.now());
        const b = LAY.board, pitch = b.cell * DPR, d = Math.round(0.30 * pitch);
        const img = ctx.getImageData(0, 0, cv.width, cv.height);
        const stones = [];
        for (let i = 0; i < 81; i++) {
          if (S.board[i] !== 7) continue;
          const r = Math.floor(i / 9), c = i % 9;
          const cx = Math.round((b.gx + (c + 0.5) * b.cell) * DPR);
          const cy = Math.round((b.gy + (r + 0.5) * b.cell) * DPR);
          const yVec = [], rgbVec = [];
          for (let y = cy - d; y < cy + d; y++) for (let x = cx - d; x < cx + d; x++) {
            const idx = (y * img.width + x) * 4;
            yVec.push(lumY(img.data[idx], img.data[idx + 1], img.data[idx + 2]));
            rgbVec.push((img.data[idx] + img.data[idx + 1] + img.data[idx + 2]) / 3);
          }
          const v = hasHelper ? tufaVariant(r, c) : ((r * 7 + c * 13) & 3);
          stones.push({ r, c, v, yVec, rgbVec, medY: median(yVec), minY: Math.min(...yVec) });
        }
        const diffY = [], diffRGB = [];
        for (let i = 0; i < stones.length; i++) for (let j = i + 1; j < stones.length; j++) {
          if (stones[i].v !== stones[j].v) {
            diffY.push(pearson(stones[i].yVec, stones[j].yVec));
            diffRGB.push(pearson(stones[i].rgbVec, stones[j].rgbVec));
          }
        }
        const minStoneMedY = Math.min(...stones.map(s => s.medY));
        const maxStoneDarkPitY = Math.max(...stones.map(s => s.minY));

        // 3. Variant 0 itself has broad cavities (not plain untouched base) & all 4 board variants differ strongly from each other
        const spCores = [];
        for (let v = 0; v < 4; v++) {
          const sp = tileSprite(7, b.cell, v);
          const sd = sp.c.getContext('2d').getImageData(0, 0, sp.c.width, sp.c.height).data;
          const cx = Math.round((-sp.ox + b.cell * 0.5) * DPR);
          const cy = Math.round((-sp.oy + b.cell * 0.5) * DPR);
          const vec = [];
          for (let y = cy - d; y < cy + d; y++) for (let x = cx - d; x < cx + d; x++) {
            const idx = (y * sp.c.width + x) * 4;
            vec.push((sd[idx] + sd[idx + 1] + sd[idx + 2]) / 3);
          }
          spCores.push(vec);
        }
        let maxPairSpCorr = -1;
        for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) maxPairSpCorr = Math.max(maxPairSpCorr, pearson(spCores[i], spCores[j]));

        // 4. Diagnostic crossing clear (row 8 + col 8, so popup centers near (6.2,6.2) away from (8,0..3)) with all 4 stone variants
        //    -> verify each cell keeps its own pre-clear variant through full anticipation/release, reduced fade, and Undo!
        const beforeAllocs = PERF.spriteAllocs;
        const testRow = new Array(81).fill(0);
        const r8 = 8 * 9;
        testRow[r8 + 0] = 7; testRow[r8 + 1] = 7; testRow[r8 + 2] = 7; testRow[r8 + 3] = 7;
        testRow[r8 + 4] = 5; testRow[r8 + 5] = 8; testRow[r8 + 6] = 1; testRow[r8 + 7] = 3;
        for (let rr = 0; rr < 8; rr++) testRow[rr * 9 + 8] = 1 + (rr % 6);
        testRow[0] = 2; // keep non-empty board
        const runClearCheck = (motionMode) => {
          setSetting('motion', motionMode);
          window.__game.newGame({ mode: 'classic', seed: 42 });
          window.__game.setState({ board: testRow.slice(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }], score: 100, heat: 2, undoLeft: 1 });
          dirty = true; draw(performance.now());
          const bNow = LAY.board;
          const grabCell = (c, ox = 0, oy = 0) => {
            const cx = Math.round((bNow.gx + ox + (c + 0.5) * bNow.cell) * DPR);
            const cy = Math.round((bNow.gy + oy + 8.5 * bNow.cell) * DPR);
            const id = ctx.getImageData(cx - d, cy - d, d * 2, d * 2).data;
            const vec = [];
            for (let p = 0; p < id.length; p += 4) vec.push((id[p] + id[p + 1] + id[p + 2]) / 3);
            return vec;
          };
          const pre = [0, 1, 2, 3].map(c => grabCell(c));
          const rngPre = S.rng;
          window.__game.act('place', 0, 8, 8);
          const rngPost = S.rng;
          // Freeze right at first release frame (10ms into the flash entry itself) and verify each cell preserves its own pre-clear stone variant!
          const fl = FX.find(f => f.type === 'flash');
          UI.fxFrozen = fl ? fl.t0 + 10 : performance.now();
          dirty = true; draw(UI.fxFrozen);
          const [shx, shy] = shakeOffset(UI.fxFrozen);
          const mid = [0, 1, 2, 3].map(c => grabCell(c, shx, shy));
          window.__game.act('unfreezeFx');
          let minSelfCorr = 1, maxCrossCorr = -1;
          for (let c = 0; c < 4; c++) {
            minSelfCorr = Math.min(minSelfCorr, pearson(pre[c], mid[c]));
            for (let o = 0; o < 4; o++) if (o !== c) maxCrossCorr = Math.max(maxCrossCorr, pearson(pre[o], mid[c]));
          }
          // Undo and verify exact stone restoration
          window.__game.act('undo');
          dirty = true; draw(performance.now());
          const postUndo = [0, 1, 2, 3].map(c => grabCell(c));
          let minUndoCorr = 1;
          for (let c = 0; c < 4; c++) minUndoCorr = Math.min(minUndoCorr, pearson(pre[c], postUndo[c]));
          return { minSelfCorr: +minSelfCorr.toFixed(4), maxCrossCorr: +maxCrossCorr.toFixed(4), minUndoCorr: +minUndoCorr.toFixed(4), rngPre, rngPost };
        };
        const fullRel = runClearCheck('full');
        const redRel = runClearCheck('reduced');
        setSetting('motion', 'system');
        const allocDelta = PERF.spriteAllocs - beforeAllocs;

        // 5. Valley of Vapors mixed board still has 5 tufa and 3 vents
        window.__game.newGame({ mode: 'trail', level: 'valley-of-vapors' });
        const vovTufa = count(S.board, 7), vovVents = count(S.board, 8);
        setSetting('patterns', 'relief');
        warmSprites();

        return {
          hasHelper, adj8Same,
          stones: stones.length, diffPairs: diffRGB.length,
          medDiffY: +median(diffY).toFixed(4),
          medDiffRGB: +median(diffRGB).toFixed(4),
          minStoneMedY: +minStoneMedY.toFixed(4),
          maxStoneDarkPitY: +maxStoneDarkPitY.toFixed(4),
          maxPairSpCorr: +maxPairSpCorr.toFixed(4),
          fullRel, redRel, allocDelta,
          spriteCount: spriteCache.size,
          vovTufa, vovVents,
        };
      });

      t.log(`${t.viewport} ${levelId}: helper=${tufaRes.hasHelper} adj8Same=${tufaRes.adj8Same} medDiffRGB=${tufaRes.medDiffRGB} medDiffY=${tufaRes.medDiffY} maxPairSpCorr=${tufaRes.maxPairSpCorr} fullRel=${JSON.stringify(tufaRes.fullRel)} redRel=${JSON.stringify(tufaRes.redRel)}`);
      t.equal(tufaRes.hasHelper, true, 'single canonical tufaVariant(r, c) helper exists');
      t.equal(tufaRes.adj8Same, 0, 'zero orthogonal or diagonal adjacent stone variant repeats on 9x9');
      t.expect(tufaRes.medDiffRGB < 0.65 && tufaRes.medDiffY < 0.65, `${levelId} cross-variant core correlation well below 0.856/0.869 baseline (RGB=${tufaRes.medDiffRGB}, Y=${tufaRes.medDiffY})`);
      t.expect(tufaRes.maxPairSpCorr < 0.65, `all 4 cached tufa variants including v=0 are genuinely distinct (max pair corr=${tufaRes.maxPairSpCorr})`);
      t.expect(tufaRes.minStoneMedY > 0.12, `tufa face median stays well above 0.08 occupancy threshold (${tufaRes.minStoneMedY})`);
      t.expect(tufaRes.maxStoneDarkPitY < 0.10, `every tufa stone has readable dark matte pit core (${tufaRes.maxStoneDarkPitY})`);
      t.expect(tufaRes.fullRel.minSelfCorr > tufaRes.fullRel.maxCrossCorr + 0.15, `full release preserves exact stone variant identity (${tufaRes.fullRel.minSelfCorr} vs ${tufaRes.fullRel.maxCrossCorr})`);
      t.expect(tufaRes.redRel.minSelfCorr > tufaRes.redRel.maxCrossCorr + 0.15, `reduced release preserves exact stone variant identity (${tufaRes.redRel.minSelfCorr} vs ${tufaRes.redRel.maxCrossCorr})`);
      t.expect(tufaRes.fullRel.minUndoCorr > 0.99 && tufaRes.redRel.minUndoCorr > 0.99, `Undo restores exact stone cavities (full=${tufaRes.fullRel.minUndoCorr}, red=${tufaRes.redRel.minUndoCorr})`);
      t.equal(tufaRes.fullRel.rngPost, tufaRes.redRel.rngPost, 'identical RNG across full and reduced motion');
      t.equal(tufaRes.allocDelta, 0, 'zero warm mid-clear sprite allocations');
      t.expect(tufaRes.spriteCount <= 22, `spriteCache <= 22 (${tufaRes.spriteCount})`);
      t.equal([tufaRes.vovTufa, tufaRes.vovVents], [5, 3], 'Valley of Vapors keeps 5 tufa and 3 vents');
    },
  },
  {
    name: 'W1-S5-10 exposed-water wet contact only on open neighbors, zero shared seams/rim bleed, Undo restore & combined wake L<=0.11',
    url: 'index.html?gl=force',
    async run(t) {
      await t.game('act', 'loadAllArt');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.seed(321);
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'hideToast');
      await t.waitFrames(3);

      const res = await t.page.evaluate(() => {
        const srgbToLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        const lumY = (r, g, b) => 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
        const b = LAY.board, c = b.cell;
        const grabRect = (x, y, w, h) => ctx.getImageData(Math.round(x * DPR), Math.round(y * DPR), Math.max(1, Math.round(w * DPR)), Math.max(1, Math.round(h * DPR))).data;
        const maxRgbaDiff = (a, d) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - d[i])); return m; };
        const meanRgbDiff = (a, d) => {
          let s = 0, n = a.length / 4;
          for (let i = 0; i < a.length; i += 4) s += (Math.abs(a[i] - d[i]) + Math.abs(a[i + 1] - d[i + 1]) + Math.abs(a[i + 2] - d[i + 2]) + Math.abs(a[i + 3] - d[i + 3])) / 4;
          return s / n;
        };

        // Test wet contact in both Live WebGL (full) and 2D still fallback (lite)
        const testWaterContact = (effMode) => {
          setSetting('effects', effMode);
          S.board = new Array(81).fill(0); S.heat = 0; S.era = 0; FX.length = 0; WATER.clear();
          dirty = true; draw(performance.now());
          // Sample empty cell (3,4) bottom strip right above (4,4) (y in [3.84..3.98]*c), and empty cell (4,3) right strip left of (4,4)
          const topStripEmpty = grabRect(b.gx + 4.15 * c, b.gy + 3.86 * c, c * 0.70, c * 0.12);
          const leftStripEmpty = grabRect(b.gx + 3.86 * c, b.gy + 4.15 * c, c * 0.12, c * 0.70);
          const rimEmpty = grabRect(b.gx + 9 * c + 2, b.gy + 8.3 * c, 4, c * 0.4);

          // Place single cream tile at (4,4) -> top (3,4) and left (4,3) are exposed empty water!
          S.board[4 * 9 + 4] = 5;
          dirty = true; draw(performance.now());
          const topStripExposed = grabRect(b.gx + 4.15 * c, b.gy + 3.86 * c, c * 0.70, c * 0.12);
          const leftStripExposed = grabRect(b.gx + 3.86 * c, b.gy + 4.15 * c, c * 0.12, c * 0.70);

          // Place uncommitted ghost at (1,1) -> center-x strip of (0,1) above ghost (clear of outer snap-lock corner brackets) must NOT get wet contact
          const ghostTopBefore = grabRect(b.gx + 1.32 * c, b.gy + 0.84 * c, c * 0.36, c * 0.10);
          UI.ghost = { slot: 0, id: 'o1', r: 1, c: 1, valid: true, clears: [], vents: 0 };
          dirty = true; draw(performance.now());
          const ghostTopAfter = grabRect(b.gx + 1.32 * c, b.gy + 0.84 * c, c * 0.36, c * 0.10);
          UI.ghost = null;

          // Fill (3,4) with a touching neighbor -> shared seam between (3,4) and (4,4) must have NO reflected wet seam!
          // Compare the tile body at (4,4) and (3,4) interior against no-contact expectation & verify edge reverts when (3,4) is removed
          S.board[3 * 9 + 4] = 5; S.board[80] = 5;
          dirty = true; draw(performance.now());
          const rimOccupied = grabRect(b.gx + 9 * c + 2, b.gy + 8.3 * c, 4, c * 0.4);

          // Remove (3,4) -> top exposed waterline above (4,4) returns identically!
          S.board[3 * 9 + 4] = 0; S.board[80] = 0;
          dirty = true; draw(performance.now());
          const topStripRestored = grabRect(b.gx + 4.15 * c, b.gy + 3.86 * c, c * 0.70, c * 0.12);

          return {
            topExposedDiff: +meanRgbDiff(topStripEmpty, topStripExposed).toFixed(2),
            leftExposedDiff: +meanRgbDiff(leftStripEmpty, leftStripExposed).toFixed(2),
            ghostLeak: maxRgbaDiff(ghostTopBefore, ghostTopAfter),
            rimBleed: maxRgbaDiff(rimEmpty, rimOccupied),
            restoreDiff: maxRgbaDiff(topStripExposed, topStripRestored),
          };
        };

        const contactFull = testWaterContact('full');
        const contactLite = testWaterContact('lite');
        setSetting('effects', 'full');

        // Test combined wake luminance budget: heat=12 + 6 stacked full-strength wakes AND 17-cell crossing clear
        const measureWakeMax = (setupFn) => {
          S.board = new Array(81).fill(0); S.heat = 12; S.era = 2; S.score = 480;
          FX.length = 0; WATER.clear();
          const t0 = performance.now();
          setupFn(t0);
          dirty = true; WATER.last = 0; draw(t0);
          const gl = WATER.gl, sz = WATER.size;
          const px = new Uint8Array(sz * sz * 4);
          WATER.last = 0; WATER.draw(t0, b, 0, 0);
          gl.readPixels(0, 0, sz, sz, gl.RGBA, gl.UNSIGNED_BYTE, px);
          const cvImg = ctx.getImageData(Math.round(b.gx * DPR), Math.round(b.gy * DPR), Math.round(c * 9 * DPR), Math.round(c * 9 * DPR));
          let maxMed = 0, minMed = 1, maxP95 = 0;
          for (let r = 0; r < 9; r++) for (let col = 0; col < 9; col++) {
            if (S.board[r * 9 + col]) continue;
            const vals = [];
            const x0 = Math.round((col + 0.25) * c * DPR), x1 = Math.round((col + 0.75) * c * DPR);
            const y0 = Math.round((r + 0.25) * c * DPR), y1 = Math.round((r + 0.75) * c * DPR);
            for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
              const ci = (y * cvImg.width + x) * 4;
              const wx = Math.min(sz - 1, Math.floor(x / cvImg.width * sz));
              const wy = Math.min(sz - 1, sz - 1 - Math.floor(y / cvImg.height * sz));
              const wi = (wy * sz + wx) * 4;
              const a = cvImg.data[ci + 3] / 255;
              const rr = cvImg.data[ci] * a + px[wi] * (1 - a);
              const gg = cvImg.data[ci + 1] * a + px[wi + 1] * (1 - a);
              const bb = cvImg.data[ci + 2] * a + px[wi + 2] * (1 - a);
              vals.push(lumY(rr, gg, bb));
            }
            vals.sort((x, y) => x - y);
            const med = vals[vals.length >> 1];
            const p95 = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.95))];
            if (med > maxMed) maxMed = med;
            if (med < minMed) minMed = med;
            if (p95 > maxP95) maxP95 = p95;
          }
          return { maxMed: +maxMed.toFixed(4), minMed: +minMed.toFixed(4), maxP95: +maxP95.toFixed(4) };
        };

        const wakeIdle = measureWakeMax(() => {});
        const wake6 = measureWakeMax((t0) => {
          for (let k = 0; k < 6; k++) WATER.ripples.push({ x: 0.5, y: 0.5, t0: t0 - 140, s: 1.0 });
        });
        const wakeCrossing = measureWakeMax((t0) => {
          WATER.ripples.push({ x: 0.5, y: 0.06, t0: t0 - 150, s: 1.0 });
          WATER.ripples.push({ x: 0.06, y: 0.5, t0: t0 - 150, s: 1.0 });
        });

        // Also check pressure loss -> Undo restores exact waterline and 40 placements / 480 score / 0 undoLeft
        const bLoss = new Array(81).fill(0);
        for (let i = 0; i < 81; i++) bLoss[i] = ((Math.floor(i / 9) + (i % 9)) % 2 === 0) ? (1 + (i % 6)) : 0;
        window.__game.newGame({ mode: 'classic', seed: 321 });
        window.__game.setState({ board: bLoss, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 0 });
        FX.length = 0; WATER.clear(); dirty = true; draw(performance.now());
        const gapPre = grabRect(b.gx + 1.04 * c, b.gy + 0.04 * c, c * 0.92, c * 0.92);
        window.__game.act('place', 0, 0, 1); // loses at 481, 41 placements
        const afterLoss = { over: S.over, score: S.score, placed: S.placed, undoLeft: S.undoLeft };
        window.__game.act('undo');
        FX.length = 0; WATER.clear(); dirty = true; draw(performance.now());
        const gapPostUndo = grabRect(b.gx + 1.04 * c, b.gy + 0.04 * c, c * 0.92, c * 0.92);
        const afterUndo = { over: S.over, score: S.score, placed: S.placed, undoLeft: S.undoLeft, occupied: S.board.filter(Boolean).length, gapDiff: maxRgbaDiff(gapPre, gapPostUndo) };

        return { contactFull, contactLite, wakeIdle, wake6, wakeCrossing, afterLoss, afterUndo };
      });

      t.log(`${t.viewport}: contactFull=${JSON.stringify(res.contactFull)} contactLite=${JSON.stringify(res.contactLite)} wakeIdle=${JSON.stringify(res.wakeIdle)} wake6=${JSON.stringify(res.wake6)} wakeCrossing=${JSON.stringify(res.wakeCrossing)}`);
      t.expect(res.contactFull.topExposedDiff >= 4 && res.contactFull.leftExposedDiff >= 4, `live water shows visible exposed wet contact (top=${res.contactFull.topExposedDiff}, left=${res.contactFull.leftExposedDiff})`);
      t.expect(res.contactLite.topExposedDiff >= 4 && res.contactLite.leftExposedDiff >= 4, `still/lite water shows visible exposed wet contact (top=${res.contactLite.topExposedDiff}, left=${res.contactLite.leftExposedDiff})`);
      t.equal(res.contactFull.ghostLeak, 0, 'uncommitted ghost paints zero wet contact on adjacent water');
      t.equal(res.contactFull.rimBleed, 0, 'wet contact has zero bleed past outer brass rim');
      t.equal(res.contactLite.rimBleed, 0, 'still wet contact has zero bleed past outer brass rim');
      t.equal(res.contactFull.restoreDiff, 0, 'removing adjacent tile restores exact exposed waterline');
      t.expect(res.wake6.maxMed <= 0.11, `6 stacked full-strength wakes at heat 12 stay <= 0.11 Y (${res.wake6.maxMed})`);
      t.expect(res.wakeCrossing.maxMed <= 0.11, `crossing clear wakes at heat 12 stay <= 0.11 Y (${res.wakeCrossing.maxMed})`);
      t.expect(res.wake6.maxMed > res.wakeIdle.maxMed + 0.004 || res.wake6.minMed < res.wakeIdle.minMed - 0.004, `moving wake crest/trough stays visible vs idle (idle=${JSON.stringify(res.wakeIdle)}, wake6=${JSON.stringify(res.wake6)})`);
      t.equal(res.afterLoss, { over: true, score: 481, placed: 41, undoLeft: 1 }, 'pressure loss reaches 481 / 41 placements / 1 undo');
      t.equal(res.afterUndo, { over: false, score: 480, placed: 40, undoLeft: 0, occupied: 41, gapDiff: 0 }, 'Undo restores 480 / 40 placements / 41 cells / exact waterline gap');

      // Capture a mixed Daily+wet-contact reference shot
      await t.game('newGame', { mode: 'daily', date: '2026-11-20' });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);
      await saveShot(t, 's510-daily-contact');
    },
  },
  {
    name: 'W1-S5-10 ?art=0 and ?gl=0 fallback preserve glazed shoulder, distinct matte tufa variants & static wet contact',
    url: 'index.html?art=0&gl=0',
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'trail', level: 'quapaw-bathhouse' });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);
      await saveShot(t, 's510-art0-gl0-quapaw');

      const fb = await t.page.evaluate(() => {
        const srgbToLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
        const lumY = (r, g, b) => 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
        const pearson = (a, b) => {
          let sa = 0, sb = 0;
          for (let i = 0; i < a.length; i++) { sa += a[i]; sb += b[i]; }
          const ma = sa / a.length, mb = sb / b.length;
          let num = 0, da = 0, db = 0;
          for (let i = 0; i < a.length; i++) { const x = a[i] - ma, y = b[i] - mb; num += x * y; da += x * x; db += y * y; }
          return da > 0 && db > 0 ? num / Math.sqrt(da * db) : 1;
        };
        const b = LAY.board, c = b.cell, d = Math.round(0.30 * c * DPR);
        const spCores = [];
        for (let v = 0; v < 4; v++) {
          const sp = tileSprite(7, c, v);
          const sd = sp.c.getContext('2d').getImageData(0, 0, sp.c.width, sp.c.height).data;
          const cx = Math.round((-sp.ox + c * 0.5) * DPR), cy = Math.round((-sp.oy + c * 0.5) * DPR);
          const vec = [];
          for (let y = cy - d; y < cy + d; y++) for (let x = cx - d; x < cx + d; x++) {
            const idx = (y * sp.c.width + x) * 4;
            vec.push((sd[idx] + sd[idx + 1] + sd[idx + 2]) / 3);
          }
          spCores.push(vec);
        }
        let maxCorr = -1;
        for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) maxCorr = Math.max(maxCorr, pearson(spCores[i], spCores[j]));

        // Check static 2D wet contact on ?art=0&gl=0
        S.board = new Array(81).fill(0); dirty = true; draw(performance.now());
        const emptyStrip = ctx.getImageData(Math.round((b.gx + 4.15 * c) * DPR), Math.round((b.gy + 3.86 * c) * DPR), Math.max(1, Math.round(c * 0.7 * DPR)), Math.max(1, Math.round(c * 0.12 * DPR))).data;
        S.board[4 * 9 + 4] = 3; dirty = true; draw(performance.now());
        const occStrip = ctx.getImageData(Math.round((b.gx + 4.15 * c) * DPR), Math.round((b.gy + 3.86 * c) * DPR), Math.max(1, Math.round(c * 0.7 * DPR)), Math.max(1, Math.round(c * 0.12 * DPR))).data;
        let diff = 0;
        for (let i = 0; i < emptyStrip.length; i += 4) diff += (Math.abs(emptyStrip[i] - occStrip[i]) + Math.abs(emptyStrip[i + 1] - occStrip[i + 1]) + Math.abs(emptyStrip[i + 2] - occStrip[i + 2])) / 3;
        diff /= (emptyStrip.length / 4);

        // Verify empty water center <= 0.11 at heat=12 on ?gl=0
        S.board = new Array(81).fill(0); S.heat = 12; S.era = 3; boardKey = ''; dirty = true; draw(performance.now());
        const mid = ctx.getImageData(Math.round((b.gx + 4.25 * c) * DPR), Math.round((b.gy + 4.25 * c) * DPR), Math.max(1, Math.round(c * 0.5 * DPR)), Math.max(1, Math.round(c * 0.5 * DPR))).data;
        let sumY = 0;
        for (let i = 0; i < mid.length; i += 4) sumY += lumY(mid[i], mid[i + 1], mid[i + 2]);
        const waterY = sumY / (mid.length / 4);

        return { maxCorr: +maxCorr.toFixed(4), diff: +diff.toFixed(2), waterY: +waterY.toFixed(4), spriteCount: spriteCache.size };
      });
      t.log(`${t.viewport} ?art=0&gl=0: maxTufaCorr=${fb.maxCorr}, contactDiff=${fb.diff}, waterY=${fb.waterY}, sprites=${fb.spriteCount}`);
      t.expect(fb.maxCorr < 0.72, `?art=0 fallback tufa variants are distinct (maxCorr=${fb.maxCorr})`);
      t.expect(fb.diff >= 4, `?art=0&gl=0 shows static exposed wet contact (${fb.diff})`);
      t.expect(fb.waterY <= 0.11, `?gl=0 Boiling empty water center stays <= 0.11 (${fb.waterY})`);
      t.expect(fb.spriteCount <= 22, `?art=0&gl=0 spriteCache <= 22 (${fb.spriteCount})`);
    },
  },
  {
    name: 'W1-S5-10 landing contact coupling, zero shared seam, mixed cream/tufa/vent board, crossing re-aim (150/160/80ms) & 33-cell workload cost',
    url: 'index.html?gl=force',
    async run(t) {
      await t.game('act', 'loadAllArt');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'patterns', 'off');
      await t.seed(321);
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'hideToast');
      await t.waitFrames(3);

      // 1. Mixed board: adjacent cream (5), all 4 tufa variants (7), brass vent (8), terracotta (1), cobalt (3), and open water
      const bMix = EMPTY();
      bMix[4 * 9 + 1] = 1; bMix[4 * 9 + 2] = 5; bMix[4 * 9 + 3] = 7; bMix[4 * 9 + 4] = 7;
      bMix[4 * 9 + 5] = 8; bMix[4 * 9 + 6] = 3; bMix[5 * 9 + 3] = 7; bMix[5 * 9 + 4] = 7;
      bMix[5 * 9 + 2] = 5; bMix[5 * 9 + 5] = 8;
      await t.game('setState', { board: bMix, tray: [{ id: 'i5h' }, { id: 'o1' }, { id: 'o4' }], score: 480, heat: 3, era: 2 });
      await t.waitFrames(2);
      await saveShot(t, 's510-mixed-cream-tufa-vent');

      const mixCheck = await t.page.evaluate(() => {
        const b = LAY.board, c = b.cell;
        const grabMeanY = (x, y, w, h) => {
          const d = ctx.getImageData(Math.round(x * DPR), Math.round(y * DPR), Math.max(1, Math.round(w * DPR)), Math.max(1, Math.round(h * DPR))).data;
          let sum = 0, n = d.length / 4;
          for (let i = 0; i < d.length; i += 4) sum += (d[i] + d[i + 1] + d[i + 2]) / 3;
          return sum / n;
        };

        // Landing contact coupling: place heavy i5h at (1,2) in Full motion and check extra contact darkening at 32% compression vs settled rest
        S.board = new Array(81).fill(0); S.heat = 0; S.era = 0; FX.length = 0; WATER.clear();
        setSetting('motion', 'full');
        S.tray = [{ id: 'i5h' }, { id: 'o1' }, { id: 'o4' }];
        dirty = true; draw(performance.now());
        window.__game.act('place', 0, 1, 2);
        const lf = FX.find(f => f.type === 'land');
        const landDur = lf ? lf.dur : 0;
        // Sample exposed edge above (1,3) at 32% compression vs settled rest (q=1)
        UI.fxFrozen = lf ? lf.t0 + Math.round(lf.dur * 0.32) : performance.now();
        dirty = true; draw(UI.fxFrozen);
        const stripPeak = grabMeanY(b.gx + 3.12 * c, b.gy + 0.85 * c, c * 0.76, c * 0.13);
        window.__game.act('unfreezeFx');
        FX.length = 0; dirty = true; draw(performance.now());
        const stripRest = grabMeanY(b.gx + 3.12 * c, b.gy + 0.85 * c, c * 0.76, c * 0.13);

        // Shared seam check: draw (4,4) alone vs (4,4)+(3,4) touching -> compare exposed meniscus in (3,4) vs interior seam on (3,4)
        S.board = new Array(81).fill(0); S.board[4 * 9 + 4] = 3; FX.length = 0; dirty = true; draw(performance.now());
        // Sample cool-cyan excess (G+B)/2 - R right above (4,4) inside empty (3,4)
        const cyanMetric = (x, y, w, h) => {
          const d = ctx.getImageData(Math.round(x * DPR), Math.round(y * DPR), Math.max(1, Math.round(w * DPR)), Math.max(1, Math.round(h * DPR))).data;
          let sum = 0, n = d.length / 4;
          for (let i = 0; i < d.length; i += 4) sum += ((d[i + 1] + d[i + 2]) * 0.5 - d[i]);
          return sum / n;
        };
        const exposedCyan = cyanMetric(b.gx + 4.10 * c, b.gy + 3.88 * c, c * 0.80, c * 0.10);
        S.board[3 * 9 + 4] = 1; // place terracotta directly above cobalt: shared boundary must have zero cyan water meniscus!
        dirty = true; draw(performance.now());
        const sharedCyan = cyanMetric(b.gx + 4.10 * c, b.gy + 3.88 * c, c * 0.80, c * 0.10);

        // Crossing clear (17 cells) + immediate re-aim with i2h at (0,1) at 150ms & 160ms Full and 80ms Reduced
        const runCrossAim = (motionMode, sampleMs) => {
          setSetting('motion', motionMode);
          window.__game.newGame({ mode: 'classic', seed: 321 });
          const bc = new Array(81).fill(0);
          for (let col = 1; col < 9; col++) bc[col] = 1 + (col % 6);
          for (let row = 1; row < 9; row++) bc[row * 9] = 1 + ((row + 2) % 6);
          window.__game.setState({ board: bc, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 2 });
          const beforeAlloc = PERF.spriteAllocs;
          const r1 = window.__game.act('place', 0, 0, 0); // clears 17 cells -> 1318, heat 5, groups 14
          const scoreAfterClear = S.score, groupsAfterClear = S.groups, heatAfterClear = S.heat;
          const fl = FX.find(f => f.type === 'flash');
          UI.fxFrozen = fl ? fl.t0 + sampleMs : performance.now();
          // Aim i2h at (0,1) while flash is active
          UI.sel = 1; UI.ghost = { slot: 1, id: 'i2h', r: 0, c: 1, valid: true, clears: [], vents: 0 };
          dirty = true; draw(UI.fxFrozen);
          // Cancel leaves 1,318
          UI.sel = -1; UI.ghost = null;
          const scoreAfterCancel = S.score;
          // Commit i2h at (0,1) -> 1,320
          window.__game.act('unfreezeFx');
          const r2 = window.__game.act('place', 1, 0, 1);
          const scoreAfterCommit = S.score;
          const allocDelta = PERF.spriteAllocs - beforeAlloc;
          return { cleared: r1.cleared, scoreAfterClear, groupsAfterClear, heatAfterClear, scoreAfterCancel, ok2: r2.ok, scoreAfterCommit, allocDelta };
        };
        const cross150 = runCrossAim('full', 150);
        const cross160 = runCrossAim('full', 160);
        const cross80Red = runCrossAim('reduced', 80);
        setSetting('motion', 'system');
        setSetting('patterns', 'relief');

        // Verify both 33-cell heavy workload outcomes & 0 warm sprite allocations
        const verify33 = (rowsStr) => {
          window.__game.newGame({ mode: 'springs', seed: 1 });
          const b33 = rowsStr.split('/').join('').split('').map(Number);
          window.__game.setState({ board: b33, tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }], score: 0, heat: 12, groups: 0, springs: 0, clearRun: 0 });
          warmSprites();
          const a0 = PERF.spriteAllocs;
          const preGroups = findClears(S.board).length;
          const r = window.__game.act('place', 0, 0, 8);
          dirty = true; draw(performance.now());
          const o9Fits = canPlace(S.board, 'o9', 0, 0) || [...Array(81).keys()].some(i => canPlace(S.board, 'o9', Math.floor(i / 9), i % 9));
          return { preGroups, ok: r.ok, G: r.G, cleared: r.cleared, points: r.points, score: S.score, o9Fits, allocDelta: PERF.spriteAllocs - a0, spriteCount: spriteCache.size };
        };
        const wFourVents = verify33('183456120/000000000/345682340/000000000/561234860/000000008/000000001/000000001/000000001');
        const wMixed33 = verify33('177776120/000000000/345812340/000000000/561234560/000000002/000000002/000000002/000000002');

        return { landDur, stripPeak: +stripPeak.toFixed(2), stripRest: +stripRest.toFixed(2), exposedCyan: +exposedCyan.toFixed(2), sharedCyan: +sharedCyan.toFixed(2), cross150, cross160, cross80Red, wFourVents, wMixed33 };
      });

      t.log(`${t.viewport}: land=${mixCheck.landDur}ms peak=${mixCheck.stripPeak} rest=${mixCheck.stripRest} cyanExp=${mixCheck.exposedCyan} shared=${mixCheck.sharedCyan} 4vent=${JSON.stringify(mixCheck.wFourVents)} mixed33=${JSON.stringify(mixCheck.wMixed33)}`);
      t.equal(mixCheck.landDur, 230, 'heavy 5-cell piece uses 230ms land duration');
      t.expect(mixCheck.stripPeak !== mixCheck.stripRest, `landing compression couples visibly to adjacent exposed water contact (${mixCheck.stripPeak} vs rest ${mixCheck.stripRest})`);
      t.expect(mixCheck.exposedCyan > 0 && mixCheck.sharedCyan < 0, `cool wet meniscus sits only on exposed water (${mixCheck.exposedCyan}) and disappears between touching tiles (${mixCheck.sharedCyan})`);
      for (const [lbl, cr] of [['150ms full', mixCheck.cross150], ['160ms full', mixCheck.cross160], ['80ms reduced', mixCheck.cross80Red]]) {
        t.equal([cr.cleared, cr.scoreAfterClear, cr.groupsAfterClear, cr.heatAfterClear, cr.scoreAfterCancel, cr.ok2, cr.scoreAfterCommit, cr.allocDelta], [17, 1318, 14, 5, 1318, true, 1320, 0], `${lbl}: 17-cell crossing -> 1318 -> re-aim cancel 1318 / commit 1320 with 0 allocs`);
      }
      t.equal([mixCheck.wFourVents.preGroups, mixCheck.wFourVents.G, mixCheck.wFourVents.cleared, mixCheck.wFourVents.score, mixCheck.wFourVents.o9Fits, mixCheck.wFourVents.allocDelta], [0, 4, 33, 2997, true, 0], '33-cell 4-vent workload clears 4 groups / 33 cells / 2,997 pts with o9 playable and 0 sprite allocs');
      t.equal([mixCheck.wMixed33.preGroups, mixCheck.wMixed33.G, mixCheck.wMixed33.cleared, mixCheck.wMixed33.score, mixCheck.wMixed33.o9Fits, mixCheck.wMixed33.allocDelta], [0, 4, 33, 2837, true, 0], '33-cell synthetic mixed workload clears 4 groups / 33 cells / 2,837 pts with o9 playable and 0 sprite allocs');
      t.expect(mixCheck.wFourVents.spriteCount <= 22 && mixCheck.wMixed33.spriteCount <= 22, 'spriteCache remains <= 22 across both 33-cell workloads');
    },
  },
];
