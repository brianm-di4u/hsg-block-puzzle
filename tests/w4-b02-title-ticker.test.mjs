// WF-7 W4-B02 — W2-S5-04 (merged W5-S1-24, W5-S5-22):
// Make the title fact look actionable at rest across desktop and small phones (320x568 normal & bigText):
// - Persistent visible "Next fact" cue outside dedicated #ticker-text span with clean accessible action name
//   and separated button textContent, keeping exact approved TICKER[] strings verbatim and Play Classic dominant.
// - Full approved text + Next-fact cue readable without clipping or panel overflow on 320x568 and desktop.
// - Each tap/click or Enter/Space advances exactly one approved fact through a complete 14-fact cycle,
//   announces it once, retains focus, and stays silent (0 AudioContext wake, 0 CUE_LOG/HEARD_LOG) when muted
//   while preserving the soft optional click when unmuted.
// - Zero automatic rotation under reduced motion, focus, hover, or modal coverage; modal transitions during
//   an in-flight swap never orphan tickerPending or leave #ticker-text stuck invisible (opacity 0).
import fs from 'node:fs';
import path from 'node:path';

const KEY = 'hs-thermal-blocks-v1';
const RUN = 'hs-thermal-blocks-runs-v1';
const OUT_DIR = process.env.W4_B02_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function writeTrace(t, name, payload) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'traces');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}-${t.viewport}.json`), JSON.stringify(payload, null, 2));
}

function parseRgb(str) {
  const m = str && str.match(/rgba?\(([^)]+)\)/);
  if (!m) return [0, 0, 0];
  const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return [parts[0] || 0, parts[1] || 0, parts[2] || 0];
}

function luminance([r, g, b]) {
  const f = c => {
    const v = c / 255;
    return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(a, b) {
  const l1 = luminance(a), l2 = luminance(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

async function seedTitle(page, { motion = 'reduced', sound = true, sfx = true, theme = 'light', bigText = false, returning = false } = {}) {
  await page.evaluate(([k, rk, opts]) => {
    localStorage.removeItem(k);
    localStorage.removeItem(rk);
    const sv = defaultSave();
    sv.settings.motion = opts.motion;
    sv.settings.sound = opts.sound;
    sv.settings.sfx = opts.sfx;
    sv.settings.theme = opts.theme;
    sv.settings.bigText = opts.bigText;
    sv.settings.tipsSeen = true;
    if (opts.returning) {
      sv.resume = Object.assign(snapshot(), {
        mode: 'classic', score: 320, placed: 5, over: false,
        tray: [{ id: 'o1' }, { id: 'o4' }, null], undoStack: [],
      });
    }
    localStorage.setItem(k, JSON.stringify(sv));
  }, [KEY, RUN, { motion, sound, sfx, theme, bigText, returning }]);
}

async function inspectTicker(page) {
  return page.evaluate(() => {
    const btn = $('ticker'), tx = $('ticker-text'), cue = btn.querySelector('.ticker-cue');
    const panel = document.querySelector('#sc-title .panel');
    const brand = document.querySelector('#sc-title .brand');
    const mainCta = $('cta-row').classList.contains('returning') ? $('b-continue') : $('b-classic');
    const br = btn.getBoundingClientRect();
    const txr = tx.getBoundingClientRect();
    const cuer = cue ? cue.getBoundingClientRect() : null;
    const pr = panel.getBoundingClientRect();
    const brandR = brand.getBoundingClientRect();
    const ctaR = mainCta.getBoundingClientRect();
    const bCs = getComputedStyle(btn);
    const txCs = getComputedStyle(tx);
    const cueCs = cue ? getComputedStyle(cue) : null;
    const pCs = getComputedStyle(panel);
    const ctaCs = getComputedStyle(mainCta);
    const visibleActions = [...panel.querySelectorAll('button')].filter(b => b.getClientRects().length > 0).map(b => {
      const r = b.getBoundingClientRect();
      return {
        id: b.id || b.dataset.mode || b.dataset.go || '',
        w: +r.width.toFixed(1),
        h: +r.height.toFixed(1),
        top: +r.top.toFixed(1),
        bottom: +r.bottom.toFixed(1),
        insidePanel: r.top >= pr.top - 1 && r.bottom <= pr.bottom + 1,
        insideVp: r.top >= -1 && r.bottom <= innerHeight + 1 && r.left >= -1 && r.right <= innerWidth + 1,
      };
    });
    return {
      vw: innerWidth,
      vh: innerHeight,
      tickerLen: TICKER.length,
      idx: tickerI,
      factText: tx.textContent,
      expectedFact: TICKER[tickerI % TICKER.length],
      btnText: btn.textContent,
      cueText: cue ? cue.textContent.trim() : '',
      cueVisible: !!(cue && cue.getClientRects().length > 0 && cueCs.display !== 'none' && Number(cueCs.opacity) > 0.9),
      hasSwap: tx.classList.contains('swap'),
      txOpacity: txCs.opacity,
      txTransition: txCs.transitionDuration,
      btnRect: { x: +br.x.toFixed(1), y: +br.y.toFixed(1), w: +br.width.toFixed(1), h: +br.height.toFixed(1), bottom: +br.bottom.toFixed(1) },
      txRect: { w: +txr.width.toFixed(1), h: +txr.height.toFixed(1), bottom: +txr.bottom.toFixed(1) },
      cueRect: cuer ? { x: +cuer.x.toFixed(1), y: +cuer.y.toFixed(1), w: +cuer.width.toFixed(1), h: +cuer.height.toFixed(1), bottom: +cuer.bottom.toFixed(1) } : null,
      panel: { top: +pr.top.toFixed(1), bottom: +pr.bottom.toFixed(1), scrollH: panel.scrollHeight, clientH: panel.clientHeight, scrolls: panel.scrollHeight > panel.clientHeight + 1 },
      brandBottom: +brandR.bottom.toFixed(1),
      brandPanelClear: brandR.bottom <= pr.top + 1,
      tickerInsidePanel: br.top >= pr.top - 1 && br.bottom <= pr.bottom + 1 && txr.bottom <= pr.bottom + 1 && (!cuer || cuer.bottom <= pr.bottom + 1),
      tickerInsideVp: br.top >= -1 && br.bottom <= innerHeight + 1,
      overflowX: document.documentElement.scrollWidth > innerWidth + 1,
      panelBg: pCs.backgroundColor,
      btnBg: bCs.backgroundColor,
      btnBorder: bCs.borderTopColor,
      btnShadow: bCs.boxShadow,
      txColor: txCs.color,
      cueBg: cueCs ? cueCs.backgroundColor : '',
      cueColor: cueCs ? cueCs.color : '',
      cueBorder: cueCs ? cueCs.borderTopColor : '',
      ctaBg: ctaCs.backgroundColor,
      ctaShadow: ctaCs.boxShadow,
      ctaPrimary: mainCta.classList.contains('play') || mainCta.classList.contains('primary'),
      ctaH: +ctaR.height.toFixed(1),
      tickerInterval: !!tickerInterval,
      tickerShouldRun: tickerShouldRun(),
      tickerPending,
      tickerPaused: !!UI.tickerPaused,
      activeId: document.activeElement?.id || '',
      scene: S.scene,
      visibleActions,
    };
  });
}

export const tests = [
  // ==================================================================
  // Check 1: sight_ticker_manual (320x568 & desktop, reduced motion, no hover, full 14-fact cycle)
  // ==================================================================
  {
    name: 'W2-S5-04 sight_ticker_manual: persistent resting cue, readable full line, stable focus, complete cycle on 320x568 and desktop',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = p.viewportSize();
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });

      await seedTitle(p, { motion: 'reduced', sound: true, sfx: true, theme: 'light', bigText: false });
      await t.reload();
      await p.waitForSelector('#sc-title.on', { timeout: 5000 });
      await p.evaluate(() => document.fonts.ready);
      // Park mouse at (0,0) so pointer never hovers #ticker
      if (!mobile) await p.mouse.move(0, 0);
      await t.waitFrames(2);

      const idle = await inspectTicker(p);
      const idleAria = await p.locator('#ticker').ariaSnapshot();
      await saveShot(t, 'sight-idle-light');

      t.equal(idle.cueVisible, true, 'Next-fact affordance is persistently visible without hover');
      t.expect(/next fact/i.test(idle.cueText), `cue text names Next fact ("${idle.cueText}")`);
      t.equal(idle.factText, idle.expectedFact, 'dedicated #ticker-text carries exact approved fact verbatim');
      t.equal(idle.btnText, idle.expectedFact + ' ' + idle.cueText,
        `#ticker textContent cleanly separates approved fact and Next fact ("${idle.btnText}")`);
      t.expect(idleAria.includes(idle.expectedFact) && /next fact/i.test(idleAria),
        `accessible name includes exact fact and Next fact action (${idleAria})`);
      t.expect(idle.btnRect.h >= 44 && idle.btnRect.w >= 44, `#ticker meets >=44x44 target (${idle.btnRect.w}x${idle.btnRect.h})`);
      t.equal(idle.tickerInterval, false, 'reduced motion runs zero background ticker interval');
      t.equal(idle.tickerShouldRun, false, 'tickerShouldRun() is false in reduced motion');
      t.equal(idle.brandPanelClear, true, 'logo/subtitle stays clear of title panel');
      t.equal(idle.overflowX, false, 'no horizontal overflow');
      t.equal(idle.panel.scrolls, false,
        `title panel fits cleanly without scrolling or clipping #ticker (scrollH ${idle.panel.scrollH} vs clientH ${idle.panel.clientH})`);
      t.equal(idle.tickerInsidePanel && idle.tickerInsideVp, true,
        `whole #ticker (text + Next-fact cue) sits inside panel & viewport (btn bottom ${idle.btnRect.bottom} vs panel bottom ${idle.panel.bottom})`);
      if (mobile) {
        t.expect(idle.txRect.w >= 200, `320x568 #ticker-text has full readable width (${idle.txRect.w}px >= 200px)`);
      }
      for (const act of idle.visibleActions) {
        t.expect(act.insidePanel && act.insideVp && act.h >= 44 && act.w >= 44,
          `title action "${act.id}" is reachable and >=44x44 (${act.w}x${act.h})`);
      }

      // Main CTA dominance & WCAG contrast in Light + Dark
      t.equal(idle.ctaPrimary, true, 'Play Classic remains the dominant primary CTA');
      t.expect(idle.ctaBg !== idle.btnBg && idle.btnShadow === 'none', 'ticker stays visually subordinate to raised Play Classic');
      t.expect(contrastRatio(parseRgb(idle.txColor), parseRgb(idle.btnBg)) >= 4.5, 'light ticker fact text >= 4.5:1');
      t.expect(contrastRatio(parseRgb(idle.cueColor), parseRgb(idle.cueBg)) >= 4.5, 'light Next-fact label >= 4.5:1');
      t.expect(contrastRatio(parseRgb(idle.cueBorder), parseRgb(idle.btnBg)) >= 3.0, 'light Next-fact border >= 3.0:1');
      t.expect(contrastRatio(parseRgb(idle.btnBorder), parseRgb(idle.panelBg)) >= 3.0, 'light ticker border >= 3.0:1');

      // Check Dark theme contrast + no clipping too
      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      const idleDark = await inspectTicker(p);
      await saveShot(t, 'sight-idle-dark');
      t.expect(contrastRatio(parseRgb(idleDark.txColor), parseRgb(idleDark.btnBg)) >= 4.5, 'dark ticker fact text >= 4.5:1');
      t.expect(contrastRatio(parseRgb(idleDark.cueColor), parseRgb(idleDark.cueBg)) >= 4.5, 'dark Next-fact label >= 4.5:1');
      t.expect(contrastRatio(parseRgb(idleDark.cueBorder), parseRgb(idleDark.btnBg)) >= 3.0, 'dark Next-fact border >= 3.0:1');
      t.expect(contrastRatio(parseRgb(idleDark.btnBorder), parseRgb(idleDark.panelBg)) >= 3.0, 'dark ticker border >= 3.0:1');
      t.equal(idleDark.tickerInsidePanel && !idleDark.panel.scrolls, true, 'dark theme keeps #ticker unclipped without panel scroll');
      await t.game('act', 'setting', 'theme', 'light');
      await t.waitFrames(1);

      // Step through a COMPLETE cycle of all 14 facts: step 1 via tap/click, steps 2..14 via Enter
      const startIdx = idle.idx;
      const total = idle.tickerLen;
      t.equal(total, 14, 'all 14 sourced Hot Springs ticker facts present');
      const cycle = [{ step: 0, idx: startIdx, fact: idle.factText, aria: idleAria, activeId: idle.activeId, scrolls: idle.panel.scrolls }];

      for (let s = 1; s <= total; s++) {
        if (s === 1) {
          if (mobile) await p.tap('#ticker');
          else await p.click('#ticker');
        } else {
          await p.keyboard.press('Enter');
        }
        await t.waitFrames(2);
        const st = await inspectTicker(p);
        const expectedIdx = (startIdx + s) % total;
        t.equal(st.idx, expectedIdx, `step ${s}: index advanced exactly +1 to ${expectedIdx}`);
        t.equal(st.factText, st.expectedFact, `step ${s}: #ticker-text matches TICKER[${expectedIdx}] verbatim`);
        t.equal(st.btnText, st.expectedFact + ' ' + st.cueText, `step ${s}: separated button text stays intact`);
        t.equal(st.cueVisible, true, `step ${s}: Next-fact cue remains visible`);
        t.equal(st.activeId, 'ticker', `step ${s}: focus remains on #ticker`);
        t.equal(st.tickerInterval, false, `step ${s}: no timed interval starts`);
        t.equal(st.tickerInsidePanel && st.tickerInsideVp && !st.panel.scrolls, true,
          `step ${s}: fact ${expectedIdx} ("${st.factText.slice(0, 28)}...") fits unclipped (btn bottom ${st.btnRect.bottom}, panel bottom ${st.panel.bottom})`);
        t.equal(st.scene, 'title', `step ${s}: remains on Title`);
        if (s === 1) await saveShot(t, 'sight-step-1-tap');
        if (s === 2) await saveShot(t, 'sight-step-2-enter');
        cycle.push({ step: s, idx: st.idx, fact: st.factText, activeId: st.activeId, scrolls: st.panel.scrolls });
      }

      const endAria = await p.locator('#ticker').ariaSnapshot();
      t.equal(cycle[total].idx, startIdx, 'complete cycle wraps cleanly back to starting fact');
      t.equal(endAria, idleAria, 'accessible name matches after full 14-fact cycle');

      writeTrace(t, 'w2-s5-04-sight-ticker-manual', { viewport: t.viewport, idle, idleDark, cycle });
      if (mobile && origVp) await p.setViewportSize(origVp);
    },
  },

  // ==================================================================
  // Check 2: w5s1_fact_advance (touch & keyboard reduced motion, normal & bigText, 2 advances)
  // ==================================================================
  {
    name: 'W2-S5-04 w5s1_fact_advance: touch and keyboard advance two facts with full approved text visible and stable focus',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = p.viewportSize();
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });

      await seedTitle(p, { motion: 'reduced', sound: true, sfx: true, theme: 'light', bigText: false, returning: true });
      await t.reload();
      await p.waitForSelector('#sc-title.on', { timeout: 5000 });
      await p.evaluate(() => document.fonts.ready);
      await t.waitFrames(2);

      const retInit = await inspectTicker(p);
      await saveShot(t, 'w5s1-returning-init');
      t.equal(retInit.cueVisible, true, 'returning Title shows persistent Next-fact affordance');
      t.equal(retInit.tickerInsidePanel && !retInit.panel.scrolls, true,
        `returning Title fits #ticker unclipped (scrollH ${retInit.panel.scrollH} vs clientH ${retInit.panel.clientH})`);
      t.equal(retInit.txTransition, '0s', 'reduced motion disables ticker opacity transition');
      t.equal(retInit.tickerInterval, false, 'reduced motion disables automatic timer');

      const traceSteps = [];
      if (mobile) {
        // Touch path: tap #ticker twice
        for (let step = 1; step <= 2; step++) {
          await p.tap('#ticker');
          await t.waitFrames(2);
          const st = await inspectTicker(p);
          t.equal(st.idx, (retInit.idx + step) % st.tickerLen, `touch advance ${step}: moves exactly one fact`);
          t.equal(st.factText, st.expectedFact, `touch advance ${step}: full approved fact verbatim`);
          t.equal(st.btnText, st.expectedFact + ' ' + st.cueText, `touch advance ${step}: textContent separates fact and Next fact`);
          t.equal(st.activeId, 'ticker', `touch advance ${step}: stable focus on #ticker`);
          t.equal(st.scene, 'title', `touch advance ${step}: no involuntary start`);
          t.equal(st.tickerInterval, false, `touch advance ${step}: no involuntary motion`);
          t.equal(st.tickerInsidePanel && st.tickerInsideVp, true, `touch advance ${step}: full text and cue visible`);
          traceSteps.push({ mode: 'touch', step, idx: st.idx, fact: st.factText, activeId: st.activeId });
        }
        await saveShot(t, 'w5s1-touch-after-2');

        // Also verify 320x568 bigText fresh Title keeps full fact & Next-fact cue visible and reachable
        await seedTitle(p, { motion: 'reduced', sound: true, sfx: true, theme: 'light', bigText: true, returning: false });
        await t.reload();
        await p.waitForSelector('#sc-title.on', { timeout: 5000 });
        await p.evaluate(() => document.fonts.ready);
        await t.waitFrames(2);
        const bigSt = await inspectTicker(p);
        await saveShot(t, 'w5s1-320-bigtext');
        t.equal(bigSt.cueVisible, true, '320x568 bigText shows Next-fact cue');
        t.equal(bigSt.tickerInsidePanel && bigSt.tickerInsideVp && !bigSt.panel.scrolls, true,
          `320x568 bigText fresh Title fits #ticker + Next-fact cue without clipping (btn bottom ${bigSt.btnRect.bottom} vs panel bottom ${bigSt.panel.bottom})`);
        t.equal(bigSt.brandPanelClear, true, '320x568 bigText keeps logo clear of panel');
      } else {
        // Keyboard path: Tab from initial focus until reaching #ticker, then advance via Enter and Space
        let reached = false;
        const tabStops = [];
        for (let k = 0; k < 20; k++) {
          const aid = await p.evaluate(() => document.activeElement?.id || document.activeElement?.dataset?.go || document.activeElement?.dataset?.mode || '');
          tabStops.push(aid);
          if (aid === 'ticker') { reached = true; break; }
          await p.keyboard.press('Tab');
        }
        t.equal(reached, true, `keyboard Tab reaches #ticker cleanly (${tabStops.join(' -> ')})`);
        // Check focus-visible cue border highlight on keyboard focus
        const focusCue = await p.evaluate(() => {
          const cue = document.querySelector('#ticker .ticker-cue');
          return {
            cueBorder: getComputedStyle(cue).borderTopColor,
            primaryColor: getComputedStyle(document.documentElement).getPropertyValue('--color-primary').trim(),
          };
        });
        await saveShot(t, 'w5s1-kbd-focused');
        t.equal(focusCue.cueBorder, 'rgb(142, 54, 34)', `keyboard focus highlights .ticker-cue border (${focusCue.cueBorder})`);

        for (const [step, key] of [[1, 'Enter'], [2, 'Space']]) {
          await p.keyboard.press(key);
          await t.waitFrames(2);
          const st = await inspectTicker(p);
          t.equal(st.idx, (retInit.idx + step) % st.tickerLen, `keyboard ${key} advance ${step}: moves exactly one fact`);
          t.equal(st.factText, st.expectedFact, `keyboard ${key} advance ${step}: full approved fact verbatim`);
          t.equal(st.btnText, st.expectedFact + ' ' + st.cueText, `keyboard ${key} advance ${step}: textContent separates fact and Next fact`);
          t.equal(st.activeId, 'ticker', `keyboard ${key} advance ${step}: focus remains on #ticker`);
          t.equal(st.scene, 'title', `keyboard ${key} advance ${step}: no involuntary start`);
          t.equal(st.tickerInterval, false, `keyboard ${key} advance ${step}: no involuntary motion`);
          traceSteps.push({ mode: 'keyboard', key, step, idx: st.idx, fact: st.factText, activeId: st.activeId });
        }
        await saveShot(t, 'w5s1-kbd-after-2');
      }

      writeTrace(t, 'w2-s5-04-w5s1-fact-advance', { viewport: t.viewport, retInit, traceSteps });
      if (mobile && origVp) await p.setViewportSize(origVp);
    },
  },

  // ==================================================================
  // Check 3: quiet-fact (small title, reduced motion + mute, touch then keyboard,
  //          single announcement, 0 audio wake/cues, focus + modal coverage + mid-swap modal hygiene)
  // ==================================================================
  {
    name: 'W2-S5-04 quiet-fact: muted reduced small title announces once, wakes no audio, and pauses cleanly through focus and modal coverage',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = p.viewportSize();
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });

      await seedTitle(p, { motion: 'reduced', sound: false, sfx: true, theme: 'light', bigText: false });
      await t.reload();
      await p.waitForSelector('#sc-title.on', { timeout: 5000 });
      await p.evaluate(() => document.fonts.ready);
      if (!mobile) await p.mouse.move(0, 0);
      await t.waitFrames(2);

      // Attach MutationObserver on #live and clear cue logs BEFORE interacting
      await p.evaluate(() => {
        window.__w4b02Live = [];
        const live = $('live');
        new MutationObserver(() => {
          const txt = live.textContent.trim();
          if (txt) window.__w4b02Live.push(txt);
        }).observe(live, { childList: true, characterData: true, subtree: true });
        CUE_LOG.length = 0;
        HEARD_LOG.length = 0;
      });

      const before = await inspectTicker(p);
      const beforeAria = await p.locator('#ticker').ariaSnapshot();
      t.equal(before.cueVisible, true, 'muted reduced title shows Next-fact action without hover');
      t.equal(before.tickerInsidePanel && !before.panel.scrolls, true, 'muted reduced small title fits #ticker unclipped');

      // 1. Advance by touch (mobile) or click (desktop) -> 1 fact, 1 announcement, 0 audio wake, 0 cues
      if (mobile) await p.tap('#ticker');
      else await p.click('#ticker');
      const expect1 = await p.evaluate(() => TICKER[1]);
      await p.waitForFunction(exp => $('live').textContent.trim() === exp, expect1, { timeout: 2000 });
      const afterTouch = await p.evaluate(() => ({
        idx: tickerI,
        fact: $('ticker-text').textContent,
        activeId: document.activeElement?.id || '',
        liveWrites: window.__w4b02Live.slice(),
        cueLog: CUE_LOG.slice(),
        heardLog: HEARD_LOG.slice(),
        masterGain: AU.master ? AU.master.gain.value : 0,
        tickerInterval: !!tickerInterval,
      }));
      t.equal(afterTouch.idx, 1, 'touch/click advances to fact 1');
      t.equal(afterTouch.fact, expect1, 'fact 1 matches approved TICKER[1]');
      t.equal(afterTouch.liveWrites, [expect1], 'touch/click announces fact 1 exactly once');
      t.equal(afterTouch.activeId, 'ticker', 'focus stays on #ticker after touch/click');
      t.equal(afterTouch.masterGain, 0, 'muted click keeps master audio gain at 0');
      t.equal(afterTouch.cueLog, [], 'muted click logs zero CUE_LOG entries');
      t.equal(afterTouch.heardLog, [], 'muted click produces zero HEARD_LOG output');
      t.equal(afterTouch.tickerInterval, false, 'no automatic rotation during reduced motion');

      // 2. Advance by keyboard Enter -> 1 fact, 1 new announcement, still 0 audio gain/cues, focus retained
      await p.focus('#ticker');
      await p.keyboard.press('Enter');
      const expect2 = await p.evaluate(() => TICKER[2]);
      await p.waitForFunction(exp => $('live').textContent.trim() === exp, expect2, { timeout: 2000 });
      const afterKbd = await p.evaluate(() => ({
        idx: tickerI,
        fact: $('ticker-text').textContent,
        activeId: document.activeElement?.id || '',
        liveWrites: window.__w4b02Live.slice(),
        cueLog: CUE_LOG.slice(),
        heardLog: HEARD_LOG.slice(),
        masterGain: AU.master ? AU.master.gain.value : 0,
        tickerInterval: !!tickerInterval,
      }));
      const afterKbdAria = await p.locator('#ticker').ariaSnapshot();
      t.equal(afterKbd.idx, 2, 'Enter advances to fact 2');
      t.equal(afterKbd.fact, expect2, 'fact 2 matches approved TICKER[2]');
      t.equal(afterKbd.liveWrites, [expect1, expect2], 'Enter announces fact 2 exactly once');
      t.equal(afterKbd.activeId, 'ticker', 'focus remains on #ticker after Enter');
      t.equal(afterKbd.masterGain, 0, 'muted Enter keeps master audio gain at 0');
      t.equal(afterKbd.cueLog, [], 'muted Enter logs zero CUE_LOG entries');
      t.equal(afterKbd.heardLog, [], 'muted Enter produces zero HEARD_LOG output');
      t.expect(afterKbdAria.includes(expect2) && /next fact/i.test(afterKbdAria), `updated accessible name carries fact 2 + Next fact (${afterKbdAria})`);
      await saveShot(t, 'quiet-after-kbd');

      // 3. Focus #ticker, open & close modal (#sc-help and #sc-confirm), verify zero rotation & focus return
      await p.focus('#ticker');
      await p.evaluate(() => showScene('help'));
      await p.waitForSelector('#sc-help.on', { timeout: 4000 });
      const inHelp = await p.evaluate(() => ({ scene: S.scene, tickerInterval: !!tickerInterval, idx: tickerI, titleInert: $('sc-title').inert }));
      t.equal(inHelp.scene, 'help', 'Help modal opened');
      t.equal(inHelp.tickerInterval, false, 'no rotation while Help covers Title');
      t.equal(inHelp.titleInert, true, 'Title is inert under Help modal');
      await p.keyboard.press('Escape');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });
      await t.waitFrames(1);
      const afterHelp = await inspectTicker(p);
      t.equal(afterHelp.activeId, 'ticker', 'closing Help returns focus to focused #ticker');
      t.equal(afterHelp.idx, 2, 'fact index unchanged across Help open/close');
      t.equal(afterHelp.tickerInterval, false, 'no rotation after returning to focused #ticker');

      // Open #sc-confirm overlay over Title while #ticker is focused (also test under Full motion!)
      await t.game('act', 'setting', 'motion', 'full');
      await p.focus('#ticker');
      await t.waitFrames(1);
      const fullFocused = await inspectTicker(p);
      t.equal(fullFocused.tickerInterval, false, 'Full motion pauses automatic rotation while #ticker is focused');

      await p.evaluate(() => askConfirm('Test title modal', 'Modal coverage check.', 'Stay', 'Cancel', () => {}, '', null, $('ticker')));
      await p.waitForSelector('#sc-confirm.on', { timeout: 4000 });
      const inConfirm = await p.evaluate(() => ({ confirm: !!UI.confirm, tickerInterval: !!tickerInterval, idx: tickerI }));
      t.equal(inConfirm.tickerInterval, false, 'Full motion keeps rotation stopped while #sc-confirm covers Title');
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !$('sc-confirm').classList.contains('on'), null, { timeout: 4000 });
      await t.waitFrames(1);
      const afterConfirm = await inspectTicker(p);
      t.equal(afterConfirm.activeId, 'ticker', 'closing #sc-confirm restores focus to #ticker');
      t.equal(afterConfirm.tickerInterval, false, 'Full motion stays paused when focus returns to #ticker');
      t.equal(afterConfirm.idx, 2, 'fact index unchanged across #sc-confirm coverage');

      // 4. Mid-swap modal interruption check (regression guard for showScene clearing timer without clearing tickerPending/.swap!)
      await p.evaluate(() => {
        advanceTicker(true); // starts 110ms full-motion swap
        showScene('help');   // interrupts mid-swap!
      });
      await p.waitForSelector('#sc-help.on', { timeout: 4000 });
      await p.keyboard.press('Escape');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });
      await t.waitFrames(2);
      const afterMidSwap = await inspectTicker(p);
      t.equal(afterMidSwap.tickerPending, null, 'interrupting mid-swap with a modal clears tickerPending cleanly');
      t.equal(afterMidSwap.hasSwap, false, 'returning from mid-swap modal leaves zero stuck .swap class');
      t.equal(afterMidSwap.txOpacity, '1', 'returning from mid-swap modal keeps #ticker-text fully visible (opacity 1)');
      t.equal(afterMidSwap.factText, afterMidSwap.expectedFact, 'returning from mid-swap modal keeps intact approved fact text');

      // 5. Unmuted soft optional click still works when Sound + SFX are on
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      await p.evaluate(() => { CUE_LOG.length = 0; });
      if (mobile) await p.tap('#ticker');
      else await p.click('#ticker');
      await t.waitFrames(2);
      const unmuted = await p.evaluate(() => ({ idx: tickerI, cueLog: CUE_LOG.slice(), hasCtx: !!AU.ctx }));
      t.equal(unmuted.idx, 3, 'unmuted click advances once');
      t.equal(unmuted.cueLog, ['click'], 'unmuted click preserves soft optional click cue');
      t.equal(unmuted.hasCtx, true, 'unmuted click unlocks audio on user gesture');

      // 6. Compact landscape hides #ticker cleanly & stops interval
      await t.game('act', 'setting', 'motion', 'full');
      await p.setViewportSize({ width: 568, height: 320 });
      await t.waitFrames(2);
      const compactLand = await p.evaluate(() => ({
        display: getComputedStyle($('ticker')).display,
        tickerInterval: !!tickerInterval,
      }));
      t.equal(compactLand.display, 'none', 'compact 568x320 landscape hides #ticker cleanly');
      t.equal(compactLand.tickerInterval, false, 'compact landscape runs zero ticker interval');

      writeTrace(t, 'w2-s5-04-quiet-fact', {
        viewport: t.viewport, beforeAria, afterKbdAria, afterTouch, afterKbd,
        inHelp, afterHelp, fullFocused, inConfirm, afterConfirm, afterMidSwap, unmuted, compactLand,
      });
      if (origVp) await p.setViewportSize(origVp);
    },
  },
];
