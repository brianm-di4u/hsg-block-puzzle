// WF-7 W3-B01 — W4-P-N01:
// Keep a digital aim (selected slot, cursor, ghost, clearLock detent) through a rejected Hint;
// give an active captured pointer exclusive ownership over carried pieces (blocking H/Y/digital hijack
// and non-owning pointer moves while keeping explicit cancel); never select a different piece on
// incomplete confirmPlace() recovery.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const OUT_DIR = process.env.W3_B01_OUT_DIR || '';

function decision480() {
  const b = EMPTY();
  for (let c = 0; c < 8; c++) b[c] = 1;
  return {
    board: b,
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    score: 480,
    era: 2,
    heat: 3,
    groups: 12,
    placed: 40,
    round: 7,
    refilledRound: 7,
    hintRound: 7,
    hintsUsed: 1,
    undoLeft: 1,
  };
}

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
    name: 'W4-P-N01 (tb4p_hint_reject): spent Hint preserves slot 3 at (4,3), cursor, ghost, and detent across keyboard & pad, full/reduced, sound on/off, matching no-H play; incomplete confirmPlace never switches piece',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, matrix: [], detent: null, incomplete: null, adviseUndo: null };
      await t.game('act', 'setting', 'tipsSeen', true);

      // 1. Exact tb4p_hint_reject matrix: keyboard (3, H, Enter) and gamepad (LB, Y, A) across full/reduced & sound on/off,
      //    comparing final serialized board, score, and selected ID against identical play without H/Y.
      for (const route of ['kbd', 'pad']) {
        for (const motion of ['full', 'reduced']) {
          for (const soundOn of [true, false]) {
            const runPass = async (withHint) => {
              await t.game('act', 'setting', 'motion', motion);
              await t.game('act', 'setting', 'sound', soundOn);
              await t.game('newGame', { mode: 'classic', seed: 321 });
              await t.game('setState', decision480());
              await t.game('act', 'clearCues');
              await t.waitFrames(1);

              return p.evaluate(({ route, withHint }) => {
                UI.cur = null; UI.sel = -1; UI.ghost = null; UI.ghostCleared = false;
                $('cv').focus({ preventScroll: true });
                const edges = [];

                const sendKey = (key) => {
                  const target = document.activeElement || window;
                  const ev = new KeyboardEvent('keydown', { key, repeat: false, bubbles: true, cancelable: true });
                  target.dispatchEvent(ev);
                  target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
                  edges.push({ kind: 'key', key, sel: UI.sel, id: UI.sel >= 0 ? S.tray[UI.sel]?.id : null, cur: UI.cur ? { ...UI.cur } : null, ghost: UI.ghost ? { ...UI.ghost } : null, hintsUsed: S.hintsUsed, score: S.score, placed: S.placed });
                };

                const origGet = navigator.getGamepads;
                const fake = { id: 'W3-B01 pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
                let tick = 5000;
                const pressPad = (btnIdx, label) => {
                  fake.buttons[btnIdx].pressed = true;
                  pollPad(tick += 20);
                  fake.buttons[btnIdx].pressed = false;
                  pollPad(tick += 20);
                  edges.push({ kind: 'pad', key: label, sel: UI.sel, id: UI.sel >= 0 ? S.tray[UI.sel]?.id : null, cur: UI.cur ? { ...UI.cur } : null, ghost: UI.ghost ? { ...UI.ghost } : null, hintsUsed: S.hintsUsed, score: S.score, placed: S.placed });
                };

                if (route === 'pad') {
                  navigator.getGamepads = () => [fake, null, null, null];
                  PAD.connected = true; PAD.dir = ''; PAD.next = 0; PAD.prev = []; PAD.needNeutral = false;
                }
                try {
                  if (route === 'kbd') {
                    sendKey('3');
                    if (withHint) sendKey('h');
                    sendKey('Enter');
                  } else {
                    pressPad(4, 'LB'); // wraps from -1 to last occupied slot 2 (i2h)
                    if (withHint) pressPad(3, 'Y');
                    pressPad(0, 'A');
                  }
                  return {
                    edges,
                    board: S.board.slice(),
                    score: S.score,
                    placed: S.placed,
                    hintsUsed: S.hintsUsed,
                    tray: S.tray.map(x => x && x.id),
                    cues: window.__game.act('cues').slice(),
                    liveQueue: liveQueue.slice(),
                    committed: committedTurns.map(x => x.text),
                  };
                } finally {
                  if (route === 'pad') {
                    navigator.getGamepads = origGet;
                    PAD.connected = false; PAD.dir = ''; PAD.prev = [];
                  }
                }
              }, { route, withHint });
            };

            const baseline = await runPass(false);
            const withH = await runPass(true);
            const tag = `${route}/${motion}/sound=${soundOn}`;
            trace.matrix.push({ tag, baseline: { score: baseline.score, placed: baseline.placed, tray: baseline.tray }, withH });

            // After selecting slot 3 (index 2 = i2h), both baseline and withH aim (4,3).
            t.equal(withH.edges[0].sel, 2, `${tag}: selects slot index 2 (slot 3)`);
            t.equal(withH.edges[0].id, 'i2h', `${tag}: selected piece is i2h`);
            t.equal(withH.edges[0].ghost, { slot: 2, r: 4, c: 3, valid: true }, `${tag}: aimed at (4,3)`);

            // After rejected H / Y: slot 2, cursor (4,3), ghost (4,3), hintsUsed=1, score=480, placed=40 unchanged.
            t.equal(withH.edges[1].sel, 2, `${tag} after H/Y: slot 2 preserved`);
            t.equal(withH.edges[1].cur, { r: 4, c: 3 }, `${tag} after H/Y: cursor (4,3) preserved`);
            t.equal(withH.edges[1].ghost, { slot: 2, r: 4, c: 3, valid: true }, `${tag} after H/Y: ghost (4,3) preserved`);
            t.equal([withH.edges[1].hintsUsed, withH.edges[1].score, withH.edges[1].placed], [1, 480, 40],
              `${tag} after H/Y: hintsUsed and turn unchanged`);

            // First confirm places i2h on indices 39 and 40 for 482 once, matching no-H play exactly.
            t.equal([withH.score, withH.placed, withH.hintsUsed], [482, 41, 1], `${tag}: first confirm scores 482 once`);
            t.equal(withH.tray, ['o1', 'o4', null], `${tag}: only slot 3 (i2h) consumed; o1 untouched`);
            t.equal([withH.board[39] > 0, withH.board[40] > 0], [true, true], `${tag}: i2h landed on indices 39 & 40`);
            t.equal(withH.board, baseline.board, `${tag}: serialized board matches play without H`);
            t.equal(withH.score, baseline.score, `${tag}: score matches play without H`);
            t.equal(withH.cues.includes('invalid'), true, `${tag}: spent Hint plays invalid rejection cue`);
          }
        }
      }

      // 2. Detent preservation: aiming o1 at (0,8) (clears row 0 -> UI.ghostCleared === true), pressing spent H
      //    preserves UI.ghostCleared === true without firing a duplicate clearLock.
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.game('setState', decision480());
      const detentRes = await p.evaluate(() => {
        selectSlot(0);
        UI.cur = { r: 0, c: 7 };
        moveCursor(0, 1); // enters clearing cell (0,8) -> sets UI.ghostCleared = true
        const before = { sel: UI.sel, cur: { ...UI.cur }, ghost: { ...UI.ghost }, cleared: UI.ghostCleared };
        window.__game.act('clearCues');
        const h = useHint();
        const after = { ok: h.ok, sel: UI.sel, cur: { ...UI.cur }, ghost: { ...UI.ghost }, cleared: UI.ghostCleared, cues: window.__game.act('cues').slice() };
        return { before, after };
      });
      trace.detent = detentRes;
      t.equal(detentRes.before.cleared, true, 'detent armed on clearing spot (0,8)');
      t.equal([detentRes.after.ok, detentRes.after.sel, detentRes.after.cleared], [false, 0, true],
        'rejected Hint preserves slot 0 and UI.ghostCleared detent');
      t.equal(detentRes.after.ghost, detentRes.before.ghost, 'rejected Hint preserves clearing ghost');
      t.equal(detentRes.after.cues.includes('clearLock'), false, 'rejected Hint emits no spurious clearLock');

      // 3. Incomplete selection recovery: if UI.sel === 2 (i2h) with UI.ghost === null (e.g., mouse click-select),
      //    confirmPlace() restores slot 2 (i2h), NEVER switching to slot 0 (o1)!
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.game('setState', decision480());
      const incRes = await p.evaluate(() => {
        selectSlot(2, false); // UI.sel = 2 (i2h), UI.ghost = null, UI.cur = null
        const pre = { sel: UI.sel, ghost: UI.ghost, cur: UI.cur };
        const r1 = confirmPlace(); // recovers ghost for slot 2, must NOT select slot 0 (o1)
        const mid = { ok: r1.ok, sel: UI.sel, id: S.tray[UI.sel]?.id, ghost: UI.ghost ? { ...UI.ghost } : null };
        const r2 = confirmPlace(); // places slot 2 (i2h) at (4,3)
        const post = { ok: r2.ok, score: S.score, tray: S.tray.map(x => x && x.id), c39: S.board[39] > 0, c40: S.board[40] > 0 };
        return { pre, mid, post };
      });
      trace.incomplete = incRes;
      t.equal(incRes.mid, { ok: false, sel: 2, id: 'i2h', ghost: { slot: 2, r: 4, c: 3, valid: true } },
        'incomplete confirmPlace() recovers slot 2 (i2h) at (4,3) instead of switching to slot 0 (o1)');
      t.equal(incRes.post, { ok: true, score: 482, tray: ['o1', 'o4', null], c39: true, c40: true },
        'subsequent confirmPlace() places i2h at 39..40 for 482');

      // 4. Existing Undo advice on doomed tray (one-Hint rule intact): advises Undo without clearing active aim or spending Hint.
      await t.game('newGame', { mode: 'classic', seed: 321 });
      const doomedBoard = EMPTY();
      for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) doomedBoard[i] = 1;
      doomedBoard[0] = 0; // L-cavity {(0,0),(0,1),(1,0)}: i2h and i2v each fit alone, neither clears, cannot both fit
      await t.game('setState', {
        board: doomedBoard,
        tray: [{ id: 'i2h' }, { id: 'i2v' }, null],
        score: 480, round: 7, hintRound: 6, hintsUsed: 0, undoLeft: 1,
      });
      const adviseRes = await p.evaluate(() => {
        S.undoStack.push(snapshot());
        selectSlot(1); // i2h aimed in the 2x2 pocket
        const pre = { sel: UI.sel, ghost: { ...UI.ghost }, cur: { ...UI.cur } };
        const r = useHint();
        return { pre, r, post: { sel: UI.sel, ghost: UI.ghost ? { ...UI.ghost } : null, cur: UI.cur ? { ...UI.cur } : null, hintsUsed: S.hintsUsed, hintRound: S.hintRound } };
      });
      trace.adviseUndo = adviseRes;
      t.equal([adviseRes.r.ok, adviseRes.r.adviseUndo], [false, true], 'doomed tray with Undo still advises Undo');
      t.equal([adviseRes.post.sel, adviseRes.post.hintsUsed, adviseRes.post.hintRound], [1, 0, 6],
        'Undo-advice rejection preserves selected slot 1 and does not charge Hint');
      t.equal(adviseRes.post.ghost, adviseRes.pre.ghost, 'Undo-advice rejection preserves ghost');

      await saveTrace(`w4-p-n01-reject-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W4-P-N01 (tb4p_hint_pointer): owning pointer keeps exclusive carry ownership across H, pad Y, digital aim keys, and foreign pointer moves (both spent and unspent Hint); cancel + late release leave tray, Hint budget, and score unchanged',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, cases: [] };
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');

      for (const spent of [true, false]) {
        await t.game('newGame', { mode: 'classic', seed: 321 });
        const st = decision480();
        if (!spent) { st.hintRound = 6; st.hintsUsed = 0; }
        await t.game('setState', st);
        await t.waitFrames(1);

        const res = await p.evaluate(spent => {
          const b = LAY.board, sl = LAY.slots[2], rect = cv.getBoundingClientRect();
          const pType = innerWidth <= 640 ? 'touch' : 'mouse';
          const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
          const bx = b.gx + 4 * b.cell, by = b.gy + 4.5 * b.cell + (pType === 'touch' ? b.cell * 1.25 : 0);

          const captures = [], releases = [];
          const origSet = cv.setPointerCapture.bind(cv);
          const origRel = cv.releasePointerCapture.bind(cv);
          cv.setPointerCapture = id => { captures.push(id); try { origSet(id); } catch (_) {} };
          cv.releasePointerCapture = id => { releases.push(id); try { origRel(id); } catch (_) {} };

          try {
            // Start captured pointer drag carrying slot 2 (i2h) onto the board.
            cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 55, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + sx, clientY: rect.top + sy, bubbles: true }));
            cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 55, pointerType: pType, isPrimary: true, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
            const afterStart = {
              dragId: UI.drag?.id, dragSlot: UI.drag?.slot, moved: !!UI.drag?.moved,
              ghost: UI.ghost ? { ...UI.ghost } : null, kbd: UI.kbd,
              hintsUsed: S.hintsUsed, score: S.score,
            };

            // 1. Foreign pointer (pointerId 99) tries to down/move/up -> must NOT perturb drag, hover, or ghost.
            cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 99, pointerType: 'mouse', isPrimary: false, button: 0, clientX: rect.left + LAY.slots[0].x + 10, clientY: rect.top + LAY.slots[0].y + 10, bubbles: true }));
            cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 99, pointerType: 'mouse', isPrimary: false, clientX: rect.left + LAY.slots[0].x + 12, clientY: rect.top + LAY.slots[0].y + 12, bubbles: true }));
            cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 99, pointerType: 'mouse', isPrimary: false, button: 0, clientX: rect.left + LAY.slots[0].x + 12, clientY: rect.top + LAY.slots[0].y + 12, bubbles: true }));
            const afterForeign = {
              dragId: UI.drag?.id, dragSlot: UI.drag?.slot, hoverSlot: UI.hoverSlot,
              ghost: UI.ghost ? { ...UI.ghost } : null,
            };

            // 2. Press keyboard H, gamepad Y, and digital keys (1, ArrowRight, Enter, pad A) during active drag -> pointer keeps exclusive ownership!
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h', repeat: false, bubbles: true, cancelable: true }));
            padButton('Y');
            window.dispatchEvent(new KeyboardEvent('keydown', { key: '1', repeat: false, bubbles: true, cancelable: true }));
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: false, bubbles: true, cancelable: true }));
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', repeat: false, bubbles: true, cancelable: true }));
            padButton('A');
            const afterHY = {
              dragId: UI.drag?.id, dragSlot: UI.drag?.slot, moved: !!UI.drag?.moved,
              ghost: UI.ghost ? { ...UI.ghost } : null, sel: UI.sel, kbd: UI.kbd,
              hint: UI.hint, hintsUsed: S.hintsUsed, hintRound: S.hintRound, score: S.score, placed: S.placed,
            };

            // 3. Owning pointer moves one cell right -> still controls carried piece!
            cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 55, pointerType: pType, isPrimary: true, clientX: rect.left + bx + b.cell, clientY: rect.top + by, bubbles: true }));
            const afterOwnerMove = { ghost: UI.ghost ? { ...UI.ghost } : null, dragId: UI.drag?.id };

            // 4. Cancel the owning pointer, then send a late release (pointerup) -> tray, Hint budget, and score unchanged!
            cv.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 55, pointerType: pType, isPrimary: true, clientX: rect.left + bx + b.cell, clientY: rect.top + by, bubbles: true }));
            const afterCancel = { drag: UI.drag, ghost: UI.ghost, score: S.score, placed: S.placed, hintsUsed: S.hintsUsed, tray: S.tray.map(x => x && x.id) };
            cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 55, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + bx + b.cell, clientY: rect.top + by, bubbles: true }));
            const afterLateUp = { drag: UI.drag, ghost: UI.ghost, score: S.score, placed: S.placed, hintsUsed: S.hintsUsed, tray: S.tray.map(x => x && x.id) };

            return { spent, captures, releases, afterStart, afterForeign, afterHY, afterOwnerMove, afterCancel, afterLateUp };
          } finally {
            cv.setPointerCapture = origSet;
            cv.releasePointerCapture = origRel;
          }
        }, spent);

        if (spent) await saveFrame(t, 'w4-p-n01-after-pointer-cancel');
        trace.cases.push(res);
        const tag = `spent=${spent}`;
        const wantHints = spent ? 1 : 0;
        t.equal(res.captures, [55], `${tag}: owning pointer 55 captured`);
        t.equal([res.afterStart.dragId, res.afterStart.dragSlot, res.afterStart.moved], [55, 2, true], `${tag}: domino drag active`);
        t.equal([res.afterForeign.dragId, res.afterForeign.dragSlot, res.afterForeign.hoverSlot], [55, 2, -1],
          `${tag}: foreign pointer 99 cannot disturb drag or hoverSlot`);
        t.equal(res.afterForeign.ghost, res.afterStart.ghost, `${tag}: foreign pointer cannot change ghost`);
        t.equal([res.afterHY.dragId, res.afterHY.dragSlot, res.afterHY.moved, res.afterHY.sel, res.afterHY.kbd, res.afterHY.hint, res.afterHY.hintsUsed, res.afterHY.score, res.afterHY.placed],
          [55, 2, true, -1, false, null, wantHints, 480, 40],
          `${tag}: H, pad Y, and digital aim keys cannot hijack active drag, flip UI.kbd, or spend Hint`);
        t.equal(res.afterHY.ghost, res.afterStart.ghost, `${tag}: H/Y preserve active drag ghost`);
        t.equal(res.afterOwnerMove.dragId, 55, `${tag}: owning pointer still moves carried piece`);
        t.expect(res.afterOwnerMove.ghost && res.afterOwnerMove.ghost.c === res.afterStart.ghost.c + 1,
          `${tag}: owning pointer moved ghost 1 col right (${res.afterStart.ghost.c} -> ${res.afterOwnerMove.ghost?.c})`);
        t.equal(res.releases.includes(55), true, `${tag}: pointercancel released capture 55`);
        t.equal(res.afterCancel, { drag: null, ghost: null, score: 480, placed: 40, hintsUsed: wantHints, tray: ['o1', 'o4', 'i2h'] },
          `${tag}: pointercancel restores clean state`);
        t.equal(res.afterLateUp, res.afterCancel, `${tag}: late pointerup after cancel is completely inert`);
      }

      await saveTrace(`w4-p-n01-pointer-${t.viewport}.json`, trace);
    },
  },
];
