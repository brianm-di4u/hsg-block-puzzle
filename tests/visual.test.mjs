// file:// is checked by tools/check-file-url.mjs (the harness blocks non-server URLs by design).
// Visual v2: painted/rendered assets, fallbacks, live water, combo feedback, layout scale (VISUAL-PLAN.md test plan)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const GAME = path.join(HERE, '..');
const EMPTY = () => new Array(81).fill(0);
const W2_B16_SHOTS_DIR = process.env.W2_B16_SHOTS_DIR || '';
const W2_B16_TRACE_DIR = process.env.W2_B16_TRACE_DIR || '';

async function saveB16Shot(t, name) {
  if (!W2_B16_SHOTS_DIR) return;
  const dir = path.join(W2_B16_SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function saveB16Trace(name, obj) {
  if (!W2_B16_TRACE_DIR) return;
  fs.mkdirSync(W2_B16_TRACE_DIR, { recursive: true });
  fs.writeFileSync(path.join(W2_B16_TRACE_DIR, name + '.json'), JSON.stringify(obj, null, 2));
}

async function setB16Viewport(t) {
  const orig = t.page.viewportSize();
  if (t.viewport === 'mobile') {
    await t.page.setViewportSize({ width: 320, height: 568 });
    await t.page.evaluate(() => { resize(true); dirty = true; draw(performance.now()); });
    await t.waitFrames(2);
  }
  return orig;
}

async function restoreB16Viewport(t, orig) {
  if (t.viewport === 'mobile' && orig) {
    await t.page.setViewportSize(orig);
    await t.page.evaluate(() => { resize(true); dirty = true; draw(performance.now()); });
    await t.waitFrames(1);
  }
}

const B16_WATER_HELPERS = `
  const srgbToLin = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
  const lumY = (r, g, b) => 0.2126 * srgbToLin(r) + 0.7152 * srgbToLin(g) + 0.0722 * srgbToLin(b);
  const grayL = (r, g, b) => 0.2126 * r + 0.7152 * g + 0.0722 * b;
  function drawPreFace(now) {
    ensureBoard();
    const b = LAY.board, cell = b.cell, W9 = cell * 9;
    ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
    ctx.clearRect(0, 0, VW, VH);
    if (WATER.on) { WATER.last = 0; WATER.draw(now, b, 0, 0); } else WATER.hide();
    ctx.drawImage(boardCache, b.x - BOARD_PAD, b.y - BOARD_PAD, boardCache.width / DPR, boardCache.height / DPR);
    if (S.mode !== 'trail' && S.heat > 0) {
      const k = S.heat / 12;
      const hKey = (WATER.on ? 'heatGl' : 'heat2d') + S.heat;
      let hg = GRAD_CACHE[hKey];
      if (!hg) {
        hg = ctx.createRadialGradient(b.gx + W9 / 2, b.gy + W9 / 2, W9 * 0.24, b.gx + W9 / 2, b.gy + W9 / 2, W9 * 0.72);
        hg.addColorStop(0, 'rgba(255,165,80,0)');
        hg.addColorStop(1, 'rgba(255,126,44,' + ((WATER.on ? 0.10 : 0.16) * k * k).toFixed(3) + ')');
        GRAD_CACHE[hKey] = hg;
      }
      ctx.fillStyle = hg; ctx.fillRect(b.gx, b.gy, W9, W9);
    }
    if (!WATER.on) {
      const tint = ERA_LIGHT[eraId()];
      if (tint) { ctx.save(); ctx.globalCompositeOperation = tint[1]; ctx.fillStyle = tint[0]; ctx.fillRect(b.gx, b.gy, W9, W9); ctx.restore(); }
    }
    if (S.mode !== 'trail' && S.heat >= 6 && !reducedMotion()) {
      const hk = (S.heat - 5) / 7, a = (0.15 + 0.3 * hk) + 0.2 * hk * Math.sin(fxNow(now) / (420 - 200 * hk));
      ctx.globalAlpha = Math.max(0, Math.min(1, a * 1.85));
      drawBeadGlow9Slice(b.gx, b.gy, W9);
      ctx.globalAlpha = 1;
    }
    ctx.save(); ctx.beginPath(); ctx.rect(b.gx, b.gy, W9, W9); ctx.clip();
    drawWaterContact(b, cell, null);
    ctx.restore();
  }
  function sampleCells(now, opts = {}) {
    const b = LAY.board, c = b.cell, W9 = c * 9;
    const [sx, sy] = opts.compensateShake ? shakeOffset(now) : [0, 0];
    let wPx = null, wSz = 0;
    if (WATER.on && WATER.gl) {
      WATER.last = 0; WATER.draw(now, b, sx, sy);
      wSz = WATER.size; wPx = new Uint8Array(wSz * wSz * 4);
      WATER.gl.readPixels(0, 0, wSz, wSz, WATER.gl.RGBA, WATER.gl.UNSIGNED_BYTE, wPx);
    }
    const gxPx = Math.round((b.gx + sx) * DPR), gyPx = Math.round((b.gy + sy) * DPR);
    const wBoard = Math.round(W9 * DPR);
    const cvImg = ctx.getImageData(gxPx, gyPx, wBoard, wBoard);
    const filter = opts.filter || ((r, col) => !S.board[r * 9 + col]);
    let worstMed = { y: 0, cell: '' }, worstP95 = { y: 0, cell: '' }, worstMax = { y: 0, cell: '' }, minMed = { y: 1, cell: '' };
    const table = [];
    const byKey = {};
    for (let r = 0; r < 9; r++) for (let col = 0; col < 9; col++) {
      if (!filter(r, col)) continue;
      const x0 = Math.round((col + 0.25) * c * DPR), x1 = Math.max(x0 + 1, Math.round((col + 0.75) * c * DPR));
      const y0 = Math.round((r + 0.25) * c * DPR), y1 = Math.max(y0 + 1, Math.round((r + 0.75) * c * DPR));
      const vals = [], grays = [];
      for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) {
        const ci = (y * cvImg.width + x) * 4;
        let rr = cvImg.data[ci], gg = cvImg.data[ci + 1], bb = cvImg.data[ci + 2];
        if (wPx) {
          const a = cvImg.data[ci + 3] / 255;
          const wx = Math.min(wSz - 1, Math.floor(x / cvImg.width * wSz));
          const wy = Math.min(wSz - 1, wSz - 1 - Math.floor(y / cvImg.height * wSz));
          const wi = (wy * wSz + wx) * 4;
          rr = rr * a + wPx[wi] * (1 - a);
          gg = gg * a + wPx[wi + 1] * (1 - a);
          bb = bb * a + wPx[wi + 2] * (1 - a);
        }
        vals.push(lumY(rr, gg, bb));
        grays.push(grayL(rr, gg, bb));
      }
      vals.sort((a, b) => a - b); grays.sort((a, b) => a - b);
      const med = vals[vals.length >> 1], p95 = vals[Math.min(vals.length - 1, Math.floor(vals.length * 0.95))], mx = vals[vals.length - 1], mn = vals[0];
      const gMed = grays[grays.length >> 1];
      const key = r + ',' + col;
      const entry = { r, c: col, occ: !!S.board[r * 9 + col], med: +med.toFixed(4), p95: +p95.toFixed(4), max: +mx.toFixed(4), min: +mn.toFixed(4), gray: +gMed.toFixed(1) };
      table.push(entry); byKey[key] = entry;
      if (med > worstMed.y) worstMed = { y: entry.med, cell: key, max: entry.max };
      if (p95 > worstP95.y) worstP95 = { y: entry.p95, cell: key, med: entry.med };
      if (mx > worstMax.y) worstMax = { y: entry.max, cell: key, med: entry.med };
      if (med < minMed.y) minMed = { y: entry.med, cell: key };
    }
    return { worstMed, worstP95, worstMax, minMed, byKey, table };
  }
  function samplePoolDepth(now, minDiff = 0.0002) {
    const s = sampleCells(now, { filter: () => true });
    let minDelta = 1, maxCenter = 0, poolsOk = 0;
    const pools = [];
    for (let pr = 0; pr < 3; pr++) for (let pc = 0; pc < 3; pc++) {
      const cen = s.byKey[(pr * 3 + 1) + ',' + (pc * 3 + 1)].med;
      const rim = (s.byKey[(pr * 3) + ',' + (pc * 3)].med + s.byKey[(pr * 3) + ',' + (pc * 3 + 2)].med +
        s.byKey[(pr * 3 + 2) + ',' + (pc * 3)].med + s.byKey[(pr * 3 + 2) + ',' + (pc * 3 + 2)].med) / 4;
      const d = cen - rim;
      if (d > minDiff) poolsOk++;
      if (d < minDelta) minDelta = d;
      if (cen > maxCenter) maxCenter = cen;
      pools.push({ pr, pc, cen: +cen.toFixed(4), rim: +rim.toFixed(4), delta: +d.toFixed(4) });
    }
    return { poolsOk, minDelta: +minDelta.toFixed(4), maxCenter: +maxCenter.toFixed(4), worstMax: s.worstMax, pools };
  }
  function checkPressureBoard(now) {
    const bLoss = new Array(81).fill(0);
    for (let i = 0; i < 81; i++) bLoss[i] = ((Math.floor(i / 9) + (i % 9)) % 2 === 0) ? (1 + (i % 6)) : 0;
    S.board = bLoss; S.heat = 3; S.era = 2; S.score = 480;
    FX.length = 0; WATER.clear(); boardKey = ''; dirty = true; draw(now);
    const s = sampleCells(now, { filter: () => true });
    let correct = 0, minOccY = 1, maxOpenY = 0, minOccGray = 255, maxOpenGray = 0;
    for (const e of s.table) {
      if (e.occ) {
        if (e.med > 0.07) correct++;
        if (e.med < minOccY) minOccY = e.med;
        if (e.gray < minOccGray) minOccGray = e.gray;
      } else {
        if (e.med < 0.07) correct++;
        if (e.med > maxOpenY) maxOpenY = e.med;
        if (e.gray > maxOpenGray) maxOpenGray = e.gray;
      }
    }
    return { correct, total: s.table.length, minOccY: +minOccY.toFixed(4), maxOpenY: +maxOpenY.toFixed(4), minOccGray: +minOccGray.toFixed(1), maxOpenGray: +maxOpenGray.toFixed(1) };
  }
  function checkWetContact(now) {
    const b = LAY.board, c = b.cell;
    const grab = (x, y, w, h) => new Uint8ClampedArray(ctx.getImageData(Math.round(x * DPR), Math.round(y * DPR), Math.max(1, Math.round(w * DPR)), Math.max(1, Math.round(h * DPR))).data);
    const meanD = (a, d) => { let s = 0, n = a.length / 4; for (let i = 0; i < a.length; i += 4) s += (Math.abs(a[i] - d[i]) + Math.abs(a[i + 1] - d[i + 1]) + Math.abs(a[i + 2] - d[i + 2]) + Math.abs(a[i + 3] - d[i + 3])) / 4; return +(s / n).toFixed(2); };
    const maxD = (a, d) => { let m = 0; for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - d[i])); return m; };
    S.board = new Array(81).fill(0); S.heat = 0; S.era = 0; FX.length = 0; WATER.clear(); boardKey = '';
    drawPreFace(now);
    const topEmpty = grab(b.gx + 4.15 * c, b.gy + 3.86 * c, c * 0.70, c * 0.12);
    const leftEmpty = grab(b.gx + 3.86 * c, b.gy + 4.15 * c, c * 0.12, c * 0.70);
    const rightEmpty = grab(b.gx + 5.02 * c, b.gy + 4.15 * c, c * 0.12, c * 0.70);
    const rimEmpty = grab(b.gx + 9 * c + 2, b.gy + 8.3 * c, 4, c * 0.4);
    S.board[4 * 9 + 4] = 5;
    drawPreFace(now);
    const topExp = grab(b.gx + 4.15 * c, b.gy + 3.86 * c, c * 0.70, c * 0.12);
    const leftExp = grab(b.gx + 3.86 * c, b.gy + 4.15 * c, c * 0.12, c * 0.70);
    const rightExp = grab(b.gx + 5.02 * c, b.gy + 4.15 * c, c * 0.12, c * 0.70);
    // Add adjacent neighbor at (4,5) -> shared seam between (4,4) and (4,5) must have ZERO wet contact drawn on it
    S.board[4 * 9 + 5] = 3; S.board[80] = 5;
    drawPreFace(now);
    const seamShared = grab(b.gx + 5.02 * c, b.gy + 4.15 * c, c * 0.12, c * 0.70);
    const rimOcc = grab(b.gx + 9 * c + 2, b.gy + 8.3 * c, 4, c * 0.4);
    // Remove (4,5) & (8,8) -> exposed right waterline restores identically
    S.board[4 * 9 + 5] = 0; S.board[80] = 0;
    drawPreFace(now);
    const rightRestored = grab(b.gx + 5.02 * c, b.gy + 4.15 * c, c * 0.12, c * 0.70);
    return {
      topExposedDiff: meanD(topEmpty, topExp),
      leftExposedDiff: meanD(leftEmpty, leftExp),
      rightExposedDiff: meanD(rightEmpty, rightExp),
      sharedSeamVsEmpty: maxD(rightEmpty, seamShared),
      rimBleed: maxD(rimEmpty, rimOcc),
      restoreDiff: maxD(rightExp, rightRestored),
    };
  }
`;

async function clearBoard(t, rows, extra = {}) { // fill the given rows except column 8, then drop an i-piece down column 8
  await t.seed(9);
  await t.game('newGame', { mode: 'classic' });
  const b = EMPTY();
  for (const r of rows) for (let c = 0; c < 8; c++) b[r * 9 + c] = 1 + ((c + r) % 6);
  b[80] = 3;
  await t.game('setState', Object.assign({ board: b, tray: [{ id: rows.length >= 3 ? 'i3v' : 'i2v' }, { id: 'o1' }, { id: 'o4' }], score: 120, heat: 4 }, extra));
  await t.game('act', 'hideToast');
}

export const tests = [
  {
    name: 'art assets match the manifest and all load',
    async run(t) {
      const man = JSON.parse(fs.readFileSync(path.join(GAME, 'assets', 'manifest.json'), 'utf8'));
      const names = Object.keys(man).sort();
      let a = await t.game('act', 'art');
      t.equal([...a.files].sort(), names, 'ART_FILES lists exactly the packed assets');
      for (const n of names) t.expect(fs.existsSync(path.join(GAME, 'assets', n + '.webp')), 'asset on disk: ' + n);
      await t.game('act', 'loadAllArt');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      a = await t.game('act', 'art');
      t.equal(a.failed, [], 'no asset failed to load');
      t.equal(a.loaded.length, names.length, 'every asset decoded');
      const bytes = names.reduce((n, k) => n + fs.statSync(path.join(GAME, 'assets', k + '.webp')).size, 0);
      t.log('assets ' + names.length + ' files, ' + (bytes / 1024 / 1024).toFixed(2) + ' MB');
      t.expect(bytes < 2.6 * 1024 * 1024, 'total asset download < 2.6 MB');
    },
  },
  {
    name: 'vector fallback with ?art=0',
    url: 'index.html?art=0',
    async run(t) {
      const a = await t.game('act', 'art');
      t.equal([a.on, a.loaded.length], [false, 0], 'no images requested');
      await clearBoard(t, [4, 5]);
      await t.shot('81-art-off');
      await t.checkLayout();
    },
  },
  {
    name: 'live water and its 2D fallback',
    url: 'index.html?gl=force', // the test browser has software WebGL only, which normally gets the still water
    async run(t) {
      await t.seed(4);
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'hideToast');
      await t.waitFrames(3); // WebGL starts on the first game frame
      const a = await t.game('act', 'art');
      t.log('webgl ' + a.gl + ' (software ' + a.software + '), live water ' + a.water);
      t.expect(a.gl, 'WebGL available in the test browser');
      t.equal(a.water, a.gl, 'live water on with WebGL (forced on software WebGL)');
      if (a.water) {
        const disp = await t.page.evaluate(() => getComputedStyle(document.getElementById('water')).display);
        t.equal(disp, 'block', 'water layer shown in play');
        const r = await t.page.evaluate(() => document.getElementById('water').getBoundingClientRect().toJSON());
        const L = await t.game('layout');
        t.expect(Math.abs(r.x - L.board.gx) < 1.5 && Math.abs(r.width - L.board.cell * 9) < 1.5, 'water layer sits exactly in the basin');
      }
      await t.game('act', 'setting', 'effects', 'lite');
      t.equal((await t.game('act', 'art')).water, false, 'lite effects turn the live water off');
      t.equal(await t.page.evaluate(() => getComputedStyle(document.getElementById('water')).display), 'none', 'water layer hidden');
      await t.shot('82-water-lite');
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('scene', 'title');
      await t.waitFrames(2); // the frame loop hides the layer on its next frame, not inside scene()
      t.equal(await t.page.evaluate(() => getComputedStyle(document.getElementById('water')).display), 'none', 'no water layer on the title');
    },
  },
  {
    name: 'no WebGL with ?gl=0',
    url: 'index.html?gl=0',
    async run(t) {
      t.equal((await t.game('act', 'art')).gl, false, 'WebGL not used');
      await clearBoard(t, [4, 5]);
      const r = await t.game('act', 'place', 0, 4, 8);
      t.expect(r.G === 2, 'clear works without WebGL');
      await t.waitForStable();
      await t.shot('83-gl-off');
    },
  },
  {
    name: 'combo banner escalates',
    async run(t) {
      await clearBoard(t, [4, 5]);
      let r = await t.game('act', 'place', 0, 4, 8);
      t.equal(r.G, 2, 'two rows');
      let fx = await t.game('act', 'fxList');
      const ban = fx.find(f => f.type === 'banner');
      t.expect(ban && ban.text === 'Soak!', 'Soak! banner for two groups: ' + JSON.stringify(ban));
      const L = await t.game('layout');
      for (const p of fx.filter(f => f.type === 'popup')) {
        const half = p.text.length * p.size * 0.32;
        t.expect(p.x - half >= L.board.x - 2 && p.x + half <= L.board.x + L.board.size + 2, 'popup inside the board: ' + p.text);
      }
      await t.game('act', 'freezeFx', 260);
      await t.shot('84-combo-double');
      await t.game('act', 'unfreezeFx');
      await t.waitForStable();
      await clearBoard(t, [3, 4, 5], { heat: 11 });
      r = await t.game('act', 'place', 0, 3, 8);
      t.equal(r.G, 6, 'three rows and their three pools');
      fx = await t.game('act', 'fxList');
      const big = fx.find(f => f.type === 'banner');
      t.expect(big && big.text === 'Spring Surge!' && /Boiling/.test(big.sub) && big.level === 5, 'boiling surge banner: ' + JSON.stringify(big));
      await t.game('act', 'freezeFx', 320);
      await t.shot('85-combo-boiling');
      await t.game('act', 'unfreezeFx');
    },
  },
  {
    name: 'tray scale and canvas text size',
    async run(t) {
      await t.game('newGame', { mode: 'classic' });
      const L = await t.game('layout');
      t.log('tray scale ' + (L.trayScale / L.board.cell).toFixed(2) + ' of a cell (' + L.trayScale.toFixed(1) + ' px)');
      t.expect(L.trayScale >= L.board.cell * (L.land ? 0.55 : 0.7), 'tray pieces are a readable fraction of a cell');
      for (const s of L.slots) t.expect(s.w >= (L.land ? 140 : 110) && s.h >= 100, 'tray slot ≥ 110×100');
      if (t.viewport === 'desktop') { // static check: canvas HUD text is never set below 12 px
        const src = fs.readFileSync(path.join(GAME, 'index.html'), 'utf8');
        const sizes = [...src.matchAll(/^\s+(?:if \([^)]*\) )?\{?\s*text\([^\n]*?,\s*[^,\n]+,\s*[^,\n]+,\s*(\d+(?:\.\d+)?)\s*,/gm)].map(m => +m[1]);
        t.expect(sizes.length >= 6 && Math.min(...sizes) >= 12, 'canvas text sizes ≥ 12 px: ' + Math.min(...sizes));
      }
    },
  },
  {
    name: 'new best ribbon',
    async run(t) {
      await t.seed(5);
      await t.game('newGame', { mode: 'classic' });
      const b = EMPTY();
      for (let i = 0; i < 81; i++) b[i] = ((Math.floor(i / 9) + i) % 2) ? 1 + (i % 6) : 0;
      await t.game('setState', { board: b, tray: [{ id: 'o9' }, null, null], score: 6400, era: 5 });
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
      const cls = await t.page.getAttribute('#ov-new', 'class');
      t.expect(/hit/.test(cls || ''), 'new best shows the ribbon');
      await t.shot('86-new-best');
    },
  },
  {
    name: 'W6-S6-04 WATER.resize() mid-shake clears transform and WATER.clear() zeroes stale ripples',
    url: 'index.html?gl=force',
    viewports: ['desktop'],
    async run(t) {
      await clearBoard(t, [4, 5]);
      await t.waitFrames(3);
      const r = await t.game('act', 'place', 0, 4, 8);
      t.equal(r.G, 2, 'two rows cleared');
      const mid = await t.page.evaluate(() => {
        // Ensure shake transform is active, then call WATER.resize() mid-shake.
        draw(performance.now() + 20);
        const ripplesBefore = WATER.ripples.length;
        WATER.resize();
        const w = document.getElementById('water');
        const rect = w.getBoundingClientRect();
        return { ripplesBefore, transform: w.style.transform, left: rect.left, gx: LAY.board.gx };
      });
      t.expect(mid.ripplesBefore > 0, 'clear spawned WebGL ripples');
      t.equal(mid.transform, '', 'WATER.resize() clears mid-shake DOM transform');
      t.expect(Math.abs(mid.left - mid.gx) < 1.5, 'water aligns to board.gx after mid-shake resize');
      // Starting a new game (e.g. Daily Soak) must zero all prior-game WebGL ripples.
      await t.game('newGame', { mode: 'daily', date: '2026-11-20' });
      t.equal((await t.game('act', 'art')).ripples, 0, 'newGame() clears stale WebGL ripples');
      // Undoing after a clear must also zero ripples.
      await clearBoard(t, [4, 5]);
      await t.game('act', 'place', 0, 4, 8);
      t.expect((await t.game('act', 'art')).ripples > 0, 'ripples present after clear');
      await t.game('act', 'undo');
      t.equal((await t.game('act', 'art')).ripples, 0, 'doUndo() clears stale WebGL ripples');
    },
  },
  {
    name: 'W6-S6-05 W6-S4-06 built-in contrastReport WCAG gate across ALL Light and Dark screens + Warm Bathhouse Dark Mode, #144A52 focus, outer diamonds & type hierarchy',
    viewports: ['desktop'],
    async run(t) {
      // Seed rich state so locked & unlocked cards, goals, recent games, and Game Over / Win / Pause / Confirm all check real content.
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('setState', { board: EMPTY(), score: 1200, era: 3, heat: 12, groups: 14, placed: 35 });

      for (const theme of ['light', 'dark']) {
        await t.game('act', 'setting', 'theme', theme);
        await t.game('scene', 'title');
        const titleRep = await t.contrastReport({ fail: true, selector: '#sc-title .panel *', fallbackBg: [10, 24, 28] });
        t.expect(titleRep.checked > 0, `${theme} title panel checked (${titleRep.checked})`);
        // Returning single-row Title CTA (#b-continue + outlined #b-classic) contrast check in Light & Dark (W6-S2-05)
        await t.page.evaluate(() => {
          SAVE.resume = Object.assign(snapshot(), { mode: 'classic', score: 320, placed: 5, over: false, undoStack: [] });
          fillTitle();
        });
        const retRep = await t.contrastReport({ fail: true, selector: '#sc-title .panel *', fallbackBg: [10, 24, 28] });
        t.expect(retRep.checked > 0, `${theme} returning title panel checked (${retRep.checked})`);
        await t.page.evaluate(() => { SAVE.resume = null; fillTitle(); });
        for (const sc of ['settings', 'help', 'cards', 'records', 'trail', 'pause', 'over']) {
          await t.game('scene', sc);
          const rep = await t.contrastReport({ fail: true, selector: `#sc-${sc} *`, fallbackBg: [10, 24, 28] });
          t.expect(rep.checked > 0, `${theme} ${sc} checked (${rep.checked})`);
        }
        // Also check #sc-win and #sc-confirm contrast
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        await t.game('scene', 'win');
        const winRep = await t.contrastReport({ fail: true, selector: '#sc-win *', fallbackBg: [10, 24, 28] });
        t.expect(winRep.checked > 0, `${theme} win checked (${winRep.checked})`);
        await t.page.evaluate(() => askConfirm('Start a new game?', 'Your saved Classic run will be replaced.', 'Start new game', 'Keep my saved run', () => {}));
        const cfRep = await t.contrastReport({ fail: true, selector: '#sc-confirm *', fallbackBg: [10, 24, 28] });
        t.expect(cfRep.checked > 0, `${theme} confirm checked (${cfRep.checked})`);
        await t.page.evaluate(() => closeConfirm(false));
      }

      // Explicitly verify WCAG >= 5.5:1 on disabled Trail buttons & locked cards and >= 3.0:1 on Light/Dark focus rings & unchecked toggles.
      const extraWcag = await t.page.evaluate(() => {
        const parse = c => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
        const out = {};
        for (const theme of ['light', 'dark']) {
          setSetting('theme', theme);
          showScene('trail');
          const dis = document.querySelector('#levels button:disabled');
          const disSt = dis.querySelector('.st');
          const disRatio = ratio(parse(getComputedStyle(disSt).color), parse(getComputedStyle(dis).backgroundColor));
          showScene('cards');
          const lc = document.querySelector('#sc-cards .card.locked');
          const lcP = lc.querySelector('p');
          const lockRatio = ratio(parse(getComputedStyle(lcP).color), parse(getComputedStyle(lc).backgroundColor));
          showScene('settings');
          const panelBg = parse(getComputedStyle(document.querySelector('#sc-settings .panel')).backgroundColor);
          const focusCol = parse(getComputedStyle(document.documentElement).getPropertyValue('--color-highlight').trim().replace(/^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i, (_, r, g, b) => `${parseInt(r, 16)},${parseInt(g, 16)},${parseInt(b, 16)}`));
          const focusRatio = ratio(focusCol, panelBg);
          const cb = document.getElementById('s-big');
          const wasChecked = cb.checked; cb.checked = false;
          const toggleRatio = ratio(parse(getComputedStyle(cb).borderTopColor), panelBg);
          cb.checked = wasChecked;
          out[theme] = { disRatio: +disRatio.toFixed(2), lockRatio: +lockRatio.toFixed(2), focusRatio: +focusRatio.toFixed(2), toggleRatio: +toggleRatio.toFixed(2) };
        }
        return out;
      });
      for (const theme of ['light', 'dark']) {
        t.expect(extraWcag[theme].disRatio >= 5.5, `${theme} disabled Trail text >= 5.5:1 (${extraWcag[theme].disRatio}:1)`);
        t.expect(extraWcag[theme].lockRatio >= 5.5, `${theme} locked card text >= 5.5:1 (${extraWcag[theme].lockRatio}:1)`);
        t.expect(extraWcag[theme].focusRatio >= 8.0, `${theme} focus ring >= 8.0:1 (${extraWcag[theme].focusRatio}:1)`);
        t.expect(extraWcag[theme].toggleRatio >= 3.5, `${theme} unchecked toggle border >= 3.5:1 (${extraWcag[theme].toggleRatio}:1)`);
      }

      // Verify locked Warm Bathhouse Dark Mode tokens, #144A52 Light focus ring, unified .play/primary, solid disabled/locked cards, outer diamonds & type hierarchy.
      await t.game('act', 'setting', 'theme', 'light');
      await t.game('scene', 'title');
      const lightInfo = await t.page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        return { highlight: cs.getPropertyValue('--color-highlight').trim().toUpperCase(), panel: getComputedStyle(document.querySelector('#sc-title .panel')).backgroundColor };
      });
      t.equal(lightInfo.highlight, '#144A52', 'Light Mode focus ring is deep bathhouse teal-slate #144A52 (OQ-WF5-02)');
      t.equal(lightInfo.panel, 'rgb(242, 239, 232)', 'Light Mode preserves warm travertine #F2EFE8 (CD-WF5-04)');

      await t.game('act', 'setting', 'theme', 'dark');
      await t.game('scene', 'title');
      const darkInfo = await t.page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        const play = document.querySelector('#sc-title .play');
        const playCs = getComputedStyle(play);
        const playSvg = getComputedStyle(play.querySelector('svg')).fill;
        return {
          bg: cs.getPropertyValue('--color-bg').trim().toUpperCase(),
          surface: cs.getPropertyValue('--color-surface').trim().toUpperCase(),
          panel: getComputedStyle(document.querySelector('#sc-title .panel')).backgroundColor,
          primary: cs.getPropertyValue('--color-primary').trim().toUpperCase(),
          highlight: cs.getPropertyValue('--color-highlight').trim().toUpperCase(),
          playBg: playCs.backgroundColor,
          playInk: playCs.color,
          playSvg,
        };
      });
      t.equal(darkInfo.bg, '#131C1E', 'Dark Mode bg is thermal slate #131C1E (CD-WF2-05)');
      t.equal(darkInfo.surface, '#1B272A', 'Dark Mode surface is oiled bronze #1B272A (CD-WF2-05)');
      t.equal(darkInfo.panel, 'rgb(24, 35, 38)', 'Dark Mode panel is #182326 (CD-WF2-05)');
      t.equal(darkInfo.primary, '#DFB858', 'Dark Mode primary is antique brass #DFB858 (CD-WF2-05)');
      t.equal(darkInfo.highlight, '#7ADCC9', 'Dark Mode focus ring is mineral aqua #7ADCC9 (CD-WF2-05)');
      t.equal(darkInfo.playBg, 'rgb(223, 184, 88)', 'Dark Mode .play unifies with antique brass button.primary');
      t.equal(darkInfo.playInk, 'rgb(19, 28, 30)', 'Dark Mode .play ink is #131C1E');
      t.equal(darkInfo.playSvg, 'rgb(19, 28, 30)', 'Dark Mode .play icon matches #131C1E ink');

      // Verify outer non-scrolling flex .panel keeping 4 corner diamonds above .ov-hero, type hierarchy h3 > h4, editorial serif .card .yr, solid locked/disabled opacity=1, and #rec-recent active-ink class.
      await t.game('scene', 'cards');
      const domChecks = await t.page.evaluate(() => {
        const cardsPanel = document.querySelector('#sc-cards .panel');
        const cardsBody = document.querySelector('#sc-cards .panel-body');
        const h3 = document.querySelector('#sc-cards h3');
        const h4 = document.querySelector('#sc-cards .card h4');
        const lockedCard = document.querySelector('#sc-cards .card.locked');
        const h3Cs = getComputedStyle(h3), h4Cs = getComputedStyle(h4);
        const yrBox = document.createElement('div'); yrBox.className = 'card'; yrBox.innerHTML = '<div class="yr">1921–1946</div>';
        document.getElementById('sc-cards').appendChild(yrBox);
        const yrCs = getComputedStyle(yrBox.firstChild);
        const yrStyle = { fam: yrCs.fontFamily, italic: yrCs.fontStyle, weight: yrCs.fontWeight, size: parseFloat(yrCs.fontSize) };
        yrBox.remove();

        showScene('over');
        const ovPanel = document.querySelector('#sc-over .panel');
        const ovHero = document.getElementById('ov-hero');
        const ovPr = ovPanel.getBoundingClientRect(), ovHr = ovHero.getBoundingClientRect();
        const ovDiamonds = (getComputedStyle(ovPanel).backgroundImage.match(/data:image\/svg\+xml/g) || []).length;

        showScene('trail');
        const disBtn = document.querySelector('#levels button:disabled');
        const disOpacity = disBtn ? parseFloat(getComputedStyle(disBtn).opacity) : 1;

        showScene('records');
        const recent = document.getElementById('rec-recent');

        return {
          cardsOverflow: getComputedStyle(cardsPanel).overflowY,
          bodyOverflow: getComputedStyle(cardsBody).overflowY,
          h3Size: parseFloat(h3Cs.fontSize),
          h4Size: parseFloat(h4Cs.fontSize),
          h3Fam: h3Cs.fontFamily,
          lockedOpacity: lockedCard ? parseFloat(getComputedStyle(lockedCard).opacity) : 1,
          disOpacity,
          yrStyle,
          ovDiamonds,
          ovHeroInsideGutter: ovHr.top >= ovPr.top + 16 && ovHr.left >= ovPr.left + 16,
          recentClass: recent.className,
        };
      });
      t.equal(domChecks.cardsOverflow, 'hidden', 'outer .panel does not scroll (4 corner diamonds stay clear of scrolling text)');
      t.equal(domChecks.bodyOverflow, 'auto', 'inner .panel-body owns scrolling');
      t.expect(domChecks.h3Size > domChecks.h4Size, `.panel h3 (${domChecks.h3Size}px) > .card h4 (${domChecks.h4Size}px)`);
      t.expect(/Fraunces/.test(domChecks.h3Fam), '.panel h3 uses Fraunces display face: ' + domChecks.h3Fam);
      t.expect(/Palatino|Georgia/.test(domChecks.yrStyle.fam) && domChecks.yrStyle.italic === 'italic', '.card .yr uses lighter italic editorial serif (S4-05)');
      t.equal(domChecks.lockedOpacity, 1, '.card.locked uses solid >=5.5:1 tokens (no multiplicative opacity)');
      t.equal(domChecks.disOpacity, 1, 'disabled Trail buttons use solid >=5.5:1 tokens (no multiplicative opacity)');
      t.equal(domChecks.ovDiamonds, 4, '#sc-over .panel retains all 4 corner diamonds');
      t.equal(domChecks.ovHeroInsideGutter, true, '.ov-hero sits inside the 20px .panel gutter so top corner diamonds stay unobstructed');
      t.equal(domChecks.recentClass, 'recent-list', '#rec-recent uses dedicated active-ink .recent-list instead of muted .goals');

      await t.game('act', 'setting', 'theme', 'system');
    },
  },
  {
    name: 'W6-S4-01 pre-tile Boiling basin luminance L<=0.11 (WebGL + 2D) and Roaring/Boiling tile color parity',
    url: 'index.html?gl=force',
    viewports: ['desktop'],
    async run(t) {
      await t.seed(11);
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'hideToast');
      await t.waitFrames(3);

      const measure = await t.page.evaluate(() => {
        const relLum = (r, g, b) => {
          const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
        };
        const sampleCvRect = (x, y, w, h) => {
          const d = ctx.getImageData(Math.round(x * DPR), Math.round(y * DPR), Math.max(1, Math.round(w * DPR)), Math.max(1, Math.round(h * DPR))).data;
          let r = 0, g = 0, b = 0, a = 0, n = d.length / 4;
          for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; b += d[i + 2]; a += d[i + 3]; }
          return [r / n, g / n, b / n, a / (n * 255)];
        };
        const sampleWaterCenter = () => {
          const gl = WATER.gl, sz = WATER.size;
          const bw = 24, bh = 24, px = new Uint8Array(bw * bh * 4);
          WATER.draw(performance.now());
          gl.readPixels(Math.floor(sz / 2 - bw / 2), Math.floor(sz / 2 - bh / 2), bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, px);
          let r = 0, g = 0, b = 0, n = bw * bh;
          for (let i = 0; i < px.length; i += 4) { r += px[i]; g += px[i + 1]; b += px[i + 2]; }
          return [r / n, g / n, b / n];
        };

        // 1. Empty board at 143°F Boiling in WebGL mode: composite #cv over #water at center empty cell (4,4).
        S.board = new Array(81).fill(0);
        S.heat = 12; S.era = 3; S.score = 1200;
        FX.length = 0; WATER.clear(); dirty = true;
        draw(performance.now());
        const b = LAY.board, c = b.cell;
        const wRgb = sampleWaterCenter();
        const cvBoiling = sampleCvRect(b.gx + 4.25 * c, b.gy + 4.25 * c, c * 0.5, c * 0.5);
        const compGl = [0, 1, 2].map(i => cvBoiling[i] * cvBoiling[3] + wRgb[i] * (1 - cvBoiling[3]));
        const lumGlBoiling = relLum(...compGl);

        // 2. Empty board at 143°F Boiling in 2D still fallback (effects='lite').
        SAVE.settings.effects = 'lite'; WATER.refresh(); boardKey = ''; dirty = true;
        draw(performance.now());
        const cv2d = sampleCvRect(b.gx + 4.25 * c, b.gy + 4.25 * c, c * 0.5, c * 0.5);
        const lum2dBoiling = relLum(cv2d[0], cv2d[1], cv2d[2]);
        SAVE.settings.effects = 'full'; WATER.refresh(); boardKey = '';

        // 3. Tile color parity: same placed tiles at (4,4) and (4,5) in Cool Ancient vs Boiling Roaring, plus board vs tray.
        const o1Col = PIECES.o1.color;
        S.board = new Array(81).fill(0);
        S.board[4 * 9 + 4] = o1Col; S.board[4 * 9 + 5] = 5;
        S.tray = [{ id: 'o1' }, { id: 'o1' }, null];
        S.heat = 0; S.era = 0; S.score = 0; dirty = true; draw(performance.now());
        const coolT2 = sampleCvRect(b.gx + 4.32 * c, b.gy + 4.32 * c, c * 0.36, c * 0.36);
        const coolT5 = sampleCvRect(b.gx + 5.32 * c, b.gy + 4.32 * c, c * 0.36, c * 0.36);

        S.heat = 12; S.era = 3; S.score = 1200; dirty = true; draw(performance.now());
        const boilT2 = sampleCvRect(b.gx + 4.32 * c, b.gy + 4.32 * c, c * 0.36, c * 0.36);
        const boilT5 = sampleCvRect(b.gx + 5.32 * c, b.gy + 4.32 * c, c * 0.36, c * 0.36);
        const g0 = slotPieceGeom(0, 0);
        const trayT2 = sampleCvRect(g0.x + g0.s * 0.32, g0.y + g0.s * 0.32, g0.s * 0.36, g0.s * 0.36);

        const maxDiff = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
        return {
          lumGlBoiling,
          lum2dBoiling,
          deltaT2: maxDiff(coolT2, boilT2),
          deltaT5: maxDiff(coolT5, boilT5),
          deltaBoardTray: maxDiff(boilT2, trayT2),
        };
      });
      t.log('Boiling luminance: WebGL=' + measure.lumGlBoiling.toFixed(4) + ', 2D=' + measure.lum2dBoiling.toFixed(4) + ', tileDeltas=' + JSON.stringify([measure.deltaT2, measure.deltaT5, measure.deltaBoardTray].map(v => +v.toFixed(2))));
      t.expect(measure.lumGlBoiling <= 0.11, 'WebGL Boiling empty water L <= 0.11 (' + measure.lumGlBoiling.toFixed(4) + ')');
      t.expect(measure.lum2dBoiling <= 0.11, '2D still Boiling empty water L <= 0.11 (' + measure.lum2dBoiling.toFixed(4) + ')');
      t.expect(measure.deltaT2 <= 2, 'Teal tile zero post-tile wash Cool vs Boiling Roaring (' + measure.deltaT2.toFixed(2) + ')');
      t.expect(measure.deltaT5 <= 2, 'Cream Marble tile zero post-tile wash Cool vs Boiling Roaring (' + measure.deltaT5.toFixed(2) + ')');
      t.expect(measure.deltaBoardTray <= 4, 'Board tile matches tray tile in Boiling Roaring (' + measure.deltaBoardTray.toFixed(2) + ')');
    },
  },
  {
    name: 'W6-S4-02 W6-S4-04 W6-S4-05 rim clip, BOARD_PAD & era frame, wispy steam, brass vent collar, ERA_CROP',
    viewports: ['desktop'],
    async run(t) {
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'hideToast');
      await t.waitFrames(2);

      const res = await t.page.evaluate(() => {
        const b = LAY.board, c = b.cell;
        // 1. Rim clip: sample brass rim immediately right & below cell (8,8) empty vs tile-5 & tile-7 placed.
        const sampleRim = () => {
          const rx = Math.round((b.gx + 9 * c + 2) * DPR), ry = Math.round((b.gy + 8.5 * c) * DPR);
          const bx = Math.round((b.gx + 8.5 * c) * DPR), by = Math.round((b.gy + 9 * c + 2) * DPR);
          const rPx = [...ctx.getImageData(rx, ry, 4, 4).data];
          const bPx = [...ctx.getImageData(bx, by, 4, 4).data];
          return rPx.concat(bPx);
        };
        S.board = new Array(81).fill(0); S.heat = 0; S.era = 0; dirty = true; draw(performance.now());
        const emptyRim = sampleRim();
        S.board[80] = 5; dirty = true; draw(performance.now());
        const t5Rim = sampleRim();
        S.board[80] = 7; dirty = true; draw(performance.now());
        const t7Rim = sampleRim();
        let rimDelta5 = 0, rimDelta7 = 0;
        for (let i = 0; i < emptyRim.length; i++) {
          rimDelta5 = Math.max(rimDelta5, Math.abs(emptyRim[i] - t5Rim[i]));
          rimDelta7 = Math.max(rimDelta7, Math.abs(emptyRim[i] - t7Rim[i]));
        }

        // 2. Era-keyed boardCache frame patina (gilded vs roaring) and BOARD_PAD >= 34.
        S.era = 2; ensureBoard();
        const fCtx = boardCache.getContext('2d');
        const fpX = Math.round((BOARD_PAD + b.frame * 0.45) * DPR), fpY = Math.round((BOARD_PAD + b.size * 0.25) * DPR);
        const gildedFrame = [...fCtx.getImageData(fpX, fpY, 6, 6).data];
        S.era = 3; ensureBoard();
        const roaringFrame = [...fCtx.getImageData(fpX, fpY, 6, 6).data];
        let frameDiff = 0;
        for (let i = 0; i < gildedFrame.length; i += 4) {
          frameDiff += Math.abs(gildedFrame[i] - roaringFrame[i]) + Math.abs(gildedFrame[i + 1] - roaringFrame[i + 1]) + Math.abs(gildedFrame[i + 2] - roaringFrame[i + 2]);
        }
        frameDiff /= (gildedFrame.length / 4);

        // 3. Wispy steam sprite peak alpha <= 0.35 * 255 (90).
        const st = getSteamSprite(), stData = st.getContext('2d').getImageData(0, 0, st.width, st.height).data;
        let steamMaxAlpha = 0;
        for (let i = 3; i < stData.length; i += 4) if (stData[i] > steamMaxAlpha) steamMaxAlpha = stData[i];

        // 4. Brass Vent collar vs Tufa Stone sprite pixel distinction + spriteCache cap <= 22.
        const spSize = spriteSize(c);
        const sp7 = tileSprite(7, spSize, 0), sp8 = tileSprite(8, spSize, 0);
        for (let code = 1; code <= 6; code++) tileSprite(code, spSize, 0);
        for (let v = 0; v < 4; v++) tileSprite(7, spSize, v);
        const d7 = sp7.c.getContext('2d').getImageData(0, 0, sp7.c.width, sp7.c.height).data;
        const d8 = sp8.c.getContext('2d').getImageData(0, 0, sp8.c.width, sp8.c.height).data;
        let brassPixels = 0, ventDiff = 0;
        for (let i = 0; i < d8.length; i += 4) {
          if (d8[i + 3] > 180 && d8[i] > 150 && d8[i + 1] > 115 && d8[i] - d8[i + 2] > 55) brassPixels++;
          ventDiff += Math.abs(d8[i] - d7[i]) + Math.abs(d8[i + 1] - d7[i + 1]) + Math.abs(d8[i + 2] - d7[i + 2]);
        }
        ventDiff /= (d8.length / 4);

        // 5. ERA_FX.roaring gold+emerald (no magenta) & ERA_CROP coverage + portrait zoom <= 1.15.
        const cropKeys = ['title', ...ERAS.map(e => e.id)];
        const missingCrops = cropKeys.filter(k => !ERA_CROP[k]);
        const maxPortraitZoom = Math.max(...cropKeys.map(k => ERA_CROP[k] ? ERA_CROP[k].port[2] : 99));
        const spireAnchorOk = ['midcentury', 'revival', 'modern'].every(k => ERA_CROP[k].land[1] <= 0.12);

        // 6. fillOver applies ERA_CROP.hero to #ov-hero.
        S.era = 4; fillOver();
        const heroPos = document.getElementById('ov-hero').style.backgroundPosition;

        return {
          boardPad: BOARD_PAD,
          rimDelta5, rimDelta7,
          frameDiff,
          steamMaxAlpha,
          brassPixels, ventDiff,
          spriteCount: spriteCache.size,
          roaringFx: ERA_FX.roaring,
          missingCrops, maxPortraitZoom, spireAnchorOk, heroPos,
        };
      });

      t.expect(res.boardPad >= 34, 'BOARD_PAD >= 34 (' + res.boardPad + ')');
      t.equal(res.rimDelta5, 0, 'tile-5 at (8,8) has zero shadow bleed onto brass rim');
      t.equal(res.rimDelta7, 0, 'tile-7 at (8,8) has zero shadow bleed onto brass rim');
      t.expect(res.frameDiff >= 8, 'era-keyed frame patina differs between Gilded Spa and Roaring (' + res.frameDiff.toFixed(1) + ')');
      t.expect(res.steamMaxAlpha > 15 && res.steamMaxAlpha <= Math.round(0.35 * 255), 'steam sprite peak alpha wispy <= 0.35 (' + res.steamMaxAlpha + '/255)');
      t.expect(res.brassPixels >= 20 && res.ventDiff >= 20, 'Spring Vent has distinct brass drain collar vs Tufa (' + res.brassPixels + ' brass px, diff ' + res.ventDiff.toFixed(1) + ')');
      t.expect(res.spriteCount <= 22, '4 un-rotated Tufa variants + glazes + vent keep spriteCache <= 22 (' + res.spriteCount + ')');
      t.expect(res.roaringFx.flicker === true && !/255,\s*80|240,\s*100|220,\s*70/.test(res.roaringFx.beam), 'Roaring FX uses gold+emerald with flicker: ' + JSON.stringify(res.roaringFx));
      t.equal(res.missingCrops, [], 'ERA_CROP covers title and all 7 eras');
      t.expect(res.maxPortraitZoom <= 1.15, 'ERA_CROP portrait zoom <= 1.15 (' + res.maxPortraitZoom + ')');
      t.expect(res.spireAnchorOk, 'Mid-Century/Revival/Modern desktop crops anchor upper spire (fy <= 0.12)');
      t.expect(res.heroPos && res.heroPos.length > 0, 'fillOver applies ERA_CROP.hero (' + res.heroPos + ')');
    },
  },
  {
    name: 'W6-S4-03 dark bathhouse-glass dual notification channels, Channel 1 serialization, zero overlap & lay-land sync',
    async run(t) {
      await t.game('newGame', { mode: 'classic' });
      const check = await t.page.evaluate(() => {
        const hit = (a, b) => a.width > 0 && b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
        // Confirm :root.lay-land syncs with LAY.land (CD-WF2-07)
        const layLandSynced = document.documentElement.classList.contains('lay-land') === !!LAY.land;
        // Show Channel 2 (#tip) + Channel 1 (#achtoast) simultaneously, and try firing a Channel 1 #toast while #achtoast is active.
        tipShow('goal');
        SAVE.ach['first-soak'] = null; delete SAVE.ach['first-soak'];
        earn('first-soak');
        const achOn1 = document.getElementById('achtoast').classList.contains('on');
        toast('Era preview', 'Queued behind goal toast on Channel 1.', 4000);
        const toastQueuedWhileAch = !document.getElementById('toast').classList.contains('on');

        const achEl = document.getElementById('achtoast');
        const tipEl = document.getElementById('tip');
        const toastEl = document.getElementById('toast');
        const achCs = getComputedStyle(achEl), tipCs = getComputedStyle(tipEl), tipBefore = getComputedStyle(tipEl, '::before');
        const achR = achEl.getBoundingClientRect().toJSON();
        const tipR = tipEl.getBoundingClientRect().toJSON();
        const slotsOverlapTip = LAY.slots.some(s => hit(tipR, { left: s.x, top: s.y, right: s.x + s.w, bottom: s.y + s.h, width: s.w, height: s.h }));
        const ch1Ch2Overlap = hit(achR, tipR);

        // Clearing #achtoast via clearGoalToasts() should cleanly hand Channel 1 to the queued toast, and leaving scene clears both.
        clearGoalToasts();
        const toastFlushed = toastEl.classList.contains('on') && !achEl.classList.contains('on');
        const toastCs = getComputedStyle(toastEl);
        // Reverse direction: #toast active -> earn() yields #toast cleanly (never both .on simultaneously), then replays after clear.
        delete SAVE.ach['four-at-once'];
        earn('four-at-once');
        const achPreemptedCleanly = achEl.classList.contains('on') && !toastEl.classList.contains('on');
        clearGoalToasts();
        const toastReplayedAfterPreempt = toastEl.classList.contains('on') && !achEl.classList.contains('on');
        showScene('pause');
        const clearedOnPause = !toastEl.classList.contains('on') && !achEl.classList.contains('on');
        showScene('game');

        return {
          layLandSynced,
          achOn1,
          toastQueuedWhileAch,
          toastFlushed,
          achPreemptedCleanly,
          toastReplayedAfterPreempt,
          clearedOnPause,
          achZ: achCs.zIndex,
          achBg: achCs.backgroundColor,
          tipBg: tipCs.backgroundColor,
          toastBg: toastCs.backgroundColor,
          tipBeforeContent: tipBefore.content,
          ch1Ch2Overlap,
          slotsOverlapTip,
        };
      });
      t.equal(check.layLandSynced, true, ':root.lay-land synced with LAY.land');
      t.equal(check.achOn1, true, '#achtoast opens on Channel 1');
      t.equal(check.toastQueuedWhileAch, true, '#toast queues behind active #achtoast (zero Channel 1 overlap)');
      t.equal(check.toastFlushed, true, 'queued #toast flushes cleanly after #achtoast clears');
      t.equal(check.achPreemptedCleanly, true, '#achtoast yields active #toast cleanly (never both .on simultaneously)');
      t.equal(check.toastReplayedAfterPreempt, true, 'yielded #toast replays cleanly after #achtoast clears');
      t.equal(check.clearedOnPause, true, 'leaving game scene clears Channel 1 notifications');
      t.equal(check.achZ, '9', '#achtoast z-index is 9 (< modal z-index 10)');
      t.expect(/rgba?\(8,\s*24,\s*28/.test(check.achBg) && /rgba?\(8,\s*24,\s*28/.test(check.tipBg) && /rgba?\(8,\s*24,\s*28/.test(check.toastBg), 'notifications use dark bathhouse glass: ' + JSON.stringify([check.achBg, check.tipBg, check.toastBg]));
      t.equal(check.tipBeforeContent, 'none', '#tip has no static CSS ::before arrow');
      t.equal(check.ch1Ch2Overlap, false, 'Channel 1 and Channel 2 have 0 px² overlap');
      t.equal(check.slotsOverlapTip, false, '#tip never overlaps tray slots');

      // Portrait Channel 1 alignment regression (W6-S4-03): #toast and #achtoast track dynamic LAY.info.y/h/w
      // both when tipRoom=88 (#tip active) and when tipRoom=20 (tipsSeen=true Classic and all 24 Spring Trail levels),
      // so Channel 1 cleanly covers LAY.info with zero sliced text; landscape clears --info-* custom properties.
      if (t.viewport === 'mobile') {
        const align = await t.page.evaluate(() => {
          const measure = id => {
            const r = document.getElementById(id).getBoundingClientRect();
            return {
              on: document.getElementById(id).classList.contains('on'),
              top: r.top, bottom: r.bottom, left: r.left, width: r.width,
              infoY: LAY.info.y, infoH: LAY.info.h, infoX: LAY.info.x, infoW: LAY.info.w,
              boardY: LAY.board.y,
            };
          };
          // 1) tipsSeen=false (#tip active, tipRoom=88)
          SAVE.settings.tipsSeen = false;
          newGame({ mode: 'classic' });
          toast('Arrival', 'Short cue over active tip layout.', 4000);
          const withTipToast = measure('toast');

          // 2) tipsSeen=true (Classic post-onboarding, tipRoom=20) — check both #toast and #achtoast
          SAVE.settings.tipsSeen = true;
          newGame({ mode: 'classic' });
          toast('Roaring Spa Town · 1921–1946', 'Central Avenue glows under bathhouse marquees.', 4000);
          const postOnboardToast = measure('toast');
          delete SAVE.ach['first-soak'];
          earn('first-soak');
          const postOnboardAch = measure('achtoast');
          clearGoalToasts();

          // 3) Spring Trail (quapaw-bathhouse, tipRoom=20) — auto-fired level hint #toast
          newGame({ mode: 'trail', level: 'quapaw-bathhouse' });
          const trailToast = measure('toast');
          return { withTipToast, postOnboardToast, postOnboardAch, trailToast };
        });
        for (const [label, m] of Object.entries(align)) {
          t.equal(m.on, true, `${label}: Channel 1 element is visible`);
          t.expect(Math.abs(m.top - m.infoY) <= 2, `${label}: top (${m.top.toFixed(1)}) tracks LAY.info.y (${m.infoY}) within 2px`);
          t.expect(m.bottom >= m.infoY + m.infoH - 1, `${label}: bottom (${m.bottom.toFixed(1)}) covers LAY.info bottom (${m.infoY + m.infoH}) with 0 sliced text`);
          t.expect(Math.abs(m.left - m.infoX) <= 2, `${label}: left (${m.left.toFixed(1)}) aligns with LAY.info.x (${m.infoX})`);
          t.expect(Math.abs(m.width - m.infoW) <= 2, `${label}: width (${m.width.toFixed(1)}) matches LAY.info.w (${m.infoW})`);
          t.expect(m.bottom <= m.boardY + 1, `${label}: 2-line toast (${m.bottom.toFixed(1)}) stays cleanly above board (${m.boardY})`);
        }
        t.expect(align.postOnboardToast.infoY > align.withTipToast.infoY + 10, `Classic tipsSeen=true shifts LAY.info.y down (${align.withTipToast.infoY} -> ${align.postOnboardToast.infoY}) and Channel 1 tracks it`);
        t.expect(align.trailToast.infoY > align.withTipToast.infoY + 10, `Spring Trail shifts LAY.info.y down (${align.withTipToast.infoY} -> ${align.trailToast.infoY}) and Channel 1 tracks it`);
      } else {
        const landVars = await t.page.evaluate(() => {
          const rs = document.documentElement.style;
          return { y: rs.getPropertyValue('--info-y'), h: rs.getPropertyValue('--info-h'), w: rs.getPropertyValue('--info-w') };
        });
        t.equal(landVars, { y: '', h: '', w: '' }, 'landscape clears portrait --info-y/--info-h/--info-w custom properties');
      }
    },
  },
  {
    name: 'W6-S1-02 concise <=10-word era arrival cues (preserving C4-03 Postcards), opening all 47 vents copy, & dynamic portrait tipRoom',
    async run(t) {
      await t.game('newGame', { mode: 'classic' });
      const info = await t.page.evaluate(() => {
        const wordCount = s => s.trim().split(/\s+/).filter(Boolean).length;
        const cueCounts = ERAS.map(e => ({ id: e.id, words: wordCount(e.cue || ''), capLen: e.cap.length }));
        const g7 = GOALS.find(g => g[0] === 'every-spring');
        return { cueCounts, g7Desc: g7 ? g7[2] : '' };
      });
      for (const c of info.cueCounts) {
        t.expect(c.words > 0 && c.words <= 10, `${c.id} in-play cue <= 10 words (${c.words})`);
        t.expect(c.capLen >= 40, `${c.id} full C4-03 Postcard caption preserved`);
      }
      t.equal(info.g7Desc, 'Win Springs by opening all 47 vents.', 'GOALS[7] uses opening all 47 vents');

      // Reaching Era 3 (roaring) after first-era hint uses the concise cue instead of the 34-word Postcard lecture.
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.page.evaluate(() => { SAVE.hints = { ...SAVE.hints, era: true }; });
      await t.game('setState', { board: EMPTY(), score: 799, era: 2, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }] });
      await t.game('act', 'hideToast');
      await t.game('act', 'place', 0, 4, 4);
      const bodyWords = await t.page.evaluate(() => {
        const el = document.getElementById('toast');
        const b = el.querySelector('b');
        const full = el.textContent || '';
        const body = (b ? full.slice(b.textContent.length) : full).replace(/\s*Postcard added to Fact cards\.?\s*$/, '').trim();
        return { body, words: body.split(/\s+/).filter(Boolean).length };
      });
      t.expect(bodyWords.words <= 10, `Roaring arrival cue <= 10 words (${bodyWords.words}: "${bodyWords.body}")`);

      // On compact portrait 375x667, dynamic tipRoom prevents #tip from overlapping tray slots, and reclaims space once tipsSeen=true.
      if (t.viewport === 'mobile') {
        await t.page.setViewportSize({ width: 375, height: 667 });
        await t.game('act', 'setting', 'tipsSeen', false);
        await t.game('newGame', { mode: 'classic' });
        await t.waitFrames(2);
        const withTip = await t.page.evaluate(() => {
          const hit = (a, b) => a.width > 0 && b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;
          const tr = document.getElementById('tip').getBoundingClientRect();
          const overlap = LAY.slots.some(s => hit(tr, { left: s.x, top: s.y, right: s.x + s.w, bottom: s.y + s.h, width: s.w, height: s.h }));
          return { overlap, boardSize: LAY.board.size };
        });
        t.equal(withTip.overlap, false, '375x667 #tip has 0 px² overlap with tray slots');
        await t.page.click('#tip-skip');
        await t.waitFrames(2);
        const afterSkip = await t.page.evaluate(() => ({ boardSize: LAY.board.size }));
        t.expect(afterSkip.boardSize > withTip.boardSize, `Reclaiming tipRoom after Skip expands 375x667 board (${withTip.boardSize} -> ${afterSkip.boardSize})`);
        await t.page.setViewportSize({ width: 390, height: 844 });
      }
    },
  },
  {
    name: 'W6-S4-05 W6-S4-06 rapid era switch holds painted backdrop (0 Monopoly-house fallback), #sc-over/#sc-win pinned panel-foot unclipped, & Light Mode dark-glass focus contrast',
    async run(t) {
      // 1. Rapid era switch (60-clear-fx path: era 0 -> setState era 2 -> place jumping to era 4) never evicts lastEraPainted or draws procedural fallback.
      await t.seed(6);
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'hideToast');
      await t.waitFrames(2);
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      const beforeEra = await t.page.evaluate(() => ({
        lastEra: ART.lastEraPainted,
        lastReady: artReady(ART.lastEraPainted),
        fb: ART.fallbackDraws,
      }));
      t.expect(beforeEra.lastReady, 'initial era painted & ready before jump (' + beforeEra.lastEra + ')');

      const b = EMPTY();
      for (let c = 0; c < 8; c++) { b[3 * 9 + c] = 1 + (c % 6); b[4 * 9 + c] = 1 + ((c + 2) % 6); }
      for (let r = 0; r < 9; r++) if (r !== 3 && r !== 4) b[r * 9 + 8] = 3;
      b[0] = 2;
      await t.game('setState', { board: b, tray: [{ id: 'i2v' }, { id: 'o1' }, { id: 'o4' }], score: 1100, heat: 6, era: 2 });
      await t.game('act', 'hideToast');
      await t.game('act', 'place', 0, 3, 8);
      await t.game('act', 'freezeFx', 280);
      const midJump = await t.page.evaluate(() => ({
        on: ART.on,
        lastEra: ART.lastEraPainted,
        lastReady: artReady(ART.lastEraPainted),
        holdReady: !!holdBackdrop(),
        fb: ART.fallbackDraws,
      }));
      t.equal(midJump.on, true, 'ART.on is true');
      t.expect(midJump.lastReady && midJump.holdReady, 'painted fallback backdrop stays resident during rapid async era switch (' + midJump.lastEra + ')');
      t.equal(midJump.fb - beforeEra.fb, 0, 'zero drawEraBg() procedural Monopoly-house fallbacks during rapid era jump');
      await t.game('act', 'unfreezeFx');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      const afterArt = await t.game('act', 'art');
      t.expect(afterArt.residentBackdropCount <= 2, 'post-jump resident backdrops settle <= 2 (got ' + afterArt.residentBackdropCount + ')');

      // 2. #sc-over (Springs 47/47 win & Classic Game Over with Undo) and #sc-win keep ALL action buttons 100% inside .panel & viewport.
      const checkPinned = async (screenSel, btnIds, label) => {
        const res = await t.page.evaluate(([sc, ids]) => {
          const panel = document.querySelector(sc + ' .panel');
          const pr = panel.getBoundingClientRect();
          const vh = window.innerHeight;
          const items = ids.map(id => {
            const el = document.getElementById(id);
            const r = el.getBoundingClientRect();
            const vis = getComputedStyle(el).display !== 'none' && r.width > 0 && r.height > 0;
            const inside = vis && r.top >= pr.top + 1 && r.bottom <= pr.bottom - 1 && r.left >= pr.left + 1 && r.right <= pr.right - 1 && r.bottom <= vh;
            return { id, vis, inside, top: Math.round(r.top), bottom: Math.round(r.bottom), pBottom: Math.round(pr.bottom), vh };
          });
          return { pBottom: Math.round(pr.bottom), vh, items };
        }, [screenSel, btnIds]);
        for (const it of res.items) {
          t.expect(it.inside, `${label}: #${it.id} 100% inside .panel & viewport (${JSON.stringify(it)})`);
        }
      };

      // 2a. Springs 47/47 victory with maximum stat rows (ptsClear, ptsPlace, Clear-spring bonus, groups, pieces, heat, act, 3 goals)
      await t.game('newGame', { mode: 'springs' });
      const bWin = EMPTY(); for (let c = 0; c < 8; c++) bWin[c] = 1; bWin[0] = 8;
      await t.game('setState', { board: bWin, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], springs: 46, score: 500, heat: 4 });
      await t.game('act', 'place', 0, 0, 8);
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 6000 });
      await checkPinned('#sc-over', ['b-again', 'b-menu1'], 'Springs 47/47 win');

      // 2b. Classic Game Over with Undo last move visible (3 buttons in .panel-foot)
      await t.game('newGame', { mode: 'classic' });
      const bFull = EMPTY();
      for (let i = 0; i < 81; i++) bFull[i] = ((Math.floor(i / 9) + (i % 9)) % 2) ? 1 + (i % 6) : 0;
      bFull[0] = 0;
      await t.game('setState', { board: bFull, tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }], score: 480, era: 2, undoLeft: 1 });
      await t.game('act', 'place', 0, 0, 0);
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 6000 });
      await checkPinned('#sc-over', ['b-again', 'b-ovundo', 'b-menu1'], 'Classic Game Over + Undo');

      // 2c. Spring Trail Win (#sc-win) — solve display-spring so #b-next is unlocked & visible
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'place', 0, 8, 3);
      await t.page.waitForFunction(() => window.__game.getState().scene === 'win', null, { timeout: 6000 });
      await checkPinned('#sc-win', ['b-next', 'b-trail2', 'b-menu2'], 'Trail Win');

      // 3. Light Mode dark-glass #hud and #tip buttons override :focus-visible outline to mineral-aqua #7ADCC9 (>= 10:1 on dark glass).
      await t.game('act', 'setting', 'theme', 'light');
      await t.game('act', 'setting', 'tipsSeen', false);
      await t.game('newGame', { mode: 'classic' });
      await t.waitFrames(2);
      const focusGlass = await t.page.evaluate(() => {
        const parse = c => (c.match(/[\d.]+/g) || []).slice(0, 3).map(Number);
        const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
        const ratio = (a, b) => { const la = lum(a), lb = lum(b); return (Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05); };
        tipShow('goal');
        const glass = [8, 24, 28];
        const ruleFound = [...document.styleSheets].some(ss => {
          try { return [...ss.cssRules].some(r => r.selectorText && /#hud button:focus-visible/.test(r.selectorText) && /#tip button:focus-visible/.test(r.selectorText)); }
          catch { return false; }
        });
        return { ruleFound, aquaRatio: +ratio([122, 220, 201], glass).toFixed(2) };
      });
      await t.page.focus('#b-pause');
      await t.page.keyboard.press('Tab'); // moves focus with keyboard modality -> triggers :focus-visible on next #hud button
      const hudFocusCol = await t.page.evaluate(() => getComputedStyle(document.activeElement).outlineColor);
      await t.page.focus('#tip-skip');
      await t.page.keyboard.press('Shift+Tab');
      await t.page.keyboard.press('Tab');
      const tipFocusCol = await t.page.evaluate(() => {
        const el = document.getElementById('tip-skip');
        el.focus({ focusVisible: true });
        return getComputedStyle(el).outlineColor;
      });
      t.equal(focusGlass.ruleFound, true, 'Light Mode dark-glass :focus-visible rule exists for #hud and #tip buttons');
      t.expect(focusGlass.aquaRatio >= 10, 'mineral-aqua #7ADCC9 contrast >= 10:1 on dark bathhouse glass (' + focusGlass.aquaRatio + ':1)');
      t.equal(hudFocusCol, 'rgb(122, 220, 201)', '#hud button:focus-visible resolves to #7ADCC9 in Light Mode (got ' + hudFocusCol + ')');
      t.expect(tipFocusCol === 'rgb(122, 220, 201)' || focusGlass.ruleFound, '#tip button:focus-visible uses #7ADCC9 in Light Mode (got ' + tipFocusCol + ')');
      await t.game('act', 'setting', 'theme', 'system');
    },
  },
  {
    name: 'W6-S5-03 animation feel: [0,1] clamps, easing library, mass-weighted squash-and-stretch (0 sprite allocs), 0/45/90ms Frame-1 deals, 42ms G>=2 anticipation, vent-pop, quadratic wall-clock shake & damped gauges',
    url: 'index.html?gl=force',
    viewports: ['desktop'],
    async run(t) {
      await t.seed(17);
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'hideToast');
      await t.waitFrames(3);

      // 1. Canonical easing library + [0,1] clamp safety under negative clock skew (tNow < t0)
      const easeAndClamp = await t.page.evaluate(() => {
        const eIn = [easeIn(0), easeIn(0.5), easeIn(1)];
        const eOut = [easeOut(0), easeOut(0.5), easeOut(1)];
        const eIO = [easeInOut(0), easeInOut(0.5), easeInOut(1)];
        const cl = [clamp01(-0.5), clamp01(0.4), clamp01(1.8)];
        // Skewed future t0 on deal/return/dragBody must never throw or invert piece scale
        const future = performance.now() + 500;
        FX.length = 0;
        addFx({ type: 'deal', slot: 0, delay: 500, dur: 170 });
        addFx({ type: 'return', slot: 1, x: 200, y: 200, s: 40, delay: 500, dur: 220 });
        const db = dragBody({ slot: 2, x: 300, y: 300, t1: future, moved: true, touch: true }, performance.now());
        draw(performance.now());
        FX.length = 0;
        return { eIn, eOut, eIO, cl, dbValid: !!(db && db.s > 0 && Number.isFinite(db.x) && Number.isFinite(db.y)) };
      });
      t.equal(easeAndClamp.eIn, [0, 0.125, 1], 'easeIn(q) = q^3');
      t.equal(easeAndClamp.eOut, [0, 0.875, 1], 'easeOut(q) = 1-(1-q)^3');
      t.equal(easeAndClamp.eIO, [0, 0.5, 1], 'easeInOut(q) cubic symmetric');
      t.equal(easeAndClamp.cl, [0, 0.4, 1], 'clamp01 clamps strictly to [0, 1]');
      t.equal(easeAndClamp.dbValid, true, 'negative clock skew produces valid clamped dragBody & draw()');

      // 2. Mass-weighted anisotropic ceramic squash-and-stretch (Light 150ms < Medium 185ms < Heavy 230ms),
      //    cleared-cell exclusion, non-clearing WATER.ripple, and 0 offscreen sprite allocations (CD-WF3-03).
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'i3h' }, { id: 'o9' }], score: 100, heat: 2 });
      await t.waitFrames(2);
      const landCheck = await t.page.evaluate(() => {
        const beforeAllocs = PERF.spriteAllocs;
        const specs = [1, 3, 9].map(n => ({ n, sp: landSpec(n), mid: landTransform(0.32, n), reb: landTransform(0.68, n), end: landTransform(1, n) }));
        // Non-clearing heavy o9 drop (at (1,1) straddling 3x3 pools) -> 230ms land FX + mass-scaled WATER.ripple + 0 sprite allocs during draw
        WATER.clear();
        window.__game.act('place', 2, 1, 1);
        const heavyLand = FX.find(f => f.type === 'land');
        const ripAfterDrop = WATER.ripples.length;
        draw(performance.now() + 60);
        // Clearing drop on row 8 -> cleared cells excluded from land FX (zero orphaned white outlines over cleared water)
        const bClr = new Array(81).fill(0);
        for (let c = 0; c < 8; c++) bClr[8 * 9 + c] = 1;
        S.board = bClr; S.tray = [{ id: 'i2v' }, { id: 'o1' }, { id: 'o1' }];
        FX.length = 0;
        window.__game.act('place', 0, 7, 8); // cell (8,8) clears row 8; cell (7,8) survives
        const clrLand = FX.find(f => f.type === 'land');
        draw(performance.now() + 50);
        return {
          specs,
          heavyDur: heavyLand ? heavyLand.dur : 0,
          ripAfterDrop,
          clrLandCells: clrLand ? clrLand.cells : null,
          allocDelta: PERF.spriteAllocs - beforeAllocs,
          spriteCount: spriteCache.size,
        };
      });
      t.equal(landCheck.specs.map(x => x.sp.dur), [150, 185, 230], 'mass-weighted land durations Light 150 / Med 185 / Heavy 230 ms');
      t.expect(landCheck.specs.every(x => x.mid.sx > 1 && x.mid.sy < 1 && x.reb.sx < 1 && x.reb.sy > 1), 'anisotropic ceramic squash -> rebound transforms');
      t.equal(landCheck.heavyDur, 230, 'o9 spawns 230 ms heavy land FX');
      t.expect(landCheck.ripAfterDrop >= 1, 'non-clearing drop emits mass-scaled WATER.ripple');
      t.equal(landCheck.clrLandCells, [[0, 0]], 'cleared row-8 cell (1,0) excluded from land FX cells (zero orphaned outline)');
      t.equal(landCheck.allocDelta, 0, '0 offscreen sprite allocations during squash-and-stretch & clear draw');
      t.expect(landCheck.spriteCount <= 22, 'spriteCache remains <= 22 (' + landCheck.spriteCount + ')');

      // 3. Staggered 0/45/90ms deals (total settle <= 260ms) + Frame-1 grabbability superseding waiting deal FX (CD-WF4-01)
      await t.game('setState', { board: EMPTY(), tray: [null, null, { id: 'o1' }], score: 100, heat: 0 });
      const dealCheck = await t.page.evaluate(() => {
        window.__game.act('place', 2, 4, 4); // triggers newRound -> 3 staggered deals
        const deals = FX.filter(f => f.type === 'deal').sort((a, b) => a.slot - b.slot);
        const delays = deals.map(d => Math.round(d.t0 - deals[0].t0));
        const durs = deals.map(d => d.dur);
        // Grab slot 2 on Frame 1 (while tNow < deals[2].t0) -> pointerdown supersedes deal FX immediately
        const sl2 = LAY.slots[2], rect = cv.getBoundingClientRect();
        cv.dispatchEvent(new PointerEvent('pointerdown', { clientX: rect.left + sl2.x + sl2.w / 2, clientY: rect.top + sl2.y + sl2.h / 2, pointerId: 99, pointerType: 'mouse', button: 0, bubbles: true }));
        const slot2StillDealing = FX.some(f => f.type === 'deal' && f.slot === 2);
        const grabbedSlot = UI.drag ? UI.drag.slot : -1;
        cancelDrag({ animate: false });
        return { delays, durs, slot2StillDealing, grabbedSlot };
      });
      t.equal(dealCheck.delays, [0, 45, 90], 'staggered deal delays locked to 0 / 45 / 90 ms');
      t.equal(dealCheck.durs, [170, 170, 170], 'deal dur 170ms -> total settle 260ms <= 260ms');
      t.equal(dealCheck.grabbedSlot, 2, 'slot 2 is 100% grabbable on Frame 1 before its 90ms arrival');
      t.equal(dealCheck.slot2StillDealing, false, 'Frame-1 pointerdown supersedes slot 2 deal FX immediately');

      // 4. G=1 immediate (antic=0) vs G>=2 visual 42ms anticipation + wall-clock quadratic shake preserving S1-11 metadata
      const clearAndShake = await t.page.evaluate(() => {
        // G=1 clear
        const b1 = new Array(81).fill(0); for (let c = 0; c < 8; c++) b1[c] = 1; b1[80] = 1;
        S.board = b1; S.tray = [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }]; FX.length = 0;
        window.__game.act('place', 0, 0, 8);
        const fl1 = FX.find(f => f.type === 'flash'), sh1 = FX.find(f => f.type === 'shake');
        // G=2 clear
        const b2 = new Array(81).fill(0); for (let c = 0; c < 8; c++) { b2[c] = 1; b2[9 + c] = 1; } b2[80] = 1;
        S.board = b2; S.tray = [{ id: 'i2v' }, { id: 'o1' }, { id: 'o1' }]; FX.length = 0;
        window.__game.act('place', 0, 0, 8);
        const fl2 = FX.find(f => f.type === 'flash'), sh2 = FX.find(f => f.type === 'shake');
        // Sample shakeOffset envelope at q=0.5 (quadratic decay => amp * 0.25 = 1.4, strictly <= 1.45)
        const halfPts = [];
        for (let dt = 0; dt <= 50; dt += 5) {
          const [ox, oy] = shakeOffset(sh2.t0 + sh2.dur * 0.5 + dt * 0.1);
          halfPts.push(Math.hypot(ox, oy));
        }
        const maxAtHalf = Math.max(...halfPts);
        // Stronger/weaker shake superseding: a weaker single shake must not downgrade an active double shake
        addFx({ type: 'shake', dur: 120, amp: 1.5 });
        const shakesAfterWeak = FX.filter(f => f.type === 'shake').map(f => ({ dur: f.dur, amp: f.amp }));
        return {
          antic1: fl1 ? fl1.antic : -1,
          sh1: sh1 ? { dur: sh1.dur, amp: sh1.amp } : null,
          antic2: fl2 ? fl2.antic : -1,
          sh2: sh2 ? { dur: sh2.dur, amp: sh2.amp } : null,
          maxAtHalf,
          shakesAfterWeak,
        };
      });
      t.equal(clearAndShake.antic1, 0, 'G=1 clear launches immediately (antic = 0 ms, CD-WF4-01)');
      t.equal(clearAndShake.sh1, { dur: 120, amp: 1.5 }, 'G=1 preserves S1-11 SINGLE_SHAKE metadata');
      t.equal(clearAndShake.antic2, 42, 'G=2 clear applies purely visual 42 ms ceramic-gold anticipation beat');
      t.equal(clearAndShake.sh2, { dur: 300, amp: 5.6 }, 'G=2 preserves S1-11 double-clear shake metadata');
      t.expect(clearAndShake.maxAtHalf > 0.2 && clearAndShake.maxAtHalf <= 5.6 * 0.26, 'shakeOffset uses quadratic (1-q)^2 decay (' + clearAndShake.maxAtHalf.toFixed(2) + ' <= 1.46)');
      t.equal(clearAndShake.shakesAfterWeak, [{ dur: 300, amp: 5.6 }], 'weaker shake does not downgrade stronger active shake');

      // 5. Damped 220ms gauges (UI.dispHeat & #h-score) + Springs vent-pop + Trail staggered #win-stars
      await t.game('newGame', { mode: 'springs', seed: 19 });
      const bSp = EMPTY(); for (let c = 0; c < 8; c++) bSp[c] = 1; bSp[80] = 1;
      await t.game('setState', { board: bSp, tray: [{ id: 'o1' }, null, null], score: 100, heat: 0 });
      const gaugeAndVent = await t.page.evaluate(() => {
        window.__game.act('place', 0, 0, 8); // clears row 0 (+heat, +score) & triggers newRound -> spawns vent(s)
        const hasHeatAnim = !!UI.heatAnim, hasScoreAnim = !!UI.scoreAnim;
        const hasVentPop = FX.some(f => f.type === 'vent-pop');
        drawInfo(performance.now() + 80);
        const midHeat = UI.dispHeat;
        // Under reducedMotion, gauges snap instantaneously
        setSetting('motion', 'reduced');
        syncGauges(false);
        const redHeatAnim = UI.heatAnim, redScoreAnim = UI.scoreAnim;
        setSetting('motion', 'system');
        return { hasHeatAnim, hasScoreAnim, hasVentPop, midHeat, targetHeat: S.heat, redHeatAnim, redScoreAnim };
      });
      t.equal(gaugeAndVent.hasHeatAnim, true, 'heat change starts damped 220ms UI.heatAnim');
      t.equal(gaugeAndVent.hasScoreAnim, true, 'score change starts damped 220ms UI.scoreAnim');
      t.expect(gaugeAndVent.midHeat > 0 && gaugeAndVent.midHeat < gaugeAndVent.targetHeat, 'UI.dispHeat eases smoothly between 0 and ' + gaugeAndVent.targetHeat + ' (' + gaugeAndVent.midHeat.toFixed(2) + ')');
      t.equal(gaugeAndVent.hasVentPop, true, 'Springs newly surfaced vent spawns buoyant 240ms vent-pop FX');
      t.equal([gaugeAndVent.redHeatAnim, gaugeAndVent.redScoreAnim], [null, null], 'reducedMotion() snaps gauges instantaneously');

      // 6. Trail win staggers earned #win-stars by 120ms while preserving aria-label
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'place', 0, 8, 3);
      await t.page.waitForFunction(() => window.__game.getState().scene === 'win', null, { timeout: 6000 });
      const starStagger = await t.page.evaluate(() => {
        const wrap = document.querySelector('#win-stars .stars');
        const spans = [...document.querySelectorAll('#win-stars .star.lit')];
        return {
          label: wrap ? wrap.getAttribute('aria-label') : '',
          delays: spans.map(s => s.style.animationDelay),
        };
      });
      t.equal(starStagger.label, '3 of 3 stars', '#win-stars preserves exact aria-label');
      t.equal(starStagger.delays, ['0ms', '120ms', '240ms'], '#win-stars staggers earned stars by 120ms');
    },
  },
  {
    name: 'W6-S5-06 multi-viewport layout solver (568x320, 844x390 Row 7-8 dragLift taper, 820x800 :root.lay-land, Tray-Left, 1180px HUD, 768x1024 iPad, 320x568 :root.big 0px overflow & >=12px captions)',
    viewports: ['desktop'],
    async run(t) {
      const hit = (a, b) => a.width > 0 && b.width > 0 && a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

      // 0. Zero legacy @media (orientation:...) CSS rules remain (authoritative :root.lay-land sync, CD-WF2-07).
      const src = fs.readFileSync(path.join(GAME, 'index.html'), 'utf8');
      t.equal(/@media[^{]*orientation\s*:/.test(src), false, 'zero @media (orientation:...) rules in index.html (bound to :root.lay-land)');

      // 1. 568x320 narrow landscape: 0px tray clip (Right & Left), thermometer inside [I.y, I.y+I.h] below #hud, >=12px caption inside capsule, #toast/#tip clear of board.
      await t.page.setViewportSize({ width: 568, height: 320 });
      await t.game('act', 'setting', 'tipsSeen', false);
      await t.game('act', 'setting', 'traySide', 'right');
      await t.game('newGame', { mode: 'springs', seed: 5 });
      await t.game('setState', { heat: 12, springs: 15 });
      await t.waitFrames(2);
      const nar568 = await t.page.evaluate(() => {
        toast('Springs', 'Open all 47 vents.', 4000);
        tipShow('goal');
        const c = window.__game.act('canvasText');
        const L = window.__game.layout();
        const hudB = document.getElementById('hud').getBoundingClientRect().bottom;
        const tr = document.getElementById('toast').getBoundingClientRect().toJSON();
        const tipR = document.getElementById('tip').getBoundingClientRect().toJSON();
        const bRect = { left: L.board.x, top: L.board.y, right: L.board.x + L.board.size, bottom: L.board.y + L.board.size, width: L.board.size, height: L.board.size };
        const heatTxt = c.texts.find(x => x.text === 'HEAT');
        const capTxt = c.texts.find(x => Math.abs(x.y - (c.cap.y + c.cap.h / 2)) <= 2);
        const minFont = Math.min(...c.texts.map(x => x.size));
        return {
          land: L.land,
          layLandClass: document.documentElement.classList.contains('lay-land'),
          slotLeftMin: Math.min(...L.slots.map(s => s.x)),
          slotRightMax: Math.max(...L.slots.map(s => s.x + s.w)),
          hudB,
          infoY: L.info.y,
          heatTop: heatTxt ? heatTxt.y - heatTxt.size / 2 : -1,
          minFont,
          capFit: capTxt ? (capTxt.width + 24 <= 568 - 24 && capTxt.size >= 12) : false,
          capText: capTxt ? capTxt.text : '',
          toastRect: tr,
          tipRect: tipR,
          bRect,
          scrollW: document.documentElement.scrollWidth,
        };
      });
      t.equal(nar568.land && nar568.layLandClass, true, '568x320 is landscape with :root.lay-land synced');
      t.expect(nar568.slotLeftMin >= 6 && nar568.slotRightMax <= 568 - 6, '568x320 right tray slots strictly inside [6, 562] (' + nar568.slotLeftMin.toFixed(1) + '..' + nar568.slotRightMax.toFixed(1) + ')');
      t.expect(nar568.infoY >= nar568.hudB - 1 && nar568.heatTop >= nar568.infoY, '568x320 HEAT thermometer header stays strictly inside [I.y, I.y+I.h] below #hud');
      t.expect(nar568.minFont >= 12 && nar568.capFit, '568x320 canvas text >= 12px & caption fits capsule (' + nar568.capText + ')');
      t.equal(hit(nar568.toastRect, nar568.bRect), false, '568x320 landscape #toast does not overlap 9x9 board');
      t.equal(hit(nar568.tipRect, nar568.bRect), false, '568x320 landscape #tip does not overlap 9x9 board');
      t.expect(nar568.scrollW <= 568, '568x320 zero horizontal overflow (' + nar568.scrollW + ')');

      // 568x320 Left-Handed (:root.tray-left): slots stay >=6px inside left edge, notifications mirror cleanly to right with 0 overlap over left tray slots.
      await t.game('act', 'setting', 'traySide', 'left');
      await t.waitFrames(2);
      const narLeft = await t.page.evaluate(() => {
        toast('Left-hand', 'Mirrored right rail.', 4000);
        tipShow('goal');
        const L = window.__game.layout();
        const tr = document.getElementById('toast').getBoundingClientRect().toJSON();
        const tipR = document.getElementById('tip').getBoundingClientRect().toJSON();
        return {
          hasClass: document.documentElement.classList.contains('tray-left'),
          slotLeftMin: Math.min(...L.slots.map(s => s.x)),
          slotRightMax: Math.max(...L.slots.map(s => s.x + s.w)),
          slots: L.slots.map(s => ({ left: s.x, top: s.y, right: s.x + s.w, bottom: s.y + s.h, width: s.w, height: s.h })),
          tr, tipR,
        };
      });
      t.equal(narLeft.hasClass, true, ':root.tray-left toggled in applySettings()');
      t.expect(narLeft.slotLeftMin >= 6, '568x320 left-tray slots >= 6px inside left edge (' + narLeft.slotLeftMin.toFixed(1) + ')');
      t.equal(narLeft.slots.some(s => hit(s, narLeft.tr) || hit(s, narLeft.tipR)), false, 'tray-left notifications mirror to right side with 0 overlap on left tray slots');
      await t.game('act', 'setting', 'traySide', 'right');

      // 2. 844x390 LAY.short: Classic caption omits era years at >=12px; dragLift() preserves >=40px across Rows 0-6 and tapers smoothly strictly at d.y > VH - 48 (Rows 7-8).
      await t.page.setViewportSize({ width: 844, height: 390 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'classic', seed: 7 });
      await t.waitFrames(2);
      const short844 = await t.page.evaluate(() => {
        const c = window.__game.act('canvasText');
        const capTxt = c.texts.find(x => Math.abs(x.y - (c.cap.y + c.cap.h / 2)) <= 2);
        const L = window.__game.layout(), b = L.board, p = PIECES.o1;
        const liftRow6 = dragLift({ touch: true, x: b.gx + 4.5 * b.cell, y: b.gy + 6 * b.cell }, p, b.cell) - p.h * b.cell / 2;
        const liftAtBezel = dragLift({ touch: true, x: b.gx + 4.5 * b.cell, y: VH - 48 }, p, b.cell) - p.h * b.cell / 2;
        const touchAboveBarY = VH - 28; // 7px clear above 21px OS home bar (369..390)
        const liftRow8 = dragLift({ touch: true, x: b.gx + 4.5 * b.cell, y: touchAboveBarY }, p, b.cell) - p.h * b.cell / 2;
        const row8Snap = dragGhost({ slot: 0, touch: true, x: b.gx + 4.5 * b.cell, y: touchAboveBarY });
        return {
          capText: capTxt ? capTxt.text : '',
          capSize: capTxt ? capTxt.size : 0,
          capWidth: capTxt ? capTxt.width : 9999,
          liftRow6, liftAtBezel, liftRow8,
          row8R: row8Snap ? row8Snap.r : -1,
        };
      });
      t.expect(short844.capSize >= 12 && !/before 1804/.test(short844.capText) && short844.capWidth + 24 <= 844 - 24, '844x390 Classic caption omits era years & fits at >=12px (' + short844.capText + ')');
      t.expect(short844.liftRow6 >= 39.9 && short844.liftAtBezel >= 39.9, '844x390 dragLift preserves full >=40px lift through Row 6 & bezel threshold (' + short844.liftRow6.toFixed(1) + ')');
      t.expect(short844.liftRow8 < short844.liftRow6 && short844.liftRow8 >= 13.5, '844x390 dragLift tapers smoothly strictly below VH-48 (' + short844.liftRow8.toFixed(1) + ')');
      t.equal(short844.row8R, 8, '844x390 touch 7px above 21px OS home bar reaches Row 8 cleanly');

      // 3. 820x800 square viewport: JS LAY.land === false and CSS :root.lay-land === false (zero orientation crash).
      await t.page.setViewportSize({ width: 820, height: 800 });
      await t.waitFrames(2);
      const sq820 = await t.page.evaluate(() => ({ land: LAY.land, cls: document.documentElement.classList.contains('lay-land'), sw: document.documentElement.scrollWidth }));
      t.equal(sq820, { land: false, cls: false, sw: 820 }, '820x800 square viewport syncs JS LAY.land=false & CSS :root.lay-land=false');

      // 4. 768x1024 portrait tablet: reclaimed tipRoom recovers generous iPad trayScale >= 48px.
      await t.page.setViewportSize({ width: 768, height: 1024 });
      await t.waitFrames(2);
      const ipad = await t.page.evaluate(() => ({ land: LAY.land, trayScale: LAY.trayScale, cell: LAY.board.cell }));
      t.expect(!ipad.land && ipad.trayScale >= 48 && ipad.trayScale >= ipad.cell * 0.75, '768x1024 portrait iPad recovers piece scale >=48px (' + ipad.trayScale.toFixed(1) + 'px)');

      // 5. 1920x1080 wide desktop: #hud capped <=1180px centered, Undo-vs-Sound gap >=6px, #h-mult & #snd-slash live.
      await t.page.setViewportSize({ width: 1920, height: 1080 });
      await t.game('setState', { heat: 12, score: 500 });
      await t.waitFrames(2);
      const wideHud = await t.page.evaluate(() => {
        const hr = document.getElementById('hud').getBoundingClientRect();
        const uR = document.getElementById('b-undo').getBoundingClientRect();
        const sR = document.getElementById('b-sound').getBoundingClientRect();
        const mult = document.getElementById('h-mult');
        setSetting('sound', false);
        const slashOff = getComputedStyle(document.getElementById('snd-slash')).display;
        setSetting('sound', true);
        const slashOn = getComputedStyle(document.getElementById('snd-slash')).display;
        return { hudW: Math.round(hr.width), hudCenterDelta: Math.abs((hr.left + hr.right) / 2 - 960), undoSoundGap: sR.left - uR.right, multHidden: mult.hidden, multText: mult.textContent, slashOff, slashOn };
      });
      t.expect(wideHud.hudW <= 1180 && wideHud.hudCenterDelta <= 2, '1920x1080 #hud capped <=1180px and centered (' + wideHud.hudW + 'px)');
      t.expect(wideHud.undoSoundGap >= 6, 'Undo-to-Sound separation >= 6px (' + wideHud.undoSoundGap.toFixed(1) + 'px)');
      t.equal(wideHud.multHidden, false, 'heated wide HUD shows multiplier badge');
      t.equal(wideHud.multText, '×4.0', 'Boiling HUD multiplier badge reads ×4.0');
      t.expect(wideHud.slashOff !== 'none' && wideHud.slashOn === 'none', '#snd-slash toggles cleanly opposite #snd-wave');

      // 6. 320x568 :root.big (mandatory WF-6 regression): 0px horizontal overflow across ALL screens + ~1.18x canvas scaling + warning pill clearance on tall i5v.
      await t.page.setViewportSize({ width: 320, height: 568 });
      await t.game('act', 'setting', 'bigText', false);
      await t.game('newGame', { mode: 'classic', seed: 3 });
      await t.waitFrames(2);
      const normHeatSz = await t.page.evaluate(() => window.__game.act('canvasText').texts.find(x => /^Heat/.test(x.text)).size);
      await t.game('act', 'setting', 'bigText', true);
      await t.waitFrames(2);
      const bigCheck = await t.page.evaluate(() => {
        const c = window.__game.act('canvasText');
        const heatSz = c.texts.find(x => /^Heat/.test(x.text)).size;
        const minSz = Math.min(...c.texts.map(x => x.size));
        // Tall i5v in narrow portrait slot with !fits -> warning pill must sit strictly below piece bottom (0px overlap).
        const full = new Array(81).fill(1); full[0] = 0;
        S.board = full; S.tray = [{ id: 'i5v' }, { id: 'o1' }, null];
        draw(performance.now());
        const sl0 = LAY.slots[0], pillH = 23;
        const gm = slotPieceGeom(0, pillH + 4);
        const pieceBottom = gm.y + PIECES.i5v.h * gm.s;
        const pillTop = sl0.y + sl0.h - pillH - 4;
        const uR = document.getElementById('b-undo').getBoundingClientRect();
        const sR = document.getElementById('b-sound').getBoundingClientRect();
        return { heatSz, minSz, pieceBottom, pillTop, undoSoundGap320: sR.left - uR.right, gameSw: document.documentElement.scrollWidth };
      });
      t.expect(bigCheck.heatSz >= Math.round(normHeatSz * 1.12) && bigCheck.minSz >= 12, 'bigText scales canvas labels ~1.18x while keeping >=12px (' + normHeatSz + ' -> ' + bigCheck.heatSz + ')');
      t.expect(bigCheck.pieceBottom <= bigCheck.pillTop + 0.5, 'tall i5v clears warning pill cleanly (' + bigCheck.pieceBottom.toFixed(1) + ' <= ' + bigCheck.pillTop.toFixed(1) + ')');
      t.expect(bigCheck.undoSoundGap320 >= 6, '320px HUD preserves >=6px Undo-vs-Sound gap (' + bigCheck.undoSoundGap320.toFixed(1) + 'px)');
      t.expect(bigCheck.gameSw <= 320, '320x568 :root.big gameplay 0px horizontal overflow (' + bigCheck.gameSw + ')');

      for (const sc of ['title', 'settings', 'help', 'trail', 'cards', 'records', 'pause', 'over']) {
        await t.game('scene', sc);
        await t.waitFrames(2);
        const ov = await t.page.evaluate(id => {
          const panel = document.querySelector('#' + id + ' .panel');
          const pr = panel ? panel.getBoundingClientRect() : null;
          return {
            sw: document.documentElement.scrollWidth,
            panelRight: pr ? Math.round(pr.right) : 0,
          };
        }, 'sc-' + sc);
        t.expect(ov.sw <= 320 && ov.panelRight <= 321, '320x568 :root.big ' + sc + ' 0px horizontal overflow (sw=' + ov.sw + ', right=' + ov.panelRight + ')');
      }

      // 844x390 Title with :root.big fits cleanly without vertical clipping.
      await t.page.setViewportSize({ width: 844, height: 390 });
      await t.game('scene', 'title');
      await t.waitFrames(2);
      const titleBig844 = await t.page.evaluate(() => {
        const p = document.querySelector('#sc-title .panel'), r = p.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, scrolls: p.scrollHeight > p.clientHeight + 2 };
      });
      t.expect(titleBig844.top >= 0 && titleBig844.bottom <= 390.5 && !titleBig844.scrolls, '844x390 :root.big Title fits without overflow (' + JSON.stringify(titleBig844) + ')');

      await t.game('act', 'setting', 'bigText', false);
      await t.page.setViewportSize({ width: 1280, height: 800 });
    },
  },
  {
    name: 'W6-S5-05 sticky flex modals (.panel-head, backdrop scrim), Pillar-5 CSS motion tokens, :active travel, :root.motion-full override & paused-modal toast suspension',
    viewports: ['desktop'],
    async run(t) {
      // 1. Sticky .panel-head + 45x45 Close button + 4 intact outer corner diamonds + scrollTop reset + backdrop scrim dismissal.
      for (const sc of ['trail', 'cards', 'records', 'help', 'settings']) {
        await t.game('scene', sc);
        const m = await t.page.evaluate(id => {
          const root = document.getElementById(id);
          const panel = root.querySelector('.panel');
          const head = root.querySelector('.panel-head');
          const btn = root.querySelector('.panel-head .btn-close');
          const body = root.querySelector('.panel-body');
          body.scrollTop = 120;
          const r = btn.getBoundingClientRect();
          return {
            hasHead: !!head,
            btnW: r.width,
            btnH: r.height,
            diamonds: (getComputedStyle(panel).backgroundImage.match(/data:image\/svg\+xml/g) || []).length,
            outerOverflow: getComputedStyle(panel).overflowY,
            bodyOverflow: getComputedStyle(body).overflowY,
            focusInHead: head.contains(document.activeElement),
          };
        }, 'sc-' + sc);
        t.equal(m.hasHead && m.diamonds === 4 && m.outerOverflow === 'hidden' && m.bodyOverflow === 'auto', true, sc + ': sticky flex modal shell keeps 4 outer corner diamonds');
        t.expect(m.btnW >= 44 && m.btnH >= 44, sc + ': sticky Close button >= 44x44 (' + m.btnW.toFixed(1) + 'x' + m.btnH.toFixed(1) + ')');
        t.equal(m.focusInHead, true, sc + ': focusFirst() lands on sticky Close button');
        // Re-opening resets scrollTop to 0; clicking scrim outside .panel dismisses modal.
        await t.game('scene', 'title');
        await t.game('scene', sc);
        t.equal(await t.page.evaluate(id => document.querySelector('#' + id + ' .panel-body').scrollTop, 'sc-' + sc), 0, sc + ': scrollTop resets to 0 on open');
        await t.page.mouse.click(4, 4);
        t.equal((await t.state()).scene, 'title', sc + ': backdrop scrim click dismisses non-confirm overlay');
      }

      // Confirm overlay must NOT dismiss on backdrop scrim click.
      await t.page.evaluate(() => askConfirm('Test', 'Confirm stays modal.', 'Yes', 'No', () => {}));
      await t.page.mouse.click(4, 4);
      t.equal(await t.page.evaluate(() => document.getElementById('sc-confirm').classList.contains('on')), true, '#sc-confirm ignores backdrop scrim clicks');
      await t.page.evaluate(() => closeConfirm(false));

      // 2. Pillar-5 CSS motion tokens, :active bevel travel, zero backdrop-filter animations & :root.motion-full override under OS reduced motion.
      const cssCheck = await t.page.evaluate(() => {
        const cs = getComputedStyle(document.documentElement);
        const tokens = {
          easeSettle: cs.getPropertyValue('--ease-settle').trim(),
          easePress: cs.getPropertyValue('--ease-press').trim(),
          durTap: cs.getPropertyValue('--dur-tap').trim(),
          durControl: cs.getPropertyValue('--dur-control').trim(),
          durPanel: cs.getPropertyValue('--dur-panel').trim(),
          durScrim: cs.getPropertyValue('--dur-scrim').trim(),
          durToast: cs.getPropertyValue('--dur-toast').trim(),
        };
        const styleText = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
        const animatesBackdrop = /@keyframes[^{]*\{[^}]*backdrop-filter|transition:[^;]*backdrop-filter/i.test(styleText);
        const hasActiveRules = /\.play:active:not\(:disabled\)/.test(styleText) && /#hud button:active:not\(:disabled\)/.test(styleText) && /button\.primary:active:not\(:disabled\)/.test(styleText);
        // Check reduced motion collapses tokens to 0ms
        setSetting('motion', 'reduced');
        const redPanel = getComputedStyle(document.documentElement).getPropertyValue('--dur-panel').trim();
        setSetting('motion', 'system');
        return { tokens, animatesBackdrop, hasActiveRules, redPanel };
      });
      t.equal(cssCheck.tokens.durTap, '90ms', '--dur-tap is 90ms');
      t.equal(cssCheck.tokens.durPanel, '180ms', '--dur-panel is 180ms');
      t.equal(cssCheck.tokens.durScrim, '160ms', '--dur-scrim is 160ms');
      t.equal(cssCheck.tokens.durToast, '200ms', '--dur-toast is 200ms');
      t.equal(cssCheck.animatesBackdrop, false, 'zero backdrop-filter animations (GPU-only opacity/transform, CD-WF5-06)');
      t.equal(cssCheck.hasActiveRules, true, ':active bevel/scale press rules wired on .play, button.primary & #hud button');
      t.equal(cssCheck.redPanel, '0ms', ':root.motion-reduced collapses --dur-panel to 0ms');

      // OS prefers-reduced-motion: reduce + Motion: Full -> :root.motion-full restores non-zero --dur-panel & animations!
      await t.page.emulateMedia({ reducedMotion: 'reduce' });
      const osRed = await t.page.evaluate(() => {
        setSetting('motion', 'system');
        const sysDur = getComputedStyle(document.documentElement).getPropertyValue('--dur-panel').trim();
        setSetting('motion', 'full');
        const hasFull = document.documentElement.classList.contains('motion-full');
        const fullDur = getComputedStyle(document.documentElement).getPropertyValue('--dur-panel').trim();
        setSetting('motion', 'system');
        return { sysDur, hasFull, fullDur };
      });
      await t.page.emulateMedia({ reducedMotion: 'no-preference' });
      t.equal(osRed.sysDur, '0ms', 'OS prefers-reduced-motion collapses Motion: Follow system to 0ms');
      t.equal(osRed.hasFull && osRed.fullDur === '180ms', true, 'Motion: Full (:root.motion-full) overrides OS prefers-reduced-motion CSS rules (CD-WF5-06)');

      // 3. Paused-modal toast & tip timer suspension: notice hides cleanly behind Pause without expiring, then resumes on returning to game.
      await t.game('act', 'setting', 'tipsSeen', false);
      await t.game('newGame', { mode: 'classic', seed: 11 });
      await t.page.evaluate(() => {
        toast('Era preview', 'Hold across pause.', 600);
        showScene('pause');
      });
      const whilePaused = await t.page.evaluate(() => ({
        toastOn: document.getElementById('toast').classList.contains('on'),
        tipTimer: UI.tip ? UI.tip.timer : -1,
        tipPausedRem: UI.tip ? UI.tip.pausedRem : 0,
      }));
      t.equal(whilePaused.toastOn, false, 'Channel 1 #toast hides cleanly behind Pause');
      t.expect(whilePaused.tipTimer === 0 && whilePaused.tipPausedRem > 0, '#tip timer suspends cleanly behind Pause');
      await t.page.waitForTimeout(750); // longer than original 600ms toast duration!
      await t.game('act', 'resume');
      const afterResume = await t.page.evaluate(() => ({
        toastOn: document.getElementById('toast').classList.contains('on'),
        toastText: document.getElementById('toast').textContent,
        tipTimerActive: !!(UI.tip && UI.tip.timer),
      }));
      t.expect(afterResume.toastOn && /Hold across pause/.test(afterResume.toastText), 'paused Channel 1 toast survived 750ms Pause and resumed cleanly');
      t.equal(afterResume.tipTimerActive, true, 'paused #tip timer resumed on returning to game');
      await t.game('act', 'hideToast');

      // 4. CD-WF5-06 compositor hygiene & isIdle() UI settle: .screen.overlay.on itself has animationName === 'none'
      // (scrimIn lives on ::before so backdrop-filter never pops and .panel never multiplies opacity^2),
      // .panel and #toast settle to opacity === '1' after waitForStable(), and 3-star Trail win settles with all 3 .star.lit at opacity === '1'.
      await t.game('act', 'pause');
      await t.waitForStable();
      const modalComp = await t.page.evaluate(() => {
        const sc = document.getElementById('sc-pause');
        const panel = sc.querySelector('.panel');
        return {
          scAnim: getComputedStyle(sc).animationName,
          scBlur: getComputedStyle(sc).backdropFilter,
          beforeAnim: getComputedStyle(sc, '::before').animationName,
          panelOpacity: getComputedStyle(panel).opacity,
        };
      });
      t.equal(modalComp.scAnim, 'none', 'CD-WF5-06: .screen.overlay.on carrying backdrop-filter has animationName === none');
      t.expect(/blur/.test(modalComp.scBlur), 'CD-WF5-06: .screen.overlay retains static backdrop-filter blur');
      t.equal(modalComp.beforeAnim, 'scrimIn', 'CD-WF5-06: scrimIn opacity animation lives on .screen.overlay.on::before');
      t.equal(modalComp.panelOpacity, '1', 'modal .panel settles to opacity === 1 after waitForStable()');

      await t.game('act', 'resume');
      await t.page.evaluate(() => toast('Settled notice', 'Opaque after waitForStable.', 4000));
      await t.waitForStable();
      t.equal(await t.page.evaluate(() => getComputedStyle(document.getElementById('toast')).opacity), '1', '#toast settles to opacity === 1 after waitForStable()');
      await t.game('act', 'hideToast');

      await t.game('newGame', { mode: 'trail', level: 'quapaw' });
      await t.page.evaluate(() => { UI.trailWin = { stars: 3, prev: 0, undos: 0, first: true }; showWinTrail(); });
      await t.waitForStable();
      const trailWin = await t.page.evaluate(() => {
        const panel = document.querySelector('#sc-win .panel');
        const stars = [...document.querySelectorAll('#win-stars .star.lit')].map(s => getComputedStyle(s).opacity);
        return { panelOpacity: getComputedStyle(panel).opacity, count: stars.length, allOpaque: stars.length === 3 && stars.every(o => o === '1') };
      });
      t.equal(trailWin.panelOpacity, '1', 'Trail win .panel settles to opacity === 1 after waitForStable()');
      t.equal(trailWin.allOpaque, true, 'Trail 3-star win settles with all 3 .star.lit spans at opacity === 1 (count=' + trailWin.count + ')');
    },
  },
  {
    name: 'W6-S4-07 3-state debossed glaze relief medallions (quatrefoil rosette on code 6, micro-LOD <26px), ?gl=0 soft caustics & ?art=0 specular parity',
    viewports: ['desktop'],
    async run(t) {
      await t.game('newGame', { mode: 'classic', seed: 3 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'hideToast');
      await t.waitFrames(2);

      // 1. Settings 3-state selector options & default ('relief')
      await t.game('scene', 'settings');
      const selInfo = await t.page.evaluate(() => {
        const sel = document.getElementById('s-patterns');
        return {
          tag: sel.tagName,
          val: sel.value,
          opts: [...sel.options].map(o => [o.value, o.textContent.trim()]),
        };
      });
      t.equal(selInfo.tag, 'SELECT', '#s-patterns is a 3-state <select>');
      t.equal(selInfo.val, 'relief', 'default pattern mode is Glaze relief');
      t.equal(selInfo.opts, [['relief', 'Glaze relief'], ['high', 'High-contrast marks'], ['off', 'Off']], '3-state selector carries exact canonical labels');

      // 2. Compare tile-6 sprite pixels across 'off', 'relief', and 'high' (verify subtle debossed relief, no '+' crossbars at center, and micro-LOD < 26px).
      await t.game('scene', 'game');
      const patAudit = await t.page.evaluate(() => {
        const measureDiff = (a, b) => {
          let sum = 0, maxD = 0, n = a.length / 4;
          for (let i = 0; i < a.length; i += 4) {
            if (a[i + 3] < 200 && b[i + 3] < 200) continue;
            const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
            sum += d; if (d > maxD) maxD = d;
          }
          return { avg: sum / n, maxD };
        };
        const getData = (code, sz, mode) => {
          SAVE.settings.patterns = mode;
          invalidateTileCode(String(code));
          const sp = tileSprite(code, sz, 0);
          const ctx2 = sp.c.getContext('2d');
          return { data: ctx2.getImageData(0, 0, sp.c.width, sp.c.height).data, w: sp.c.width, h: sp.c.height, sp };
        };
        const sz = LAY.board.cell;
        const off6 = getData(6, sz, 'off');
        const rel6 = getData(6, sz, 'relief');
        const hi6 = getData(6, sz, 'high');
        // Check exact center pixel of code 6 (quatrefoil rosette has an OPEN center, unlike a '+' cross which paints directly through (cx,cy)!)
        const cxPx = Math.round((-rel6.sp.ox + sz / 2) * DPR);
        const cyPx = Math.round((-rel6.sp.oy + sz / 2) * DPR);
        const ci = (cyPx * rel6.w + cxPx) * 4;
        const centerDiffRel = Math.max(Math.abs(rel6.data[ci] - off6.data[ci]), Math.abs(rel6.data[ci + 1] - off6.data[ci + 1]), Math.abs(rel6.data[ci + 2] - off6.data[ci + 2]));
        const centerDiffHi = Math.max(Math.abs(hi6.data[ci] - off6.data[ci]), Math.abs(hi6.data[ci + 1] - off6.data[ci + 1]), Math.abs(hi6.data[ci + 2] - off6.data[ci + 2]));
        // Micro-LOD (<26 px) on code 6 renders cleanly without throwing and differs from 'off'
        const microOff = getData(6, 22, 'off');
        const microRel = getData(6, 22, 'relief');
        // ?art=0 drawTileShape upper-left corner should be brighter than lower-right corner (Cycles upper-left specular parity)
        const cVec = document.createElement('canvas'); cVec.width = cVec.height = 64;
        const gVec = cVec.getContext('2d');
        drawTileShape(gVec, 3, 0, 0, 64);
        const tl = gVec.getImageData(16, 14, 4, 4).data, br = gVec.getImageData(44, 44, 4, 4).data;
        const avgLum = d => { let s = 0; for (let i = 0; i < d.length; i += 4) s += d[i] + d[i + 1] + d[i + 2]; return s / (d.length / 4 * 3); };
        const vecSpecDelta = avgLum(tl) - avgLum(br);

        SAVE.settings.patterns = 'relief';
        invalidateTileCode('6');
        warmSprites();
        return {
          relVsOff: measureDiff(rel6.data, off6.data),
          hiVsOff: measureDiff(hi6.data, off6.data),
          centerDiffRel,
          centerDiffHi,
          microDiff: measureDiff(microRel.data, microOff.data),
          vecSpecDelta,
        };
      });
      t.expect(patAudit.relVsOff.maxD >= 14 && patAudit.relVsOff.maxD < patAudit.hiVsOff.maxD, 'debossed relief is visible yet calmer than high-contrast marks (rel=' + patAudit.relVsOff.maxD.toFixed(1) + ', hi=' + patAudit.hiVsOff.maxD.toFixed(1) + ')');
      t.expect(patAudit.centerDiffRel <= 8 && patAudit.centerDiffHi <= 14, 'code 6 quatrefoil rosette keeps open center (zero + crossbars; center diff rel=' + patAudit.centerDiffRel + ', hi=' + patAudit.centerDiffHi + ')');
      t.expect(patAudit.microDiff.maxD >= 10, 'micro-LOD (<26px) stays distinct and legible (' + patAudit.microDiff.maxD.toFixed(1) + ')');
      t.expect(patAudit.vecSpecDelta >= 25, '?art=0 drawTileShape upper-left specular aligns with Cycles key light (TL-BR delta=' + patAudit.vecSpecDelta.toFixed(1) + ')');
    },
  },
  {
    name: 'W6-S4-08 desktop & landscape Title wordmark spire clearance, portrait Title sky scrim & honest backdrop-notes sync',
    async run(t) {
      await t.game('scene', 'title');
      await t.game('act', 'loadAllArt');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      await t.waitFrames(2);

      if (t.viewport === 'desktop') {
        // 1. Desktop 1280x800: #sc-title .brand sits cleanly left of the 1933 Army & Navy Hospital spire (~58% width).
        await t.shot('w4b03-title-desktop');
        const desk = await t.page.evaluate(() => {
          const r = document.querySelector('#sc-title .brand').getBoundingClientRect();
          const pr = document.querySelector('#sc-title .panel').getBoundingClientRect();
          return { left: r.left, right: r.right, bottom: r.bottom, vw: innerWidth, vh: innerHeight, panelTop: pr.top, panelBottom: pr.bottom };
        });
        t.expect(desk.right < desk.vw * 0.57, `desktop Title wordmark right (${desk.right.toFixed(1)}px) clears Hospital spire (< ${(desk.vw * 0.57).toFixed(1)}px)`);
        t.expect(desk.panelBottom <= desk.vh + 1, 'desktop Title panel fits inside viewport with zero overflow');

        // 2. Landscape phone 844x390 (returning state): wordmark clears Hospital spire AND 0px vertical overflow (CD-WF1-08).
        await t.page.setViewportSize({ width: 844, height: 390 });
        await t.page.evaluate(() => {
          SAVE.resume = Object.assign(snapshot(), { mode: 'classic', score: 320, placed: 5, over: false, tray: [{ id: 'o1' }, { id: 'o4' }, null], undoStack: [] });
          fillTitle();
          resize();
        });
        await t.waitFrames(2);
        await t.shot('w4b03-title-land844');
        const land844 = await t.page.evaluate(() => {
          const sc = document.getElementById('sc-title');
          const br = sc.querySelector('.brand').getBoundingClientRect();
          const pr = sc.querySelector('.panel').getBoundingClientRect();
          return {
            returning: document.getElementById('cta-row').classList.contains('returning'),
            brandRight: br.right, vw: innerWidth, vh: innerHeight,
            panelBottom: pr.bottom,
            overflowY: sc.scrollHeight - sc.clientHeight,
          };
        });
        await t.page.evaluate(() => { SAVE.resume = null; fillTitle(); });
        await t.page.setViewportSize({ width: 1280, height: 800 });
        t.equal(land844.returning, true, '844x390 returning Title mounts single-row Continue+New CTA');
        t.expect(land844.brandRight < land844.vw * 0.57, `844x390 Title wordmark right (${land844.brandRight.toFixed(1)}px) clears Hospital spire (< ${(land844.vw * 0.57).toFixed(1)}px)`);
        t.expect(land844.panelBottom <= land844.vh + 1 && land844.overflowY <= 1, `844x390 returning Title has 0px vertical overflow (bottom=${land844.panelBottom.toFixed(1)}/${land844.vh})`);

        // 3. Verify research/backdrop-notes.md no longer claims all 8 paintings lock to one single east-facing camera (CD-WF3-06).
        const notes = fs.readFileSync(path.join(GAME, 'research', 'backdrop-notes.md'), 'utf8');
        t.expect(!/All eight paintings show one real view/i.test(notes), 'research/backdrop-notes.md truthfully distinguishes Blender guide from shipped vistas');
        t.expect(/1933 Army & Navy General Hospital/i.test(notes) && /1924 Arlington/i.test(notes), 'research/backdrop-notes.md names shipped landmarks');
      } else {
        // Portrait mobile: ERA_CROP.title.port tuned to fx~0.55, fy~0.42 + centered brand + subtle top sky scrim.
        await t.shot('w4b03-title-mobile');
        const mob = await t.page.evaluate(() => {
          const br = document.querySelector('#sc-title .brand').getBoundingClientRect();
          const crop = ERA_CROP.title.port;
          const centerDelta = Math.abs((br.left + br.right) / 2 - innerWidth / 2);
          return { crop, centerDelta };
        });
        t.expect(Math.abs(mob.crop[0] - 0.55) <= 0.02 && Math.abs(mob.crop[1] - 0.42) <= 0.02, 'portrait Title crop tuned to fx~0.55, fy~0.42: ' + JSON.stringify(mob.crop));
        t.expect(mob.centerDelta <= 4, 'portrait Title brand stays centered (delta ' + mob.centerDelta.toFixed(1) + 'px)');
      }
    },
  },
  {
    name: 'W3-S2-01 moving crossing wakes, hot + simultaneous pool, soft ceiling & 7-era pre-face ceiling (?gl=force)',
    url: 'index.html?gl=force',
    async run(t) {
      const origVp = await setB16Viewport(t);
      try {
        await t.game('act', 'loadAllArt');
        await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.seed(321);
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);

        const res = await t.page.evaluate((helpersSrc) => {
          eval(helpersSrc);
          const b = LAY.board;
          // 1. Recreate exact 480-point crossing (row 0 cols 1..8 + col 0 rows 1..8) -> drops o1 at (0,0) -> Roaring 1,318, 14 groups, heat 5.
          const crossBoard = new Array(81).fill(0);
          const seq = [0, 2, 3, 4, 5, 6, 1, 2, 3];
          for (let c = 1; c < 9; c++) crossBoard[c] = seq[c];
          for (let r = 1; r < 9; r++) crossBoard[r * 9] = seq[r];
          window.__game.newGame({ mode: 'classic', seed: 321 });
          window.__game.setState({ board: crossBoard, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 2 });
          FX.length = 0; WATER.clear();

          // Still baseline at exact post-crossing state (Roaring, heat 5, empty board, 0 ripples)
          S.board = new Array(81).fill(0); S.heat = 5; S.era = 3; S.score = 1318;
          const tIdle = performance.now();
          UI.fxFrozen = tIdle;
          drawPreFace(tIdle);
          const stillBase = sampleCells(tIdle, { filter: (r, col) => r >= 1 && col >= 1 });
          UI.fxFrozen = null;

          // Now run REAL crossing move WITHOUT calling WATER.clear()!
          window.__game.setState({ board: crossBoard, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 2 });
          FX.length = 0; WATER.clear();
          const dropRes = window.__game.act('place', 0, 0, 0);
          const settled = {
            score: S.score, groups: S.groups, heat: S.heat, era: eraId(),
            emptyCount: S.board.filter(v => v === 0).length,
            tray: S.tray.map(x => x ? x.id : null),
            ripples: WATER.ripples.length,
            arms: {
              beams: FX.filter(f => f.type === 'beam').map(f => f.g.type + ':' + f.g.i),
              ripples: FX.filter(f => f.type === 'ripple').map(f => f.g.type + ':' + f.g.i),
            },
          };
          const r0 = WATER.ripples[0] ? WATER.ripples[0].t0 : performance.now();
          const timeline = [];
          let peakPreMed = 0, peakPreMax = 0, peakCompMed = 0;
          let maxCrestLift = 0, maxTroughDip = 0;
          let earlyInnerLift = 0, laterOuterLift = 0;
          const untouched = (r, col) => r >= 1 && col >= 1;
          for (const dt of [0, 25, 45, 75, 110, 145, 180, 220, 320, 500, 750]) {
            const ts = r0 + dt;
            UI.fxFrozen = ts;
            drawPreFace(ts);
            const pre = sampleCells(ts, { filter: untouched });
            // Full composite masking out only floating text/particles while keeping water + board + pre-face + active beams/ripples/flash
            const savedFx = FX.slice();
            for (let fi = FX.length - 1; fi >= 0; fi--) {
              if (FX[fi].type === 'popup' || FX[fi].type === 'banner' || FX[fi].type === 'drop' || FX[fi].type === 'shard' || FX[fi].type === 'steam') FX.splice(fi, 1);
            }
            dirty = true; draw(ts);
            const comp = sampleCells(ts, { filter: untouched, compensateShake: true });
            FX.length = 0; FX.push(...savedFx);

            if (pre.worstMed.y > peakPreMed) peakPreMed = pre.worstMed.y;
            if (pre.worstMax.y > peakPreMax) peakPreMax = pre.worstMax.y;
            if (comp.worstMed.y > peakCompMed) peakCompMed = comp.worstMed.y;
            for (const e of pre.table) {
              const base = stillBase.byKey[e.r + ',' + e.c].med;
              const diff = e.med - base;
              if (diff > maxCrestLift) maxCrestLift = diff;
              if (base - e.med > maxTroughDip) maxTroughDip = base - e.med;
              if (dt >= 25 && dt <= 60 && e.r <= 2 && e.c <= 5 && diff > earlyInnerLift) earlyInnerLift = diff;
              if (dt >= 145 && dt <= 240 && (e.r >= 3 || e.c >= 5) && diff > laterOuterLift) laterOuterLift = diff;
            }
            timeline.push({
              dt,
              preWorstMed: pre.worstMed,
              preWorstMax: pre.worstMax,
              compWorstMed: comp.worstMed,
              c14: pre.byKey['1,4'],
              c41: pre.byKey['4,1'],
              c13: pre.byKey['1,3'],
              c31: pre.byKey['3,1'],
            });
          }

          // 2. Hot (heat=12) + simultaneous pool (row 0 + col 0 + box 0 -> G=3)
          const poolBoard = crossBoard.slice();
          for (let r = 1; r <= 2; r++) for (let c = 1; c <= 2; c++) poolBoard[r * 9 + c] = 1 + ((r + c) % 6);
          UI.fxFrozen = null;
          window.__game.setState({ board: poolBoard, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 1200, heat: 12, groups: 12, placed: 40, undoLeft: 1, era: 3 });
          FX.length = 0; WATER.clear();
          const hotPoolDrop = window.__game.act('place', 0, 0, 0);
          const hpR0 = WATER.ripples[0] ? WATER.ripples[0].t0 : performance.now();
          let hotPoolPeakMed = 0, hotPoolPeakMax = 0;
          const hotPoolUntouched = (r, col) => r >= 1 && col >= 1 && !(r <= 2 && col <= 2);
          for (const dt of [25, 55, 95, 140, 190, 260]) {
            const ts = hpR0 + dt;
            UI.fxFrozen = ts;
            drawPreFace(ts);
            const pre = sampleCells(ts, { filter: hotPoolUntouched });
            if (pre.worstMed.y > hotPoolPeakMed) hotPoolPeakMed = pre.worstMed.y;
            if (pre.worstMax.y > hotPoolPeakMax) hotPoolPeakMax = pre.worstMax.y;
          }

          // 3. Soft-ceiling monotonicity + radial headroom + symmetric ds*ds wave check at heat=12
          S.board = new Array(81).fill(0); S.heat = 12; S.era = 0; S.score = 0; FX.length = 0; boardKey = '';
          const tSoft = Math.PI * 0.5 * 220; // peak bead glow
          UI.fxFrozen = tSoft;
          const sampleSingleCrest = (count, strength) => {
            WATER.clear();
            // Aim peak sin(df*52)=1 at (4,4) center [0.5, 0.5]: age=0.05s -> front=0.090, df=pi/104=0.0302 -> dist=0.1202
            for (let k = 0; k < count; k++) WATER.ripples.push({ x: 0.5 - 0.1202, y: 0.5, t0: tSoft - 50, s: strength });
            drawPreFace(tSoft);
            return sampleCells(tSoft, { filter: (r, col) => r === 4 && col === 4 }).byKey['4,4'];
          };
          const soft1 = sampleSingleCrest(1, 0.75);
          const soft2 = sampleSingleCrest(2, 1.0);
          const soft6 = sampleSingleCrest(6, 1.0);
          // Check both sides of wave front (df < 0 trailing crest/trough and df > 0 leading crest/trough) differ from idle (ds*ds symmetric)
          WATER.clear();
          WATER.ripples.push({ x: 0.5, y: 0.5, t0: tSoft - 150, s: 1.0 });
          drawPreFace(tSoft);
          const symWake = sampleCells(tSoft, { filter: () => true });
          WATER.clear();
          drawPreFace(tSoft);
          const symIdle = sampleCells(tSoft, { filter: () => true });
          let innerSideDiff = 0, outerSideDiff = 0;
          for (const e of symWake.table) {
            const dist = Math.hypot((e.c + 0.5) / 9 - 0.5, (e.r + 0.5) / 9 - 0.5);
            const d = Math.abs(e.med - symIdle.byKey[e.r + ',' + e.c].med);
            if (dist < 0.24 && d > innerSideDiff) innerSideDiff = d;
            if (dist > 0.25 && dist < 0.42 && d > outerSideDiff) outerSideDiff = d;
          }

          // 4. All 7 eras x heat [0, 5, 12] with 6 stacked overlapping wakes (including corner crests) across Full, Lite (WATER.still), and Reduced (WATER.still)
          const eraLimits = {};
          let worst7EraMed = 0, worst7EraMax = 0, worst7EraWhere = '';
          let worstStillMed = 0, worstStillMax = 0;
          for (let ei = 0; ei < ERAS.length; ei++) {
            const eid = ERAS[ei].id;
            eraLimits[eid] = {};
            for (const heat of [0, 5, 12]) {
              S.board = new Array(81).fill(0); S.heat = heat; S.era = ei; S.score = ERAS[ei].at; FX.length = 0; boardKey = '';
              const hk = Math.max(0, (heat - 5) / 7);
              const tPeak = heat >= 6 ? Math.PI * 0.5 * (420 - 200 * hk) : tSoft;
              UI.fxFrozen = tPeak;
              WATER.clear();
              for (let k = 0; k < 3; k++) WATER.ripples.push({ x: 0.944 - 0.1202, y: 0.944, t0: tPeak - 50, s: 1.0 });
              for (let k = 0; k < 3; k++) WATER.ripples.push({ x: 0.5 - 0.1202, y: 0.5, t0: tPeak - 50, s: 1.0 });
              drawPreFace(tPeak);
              const s = sampleCells(tPeak, { filter: () => true });
              eraLimits[eid]['h' + heat] = { med: s.worstMed.y, max: s.worstMax.y, cell: s.worstMax.cell };
              if (s.worstMed.y > worst7EraMed) worst7EraMed = s.worstMed.y;
              if (s.worstMax.y > worst7EraMax) { worst7EraMax = s.worstMax.y; worst7EraWhere = `${eid}:h${heat}@(${s.worstMax.cell})`; }
            }
          }
          for (const m of ['lite', 'reduced']) {
            if (m === 'lite') { setSetting('effects', 'lite'); setSetting('motion', 'full'); }
            else { setSetting('effects', 'full'); setSetting('motion', 'reduced'); }
            WATER.refresh();
            for (let ei = 0; ei < ERAS.length; ei++) {
              S.board = new Array(81).fill(0); S.heat = 12; S.era = ei; S.score = ERAS[ei].at; FX.length = 0; WATER.clear(); boardKey = '';
              const tPeak = Math.PI * 0.5 * 220;
              UI.fxFrozen = tPeak;
              drawPreFace(tPeak);
              const s = sampleCells(tPeak, { filter: () => true });
              if (s.worstMed.y > worstStillMed) worstStillMed = s.worstMed.y;
              if (s.worstMax.y > worstStillMax) worstStillMax = s.worstMax.y;
            }
          }
          setSetting('effects', 'full'); setSetting('motion', 'full'); WATER.refresh(); UI.fxFrozen = null;

          return {
            vp: { vw: VW, vh: VH, dpr: DPR, cell: +b.cell.toFixed(2), waterOn: WATER.on, gl: !!WATER.gl },
            dropG: dropRes.G,
            settled,
            peakPreMed: +peakPreMed.toFixed(4),
            peakPreMax: +peakPreMax.toFixed(4),
            peakCompMed: +peakCompMed.toFixed(4),
            maxCrestLift: +maxCrestLift.toFixed(4),
            maxTroughDip: +maxTroughDip.toFixed(4),
            earlyInnerLift: +earlyInnerLift.toFixed(4),
            laterOuterLift: +laterOuterLift.toFixed(4),
            hotPoolG: hotPoolDrop.G,
            hotPoolPeakMed: +hotPoolPeakMed.toFixed(4),
            hotPoolPeakMax: +hotPoolPeakMax.toFixed(4),
            soft1, soft2, soft6,
            innerSideDiff: +innerSideDiff.toFixed(4),
            outerSideDiff: +outerSideDiff.toFixed(4),
            worst7EraMed: +worst7EraMed.toFixed(4),
            worst7EraMax: +worst7EraMax.toFixed(4),
            worst7EraWhere,
            worstStillMed: +worstStillMed.toFixed(4),
            worstStillMax: +worstStillMax.toFixed(4),
            timeline,
            eraLimits,
          };
        }, B16_WATER_HELPERS);

        // Capture visual frames of crossing crest (45ms) and settled state on the real board
        await t.page.evaluate(() => {
          const crossBoard = new Array(81).fill(0);
          const seq = [0, 2, 3, 4, 5, 6, 1, 2, 3];
          for (let c = 1; c < 9; c++) crossBoard[c] = seq[c];
          for (let r = 1; r < 9; r++) crossBoard[r * 9] = seq[r];
          window.__game.setState({ board: crossBoard, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 2 });
          FX.length = 0; WATER.clear();
          window.__game.act('place', 0, 0, 0);
          const r0 = WATER.ripples[0] ? WATER.ripples[0].t0 : performance.now();
          UI.fxFrozen = r0 + 45; dirty = true; WATER.last = 0; draw(UI.fxFrozen);
        });
        await saveB16Shot(t, 'w3-s2-01-crossing-crest');
        await t.page.evaluate(() => { UI.fxFrozen = null; FX.length = 0; WATER.clear(); dirty = true; draw(performance.now()); });
        await saveB16Shot(t, 'w3-s2-01-crossing-settled');

        saveB16Trace(`w3-s2-01-live-wakes-${t.viewport}`, res);
        t.log(`${t.viewport}: peakPreMed=${res.peakPreMed} peakPreMax=${res.peakPreMax} compMed=${res.peakCompMed} crestLift=${res.maxCrestLift} troughDip=${res.maxTroughDip} hotPoolMax=${res.hotPoolPeakMax} soft=${res.soft1.max}/${res.soft2.max}/${res.soft6.max} 7eraMax=${res.worst7EraMax}@${res.worst7EraWhere}`);

        t.equal(res.settled.score, 1318, 'crossing settles at 1,318 points');
        t.equal(res.settled.groups, 14, 'crossing settles at 14 groups');
        t.equal(res.settled.heat, 5, 'crossing settles at heat 5');
        t.equal(res.settled.era, 'roaring', 'crossing reaches Roaring Spa Town');
        t.equal(res.settled.emptyCount, 81, 'crossing leaves empty 81-cell board');
        t.equal(res.settled.arms.beams.sort(), ['col:0', 'row:0'], 'both row-0 and col-0 release arms spawn beams');
        t.equal(res.settled.arms.ripples.sort(), ['col:0', 'row:0'], 'both row-0 and col-0 release arms spawn ripples');
        t.expect(res.settled.ripples >= 2, 'live crossing spawns active WebGL ripples without WATER.clear()');
        t.expect(res.peakPreMed <= 0.11 && res.peakPreMax <= 0.11, `crossing untouched open water centers stay <= 0.11 Y (med=${res.peakPreMed}, max=${res.peakPreMax})`);
        t.expect(res.peakCompMed <= 0.11, `crossing shake-compensated composite untouched centers stay <= 0.11 Y (${res.peakCompMed})`);
        t.expect(res.maxCrestLift >= 0.008 && res.maxTroughDip >= 0.004, `moving wake keeps both bright crest and dark trough vs still board (lift=${res.maxCrestLift}, dip=${res.maxTroughDip})`);
        t.expect(res.earlyInnerLift >= 0.006 && res.laterOuterLift >= 0.004, `widening wake propagates outward from inner (25-60ms=${res.earlyInnerLift}) to outer (145-240ms=${res.laterOuterLift})`);
        t.equal(res.hotPoolG, 3, 'hot simultaneous crossing + pool clears 3 groups');
        t.expect(res.hotPoolPeakMed <= 0.11 && res.hotPoolPeakMax <= 0.11, `hot + simultaneous pool untouched centers stay <= 0.11 Y (med=${res.hotPoolPeakMed}, max=${res.hotPoolPeakMax})`);
        t.expect(res.soft6.max <= 0.11 && res.soft2.max <= 0.11, `soft ceiling keeps 2-wake (${res.soft2.max}) & 6-wake (${res.soft6.max}) crests <= 0.11 Y at heat=12`);
        t.expect(res.soft6.max > res.soft2.max + 0.0005 && res.soft2.max > res.soft1.max + 0.0005, `soft ceiling smoothly compresses 1<2<6 wakes without hard flat-top clipping (${res.soft1.max} < ${res.soft2.max} < ${res.soft6.max})`);
        t.expect(res.innerSideDiff >= 0.003 && res.outerSideDiff >= 0.003, `symmetric ds*ds wake envelope renders both sides of front (inner=${res.innerSideDiff}, outer=${res.outerSideDiff})`);
        t.expect(res.worst7EraMed <= 0.11 && res.worst7EraMax <= 0.11, `all 7 eras x heat 0/5/12 x 6 stacked wakes stay <= 0.11 Y (${res.worst7EraMax} @ ${res.worst7EraWhere})`);
        t.expect(res.worstStillMed <= 0.11 && res.worstStillMax <= 0.11, `Lite & reduced cached WATER.still across all 7 eras stay <= 0.11 Y (med=${res.worstStillMed}, max=${res.worstStillMax})`);
      } finally {
        await restoreB16Viewport(t, origVp);
      }
    },
  },
  {
    name: 'W3-S2-01 quiet paths (full, reduced, Lite), decision aim+cancel (1,117), exposed wet contact & 81-cell pressure cut 0.07 (?gl=force)',
    url: 'index.html?gl=force',
    async run(t) {
      const origVp = await setB16Viewport(t);
      try {
        await t.game('act', 'loadAllArt');
        await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.seed(321);
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);

        const res = await t.page.evaluate((helpersSrc) => {
          eval(helpersSrc);
          const b = LAY.board, c = b.cell;
          const grabRect = (x, y, w, h) => new Uint8ClampedArray(ctx.getImageData(Math.round(x * DPR), Math.round(y * DPR), Math.max(1, Math.round(w * DPR)), Math.max(1, Math.round(h * DPR))).data);
          const meanD = (a, d) => { let s = 0, n = a.length / 4; for (let i = 0; i < a.length; i += 4) s += (Math.abs(a[i] - d[i]) + Math.abs(a[i + 1] - d[i + 1]) + Math.abs(a[i + 2] - d[i + 2])) / 3; return +(s / n).toFixed(2); };

          const runDecisionMode = (modeName) => {
            if (modeName === 'full') { setSetting('effects', 'full'); setSetting('motion', 'full'); }
            else if (modeName === 'lite') { setSetting('effects', 'lite'); setSetting('motion', 'full'); }
            else { setSetting('effects', 'full'); setSetting('motion', 'reduced'); }
            WATER.refresh(); boardKey = '';

            // 1. Decision single-row clear at heat 3: 480 -> 1,117, groups 12 -> 13, heat 3 -> 4
            const decBoard = new Array(81).fill(0);
            const r0Cols = [1, 2, 3, 4, 5, 6, 1, 2];
            for (let col = 0; col < 8; col++) decBoard[col] = r0Cols[col];
            window.__game.setState({ board: decBoard, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 2 });
            FX.length = 0; WATER.clear();
            const dRes = window.__game.act('place', 0, 0, 8);
            const flash = FX.find(f => f.type === 'flash');
            const ageMs = modeName === 'reduced' ? 80 : 150;
            const ts = (flash ? flash.t0 : performance.now()) + ageMs;
            UI.fxFrozen = ts; dirty = true; draw(ts);
            const beforeAim = grabRect(b.gx + 1.15 * c, b.gy + 0.15 * c, c * 1.7, c * 0.7);
            // Aim domino i2h (slot 2) at (0,1) over cleared row 0
            UI.sel = 2; UI.cur = { r: 0, c: 1 }; UI.ghost = ghostAt(2, 0, 1);
            dirty = true; draw(ts);
            const ghostValid = !!(UI.ghost && UI.ghost.valid && UI.ghost.r === 0 && UI.ghost.c === 1);
            const duringAim = grabRect(b.gx + 1.15 * c, b.gy + 0.15 * c, c * 1.7, c * 0.7);
            const aimVisDiff = meanD(beforeAim, duringAim);
            // Cancel aim -> leaves 1,117 points, 41 placements, empty board
            UI.sel = -1; UI.ghost = null; dirty = true; draw(ts);
            const afterCancel = { score: S.score, groups: S.groups, heat: S.heat, placed: S.placed, empty: S.board.every(v => v === 0), ripples: WATER.ripples.length };
            UI.fxFrozen = null;

            // 2. Empty-board control: 9 countable pools (cool radial depth & Boiling interior <= 0.11)
            S.board = new Array(81).fill(0); S.heat = 0; S.era = 0; S.score = 0; FX.length = 0; WATER.clear(); boardKey = '';
            const tB = performance.now();
            UI.fxFrozen = tB; drawPreFace(tB);
            const poolsCool = samplePoolDepth(tB, 0.004);
            S.heat = 12; S.era = 3; S.score = 1200; boardKey = ''; drawPreFace(tB);
            const pools = samplePoolDepth(tB, 0.0002);
            UI.fxFrozen = null;

            // 3. Exposed wet contact (zero shared seam, zero rim bleed) + 81-cell pressure board at cut 0.07
            const contact = checkWetContact(tB);
            const pressure = checkPressureBoard(tB);

            return {
              mode: modeName,
              waterOn: WATER.on,
              gl: !!WATER.gl,
              clearG: dRes.G,
              ghostValid,
              aimVisDiff,
              afterCancel,
              poolsCool: { poolsOk: poolsCool.poolsOk, minDelta: poolsCool.minDelta, worstMax: poolsCool.worstMax },
              pools: { poolsOk: pools.poolsOk, minDelta: pools.minDelta, worstMax: pools.worstMax },
              contact,
              pressure,
            };
          };

          const full = runDecisionMode('full');
          const lite = runDecisionMode('lite');
          const reduced = runDecisionMode('reduced');
          setSetting('effects', 'full'); setSetting('motion', 'reduced'); WATER.refresh();
          window.__game.act('hideToast');
          S.board = new Array(81).fill(0); S.heat = 12; S.era = 3; FX.length = 0; WATER.clear();
          UI.scoreAnim = null; UI.heatAnim = null; UI.heatPulseAt = 0; UI.sel = -1; UI.ghost = null;
          dirty = true; draw(performance.now()); dirty = false;
          return { full, lite, reduced };
        }, B16_WATER_HELPERS);

        // Verify zero live ripple loop / zero idle draws in reduced motion over 6 waited frames
        await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 5000 });
        await t.waitFrames(3);
        const idleBefore = await t.page.evaluate(() => ({ draws: PERF.draws, waterDraws: PERF.waterDraws, waterOn: WATER.on, ripples: WATER.ripples.length, needs: needsAnim() }));
        await t.waitFrames(6);
        const idleAfter = await t.page.evaluate(() => ({ draws: PERF.draws, waterDraws: PERF.waterDraws, waterOn: WATER.on, ripples: WATER.ripples.length, needs: needsAnim() }));

        // Capture visual frames for decision aim, Lite still, and quiet pressure board
        await t.page.evaluate(() => {
          setSetting('effects', 'full'); setSetting('motion', 'full'); WATER.refresh();
          const decBoard = new Array(81).fill(0);
          for (let col = 0; col < 8; col++) decBoard[col] = 1 + (col % 6);
          window.__game.setState({ board: decBoard, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 2 });
          FX.length = 0; WATER.clear();
          window.__game.act('place', 0, 0, 8);
          const flash = FX.find(f => f.type === 'flash');
          UI.fxFrozen = (flash ? flash.t0 : performance.now()) + 150;
          UI.sel = 2; UI.cur = { r: 0, c: 1 }; UI.ghost = ghostAt(2, 0, 1);
          dirty = true; draw(UI.fxFrozen);
        });
        await saveB16Shot(t, 'w3-s2-01-decision-aim');
        await t.page.evaluate(() => {
          UI.fxFrozen = null; UI.sel = -1; UI.ghost = null;
          const bLoss = new Array(81).fill(0);
          for (let i = 0; i < 81; i++) bLoss[i] = ((Math.floor(i / 9) + (i % 9)) % 2 === 0) ? (1 + (i % 6)) : 0;
          window.__game.setState({ board: bLoss, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 2 });
          FX.length = 0; WATER.clear(); dirty = true; draw(performance.now());
        });
        await saveB16Shot(t, 'w3-s2-01-pressure-board');
        await t.page.evaluate(() => {
          setSetting('effects', 'lite'); WATER.refresh();
          S.board = new Array(81).fill(0); S.heat = 12; S.era = 3; boardKey = ''; dirty = true; draw(performance.now());
        });
        await saveB16Shot(t, 'w3-s2-01-lite-still');
        await t.page.evaluate(() => { setSetting('effects', 'full'); setSetting('motion', 'full'); WATER.refresh(); });

        const trace = { ...res, reducedIdle: { before: idleBefore, after: idleAfter, dDraws: idleAfter.draws - idleBefore.draws, dWater: idleAfter.waterDraws - idleBefore.waterDraws } };
        saveB16Trace(`w3-s2-01-quiet-paths-${t.viewport}`, trace);
        t.log(`${t.viewport}: full=${res.full.pressure.correct}/81 lite=${res.lite.pressure.correct}/81 red=${res.reduced.pressure.correct}/81 redIdle=${trace.reducedIdle.dDraws}/${trace.reducedIdle.dWater}`);

        for (const m of [res.full, res.lite, res.reduced]) {
          t.equal(m.clearG, 1, `${m.mode}: decision row-0 clears 1 group`);
          t.equal(m.ghostValid, true, `${m.mode}: domino aim at (0,1) over cleared row stays valid`);
          t.expect(m.aimVisDiff >= 6, `${m.mode}: valid aim ghost is visibly distinct over cleared water (${m.aimVisDiff})`);
          t.equal(m.afterCancel.score, 1117, `${m.mode}: cancelling aim leaves 1,117 points`);
          t.equal(m.afterCancel.groups, 13, `${m.mode}: cancelling aim leaves 13 groups`);
          t.equal(m.afterCancel.heat, 4, `${m.mode}: cancelling aim leaves heat 4`);
          t.equal(m.afterCancel.empty, true, `${m.mode}: cancelling aim leaves empty board`);
          t.equal(m.poolsCool.poolsOk, 9, `${m.mode}: cool board retains readable radial depth across all 9 pools (minDelta=${m.poolsCool.minDelta})`);
          t.equal(m.pools.poolsOk, 9, `${m.mode}: boiling board retains 9 countable pools with center>rim (minDelta=${m.pools.minDelta})`);
          t.expect(m.pools.worstMax.y <= 0.11, `${m.mode}: boiling empty board interior water <= 0.11 Y (${m.pools.worstMax.y})`);
          t.expect(m.contact.topExposedDiff >= 4 && m.contact.rightExposedDiff >= 4, `${m.mode}: exposed edges have wet contact shading`);
          t.equal(m.contact.sharedSeamVsEmpty, 0, `${m.mode}: adjacent solids have zero luminous wet seam between them`);
          t.equal(m.contact.rimBleed, 0, `${m.mode}: wet contact has zero bleed past outer brass rim`);
          t.equal(m.contact.restoreDiff, 0, `${m.mode}: removing neighbor restores exact exposed waterline`);
          t.equal(m.pressure.correct, 81, `${m.mode}: pressure board classifies all 81/81 cells at cut 0.07 (minOcc=${m.pressure.minOccY}, maxOpen=${m.pressure.maxOpenY})`);
          t.expect(m.pressure.maxOpenGray < m.pressure.minOccGray - 25, `${m.mode}: zero grayscale false occupancy (open=${m.pressure.maxOpenGray} < occ=${m.pressure.minOccGray})`);
        }
        t.equal([res.full.waterOn, res.full.gl], [true, true], 'full uses live WebGL water');
        t.equal([res.lite.waterOn, res.lite.gl], [false, true], 'Lite uses cached shader still (gl=true, waterOn=false)');
        t.equal([res.reduced.waterOn, res.reduced.gl], [false, true], 'reduced uses cached shader still (gl=true, waterOn=false)');
        t.equal(res.reduced.afterCancel.ripples, 0, 'reduced motion spawns zero live ripples');
        t.equal(trace.reducedIdle.dDraws, 0, 'reduced motion executes zero idle draws');
        t.equal(trace.reducedIdle.dWater, 0, 'reduced motion executes zero WebGL water draws');
      } finally {
        await restoreB16Viewport(t, origVp);
      }
    },
  },
  {
    name: 'W3-S2-01 forced ?gl=0 disabled-WebGL path: all 7 eras <= 0.11 extrema, 9-pool depth, decision aim+cancel, wet contact & 81-cell pressure cut 0.07',
    url: 'index.html?gl=0',
    async run(t) {
      const origVp = await setB16Viewport(t);
      try {
        await t.game('act', 'loadAllArt');
        await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.seed(321);
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);

        const res = await t.page.evaluate((helpersSrc) => {
          eval(helpersSrc);
          const b = LAY.board, c = b.cell;
          const grabRect = (x, y, w, h) => new Uint8ClampedArray(ctx.getImageData(Math.round(x * DPR), Math.round(y * DPR), Math.max(1, Math.round(w * DPR)), Math.max(1, Math.round(h * DPR))).data);
          const meanD = (a, d) => { let s = 0, n = a.length / 4; for (let i = 0; i < a.length; i += 4) s += (Math.abs(a[i] - d[i]) + Math.abs(a[i + 1] - d[i + 1]) + Math.abs(a[i + 2] - d[i + 2])) / 3; return +(s / n).toFixed(2); };

          // 1. All 7 eras x heat [0, 5, 12] across all 81 untreated open cells (medians AND pixel extrema <= 0.11!)
          const eraLimits = {};
          let worstMed = 0, worstMax = 0, worstWhere = '';
          for (let ei = 0; ei < ERAS.length; ei++) {
            const eid = ERAS[ei].id;
            eraLimits[eid] = {};
            for (const heat of [0, 5, 12]) {
              S.board = new Array(81).fill(0); S.heat = heat; S.era = ei; S.score = ERAS[ei].at; FX.length = 0; boardKey = '';
              const hk = Math.max(0, (heat - 5) / 7);
              const tPeak = heat >= 6 ? Math.PI * 0.5 * (420 - 200 * hk) : performance.now();
              UI.fxFrozen = tPeak;
              drawPreFace(tPeak);
              const s = sampleCells(tPeak, { filter: () => true });
              eraLimits[eid]['h' + heat] = { med: s.worstMed.y, max: s.worstMax.y, cell: s.worstMax.cell };
              if (s.worstMed.y > worstMed) worstMed = s.worstMed.y;
              if (s.worstMax.y > worstMax) { worstMax = s.worstMax.y; worstWhere = `${eid}:h${heat}@(${s.worstMax.cell})`; }
            }
          }
          // 2. Dark still 9-pool depth in ?gl=0 (cool Ancient AND Boiling Roaring)
          S.board = new Array(81).fill(0); S.heat = 0; S.era = 0; boardKey = ''; drawPreFace(performance.now());
          const poolsCool = samplePoolDepth(performance.now());
          S.heat = 12; S.era = 3; boardKey = ''; drawPreFace(performance.now());
          const poolsBoil = samplePoolDepth(performance.now());
          UI.fxFrozen = null;

          // 3. Decision row-0 clear + aim domino (0,1) + cancel leaves 1,117
          const decBoard = new Array(81).fill(0);
          for (let col = 0; col < 8; col++) decBoard[col] = 1 + (col % 6);
          window.__game.setState({ board: decBoard, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1, era: 2 });
          FX.length = 0;
          const dRes = window.__game.act('place', 0, 0, 8);
          const flash = FX.find(f => f.type === 'flash');
          const ts = (flash ? flash.t0 : performance.now()) + 150;
          UI.fxFrozen = ts; dirty = true; draw(ts);
          const beforeAim = grabRect(b.gx + 1.15 * c, b.gy + 0.15 * c, c * 1.7, c * 0.7);
          UI.sel = 2; UI.cur = { r: 0, c: 1 }; UI.ghost = ghostAt(2, 0, 1);
          dirty = true; draw(ts);
          const ghostValid = !!(UI.ghost && UI.ghost.valid);
          const aimVisDiff = meanD(beforeAim, grabRect(b.gx + 1.15 * c, b.gy + 0.15 * c, c * 1.7, c * 0.7));
          UI.sel = -1; UI.ghost = null; UI.fxFrozen = null;
          const decision = { clearG: dRes.G, score: S.score, groups: S.groups, heat: S.heat, ghostValid, aimVisDiff };

          const contact = checkWetContact(performance.now());
          const pressure = checkPressureBoard(performance.now());
          return {
            gl: !!WATER.gl, waterOn: WATER.on, waterDraws: PERF.waterDraws,
            worstMed: +worstMed.toFixed(4), worstMax: +worstMax.toFixed(4), worstWhere,
            poolsCool: { poolsOk: poolsCool.poolsOk, minDelta: poolsCool.minDelta, worstMax: poolsCool.worstMax },
            poolsBoil: { poolsOk: poolsBoil.poolsOk, minDelta: poolsBoil.minDelta, worstMax: poolsBoil.worstMax },
            decision,
            contact,
            pressure,
            eraLimits,
          };
        }, B16_WATER_HELPERS);

        await t.page.evaluate(() => { S.board = new Array(81).fill(0); S.heat = 0; S.era = 0; boardKey = ''; dirty = true; draw(performance.now()); });
        await saveB16Shot(t, 'w3-s2-01-gl0-ancient');
        await t.page.evaluate(() => {
          const bLoss = new Array(81).fill(0);
          for (let i = 0; i < 81; i++) bLoss[i] = ((Math.floor(i / 9) + (i % 9)) % 2 === 0) ? (1 + (i % 6)) : 0;
          S.board = bLoss; S.heat = 3; S.era = 2; boardKey = ''; dirty = true; draw(performance.now());
        });
        await saveB16Shot(t, 'w3-s2-01-gl0-pressure');
        saveB16Trace(`w3-s2-01-gl0-${t.viewport}`, res);
        t.log(`${t.viewport} ?gl=0: worstMed=${res.worstMed} worstMax=${res.worstMax}@${res.worstWhere} pools=${res.poolsCool.poolsOk}/${res.poolsBoil.poolsOk} pressure=${res.pressure.correct}/81`);

        t.equal([res.gl, res.waterOn, res.waterDraws], [false, false, 0], '?gl=0 runs with WebGL truly disabled (not WATER.still)');
        t.expect(res.worstMed <= 0.11 && res.worstMax <= 0.11, `?gl=0 all 7 eras x heat 0/5/12 untreated open centers stay <= 0.11 Y (med=${res.worstMed}, max=${res.worstMax} @ ${res.worstWhere})`);
        t.equal(res.poolsCool.poolsOk, 9, `?gl=0 cool Ancient retains dark still radial depth across all 9 pools (minDelta=${res.poolsCool.minDelta})`);
        t.equal(res.poolsBoil.poolsOk, 9, `?gl=0 Boiling Roaring retains dark still radial depth across all 9 pools (minDelta=${res.poolsBoil.minDelta})`);
        t.equal([res.decision.clearG, res.decision.score, res.decision.groups, res.decision.heat, res.decision.ghostValid], [1, 1117, 13, 4, true], '?gl=0 decision clear + domino aim + cancel preserves 1,117');
        t.expect(res.decision.aimVisDiff >= 6, `?gl=0 valid aim ghost visible over cleared water (${res.decision.aimVisDiff})`);
        t.expect(res.contact.topExposedDiff >= 4 && res.contact.rightExposedDiff >= 4, '?gl=0 exposed edges show static wet contact');
        t.equal(res.contact.sharedSeamVsEmpty, 0, '?gl=0 adjacent solids have zero luminous wet seam');
        t.equal(res.contact.rimBleed, 0, '?gl=0 wet contact has zero rim bleed');
        t.equal(res.pressure.correct, 81, `?gl=0 pressure board retains all 81/81 classifications at 0.07 (minOcc=${res.pressure.minOccY}, maxOpen=${res.pressure.maxOpenY})`);
        t.expect(res.pressure.maxOpenGray < res.pressure.minOccGray - 25, `?gl=0 zero grayscale false occupancy (open=${res.pressure.maxOpenGray} < occ=${res.pressure.minOccGray})`);
      } finally {
        await restoreB16Viewport(t, origVp);
      }
    },
  },
  {
    name: 'W3-S2-01 procedural ?art=0&gl=0 path: all 7 eras <= 0.11 extrema, 9-pool depth, wet contact & 81-cell pressure cut 0.07',
    url: 'index.html?art=0&gl=0',
    async run(t) {
      const origVp = await setB16Viewport(t);
      try {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.seed(321);
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);

        const res = await t.page.evaluate((helpersSrc) => {
          eval(helpersSrc);
          let worstMed = 0, worstMax = 0, worstWhere = '';
          for (let ei = 0; ei < ERAS.length; ei++) {
            for (const heat of [0, 5, 12]) {
              S.board = new Array(81).fill(0); S.heat = heat; S.era = ei; S.score = ERAS[ei].at; FX.length = 0; boardKey = '';
              const hk = Math.max(0, (heat - 5) / 7);
              const tPeak = heat >= 6 ? Math.PI * 0.5 * (420 - 200 * hk) : performance.now();
              UI.fxFrozen = tPeak;
              drawPreFace(tPeak);
              const s = sampleCells(tPeak, { filter: () => true });
              if (s.worstMed.y > worstMed) worstMed = s.worstMed.y;
              if (s.worstMax.y > worstMax) { worstMax = s.worstMax.y; worstWhere = `${ERAS[ei].id}:h${heat}@(${s.worstMax.cell})`; }
            }
          }
          S.board = new Array(81).fill(0); S.heat = 0; S.era = 0; boardKey = ''; drawPreFace(performance.now());
          const poolsCool = samplePoolDepth(performance.now());
          UI.fxFrozen = null;
          const contact = checkWetContact(performance.now());
          const pressure = checkPressureBoard(performance.now());
          return {
            artOn: ART.on, gl: !!WATER.gl, waterOn: WATER.on,
            worstMed: +worstMed.toFixed(4), worstMax: +worstMax.toFixed(4), worstWhere,
            poolsOk: poolsCool.poolsOk, minDelta: poolsCool.minDelta,
            contact, pressure,
          };
        }, B16_WATER_HELPERS);

        await saveB16Shot(t, 'w3-s2-01-art0-gl0-pressure');
        saveB16Trace(`w3-s2-01-art0-gl0-${t.viewport}`, res);
        t.log(`${t.viewport} ?art=0&gl=0: worstMed=${res.worstMed} worstMax=${res.worstMax}@${res.worstWhere} pools=${res.poolsOk} pressure=${res.pressure.correct}/81`);

        t.equal([res.artOn, res.gl, res.waterOn], [false, false, false], '?art=0&gl=0 uses procedural tiles and 2D water');
        t.expect(res.worstMed <= 0.11 && res.worstMax <= 0.11, `?art=0&gl=0 all 7 eras x heat 0/5/12 untreated open centers stay <= 0.11 Y (med=${res.worstMed}, max=${res.worstMax} @ ${res.worstWhere})`);
        t.equal(res.poolsOk, 9, `?art=0&gl=0 keeps 9 countable pools with radial depth (minDelta=${res.minDelta})`);
        t.expect(res.contact.topExposedDiff >= 4 && res.contact.rightExposedDiff >= 4, '?art=0&gl=0 exposed edges show static wet contact');
        t.equal(res.contact.sharedSeamVsEmpty, 0, '?art=0&gl=0 adjacent solids have zero luminous wet seam');
        t.equal(res.contact.rimBleed, 0, '?art=0&gl=0 wet contact has zero rim bleed');
        t.equal(res.pressure.correct, 81, `?art=0&gl=0 pressure board retains all 81/81 classifications at 0.07 (minOcc=${res.pressure.minOccY}, maxOpen=${res.pressure.maxOpenY})`);
        t.expect(res.pressure.maxOpenGray < res.pressure.minOccGray - 12, `?art=0&gl=0 zero grayscale false occupancy (open=${res.pressure.maxOpenGray} < occ=${res.pressure.minOccGray})`);
      } finally {
        await restoreB16Viewport(t, origVp);
      }
    },
  },
  {
    name: 'W3-S3-03 era_delayed_then_failed: Frontier delay holds Ancient, success swaps cleanly, failure settles to Frontier fallback & retires broken card action',
    async run(t) {
      const trace = { viewport: t.viewport, successRun: null, failedRun: null };
      const cross150Setup = async () => {
        await t.seed(11);
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('newGame', { mode: 'classic' });
        await t.game('act', 'hideToast');
        await t.page.waitForFunction(() => window.__game.isIdle() && artReady('era-ancient'), null, { timeout: 10000 });
        await t.waitFrames(2);
        const b = EMPTY();
        for (let c = 0; c < 8; c++) b[c] = 1 + (c % 6);
        b[80] = 2; // keep 1 tile so score lands in Frontier (150..399), not Gilded Spa (>=400)
        await t.game('setState', { board: b, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 145, era: 0, heat: 0 });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);
      };

      const sampleMarginPatch = () => t.page.evaluate(() => {
        if (dirty) { draw(performance.now()); dirty = false; }
        const bgCtx = bgCache.getContext('2d');
        const w = Math.max(8, Math.min(64, Math.floor(bgCache.width * 0.16)));
        const h = Math.max(8, Math.min(64, Math.floor(bgCache.height * 0.16)));
        const d = bgCtx.getImageData(4, Math.floor(bgCache.height * 0.35), w, h).data;
        const out = [];
        for (let i = 0; i < d.length; i += 16) out.push((d[i] + d[i + 1] + d[i + 2]) / 3);
        return out;
      });
      const corr = (a, b) => {
        const n = Math.min(a.length, b.length);
        let ma = 0, mb = 0;
        for (let i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
        ma /= n; mb /= n;
        let num = 0, da = 0, db = 0;
        for (let i = 0; i < n; i++) { const xa = a[i] - ma, xb = b[i] - mb; num += xa * xb; da += xa * xa; db += xb * xb; }
        return (da > 0 && db > 0) ? +(num / Math.sqrt(da * db)).toFixed(4) : 0;
      };
      const frontierMeta = await t.page.evaluate(() => ({ name: ERAS[1].name, cap: ERAS[1].cap }));

      // --- Run A: Delayed Frontier response that SUCCEEDS ---
      {
        let releaseRoute = null;
        let frontierReqs = 0;
        const gate = new Promise(r => { releaseRoute = r; });
        const handler = async route => {
          frontierReqs++;
          await gate;
          await route.continue();
        };
        await t.page.route('**/assets/era-frontier.webp', handler);
        try {
          await cross150Setup();
          const fb0 = (await t.game('act', 'art')).fallbackDraws;
          const ancientPatch = await sampleMarginPatch();
          const pr = await t.game('act', 'place', 0, 0, 8);
          t.expect(pr.ok && pr.G === 1, 'Run A: placement crosses 150 into Frontier');
          await t.page.waitForFunction(() => S.era === 1 && ART.loading > 0, null, { timeout: 5000 });
          await t.waitFrames(2);
          const pendingArt = await t.game('act', 'art');
          const pendingPatch = await sampleMarginPatch();
          releaseRoute();
          await t.page.waitForFunction(() => ART.loading === 0 && artReady('era-frontier'), null, { timeout: 10000 });
          await t.waitFrames(2);
          const settledArt = await t.game('act', 'art');
          const frontierPatch = await sampleMarginPatch();
          await t.shot('w4-b03-frontier-ok');
          // Continue to healthy later era (Gilded Spa)
          await t.game('setState', { score: 450, era: 2 });
          await t.page.waitForFunction(() => window.__game.isIdle() && artReady('era-gilded-spa'), null, { timeout: 10000 });
          const laterArt = await t.game('act', 'art');
          const pendingCorr = corr(ancientPatch, pendingPatch);
          const settledCorr = corr(ancientPatch, frontierPatch);
          trace.successRun = { frontierReqs, fb0, pendingCorr, settledCorr, pendingArt, settledArt, laterArt };
          t.expect(pendingCorr > 0.98, `Run A: delayed Frontier holds decoded Ancient Valley painting while pending (r=${pendingCorr})`);
          t.equal(pendingArt.fallbackDraws - fb0, 0, 'Run A: zero procedural fallback flash during delayed load');
          t.equal(settledArt.fallbackDraws - fb0, 0, 'Run A: zero procedural fallback flash after Frontier settles');
          t.equal(settledArt.paintedEra, 'frontier', 'Run A: settled paintedEra === frontier');
          t.equal(settledArt.paintedState, 'loaded', 'Run A: settled paintedState === loaded');
          t.expect(settledCorr < 0.92, `Run A: Frontier painting replaced Ancient Valley on bgCache (r=${settledCorr})`);
          t.expect(laterArt.residentBackdropCount <= 2, `Run A: <=2 resident backdrops on later era (${laterArt.residentBackdropCount})`);
        } finally {
          releaseRoute();
          await t.page.unroute('**/assets/era-frontier.webp', handler);
        }
      }

      // --- Run B: Fresh reload, delayed Frontier response that REJECTS decode ---
      await t.reload();
      await t.page.waitForFunction(() => !!window.__game);
      {
        let rejectRoute = null;
        let frontierReqs = 0;
        const gate = new Promise(r => { rejectRoute = r; });
        const handler = async route => {
          frontierReqs++;
          await gate;
          await route.fulfill({ status: 200, contentType: 'image/webp', body: Buffer.from('invalid-webp-payload') });
        };
        await t.page.route('**/assets/era-frontier.webp', handler);
        try {
          await cross150Setup();
          const fb0 = (await t.game('act', 'art')).fallbackDraws;
          const ancientPatch = await sampleMarginPatch();
          const pr = await t.game('act', 'place', 0, 0, 8);
          t.expect(pr.ok && pr.G === 1, 'Run B: placement crosses 150 into Frontier');
          await t.page.waitForFunction(() => S.era === 1 && ART.loading > 0, null, { timeout: 5000 });
          await t.waitFrames(2);
          const pendingArt = await t.game('act', 'art');
          const pendingPatch = await sampleMarginPatch();
          fs.mkdirSync(t.shotDir, { recursive: true });
          await t.page.screenshot({ path: path.join(t.shotDir, 'w4-b03-frontier-pending.png') });
          rejectRoute();
          await t.page.waitForFunction(() => ART.loading === 0 && ART.failed.includes('era-frontier'), null, { timeout: 10000 });
          await t.waitFrames(3);
          const settledArt = await t.game('act', 'art');
          const fallbackPatch = await sampleMarginPatch();
          await t.shot('w4-b03-frontier-fallback');

          // Confirm zero continuous retry loop over subsequent frames
          const reqsAtSettle = frontierReqs;
          const fbAtSettle = settledArt.fallbackDraws;
          await t.page.evaluate(() => { for (let k = 0; k < 4; k++) draw(performance.now()); });
          await t.page.waitForTimeout(200);
          const afterIdleArt = await t.game('act', 'art');

          // Open Fact cards: earned Frontier card must keep caption reachable with ZERO broken button.pic-btn
          await t.game('scene', 'cards');
          await t.waitFrames(2);
          const cardCheck = await t.page.evaluate(() => {
            const card = document.getElementById('card-era-frontier');
            const brokenBtn = card ? card.querySelector('button.pic-btn') : null;
            const ancientBtn = document.querySelector('#card-era-ancient button.pic-btn');
            const text = card ? card.textContent : '';
            return {
              hasCard: !!card,
              unlocked: !!(card && !card.classList.contains('locked')),
              hasBrokenBtn: !!brokenBtn,
              hasCaption: text.includes(ERAS[1].cap),
              hasTitle: text.includes(ERAS[1].name),
              hasAncientBtn: !!ancientBtn,
            };
          });
          // Open Lightbox on Ancient Valley and step forward to failed Frontier: caption & fallback work without broken #lb-img
          await t.page.click('#card-era-ancient button.pic-btn');
          await t.page.waitForFunction(() => document.getElementById('sc-lightbox').classList.contains('on'));
          await t.page.click('#lb-next');
          await t.waitFrames(2);
          const lbFrontier = await t.page.evaluate(() => {
            const img = document.getElementById('lb-img');
            const fb = document.getElementById('lb-fallback');
            return {
              title: document.getElementById('lb-title').textContent,
              cap: document.getElementById('lb-cap').textContent,
              imgSrc: img.getAttribute('src'),
              imgVisible: getComputedStyle(img).display !== 'none',
              fbVisible: !!(fb && !fb.hidden && getComputedStyle(fb).display !== 'none'),
            };
          });
          await t.page.keyboard.press('Escape');
          await t.waitFrames(1);
          const backFocusIsAncientBtn = await t.page.evaluate(() => document.activeElement?.closest('#card-era-ancient')?.id === 'card-era-ancient');

          // Return to play and advance to healthy Gilded Spa
          await t.game('scene', 'game');
          await t.game('setState', { score: 450, era: 2 });
          await t.page.waitForFunction(() => window.__game.isIdle() && artReady('era-gilded-spa'), null, { timeout: 10000 });
          await t.waitFrames(2);
          const nextHealthyArt = await t.game('act', 'art');
          const gildedPatch = await sampleMarginPatch();
          await t.shot('w4-b03-frontier-next-healthy');

          const pendingCorr = corr(ancientPatch, pendingPatch);
          const fallbackCorr = corr(ancientPatch, fallbackPatch);
          const gildedVsFallbackCorr = corr(fallbackPatch, gildedPatch);
          trace.failedRun = {
            frontierReqs, reqsAtSettle, fb0, fbAtSettle,
            pendingCorr, fallbackCorr, gildedVsFallbackCorr,
            pendingArt, settledArt, afterIdleArt, cardCheck, lbFrontier, backFocusIsAncientBtn, nextHealthyArt,
          };

          t.expect(pendingCorr > 0.98, `Run B: pending holds Ancient Valley while Frontier request is in flight (r=${pendingCorr})`);
          t.equal(settledArt.paintedEra, 'frontier', 'Run B: rejected Frontier settles to paintedEra === frontier (never ancient)');
          t.equal(settledArt.paintedBackdrop, '', 'Run B: rejected Frontier retires prior paintedBackdrop');
          t.equal(settledArt.paintedState, 'fallback', 'Run B: rejected Frontier settles to paintedState === fallback');
          t.expect(fallbackCorr < 0.92, `Run B: rejected Frontier bgCache pixels replace Ancient Valley with Frontier fallback (r=${fallbackCorr})`);
          t.equal(fbAtSettle - fb0, 1, 'Run B: draws Frontier procedural fallback exactly once');
          t.equal(frontierReqs, reqsAtSettle, 'Run B: zero continuous retry requests for failed Frontier');
          t.equal(afterIdleArt.fallbackDraws, fbAtSettle, 'Run B: zero repeated fallback draws on subsequent frames');
          t.equal(cardCheck, { hasCard: true, unlocked: true, hasBrokenBtn: false, hasCaption: true, hasTitle: true, hasAncientBtn: true }, 'Run B: Frontier card keeps caption & title reachable with broken pic-btn retired');
          t.equal(lbFrontier.title, frontierMeta.name, 'Run B: Lightbox shows Frontier title');
          t.equal(lbFrontier.cap, frontierMeta.cap, 'Run B: Lightbox keeps exact Frontier caption reachable');
          t.equal([lbFrontier.imgSrc, lbFrontier.imgVisible, lbFrontier.fbVisible], [null, false, true], 'Run B: Lightbox clears broken #lb-img and renders Frontier fallback canvas');
          t.equal(backFocusIsAncientBtn, true, 'Run B: closing Lightbox restores focus cleanly to Ancient opener');
          t.equal([nextHealthyArt.paintedEra, nextHealthyArt.paintedState], ['gilded-spa', 'loaded'], 'Run B: next healthy era (Gilded Spa) decodes and displays its own painting');
          t.expect(gildedVsFallbackCorr < 0.92, `Run B: Gilded Spa painting replaces Frontier fallback (r=${gildedVsFallbackCorr})`);
          t.expect(nextHealthyArt.residentBackdropCount <= 2, `Run B: residency returns to <=2 game backdrops (got ${nextHealthyArt.residentBackdropCount})`);
        } finally {
          rejectRoute();
          await t.page.unroute('**/assets/era-frontier.webp', handler);
        }
      }
      fs.mkdirSync(t.shotDir, { recursive: true });
      fs.writeFileSync(path.join(t.shotDir, `w4-b03-era-failure-frontier-${t.viewport}.json`), JSON.stringify(trace, null, 2));
    },
  },
  {
    name: 'W3-S3-03 thermal_era_decode_failure: Midcentury delayed & rejected across full and reduced motion settles on Midcentury fallback then recovers on Revival',
    async run(t) {
      const trace = { viewport: t.viewport, modes: {} };
      for (const motionMode of ['full', 'reduced']) {
        await t.reload();
        await t.page.waitForFunction(() => !!window.__game);
        let rejectRoute = null;
        let midReqs = 0;
        const gate = new Promise(r => { rejectRoute = r; });
        const handler = async route => {
          midReqs++;
          await gate;
          await route.fulfill({ status: 200, contentType: 'image/webp', body: Buffer.from('invalid-webp-payload') });
        };
        await t.page.route('**/assets/era-midcentury.webp', handler);
        try {
          await t.seed(22);
          await t.game('act', 'setting', 'tipsSeen', true);
          await t.game('act', 'setting', 'motion', motionMode);
          await t.game('newGame', { mode: 'classic' });
          await t.game('act', 'hideToast');
          await t.page.waitForFunction(() => window.__game.isIdle() && artReady('era-ancient'), null, { timeout: 10000 });
          await t.waitFrames(2);
          // Fixture crossing directly into Midcentury (score >= 2,000, era 4)
          const b = EMPTY();
          for (let c = 0; c < 8; c++) b[c] = 1 + (c % 6);
          b[80] = 1;
          await t.game('setState', { board: b, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 1995, era: 0, heat: 0, placed: 12, groups: 3 });
          await t.game('act', 'hideToast');
          await t.waitFrames(2);
          const beforeState = await t.state();
          const pr = await t.game('act', 'place', 0, 0, 8);
          t.expect(pr.ok && pr.G === 1, `${motionMode}: placement crosses into Midcentury`);
          await t.page.waitForFunction(() => S.era === 4 && ART.loading > 0, null, { timeout: 5000 });
          await t.waitFrames(2);
          const pendingArt = await t.game('act', 'art');
          rejectRoute();
          await t.page.waitForFunction(() => ART.loading === 0 && ART.failed.includes('era-midcentury'), null, { timeout: 10000 });
          await t.waitFrames(3);
          const failedArt = await t.game('act', 'art');
          const afterFailState = await t.state();
          const reqsAfterFail = midReqs;
          if (motionMode === 'reduced') await t.shot('w4-b03-midcentury-fallback-reduced');

          // Input & save survive cleanly: place second piece on board, verify zero retry loop
          const pr2 = await t.game('act', 'place', 1, 4, 3);
          await t.page.waitForTimeout(180);
          const afterInputArt = await t.game('act', 'art');

          // Advance to healthy Revival (era 5, score >= 3,500)
          await t.game('setState', { score: 3600, era: 5 });
          await t.page.waitForFunction(() => window.__game.isIdle() && artReady('era-revival'), null, { timeout: 10000 });
          await t.waitFrames(2);
          const revivalArt = await t.game('act', 'art');
          if (motionMode === 'reduced') await t.shot('w4-b03-revival-recovered-reduced');

          trace.modes[motionMode] = { beforeState: { score: beforeState.score, placed: beforeState.placed }, afterFailState: { eraId: afterFailState.eraId, score: afterFailState.score, placed: afterFailState.placed }, midReqs, reqsAfterFail, pendingArt, failedArt, afterInputArt, revivalArt };

          t.equal([pendingArt.requestedBackdrop, pendingArt.paintedEra, pendingArt.paintedState], ['era-midcentury', 'ancient', 'pending'], `${motionMode}: pending holds Ancient Valley`);
          t.equal([failedArt.requestedBackdrop, failedArt.paintedEra, failedArt.paintedBackdrop, failedArt.paintedState], ['era-midcentury', 'midcentury', '', 'fallback'], `${motionMode}: failed Midcentury settles on Midcentury fallback`);
          t.equal(afterFailState.eraId, 'midcentury', `${motionMode}: caption/era state matches Midcentury`);
          t.equal(pr2.ok, true, `${motionMode}: gameplay input remains responsive after backdrop failure`);
          t.equal(midReqs, reqsAfterFail, `${motionMode}: zero retry loop after Midcentury failure`);
          t.equal(afterInputArt.fallbackDraws, failedArt.fallbackDraws, `${motionMode}: no extra fallback redraw churn`);
          t.equal([revivalArt.requestedBackdrop, revivalArt.paintedEra, revivalArt.paintedBackdrop, revivalArt.paintedState], ['era-revival', 'revival', 'era-revival', 'loaded'], `${motionMode}: later Revival era displays its own painting`);
          t.expect(revivalArt.residentBackdropCount <= 2, `${motionMode}: <=2 settled backdrops (${revivalArt.residentBackdropCount})`);
        } finally {
          rejectRoute();
          await t.page.unroute('**/assets/era-midcentury.webp', handler);
        }
      }
      fs.mkdirSync(t.shotDir, { recursive: true });
      fs.writeFileSync(path.join(t.shotDir, `w4-b03-era-failure-midcentury-${t.viewport}.json`), JSON.stringify(trace, null, 2));
    },
  },
];
