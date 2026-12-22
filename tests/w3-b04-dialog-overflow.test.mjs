// WF-7 W3-B04 — W5-S5-06 (read-overflow):
// Named, visibly focusable overflowing reading regions in #sc-lightbox, #sc-win, #sc-fact, #sc-over, and #sc-help;
// native vertical scroll keys on focused reading regions without preventing default; padStep vertical reading to
// the very last line and back before leaving the body; era stepping, Tab trap with zero background-play wrap,
// exact opener focus return, no jump on open, no dead tabindex when non-overflowing, and intact form fields.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W3_B04_OUT_DIR || '';

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

async function snap(p, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames', 'w5-s5-06');
  await mkdir(dir, { recursive: true });
  await p.screenshot({ path: join(dir, name) });
}

function parseRgb(str) {
  const m = String(str || '').match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  return m ? [+m[1], +m[2], +m[3]] : null;
}

function lum([r, g, b]) {
  const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(a, b) {
  if (!a || !b) return 0;
  const l1 = lum(a), l2 = lum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export const tests = [
  {
    name: 'W5-S5-06 (read-overflow): longest postcard (#sc-lightbox) and Trail result (#sc-win) at 568x320 and 863x256 with bigText & reducedMotion reveal every line via keyboard alone and pad alone with unobscured focus indicator, era stepping, strict Tab trap, and exact opener return',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      const trace = { viewports: [], invariants: null };

      const lastLineExpr = (containerSel, textSel) => ({ containerSel, textSel });

      async function measureReading(dialogSel, textSel) {
        return p.evaluate(({ dialogSel, textSel }) => {
          const sc = document.querySelector(dialogSel);
          const pb = sc.querySelector('.panel-body');
          const pan = sc.querySelector('.panel');
          const head = sc.querySelector('.panel-head');
          const foot = sc.querySelector('.panel-foot');
          const ae = document.activeElement;
          const pbR = pb.getBoundingClientRect();
          const panR = pan.getBoundingClientRect();
          const headR = head ? head.getBoundingClientRect() : null;
          const footR = foot ? foot.getBoundingClientRect() : null;
          const cs = getComputedStyle(pb);
          const aeCs = ae ? getComputedStyle(ae) : null;
          const aeR = ae ? ae.getBoundingClientRect() : null;

          // Measure exact first & last rendered line rects inside textSel via Range!
          const textHost = sc.querySelector(textSel);
          let firstLine = null, lastLine = null;
          if (textHost) {
            const walker = document.createTreeWalker(textHost, NodeFilter.SHOW_TEXT);
            let node, firstNode = null, lastNode = null;
            while ((node = walker.nextNode())) {
              if (node.textContent && node.textContent.trim()) {
                if (!firstNode) firstNode = node;
                lastNode = node;
              }
            }
            if (firstNode) {
              const r = document.createRange();
              r.selectNodeContents(firstNode);
              const rects = [...r.getClientRects()].filter(x => x.width > 0 && x.height > 0);
              if (rects.length) firstLine = { top: +rects[0].top.toFixed(1), bottom: +rects[0].bottom.toFixed(1) };
            }
            if (lastNode) {
              const r = document.createRange();
              r.selectNodeContents(lastNode);
              const rects = [...r.getClientRects()].filter(x => x.width > 0 && x.height > 0);
              if (rects.length) {
                const l = rects[rects.length - 1];
                lastLine = { top: +l.top.toFixed(1), bottom: +l.bottom.toFixed(1) };
              }
            }
          }

          return {
            scrollTop: Math.round(pb.scrollTop),
            clientHeight: Math.round(pb.clientHeight),
            scrollHeight: Math.round(pb.scrollHeight),
            maxScroll: Math.max(0, Math.round(pb.scrollHeight - pb.clientHeight)),
            overflows: pb.scrollHeight > pb.clientHeight + 2,
            role: pb.getAttribute('role'),
            ariaLabel: pb.getAttribute('aria-label') || '',
            tabIndexAttr: pb.getAttribute('tabindex'),
            pbIsActive: ae === pb,
            activeId: ae?.id || '',
            activeInDialog: !!(ae && sc.contains(ae)),
            cvInert: cv.inert,
            hudInert: $('hud').inert,
            pbOutlineWidth: parseFloat(cs.outlineWidth) || 0,
            pbOutlineStyle: cs.outlineStyle,
            pbOutlineColor: cs.outlineColor,
            pbOutlineOffset: parseFloat(cs.outlineOffset) || 0,
            pbFocusVisible: pb.matches(':focus-visible'),
            aeOutlineWidth: aeCs ? (parseFloat(aeCs.outlineWidth) || 0) : 0,
            aeOutlineStyle: aeCs ? aeCs.outlineStyle : 'none',
            aeOutlineColor: aeCs ? aeCs.outlineColor : '',
            panelBg: getComputedStyle(pan).backgroundColor,
            pbRect: { top: +pbR.top.toFixed(1), bottom: +pbR.bottom.toFixed(1), left: +pbR.left.toFixed(1), right: +pbR.right.toFixed(1) },
            panRect: { top: +panR.top.toFixed(1), bottom: +panR.bottom.toFixed(1), left: +panR.left.toFixed(1), right: +panR.right.toFixed(1) },
            headBottom: headR ? +headR.bottom.toFixed(1) : null,
            footTop: footR ? +footR.top.toFixed(1) : null,
            aeRect: aeR ? { top: +aeR.top.toFixed(1), bottom: +aeR.bottom.toFixed(1), left: +aeR.left.toFixed(1), right: +aeR.right.toFixed(1) } : null,
            firstLine,
            lastLine,
            lastLineVisible: !!(lastLine && lastLine.bottom <= pbR.bottom + 1.5 && lastLine.top >= pbR.top - 1.5),
            firstLineVisible: !!(firstLine && firstLine.top >= pbR.top - 1.5 && firstLine.bottom <= pbR.bottom + 1.5),
            pbInsidePanel: pbR.top >= panR.top - 1 && pbR.bottom <= panR.bottom + 1 && pbR.left >= panR.left - 1 && pbR.right <= panR.right + 1,
            pbClearOfChrome: (!headR || pbR.top >= headR.bottom - 1) && (!footR || pbR.bottom <= footR.top + 1),
          };
        }, { dialogSel, textSel });
      }

      try {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'sound', false);
        await t.game('act', 'setting', 'bigText', true);
        await t.game('act', 'setting', 'theme', 'light');

        // Unlock all 7 eras and solve Superior Bathhouse + prior Trail stops so stepping & Win cards are real.
        await p.evaluate(() => {
          SAVE.best.classic = Math.max(SAVE.best.classic || 0, 5000);
          if (SAVE.best.diff?.standard) SAVE.best.diff.standard.classic = Math.max(SAVE.best.diff.standard.classic || 0, 5000);
          SAVE.eras = ERAS.map(e => e.id);
          SAVE.cards = Object.keys(CARDS);
          SAVE.trail.done = ['display-spring', 'hale-bathhouse', 'maurice-spring-fountain', 'fordyce-bathhouse'];
          SAVE.trail.stars = { 'display-spring': 3, 'hale-bathhouse': 3, 'maurice-spring-fountain': 3, 'fordyce-bathhouse': 3 };
          persist();
        });

        for (const vp of [{ tag: '568x320', width: 568, height: 320 }, { tag: '863x256', width: 863, height: 256 }]) {
          await p.setViewportSize({ width: vp.width, height: vp.height });
          await p.waitForFunction(([w, h]) => VW === w && VH === h, [vp.width, vp.height]);
          const vpTrace = { tag: vp.tag, lightboxKbd: {}, lightboxPad: {}, winKbd: {}, winPad: {} };

          // =================================================================
          // A. LONGEST POSTCARD (#sc-lightbox, Midcentury Vapors, 195 chars)
          //    Opened from #cards-era button.pic-btn in #sc-cards
          // =================================================================
          await t.game('scene', 'cards');
          await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
          const openerSel = '#cards-era article[data-card-id="era:midcentury"] button.pic-btn';
          await p.evaluate(sel => {
            const btn = document.querySelector(sel);
            btn.scrollIntoView({ block: 'center', behavior: 'auto' });
            btn.focus({ preventScroll: true });
          }, openerSel);
          await p.keyboard.press('Enter');
          await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
          await t.waitFrames(2);

          // A1. Check open state (no jump on open, named overflowing reading region)
          const lbOpen = await measureReading('#sc-lightbox', '#lb-cap');
          vpTrace.lightboxKbd.open = lbOpen;
          t.equal([lbOpen.activeId, lbOpen.scrollTop], ['lb-close', 0], `${vp.tag} lightbox: opens on #lb-close at scrollTop 0 without jumping`);
          t.equal(lbOpen.overflows, true, `${vp.tag} lightbox: longest postcard overflows at ${vp.tag} bigText`);
          t.equal(lbOpen.role, 'region', `${vp.tag} lightbox: reading body has role="region"`);
          t.expect(lbOpen.ariaLabel.length >= 6, `${vp.tag} lightbox: reading body has accessible name (${lbOpen.ariaLabel})`);
          t.equal(lbOpen.tabIndexAttr, '0', `${vp.tag} lightbox: overflowing reading body has tabindex="0"`);

          // A2. Keyboard-only: Tab onto reading region, check unobscured >=3px :focus-visible outline
          await p.keyboard.press('Tab');
          await t.waitFrames(1);
          const lbKbdTop = await measureReading('#sc-lightbox', '#lb-cap');
          vpTrace.lightboxKbd.focusedTop = lbKbdTop;
          const lbOutlineContrast = contrastRatio(parseRgb(lbKbdTop.pbOutlineColor), parseRgb(lbKbdTop.panelBg));
          vpTrace.lightboxKbd.outlineContrast = +lbOutlineContrast.toFixed(2);
          t.equal(lbKbdTop.pbIsActive, true, `${vp.tag} lightbox kbd: first Tab lands on reading region`);
          t.expect(lbKbdTop.pbFocusVisible && lbKbdTop.pbOutlineWidth >= 3 && lbKbdTop.pbOutlineStyle !== 'none',
            `${vp.tag} lightbox kbd: visible >=3px focus indicator (${lbKbdTop.pbOutlineStyle} ${lbKbdTop.pbOutlineWidth}px, fv=${lbKbdTop.pbFocusVisible})`);
          t.expect(lbOutlineContrast >= 3.0, `${vp.tag} lightbox kbd: focus outline contrast >= 3:1 (got ${lbOutlineContrast.toFixed(2)})`);
          t.equal([lbKbdTop.pbInsidePanel, lbKbdTop.pbClearOfChrome], [true, true], `${vp.tag} lightbox kbd: reading region & focus ring unobscured inside panel`);
          await snap(p, `w5-s5-06-lightbox-${vp.tag}-kbd-top.png`);

          // Verify native vertical keys on focused reading region are NOT prevented by window keydown!
          const nativeCheck = await p.evaluate(() => {
            const pb = document.querySelector('#sc-lightbox .panel-body');
            const results = {};
            for (const key of ['ArrowDown', 'PageDown', 'End', 'Home', 'ArrowUp']) {
              const ev = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
              pb.dispatchEvent(ev);
              results[key] = !ev.defaultPrevented;
            }
            return results;
          });
          vpTrace.lightboxKbd.nativeKeysAllowed = nativeCheck;
          t.equal(nativeCheck, { ArrowDown: true, PageDown: true, End: true, Home: true, ArrowUp: true },
            `${vp.tag} lightbox kbd: native vertical keys not intercepted on focused reading region`);

          // Drive REAL native keyboard ArrowDown / PageDown / End to bottom (allowing Chromium's native compositor scroll to settle)!
          await p.keyboard.press('ArrowDown');
          await p.waitForFunction(() => document.querySelector('#sc-lightbox .panel-body').scrollTop > 0, null, { timeout: 2500 });
          const lbAfterDown = await measureReading('#sc-lightbox', '#lb-cap');
          await p.keyboard.press('End');
          await p.waitForFunction(() => {
            const pb = document.querySelector('#sc-lightbox .panel-body');
            return pb.scrollTop >= pb.scrollHeight - pb.clientHeight - 2;
          }, null, { timeout: 2500 });
          await t.waitFrames(2);
          const lbKbdBot = await measureReading('#sc-lightbox', '#lb-cap');
          vpTrace.lightboxKbd.afterArrowDown = lbAfterDown.scrollTop;
          vpTrace.lightboxKbd.bottom = lbKbdBot;
          t.expect(lbAfterDown.scrollTop > 0, `${vp.tag} lightbox kbd: native ArrowDown scrolls reading region (${lbAfterDown.scrollTop})`);
          t.equal(lbKbdBot.lastLineVisible, true, `${vp.tag} lightbox kbd: native End reveals very last line (${JSON.stringify(lbKbdBot.lastLine)} in ${JSON.stringify(lbKbdBot.pbRect)})`);
          await snap(p, `w5-s5-06-lightbox-${vp.tag}-kbd-bottom.png`);

          // Return to top with native Home!
          await p.keyboard.press('Home');
          await p.waitForFunction(() => document.querySelector('#sc-lightbox .panel-body').scrollTop <= 1, null, { timeout: 2500 });
          await t.waitFrames(2);
          const lbKbdHome = await measureReading('#sc-lightbox', '#lb-cap');
          vpTrace.lightboxKbd.homeScrollTop = lbKbdHome.scrollTop;
          t.equal([lbKbdHome.scrollTop, lbKbdHome.firstLineVisible], [0, true], `${vp.tag} lightbox kbd: native Home returns to top line`);

          // Step eras with ArrowRight -> ArrowLeft while focused on reading region!
          await p.keyboard.press('ArrowRight');
          await t.waitFrames(1);
          const afterRight = await p.evaluate(() => ({ title: $('lb-title').textContent, inLb: $('sc-lightbox').contains(document.activeElement), activeTag: document.activeElement?.tagName }));
          await p.keyboard.press('ArrowLeft');
          await t.waitFrames(1);
          const afterLeft = await p.evaluate(() => ({ title: $('lb-title').textContent, inLb: $('sc-lightbox').contains(document.activeElement) }));
          vpTrace.lightboxKbd.eraStep = { afterRight, afterLeft };
          t.equal([afterRight.title, afterRight.inLb], ['Revival Years', true], `${vp.tag} lightbox kbd: ArrowRight steps to Revival Years without losing focus`);
          t.equal([afterLeft.title, afterLeft.inLb], ['Midcentury Vapors', true], `${vp.tag} lightbox kbd: ArrowLeft steps back to Midcentury Vapors`);

          // Full Tab + Shift+Tab cycle: stays strictly trapped inside #sc-lightbox (zero wrap into play!)
          const tabTrap = [];
          for (let i = 0; i < 8; i++) {
            await p.keyboard.press('Tab');
            tabTrap.push(await p.evaluate(() => ({ inLb: $('sc-lightbox').contains(document.activeElement), cvInert: cv.inert, id: document.activeElement?.id || document.activeElement?.className })));
          }
          await p.keyboard.press('Shift+Tab');
          const shiftBack = await p.evaluate(() => $('sc-lightbox').contains(document.activeElement));
          vpTrace.lightboxKbd.tabTrapCount = tabTrap.length;
          t.expect(tabTrap.every(x => x.inLb && x.cvInert) && shiftBack, `${vp.tag} lightbox kbd: Tab & Shift+Tab stay trapped with #cv inert`);

          // Dismiss via Escape -> returns to exact opener button.pic-btn!
          await p.keyboard.press('Escape');
          await p.waitForFunction(() => !$('sc-lightbox').classList.contains('on'), null, { timeout: 3000 });
          const lbKbdReturn = await p.evaluate(sel => ({
            openerFocused: document.activeElement === document.querySelector(sel),
            activeCard: document.activeElement?.closest('article')?.dataset?.cardId || '',
          }), openerSel);
          vpTrace.lightboxKbd.return = lbKbdReturn;
          t.equal(lbKbdReturn, { openerFocused: true, activeCard: 'era:midcentury' }, `${vp.tag} lightbox kbd: Escape returns focus to exact opener`);

          // =================================================================
          // B. LONGEST POSTCARD — PAD-ONLY ROUTE (opened via mouse click to prove
          //    gamepad focus indicator still renders crisply after pointer modality!)
          // =================================================================
          await p.click(openerSel);
          await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
          await t.waitFrames(2);

          // Press Pad Down -> enters reading region -> reads to last line BEFORE leaving body!
          const lbPadDownTrace = [];
          let enteredBody = false, reachedLastLineInBody = false, leftBodyAfterBottom = false;
          for (let step = 0; step < 18; step++) {
            await p.evaluate(() => { padDirection('Down'); });
            await t.waitFrames(1);
            const m = await measureReading('#sc-lightbox', '#lb-cap');
            lbPadDownTrace.push({ step, scrollTop: m.scrollTop, pbIsActive: m.pbIsActive, activeId: m.activeId, lastLineVisible: m.lastLineVisible, outlineW: m.pbOutlineWidth, outlineStyle: m.pbOutlineStyle });
            if (m.pbIsActive) {
              enteredBody = true;
              if (m.lastLineVisible) reachedLastLineInBody = true;
            } else if (enteredBody) {
              leftBodyAfterBottom = reachedLastLineInBody && m.activeId === 'lb-prev';
              break;
            }
          }
          vpTrace.lightboxPad.downTrace = lbPadDownTrace;
          const lbPadBot = await measureReading('#sc-lightbox', '#lb-cap');
          t.equal([enteredBody, reachedLastLineInBody, leftBodyAfterBottom], [true, true, true],
            `${vp.tag} lightbox pad: Down enters reading region, reveals last line, then steps to #lb-prev (${JSON.stringify(lbPadDownTrace)})`);
          const padBodySnap = lbPadDownTrace.find(x => x.pbIsActive);
          t.expect(padBodySnap && padBodySnap.outlineStyle !== 'none' && padBodySnap.outlineW >= 3, `${vp.tag} lightbox pad: >=3px focus indicator visible on reading region during pad traversal`);

          // Step Up once back onto body at bottom, capture screenshot, then continue Up to scrollTop 0!
          await p.evaluate(() => { padDirection('Up'); });
          await t.waitFrames(1);
          await snap(p, `w5-s5-06-lightbox-${vp.tag}-pad-bottom.png`);
          let returnedTopInBody = false, leftToCloseAfterTop = false;
          for (let step = 0; step < 18; step++) {
            const cur = await measureReading('#sc-lightbox', '#lb-cap');
            if (cur.pbIsActive && cur.scrollTop === 0 && cur.firstLineVisible) returnedTopInBody = true;
            await p.evaluate(() => { padDirection('Up'); });
            await t.waitFrames(1);
            const after = await measureReading('#sc-lightbox', '#lb-cap');
            if (after.pbIsActive && after.scrollTop === 0 && after.firstLineVisible) returnedTopInBody = true;
            if (!after.pbIsActive && after.activeId === 'lb-close') {
              leftToCloseAfterTop = returnedTopInBody;
              break;
            }
          }
          vpTrace.lightboxPad.upReturn = { returnedTopInBody, leftToCloseAfterTop };
          t.equal([returnedTopInBody, leftToCloseAfterTop], [true, true], `${vp.tag} lightbox pad: Up reads back to top line before stepping to #lb-close`);

          // Pad step era via LB/RB AND via navigating to #lb-next + A, then dismiss via Pad B!
          const padEra = await p.evaluate(() => {
            padButton('RB');
            const t1 = $('lb-title').textContent;
            padButton('LB');
            const t2 = $('lb-title').textContent;
            // Navigate via Right to #lb-next and press A
            for (let i = 0; i < 6 && document.activeElement?.id !== 'lb-next'; i++) padDirection('Right');
            const onNext = document.activeElement?.id === 'lb-next';
            padButton('A');
            const t3 = $('lb-title').textContent;
            padButton('B'); // dismiss!
            return { t1, t2, onNext, t3, lbOn: $('sc-lightbox').classList.contains('on'), openerFocused: document.activeElement === document.querySelector('#cards-era article[data-card-id="era:midcentury"] button.pic-btn') };
          });
          vpTrace.lightboxPad.eraAndDismiss = padEra;
          t.equal(padEra, { t1: 'Revival Years', t2: 'Midcentury Vapors', onNext: true, t3: 'Revival Years', lbOn: false, openerFocused: true },
            `${vp.tag} lightbox pad: era stepping (RB/LB & #lb-next+A) and B dismiss restore exact opener`);

          // =================================================================
          // C. LONGEST TRAIL RESULT (#sc-win, Superior Bathhouse, 283-char card)
          // =================================================================
          async function openSuperiorWin() {
            await p.evaluate(() => {
              newGame({ mode: 'trail', level: 'superior-bathhouse' });
              S.over = true; S.won = true; S.undosUsed = 1; // 2 stars -> also includes replay tip for max height!
              if (!SAVE.trail.done.includes('superior-bathhouse')) SAVE.trail.done.push('superior-bathhouse');
              SAVE.trail.stars['superior-bathhouse'] = 2;
              UI.trailWin = { stars: 2, prev: 0, undos: 1, first: true };
              UI.resultId = nextRevision();
              showWinTrail();
            });
            await p.waitForSelector('#sc-win.on', { timeout: 4000 });
            await t.waitFrames(2);
          }

          // C1. Keyboard-only route on #sc-win
          await openSuperiorWin();
          const winOpen = await measureReading('#sc-win', '#win-card');
          vpTrace.winKbd.open = winOpen;
          t.equal([winOpen.activeId, winOpen.scrollTop], ['b-next', 0], `${vp.tag} win: opens on #b-next at scrollTop 0 without jumping`);
          t.equal(winOpen.overflows, true, `${vp.tag} win: Superior Bathhouse result overflows at ${vp.tag} bigText`);
          t.equal(winOpen.role, 'region', `${vp.tag} win: reading body has role="region"`);
          t.expect(winOpen.ariaLabel.length >= 6, `${vp.tag} win: reading body has accessible name (${winOpen.ariaLabel})`);
          t.equal(winOpen.tabIndexAttr, '0', `${vp.tag} win: overflowing reading body has tabindex="0"`);

          // Shift+Tab from #b-next lands directly on reading region!
          await p.keyboard.press('Shift+Tab');
          await t.waitFrames(1);
          const winKbdTop = await measureReading('#sc-win', '#win-card');
          vpTrace.winKbd.focusedTop = winKbdTop;
          t.equal(winKbdTop.pbIsActive, true, `${vp.tag} win kbd: Shift+Tab from #b-next lands on reading region`);
          t.expect(winKbdTop.pbFocusVisible && winKbdTop.pbOutlineWidth >= 3 && winKbdTop.pbInsidePanel && winKbdTop.pbClearOfChrome,
            `${vp.tag} win kbd: unobscured >=3px focus indicator on reading region`);
          await snap(p, `w5-s5-06-win-${vp.tag}-kbd-top.png`);

          // Native ArrowDown + End reveal the VERY LAST LINE of Superior Bathhouse card!
          await p.keyboard.press('ArrowDown');
          await p.waitForFunction(() => document.querySelector('#sc-win .panel-body').scrollTop > 0, null, { timeout: 2500 });
          const winAfterDown = await measureReading('#sc-win', '#win-card');
          await p.keyboard.press('End');
          await p.waitForFunction(() => {
            const pb = document.querySelector('#sc-win .panel-body');
            return pb.scrollTop >= pb.scrollHeight - pb.clientHeight - 2;
          }, null, { timeout: 2500 });
          await t.waitFrames(2);
          const winKbdBot = await measureReading('#sc-win', '#win-card');
          vpTrace.winKbd.afterArrowDown = winAfterDown.scrollTop;
          vpTrace.winKbd.bottom = winKbdBot;
          t.expect(winAfterDown.scrollTop > 0, `${vp.tag} win kbd: native ArrowDown scrolls reading region`);
          t.equal(winKbdBot.lastLineVisible, true, `${vp.tag} win kbd: native End reveals very last line (${JSON.stringify(winKbdBot.lastLine)} in ${JSON.stringify(winKbdBot.pbRect)})`);
          await snap(p, `w5-s5-06-win-${vp.tag}-kbd-bottom.png`);

          await p.keyboard.press('Home');
          await p.waitForFunction(() => document.querySelector('#sc-win .panel-body').scrollTop <= 1, null, { timeout: 2500 });
          await t.waitFrames(2);
          const winKbdHome = await measureReading('#sc-win', '#win-card');
          t.equal(winKbdHome.scrollTop, 0, `${vp.tag} win kbd: native Home returns to top`);

          // Full Tab loop stays trapped inside #sc-win (zero wrap into play!)
          const winTabs = [];
          for (let i = 0; i < 8; i++) {
            await p.keyboard.press('Tab');
            winTabs.push(await p.evaluate(() => ({ inWin: $('sc-win').contains(document.activeElement), cvInert: cv.inert })));
          }
          t.expect(winTabs.every(x => x.inWin && x.cvInert), `${vp.tag} win kbd: Tab stays strictly trapped inside #sc-win with #cv inert`);

          // Dismiss via Escape -> returns cleanly to Spring Trail!
          await p.keyboard.press('Escape');
          await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
          const winKbdClose = await p.evaluate(() => ({ scene: S.scene, inTrail: $('sc-trail').contains(document.activeElement) }));
          vpTrace.winKbd.close = winKbdClose;
          t.equal(winKbdClose, { scene: 'trail', inTrail: true }, `${vp.tag} win kbd: Escape dismisses cleanly to Spring Trail`);

          // C2. Gamepad-only route on #sc-win
          await openSuperiorWin();
          // Press Up from #b-next -> enters reading region -> press Down repeatedly to reveal last line before leaving body!
          await p.evaluate(() => { padDirection('Up'); });
          await t.waitFrames(1);
          const winPadEntered = await measureReading('#sc-win', '#win-card');
          t.equal(winPadEntered.pbIsActive, true, `${vp.tag} win pad: Up from #b-next enters reading region`);
          t.expect(winPadEntered.pbOutlineStyle !== 'none' && winPadEntered.pbOutlineWidth >= 3, `${vp.tag} win pad: >=3px focus indicator visible on reading region`);

          const winPadTrace = [];
          let winReachedLast = false, winLeftAfterBottom = false;
          for (let step = 0; step < 18; step++) {
            await p.evaluate(() => { padDirection('Down'); });
            await t.waitFrames(1);
            const m = await measureReading('#sc-win', '#win-card');
            winPadTrace.push({ step, scrollTop: m.scrollTop, pbIsActive: m.pbIsActive, activeId: m.activeId, lastLineVisible: m.lastLineVisible });
            if (m.pbIsActive && m.lastLineVisible) winReachedLast = true;
            if (!m.pbIsActive && m.activeId === 'b-next') {
              winLeftAfterBottom = winReachedLast;
              break;
            }
          }
          vpTrace.winPad.downTrace = winPadTrace;
          t.equal([winReachedLast, winLeftAfterBottom], [true, true],
            `${vp.tag} win pad: Down reads to very last line before stepping to #b-next (${JSON.stringify(winPadTrace)})`);

          // Re-enter body at bottom via Up, snap screenshot, then Up back to scrollTop 0, then Pad B dismiss!
          await p.evaluate(() => { padDirection('Up'); });
          await t.waitFrames(1);
          await snap(p, `w5-s5-06-win-${vp.tag}-pad-bottom.png`);
          let winBackTop = false;
          for (let step = 0; step < 18; step++) {
            await p.evaluate(() => { padDirection('Up'); });
            await t.waitFrames(1);
            const m = await measureReading('#sc-win', '#win-card');
            if (m.pbIsActive && m.scrollTop === 0) { winBackTop = true; break; }
          }
          await p.evaluate(() => { padButton('B'); });
          await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
          const winPadClose = await p.evaluate(() => ({ scene: S.scene, inTrail: $('sc-trail').contains(document.activeElement) }));
          vpTrace.winPad.upAndClose = { winBackTop, winPadClose };
          t.equal([winBackTop, winPadClose.scene, winPadClose.inTrail], [true, 'trail', true],
            `${vp.tag} win pad: Up returns to top and B dismisses cleanly to Spring Trail`);

          trace.viewports.push(vpTrace);
        }

        // ===================================================================
        // D. INVARIANTS: non-overflowing dialog has NO tabindex="0", #ov-hero
        //    opener return, Level-24 #sc-win initial focus on #b-trail2, Dark
        //    mode focus contrast >= 3:1, and Settings fields not intercepted.
        // ===================================================================
        await p.setViewportSize(origVp);
        await p.waitForFunction(() => VW === 1280 && VH === 800);
        await t.game('act', 'setting', 'bigText', false);

        // D1. Non-overflowing postcard (Frontier Springs at 1280x800 normal text) -> NO tabindex!
        await t.game('scene', 'cards');
        await p.evaluate(() => openLightbox(1, document.querySelector('#cards-era article[data-card-id="era:frontier"] button.pic-btn')));
        await p.waitForSelector('#sc-lightbox.on', { timeout: 3000 });
        await t.waitFrames(2);
        const nonOverflow = await p.evaluate(() => {
          const pb = document.querySelector('#sc-lightbox .panel-body');
          return { overflows: pb.scrollHeight > pb.clientHeight + 2, tabIndex: pb.getAttribute('tabindex'), inControls: padControls().includes(pb) };
        });
        await p.keyboard.press('Escape');

        // D2. #ov-hero opener return + Dark mode focus ring contrast at 568x320 bigText!
        await t.game('act', 'setting', 'theme', 'dark');
        await t.game('act', 'setting', 'bigText', true);
        await p.setViewportSize({ width: 568, height: 320 });
        await p.waitForFunction(() => VW === 568 && VH === 320);
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('setState', { board: Array.from({ length: 81 }, (_, k) => (k % 2 ? 0 : 1)), tray: [{ id: 'o4' }, { id: 'o4' }, { id: 'o4' }], score: 1600, placed: 40, undoLeft: 0 });
        await p.evaluate(() => { UI.skipEnd = true; });
        await p.waitForSelector('#sc-over.on', { timeout: 5000 });
        await p.evaluate(() => { $('ov-hero').focus({ preventScroll: true }); });
        await p.keyboard.press('Enter');
        await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
        await t.waitFrames(2);
        await p.keyboard.press('Tab');
        await t.waitFrames(1);
        const darkLb = await measureReading('#sc-lightbox', '#lb-cap');
        const darkContrast = contrastRatio(parseRgb(darkLb.pbOutlineColor), parseRgb(darkLb.panelBg));
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => !$('sc-lightbox').classList.contains('on'), null, { timeout: 3000 });
        const ovHeroReturn = await p.evaluate(() => document.activeElement?.id || '');

        // D3. Level-24 #sc-win with #b-next hidden still focuses #b-trail2 on open (even when overflowing)!
        const lvl24 = await p.evaluate(() => {
          const last = LEVELS[LEVELS.length - 1];
          newGame({ mode: 'trail', level: last.id });
          S.over = true; S.won = true; S.undosUsed = 0;
          UI.trailWin = { stars: 3, prev: 0, undos: 0, first: false };
          showWinTrail();
          const pb = document.querySelector('#sc-win .panel-body');
          return { activeId: document.activeElement?.id || '', scrollTop: pb.scrollTop, tabIndex: pb.getAttribute('tabindex') };
        });

        // D4. Settings <select> & <input type="range"> are NOT intercepted by scrollModalBody!
        await t.game('scene', 'settings');
        await p.waitForSelector('#sc-settings.on', { timeout: 4000 });
        const fieldCheck = await p.evaluate(() => {
          const sel = $('s-theme'), rng = $('s-volume');
          sel.focus();
          const e1 = new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true, cancelable: true });
          sel.dispatchEvent(e1);
          rng.focus();
          const e2 = new KeyboardEvent('keydown', { key: 'Home', bubbles: true, cancelable: true });
          rng.dispatchEvent(e2);
          return { selectAllowed: !e1.defaultPrevented, rangeAllowed: !e2.defaultPrevented };
        });

        trace.invariants = { nonOverflow, darkContrast: +darkContrast.toFixed(2), ovHeroReturn, lvl24, fieldCheck };
        t.equal(nonOverflow, { overflows: false, tabIndex: null, inControls: false }, 'non-overflowing postcard omits tabindex="0"');
        t.expect(darkLb.pbIsActive && darkLb.pbOutlineWidth >= 3 && darkContrast >= 3.0,
          `Dark mode reading region focus contrast >= 3:1 (got ${darkContrast.toFixed(2)})`);
        t.equal(ovHeroReturn, 'ov-hero', 'closing postcard opened from #ov-hero returns focus to #ov-hero');
        t.equal([lvl24.activeId, lvl24.scrollTop], ['b-trail2', 0], 'Level-24 #sc-win keeps initial focus on #b-trail2 without jumping');
        t.equal(fieldCheck, { selectAllowed: true, rangeAllowed: true }, 'Settings select and range fields never intercepted');
      } finally {
        await p.setViewportSize(origVp);
        await t.game('act', 'setting', 'bigText', false);
        await t.game('act', 'setting', 'theme', 'light');
      }

      await saveTrace('w5-s5-06-dialog-overflow.json', trace);
    },
  },
];
