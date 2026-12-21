// WF-7 Wave 5, Batch W5-B06 — W6-S4-03:
// 1) clear_spring_no_duplicate_empty_bonus_and_commas:
//    Clear Spring! banner.sub shows group count and multiplier without repeating
//    "Empty bonus +N", every >= 1,000 canvas gain/clear/empty-bonus number uses
//    US thousand separators matching the HUD, and the combined scrim fits cleanly
//    inside Columns 1..7 without crowding Column 0 tiles on 320x568.
// 2) top_docked_gain_clears_keyboard_rim_indices:
//    In keyboard mode on 1280x800 desktop (rim column indices 1..9 visible),
//    a top-docked drawGain() scrim starts at or below LAY.board.gy + 4, leaving
//    all top rim column indices 1..9 unobstructed.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B06_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s4-03', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function setSize(p, w, h) {
  await p.setViewportSize({ width: w, height: h });
  await p.waitForFunction(([vw, vh]) => innerWidth === vw && innerHeight === vh && VW === vw && VH === vh, [w, h], { timeout: 5000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// Inspect every fillText and rounded-rect dark scrim drawn by drawOverlayFx() at a fixed offset.
async function captureOverlayDraw(p, offsetMs = 180) {
  return p.evaluate(dt => {
    const t0 = FX.reduce((m, f) => Math.max(m, f.t0 || 0), 0);
    const prevFrozen = UI.fxFrozen;
    UI.fxFrozen = t0 + dt;
    const fillTextCalls = [];
    const scrimRects = [];
    const origFillText = ctx.fillText.bind(ctx);
    const origFill = ctx.fill.bind(ctx);
    const origBegin = ctx.beginPath.bind(ctx);
    const origMoveTo = ctx.moveTo.bind(ctx);
    const origLineTo = ctx.lineTo.bind(ctx);
    const origQuad = ctx.quadraticCurveTo.bind(ctx);
    const origArcTo = ctx.arcTo.bind(ctx);
    const origRoundRect = ctx.roundRect ? ctx.roundRect.bind(ctx) : null;
    let pathPts = [];
    ctx.beginPath = function () { pathPts = []; return origBegin(); };
    ctx.moveTo = function (x, y) { pathPts.push([x, y]); return origMoveTo(x, y); };
    ctx.lineTo = function (x, y) { pathPts.push([x, y]); return origLineTo(x, y); };
    ctx.quadraticCurveTo = function (cx, cy, x, y) { pathPts.push([cx, cy], [x, y]); return origQuad(cx, cy, x, y); };
    ctx.arcTo = function (x1, y1, x2, y2, r) { pathPts.push([x1, y1], [x2, y2]); return origArcTo(x1, y1, x2, y2, r); };
    if (origRoundRect) ctx.roundRect = function (x, y, w, h, r) { pathPts.push([x, y], [x + w, y + h]); return origRoundRect(x, y, w, h, r); };
    ctx.fill = function (...a) {
      if (typeof ctx.fillStyle === 'string' && /rgba\(\s*8\s*,\s*24\s*,\s*28\s*,/.test(ctx.fillStyle) && pathPts.length >= 2) {
        const xs = pathPts.map(pt => pt[0]), ys = pathPts.map(pt => pt[1]);
        const left = Math.min(...xs), right = Math.max(...xs), top = Math.min(...ys), bottom = Math.max(...ys);
        if (right - left > 40 && bottom - top > 14) {
          scrimRects.push({ left, top, right, bottom, width: right - left, height: bottom - top });
        }
      }
      return origFill(...a);
    };
    ctx.fillText = function (txt, x, y, maxW) {
      fillTextCalls.push({ text: String(txt), x, y, font: ctx.font, maxW: maxW ?? null });
      return origFillText(txt, x, y, maxW);
    };
    try {
      drawOverlayFx(t0 + dt);
    } finally {
      ctx.fillText = origFillText;
      ctx.fill = origFill;
      ctx.beginPath = origBegin;
      ctx.moveTo = origMoveTo;
      ctx.lineTo = origLineTo;
      ctx.quadraticCurveTo = origQuad;
      ctx.arcTo = origArcTo;
      if (origRoundRect) ctx.roundRect = origRoundRect;
      UI.fxFrozen = prevFrozen;
    }
    const b = LAY.board;
    const banner = FX.find(f => f.type === 'banner') || null;
    const gain = FX.find(f => f.type === 'popup' && f.gain) || null;
    return {
      board: { x: b.x, y: b.y, gx: b.gx, gy: b.gy, size: b.size, cell: b.cell, frame: b.frame },
      banner: banner ? { text: banner.text, sub: banner.sub } : null,
      gain: gain ? { text: gain.text, parts: gain.gain } : null,
      fillTextCalls,
      scrimRects,
    };
  }, offsetMs);
}

// Discovery empty-board 3-group cross-clear with o1 at (0,0): Row 0 + Col 0 + Box 0 -> 1 + 648 + 1,200 = +1,849
function emptyCrossBoard3G() {
  const b = new Array(81).fill(0);
  for (let i = 1; i < 9; i++) { b[i] = 1 + (i % 6); b[i * 9] = 1 + ((i + 2) % 6); }
  b[10] = 3; b[11] = 4; b[19] = 5; b[20] = 6;
  return b;
}

// Empty-board 4-group cross-clear with o4 at (0,0): Rows 0..1 + Cols 0..1 -> 4 + 1,152 + 1,200 = +2,356
function emptyCrossBoard4G() {
  const b = new Array(81).fill(0);
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
    if (r < 2 || c < 2) b[r * 9 + c] = 1 + ((r + c) % 6);
  }
  b[0] = 0; b[1] = 0; b[9] = 0; b[10] = 0;
  return b;
}

// Lower-half multi-group clear in rows 6..7 (non-empty board) so drawGain() docks to top half
function lowerHalfClearBoard() {
  const b = new Array(81).fill(0);
  for (let c = 0; c < 8; c++) { b[6 * 9 + c] = 1 + (c % 6); b[7 * 9 + c] = 1 + ((c + 1) % 6); }
  b[0] = 2; // surviving tile so no Clear Spring
  return b;
}

export const tests = [
  {
    name: 'W6-S4-03 clear_spring_no_duplicate_empty_bonus_and_commas: Clear Spring! omits duplicate empty bonus, formats >=1,000 canvas numbers with commas, and clears Column 0 on 320x568',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const orig = await p.evaluate(() => ({ w: innerWidth, h: innerHeight }));
      try {
        if (mobile) await setSize(p, 320, 568);

        // Case A: Discovery empty-board cross-clear with o1 at (0,0) -> +1,849 (1 tile · 648 clear · 1,200 empty bonus)
        for (const withTips of (mobile ? [false, true] : [false])) {
          await p.evaluate(tips => {
            localStorage.clear();
            loadSave();
            setSetting('tipsSeen', !tips);
            setSetting('sound', false);
            setSetting('motion', 'full');
            setSetting('bigText', false);
            newGame({ mode: 'classic', seed: 42 });
            if (tips) { tipStart('classic'); resize(true); }
          }, withTips);
          await t.game('setState', {
            board: emptyCrossBoard3G(),
            tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
            heat: 10, // +3 groups -> 12 Boiling (x4.0)
            score: 480,
            groups: 12,
            placed: 40,
            undoLeft: 1,
          });
          const r3 = await t.game('act', 'place', 0, 0, 0);
          t.equal([r3.ok, r3.G, r3.points, r3.cleared], [true, 3, 1849, 21], `o1@(0,0) 3G Clear Spring math (tips=${withTips})`);

          const ov = await captureOverlayDraw(p, 180);
          t.equal(ov.banner?.text, 'Clear Spring!', `banner headline is Clear Spring! (tips=${withTips})`);
          t.expect(ov.banner && /3 groups/.test(ov.banner.sub) && /×4/.test(ov.banner.sub),
            `banner.sub keeps group count and multiplier: "${ov.banner?.sub}"`);
          t.expect(ov.banner && !/empty bonus|\+1,?200/i.test(ov.banner.sub),
            `banner.sub omits duplicated empty bonus: "${ov.banner?.sub}"`);
          t.equal(ov.gain?.text, '+1,849', `canvas gain total uses US comma separator (got "${ov.gain?.text}")`);
          const joined = ov.fillTextCalls.map(c => c.text).join(' | ');
          t.expect(joined.includes('+1,849') && joined.includes('1,200 empty bonus') && !/\+1849\b|\b1200 empty bonus/.test(joined),
            `rendered canvas text uses commas for >=1,000 gain & empty bonus: "${joined}"`);

          // On 320x568 (both normal and tip-reduced ~208px basin), scrim rects stay strictly inside Columns 1..7 (clearing Column 0 tiles)
          const col0Right = ov.board.gx + ov.board.cell;
          const col8Left = ov.board.gx + 8 * ov.board.cell;
          t.expect(ov.scrimRects.length >= 2, `captured both banner subtitle and gain scrims (${ov.scrimRects.length})`);
          for (const sr of ov.scrimRects) {
            t.expect(sr.left >= col0Right - 0.5 && sr.right <= col8Left + 0.5,
              `scrim clears Column 0 & Column 8 tiles (tips=${withTips}, scrim=[${sr.left.toFixed(1)}..${sr.right.toFixed(1)}], inner=[${col0Right.toFixed(1)}..${col8Left.toFixed(1)}])`);
          }
          if (!withTips) {
            await p.evaluate(() => { const t0 = FX.reduce((m, f) => Math.max(m, f.t0 || 0), 0); UI.fxFrozen = t0 + 180; dirty = true; draw(performance.now()); });
            await saveShot(t, 'w5-b06-clear-spring-o1-180ms');
            await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
          }
        }

        // Case B: 4-group empty-board clear (o4 at (0,0) -> +2,356: 4 tiles · 1,152 clear · 1,200 empty bonus)
        // Verifies >= 1,000 US thousand separators on total, clear, AND empty bonus simultaneously!
        await p.evaluate(() => {
          setSetting('tipsSeen', true);
          newGame({ mode: 'classic', seed: 43 });
        });
        await t.game('setState', {
          board: emptyCrossBoard4G(),
          tray: [{ id: 'o4' }, { id: 'o1' }, { id: 'i2h' }],
          heat: 10,
          score: 1200,
          groups: 15,
          placed: 42,
        });
        const r4 = await t.game('act', 'place', 0, 0, 0);
        t.equal([r4.ok, r4.G, r4.points, r4.cleared], [true, 4, 2356, 32], 'o4@(0,0) 4G Clear Spring math');
        const ov4 = await captureOverlayDraw(p, 180);
        const joined4 = ov4.fillTextCalls.map(c => c.text).join(' | ');
        t.expect(ov4.banner && !/empty bonus|\+1,?200/i.test(ov4.banner.sub) && /4 groups/.test(ov4.banner.sub) && /×4/.test(ov4.banner.sub),
          `4G Clear Spring banner.sub clean: "${ov4.banner?.sub}"`);
        t.expect(joined4.includes('+2,356') && joined4.includes('1,152 clear') && joined4.includes('1,200 empty bonus'),
          `4G canvas numbers all comma-formatted: "${joined4}"`);
        t.expect(!/\+2356\b|\b1152 clear|\b1200 empty bonus/.test(joined4),
          `4G canvas omits raw unformatted 4-digit numbers: "${joined4}"`);
        await p.evaluate(() => { const t0 = FX.reduce((m, f) => Math.max(m, f.t0 || 0), 0); UI.fxFrozen = t0 + 180; dirty = true; draw(performance.now()); });
        await saveShot(t, 'w5-b06-clear-spring-4g-180ms');
        await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
      } finally {
        await setSize(p, orig.w, orig.h);
      }
    },
  },
  {
    name: 'W6-S4-03 top_docked_gain_clears_keyboard_rim_indices: top-docked drawGain() starts at or below b.gy + 4 leaving keyboard rim indices 1..9 unobstructed',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('sound', false);
        setSetting('motion', 'full');
        setSetting('bigText', false);
        newGame({ mode: 'classic', seed: 44 });
      });
      await t.game('setState', {
        board: lowerHalfClearBoard(),
        tray: [{ id: 'i2v' }, { id: 'o1' }, { id: 'i2h' }],
        heat: 10, // +2 groups -> Boiling x4.0 -> 2 + 288 = +290
        score: 2000,
        groups: 20,
        placed: 50,
      });

      // Enable keyboard mode so top rim column indices 1..9 are painted on [b.y, b.gy], then clear rows 6..7
      await p.evaluate(() => {
        UI.kbd = true;
        UI.cur = { r: 6, c: 8 };
        selectSlot(0, true);
        dirty = true;
      });
      const res = await t.game('act', 'place', 0, 6, 8);
      t.equal([res.ok, res.G], [true, 2], 'rows 6..7 multi-group clear succeeded');

      // 1. Immediately aim next piece in the lower half (row 7, col 4) so drawGain(aim=true) docks to the top half!
      await p.evaluate(() => {
        UI.kbd = true;
        UI.cur = { r: 7, c: 4 };
        selectSlot(1, true);
        dirty = true;
      });
      const ovTopAim = await captureOverlayDraw(p, 180);
      t.equal(ovTopAim.scrimRects.length, 1, 'aiming in lower half shows single top-docked gain scrim');
      const scrim = ovTopAim.scrimRects[0];
      const minTop = ovTopAim.board.gy + 4;
      t.expect(scrim.top >= minTop - 0.5,
        `top-docked drawGain() starts at or below b.gy + 4 (scrimTop=${scrim.top.toFixed(1)}, b.gy+4=${minTop.toFixed(1)}, b.y+4=${(ovTopAim.board.y + 4).toFixed(1)})`);
      t.expect(scrim.bottom <= ovTopAim.board.gy + 7 * ovTopAim.board.cell,
        `top-docked drawGain() stays above lower-half aimed cell at row 7 (scrimBot=${scrim.bottom.toFixed(1)})`);

      await p.evaluate(() => { const t0 = FX.reduce((m, f) => Math.max(m, f.t0 || 0), 0); UI.fxFrozen = t0 + 180; dirty = true; draw(performance.now()); });
      await saveShot(t, 'w5-b06-top-docked-gain-kbd-rim-180ms');
      await p.evaluate(() => { UI.fxFrozen = null; UI.sel = -1; UI.ghost = null; dirty = true; });

      // 2. Also verify single-group Row 0 clear (aim=false) clamps drawGain() >= b.gy + 4 instead of b.y + 4!
      const bRow0 = new Array(81).fill(0);
      for (let c = 1; c < 9; c++) bRow0[c] = 1;
      bRow0[80] = 2; // non-empty so single-group gain card centers around row 0 (f.y = b.gy + 0.5*cell)
      await t.game('setState', {
        board: bRow0,
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        heat: 1,
        score: 100,
      });
      const rRow0 = await t.game('act', 'place', 0, 0, 0);
      t.equal([rRow0.ok, rRow0.G], [true, 1], 'Row 0 single clear succeeded');
      const ovRow0 = await captureOverlayDraw(p, 180);
      t.equal(ovRow0.scrimRects.length, 1, 'Row 0 single clear draws gain scrim');
      t.expect(ovRow0.scrimRects[0].top >= ovRow0.board.gy + 4 - 0.5,
        `Row 0 drawGain(aim=false) clamps >= b.gy + 4 (top=${ovRow0.scrimRects[0].top.toFixed(1)}, b.gy+4=${(ovRow0.board.gy + 4).toFixed(1)})`);
    },
  },
];
