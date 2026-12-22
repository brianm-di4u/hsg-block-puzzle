// WF-7 W6-B01 (W6-S3-04):
// 1. springs_hint_prefers_vent_aligned_setup_when_safe: findHint() prefers vent-aligned
//    non-clearing setups in Springs without sacrificing survival rank or creating isolated holes,
//    cutting non-aligned setup recommendations across 30 Standard Springs seeds by >= 50%.
// 2. daily_doomed_zero_undo_hint_discloses_state_cleanly: On an unfinishable Daily Soak tray
//    with Pure Soak eligible and 0 undo availability (undoLeft === 0 OR empty undoStack),
//    useHint() discloses the unfinishable state via visible toast and ARIA without spending
//    Hint or forfeiting Pure Soak, while preserving playable Daily Hints, Classic fallback
//    Hints (with unfinishable disclosure), and Springs 1-move wins.

import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B01_OUT || '';
const EMPTY = () => new Array(81).fill(0);

function alternatingBoard() {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if (i % 2 === 0) b[i] = 1;
  return b;
}

function lCavityBoard() {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if (((Math.floor(i / 9) + (i % 9)) % 2) === 0) b[i] = 1;
  b[0] = 0; // L-cavity {(0,0),(0,1),(1,0)} fits i2h or i2v individually, never jointly
  return b;
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s3-04', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S3-04 (springs_hint_prefers_vent_aligned_setup_when_safe): live findHint prefers safe vent-aligned Springs setups, preserves survival & zero extra holes, and cuts non-aligned turns >= 50% over 30 seeds',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      // 1. Deterministic crafted Springs board: two active vents on row 4 at (4,4) and (4,7), empty board, tray [i2h].
      // Without ventAlign, findHint picks corner (0,0) for snug=3; with ventAlign, it aligns with row 4 vents (holes=0, rank=1).
      const crafted = await p.evaluate(() => {
        const b = new Array(81).fill(0);
        b[4 * 9 + 4] = 8;
        b[4 * 9 + 7] = 8;
        const g = freshGame('springs');
        g.board = b;
        g.tray = [{ id: 'i2h' }, null, null];
        g.diff = 'standard';
        const h = findHint(g);
        const cells = PIECES[h.id].cells.map(([dr, dc]) => [h.r + dr, h.c + dc]);
        const vRow = new Uint8Array(9), vCol = new Uint8Array(9), vBox = new Uint8Array(9);
        for (let i = 0; i < 81; i++) if (b[i] === 8) {
          const rr = (i / 9) | 0, cc = i % 9;
          vRow[rr]++; vCol[cc]++; vBox[((rr / 3) | 0) * 3 + ((cc / 3) | 0)]++;
        }
        let align = 0;
        for (const [rr, cc] of cells) align += vRow[rr] + vCol[cc] + vBox[((rr / 3) | 0) * 3 + ((cc / 3) | 0)];
        return { h, cells, align };
      });
      t.equal(crafted.h.rank, 1, 'crafted Springs vent-aligned hint preserves survival rank 1');
      t.expect(crafted.align >= 4 && crafted.cells.every(([rr]) => rr === 4),
        `crafted Springs findHint aligns i2h with row-4 vents (r=${crafted.h.r}, c=${crafted.h.c}, align=${crafted.align})`);

      // 2. Hole-safety guard: placing o1 at (4,1) aligns with 3 vents (row 4 + col 1 + pool 3)
      //    but seals an isolated hole at (4,0); safe (0,8) creates 0 holes -> findHint must NOT create a hole.
      const holeGuard = await p.evaluate(() => {
        const b = new Array(81).fill(0);
        // Surround (4,0) on top (3,0) and bottom (5,0); leave (4,0) and (4,1) empty, and place vents on row 4 & col 1.
        b[3 * 9 + 0] = 1;
        b[5 * 9 + 0] = 1;
        b[4 * 9 + 2] = 8;
        b[4 * 9 + 5] = 8;
        b[1 * 9 + 1] = 8;
        // Fill every other cell except (4,0), (4,1), and safe pocket (8,7)-(8,8) so only (4,1) creates a hole while (8,8) is safe & unaligned.
        for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
          const i = r * 9 + c;
          if (b[i]) continue;
          if ((r === 4 && (c === 0 || c === 1)) || (r === 8 && (c === 7 || c === 8))) continue;
          // Leave row 6 col 6 empty too so nothing clears when placing o1
          if (r === 6 && c === 6) continue;
          // Avoid pre-clearing any row/col/box
          b[i] = 1;
        }
        // Keep one empty cell per row/col/box outside (4,0),(4,1),(8,7),(8,8) so no placement clears
        const safeBoard = new Array(81).fill(0);
        safeBoard[3 * 9 + 0] = 1;
        safeBoard[5 * 9 + 0] = 1;
        safeBoard[4 * 9 + 2] = 8;
        safeBoard[4 * 9 + 5] = 8;
        safeBoard[1 * 9 + 1] = 8;
        safeBoard[4 * 9 + 8] = 8;
        // Test directly: compare (4,1) [creates hole at (4,0)] vs all other placements on safeBoard with o1
        const g = freshGame('springs');
        g.board = safeBoard;
        g.tray = [{ id: 'o1' }, null, null];
        const h = findHint(g);
        const after = safeBoard.slice();
        after[h.r * 9 + h.c] = 1;
        let holes = 0;
        for (let i = 0; i < 81; i++) if (!after[i]) {
          const rr = (i / 9) | 0, cc = i % 9;
          if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, d]) => {
            const x = rr + a, y = cc + d;
            return x < 0 || x > 8 || y < 0 || y > 8 || after[x * 9 + y];
          })) holes++;
        }
        return { r: h.r, c: h.c, holes };
      });
      t.equal(holeGuard.holes, 0, `Springs findHint refuses isolated hole even for high ventAlign (picked ${holeGuard.r},${holeGuard.c})`);

      // 3. Survival-rank guard (CD-WF1-06): vent-aligned placement leaves o9 unplaceable (rank 0),
      //    while unaligned corner placement survives (rank 1) -> survival strictly wins.
      const rankGuard = await p.evaluate(() => {
        const b = new Array(81).fill(0);
        // Leave ONLY top-left 3x3 {(0..2),(0..2)} and bottom-right corner (8,8) empty, with a vent at (0,5) & (5,0).
        for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
          if (r < 3 && c < 3) continue;
          if (r === 8 && c === 8) continue;
          if (r === 0 && c === 5) { b[r * 9 + c] = 8; continue; }
          if (r === 5 && c === 0) { b[r * 9 + c] = 8; continue; }
          // Leave col 7 empty in rows 3..7 and row 7 empty in cols 3..7 so nothing clears
          if ((r >= 3 && r <= 7 && c === 7) || (c >= 3 && c <= 7 && r === 7)) continue;
          b[r * 9 + c] = 1;
        }
        // Only placing o1 at (8,8) or in rows/cols 3..7 keeps top-left 3x3 open for o9!
        // Placing o1 at (0,0) shares row 0 + col 0 with both vents, but destroys the only 3x3 room for o9!
        const g = freshGame('springs');
        g.board = b;
        g.tray = [{ id: 'o1' }, { id: 'o9' }, null];
        const h = findHint(g);
        return { slot: h.slot, r: h.r, c: h.c, rank: h.rank, survives: h.survives };
      });
      t.equal([rankGuard.rank, rankGuard.survives], [1, true],
        `Springs findHint strictly prioritizes survival rank over ventAlign (slot=${rankGuard.slot} @ ${rankGuard.r},${rankGuard.c})`);
      t.expect(!(rankGuard.slot === 0 && rankGuard.r < 3 && rankGuard.c < 3),
        'Springs findHint does not destroy the only 3x3 o9 space for vent alignment');

      // 4. 30-seed Standard Springs audit running LIVE page findHint():
      //    Verify non-aligned setup recommendations drop well below half of baseline (~64%->~4%), with 0 extra holes.
      const audit = await p.evaluate(() => {
        function holesOf(board) {
          let holes = 0;
          for (let i = 0; i < 81; i++) if (!board[i]) {
            const rr = (i / 9) | 0, cc = i % 9;
            if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, d]) => {
              const x = rr + a, y = cc + d;
              return x < 0 || x > 8 || y < 0 || y > 8 || board[x * 9 + y];
            })) holes++;
          }
          return holes;
        }
        let nonClear = 0, missedVents3 = 0, missedAxes3 = 0, extraHoles = 0, wins = 0;
        for (let seed = 1; seed <= 30; seed++) {
          const g = freshGame('springs');
          g.rng = seed;
          g.diff = 'standard';
          setupGame(g, {});
          let steps = 0;
          while (!g.over && steps++ < 400) {
            const h = findHint(g);
            if (!h) break;
            const hp = PIECES[h.id];
            const hb = g.board.slice();
            for (const [dr, dc] of hp.cells) hb[(h.r + dr) * 9 + h.c + dc] = 1;
            const hGroups = findClears(hb);
            if (hGroups.length === 0 && h.rank === 1) {
              nonClear++;
              const vRow = new Uint8Array(9), vCol = new Uint8Array(9), vBox = new Uint8Array(9);
              for (let i = 0; i < 81; i++) if (g.board[i] === 8) {
                const rr = (i / 9) | 0, cc = i % 9;
                vRow[rr]++; vCol[cc]++; vBox[((rr / 3) | 0) * 3 + ((cc / 3) | 0)]++;
              }
              const hHoles = holesOf(hb);
              let hVents = 0, hAxes = 0;
              for (const [dr, dc] of hp.cells) {
                const rr = h.r + dr, cc = h.c + dc, bx = ((rr / 3) | 0) * 3 + ((cc / 3) | 0);
                hVents += vRow[rr] + vCol[cc] + vBox[bx];
                hAxes += (vRow[rr] ? 1 : 0) + (vCol[cc] ? 1 : 0) + (vBox[bx] ? 1 : 0);
              }
              let bestVents = hVents, bestAxes = hAxes, minHoles = hHoles;
              for (let k = 0; k < 3; k++) {
                const tr = g.tray[k];
                if (!tr) continue;
                const cp = PIECES[tr.id];
                const rest = g.tray.filter((x, j) => x && j !== k).map(x => x.id);
                for (let r = 0; r <= 9 - cp.h; r++) for (let c = 0; c <= 9 - cp.wd; c++) {
                  if (!canPlace(g.board, cp.id, r, c)) continue;
                  let cVents = 0, cAxes = 0;
                  for (const [dr, dc] of cp.cells) {
                    const rr = r + dr, cc = c + dc, bx = ((rr / 3) | 0) * 3 + ((cc / 3) | 0);
                    cVents += vRow[rr] + vCol[cc] + vBox[bx];
                    cAxes += (vRow[rr] ? 1 : 0) + (vCol[cc] ? 1 : 0) + (vBox[bx] ? 1 : 0);
                  }
                  // Skip expensive checks if candidate cannot beat current bests or minHoles
                  if (cVents <= bestVents && cAxes <= bestAxes && minHoles === 0) continue;
                  const cb = g.board.slice();
                  for (const [dr, dc] of cp.cells) cb[(r + dr) * 9 + c + dc] = 1;
                  if (findClears(cb).length > 0) continue;
                  const cHoles = holesOf(cb);
                  if (cHoles > hHoles) continue;
                  if (rest.length > 0 && !jointlyPlaceable(cb, rest)) continue;
                  if (cHoles < minHoles) minHoles = cHoles;
                  if (cVents > bestVents) bestVents = cVents;
                  if (cAxes > bestAxes) bestAxes = cAxes;
                }
              }
              if (bestVents >= hVents + 3) missedVents3++;
              if (bestAxes >= hAxes + 3) missedAxes3++;
              if (hHoles > minHoles) extraHoles++;
            }
            applyMove(g, h.slot, h.r, h.c);
          }
          if (g.won) wins++;
        }
        return { nonClear, missedVents3, missedAxes3, extraHoles, wins };
      });
      const vRate = audit.missedVents3 / Math.max(1, audit.nonClear);
      const aRate = audit.missedAxes3 / Math.max(1, audit.nonClear);
      t.expect(audit.nonClear >= 500, `30-seed audit observed meaningful non-clearing turns (${audit.nonClear})`);
      t.expect(vRate <= 0.25 && aRate <= 0.25,
        `30-seed Springs findHint cuts non-aligned turns well below half: vents>=3=${audit.missedVents3}/${audit.nonClear} (${(100 * vRate).toFixed(1)}%), axes>=3=${audit.missedAxes3}/${audit.nonClear} (${(100 * aRate).toFixed(1)}%), wins=${audit.wins}/30`);
      t.equal(audit.extraHoles, 0, `30-seed Springs findHint creates 0 extra isolated holes (got ${audit.extraHoles})`);
    },
  },
  {
    name: 'W6-S3-04 (daily_doomed_zero_undo_hint_discloses_state_cleanly): doomed 0-undo Daily Hint discloses no-fit via toast/ARIA without spending Hint or forfeiting Pure Soak, while keeping playable Daily, Classic fallback & Springs 1-move win intact',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      // 1a. Daily Soak, Pure Soak eligible, unfinishable !allFit tray, undoLeft === 0 (undoStack non-empty):
      //     Trigger via real user input (H on desktop, #b-hint tap on mobile).
      await t.game('newGame', { mode: 'daily', date: '2026-12-21', seed: 21 });
      await t.game('setState', {
        board: alternatingBoard(),
        tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
        score: 2800,
        heat: 3,
        placed: 28,
        round: 10,
        undoLeft: 0,
        undosUsed: 0,
        hintsUsed: 0,
        hintRound: -1,
      });
      await p.evaluate(() => {
        S.undoStack = [snapshot()];
        hideToast(true);
        $('live').textContent = '';
        updateHud();
        dirty = true;
      });
      await t.waitFrames(2);

      if (mobile) {
        const box = await p.locator('#b-hint').boundingBox();
        t.expect(!!box && box.width >= 44 && box.height >= 44, 'mobile #b-hint >= 44x44');
        await t.tap([box.x + box.width / 2, box.y + box.height / 2]);
      } else {
        await p.focus('#cv');
        await p.keyboard.press('h');
      }
      await p.waitForFunction(() => $('toast').classList.contains('on') && !liveTimer && ($('live').textContent || '').includes('Pure Soak'), null, { timeout: 3000 });
      await t.waitFrames(2);

      const resZeroLeft = await p.evaluate(() => {
        const tr = $('toast').getBoundingClientRect();
        const b = LAY.board;
        return {
          pure: dailyPureEligible(),
          hintsUsed: S.hintsUsed,
          undosUsed: S.undosUsed,
          hintRound: S.hintRound,
          uiHint: UI.hint,
          toastOn: $('toast').classList.contains('on'),
          toastText: $('toast').textContent.replace(/\s+/g, ' ').trim(),
          toastOverflow: $('toast').scrollHeight > $('toast').clientHeight + 1 || $('toast').scrollWidth > $('toast').clientWidth + 1,
          toastOverlapsBoard: tr.bottom > b.gy + 2 && tr.top < b.gy + b.size - 2 && tr.right > b.gx + 2 && tr.left < b.gx + b.size - 2,
          live: $('live').textContent.trim(),
        };
      });
      await saveShot(t, 'daily-doomed-zero-undo-hint');
      await t.shot('w6-s3-04-daily-doomed-zero-undo-hint', { wait: false });

      t.equal([resZeroLeft.pure, resZeroLeft.hintsUsed, resZeroLeft.undosUsed, resZeroLeft.hintRound, resZeroLeft.uiHint],
        [true, 0, 0, -1, null],
        'Daily doomed undoLeft===0 Hint keeps Pure Soak eligible, hintsUsed=0, hintRound=-1, UI.hint=null');
      t.expect(resZeroLeft.toastOn && !resZeroLeft.toastOverflow && /No full-tray fit/i.test(resZeroLeft.toastText) && /Pure Soak stays eligible/i.test(resZeroLeft.toastText),
        `visible toast discloses unfinishable tray & Pure Soak safety: ${resZeroLeft.toastText}`);
      t.expect(/No full-tray sequence fits/i.test(resZeroLeft.live) && /Pure Soak is still eligible/i.test(resZeroLeft.live),
        `ARIA live region discloses unfinishable tray & Pure Soak safety: ${resZeroLeft.live}`);

      // 1b. Daily Soak, Pure Soak eligible, doomed L-cavity tray, undoLeft === 1 BUT undoStack === [] (empty stack -> undoAvail() === false):
      await t.game('setState', {
        board: lCavityBoard(),
        tray: [{ id: 'i2h' }, { id: 'i2v' }, null],
        score: 2900,
        placed: 30,
        round: 11,
        undoLeft: 1,
        undosUsed: 0,
        hintsUsed: 0,
        hintRound: -1,
      });
      await p.evaluate(() => { S.undoStack = []; hideToast(true); $('live').textContent = ''; updateHud(); });
      const resEmptyStack = await p.evaluate(() => {
        const ret = useHint();
        return {
          ret,
          pure: dailyPureEligible(),
          hintsUsed: S.hintsUsed,
          hintRound: S.hintRound,
          uiHint: UI.hint,
          toastText: $('toast').textContent.replace(/\s+/g, ' ').trim(),
        };
      });
      t.equal([resEmptyStack.ret.ok, !!resEmptyStack.ret.unfinishable, resEmptyStack.pure, resEmptyStack.hintsUsed, resEmptyStack.hintRound, resEmptyStack.uiHint],
        [false, true, true, 0, -1, null],
        'Daily doomed empty-undoStack Hint returns {ok:false, unfinishable:true} and protects Pure Soak');
      t.expect(/No full-tray fit/i.test(resEmptyStack.toastText) && /Pure Soak stays eligible/i.test(resEmptyStack.toastText),
        `empty-undoStack Daily toast discloses state: ${resEmptyStack.toastText}`);

      // 2. Positive control: playable (finishable) Daily tray with undoLeft === 0 STILL accepts Hint and forfeits Pure Soak!
      await t.game('setState', {
        board: EMPTY(),
        tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
        score: 2900,
        placed: 30,
        round: 12,
        undoLeft: 0,
        undosUsed: 0,
        hintsUsed: 0,
        hintRound: -1,
      });
      await p.evaluate(() => { S.undoStack = []; hideToast(true); updateHud(); });
      const resPlayable = await p.evaluate(() => {
        const ret = useHint();
        return { ok: ret.ok, pure: dailyPureEligible(), hintsUsed: S.hintsUsed, hasHint: !!UI.hint, toastText: $('toast').textContent.replace(/\s+/g, ' ').trim() };
      });
      t.equal([resPlayable.ok, resPlayable.pure, resPlayable.hintsUsed, resPlayable.hasHint], [true, false, 1, true],
        'playable Daily tray with 0 undos still accepts Hint and forfeits Pure Soak');
      t.expect(/Pure Soak forfeited/i.test(resPlayable.toastText), `playable Daily Hint shows forfeiture toast: ${resPlayable.toastText}`);

      // 3. Positive control: Classic doomed 0-undo tray still provides fallback placement AND discloses no full-tray fit!
      await t.game('newGame', { mode: 'classic', seed: 22 });
      await t.game('setState', {
        board: lCavityBoard(),
        tray: [{ id: 'i2h' }, { id: 'i2v' }, null],
        score: 400,
        round: 4,
        undoLeft: 0,
        hintRound: -1,
      });
      await p.evaluate(() => { S.undoStack = []; hideToast(true); updateHud(); });
      const resClassic = await p.evaluate(() => {
        const ret = useHint();
        return { ok: ret.ok, hasHint: !!UI.hint, toastText: $('toast').textContent.replace(/\s+/g, ' ').trim() };
      });
      t.equal([resClassic.ok, resClassic.hasHint], [true, true], 'Classic doomed 0-undo tray still shows fallback placement');
      t.expect(/No full-tray fit/i.test(resClassic.toastText), `Classic doomed 0-undo tray discloses no-fit toast: ${resClassic.toastText}`);

      // 4. Positive control: Springs 46/47 !allFit 0-undo tray with immediate 1-move win recommends the win!
      await t.game('newGame', { mode: 'springs', seed: 23 });
      const winBoard = alternatingBoard();
      for (let c = 0; c < 8; c++) winBoard[c] = c === 4 ? 8 : 1;
      winBoard[8] = 0;
      await t.game('setState', {
        board: winBoard,
        tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
        springs: 46,
        score: 4200,
        round: 22,
        undoLeft: 0,
        hintRound: -1,
        hintsUsed: 0,
      });
      await p.evaluate(() => { S.undoStack = []; hideToast(true); updateHud(); });
      const resWin = await p.evaluate(() => useHint());
      t.equal([resWin.ok, resWin.wins, resWin.r, resWin.c], [true, true, 0, 8],
        'Springs 46/47 0-undo !allFit tray still recommends immediate 1-move winning placement');
    },
  },
];
