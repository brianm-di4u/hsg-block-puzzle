// WF-7 W2-B08 — W2-S1-02 (merged W2-S2-06, W4-S3-03, W5-S5-20, W6-S4-07):
// Shape-based, hue-independent predicted clear preview:
// - Single restrained union fill per unique cell (15 for row+pool, 17 for row+col crossing; zero double-wash)
// - Two-tone dark+gold continuous group contours + paired end caps (row/col) / 4 corners (pool) >= 3:1 grayscale contrast on cream glazes
// - Order-independent multi-group rendering (reversed group order matches within <= 0.01)
// - Single vent corona ring per affected vent even on shared intersection cells
// - Active valid landing keyline visible above dragBody without mutating dragBody() (CD-WF2-03)
// - Works across full/reduced motion, patterns relief/high/off, fallback rendering, drag/tap/keyboard, desktop & compact mobile, and never projects Trail solutions.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B08_SHOTS_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function rowPoolBoard(sharedCode = 5) {
  // Row 1 (cells 9..17) + upper-middle pool (rows 0..2, cols 3..5) except target (1,4).
  // Shared occupied cells: (1,3)=5 and (1,5)=sharedCode (5=cream or 8=vent). All outside union empty.
  const b = EMPTY();
  for (let c = 0; c < 9; c++) b[1 * 9 + c] = 5;
  for (let r = 0; r < 3; r++) for (let c = 3; c < 6; c++) b[r * 9 + c] = 5;
  b[1 * 9 + 4] = 0;
  b[1 * 9 + 5] = sharedCode;
  return b;
}

function rowOnlyBoard(sharedCode = 5) {
  const b = EMPTY();
  for (let c = 0; c < 9; c++) b[1 * 9 + c] = 5;
  b[1 * 9 + 4] = 0;
  b[1 * 9 + 5] = sharedCode;
  return b;
}

function crossingBoard(sharedVentCell = -1) {
  // Row 0 + Col 0 filled with cream (5) except target (0,0) -> 17 unique cells when o1 placed at (0,0).
  const b = EMPTY();
  for (let i = 1; i < 9; i++) { b[i] = 5; b[i * 9] = 5; }
  if (sharedVentCell >= 0) b[sharedVentCell] = 8;
  return b;
}

function poolOnlyBoard() {
  // Top-left pool (rows 0..2, cols 0..2) filled with cream (5) except target (0,0).
  const b = EMPTY();
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) b[r * 9 + c] = 5;
  b[0] = 0;
  return b;
}

async function dragToCell(t, slot, r, c, { release = false, cancel = false } = {}) {
  const p = t.page;
  const L = await t.game('layout');
  const sl = L.slots[slot], b = L.board;
  const st = await t.state();
  const pc = (await t.game('pieces'))[st.tray[slot].id];
  const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
  const ex = b.gx + (c + pc.wd / 2) * b.cell;
  if (t.viewport === 'mobile') {
    const ey = await p.evaluate(({ r, pc, b }) => {
      const y = b.gy + (r + pc.h / 2) * b.cell;
      const lift = dragLift({ touch: true, y }, pc, b.cell);
      return y + lift;
    }, { r, pc, b });
    const cdp = await p.context().newCDPSession(p);
    const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 0 }],
    });
    await send('touchStart', sx, sy);
    for (let i = 1; i <= 8; i++) await send('touchMove', sx + (ex - sx) * i / 8, sy + (ey - sy) * i / 8);
    await t.waitFrames(2);
    if (release) { await send('touchEnd', ex, ey); await cdp.detach(); await t.waitFrames(2); return null; }
    if (cancel) {
      for (let i = 1; i <= 6; i++) await send('touchMove', ex + (sx - ex) * i / 6, ey + (sy - ey) * i / 6);
      await send('touchEnd', sx, sy); await cdp.detach(); await t.waitFrames(2); return null;
    }
    return {
      async cancel() {
        for (let i = 1; i <= 6; i++) await send('touchMove', ex + (sx - ex) * i / 6, ey + (sy - ey) * i / 6);
        await send('touchEnd', sx, sy); await cdp.detach(); await t.waitFrames(2);
      },
      async drop() { await send('touchEnd', ex, ey); await cdp.detach(); await t.waitFrames(2); },
    };
  }
  const ey = b.gy + (r + pc.h / 2) * b.cell;
  await p.mouse.move(sx, sy);
  await p.mouse.down();
  await p.mouse.move((sx + ex) / 2, (sy + ey) / 2, { steps: 4 });
  await p.mouse.move(ex, ey, { steps: 6 });
  await t.waitFrames(2);
  if (release) { await p.mouse.up(); await t.waitFrames(2); return null; }
  if (cancel) { await p.mouse.move(sx, sy, { steps: 6 }); await p.mouse.up(); await t.waitFrames(2); return null; }
  return {
    async cancel() { await p.mouse.move(sx, sy, { steps: 6 }); await p.mouse.up(); await t.waitFrames(2); },
    async drop() { await p.mouse.up(); await t.waitFrames(2); },
  };
}

// Instrument a synchronous draw() pass and sample canvas pixels for fill counts, vent arc counts,
// group contour strokes, dragBody/keyline draw order, and grayscale luminance contrast.
async function measurePreviewFrame(page, sampleCells = [], nowOverride = null) {
  return page.evaluate(({ sampleCells, nowOverride }) => {
    const b = LAY.board, cell = b.cell;
    const fills = [];
    const arcs = [];
    const strokes = [];
    const drawSeq = [];

    const origFillRect = ctx.fillRect.bind(ctx);
    const origArc = ctx.arc.bind(ctx);
    const origStroke = ctx.stroke.bind(ctx);
    const origClear = drawClearPreview;
    const origPiece = drawPiece;

    let inPreview = false;
    let previewStrokeCount = 0;

    drawClearPreview = (id, r, c, now) => {
      inPreview = true;
      try { return origClear(id, r, c, now); } finally { inPreview = false; }
    };
    ctx.fillRect = (x, y, w, h) => {
      if (inPreview && Math.abs(w - cell) < 2 && Math.abs(h - cell) < 2) {
        const cc = Math.round((x - b.gx) / cell), rr = Math.round((y - b.gy) / cell);
        if (cc >= 0 && cc < 9 && rr >= 0 && rr < 9) fills.push(rr * 9 + cc);
      }
      return origFillRect(x, y, w, h);
    };
    ctx.arc = (x, y, rad, a0, a1, ccw) => {
      if (inPreview) {
        const cc = Math.floor((x - b.gx) / cell), rr = Math.floor((y - b.gy) / cell);
        if (cc >= 0 && cc < 9 && rr >= 0 && rr < 9) arcs.push({ cell: rr * 9 + cc, rad, strokeStyle: String(ctx.strokeStyle) });
      }
      return origArc(x, y, rad, a0, a1, ccw);
    };
    ctx.stroke = (...args) => {
      if (inPreview) {
        previewStrokeCount++;
        strokes.push({ style: String(ctx.strokeStyle), lw: ctx.lineWidth, alpha: ctx.globalAlpha, op: ctx.globalCompositeOperation });
      } else if (UI.drag && UI.drag.moved && UI.ghost && UI.ghost.valid) {
        drawSeq.push({ kind: 'stroke', style: String(ctx.strokeStyle), lw: ctx.lineWidth });
      }
      return origStroke(...args);
    };
    drawPiece = (id, x, y, s, a) => {
      if (UI.drag && UI.drag.moved && a > 0.55) drawSeq.push({ kind: 'dragBody', id, x, y, s, a });
      return origPiece(id, x, y, s, a);
    };

    const tNow = nowOverride != null ? nowOverride : performance.now();
    try {
      draw(tNow);
    } finally {
      drawClearPreview = origClear;
      ctx.fillRect = origFillRect;
      ctx.arc = origArc;
      ctx.stroke = origStroke;
      drawPiece = origPiece;
    }

    const relLum = (r, g, b0) => {
      const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b0);
    };
    const contrast = (l1, l2) => (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);

    const cellStats = {};
    for (const [r, c] of sampleCells) {
      const cx0 = Math.round((b.gx + c * cell) * DPR);
      const cy0 = Math.round((b.gy + r * cell) * DPR);
      const cw = Math.max(4, Math.round(cell * DPR));
      const ch = Math.max(4, Math.round(cell * DPR));
      const img = ctx.getImageData(cx0, cy0, cw, ch).data;
      // Sample center patch (35%..65%) for tile face brightness & border ring (0..18% or 82..100%) for contour luminance.
      let centerR = 0, centerG = 0, centerB = 0, centerN = 0;
      let minBorderLum = 1, maxBorderLum = 0;
      let minCenterLum = 1, maxCenterLum = 0;
      for (let py = 0; py < ch; py++) {
        for (let px = 0; px < cw; px++) {
          const idx = (py * cw + px) * 4;
          const R = img[idx], G = img[idx + 1], B = img[idx + 2];
          const L = relLum(R, G, B);
          const nx = (px + 0.5) / cw, ny = (py + 0.5) / ch;
          if (nx >= 0.35 && nx <= 0.65 && ny >= 0.35 && ny <= 0.65) {
            centerR += R; centerG += G; centerB += B; centerN++;
            if (L < minCenterLum) minCenterLum = L;
            if (L > maxCenterLum) maxCenterLum = L;
          }
          if (nx <= 0.22 || nx >= 0.78 || ny <= 0.22 || ny >= 0.78) {
            if (L < minBorderLum) minBorderLum = L;
            if (L > maxBorderLum) maxBorderLum = L;
          }
        }
      }
      const avgR = centerN ? centerR / centerN : 0;
      const avgG = centerN ? centerG / centerN : 0;
      const avgB = centerN ? centerB / centerN : 0;
      const centerLum = relLum(avgR, avgG, avgB);
      cellStats[`${r},${c}`] = {
        centerRgb: [Math.round(avgR), Math.round(avgG), Math.round(avgB)],
        centerLum: +centerLum.toFixed(4),
        minBorderLum: +minBorderLum.toFixed(4),
        maxBorderLum: +maxBorderLum.toFixed(4),
        borderVsCenterContrast: +Math.max(contrast(centerLum, minBorderLum), contrast(centerLum, maxBorderLum)).toFixed(2),
        centerRange: +(maxCenterLum - minCenterLum).toFixed(4),
      };
    }

    const fillCounts = {};
    for (const i of fills) fillCounts[i] = (fillCounts[i] || 0) + 1;
    const arcCounts = {};
    for (const a of arcs) arcCounts[a.cell] = (arcCounts[a.cell] || 0) + 1;

    const dragIdx = drawSeq.findIndex(x => x.kind === 'dragBody');
    const keylineAfterDrag = dragIdx >= 0 && drawSeq.slice(dragIdx + 1).some(x => x.kind === 'stroke' && /255,\s*253,\s*242/.test(x.style));
    const darkKeylineAfterDrag = dragIdx >= 0 && drawSeq.slice(dragIdx + 1).some(x => x.kind === 'stroke' && /8,\s*22,\s*26/.test(x.style));

    const gh = UI.ghost;
    const t = gh && S.tray[gh.slot];
    const groups = (gh && gh.valid && t) ? ghostClearGroups(t.id, gh.r, gh.c).map(g => `${g.type}:${g.i}`) : [];
    const desc = gh ? ghostDesc(gh) : '';
    const dBody = (UI.drag && UI.drag.moved) ? dragBody(UI.drag, tNow) : null;

    return {
      cell,
      fillsTotal: fills.length,
      fillsUnique: Object.keys(fillCounts).length,
      maxFillPerCell: Object.values(fillCounts).reduce((m, v) => Math.max(m, v), 0),
      arcsTotal: arcs.length,
      arcCounts,
      previewStrokeCount,
      strokes: strokes.slice(0, 24),
      groups,
      desc,
      cellStats,
      keylineAfterDrag,
      darkKeylineAfterDrag,
      dragBody: dBody,
      ghost: gh,
    };
  }, { sampleCells, nowOverride });
}

export const tests = [
  {
    name: 'W2-S1-02 (clear_shape_without_hue & crossing-silhouette): monochrome group contours >= 3:1 on cream glazes across dry, row, pool, crossing, patterns, drag/tap/keyboard & fallback',
    async run(t) {
      const p = t.page;
      if (t.viewport === 'mobile') {
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320 && VH === 568);
      }
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'tapPlace', true);
      await t.game('newGame', { mode: 'classic', seed: 321 });

      for (const pat of ['relief', 'high', 'off']) {
        await t.game('act', 'setting', 'patterns', pat);

        // 1. Dry single next to cream tiles -> 0 preview fills/strokes
        const dryBoard = EMPTY();
        dryBoard[1] = 5; dryBoard[9] = 5;
        await t.game('setState', { board: dryBoard, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 100, placed: 5, heat: 0 });
        await t.game('act', 'select', 0);
        await p.evaluate(() => { UI.cur = { r: 0, c: 0 }; UI.ghost = ghostAt(0, 0, 0); dirty = true; });
        const dryM = await measurePreviewFrame(p, [[0, 1], [1, 0]]);
        t.equal([dryM.fillsTotal, dryM.previewStrokeCount, dryM.groups.length], [0, 0, 0], `${pat} dry single has 0 clear preview fills/strokes`);

        // 2. Single row clear on cream glazes -> 9 unique fills, row contour strokes >= 3:1 grayscale contrast on cream
        await t.game('setState', { board: rowOnlyBoard(5), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 100, placed: 5, heat: 0 });
        await t.game('act', 'select', 0);
        await p.evaluate(() => { UI.cur = { r: 1, c: 4 }; UI.ghost = ghostAt(0, 1, 4); dirty = true; });
        const rowM = await measurePreviewFrame(p, [[1, 0], [1, 5], [1, 8]]);
        t.equal([rowM.fillsTotal, rowM.fillsUnique, rowM.maxFillPerCell], [9, 9, 1], `${pat} row-only: 9 unique fills, max 1/cell`);
        t.equal(rowM.groups, ['row:1'], `${pat} row-only predicts row:1`);
        t.expect(rowM.previewStrokeCount >= 2, `${pat} row-only draws explicit two-tone group contour (${rowM.previewStrokeCount} strokes)`);
        t.expect(rowM.cellStats['1,5'].borderVsCenterContrast >= 3.0,
          `${pat} row-only cream cell (1,5) monochrome contour contrast >= 3.0:1 (got ${rowM.cellStats['1,5'].borderVsCenterContrast})`);
        t.expect(rowM.cellStats['1,0'].borderVsCenterContrast >= 3.0 && rowM.cellStats['1,8'].borderVsCenterContrast >= 3.0,
          `${pat} row-only both end caps >= 3.0:1 on cream (${rowM.cellStats['1,0'].borderVsCenterContrast} / ${rowM.cellStats['1,8'].borderVsCenterContrast})`);

        // 3. Single 3x3 pool clear on cream glazes -> 9 unique fills, pool contour strokes >= 3:1
        await t.game('setState', { board: poolOnlyBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 100, placed: 5, heat: 0 });
        await t.game('act', 'select', 0);
        await p.evaluate(() => { UI.cur = { r: 0, c: 0 }; UI.ghost = ghostAt(0, 0, 0); dirty = true; });
        const poolM = await measurePreviewFrame(p, [[0, 2], [2, 0], [2, 2]]);
        t.equal([poolM.fillsTotal, poolM.fillsUnique, poolM.maxFillPerCell], [9, 9, 1], `${pat} pool-only: 9 unique fills, max 1/cell`);
        t.equal(poolM.groups, ['box:0'], `${pat} pool-only predicts box:0`);
        t.expect(poolM.previewStrokeCount >= 2, `${pat} pool-only draws explicit two-tone pool contour`);
        t.expect(poolM.cellStats['2,2'].borderVsCenterContrast >= 3.0,
          `${pat} pool-only cream corner (2,2) monochrome contrast >= 3.0:1 (got ${poolM.cellStats['2,2'].borderVsCenterContrast})`);

        // 4. 17-cell crossing on cream glazes -> 17 unique fills (NEVER 18!), 2 distinct group contours, >= 3:1 on both arms
        await t.game('setState', { board: crossingBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, placed: 40, heat: 3, groups: 12 });
        await t.game('act', 'select', 0);
        await p.evaluate(() => { UI.cur = { r: 0, c: 0 }; UI.ghost = ghostAt(0, 0, 0); dirty = true; });
        const crossM = await measurePreviewFrame(p, [[0, 4], [0, 8], [4, 0], [8, 0]]);
        t.equal([crossM.fillsTotal, crossM.fillsUnique, crossM.maxFillPerCell], [17, 17, 1],
          `${pat} crossing: exactly 17 unique fills, max 1/cell (got ${crossM.fillsTotal}/${crossM.fillsUnique}/${crossM.maxFillPerCell})`);
        t.equal(crossM.groups, ['row:0', 'col:0'], `${pat} crossing predicts row:0 and col:0`);
        t.expect(/clears 2 groups/.test(crossM.desc), `${pat} ghostDesc matches 2 groups: ${crossM.desc}`);
        t.expect(crossM.previewStrokeCount >= 4, `${pat} crossing draws two distinct two-tone group contours (${crossM.previewStrokeCount})`);
        for (const key of ['0,4', '0,8', '4,0', '8,0']) {
          t.expect(crossM.cellStats[key].borderVsCenterContrast >= 3.0,
            `${pat} crossing arm cell (${key}) monochrome contrast >= 3.0:1 (got ${crossM.cellStats[key].borderVsCenterContrast})`);
        }
        if (pat === 'relief') {
          await saveShot(t, 's102-crossing-cream-reduced');
          await t.shot('s102-crossing-cream-reduced', { wait: false });
        }
      }

      // 5. Aim by drag, optional tap-to-place, and keyboard -> cancel leaves state untouched -> repeat & place removes 17 unique cells
      await t.game('act', 'setting', 'patterns', 'relief');
      await t.game('setState', { board: crossingBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 480, placed: 40, heat: 3, groups: 12 });
      const before = await t.state();

      // Drag aim -> verify preview -> cancel
      const held = await dragToCell(t, 0, 0, 0);
      const dragM = await measurePreviewFrame(p, [[0, 4], [8, 0]]);
      t.equal([dragM.fillsTotal, dragM.fillsUnique, dragM.groups.length], [17, 17, 2], 'drag crossing preview has 17 unique fills and 2 groups');
      t.expect(dragM.keylineAfterDrag && dragM.darkKeylineAfterDrag, 'valid landing keyline stays visible OVER dragBody even in reducedMotion');
      await saveShot(t, 's102-drag-target-over-body');
      await held.cancel();
      let afterCancel = await t.state();
      t.equal([afterCancel.score, afterCancel.placed, afterCancel.groups, afterCancel.board.filter(Boolean).length],
        [before.score, before.placed, before.groups, 16], 'drag cancel leaves state untouched');

      // Tap-to-place preview -> Escape cancel
      await p.evaluate(() => { selectSlot(0, false); UI.ghost = ghostAt(0, 0, 0); dirty = true; });
      const tapM = await measurePreviewFrame(p, [[0, 8], [8, 0]]);
      t.equal([tapM.fillsTotal, tapM.fillsUnique, tapM.groups.length], [17, 17, 2], 'tap-to-place crossing preview has 17 unique fills and 2 groups');
      await p.keyboard.press('Escape');
      await t.waitFrames(2);
      afterCancel = await t.state();
      t.equal([afterCancel.score, afterCancel.placed, afterCancel.groups], [before.score, before.placed, before.groups], 'tap preview cancel leaves state untouched');

      // Fallback renderer (ART.on = false, WebGL off) preserves exact preview geometry & counts
      await p.evaluate(() => { ART.on = false; spriteCache.clear(); boardKey = ''; bgKey = ''; selectSlot(0, true); UI.cur = { r: 0, c: 0 }; UI.ghost = ghostAt(0, 0, 0); dirty = true; });
      const fbM = await measurePreviewFrame(p, [[0, 4], [8, 0]]);
      t.equal([fbM.fillsTotal, fbM.fillsUnique, fbM.groups.length], [17, 17, 2], 'fallback renderer preserves exact 17-cell crossing preview');
      t.expect(fbM.cellStats['0,4'].borderVsCenterContrast >= 3.0 && fbM.cellStats['8,0'].borderVsCenterContrast >= 3.0,
        'fallback renderer keeps >= 3.0:1 monochrome contour contrast on cream');
      await p.evaluate(() => { ART.on = true; spriteCache.clear(); boardKey = ''; bgKey = ''; dirty = true; });

      // Repeat and place -> removes all 17 unique cells cleanly
      await dragToCell(t, 0, 0, 0, { release: true });
      const settled = await t.state();
      t.equal([settled.board.filter(Boolean).length, settled.groups, settled.score, settled.placed],
        [0, 14, 1318, 41], 'crossing release removes 17 unique cells and settles at 1,318 / 14 groups');
    },
  },
  {
    name: 'W2-S1-02 (tb_concept_overlap_preview, vfx-crossed-preview, preview-distinct-groups): 15-cell row+pool single fill, shared-cell parity vs row-only, 1 vent ring per shared vent, reversed-order invariance & Trail guard',
    async run(t) {
      const p = t.page;
      if (t.viewport === 'mobile') {
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320 && VH === 568);
      }
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'patterns', 'relief');

      for (const motion of ['reduced', 'full']) {
        await t.game('act', 'setting', 'motion', motion);
        // Pick deterministic phase matching peak pulse (sin(t/140) = 1 => t = 140 * Math.PI/2)
        const peakNow = 140 * Math.PI / 2;

        // 1. Row-only reference at (1,5) cream
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('setState', { board: rowOnlyBoard(5), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 100, placed: 5, heat: 0 });
        await t.game('act', 'select', 0);
        await p.evaluate(() => { UI.cur = { r: 1, c: 4 }; UI.ghost = ghostAt(0, 1, 4); dirty = true; });
        const refM = await measurePreviewFrame(p, [[1, 5]], peakNow);
        if (motion === 'reduced') await saveShot(t, 's102-rowonly-ref');

        // 2. Row 1 + Pool 1 (15 unique cells, sharing (1,3), (1,4), (1,5)), cream at (1,5)
        await t.game('setState', { board: rowPoolBoard(5), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 100, placed: 5, heat: 0 });
        await t.game('act', 'select', 0);
        await p.evaluate(() => { UI.cur = { r: 1, c: 4 }; UI.ghost = ghostAt(0, 1, 4); dirty = true; });
        const rpM = await measurePreviewFrame(p, [[1, 5], [1, 0], [0, 3], [2, 5]], peakNow);
        t.equal([rpM.fillsTotal, rpM.fillsUnique, rpM.maxFillPerCell], [15, 15, 1],
          `${motion} row+pool: exactly 15 unique fills, max 1/cell (got ${rpM.fillsTotal}/${rpM.fillsUnique}/${rpM.maxFillPerCell})`);
        t.equal(rpM.groups, ['row:1', 'box:1'], `${motion} row+pool predicts row:1 and box:1`);
        // Shared cream face center brightness matches row-only reference (zero double-wash brightening!)
        const lumDiff = Math.abs(rpM.cellStats['1,5'].centerLum - refM.cellStats['1,5'].centerLum);
        t.expect(lumDiff <= 0.015,
          `${motion} shared cream cell (1,5) center luminance matches row-only ref (row+pool=${rpM.cellStats['1,5'].centerLum} vs row-only=${refM.cellStats['1,5'].centerLum}, diff=${lumDiff.toFixed(4)})`);
        // Pool corners & row ends remain >= 3:1 monochrome contrast
        t.expect(rpM.cellStats['1,0'].borderVsCenterContrast >= 3.0 && rpM.cellStats['0,3'].borderVsCenterContrast >= 3.0 && rpM.cellStats['2,5'].borderVsCenterContrast >= 3.0,
          `${motion} row+pool both group boundaries meet >= 3:1 contrast`);

        // 3. Reversed group order pixel parity (<= 0.01 normalized channel difference at same phase, wf-4 §3)
        const orderMaxDiff = await p.evaluate(peakNow => {
          const b = LAY.board;
          const x0 = Math.floor(b.gx * DPR), y0 = Math.floor(b.gy * DPR);
          const w = Math.ceil(b.cell * 9 * DPR), h = Math.ceil(b.cell * 9 * DPR);
          draw(peakNow);
          const a = new Uint8ClampedArray(ctx.getImageData(x0, y0, w, h).data);
          // Reverse cached groups order while keeping union/vents identical and redraw at identical phase
          GHOST_CLEAR_CACHE.groups = GHOST_CLEAR_CACHE.groups.slice().reverse();
          draw(peakNow);
          const c = ctx.getImageData(x0, y0, w, h).data;
          // Restore order
          GHOST_CLEAR_CACHE.groups = GHOST_CLEAR_CACHE.groups.slice().reverse();
          let maxD = 0;
          for (let i = 0; i < a.length; i += 4) {
            for (let ch = 0; ch < 3; ch++) {
              const d = Math.abs(a[i + ch] - c[i + ch]) / 255;
              if (d > maxD) maxD = d;
            }
          }
          return +maxD.toFixed(4);
        }, peakNow);
        t.expect(orderMaxDiff <= 0.01, `${motion} reversed group order max channel diff <= 0.01 (got ${orderMaxDiff})`);

        // 4. Shared vent substitution at (1,5) in Springs mode -> exactly 1 ring for shared vent, 15 unique fills
        await t.game('newGame', { mode: 'springs', seed: 321 });
        await t.game('setState', { board: rowPoolBoard(8), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 100, placed: 5, heat: 0, springs: 10 });
        await t.game('act', 'select', 0);
        await p.evaluate(() => { UI.cur = { r: 1, c: 4 }; UI.ghost = ghostAt(0, 1, 4); dirty = true; });
        const ventM = await measurePreviewFrame(p, [[1, 5], [1, 0], [0, 3]], peakNow);
        t.equal([ventM.fillsTotal, ventM.fillsUnique, ventM.maxFillPerCell], [15, 15, 1], `${motion} row+pool+vent: 15 unique fills`);
        t.equal([ventM.arcsTotal, ventM.arcCounts[1 * 9 + 5]], [1, 1],
          `${motion} shared vent (1,5) draws exactly 1 ring (got total=${ventM.arcsTotal}, at 14=${ventM.arcCounts[14]})`);
        t.expect(/clears 2 groups, opens 1 vent/.test(ventM.desc), `${motion} ghostDesc announces 2 groups and 1 vent: ${ventM.desc}`);
        if (motion === 'reduced') {
          await saveShot(t, 's102-rowpool-vent-reduced');
          await t.shot('s102-rowpool-vent-reduced', { wait: false });
        }

        // Cancel is free, then aim again and release -> clears 15 distinct cells, counts 2 groups, opens shared vent ONCE
        const beforeVent = await t.state();
        const held = await dragToCell(t, 0, 1, 4);
        await held.cancel();
        const afterCancel = await t.state();
        t.equal([afterCancel.springs, afterCancel.groups, afterCancel.placed, afterCancel.board[14]],
          [beforeVent.springs, beforeVent.groups, beforeVent.placed, 8], `${motion} vent preview cancel is free`);

        await dragToCell(t, 0, 1, 4, { release: true });
        const afterRel = await t.state();
        t.equal([afterRel.board.filter(Boolean).length, afterRel.groups, afterRel.springs, afterRel.placed],
          [0, beforeVent.groups + 2, beforeVent.springs + 1, beforeVent.placed + 1],
          `${motion} row+pool+vent release clears 15 unique cells, counts 2 groups, opens shared vent once`);
      }

      // 5. Spring Trail never projects a Trail solution without player aim (CD-WF0-07 / W2-S1-02)
      await t.game('newGame', { mode: 'trail', level: 'display-spring', seed: 321 });
      const trailIdle = await measurePreviewFrame(p, [[8, 0]]);
      t.equal([trailIdle.fillsTotal, trailIdle.previewStrokeCount], [0, 0], 'Trail idle projects 0 solver clear previews');
      const hintTry = await t.game('act', 'hint');
      t.equal(hintTry.ok, false, 'Trail solver Hint stays disabled');
      const trailAfterHint = await measurePreviewFrame(p, [[8, 0]]);
      t.equal([trailAfterHint.fillsTotal, trailAfterHint.previewStrokeCount], [0, 0], 'Trail rejected Hint still projects 0 previews');
      // Only player's own aimed piece projects its clear preview in Trail
      await t.game('act', 'select', 0);
      await p.evaluate(() => { UI.cur = { r: 8, c: 3 }; UI.ghost = ghostAt(0, 8, 3); dirty = true; });
      const trailAim = await measurePreviewFrame(p, [[8, 0]]);
      t.equal([trailAim.fillsTotal, trailAim.fillsUnique, trailAim.arcsTotal], [9, 9, 1], 'Trail player-owned aim previews row 8 + vent once');
    },
  },
];
