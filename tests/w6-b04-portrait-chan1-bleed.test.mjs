// WF-7 Wave 6, Batch W6-B04 — W6-S4-01 (merged W6-S1-03, W6-S2-04, W6-S5-01, W6-S6-04):
// Portrait Channel-1 notices (#achtoast and non-.above #toast) keep their opaque #08181C
// 14px plate at opacity 1 from Frame 0 (animating only inner b/span copy in Full motion,
// disabled cleanly in Reduced motion), suppress portrait canvas drawInfo() foreground text/bar
// drawing while active (marking dirty on show/hide so Heat/Era repaints immediately on dismiss),
// stay strictly clamped inside LAY.info with 0px board overlap (CD-WF6-02), exit immediately
// with 0ms delay (CD-WF5-05), and preserve landscape railLeftIn untouched.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B04_OUT || '';
const EMPTY = () => new Array(81).fill(0);

function crossingBoard() {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  for (let r = 1; r < 9; r++) b[r * 9] = 1 + ((r + 2) % 6);
  return b;
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s4-01', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png'), animations: 'allow' });
}

async function setVp(p, width, height) {
  await p.setViewportSize({ width, height });
  await p.waitForFunction(([w, h]) => VW === w && VH === h, [width, height], { timeout: 6000 });
}

function sampleInfoCanvasPixels() {
  const I = LAY.info;
  const dpr = DPR || 1;
  const x0 = Math.max(0, Math.round((I.x + 12) * dpr));
  const y0 = Math.max(0, Math.round((I.y + 6) * dpr));
  const w = Math.max(1, Math.round((I.w - 24) * dpr));
  const h = Math.max(1, Math.round((I.h - 12) * dpr));
  const img = ctx.getImageData(x0, y0, w, h).data;
  let brightCount = 0, maxCh = 0, total = w * h;
  for (let i = 0; i < img.length; i += 4) {
    const m = Math.max(img[i], img[i + 1], img[i + 2]);
    if (m > maxCh) maxCh = m;
    if (m > 120) brightCount++;
  }
  return { brightCount, maxCh, total };
}

function inspectNotice(id) {
  const el = $(id);
  const cs = getComputedStyle(el);
  const bEl = el.querySelector('b');
  const spEl = el.querySelector('span');
  const bCs = bEl ? getComputedStyle(bEl) : null;
  const spCs = spEl ? getComputedStyle(spEl) : null;
  const r = el.getBoundingClientRect();
  const I = LAY.info, B = LAY.board;
  const shellAnims = el.getAnimations().map(a => ({
    name: a.animationName || '',
    playState: a.playState,
    keyframes: a.effect?.getKeyframes ? a.effect.getKeyframes().map(k => ({ opacity: k.opacity })) : [],
  }));
  const childAnims = [bEl, spEl].filter(Boolean).flatMap(ch => ch.getAnimations().map(a => ({
    tag: ch.tagName.toLowerCase(),
    name: a.animationName || '',
    playState: a.playState,
  })));
  return {
    on: el.classList.contains('on'),
    display: cs.display,
    opacity: parseFloat(cs.opacity),
    bg: cs.backgroundColor,
    radius: cs.borderRadius,
    animName: cs.animationName,
    bOpacity: bCs ? parseFloat(bCs.opacity) : null,
    bAnim: bCs ? bCs.animationName : null,
    spOpacity: spCs ? parseFloat(spCs.opacity) : null,
    spAnim: spCs ? spCs.animationName : null,
    shellAnims,
    childAnims,
    chan1Active,
    rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
    info: { x: I.x, y: I.y, r: I.x + I.w, b: I.y + I.h, w: I.w, h: I.h },
    boardY: B.y,
    text: el.textContent || '',
  };
}

export const tests = [
  {
    name: 'W6-S4-01 (portrait_channel1_toast_no_canvas_bleed / w6_s1_03 / portrait_notice_no_double_exposure / portrait_chan1_no_double_text / w6_s6_04): portrait #achtoast stays opacity 1 from frame 0, suppresses LAY.info canvas text, repaints on dismiss, and respects Reduced Motion on 320x568 & 390x844',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 390, height: 844 };
      try {
        for (const [vw, vh] of [[320, 568], [390, 844]]) {
          await setVp(p, vw, vh);
          await p.evaluate((cb) => {
            localStorage.clear();
            loadSave();
            setSetting('tipsSeen', true);
            setSetting('sound', false);
            setSetting('motion', 'full');
            setSetting('bigText', false);
            newGame({ mode: 'classic', seed: 321 });
            hideToast(true);
            window.__game.setState({
              board: cb.slice(),
              tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
              score: 480,
              heat: 3,
              groups: 12,
              placed: 40,
              era: 2,
              undoLeft: 1,
            });
            resize(true);
            draw(performance.now());
          }, crossingBoard());

          // Before placement: canvas LAY.info definitely has bright Heat/Era text pixels.
          const preCanvas = await p.evaluate(sampleInfoCanvasPixels);
          t.expect(preCanvas.brightCount > 40, `${vw}x${vh} pre-clear LAY.info canvas has live Heat/Era text (${preCanvas.brightCount} bright px)`);

          // Commit the 17-cell crossing clear -> triggers Goal: First Soak (#achtoast) immediately.
          const f0 = await p.evaluate(({ inspectSrc }) => {
            const inspect = eval('(' + inspectSrc + ')');
            doPlace(0, 0, 0);
            return inspect('achtoast');
          }, { inspectSrc: inspectNotice.toString() });

          t.equal(f0.on, true, `${vw}x${vh} clearing move opens #achtoast immediately`);
          t.equal(f0.opacity, 1, `${vw}x${vh} Frame-0 #achtoast container opacity is 1 (got ${f0.opacity})`);
          t.equal([f0.bg, f0.radius], ['rgb(8, 24, 28)', '14px'], `${vw}x${vh} #achtoast preserves #08181C & 14px radius (CD-WF6-02)`);
          const shellHasFade = f0.shellAnims.some(a => a.keyframes.some(k => k.opacity != null && parseFloat(k.opacity) < 1));
          t.equal(shellHasFade, false, `${vw}x${vh} #achtoast shell has zero opacity<1 keyframes`);
          t.expect(f0.rect.y >= f0.info.y - 0.5 && f0.rect.b <= f0.info.b + 0.5 && f0.rect.b <= f0.boardY + 0.5,
            `${vw}x${vh} #achtoast stays clamped inside LAY.info with 0px board overlap (${JSON.stringify(f0.rect)} vs info ${JSON.stringify(f0.info)}, boardY=${f0.boardY})`);

          // Wait deterministically for the first painted frame + mid-entrance (~60-90ms into 200ms railIn)
          await p.waitForFunction(() => {
            const bEl = $('achtoast').querySelector('b');
            const a = bEl && bEl.getAnimations()[0];
            return a && typeof a.currentTime === 'number' && a.currentTime >= 50;
          }, null, { timeout: 3000 });
          const mid = await p.evaluate(({ inspectSrc, pixSrc }) => {
            const inspect = eval('(' + inspectSrc + ')');
            const pix = eval('(' + pixSrc + ')');
            return { notice: inspect('achtoast'), canvas: pix() };
          }, { inspectSrc: inspectNotice.toString(), pixSrc: sampleInfoCanvasPixels.toString() });
          await saveShot(t, `achtoast-${vw}x${vh}-mid-65ms`);

          t.equal(mid.notice.on, true, `${vw}x${vh} #achtoast active mid-entrance`);
          t.equal(mid.notice.opacity, 1, `${vw}x${vh} #achtoast shell opacity stays 1 mid-entrance (got ${mid.notice.opacity})`);
          t.expect(mid.notice.bOpacity >= 0.4, `${vw}x${vh} #achtoast inner title legible mid-entrance (${mid.notice.bOpacity})`);
          t.equal(mid.canvas.brightCount, 0, `${vw}x${vh} LAY.info canvas has 0 bright Heat/Era bleed pixels while #achtoast active (got ${mid.canvas.brightCount}, maxCh=${mid.canvas.maxCh})`);

          // Sample further into entrance (~100ms+) and after settling (animation finished)
          await p.waitForFunction(() => {
            const bEl = $('achtoast').querySelector('b');
            const a = bEl && bEl.getAnimations()[0];
            return !a || a.playState === 'finished' || (typeof a.currentTime === 'number' && a.currentTime >= 100);
          }, null, { timeout: 3000 });
          const at110 = await p.evaluate(({ inspectSrc, pixSrc }) => {
            const inspect = eval('(' + inspectSrc + ')');
            const pix = eval('(' + pixSrc + ')');
            return { notice: inspect('achtoast'), canvas: pix() };
          }, { inspectSrc: inspectNotice.toString(), pixSrc: sampleInfoCanvasPixels.toString() });
          t.equal(at110.notice.opacity, 1, `${vw}x${vh} #achtoast shell opacity stays 1 at >=100ms`);
          t.equal(at110.canvas.brightCount, 0, `${vw}x${vh} LAY.info canvas stays 0 bright pixels at >=100ms`);

          await p.evaluate(() => Promise.all([...$('achtoast').querySelectorAll('b,span')].flatMap(el => el.getAnimations()).map(a => a.finished.catch(() => {}))));
          const settled = await p.evaluate(({ inspectSrc }) => eval('(' + inspectSrc + ')')('achtoast'), { inspectSrc: inspectNotice.toString() });
          await saveShot(t, `achtoast-${vw}x${vh}-settled-240ms`);
          t.equal([settled.opacity, settled.bOpacity, settled.spOpacity], [1, 1, 1], `${vw}x${vh} #achtoast & inner copy settle at opacity 1`);

          // Tap to dismiss all queued goals/era toasts -> verify instant 0ms exit and immediate canvas Heat strip repaint!
          for (let tries = 0; tries < 5; tries++) {
            const curId = await p.evaluate(() => $('achtoast').classList.contains('on') ? 'achtoast' : ($('toast').classList.contains('on') ? 'toast' : ''));
            if (!curId) break;
            await p.tap('#' + curId);
          }
          const rightAfterDismiss = await p.evaluate(() => ({
            achOn: $('achtoast').classList.contains('on'),
            achDisplay: getComputedStyle($('achtoast')).display,
            toastOn: $('toast').classList.contains('on'),
            chan1Active,
          }));
          t.equal([rightAfterDismiss.achOn, rightAfterDismiss.achDisplay, rightAfterDismiss.toastOn, rightAfterDismiss.chan1Active],
            [false, 'none', false, 'none'], `${vw}x${vh} #achtoast exits immediately with 0ms delay (CD-WF5-05)`);

          await t.waitFrames(2);
          const repainted = await p.evaluate(sampleInfoCanvasPixels);
          await saveShot(t, `achtoast-${vw}x${vh}-dismissed`);
          t.expect(repainted.brightCount > 40, `${vw}x${vh} Heat/Era strip immediately repaints on canvas after dismiss (${repainted.brightCount} bright px)`);

          // Reduced Motion parity: shell AND inner b/span settle at opacity 1 with animationName === 'none' on Frame 0.
          const redF0 = await p.evaluate(({ cb, inspectSrc }) => {
            const inspect = eval('(' + inspectSrc + ')');
            localStorage.clear();
            loadSave();
            setSetting('tipsSeen', true);
            setSetting('sound', false);
            setSetting('motion', 'reduced');
            newGame({ mode: 'classic', seed: 321 });
            hideToast(true);
            window.__game.setState({
              board: cb.slice(),
              tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
              score: 480,
              heat: 3,
              groups: 12,
              placed: 40,
              era: 2,
              undoLeft: 1,
            });
            doPlace(0, 0, 0);
            return inspect('achtoast');
          }, { cb: crossingBoard(), inspectSrc: inspectNotice.toString() });
          t.equal([redF0.opacity, redF0.animName, redF0.bOpacity, redF0.bAnim, redF0.spOpacity, redF0.spAnim],
            [1, 'none', 1, 'none', 1, 'none'], `${vw}x${vh} Reduced Motion settles #achtoast and inner copy at opacity 1 with zero animation`);
        }
      } finally {
        await setVp(p, origVp.width, origVp.height);
        await t.game('act', 'setting', 'motion', 'system');
      }
    },
  },
  {
    name: 'W6-S4-01 (era_toast_portrait_zero_bleed_and_landscape_rail): portrait Era arrival #toast stays opacity 1 from frame 0 with 0 LAY.info canvas bleed and repaints on dismiss, while landscape preserves railLeftIn',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 390, height: 844 };
      try {
        for (const [vw, vh] of [[320, 568], [390, 844]]) {
          await setVp(p, vw, vh);
          await p.evaluate(() => {
            localStorage.clear();
            loadSave();
            setSetting('tipsSeen', true);
            setSetting('sound', false);
            setSetting('motion', 'full');
            setSetting('bigText', false);
            SAVE.ach['first-soak'] = '2026-12-01';
            SAVE.ach['gilded-spa'] = '2026-12-01';
            newGame({ mode: 'classic', seed: 321 });
            hideToast(true);
            window.__game.setState({
              board: new Array(81).fill(0),
              tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
              score: 799,
              heat: 2,
              groups: 10,
              placed: 20,
              era: 2,
              undoLeft: 1,
            });
            resize(true);
            draw(performance.now());
          });

          const f0 = await p.evaluate(({ inspectSrc }) => {
            const inspect = eval('(' + inspectSrc + ')');
            doPlace(0, 4, 4); // 799 -> 800 triggers Roaring Era arrival #toast
            return inspect('toast');
          }, { inspectSrc: inspectNotice.toString() });

          t.equal(f0.on, true, `${vw}x${vh} crossing 800 opens Roaring Era #toast`);
          t.expect(/Roaring/i.test(f0.text), `${vw}x${vh} #toast names Roaring era: "${f0.text}"`);
          t.equal(f0.opacity, 1, `${vw}x${vh} Frame-0 #toast container opacity is 1 (got ${f0.opacity})`);
          t.equal([f0.bg, f0.radius], ['rgb(8, 24, 28)', '14px'], `${vw}x${vh} #toast keeps #08181C & 14px radius`);
          const shellHasFade = f0.shellAnims.some(a => a.keyframes.some(k => k.opacity != null && parseFloat(k.opacity) < 1));
          t.equal(shellHasFade, false, `${vw}x${vh} #toast shell has zero opacity<1 keyframes`);
          t.expect(f0.rect.y >= f0.info.y - 0.5 && f0.rect.b <= f0.info.b + 0.5 && f0.rect.b <= f0.boardY + 0.5,
            `${vw}x${vh} #toast stays clamped inside LAY.info with 0px board overlap`);

          await p.waitForFunction(() => {
            const bEl = $('toast').querySelector('b');
            const a = bEl && bEl.getAnimations()[0];
            return a && typeof a.currentTime === 'number' && a.currentTime >= 50;
          }, null, { timeout: 3000 });
          const mid = await p.evaluate(({ inspectSrc, pixSrc }) => {
            const inspect = eval('(' + inspectSrc + ')');
            const pix = eval('(' + pixSrc + ')');
            return { notice: inspect('toast'), canvas: pix() };
          }, { inspectSrc: inspectNotice.toString(), pixSrc: sampleInfoCanvasPixels.toString() });
          await saveShot(t, `era-toast-${vw}x${vh}-mid-70ms`);

          t.equal(mid.notice.opacity, 1, `${vw}x${vh} #toast shell opacity stays 1 at ~70ms`);
          t.equal(mid.canvas.brightCount, 0, `${vw}x${vh} LAY.info canvas has 0 bright Heat/Era bleed pixels while #toast active (got ${mid.canvas.brightCount}, maxCh=${mid.canvas.maxCh})`);

          // Verify act('canvasText') still reads underlying info text without leaving stale pixels behind on live canvas!
          const afterCt = await p.evaluate(({ pixSrc }) => {
            const ct = window.__game.act('canvasText');
            const pix = eval('(' + pixSrc + ')');
            return { hasHeat: ct.texts.some(x => x.text.includes('Heat')), canvas: pix() };
          }, { pixSrc: sampleInfoCanvasPixels.toString() });
          t.equal(afterCt.hasHeat, true, `${vw}x${vh} canvasText hook still reads Heat text cleanly`);
          t.equal(afterCt.canvas.brightCount, 0, `${vw}x${vh} canvasText leaves 0 stale bleed pixels behind on live canvas while #toast active`);

          await p.tap('#toast');
          const afterTap = await p.evaluate(() => ({ on: $('toast').classList.contains('on'), display: getComputedStyle($('toast')).display }));
          t.equal(afterTap, { on: false, display: 'none' }, `${vw}x${vh} #toast dismisses immediately on tap`);
          await t.waitFrames(2);
          const repainted = await p.evaluate(sampleInfoCanvasPixels);
          t.expect(repainted.brightCount > 40, `${vw}x${vh} Heat/Era strip repaints on canvas immediately after #toast dismiss (${repainted.brightCount} bright px)`);
        }

        // Landscape control: #toast.on:not(.above) keeps railLeftIn animation untouched.
        await setVp(p, 844, 390);
        const landAnim = await p.evaluate(() => {
          setSetting('motion', 'full');
          setSetting('traySide', 'right');
          toast('Frontier Springs · 1832–1878', 'Wooden bathhouses lined the creek.', 4000);
          return getComputedStyle($('toast')).animationName;
        });
        t.equal(landAnim, 'railLeftIn', 'landscape keeps railLeftIn animation intact');
      } finally {
        await setVp(p, origVp.width, origVp.height);
        await t.game('act', 'setting', 'motion', 'system');
      }
    },
  },
];
