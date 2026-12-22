// WF-7 Wave 5, Batch W5-B07 — W6-S2-03:
// daily_pure_soak_forfeit_visible_toast:
// On mobile (390x844) and desktop (1280x800), activating Hint on a fresh Daily Soak run
// or Undo after placing a piece in a second fresh Daily Soak run surfaces a non-blocking
// visible #toast announcing 'Pure Soak forfeited' with zero board-rim collision, zero
// board movement, immediate placement allowed, and no repeat forfeit toast on later aids
// in the same run (including when first-ever Undo fires in Daily Soak).
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B07_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s2-03', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function measureToastAndBoard(p) {
  return p.evaluate(() => {
    const el = $('toast');
    const head = el.children[0], line = el.children[1];
    const tr = el.getBoundingClientRect();
    const L = window.__game.layout();
    const b = L.board;
    const hitBoard = !(tr.right <= b.x + 0.5 || tr.left >= b.x + b.size - 0.5 || tr.bottom <= b.y + 0.5 || tr.top >= b.y + b.size - 0.5);
    return {
      on: el.classList.contains('on'),
      text: el.textContent,
      head: head ? head.textContent : '',
      line: line ? line.textContent : '',
      aria: el.getAttribute('aria-label') || '',
      headOver: head ? head.scrollWidth - head.clientWidth : 0,
      lineOver: line ? line.scrollWidth - line.clientWidth : 0,
      toastOverX: el.scrollWidth - el.clientWidth,
      toastOverY: el.scrollHeight - el.clientHeight,
      hitBoard,
      board: { x: b.x, y: b.y, size: b.size },
      infoH: L.info ? L.info.h : 0,
      toastH: tr.height,
      land: L.land,
      pure: dailyPureEligible(),
      hintsUsed: S.hintsUsed,
      undosUsed: S.undosUsed,
    };
  });
}

export const tests = [
  {
    name: 'W6-S2-03 daily_pure_soak_forfeit_visible_toast: first Hint or Undo in Daily Soak raises a non-blocking Pure Soak forfeited toast without board shift or collision and never repeats on subsequent aids',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => { localStorage.clear(); });
      await t.reload();
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'tipsSeen', true);

      // Run 1: Fresh Daily Soak -> tap #b-hint.
      await t.game('newGame', { mode: 'daily', date: '2026-12-21' });
      await t.game('act', 'hideToast');
      await t.waitFrames(1);
      const boardBeforeHint = await p.evaluate(() => {
        const b = window.__game.layout().board;
        return { x: b.x, y: b.y, size: b.size };
      });
      t.equal(await p.evaluate(() => dailyPureEligible()), true, 'Run 1 starts Pure Soak eligible');

      await p.click('#b-hint');
      await t.waitFrames(2);
      const afterHint = await measureToastAndBoard(p);
      t.equal([afterHint.on, afterHint.pure, afterHint.hintsUsed], [true, false, 1],
        'Run 1 Hint forfeits Pure Soak and displays visible #toast');
      t.expect(/Pure Soak forfeited/i.test(afterHint.text) && /score still counts/i.test(afterHint.text),
        'Run 1 Hint toast visibly announces Pure Soak forfeited: ' + afterHint.text);
      t.equal(afterHint.hitBoard, false, 'Run 1 Hint forfeit toast clears the 9x9 board rim');
      t.equal(afterHint.board, boardBeforeHint, 'Run 1 Hint forfeit toast does not move the board');
      t.expect(afterHint.headOver <= 1 && afterHint.lineOver <= 1 && afterHint.toastOverX <= 1 && afterHint.toastOverY <= 1,
        `Run 1 Hint toast zero overflow (${JSON.stringify({ headOver: afterHint.headOver, lineOver: afterHint.lineOver, overX: afterHint.toastOverX, overY: afterHint.toastOverY })})`);
      if (!afterHint.land) {
        t.expect(afterHint.toastH <= afterHint.infoH + 1, `Run 1 portrait toast stays inside --info-h (${afterHint.toastH.toFixed(1)} <= ${afterHint.infoH})`);
      }
      await saveShot(t, 'pure-forfeit-hint');

      // Toast is non-blocking: immediate placement works while toast is still visible!
      const h = await p.evaluate(() => UI.hint && { slot: UI.hint.slot, r: UI.hint.r, c: UI.hint.c });
      t.expect(!!h, 'Run 1 Hint produced a playable target');
      const place1 = await t.game('act', 'place', h.slot, h.r, h.c);
      t.equal(place1.ok, true, 'Run 1 placement succeeds immediately without being blocked by forfeit toast');

      // Subsequent aid (Undo) in the SAME run must NOT repeat 'Pure Soak forfeited'.
      await p.evaluate(() => { SAVE.hints.undo = true; hideToast(true); });
      await p.click('#b-undo');
      await t.waitFrames(2);
      const afterRepeatUndo = await measureToastAndBoard(p);
      t.equal(afterRepeatUndo.undosUsed, 1, 'Run 1 subsequent Undo executes normally');
      t.expect(!afterRepeatUndo.on || !/Pure Soak forfeited/i.test(afterRepeatUndo.text),
        'Run 1 subsequent Undo does not repeat Pure Soak forfeited toast: ' + afterRepeatUndo.text);

      // Run 2: Fresh Daily Soak (even with first-ever Undo hint unset!) -> place 1 piece -> tap #b-undo.
      await p.evaluate(() => { delete SAVE.hints.undo; });
      await t.game('newGame', { mode: 'daily', date: '2026-12-21' });
      await t.game('act', 'hideToast');
      const bClean = new Array(81).fill(0);
      bClean[80] = 7;
      await t.game('setState', { board: bClean, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], undoLeft: 1, undosUsed: 0, hintsUsed: 0 });
      await t.game('act', 'place', 0, 0, 0);
      const boardBeforeUndo = await p.evaluate(() => {
        const b = window.__game.layout().board;
        return { x: b.x, y: b.y, size: b.size };
      });
      t.equal(await p.evaluate(() => dailyPureEligible()), true, 'Run 2 is still Pure Soak eligible before Undo');

      await p.click('#b-undo');
      await t.waitFrames(2);
      const afterUndo = await measureToastAndBoard(p);
      t.equal([afterUndo.on, afterUndo.pure, afterUndo.undosUsed], [true, false, 1],
        'Run 2 Undo forfeits Pure Soak and displays visible #toast (never clobbered by first-Undo tip)');
      t.expect(/Pure Soak forfeited/i.test(afterUndo.text) && /score still counts/i.test(afterUndo.text),
        'Run 2 Undo toast visibly announces Pure Soak forfeited: ' + afterUndo.text);
      t.equal(afterUndo.hitBoard, false, 'Run 2 Undo forfeit toast clears the 9x9 board rim');
      t.equal(afterUndo.board, boardBeforeUndo, 'Run 2 Undo forfeit toast does not move the board');
      t.expect(afterUndo.headOver <= 1 && afterUndo.lineOver <= 1 && afterUndo.toastOverX <= 1 && afterUndo.toastOverY <= 1,
        `Run 2 Undo toast zero overflow (${JSON.stringify({ headOver: afterUndo.headOver, lineOver: afterUndo.lineOver, overX: afterUndo.toastOverX, overY: afterUndo.toastOverY })})`);
      if (!afterUndo.land) {
        t.expect(afterUndo.toastH <= afterUndo.infoH + 1, `Run 2 portrait toast stays inside --info-h (${afterUndo.toastH.toFixed(1)} <= ${afterUndo.infoH})`);
      }
      await saveShot(t, 'pure-forfeit-undo');

      // Toast is non-blocking: immediate placement works while toast is still visible!
      const place2 = await t.game('act', 'place', 0, 0, 0);
      t.equal(place2.ok, true, 'Run 2 placement succeeds immediately without being blocked by forfeit toast');

      // Subsequent aid (Hint) in the SAME run must NOT repeat 'Pure Soak forfeited'.
      await t.game('act', 'hideToast');
      await p.click('#b-hint');
      await t.waitFrames(2);
      const afterRepeatHint = await measureToastAndBoard(p);
      t.equal(afterRepeatHint.hintsUsed, 1, 'Run 2 subsequent Hint executes normally');
      t.expect(!afterRepeatHint.on || !/Pure Soak forfeited/i.test(afterRepeatHint.text),
        'Run 2 subsequent Hint does not repeat Pure Soak forfeited toast: ' + afterRepeatHint.text);
    },
  },
];
