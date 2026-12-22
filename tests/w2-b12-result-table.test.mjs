// WF-7 W2-B12 — W2-S5-07 (merged W2-S3-05, W5-S3-10, W5-S1-15):
// Constrain both .grid2 tracks (>=100px horizontal dt or single-column stack), wrap long .stat-link
// rewards cleanly without letter columns or horizontal overflow, surface .panel-body scroll cues
// across Results/Records/Help/Settings/Cards (clearing at bottom), support keyboard/pad scrolling
// without stealing <select>/<input> field input, and keep 863x256 / 568x320 / 320x568 / desktop readable.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B12_SHOTS_DIR || '';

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

async function applyView(p, w, h, { big = false, theme = 'light', bottomInset = 0 } = {}) {
  await p.setViewportSize({ width: w, height: h });
  await p.evaluate(({ big, theme, bottomInset }) => {
    $('inset').style.padding = bottomInset ? `0px 0px ${bottomInset}px 0px` : '0';
    setSetting('tipsSeen', true);
    setSetting('bigText', big);
    setSetting('theme', theme);
    setSetting('motion', 'reduced');
    setSetting('sound', false);
    resize(true);
  }, { big, theme, bottomInset });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function showSprings47Win(t, { score = 12456890, withLongAwards = true } = {}) {
  await t.game('newGame', { mode: 'springs', seed: 47 });
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1;
  b[5] = 8;
  await t.game('setState', {
    board: b,
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    springs: 46,
    score,
    ptsPlace: 1456890,
    ptsClear: 11000000,
    ptsBonus: 0,
    heat: 12,
    bestHeat: 12,
    groups: 440,
    placed: 220,
    undoLeft: 1,
  });
  await t.game('act', 'place', 0, 0, 0);
  await t.page.waitForSelector('#sc-over.on', { timeout: 7000 });
  if (withLongAwards) {
    await t.page.evaluate(() => {
      UI.earned = ['Every Spring Flowing', 'Boiling Point', 'Four Thousand Years'];
      UI.newCards = ['Water’s age: 4,400 years', 'Three Days Running', 'A Week at the Springs'];
      fillOver();
    });
  }
  await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function showClassicLoss(t, { undoLeft = 1, withLongAwards = true } = {}) {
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
  await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
  if (withLongAwards) {
    await t.page.evaluate(() => {
      UI.newEras = ['Bathhouse Row', 'Roaring Spa Town', 'Mid-Century Resort'];
      UI.newCards = ['Water’s age: 250 years', 'Water’s age: 1,000 years'];
      fillOver();
    });
  }
  await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function showDailySummary(t) {
  await t.game('newGame', { mode: 'daily', date: '2026-12-12', seed: 12 });
  const b = checker();
  b[2 * 9 + 2] = 7;
  await t.game('setState', {
    board: b,
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    score: 5640,
    ptsPlace: 640,
    ptsClear: 5000,
    ptsBonus: 0,
    heat: 8,
    bestHeat: 12,
    groups: 36,
    placed: 82,
    undoLeft: 1,
    undosUsed: 0,
    hintsUsed: 0,
  });
  await t.game('act', 'place', 0, 0, 1);
  await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
  await t.page.evaluate(() => {
    UI.newCards = ['Water’s age: 400 years'];
    fillOver();
  });
  await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function auditGrid2Panel(p, screenId) {
  return p.evaluate(id => {
    const sc = $(id);
    const panel = sc.querySelector('.panel');
    const pb = sc.querySelector('.panel-body');
    const foot = sc.querySelector('.panel-foot');
    const dl = sc.querySelector('dl.grid2');
    const dts = dl ? [...dl.querySelectorAll('dt')] : [];
    const dds = dl ? [...dl.querySelectorAll('dd')] : [];
    const rows = [];
    const bad = [];
    for (let i = 0; i < dts.length; i++) {
      const dr = dts[i].getBoundingClientRect();
      const vr = dds[i] ? dds[i].getBoundingClientRect() : null;
      const sideBySide = !!(vr && Math.abs(dr.top - vr.top) < Math.max(dr.height, vr.height) * 0.8 && vr.left >= dr.right - 2);
      const stacked = !!(vr && vr.top >= dr.bottom - 2);
      const lh = Math.max(12, parseFloat(getComputedStyle(dts[i]).lineHeight) || 16);
      const lines = Math.round(dr.height / lh);
      rows.push({ term: dts[i].textContent, dtW: +dr.width.toFixed(1), ddW: vr ? +vr.width.toFixed(1) : 0, sideBySide, stacked, lines });
      if (sideBySide && dr.width < 99.5) bad.push(`dt<100px:${dts[i].textContent}=${dr.width.toFixed(1)}`);
      if (!sideBySide && !stacked) bad.push(`layout:${dts[i].textContent}`);
      if (lines >= 4) bad.push(`letter-ladder:${dts[i].textContent}(${lines}L,w=${dr.width.toFixed(1)})`);
      if (dts[i].scrollWidth > dts[i].clientWidth + 1.5) bad.push(`dt-clip:${dts[i].textContent}`);
      if (dds[i] && dds[i].scrollWidth > dds[i].clientWidth + 1.5) bad.push(`dd-clip:${dts[i].textContent}`);
    }
    const links = [...sc.querySelectorAll('.stat-link')].map(btn => {
      const r = btn.getBoundingClientRect();
      return {
        text: btn.textContent.trim(),
        w: +r.width.toFixed(1),
        h: +r.height.toFixed(1),
        clipped: btn.scrollWidth > btn.clientWidth + 1.5,
      };
    });
    const pbR = pb.getBoundingClientRect();
    const panR = panel.getBoundingClientRect();
    const footBtns = foot ? [...foot.querySelectorAll('button')].filter(b => getComputedStyle(b).display !== 'none') : [];
    const footOk = footBtns.every(b => {
      const r = b.getBoundingClientRect();
      return r.width >= 44 && r.height >= 44 && r.bottom <= innerHeight + 1.5 && r.right <= innerWidth + 1.5;
    });
    const overflows = pb.scrollHeight > pb.clientHeight + 2;
    return {
      rows,
      bad,
      links,
      overflows,
      canScrollBottom: pb.classList.contains('can-scroll-bottom'),
      canScrollTop: pb.classList.contains('can-scroll-top'),
      horizOverflow: document.documentElement.scrollWidth > innerWidth + 1 || pb.scrollWidth > pb.clientWidth + 1.5,
      panelInView: panR.top >= -1 && panR.bottom <= innerHeight + 1.5,
      pbH: +pbR.height.toFixed(1),
      footOk,
    };
  }, screenId);
}

export const tests = [
  {
    name: 'W2-S5-07 (sight_result_read, basin_result_reading, erg-result-columns): Springs 47/47 win, Classic loss, Daily summary & Records enforce >=100px horizontal dt or stacked rows across 320-430, 568x320, 863x256 & 1280x800 in both text sizes and themes',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      try {
        // 1. Springs 47/47 win across short portrait, 360/375/390/412/430, 568x320, 863x256, 1280x800, light & dark, std & bigText
        const springsCases = [
          { w: 320, h: 568, big: false, theme: 'light', shot: 's507-springs47-320-std-light' },
          { w: 320, h: 568, big: true, theme: 'dark', shot: 's507-springs47-320-big-dark' },
          { w: 360, h: 640, big: false, theme: 'light' },
          { w: 375, h: 667, big: false, theme: 'light' },
          { w: 390, h: 844, big: true, theme: 'dark' },
          { w: 412, h: 915, big: false, theme: 'light' },
          { w: 430, h: 932, big: true, theme: 'light' },
          { w: 568, h: 320, big: false, theme: 'light' },
          { w: 863, h: 256, big: false, theme: 'light', shot: 's507-springs47-863x256-std' },
          { w: 863, h: 256, big: true, theme: 'dark', bottomInset: 21, shot: 's507-springs47-863x256-big' },
          { w: 1280, h: 800, big: false, theme: 'light', shot: 's507-springs47-1280-std' },
          { w: 1280, h: 800, big: true, theme: 'dark' },
        ];
        for (const cfg of springsCases) {
          await applyView(p, cfg.w, cfg.h, cfg);
          await showSprings47Win(t);
          const a = await auditGrid2Panel(p, 'sc-over');
          const lead = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            const pbR = pb.getBoundingClientRect();
            const tR = $('ov-title').getBoundingClientRect();
            const sR = $('ov-score-wrap').getBoundingClientRect();
            return {
              title: $('ov-title').textContent.trim(),
              sub: $('ov-sub').textContent.trim(),
              era: $('ov-era').textContent.trim(),
              statsTxt: $('ov-stats').textContent,
              leadVisible: tR.top >= pbR.top - 1 && sR.bottom <= pbR.bottom + 2,
            };
          });
          const tag = `Springs47 ${cfg.w}x${cfg.h} big=${cfg.big} ${cfg.theme}`;
          t.equal(a.bad, [], `${tag}: zero crushed/ladder/clipped .grid2 rows`);
          t.equal(a.horizOverflow, false, `${tag}: zero horizontal overflow`);
          t.equal(a.panelInView && a.footOk, true, `${tag}: panel and >=44px footer actions stay in viewport`);
          t.expect(lead.leadVisible, `${tag}: outcome and score visible at scrollTop=0`);
          t.expect(/47\s*\/\s*47/.test(lead.sub) && /47\s*\/\s*47/.test(lead.statsTxt), `${tag}: 47 / 47 visible in lead and stats`);
          t.expect(lead.era.includes('All 47 thermal springs are flowing'), `${tag}: full Springs victory caption intact`);
          t.expect(a.links.length >= 1 && a.links.every(l => l.w >= 44 && l.h >= 44 && !l.clipped), `${tag}: wrapped award links >=44x44 and unclipped`);
          if (a.overflows) t.equal(a.canScrollBottom, true, `${tag}: bottom overflow cue active before scroll`);
          if (cfg.shot) await saveShot(t, cfg.shot);
        }

        // 2. Classic loss (with long award links, postcard open/close focus restore) & Daily summary
        for (const cfg of [
          { w: 320, h: 568, big: false, theme: 'light', shot: 's507-classic-320-std' },
          { w: 390, h: 844, big: true, theme: 'dark' },
          { w: 568, h: 320, big: true, theme: 'light' },
          { w: 863, h: 256, big: false, theme: 'light' },
          { w: 1280, h: 800, big: false, theme: 'light' },
        ]) {
          await applyView(p, cfg.w, cfg.h, cfg);
          await showClassicLoss(t);
          const a = await auditGrid2Panel(p, 'sc-over');
          const tag = `ClassicLoss ${cfg.w}x${cfg.h} big=${cfg.big} ${cfg.theme}`;
          t.equal(a.bad, [], `${tag}: zero crushed/ladder/clipped .grid2 rows`);
          t.equal(a.horizOverflow, false, `${tag}: zero horizontal overflow`);
          t.equal(a.panelInView && a.footOk, true, `${tag}: panel and footer in viewport`);
          t.expect(a.links.length >= 2 && a.links.every(l => l.w >= 44 && l.h >= 44 && !l.clipped), `${tag}: all award links >=44x44 and unclipped`);
          if (a.overflows) t.equal(a.canScrollBottom, true, `${tag}: overflow cue shown`);
          if (cfg.shot) await saveShot(t, cfg.shot);
        }

        // Open and close postcard from scrolled Classic loss at 320x568 -> focus returns to #ov-hero
        await applyView(p, 320, 568, { big: false, theme: 'light' });
        await showClassicLoss(t);
        const beforeHero = await p.evaluate(() => {
          const pb = document.querySelector('#sc-over .panel-body');
          $('ov-hero').scrollIntoView({ block: 'center', behavior: 'auto' });
          const st = pb.scrollTop;
          $('ov-hero').focus();
          return st;
        });
        await p.click('#ov-hero');
        await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
        await p.keyboard.press('Escape');
        const afterHero = await p.evaluate(() => ({
          lbOn: $('sc-lightbox').classList.contains('on'),
          activeId: document.activeElement?.id || '',
          scrollTop: document.querySelector('#sc-over .panel-body').scrollTop,
        }));
        t.equal([afterHero.lbOn, afterHero.activeId], [false, 'ov-hero'], 'closing postcard returns focus to #ov-hero');
        t.expect(Math.abs(afterHero.scrollTop - beforeHero) <= 2, 'closing postcard preserves scrollTop');

        // Focus & activate the longest award link at bottom of scrolled Classic loss
        await p.keyboard.press('End');
        const lastLinkInfo = await p.evaluate(() => {
          const pb = document.querySelector('#sc-over .panel-body');
          const links = [...pb.querySelectorAll('.stat-link')];
          const longest = links.reduce((a, b) => (b.textContent.length > a.textContent.length ? b : a), links[0]);
          longest.focus();
          const r = longest.getBoundingClientRect(), pbR = pb.getBoundingClientRect();
          return { text: longest.textContent, visible: r.bottom <= pbR.bottom + 2 && r.top >= pbR.top - 2, w: r.width, h: r.height };
        });
        t.expect(lastLinkInfo.visible && lastLinkInfo.w >= 44 && lastLinkInfo.h >= 44, `longest award link reachable & >=44x44 (${JSON.stringify(lastLinkInfo)})`);
        await p.keyboard.press('Enter');
        t.equal((await t.state()).scene, 'cards', 'activating longest award link via Enter opens Fact cards');
        await p.keyboard.press('Escape');
        t.equal((await t.state()).scene, 'over', 'Escape returns cleanly to result screen');

        // Daily summary & Records in both themes and text sizes
        for (const [w, h, big, theme] of [
          [320, 568, false, 'light'],
          [320, 568, true, 'dark'],
          [390, 844, true, 'light'],
          [1280, 800, false, 'dark'],
        ]) {
          await applyView(p, w, h, { big, theme });
          await showDailySummary(t);
          const da = await auditGrid2Panel(p, 'sc-over');
          t.equal(da.bad, [], `Daily ${w}x${h} big=${big} ${theme}: clean .grid2`);
          t.equal(da.horizOverflow, false, `Daily ${w}x${h} big=${big} ${theme}: zero horizontal overflow`);

          await t.game('scene', 'records');
          await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
          const ra = await auditGrid2Panel(p, 'sc-records');
          t.equal(ra.bad, [], `Records ${w}x${h} big=${big} ${theme}: clean .grid2`);
          t.equal(ra.horizOverflow, false, `Records ${w}x${h} big=${big} ${theme}: zero horizontal overflow`);
          if (ra.overflows) t.equal(ra.canScrollBottom, true, `Records ${w}x${h} big=${big} ${theme}: overflow cue active on open`);
          if (w === 320 && !big && theme === 'light') await saveShot(t, 's507-records-320-std');
        }
      } finally {
        await applyView(p, origVp.width, origVp.height, { big: false, theme: 'light', bottomInset: 0 });
      }
    },
  },
  {
    name: 'W2-S5-07 (w5s1_term_width): keyboard PageDown/PageUp/End/Home scrolls Results, Records, Help & Settings to bottom (clearing overflow cue) without stealing <select> or <input type="range"> field input',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      try {
        await applyView(p, 320, 568, { big: true, theme: 'light' });

        // 1. Results (#sc-over): focus starts on #b-again (footer), PageDown/End scrolls .panel-body to last award & clears .can-scroll-bottom, Home returns to top!
        await showSprings47Win(t);
        const ovInit = await p.evaluate(() => {
          const pb = document.querySelector('#sc-over .panel-body');
          return { activeId: document.activeElement?.id, top: pb.scrollTop, max: pb.scrollHeight - pb.clientHeight, botCue: pb.classList.contains('can-scroll-bottom'), topCue: pb.classList.contains('can-scroll-top') };
        });
        t.expect(ovInit.max > 20 && ovInit.botCue && !ovInit.topCue, `Over starts at top with bottom overflow cue (${JSON.stringify(ovInit)})`);
        await p.keyboard.press('PageDown');
        const ovMid = await p.evaluate(() => {
          const pb = document.querySelector('#sc-over .panel-body');
          return { top: pb.scrollTop, topCue: pb.classList.contains('can-scroll-top') };
        });
        t.expect(ovMid.top > 20 && ovMid.topCue, `PageDown from footer button scrolls Over body (${JSON.stringify(ovMid)})`);
        await p.keyboard.press('End');
        const ovEnd = await p.evaluate(() => {
          const pb = document.querySelector('#sc-over .panel-body');
          return { top: pb.scrollTop, max: pb.scrollHeight - pb.clientHeight, botCue: pb.classList.contains('can-scroll-bottom'), topCue: pb.classList.contains('can-scroll-top') };
        });
        t.expect(ovEnd.top >= ovEnd.max - 2 && !ovEnd.botCue && ovEnd.topCue, `End reaches bottom of Over and clears bottom overflow cue (${JSON.stringify(ovEnd)})`);
        await saveShot(t, 's507-springs47-320-big-scrolled-end');
        await p.keyboard.press('Home');
        const ovBack = await p.evaluate(() => {
          const pb = document.querySelector('#sc-over .panel-body');
          return { top: pb.scrollTop, botCue: pb.classList.contains('can-scroll-bottom'), topCue: pb.classList.contains('can-scroll-top') };
        });
        t.expect(ovBack.top === 0 && ovBack.botCue && !ovBack.topCue, `Home returns Over to top (${JSON.stringify(ovBack)})`);

        // 2. Records, Help, Settings: overflow cue present on open, PageDown & End scroll to bottom & clear cue, Home returns to top.
        for (const sc of ['records', 'help', 'settings']) {
          await t.game('scene', sc);
          await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
          const init = await p.evaluate(id => {
            const pb = document.querySelector(`#${id} .panel-body`);
            return { top: pb.scrollTop, max: pb.scrollHeight - pb.clientHeight, botCue: pb.classList.contains('can-scroll-bottom'), topCue: pb.classList.contains('can-scroll-top') };
          }, 'sc-' + sc);
          t.expect(init.top === 0 && init.max > 20 && init.botCue && !init.topCue, `${sc} opens at top with bottom overflow cue (${JSON.stringify(init)})`);
          await p.keyboard.press('PageDown');
          const mid = await p.evaluate(id => document.querySelector(`#${id} .panel-body`).scrollTop, 'sc-' + sc);
          t.expect(mid > 20, `${sc}: PageDown from header Close button scrolls body (scrollTop=${mid})`);
          await p.keyboard.press('End');
          const end = await p.evaluate(id => {
            const pb = document.querySelector(`#${id} .panel-body`);
            return { top: pb.scrollTop, max: pb.scrollHeight - pb.clientHeight, botCue: pb.classList.contains('can-scroll-bottom'), topCue: pb.classList.contains('can-scroll-top') };
          }, 'sc-' + sc);
          t.expect(end.top >= end.max - 2 && !end.botCue && end.topCue, `${sc}: End reaches bottom and clears bottom overflow cue (${JSON.stringify(end)})`);
          await p.keyboard.press('PageUp');
          const up = await p.evaluate(id => document.querySelector(`#${id} .panel-body`).scrollTop, 'sc-' + sc);
          t.expect(up < end.top, `${sc}: PageUp scrolls back upward (${up} < ${end.top})`);
          await p.keyboard.press('Home');
          const home = await p.evaluate(id => document.querySelector(`#${id} .panel-body`).scrollTop, 'sc-' + sc);
          t.equal(home, 0, `${sc}: Home returns to top`);
        }

        // 3. Field guard in Settings: ArrowDown / PageDown / End / Home on <select> and <input type="range"> MUST NOT be stolen by modal scrolling!
        await t.game('scene', 'settings');
        await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        const selectNotStolen = await p.evaluate(() => {
          const pb = document.querySelector('#sc-settings .panel-body');
          const sel = $('s-difficulty');
          sel.focus();
          pb.scrollTop = 0;
          const ev = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
          sel.dispatchEvent(ev);
          return { prevented: ev.defaultPrevented, scrollTop: pb.scrollTop };
        });
        t.equal([selectNotStolen.prevented, selectNotStolen.scrollTop], [false, 0], '<select> ArrowDown is NOT stolen by modal keyboard scrolling');

        const rangeNotStolen = await p.evaluate(() => {
          const pb = document.querySelector('#sc-settings .panel-body');
          const rng = $('s-volume');
          rng.focus();
          const stBefore = pb.scrollTop;
          const ev = new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true, cancelable: true });
          rng.dispatchEvent(ev);
          return { prevented: ev.defaultPrevented, delta: Math.abs(pb.scrollTop - stBefore) };
        });
        t.equal([rangeNotStolen.prevented, rangeNotStolen.delta], [false, 0], '<input type="range"> ArrowUp is NOT stolen by modal keyboard scrolling');

        // 4. Cards filter toggle refreshes scroll cue immediately (e.g. All -> Water -> All)
        await t.game('scene', 'cards');
        await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
        await p.click('#ctab-water');
        const waterCue = await p.evaluate(() => {
          const pb = document.querySelector('#sc-cards .panel-body');
          const max = pb.scrollHeight - pb.clientHeight;
          return { top: pb.scrollTop, max, botCue: pb.classList.contains('can-scroll-bottom'), expected: max > 2 };
        });
        t.equal([waterCue.top, waterCue.botCue], [0, waterCue.expected], 'Cards filter updates scroll cue accurately');

        // 5. Short landscape 863x256 with bigText: Cards, Records, Help, Settings keep visible content body + exit
        await applyView(p, 863, 256, { big: true, theme: 'light', bottomInset: 21 });
        for (const sc of ['records', 'help', 'settings', 'cards']) {
          await t.game('scene', sc);
          await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
          const m = await p.evaluate(id => {
            const scEl = $(id), pb = scEl.querySelector('.panel-body'), pan = scEl.querySelector('.panel'), foot = scEl.querySelector('.panel-foot');
            const pbR = pb.getBoundingClientRect(), panR = pan.getBoundingClientRect(), footBtn = foot?.querySelector('button');
            return {
              pbH: +pbR.height.toFixed(1),
              panBot: +panR.bottom.toFixed(1),
              footH: footBtn ? +footBtn.getBoundingClientRect().height.toFixed(1) : 0,
              horiz: document.documentElement.scrollWidth > innerWidth + 1 || pb.scrollWidth > pb.clientWidth + 1.5,
            };
          }, 'sc-' + sc);
          t.expect(m.pbH >= 48 && m.panBot <= 256 - 21 + 2 && m.footH >= 44 && !m.horiz,
            `863x256+21inset bigText ${sc} exposes scrollable body & >=44px exit (${JSON.stringify(m)})`);
        }
      } finally {
        await applyView(p, origVp.width, origVp.height, { big: false, theme: 'light', bottomInset: 0 });
      }
    },
  },
];
