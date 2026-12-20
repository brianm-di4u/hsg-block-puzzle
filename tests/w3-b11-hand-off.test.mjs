// WF-7 W3-B11 — W4-S1-03 (ceramic-hand-off):
// Continuous well-to-hand pose across warning reserve, 65 ms still-water press redraw,
// center & off-center slow drag threshold crossing (touch & desktop mouse),
// continuous 20% nudge crouch-to-hop transition, blocked-drop safety, >=44px wells,
// reduced-motion stillness, and <=0.5px centered legal ghost agreement.
import fs from 'node:fs';
import path from 'node:path';

const SHOTS_DIR = process.env.W3_B11_SHOTS_DIR || '';
const TRACE_DIR = process.env.W3_B11_TRACE_DIR || '';

function alternatingBoard() {
  const b = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

async function saveShot(page, name) {
  if (!SHOTS_DIR) return;
  fs.mkdirSync(SHOTS_DIR, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS_DIR, name + '.png') });
}

function saveTrace(name, obj) {
  if (!TRACE_DIR) return;
  fs.mkdirSync(TRACE_DIR, { recursive: true });
  fs.writeFileSync(path.join(TRACE_DIR, name + '.json'), JSON.stringify(obj, null, 2));
}

async function setVp(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.waitForFunction(([w, h]) => VW === w && VH === h, [width, height], { timeout: 6000 });
  await page.evaluate(() => { resize(true); dirty = true; draw(performance.now()); });
}

export const tests = [
  {
    name: 'W4-S1-03 (ceramic-hand-off): continuous well-to-hand press, still-water 65 ms redraw, center/off-center carry handoff, 20% nudge join, blocked safety, and <=0.5px legal aim',
    url: 'index.html?gl=0',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = p.viewportSize();
      const trace = { viewports: {}, stillWaterPress: null, nudge: null, legalAim: null, reduced: null };
      const cdp = await p.context().newCDPSession(p);
      const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: pt ? [{ x: pt[0], y: pt[1], id: 17 }] : [],
      });

      try {
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });

        // -----------------------------------------------------------------
        // 1. Still-water 65 ms press redraw & idle stop after settling
        // -----------------------------------------------------------------
        await setVp(p, 320, 568);
        await p.evaluate((board) => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('motion', 'full');
          setSetting('effects', 'full');
          setSetting('sound', false);
          setSetting('tapPlace', false);
          setSetting('tipsSeen', true);
          newGame({ mode: 'classic', seed: 19 });
          window.__game.setState({
            board,
            tray: [{ id: 'o4' }, { id: 'o1' }, { id: 'i2h' }],
            score: 480,
            heat: 0,
            groups: 12,
            placed: 40,
            undoLeft: 1,
          });
          FX.length = 0;
          UI.inviteSlot = -1;
          UI.tip = null;
          UI.modePulse = null;
          resize(true);
          dirty = true;
          draw(performance.now());
        }, alternatingBoard());
        await t.waitFrames(3);

        const stillPress = await p.evaluate(async () => {
          const gm = slotPieceGeom(0);
          const pc = PIECES.o4;
          const cx = gm.x + pc.wd * gm.s / 2;
          const cy = gm.y + pc.h * gm.s / 2;
          const rect = cv.getBoundingClientRect();
          const waterOn = WATER.on;
          const fxBefore = FX.length;

          // Capture actual rendered scale & center of slot 0 piece on every draw during press!
          const samples = [];
          const origDrawPiece = drawPiece;
          drawPiece = function (id, x, y, s, alpha, code) {
            if (id === 'o4' && UI.drag && UI.drag.slot === 0 && !UI.drag.moved) {
              const m = ctx.getTransform();
              const sx = m.a / DPR, sy = m.d / DPR;
              const rx = (m.a * x + m.e) / DPR;
              const ry = (m.d * y + m.f) / DPR;
              samples.push({
                t: +(performance.now() - UI.drag.t0).toFixed(1),
                sx: +(sx * s / gm.s).toFixed(4),
                sy: +(sy * s / gm.s).toFixed(4),
                cx: +(rx + pc.wd * s * sx / 2).toFixed(2),
                cy: +(ry + pc.h * s * sy / 2).toFixed(2),
              });
            }
            return origDrawPiece.call(this, id, x, y, s, alpha, code);
          };

          const draws0 = PERF.draws;
          try {
            cv.dispatchEvent(new PointerEvent('pointerdown', {
              pointerId: 41, pointerType: 'touch', button: 0, isPrimary: true,
              clientX: rect.left + cx, clientY: rect.top + cy, bubbles: true,
            }));
            // Wait ~115 ms for the 65 ms press to animate and settle on real rAF
            await new Promise(r => setTimeout(r, 115));
            const drawsAfter65 = PERF.draws - draws0;
            const settledSample = samples.length ? samples[samples.length - 1] : null;
            // Hold another ~120 ms without moving — must NOT spin rAF after press settles!
            const drawsBeforeIdle = PERF.draws;
            await new Promise(r => setTimeout(r, 120));
            const drawsDuringIdleHold = PERF.draws - drawsBeforeIdle;
            cancelDrag({ animate: false });
            return {
              waterOn,
              fxBefore,
              restCx: +cx.toFixed(2),
              restCy: +cy.toFixed(2),
              drawsAfter65,
              drawsDuringIdleHold,
              sampleCount: samples.length,
              firstSample: samples[0] || null,
              settledSample,
            };
          } finally {
            drawPiece = origDrawPiece;
          }
        });
        trace.stillWaterPress = stillPress;

        t.equal(stillPress.waterOn, false, 'still-water board has WATER.on === false');
        t.expect(stillPress.drawsAfter65 >= 3,
          `still-water board redraws through 65 ms press (${stillPress.drawsAfter65} draws, ${stillPress.sampleCount} samples)`);
        t.expect(stillPress.settledSample && Math.abs(stillPress.settledSample.sx - 1.08) < 0.015,
          `still-water 65 ms press reaches 1.08x swell (got ${JSON.stringify(stillPress.settledSample)})`);
        t.expect(stillPress.settledSample && Math.abs((stillPress.settledSample.cy - stillPress.restCy) - (-4)) < 0.8,
          `still-water 65 ms press reaches -4px lift (got ${JSON.stringify(stillPress.settledSample)} vs restCy=${stillPress.restCy})`);
        t.equal(stillPress.drawsDuringIdleHold, 0,
          `still-water press stops waking after 65 ms settle (extra draws=${stillPress.drawsDuringIdleHold})`);

        // -----------------------------------------------------------------
        // 2. Warned square handoff continuity across viewports, center &
        //    off-center presses, slow threshold crossing, mouse & touch
        // -----------------------------------------------------------------
        const matrix = [
          { tag: '320x568-normal-touch', w: 320, h: 568, big: false, android: false, ins: '0', ptr: 'touch', shot: true },
          { tag: '320x568-big-touch', w: 320, h: 568, big: true, android: false, ins: '0', ptr: 'touch', shot: false },
          { tag: '863x256-land-touch', w: 863, h: 256, big: true, android: true, ins: '0px 0px 21px 0px', ptr: 'touch', shot: true },
          { tag: '568x320-land-mouse', w: 568, h: 320, big: false, android: false, ins: '0', ptr: 'mouse', shot: false },
          { tag: '1280x800-desktop-mouse', w: 1280, h: 800, big: false, android: false, ins: '0', ptr: 'mouse', shot: true },
        ];

        for (const cfg of matrix) {
          await setVp(p, cfg.w, cfg.h);
          await p.evaluate(({ big, android, ins, board }) => {
            $('inset').style.padding = ins;
            window.__game.backGuard({ android });
            setSetting('bigText', big);
            setSetting('motion', 'full');
            setSetting('effects', 'full');
            setSetting('sound', false);
            setSetting('tapPlace', false);
            setSetting('tipsSeen', true);
            newGame({ mode: 'classic', seed: 19 });
            window.__game.setState({
              board,
              tray: [{ id: 'o4' }, { id: 'o1' }, { id: 'i2h' }],
              score: 480,
              heat: 0,
              groups: 12,
              placed: 40,
              undoLeft: 1,
            });
            FX.length = 0;
            resize(true);
            dirty = true;
            draw(performance.now());
          }, { ...cfg, board: alternatingBoard() });
          await t.waitFrames(2);

          const vpResults = {};
          for (const offsetKind of ['center', 'offcenter']) {
            const res = await p.evaluate(({ ptr, offsetKind }) => {
              const sl = LAY.slots[0], pc = PIECES.o4;
              const gmWarn = slotPieceGeom(0);
              const gmUnwarn = slotPieceGeom(0, 0);
              const wInfo = slotWarnInfo(0);
              const restCx = gmWarn.x + pc.wd * gmWarn.s / 2;
              const restCy = gmWarn.y + pc.h * gmWarn.s / 2;
              const minWell = Math.min(...LAY.slots.map(s => Math.min(s.w, s.h)));
              // Off-center grasp strictly inside slot 0 well
              const ox = offsetKind === 'offcenter' ? Math.min(12, Math.max(6, sl.w * 0.14)) : 0;
              const oy = offsetKind === 'offcenter' ? -Math.min(8, Math.max(4, sl.h * 0.10)) : 0;
              const px0 = Math.max(sl.x + 4, Math.min(sl.x + sl.w - 4, restCx + ox));
              const py0 = Math.max(sl.y + 4, Math.min(sl.y + sl.h - 4, restCy + oy));
              const rect = cv.getBoundingClientRect();

              const captureRenderedPiece = (drawTime, wantAlphaMin = 0.25) => {
                let cap = null;
                const orig = drawPiece;
                drawPiece = function (id, x, y, s, alpha, code) {
                  if (id === 'o4' && alpha >= wantAlphaMin) {
                    const m = ctx.getTransform();
                    const sx = m.a / DPR, sy = m.d / DPR;
                    const rx = (m.a * x + m.e) / DPR;
                    const ry = (m.d * y + m.f) / DPR;
                    const rw = pc.wd * s * sx;
                    const rh = pc.h * s * sy;
                    cap = {
                      x: +rx.toFixed(3),
                      y: +ry.toFixed(3),
                      w: +rw.toFixed(3),
                      h: +rh.toFixed(3),
                      cx: +(rx + rw / 2).toFixed(3),
                      cy: +(ry + rh / 2).toFixed(3),
                      effS: +(s * sx).toFixed(3),
                    };
                  }
                  return orig.call(this, id, x, y, s, alpha, code);
                };
                try {
                  dirty = true;
                  draw(drawTime);
                } finally {
                  drawPiece = orig;
                }
                return cap;
              };

              // 1. Press down at (px0, py0)
              cv.dispatchEvent(new PointerEvent('pointerdown', {
                pointerId: 51, pointerType: ptr, button: 0, isPrimary: true,
                clientX: rect.left + px0, clientY: rect.top + py0, bubbles: true,
              }));
              // Settle full 65 ms press deterministically and sample rendered pressed pose
              const tPressEnd = UI.drag.t0 + 65;
              UI.fxFrozen = tPressEnd;
              const pressedPose = captureRenderedPiece(tPressEnd);
              UI.fxFrozen = null;

              // 2. Move slowly across 8 px threshold: +3px, +6px (still pressed!), then +9px (first carried!)
              UI.drag.t0 = performance.now() - 65;
              cv.dispatchEvent(new PointerEvent('pointermove', {
                pointerId: 51, pointerType: ptr, button: 0, buttons: 1, isPrimary: true,
                clientX: rect.left + px0 + 3, clientY: rect.top + py0 - 2, bubbles: true,
              }));
              const movedAt3 = UI.drag.moved;
              cv.dispatchEvent(new PointerEvent('pointermove', {
                pointerId: 51, pointerType: ptr, button: 0, buttons: 1, isPrimary: true,
                clientX: rect.left + px0 + 6, clientY: rect.top + py0 - 4, bubbles: true,
              }));
              const movedAt72 = UI.drag.moved; // hypot(6, -4) = 7.21 <= 8
              cv.dispatchEvent(new PointerEvent('pointermove', {
                pointerId: 51, pointerType: ptr, button: 0, buttons: 1, isPrimary: true,
                clientX: rect.left + px0 + 9, clientY: rect.top + py0 - 4, bubbles: true,
              }));
              const movedAt98 = UI.drag.moved; // hypot(9, -4) = 9.85 > 8
              const d = UI.drag;
              const ptrDx = d.x - d.sx;
              const ptrDy = d.y - d.sy;

              // Sample actual RENDERED carried piece at t = d.t1 (elapsed = 0, Frame 0 of carry!)
              // and at t = d.t1 + 125 (fully settled carry!)
              const carryFrame0 = captureRenderedPiece(d.t1, 0.50);
              const carrySettled = captureRenderedPiece(d.t1 + 125, 0.50);
              const dbSettled = dragBody(d, d.t1 + 125);
              const mouseHoverLiftSettled = +(carrySettled.y - dbSettled.y).toFixed(2);

              // Attempt to release blocked o4 onto board center -> must spend NOTHING!
              const b = LAY.board;
              const dropX = b.gx + 4.5 * b.cell, dropY = b.gy + 4.5 * b.cell;
              cv.dispatchEvent(new PointerEvent('pointermove', {
                pointerId: 51, pointerType: ptr, button: 0, buttons: 1, isPrimary: true,
                clientX: rect.left + dropX, clientY: rect.top + dropY, bubbles: true,
              }));
              cv.dispatchEvent(new PointerEvent('pointerup', {
                pointerId: 51, pointerType: ptr, button: 0, buttons: 0, isPrimary: true,
                clientX: rect.left + dropX, clientY: rect.top + dropY, bubbles: true,
              }));
              const afterBlockedDrop = {
                placed: S.placed,
                score: S.score,
                slot0: S.tray[0] ? S.tray[0].id : null,
                drag: !!UI.drag,
              };
              FX.length = 0;

              return {
                minWell: +minWell.toFixed(1),
                warnSide: !!(wInfo && wInfo.side),
                warnYDiff: +(gmUnwarn.y - gmWarn.y).toFixed(2),
                restCx: +restCx.toFixed(3),
                restCy: +restCy.toFixed(3),
                restS: +gmWarn.s.toFixed(3),
                movedAt3,
                movedAt72,
                movedAt98,
                ptrDx: +ptrDx.toFixed(3),
                ptrDy: +ptrDy.toFixed(3),
                pressedPose,
                carryFrame0,
                dxErr: +(Math.abs((carryFrame0.cx - ptrDx) - pressedPose.cx)).toFixed(3),
                dyErr: +(Math.abs((carryFrame0.cy - ptrDy) - pressedPose.cy)).toFixed(3),
                wErr: +(Math.abs(carryFrame0.w - pressedPose.w)).toFixed(3),
                hErr: +(Math.abs(carryFrame0.h - pressedPose.h)).toFixed(3),
                sErr: +(Math.abs(carryFrame0.effS - pressedPose.effS)).toFixed(3),
                mouseHoverLiftSettled,
                expectedMouseLift: ptr === 'mouse' ? +(-0.12 * LAY.board.cell).toFixed(2) : 0,
                afterBlockedDrop,
              };
            }, { ptr: cfg.ptr, offsetKind });

            vpResults[offsetKind] = res;
            const lbl = `${cfg.tag} [${offsetKind}]`;
            t.expect(res.minWell >= 44, `${lbl}: all wells >= 44px (${res.minWell})`);
            t.equal([res.movedAt3, res.movedAt72, res.movedAt98], [false, false, true],
              `${lbl}: 8 px drag threshold preserved (<=7.21 stays pressed, 9.85 enters carry)`);
            t.expect(res.dxErr <= 0.5 && res.dyErr <= 0.5,
              `${lbl}: Frame-0 carried center continues from pressed pose without jump (dxErr=${res.dxErr}, dyErr=${res.dyErr})`);
            t.expect(res.wErr <= 0.5 && res.hErr <= 0.5 && res.sErr <= 0.05,
              `${lbl}: Frame-0 carried extent & scale continue from pressed 1.08x silhouette (wErr=${res.wErr}, hErr=${res.hErr}, sErr=${res.sErr})`);
            if (cfg.ptr === 'mouse') {
              t.expect(Math.abs(res.mouseHoverLiftSettled - res.expectedMouseLift) < 0.4,
                `${lbl}: settled desktop mouse lift reaches -0.12*cell (${res.mouseHoverLiftSettled} vs ${res.expectedMouseLift})`);
            }
            t.equal(res.afterBlockedDrop, { placed: 40, score: 480, slot0: 'o4', drag: false },
              `${lbl}: blocked placement spends nothing and retains o4`);
          }

          // Capture visual verification screenshots for key viewports
          if (cfg.shot) {
            await p.evaluate((ptr) => {
              const gm = slotPieceGeom(0), pc = PIECES.o4;
              const cx = gm.x + pc.wd * gm.s / 2, cy = gm.y + pc.h * gm.s / 2;
              const rect = cv.getBoundingClientRect();
              cv.dispatchEvent(new PointerEvent('pointerdown', {
                pointerId: 61, pointerType: ptr, button: 0, isPrimary: true,
                clientX: rect.left + cx, clientY: rect.top + cy, bubbles: true,
              }));
              UI.fxFrozen = UI.drag.t0 + 65;
              dirty = true; draw(UI.fxFrozen);
            }, cfg.ptr);
            await saveShot(p, `w4-s1-03-${cfg.tag}-pressed`);
            await p.evaluate((ptr) => {
              const gm = slotPieceGeom(0), pc = PIECES.o4;
              const cx = gm.x + pc.wd * gm.s / 2, cy = gm.y + pc.h * gm.s / 2;
              const rect = cv.getBoundingClientRect();
              UI.fxFrozen = null;
              UI.drag.t0 = performance.now() - 65;
              cv.dispatchEvent(new PointerEvent('pointermove', {
                pointerId: 61, pointerType: ptr, button: 0, buttons: 1, isPrimary: true,
                clientX: rect.left + cx + 10, clientY: rect.top + cy - 4, bubbles: true,
              }));
              UI.fxFrozen = UI.drag.t1;
              dirty = true; draw(UI.drag.t1);
            }, cfg.ptr);
            await saveShot(p, `w4-s1-03-${cfg.tag}-carry0`);
            await p.evaluate(() => { UI.fxFrozen = null; cancelDrag({ animate: false }); FX.length = 0; });
          }

          trace.viewports[cfg.tag] = vpResults;
        }

        // -----------------------------------------------------------------
        // 3. Touch drag-mode tap reminder (nudge): continuous across 20%
        //    crouch -> 78% hop -> 100% settle on 320x568
        // -----------------------------------------------------------------
        await setVp(p, 320, 568);
        await p.evaluate((board) => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('motion', 'full');
          setSetting('effects', 'full');
          setSetting('sound', false);
          setSetting('tapPlace', false);
          setSetting('tipsSeen', true);
          newGame({ mode: 'classic', seed: 19 });
          window.__game.setState({
            board,
            tray: [{ id: 'o4' }, { id: 'o1' }, { id: 'i2h' }],
            score: 480,
            heat: 0,
            groups: 12,
            placed: 40,
            undoLeft: 1,
          });
          resize(true);
          dirty = true; draw(performance.now());
        }, alternatingBoard());

        const slot0Center = await p.evaluate(() => {
          const sl = LAY.slots[0];
          return [sl.x + sl.w / 2, sl.y + sl.h / 2];
        });
        // Real single touch tap in drag mode triggers dragHint(0) -> 340 ms nudge FX
        await touch('touchStart', slot0Center);
        await touch('touchEnd');

        const nudgeAudit = await p.evaluate(() => {
          const nu = FX.find(f => f.type === 'nudge' && f.slot === 0);
          if (!nu) return { hasNudge: false };
          const gm = slotPieceGeom(0), pc = PIECES.o4, sl = LAY.slots[0];
          const restCy = gm.y + pc.h * gm.s / 2;
          const sampleAt = (nq) => {
            const tAt = nu.t0 + nq * nu.dur;
            let cap = null;
            const orig = drawPiece;
            drawPiece = function (id, x, y, s, alpha, code) {
              if (id === 'o4') {
                const m = ctx.getTransform();
                const sx = m.a / DPR, sy = m.d / DPR;
                const rx = (m.a * x + m.e) / DPR;
                const ry = (m.d * y + m.f) / DPR;
                const rw = pc.wd * s * sx, rh = pc.h * s * sy;
                cap = {
                  nq: +nq.toFixed(4),
                  sx: +sx.toFixed(4),
                  sy: +sy.toFixed(4),
                  dy: +((ry + rh / 2) - restCy).toFixed(3),
                };
              }
              return orig.call(this, id, x, y, s, alpha, code);
            };
            try {
              UI.fxFrozen = tAt;
              dirty = true;
              draw(tAt);
            } finally {
              drawPiece = orig;
              UI.fxFrozen = null;
            }
            return cap;
          };

          const before20 = sampleAt(0.195);
          const at20 = sampleAt(0.200);
          const after20 = sampleAt(0.205);
          const peakHop = sampleAt(0.49);
          const before78 = sampleAt(0.775);
          const after78 = sampleAt(0.785);
          const end100 = sampleAt(0.995);

          // Sweep 100 fine steps across [0, 1] to find worst adjacent jump anywhere in the nudge!
          let maxStepSx = 0, maxStepSy = 0, maxStepDy = 0, worstAt = 0;
          let prev = sampleAt(0);
          for (let i = 1; i <= 100; i++) {
            const cur = sampleAt(i / 100);
            const dsx = Math.abs(cur.sx - prev.sx);
            const dsy = Math.abs(cur.sy - prev.sy);
            const ddy = Math.abs(cur.dy - prev.dy);
            if (dsx > maxStepSx || dsy > maxStepSy) {
              if (dsx > maxStepSx) { maxStepSx = dsx; worstAt = i / 100; }
              if (dsy > maxStepSy) { maxStepSy = dsy; worstAt = i / 100; }
            }
            if (ddy > maxStepDy) maxStepDy = ddy;
            prev = cur;
          }

          // Leave frozen at 20.5% briefly for optional screenshot
          return {
            hasNudge: true,
            dur: nu.dur,
            slotH: sl.h,
            before20,
            at20,
            after20,
            peakHop,
            before78,
            after78,
            end100,
            jump20Sx: +(Math.abs(after20.sx - before20.sx)).toFixed(4),
            jump20Sy: +(Math.abs(after20.sy - before20.sy)).toFixed(4),
            jump20Dy: +(Math.abs(after20.dy - before20.dy)).toFixed(3),
            jump78Sx: +(Math.abs(after78.sx - before78.sx)).toFixed(4),
            jump78Sy: +(Math.abs(after78.sy - before78.sy)).toFixed(4),
            jump78Dy: +(Math.abs(after78.dy - before78.dy)).toFixed(3),
            maxStepSx: +maxStepSx.toFixed(4),
            maxStepSy: +maxStepSy.toFixed(4),
            maxStepDy: +maxStepDy.toFixed(3),
            worstAt,
          };
        });
        trace.nudge = nudgeAudit;

        // Capture visual frame at 20% crouch peak
        await p.evaluate(() => {
          const nu = FX.find(f => f.type === 'nudge' && f.slot === 0);
          if (nu) { UI.fxFrozen = nu.t0 + 0.20 * nu.dur; dirty = true; draw(UI.fxFrozen); }
        });
        await saveShot(p, 'w4-s1-03-320x568-nudge-20pct');
        await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; });

        t.equal(nudgeAudit.hasNudge, true, 'touch tap in drag mode triggers 340 ms nudge reminder');
        t.equal(nudgeAudit.dur, 340, 'nudge duration stays 340 ms');
        t.expect(Math.abs(nudgeAudit.before20.sx - 1.08) < 0.005 && Math.abs(nudgeAudit.before20.sy - 0.92) < 0.005 && Math.abs(nudgeAudit.before20.dy - 2.5) < 0.1,
          `nudge reaches 20% crouch (1.08 x 0.92, +2.5px): got ${JSON.stringify(nudgeAudit.before20)}`);
        t.expect(nudgeAudit.jump20Sx <= 0.015 && nudgeAudit.jump20Sy <= 0.015 && nudgeAudit.jump20Dy <= 1.5,
          `nudge leaves 20% crouch continuously without jump (dSx=${nudgeAudit.jump20Sx}, dSy=${nudgeAudit.jump20Sy}, dDy=${nudgeAudit.jump20Dy})`);
        t.expect(nudgeAudit.peakHop.dy < -nudgeAudit.slotH * 0.10 && nudgeAudit.peakHop.sy > 1.04 && nudgeAudit.peakHop.sx < 0.97,
          `nudge preserves stretch hop peak at 49% (${JSON.stringify(nudgeAudit.peakHop)})`);
        t.expect(nudgeAudit.jump78Sx <= 0.015 && nudgeAudit.jump78Sy <= 0.015 && nudgeAudit.jump78Dy <= 1.2,
          `nudge enters 78% settle continuously (dSx=${nudgeAudit.jump78Sx}, dSy=${nudgeAudit.jump78Sy}, dDy=${nudgeAudit.jump78Dy})`);
        t.expect(nudgeAudit.maxStepSx <= 0.025 && nudgeAudit.maxStepSy <= 0.025,
          `nudge has zero scale jumps across full 0..1 sweep (maxStepSx=${nudgeAudit.maxStepSx}, maxStepSy=${nudgeAudit.maxStepSy} at ${nudgeAudit.worstAt})`);

        // -----------------------------------------------------------------
        // 4. Centered legal aim agrees with resolved ghost within 0.5 CSS px
        // -----------------------------------------------------------------
        await setVp(p, 1280, 800);
        await p.evaluate((board) => {
          setSetting('bigText', false);
          setSetting('motion', 'full');
          newGame({ mode: 'classic', seed: 19 });
          window.__game.setState({
            board,
            tray: [{ id: 'o4' }, { id: 'o1' }, { id: 'i2h' }],
            score: 480,
            heat: 0,
            groups: 12,
            placed: 40,
            undoLeft: 1,
          });
          resize(true);
        }, alternatingBoard());

        const legalAim = await p.evaluate(() => {
          const gm1 = slotPieceGeom(1), b = LAY.board, cell = b.cell;
          const sx = gm1.x + gm1.s / 2, sy = gm1.y + gm1.s / 2;
          const tx = b.gx + 1.5 * cell, ty = b.gy + 0.5 * cell; // legal cell (0,1) on alternating board
          const rect = cv.getBoundingClientRect();
          cv.dispatchEvent(new PointerEvent('pointerdown', {
            pointerId: 81, pointerType: 'mouse', button: 0, isPrimary: true,
            clientX: rect.left + sx, clientY: rect.top + sy, bubbles: true,
          }));
          cv.dispatchEvent(new PointerEvent('pointermove', {
            pointerId: 81, pointerType: 'mouse', button: 0, buttons: 1, isPrimary: true,
            clientX: rect.left + tx, clientY: rect.top + ty, bubbles: true,
          }));
          const gh = UI.ghost ? { ...UI.ghost } : null;
          const body = dragBody(UI.drag, UI.drag.t1 + 200);
          const errX = Math.abs(body.x - (b.gx + 1 * cell));
          const errY = Math.abs(body.y - (b.gy + 0 * cell));
          cancelDrag({ animate: false });
          return { gh, errX: +errX.toFixed(4), errY: +errY.toFixed(4), sErr: +Math.abs(body.s - cell).toFixed(4) };
        });
        trace.legalAim = legalAim;
        t.expect(legalAim.gh && legalAim.gh.valid && legalAim.gh.r === 0 && legalAim.gh.c === 1,
          `centered legal aim resolves exact (0,1) ghost (${JSON.stringify(legalAim.gh)})`);
        t.expect(legalAim.errX < 0.5 && legalAim.errY < 0.5 && legalAim.sErr < 0.5,
          `centered legal dragBody agrees with ghost within 0.5 CSS px (errX=${legalAim.errX}, errY=${legalAim.errY}, sErr=${legalAim.sErr})`);

        // -----------------------------------------------------------------
        // 5. Reduced-motion stillness (0 press animation frames, 0 nudge FX)
        // -----------------------------------------------------------------
        await setVp(p, 320, 568);
        const redRes = await p.evaluate(async (board) => {
          setSetting('motion', 'reduced');
          setSetting('tapPlace', false);
          window.__game.setState({
            board,
            tray: [{ id: 'o4' }, { id: 'o1' }, { id: 'i2h' }],
            score: 480,
            heat: 0,
            groups: 12,
            placed: 40,
            undoLeft: 1,
          });
          FX.length = 0;
          dirty = true; draw(performance.now());
          const gm = slotPieceGeom(0), pc = PIECES.o4;
          const cx = gm.x + pc.wd * gm.s / 2, cy = gm.y + pc.h * gm.s / 2;
          const rect = cv.getBoundingClientRect();
          cv.dispatchEvent(new PointerEvent('pointerdown', {
            pointerId: 91, pointerType: 'touch', button: 0, isPrimary: true,
            clientX: rect.left + cx, clientY: rect.top + cy, bubbles: true,
          }));
          // Flush initial dirty draw, then verify 0 extra animated frames during hold
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          const d0 = PERF.draws;
          await new Promise(r => setTimeout(r, 95));
          const extraDraws = PERF.draws - d0;
          cv.dispatchEvent(new PointerEvent('pointerup', {
            pointerId: 91, pointerType: 'touch', button: 0, buttons: 0, isPrimary: true,
            clientX: rect.left + cx, clientY: rect.top + cy, bubbles: true,
          }));
          const hasNudge = FX.some(f => f.type === 'nudge');
          setSetting('motion', 'full');
          return { extraDraws, hasNudge };
        }, alternatingBoard());
        trace.reduced = redRes;
        t.equal(redRes, { extraDraws: 0, hasNudge: false },
          'reduced motion keeps press static (0 extra frames) and emits 0 nudge FX');

        saveTrace('w4-s1-03-hand-off', trace);
      } finally {
        await cdp.detach().catch(() => {});
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('motion', 'full');
          setSetting('effects', 'full');
          setSetting('tapPlace', false);
        });
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
];
