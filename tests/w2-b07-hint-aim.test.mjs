// WF-7 W2-B07 — W2-P-N02 (merged W4-S2-09, W6-S4-06):
// Single active preview ownership across Hint, lesson pulses, drag/tap/keyboard aim,
// render-only desktop mouse lift (CD-WF2-03), rejected-Hint aim preservation, and reduced-motion connector expiry/exit.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B07_SHOTS_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function s212Board() {
  const b = EMPTY();
  for (let c = 0; c < 9; c++) if (c !== 3 && c !== 4) b[8 * 9 + c] = 1;
  return b;
}

async function dragToCell(t, slot, r, c, { release = false, returnHome = false } = {}) {
  const p = t.page;
  const L = await t.game('layout');
  const sl = L.slots[slot], b = L.board;
  const st = await t.state();
  const pc = (await t.game('pieces'))[st.tray[slot].id];
  const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
  const ex = b.gx + (c + pc.wd / 2) * b.cell;
  if (t.viewport === 'mobile') {
    const baseLift = Math.max(b.cell * 0.75, L.land ? 40 : 0);
    const ey = b.gy + (r + pc.h) * b.cell + baseLift;
    const cdp = await p.context().newCDPSession(p);
    const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 0 }],
    });
    await send('touchStart', sx, sy);
    for (let i = 1; i <= 8; i++) await send('touchMove', sx + (ex - sx) * i / 8, sy + (ey - sy) * i / 8);
    await t.waitFrames(2);
    if (release) {
      await send('touchEnd', ex, ey);
      await cdp.detach();
      await t.waitFrames(2);
      return null;
    }
    if (returnHome) {
      for (let i = 1; i <= 6; i++) await send('touchMove', ex + (sx - ex) * i / 6, ey + (sy - ey) * i / 6);
      await send('touchEnd', sx, sy);
      await cdp.detach();
      await t.waitFrames(2);
      return null;
    }
    return {
      async cancel() {
        for (let i = 1; i <= 6; i++) await send('touchMove', ex + (sx - ex) * i / 6, ey + (sy - ey) * i / 6);
        await send('touchEnd', sx, sy);
        await cdp.detach();
        await t.waitFrames(2);
      },
      async drop() {
        await send('touchEnd', ex, ey);
        await cdp.detach();
        await t.waitFrames(2);
      },
    };
  }
  const ey = b.gy + (r + pc.h / 2) * b.cell;
  await p.mouse.move(sx, sy);
  await p.mouse.down();
  await p.mouse.move((sx + ex) / 2, (sy + ey) / 2, { steps: 4 });
  await p.mouse.move(ex, ey, { steps: 6 });
  await t.waitFrames(2);
  if (release) {
    await p.mouse.up();
    await t.waitFrames(2);
    return null;
  }
  if (returnHome) {
    await p.mouse.move(sx, sy, { steps: 6 });
    await p.mouse.up();
    await t.waitFrames(2);
    return null;
  }
  return {
    async cancel() {
      await p.mouse.move(sx, sy, { steps: 6 });
      await p.mouse.up();
      await t.waitFrames(2);
    },
    async drop() {
      await p.mouse.up();
      await t.waitFrames(2);
    },
  };
}

// Instrument one synchronous draw() pass and observe exact preview, hint, lesson pulse & carried-piece geometry.
async function probeDraw(page) {
  return page.evaluate(() => {
    const clearCalls = [];
    const hintPieces = [];
    const ghostPieces = [];
    const carriedPieces = [];
    const lessonStrokes = [];
    let sightlineCalls = 0;

    const origClear = drawClearPreview;
    const origPiece = drawPiece;
    const origTipBoard = drawTipZonePulseBoard;
    const origSight = drawHintSightline;
    const origStroke = ctx.stroke.bind(ctx);

    let inTipBoard = false;
    let inSight = false;

    drawClearPreview = (id, r, c, now) => {
      const groups = ghostClearGroups(id, r, c).length;
      if (groups > 0) clearCalls.push({ id, r, c, groups });
      return origClear(id, r, c, now);
    };
    drawPiece = (id, x, y, s, a) => {
      if (UI.drag && UI.drag.moved && a >= 0.58 && a <= 0.99 && Math.abs(s - LAY.board.cell) < 2) {
        carriedPieces.push({ id, x, y, s, a });
      } else if (a > 0.35 && a < 0.72 && Math.abs(s - LAY.board.cell) < 1) {
        if (UI.ghost && S.tray[UI.ghost.slot]?.id === id && Math.abs(x - (LAY.board.gx + UI.ghost.c * LAY.board.cell)) < 1 && Math.abs(y - (LAY.board.gy + UI.ghost.r * LAY.board.cell)) < 1) {
          ghostPieces.push({ id, x, y, s, a });
        } else {
          hintPieces.push({ id, x, y, s, a });
        }
      }
      return origPiece(id, x, y, s, a);
    };
    drawTipZonePulseBoard = (now) => {
      inTipBoard = true;
      try { return origTipBoard(now); } finally { inTipBoard = false; }
    };
    drawHintSightline = (now) => {
      inSight = true;
      try { return origSight(now); } finally { inSight = false; }
    };
    ctx.stroke = function (...args) {
      if (inTipBoard) lessonStrokes.push(ctx.strokeStyle);
      if (inSight) sightlineCalls++;
      return origStroke(...args);
    };

    try {
      const now = performance.now();
      draw(now);
      const body = UI.drag && UI.drag.moved ? dragBody(UI.drag, now + 1000) : null;
      return {
        clearCalls,
        hintPieces,
        ghostPieces,
        carriedPieces,
        lessonStrokes: lessonStrokes.length,
        sightlineCalls,
        markedCells: tipMarkedCells(now),
        ghost: UI.ghost ? { ...UI.ghost } : null,
        hint: UI.hint ? { slot: UI.hint.slot, id: UI.hint.id, r: UI.hint.r, c: UI.hint.c, connectorDone: !!UI.hint.connectorDone } : null,
        hintsUsed: S.hintsUsed || 0,
        hintAvail: hintAvail(),
        body,
        cell: LAY.board.cell,
        gy: LAY.board.gy,
      };
    } finally {
      drawClearPreview = origClear;
      drawPiece = origPiece;
      drawTipZonePulseBoard = origTipBoard;
      drawHintSightline = origSight;
      ctx.stroke = origStroke;
    }
  });
}

export const tests = [
  {
    name: 'W2-P-N02 (tb_w2_hint_own_aim & tb-w4s2-hint-reentry): active drag/blocked/keyboard aim owns sole preview, render-only desktop mouse lift, cancel restores Hint without extra cost, Trail has no solver',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);

      for (const [motion, soundOn] of [['full', true], ['reduced', false]]) {
        await t.game('act', 'setting', 'motion', motion);
        await t.game('act', 'setting', 'sound', soundOn);
        await t.game('newGame', { mode: 'classic' });
        await t.game('setState', { board: s212Board(), tray: [{ id: 't4a' }, { id: 'i2h' }, { id: 'o1' }], score: 120, heat: 2, groups: 2, placed: 7 });
        await t.game('act', 'clearCues');
        await t.waitFrames(2);

        // 1. Request Hint -> marks row 8 & domino at (8,3).
        const hr = await t.game('act', 'hint');
        t.equal([hr.ok, hr.slot, hr.r, hr.c], [true, 1, 8, 3], `${motion}/${soundOn}: Hint proposes domino at (8,3)`);
        await t.waitFrames(1);
        const onHint = await probeDraw(p);
        t.equal(onHint.clearCalls.length, 1, `${motion}: Hint initially marks 1 clear preview`);
        t.equal([onHint.clearCalls[0].id, onHint.clearCalls[0].r, onHint.clearCalls[0].c, onHint.clearCalls[0].groups], ['i2h', 8, 3, 1], `${motion}: Hint marks row 8`);
        t.equal(onHint.hintPieces.length, 1, `${motion}: Hint projects advised domino`);
        if (motion === 'full') await saveShot(t, 'n02-1-hint-active');

        // 2. Drag slot 2 (o1) to dry cell (2,2) -> ONLY single projects, zero row-8 clear, zero hint domino, zero clearLock.
        await t.game('act', 'clearCues');
        const dragDry = await dragToCell(t, 2, 2, 2);
        const onDry = await probeDraw(p);
        t.equal(onDry.ghost, { slot: 2, r: 2, c: 2, valid: true }, `${motion}: dry drag aims o1 at (2,2)`);
        t.equal(onDry.clearCalls.length, 0, `${motion}: dry drag suppresses hinted row-8 clear preview`);
        t.equal(onDry.hintPieces.length, 0, `${motion}: dry drag suppresses advised domino`);
        t.equal(onDry.sightlineCalls, 0, `${motion}: dry drag suppresses hint connector`);
        t.equal(onDry.ghostPieces.length, 1, `${motion}: dry drag paints own valid landing`);
        const dryCues = await t.game('act', 'cues');
        t.expect(!dryCues.includes('clearLock'), `${motion}: dry drag fires no clearLock`);

        // Desktop render-only mouse hover elevation (CD-WF2-03 / W6-S4-06): dragBody stays exact, drawn sprite lifts -0.12*cell in full and 0 in reduced.
        if (t.viewport === 'desktop' && onDry.carriedPieces.length && onDry.body) {
          const targetY = onDry.gy + 2 * onDry.cell;
          t.expect(Math.abs(onDry.body.y - targetY) < 0.5, `${motion}: dragBody logical y stays exact (CD-WF2-03): ${onDry.body.y} vs ${targetY}`);
          const liftDelta = onDry.body.y - onDry.carriedPieces[0].y;
          if (motion === 'full') {
            t.expect(Math.abs(liftDelta - 0.12 * onDry.cell) < 1.5, `full desktop mouse drag lifts rendered piece by ~0.12*cell (${liftDelta.toFixed(2)} vs ${(0.12 * onDry.cell).toFixed(2)})`);
          } else {
            t.expect(Math.abs(liftDelta) < 0.5, `reduced desktop mouse drag keeps 0 render lift (${liftDelta.toFixed(2)})`);
          }
        }
        if (motion === 'full') await saveShot(t, 'n02-2-dry-drag');

        // Retrying spent Hint during active drag must leave active drag/aim intact!
        const spentTry = await t.game('act', 'hint');
        t.equal(spentTry.ok, false, `${motion}: spent Hint is rejected`);
        const stillDry = await p.evaluate(() => ({ dragging: !!(UI.drag && UI.drag.moved), ghost: UI.ghost ? { ...UI.ghost } : null }));
        t.equal(stillDry, { dragging: true, ghost: { slot: 2, r: 2, c: 2, valid: true } }, `${motion}: rejected Hint preserves active drag and preview`);

        // 3. Cancel dry drag -> board unchanged, spent Hint preserved, advice restored without a 2nd charge.
        await dragDry.cancel();
        const afterCancel = await probeDraw(p);
        t.equal(afterCancel.ghost, null, `${motion}: cancel clears ghost`);
        t.equal(afterCancel.hint?.slot, 1, `${motion}: cancel restores Hint`);
        t.equal(afterCancel.clearCalls.length, 1, `${motion}: cancel restores row-8 clear preview`);
        t.equal(afterCancel.hintPieces.length, 1, `${motion}: cancel restores advised domino`);
        t.equal([afterCancel.hintsUsed, afterCancel.hintAvail], [1, false], `${motion}: cancel neither charges twice nor refunds Hint`);
        if (motion === 'full') await saveShot(t, 'n02-3-after-cancel');

        // 4. Blocked alternative drag -> shows rejection only, zero row-8 clear.
        const dragBlocked = await dragToCell(t, 2, 8, 0);
        const onBlocked = await probeDraw(p);
        t.equal(onBlocked.ghost?.valid, false, `${motion}: blocked cell shows rejection`);
        t.equal(onBlocked.clearCalls.length, 0, `${motion}: blocked alternative suppresses hinted row-8 clear`);
        t.equal(onBlocked.hintPieces.length, 0, `${motion}: blocked alternative suppresses advised domino`);
        await dragBlocked.cancel();

        // 5. Keyboard aim of slot 2 to (2,2) -> only single projects; Escape restores Hint at original cost.
        await p.evaluate(() => $('cv').focus());
        await p.keyboard.press('3');
        const g0 = (await t.state()).ghost;
        for (let i = 0; i < Math.abs(g0.r - 2); i++) await p.keyboard.press(g0.r > 2 ? 'ArrowUp' : 'ArrowDown');
        for (let i = 0; i < Math.abs(g0.c - 2); i++) await p.keyboard.press(g0.c > 2 ? 'ArrowLeft' : 'ArrowRight');
        const onKbd = await probeDraw(p);
        t.equal(onKbd.ghost, { slot: 2, r: 2, c: 2, valid: true }, `${motion}: keyboard aims o1 at (2,2)`);
        t.equal(onKbd.clearCalls.length, 0, `${motion}: keyboard dry aim suppresses hinted row-8 clear`);
        t.equal(onKbd.hintPieces.length, 0, `${motion}: keyboard dry aim suppresses advised domino`);
        await p.keyboard.press('Escape');
        await t.waitFrames(1);
        const afterEsc = await probeDraw(p);
        t.equal([afterEsc.hint?.slot, afterEsc.hintsUsed, afterEsc.clearCalls.length], [1, 1, 1], `${motion}: Escape restores Hint without second charge`);

        // 6. Follow the suggested domino to (8,3) and release -> clears exactly 1 group and retires Hint.
        await dragToCell(t, 1, 8, 3, { release: true });
        const afterFollow = await t.state();
        t.equal(afterFollow.groups, 3, `${motion}: following domino clears exactly 1 group`);
        t.equal((await t.game('act', 'hintState')).hint, null, `${motion}: committing retires Hint`);

        // 7. Separate run: dry release of o1 at (2,2) leaves bottom row intact and retires Hint.
        await t.game('newGame', { mode: 'classic' });
        await t.game('setState', { board: s212Board(), tray: [{ id: 't4a' }, { id: 'i2h' }, { id: 'o1' }], score: 120, heat: 2, groups: 2, placed: 7 });
        await t.game('act', 'hint');
        await dragToCell(t, 2, 2, 2, { release: true });
        const afterDryCommit = await t.state();
        t.equal(afterDryCommit.groups, 2, `${motion}: dry placement leaves bottom row uncleared`);
        t.equal(afterDryCommit.board[2 * 9 + 2] > 0 && afterDryCommit.board[8 * 9 + 0] > 0, true, `${motion}: dry o1 landed and row 8 remains`);
        t.equal((await t.game('act', 'hintState')).hint, null, `${motion}: dry placement retires Hint`);
      }

      // Solver Hint remains absent in Spring Trail (CD-WF0-07 / CD-WF6-03).
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      t.equal(await p.isVisible('#b-hint'), false, 'Spring Trail keeps solver #b-hint hidden');
      t.equal((await t.game('act', 'hint')).ok, false, 'Spring Trail rejects solver Hint');
    },
  },
  {
    name: 'W2-P-N02 (vfx-single-forecast & tb_w2_hint_idle_exit): opening lesson pulses yield during drag/tap/keyboard aim & Hint; reduced connector expires cleanly once with zero idle spin and clears on exit',
    async run(t) {
      const p = t.page;
      // 1. Opening lesson enabled (tipsSeen=false, UI.tip.cur='goal').
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'tipsSeen', false);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: s212Board(), tray: [{ id: 't4a' }, { id: 'i2h' }, { id: 'o1' }], score: 0, heat: 0, groups: 0, placed: 0 });
      await p.evaluate(() => { tipStart(false); });
      await t.waitFrames(2);

      // Before Hint or aim, opening goal lesson marks center pool.
      const beforeHint = await probeDraw(p);
      t.expect(beforeHint.lessonStrokes > 0, 'opening lesson initially draws center-pool pulse');

      // Activate Hint -> lesson pulse yields to Hint.
      const hr = await t.game('act', 'hint');
      t.equal(hr.ok, true, 'Hint activates with opening lesson active');
      const duringHint = await probeDraw(p);
      t.equal(duringHint.lessonStrokes, 0, 'opening lesson center-pool pulse yields while Hint is active');
      t.equal(duringHint.clearCalls.length, 1, 'Hint owns preview while active');

      // Aim single at (2,2) by drag -> 0 lesson pulse, 0 hinted clear, 0 clearLock.
      await t.game('act', 'clearCues');
      const d1 = await dragToCell(t, 2, 2, 2);
      const onDrag = await probeDraw(p);
      t.equal([onDrag.lessonStrokes, onDrag.clearCalls.length, onDrag.hintPieces.length], [0, 0, 0], 'drag aim suppresses lesson pulse and Hint');
      t.expect(!(await t.game('act', 'cues')).includes('clearLock'), 'drag dry aim fires no clearLock');
      await d1.cancel();

      // Aim single at (2,2) by keyboard -> 0 lesson pulse, 0 hinted clear, 0 clearLock.
      await t.game('act', 'clearCues');
      await p.evaluate(() => $('cv').focus());
      await p.keyboard.press('3');
      const g0 = (await t.state()).ghost;
      for (let i = 0; i < Math.abs(g0.r - 2); i++) await p.keyboard.press(g0.r > 2 ? 'ArrowUp' : 'ArrowDown');
      for (let i = 0; i < Math.abs(g0.c - 2); i++) await p.keyboard.press(g0.c > 2 ? 'ArrowLeft' : 'ArrowRight');
      const onKbd = await probeDraw(p);
      t.equal([onKbd.lessonStrokes, onKbd.clearCalls.length, onKbd.hintPieces.length], [0, 0, 0], 'keyboard aim suppresses lesson pulse and Hint');
      t.equal(onKbd.markedCells.length, 0, 'tipMarkedCells returns empty during keyboard aim');
      t.expect(!(await t.game('act', 'cues')).includes('clearLock'), 'keyboard dry aim fires no clearLock');
      await p.keyboard.press('Escape');

      // Aim single at (2,2) by tap preview (mobile tapPlace) -> 0 lesson pulse, 0 hinted clear.
      if (t.viewport === 'mobile') {
        await t.game('act', 'setting', 'tapPlace', true);
        await t.game('act', 'clearCues');
        const L = await t.game('layout'), sl = L.slots[2], b = L.board;
        await p.touchscreen.tap(sl.x + sl.w / 2, sl.y + sl.h / 2);
        await p.touchscreen.tap(b.gx + 2.5 * b.cell, b.gy + 2.5 * b.cell);
        await t.waitFrames(1);
        const onTap = await probeDraw(p);
        t.equal([onTap.lessonStrokes, onTap.clearCalls.length, onTap.hintPieces.length], [0, 0, 0], 'tap preview suppresses lesson pulse and Hint');
        t.equal(onTap.ghost, { slot: 2, r: 2, c: 2, valid: true }, 'tap preview aims o1 at (2,2)');
        t.expect(!(await t.game('act', 'cues')).includes('clearLock'), 'tap dry preview fires no clearLock');
        await p.keyboard.press('Escape');
        await t.game('act', 'setting', 'tapPlace', false);
      }

      // Cancel restored Hint at original cost (hintsUsed === 1).
      const restored = await probeDraw(p);
      t.equal([restored.hint?.slot, restored.hintsUsed, restored.clearCalls.length], [1, 1, 1], 'cancel restores paid Hint at original cost');

      // Also verify modePulse / modeOnly board pulse (Daily tufa brackets) yields during keyboard & tap aim, not only drag!
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      await p.evaluate(() => { startModePulse('daily', 6000); dirty = true; });
      await t.waitFrames(1);
      const dailyPulseBefore = await probeDraw(p);
      t.expect(dailyPulseBefore.lessonStrokes > 0 && dailyPulseBefore.markedCells.length > 0, 'Daily modePulse initially marks tufa cells');
      await p.evaluate(() => $('cv').focus());
      await p.keyboard.press('1');
      const dailyOnKbd = await probeDraw(p);
      t.equal([dailyOnKbd.lessonStrokes, dailyOnKbd.markedCells.length], [0, 0], 'Daily modePulse suppresses board marks during keyboard aim');
      await p.keyboard.press('Escape');
      const dailyAfterEsc = await probeDraw(p);
      t.expect(dailyAfterEsc.lessonStrokes > 0, 'Daily modePulse returns cleanly after keyboard aim cancel');

      // 2. tb_w2_hint_idle_exit: settled reduced-motion Hint expires connector ONCE past 950 ms without forcing a draw, then 0 idle draws.
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: s212Board(), tray: [{ id: 't4a' }, { id: 'i2h' }, { id: 'o1' }], score: 120, heat: 0, groups: 2, placed: 7 });
      await t.waitFrames(2);
      await t.game('act', 'hint');
      await t.waitFrames(2); // draw #1 paints static hint + connector

      // Capture raw canvas PNG hash BEFORE expiry WITHOUT calling draw()!
      const beforeExp = await p.evaluate(() => ({
        draws: PERF.draws,
        needs: needsAnim(),
        done: !!(UI.hint && UI.hint.connectorDone),
        hash: cv.toDataURL().slice(-80),
      }));
      t.equal(beforeExp.done, false, 'reduced Hint connector starts active');
      t.equal(beforeExp.needs, false, 'reduced Hint does not spin needsAnim while waiting for connector expiry');
      await saveShot(t, 'n02-4-reduced-connector-live');

      // Wait for automatic scheduled invalidation past 950 ms without any input or forced redraw.
      await p.waitForFunction(() => !!(UI.hint && UI.hint.connectorDone), null, { timeout: 2200 });
      await t.waitFrames(2);
      const afterExp = await p.evaluate(() => ({
        draws: PERF.draws,
        needs: needsAnim(),
        done: !!(UI.hint && UI.hint.connectorDone),
        hintStill: !!UI.hint,
        hash: cv.toDataURL().slice(-80),
      }));
      t.equal(afterExp.done, true, 'reduced connector marks expired automatically');
      t.equal(afterExp.hintStill, true, 'static landing contour persists after connector expiry');
      t.equal(afterExp.needs, false, 'needsAnim stays false after connector expiry');
      t.expect(afterExp.draws >= beforeExp.draws + 1 && afterExp.draws <= beforeExp.draws + 3,
        `only bounded single expiry invalidation draw occurred (${beforeExp.draws} -> ${afterExp.draws})`);
      t.expect(afterExp.hash !== beforeExp.hash, 'canvas visually updated to remove expired connector without forced redraw');
      await saveShot(t, 'n02-5-reduced-connector-expired');

      // Confirm 0 continuous redraws after expiry.
      await t.waitFrames(18);
      const idleAfter = await p.evaluate(() => PERF.draws);
      t.equal(idleAfter, afterExp.draws, '0 continuous redraws after reduced connector expiry');

      // 3. Immediate pause and exit to Title clears timer & Hint with no stale marker.
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: s212Board(), tray: [{ id: 't4a' }, { id: 'i2h' }, { id: 'o1' }], score: 120, heat: 0, groups: 2, placed: 7 });
      await t.game('act', 'hint');
      await t.game('act', 'pause');
      const onPause = await p.evaluate(() => ({ scene: S.scene, timer: hintExpireTimer, hint: !!UI.hint }));
      t.equal([onPause.scene, onPause.timer, onPause.hint], ['pause', 0, true], 'Pause clears timer while holding Hint for Resume');
      await t.game('scene', 'title');
      const onTitle = await p.evaluate(() => ({ scene: S.scene, timer: hintExpireTimer, hint: UI.hint }));
      t.equal([onTitle.scene, onTitle.timer, onTitle.hint], ['title', 0, null], 'Exiting to Title clears Hint and timer completely');
    },
  },
];
