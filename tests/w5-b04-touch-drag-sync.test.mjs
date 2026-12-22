// WF-7 Wave 5, Batch W5-B04 — W6-S5-01 (CD-WF6-12):
// Fast touch-drag visual lift aligns within <= 0.25 * cell of the snapped ghost (<25 ms single-move drag),
// gentle 20 px pickups preserve smooth monotonic lift ease (y0 > yMid > yEnd), and window.__game.act('dragBody')
// reports live performance.now() by default (with explicit 'settled' option) instead of hardcoding +1000 ms.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B04_OUT || '';
const EMPTY = () => new Array(81).fill(0);

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s5-01', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S5-01 (touch_fast_drag_lift_sync): gentle 20px touch pickup eases monotonically, fast <25ms single-move i5v drag aligns live dragBody within <=0.25*cell of ghost, act(dragBody) reports live time by default, and release commits (1..5,2)',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'setting', 'sound', false);
      await t.game('newGame', { mode: 'classic', seed: 41 });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: EMPTY(),
        tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o4' }],
        score: 0,
        heat: 0,
        placed: 0,
      });
      await t.waitFrames(2);

      // (a) Gentle 20 px touch pickup preserves smooth monotonic lift ease (y0 > yMid > yEnd)
      // AND proves act('dragBody') reports live performance.now() by default while act('dragBody', 'settled') reports settled.
      const gentle = await p.evaluate(() => {
        const b = LAY.board, cell = b.cell, pc = PIECES.i5v;
        const fx = b.gx + 2 * cell + pc.wd * cell / 2;
        const fy = b.gy + 1 * cell + pc.h * cell + cell * 0.75;
        const now = performance.now();
        const d = { slot: 0, x: fx, y: fy, sx: fx, sy: fy + 20, t0: now, t1: now, grabOx: 0, grabOy: 0, moved: true, touch: true, id: 1 };
        const gh0 = dragGhost(d);
        UI.ghost = gh0;
        const b0 = dragBody(d, now);
        const bMid = dragBody(d, now + 45);
        const bEnd = dragBody(d, now + 120);
        const [tlx, tly] = dragTopLeft(d, pc);

        // Verify window.__game.act('dragBody') is live (not hardcoded +1000 ms) vs 'settled'
        const prevDrag = UI.drag;
        UI.drag = d;
        const hookLive = window.__game.act('dragBody');
        const hookSettled = window.__game.act('dragBody', 'settled');
        UI.drag = prevDrag;
        UI.ghost = null;

        return {
          cell,
          gh0,
          y0: b0.y,
          yMid: bMid.y,
          yEnd: bEnd.y,
          tly,
          errEnd: Math.abs(bEnd.y - tly),
          hookLiveY: hookLive?.y,
          hookSettledY: hookSettled?.y,
          liveVsSettledDy: hookLive && hookSettled ? hookLive.y - hookSettled.y : 0,
        };
      });
      t.expect(gentle.gh0 && gentle.gh0.valid && gentle.gh0.r === 1 && gentle.gh0.c === 2,
        'gentle pickup: dragGhost snaps i5v at (1,2): ' + JSON.stringify(gentle.gh0));
      t.expect(gentle.y0 > gentle.yMid && gentle.yMid > gentle.yEnd,
        `gentle 20px pickup preserves monotonic lift ease (${[gentle.y0, gentle.yMid, gentle.yEnd].map(v => v.toFixed(1)).join(' -> ')})`);
      t.expect(gentle.errEnd < 0.5,
        `gentle 20px pickup settles within <0.5px of dragTopLeft (err=${gentle.errEnd.toFixed(3)})`);
      t.expect(gentle.liveVsSettledDy > 10,
        `act('dragBody') reports live lift (not hardcoded +1000ms) vs act('dragBody','settled') (dy=${gentle.liveVsSettledDy.toFixed(1)}px)`);

      // (b) Fast single-move (<25 ms) touch drag directly from tray slot 0 onto board cell (1, 2)
      const L = await t.game('layout');
      const b = L.board, cell = b.cell;
      const sx = L.slots[0].x + L.slots[0].w / 2;
      const sy = L.slots[0].y + L.slots[0].h / 2;
      const ex = b.gx + 2 * cell + cell / 2;
      const ey = b.gy + 1 * cell + 5 * cell + cell * 0.75;

      const cdp = await p.context().newCDPSession(p);
      const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 1, radiusX: 4, radiusY: 4, force: 1 }],
      });
      try {
        await touch('touchStart', sx, sy);
        await touch('touchMove', ex, ey);
        await p.waitForFunction(() => !!(UI.drag && UI.drag.moved && UI.ghost && UI.ghost.r === 1 && UI.ghost.c === 2), null, { timeout: 2000 });

        const fast = await p.evaluate(() => {
          const now = performance.now();
          const d = UI.drag;
          const elapsed = now - d.t1;
          const liveDirect = dragBody(d, now);
          const liveHook = window.__game.act('dragBody');
          const settledHook = window.__game.act('dragBody', 'settled');
          const gh = UI.ghost ? { ...UI.ghost } : null;
          const ghostX = LAY.board.gx + gh.c * LAY.board.cell;
          const ghostY = LAY.board.gy + gh.r * LAY.board.cell;
          // Freeze visual clock at this exact fast-drag instant so screenshot captures true live pose!
          UI.fxFrozen = now;
          dirty = true;
          draw(now);
          return {
            elapsed,
            cell: LAY.board.cell,
            gh,
            ghostX,
            ghostY,
            liveDirect,
            liveHook,
            settledHook,
            errX: Math.abs(liveDirect.x - ghostX),
            errY: Math.abs(liveDirect.y - ghostY),
            errS: Math.abs(liveDirect.s - LAY.board.cell),
            hookErrY: Math.abs(liveHook.y - ghostY),
          };
        });
        await saveShot(t, 'w5-b04-fast-touch-drag-i5v');
        await p.evaluate(() => { UI.fxFrozen = null; });

        t.expect(fast.elapsed < 25,
          `fast single-move drag sampled before 25 ms (elapsed=${fast.elapsed.toFixed(1)}ms)`);
        t.expect(fast.errX <= 0.25 * fast.cell && fast.errY <= 0.25 * fast.cell && fast.errS <= 0.25 * fast.cell,
          `live dragBody aligns within <=0.25*cell (${(0.25 * fast.cell).toFixed(1)}px) of snap ghost at (1,2) (errX=${fast.errX.toFixed(2)}, errY=${fast.errY.toFixed(2)}, errS=${fast.errS.toFixed(2)})`);
        t.expect(fast.hookErrY <= 0.25 * fast.cell,
          `act('dragBody') live hook aligns within <=0.25*cell of snap ghost (hookErrY=${fast.hookErrY.toFixed(2)}px)`);

        await touch('touchEnd', ex, ey);
        const after = await t.state();
        t.equal([1, 2, 3, 4, 5].map(r => after.board[r * 9 + 2] > 0), [true, true, true, true, true],
          'releasing fast drag commits all 5 cells cleanly at (1..5, 2)');
        t.equal([after.placed, after.score, after.tray[0]], [1, 5, null],
          'placed=1, score=5, slot 0 consumed');
      } finally {
        await cdp.detach().catch(() => {});
      }
    },
  },
];
