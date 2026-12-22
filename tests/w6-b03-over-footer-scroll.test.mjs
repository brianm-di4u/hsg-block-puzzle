// WF-7 Wave 6, Batch W6-B03 — W6-S4-03 (merged W6-S2-03, W6-S1-04, W6-S5-02):
// Compact Game Over #b-ovundo footer (<=60px desktop, <=108px sticky footer on 320x568, >=45px targets,
// 0 truncation across Classic/Daily Pure Soak/Trail), preserve .ov-hero >= 86px (CD-WF6-10/CD-WF6-17),
// promote earned card/Goal/Daily CTA discovery rows ahead of secondary accounting rows so 1280x800 renders
// zero bisected CTAs and 390x844/320x568 surface #ov-era/#ov-tip cleanly, and provide system-dark
// (@media prefers-color-scheme: dark) foreground edge-fade scroll cues on .panel-body.can-scroll-*.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B03_OUT || '';

function checkerBoard() {
  const b = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s4-03', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function triggerClassicOver(t, { score = 480, ptsPlace = 180, ptsClear = 300, groups = 12, placed = 40, heat = 3, bestHeat = 7, undoLeft = 1, newEras = [], newCards = [], earned = [], prevBest = 0 } = {}) {
  await t.page.evaluate((pb) => {
    localStorage.clear();
    loadSave();
    setSetting('tipsSeen', true);
    setSetting('motion', 'reduced');
    setSetting('sound', false);
    if (pb > 0) {
      SAVE.best.classic = pb;
      if (SAVE.best.diff?.standard) SAVE.best.diff.standard.classic = pb;
      persist();
    }
  }, prevBest);
  await t.game('newGame', { mode: 'classic', seed: 8 });
  await t.game('setState', {
    board: checkerBoard(),
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    score, ptsPlace, ptsClear, ptsBonus: 0,
    groups, bestG: 1, placed, heat, bestHeat, undoLeft,
  });
  if (newEras.length || newCards.length || earned.length) {
    await t.page.evaluate(([ne, nc, ea]) => {
      if (ne.length) UI.newEras = ne.slice();
      if (nc.length) UI.newCards = nc.slice();
      if (ea.length) UI.earned = ea.slice();
    }, [newEras, newCards, earned]);
  }
  const res = await t.game('act', 'place', 0, 0, 1);
  t.equal(res.ok, true, 'final o1 placement succeeds');
  await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
  if (newEras.length || newCards.length || earned.length) {
    await t.page.evaluate(([ne, nc, ea]) => {
      if (ne.length) UI.newEras = ne.slice();
      if (nc.length) UI.newCards = nc.slice();
      if (ea.length) UI.earned = ea.slice();
      fillOver(true);
    }, [newEras, newCards, earned]);
  }
  await t.waitFrames(2);
}

async function triggerDailyPureOver(t) {
  await t.page.evaluate(() => {
    localStorage.clear();
    loadSave();
    setSetting('tipsSeen', true);
    setSetting('motion', 'reduced');
    setSetting('sound', false);
  });
  await t.game('newGame', { mode: 'daily', date: '2026-12-21', seed: 21 });
  const b = checkerBoard();
  b[2 * 9 + 2] = 7;
  await t.game('setState', {
    board: b,
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    score: 2640, ptsPlace: 440, ptsClear: 2200, ptsBonus: 0,
    groups: 18, placed: 52, heat: 5, bestHeat: 9, undoLeft: 1, undosUsed: 0, hintsUsed: 0,
  });
  const res = await t.game('act', 'place', 0, 0, 1);
  t.equal(res.ok, true, 'Daily Pure Soak final o1 placement succeeds');
  await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
  await t.waitFrames(2);
}

async function measureFooter(p) {
  return p.evaluate(() => {
    const sc = $('sc-over');
    const pb = sc.querySelector('.panel-body');
    const foot = sc.querySelector('.panel-foot');
    const undo = $('b-ovundo');
    const cost = $('ov-undo-cost');
    const hero = $('ov-hero');
    const footR = foot.getBoundingClientRect();
    const btns = [...foot.querySelectorAll('button')]
      .filter(b => getComputedStyle(b).display !== 'none')
      .map(b => {
        const r = b.getBoundingClientRect();
        const cs = getComputedStyle(b);
        return {
          id: b.id,
          text: b.textContent.replace(/\s+/g, ' ').trim(),
          w: +r.width.toFixed(2),
          h: +r.height.toFixed(2),
          top: +r.top.toFixed(2),
          bottom: +r.bottom.toFixed(2),
          truncX: b.scrollWidth > b.clientWidth + 1.5,
          truncY: b.scrollHeight > b.clientHeight + 1.5,
          flexWrap: cs.flexWrap,
        };
      });
    const undoBtn = btns.find(b => b.id === 'b-ovundo') || null;
    const undoTxtEl = undo.querySelector('.undo-txt');
    let undoLines = 0;
    if (undoBtn) {
      const r = undo.getBoundingClientRect();
      const lh = parseFloat(getComputedStyle(undoTxtEl || undo).lineHeight) || 18;
      undoLines = Math.round((r.height - 12) / lh);
    }
    return {
      vw: innerWidth,
      vh: innerHeight,
      footH: +footR.height.toFixed(2),
      footTop: +footR.top.toFixed(2),
      footBottom: +footR.bottom.toFixed(2),
      pbBottom: +pb.getBoundingClientRect().bottom.toFixed(2),
      heroH: +hero.getBoundingClientRect().height.toFixed(2),
      undoBtn,
      undoCostText: cost ? cost.textContent.trim() : '',
      undoLines,
      btns,
      docOverflowX: document.documentElement.scrollWidth - innerWidth,
    };
  });
}

export const tests = [
  {
    name: 'W6-S4-03 (gameover_footer_compact_and_scroll_cue_visible & sc_over_footer_compact_with_undo): compact #b-ovundo footer on 1280x800 and 320x568 across Classic/Daily/Trail plus system-dark foreground scroll cues',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = p.viewportSize();

      try {
        if (mobile) await p.setViewportSize({ width: 320, height: 568 });

        // 1. Classic Game Over with Undo available (1 left)
        await triggerClassicOver(t, { undoLeft: 1, earned: ['Gilded Spa'] });
        const cl = await measureFooter(p);
        await saveShot(t, mobile ? 'over-classic-320x568-light' : 'over-classic-1280x800-light');

        t.expect(!!cl.undoBtn, `${t.viewport} Classic: #b-ovundo is visible`);
        t.expect(cl.heroH >= 85.5, `${t.viewport} Classic: .ov-hero preserved >= 86px (CD-WF6-17, got ${cl.heroH})`);
        t.expect(cl.undoCostText === '(1 left)' && /Undo last move/.test(cl.undoBtn.text) && /1 left/.test(cl.undoBtn.text),
          `${t.viewport} Classic: full Undo count disclosure preserved ("${cl.undoBtn.text}")`);
        t.expect(cl.docOverflowX <= 0, `${t.viewport} Classic: zero horizontal overflow`);
        for (const b of cl.btns) {
          t.expect(b.h >= 44.5 && b.h <= (mobile ? 64 : 60),
            `${t.viewport} Classic #${b.id}: height ${b.h}px within [45, ${mobile ? 64 : 60}]`);
          t.equal([b.truncX, b.truncY], [false, false], `${t.viewport} Classic #${b.id}: zero text truncation`);
        }
        if (!mobile) {
          t.expect(cl.undoBtn.h <= 60 && cl.undoLines <= 2,
            `desktop Classic #b-ovundo <= 60px & <= 2 lines (h=${cl.undoBtn.h}, lines=${cl.undoLines})`);
          t.expect(cl.footH <= 76, `desktop Classic .panel-foot stays compact single-row (footH=${cl.footH})`);
        } else {
          t.expect(cl.footH <= 108, `320x568 Classic .panel-foot <= 108px (got ${cl.footH})`);
        }

        // 2. Daily Soak Pure Soak eligible loss (longest Undo disclosure "(no Pure Soak)")
        await triggerDailyPureOver(t);
        const dl = await measureFooter(p);
        await saveShot(t, mobile ? 'over-daily-pure-320x568-light' : 'over-daily-pure-1280x800-light');

        t.expect(!!dl.undoBtn && /no Pure Soak/i.test(dl.undoBtn.text),
          `${t.viewport} Daily Pure: Undo button keeps "(no Pure Soak)" disclosure ("${dl.undoBtn?.text}")`);
        for (const b of dl.btns) {
          t.expect(b.h >= 44.5 && b.h <= (mobile ? 64 : 60),
            `${t.viewport} Daily #${b.id}: height ${b.h}px within [45, ${mobile ? 64 : 60}]`);
          t.equal([b.truncX, b.truncY], [false, false], `${t.viewport} Daily #${b.id}: zero text truncation`);
        }
        if (!mobile) {
          t.expect(dl.undoBtn.h <= 60, `desktop Daily Pure #b-ovundo <= 60px (got ${dl.undoBtn.h})`);
        } else {
          t.expect(dl.footH <= 108, `320x568 Daily Pure .panel-foot <= 108px (got ${dl.footH})`);
        }

        // 2b. Spring Trail loss (2★ Undo disclosure with 4 footer actions)
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        for (const [k, r, c] of [[0, 0, 0], [1, 0, 4], [2, 0, 8]]) {
          t.equal((await t.game('act', 'place', k, r, c)).ok, true, `${t.viewport} Trail slot ${k}`);
        }
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        await t.waitFrames(2);
        const tl = await measureFooter(p);
        t.expect(!!tl.undoBtn && /2★/.test(tl.undoBtn.text),
          `${t.viewport} Trail loss: Undo button keeps "(2★)" disclosure ("${tl.undoBtn?.text}")`);
        for (const b of tl.btns) {
          t.expect(b.h >= 44.5 && b.h <= (mobile ? 64 : 60),
            `${t.viewport} Trail #${b.id}: height ${b.h}px within [45, ${mobile ? 64 : 60}]`);
          t.equal([b.truncX, b.truncY], [false, false], `${t.viewport} Trail #${b.id}: zero text truncation`);
        }

        // 3. Light & System-Dark (@media prefers-color-scheme: dark with theme='system') foreground scroll-edge cues on #sc-settings
        await p.evaluate(() => {
          setSetting('theme', 'system');
          showScene('settings');
        });
        await p.waitForSelector('#sc-settings.on', { timeout: 4000 });
        await t.waitFrames(2);

        const readScrollCue = async () => p.evaluate(() => {
          const pb = document.querySelector('#sc-settings .panel-body');
          const cs = getComputedStyle(pb);
          const rootCs = getComputedStyle(document.documentElement);
          return {
            overflows: pb.scrollHeight > pb.clientHeight + 2,
            canBottom: pb.classList.contains('can-scroll-bottom'),
            canTop: pb.classList.contains('can-scroll-top'),
            boxShadow: cs.boxShadow,
            maskImage: cs.maskImage || cs.webkitMaskImage || 'none',
            scrollShadowVar: rootCs.getPropertyValue('--scroll-shadow').trim(),
            scrollRimVar: rootCs.getPropertyValue('--scroll-rim').trim(),
            themeClasses: [...document.documentElement.classList].filter(c => c.startsWith('theme-')),
          };
        });

        await p.emulateMedia({ colorScheme: 'light' });
        await t.waitFrames(2);
        const cueLight = await readScrollCue();
        t.equal([cueLight.overflows, cueLight.canBottom], [true, true], `${t.viewport} Settings Light: overflows with .can-scroll-bottom`);
        t.expect(/linear-gradient/i.test(cueLight.maskImage), `${t.viewport} Settings Light: foreground edge fade mask active (${cueLight.maskImage})`);
        await saveShot(t, mobile ? 'settings-scroll-320x568-light' : 'settings-scroll-1280x800-light');

        // System-dark: theme='system' (no .theme-dark class!) + OS prefers-color-scheme: dark
        await p.emulateMedia({ colorScheme: 'dark' });
        await t.waitFrames(2);
        const cueSysDark = await readScrollCue();
        await saveShot(t, mobile ? 'settings-scroll-320x568-sysdark' : 'settings-scroll-1280x800-sysdark');

        // Compare against explicit theme='dark' to confirm exact parity!
        await p.evaluate(() => setSetting('theme', 'dark'));
        await t.waitFrames(2);
        const cueExpDark = await readScrollCue();

        t.equal(cueSysDark.themeClasses, [], `${t.viewport} Settings System-Dark: uses theme='system' without .theme-dark class`);
        t.equal([cueSysDark.overflows, cueSysDark.canBottom], [true, true], `${t.viewport} Settings System-Dark: overflows with .can-scroll-bottom`);
        t.expect(/linear-gradient/i.test(cueSysDark.maskImage), `${t.viewport} Settings System-Dark: foreground edge fade mask active (${cueSysDark.maskImage})`);
        t.equal(cueSysDark.boxShadow, cueExpDark.boxShadow,
          `${t.viewport} Settings System-Dark boxShadow matches explicit .theme-dark (sys="${cueSysDark.boxShadow}" vs exp="${cueExpDark.boxShadow}")`);
        t.expect(cueSysDark.boxShadow !== cueLight.boxShadow,
          `${t.viewport} Settings System-Dark boxShadow differs from Light theme (sys="${cueSysDark.boxShadow}" vs light="${cueLight.boxShadow}")`);
        t.expect(/232,\s*201,\s*116/.test(cueSysDark.boxShadow),
          `${t.viewport} Settings System-Dark displays warm brass rim rgba(232,201,116,...) (${cueSysDark.boxShadow})`);

        // Scroll to bottom -> .can-scroll-bottom clears & foreground bottom mask clears cleanly!
        await p.evaluate(() => {
          const pb = document.querySelector('#sc-settings .panel-body');
          pb.scrollTop = pb.scrollHeight;
          pb.dispatchEvent(new Event('scroll'));
        });
        await t.waitFrames(1);
        const cueAtEnd = await readScrollCue();
        t.equal([cueAtEnd.canBottom, cueAtEnd.canTop], [false, true], `${t.viewport} Settings scrolled to bottom: .can-scroll-bottom clears, .can-scroll-top activates`);
      } finally {
        await p.emulateMedia({ colorScheme: 'light' });
        await p.evaluate(() => setSetting('theme', 'light'));
        if (origVp) await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W6-S4-03 (over_desktop_discovery_above_fold, over_mobile_tip_visible & w6_s1_04_gameover_unclipped_cta_and_award_priority): earned card links, Goals, and Daily CTA promote ahead of secondary accounting with zero desktop slicing and clean mobile tip/stats visibility',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = p.viewportSize();

      try {
        const checkLayout = async (tag, vp) => {
          if (vp) await p.setViewportSize(vp);
          await triggerClassicOver(t, {
            score: 480, ptsPlace: 180, ptsClear: 300,
            groups: 12, placed: 40, heat: 3, bestHeat: 7, undoLeft: 1,
            newEras: ['Gilded Spa'],
            earned: ['First Soak', 'Gilded Spa'],
            prevBest: 600,
          });
          await saveShot(t, `over-discovery-${tag}`);

          const m = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            const pbR = pb.getBoundingClientRect();
            const scoreR = $('ov-score-wrap').getBoundingClientRect();
            const newR = $('ov-new').getBoundingClientRect();
            const recR = $('ov-recovery').getBoundingClientRect();
            const heroR = $('ov-hero').getBoundingClientRect();
            const eraR = $('ov-era').getBoundingClientRect();
            const tipEl = $('ov-tip');
            const tipR = tipEl.getBoundingClientRect();
            const rows = [...document.querySelectorAll('#ov-stats dt')].map((dt, idx) => {
              const dd = dt.nextElementSibling;
              const link = dd ? dd.querySelector('button.stat-link') : null;
              const dtr = dt.getBoundingClientRect();
              const ddr = dd ? dd.getBoundingClientRect() : dtr;
              const lr = link ? link.getBoundingClientRect() : null;
              return {
                idx,
                key: dt.textContent.trim(),
                val: dd ? dd.textContent.trim() : '',
                linkKey: link?.dataset?.linkKey || '',
                top: +Math.min(dtr.top, ddr.top).toFixed(2),
                bottom: +Math.max(dtr.bottom, ddr.bottom).toFixed(2),
                linkTop: lr ? +lr.top.toFixed(2) : null,
                linkBottom: lr ? +lr.bottom.toFixed(2) : null,
              };
            });
            // Check for any partially clipped (sliced) actionable stat-link at the bottom fold boundary
            const slicedLinks = rows.filter(r => r.linkKey && r.linkTop < pbR.bottom - 1 && r.linkBottom > pbR.bottom + 1);
            // Also check any row text sliced mid-glyph at the fold boundary on desktop
            const slicedRows = rows.filter(r => r.top < pbR.bottom - 1 && r.bottom > pbR.bottom + 1);
            return {
              scrollTop: pb.scrollTop,
              pbTop: +pbR.top.toFixed(2),
              pbBottom: +pbR.bottom.toFixed(2),
              scoreTop: +scoreR.top.toFixed(2),
              scoreBottom: +scoreR.bottom.toFixed(2),
              newBottom: +newR.bottom.toFixed(2),
              recBottom: +recR.bottom.toFixed(2),
              heroTop: +heroR.top.toFixed(2),
              heroH: +heroR.height.toFixed(2),
              eraTop: +eraR.top.toFixed(2),
              eraBottom: +eraR.bottom.toFixed(2),
              tipText: tipEl.textContent.trim(),
              tipTop: +tipR.top.toFixed(2),
              tipBottom: +tipR.bottom.toFixed(2),
              rows,
              slicedLinks,
              slicedRows,
            };
          });

          t.equal(m.scrollTop, 0, `${tag}: starts at scrollTop 0 (CD-WF5-01)`);
          t.expect(m.heroTop >= m.scoreBottom - 1 && m.heroTop >= m.recBottom - 1,
            `${tag}: #ov-score/#ov-recovery remain above #ov-hero (CD-WF2-14)`);
          t.expect(m.heroH >= 85.5, `${tag}: .ov-hero >= 86px (got ${m.heroH})`);
          // Intact overTip() numeric base-vs-heated teaching tokens (CD-WF6-10)
          t.expect(/72\s+base/i.test(m.tipText) && /18\b[^.]*base/i.test(m.tipText) && /\b108\b/.test(m.tipText) && /\b23\b/.test(m.tipText),
            `${tag}: overTip() numeric tokens intact ("${m.tipText}")`);

          // Discovery priority: Era postcard collected, Goals earned, Daily Soak ALL precede secondary accounting rows!
          const idxOf = k => m.rows.findIndex(r => r.key === k);
          const eraCardIdx = idxOf('Era postcard collected');
          const goalsIdx = idxOf('Goals earned');
          const dailyIdx = idxOf('Daily Soak');
          const ptsPlaceIdx = idxOf('Points from placing');
          const piecesIdx = idxOf('Pieces placed');
          const shortIdx = idxOf('Short of best by');
          t.expect(eraCardIdx >= 0 && goalsIdx >= 0 && dailyIdx >= 0,
            `${tag}: earned Era postcard, Goals earned, and Daily Soak rows present`);
          t.expect(ptsPlaceIdx >= 0 && piecesIdx >= 0 && shortIdx >= 0,
            `${tag}: secondary accounting rows retained`);
          const maxDiscIdx = Math.max(eraCardIdx, goalsIdx, dailyIdx);
          const minSecIdx = Math.min(ptsPlaceIdx, piecesIdx, shortIdx);
          t.expect(maxDiscIdx < minSecIdx,
            `${tag}: discovery rows (max idx ${maxDiscIdx}) precede secondary accounting rows (min idx ${minSecIdx})`);
          t.expect(eraCardIdx < dailyIdx, `${tag}: Era postcard .stat-link stays first ahead of Daily Soak CTA`);

          if (tag === '1280x800') {
            const eraCard = m.rows[eraCardIdx];
            const dailyRow = m.rows[dailyIdx];
            const goalsRow = m.rows[goalsIdx];
            t.expect(m.tipBottom <= m.pbBottom + 1, `${tag}: #ov-tip completely above fold (${m.tipBottom} <= ${m.pbBottom})`);
            t.expect(eraCard.linkBottom <= m.pbBottom + 1,
              `${tag}: earned Era postcard link completely inside .panel-body (${eraCard.linkBottom} <= ${m.pbBottom})`);
            t.expect(goalsRow.bottom <= m.pbBottom + 1,
              `${tag}: Goals earned row completely inside .panel-body (${goalsRow.bottom} <= ${m.pbBottom})`);
            t.expect(dailyRow.linkBottom <= m.pbBottom + 1,
              `${tag}: Daily Soak 'Play today’s board →' completely inside .panel-body (${dailyRow.linkBottom} <= ${m.pbBottom})`);
            t.equal(m.slicedLinks, [], `${tag}: zero horizontally bisected stat-link buttons at fold`);
          } else if (tag === '390x844') {
            t.expect(m.tipTop >= m.pbTop - 1 && m.tipBottom <= m.pbBottom + 1,
              `${tag}: #ov-tip completely above fold (${m.tipTop}..${m.tipBottom} inside ${m.pbTop}..${m.pbBottom})`);
            t.equal(m.slicedLinks, [], `${tag}: zero half-clipped actionable stat-link buttons at 390x844 fold boundary (${JSON.stringify(m.slicedLinks)})`);
          } else if (tag === '320x568') {
            t.expect(m.eraBottom <= m.pbBottom + 1,
              `${tag}: #ov-era fits cleanly above 320x568 fold (${m.eraBottom} <= ${m.pbBottom})`);
            t.expect(m.tipTop < m.pbBottom - 10,
              `${tag}: #ov-tip starts visibly above 320x568 fold (tipTop=${m.tipTop} < pbBottom=${m.pbBottom})`);
          }
        };

        if (!mobile) {
          await checkLayout('1280x800', { width: 1280, height: 800 });
        } else {
          await checkLayout('390x844', { width: 390, height: 844 });
          await checkLayout('320x568', { width: 320, height: 568 });
        }
      } finally {
        if (origVp) await p.setViewportSize(origVp);
      }
    },
  },
];
