// WF-7 Wave 6, Batch W6-B04 — W6-S4-04 (merged W6-S5-03; CD-WF6-17, CD-WF2-08, CD-WF4-08, CD-WF4-02):
// Coupled portrait onboarding layout contract:
// (1) tipRender() latches portrait needRoom across the entire active onboarding session (!!UI.tip),
//     preventing mid-tutorial board/tray jumps between Tips 1..4 and reclaiming space cleanly once
//     on #tip-skip or tipEnd() after teachingBusy() clears.
// (2) computeLayout() uses a fixed worst-case 3-line non-bigText tipRoom floor (~76px) and scales
//     minTray proportionally (~90-94px) on compact portrait phones, raising 320x568 onboarding board
//     size to >=240px (>=24px cells) with 0px^2 overlap across all 4 tips, >=12px uniform tray pitch,
//     preserved bottom-row cancel clearance, and clean 375x667 Skip expansion.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B04_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s4-04', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function setVp(p, width, height) {
  await p.setViewportSize({ width, height });
  await p.waitForFunction(([w, h]) => VW === w && VH === h, [width, height], { timeout: 6000 });
}

function measureLayoutAndOverlaps() {
  const hit = (a, b) => a.width > 0 && b.width > 0 && a.left < b.right - 0.1 && a.right > b.left + 0.1 && a.top < b.bottom - 0.1 && a.bottom > b.top + 0.1;
  const toRect = ({ x, y, w, h, size }) => ({ left: x, top: y, right: x + (w ?? size), bottom: y + (h ?? size), width: w ?? size, height: h ?? size });
  const tipEl = $('tip');
  const tipOn = tipEl.classList.contains('on');
  const tipR = tipOn ? tipEl.getBoundingClientRect() : { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 };
  const infoR = toRect(LAY.info);
  const boardR = toRect(LAY.board);
  const slotRs = LAY.slots.map(toRect);
  const hudR = $('hud').getBoundingClientRect();
  const minPiecePitch = S.tray.reduce((m, tr, k) => {
    if (!tr) return m;
    return Math.min(m, slotPieceGeom(k).s);
  }, Infinity);
  return {
    vw: VW,
    vh: VH,
    tipOn,
    tipCur: UI.tip ? UI.tip.cur : null,
    tipActive: !!UI.tip,
    lastTipRoom: !!UI.lastTipRoom,
    tipPending: !!UI.tipPending,
    tipH: Math.round(tipR.height),
    tipTop: +tipR.top.toFixed(1),
    tipBottom: +tipR.bottom.toFixed(1),
    boardSize: LAY.board.size,
    boardY: LAY.board.y,
    boardCell: +LAY.board.cell.toFixed(2),
    infoY: LAY.info.y,
    infoH: LAY.info.h,
    infoW: LAY.info.w,
    slot0Y: +LAY.slots[0].y.toFixed(1),
    slot0H: +LAY.slots[0].h.toFixed(1),
    slotBottom: +Math.max(...slotRs.map(s => s.bottom)).toFixed(1),
    minPiecePitch: Number.isFinite(minPiecePitch) ? +minPiecePitch.toFixed(2) : null,
    overlaps: {
      hudInfo: hit(hudR, infoR),
      infoBoard: hit(infoR, boardR),
      boardSlots: slotRs.some(s => hit(boardR, s)),
      tipSlots: tipOn && slotRs.some(s => hit(tipR, s)),
      tipBoard: tipOn && hit(tipR, boardR),
      tipInfo: tipOn && hit(tipR, infoR),
      tipViewport: tipOn && tipR.bottom > VH + 0.5,
      tipTextClipped: tipOn && $('tip-text').scrollHeight > $('tip-text').clientHeight + 1,
    },
  };
}

export const tests = [
  {
    name: 'W6-S4-04 (small_phone_onboarding_board_scale): 320x568 onboarding keeps LAY.board.size >= 240 (>= 24px cells), >= 12px tray pitch, and 0 px^2 overlap across all 4 tips + 375x667 Skip expansion',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 390, height: 844 };
      try {
        // 1. 320x568 fresh Classic onboarding
        await setVp(p, 320, 568);
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('sound', false);
          setSetting('motion', 'reduced');
          setSetting('bigText', false);
          SAVE.settings.tipsSeen = false;
          newGame({ mode: 'classic', seed: 321 });
          resize(true);
        });
        await t.waitFrames(2);
        const entry320 = await p.evaluate(measureLayoutAndOverlaps);
        await saveShot(t, '320x568-onboarding-entry');

        t.equal(entry320.tipOn, true, '320x568 starts with onboarding #tip visible');
        t.expect(entry320.boardSize >= 240 && entry320.boardCell >= 24,
          `320x568 onboarding board >= 240px (>=24px cells), got size=${entry320.boardSize}, cell=${entry320.boardCell}`);
        t.expect(entry320.minPiecePitch >= 12,
          `320x568 onboarding tray piece pitch >= 12px (got ${entry320.minPiecePitch})`);
        t.equal(entry320.overlaps, {
          hudInfo: false, infoBoard: false, boardSlots: false,
          tipSlots: false, tipBoard: false, tipInfo: false, tipViewport: false, tipTextClipped: false,
        }, `320x568 entry has 0 px^2 overlaps (${JSON.stringify(entry320.overlaps)}, slotBottom=${entry320.slotBottom}, tipTop=${entry320.tipTop})`);

        // Sweep all 4 tips (goal, verb [touch/tap/key], rule [refill/end], heat) plus longest Daily 3-line goal tip at 320x568!
        for (const step of [
          { mode: 'classic', k: 'goal', input: 'touch', tap: false },
          { mode: 'classic', k: 'verb', input: 'touch', tap: true },
          { mode: 'classic', k: 'verb', input: 'key', tap: false },
          { mode: 'classic', k: 'rule', input: 'touch', tap: false },
          { mode: 'classic', k: 'heat', input: 'touch', tap: false },
          { mode: 'daily', k: 'goal', input: 'touch', tap: false },
        ]) {
          const st = await p.evaluate(({ step, fnSrc }) => {
            const meas = eval('(' + fnSrc + ')');
            if (S.mode !== step.mode) {
              SAVE.settings.tipsSeen = false;
              newGame({ mode: step.mode, seed: 321 });
            }
            UI.input = step.input;
            setSetting('tapPlace', step.tap);
            tipShow(step.k);
            resize(true);
            return meas();
          }, { step, fnSrc: measureLayoutAndOverlaps.toString() });
          const tag = `320x568 ${step.mode}/${step.k}/${step.input}${step.tap ? '/tap' : ''}`;
          t.expect(st.boardSize >= 240 && st.boardCell >= 24,
            `${tag}: board >= 240px (got ${st.boardSize} / ${st.boardCell}px, tipH=${st.tipH})`);
          t.equal(st.boardSize, entry320.boardSize,
            `${tag}: tipRoom stays stable across tips without shifting board (${st.boardSize} vs ${entry320.boardSize})`);
          t.equal(st.overlaps, {
            hudInfo: false, infoBoard: false, boardSlots: false,
            tipSlots: false, tipBoard: false, tipInfo: false, tipViewport: false, tipTextClipped: false,
          }, `${tag}: 0 px^2 overlap (slotBottom=${st.slotBottom}, tipTop=${st.tipTop}, tipH=${st.tipH})`);
        }

        // Skip tips at 320x568 -> expands board cleanly once
        await p.evaluate(() => {
          SAVE.settings.tipsSeen = false;
          setSetting('tapPlace', false);
          UI.input = 'touch';
          newGame({ mode: 'classic', seed: 321 });
          resize(true);
        });
        await t.waitFrames(2);
        await p.click('#tip-skip');
        await t.waitFrames(2);
        const afterSkip320 = await p.evaluate(measureLayoutAndOverlaps);
        await saveShot(t, '320x568-after-skip');
        t.equal(afterSkip320.tipOn, false, '320x568 Skip hides #tip');
        t.expect(afterSkip320.boardSize > entry320.boardSize,
          `320x568 Skip reclaims tipRoom cleanly (${entry320.boardSize} -> ${afterSkip320.boardSize})`);

        // 2. 375x667 fresh Classic onboarding + Skip expansion (tests/visual.test.mjs:886-890)
        await setVp(p, 375, 667);
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('sound', false);
          setSetting('motion', 'reduced');
          SAVE.settings.tipsSeen = false;
          newGame({ mode: 'classic', seed: 321 });
          resize(true);
        });
        await t.waitFrames(2);
        const entry375 = await p.evaluate(measureLayoutAndOverlaps);
        await saveShot(t, '375x667-onboarding-entry');
        t.equal(entry375.tipOn, true, '375x667 starts with #tip visible');
        t.equal(entry375.overlaps.tipSlots, false, '375x667 #tip has 0 px^2 overlap with tray slots');
        await p.click('#tip-skip');
        await t.waitFrames(2);
        const afterSkip375 = await p.evaluate(measureLayoutAndOverlaps);
        await saveShot(t, '375x667-after-skip');
        t.expect(afterSkip375.boardSize > entry375.boardSize,
          `375x667 Skip expands board cleanly (${entry375.boardSize} -> ${afterSkip375.boardSize})`);
      } finally {
        await setVp(p, origVp.width, origVp.height);
        await t.game('act', 'setting', 'motion', 'system');
      }
    },
  },
  {
    name: 'W6-S4-04 (portrait_onboarding_stable_board_geometry): zero mid-onboarding board or slot jumps across Moves 1-2 on 320x568 & 375x667, expanding once on #tip-skip or tipEnd()',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 390, height: 844 };
      try {
        for (const [vw, vh] of [[320, 568], [375, 667]]) {
          await setVp(p, vw, vh);
          await p.evaluate(() => {
            localStorage.clear();
            loadSave();
            $('inset').style.padding = '0';
            window.__game.backGuard({ android: false });
            setSetting('sound', false);
            setSetting('motion', 'full');
            setSetting('bigText', false);
            SAVE.settings.tipsSeen = false;
            showScene('title');
          });
          await p.click('#b-classic');
          await p.waitForSelector('#tip.on', { timeout: 4000 });
          await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 4000 });

          const m0 = await p.evaluate(measureLayoutAndOverlaps);
          t.equal([m0.tipOn, m0.tipCur, m0.lastTipRoom], [true, 'goal', true], `${vw}x${vh} Move 0 starts on goal tip with latched tipRoom`);

          // Placement 1: starter o4 at (0,0) -> clears Tip 1 (UI.tip.cur becomes null while onboarding session continues)
          await t.game('act', 'place', 0, 0, 0);
          await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 4000 });
          const m1 = await p.evaluate(measureLayoutAndOverlaps);
          if (vw === 320) await saveShot(t, '320x568-after-move1-between-tips');

          t.equal([m1.tipActive, m1.tipCur, m1.tipOn, m1.lastTipRoom], [true, null, false, true],
            `${vw}x${vh} Move 1 hides Tip 1 while keeping onboarding tipRoom latched`);
          t.equal([m1.boardSize, m1.boardY, m1.slot0Y], [m0.boardSize, m0.boardY, m0.slot0Y],
            `${vw}x${vh} Move 1 produces ZERO board/tray jump (${JSON.stringify([m1.boardSize, m1.boardY, m1.slot0Y])} vs ${JSON.stringify([m0.boardSize, m0.boardY, m0.slot0Y])})`);

          // Placement 2: starter i3h at (2,0) -> triggers Tip 3 ('rule')
          await t.game('act', 'place', 1, 2, 0);
          await p.waitForSelector('#tip.on', { timeout: 4000 });
          await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 4000 });
          const m2 = await p.evaluate(measureLayoutAndOverlaps);
          if (vw === 320) await saveShot(t, '320x568-after-move2-rule-tip');

          t.equal([m2.tipActive, m2.tipCur, m2.tipOn, m2.lastTipRoom], [true, 'rule', true, true],
            `${vw}x${vh} Move 2 shows rule tip inside latched reservation`);
          t.equal([m2.boardSize, m2.boardY, m2.slot0Y], [m0.boardSize, m0.boardY, m0.slot0Y],
            `${vw}x${vh} Move 2 produces ZERO board/tray jump (${JSON.stringify([m2.boardSize, m2.boardY, m2.slot0Y])} vs ${JSON.stringify([m0.boardSize, m0.boardY, m0.slot0Y])})`);
          t.equal(m2.overlaps.tipSlots, false, `${vw}x${vh} Move 2 rule tip has 0 px^2 slot overlap`);

          // Dismiss onboarding via #tip-skip -> single clean expansion
          await p.click('#tip-skip');
          await p.waitForFunction(() => !UI.tipPending && !UI.lastTipRoom && window.__game.isIdle(), null, { timeout: 4000 });
          const mSkip = await p.evaluate(measureLayoutAndOverlaps);
          t.equal([mSkip.tipActive, mSkip.tipOn, mSkip.lastTipRoom], [false, false, false],
            `${vw}x${vh} #tip-skip releases tipRoom cleanly`);
          t.expect(mSkip.boardSize > m0.boardSize,
            `${vw}x${vh} #tip-skip expands board cleanly once (${m0.boardSize} -> ${mSkip.boardSize})`);

          // Also verify natural tipEnd(false) completion reclaims tipRoom cleanly once
          await p.evaluate(() => {
            SAVE.settings.tipsSeen = false;
            newGame({ mode: 'classic', seed: 321 });
            resize(true);
          });
          await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 4000 });
          const mNat0 = await p.evaluate(measureLayoutAndOverlaps);
          await p.evaluate(() => { tipEnd(false); });
          await p.waitForFunction(() => !UI.tipPending && !UI.lastTipRoom && window.__game.isIdle(), null, { timeout: 4000 });
          const mNat1 = await p.evaluate(measureLayoutAndOverlaps);
          t.expect(mNat1.boardSize > mNat0.boardSize,
            `${vw}x${vh} natural tipEnd() expands board cleanly once (${mNat0.boardSize} -> ${mNat1.boardSize})`);
        }
      } finally {
        await setVp(p, origVp.width, origVp.height);
        await t.game('act', 'setting', 'motion', 'system');
      }
    },
  },
];
