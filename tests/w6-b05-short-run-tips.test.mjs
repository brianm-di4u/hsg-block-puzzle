// WF-7 Wave 6, Batch W6-B05 — W6-S2-01:
// 1) short_first_run_graduates_tips: completing a short first Classic run (<14 placements, 0 clears)
//    graduates SAVE.settings.tipsSeen=true and SAVE.hints['tips-done']=true inside commitPendingEnd(),
//    prevents beginner tutorial replay on Run 2 Classic, enables mode-specific Daily/Springs onboarding
//    (tufa brackets / mode cue without repeating 'Pieces never turn'), and preserves Settings 'Show tips again'.
// 2) post_loss_undo_preserves_active_tips: reversible Game Over (undoLeft >= 1) after 5 placements keeps
//    SAVE.settings.tipsSeen=false across #sc-over and Post-Loss Undo (#b-ovundo), then graduates cleanly
//    once the run actually commits irreversibly.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B05_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s2-01', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

// Build a true checkerboard board: no full rows/cols/pools, zero fits for o4 or i2h,
// and placing o1@(0,1) causes 0 clears and immediate Game Over.
function doomedBoard() {
  const board = new Array(81).fill(0);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      if ((r + c) % 2 === 0) board[r * 9 + c] = 1;
    }
  }
  return board;
}

async function freshClassic(t) {
  const p = t.page;
  await p.evaluate(() => { localStorage.clear(); loadSave(); });
  await t.reload();
  await t.game('act', 'setting', 'motion', 'reduced');
  await p.click('#b-classic');
  await p.waitForSelector('#tip.on', { timeout: 4000 });
}

export const tests = [
  {
    name: 'W6-S2-01 short_first_run_graduates_tips: short 0-clear Classic loss graduates tipsSeen & tips-done on commit, stops Run 2 replay, and launches Daily mode-only onboarding without repeating beginner tips',
    async run(t) {
      const p = t.page;
      await freshClassic(t);

      // Place 4 real pieces with 0 clears (well below TIP_END_PLACEMENTS = 14) on empty cells,
      // then stage a doomed 0-undo board so the 5th placement commits Game Over irreversibly.
      await t.game('act', 'place', 0, 0, 0); // placed 1
      await t.game('act', 'place', 1, 2, 0); // placed 2 (triggers 'rule')
      await t.game('act', 'place', 2, 3, 0); // placed 3 (new round)
      await t.game('setState', {
        board: doomedBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        undoLeft: 0,
        undoCap: 0,
        placed: 3,
      });
      // Confirm tips are still active and tipsSeen === false before committing Game Over.
      const beforeLoss = await p.evaluate(() => ({
        tips: window.__game.act('tips'),
        placed: UI.tip?.placed || 0,
        shown: UI.tip ? [...UI.tip.shown] : [],
        tipsDone: !!SAVE.hints['tips-done'],
      }));
      t.equal(beforeLoss.tips.seen, false, 'tipsSeen is still false before short run finishes');
      t.equal(beforeLoss.tips.on, true, 'beginner tips still active after 3 placements with 0 clears');
      t.expect(beforeLoss.placed >= 3 && beforeLoss.placed < 14, `placed=${beforeLoss.placed} in [3, 14)`);

      // Placement 4: o1@(0,1) on checkerboard -> 0 clears, no room for o4 or i2h -> irreversible Game Over!
      const res = await t.game('act', 'place', 0, 0, 1);
      t.expect(res.ok && res.G === 0, 'losing placement succeeded with 0 clears');
      await p.waitForFunction(() => S.scene === 'over', null, { timeout: 4000 });
      await t.waitFrames(2);

      const afterCommit = await p.evaluate(() => {
        const stored = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
        return {
          tips: window.__game.act('tips'),
          saveSeen: SAVE.settings.tipsSeen,
          saveDone: !!SAVE.hints['tips-done'],
          storedSeen: !!stored.settings?.tipsSeen,
          storedDone: !!stored.hints?.['tips-done'],
          skippedSession: UI.tipsSkippedSession,
        };
      });
      t.equal(afterCommit.saveSeen, true, 'SAVE.settings.tipsSeen graduates to true on short-run commit');
      t.equal(afterCommit.saveDone, true, 'SAVE.hints["tips-done"] becomes true on short-run commit');
      t.equal(afterCommit.storedSeen, true, 'tipsSeen=true persisted to localStorage');
      t.equal(afterCommit.storedDone, true, 'tips-done=true persisted to localStorage');
      t.equal(afterCommit.skippedSession, false, 'natural graduation does not mark tipsSkippedSession');
      t.equal(afterCommit.tips.on, false, 'UI.tip closed cleanly upon graduation');

      // Run 2 in Classic via #b-again: must NOT replay the 4-step beginner tutorial!
      await p.click('#b-again');
      await p.waitForFunction(() => S.scene === 'game' && S.mode === 'classic', null, { timeout: 4000 });
      await t.waitFrames(2);
      const run2 = await p.evaluate(() => ({
        tips: window.__game.act('tips'),
        tipOn: $('tip').classList.contains('on'),
      }));
      t.equal([run2.tips.on, run2.tips.seen, run2.tipOn], [false, true, false],
        'Run 2 in Classic does not replay beginner tutorial');
      await saveShot(t, 'classic-run2-no-tutorial-replay');

      // First visit to Daily Soak: runs mode-specific onboarding (tufa brackets + Daily cue, modeOnly=true)
      // and NEVER repeats 'Pieces never turn' or 'A clear heats the water'!
      await t.game('newGame', { mode: 'daily', date: '2026-12-21' });
      await t.waitFrames(2);
      const daily1 = await p.evaluate(() => ({
        tips: window.__game.act('tips'),
        tipText: $('tip-text').textContent,
        tipOn: $('tip').classList.contains('on'),
        tufaCount: S.board.filter(v => v === 7).length,
      }));
      t.equal(daily1.tips.modeOnly, true, 'Daily Soak runs mode-only onboarding after graduated short Classic run');
      t.equal(daily1.tips.cur, 'goal', 'Daily Soak shows concise Daily goal cue');
      t.expect(/8 tufa/i.test(daily1.tipText) && !/Pieces never turn/i.test(daily1.tipText),
        'Daily onboarding names 8 tufa without repeating beginner rule: ' + daily1.tipText);
      t.equal(daily1.tips.markedCells.length, daily1.tufaCount,
        `Daily brackets all ${daily1.tufaCount} real tufa stones (${daily1.tips.markedCells.length})`);
      await saveShot(t, 'daily-first-mode-onboarding');

      // Place 1 piece in Daily -> modeOnly ends cleanly without replaying 'verb' / 'rule' / 'heat'.
      const openCell = await p.evaluate(() => {
        const p0 = PIECES[S.tray[0].id];
        for (let r = 0; r <= 9 - p0.h; r++) for (let c = 0; c <= 9 - p0.wd; c++) if (canPlace(S.board, p0.id, r, c)) return [r, c];
        return null;
      });
      t.expect(!!openCell, 'found valid Daily placement');
      await t.game('act', 'place', 0, openCell[0], openCell[1]);
      const dailyAfter1 = await t.game('act', 'tips');
      t.equal([dailyAfter1.on, dailyAfter1.cur], [false, null],
        'Daily mode-only onboarding ends cleanly after 1 move without repeating beginner tips');

      // Also verify Settings -> 'Show tips again' remains intact and replays beginner tips cleanly.
      await t.game('scene', 'settings');
      await p.click('#b-tips');
      t.equal((await t.game('act', 'save')).settings.tipsSeen, false, 'Settings Show tips again resets tipsSeen=false');
      await t.game('newGame', { mode: 'classic', seed: 11 });
      t.equal((await t.game('act', 'tips')).cur, 'goal', 'Show tips again replays beginner tips on next game');
    },
  },
  {
    name: 'W6-S2-01 post_loss_undo_preserves_active_tips: reversible Game Over (undoLeft >= 1) keeps tipsSeen=false across #b-ovundo, then graduates cleanly once the run commits',
    async run(t) {
      const p = t.page;
      await freshClassic(t);

      // Make 4 dry placements so UI.tip.placed === 4 (5th placement triggers reversible Game Over with undoLeft = 1).
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'place', 1, 2, 0);
      await t.game('act', 'place', 2, 3, 0);
      await t.game('act', 'place', 0, 5, 0);
      await t.game('setState', {
        board: doomedBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        undoLeft: 1,
        undoCap: 1,
        placed: 4,
      });

      // Trigger reversible Game Over on placement 5 (undoLeft === 1 -> S.pendingEnd stays uncommitted).
      await t.game('act', 'place', 0, 0, 1);
      await p.waitForFunction(() => S.scene === 'over', null, { timeout: 4000 });
      await t.waitFrames(2);

      const onRevOver = await p.evaluate(() => ({
        pending: !!S.pendingEnd,
        tipsSeen: SAVE.settings.tipsSeen,
        tipsDone: !!SAVE.hints['tips-done'],
        tipActive: !!UI.tip,
        undoVisible: $('b-ovundo').style.display !== 'none',
      }));
      t.equal(onRevOver, { pending: true, tipsSeen: false, tipsDone: false, tipActive: true, undoVisible: true },
        'reversible Game Over keeps S.pendingEnd uncommitted and leaves tipsSeen=false');

      // Click Undo last move (#b-ovundo): returns to game with tipsSeen STILL false and UI.tip STILL active!
      await p.click('#b-ovundo');
      await p.waitForFunction(() => S.scene === 'game' && !S.over, null, { timeout: 4000 });
      await t.waitFrames(2);
      const afterUndo = await p.evaluate(() => ({
        tipsSeen: SAVE.settings.tipsSeen,
        tipsDone: !!SAVE.hints['tips-done'],
        tipActive: !!UI.tip,
        undoLeft: S.undoLeft,
      }));
      t.equal(afterUndo, { tipsSeen: false, tipsDone: false, tipActive: true, undoLeft: 0 },
        'Post-Loss Undo preserves tipsSeen=false and active UI.tip');

      // Now commit the run irreversibly (undoLeft === 0): commitPendingEnd() fires and graduates tipsSeen=true!
      await t.game('act', 'place', 0, 0, 1);
      await p.waitForFunction(() => S.scene === 'over', null, { timeout: 4000 });
      await t.waitFrames(2);
      const afterFinalCommit = await p.evaluate(() => ({
        pending: !!S.pendingEnd,
        tipsSeen: SAVE.settings.tipsSeen,
        tipsDone: !!SAVE.hints['tips-done'],
        tipActive: !!UI.tip,
      }));
      t.equal(afterFinalCommit, { pending: false, tipsSeen: true, tipsDone: true, tipActive: false },
        'once run actually commits after Undo exhaustion, tipsSeen and tips-done graduate to true');

      // Also verify declining reversible Game Over via #b-menu1 graduates cleanly (commitPendingEnd inside showScene).
      await freshClassic(t);
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'place', 1, 2, 0);
      await t.game('act', 'place', 2, 3, 0);
      await t.game('setState', {
        board: doomedBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        undoLeft: 1,
        undoCap: 1,
        placed: 3,
      });
      await t.game('act', 'place', 0, 0, 1);
      await p.waitForFunction(() => S.scene === 'over', null, { timeout: 4000 });
      t.equal((await t.game('act', 'save')).settings.tipsSeen, false, 'reversible over keeps tipsSeen=false before decline');
      await p.click('#b-menu1');
      await p.waitForFunction(() => S.scene === 'title', null, { timeout: 4000 });
      const afterDecline = await p.evaluate(() => ({
        tipsSeen: SAVE.settings.tipsSeen,
        tipsDone: !!SAVE.hints['tips-done'],
        tipActive: !!UI.tip,
      }));
      t.equal(afterDecline, { tipsSeen: true, tipsDone: true, tipActive: false },
        'declining reversible Game Over via Menu commits pendingEnd and graduates tips');
    },
  },
];
