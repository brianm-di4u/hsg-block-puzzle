// WF-7 W3-B04 — W5-S5-02 (merged W6-S5-01, W6-S6-23):
// Gate pickup & confirmation on primary input (reject auxiliary buttons and overlapping secondary touches);
// stage selected-board presses until matching owner pointerup (both mouse click-select and touch/pen tapPlace);
// abort pending confirmations on overlap, departure, pointercancel, lostpointercapture, blur, resize/rotation,
// Escape, Android Back, and Gamepad B; protect established tray drags from extra fingers; preserve 40/40 masks
// including 10 concave shapes, held-decision guards, 0.6-cell pull-in, strict <0.75 snap assist, short-landscape
// >=40px lift before last 48px taper, whole source-well cancel, and last-row bottom reach across viewports.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W3_B04_OUT_DIR || '';
const EMPTY = () => new Array(81).fill(0);
const CONCAVE_IDS = ['c3d', 'l4c', 'l4d', 'j4a', 'j4b', 'v5a', 'v5b', 'v5c', 'v5d', 'u5a'];

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

function doomedBoard() {
  return Array.from({ length: 81 }, (_, k) => (k % 2 ? 0 : (k % 6) + 1));
}

export const tests = [
  {
    name: 'W5-S5-02 (release-abort, ux-primary-pointer-ownership): selected mouse & touch confirmations stay unarmed until matching owner pointerup; cancel/blur/rotate/outside/second-touch abort with zero spend; auxiliary buttons rejected; established 3-finger tray drag commits once on owner release',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      const trace = { viewport: t.viewport, aborts: [], auxButtons: null, threeFingerDrag: null };

      try {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'sound', false);
        await t.game('act', 'setting', 'tapPlace', true);

        // 1. release-abort: single o1 selected by mouse and by touch (tapPlace), previewed at (4,4).
        //    Hold confirming press and abort via pointercancel, blur, rotate, lift-outside, second-touch,
        //    and lostpointercapture — verify ZERO spend on down or any abort, then fresh valid release succeeds once!
        for (const pType of ['touch', 'mouse']) {
          for (const abortKind of ['pointercancel', 'blur', 'rotate', 'outside', 'secondTouch', 'lostcapture']) {
            await p.setViewportSize(origVp);
            await p.waitForFunction(([w, h]) => VW === w && VH === h, [origVp.width, origVp.height]);
            await t.game('newGame', { mode: 'classic', seed: 321 });
            await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 0, placed: 0, undoLeft: 1 });
            await t.waitFrames(1);

            const step = await p.evaluate(({ pType, abortKind }) => {
              const rect = cv.getBoundingClientRect();
              const sl = LAY.slots[0], b = LAY.board;
              const sx = rect.left + sl.x + sl.w / 2, sy = rect.top + sl.y + sl.h / 2;
              const cx = rect.left + b.gx + 4.5 * b.cell, cy = rect.top + b.gy + 4.5 * b.cell;
              const outX = rect.left + b.x - 16, outY = rect.top + b.y + b.size / 2;
              const ev = (type, opts) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: pType, ...opts }));

              // Select slot 0
              ev('pointerdown', { pointerId: 10, clientX: sx, clientY: sy });
              ev('pointerup', { pointerId: 10, clientX: sx, clientY: sy });
              // Touch mode needs first preview tap at (4,4)
              if (pType === 'touch') {
                ev('pointerdown', { pointerId: 11, clientX: cx, clientY: cy });
                ev('pointerup', { pointerId: 11, clientX: cx, clientY: cy });
              }
              window.__game.act('clearCues');

              // Confirming pointerdown at (4,4) -> MUST NOT PLACE ON DOWN!
              ev('pointerdown', { pointerId: 12, clientX: cx, clientY: cy });
              const onDown = {
                placed: S.placed,
                score: S.score,
                boardFilled: S.board.filter(Boolean).length,
                cues: window.__game.act('cues').slice(),
                armed: !!UI.boardPress,
                ownerId: UI.boardPress?.id ?? null,
              };

              if (abortKind === 'pointercancel') {
                ev('pointercancel', { pointerId: 12, clientX: cx, clientY: cy });
              } else if (abortKind === 'lostcapture') {
                ev('lostpointercapture', { pointerId: 12, clientX: cx, clientY: cy });
              } else if (abortKind === 'blur') {
                window.dispatchEvent(new Event('blur'));
              } else if (abortKind === 'outside') {
                ev('pointermove', { pointerId: 12, clientX: outX, clientY: outY });
                ev('pointerup', { pointerId: 12, clientX: outX, clientY: outY });
              } else if (abortKind === 'secondTouch') {
                cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: false, button: 0, pointerType: 'touch', pointerId: 13, clientX: rect.left + b.gx + 2.5 * b.cell, clientY: rect.top + b.gy + 2.5 * b.cell }));
                cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: false, button: 0, pointerType: 'touch', pointerId: 13, clientX: rect.left + b.gx + 2.5 * b.cell, clientY: rect.top + b.gy + 2.5 * b.cell }));
              }
              return { onDown, cx, cy, sx, sy };
            }, { pType, abortKind });

            if (abortKind === 'rotate') {
              await p.setViewportSize({ width: origVp.height, height: origVp.width });
              await p.waitForFunction(([w, h]) => VW === w && VH === h, [origVp.height, origVp.width]);
            }

            // Release residual pointer 12 -> must remain 0 placements!
            const afterAbort = await p.evaluate(({ pType, cx, cy }) => {
              cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: pType, pointerId: 12, clientX: cx, clientY: cy }));
              return {
                placed: S.placed,
                score: S.score,
                undoLeft: S.undoLeft,
                stackLen: S.undoStack.length,
                boardFilled: S.board.filter(Boolean).length,
                cues: window.__game.act('cues').slice(),
                armed: !!UI.boardPress,
              };
            }, { pType, cx: step.cx, cy: step.cy });

            if (abortKind === 'rotate') {
              await p.setViewportSize(origVp);
              await p.waitForFunction(([w, h]) => VW === w && VH === h, [origVp.width, origVp.height]);
            }

            // Now a fresh valid action succeeds ONCE!
            const afterFresh = await p.evaluate(({ pType }) => {
              const rect = cv.getBoundingClientRect();
              const sl = LAY.slots[0], b = LAY.board;
              const sx = rect.left + sl.x + sl.w / 2, sy = rect.top + sl.y + sl.h / 2;
              const cx = rect.left + b.gx + 4.5 * b.cell, cy = rect.top + b.gy + 4.5 * b.cell;
              const ev = (type, opts) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: pType, ...opts }));
              if (UI.sel !== 0) {
                ev('pointerdown', { pointerId: 20, clientX: sx, clientY: sy });
                ev('pointerup', { pointerId: 20, clientX: sx, clientY: sy });
              }
              if (pType === 'touch' && (!UI.ghost || UI.ghost.r !== 4 || UI.ghost.c !== 4)) {
                ev('pointerdown', { pointerId: 21, clientX: cx, clientY: cy });
                ev('pointerup', { pointerId: 21, clientX: cx, clientY: cy });
              }
              window.__game.act('clearCues');
              ev('pointerdown', { pointerId: 22, clientX: cx, clientY: cy });
              const midPlaced = S.placed;
              ev('pointerup', { pointerId: 22, clientX: cx, clientY: cy });
              return {
                midPlaced,
                placed: S.placed,
                score: S.score,
                cell40: S.board[4 * 9 + 4],
                slot0: S.tray[0],
                cues: window.__game.act('cues').slice(),
              };
            }, { pType });

            trace.aborts.push({ pType, abortKind, onDown: step.onDown, afterAbort, afterFresh });
            const tag = `${pType}/${abortKind}`;
            t.equal([step.onDown.placed, step.onDown.score, step.onDown.boardFilled, step.onDown.armed],
              [0, 0, 0, true], `${tag}: confirming pointerdown arms without spending`);
            t.equal(step.onDown.cues.includes('place'), false, `${tag}: no place cue on down`);
            t.equal([afterAbort.placed, afterAbort.score, afterAbort.boardFilled, afterAbort.stackLen, afterAbort.armed],
              [0, 0, 0, 0, false], `${tag}: abort + residual up leave board/score/history untouched`);
            t.equal(afterAbort.cues.includes('place'), false, `${tag}: no place cue on aborted path`);
            t.equal([afterFresh.midPlaced, afterFresh.placed, afterFresh.score, afterFresh.slot0],
              [0, 1, 1, null], `${tag}: fresh valid release commits once at (4,4)`);
            t.expect(afterFresh.cell40 > 0 && afterFresh.cues.includes('place'), `${tag}: fresh release fills cell (4,4) and emits place`);
          }
        }

        // 2. ux-primary-pointer-ownership: auxiliary mouse buttons (1=middle, 2=right, 3=back, 4=forward)
        //    over tray well AND selected target neither acquire nor commit!
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('setState', { board: EMPTY(), tray: [{ id: 'i4h' }, { id: 'l4a' }, { id: 'o1' }], score: 0, placed: 0, undoLeft: 1 });
        const auxRes = await p.evaluate(() => {
          const rect = cv.getBoundingClientRect(), sl = LAY.slots[0], b = LAY.board;
          const sx = rect.left + sl.x + sl.w / 2, sy = rect.top + sl.y + sl.h / 2;
          const bx = rect.left + b.gx + 4.5 * b.cell, by = rect.top + b.gy + 4.5 * b.cell;
          const wellResults = [];
          for (const btn of [1, 2, 3, 4]) {
            cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: btn, pointerType: 'mouse', pointerId: 30 + btn, clientX: sx, clientY: sy }));
            cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: btn, pointerType: 'mouse', pointerId: 30 + btn, clientX: sx, clientY: sy }));
            wellResults.push({ btn, drag: !!UI.drag, sel: UI.sel, placed: S.placed });
          }
          // Now select slot 0 with primary button, then try auxiliary buttons over board target!
          cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'mouse', pointerId: 40, clientX: sx, clientY: sy }));
          cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'mouse', pointerId: 40, clientX: sx, clientY: sy }));
          const selAfterPrimary = UI.sel;
          const boardResults = [];
          for (const btn of [1, 2, 3, 4]) {
            cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: btn, pointerType: 'mouse', pointerId: 50 + btn, clientX: bx, clientY: by }));
            cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: btn, pointerType: 'mouse', pointerId: 50 + btn, clientX: bx, clientY: by }));
            boardResults.push({ btn, armed: !!UI.boardPress, sel: UI.sel, placed: S.placed, score: S.score });
          }
          return { wellResults, selAfterPrimary, boardResults };
        });
        trace.auxButtons = auxRes;
        t.expect(auxRes.wellResults.every(r => !r.drag && r.sel === -1 && r.placed === 0),
          `auxiliary mouse buttons over well never acquire piece (${JSON.stringify(auxRes.wellResults)})`);
        t.equal(auxRes.selAfterPrimary, 0, 'primary mouse click selects slot 0');
        t.expect(auxRes.boardResults.every(r => !r.armed && r.sel === 0 && r.placed === 0 && r.score === 0),
          `auxiliary mouse buttons over selected target never arm or commit (${JSON.stringify(auxRes.boardResults)})`);

        // 3. ux-primary-pointer-ownership: established tray drag with 2 unrelated extra fingers landing & releasing first,
        //    then owning finger releasing at final legal coordinates -> commits ONCE!
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 0, placed: 0, undoLeft: 1 });
        const drag3 = await p.evaluate(() => {
          const rect = cv.getBoundingClientRect(), sl = LAY.slots[0], b = LAY.board;
          const sx = rect.left + sl.x + sl.w / 2, sy = rect.top + sl.y + sl.h / 2;
          const lift = dragLift({ touch: true, y: b.gy + 2.5 * b.cell }, PIECES.o1, b.cell);
          const tx1 = rect.left + b.gx + 2.5 * b.cell, ty1 = rect.top + b.gy + 2.5 * b.cell + lift;
          const txFinal = rect.left + b.gx + 5.5 * b.cell, tyFinal = rect.top + b.gy + 2.5 * b.cell + lift;
          const sl2 = LAY.slots[2];
          const f2x = rect.left + sl2.x + sl2.w / 2, f2y = rect.top + sl2.y + sl2.h / 2;
          const f3x = rect.left + b.gx + 7.5 * b.cell, f3y = rect.top + b.gy + 6.5 * b.cell;
          const captures = [];
          const origSet = cv.setPointerCapture.bind(cv);
          cv.setPointerCapture = id => { captures.push(id); try { origSet(id); } catch (_) {} };
          window.__game.act('clearCues');
          try {
            // Finger 1 starts & establishes moved drag
            cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'touch', pointerId: 101, clientX: sx, clientY: sy }));
            cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'touch', pointerId: 101, clientX: tx1, clientY: ty1 }));
            const mid1 = { owner: UI.drag?.id, moved: !!UI.drag?.moved, ghost: UI.ghost ? { ...UI.ghost } : null };

            // Finger 2 and Finger 3 land, move, and release while Finger 1 still holds drag!
            cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: false, button: 0, pointerType: 'touch', pointerId: 102, clientX: f2x, clientY: f2y }));
            cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: false, button: 0, pointerType: 'touch', pointerId: 103, clientX: f3x, clientY: f3y }));
            cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, isPrimary: false, pointerType: 'touch', pointerId: 102, clientX: f2x + 30, clientY: f2y - 30 }));
            cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: false, button: 0, pointerType: 'touch', pointerId: 102, clientX: f2x + 30, clientY: f2y - 30 }));
            cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: false, button: 0, pointerType: 'touch', pointerId: 103, clientX: f3x, clientY: f3y }));
            const afterExtras = { owner: UI.drag?.id, moved: !!UI.drag?.moved, ghost: UI.ghost ? { ...UI.ghost } : null, placed: S.placed, score: S.score };

            // Owning Finger 1 releases at NEW final coordinates (row 2, col 5)!
            cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'touch', pointerId: 101, clientX: txFinal, clientY: tyFinal }));
            return {
              captures,
              mid1,
              afterExtras,
              final: {
                drag: UI.drag,
                placed: S.placed,
                score: S.score,
                slot0: S.tray[0],
                cell25: S.board[2 * 9 + 5],
                filled: S.board.flatMap((v, i) => (v ? [i] : [])),
                cues: window.__game.act('cues').slice(),
              },
            };
          } finally {
            cv.setPointerCapture = origSet;
          }
        });
        trace.threeFingerDrag = drag3;
        t.equal(drag3.captures, [101], 'only owning pointer 101 captured during 3-finger drag');
        t.equal([drag3.afterExtras.owner, drag3.afterExtras.moved, drag3.afterExtras.placed],
          [101, true, 0], 'extra fingers landing & releasing never disturb or commit established drag');
        t.equal([drag3.final.drag, drag3.final.placed, drag3.final.score, drag3.final.slot0, drag3.final.filled],
          [null, 1, 1, null, [2 * 9 + 5]], 'owning release commits once at owner final coordinates (2,5)');
      } finally {
        await p.setViewportSize(origVp);
      }

      await saveTrace(`w5-s5-02-release-ownership-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W5-S5-02 (release-geometry, s5-press-owner, tbqa_cancel_owner): all 40 masks including 10 concave shapes keep 2-step selection speech, reject hollow mis-confirms, require owner release across mouse/touch/pen, honor 8px drag threshold, and cancel cleanly on source-well/Back/B/capture loss',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, masksCount: 0, concaveChecked: [], pressOwner: null, penAndBack: null };

      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'tapPlace', true);
      await t.game('newGame', { mode: 'classic', seed: 321 });

      // 1. release-geometry + tbqa_cancel_owner across ALL 40 masks (including all 10 concave shapes)!
      const maskReport = await p.evaluate(concaveIds => {
        const ids = Object.keys(PIECES);
        const failures = [];
        const concaveResults = [];
        const rect = cv.getBoundingClientRect();

        for (const id of ids) {
          window.__game.setState({ board: new Array(81).fill(0), tray: [{ id }, { id: 'o1' }, { id: 'o1' }], score: 0, placed: 0, undoLeft: 1 });
          const pc = PIECES[id], sl = LAY.slots[0], b = LAY.board;
          const sx = rect.left + sl.x + sl.w / 2, sy = rect.top + sl.y + sl.h / 2;
          const ev = (type, opts) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'touch', ...opts }));

          // Select by touch -> check live speech explains BOTH steps (preview + tap again)!
          $('live').textContent = '';
          ev('pointerdown', { pointerId: 1, clientX: sx, clientY: sy });
          ev('pointerup', { pointerId: 1, clientX: sx, clientY: sy });
          deliverSpeech(liveGen);
          const selSpeech = $('live').textContent;
          if (!/preview/i.test(selSpeech) || !/tap again to place/i.test(selSpeech)) {
            failures.push({ id, why: 'selection speech missing 2-step cue', selSpeech });
          }

          // Preview around (2,2) so even 3x3 o9 straddles pool boundaries and never auto-clears
          const px = rect.left + b.gx + (2 + pc.wd / 2) * b.cell;
          const py = rect.top + b.gy + (2 + pc.h / 2) * b.cell;
          ev('pointerdown', { pointerId: 2, clientX: px, clientY: py });
          ev('pointerup', { pointerId: 2, clientX: px, clientY: py });
          const gh0 = UI.ghost ? { ...UI.ghost } : null;
          if (!gh0 || !gh0.valid || S.placed !== 0) {
            failures.push({ id, why: 'initial preview failed', gh0, placed: S.placed });
            continue;
          }

          // For concave shapes: find a point inside a hollow bbox cell whose pointerTarget resolves to a DIFFERENT origin!
          if (concaveIds.includes(id)) {
            const occ = new Set(pc.cells.map(([dr, dc]) => `${dr},${dc}`));
            let hollowCell = null;
            for (let dr = 0; dr < pc.h && !hollowCell; dr++) {
              for (let dc = 0; dc < pc.wd && !hollowCell; dc++) {
                if (occ.has(`${dr},${dc}`)) continue;
                for (const oy of [0.5, 0.25, 0.75]) {
                  for (const ox of [0.5, 0.25, 0.75]) {
                    const cand = pointerTarget(0, { x: b.gx + (gh0.c + dc + ox) * b.cell, y: b.gy + (gh0.r + dr + oy) * b.cell });
                    if (cand && (cand.r !== gh0.r || cand.c !== gh0.c)) {
                      hollowCell = { r: gh0.r + dr, c: gh0.c + dc, ox, oy, cand };
                      break;
                    }
                  }
                  if (hollowCell) break;
                }
              }
            }
            if (hollowCell) {
              const hx = rect.left + b.gx + (hollowCell.c + hollowCell.ox) * b.cell;
              const hy = rect.top + b.gy + (hollowCell.r + hollowCell.oy) * b.cell;
              ev('pointerdown', { pointerId: 3, clientX: hx, clientY: hy });
              ev('pointerup', { pointerId: 3, clientX: hx, clientY: hy });
              const afterHollow = { placed: S.placed, ghost: UI.ghost ? { ...UI.ghost } : null };
              concaveResults.push({ id, gh0, hollowCell, afterHollow });
              if (afterHollow.placed !== 0 || !afterHollow.ghost || (afterHollow.ghost.r === gh0.r && afterHollow.ghost.c === gh0.c)) {
                failures.push({ id, why: 'hollow mis-confirmed or failed to re-aim', gh0, hollowCell, afterHollow });
              }
            }
          }

          // Confirm on an occupied cell of the current valid ghost -> must arm on down (placed===0) and commit ONCE on owner up!
          const curGh = UI.ghost;
          if (!curGh || !curGh.valid) {
            failures.push({ id, why: 'missing valid ghost before occupied confirm', curGh });
            continue;
          }
          const [odr, odc] = pc.cells[0];
          const ox = rect.left + b.gx + (curGh.c + odc + 0.5) * b.cell;
          const oy = rect.top + b.gy + (curGh.r + odr + 0.5) * b.cell;
          ev('pointerdown', { pointerId: 5, clientX: ox, clientY: oy });
          const placedOnDown = S.placed;
          const armedOnDown = !!UI.boardPress;
          ev('pointerup', { pointerId: 5, clientX: ox, clientY: oy });
          const placedOnUp = S.placed;
          const countPlaced = S.board.filter(Boolean).length;
          if (placedOnDown !== 0 || !armedOnDown || placedOnUp !== 1 || countPlaced !== pc.n) {
            failures.push({ id, why: 'occupied confirm failed', placedOnDown, armedOnDown, placedOnUp, countPlaced, expectedN: pc.n });
          }
        }
        return { count: ids.length, concaveResults, failures };
      }, CONCAVE_IDS);

      trace.masksCount = maskReport.count;
      trace.concaveChecked = maskReport.concaveResults;
      t.equal(maskReport.count, 40, 'all 40 masks verified');
      t.equal(maskReport.concaveResults.length, 10, 'all 10 concave masks tested with hollow re-aim');
      t.equal(maskReport.failures, [], `zero mask failures (${JSON.stringify(maskReport.failures.slice(0, 3))})`);

      // 2. s5-press-owner + tbqa_cancel_owner: seeded i4h with 1 prior move, pen + mouse + touch, 8px threshold,
      //    source-well edge calm cancel, Android Back cancel, moved drag + pad B cancel + fresh B Undo, and next-paint feedback!
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'i4h' }, { id: 'v5a' }, { id: 'i3v' }], score: 0, placed: 0, undoLeft: 1 });
      await t.game('act', 'place', 2, 0, 8); // prior move: i3v at (0,8) -> placed=1, score=3, undoLeft=1
      await t.game('backGuard', { android: true, arm: true });

      const ownerCheck = await p.evaluate(() => {
        const rect = cv.getBoundingClientRect(), sl0 = LAY.slots[0], b = LAY.board;
        const sx = rect.left + sl0.x + sl0.w / 2, sy = rect.top + sl0.y + sl0.h / 2;
        const bx = rect.left + b.gx + 3.5 * b.cell, by = rect.top + b.gy + 4.5 * b.cell;

        // A. Drag threshold: <= 8 px does NOT become moved drag; > 8 px DOES!
        cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'pen', pointerId: 60, clientX: sx, clientY: sy }));
        cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'pen', pointerId: 60, clientX: sx + 5, clientY: sy + 5 })); // hypot = 7.07 <= 8
        const at7px = !!UI.drag?.moved;
        cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'pen', pointerId: 60, clientX: sx + 9, clientY: sy })); // hypot = 9 > 8
        const at9px = !!UI.drag?.moved;
        // Drop back on source-well edge -> calm cancel (zero spend, zero invalid cue!)
        window.__game.act('clearCues');
        cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'pen', pointerId: 60, clientX: rect.left + sl0.x + 2, clientY: rect.top + sl0.y + 2 }));
        cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'pen', pointerId: 60, clientX: rect.left + sl0.x + 2, clientY: rect.top + sl0.y + 2 }));
        const afterWellEdge = { placed: S.placed, score: S.score, undoLeft: S.undoLeft, cues: window.__game.act('cues').slice() };

        // B. Pen tap-select -> preview -> arm -> Android Back cancels armed press cleanly (no Undo, no exit toast)!
        cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'pen', pointerId: 61, clientX: sx, clientY: sy }));
        cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'pen', pointerId: 61, clientX: sx, clientY: sy }));
        cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'pen', pointerId: 62, clientX: bx, clientY: by }));
        cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'pen', pointerId: 62, clientX: bx, clientY: by }));
        cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'pen', pointerId: 63, clientX: bx, clientY: by }));
        const armedBeforeBack = !!UI.boardPress;
        const caughtBefore = BG.caught;
        return { at7px, at9px, afterWellEdge, armedBeforeBack, caughtBefore, bx, by, sx, sy };
      });
      if (OUT_DIR) {
        const dir = join(OUT_DIR, 'frames', t.viewport);
        await mkdir(dir, { recursive: true });
        await t.waitFrames(1);
        await p.screenshot({ path: join(dir, 'w5-s5-02-pen-armed-down.png') });
      }

      await p.evaluate(() => history.back());
      await p.waitForFunction(n => BG.caught > n && !UI.boardPress && UI.sel === -1, ownerCheck.caughtBefore, { timeout: 3000 });
      const afterBack = await p.evaluate(({ bx, by }) => {
        // Stale pen pointerup after Android Back must be inert!
        cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'pen', pointerId: 63, clientX: bx, clientY: by }));
        return { placed: S.placed, score: S.score, undoLeft: S.undoLeft, toastOn: $('toast').classList.contains('on') };
      }, { bx: ownerCheck.bx, by: ownerCheck.by });
      if (OUT_DIR) {
        await t.waitFrames(1);
        await p.screenshot({ path: join(OUT_DIR, 'frames', t.viewport, 'w5-s5-02-pen-after-back.png') });
      }
      await t.game('backGuard', { android: false });

      // C. Moved drag + Gamepad B cancels drag (late up inert), then fresh B reverses prior i3v!
      //    Then mouse chorded middle-button aborts armed press, and fresh mouse 2-click placement commits i4h on next paint!
      const dragMid = await p.evaluate(() => {
        const rect = cv.getBoundingClientRect(), sl0 = LAY.slots[0], b = LAY.board;
        const sx = rect.left + sl0.x + sl0.w / 2, sy = rect.top + sl0.y + sl0.h / 2;
        const bx = rect.left + b.gx + 3.5 * b.cell, by = rect.top + b.gy + 4.5 * b.cell;
        cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'mouse', pointerId: 70, clientX: sx, clientY: sy }));
        cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, isPrimary: true, pointerType: 'mouse', pointerId: 70, clientX: bx, clientY: by }));
        padButton('B'); // cancels drag only!
        cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'mouse', pointerId: 70, clientX: bx, clientY: by }));
        const afterDragB = { drag: UI.drag, placed: S.placed, score: S.score, undoLeft: S.undoLeft };
        padButton('B'); // fresh B reverses prior i3v!
        const afterUndoB = { placed: S.placed, score: S.score, undoLeft: S.undoLeft };

        // Select slot 0, arm mouse press, chord middle button (buttons: 5) -> aborts!
        cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'mouse', pointerId: 71, clientX: sx, clientY: sy }));
        cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'mouse', pointerId: 71, clientX: sx, clientY: sy }));
        cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: 1, pointerType: 'mouse', pointerId: 73, clientX: bx, clientY: by }));
        cv.dispatchEvent(new PointerEvent('pointermove', { bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: 5, pointerType: 'mouse', pointerId: 73, clientX: bx, clientY: by }));
        cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'mouse', pointerId: 73, clientX: bx, clientY: by }));
        const afterChord = { armed: !!UI.boardPress, placed: S.placed, score: S.score };

        // Now arm deliberate mouse placement of i4h (stay on down so we can inspect down frame)!
        const hashBefore = window.__game.act('canvasHash');
        cv.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, isPrimary: true, button: 0, buttons: 1, pointerType: 'mouse', pointerId: 72, clientX: bx, clientY: by }));
        return { afterDragB, afterUndoB, afterChord, hashBefore, placedMid: S.placed, armedMid: !!UI.boardPress, bx, by };
      });
      if (OUT_DIR) {
        await t.waitFrames(1);
        await p.screenshot({ path: join(OUT_DIR, 'frames', t.viewport, 'w5-s5-02-mouse-armed-down.png') });
      }
      const dragCommit = await p.evaluate(({ bx, by, hashBefore }) => {
        cv.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'mouse', pointerId: 72, clientX: bx, clientY: by }));
        const hashAfter = window.__game.act('canvasHash');
        return { placedFinal: S.placed, scoreFinal: S.score, hashChanged: hashBefore !== hashAfter };
      }, { bx: dragMid.bx, by: dragMid.by, hashBefore: dragMid.hashBefore });
      if (OUT_DIR) {
        await t.waitFrames(1);
        await p.screenshot({ path: join(OUT_DIR, 'frames', t.viewport, 'w5-s5-02-mouse-committed-up.png') });
      }
      const dragAndNextPaint = { ...dragMid, ...dragCommit };

      trace.pressOwner = { ownerCheck, afterBack, dragAndNextPaint };
      t.equal([ownerCheck.at7px, ownerCheck.at9px], [false, true], 'drag begins strictly beyond 8 px');
      t.equal([ownerCheck.afterWellEdge.placed, ownerCheck.afterWellEdge.score, ownerCheck.afterWellEdge.undoLeft],
        [1, 3, 1], 'source-well edge drop cancels calmly without spending');
      t.equal(ownerCheck.afterWellEdge.cues.includes('invalid'), false, 'source-well edge cancel emits zero invalid cue');
      t.equal([ownerCheck.armedBeforeBack, afterBack.placed, afterBack.score, afterBack.undoLeft, afterBack.toastOn],
        [true, 1, 3, 1, false], 'Android Back aborts armed pen press cleanly without Undo or exit toast');
      t.equal(dragAndNextPaint.afterDragB, { drag: null, placed: 1, score: 3, undoLeft: 1 }, 'moved drag + B cancels drag only');
      t.equal(dragAndNextPaint.afterUndoB, { placed: 0, score: 0, undoLeft: 0 }, 'subsequent fresh B reverses prior move');
      t.equal(dragAndNextPaint.afterChord, { armed: false, placed: 0, score: 0 }, 'chorded middle button aborts armed mouse press');
      t.equal([dragAndNextPaint.armedMid, dragAndNextPaint.placedMid, dragAndNextPaint.placedFinal, dragAndNextPaint.scoreFinal, dragAndNextPaint.hashChanged],
        [true, 0, 1, 4, true], 'deliberate mouse release places once and updates canvas on next paint');

      await saveTrace(`w5-s5-02-geometry-owner-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W5-S5-02 (s5-held-decision): held U, M, Enter on result/native buttons act once per press while arrows repeat and fresh presses work immediately with focus ring preserved',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'undo', 3);
      await t.game('newGame', { mode: 'classic', seed: 321 });

      // Two moves then reversible loss with 2 available reversals.
      await t.game('setState', { board: doomedBoard(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, placed: 40, undoLeft: 2 });
      await t.page.evaluate(() => {
        S.undoStack.push(snapshot(S));
        S.score = 481; S.placed = 41;
        doPlace(0, 0, 1);
        UI.skipEnd = true;
      });
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });

      const res = await p.evaluate(() => {
        // 1. Hold U across over -> game transition (must reverse ONCE, not twice!).
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', repeat: false, bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', repeat: true, bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', repeat: true, bubbles: true, cancelable: true }));
        const afterHeldU = { scene: S.scene, undoLeft: S.undoLeft, stackLen: S.undoStack.length };
        // Fresh second U reverses the second saved entry immediately!
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', repeat: false, bubbles: true, cancelable: true }));
        const afterFreshU = { scene: S.scene, undoLeft: S.undoLeft, stackLen: S.undoStack.length };

        // 2. Hold M through repeat -> toggles Sound ONCE! Fresh M toggles back!
        const snd0 = SAVE.settings.sound;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', repeat: false, bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', repeat: true, bubbles: true, cancelable: true }));
        const sndAfterHeld = SAVE.settings.sound;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', repeat: false, bubbles: true, cancelable: true }));
        const sndAfterFresh = SAVE.settings.sound;

        // 3. Arrows repeat smoothly in aim!
        newGame({ mode: 'classic', seed: 321 });
        cv.focus({ preventScroll: true });
        window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', repeat: false, bubbles: true, cancelable: true }));
        const c0 = UI.cur.c;
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: false, bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true, cancelable: true }));
        const cAfterArrows = UI.cur.c;

        // 4. Held Enter on native focused button (#b-pause) prevented on repeat; fresh Enter activates cleanly!
        $('b-pause').focus();
        const repEv = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
        $('b-pause').dispatchEvent(repEv);
        const focusStyle = getComputedStyle($('b-pause')).outlineStyle;
        return { afterHeldU, afterFreshU, snd0, sndAfterHeld, sndAfterFresh, c0, cAfterArrows, repPrevented: repEv.defaultPrevented, focusId: document.activeElement?.id, focusStyle };
      });

      t.equal([res.afterHeldU.scene, res.afterHeldU.undoLeft], ['game', 1], 'held U reverses once across over->game');
      t.equal([res.afterFreshU.scene, res.afterFreshU.undoLeft], ['game', 0], 'fresh U reverses second entry immediately');
      t.equal([res.sndAfterHeld, res.sndAfterFresh], [!res.snd0, res.snd0], 'held M toggles once; fresh M toggles back');
      t.equal(res.cAfterArrows, res.c0 + 2, 'ArrowRight repeats cleanly during aim');
      t.equal([res.repPrevented, res.focusId], [true, 'b-pause'], 'held Enter on native button blocked on repeat while preserving focus');
      await saveTrace('w5-s5-02-held-decision-desktop.json', res);
    },
  },
  {
    name: 'W5-S5-02 (tbqa_bottom_reach): 390x844 around (79,552), short portrait, short landscape & mirrored sides reach every legal bottom origin across all 40 masks from all 3 wells outside source-well cancel, preserving 0.6 pull-in, <0.75 assist & >=40px short-landscape lift',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 390, height: 844 };
      const trace = { layouts: [], pullInAssist: null, boundaryGestures: [] };

      try {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'sound', false);

        const configs = [
          { tag: '390x844-port', w: 390, h: 844, insB: 0, side: 'right', android: false },
          { tag: '320x480-ins20', w: 320, h: 480, insB: 20, side: 'right', android: false },
          { tag: '320x568-port', w: 320, h: 568, insB: 0, side: 'right', android: false },
          { tag: '568x320-right', w: 568, h: 320, insB: 0, side: 'right', android: false },
          { tag: '568x320-left', w: 568, h: 320, insB: 0, side: 'left', android: false },
          { tag: '863x256-ins21-right', w: 863, h: 256, insB: 21, side: 'right', android: false },
          { tag: '863x256-ins21-left', w: 863, h: 256, insB: 21, side: 'left', android: false },
          { tag: '915x412-right', w: 915, h: 412, insB: 0, side: 'right', android: false },
        ];

        for (const cfg of configs) {
          await p.setViewportSize({ width: cfg.w, height: cfg.h });
          await p.waitForFunction(([w, h]) => VW === w && VH === h, [cfg.w, cfg.h]);
          const report = await p.evaluate(cfg => {
            $('inset').style.padding = cfg.insB ? `0px 0px ${cfg.insB}px 0px` : '0';
            window.__game.backGuard({ android: cfg.android });
            setSetting('traySide', cfg.side);
            newGame({ mode: 'classic', seed: 321 });
            resize(true);

            const b = LAY.board, cell = b.cell, gridBot = b.gy + 9 * cell;
            const ids = Object.keys(PIECES);
            const unreachable = [];
            const wellLeaks = [];
            let shortClearOk = true;

            if (LAY.short) {
              // Check >=40 px clearance before last 48 px bezel taper (d.y <= VH - 48)
              const p1 = PIECES.o1;
              const liftAtBezel = dragLift({ touch: true, y: VH - 48 }, p1, cell) - p1.h * cell / 2;
              const liftAbove = dragLift({ touch: true, y: b.gy + 4 * cell }, p1, cell) - p1.h * cell / 2;
              if (liftAtBezel < 39.99 || liftAbove < 39.99) shortClearOk = false;
            }

            // Sweep all 40 masks x all 3 wells for the last reachable row (9 - p.h)!
            for (const id of ids) {
              const pc = PIECES[id], targetR = 9 - pc.h;
              for (let k = 0; k < 3; k++) {
                S.board = new Array(81).fill(0);
                S.tray = [null, null, null];
                S.tray[k] = { id };
                const sl = LAY.slots[k];
                const col = k === 0 ? 0 : k === 2 ? 9 - pc.wd : Math.floor((9 - pc.wd) / 2);
                const targetX = b.gx + (col + pc.wd / 2) * cell;
                // Find a legal pointer y strictly outside source well and above safe bottom (VH - insB - 1)
                let foundY = null;
                const yMax = LAY.land ? (VH - cfg.insB - 1) : (sl.y - 1);
                for (let py = gridBot; py <= yMax; py += 1) {
                  const d = { slot: k, x: targetX, y: py, touch: true, moved: true };
                  if (inReturnWell(d)) continue;
                  const gh = dragGhost(d);
                  if (gh && gh.valid && gh.r === targetR && gh.c === col) { foundY = py; break; }
                }
                if (foundY == null) {
                  unreachable.push({ id, k, targetR, col, gridBot, yMax, sl });
                }
                // Verify source well interior cancels calmly (dragGhost === null)!
                const inWellPt = { slot: k, x: sl.x + sl.w / 2, y: sl.y + 2, touch: true, moved: true };
                if (dragGhost(inWellPt) !== null) {
                  wellLeaks.push({ id, k, inWellPt });
                }
              }
            }

            // Explicit 390x844 (79, 552) audit: check well boundary & real single o1 bottom-row gesture!
            let spot552 = null;
            if (cfg.w === 390 && cfg.h === 844) {
              S.board = new Array(81).fill(0);
              S.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
              const sl0 = LAY.slots[0];
              const d552 = { slot: 0, x: 79, y: 552, touch: true, moved: true };
              spot552 = {
                sl0: { x: sl0.x, y: sl0.y, w: sl0.w, h: sl0.h },
                gridBot: +gridBot.toFixed(2),
                cell: +cell.toFixed(2),
                inWellAt552: inReturnWell(d552),
                ghostAt552: dragGhost(d552),
                ghostJustAboveWell: dragGhost({ slot: 0, x: b.gx + 0.5 * cell, y: sl0.y - 2, touch: true, moved: true }),
              };
            }

            return { tag: cfg.tag, short: !!LAY.short, shortClearOk, unreachableCount: unreachable.length, unreachable: unreachable.slice(0, 3), wellLeakCount: wellLeaks.length, spot552 };
          }, cfg);

          trace.layouts.push(report);
          t.equal(report.unreachableCount, 0, `${cfg.tag}: all 40 masks x 3 wells reach last row outside cancel well (${JSON.stringify(report.unreachable)})`);
          t.equal(report.wellLeakCount, 0, `${cfg.tag}: source well returns null ghost across all 40 masks`);
          t.equal(report.shortClearOk, true, `${cfg.tag}: short-landscape lift >=40 px before last 48 px taper`);
          if (report.spot552) {
            // If (79,552) falls inside slot 0, dragGhost MUST be null (quiet cancel); if outside, it may preview legally.
            if (report.spot552.inWellAt552) {
              t.equal(report.spot552.ghostAt552, null, '390x844: (79,552) inside source well cancels cleanly');
            }
            t.expect(report.spot552.ghostJustAboveWell?.valid && report.spot552.ghostJustAboveWell.r === 8,
              `390x844: legal bottom row (8,0) reachable just above slot 0 (${JSON.stringify(report.spot552)})`);
          }
        }

        // Real pointer gesture test on 390x844: (a) source-well boundary release cancels; (b) bottom-row (8,0) release finishes row 8!
        await p.setViewportSize({ width: 390, height: 844 });
        await p.waitForFunction(() => VW === 390 && VH === 844);
        const gestureRes = await p.evaluate(() => {
          $('inset').style.padding = '0';
          setSetting('traySide', 'right');
          newGame({ mode: 'classic', seed: 321 });
          resize(true);
          const b8 = new Array(81).fill(0);
          for (let c = 1; c < 9; c++) b8[8 * 9 + c] = 1;
          window.__game.setState({ board: b8, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 100, placed: 10, groups: 0, heat: 0 });
          const rect = cv.getBoundingClientRect(), sl0 = LAY.slots[0], b = LAY.board, cell = b.cell;
          const sx = rect.left + sl0.x + sl0.w / 2, sy = rect.top + sl0.y + sl0.h / 2;
          const ev = (type, opts) => cv.dispatchEvent(new PointerEvent(type, { bubbles: true, cancelable: true, isPrimary: true, button: 0, pointerType: 'touch', ...opts }));

          // 1. Drag out to row 8, then pull into source well top edge (sl0.y + 1) and release -> zero placement!
          const reachX = rect.left + b.gx + 0.5 * cell;
          const reachY = rect.top + Math.min(sl0.y - 2, b.gy + 9 * cell + cell * 0.75);
          ev('pointerdown', { pointerId: 80, clientX: sx, clientY: sy });
          ev('pointermove', { pointerId: 80, clientX: reachX, clientY: reachY });
          const prevOk = UI.ghost ? { ...UI.ghost } : null;
          ev('pointermove', { pointerId: 80, clientX: sx, clientY: rect.top + sl0.y + 1 });
          const atWellGhost = UI.ghost;
          ev('pointerup', { pointerId: 80, clientX: sx, clientY: rect.top + sl0.y + 1 });
          const afterWellCancel = { placed: S.placed, score: S.score, groups: S.groups };

          // 2. Drag to bottom-row (8,0) strictly outside source well and release -> clears Row 8!
          ev('pointerdown', { pointerId: 81, clientX: sx, clientY: sy });
          ev('pointermove', { pointerId: 81, clientX: reachX, clientY: reachY });
          const prevCommit = UI.ghost ? { ...UI.ghost } : null;
          ev('pointerup', { pointerId: 81, clientX: reachX, clientY: reachY });
          const afterBottomFinish = { placed: S.placed, score: S.score, groups: S.groups, row8Empty: S.board.slice(72, 81).every(v => v === 0) };

          // 3. Verify 0.6-cell overhang pull-in & strict <0.75 nearest-valid snap assist!
          S.board = new Array(81).fill(0);
          S.board[2 * 9 + 3] = 1; // block (2,3)
          S.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
          const pullIn59 = resolveSnapTarget(0, -0.59, 0);
          const pullOut61 = resolveSnapTarget(0, -0.61, 0);
          const assist74 = resolveSnapTarget(0, 2.0, 3.26); // dist to (2,4) = 0.74 < 0.75 -> snaps to valid (2,4)!
          const assist75 = resolveSnapTarget(0, 2.0, 3.25); // dist to (2,4) = 0.75 (NOT < 0.75) -> stays invalid (2,3)!
          return { prevOk, atWellGhost, afterWellCancel, prevCommit, afterBottomFinish, pullIn59, pullOut61, assist74, assist75 };
        });

        trace.boundaryGestures.push(gestureRes);
        trace.pullInAssist = { pullIn59: gestureRes.pullIn59, pullOut61: gestureRes.pullOut61, assist74: gestureRes.assist74, assist75: gestureRes.assist75 };
        t.equal([gestureRes.prevOk?.r, gestureRes.prevOk?.c, gestureRes.prevOk?.valid], [8, 0, true], 'real touch gesture previews (8,0) outside well');
        t.equal([gestureRes.atWellGhost, gestureRes.afterWellCancel.placed, gestureRes.afterWellCancel.groups], [null, 10, 0], 'lifting on source-well edge cancels calmly');
        t.equal([gestureRes.prevCommit?.r, gestureRes.prevCommit?.c, gestureRes.afterBottomFinish.placed, gestureRes.afterBottomFinish.groups, gestureRes.afterBottomFinish.row8Empty],
          [8, 0, 11, 1, true], 'real touch gesture commits lower-row finish at (8,0) clearing Row 8');
        t.equal([gestureRes.pullIn59?.r, gestureRes.pullIn59?.valid, gestureRes.pullOut61], [0, true, null], '0.6-cell pull-in exact boundary (-0.59 in, -0.61 out)');
        t.equal([gestureRes.assist74?.c, gestureRes.assist74?.valid, gestureRes.assist75?.c, gestureRes.assist75?.valid],
          [4, true, 3, false], 'strict <0.75 nearest-valid snap assist (0.74 assists, 0.75 does not)');
      } finally {
        await p.setViewportSize(origVp);
        await p.evaluate(() => { $('inset').style.padding = '0'; setSetting('traySide', 'right'); });
      }

      await saveTrace('w5-s5-02-bottom-reach-mobile.json', trace);
    },
  },
];
