// WF-7 W3-B01 — W4-S2-04:
// Share cancelCurrentAim() between Escape, Android Back, and board Gamepad B:
// release pointer capture, clear drag/ghost/selection, transfer live dragBody pose into return FX,
// consume the first B edge (zero invalid cue even with 0 Undo credits), ignore late pointerup,
// allow second fresh B to Undo only when eligible, and keep deliberate U during a drag working.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W3_B01_OUT_DIR || '';

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

async function saveFrame(t, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames', t.viewport);
  await mkdir(dir, { recursive: true });
  await t.page.screenshot({ path: join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W4-S2-04 (tb-w4s2-pad-cancel-drag): controller B cancels moved elbow drag with capture release, visual pose transfer, zero invalid cue, inert late release, and eligible-only second B Undo across credits/motion/mouse/touch',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, matrix: [], sharedCancel: {}, deliberateU: null };
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);

      // 1. Matrix: undoLeft in [1, 0] x motion in ['full', 'reduced'] on both desktop mouse and mobile touch.
      for (const credits of [1, 0]) {
        for (const motion of ['full', 'reduced']) {
          await t.game('act', 'setting', 'motion', motion);
          await t.game('act', 'setting', 'undo', Math.max(1, credits));
          await t.game('newGame', { mode: 'classic', seed: 321 });
          await t.game('setState', { undoLeft: credits });
          await t.waitFrames(1);

          // Place opening i4h at (2,2) -> score 4, placed 1, board cells 20..23.
          const openRes = await t.game('act', 'place', 0, 2, 2);
          t.equal([openRes.ok, openRes.points], [true, 4], `credits=${credits}/${motion}: opening i4h at (2,2)`);

          const res = await p.evaluate(({ credits, motion }) => {
            const b = LAY.board, sl = LAY.slots[1], rect = cv.getBoundingClientRect();
            const pType = innerWidth <= 640 ? 'touch' : 'mouse';
            const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
            const bx = b.gx + 4.5 * b.cell, by = b.gy + 5.0 * b.cell + (pType === 'touch' ? b.cell * 1.5 : 0);

            const captures = [], releases = [];
            const origSet = cv.setPointerCapture.bind(cv);
            const origRel = cv.releasePointerCapture.bind(cv);
            cv.setPointerCapture = id => { captures.push(id); try { origSet(id); } catch (_) {} };
            cv.releasePointerCapture = id => { releases.push(id); try { origRel(id); } catch (_) {} };

            const origGet = navigator.getGamepads;
            const fake = { id: 'W4-S2-04 pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
            navigator.getGamepads = () => [fake, null, null, null];
            PAD.connected = true; PAD.dir = ''; PAD.next = 0; PAD.prev = []; PAD.needNeutral = false;

            try {
              const events = [];
              // Begin moved drag of slot 1 (elbow l4a).
              cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 61, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + sx, clientY: rect.top + sy, bubbles: true }));
              cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 61, pointerType: pType, isPrimary: true, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
              // Let visual dragBody settle slightly so pose transfer is measurable.
              if (UI.drag) UI.drag.t1 = performance.now() - 200;
              const preBody = UI.drag ? dragBody(UI.drag, performance.now()) : null;
              const mid = {
                moved: !!UI.drag?.moved, slot: UI.drag?.slot, id: S.tray[1]?.id, sel: UI.sel,
                ghost: UI.ghost ? { ...UI.ghost } : null, score: S.score, placed: S.placed, undoLeft: S.undoLeft,
              };
              events.push({ step: 'midDrag', ...mid });

              window.__game.act('clearCues');
              // Press B rising edge via pollPad and hold across a second poll frame (must act ONCE).
              fake.buttons[1].pressed = true;
              pollPad(9000);
              pollPad(9020);
              const retFx = FX.find(f => f.type === 'return' && f.slot === 1);
              const afterB1 = {
                drag: UI.drag, ghost: UI.ghost, sel: UI.sel,
                score: S.score, placed: S.placed, undoLeft: S.undoLeft,
                tray: S.tray.map(x => x && x.id),
                cells: S.board.flatMap((v, i) => (v ? [i] : [])),
                cues: window.__game.act('cues').slice(),
                retFx: retFx ? { slot: retFx.slot, x: retFx.x, y: retFx.y, s: retFx.s, dur: retFx.dur } : null,
                poseErr: (preBody && retFx) ? Math.hypot(retFx.x - preBody.x, retFx.y - preBody.y) : null,
                releasesAfterB1: releases.slice(),
                savedPlaced: SAVE.resume ? SAVE.resume.placed : null,
              };
              events.push({ step: 'afterB1', ...afterB1 });

              // Late pointerup from original pointer 61 must be completely inert.
              cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 61, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
              const afterLateUp = {
                drag: UI.drag, ghost: UI.ghost, score: S.score, placed: S.placed, undoLeft: S.undoLeft,
                tray: S.tray.map(x => x && x.id),
                cells: S.board.flatMap((v, i) => (v ? [i] : [])),
                cues: window.__game.act('cues').slice(),
              };
              events.push({ step: 'afterLateUp', ...afterLateUp });

              // Release B, then press B a second time.
              fake.buttons[1].pressed = false;
              pollPad(9040);
              window.__game.act('clearCues');
              fake.buttons[1].pressed = true;
              pollPad(9060);
              fake.buttons[1].pressed = false;
              pollPad(9080);
              const afterB2 = {
                score: S.score, placed: S.placed, undoLeft: S.undoLeft,
                tray: S.tray.map(x => x && x.id),
                cells: S.board.flatMap((v, i) => (v ? [i] : [])),
                cues: window.__game.act('cues').slice(),
              };
              events.push({ step: 'afterB2', ...afterB2 });

              return { credits, motion, pType, captures, preBody, mid, afterB1, afterLateUp, afterB2, events };
            } finally {
              cv.setPointerCapture = origSet;
              cv.releasePointerCapture = origRel;
              navigator.getGamepads = origGet;
              PAD.connected = false; PAD.dir = ''; PAD.prev = [];
            }
          }, { credits, motion });

          trace.matrix.push(res);
          const tag = `credits=${credits}/${motion}/${res.pType}`;
          t.equal(res.captures, [61], `${tag}: pointer 61 captured`);
          t.equal([res.mid.moved, res.mid.slot, res.mid.id, res.mid.sel], [true, 1, 'l4a', -1],
            `${tag}: elbow l4a held in moved drag with UI.sel === -1`);
          t.equal([res.afterB1.drag, res.afterB1.ghost, res.afterB1.sel, res.afterB1.score, res.afterB1.placed, res.afterB1.undoLeft],
            [null, null, -1, 4, 1, credits], `${tag}: first B cancels drag only, preserving opening four and credits`);
          t.equal(res.afterB1.cells, [20, 21, 22, 23], `${tag}: opening four cells 20..23 intact after B1`);
          t.equal(res.afterB1.tray, [null, 'l4a', 'i3v'], `${tag}: tray intact after B1`);
          t.equal(res.afterB1.releasesAfterB1.includes(61), true, `${tag}: first B releases pointer capture 61`);
          t.equal(res.afterB1.cues.includes('invalid'), false, `${tag}: first B emits zero invalid cue even with ${credits} credits`);
          if (motion === 'full') {
            t.expect(res.afterB1.retFx && res.afterB1.retFx.dur === 220 && res.afterB1.poseErr < 2.5,
              `${tag}: full motion transfers live dragBody pose into 220 ms return FX (err=${res.afterB1.poseErr})`);
          } else {
            t.equal(res.afterB1.retFx, null, `${tag}: reduced motion creates zero return flight`);
          }
          t.equal([res.afterLateUp.score, res.afterLateUp.placed, res.afterLateUp.undoLeft, res.afterLateUp.cells],
            [4, 1, credits, [20, 21, 22, 23]], `${tag}: late pointerup after B1 is completely inert`);
          t.equal(res.afterLateUp.cues.includes('place') || res.afterLateUp.cues.includes('invalid'), false,
            `${tag}: late pointerup fires no place or invalid cue`);

          if (credits > 0) {
            t.equal([res.afterB2.score, res.afterB2.placed, res.afterB2.undoLeft, res.afterB2.cells],
              [0, 0, credits - 1, []], `${tag}: second B undoes opening four when eligible`);
            t.equal(res.afterB2.tray, ['i4h', 'l4a', 'i3v'], `${tag}: second B restores i4h to slot 0`);
            t.equal(res.afterB2.cues.includes('undo'), true, `${tag}: second B emits undo cue`);
          } else {
            t.equal([res.afterB2.score, res.afterB2.placed, res.afterB2.undoLeft, res.afterB2.cells],
              [4, 1, 0, [20, 21, 22, 23]], `${tag}: second B with 0 credits leaves opening four intact`);
            t.equal(res.afterB2.cues.includes('invalid'), true, `${tag}: second B with 0 credits emits invalid cue`);
          }
        }
      }

      // 2. Shared cancelCurrentAim() parity across Escape, Android Back, and board B (including visual pose transfer
      //    and zero stray 'Go back again' toast on Android Back while canceling drag/aim!).
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'setting', 'undo', 3);
      for (const via of ['Escape', 'androidBack', 'padB']) {
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('act', 'place', 0, 2, 2);
        await t.game('act', 'hideToast');
        if (via === 'androidBack') await t.game('backGuard', { android: true, arm: true });

        const info = await p.evaluate(via => {
          const b = LAY.board, sl = LAY.slots[1], rect = cv.getBoundingClientRect();
          const pType = innerWidth <= 640 ? 'touch' : 'mouse';
          const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
          const bx = b.gx + 4.5 * b.cell, by = b.gy + 5.0 * b.cell + (pType === 'touch' ? b.cell * 1.5 : 0);
          const releases = [];
          const origRel = cv.releasePointerCapture.bind(cv);
          cv.releasePointerCapture = id => { releases.push(id); try { origRel(id); } catch (_) {} };
          try {
            cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 72, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + sx, clientY: rect.top + sy, bubbles: true }));
            cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 72, pointerType: pType, isPrimary: true, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
            if (UI.drag) UI.drag.t1 = performance.now() - 200;
            const preBody = UI.drag ? dragBody(UI.drag, performance.now()) : null;
            const caughtBefore = BG.caught;
            const hasSharedFn = typeof cancelCurrentAim === 'function';
            if (via === 'Escape') {
              window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: false, bubbles: true, cancelable: true }));
            } else if (via === 'padB') {
              padButton('B');
            }
            return { hasSharedFn, preBody, caughtBefore, releases, pType, bx, by };
          } finally {
            cv.releasePointerCapture = origRel;
          }
        }, via);

        if (via === 'androidBack') {
          await p.evaluate(() => {
            window.__w4s204Rel = [];
            window.__w4s204OrigRel = cv.releasePointerCapture.bind(cv);
            cv.releasePointerCapture = id => { window.__w4s204Rel.push(id); try { window.__w4s204OrigRel(id); } catch (_) {} };
            history.back();
          });
          await p.waitForFunction(n => BG.caught > n && !UI.drag, info.caughtBefore, { timeout: 3000 });
          await p.evaluate(() => {
            if (window.__w4s204OrigRel) { cv.releasePointerCapture = window.__w4s204OrigRel; delete window.__w4s204OrigRel; }
          });
        }

        const post = await p.evaluate(({ via, preBody, pType, bx, by }) => {
          const rect = cv.getBoundingClientRect();
          const retFx = FX.find(f => f.type === 'return' && f.slot === 1);
          const poseErr = (preBody && retFx) ? Math.hypot(retFx.x - preBody.x, retFx.y - preBody.y) : null;
          const toastOn = $('toast').classList.contains('on');
          const toastTxt = $('toast').textContent;
          // Send late release
          cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 72, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
          return {
            drag: UI.drag, ghost: UI.ghost, sel: UI.sel, scene: S.scene,
            placed: S.placed, score: S.score, undoLeft: S.undoLeft,
            hasRetFx: !!retFx, poseErr,
            toastOn, toastTxt,
            relAndroid: via === 'androidBack' ? (window.__w4s204Rel || []) : null,
          };
        }, { via, preBody: info.preBody, pType: info.pType, bx: info.bx, by: info.by });

        if (via === 'padB') await saveFrame(t, 'w4-s2-04-after-pad-b-cancel');
        trace.sharedCancel[via] = { hasSharedFn: info.hasSharedFn, releases: info.releases, post };
        t.equal(info.hasSharedFn, true, `${via}: shared cancelCurrentAim() helper exists`);
        t.equal([post.drag, post.ghost, post.sel, post.scene, post.placed, post.score, post.undoLeft],
          [null, null, -1, 'game', 1, 4, 3], `${via}: cancels drag cleanly without pausing or debiting Undo`);
        t.expect(post.hasRetFx && post.poseErr < 2.5, `${via}: transfers visual dragBody pose into return FX (err=${post.poseErr})`);
        if (via === 'androidBack') {
          t.equal(post.relAndroid.includes(72), true, 'androidBack: releases pointer capture 72');
          t.equal(post.toastOn, false, `androidBack: canceling active drag does not pop stray exit toast ("${post.toastTxt}")`);
        } else {
          t.equal(info.releases.includes(72), true, `${via}: releases pointer capture 72`);
        }
        await t.game('backGuard', { android: false });
      }

      // 3. Deliberate U during an active moved drag STILL cancels drag and reverses the prior turn!
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.game('act', 'place', 0, 2, 2);
      const delibU = await p.evaluate(() => {
        const b = LAY.board, sl = LAY.slots[1], rect = cv.getBoundingClientRect();
        const pType = innerWidth <= 640 ? 'touch' : 'mouse';
        const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
        const bx = b.gx + 4.5 * b.cell, by = b.gy + 5.0 * b.cell;
        cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 83, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + sx, clientY: rect.top + sy, bubbles: true }));
        cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 83, pointerType: pType, isPrimary: true, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', repeat: false, bubbles: true, cancelable: true }));
        cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 83, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
        return { drag: UI.drag, ghost: UI.ghost, score: S.score, placed: S.placed, undoLeft: S.undoLeft, tray: S.tray.map(x => x && x.id) };
      });
      trace.deliberateU = delibU;
      t.equal(delibU, { drag: null, ghost: null, score: 0, placed: 0, undoLeft: 2, tray: ['i4h', 'l4a', 'i3v'] },
        'deliberate U during moved drag cancels drag and reverses opening four');

      await saveTrace(`w4-s2-04-pad-cancel-${t.viewport}.json`, trace);
    },
  },
];
