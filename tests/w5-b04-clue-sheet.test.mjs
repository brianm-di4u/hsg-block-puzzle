// WF-7 Wave 5, Batch W5-B04 — W6-S4-01 (absorbs W6-S5-02):
// Suppress mobile cyan tap-highlight bleed onto #clue-sheet via -webkit-tap-highlight-color: transparent
// and touch-action: manipulation across base, HUD, and clue-sheet buttons, and hide #hud .mid while
// #clue-sheet is open so desktop numerals never slice beneath its gold border while keeping bottom <= LAY.board.y.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B04_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s4-01', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

// Measure cyan tap-highlight bleed inside #clue-sheet directly from the captured PNG bytes.
// Background interior of #clue-sheet is #0A2429 (rgb 10,36,41), text is #FFF7E0 (rgb 255,247,224).
// Chromium's default Android/mobile cyan tap highlight elevates G/B well above #0A2429 while keeping R low
// (roughly R <= 70, G >= 70, B >= 85, B - R >= 40) across the tapped #b-clue rectangle.
async function countCyanBleedPixels(page, pngBuffer, regionCss) {
  const b64 = pngBuffer.toString('base64');
  return page.evaluate(async ({ b64, region }) => {
    const img = new Image();
    await new Promise((res, rej) => { img.onload = res; img.onerror = rej; img.src = 'data:image/png;base64,' + b64; });
    const c = document.createElement('canvas');
    c.width = img.width;
    c.height = img.height;
    const g = c.getContext('2d');
    g.drawImage(img, 0, 0);
    const scaleX = img.width / innerWidth;
    const scaleY = img.height / innerHeight;
    const x0 = Math.max(0, Math.floor(region.left * scaleX));
    const y0 = Math.max(0, Math.floor(region.top * scaleY));
    const x1 = Math.min(img.width, Math.ceil(region.right * scaleX));
    const y1 = Math.min(img.height, Math.ceil(region.bottom * scaleY));
    const w = Math.max(0, x1 - x0), h = Math.max(0, y1 - y0);
    if (!w || !h) return { total: 0, cyan: 0, samples: [] };
    const data = g.getImageData(x0, y0, w, h).data;
    let cyan = 0;
    const samples = [];
    for (let i = 0; i < data.length; i += 4) {
      const r = data[i], gr = data[i + 1], b = data[i + 2];
      // Anti-aliased ivory text has r >= gr >= b; dark #0A2429 has r~10, gr~36, b~41.
      // Cyan tap highlight sits distinctly in low-R, high-G/B cyan space (b - r >= 45 and gr >= 65).
      if (r <= 90 && gr >= 65 && b >= 85 && (b - r) >= 45) {
        cyan++;
        if (samples.length < 5) samples.push([r, gr, b]);
      }
    }
    return { total: w * h, cyan, samples };
  }, { b64, region: regionCss });
}

export const tests = [
  {
    name: 'W6-S4-01 (clue_sheet_mobile_no_tap_bleed): mobile 320x480 & 568x320 touch tap on #b-clue produces transparent tap highlight, 0 cyan bleed pixels over #clue-sheet, and bottom <= LAY.board.y',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 390, height: 844 };
      try {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'sound', false);
        await t.game('act', 'setting', 'bigText', true);

        for (const [w, h, tag] of [[320, 480, '320x480'], [568, 320, '568x320']]) {
          await p.setViewportSize({ width: w, height: h });
          await p.waitForFunction(([W, H]) => VW === W && VH === H, [w, h], { timeout: 5000 });
          await t.game('newGame', { mode: 'trail', level: 'display-spring', seed: 321 });
          await t.game('act', 'hideToast');
          await t.waitFrames(2);

          const before = await p.evaluate(() => {
            const btn = $('b-clue');
            const closeBtn = $('clue-close');
            const baseBtn = document.querySelector('#sc-pause button');
            const cs = el => ({
              tap: getComputedStyle(el).getPropertyValue('-webkit-tap-highlight-color'),
              touchAction: getComputedStyle(el).touchAction,
            });
            const r = btn.getBoundingClientRect();
            return {
              clueBtn: cs(btn),
              closeBtn: cs(closeBtn),
              baseBtn: cs(baseBtn),
              clueBtnRect: { left: r.left, top: r.top, right: r.right, bottom: r.bottom },
              boardTop: LAY.board.y,
            };
          });
          t.equal(before.clueBtn.tap, 'rgba(0, 0, 0, 0)', `${tag}: #b-clue -webkit-tap-highlight-color is transparent`);
          t.equal(before.closeBtn.tap, 'rgba(0, 0, 0, 0)', `${tag}: #clue-close -webkit-tap-highlight-color is transparent`);
          t.equal(before.baseBtn.tap, 'rgba(0, 0, 0, 0)', `${tag}: base button -webkit-tap-highlight-color is transparent`);
          t.equal([before.clueBtn.touchAction, before.closeBtn.touchAction, before.baseBtn.touchAction],
            ['manipulation', 'manipulation', 'manipulation'],
            `${tag}: touch-action is manipulation on HUD, clue-sheet, and base buttons`);

          await p.tap('#b-clue');
          await p.waitForFunction(() => $('clue-sheet').open, null, { timeout: 3000 });
          await t.waitFrames(2);

          const openGeom = await p.evaluate(() => {
            const sr = $('clue-sheet').getBoundingClientRect();
            const tr = $('toast').getBoundingClientRect();
            return {
              sheet: { left: sr.left, top: sr.top, right: sr.right, bottom: sr.bottom },
              toast: { left: tr.left, top: tr.top, right: tr.right, bottom: tr.bottom },
              boardTop: LAY.board.y,
              midVis: getComputedStyle(document.querySelector('#hud .mid')).visibility,
            };
          });
          const shotBuf = await p.screenshot();
          await saveShot(t, 'w5-b04-clue-mobile-' + tag);

          // Intersect #b-clue's prior rect with #clue-sheet's interior text region
          const auditRect = {
            left: Math.max(openGeom.sheet.left + 3, before.clueBtnRect.left),
            top: Math.max(openGeom.sheet.top + 3, before.clueBtnRect.top),
            right: Math.min(openGeom.toast.right - 2, before.clueBtnRect.right),
            bottom: Math.min(openGeom.sheet.bottom - 3, before.clueBtnRect.bottom),
          };
          const pxAudit = await countCyanBleedPixels(p, shotBuf, auditRect);
          t.expect(openGeom.sheet.bottom <= openGeom.boardTop,
            `${tag}: #clue-sheet bottom (${openGeom.sheet.bottom.toFixed(1)}) <= LAY.board.y (${openGeom.boardTop.toFixed(1)})`);
          t.equal(pxAudit.cyan, 0,
            `${tag}: 0 cyan tap-highlight bleed pixels inside #clue-sheet over #b-clue rect (${JSON.stringify(pxAudit)})`);
          t.equal(openGeom.midVis, 'hidden', `${tag}: #hud .mid hidden while #clue-sheet is open`);

          await p.tap('#clue-close');
          await p.waitForFunction(() => !$('clue-sheet').open, null, { timeout: 3000 });
          const afterVis = await p.evaluate(() => getComputedStyle(document.querySelector('#hud .mid')).visibility);
          t.equal(afterVis, 'visible', `${tag}: #hud .mid restores immediately on close`);
        }
      } finally {
        await t.game('act', 'setting', 'bigText', false);
        await p.setViewportSize(origVp);
        await p.waitForFunction(([W, H]) => VW === W && VH === H, [origVp.width, origVp.height], { timeout: 5000 });
      }
    },
  },
  {
    name: 'W6-S4-01 (clue_sheet_desktop_no_hud_slice): desktop 1280x800 (Normal & Large Text) hides #hud .mid while #clue-sheet is open, keeps bottom <= LAY.board.y, and restores #hud .mid on close',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      try {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'sound', false);

        for (const big of [false, true]) {
          const tag = big ? 'big' : 'normal';
          await t.game('act', 'setting', 'bigText', big);
          await t.game('newGame', { mode: 'trail', level: 'display-spring', seed: 321 });
          await t.game('act', 'hideToast');
          await t.waitFrames(2);

          const visBefore = await p.evaluate(() => ({
            midVis: getComputedStyle(document.querySelector('#hud .mid')).visibility,
            hudClass: $('hud').classList.contains('clue-open'),
            boardTop: LAY.board.y,
          }));
          t.equal([visBefore.midVis, visBefore.hudClass], ['visible', false],
            `desktop ${tag}: #hud .mid visible before opening #clue-sheet`);

          await p.click('#b-clue');
          await p.waitForFunction(() => $('clue-sheet').open, null, { timeout: 3000 });
          await t.waitFrames(2);
          await saveShot(t, 'w5-b04-clue-desktop-1280-' + tag);

          const openState = await p.evaluate(() => ({
            midVis: getComputedStyle(document.querySelector('#hud .mid')).visibility,
            hudClass: $('hud').classList.contains('clue-open'),
            sheetBottom: $('clue-sheet').getBoundingClientRect().bottom,
            boardTop: LAY.board.y,
            hudTopH: $('hud').getBoundingClientRect().height,
          }));
          t.equal([openState.midVis, openState.hudClass], ['hidden', true],
            `desktop ${tag}: #hud .mid hidden while #clue-sheet is open so zero sliced numerals peek below border`);
          t.expect(openState.sheetBottom <= openState.boardTop,
            `desktop ${tag}: #clue-sheet bottom (${openState.sheetBottom.toFixed(1)}) <= LAY.board.y (${openState.boardTop.toFixed(1)})`);

          await p.keyboard.press('Escape');
          await p.waitForFunction(() => !$('clue-sheet').open, null, { timeout: 3000 });

          const afterState = await p.evaluate(() => ({
            midVis: getComputedStyle(document.querySelector('#hud .mid')).visibility,
            hudClass: $('hud').classList.contains('clue-open'),
          }));
          t.equal([afterState.midVis, afterState.hudClass], ['visible', false],
            `desktop ${tag}: #hud .mid restores immediately when #clue-sheet closes`);
        }
      } finally {
        await t.game('act', 'setting', 'bigText', false);
      }
    },
  },
  {
    name: 'W6-S4-01 (clue_sheet_no_tap_bleed_or_hud_slice): valley-of-vapors on mobile 320x480 bigText & desktop 1280x800 suppresses tap highlight, hides #hud .mid while open, keeps bottom <= LAY.board.y, and preserves active aim on close',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      try {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'sound', false);
        await t.game('act', 'setting', 'bigText', true);

        if (mobile) {
          await p.setViewportSize({ width: 320, height: 480 });
          await p.waitForFunction(() => VW === 320 && VH === 480, null, { timeout: 5000 });
        }
        await t.game('newGame', { mode: 'trail', level: 'valley-of-vapors', seed: 321 });
        await t.game('act', 'hideToast');
        await p.focus('#cv');
        await p.keyboard.press('1');
        const aimBefore = await p.evaluate(() => ({ sel: UI.sel, ghost: UI.ghost ? { ...UI.ghost } : null }));
        t.expect(aimBefore.sel === 0 && !!aimBefore.ghost, 'piece 1 actively aimed before opening clue');

        const styles = await p.evaluate(() => ({
          bClueTap: getComputedStyle($('b-clue')).getPropertyValue('-webkit-tap-highlight-color'),
          baseTap: getComputedStyle(document.querySelector('#sc-pause button')).getPropertyValue('-webkit-tap-highlight-color'),
          bClueRect: (() => { const r = $('b-clue').getBoundingClientRect(); return { left: r.left, top: r.top, right: r.right, bottom: r.bottom }; })(),
        }));
        t.equal([styles.bClueTap, styles.baseTap], ['rgba(0, 0, 0, 0)', 'rgba(0, 0, 0, 0)'],
          `${t.viewport}: computed -webkit-tap-highlight-color is transparent on #b-clue and base button`);

        if (mobile) await p.tap('#b-clue');
        else await p.click('#b-clue');
        await p.waitForFunction(() => $('clue-sheet').open, null, { timeout: 3000 });
        await t.waitFrames(2);

        const openInfo = await p.evaluate(() => {
          const sr = $('clue-sheet').getBoundingClientRect();
          const tr = $('toast').getBoundingClientRect();
          return {
            midVis: getComputedStyle(document.querySelector('#hud .mid')).visibility,
            sheetBottom: sr.bottom,
            sheet: { left: sr.left, top: sr.top, right: sr.right, bottom: sr.bottom },
            toast: { left: tr.left, top: tr.top, right: tr.right, bottom: tr.bottom },
            boardTop: LAY.board.y,
            text: $('toast').textContent,
          };
        });
        const shotBuf = await p.screenshot();
        await saveShot(t, 'w5-b04-clue-valley-' + (mobile ? '320x480-big' : '1280x800-big'));

        t.equal(openInfo.midVis, 'hidden', `${t.viewport}: #hud .mid hidden while #clue-sheet is open`);
        t.expect(openInfo.sheetBottom <= openInfo.boardTop,
          `${t.viewport}: #clue-sheet bottom (${openInfo.sheetBottom.toFixed(1)}) <= LAY.board.y (${openInfo.boardTop.toFixed(1)})`);
        if (mobile) {
          const auditRect = {
            left: Math.max(openInfo.sheet.left + 3, styles.bClueRect.left),
            top: Math.max(openInfo.sheet.top + 3, styles.bClueRect.top),
            right: Math.min(openInfo.toast.right - 2, styles.bClueRect.right),
            bottom: Math.min(openInfo.sheet.bottom - 3, styles.bClueRect.bottom),
          };
          const px = await countCyanBleedPixels(p, shotBuf, auditRect);
          t.equal(px.cyan, 0, `mobile 320x480 valley-of-vapors: 0 cyan tap-highlight pixels inside #clue-sheet (${JSON.stringify(px)})`);
        }

        if (mobile) await p.tap('#clue-close');
        else await p.keyboard.press('Escape');
        await p.waitForFunction(() => !$('clue-sheet').open, null, { timeout: 3000 });

        const after = await p.evaluate(() => ({
          midVis: getComputedStyle(document.querySelector('#hud .mid')).visibility,
          sel: UI.sel,
          ghost: UI.ghost ? { ...UI.ghost } : null,
          focusId: document.activeElement?.id,
        }));
        t.equal(after.midVis, 'visible', `${t.viewport}: #hud .mid restored on close`);
        t.equal([after.sel, after.ghost, after.focusId], [aimBefore.sel, aimBefore.ghost, 'cv'],
          `${t.viewport}: active aim and #cv focus preserved cleanly on close`);
      } finally {
        await t.game('act', 'setting', 'bigText', false);
        if (mobile) {
          await p.setViewportSize(origVp);
          await p.waitForFunction(([W, H]) => VW === W && VH === H, [origVp.width, origVp.height], { timeout: 5000 });
        }
      }
    },
  },
];
