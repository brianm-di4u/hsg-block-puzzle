// WF-7 W2-B07 — W2-S4-08 (merged W2-S1-09, W5-S2-09, W5-S3-12, W5-S4-07, W6-S5-20, W6-S1-14):
// Front-load local outcome, metric/unmet Trail goal, and visible Undo cost above the fold on
// short/narrow/large-text/safe-area/landscape viewports; enforce >=100px .grid2 terms (or stack),
// visual scroll overflow cues, unclipped last focus rings, lightbox/Cards focus+scroll restoration,
// secondary hosted Share Score placement, contrast >=4.5:1 / >=3:1, and heat-lesson visibility.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B07_SHOTS_DIR || '';
const CHANNEL = 'hsg-scores-v1';
const GAME = 'block-puzzle';

function checker() {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + i % 9) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function applyViewport(p, w, h, { big = false, theme = 'light', motion = 'reduced', patterns = 'relief', bottomInset = 0 } = {}) {
  await p.setViewportSize({ width: w, height: h });
  await p.evaluate(({ big, theme, motion, patterns, bottomInset }) => {
    $('inset').style.padding = bottomInset ? `6px 8px ${bottomInset}px 8px` : '0';
    setSetting('tipsSeen', true);
    setSetting('bigText', big);
    setSetting('theme', theme);
    setSetting('motion', motion);
    setSetting('patterns', patterns);
    setSetting('sound', false);
    resize(true);
  }, { big, theme, motion, patterns, bottomInset });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function triggerClassic481Loss(t, { undoLeft = 1, skipWait = false } = {}) {
  await t.game('newGame', { mode: 'classic', seed: 8 });
  await t.game('setState', {
    board: checker(),
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    score: 480,
    ptsPlace: 180,
    ptsClear: 300,
    ptsBonus: 0,
    heat: 3,
    bestHeat: 7,
    groups: 12,
    placed: 40,
    undoLeft,
  });
  await t.game('act', 'place', 0, 0, 1);
  if (skipWait) await t.page.keyboard.press('Enter');
  await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
  await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function triggerDailyLoss(t, { pure = true, undoLeft = 1 } = {}) {
  await t.game('newGame', { mode: 'daily', date: '2026-12-12', seed: 12 });
  const b = checker();
  b[2 * 9 + 2] = 7;
  await t.game('setState', {
    board: b,
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    score: 2640,
    ptsPlace: 440,
    ptsClear: 2200,
    ptsBonus: 0,
    heat: 5,
    bestHeat: 9,
    groups: 18,
    placed: 52,
    undoLeft,
    undosUsed: pure ? 0 : 1,
    hintsUsed: 0,
  });
  await t.game('act', 'place', 0, 0, 1);
  await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
  await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function triggerSprings47Win(t) {
  await t.game('newGame', { mode: 'springs', seed: 47 });
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1;
  b[5] = 8;
  await t.game('setState', {
    board: b,
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    springs: 46,
    score: 4200,
    ptsPlace: 800,
    ptsClear: 3400,
    ptsBonus: 0,
    heat: 10,
    bestHeat: 12,
    groups: 34,
    placed: 120,
    undoLeft: 1,
  });
  await t.game('act', 'place', 0, 0, 0);
  await t.page.waitForSelector('#sc-over.on', { timeout: 7000 });
  await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function triggerTrailExhaustedLoss(t) {
  await t.game('newGame', { mode: 'trail', level: 'display-spring' });
  for (const [k, r, c] of [[0, 0, 0], [1, 0, 4], [2, 0, 8]]) {
    await t.game('act', 'place', k, r, c);
  }
  await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
  await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function triggerTrailBlockedLoss(t) {
  await t.game('newGame', { mode: 'trail', level: 'display-spring' });
  const b = checker();
  b[8 * 9 + 4] = 8;
  b[1] = 0;
  await t.game('setState', {
    board: b,
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i3h' }],
    queue: [],
    goal: 'vents',
    undosUsed: 0,
    undoStack: [],
    over: false,
    won: false,
  });
  await t.game('act', 'place', 0, 0, 1);
  await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
  await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function inspectOverModal(p, { isTrail = false, isWin = false, bottomInset = 0 } = {}) {
  return p.evaluate(({ isTrail, isWin, bottomInset }) => {
    const sc = $('sc-over');
    const panel = sc.querySelector('.panel');
    const pb = sc.querySelector('.panel-body');
    const foot = sc.querySelector('.panel-foot');
    const pbR = pb.getBoundingClientRect();
    const panR = panel.getBoundingClientRect();
    const titleR = $('ov-title').getBoundingClientRect();
    const subR = $('ov-sub').getBoundingClientRect();
    const metricEl = isTrail ? $('ov-trail-goal') : $('ov-score-wrap');
    const metricR = metricEl.getBoundingClientRect();
    const recEl = $('ov-recovery');
    const recVis = !!(recEl && !recEl.hidden && getComputedStyle(recEl).display !== 'none' && recEl.textContent.trim().length > 0);
    const recR = recVis ? recEl.getBoundingClientRect() : null;
    const heroEl = $('ov-hero');
    const heroVis = heroEl.classList.contains('on') && getComputedStyle(heroEl).display !== 'none';
    const heroR = heroVis ? heroEl.getBoundingClientRect() : null;
    const undoBtn = $('b-ovundo');
    const undoVis = getComputedStyle(undoBtn).display !== 'none';
    const undoR = undoVis ? undoBtn.getBoundingClientRect() : null;
    const againR = $('b-again').getBoundingClientRect();
    const menuR = $('b-menu1').getBoundingClientRect();
    const trailBtn = $('b-ov-trail');
    const trailVis = getComputedStyle(trailBtn).display !== 'none';
    const trailR = trailVis ? trailBtn.getBoundingClientRect() : null;

    // Inspect .grid2 dt widths (must be >= 100 px or stacked full width, zero vertical letter columns)
    const dts = [...sc.querySelectorAll('#ov-stats dt')];
    const dds = [...sc.querySelectorAll('#ov-stats dd')];
    let minDtW = Infinity, crushedDt = [], clippedCells = [];
    for (let i = 0; i < dts.length; i++) {
      const dr = dts[i].getBoundingClientRect();
      const vr = dds[i]?.getBoundingClientRect();
      if (dr.width < minDtW) minDtW = dr.width;
      const lines = Math.round(dr.height / Math.max(12, parseFloat(getComputedStyle(dts[i]).lineHeight) || 16));
      if (dr.width < 99.5 || lines >= 4) crushedDt.push({ text: dts[i].textContent, w: Math.round(dr.width), lines });
      if (dts[i].scrollWidth > dts[i].clientWidth + 1.5) clippedCells.push('dt:' + dts[i].textContent);
      if (dds[i] && dds[i].scrollWidth > dds[i].clientWidth + 1.5) clippedCells.push('dd:' + dds[i].textContent);
    }

    // Contrast helper (compositing rgba over effective solid panel background)
    const parseRgba = s => {
      const m = (s || '').match(/[\d.]+/g);
      if (!m) return [0, 0, 0, 1];
      return [Number(m[0]), Number(m[1]), Number(m[2]), m.length > 3 ? Number(m[3]) : 1];
    };
    const over = (fg, bg) => {
      const a = fg[3];
      return [fg[0] * a + bg[0] * (1 - a), fg[1] * a + bg[1] * (1 - a), fg[2] * a + bg[2] * (1 - a), 1];
    };
    const lum = c => [c[0], c[1], c[2]].map(v => v / 255).map(v => v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4).reduce((s, v, i) => s + v * [0.2126, 0.7152, 0.0722][i], 0) + 0.05;
    const ratio = (c1, c2) => { const l1 = lum(c1), l2 = lum(c2); return Math.max(l1 / l2, l2 / l1); };
    const panelBg = parseRgba(getComputedStyle(panel).backgroundColor);
    const effBg = el => {
      let cur = el, chain = [];
      while (cur && cur !== panel) { chain.push(parseRgba(getComputedStyle(cur).backgroundColor)); cur = cur.parentElement; }
      let bg = panelBg;
      for (let i = chain.length - 1; i >= 0; i--) bg = over(chain[i], bg);
      return bg;
    };
    const textContrast = el => {
      if (!el || el.hidden || getComputedStyle(el).display === 'none') return 99;
      const bg = effBg(el), fg = over(parseRgba(getComputedStyle(el).color), bg);
      return +ratio(fg, bg).toFixed(2);
    };
    const borderContrast = el => {
      if (!el || el.hidden || getComputedStyle(el).display === 'none') return 99;
      const bg = effBg(el.parentElement || panel), bd = over(parseRgba(getComputedStyle(el).borderTopColor), bg);
      return +ratio(bd, bg).toFixed(2);
    };

    const overflows = pb.scrollHeight > pb.clientHeight + 2;
    const pbPadBottom = parseFloat(getComputedStyle(pb).paddingBottom) || 0;
    const footBtns = [...foot.querySelectorAll('button')].filter(b => getComputedStyle(b).display !== 'none');
    const minCtrl = footBtns.reduce((acc, b) => {
      const r = b.getBoundingClientRect();
      return { w: Math.min(acc.w, r.width), h: Math.min(acc.h, r.height) };
    }, { w: Infinity, h: Infinity });

    return {
      title: $('ov-title').textContent.trim(),
      sub: $('ov-sub').textContent.trim(),
      scoreTxt: $('ov-score').textContent.trim(),
      newTxt: $('ov-new').textContent.trim(),
      eraTxt: $('ov-era').textContent.trim(),
      recTxt: recVis ? recEl.textContent.trim() : '',
      undoTxt: undoVis ? undoBtn.textContent.trim() : '',
      undoCostEl: !!$('ov-undo-cost'),
      undoVis,
      recVis,
      focusId: document.activeElement?.id || '',
      scrollTop: pb.scrollTop,
      overflows,
      canScrollBottom: pb.classList.contains('can-scroll-bottom'),
      canScrollTop: pb.classList.contains('can-scroll-top'),
      pbPadBottom,
      pbTop: pbR.top,
      pbBottom: pbR.bottom,
      titleTop: titleR.top,
      subBottom: subR.bottom,
      metricTop: metricR.top,
      metricBottom: metricR.bottom,
      recBottom: recR ? recR.bottom : null,
      heroTop: heroR ? heroR.top : null,
      panelBottom: panR.bottom,
      innerH: innerHeight,
      safeBottomOk: panR.bottom <= innerHeight - bottomInset + 1.5,
      horizOk: document.documentElement.scrollWidth <= innerWidth + 1 && pb.scrollWidth <= pb.clientWidth + 1.5,
      minCtrlW: +minCtrl.w.toFixed(1),
      minCtrlH: +minCtrl.h.toFixed(1),
      againInView: againR.bottom <= innerHeight - bottomInset + 1.5 && againR.height >= 44,
      menuInView: menuR.bottom <= innerHeight - bottomInset + 1.5 && menuR.height >= 44,
      undoInView: !undoVis || (undoR.bottom <= innerHeight - bottomInset + 1.5 && undoR.height >= 44),
      trailInView: !trailVis || (trailR.bottom <= innerHeight - bottomInset + 1.5 && trailR.height >= 44),
      minDtW: isFinite(minDtW) ? +minDtW.toFixed(1) : 999,
      crushedDt,
      clippedCells,
      shareVis: !$('ov-share-row').hidden && !!$('b-ov-share'),
      shareInFoot: !!foot.querySelector('#b-ov-share'),
      contrasts: {
        title: textContrast($('ov-title')),
        sub: textContrast($('ov-sub')),
        metric: textContrast(isTrail ? $('ov-trail-goal') : $('ov-count')),
        rec: recVis ? textContrast(recEl) : 99,
        undoText: undoVis ? textContrast(undoBtn) : 99,
        undoBorder: undoVis ? borderContrast(undoBtn) : 99,
        again: textContrast($('b-again')),
      },
      descIds: (sc.getAttribute('aria-describedby') || '').trim().split(/\s+/).filter(Boolean),
    };
  }, { isTrail, isWin, bottomInset });
}

export const tests = [
  {
    name: 'W2-S4-08 (tb-w2s4-result-before-story, short_loss_priority, tb_ui_result_first, w5s1_loss_scan, erg-first-loss-read, ui4_frontload_result, cohesion-local-first): all 4 modes front-load cause, metric/goal, and visible Undo cost with >=100px grid2 labels, scroll cues, and contrast across compact/inset/bigText/dark viewports',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };

      try {
        // 1. Classic 481 loss across short 320x480+20 inset, 320x568, 390x844, 430x932, 568x320, 1280x800, normal & bigText, light & dark.
        const classicMatrix = [
          { w: 320, h: 480, big: false, theme: 'light', bottomInset: 20, shot: 's408-classic-320x480-std' },
          { w: 320, h: 480, big: true, theme: 'dark', bottomInset: 20, shot: 's408-classic-320x480-big-dark' },
          { w: 320, h: 568, big: false, theme: 'light', bottomInset: 0, shot: 's408-classic-320x568-std' },
          { w: 320, h: 568, big: true, theme: 'light', bottomInset: 0, shot: 's408-classic-320x568-big' },
          { w: 390, h: 844, big: false, theme: 'light', bottomInset: 0 },
          { w: 430, h: 932, big: true, theme: 'dark', bottomInset: 0 },
          { w: 568, h: 320, big: false, theme: 'light', bottomInset: 0, shot: 's408-classic-568x320-land' },
          { w: 1280, h: 800, big: false, theme: 'light', bottomInset: 0, shot: 's408-classic-1280x800' },
        ];
        for (const cfg of classicMatrix) {
          await applyViewport(p, cfg.w, cfg.h, cfg);
          await triggerClassic481Loss(t, { undoLeft: 1, skipWait: cfg.w === 320 && cfg.h === 480 });
          const m = await inspectOverModal(p, { isTrail: false, bottomInset: cfg.bottomInset });
          const tag = `Classic ${cfg.w}x${cfg.h} big=${cfg.big} ${cfg.theme} ins=${cfg.bottomInset}`;
          t.equal(m.title, 'No room left', `${tag}: cause title`);
          t.equal(m.scoreTxt, '481', `${tag}: exact local score 481`);
          t.equal(m.focusId, 'b-again', `${tag}: initial focus on #b-again`);
          t.equal(m.shareVis, false, `${tag}: no Share Score offline`);
          t.equal(m.descIds, ['ov-score', 'ov-new'], `${tag}: scored aria-describedby preserved`);
          t.expect(m.titleTop >= m.pbTop - 1 && m.metricBottom <= m.pbBottom + 2,
            `${tag}: cause & 481 visible at scrollTop=0 (metricBottom=${Math.round(m.metricBottom)} vs pbBottom=${Math.round(m.pbBottom)})`);
          t.expect(m.undoVis && m.undoCostEl && /\b1\b|left|undo/i.test(m.undoTxt),
            `${tag}: Undo button visibly surfaces remaining count/cost (${m.undoTxt})`);
          t.expect(m.recVis && m.recBottom <= m.pbBottom + 2 && /1.*undo|undo.*1|free/i.test(m.recTxt),
            `${tag}: #ov-recovery shows Undo availability/cost above the fold (${m.recTxt}, recBottom=${Math.round(m.recBottom || 0)} vs pbBottom=${Math.round(m.pbBottom)})`);
          t.expect(m.heroTop == null || m.heroTop >= m.metricBottom - 1, `${tag}: postcard follows primary score`);
          t.expect(m.safeBottomOk && m.againInView && m.menuInView && m.undoInView, `${tag}: footer & panel clear safe area`);
          t.expect(m.minCtrlW >= 44 && m.minCtrlH >= 44, `${tag}: footer buttons >= 44px (${m.minCtrlW}x${m.minCtrlH})`);
          t.expect(m.horizOk, `${tag}: zero horizontal overflow`);
          t.equal(m.crushedDt, [], `${tag}: zero .grid2 vertical letter columns (minDtW=${m.minDtW})`);
          t.equal(m.clippedCells, [], `${tag}: zero clipped .grid2 cells`);
          t.expect(m.pbPadBottom >= 10, `${tag}: bottom padding >= 10px so last focus ring is unclipped (${m.pbPadBottom})`);
          if (m.overflows) {
            t.equal(m.canScrollBottom, true, `${tag}: visual bottom scroll overflow cue active when overflowing`);
          }
          t.expect(m.eraTxt.includes('The Hale (1892–93) is the oldest one still standing.'), `${tag}: intact approved Gilded Spa caption`);
          t.expect(m.contrasts.title >= 4.5 && m.contrasts.sub >= 4.5 && m.contrasts.metric >= 4.5 && m.contrasts.rec >= 4.5 && m.contrasts.undoText >= 4.5 && m.contrasts.again >= 4.5,
            `${tag}: text contrast >= 4.5:1 (${JSON.stringify(m.contrasts)})`);
          t.expect(m.contrasts.undoBorder >= 3.0, `${tag}: Undo button border contrast >= 3:1 (${m.contrasts.undoBorder})`);
          if (cfg.shot) await saveShot(t, cfg.shot);
        }

        // Scroll to bottom on 320x480+20 inset -> verify overflow cue flips, last focus ring unclipped, and lightbox detour restores focus + scrollTop!
        await applyViewport(p, 320, 480, { big: false, theme: 'light', bottomInset: 20 });
        await triggerClassic481Loss(t, { undoLeft: 1 });
        const detour = await p.evaluate(() => {
          const pb = document.querySelector('#sc-over .panel-body');
          const beforeBottom = pb.classList.contains('can-scroll-bottom');
          pb.scrollTop = pb.scrollHeight;
          pb.dispatchEvent(new Event('scroll'));
          const atEndTop = pb.classList.contains('can-scroll-top');
          const atEndBottom = pb.classList.contains('can-scroll-bottom');
          const links = [...pb.querySelectorAll('button')].filter(b => getComputedStyle(b).display !== 'none');
          const lastBtn = links[links.length - 1];
          lastBtn.focus();
          const lr = lastBtn.getBoundingClientRect(), pr = pb.getBoundingClientRect();
          const lastRingClear = lr.bottom <= pr.bottom - 3 && lr.left >= pr.left + 2 && lr.right <= pr.right - 2;
          // Scroll to hero, open lightbox, record scrollTop
          $('ov-hero').scrollIntoView({ block: 'center', behavior: 'auto' });
          const heroScroll = pb.scrollTop;
          $('ov-hero').focus();
          $('ov-hero').click();
          return { beforeBottom, atEndTop, atEndBottom, lastRingClear, heroScroll, lbOn: $('sc-lightbox').classList.contains('on') };
        });
        t.equal([detour.beforeBottom, detour.atEndTop, detour.atEndBottom, detour.lastRingClear, detour.lbOn],
          [true, true, false, true, true],
          '320x480 scroll cues update at bottom, last focus ring is unclipped, and postcard opens lightbox');
        await p.keyboard.press('Escape');
        await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const afterLb = await p.evaluate(() => ({
          lbOn: $('sc-lightbox').classList.contains('on'),
          focusId: document.activeElement?.id || '',
          scrollTop: document.querySelector('#sc-over .panel-body').scrollTop,
        }));
        t.equal([afterLb.lbOn, afterLb.focusId], [false, 'ov-hero'], 'closing lightbox restores focus to #ov-hero');
        t.expect(Math.abs(afterLb.scrollTop - detour.heroScroll) <= 2,
          `closing lightbox restores .panel-body.scrollTop (${afterLb.scrollTop} vs ${detour.heroScroll})`);

        // Single activation of Undo from #sc-over works without gratuitous confirmation or double activation.
        await p.click('#b-ovundo');
        const afterUndo = await t.state();
        t.equal([afterUndo.scene, afterUndo.over, afterUndo.score, afterUndo.undoLeft], ['game', false, 480, 0],
          'single activation of #b-ovundo cleanly restores live game at 480');

        // 2. Daily Soak (Pure Soak eligible -> Undo visibly warns it forfeits Pure Soak; long Daily par never crushes .grid2 dt < 100px).
        await applyViewport(p, 320, 568, { big: true, theme: 'light' });
        await triggerDailyLoss(t, { pure: true, undoLeft: 1 });
        const dm = await inspectOverModal(p, { isTrail: false });
        t.expect(/Pure Soak/i.test(dm.recTxt) && /Pure Soak/i.test(dm.undoTxt),
          `Daily Pure-eligible loss surfaces Pure Soak cost on entry & Undo button (rec="${dm.recTxt}", btn="${dm.undoTxt}")`);
        t.equal(dm.crushedDt, [], `Daily bigText 320px: zero crushed .grid2 labels (minDtW=${dm.minDtW})`);
        t.equal(dm.clippedCells, [], 'Daily bigText 320px: zero clipped .grid2 cells');

        // 3. Springs 47/47 win at 320x480+20 inset & 320x568 bigText: "47" + outcome + score visible above fold, zero crushed .grid2 labels!
        for (const [w, h, big, ins, shot] of [[320, 480, false, 20, 's408-springs-win-320x480'], [320, 568, true, 0, 's408-springs-win-320x568-big']]) {
          await applyViewport(p, w, h, { big, theme: 'light', bottomInset: ins });
          await triggerSprings47Win(t);
          const sm = await inspectOverModal(p, { isTrail: false, isWin: true, bottomInset: ins });
          const tag = `Springs47 ${w}x${h} big=${big}`;
          t.equal(sm.title, 'All 47 springs flowing!', `${tag}: win title`);
          t.expect(/47/.test(sm.title) && /47\s*\/\s*47|all 47/i.test(sm.sub + ' ' + sm.title), `${tag}: 47/47 visible in lead`);
          t.expect(sm.titleTop >= sm.pbTop - 1 && sm.metricBottom <= sm.pbBottom + 2, `${tag}: outcome & score visible at scrollTop=0`);
          t.equal(sm.undoVis, false, `${tag}: win has no Undo`);
          t.equal(sm.crushedDt, [], `${tag}: zero vertical letter columns in .grid2 (minDtW=${sm.minDtW})`);
          t.equal(sm.clippedCells, [], `${tag}: zero clipped cells`);
          t.expect(sm.horizOk && sm.safeBottomOk, `${tag}: fits viewport & safe area`);
          await saveShot(t, shot);
        }

        // 4. Trail exhausted & blocked losses at 320x480+20 inset, 320x568 bigText, 568x320 landscape:
        // goal-only, zero score/Heat/Best, visible Undo star stake, both exhaustion & blockage distinct!
        for (const kind of ['exhausted', 'blocked']) {
          for (const [w, h, big, ins] of [[320, 480, false, 20], [320, 568, true, 0], [568, 320, false, 0]]) {
            await applyViewport(p, w, h, { big, theme: 'light', bottomInset: ins });
            if (kind === 'exhausted') await triggerTrailExhaustedLoss(t);
            else await triggerTrailBlockedLoss(t);
            const tm = await inspectOverModal(p, { isTrail: true, bottomInset: ins });
            const tag = `Trail-${kind} ${w}x${h} big=${big}`;
            t.equal(tm.title, kind === 'exhausted' ? 'Out of pieces' : 'No room left', `${tag}: exact cause title`);
            t.expect(tm.titleTop >= tm.pbTop - 1 && tm.metricBottom <= tm.pbBottom + 2, `${tag}: unmet Trail goal visible at scrollTop=0`);
            t.expect(tm.undoVis && /2★/.test(tm.undoTxt), `${tag}: Trail Undo button visibly shows 2★ cost (${tm.undoTxt})`);
            t.expect(tm.recVis && /2★/.test(tm.recTxt) && tm.recBottom <= tm.pbBottom + 2, `${tag}: #ov-recovery shows 2★ stake above fold`);
            t.equal(tm.scoreTxt, '', `${tag}: zero arcade score`);
            t.equal(tm.newTxt, '', `${tag}: zero Best`);
            t.equal(tm.crushedDt, [], `${tag}: zero crushed .grid2 labels`);
            t.expect(tm.horizOk && tm.safeBottomOk && tm.againInView && tm.undoInView && tm.trailInView && tm.menuInView, `${tag}: all local actions reachable`);
            if (kind === 'exhausted' && w === 320 && h === 480) await saveShot(t, 's408-trail-320x480');
          }
        }

        // 5. Trail #sc-win on 320x480+20 inset & 568x320 landscape: stars + outcome + next destination above fold!
        for (const [w, h, big, ins] of [[320, 480, false, 20], [568, 320, false, 0]]) {
          await applyViewport(p, w, h, { big, theme: 'light', bottomInset: ins });
          await t.game('newGame', { mode: 'trail', level: 'display-spring' });
          await t.game('act', 'place', 0, 8, 3);
          await p.waitForSelector('#sc-win.on', { timeout: 6000 });
          const wm = await p.evaluate(bottomInset => {
            const sc = $('sc-win'), pb = sc.querySelector('.panel-body'), pan = sc.querySelector('.panel');
            const pbR = pb.getBoundingClientRect(), stR = $('win-stars').getBoundingClientRect(), subR = $('win-sub').getBoundingClientRect();
            const nextR = $('b-next').getBoundingClientRect();
            return {
              starsInView: stR.top >= pbR.top - 1 && stR.bottom <= pbR.bottom + 2,
              subStartsInView: subR.top >= pbR.top - 1 && subR.top < pbR.bottom - 12,
              nextOk: nextR.height >= 44 && nextR.bottom <= innerHeight - bottomInset + 1.5,
              panelOk: pan.getBoundingClientRect().bottom <= innerHeight - bottomInset + 1.5,
              overflowCue: pb.scrollHeight <= pb.clientHeight + 2 || pb.classList.contains('can-scroll-bottom'),
            };
          }, ins);
          t.equal([wm.starsInView, wm.subStartsInView, wm.nextOk, wm.panelOk, wm.overflowCue], [true, true, true, true, true],
            `Trail #sc-win ${w}x${h}: stars, summary, next destination & overflow cue clean`);
        }
      } finally {
        await applyViewport(p, origVp.width, origVp.height, { big: false, theme: 'light', motion: 'reduced', bottomInset: 0 });
      }
    },
  },
  {
    name: 'W2-S4-08 (tb-w2s4-result-before-story & s5-visible-consequence): hosted Share Score stays secondary below local result while .panel-foot keeps local recovery; heat lesson preserves 88°F/×2 and grayscale/patterns-off/reduced parity; Cards detour restores scroll+focus',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const baseUrl = p.url();
      const origVp = { width: 1280, height: 800 };

      try {
        // 1. Heat lesson 88°F / ×2 visibility & First Soak sequencing on 320x568 with patterns=off, motion=reduced, grayscale visual parity.
        await p.setViewportSize({ width: 320, height: 568 });
        await p.evaluate(() => {
          localStorage.clear(); loadSave();
          setSetting('patterns', 'off');
          setSetting('motion', 'reduced');
          setSetting('bigText', false);
          setSetting('sound', false);
          SAVE.settings.tipsSeen = false;
          newGame({ mode: 'classic', seed: 321 });
          resize(true);
          const b = Array(81).fill(0);
          for (let c = 0; c < 8; c++) b[c] = 1;
          window.__game.setState({ board: b, score: 480, era: 2, heat: 3, groups: 12, placed: 40, undoLeft: 1, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }] });
        });
        await t.game('act', 'place', 0, 0, 8);
        const heatRead = await p.evaluate(() => {
          const texts = window.__game.act('canvasText').texts.map(x => x.text);
          const tipOn = $('tip').classList.contains('on');
          const awardOn = $('achtoast').classList.contains('on') || $('toast').classList.contains('on');
          return { cur: UI.tip?.cur, tipOn, awardOn, has88: texts.some(s => s.includes('88°')), hasX2: texts.includes('×2.0') };
        });
        t.equal([heatRead.cur, heatRead.tipOn, heatRead.awardOn, heatRead.has88, heatRead.hasX2],
          ['heat', true, false, true, true],
          '88°F and ×2.0 remain unobstructed throughout heat lesson before First Soak drains');

        // Dismiss heat lesson -> First Soak drains cleanly once without click-through, then trigger Classic loss and take Fact cards detour.
        await p.click('#tip-skip');
        const firstSoak = await p.evaluate(() => ({
          achOn: $('achtoast').classList.contains('on'),
          txt: $('achtoast').innerText,
        }));
        t.expect(firstSoak.achOn && /First Soak/.test(firstSoak.txt), 'First Soak drains after heat lesson dismissal');

        // Classic loss with freshly earned era postcard -> click Era postcard link in #ov-stats, return with Back, verify exact focus & scroll restoration!
        await triggerClassic481Loss(t, { undoLeft: 1 });
        const detourStart = await p.evaluate(() => {
          UI.newEras = ['Gilded Spa'];
          fillOver();
          const pb = document.querySelector('#sc-over .panel-body');
          const link = pb.querySelector('.stat-link');
          link.scrollIntoView({ block: 'center', behavior: 'auto' });
          const st = pb.scrollTop;
          link.focus();
          link.click();
          return { st, inCards: S.scene === 'cards' };
        });
        t.equal(detourStart.inCards, true, 'earned postcard stat-link opens Fact cards');
        await p.click('#sc-cards [data-back]');
        await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const detourBack = await p.evaluate(() => ({
          scene: S.scene,
          scrollTop: document.querySelector('#sc-over .panel-body').scrollTop,
          focusIsStatLink: document.activeElement?.classList.contains('stat-link') || false,
        }));
        t.equal([detourBack.scene, detourBack.focusIsStatLink], ['over', true], 'returning from Fact cards restores #sc-over and .stat-link focus');
        t.expect(Math.abs(detourBack.scrollTop - detourStart.st) <= 2,
          `returning from Fact cards preserves scrollTop (${detourBack.scrollTop} vs ${detourStart.st})`);

        // 2. Hosted parent (/play/block-puzzle/) with ready: Share Score appears secondary immediately below lead metric/recovery, NOT in .panel-foot!
        await p.setViewportSize({ width: 320, height: 568 });
        const origin = new URL(baseUrl).origin;
        const hostUrl = new URL('/play/block-puzzle/', origin).href;
        await p.route('**/play/block-puzzle/', route => route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{border:0;margin:0;box-sizing:border-box}html,body,iframe{width:100%;height:100%;display:block}</style></head><body><iframe id="game-frame" title="Game"></iframe></body></html>',
        }));
        await p.goto(hostUrl);
        await p.evaluate(({ url, channel, game }) => {
          const frame = document.getElementById('game-frame');
          frame.src = url;
          window.__sendReady = () => frame.contentWindow.postMessage({ channel, game, type: 'ready' }, location.origin);
        }, { url: baseUrl, channel: CHANNEL, game: GAME });
        const fh = await p.waitForSelector('#game-frame');
        const f = await fh.contentFrame();
        await f.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
        await p.evaluate(() => window.__sendReady());
        await f.evaluate(b => {
          setSetting('tipsSeen', true); setSetting('motion', 'reduced'); setSetting('sound', false);
          newGame({ mode: 'classic', seed: 8 });
          window.__game.setState({ board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, ptsPlace: 180, ptsClear: 300, heat: 3, bestHeat: 7, groups: 12, placed: 40, undoLeft: 1 });
          window.__game.act('place', 0, 0, 1);
        }, checker());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        const hosted = await f.evaluate(() => {
          const pb = document.querySelector('#sc-over .panel-body');
          const foot = document.querySelector('#sc-over .panel-foot');
          const share = $('b-ov-share'), rec = $('ov-recovery'), hero = $('ov-hero');
          const sr = share?.getBoundingClientRect(), rr = rec?.getBoundingClientRect(), hr = hero?.getBoundingClientRect();
          return {
            shareVis: !!share && !$('ov-share-row').hidden,
            shareInFoot: !!foot.querySelector('#b-ov-share'),
            focusId: document.activeElement?.id || '',
            shareAfterLead: !!(sr && rr && sr.top >= rr.bottom - 1),
            shareBeforeHero: !!(sr && hr && sr.bottom <= hr.top + 1),
            shareSizeOk: !!(sr && sr.width >= 44 && sr.height >= 44),
            leadInView: $('ov-score-wrap').getBoundingClientRect().bottom <= pb.getBoundingClientRect().bottom + 2,
          };
        });
        t.equal([hosted.shareVis, hosted.shareInFoot, hosted.focusId, hosted.shareAfterLead, hosted.shareBeforeHero, hosted.shareSizeOk, hosted.leadInView],
          [true, false, 'b-again', true, true, true, true],
          'hosted Share Score sits secondary immediately below lead/recovery and before hero art while .panel-foot keeps local recovery & #b-again focus');
      } finally {
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.goto(baseUrl);
        await p.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
        await applyViewport(p, origVp.width, origVp.height, { big: false, theme: 'light', motion: 'reduced', bottomInset: 0 });
      }
    },
  },
];
