// WF-7 W2-B12 — W2-S5-08 (merged W5-S5-14, W5-S1-23, W5-S2-08, W5-S3-09, W6-S2-20):
// Deep-link #sc-over award links to the exact newly earned Era postcard / Water card in #sc-cards,
// preserve mounted #sc-over (or restore by stable data-link-key if rebuilt) at the exact saved scrollTop
// and live opener focus across Back, Escape, touch tap, and gamepad B with zero recount, animation replay,
// reward sound, credit inflation, or share runId change, while keeping Lightbox preview & Post-Loss Undo intact.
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

async function applyView(p, w, h, { big = false, theme = 'light', motion = 'full' } = {}) {
  await p.setViewportSize({ width: w, height: h });
  await p.evaluate(({ big, theme, motion }) => {
    $('inset').style.padding = '0';
    setSetting('tipsSeen', true);
    setSetting('bigText', big);
    setSetting('theme', theme);
    setSetting('motion', motion);
    setSetting('sound', false);
    resize(true);
  }, { big, theme, motion });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

// Create a real finished Classic loss with Undo available, a later unlocked Era (Roaring Spa Town, index 3)
// and a newly earned Water card below the fold (w400 = Water's age: 400 years), while keeping later eras (4..6) locked.
async function finishClassicWithAwards(t) {
  await t.page.evaluate(() => {
    localStorage.clear();
    loadSave();
    setSetting('tipsSeen', true);
    setSetting('sound', false);
    SAVE.best.classic = 850;
    SAVE.eraMax = 3; // Ancient, Frontier, Gilded, Roaring unlocked; Mid-Century/Resorts/Modern locked
    SAVE.stats.lines = 45; // below 50 (w500 unlocks at 50 groups -> crossing 50 earns w500!)
    persist();
  });
  await t.game('newGame', { mode: 'classic', seed: 19 });
  await t.game('setState', {
    board: checker(),
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    score: 899,
    ptsPlace: 299,
    ptsClear: 600,
    ptsBonus: 0,
    era: 3,
    heat: 4,
    bestHeat: 7,
    groups: 8, // 45 + 8 = 53 >= 50 -> earns w500 ('Water’s age: 500 years')!
    placed: 40,
    undoLeft: 1,
  });
  await t.page.evaluate(() => {
    UI.newEras = ['Roaring Spa Town'];
    UI.freshCards.add('era:roaring');
  });
  await t.game('act', 'place', 0, 0, 1);
  await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
  // Wait for countUp to finish so we can verify zero recount on return
  await t.page.waitForFunction(() => !UI.countRaf && $('ov-count').textContent.trim() === '900', null, { timeout: 4000 });
  await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

export const tests = [
  {
    name: 'W2-S5-08 (sight_award_return, award-return, ui4_card_return_once, w5s1_reward_return, tb-w6s2-20-back): era & water award links deep-link directly to the exact earned card and Back/Escape/pad B restore the exact live opener & scrollTop without recount, animation, audio, or runId replay, keeping Undo intact',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      try {
        for (const [w, h, tag] of [[320, 568, '320'], [1280, 800, '1280']]) {
          await applyView(p, w, h, { big: false, theme: 'light', motion: 'full' });
          await finishClassicWithAwards(t);

          const init = await p.evaluate(() => ({
            resultId: UI.resultId,
            shareRunId: UI.shareSnapshot?.runId || '',
            score: S.score,
            games: SAVE.stats.games,
            lines: SAVE.stats.lines,
            links: [...document.querySelectorAll('#ov-stats .stat-link')].map(b => ({
              text: b.textContent.trim(),
              linkKey: b.dataset.linkKey || '',
              cardId: b.dataset.cardId || '',
            })),
          }));
          t.expect(init.links.some(l => l.text.includes('Roaring Spa Town')), `${tag}: Era postcard link present`);
          t.expect(init.links.some(l => l.text.includes('500 years')), `${tag}: Water card link present`);

          // Instrument countUp & cues to prove ZERO recount / reward cues on detours
          await p.evaluate(() => {
            window.__w2b12CountCalls = 0;
            if (!window.__origCountUp) {
              window.__origCountUp = countUp;
              countUp = (el, to) => { window.__w2b12CountCalls++; return window.__origCountUp(el, to); };
            }
            CUE_LOG.length = 0;
          });

          // 1. Scroll to Era postcard link (below fold on 320px), activate by Enter -> exact Roaring card visible immediately!
          const eraBefore = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            const link = [...pb.querySelectorAll('.stat-link')].find(b => b.textContent.includes('Roaring Spa Town'));
            link.scrollIntoView({ block: 'center', behavior: 'auto' });
            link.focus();
            window.__eraLinkRef = link;
            return { scrollTop: pb.scrollTop, linkKey: link.dataset.linkKey || '' };
          });
          await p.keyboard.press('Enter');
          await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
          const eraInCards = await p.evaluate(() => {
            const pb = document.querySelector('#sc-cards .panel-body');
            const card = document.querySelector('#sc-cards [data-card-id="era:roaring"]');
            const pbR = pb.getBoundingClientRect();
            const cR = card ? card.getBoundingClientRect() : null;
            const tabs = $('cards-tabs');
            const tabsBot = tabs && getComputedStyle(tabs).position === 'sticky' ? tabs.getBoundingClientRect().bottom : pbR.top;
            return {
              found: !!card,
              visibleNow: !!(cR && cR.top >= tabsBot - 4 && cR.top < pbR.bottom - 20),
              activeCardId: document.activeElement?.dataset?.cardId || '',
              activeIsPicBtn: document.activeElement?.classList?.contains('pic-btn') || false,
              scrollTop: pb.scrollTop,
            };
          });
          t.equal(eraInCards.found && eraInCards.visibleNow, true, `${tag}: Roaring Spa Town earned card is immediately visible on entry (${JSON.stringify(eraInCards)})`);
          t.equal([eraInCards.activeCardId, eraInCards.activeIsPicBtn], ['era:roaring', true], `${tag}: focus lands on Roaring Spa Town postcard action`);
          if (tag === '320') await saveShot(t, 's508-cards-era-roaring-320');

          // Inspect art from the focused earned postcard button (Enter -> Lightbox -> Escape returns to exact .pic-btn & scrollTop!)
          await p.keyboard.press('Enter');
          await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
          const lbTitle = await p.textContent('#lb-title');
          t.equal(lbTitle, 'Roaring Spa Town', `${tag}: Enter on focused earned postcard opens Roaring Spa Town Lightbox`);
          await p.keyboard.press('Escape');
          const afterLbInCards = await p.evaluate(() => ({
            lbOn: $('sc-lightbox').classList.contains('on'),
            activeCardId: document.activeElement?.dataset?.cardId || '',
            scrollTop: document.querySelector('#sc-cards .panel-body').scrollTop,
          }));
          t.equal([afterLbInCards.lbOn, afterLbInCards.activeCardId], [false, 'era:roaring'], `${tag}: Lightbox Escape returns to Roaring .pic-btn`);
          t.expect(Math.abs(afterLbInCards.scrollTop - eraInCards.scrollTop) <= 2, `${tag}: Lightbox Escape preserves Cards scrollTop`);

          // Return from Cards to Over via Escape -> EXACT live DOM button, exact scrollTop, 0 recount, 0 animations, 0 end cues, same runId!
          await p.keyboard.press('Escape');
          await p.waitForSelector('#sc-over.on', { timeout: 4000 });
          const eraBack = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            const ae = document.activeElement;
            const pbR = pb.getBoundingClientRect(), aeR = ae.getBoundingClientRect();
            const running = $('sc-over').getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => a.animationName || 'anon');
            const endCues = CUE_LOG.filter(c => ['over', 'win', 'best', 'card'].includes(c));
            return {
              sameNode: ae === window.__eraLinkRef,
              text: ae?.textContent?.trim() || '',
              visible: aeR.top >= pbR.top - 2 && aeR.bottom <= pbR.bottom + 2,
              scrollTop: pb.scrollTop,
              scoreTxt: $('ov-count').textContent.trim(),
              countCalls: window.__w2b12CountCalls,
              running,
              endCues,
              resultId: UI.resultId,
              shareRunId: UI.shareSnapshot?.runId || '',
              games: SAVE.stats.games,
            };
          });
          t.equal([eraBack.sameNode, eraBack.visible, eraBack.scoreTxt, eraBack.countCalls, eraBack.running, eraBack.endCues],
            [true, true, '900', 0, [], []], `${tag}: Escape from Era card restores exact live link with 0 recount/animations/cues (${JSON.stringify(eraBack)})`);
          t.expect(Math.abs(eraBack.scrollTop - eraBefore.scrollTop) <= 2, `${tag}: Escape preserves Over scrollTop (${eraBack.scrollTop} vs ${eraBefore.scrollTop})`);
          t.equal([eraBack.resultId, eraBack.shareRunId, eraBack.games], [init.resultId, init.shareRunId, init.games], `${tag}: resultId, shareRunId & games count unchanged`);
          if (tag === '320') await saveShot(t, 's508-over-return-era-320');

          // 2. Scroll to SECOND earned link (Water card) -> open, verify exact w500 card visible immediately, return with Back button, reopen, return with Gamepad B!
          const waterBefore = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            const link = [...pb.querySelectorAll('.stat-link')].find(b => b.textContent.includes('500 years'));
            link.scrollIntoView({ block: 'center', behavior: 'auto' });
            link.focus();
            window.__waterLinkRef = link;
            return { scrollTop: pb.scrollTop };
          });
          // First visit -> click Back button
          await p.evaluate(() => window.__waterLinkRef.click());
          await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
          const waterInCards = await p.evaluate(() => {
            const pb = document.querySelector('#sc-cards .panel-body');
            const card = document.querySelector('#sc-cards [data-card-id="water:w500"]');
            const pbR = pb.getBoundingClientRect(), cR = card ? card.getBoundingClientRect() : null;
            const tabs = $('cards-tabs');
            const tabsBot = tabs && getComputedStyle(tabs).position === 'sticky' ? tabs.getBoundingClientRect().bottom : pbR.top;
            return {
              found: !!card,
              visibleNow: !!(cR && cR.top >= tabsBot - 4 && cR.top < pbR.bottom - 20),
              activeCardId: document.activeElement?.dataset?.cardId || '',
            };
          });
          t.equal([waterInCards.found, waterInCards.visibleNow, waterInCards.activeCardId], [true, true, 'water:w500'],
            `${tag}: Water card w500 is immediately visible & focused on entry (${JSON.stringify(waterInCards)})`);
          await p.click('#sc-cards [data-back]');
          await p.waitForSelector('#sc-over.on', { timeout: 4000 });
          const waterBack1 = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            const ae = document.activeElement;
            return { sameNode: ae === window.__waterLinkRef, scrollTop: pb.scrollTop, countCalls: window.__w2b12CountCalls };
          });
          t.equal([waterBack1.sameNode, waterBack1.countCalls], [true, 0], `${tag}: Back button returns to exact Water stat-link with 0 recount`);
          t.expect(Math.abs(waterBack1.scrollTop - waterBefore.scrollTop) <= 2, `${tag}: Back button preserves Over scrollTop`);

          // Reopen Water card (blurring first to simulate touch tap without pre-focus!) -> return with Gamepad B!
          await p.evaluate(() => {
            document.activeElement?.blur();
            window.__waterLinkRef.click();
          });
          await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
          await p.evaluate(() => padButton('B'));
          await p.waitForSelector('#sc-over.on', { timeout: 4000 });
          const waterBackPad = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            const ae = document.activeElement;
            return { sameNode: ae === window.__waterLinkRef, scrollTop: pb.scrollTop, countCalls: window.__w2b12CountCalls };
          });
          t.equal([waterBackPad.sameNode, waterBackPad.countCalls], [true, 0], `${tag}: Pad B returns to exact Water stat-link even after touch-style click without pre-focus`);
          t.expect(Math.abs(waterBackPad.scrollTop - waterBefore.scrollTop) <= 2, `${tag}: Pad B preserves Over scrollTop`);

          // 3. Even if #sc-over stats were force-rebuilt during Cards detour (detaching old button), stable data-link-key restores live link silently!
          await p.evaluate(() => window.__waterLinkRef.click());
          await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
          await p.evaluate(() => { UI.overShownSig = 'force-rebuild-test'; });
          await p.keyboard.press('Escape');
          await p.waitForSelector('#sc-over.on', { timeout: 4000 });
          const rebuiltBack = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            const ae = document.activeElement;
            return {
              linkKey: ae?.dataset?.linkKey || '',
              connected: document.contains(ae),
              scrollTop: pb.scrollTop,
              scoreTxt: $('ov-count').textContent.trim(),
              countCalls: window.__w2b12CountCalls,
              shareRunId: UI.shareSnapshot?.runId || '',
            };
          });
          t.equal([rebuiltBack.linkKey, rebuiltBack.connected, rebuiltBack.scoreTxt, rebuiltBack.countCalls, rebuiltBack.shareRunId],
            ['award:water', true, '900', 0, init.shareRunId], `${tag}: stable data-link-key recovers live opener silently without recount or new shareRunId`);
          t.expect(Math.abs(rebuiltBack.scrollTop - waterBefore.scrollTop) <= 2, `${tag}: silent rebuild preserves Over scrollTop`);

          // 4. Inspect #ov-hero Lightbox and return -> then activate Undo once -> restores 899, 40 placed, 0 undoLeft!
          const heroBefore = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            $('ov-hero').scrollIntoView({ block: 'center', behavior: 'auto' });
            $('ov-hero').focus();
            return pb.scrollTop;
          });
          await p.click('#ov-hero');
          await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
          await p.keyboard.press('Escape');
          const heroAfter = await p.evaluate(() => ({
            activeId: document.activeElement?.id || '',
            scrollTop: document.querySelector('#sc-over .panel-body').scrollTop,
          }));
          t.equal(heroAfter.activeId, 'ov-hero', `${tag}: Lightbox Escape returns focus to #ov-hero`);
          t.expect(Math.abs(heroAfter.scrollTop - heroBefore) <= 2, `${tag}: Lightbox Escape preserves Over scrollTop`);

          await p.click('#b-ovundo');
          const afterUndo = await t.state();
          t.equal([afterUndo.scene, afterUndo.over, afterUndo.score, afterUndo.placed, afterUndo.undoLeft],
            ['game', false, 899, 40, 0], `${tag}: single Post-Loss Undo after card detours restores exact prior turn`);
        }
      } finally {
        await p.evaluate(() => {
          if (window.__origCountUp) { countUp = window.__origCountUp; delete window.__origCountUp; }
        });
        await applyView(p, origVp.width, origVp.height, { big: false, theme: 'light', motion: 'reduced' });
      }
    },
  },
  {
    name: 'W2-S5-08 (tb_ui_card_return, erg-dialog-return): locked era preview stays excluded from owned count with step-by-step opener/scroll restore; fresh opens start at scrollTop 0; keyboard & gamepad traverse long modals cleanly',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      try {
        for (const [w, h, big, tag] of [[320, 568, true, '320-big'], [568, 320, false, '568x320'], [1280, 800, false, '1280']]) {
          // Daily Soak finishing on a locked era (era 4 Mid-Century while Classic eraMax = 1 -> Frontier) + newly earned Water card below fold!
          await p.evaluate(() => {
            localStorage.clear();
            loadSave();
            SAVE.eraMax = 1; // Only Ancient & Frontier unlocked (2 of 7)
            SAVE.stats.lines = 20; // +10 -> 30 >= 25 earns w250
            persist();
          });
          await applyView(p, w, h, { big, theme: 'light', motion: 'reduced' });
          await t.game('newGame', { mode: 'daily', date: '2026-12-12', seed: 12 });
          await t.game('setState', {
            board: checker(),
            tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
            score: 1600,
            ptsPlace: 400,
            ptsClear: 1200,
            ptsBonus: 0,
            era: 4, // Mid-Century Resort (locked in Classic!)
            heat: 5,
            bestHeat: 8,
            groups: 10,
            placed: 50,
            undoLeft: 1,
          });
          await t.game('act', 'place', 0, 0, 1);
          await p.waitForSelector('#sc-over.on', { timeout: 6000 });
          await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

          // 1. Open earned Water card link (below fold) -> verify immediately visible, then return
          const wBefore = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            const link = [...pb.querySelectorAll('.stat-link')].find(b => b.dataset.linkKey === 'award:water');
            link.scrollIntoView({ block: 'center', behavior: 'auto' });
            const st = pb.scrollTop;
            link.click();
            return { st, cardId: link.dataset.cardId };
          });
          await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
          const cardCheck = await p.evaluate(cid => {
            const pb = document.querySelector('#sc-cards .panel-body');
            const card = document.querySelector(`#sc-cards [data-card-id="${cid}"]`);
            const pbR = pb.getBoundingClientRect(), cR = card ? card.getBoundingClientRect() : null;
            const tabs = $('cards-tabs');
            const tabsBot = tabs && getComputedStyle(tabs).position === 'sticky' ? tabs.getBoundingClientRect().bottom : pbR.top;
            return {
              found: !!card,
              visible: !!(cR && cR.top >= tabsBot - 4 && cR.top < pbR.bottom - 10),
              eraSub: $('cards-era-sub').textContent,
              eraMax: SAVE.eraMax,
            };
          }, wBefore.cardId);
          t.equal([cardCheck.found, cardCheck.visible, cardCheck.eraMax], [true, true, 1], `${tag}: earned Water card immediately visible & eraMax still 1`);
          t.expect(cardCheck.eraSub.includes('2 of 7 collected'), `${tag}: locked preview era excluded from owned count (${cardCheck.eraSub})`);

          // Tab from focused Water <article> inside #sc-cards stays trapped inside modal & reaches Back button!
          await p.keyboard.press('Tab');
          const afterTabInCards = await p.evaluate(() => ({
            inCards: $('sc-cards').contains(document.activeElement),
            tag: document.activeElement?.tagName || '',
          }));
          t.equal(afterTabInCards.inCards, true, `${tag}: Tab from focused earned card stays trapped inside #sc-cards`);

          await p.keyboard.press('Escape');
          await p.waitForSelector('#sc-over.on', { timeout: 4000 });
          const backW = await p.evaluate(() => ({
            linkKey: document.activeElement?.dataset?.linkKey || '',
            scrollTop: document.querySelector('#sc-over .panel-body').scrollTop,
          }));
          t.equal(backW.linkKey, 'award:water', `${tag}: Escape restores Water link opener`);
          t.expect(Math.abs(backW.scrollTop - wBefore.st) <= 2, `${tag}: Escape restores Water link scrollTop`);

          // 2. Inspect locked preview painting via #ov-hero -> verify Preview badge & owned count excluded -> close returns to #ov-hero & scrollTop
          const pBefore = await p.evaluate(() => {
            const pb = document.querySelector('#sc-over .panel-body');
            $('ov-hero').scrollIntoView({ block: 'center', behavior: 'auto' });
            const st = pb.scrollTop;
            $('ov-hero').click();
            return st;
          });
          await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
          const prevLb = await p.evaluate(() => ({
            badgeHidden: $('lb-badge').hidden,
            badgeTxt: $('lb-badge').textContent.trim(),
            pos: $('lb-pos').textContent.trim(),
            eraMax: SAVE.eraMax,
          }));
          t.equal([prevLb.badgeHidden, prevLb.badgeTxt, prevLb.eraMax], [false, 'Preview', 1], `${tag}: locked painting labeled Preview and excluded from owned count`);
          t.expect(/2 of 7 unlocked/.test(prevLb.pos), `${tag}: Lightbox pos keeps owned count 2 of 7 (${prevLb.pos})`);
          await p.click('#lb-close');
          const backP = await p.evaluate(() => ({
            lbOn: $('sc-lightbox').classList.contains('on'),
            activeId: document.activeElement?.id || '',
            scrollTop: document.querySelector('#sc-over .panel-body').scrollTop,
          }));
          t.equal([backP.lbOn, backP.activeId], [false, 'ov-hero'], `${tag}: Close button restores #ov-hero`);
          t.expect(Math.abs(backP.scrollTop - pBefore) <= 2, `${tag}: Close button preserves #ov-hero scrollTop`);

          // 3. Gamepad D-pad vertical scrolling on long #sc-over & fresh opens of Settings/Help/Records/Cards start at scrollTop 0!
          if (tag === '320-big') {
            const padOv = await p.evaluate(() => {
              const pb = document.querySelector('#sc-over .panel-body');
              pb.scrollTop = 0;
              $('b-again').focus();
              padDirection('Down');
              const scrolled = pb.scrollTop;
              return { max: pb.scrollHeight - pb.clientHeight, scrolled };
            });
            t.expect(padOv.max <= 4 || padOv.scrolled > 0, `${tag}: gamepad Down scrolls long #sc-over body (${JSON.stringify(padOv)})`);
          }

          await t.game('scene', 'title');
          for (const sc of ['settings', 'help', 'records', 'cards']) {
            await t.game('scene', sc);
            const st0 = await p.evaluate(id => {
              const pb = document.querySelector(`#${id} .panel-body`);
              return { top: pb.scrollTop, targetCount: document.querySelectorAll('#sc-cards .card-target').length };
            }, 'sc-' + sc);
            t.equal(st0.top, 0, `${tag}: fresh open of ${sc} starts at scrollTop 0`);
            if (sc === 'cards') t.equal(st0.targetCount, 0, `${tag}: fresh open of cards has no stale card-target`);
          }
        }
      } finally {
        await applyView(p, origVp.width, origVp.height, { big: false, theme: 'light', motion: 'reduced' });
      }
    },
  },
];
