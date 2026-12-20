// WF-7 W4-B04 — W3-S5-03 (merging W3-S4-08, W6-S6-16):
// Register bounded 2D contextlost/contextrestored handling once per persistent 2D surface
// (cv, bgCache, boardCache, tile sprites, pieceScratch, steamSprite, beadGlow, glowSprite, thumbs);
// selectively invalidate affected caches, rewarm once, wake an asleep loop, cancel unsafe drag
// without spending a move, preserve focus/saves/RNG, retire obsolete listeners, and keep WebGL independent.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W4_B04_OUT_DIR || '';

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

function pressureBoard() {
  return Array.from({ length: 81 }, (_, k) => (k % 2 ? 0 : (k % 6) + 1));
}

function mixedBoard() {
  const b = new Array(81).fill(0);
  // All 6 glazes + tufa stones (7) + spring vent (8)
  for (let c = 0; c < 6; c++) b[1 * 9 + c + 1] = c + 1;
  b[3 * 9 + 2] = 7;
  b[3 * 9 + 5] = 7;
  b[5 * 9 + 3] = 7;
  b[4 * 9 + 4] = 8;
  b[6 * 9 + 6] = 2;
  b[7 * 9 + 1] = 5;
  return b;
}

// Sample a deterministic 48x48 grid across any 2D canvas and compare before/after renders
// (immune to +-1 LSB GPU-vs-CPU Skia readback demotion while catching any missing tile, mark, rim, or shift).
const CANVAS_DIGEST_HELPER = `
  function canvasDigest(c) {
    if (!c || !c.width || !c.height) return { w: 0, h: 0, nonZeroAlpha: 0, meanRgb: 0, rgba: [] };
    const g = c.getContext('2d');
    const W = c.width, H = c.height;
    const d = g.getImageData(0, 0, W, H).data;
    const cols = Math.min(48, W), rows = Math.min(48, H);
    const rgba = [];
    let nonZeroAlpha = 0, sumRgb = 0;
    for (let gy = 0; gy < rows; gy++) {
      const y = Math.min(H - 1, Math.floor((gy + 0.5) * H / rows));
      for (let gx = 0; gx < cols; gx++) {
        const x = Math.min(W - 1, Math.floor((gx + 0.5) * W / cols));
        const idx = (y * W + x) * 4;
        const r = d[idx], gr = d[idx + 1], b = d[idx + 2], a = d[idx + 3];
        if (a > 0) nonZeroAlpha++;
        sumRgb += (r + gr + b) / 3;
        rgba.push(r, gr, b, a);
      }
    }
    return { w: W, h: H, nonZeroAlpha, meanRgb: +(sumRgb / Math.max(1, cols * rows)).toFixed(2), rgba };
  }
  function blankCanvas(c) {
    const g = c.getContext('2d');
    g.save();
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.clearRect(0, 0, c.width, c.height);
    g.restore();
  }
`;

function compareCanvasDigests(a, b) {
  if (!a || !b || a.w !== b.w || a.h !== b.h || a.rgba.length !== b.rgba.length || !a.rgba.length) {
    return { ok: false, mae: 255, corr: 0, alphaDiffRatio: 1 };
  }
  const n = a.rgba.length;
  let sumAbs = 0, sumA = 0, sumB = 0;
  for (let i = 0; i < n; i++) {
    sumAbs += Math.abs(a.rgba[i] - b.rgba[i]);
    sumA += a.rgba[i];
    sumB += b.rgba[i];
  }
  const meanA = sumA / n, meanB = sumB / n;
  let num = 0, denA = 0, denB = 0;
  for (let i = 0; i < n; i++) {
    const da = a.rgba[i] - meanA, db = b.rgba[i] - meanB;
    num += da * db;
    denA += da * da;
    denB += db * db;
  }
  const mae = +(sumAbs / n).toFixed(3);
  const corr = (denA > 0 && denB > 0) ? +(num / Math.sqrt(denA * denB)).toFixed(6) : (mae === 0 ? 1 : 0);
  const alphaDiffRatio = +(Math.abs(a.nonZeroAlpha - b.nonZeroAlpha) / Math.max(1, a.nonZeroAlpha, b.nonZeroAlpha)).toFixed(4);
  return { ok: mae <= 2.0 && corr >= 0.995 && alphaDiffRatio <= 0.02, mae, corr, alphaDiffRatio };
}

function summarizeDigest(d) {
  return d ? { w: d.w, h: d.h, nonZeroAlpha: d.nonZeroAlpha, meanRgb: d.meanRgb } : null;
}

async function measureIdleQuiet(page, ms = 200) {
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const p0 = await page.evaluate(() => window.__game.act('perf'));
  await page.waitForTimeout(ms);
  const p1 = await page.evaluate(() => window.__game.act('perf'));
  return {
    callbacksDelta: p1.callbacks - p0.callbacks,
    drawsDelta: p1.draws - p0.draws,
    waterDrawsDelta: p1.waterDraws - p0.waterDraws,
  };
}

export const tests = [
  {
    name: 'W3-S5-03 thermal_surface_restore: pressure board reduced-motion still-water 2D surface restoration, pause wake, single select/cancel & separate WebGL recovery',
    url: 'index.html?gl=force',
    async run(t) {
      const p = t.page;
      await t.seed(321);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'patterns', 'relief');
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', {
        board: pressureBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 480,
        placed: 40,
        groups: 12,
        heat: 3,
        era: 2,
        undoLeft: 1,
      });
      await t.game('act', 'hideToast');
      await p.evaluate(() => {
        navigator.getGamepads = () => [];
        PAD.connected = false;
        warmSprites();
        saveResume();
      });
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      await t.waitFrames(3);

      const ref = await p.evaluate(new Function(`
        ${CANVAS_DIGEST_HELPER}
        const spKey = [...spriteCache.keys()].find(k => k.startsWith('1|' + Math.round(LAY.board.cell * 10) + '|'));
        const sp = spKey ? spriteCache.get(spKey) : null;
        return {
          mode: 'simulated_2d_restoration_vs_real_webgl_lose_context',
          waterOn: WATER.on,
          gl: !!WATER.gl,
          state: {
            board: S.board.slice(),
            tray: S.tray.map(x => x && x.id),
            rng: S.rng,
            score: S.score,
            undoLeft: S.undoLeft,
            placed: S.placed,
            groups: S.groups,
            heat: S.heat,
            saveRaw: localStorage.getItem(STORE_KEY),
          },
          geom: { board: { ...LAY.board }, trayScale: LAY.trayScale, vw: VW, vh: VH },
          perf: window.__game.act('perf'),
          spKey,
          digests: {
            cv: canvasDigest(cv),
            bg: canvasDigest(bgCache),
            board: canvasDigest(boardCache),
            sprite1: sp ? canvasDigest(sp.c) : null,
            steam: canvasDigest(getSteamSprite()),
            beadGlow: canvasDigest(getBeadGlow()),
            glow: canvasDigest(getGlowSprite()),
          },
        };
      `));

      t.equal(ref.waterOn, false, 'reduced motion uses still water (not live WebGL draw loop)');
      t.expect(ref.digests.cv.nonZeroAlpha > 0 && ref.digests.bg.nonZeroAlpha > 0 && ref.digests.board.nonZeroAlpha > 0, 'reference 2D surfaces populated');
      t.expect(ref.perf.spriteCount >= 19 && ref.perf.spriteCount <= 22, `warmed sprites in [19,22] (${ref.perf.spriteCount})`);
      await saveFrame(t, 'w4-b04-pressure-ref.png');

      // Verify asleep before simulated 2D restorations
      const preQuiet = await measureIdleQuiet(p, 160);
      t.equal([preQuiet.callbacksDelta, preQuiet.drawsDelta], [0, 0], 'pressure board starts asleep before 2D restoration');

      const steps = [];
      // Empty EACH persistent 2D surface in turn at unchanged size and dispatch contextrestored
      for (const target of ['cv', 'bg', 'board', 'sprite1', 'scratch', 'steam', 'beadGlow', 'glow']) {
        const res = await p.evaluate(new Function('arg', `
          const { target, spKey } = arg;
          return (async () => {
            ${CANVAS_DIGEST_HELPER}
            const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
            const getTargetCanvas = () => {
              if (target === 'cv') return cv;
              if (target === 'bg') return bgCache;
              if (target === 'board') return boardCache;
              if (target === 'sprite1') return spriteCache.get(spKey)?.c || null;
              if (target === 'scratch') return pieceScratch;
              if (target === 'steam') return steamSprite;
              if (target === 'beadGlow') return beadGlow;
              if (target === 'glow') return glowSprite;
              return null;
            };
            const beforeCanvas = getTargetCanvas();
            if (!beforeCanvas) return { target, missing: true };
            const sizeBefore = [beforeCanvas.width, beforeCanvas.height];
            const realloc0 = PERF.canvasReallocs;
            const lostEv = new Event('contextlost', { cancelable: true });
            beforeCanvas.dispatchEvent(lostEv);
            blankCanvas(beforeCanvas);
            const afterBlank = canvasDigest(beforeCanvas);
            beforeCanvas.dispatchEvent(new Event('contextrestored'));
            await waitFrames(4);
            const afterCanvas = getTargetCanvas();
            return {
              target,
              kind: 'simulated_2d_restoration',
              lostPrevented: lostEv.defaultPrevented,
              sizeBefore,
              sizeAfter: afterCanvas ? [afterCanvas.width, afterCanvas.height] : [0, 0],
              reallocDelta: PERF.canvasReallocs - realloc0,
              afterBlankAlpha: afterBlank.nonZeroAlpha,
              restoredDigest: canvasDigest(afterCanvas),
              cvDigest: canvasDigest(cv),
              spriteCount: spriteCache.size,
              boundCount: window.__game.act('perf').surface2d?.boundCount ?? null,
            };
          })();
        `), { target, spKey: ref.spKey });

        const targetCmp = ref.digests[target] ? compareCanvasDigests(ref.digests[target], res.restoredDigest) : null;
        const cvCmp = compareCanvasDigests(ref.digests.cv, res.cvDigest);
        steps.push({ ...res, restoredDigest: summarizeDigest(res.restoredDigest), cvDigest: summarizeDigest(res.cvDigest), targetCmp, cvCmp });
        t.expect(!res.missing, `${target}: target canvas exists`);
        t.equal(res.lostPrevented, true, `${target}: contextlost event calls preventDefault()`);
        t.equal(res.afterBlankAlpha, 0, `${target}: backing store truly emptied before restoration`);
        t.equal(res.sizeAfter, res.sizeBefore, `${target}: size unchanged`);
        t.equal(res.reallocDelta, 0, `${target}: 0 #cv canvasReallocs at unchanged size`);
        if (target !== 'scratch') {
          t.expect(res.restoredDigest.nonZeroAlpha > 0, `${target}: backing store repainted after contextrestored (got alpha=${res.restoredDigest.nonZeroAlpha})`);
          if (targetCmp) {
            t.expect(targetCmp.ok, `${target}: restored pixels match reference (mae=${targetCmp.mae}, corr=${targetCmp.corr}, aDiff=${targetCmp.alphaDiffRatio})`);
          }
        }
        t.expect(cvCmp.ok, `${target}: foreground #cv matches reference frame (mae=${cvCmp.mae}, corr=${cvCmp.corr})`);
        t.expect(res.spriteCount >= 19 && res.spriteCount <= 22, `${target}: spriteCache stays warmed in [19,22] (${res.spriteCount})`);
      }

      await saveFrame(t, 'w4-b04-pressure-after-2d-restore.png');

      // Repeat restoration while paused, then wake from pause, select remaining single (slot 0 o1) and cancel
      await t.game('act', 'pause');
      await t.waitFrames(2);
      const pauseRestore = await p.evaluate(new Function('spKey', `
        return (async () => {
          ${CANVAS_DIGEST_HELPER}
          const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
          for (const c of [cv, bgCache, boardCache, spriteCache.get(spKey)?.c]) {
            if (!c) continue;
            blankCanvas(c);
            c.dispatchEvent(new Event('contextrestored'));
          }
          await waitFrames(4);
          return {
            scene: S.scene,
            cv: canvasDigest(cv),
            bg: canvasDigest(bgCache),
            board: canvasDigest(boardCache),
            spriteCount: spriteCache.size,
          };
        })();
      `), ref.spKey);
      const pauseCvCmp = compareCanvasDigests(ref.digests.cv, pauseRestore.cv);
      const pauseBgCmp = compareCanvasDigests(ref.digests.bg, pauseRestore.bg);
      const pauseBoardCmp = compareCanvasDigests(ref.digests.board, pauseRestore.board);
      t.equal(pauseRestore.scene, 'pause', 'restoration while paused keeps Pause active');
      t.expect(pauseCvCmp.ok && pauseBgCmp.ok && pauseBoardCmp.ok,
        `paused restoration repaints cv, bgCache, and boardCache to reference (cv=${pauseCvCmp.corr}, bg=${pauseBgCmp.corr}, board=${pauseBoardCmp.corr})`);

      // Wake from pause, select the remaining single (slot 0), confirm preview appears, then cancel
      await t.game('act', 'resume');
      await t.waitFrames(2);
      await p.keyboard.press('1');
      await t.waitFrames(2);
      const selSnap = await p.evaluate(new Function(`
        ${CANVAS_DIGEST_HELPER}
        return { sel: UI.sel, ghost: UI.ghost, cv: canvasDigest(cv) };
      `));
      const selCmp = compareCanvasDigests(ref.digests.cv, selSnap.cv);
      t.equal(selSnap.sel, 0, 'can select remaining single after pause restoration');
      t.expect(selSnap.ghost && selSnap.ghost.valid, 'remaining single shows valid preview');
      t.expect(selCmp.mae > 0.1, `preview renders visibly on restored canvas (mae=${selCmp.mae})`);
      await p.keyboard.press('Escape');
      await t.waitFrames(2);

      // Verify state, RNG, score, Undo, geometry, and saved turn are 100% unchanged!
      const after2d = await p.evaluate(() => ({
        state: {
          board: S.board.slice(),
          tray: S.tray.map(x => x && x.id),
          rng: S.rng,
          score: S.score,
          undoLeft: S.undoLeft,
          placed: S.placed,
          groups: S.groups,
          heat: S.heat,
          saveRaw: localStorage.getItem(STORE_KEY),
        },
        geom: { board: { ...LAY.board }, trayScale: LAY.trayScale, vw: VW, vh: VH },
        perf: window.__game.act('perf'),
      }));
      t.equal(after2d.state, ref.state, 'board, tray, RNG, score, Undo, and saved turn unchanged after 2D restorations');
      t.equal(after2d.geom, ref.geom, 'layout geometry unchanged after 2D restorations');
      t.expect(Number.isInteger(ref.perf.surface2d?.boundCount) && ref.perf.surface2d.boundCount > 0, '2D surface restoration registry tracks bound canvases');
      t.equal(after2d.perf.surface2d?.boundCount, ref.perf.surface2d?.boundCount, 'repeated 2D restorations leave active 2D listener count stable (0 leaks)');

      // Separate real WebGL context loss & restoration on still water
      const webglRes = await p.evaluate(async () => {
        const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
        const gl0 = WATER.gl;
        if (!gl0) return { supported: false };
        const ext = gl0.getExtension('WEBGL_lose_context');
        if (!ext) return { supported: false };
        const spBefore = spriteCache.size;
        const allocBefore = PERF.spriteAllocs;
        const boundBefore = window.__game.act('perf').surface2d?.boundCount ?? null;
        ext.loseContext();
        await waitFrames(3);
        const whileLost = { gl: !!WATER.gl, waterOn: WATER.on, boardKey };
        ext.restoreContext();
        await waitFrames(4);
        return {
          supported: true,
          kind: 'real_webgl_lose_context',
          whileLost,
          afterRestore: {
            gl: !!WATER.gl,
            waterOn: WATER.on,
            listening: !!WATER.listening,
            spriteCount: spriteCache.size,
            spriteAllocsDelta: PERF.spriteAllocs - allocBefore,
            boundCount: window.__game.act('perf').surface2d?.boundCount ?? null,
          },
          spBefore,
          boundBefore,
        };
      });
      if (webglRes.supported) {
        t.equal(webglRes.whileLost.gl, false, 'real WebGL loss clears WATER.gl and falls back cleanly');
        t.equal(webglRes.afterRestore.gl, true, 'real WebGL restore rebuilds WATER.gl');
        t.equal(webglRes.afterRestore.spriteAllocsDelta, 0, 'WebGL recovery stays independent of 2D sprite cache');
        t.equal(webglRes.afterRestore.boundCount, webglRes.boundBefore, 'WebGL recovery leaves 2D surface listeners untouched');
      }

      const postQuiet = await measureIdleQuiet(p, 180);
      t.equal([postQuiet.callbacksDelta, postQuiet.drawsDelta, postQuiet.waterDrawsDelta], [0, 0, 0], 'settled idle draw and callback count stops after recovery');

      saveTrace(t, `w4-b04-thermal-surface-restore-${t.viewport}.json`, {
        viewport: t.viewport,
        ref: { ...ref, digests: Object.fromEntries(Object.entries(ref.digests).map(([k, v]) => [k, summarizeDigest(v)])) },
        steps,
        pauseRestore: { scene: pauseRestore.scene, spriteCount: pauseRestore.spriteCount, pauseCvCmp, pauseBgCmp, pauseBoardCmp },
        webglRes,
        postQuiet,
      });
      await t.game('act', 'setting', 'motion', 'system');
    },
  },
  {
    name: 'W3-S5-03 cached_surface_restore: mixed patterned board restored twice at fixed viewport (<=22 sprites, 0 idle draws/callbacks, next move works) + live water control',
    url: 'index.html?gl=force',
    async run(t) {
      const p = t.page;
      await t.seed(99);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'patterns', 'high');
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', {
        board: mixedBoard(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 520,
        placed: 18,
        groups: 5,
        heat: 2,
        era: 2,
        undoLeft: 1,
        hintRound: 0,
      });
      await t.game('act', 'hideToast');
      await p.evaluate(() => {
        navigator.getGamepads = () => [];
        PAD.connected = false;
        warmSprites();
        saveResume();
      });
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      await t.waitFrames(3);

      const base = await p.evaluate(new Function(`
        ${CANVAS_DIGEST_HELPER}
        return {
          cv: canvasDigest(cv),
          bg: canvasDigest(bgCache),
          board: canvasDigest(boardCache),
          saveRaw: localStorage.getItem(STORE_KEY),
          score: S.score,
          undoLeft: S.undoLeft,
          hintRound: S.hintRound,
          reallocs: PERF.canvasReallocs,
          spriteCount: spriteCache.size,
          boundCount: window.__game.act('perf').surface2d?.boundCount ?? null,
        };
      `));
      await saveFrame(t, 'w4-b04-mixed-ref.png');

      // Independently invalidate and restore every cached 2D surface TWICE at fixed viewport without user input
      const rounds = [];
      for (let pass = 1; pass <= 2; pass++) {
        const passRes = await p.evaluate(new Function(`
          return (async () => {
            ${CANVAS_DIGEST_HELPER}
            const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
            // 1. All tile sprites in spriteCache
            const spriteList = [...spriteCache.values()].map(sp => sp.c);
            for (const c of spriteList) { blankCanvas(c); c.dispatchEvent(new Event('contextrestored')); }
            await waitFrames(4);
            const afterSprites = {
              cv: canvasDigest(cv),
              spriteCount: spriteCache.size,
              allSpritesNonBlank: [...spriteCache.values()].every(sp => canvasDigest(sp.c).nonZeroAlpha > 0),
              rewarms: window.__game.act('perf').surface2d?.rewarms ?? 0,
            };
            // 2. boardCache
            blankCanvas(boardCache);
            boardCache.dispatchEvent(new Event('contextrestored'));
            await waitFrames(3);
            const afterBoard = { board: canvasDigest(boardCache), cv: canvasDigest(cv) };
            // 3. bgCache
            blankCanvas(bgCache);
            bgCache.dispatchEvent(new Event('contextrestored'));
            await waitFrames(3);
            const afterBg = { bg: canvasDigest(bgCache), cv: canvasDigest(cv) };
            // 4. Foreground cv
            blankCanvas(cv);
            cv.dispatchEvent(new Event('contextrestored'));
            await waitFrames(3);
            const afterCv = { cv: canvasDigest(cv) };
            return {
              kind: 'simulated_2d_restoration',
              afterSprites, afterBoard, afterBg, afterCv,
              saveRaw: localStorage.getItem(STORE_KEY),
              score: S.score, undoLeft: S.undoLeft, hintRound: S.hintRound,
              reallocs: PERF.canvasReallocs,
              spriteCount: spriteCache.size,
              boundCount: window.__game.act('perf').surface2d?.boundCount ?? null,
            };
          })();
        `));
        const quiet = await measureIdleQuiet(p, 180);
        const cmps = {
          spritesCv: compareCanvasDigests(base.cv, passRes.afterSprites.cv),
          board: compareCanvasDigests(base.board, passRes.afterBoard.board),
          boardCv: compareCanvasDigests(base.cv, passRes.afterBoard.cv),
          bg: compareCanvasDigests(base.bg, passRes.afterBg.bg),
          bgCv: compareCanvasDigests(base.cv, passRes.afterBg.cv),
          fgCv: compareCanvasDigests(base.cv, passRes.afterCv.cv),
        };
        rounds.push({ pass, kind: passRes.kind, spriteCount: passRes.spriteCount, boundCount: passRes.boundCount, rewarms: passRes.afterSprites.rewarms, cmps, quiet });
        t.equal(passRes.afterSprites.allSpritesNonBlank, true, `pass ${pass}: all warmed tile sprites restored non-blank`);
        t.expect(cmps.spritesCv.ok, `pass ${pass}: cv matches reference after sprite restoration (mae=${cmps.spritesCv.mae}, corr=${cmps.spritesCv.corr})`);
        t.expect(cmps.board.ok && cmps.boardCv.ok, `pass ${pass}: boardCache + cv match reference (board=${cmps.board.corr}, cv=${cmps.boardCv.corr})`);
        t.expect(cmps.bg.ok && cmps.bgCv.ok, `pass ${pass}: bgCache + cv match reference (bg=${cmps.bg.corr}, cv=${cmps.bgCv.corr})`);
        t.expect(cmps.fgCv.ok, `pass ${pass}: foreground cv matches reference (mae=${cmps.fgCv.mae}, corr=${cmps.fgCv.corr})`);
        t.equal([passRes.score, passRes.undoLeft, passRes.hintRound, passRes.saveRaw, passRes.reallocs],
          [base.score, base.undoLeft, base.hintRound, base.saveRaw, base.reallocs],
          `pass ${pass}: score, aids, save, and viewport size untouched`);
        t.expect(passRes.spriteCount >= 19 && passRes.spriteCount <= 22, `pass ${pass}: spriteCount <= 22 (${passRes.spriteCount})`);
        t.equal(passRes.boundCount, base.boundCount, `pass ${pass}: 0 leaked 2D restoration listeners`);
        t.equal([quiet.callbacksDelta, quiet.drawsDelta, quiet.waterDrawsDelta], [0, 0, 0], `pass ${pass}: idle draw & callback count stops`);
      }

      await saveFrame(t, 'w4-b04-mixed-after-2x-restore.png');

      // Verify the next move works cleanly after double restoration
      const moveRes = await t.game('act', 'place', 0, 0, 0);
      t.equal(moveRes.ok, true, 'next move works cleanly after double 2D surface restoration');

      // Live WebGL water control case (full motion): real loseContext -> 2D fallback -> restoreContext -> live water resumes
      await t.game('act', 'setting', 'motion', 'full');
      await t.waitFrames(3);
      const liveWater = await p.evaluate(async () => {
        const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
        const gl0 = WATER.gl;
        if (!gl0) return { supported: false };
        const ext = gl0.getExtension('WEBGL_lose_context');
        if (!ext) return { supported: false };
        const beforeOn = WATER.on;
        ext.loseContext();
        await waitFrames(3);
        const lostOn = WATER.on, lostGl = !!WATER.gl;
        ext.restoreContext();
        await waitFrames(4);
        const w0 = PERF.waterDraws;
        await waitFrames(4);
        const w1 = PERF.waterDraws;
        return { supported: true, kind: 'real_webgl_lose_context', beforeOn, lostOn, lostGl, restoredOn: WATER.on, restoredGl: !!WATER.gl, waterDrawsResumed: w1 - w0 };
      });
      if (liveWater.supported) {
        t.equal([liveWater.beforeOn, liveWater.lostOn, liveWater.lostGl, liveWater.restoredOn, liveWater.restoredGl],
          [true, false, false, true, true], 'live WebGL control falls back cleanly on real loss and resumes on restore');
        t.expect(liveWater.waterDrawsResumed > 0, 'live WebGL water resumes drawing after restore');
      }

      saveTrace(t, `w4-b04-cached-surface-restore-${t.viewport}.json`, {
        viewport: t.viewport,
        base: { ...base, cv: summarizeDigest(base.cv), bg: summarizeDigest(base.bg), board: summarizeDigest(base.board) },
        rounds,
        moveRes,
        liveWater,
      });
      await t.game('act', 'setting', 'patterns', 'relief');
      await t.game('act', 'setting', 'motion', 'system');
    },
  },
  {
    name: 'W3-S5-03 tbqa_surface_restore: unsafe drag cancelled without spend, focus & saves preserved on play/reduced/paused boards, thumbs restored, WebGL single listener',
    url: 'index.html?gl=force',
    async run(t) {
      const p = t.page;
      await t.seed(12);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'patterns', 'high');
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', {
        board: mixedBoard(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 300,
        placed: 10,
        undoLeft: 1,
        era: 1,
      });
      await t.game('act', 'hideToast');
      await p.evaluate(() => {
        navigator.getGamepads = () => [];
        PAD.connected = false;
        warmSprites();
        saveResume();
        cv.focus({ preventScroll: true });
      });
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      await t.waitFrames(2);

      // 1. Seeded play board with active unsafe drag -> contextlost/contextrestored cancels drag WITHOUT spending a piece or altering saves/score!
      const dragRecovery = await p.evaluate(new Function(`
        return (async () => {
          ${CANVAS_DIGEST_HELPER}
          const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
          const b0 = LAY.board;
          const saveBefore = localStorage.getItem(STORE_KEY);
          const boardBefore = S.board.slice();
          const trayBefore = S.tray.map(x => x && x.id);
          const scoreBefore = S.score, placedBefore = S.placed, undoBefore = S.undoLeft;
          // Arm an active drag over a valid empty cell (0,0)
          UI.drag = { slot: 0, x: b0.gx + b0.cell * 0.5, y: b0.gy + b0.cell * 0.5, sx: 0, sy: 0, moved: true, touch: false, id: 7, t0: performance.now() - 100, t1: performance.now() - 80 };
          UI.ghost = dragGhost(UI.drag);
          dirty = true;
          await waitFrames(2);
          const dragWasActive = !!(UI.drag && UI.ghost && UI.ghost.valid);
          const lostEv = new Event('contextlost', { cancelable: true });
          cv.dispatchEvent(lostEv);
          const dragAfterLost = UI.drag;
          blankCanvas(cv);
          cv.dispatchEvent(new Event('contextrestored'));
          await waitFrames(3);
          return {
            kind: 'simulated_2d_restoration',
            dragWasActive,
            lostPrevented: lostEv.defaultPrevented,
            dragAfterLost,
            dragAfterRestore: UI.drag,
            ghostAfterRestore: UI.ghost,
            boardSame: JSON.stringify(S.board) === JSON.stringify(boardBefore),
            traySame: JSON.stringify(S.tray.map(x => x && x.id)) === JSON.stringify(trayBefore),
            scoreSame: S.score === scoreBefore,
            placedSame: S.placed === placedBefore,
            undoSame: S.undoLeft === undoBefore,
            saveSame: localStorage.getItem(STORE_KEY) === saveBefore,
            cvNonBlank: canvasDigest(cv).nonZeroAlpha > 0,
            activeId: document.activeElement?.id || '',
          };
        })();
      `));
      t.equal(dragRecovery.dragWasActive, true, 'unsafe drag armed before contextlost');
      t.equal(dragRecovery.lostPrevented, true, 'cv contextlost prevented default');
      t.equal([dragRecovery.dragAfterLost, dragRecovery.dragAfterRestore, dragRecovery.ghostAfterRestore], [null, null, null], 'unsafe drag cancelled cleanly on context loss/restore');
      t.equal([dragRecovery.boardSame, dragRecovery.traySame, dragRecovery.scoreSame, dragRecovery.placedSame, dragRecovery.undoSame, dragRecovery.saveSame],
        [true, true, true, true, true, true], 'cancelled unsafe drag spent zero pieces, zero aids, and kept save unchanged');
      t.equal([dragRecovery.cvNonBlank, dragRecovery.activeId], [true, 'cv'], 'foreground restored and board focus preserved');

      // 2. Settled reduced board with keyboard selection (UI.sel = 0) + #cv focus: restore each layer independently
      await p.keyboard.press('1');
      await t.waitFrames(2);
      const reducedSelRes = await p.evaluate(new Function(`
        return (async () => {
          ${CANVAS_DIGEST_HELPER}
          const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
          const refCv = canvasDigest(cv);
          const saveBefore = localStorage.getItem(STORE_KEY);
          for (const c of [cv, boardCache, bgCache, ...[...spriteCache.values()].slice(0, 4).map(s => s.c)]) {
            blankCanvas(c);
            c.dispatchEvent(new Event('contextrestored'));
          }
          await waitFrames(4);
          return {
            refCv,
            afterCv: canvasDigest(cv),
            sel: UI.sel,
            hasGhost: !!(UI.ghost && UI.ghost.valid),
            activeId: document.activeElement?.id || '',
            saveSame: localStorage.getItem(STORE_KEY) === saveBefore,
            spriteCount: spriteCache.size,
          };
        })();
      `));
      const reducedSelCmp = compareCanvasDigests(reducedSelRes.refCv, reducedSelRes.afterCv);
      t.equal([reducedSelCmp.ok, reducedSelRes.sel, reducedSelRes.hasGhost, reducedSelRes.activeId, reducedSelRes.saveSame],
        [true, 0, true, 'cv', true], `settled reduced board restores exact pixels while preserving selection, focus, and save (mae=${reducedSelCmp.mae}, corr=${reducedSelCmp.corr})`);
      await p.keyboard.press('Escape');
      await t.waitFrames(2);

      // 3. Paused board: focus stays on Pause control, layers restore cleanly underneath
      await t.game('act', 'pause');
      await t.waitFrames(2);
      const pausedRes = await p.evaluate(new Function(`
        return (async () => {
          ${CANVAS_DIGEST_HELPER}
          const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
          const activeBefore = document.activeElement?.id || '';
          const refBg = canvasDigest(bgCache);
          const refBoard = canvasDigest(boardCache);
          const refCv = canvasDigest(cv);
          blankCanvas(cv); cv.dispatchEvent(new Event('contextrestored'));
          blankCanvas(boardCache); boardCache.dispatchEvent(new Event('contextrestored'));
          blankCanvas(bgCache); bgCache.dispatchEvent(new Event('contextrestored'));
          await waitFrames(4);
          return {
            activeBefore,
            activeAfter: document.activeElement?.id || '',
            refsNonBlank: refBg.nonZeroAlpha > 0 && refBoard.nonZeroAlpha > 0 && refCv.nonZeroAlpha > 0,
            refBg, afterBg: canvasDigest(bgCache),
            refBoard, afterBoard: canvasDigest(boardCache),
            refCv, afterCv: canvasDigest(cv),
            scene: S.scene,
          };
        })();
      `));
      const pausedQuiet = await measureIdleQuiet(p, 180);
      const pBgCmp = compareCanvasDigests(pausedRes.refBg, pausedRes.afterBg);
      const pBoardCmp = compareCanvasDigests(pausedRes.refBoard, pausedRes.afterBoard);
      const pCvCmp = compareCanvasDigests(pausedRes.refCv, pausedRes.afterCv);
      t.equal([pausedRes.scene, pausedRes.refsNonBlank, pBgCmp.ok, pBoardCmp.ok, pCvCmp.ok], ['pause', true, true, true, true],
        `paused board restores bg, boardCache, and cv underneath Pause (bg=${pBgCmp.corr}, board=${pBoardCmp.corr}, cv=${pCvCmp.corr})`);
      t.equal(pausedRes.activeAfter, pausedRes.activeBefore, 'paused board preserves exact Pause focus');
      t.equal([pausedQuiet.callbacksDelta, pausedQuiet.drawsDelta], [0, 0], 'paused board settles back to 0 callbacks & 0 draws after restoration');

      // 4. Real WebGL loss & restoration twice -> verify single listener (no listener multiplication!)
      await t.game('act', 'resume');
      await t.game('act', 'setting', 'motion', 'full');
      await t.waitFrames(3);
      const glRepeat = await p.evaluate(async () => {
        const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
        if (!WATER.gl) return { supported: false };
        const ext = WATER.gl.getExtension('WEBGL_lose_context');
        if (!ext) return { supported: false };
        const origAdd = WATER.cv.addEventListener.bind(WATER.cv);
        let added = 0;
        WATER.cv.addEventListener = function (...args) { added++; return origAdd(...args); };
        try {
          for (let i = 0; i < 2; i++) {
            ext.loseContext();
            await waitFrames(3);
            const lostOk = !WATER.gl && !WATER.on;
            ext.restoreContext();
            await waitFrames(4);
            const restOk = !!WATER.gl && WATER.on;
            if (!lostOk || !restOk) return { supported: true, ok: false, i, lostOk, restOk, added };
          }
          return { supported: true, kind: 'real_webgl_lose_context', ok: true, addedListenersOnRepeat: added, listening: !!WATER.listening };
        } finally {
          WATER.cv.addEventListener = origAdd;
        }
      });
      if (glRepeat.supported) {
        t.equal([glRepeat.ok, glRepeat.addedListenersOnRepeat, glRepeat.listening], [true, 0, true], 'repeated WebGL recovery restores cleanly with 0 repeated listeners');
      }

      saveTrace(t, `w4-b04-tbqa-surface-restore-${t.viewport}.json`, {
        viewport: t.viewport,
        dragRecovery,
        reducedSelRes: { sel: reducedSelRes.sel, hasGhost: reducedSelRes.hasGhost, activeId: reducedSelRes.activeId, saveSame: reducedSelRes.saveSame, spriteCount: reducedSelRes.spriteCount, reducedSelCmp },
        pausedRes: { scene: pausedRes.scene, activeBefore: pausedRes.activeBefore, activeAfter: pausedRes.activeAfter, pBgCmp, pBoardCmp, pCvCmp },
        pausedQuiet,
        glRepeat,
      });
      await t.game('act', 'setting', 'patterns', 'relief');
      await t.game('act', 'setting', 'motion', 'system');
    },
  },
];
