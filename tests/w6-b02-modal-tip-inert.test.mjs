// WF-7 Wave 6, Batch W6-B02 — W6-P-N02 (CD-WF6-18 / CD-WF5-11 / CD-WF5-12):
// Shared isModalBlockingPlay() modal-layer predicate across syncInertness(), noticesBlocked(),
// tipRender(), tipShow(), and tipExpire() so #tip stays inert and aria-hidden="true" behind
// #sc-reader, #sc-confirm, #sc-lightbox, #sc-fact, and PORTAL.open with paused timers,
// zero background resize() / live-region tip clobber, and clean restoration on modal close.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B02_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-p-n02', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function pressBtn(p, mobile, sel) {
  if (mobile) await p.locator(sel).tap();
  else await p.locator(sel).click();
}

async function waitLiveSettled(p) {
  await p.waitForFunction(() => !liveTimer, null, { timeout: 3000 });
}

export const tests = [
  {
    name: 'W6-P-N02 (reader_onboarding_place_keeps_tip_inert): confirming placements, clearing for heat tip, switching modality, and tabbing inside #sc-reader keeps #tip inert, paused, un-announced, and restores cleanly on close',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', false);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      await t.seed(321);
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await p.waitForFunction(() => S.scene === 'game' && UI.tip && UI.tip.cur === 'goal' && $('tip').classList.contains('on'), null, { timeout: 5000 });

      const beforeOpen = await p.evaluate(() => ({
        cur: UI.tip.cur,
        inert: $('tip').inert,
        ariaHidden: $('tip').getAttribute('aria-hidden'),
        timerOn: !!UI.tip.timer,
      }));
      t.equal(beforeOpen, { cur: 'goal', inert: false, ariaHidden: null, timerOn: true },
        'onboarding starts with active visible #tip');

      // Open Board Reader via keyboard I on desktop or #b-reader on mobile.
      if (mobile) {
        await p.evaluate(() => $('b-reader').focus({ preventScroll: true }));
        await p.locator('#b-reader').tap();
      } else {
        await p.evaluate(() => cv.focus({ preventScroll: true }));
        await p.keyboard.press('i');
      }
      await p.waitForSelector('#sc-reader.on', { timeout: 4000 });
      await waitLiveSettled(p);

      // Install lightweight observer for #live updates and resize calls while #sc-reader is open.
      await p.evaluate(() => {
        window.__w6p02LiveLog = [];
        window.__w6p02ResizeCount = 0;
        const liveEl = $('live');
        if (window.__w6p02Mo) window.__w6p02Mo.disconnect();
        window.__w6p02Mo = new MutationObserver(() => {
          const txt = (liveEl.textContent || '').trim();
          if (txt) window.__w6p02LiveLog.push(txt);
        });
        window.__w6p02Mo.observe(liveEl, { childList: true, characterData: true, subtree: true });
        if (!window.__w6p02OrigResize) window.__w6p02OrigResize = resize;
        resize = function (...args) {
          window.__w6p02ResizeCount++;
          return window.__w6p02OrigResize.apply(this, args);
        };
      });

      const assertTipContained = async (label, expectedCur = null) => {
        const st = await p.evaluate(() => ({
          readerOn: $('sc-reader').classList.contains('on') && !!UI.reader,
          tipCur: UI.tip ? UI.tip.cur : null,
          tipInert: $('tip').inert,
          tipAriaHidden: $('tip').getAttribute('aria-hidden'),
          tipTimer: UI.tip ? !!UI.tip.timer : false,
          tipPausedRem: UI.tip ? UI.tip.pausedRem : 0,
          resizeCount: window.__w6p02ResizeCount,
        }));
        t.equal([st.readerOn, st.tipInert, st.tipAriaHidden, st.tipTimer, st.resizeCount],
          [true, true, 'true', false, 0],
          label + ': #tip stays inert, aria-hidden="true", timer paused, 0 resize calls (' + JSON.stringify(st) + ')');
        if (expectedCur !== null) {
          t.equal(st.tipCur, expectedCur, label + ': UI.tip.cur is ' + expectedCur);
          t.expect(st.tipPausedRem > 0, label + ': UI.tip.pausedRem > 0 (' + st.tipPausedRem + ')');
        }
      };

      await assertTipContained('immediately after opening #sc-reader', 'goal');

      // Move 1 inside #sc-reader: select slot 1 (triggers tipPicked -> tipShow('verb')), Next valid spot, Confirm placement.
      await pressBtn(p, mobile, '#rd-slot-0');
      await assertTipContained('after selecting slot 1 (tipShow verb)', 'verb');
      await pressBtn(p, mobile, '#rd-next-valid');
      await pressBtn(p, mobile, '#rd-confirm');
      await waitLiveSettled(p);
      await assertTipContained('after Move 1 confirm (tipAfterPlace)');

      // Move 2 inside #sc-reader: triggers tipShow('rule') (1 left / 2nd placement).
      await pressBtn(p, mobile, '#rd-slot-1');
      await pressBtn(p, mobile, '#rd-next-valid');
      await pressBtn(p, mobile, '#rd-confirm');
      await waitLiveSettled(p);
      await assertTipContained('after Move 2 confirm (tipShow rule)', 'rule');

      // Move 3 inside #sc-reader: craft a clearing move at (0,0) to trigger tipShow('heat') while #sc-reader stays open!
      await p.evaluate(() => {
        S.board.fill(0);
        for (let c = 1; c < 9; c++) S.board[c] = 1;
        S.tray = [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }];
        UI.sel = -1; UI.ghost = null; UI.ghostCleared = false;
        UI.cur = { r: 0, c: 0 };
        UI.reader.row = 0;
        renderBoardReader();
      });
      await pressBtn(p, mobile, '#rd-slot-0');
      await pressBtn(p, mobile, '#rd-cell-0');
      await pressBtn(p, mobile, '#rd-confirm');
      await waitLiveSettled(p);
      await assertTipContained('after clearing Move 3 confirm (tipShow heat)', 'heat');

      // Trigger modality switches (pointer/keyboard), tapPlace cross-tab sync, and direct tipExpire('heat') while #sc-reader stays open!
      await p.evaluate(() => {
        window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
        window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
        setSetting('tapPlace', !SAVE.settings.tapPlace);
        tipExpire('heat');
      });
      await assertTipContained('after modality switches, tapPlace sync, and tipExpire behind #sc-reader', 'heat');

      // Verify zero tip text leaked into #live announcements while #sc-reader stayed open.
      const liveWhileOpen = await p.evaluate(() => window.__w6p02LiveLog.slice());
      const leakedTip = liveWhileOpen.filter(s => /A clear heats the water|Pieces never turn|1 left: place all 3|Drag a piece|Pick with 1, 2 or 3|Tap a piece/.test(s));
      t.equal(leakedTip, [], 'zero onboarding tip announcements leaked into #live while #sc-reader was open');

      // Tab traversal inside #sc-reader must never reach #tip-skip or escape #sc-reader.
      await p.evaluate(() => $('reader-close').focus({ preventScroll: true }));
      const tabIds = [];
      for (let i = 0; i < 36; i++) {
        await p.keyboard.press('Tab');
        const hit = await p.evaluate(() => {
          const ae = document.activeElement;
          return { id: ae?.id || '', insideReader: !!($('sc-reader') && $('sc-reader').contains(ae)) };
        });
        tabIds.push(hit);
      }
      t.equal(tabIds.some(x => x.id === 'tip-skip'), false, '#tip-skip is unreachable via Tab while #sc-reader is open');
      t.equal(tabIds.every(x => x.insideReader), true, 'Tab traversal stays 100% trapped inside #sc-reader');
      await saveShot(t, 'reader-open-tip-inert');

      // Clear live log, restore resize wrapper, close #sc-reader, and confirm #tip restores cleanly!
      await p.evaluate(() => {
        window.__w6p02LiveLog.length = 0;
        if (window.__w6p02OrigResize) { resize = window.__w6p02OrigResize; delete window.__w6p02OrigResize; }
      });
      await pressBtn(p, mobile, '#reader-close');
      await p.waitForFunction(() => !UI.reader && !$('sc-reader').classList.contains('on'), null, { timeout: 4000 });
      await waitLiveSettled(p);

      const afterClose = await p.evaluate(() => ({
        readerOn: $('sc-reader').classList.contains('on') || !!UI.reader,
        tipOn: $('tip').classList.contains('on'),
        tipCur: UI.tip ? UI.tip.cur : null,
        tipInert: $('tip').inert,
        tipAriaHidden: $('tip').getAttribute('aria-hidden'),
        tipTimer: UI.tip ? !!UI.tip.timer : false,
        tipPausedRem: UI.tip ? UI.tip.pausedRem : -1,
        tipText: $('tip-text').textContent.trim(),
        liveAfter: window.__w6p02LiveLog.slice(),
      }));
      t.equal([afterClose.readerOn, afterClose.tipOn, afterClose.tipCur, afterClose.tipInert, afterClose.tipAriaHidden, afterClose.tipTimer, afterClose.tipPausedRem],
        [false, true, 'heat', false, null, true, 0],
        'closing #sc-reader restores #tip cleanly (un-inert, visible, timer resumed)');
      t.equal(afterClose.tipText, 'A clear heats the water. Scores rise.', 'restored #tip shows deferred heat tip copy');
      t.expect(afterClose.liveAfter.some(s => s.includes('A clear heats the water. Scores rise.')),
        'deferred heat tip announces cleanly once #sc-reader closes: ' + JSON.stringify(afterClose.liveAfter));
      await saveShot(t, 'reader-closed-tip-restored');

      await p.evaluate(() => { if (window.__w6p02Mo) { window.__w6p02Mo.disconnect(); delete window.__w6p02Mo; } });
    },
  },
  {
    name: 'W6-P-N02 (portal_and_secondary_modals_keep_tip_inert): PORTAL.open, #sc-lightbox, and #sc-fact keep #tip inert and paused across tipRender/tipShow/tipExpire and restore cleanly on close',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', false);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
        // Unlock one Ring 2 Trail fact so openFactView() can be exercised cleanly too.
        const r2 = LEVELS.find(l => l.ring === 2 && l.fact);
        if (r2) SAVE.trail.done.push(r2.id);
      });
      await t.seed(321);
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await p.waitForFunction(() => S.scene === 'game' && UI.tip && UI.tip.cur === 'goal' && $('tip').classList.contains('on'), null, { timeout: 5000 });

      // 1. Hosted PORTAL.open modal containment over active onboarding #tip.
      const portalRes = await p.evaluate(() => {
        PORTAL.active = true;
        PORTAL.ready = true;
        PORTAL.open = true;
        suspendNotices(true);
        syncInertness();
        // Trigger every #tip bypass vector while PORTAL.open is true.
        tipShow('rule');
        window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'touch', bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
        setSetting('tapPlace', !SAVE.settings.tapPlace);
        const beforeExpire = {
          inert: $('tip').inert,
          ariaHidden: $('tip').getAttribute('aria-hidden'),
          timer: !!(UI.tip && UI.tip.timer),
          cur: UI.tip ? UI.tip.cur : null,
        };
        tipExpire('rule');
        const during = {
          inert: $('tip').inert,
          ariaHidden: $('tip').getAttribute('aria-hidden'),
          timer: !!(UI.tip && UI.tip.timer),
          cur: UI.tip ? UI.tip.cur : null,
          pausedRem: UI.tip ? UI.tip.pausedRem : 0,
        };
        PORTAL.open = false;
        syncInertness();
        resumeNotices();
        const after = {
          inert: $('tip').inert,
          ariaHidden: $('tip').getAttribute('aria-hidden'),
          timer: !!(UI.tip && UI.tip.timer),
          cur: UI.tip ? UI.tip.cur : null,
        };
        PORTAL.active = false;
        PORTAL.ready = false;
        return { beforeExpire, during, after };
      });
      t.equal(portalRes.beforeExpire, { inert: true, ariaHidden: 'true', timer: false, cur: 'rule' },
        'PORTAL.open keeps #tip inert, aria-hidden, and timer paused across tipShow/modality/tapPlace');
      t.equal([portalRes.during.inert, portalRes.during.ariaHidden, portalRes.during.timer, portalRes.during.cur],
        [true, 'true', false, 'rule'],
        'PORTAL.open blocks tipExpire behind dialog');
      t.expect(portalRes.during.pausedRem >= 800, 'PORTAL.open preserves paused tip remainder');
      t.equal(portalRes.after, { inert: false, ariaHidden: null, timer: true, cur: 'rule' },
        'closing PORTAL.open restores #tip cleanly');

      // 2. #sc-lightbox modal containment over active onboarding #tip.
      const lbRes = await p.evaluate(() => {
        openLightbox(0, cv);
        tipShow('heat');
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Shift', bubbles: true }));
        const beforeExpire = {
          inert: $('tip').inert,
          ariaHidden: $('tip').getAttribute('aria-hidden'),
          timer: !!(UI.tip && UI.tip.timer),
          cur: UI.tip ? UI.tip.cur : null,
        };
        tipExpire('heat');
        const during = {
          inert: $('tip').inert,
          ariaHidden: $('tip').getAttribute('aria-hidden'),
          timer: !!(UI.tip && UI.tip.timer),
          cur: UI.tip ? UI.tip.cur : null,
        };
        closeLightbox(true);
        const after = {
          inert: $('tip').inert,
          ariaHidden: $('tip').getAttribute('aria-hidden'),
          timer: !!(UI.tip && UI.tip.timer),
          cur: UI.tip ? UI.tip.cur : null,
        };
        return { beforeExpire, during, after };
      });
      t.equal(lbRes.beforeExpire, { inert: true, ariaHidden: 'true', timer: false, cur: 'heat' },
        '#sc-lightbox keeps #tip inert, aria-hidden, and timer paused across tipShow/modality');
      t.equal(lbRes.during, { inert: true, ariaHidden: 'true', timer: false, cur: 'heat' },
        '#sc-lightbox blocks tipExpire behind dialog');
      t.equal(lbRes.after, { inert: false, ariaHidden: null, timer: true, cur: 'heat' },
        'closing #sc-lightbox restores #tip cleanly');

      // 3. #sc-fact modal containment over active onboarding #tip.
      const fvRes = await p.evaluate(() => {
        const r2 = LEVELS.find(l => l.ring === 2 && l.fact);
        openFactView(r2.id, cv);
        tipShow('verb');
        window.dispatchEvent(new PointerEvent('pointerdown', { pointerType: 'mouse', bubbles: true }));
        const beforeExpire = {
          inert: $('tip').inert,
          ariaHidden: $('tip').getAttribute('aria-hidden'),
          timer: !!(UI.tip && UI.tip.timer),
          cur: UI.tip ? UI.tip.cur : null,
        };
        tipExpire('verb');
        const during = {
          inert: $('tip').inert,
          ariaHidden: $('tip').getAttribute('aria-hidden'),
          timer: !!(UI.tip && UI.tip.timer),
          cur: UI.tip ? UI.tip.cur : null,
        };
        closeFactView(true);
        const after = {
          inert: $('tip').inert,
          ariaHidden: $('tip').getAttribute('aria-hidden'),
          timer: !!(UI.tip && UI.tip.timer),
          cur: UI.tip ? UI.tip.cur : null,
        };
        return { beforeExpire, during, after };
      });
      t.equal(fvRes.beforeExpire, { inert: true, ariaHidden: 'true', timer: false, cur: 'verb' },
        '#sc-fact keeps #tip inert, aria-hidden, and timer paused across tipShow/modality');
      t.equal(fvRes.during, { inert: true, ariaHidden: 'true', timer: false, cur: 'verb' },
        '#sc-fact blocks tipExpire behind dialog');
      t.equal(fvRes.after, { inert: false, ariaHidden: null, timer: true, cur: 'verb' },
        'closing #sc-fact restores #tip cleanly');
    },
  },
];
