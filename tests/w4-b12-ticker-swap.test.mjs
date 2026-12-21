// WF-7 W4-B12 — W5-S4-12 (ui4_ticker_interrupted_swap):
// Interrupted title-fact swaps never skip a line, leave the control blank, drop focus,
// leak announcements on hidden/off-screen controls, or leave background intervals running:
// - Fact index (tickerI), visible text (#ticker-text), and manual #live announcement commit together.
// - Outer #ticker button, focus outline, and persistent "Next fact" cue stay opaque while only #ticker-text fades.
// - Pending manual swap finishes once across focus leave/refocus, hover pause, rapid re-activation,
//   and live switch to reduced motion (explicit setting + OS prefers-reduced-motion: reduce).
// - Interrupted automatic swaps (hover, focus, reduced motion, document.hidden, pagehide) discard safely with 0 skipped facts.
// - Compact-landscape hiding (display:none), pagehide, and showScene('title', $('ticker')) focus return
//   keep swap timers, .swap state, announcements, and tickerInterval cleanly synchronized.
import fs from 'node:fs';
import path from 'node:path';

const KEY = 'hs-thermal-blocks-v1';
const RUN = 'hs-thermal-blocks-runs-v1';
const OUT_DIR = process.env.W4_B12_OUT || '';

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

async function seedFullTitle(page, { theme = 'light', motion = 'full' } = {}) {
  await page.evaluate(([k, rk, cfg]) => {
    localStorage.removeItem(k);
    localStorage.removeItem(rk);
    const sv = defaultSave();
    sv.settings.motion = cfg.motion;
    sv.settings.theme = cfg.theme;
    sv.settings.sound = true;
    sv.settings.sfx = true;
    sv.settings.tipsSeen = true;
    localStorage.setItem(k, JSON.stringify(sv));
  }, [KEY, RUN, { theme, motion }]);
}

async function installLiveSpy(page) {
  await page.evaluate(() => {
    window.__w4b12Live = [];
    window.__w4b12Obs?.disconnect();
    const live = $('live');
    window.__w4b12Obs = new MutationObserver(() => {
      const txt = live.textContent.trim();
      if (txt) window.__w4b12Live.push(txt);
    });
    window.__w4b12Obs.observe(live, { childList: true, characterData: true, subtree: true });
  });
}

async function readTickerState(page) {
  return page.evaluate(() => {
    const btn = $('ticker'), tx = $('ticker-text'), cue = btn.querySelector('.ticker-cue');
    const bCs = getComputedStyle(btn), txCs = getComputedStyle(tx), cueCs = cue ? getComputedStyle(cue) : null;
    const br = btn.getBoundingClientRect();
    return {
      idx: tickerI,
      total: TICKER.length,
      factText: tx.textContent,
      expectedFact: TICKER[tickerI % TICKER.length],
      cueVisible: !!(cue && cue.getClientRects().length > 0 && cueCs.display !== 'none' && Number(cueCs.opacity) > 0.9),
      cueText: cue ? cue.textContent.trim() : '',
      cueOpacity: cueCs ? cueCs.opacity : '',
      btnOpacity: bCs.opacity,
      btnDisplay: bCs.display,
      btnOutlineStyle: bCs.outlineStyle,
      btnW: +br.width.toFixed(1),
      btnH: +br.height.toFixed(1),
      txOpacity: txCs.opacity,
      hasSwap: tx.classList.contains('swap'),
      pending: tickerPending ? { nextIdx: tickerPending.nextIdx, manual: tickerPending.manual } : null,
      swapTimer: !!tickerSwapTimer,
      interval: !!tickerInterval,
      shouldRun: tickerShouldRun(),
      paused: !!UI.tickerPaused,
      activeId: document.activeElement?.id || '',
      scene: S.scene,
      liveWrites: (window.__w4b12Live || []).slice(),
    };
  });
}

export const tests = [
  // =========================================================================
  // Test 1: Core ui4_ticker_interrupted_swap (leave/refocus, reduced motion,
  //         hover/focus-interrupted auto swap, compact-landscape hide, focus return)
  // =========================================================================
  {
    name: 'W5-S4-12 ui4_ticker_interrupted_swap: manual leave/refocus & reduced-motion finish once, hover-interrupted auto skips nothing, and compact-hide/focus-return stay clean',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = p.viewportSize();

      await p.emulateMedia({ reducedMotion: 'no-preference' });
      await seedFullTitle(p, { theme: 'light', motion: 'full' });
      await t.reload();
      await p.waitForSelector('#sc-title.on', { timeout: 5000 });
      await p.evaluate(() => document.fonts.ready);
      if (!mobile) await p.mouse.move(0, 0);
      await t.waitFrames(2);
      await installLiveSpy(p);

      const init = await readTickerState(p);
      await saveShot(t, '01-full-idle');

      t.equal(init.idx, 0, 'starts on known title fact index 0');
      t.equal(init.factText, init.expectedFact, 'visible line matches TICKER[0] verbatim');
      t.equal(init.interval, true, 'Full motion enables automatic rotation interval at rest');
      t.equal(init.cueVisible, true, 'persistent Next-fact cue visible at rest without hover');
      t.expect(/next fact/i.test(init.cueText), `cue text names Next fact ("${init.cueText}")`);
      t.equal(init.btnOpacity, '1', 'outer #ticker button starts opaque');
      t.equal(init.txOpacity, '1', 'inner #ticker-text starts opaque');
      t.equal(init.pending, null, 'no pending swap at rest');
      t.equal(init.hasSwap, false, 'no .swap class at rest');
      t.expect(init.btnW >= 44 && init.btnH >= 44, `#ticker meets >=44x44 target (${init.btnW}x${init.btnH})`);

      // ---------------------------------------------------------------------
      // A1. Manual advance interrupted by leaving focus and refocusing during the 110 ms swap
      // ---------------------------------------------------------------------
      await p.focus('#ticker');
      await t.waitFrames(1);
      const midLeaveRefocus = await p.evaluate(() => {
        const btn = $('ticker'), tx = $('ticker-text'), cue = btn.querySelector('.ticker-cue');
        const beforeInterval = !!tickerInterval;
        // Manual activation via real click on focused button
        btn.click();
        const rightAfterClick = {
          idx: tickerI,
          text: tx.textContent,
          expected: TICKER[0],
          pending: tickerPending ? { ...tickerPending } : null,
          swapTimer: !!tickerSwapTimer,
          hasSwap: tx.classList.contains('swap'),
          btnOpacity: getComputedStyle(btn).opacity,
          cueOpacity: getComputedStyle(cue).opacity,
          activeId: document.activeElement?.id || '',
        };
        // Leave focus to Play Classic and immediately refocus #ticker inside the 110 ms swap
        $('b-classic').focus();
        const whileBlurred = {
          activeId: document.activeElement?.id || '',
          idx: tickerI,
          pending: tickerPending ? { ...tickerPending } : null,
          swapTimer: !!tickerSwapTimer,
        };
        btn.focus();
        const afterRefocus = {
          activeId: document.activeElement?.id || '',
          idx: tickerI,
          text: tx.textContent,
          pending: tickerPending ? { ...tickerPending } : null,
          swapTimer: !!tickerSwapTimer,
          interval: !!tickerInterval,
          btnOpacity: getComputedStyle(btn).opacity,
          cueOpacity: getComputedStyle(cue).opacity,
          hasSwap: tx.classList.contains('swap'),
        };
        return { beforeInterval, rightAfterClick, whileBlurred, afterRefocus };
      });

      t.equal(midLeaveRefocus.beforeInterval, false, 'focusing #ticker pauses automatic rotation');
      t.equal(midLeaveRefocus.rightAfterClick.idx, 0, 'manual click does NOT increment tickerI before 110 ms swap commits');
      t.equal(midLeaveRefocus.rightAfterClick.text, midLeaveRefocus.rightAfterClick.expected, 'visible line stays aligned with tickerI during fade-out');
      t.equal(midLeaveRefocus.rightAfterClick.pending, { nextIdx: 1, manual: true }, 'manual swap queues nextIdx=1');
      t.equal(midLeaveRefocus.rightAfterClick.hasSwap, true, 'only inner #ticker-text receives .swap');
      t.equal(midLeaveRefocus.rightAfterClick.btnOpacity, '1', 'outer #ticker and focus ring remain opaque during fade');
      t.equal(midLeaveRefocus.rightAfterClick.cueOpacity, '1', 'Next-fact cue remains opaque during fade');
      t.equal(midLeaveRefocus.whileBlurred.activeId, 'b-classic', 'focus left #ticker to #b-classic mid-swap');
      t.equal(midLeaveRefocus.whileBlurred.pending, { nextIdx: 1, manual: true }, 'blurring #ticker preserves pending manual swap');
      t.equal(midLeaveRefocus.afterRefocus.activeId, 'ticker', 'focus returned to #ticker mid-swap');
      t.equal(midLeaveRefocus.afterRefocus.idx, 0, 'tickerI remains uncommitted until 110 ms completes');
      t.equal(midLeaveRefocus.afterRefocus.pending, { nextIdx: 1, manual: true }, 'refocusing #ticker preserves pending manual swap instead of canceling it');
      t.equal(midLeaveRefocus.afterRefocus.swapTimer, true, 'pending manual swap timer remains active after refocus');
      t.equal(midLeaveRefocus.afterRefocus.interval, false, 'automatic interval stays stopped while refocused');
      t.equal(midLeaveRefocus.afterRefocus.btnOpacity, '1', 'outer #ticker stays opaque after refocus');

      // Wait for the 110 ms swap and its single live-region announcement to complete
      const fact1 = await p.evaluate(() => TICKER[1]);
      await p.waitForFunction(exp => !tickerPending && !$('ticker-text').classList.contains('swap') && $('live').textContent.trim() === exp, fact1, { timeout: 2500 });
      await p.waitForFunction(() => getComputedStyle($('ticker-text')).opacity === '1', null, { timeout: 2500 });
      const settledA1 = await readTickerState(p);
      await saveShot(t, '02-after-focus-refocus');

      t.equal(settledA1.idx, 1, 'leave+refocus manual swap finishes once at index 1');
      t.equal(settledA1.factText, fact1, 'visible line matches TICKER[1] verbatim');
      t.equal(settledA1.txOpacity, '1', 'no blank control after swap finishes');
      t.equal(settledA1.activeId, 'ticker', 'persistent focus remains on #ticker');
      t.equal(settledA1.interval, false, 'automatic interval remains stopped while focused');
      t.equal(settledA1.liveWrites, [fact1], 'manual step produces exactly one live announcement');

      // ---------------------------------------------------------------------
      // A2. Rapid manual reactivation after leave+refocus during the 110 ms swap (Seat 4 sequence)
      // ---------------------------------------------------------------------
      const [fact2, fact3] = await p.evaluate(() => [TICKER[2], TICKER[3]]);
      const rapidMid = await p.evaluate(() => {
        const btn = $('ticker'), tx = $('ticker-text');
        btn.click();               // starts 1 -> 2
        $('b-classic').focus();    // leave
        btn.focus();               // refocus mid-swap
        btn.click();               // second manual activation before 110 ms
        return {
          idx: tickerI,
          text: tx.textContent,
          pending: tickerPending ? { ...tickerPending } : null,
          activeId: document.activeElement?.id || '',
        };
      });
      t.equal(rapidMid.idx, 2, 'second activation mid-swap commits pending step 1->2 first (never jumps 1->3 skipping 2)');
      t.equal(rapidMid.text, fact2, 'committed intermediate fact 2 is written before next swap');
      t.equal(rapidMid.pending, { nextIdx: 3, manual: true }, 'second activation schedules next consecutive fact 3');
      t.equal(rapidMid.activeId, 'ticker', 'focus stays on #ticker across rapid reactivation');

      await p.waitForFunction(exp => !tickerPending && !$('ticker-text').classList.contains('swap') && $('live').textContent.trim() === exp, fact3, { timeout: 2500 });
      await p.waitForFunction(() => getComputedStyle($('ticker-text')).opacity === '1', null, { timeout: 2500 });
      const settledA2 = await readTickerState(p);
      t.equal(settledA2.idx, 3, 'rapid reactivation settles cleanly at index 3');
      t.equal(settledA2.factText, fact3, 'visible line matches TICKER[3] verbatim');
      t.equal(settledA2.liveWrites, [fact1, fact2, fact3], 'both rapid consecutive steps announce once each in order');

      // ---------------------------------------------------------------------
      // B. Manual advance interrupted by switching to reduced motion (setting + OS media query)
      // ---------------------------------------------------------------------
      const [fact4, fact5, fact6] = await p.evaluate(() => [TICKER[4], TICKER[5], TICKER[6]]);
      const redSettingMid = await p.evaluate(() => {
        const btn = $('ticker'), tx = $('ticker-text');
        btn.click(); // starts 3 -> 4 (110 ms)
        const duringSwap = { idx: tickerI, pending: tickerPending ? { ...tickerPending } : null, hasSwap: tx.classList.contains('swap') };
        setSetting('motion', 'reduced');
        return {
          duringSwap,
          immediateAfter: {
            idx: tickerI,
            text: tx.textContent,
            pending: tickerPending,
            swapTimer: !!tickerSwapTimer,
            hasSwap: tx.classList.contains('swap'),
            txOpacity: getComputedStyle(tx).opacity,
            interval: !!tickerInterval,
            activeId: document.activeElement?.id || '',
          },
        };
      });
      t.equal(redSettingMid.duringSwap.idx, 3, 'index stayed 3 before reduced-motion switch');
      t.equal(redSettingMid.immediateAfter.idx, 4, 'switching to reduced motion finishes pending manual swap immediately to 4');
      t.equal(redSettingMid.immediateAfter.text, fact4, 'visible line immediately updates to TICKER[4]');
      t.equal(redSettingMid.immediateAfter.pending, null, 'pending manual swap cleared');
      t.equal(redSettingMid.immediateAfter.swapTimer, false, 'swap timer cleared');
      t.equal(redSettingMid.immediateAfter.hasSwap, false, '.swap removed immediately on reduced motion');
      t.equal(redSettingMid.immediateAfter.txOpacity, '1', 'inner text immediately opaque in reduced motion');
      t.equal(redSettingMid.immediateAfter.interval, false, 'reduced motion stops interval');
      t.equal(redSettingMid.immediateAfter.activeId, 'ticker', 'focus stays on #ticker');

      await p.waitForFunction(exp => $('live').textContent.trim() === exp, fact4, { timeout: 2000 });
      // Wait past original 110 ms swap duration to prove no duplicate commit fires
      await p.evaluate(() => new Promise(r => setTimeout(r, 150)));
      const afterRedWait = await readTickerState(p);
      t.equal(afterRedWait.idx, 4, 'no double-advance after original 110 ms window elapses');
      t.equal(afterRedWait.liveWrites, [fact1, fact2, fact3, fact4], 'reduced-interrupted manual swap announces fact 4 exactly once');
      await saveShot(t, '03-after-reduced-commit');

      // Advance again in reduced motion via Enter -> immediate 4 -> 5 with 1 announcement
      await p.keyboard.press('Enter');
      await p.waitForFunction(exp => $('live').textContent.trim() === exp, fact5, { timeout: 2000 });
      const afterRedNext = await readTickerState(p);
      t.equal(afterRedNext.idx, 5, 'subsequent manual advance in reduced motion moves 4->5');
      t.equal(afterRedNext.factText, fact5, 'visible line matches TICKER[5]');
      t.equal(afterRedNext.liveWrites, [fact1, fact2, fact3, fact4, fact5], 'reduced manual advance announces once');
      t.equal(afterRedNext.interval, false, 'reduced motion keeps interval off');

      // OS prefers-reduced-motion: reduce mid-swap under motion='system'
      await t.game('act', 'setting', 'motion', 'system');
      await p.focus('#ticker');
      await t.waitFrames(1);
      await p.evaluate(() => $('ticker').click()); // starts 5 -> 6
      await p.emulateMedia({ reducedMotion: 'reduce' });
      await p.waitForFunction(exp => !tickerPending && $('ticker-text').textContent === exp && $('live').textContent.trim() === exp, fact6, { timeout: 2000 });
      await p.evaluate(() => new Promise(r => setTimeout(r, 150)));
      const afterOsRed = await readTickerState(p);
      t.equal(afterOsRed.idx, 6, 'OS prefers-reduced-motion:reduce finishes pending manual swap once at 6');
      t.equal(afterOsRed.factText, fact6, 'visible line matches TICKER[6]');
      t.equal(afterOsRed.hasSwap, false, '.swap cleared on OS reduced motion');
      t.equal(afterOsRed.interval, false, 'OS reduced motion stops interval');
      t.equal(afterOsRed.liveWrites, [fact1, fact2, fact3, fact4, fact5, fact6], 'OS reduced motion announces fact 6 exactly once');

      // Restore Full motion and unfocus #ticker so automatic rotation resumes
      await p.emulateMedia({ reducedMotion: 'no-preference' });
      await t.game('act', 'setting', 'motion', 'full');
      await p.focus('#b-classic');
      await t.waitFrames(1);

      // ---------------------------------------------------------------------
      // C. Automatic rotation interrupted by hover & focus skips nothing
      // ---------------------------------------------------------------------
      const fact7 = await p.evaluate(() => TICKER[7]);
      const liveBeforeAuto = (await readTickerState(p)).liveWrites.length;
      const autoHover = await p.evaluate(() => {
        const btn = $('ticker'), tx = $('ticker-text'), cue = btn.querySelector('.ticker-cue');
        const runningBefore = !!tickerInterval;
        advanceTicker(false); // automatic rotation starts 6 -> 7
        const midAuto = {
          idx: tickerI,
          text: tx.textContent,
          pending: tickerPending ? { ...tickerPending } : null,
          hasSwap: tx.classList.contains('swap'),
          btnOpacity: getComputedStyle(btn).opacity,
          cueOpacity: getComputedStyle(cue).opacity,
        };
        // Hover interrupts during 110 ms swap
        btn.dispatchEvent(new MouseEvent('mouseenter'));
        const afterHover = {
          idx: tickerI,
          text: tx.textContent,
          pending: tickerPending,
          swapTimer: !!tickerSwapTimer,
          hasSwap: tx.classList.contains('swap'),
          interval: !!tickerInterval,
        };
        return { runningBefore, midAuto, afterHover };
      });
      t.equal(autoHover.runningBefore, true, 'automatic rotation interval active before hover test');
      t.equal(autoHover.midAuto.idx, 6, 'automatic swap does not mutate tickerI before 110 ms');
      t.equal(autoHover.midAuto.pending, { nextIdx: 7, manual: false }, 'automatic swap pending for index 7');
      t.equal(autoHover.midAuto.hasSwap, true, 'automatic swap fades only #ticker-text');
      t.equal(autoHover.midAuto.btnOpacity, '1', 'outer #ticker stays opaque during automatic swap');
      t.equal(autoHover.midAuto.cueOpacity, '1', 'Next-fact cue stays opaque during automatic swap');
      t.equal(autoHover.afterHover.idx, 6, 'hover-interrupted automatic swap discards uncommitted step (index stays 6)');
      t.equal(autoHover.afterHover.text, fact6, 'visible line restored to TICKER[6] on hover pause');
      t.equal(autoHover.afterHover.pending, null, 'uncommitted auto pending cleared');
      t.equal(autoHover.afterHover.swapTimer, false, 'uncommitted auto timer cleared');
      t.equal(autoHover.afterHover.hasSwap, false, '.swap removed on hover interrupt');
      t.equal(autoHover.afterHover.interval, false, 'hover stops automatic rotation interval');

      // Wait past 110 ms and verify zero silent skip & zero stray announcement
      await p.evaluate(() => new Promise(r => setTimeout(r, 150)));
      await p.waitForFunction(() => getComputedStyle($('ticker-text')).opacity === '1', null, { timeout: 2000 });
      const afterHoverWait = await readTickerState(p);
      t.equal(afterHoverWait.idx, 6, 'index still 6 after canceled auto timer window');
      t.equal(afterHoverWait.factText, fact6, 'visible text still TICKER[6] with opacity 1');
      t.equal(afterHoverWait.liveWrites.length, liveBeforeAuto, 'discarded automatic swap produces zero live announcements');

      // Leave hover -> interval resumes; interrupt a second auto swap with focus -> skips nothing; then advance manually -> lands on 7!
      const autoFocus = await p.evaluate(() => {
        const btn = $('ticker'), tx = $('ticker-text');
        btn.dispatchEvent(new MouseEvent('mouseleave'));
        const resumedInterval = !!tickerInterval;
        advanceTicker(false);
        btn.focus();
        return {
          resumedInterval,
          idx: tickerI,
          text: tx.textContent,
          pending: tickerPending,
          swapTimer: !!tickerSwapTimer,
          hasSwap: tx.classList.contains('swap'),
          interval: !!tickerInterval,
        };
      });
      t.equal(autoFocus.resumedInterval, true, 'leaving hover resumes automatic rotation interval');
      t.equal(autoFocus.idx, 6, 'focus-interrupted automatic swap skips nothing');
      t.equal(autoFocus.text, fact6, 'focus-interrupted automatic swap restores TICKER[6]');
      t.equal(autoFocus.pending, null, 'focus interrupt clears pending auto swap');
      t.equal(autoFocus.swapTimer, false, 'focus interrupt clears auto swap timer');
      t.equal(autoFocus.hasSwap, false, 'focus interrupt clears .swap');
      t.equal(autoFocus.interval, false, 'focus stops automatic interval');

      // Advance manually again via real user input -> must reveal fact 7 (NOT 8!)
      if (mobile) await p.tap('#ticker');
      else await p.click('#ticker');
      await p.waitForFunction(exp => !tickerPending && !$('ticker-text').classList.contains('swap') && $('live').textContent.trim() === exp, fact7, { timeout: 2500 });
      await p.waitForFunction(() => getComputedStyle($('ticker-text')).opacity === '1', null, { timeout: 2500 });
      const afterManual7 = await readTickerState(p);
      await saveShot(t, '04-after-hover-interrupt-advance');
      t.equal(afterManual7.idx, 7, 'manual advance after interrupted auto swaps lands on exact next fact 7 (never skips to 8)');
      t.equal(afterManual7.factText, fact7, 'visible line matches TICKER[7] verbatim');
      t.equal(afterManual7.activeId, 'ticker', 'focus stays on #ticker');
      t.equal(afterManual7.liveWrites.at(-1), fact7, 'live region announces TICKER[7]');
      t.equal(afterManual7.liveWrites.length, liveBeforeAuto + 1, 'exactly one announcement for the manual step');

      // ---------------------------------------------------------------------
      // D1. Compact-landscape hide (display:none) mid-110ms manual swap discards cleanly
      // ---------------------------------------------------------------------
      const liveBeforeHide = afterManual7.liveWrites.length;
      await p.evaluate(() => advanceTicker(true)); // starts 7 -> 8
      await p.setViewportSize({ width: 568, height: 320 });
      await p.waitForFunction(() => getComputedStyle($('ticker')).display === 'none', null, { timeout: 2000 });
      const whileHiddenLand = await readTickerState(p);
      t.equal(whileHiddenLand.btnDisplay, 'none', 'compact 568x320 landscape hides #ticker');
      t.equal(whileHiddenLand.interval, false, 'compact landscape keeps automatic interval stopped');
      t.equal(whileHiddenLand.pending, null, 'hiding #ticker in compact landscape clears pending manual swap immediately');
      t.equal(whileHiddenLand.swapTimer, false, 'hiding #ticker in compact landscape clears swap timer immediately');
      t.equal(whileHiddenLand.hasSwap, false, 'hiding #ticker clears .swap class');
      t.equal(whileHiddenLand.idx, 7, 'hiding #ticker mid-swap does not advance index invisibly');

      await p.evaluate(() => new Promise(r => setTimeout(r, 150)));
      const afterHiddenLandWait = await readTickerState(p);
      t.equal(afterHiddenLandWait.idx, 7, 'index remains 7 after 150 ms while hidden in compact landscape');
      t.equal(afterHiddenLandWait.liveWrites.length, liveBeforeHide, 'zero hidden-control live announcements while in compact landscape');

      if (origVp) await p.setViewportSize(origVp);
      await p.waitForFunction(() => getComputedStyle($('ticker')).display !== 'none', null, { timeout: 2000 });
      const restoredFromLand = await readTickerState(p);
      t.equal(restoredFromLand.factText, fact7, 'returning from compact landscape preserves TICKER[7] cleanly');
      t.equal(restoredFromLand.txOpacity, '1', 'returning from compact landscape keeps text opaque');

      // ---------------------------------------------------------------------
      // D2. showScene('title', $('ticker')) focus return reconciles tickerInterval after applyFocus()
      //     even when the browser window is unfocused (so .focus() updates activeElement without firing focus event)
      // ---------------------------------------------------------------------
      await p.focus('#ticker');
      await t.waitFrames(1);
      await p.evaluate(() => showScene('help'));
      await p.waitForSelector('#sc-help.on', { timeout: 4000 });
      // Open a sibling tab in the same browser context so the game page loses window focus (real unfocused return)
      const sibling = await p.context().newPage();
      let unfocusedReturn = null;
      try {
        await sibling.setContent('<title>Focus steal</title><p>Sibling tab</p>');
        await sibling.bringToFront();
        unfocusedReturn = await p.evaluate(() => {
          showScene('title', $('ticker'));
          return {
            scene: S.scene,
            activeId: document.activeElement?.id || '',
            hasFocus: document.hasFocus(),
            paused: !!UI.tickerPaused,
            shouldRun: tickerShouldRun(),
            interval: !!tickerInterval,
          };
        });
      } finally {
        await sibling.close();
        await p.bringToFront();
      }
      t.equal(unfocusedReturn.scene, 'title', 'returned to Title scene');
      t.equal(unfocusedReturn.activeId, 'ticker', 'showScene restored document.activeElement to #ticker');
      t.equal(unfocusedReturn.shouldRun, false, 'tickerShouldRun() is false while #ticker is activeElement');
      t.equal(unfocusedReturn.interval, false, 'showScene reconciles tickerInterval AFTER applyFocus() so interval stays stopped on unfocused return');

      writeTrace(t, 'w5-s4-12-interrupted-swap', {
        viewport: t.viewport,
        init,
        midLeaveRefocus,
        settledA1,
        rapidMid,
        settledA2,
        redSettingMid,
        afterRedWait,
        afterRedNext,
        afterOsRed,
        autoHover,
        afterHoverWait,
        autoFocus,
        afterManual7,
        whileHiddenLand,
        afterHiddenLandWait,
        restoredFromLand,
        unfocusedReturn,
      });
    },
  },

  // =========================================================================
  // Test 2: document.hidden + pagehide/pageshow mid-swap cleanup + full approved sequence
  // =========================================================================
  {
    name: 'W5-S4-12 ui4_ticker_interrupted_swap (hidden & pagehide): hidden tab and pagehide clean up mid-swap state without skips, and approved sequence wraps cleanly',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';

      await p.emulateMedia({ reducedMotion: 'no-preference' });
      await seedFullTitle(p, { theme: 'light', motion: 'full' });
      await t.reload();
      await p.waitForSelector('#sc-title.on', { timeout: 5000 });
      await p.evaluate(() => document.fonts.ready);
      if (!mobile) await p.mouse.move(0, 0);
      await t.waitFrames(2);
      await installLiveSpy(p);

      const fact0 = await p.evaluate(() => TICKER[0]);
      const fact1 = await p.evaluate(() => TICKER[1]);
      const fact2 = await p.evaluate(() => TICKER[2]);

      // ---------------------------------------------------------------------
      // E. document.hidden + visibilitychange during automatic & manual swaps
      // ---------------------------------------------------------------------
      const hiddenAuto = await p.evaluate(() => {
        const tx = $('ticker-text');
        const intervalBefore = !!tickerInterval;
        advanceTicker(false); // auto 0 -> 1
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        try {
          document.dispatchEvent(new Event('visibilitychange'));
          return {
            intervalBefore,
            intervalWhileHidden: !!tickerInterval,
            idx: tickerI,
            text: tx.textContent,
            pending: tickerPending,
            swapTimer: !!tickerSwapTimer,
            hasSwap: tx.classList.contains('swap'),
          };
        } finally {
          delete document.hidden;
          document.dispatchEvent(new Event('visibilitychange'));
        }
      });
      t.equal(hiddenAuto.intervalBefore, true, 'interval active before hidden');
      t.equal(hiddenAuto.intervalWhileHidden, false, 'document.hidden stops automatic interval');
      t.equal(hiddenAuto.idx, 0, 'hidden tab discards uncommitted auto swap cleanly');
      t.equal(hiddenAuto.text, fact0, 'hidden tab restores TICKER[0]');
      t.equal(hiddenAuto.pending, null, 'hidden tab clears pending auto swap');
      t.equal(hiddenAuto.swapTimer, false, 'hidden tab clears swap timer');
      t.equal(hiddenAuto.hasSwap, false, 'hidden tab clears .swap class');

      const afterUnhideAuto = await readTickerState(p);
      t.equal(afterUnhideAuto.interval, true, 'returning visible resumes automatic interval when unpaused');
      t.equal(afterUnhideAuto.txOpacity, '1', 'visible text opaque after unhide');

      // Manual swap interrupted by document.hidden
      await p.focus('#ticker');
      await t.waitFrames(1);
      const hiddenManual = await p.evaluate(async () => {
        const tx = $('ticker-text');
        const liveBefore = window.__w4b12Live.length;
        $('ticker').click(); // manual 0 -> 1
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        let snap;
        try {
          document.dispatchEvent(new Event('visibilitychange'));
          await new Promise(r => setTimeout(r, 150));
          snap = {
            interval: !!tickerInterval,
            idx: tickerI,
            text: tx.textContent,
            pending: tickerPending,
            swapTimer: !!tickerSwapTimer,
            hasSwap: tx.classList.contains('swap'),
            liveDelta: window.__w4b12Live.length - liveBefore,
          };
        } finally {
          delete document.hidden;
          document.dispatchEvent(new Event('visibilitychange'));
        }
        return snap;
      });
      t.equal(hiddenManual.interval, false, 'document.hidden keeps interval stopped');
      t.equal(hiddenManual.idx, 0, 'hidden tab discards mid-swap manual request without skipping index');
      t.equal(hiddenManual.text, fact0, 'hidden tab restores exact current line');
      t.equal(hiddenManual.pending, null, 'hidden tab clears tickerPending');
      t.equal(hiddenManual.swapTimer, false, 'hidden tab clears tickerSwapTimer');
      t.equal(hiddenManual.hasSwap, false, 'hidden tab removes .swap');
      t.equal(hiddenManual.liveDelta, 0, 'zero live announcements while document.hidden');

      // Advance manually after unhide -> moves cleanly 0 -> 1 with 1 announcement
      await p.keyboard.press('Enter');
      await p.waitForFunction(exp => !tickerPending && !$('ticker-text').classList.contains('swap') && $('live').textContent.trim() === exp, fact1, { timeout: 2500 });
      await p.waitForFunction(() => getComputedStyle($('ticker-text')).opacity === '1', null, { timeout: 2500 });
      const afterUnhideManual = await readTickerState(p);
      t.equal(afterUnhideManual.idx, 1, 'next manual advance after hidden interrupt lands on 1');
      t.equal(afterUnhideManual.factText, fact1, 'visible line matches TICKER[1]');
      t.equal(afterUnhideManual.liveWrites, [fact1], 'announced TICKER[1] once');

      // ---------------------------------------------------------------------
      // F. pagehide / pageshow mid-110ms swap (manual AND automatic)
      // ---------------------------------------------------------------------
      const pagehideManual = await p.evaluate(async () => {
        const tx = $('ticker-text');
        const liveBefore = window.__w4b12Live.length;
        $('ticker').click(); // manual 1 -> 2
        window.dispatchEvent(new Event('pagehide'));
        const immediate = {
          interval: !!tickerInterval,
          idx: tickerI,
          text: tx.textContent,
          pending: tickerPending,
          swapTimer: !!tickerSwapTimer,
          hasSwap: tx.classList.contains('swap'),
        };
        await new Promise(r => setTimeout(r, 150));
        const afterWait = {
          idx: tickerI,
          text: tx.textContent,
          hasSwap: tx.classList.contains('swap'),
          liveDelta: window.__w4b12Live.length - liveBefore,
        };
        window.dispatchEvent(new Event('pageshow'));
        const afterShow = {
          idx: tickerI,
          text: tx.textContent,
          hasSwap: tx.classList.contains('swap'),
          interval: !!tickerInterval,
          activeId: document.activeElement?.id || '',
        };
        return { immediate, afterWait, afterShow };
      });
      t.equal(pagehideManual.immediate.interval, false, 'pagehide clears tickerInterval');
      t.equal(pagehideManual.immediate.pending, null, 'pagehide clears pending manual swap immediately');
      t.equal(pagehideManual.immediate.swapTimer, false, 'pagehide clears tickerSwapTimer immediately');
      t.equal(pagehideManual.immediate.hasSwap, false, 'pagehide removes .swap immediately (no stuck blank text)');
      t.equal(pagehideManual.immediate.idx, 1, 'pagehide preserves committed index 1');
      t.equal(pagehideManual.immediate.text, fact1, 'pagehide restores TICKER[1]');
      t.equal(pagehideManual.afterWait.idx, 1, 'no late commit fires 150 ms after pagehide');
      t.equal(pagehideManual.afterWait.liveDelta, 0, 'no stray live announcement after pagehide');
      t.equal(pagehideManual.afterShow.idx, 1, 'pageshow keeps index 1');
      t.equal(pagehideManual.afterShow.text, fact1, 'pageshow displays TICKER[1]');
      t.equal(pagehideManual.afterShow.activeId, 'ticker', 'pageshow retains focus on #ticker');
      t.equal(pagehideManual.afterShow.interval, false, 'pageshow keeps interval off while #ticker is focused');

      // Automatic swap interrupted by pagehide -> pageshow resumes interval cleanly with 0 skips
      await p.focus('#b-classic');
      await t.waitFrames(1);
      const pagehideAuto = await p.evaluate(async () => {
        const tx = $('ticker-text');
        advanceTicker(false); // auto 1 -> 2
        window.dispatchEvent(new Event('pagehide'));
        const immediate = {
          interval: !!tickerInterval,
          idx: tickerI,
          text: tx.textContent,
          pending: tickerPending,
          swapTimer: !!tickerSwapTimer,
          hasSwap: tx.classList.contains('swap'),
        };
        await new Promise(r => setTimeout(r, 150));
        const afterWaitIdx = tickerI;
        window.dispatchEvent(new Event('pageshow'));
        const afterShow = {
          interval: !!tickerInterval,
          idx: tickerI,
          text: tx.textContent,
          hasSwap: tx.classList.contains('swap'),
        };
        return { immediate, afterWaitIdx, afterShow };
      });
      t.equal(pagehideAuto.immediate.interval, false, 'pagehide stops auto interval');
      t.equal(pagehideAuto.immediate.pending, null, 'pagehide clears pending auto swap');
      t.equal(pagehideAuto.immediate.swapTimer, false, 'pagehide clears auto swap timer');
      t.equal(pagehideAuto.immediate.hasSwap, false, 'pagehide clears .swap on auto swap');
      t.equal(pagehideAuto.immediate.idx, 1, 'pagehide keeps index 1 on auto swap');
      t.equal(pagehideAuto.afterWaitIdx, 1, 'no late auto commit after pagehide');
      t.equal(pagehideAuto.afterShow.interval, true, 'pageshow resumes automatic interval when unpaused in Full motion');
      t.equal(pagehideAuto.afterShow.idx, 1, 'pageshow starts on exact uncommitted index 1');

      // ---------------------------------------------------------------------
      // G. Consecutive approved sequence wraparound across owner-approved lines (11, 12, 13 -> 0) in Dark theme
      // ---------------------------------------------------------------------
      await t.game('act', 'setting', 'theme', 'dark');
      await p.focus('#ticker');
      await t.waitFrames(1);
      // Step once from 1 -> 2 to confirm continuity after pagehide/pageshow
      if (mobile) await p.tap('#ticker');
      else await p.click('#ticker');
      await p.waitForFunction(exp => !tickerPending && !$('ticker-text').classList.contains('swap') && $('live').textContent.trim() === exp, fact2, { timeout: 2500 });
      await p.waitForFunction(() => getComputedStyle($('ticker-text')).opacity === '1', null, { timeout: 2500 });

      // Jump to index 10 and step through owner-approved lines 11, 12, 13 and wrap to 0
      const approvedSeq = await p.evaluate(() => [TICKER[11], TICKER[12], TICKER[13], TICKER[0]]);
      await p.evaluate(() => {
        tickerI = 10;
        $('ticker-text').textContent = TICKER[10];
        window.__w4b12Live.length = 0;
      });
      const stepLog = [];
      for (const expectedLine of approvedSeq) {
        await p.keyboard.press('Enter');
        await p.waitForFunction(exp => !tickerPending && !$('ticker-text').classList.contains('swap') && $('live').textContent.trim() === exp, expectedLine, { timeout: 2500 });
        await p.waitForFunction(() => getComputedStyle($('ticker-text')).opacity === '1', null, { timeout: 2500 });
        const st = await readTickerState(p);
        t.equal(st.factText, expectedLine, `approved line matches verbatim ("${expectedLine.slice(0, 36)}...")`);
        t.equal(st.factText, st.expectedFact, 'visible line agrees with tickerI');
        t.equal(st.activeId, 'ticker', 'focus persists on #ticker');
        t.equal(st.cueVisible, true, 'Next-fact cue stays visible in Dark theme');
        t.equal(st.btnOpacity, '1', 'outer #ticker stays opaque in Dark theme');
        t.equal(st.txOpacity, '1', 'inner text settles to opacity 1');
        t.equal(st.interval, false, 'interval stays stopped while focused');
        stepLog.push({ idx: st.idx, factText: st.factText, liveCount: st.liveWrites.length });
      }
      const finalSt = await readTickerState(p);
      t.equal(finalSt.idx, 0, 'sequence wraps cleanly from 13 to 0');
      t.equal(finalSt.liveWrites, approvedSeq, 'each consecutive step announced once verbatim in exact approved order');
      await saveShot(t, '05-dark-settled');

      writeTrace(t, 'w5-s4-12-hidden-pagehide', {
        viewport: t.viewport,
        hiddenAuto,
        afterUnhideAuto,
        hiddenManual,
        afterUnhideManual,
        pagehideManual,
        pagehideAuto,
        stepLog,
        finalSt,
      });
    },
  },
];
