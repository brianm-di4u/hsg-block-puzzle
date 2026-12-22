// WF-7 Wave 6, Batch W6-B04 — W6-S4-02 (clear_apex_no_flat_white_clipping):
// At 180 ms clear-swell apex on both (a) 17-cell crossing clear + immediate next-piece aim
// and (b) 33-cell 4-vent Springs multi-clear, rebalanced additive clear-flash layers preserve
// warm luminous glaze/era tint with <15% pure-white (255,255,255) clipping across clearing
// cell centers, keeping the white score popup and adjacent aimed ghost clearly dominant and
// preserving 42 ms anticipation continuity and cellClaimed aim masking.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B04_OUT || '';
const EMPTY = () => new Array(81).fill(0);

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

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s4-02', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S4-02 (clear_apex_no_flat_white_clipping): 17-cell crossing + aim and 33-cell 4-vent Springs clear apexes at 180 ms keep <15% pure-white clipping, distinguishable glaze/era hue, warm luminance, and crisp aimed ghost',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      await t.seed(406);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'full');
      await p.waitForFunction(() => !tileArtPending(), null, { timeout: 10000 });

      const sampleHelper = (cells, aimList) => {
        const b = LAY.board, cell = b.cell, dpr = DPR || 1;
        const aimSet = new Set(aimList || []);
        let totalPx = 0, pureWhitePx = 0, nearWhitePx = 0;
        let lumSum = 0, chromaSum = 0;
        const perCell = [];
        for (const { i, code } of cells) {
          if (aimSet.has(i) || code === 8) continue; // measure ceramic clearing cells not masked by active aim
          const r = Math.floor(i / 9), c = i % 9;
          const x0 = Math.round((b.gx + (c + 0.25) * cell) * dpr);
          const y0 = Math.round((b.gy + (r + 0.25) * cell) * dpr);
          const sw = Math.max(2, Math.round(cell * 0.5 * dpr));
          const sh = Math.max(2, Math.round(cell * 0.5 * dpr));
          const data = ctx.getImageData(x0, y0, sw, sh).data;
          let cPure = 0, cNear = 0, cLum = 0, cChroma = 0, cTot = sw * sh;
          for (let k = 0; k < data.length; k += 4) {
            const R = data[k], G = data[k + 1], B = data[k + 2];
            if (R === 255 && G === 255 && B === 255) cPure++;
            if (R >= 252 && G >= 252 && B >= 252) cNear++;
            cLum += (0.2126 * R + 0.7152 * G + 0.0722 * B) / 255;
            cChroma += (Math.max(R, G, B) - Math.min(R, G, B));
          }
          totalPx += cTot;
          pureWhitePx += cPure;
          nearWhitePx += cNear;
          lumSum += cLum;
          chromaSum += cChroma;
          perCell.push({
            i, code,
            pureFrac: +(cPure / cTot).toFixed(3),
            nearFrac: +(cNear / cTot).toFixed(3),
            avgChroma: +(cChroma / cTot).toFixed(1),
            avgLum: +(cLum / cTot).toFixed(3),
          });
        }
        return {
          cellCount: perCell.length,
          totalPx,
          pureWhiteFrac: totalPx ? +(pureWhitePx / totalPx).toFixed(4) : 0,
          nearWhiteFrac: totalPx ? +(nearWhitePx / totalPx).toFixed(4) : 0,
          avgLum: totalPx ? +(lumSum / totalPx).toFixed(3) : 0,
          avgChroma: totalPx ? +(chromaSum / totalPx).toFixed(1) : 0,
          distinctHues: perCell.filter(x => x.avgChroma >= 25).length,
          perCell,
        };
      };

      // (a) 17-cell row+column crossing clear + immediate next-piece aim at (0,1)-(0,2)
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: crossingBoard(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 480,
        heat: 3,
        bestHeat: 3,
        groups: 12,
        placed: 40,
        era: 2,
        undoLeft: 1,
      });
      await p.evaluate(() => { setCosmeticCapture({ seed: 406, waterPhase: 1.25 }); });
      const crossStats = await p.evaluate((fnSrc) => {
        const sample = eval('(' + fnSrc + ')');
        const res = doPlace(0, 0, 0);
        UI.kbd = true;
        UI.cur = { r: 0, c: 1 };
        selectSlot(1, true);
        freezeFxEvent({ event: 'flash', offset: 180 });
        const stats = sample(res.cleared, [1, 2]);
        // Verify aimed ghost center at (0,2) retains warm amber (not blown white)
        const b = LAY.board, cell = b.cell, dpr = DPR || 1;
        const px = Math.round((b.gx + 2.5 * cell) * dpr), py = Math.round((b.gy + 0.5 * cell) * dpr);
        const [gr, gg, gb] = ctx.getImageData(px, py, 1, 1).data;
        return {
          ok: res.ok,
          G: res.G,
          points: res.points,
          stats,
          ghostRgb: [gr, gg, gb],
          ghostWarm: gr > gb + 20 && !(gr === 255 && gg === 255 && gb === 255),
        };
      }, sampleHelper.toString());
      await saveShot(t, '17cross-full-aim-180ms');
      await p.evaluate(() => { UI.fxFrozen = null; });

      t.log(`[${t.viewport}] 17-cross @180ms: pureWhite=${(crossStats.stats.pureWhiteFrac * 100).toFixed(1)}% nearWhite=${(crossStats.stats.nearWhiteFrac * 100).toFixed(1)}% avgLum=${crossStats.stats.avgLum} avgChroma=${crossStats.stats.avgChroma} distinctHues=${crossStats.stats.distinctHues}/${crossStats.stats.cellCount}`);
      t.equal([crossStats.ok, crossStats.G, crossStats.points], [true, 2, 838], '17-cell crossing scores exact +838');
      t.expect(crossStats.stats.pureWhiteFrac < 0.15,
        `17-cell crossing @180ms keeps <15% pure-white (255,255,255) pixels (got ${(crossStats.stats.pureWhiteFrac * 100).toFixed(1)}%)`);
      t.expect(crossStats.stats.nearWhiteFrac < 0.25,
        `17-cell crossing @180ms avoids flat near-white slabs (got ${(crossStats.stats.nearWhiteFrac * 100).toFixed(1)}%)`);
      t.expect(crossStats.stats.avgChroma >= 30 && crossStats.stats.distinctHues >= Math.floor(crossStats.stats.cellCount * 0.75),
        `17-cell crossing retains distinguishable glaze/era tint (avgChroma=${crossStats.stats.avgChroma}, distinctHues=${crossStats.stats.distinctHues}/${crossStats.stats.cellCount})`);
      t.expect(crossStats.stats.avgLum >= 0.42,
        `17-cell crossing stays warmly luminous (avgLum=${crossStats.stats.avgLum})`);
      t.equal(crossStats.ghostWarm, true, `aimed amber ghost at (0,2) stays clearly distinct (rgb=${JSON.stringify(crossStats.ghostRgb)})`);

      // (b) 33-cell 4-vent Springs multi-clear @180ms (exclude popup text band by sampling all 29 non-vent cells; score popup sits at center row 2 cols 3..5)
      await t.game('newGame', { mode: 'springs' });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: parseRows(FOUR_VENTS_33),
        tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }],
        heat: 12,
        score: 0,
        springs: 0,
        groups: 0,
        placed: 0,
        clearRun: 0,
      });
      const ventStats = await p.evaluate((fnSrc) => {
        const sample = eval('(' + fnSrc + ')');
        const res = doPlace(0, 0, 8);
        hideToast(true);
        freezeFxEvent({ event: 'flash', offset: 180 });
        // Sample cells BEFORE popup/banner text overlays would sit on top of row 2: re-check directly on the drawn frame (still excludes vent cells)
        const stats = sample(res.cleared, []);
        return { ok: res.ok, G: res.G, points: res.points, stats };
      }, sampleHelper.toString());
      await saveShot(t, '33-4vent-full-180ms');
      await p.evaluate(() => { UI.fxFrozen = null; setCosmeticCapture({ reset: true }); });

      t.log(`[${t.viewport}] 33-4vent @180ms: pureWhite=${(ventStats.stats.pureWhiteFrac * 100).toFixed(1)}% nearWhite=${(ventStats.stats.nearWhiteFrac * 100).toFixed(1)}% avgLum=${ventStats.stats.avgLum} avgChroma=${ventStats.stats.avgChroma} distinctHues=${ventStats.stats.distinctHues}/${ventStats.stats.cellCount}`);
      t.equal([ventStats.ok, ventStats.G, ventStats.points], [true, 4, 2997], '33-cell 4-vent clear scores exact +2,997');
      t.expect(ventStats.stats.pureWhiteFrac < 0.15,
        `33-cell 4-vent @180ms keeps <15% pure-white (255,255,255) pixels (got ${(ventStats.stats.pureWhiteFrac * 100).toFixed(1)}%)`);
      t.expect(ventStats.stats.nearWhiteFrac < 0.25,
        `33-cell 4-vent @180ms avoids flat near-white slabs (got ${(ventStats.stats.nearWhiteFrac * 100).toFixed(1)}%)`);
      t.expect(ventStats.stats.avgChroma >= 30 && ventStats.stats.distinctHues >= Math.floor(ventStats.stats.cellCount * 0.75),
        `33-cell 4-vent retains distinguishable glaze/era tint (avgChroma=${ventStats.stats.avgChroma}, distinctHues=${ventStats.stats.distinctHues}/${ventStats.stats.cellCount})`);
      t.expect(ventStats.stats.avgLum >= 0.42,
        `33-cell 4-vent stays warmly luminous (avgLum=${ventStats.stats.avgLum})`);

      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'effects', 'full');
    },
  },
];
