// WF-7 Wave 4, Batch W4-B09 — W4-S2-06 (tb-w4s2-immediate-slot & ceramic-reclaim-flight):
// Non-regression guardrail for immediate slot selection and mid-flight reclaim (implemented in
// Wave 1 93a8fff / W4-S2-01 clearSlotFx(k) in selectSlot(), Wave 1 123c393 / W3-P-N01
// visibleHint()/isAiming() advice preservation, Wave 2 4723b8d / W2-P-N03, Wave 4 53a2a07):
// Verifies on desktop and mobile that:
//   1. Selecting slot 3 with '3' or cycling with a controller (LB/RB) before 90 ms on a fresh
//      3-slot deal cancels only the selected slot's deal FX, renders that piece immediately on
//      the first paint at its exact measured well pose alongside its exact board target, keeps
//      sibling deals staggered, preserves valid paid Hint across aim/cancel while showing only
//      the live preview, and commits immediately on rapid confirm (including with motion off).
//   2. Reclaiming a traveling slot after Undo of a dry placement (160 ms undo-lift while another
//      playable slot remains) or after canceling an invalid drag (220 ms return via invalid drop
//      or Escape) using a number key, controller, or pointer immediately clears the flight FX,
//      renders a single piece and one live preview with zero flying duplicate, and spends once
//      on a legal confirm.
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const EMPTY = () => new Array(81).fill(0);

function writeTrace(name, data) {
  const dir = process.env.W4_B09_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

async function saveShot(t, name) {
  const dir = process.env.W4_B09_SHOTS;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W4-S2-06 (tb-w4s2-immediate-slot): fresh 3-slot deal key 3 & controller LB/RB before 90 ms, immediate post-Undo select, sibling stagger, Hint preservation, rapid confirm & reduced motion',
    viewports: BOTH,
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };

      await t.game('act', 'loadAllArt');
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'setting', 'effects', 'full');

      // -----------------------------------------------------------------------
      // 1. Fresh 3-slot deal: press '3' before 90 ms -> first paint shows slot 2
      //    at exact measured well pose + exact board target, slots 0 & 1 remain
      //    staggered, Hint is suppressed while aiming & restored on cancel, and
      //    rapid Enter commits once with zero delay.
      // -----------------------------------------------------------------------
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: EMPTY(),
        tray: [null, null, { id: 'o1' }],
        score: 0, heat: 0, groups: 0, placed: 0, round: 1, refilledRound: 1, hintRound: -1, undoLeft: 3,
      });
      await t.waitFrames(1);

      const dealKey3 = await p.evaluate(() => {
        const inputLog = [];
        const b = LAY.board, cell = b.cell;

        // Capture every drawPiece call during a deterministic single draw(sampleNow).
        const captureDraw = (sampleNow) => {
          const calls = [];
          const origDrawPiece = drawPiece;
          drawPiece = function (id, x, y, s, alpha, code) {
            const m = ctx.getTransform();
            const sx = m.a / DPR, sy = m.d / DPR;
            const rx = (m.a * x + m.e) / DPR;
            const ry = (m.d * y + m.f) / DPR;
            const pc = PIECES[id];
            const inBoard = rx >= b.gx - cell * 0.6 && rx <= b.gx + 9 * cell && ry >= b.gy - cell * 0.6 && ry <= b.gy + 9 * cell;
            let slotIdx = -1;
            for (let k = 0; k < 3; k++) {
              const sl = LAY.slots[k];
              const cx = rx + pc.wd * s * sx * 0.5, cy = ry + pc.h * s * sy * 0.5;
              if (cx >= sl.x - 4 && cx <= sl.x + sl.w + 4 && cy >= sl.y - 8 && cy <= sl.y + sl.h + 8) {
                slotIdx = k;
                break;
              }
            }
            calls.push({
              id,
              x: +rx.toFixed(2),
              y: +ry.toFixed(2),
              s: +s.toFixed(2),
              sx: +sx.toFixed(4),
              sy: +sy.toFixed(4),
              alpha: +(alpha ?? 1).toFixed(3),
              inBoard,
              slotIdx,
            });
            return origDrawPiece.call(this, id, x, y, s, alpha, code);
          };
          const prevFrozen = UI.fxFrozen;
          UI.fxFrozen = sampleNow;
          try {
            dirty = true;
            draw(sampleNow);
          } finally {
            drawPiece = origDrawPiece;
            UI.fxFrozen = prevFrozen;
          }
          return calls;
        };

        const sendKey = (key, repeat = false) => {
          const target = document.activeElement || window;
          target.dispatchEvent(new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }));
          if (!repeat) target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
          inputLog.push({ key, repeat, sel: UI.sel, ghost: UI.ghost ? { ...UI.ghost } : null, placed: S.placed });
        };

        // Place last piece of round 1 at (0,0) -> triggers fresh 3-slot refill (deal delays 0, 45, 90 ms).
        const refillRes = doPlace(2, 0, 0);
        const dealFxBefore = FX.filter(f => f.type === 'deal').map(f => ({ slot: f.slot, t0: f.t0, dur: f.dur }));
        const tDeal0 = dealFxBefore.length ? Math.min(...dealFxBefore.map(f => f.t0)) : performance.now();
        const sampleT = tDeal0 + 15; // 15 ms into deal: slot 0 animating, slot 1 (<45ms) & slot 2 (<90ms) delayed

        // Sanity check: before selecting slot 2, slot 2 is hidden in drawTray at tDeal0 + 15 ms.
        const beforeSelectCalls = captureDraw(sampleT);
        const slot2BeforeCount = beforeSelectCalls.filter(c => c.slotIdx === 2).length;
        const slot1BeforeCount = beforeSelectCalls.filter(c => c.slotIdx === 1).length;

        // Activate paid Hint on the fresh deal (to verify Hint is suppressed during aim & restored on cancel).
        const hintRes = useHint();
        const hintSlot = UI.hint ? UI.hint.slot : -1;
        // Pick a non-hint slot if Hint chose slot 2; otherwise slot 2 directly for the pre-90 ms check.
        // Force Hint onto slot 0 so we test BOTH pre-90 ms slot 2 selection AND Hint preservation simultaneously!
        const origHintSlot = hintSlot;
        if (UI.hint && UI.hint.slot === 2) {
          const p0 = S.tray[0];
          if (p0) {
            for (let r = 0; r <= 9 - PIECES[p0.id].h; r++) {
              let found = false;
              for (let c = 0; c <= 9 - PIECES[p0.id].wd; c++) {
                if (canPlace(S.board, p0.id, r, c)) {
                  UI.hint = { slot: 0, id: p0.id, r, c, t0: performance.now(), connectorDone: false };
                  found = true;
                  break;
                }
              }
              if (found) break;
            }
          }
        }
        const activeHintBefore = UI.hint ? { slot: UI.hint.slot, id: UI.hint.id, r: UI.hint.r, c: UI.hint.c } : null;
        const hintsUsedBefore = S.hintsUsed;

        // Press '3' well before 90 ms (at sampleT = tDeal0 + 15 ms)!
        $('cv').focus({ preventScroll: true });
        sendKey('3');

        const dealFxAfter = FX.filter(f => f.type === 'deal').map(f => ({
          slot: f.slot,
          offsetMs: Math.round(f.t0 - tDeal0),
          dur: f.dur,
        }));
        const slot2FxAfter = FX.filter(f => f.slot === 2 && SLOT_FX.has(f.type)).map(f => f.type);
        const visHintWhileAiming = visibleHint();

        // First paint right after pressing '3' (still at tDeal0 + 15 ms < 90 ms!).
        const firstPaintCalls = captureDraw(sampleT);
        const gm2 = slotPieceGeom(2, slotReserve(2));
        const slot2Id = S.tray[2].id;
        const wellDraws2 = firstPaintCalls.filter(c => c.slotIdx === 2 && c.id === slot2Id);
        const boardGhostDraws = firstPaintCalls.filter(c => c.inBoard && c.id === slot2Id && Math.abs(c.alpha - 0.44) < 0.05);
        const slot1DrawsAfter = firstPaintCalls.filter(c => c.slotIdx === 1);
        const hintGhostDrawsWhileAiming = activeHintBefore
          ? firstPaintCalls.filter(c => c.inBoard && c.id === activeHintBefore.id && c.slotIdx === -1 && Math.abs(c.x - (b.gx + activeHintBefore.c * cell)) < 1 && Math.abs(c.y - (b.gy + activeHintBefore.r * cell)) < 1 && !(UI.ghost && UI.ghost.r === activeHintBefore.r && UI.ghost.c === activeHintBefore.c && slot2Id === activeHintBefore.id))
          : [];

        // Freeze on this first paint so the test can screenshot the readable well 3 + board target!
        UI.fxFrozen = sampleT;
        dirty = true;
        draw(sampleT);

        return {
          refillOk: !!refillRes.ok,
          tray: S.tray.map(x => x && x.id),
          dealFxBefore: dealFxBefore.map(f => ({ slot: f.slot, offsetMs: Math.round(f.t0 - tDeal0), dur: f.dur })),
          slot2BeforeCount,
          slot1BeforeCount,
          hintOk: !!hintRes.ok,
          origHintSlot,
          activeHintBefore,
          hintsUsedBefore,
          sel: UI.sel,
          ghost: UI.ghost ? { ...UI.ghost } : null,
          visHintWhileAiming: !!visHintWhileAiming,
          slot2FxAfter,
          dealFxAfter,
          gm2: { x: +gm2.x.toFixed(2), y: +gm2.y.toFixed(2), s: +gm2.s.toFixed(2) },
          expectedBoardXY: UI.ghost ? { x: +(b.gx + UI.ghost.c * cell).toFixed(2), y: +(b.gy + UI.ghost.r * cell).toFixed(2), cell: +cell.toFixed(2) } : null,
          wellDraws2,
          boardGhostDraws,
          slot1DrawsAfterCount: slot1DrawsAfter.length,
          hintGhostDrawsWhileAimingCount: hintGhostDrawsWhileAiming.length,
          inputLog,
        };
      });
      await saveShot(t, `w4-s2-06-deal-key3-${t.viewport}`);

      // Continue: Escape cancels aim and restores valid Hint without extra charge, then '3' + rapid Enter + held repeat spends ONCE!
      const dealCancelAndConfirm = await p.evaluate(() => {
        UI.fxFrozen = null;
        const inputLog = [];
        const sendKey = (key, repeat = false) => {
          const target = document.activeElement || window;
          target.dispatchEvent(new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true }));
          if (!repeat) target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
          inputLog.push({ key, repeat, sel: UI.sel, ghost: UI.ghost ? { ...UI.ghost } : null, placed: S.placed });
        };
        const placedBefore = S.placed;
        const hintsBefore = S.hintsUsed;
        sendKey('Escape');
        const visHintRestored = visibleHint();
        const hintsAfterCancel = S.hintsUsed;
        // Re-select slot 3 and immediately fire Enter + held Enter repeat (must commit immediately & spend ONCE).
        sendKey('3');
        const ghostBeforeConfirm = UI.ghost ? { ...UI.ghost } : null;
        sendKey('Enter', false);
        sendKey('Enter', true);
        return {
          visHintRestored: visHintRestored ? { slot: visHintRestored.slot, id: visHintRestored.id, r: visHintRestored.r, c: visHintRestored.c } : null,
          hintsDelta: hintsAfterCancel - hintsBefore,
          ghostBeforeConfirm,
          placedDelta: S.placed - placedBefore,
          slot2AfterConfirm: S.tray[2],
          selAfterConfirm: UI.sel,
          ghostAfterConfirm: UI.ghost,
          inputLog,
        };
      });
      trace.dealKey3 = { ...dealKey3, cancelAndConfirm: dealCancelAndConfirm };

      t.equal(dealKey3.dealFxBefore, [
        { slot: 0, offsetMs: 0, dur: 170 },
        { slot: 1, offsetMs: 45, dur: 170 },
        { slot: 2, offsetMs: 90, dur: 170 },
      ], 'fresh 3-slot deal spawns staggered 0/45/90 ms deal FX');
      t.equal([dealKey3.slot2BeforeCount, dealKey3.slot1BeforeCount], [0, 0], 'before selection at +15 ms, delayed slots 1 & 2 are still waiting for stagger');
      t.equal([dealKey3.sel, dealKey3.slot2FxAfter], [2, []], 'key 3 before 90 ms selects slot 2 and clears only slot 2 FX');
      t.equal(dealKey3.dealFxAfter, [
        { slot: 0, offsetMs: 0, dur: 170 },
        { slot: 1, offsetMs: 45, dur: 170 },
      ], 'sibling slots 0 & 1 keep their 0/45 ms staggered deal FX untouched');
      t.equal(dealKey3.slot1DrawsAfterCount, 0, 'slot 1 remains visually staggered (hidden at +15 ms < 45 ms)');
      t.equal(dealKey3.wellDraws2.length, 1, 'first paint renders slot 2 piece exactly once in its well (zero hidden gap, zero second image)');
      t.expect(
        dealKey3.wellDraws2[0] &&
        Math.abs(dealKey3.wellDraws2[0].x - dealKey3.gm2.x) < 0.6 &&
        Math.abs(dealKey3.wellDraws2[0].y - (dealKey3.gm2.y - 3)) < 0.6 &&
        Math.abs(dealKey3.wellDraws2[0].s - dealKey3.gm2.s) < 0.2 &&
        dealKey3.wellDraws2[0].sx === 1 &&
        dealKey3.wellDraws2[0].sy === 1 &&
        dealKey3.wellDraws2[0].alpha === 1,
        `first paint draws slot 2 at exact measured selected well pose (got ${JSON.stringify(dealKey3.wellDraws2[0])} vs gm=${JSON.stringify(dealKey3.gm2)})`,
      );
      t.expect(dealKey3.ghost && dealKey3.ghost.slot === 2 && dealKey3.ghost.valid, 'key 3 creates valid live board target immediately');
      t.equal(dealKey3.boardGhostDraws.length, 1, 'first paint draws exact board target once');
      t.expect(
        dealKey3.boardGhostDraws[0] &&
        Math.abs(dealKey3.boardGhostDraws[0].x - dealKey3.expectedBoardXY.x) < 0.6 &&
        Math.abs(dealKey3.boardGhostDraws[0].y - dealKey3.expectedBoardXY.y) < 0.6,
        `board ghost aligns with exact target cell (${JSON.stringify(dealKey3.boardGhostDraws[0])} vs ${JSON.stringify(dealKey3.expectedBoardXY)})`,
      );
      t.equal([dealKey3.visHintWhileAiming, dealKey3.hintGhostDrawsWhileAimingCount], [false, 0], 'valid Hint is hidden while aiming slot 2');
      t.equal(dealCancelAndConfirm.visHintRestored, dealKey3.activeHintBefore, 'Escape restores valid Hint without losing advice');
      t.equal(dealCancelAndConfirm.hintsDelta, 0, 'canceling and restoring Hint incurs zero extra hint charge');
      t.equal([dealCancelAndConfirm.placedDelta, dealCancelAndConfirm.slot2AfterConfirm, dealCancelAndConfirm.selAfterConfirm, dealCancelAndConfirm.ghostAfterConfirm],
        [1, null, -1, null], 'rapid Enter + repeat commits immediately and spends slot 2 once');

      // -----------------------------------------------------------------------
      // 2. Fresh 3-slot deal + Controller cycling (LB directly to slot 2 before
      //    90 ms, and RB progressive stepping 0 -> 1 -> 2 keeping remaining stagger).
      // -----------------------------------------------------------------------
      await t.game('newGame', { mode: 'classic', seed: 412 });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: EMPTY(),
        tray: [null, null, { id: 'o1' }],
        score: 0, heat: 0, groups: 0, placed: 0, round: 1, refilledRound: 1, undoLeft: 3,
      });
      await t.waitFrames(1);

      const dealPadLb = await p.evaluate(() => {
        const b = LAY.board, cell = b.cell;
        const origGet = navigator.getGamepads;
        const fake = { id: 'W4-B09 pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
        navigator.getGamepads = () => [fake, null, null, null];
        PAD.connected = true; PAD.dir = ''; PAD.next = 0; PAD.prev = []; PAD.needNeutral = false;
        let tick = 6000;
        const events = [];
        const pressPad = (idx, name) => {
          fake.buttons[idx].pressed = true; pollPad(tick += 20);
          fake.buttons[idx].pressed = false; pollPad(tick += 20);
          events.push({ btn: name, sel: UI.sel, ghost: UI.ghost ? { ...UI.ghost } : null, placed: S.placed });
        };

        try {
          doPlace(2, 0, 0); // refills 3 slots at 0/45/90 ms
          const tDeal0 = Math.min(...FX.filter(f => f.type === 'deal').map(f => f.t0));
          const sampleT = tDeal0 + 20;

          // Controller LB on fresh deal wraps straight to slot 2 before 90 ms!
          pressPad(4, 'LB');
          const dealAfterLb = FX.filter(f => f.type === 'deal').map(f => ({ slot: f.slot, offsetMs: Math.round(f.t0 - tDeal0) }));
          const slot2FxAfterLb = FX.filter(f => f.slot === 2 && SLOT_FX.has(f.type)).map(f => f.type);

          const calls = [];
          const origDrawPiece = drawPiece;
          drawPiece = function (id, x, y, s, alpha, code) {
            const m = ctx.getTransform();
            const sx = m.a / DPR, sy = m.d / DPR;
            const rx = (m.a * x + m.e) / DPR, ry = (m.d * y + m.f) / DPR;
            const pc = PIECES[id];
            const inBoard = rx >= b.gx - cell * 0.6 && rx <= b.gx + 9 * cell && ry >= b.gy - cell * 0.6 && ry <= b.gy + 9 * cell;
            let slotIdx = -1;
            for (let k = 0; k < 3; k++) {
              const sl = LAY.slots[k];
              const cx = rx + pc.wd * s * sx * 0.5, cy = ry + pc.h * s * sy * 0.5;
              if (cx >= sl.x - 4 && cx <= sl.x + sl.w + 4 && cy >= sl.y - 8 && cy <= sl.y + sl.h + 8) { slotIdx = k; break; }
            }
            calls.push({ id, x: +rx.toFixed(2), y: +ry.toFixed(2), s: +s.toFixed(2), sx: +sx.toFixed(4), sy: +sy.toFixed(4), alpha: +(alpha ?? 1).toFixed(3), inBoard, slotIdx });
            return origDrawPiece.call(this, id, x, y, s, alpha, code);
          };
          UI.fxFrozen = sampleT;
          try { dirty = true; draw(sampleT); } finally { drawPiece = origDrawPiece; }
          const gm2 = slotPieceGeom(2, slotReserve(2));
          const slot2Id = S.tray[2].id;
          const wellDraws2 = calls.filter(c => c.slotIdx === 2 && c.id === slot2Id);
          const boardDraws2 = calls.filter(c => c.inBoard && c.id === slot2Id && Math.abs(c.alpha - 0.44) < 0.05);
          const slot1Draws = calls.filter(c => c.slotIdx === 1);
          const placedBeforeA = S.placed;
          UI.fxFrozen = null;
          // Hold A across 2 poll frames -> must commit immediately and spend ONCE.
          fake.buttons[0].pressed = true; pollPad(tick += 20); pollPad(tick += 20);
          fake.buttons[0].pressed = false; pollPad(tick += 20);
          const placedDeltaA = S.placed - placedBeforeA;
          const slot2AfterA = S.tray[2];

          // Now test RB progressive cycling on a fresh 3-slot deal: RB -> slot 0 (1,2 staggered), RB -> slot 1 (2 staggered), RB -> slot 2!
          window.__game.setState({ board: new Array(81).fill(0), tray: [null, null, { id: 'o1' }], score: 0, placed: 0, round: 1, refilledRound: 1 });
          doPlace(2, 0, 0);
          const tDealRb = Math.min(...FX.filter(f => f.type === 'deal').map(f => f.t0));
          pressPad(5, 'RB-1');
          const afterRb1 = { sel: UI.sel, deals: FX.filter(f => f.type === 'deal').map(f => ({ slot: f.slot, offsetMs: Math.round(f.t0 - tDealRb) })) };
          pressPad(5, 'RB-2');
          const afterRb2 = { sel: UI.sel, deals: FX.filter(f => f.type === 'deal').map(f => ({ slot: f.slot, offsetMs: Math.round(f.t0 - tDealRb) })) };
          pressPad(5, 'RB-3');
          const afterRb3 = { sel: UI.sel, deals: FX.filter(f => f.type === 'deal').map(f => ({ slot: f.slot, offsetMs: Math.round(f.t0 - tDealRb) })) };

          return {
            events,
            dealAfterLb,
            slot2FxAfterLb,
            gm2: { x: +gm2.x.toFixed(2), y: +gm2.y.toFixed(2), s: +gm2.s.toFixed(2) },
            wellDraws2,
            boardDraws2,
            slot1DrawsCount: slot1Draws.length,
            placedDeltaA,
            slot2AfterA,
            afterRb1,
            afterRb2,
            afterRb3,
          };
        } finally {
          UI.fxFrozen = null;
          navigator.getGamepads = origGet;
          PAD.connected = false; PAD.dir = ''; PAD.prev = [];
        }
      });
      trace.dealPad = dealPadLb;
      t.equal([dealPadLb.events[0].sel, dealPadLb.slot2FxAfterLb], [2, []], 'controller LB on fresh deal selects slot 2 and clears slot 2 deal FX');
      t.equal(dealPadLb.dealAfterLb, [{ slot: 0, offsetMs: 0 }, { slot: 1, offsetMs: 45 }], 'controller LB preserves slots 0 & 1 deal stagger');
      t.equal([dealPadLb.wellDraws2.length, dealPadLb.boardDraws2.length, dealPadLb.slot1DrawsCount], [1, 1, 0],
        'controller LB first paint shows slot 2 well + board ghost once while slot 1 stays staggered');
      t.expect(
        dealPadLb.wellDraws2[0] &&
        Math.abs(dealPadLb.wellDraws2[0].x - dealPadLb.gm2.x) < 0.6 &&
        Math.abs(dealPadLb.wellDraws2[0].y - (dealPadLb.gm2.y - 3)) < 0.6 &&
        dealPadLb.wellDraws2[0].alpha === 1,
        'controller LB paints slot 2 at exact measured well pose',
      );
      t.equal([dealPadLb.placedDeltaA, dealPadLb.slot2AfterA], [1, null], 'controller A confirms immediately and spends slot 2 once');
      t.equal(dealPadLb.afterRb1, { sel: 0, deals: [{ slot: 1, offsetMs: 45 }, { slot: 2, offsetMs: 90 }] }, 'controller RB step 1 cancels slot 0 deal and keeps 1 & 2 staggered');
      t.equal(dealPadLb.afterRb2, { sel: 1, deals: [{ slot: 2, offsetMs: 90 }] }, 'controller RB step 2 cancels slot 1 deal and keeps slot 2 staggered');
      t.equal(dealPadLb.afterRb3, { sel: 2, deals: [] }, 'controller RB step 3 cancels slot 2 deal');

      // -----------------------------------------------------------------------
      // 3. Immediate selection of returning slot after Undo (160 ms undo-lift)
      //    + empty-slot guard + nudge cancellation.
      // -----------------------------------------------------------------------
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: EMPTY(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 0, heat: 0, groups: 0, placed: 0, round: 1, refilledRound: 1, undoLeft: 3,
      });
      await t.waitFrames(1);

      const undoImmediate = await p.evaluate(() => {
        const b = LAY.board, cell = b.cell;
        // Dry placement of slot 2 (o4) at (1,1), then Undo -> 160 ms undo-lift on slot 2.
        doPlace(2, 1, 1);
        const undoRes = doUndo();
        const liftBefore = FX.find(f => f.type === 'undo-lift' && f.slot === 2);
        const liftInfo = liftBefore ? { slot: liftBefore.slot, dur: liftBefore.dur, x: +liftBefore.x.toFixed(1), y: +liftBefore.y.toFixed(1) } : null;
        const sampleT = (liftBefore ? liftBefore.t0 : performance.now()) + 20;

        $('cv').focus({ preventScroll: true });
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true, cancelable: true }));
        const slot2FxAfter = FX.filter(f => f.slot === 2 && SLOT_FX.has(f.type)).map(f => f.type);

        const calls = [];
        const origDrawPiece = drawPiece;
        drawPiece = function (id, x, y, s, alpha, code) {
          const m = ctx.getTransform();
          const sx = m.a / DPR, sy = m.d / DPR;
          const rx = (m.a * x + m.e) / DPR, ry = (m.d * y + m.f) / DPR;
          const pc = PIECES[id];
          const inBoard = rx >= b.gx - cell * 0.6 && rx <= b.gx + 9 * cell && ry >= b.gy - cell * 0.6 && ry <= b.gy + 9 * cell;
          let slotIdx = -1;
          for (let k = 0; k < 3; k++) {
            const sl = LAY.slots[k];
            const cx = rx + pc.wd * s * sx * 0.5, cy = ry + pc.h * s * sy * 0.5;
            if (cx >= sl.x - 4 && cx <= sl.x + sl.w + 4 && cy >= sl.y - 8 && cy <= sl.y + sl.h + 8) { slotIdx = k; break; }
          }
          calls.push({ id, x: +rx.toFixed(2), y: +ry.toFixed(2), s: +s.toFixed(2), sx: +sx.toFixed(4), sy: +sy.toFixed(4), alpha: +(alpha ?? 1).toFixed(3), inBoard, slotIdx });
          return origDrawPiece.call(this, id, x, y, s, alpha, code);
        };
        UI.fxFrozen = sampleT;
        try { dirty = true; draw(sampleT); } finally { drawPiece = origDrawPiece; UI.fxFrozen = null; }

        const gm2 = slotPieceGeom(2, slotReserve(2));
        const o4Calls = calls.filter(c => c.id === 'o4');
        const wellDraws = o4Calls.filter(c => c.slotIdx === 2);
        const boardGhostDraws = o4Calls.filter(c => c.inBoard && Math.abs(c.alpha - 0.44) < 0.05);
        const flyingDraws = o4Calls.filter(c => !c.inBoard && c.slotIdx !== 2);

        const placedBefore = S.placed;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        const placedDelta = S.placed - placedBefore;

        // Nudge cancellation check: dragHint(0) creates 340 ms nudge FX; pressing '1' cancels it immediately.
        dragHint(0);
        const nudgeBefore = FX.some(f => f.type === 'nudge' && f.slot === 0);
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', bubbles: true, cancelable: true }));
        const nudgeAfter = FX.some(f => f.type === 'nudge' && f.slot === 0);

        // Empty slot 2 selection must not disturb sibling FX or change UI.sel.
        addFx({ type: 'deal', slot: 1, delay: 45, dur: 170 });
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true, cancelable: true }));
        const selAfterEmptyKey3 = UI.sel;
        const slot1DealPreserved = FX.some(f => f.type === 'deal' && f.slot === 1);

        return {
          undoOk: !!undoRes.ok,
          liftInfo,
          slot2FxAfter,
          gm2: { x: +gm2.x.toFixed(2), y: +gm2.y.toFixed(2), s: +gm2.s.toFixed(2) },
          totalO4Draws: o4Calls.length,
          wellDraws,
          boardGhostDraws,
          flyingDraws,
          placedDelta,
          nudgeBefore,
          nudgeAfter,
          selAfterEmptyKey3,
          slot1DealPreserved,
        };
      });
      trace.undoImmediate = undoImmediate;
      t.equal(undoImmediate.undoOk, true, 'Undo succeeds on dry placement');
      t.expect(undoImmediate.liftInfo && undoImmediate.liftInfo.dur === 160, 'Undo spawns 160 ms undo-lift return FX on slot 2');
      t.equal(undoImmediate.slot2FxAfter, [], 'immediate key 3 after Undo cancels 160 ms undo-lift FX');
      t.equal([undoImmediate.totalO4Draws, undoImmediate.wellDraws.length, undoImmediate.boardGhostDraws.length, undoImmediate.flyingDraws.length],
        [2, 1, 1, 0], 'first paint after Undo reclaim draws exactly 1 well piece + 1 board ghost and 0 flying images');
      t.expect(
        undoImmediate.wellDraws[0] &&
        Math.abs(undoImmediate.wellDraws[0].x - undoImmediate.gm2.x) < 0.6 &&
        Math.abs(undoImmediate.wellDraws[0].y - (undoImmediate.gm2.y - 3)) < 0.6 &&
        undoImmediate.wellDraws[0].sx === 1 && undoImmediate.wellDraws[0].sy === 1,
        'reclaimed post-Undo piece sits at exact measured selected pose',
      );
      t.equal(undoImmediate.placedDelta, 1, 'rapid Enter after Undo reclaim commits immediately and spends once');
      t.equal([undoImmediate.nudgeBefore, undoImmediate.nudgeAfter], [true, false], 'selectSlot cancels active 340 ms nudge FX on selected slot');
      t.equal([undoImmediate.selAfterEmptyKey3, undoImmediate.slot1DealPreserved], [0, true], 'empty slot key leaves selection and sibling deal intact');

      // -----------------------------------------------------------------------
      // 4. Reduced motion ('reduced'): fresh 3-slot deal + key 3 & controller LB
      //    + post-Undo reclaim -> 0 travel FX, readable well & target on Frame 1,
      //    zero second image, immediate single spend.
      // -----------------------------------------------------------------------
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: EMPTY(),
        tray: [null, null, { id: 'o1' }],
        score: 0, heat: 0, groups: 0, placed: 0, round: 1, refilledRound: 1, undoLeft: 3,
      });
      await t.waitFrames(1);

      const reducedCheck = await p.evaluate(() => {
        const b = LAY.board, cell = b.cell;
        doPlace(2, 0, 0); // refills 3 slots under reducedMotion() -> 0 deal FX
        const dealFxReduced = FX.filter(f => f.type === 'deal').length;
        $('cv').focus({ preventScroll: true });
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true, cancelable: true }));

        const calls = [];
        const origDrawPiece = drawPiece;
        drawPiece = function (id, x, y, s, alpha, code) {
          const m = ctx.getTransform();
          const sx = m.a / DPR, sy = m.d / DPR;
          const rx = (m.a * x + m.e) / DPR, ry = (m.d * y + m.f) / DPR;
          const pc = PIECES[id];
          const inBoard = rx >= b.gx - cell * 0.6 && rx <= b.gx + 9 * cell && ry >= b.gy - cell * 0.6 && ry <= b.gy + 9 * cell;
          let slotIdx = -1;
          for (let k = 0; k < 3; k++) {
            const sl = LAY.slots[k];
            const cx = rx + pc.wd * s * sx * 0.5, cy = ry + pc.h * s * sy * 0.5;
            if (cx >= sl.x - 4 && cx <= sl.x + sl.w + 4 && cy >= sl.y - 8 && cy <= sl.y + sl.h + 8) { slotIdx = k; break; }
          }
          calls.push({ id, x: +rx.toFixed(2), y: +ry.toFixed(2), s: +s.toFixed(2), sx: +sx.toFixed(4), sy: +sy.toFixed(4), alpha: +(alpha ?? 1).toFixed(3), inBoard, slotIdx });
          return origDrawPiece.call(this, id, x, y, s, alpha, code);
        };
        try { dirty = true; draw(performance.now()); } finally { drawPiece = origDrawPiece; }
        const slot2Id = S.tray[2].id;
        const gm2 = slotPieceGeom(2, slotReserve(2));
        const wellDraws2 = calls.filter(c => c.slotIdx === 2 && c.id === slot2Id);
        const boardDraws2 = calls.filter(c => c.inBoard && c.id === slot2Id && Math.abs(c.alpha - 0.44) < 0.05);
        return {
          dealFxReduced,
          sel: UI.sel,
          ghost: UI.ghost ? { ...UI.ghost } : null,
          gm2: { x: +gm2.x.toFixed(2), y: +gm2.y.toFixed(2), s: +gm2.s.toFixed(2) },
          wellDraws2,
          boardDraws2,
        };
      });
      await saveShot(t, `w4-s2-06-reduced-slot3-${t.viewport}`);

      const reducedConfirmAndUndo = await p.evaluate(() => {
        const placed0 = S.placed;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        const afterConfirm = { placedDelta: S.placed - placed0, slot2: S.tray[2] };
        const undoRes = doUndo();
        const liftFxReduced = FX.filter(f => f.type === 'undo-lift').length;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '3', bubbles: true, cancelable: true }));
        const selAfterUndo = UI.sel;
        const ghostAfterUndo = UI.ghost ? { ...UI.ghost } : null;
        const placed1 = S.placed;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        return {
          afterConfirm,
          undoOk: !!undoRes.ok,
          liftFxReduced,
          selAfterUndo,
          ghostAfterUndo,
          reconfirmPlacedDelta: S.placed - placed1,
        };
      });
      trace.reduced = { ...reducedCheck, confirmAndUndo: reducedConfirmAndUndo };

      t.equal(reducedCheck.dealFxReduced, 0, 'reduced motion spawns 0 deal FX on refill');
      t.equal([reducedCheck.sel, reducedCheck.wellDraws2.length, reducedCheck.boardDraws2.length], [2, 1, 1],
        'reduced motion key 3 paints 1 well piece and 1 exact board target on Frame 1');
      t.expect(
        reducedCheck.wellDraws2[0] &&
        Math.abs(reducedCheck.wellDraws2[0].x - reducedCheck.gm2.x) < 0.6 &&
        Math.abs(reducedCheck.wellDraws2[0].y - (reducedCheck.gm2.y - 3)) < 0.6 &&
        reducedCheck.wellDraws2[0].alpha === 1,
        'reduced motion well pose matches exact measured slot pose',
      );
      t.equal(reducedConfirmAndUndo.afterConfirm, { placedDelta: 1, slot2: null }, 'reduced motion rapid Enter commits immediately once');
      t.equal([reducedConfirmAndUndo.undoOk, reducedConfirmAndUndo.liftFxReduced, reducedConfirmAndUndo.selAfterUndo, reducedConfirmAndUndo.reconfirmPlacedDelta],
        [true, 0, 2, 1], 'reduced motion Undo spawns 0 lift FX and immediate reselect + confirm spends once');

      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'sound', true);
      writeTrace(`w4-s2-06-immediate-slot-${t.viewport}`, trace);
    },
  },
  {
    name: 'W4-S2-06 (ceramic-reclaim-flight): reclaim traveling slot after dry-placement Undo (160 ms) and canceled invalid drag (220 ms) via number key, controller, and pointer -> single piece, one live preview, single spend',
    viewports: BOTH,
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, undoReclaim: {}, invalidDragReclaim: {} };

      await t.game('act', 'loadAllArt');
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'setting', 'effects', 'full');

      // Helper running inside page: prepares either (a) Undo of dry placement on slot 1 while slots 0 & 2 remain playable,
      // or (b) canceled invalid drag of slot 1 (via invalid drop or Escape), then reclaims slot 1 mid-flight via
      // 'key' | 'pad' | 'pointerDrag' | 'pointerTap' and verifies single rendered piece, single preview, and single spend.
      const runReclaimCase = async ({ origin, via, shotName = null }) => {
        await t.game('act', 'setting', 'tapPlace', via === 'pointerTap');
        await t.game('newGame', { mode: 'classic', seed: 505 });
        await t.game('act', 'hideToast');
        // Occupy top-left (0,0)..(0,3) so invalid drag onto (0,0) is guaranteed blocked while board center is open.
        const bInit = EMPTY();
        bInit[0] = 1; bInit[1] = 2; bInit[2] = 3; bInit[3] = 4;
        await t.game('setState', {
          board: bInit,
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 10, heat: 0, groups: 0, placed: 4, round: 2, refilledRound: 2, undoLeft: 3,
        });
        await t.waitFrames(1);

        const res = await p.evaluate(({ origin, via, vp }) => {
          const b = LAY.board, cell = b.cell, rect = cv.getBoundingClientRect();
          const pType = vp === 'mobile' ? 'touch' : 'mouse';
          const sl1 = LAY.slots[1];
          const s1x = sl1.x + sl1.w / 2, s1y = sl1.y + sl1.h / 2;
          const events = [];

          const capturePieceDraws = (sampleNow) => {
            const calls = [];
            const origDrawPiece = drawPiece;
            drawPiece = function (id, x, y, s, alpha, code) {
              const m = ctx.getTransform();
              const sx = m.a / DPR, sy = m.d / DPR;
              const rx = (m.a * x + m.e) / DPR, ry = (m.d * y + m.f) / DPR;
              const pc = PIECES[id];
              const inBoard = rx >= b.gx - cell * 0.6 && rx <= b.gx + 9 * cell && ry >= b.gy - cell * 0.6 && ry <= b.gy + 9 * cell;
              let slotIdx = -1;
              for (let k = 0; k < 3; k++) {
                const sl = LAY.slots[k];
                const cx = rx + pc.wd * s * sx * 0.5, cy = ry + pc.h * s * sy * 0.5;
                if (cx >= sl.x - 4 && cx <= sl.x + sl.w + 4 && cy >= sl.y - 8 && cy <= sl.y + sl.h + 8) { slotIdx = k; break; }
              }
              calls.push({ id, x: +rx.toFixed(2), y: +ry.toFixed(2), s: +s.toFixed(2), sx: +sx.toFixed(4), sy: +sy.toFixed(4), alpha: +(alpha ?? 1).toFixed(3), inBoard, slotIdx });
              return origDrawPiece.call(this, id, x, y, s, alpha, code);
            };
            const prevFrozen = UI.fxFrozen;
            UI.fxFrozen = sampleNow;
            try { dirty = true; draw(sampleNow); } finally { drawPiece = origDrawPiece; UI.fxFrozen = prevFrozen; }
            return calls;
          };

          // 1. Trigger flight on slot 1 (i2h) while slots 0 (o1) and 2 (o4) remain playable!
          if (origin === 'undo') {
            const pRes = doPlace(1, 3, 3); // dry placement
            events.push({ step: 'dryPlace', ok: pRes.ok, G: pRes.G, placed: S.placed });
            const uRes = doUndo();
            events.push({ step: 'undo', ok: uRes.ok, placed: S.placed, tray: S.tray.map(x => x && x.id) });
          } else {
            // Drag slot 1 onto occupied/invalid (0,0)
            const invX = b.gx + 1.0 * cell;
            const invY = b.gy + 0.5 * cell + (pType === 'touch' ? dragLift({ touch: true, y: b.gy + 0.5 * cell }, PIECES.i2h, cell) : 0);
            cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 31, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + s1x, clientY: rect.top + s1y, bubbles: true }));
            cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 31, pointerType: pType, isPrimary: true, clientX: rect.left + invX, clientY: rect.top + invY, bubbles: true }));
            const invalidGhost = UI.ghost ? { ...UI.ghost } : null;
            if (origin === 'invalidDrop') {
              cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 31, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + invX, clientY: rect.top + invY, bubbles: true }));
            } else {
              window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
            }
            events.push({ step: origin, invalidGhost, placed: S.placed, tray: S.tray.map(x => x && x.id) });
          }

          const expectedFlightType = origin === 'undo' ? 'undo-lift' : 'return';
          const expectedFlightDur = origin === 'undo' ? 160 : 220;
          const flightBefore = FX.find(f => f.type === expectedFlightType && f.slot === 1);
          const flightSummary = flightBefore ? { type: flightBefore.type, slot: flightBefore.slot, dur: flightBefore.dur } : null;
          const midT = (flightBefore ? flightBefore.t0 : performance.now()) + 20;

          // Verify flight is genuinely airborne before reclaim!
          const gm1Before = slotPieceGeom(1, slotReserve(1));
          const preReclaimDraws = capturePieceDraws(midT).filter(c => c.id === 'i2h');
          const otherPlayableBefore = [0, 2].every(k => S.tray[k] && fitsAnywhere(S.board, S.tray[k].id));
          const placedBeforeConfirm = S.placed;

          const origGet = navigator.getGamepads;
          const fake = { id: 'W4-B09 pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
          let tick = 7000;
          const pressPad = (idx, label) => {
            fake.buttons[idx].pressed = true; pollPad(tick += 20);
            fake.buttons[idx].pressed = false; pollPad(tick += 20);
            events.push({ step: 'pad:' + label, sel: UI.sel, ghost: UI.ghost ? { ...UI.ghost } : null, placed: S.placed });
          };

          try {
            let afterReclaimDraws = [];
            let previewGhost = null;
            let flightAfterReclaim = true;
            let frozenShotT = null;

            if (via === 'key') {
              $('cv').focus({ preventScroll: true });
              window.dispatchEvent(new KeyboardEvent('keydown', { key: '2', bubbles: true, cancelable: true }));
              events.push({ step: 'key:2', sel: UI.sel, ghost: UI.ghost ? { ...UI.ghost } : null, placed: S.placed });
              flightAfterReclaim = FX.some(f => f.slot === 1 && SLOT_FX.has(f.type));
              previewGhost = UI.ghost ? { ...UI.ghost } : null;
              afterReclaimDraws = capturePieceDraws(midT).filter(c => c.id === 'i2h');
              frozenShotT = midT;
            } else if (via === 'pad') {
              navigator.getGamepads = () => [fake, null, null, null];
              PAD.connected = true; PAD.dir = ''; PAD.next = 0; PAD.prev = []; PAD.needNeutral = false;
              // RB selects slot 0, second RB reclaims traveling slot 1!
              pressPad(5, 'RB-slot0');
              pressPad(5, 'RB-slot1');
              flightAfterReclaim = FX.some(f => f.slot === 1 && SLOT_FX.has(f.type));
              previewGhost = UI.ghost ? { ...UI.ghost } : null;
              afterReclaimDraws = capturePieceDraws(midT).filter(c => c.id === 'i2h');
              frozenShotT = midT;
            } else if (via === 'pointerDrag') {
              // Reclaim slot 1 mid-flight by grabbing slot 1 well and dragging onto legal (4,4).
              const targetX = b.gx + 5.0 * cell;
              const targetY = b.gy + 4.5 * cell + (pType === 'touch' ? dragLift({ touch: true, y: b.gy + 4.5 * cell }, PIECES.i2h, cell) : 0);
              cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 42, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + s1x, clientY: rect.top + s1y, bubbles: true }));
              const flightAfterDown = FX.some(f => f.slot === 1 && SLOT_FX.has(f.type));
              const downDraws = capturePieceDraws(midT).filter(c => c.id === 'i2h');
              cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 42, pointerType: pType, isPrimary: true, clientX: rect.left + targetX, clientY: rect.top + targetY, bubbles: true }));
              flightAfterReclaim = flightAfterDown || FX.some(f => f.slot === 1 && SLOT_FX.has(f.type));
              previewGhost = UI.ghost ? { ...UI.ghost } : null;
              afterReclaimDraws = capturePieceDraws(midT).filter(c => c.id === 'i2h');
              events.push({ step: 'pointerDrag', flightAfterDown, downDrawsCount: downDraws.length, ghost: previewGhost, placed: S.placed });
              cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 42, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + targetX, clientY: rect.top + targetY, bubbles: true }));
              events.push({ step: 'pointerUp', placed: S.placed, tray: S.tray.map(x => x && x.id) });
            } else if (via === 'pointerTap') {
              // Reclaim slot 1 mid-flight via click-select (mouse) or tap-select (touch w/ tapPlace:true), preview on board, confirm once!
              cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 52, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + s1x, clientY: rect.top + s1y, bubbles: true }));
              cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 52, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + s1x, clientY: rect.top + s1y, bubbles: true }));
              flightAfterReclaim = FX.some(f => f.slot === 1 && SLOT_FX.has(f.type));
              const bx = b.gx + 5.0 * cell, by = b.gy + 4.5 * cell;
              if (pType === 'mouse') {
                cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 52, pointerType: 'mouse', isPrimary: true, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
              } else {
                cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 53, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
                cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 53, pointerType: 'touch', isPrimary: true, button: 0, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
              }
              previewGhost = UI.ghost ? { ...UI.ghost } : null;
              afterReclaimDraws = capturePieceDraws(midT).filter(c => c.id === 'i2h');
              events.push({ step: 'pointerSelectPreview', sel: UI.sel, ghost: previewGhost, placed: S.placed });
              // Confirm tap / click on the previewed board spot
              cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 54, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
              cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 54, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
              events.push({ step: 'pointerConfirm', placed: S.placed, tray: S.tray.map(x => x && x.id) });
            }

            // If key or pad, freeze frame for optional visual capture BEFORE confirming!
            const gm1 = S.tray[1] ? slotPieceGeom(1, slotReserve(1)) : gm1Before;
            if (frozenShotT != null) {
              UI.fxFrozen = frozenShotT;
              dirty = true;
              draw(frozenShotT);
            }

            return {
              expectedFlightType,
              expectedFlightDur,
              flightSummary,
              otherPlayableBefore,
              preReclaimDraws,
              flightAfterReclaim,
              previewGhost,
              gm1: { x: +gm1.x.toFixed(2), y: +gm1.y.toFixed(2), s: +gm1.s.toFixed(2) },
              afterReclaimDraws,
              placedBeforeConfirm,
              placedAfterPointer: S.placed,
              trayAfterPointer: S.tray.map(x => x && x.id),
              needsConfirm: via === 'key' || via === 'pad',
              events,
            };
          } finally {
            if (via !== 'pad') {
              navigator.getGamepads = origGet;
              PAD.connected = false; PAD.dir = ''; PAD.prev = [];
            } else {
              // Keep pad connected briefly only if we still need to press A in the next evaluate? No, clean up cleanly after A below.
              navigator.getGamepads = origGet;
              PAD.connected = false; PAD.dir = ''; PAD.prev = [];
            }
          }
        }, { origin, via, vp: t.viewport });

        if (shotName) await saveShot(t, `${shotName}-${t.viewport}`);

        // For key / pad, now perform the legal confirm and verify single spend!
        let confirmOutcome = null;
        if (res.needsConfirm) {
          confirmOutcome = await p.evaluate(({ via, placedBeforeConfirm }) => {
            UI.fxFrozen = null;
            if (via === 'key') {
              window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: false, bubbles: true, cancelable: true }));
              window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true }));
            } else {
              const origGet = navigator.getGamepads;
              const fake = { id: 'W4-B09 pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
              navigator.getGamepads = () => [fake, null, null, null];
              PAD.connected = true; PAD.dir = ''; PAD.next = 0; PAD.prev = []; PAD.needNeutral = false;
              try {
                fake.buttons[0].pressed = true; pollPad(8020); pollPad(8040);
                fake.buttons[0].pressed = false; pollPad(8060);
              } finally {
                navigator.getGamepads = origGet;
                PAD.connected = false; PAD.dir = ''; PAD.prev = [];
              }
            }
            return {
              placedDelta: S.placed - placedBeforeConfirm,
              tray: S.tray.map(x => x && x.id),
              sel: UI.sel,
              ghost: UI.ghost,
            };
          }, { via, placedBeforeConfirm: res.placedBeforeConfirm });
        } else {
          confirmOutcome = {
            placedDelta: res.placedAfterPointer - res.placedBeforeConfirm,
            tray: res.trayAfterPointer,
            sel: -1,
            ghost: null,
          };
        }

        const tag = `${origin}/${via}/${t.viewport}`;
        t.equal(res.otherPlayableBefore, true, `${tag}: sibling slots 0 & 2 remain playable`);
        t.equal(res.flightSummary, { type: res.expectedFlightType, slot: 1, dur: res.expectedFlightDur },
          `${tag}: traveling slot 1 has active ${res.expectedFlightDur} ms ${res.expectedFlightType} flight`);
        t.expect(res.preReclaimDraws.length === 1 && res.preReclaimDraws[0].slotIdx === -1,
          `${tag}: piece is genuinely airborne outside well 1 before reclaim (${JSON.stringify(res.preReclaimDraws)})`);
        t.equal(res.flightAfterReclaim, false, `${tag}: reclaiming slot 1 cancels older flight FX immediately`);
        t.expect(res.previewGhost && res.previewGhost.slot === 1 && res.previewGhost.valid,
          `${tag}: reclaim establishes one valid live preview (${JSON.stringify(res.previewGhost)})`);

        if (via === 'pointerDrag') {
          // Carried drag: 1 board ghost (alpha 0.44) + 1 carried body (alpha >= 0.80) + 0 well piece + 0 flying piece!
          const ghostDraws = res.afterReclaimDraws.filter(c => c.inBoard && Math.abs(c.alpha - 0.44) < 0.05);
          const carriedDraws = res.afterReclaimDraws.filter(c => c.alpha >= 0.80);
          const wellDraws = res.afterReclaimDraws.filter(c => c.slotIdx === 1);
          t.equal([res.afterReclaimDraws.length, ghostDraws.length, carriedDraws.length, wellDraws.length], [2, 1, 1, 0],
            `${tag}: drag reclaim renders 1 carried piece + 1 live preview and 0 well/flight duplicates (${JSON.stringify(res.afterReclaimDraws)})`);
        } else {
          // Selected well (key / pad / pointerTap): 1 well piece at measured pose + 1 board ghost + 0 flying piece!
          const wellDraws = res.afterReclaimDraws.filter(c => c.slotIdx === 1);
          const ghostDraws = res.afterReclaimDraws.filter(c => c.inBoard && Math.abs(c.alpha - 0.44) < 0.05);
          const extraDraws = res.afterReclaimDraws.filter(c => c.slotIdx !== 1 && !(c.inBoard && Math.abs(c.alpha - 0.44) < 0.05));
          t.equal([res.afterReclaimDraws.length, wellDraws.length, ghostDraws.length, extraDraws.length], [2, 1, 1, 0],
            `${tag}: reclaim renders 1 selected well piece + 1 live board preview and 0 older flight images (${JSON.stringify(res.afterReclaimDraws)})`);
          t.expect(
            wellDraws[0] &&
            Math.abs(wellDraws[0].x - res.gm1.x) < 0.6 &&
            Math.abs(wellDraws[0].y - (res.gm1.y - 3)) < 0.6 &&
            wellDraws[0].sx === 1 && wellDraws[0].sy === 1 && wellDraws[0].alpha === 1,
            `${tag}: reclaimed well piece sits at exact measured selected pose (${JSON.stringify(wellDraws[0])} vs ${JSON.stringify(res.gm1)})`,
          );
        }

        t.equal(confirmOutcome.placedDelta, 1, `${tag}: legal confirm spends exactly once`);
        t.equal(confirmOutcome.tray, ['o1', null, 'o4'], `${tag}: only reclaimed slot 1 is spent; sibling slots 0 & 2 intact`);
        return { ...res, confirmOutcome };
      };

      // A. Undo dry placement while other playable slots remain -> reclaim via key, controller, pointer drag, pointer click/tap.
      trace.undoReclaim.key = await runReclaimCase({ origin: 'undo', via: 'key', shotName: 'w4-s2-06-undo-reclaim-key' });
      trace.undoReclaim.pad = await runReclaimCase({ origin: 'undo', via: 'pad' });
      trace.undoReclaim.pointerDrag = await runReclaimCase({ origin: 'undo', via: 'pointerDrag' });
      trace.undoReclaim.pointerTap = await runReclaimCase({ origin: 'undo', via: 'pointerTap' });

      // B. Separate run: cancel invalid drag (invalid drop + Escape cancel) -> reclaim via key, controller, pointer drag, pointer click/tap.
      trace.invalidDragReclaim.dropKey = await runReclaimCase({ origin: 'invalidDrop', via: 'key', shotName: 'w4-s2-06-invalid-reclaim-key' });
      trace.invalidDragReclaim.escapeKey = await runReclaimCase({ origin: 'invalidEscape', via: 'key' });
      trace.invalidDragReclaim.dropPad = await runReclaimCase({ origin: 'invalidDrop', via: 'pad' });
      trace.invalidDragReclaim.dropPointerDrag = await runReclaimCase({ origin: 'invalidDrop', via: 'pointerDrag' });
      trace.invalidDragReclaim.dropPointerTap = await runReclaimCase({ origin: 'invalidDrop', via: 'pointerTap' });

      await t.game('act', 'setting', 'tapPlace', false);
      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'sound', true);
      writeTrace(`w4-s2-06-reclaim-flight-${t.viewport}`, trace);
    },
  },
];
