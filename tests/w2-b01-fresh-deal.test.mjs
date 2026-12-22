// WF-7 W2-B01 (W1-S2-01 / W1-S1-05 / W1-S3-01 / W1-S4-01 / W1-S5-07 / W6-S6-06 / W6-S1-08 / W6-S2-10 / W6-S3-01 / W6-S5-15):
// Fresh zero-fit tray rescue (CD-WF1-05 / Owner Decision 72):
// - Daily isolated deterministic side stream (date, round, post-draw rng) + fitting fallback; main rng & ordinary deals untouched
// - Classic & Springs >= max(tries, 4) zero-fit rescue + deterministic fitting fallback; joint-fit budget & weights unchanged
// - Spent trays (481 pressure loss), full boards, 47th-vent win-before-deal, and all 24 Trail queues untouched
// - Help copy, Undo/resume replay, audio cues, and dated move-219 exact fixture

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const R = loadRules();

const EMPTY = () => new Array(81).fill(0);
const CHECKER_STR = '103050103050103050103050103050103050103050103050103050103050103050103050103050103';
const CHECKER = CHECKER_STR.split('').map(Number);
const MOVE219_BOARD = '000655555440600000044122000044255200004422666006420006306120616000055550220440040'.split('').map(Number);

function nextMulberry(state) {
  let a = (state + 0x6D2B79F5) >>> 0;
  return a;
}
function rngStepsBetween(start, end, max = 64) {
  let s = start >>> 0;
  for (let k = 0; k <= max; k++) {
    if (s === (end >>> 0)) return k;
    s = nextMulberry(s);
  }
  return -1;
}

export const tests = [
  {
    name: 'W1-S2-01 Daily 80-seed isolated side-stream rescue, exact seed-2 postRng, multi-family rescue, repeatability, giant cap & rejoin',
    node: true,
    async run(t) {
      let noneFit = 0, rngDiverged = 0, ordinaryDiverged = 0, repeatMismatch = 0, rejoinMismatch = 0, multiGiant = 0, rescuedCount = 0;
      let seed2OpenRng = null, seed2OccRng = null;

      for (let seed = 1; seed <= 80; seed++) {
        const mk = (board) => Object.assign(R.freshGame('daily'), { daily: '2026-12-14', rng: seed, round: 12, diff: 'standard', board: board.slice() });
        const emptyA = mk(EMPTY()), occA = mk(CHECKER), occB = mk(CHECKER);
        R.dealTray(emptyA);
        R.dealTray(occA);
        R.dealTray(occB);

        const openIds = emptyA.tray.map(x => x.id);
        const occIds = occA.tray.map(x => x.id);
        const openHadFit = emptyA.tray.some(x => R.fitsAnywhere(CHECKER, x.id));
        const occHasFit = occA.tray.some(x => R.fitsAnywhere(CHECKER, x.id));

        if (!occHasFit) noneFit++;
        if (emptyA.rng !== occA.rng) rngDiverged++;
        if (openHadFit && openIds.join(',') !== occIds.join(',')) ordinaryDiverged++;
        if (!openHadFit) rescuedCount++;
        if (occIds.join(',') !== occB.tray.map(x => x.id).join(',') || occA.rng !== occB.rng) repeatMismatch++;
        if (occA.tray.filter(x => R.PIECES[x.id].n >= 5).length > 1) multiGiant++;

        if (seed === 2) { seed2OpenRng = emptyA.rng; seed2OccRng = occA.rng; }

        // Equalize boards back to open and compare following ordinary round
        emptyA.board = EMPTY();
        occA.board = EMPTY();
        R.dealTray(emptyA);
        R.dealTray(occA);
        if (emptyA.tray.map(x => x.id).join(',') !== occA.tray.map(x => x.id).join(',') || emptyA.rng !== occA.rng) {
          rejoinMismatch++;
        }
      }

      t.equal(noneFit, 0, 'all 80 stressed Daily deals have a legal move (o1)');
      t.equal(rngDiverged, 0, '0/80 main RNG divergence between open and checkerboard Daily boards');
      t.equal(ordinaryDiverged, 0, 'every originally playable Daily tray stays exact');
      t.expect(rescuedCount >= 60, 'actually exercised fresh zero-fit rescues (' + rescuedCount + '/80)');
      t.equal(repeatMismatch, 0, 'every rescued Daily tray repeats deterministically');
      t.equal(rejoinMismatch, 0, 'subsequent ordinary Daily round rejoins 80/80 identically');
      t.equal(multiGiant, 0, 'early/mid Daily giant cap (<=1 giant) stays intact through rescue');
      t.equal(seed2OpenRng, 1199730145, 'seed 2 open post-draw RNG matches reference 1199730145');
      t.equal(seed2OccRng, 1199730145, 'seed 2 rescued post-draw RNG matches reference 1199730145');

      // Multi-family fitting board: rescue should pick naturally among fitting families (not only o1)
      const multiBoard = new Array(81).fill(1);
      // Carve a 2x2 pocket at (0,0)-(1,1) so o1, i2h, i2v, c3*, o4 all fit (but 5-cell & 3-long shapes do not)
      for (const i of [0, 1, 9, 10]) multiBoard[i] = 0;
      const rescuedSet = new Set();
      for (let seed = 1; seed <= 80; seed++) {
        const e = Object.assign(R.freshGame('daily'), { daily: '2026-12-14', rng: seed, round: 73, board: EMPTY() });
        const m = Object.assign(R.freshGame('daily'), { daily: '2026-12-14', rng: seed, round: 73, board: multiBoard.slice() });
        R.dealTray(e); R.dealTray(m);
        t.equal(m.rng, e.rng, 'multi-family Daily rescue preserves main RNG (seed ' + seed + ')');
        t.expect(m.tray.some(x => R.fitsAnywhere(multiBoard, x.id)), 'multi-family Daily has a fit (seed ' + seed + ')');
        if (!e.tray.some(x => R.fitsAnywhere(multiBoard, x.id))) {
          for (const x of m.tray) if (R.fitsAnywhere(multiBoard, x.id)) rescuedSet.add(x.id);
        }
      }
      t.expect(rescuedSet.size >= 3, 'multi-family rescue selects across fitting families: ' + [...rescuedSet].join(','));

      // Genuine full board: 0 empty cells -> no invented move, checkEnd loses cleanly
      const fullDaily = Object.assign(R.freshGame('daily'), { daily: '2026-12-14', rng: 2, round: 12, board: new Array(81).fill(1) });
      R.dealTray(fullDaily);
      t.equal(fullDaily.tray.some(x => R.fitsAnywhere(fullDaily.board, x.id)), false, 'genuinely full Daily board invents no move');
      t.equal(fullDaily.rng, 1199730145, 'genuinely full Daily board still leaves main RNG intact');
    },
  },
  {
    name: 'W1-S2-01 thermal-dated-move-219: Daily 2026-12-14 round 73 exact move, crowded rescue, main RNG 2581239891 & next open tray c3b,r6h,r6h -> 3780970034',
    node: true,
    async run(t) {
      const mkOpen = () => Object.assign(R.freshGame('daily'), {
        daily: '2026-12-14', round: 73, rng: 1381509748, score: 5772, heat: 4, placed: 218,
        board: EMPTY(), tray: [null, null, { id: 'r6v' }],
      });
      const mkCrowded = () => Object.assign(R.freshGame('daily'), {
        daily: '2026-12-14', round: 73, rng: 1381509748, score: 5772, heat: 4, placed: 218,
        board: MOVE219_BOARD.slice(), tray: [null, null, { id: 'r6v' }],
      });
      const open = mkOpen(), c1 = mkCrowded(), c2 = mkCrowded();
      const ro = R.applyMove(open, 2, 1, 7);
      const r1 = R.applyMove(c1, 2, 1, 7);
      const r2 = R.applyMove(c2, 2, 1, 7);

      t.expect(ro.ok && r1.ok && r2.ok, 'r6v@1,7 legal on open and crowded boards');
      t.equal(open.score, 5778, 'open reaches 5778');
      t.equal(c1.score, 5778, 'crowded reaches 5778');
      t.equal(open.tray.map(x => x.id), ['i5v', 'o9', 'v5a'], 'open ordinary draw i5v,o9,v5a intact');
      t.equal(open.rng, 2581239891, 'open leaves RNG 2581239891');
      t.equal(c1.rng, 2581239891, 'crowded rescue leaves identical main RNG 2581239891');
      t.equal(c1.over, false, 'crowded branch is NOT over after fresh rescue');
      t.expect(c1.tray.some(x => R.fitsAnywhere(c1.board, x.id)), 'crowded branch has at least one legal reply: ' + c1.tray.map(x => x.id).join(','));
      t.equal(c1.tray.map(x => x.id), c2.tray.map(x => x.id), 'crowded rescue repeats identically');

      // Next ordinary draw on open boards agrees for both
      open.board = EMPTY();
      c1.board = EMPTY();
      R.dealTray(open);
      R.dealTray(c1);
      t.equal(open.tray.map(x => x.id), ['c3b', 'r6h', 'r6h'], 'next open draw c3b,r6h,r6h');
      t.equal(open.rng, 3780970034, 'next open draw leaves 3780970034');
      t.equal(c1.tray.map(x => x.id), ['c3b', 'r6h', 'r6h'], 'crowded branch rejoins next open draw c3b,r6h,r6h');
      t.equal(c1.rng, 3780970034, 'crowded branch rejoins RNG 3780970034');
    },
  },
  {
    name: 'W1-S2-01 Classic & Springs all difficulties 80-seed fresh rescue, >=max(tries,4) floor, joint-fit budget preserved, post-vent applyMove, 47th-vent win & full-board loss',
    node: true,
    async run(t) {
      // 1. 80 seeds across all 3 difficulties for Classic & Springs on checkerboard
      for (const mode of ['classic', 'springs']) {
        for (const diff of ['relaxed', 'standard', 'master']) {
          let noneFit = 0;
          for (let seed = 1; seed <= 80; seed++) {
            const g = Object.assign(R.freshGame(mode), { rng: seed, round: 12, diff, board: CHECKER.slice(), score: mode === 'classic' ? 8000 : 0, springs: mode === 'springs' ? 40 : 0 });
            R.dealTray(g);
            if (!g.tray.some(x => R.fitsAnywhere(g.board, x.id))) noneFit++;
          }
          t.equal(noneFit, 0, mode + '/' + diff + ': 0/80 fresh zero-fit deals');
        }
      }

      // 2. Worked applyMove case: round 12, RNG 2, Standard, even indices occupied except 0 -> place sole remaining slot 2 o1 at (0,0)
      const evenExcept0 = Array.from({ length: 81 }, (_, i) => (i > 0 && i % 2 === 0 ? 1 : 0));
      for (const mode of ['classic', 'springs']) {
        const g = Object.assign(R.freshGame(mode), {
          rng: 2, round: 12, diff: 'standard', board: evenExcept0.slice(),
          tray: [null, null, { id: 'o1' }], springs: mode === 'springs' ? 10 : 0,
        });
        const res = R.applyMove(g, 2, 0, 0);
        t.expect(res.ok && res.newRound, mode + ': placed o1@(0,0) and dealt fresh round');
        t.equal(g.over, false, mode + ': fresh refill after applyMove (and Springs spawnVent) is NOT over');
        t.expect(g.tray.some(x => R.fitsAnywhere(g.board, x.id)), mode + ': fresh refill has legal placement on post-spawn board');
      }

      // 3. Prove >= max(tries, 4) rescue attempts precede fallback when baseline tries < 4 (e.g. Standard/Master at score 8000 where tries === 1),
      // while joint-fit budget stays equal to tries (1, NOT inflated to 4)!
      let verifiedExhausted = 0;
      for (let seed = 1; seed <= 200 && verifiedExhausted < 10; seed++) {
        // Check if initial 3 draws + next 4 draws contain zero o1 (pure weighted draws at score 8000 Master, tries = 1)
        const probe = Object.assign(R.freshGame('classic'), { rng: seed, diff: 'master', score: 8000 });
        const raw7 = Array.from({ length: 7 }, () => R.pickPiece(probe));
        if (raw7.includes('o1')) continue;
        // Now run dealTray on checkerboard (only o1 fits):
        // Expected rand() calls: 3 (initial) + 4 (rescueTries=max(1,4)) + 0 (fitIds=['o1'] len 1) + 1 (joint-fit tries=1) = 8 calls!
        const g = Object.assign(R.freshGame('classic'), { rng: seed, diff: 'master', score: 8000, board: CHECKER.slice() });
        R.dealTray(g);
        const steps = rngStepsBetween(seed, g.rng, 32);
        t.expect(g.tray.some(x => x.id === 'o1'), 'seed ' + seed + ': fallback inserted o1 after 4 failed rescue tries');
        t.equal(steps, 8, 'seed ' + seed + ': exact RNG steps = 3 initial + 4 rescueTries + 1 joint-fit try (tries=1 unchanged)');
        verifiedExhausted++;
      }
      t.expect(verifiedExhausted >= 5, 'verified >=5 exhausted high-pressure deals (' + verifiedExhausted + ')');

      // 4. Multi-piece joint fit requiring a clear first still works & stays playable
      const clearBoard = CHECKER.slice();
      for (let c = 0; c < 8; c++) clearBoard[c] = 1; // Row 0 filled except (0,8)
      clearBoard[8] = 0; clearBoard[9] = 0; clearBoard[10] = 0; // (1,0) and (1,1) open so clearing Row 0 unlocks a 2x2 at (0,0)-(1,1)
      t.equal(R.findClears(clearBoard).length, 0, 'joint-clear fixture has 0 pre-clears');
      t.equal(R.fitsAnywhere(clearBoard, 'o4'), false, 'o4 does not fit until Row 0 clears');
      t.equal(R.jointlyPlaceable(clearBoard, ['o1', 'o4', 'i2h']), true, 'jointlyPlaceable finds multi-piece clear-then-fit route');

      // 5. Genuinely full board loses cleanly in Classic and Springs
      for (const mode of ['classic', 'springs']) {
        const g = Object.assign(R.freshGame(mode), { rng: 2, diff: 'standard', board: new Array(81).fill(1) });
        R.dealTray(g);
        t.equal(g.tray.some(x => R.fitsAnywhere(g.board, x.id)), false, mode + ': full board invents no move');
      }

      // 6. Springs 47th vent wins BEFORE any spawn or deal
      const winBoard = EMPTY();
      for (let c = 1; c < 9; c++) winBoard[c] = 1;
      winBoard[4] = 8;
      const gWin = Object.assign(R.freshGame('springs'), { rng: 7, springs: 46, round: 25, board: winBoard, tray: [null, null, { id: 'o1' }] });
      const rWin = R.applyMove(gWin, 2, 0, 0);
      t.expect(rWin.ok && gWin.won && gWin.over, '47th vent wins immediately');
      t.equal(rWin.newRound, false, '47th vent wins before dealing');
      t.equal(rWin.ventsSpawned.length, 0, '47th vent wins before spawning');

      // 7. Heat chain (< 8: 6 -> +2, 7 -> +2, 8 -> +1 per W6-S3-03 / CD-WF1-04) & Springs fatigue onset
      for (const mode of ['classic', 'daily']) {
        for (const [h0, expDelta] of [[6, 2], [7, 2], [8, 1]]) {
          const g = R.freshGame(mode);
          g.board = EMPTY(); for (let c = 1; c < 9; c++) g.board[c] = 1; g.board[80] = 2;
          g.tray = [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }]; g.heat = h0; g.clearRun = 1;
          R.applyMove(g, 0, 0, 0);
          t.equal(g.heat - h0, expDelta, mode + ' chain clear from heat ' + h0 + ' adds +' + expDelta);
        }
      }
      for (const diff of ['relaxed', 'standard', 'master']) {
        const onset = diff === 'master' ? 34 : 30;
        const draws = (round, activeVents) => {
          const g = Object.assign(R.freshGame('springs'), { diff, springs: 10, round, rng: 12345 });
          for (let i = 0; i < activeVents; i++) g.board[i * 2] = 8;
          return Array.from({ length: 80 }, () => R.pickPiece(g)).join(',');
        };
        t.equal(draws(onset - 2, 2), draws(onset - 1, 2), 'Springs ' + diff + ' round ' + (onset - 2) + ' === round ' + (onset - 1));
        t.expect(draws(onset - 1, 2) !== draws(onset, 2), 'Springs ' + diff + ' fatigue begins at round ' + onset);
        t.equal(draws(onset - 1, 2), draws(onset - 1, 6), 'Springs ' + diff + ' round ' + (onset - 1) + ' independent of active vents');
        t.equal(draws(onset, 2), draws(onset, 6), 'Springs ' + diff + ' round ' + onset + ' independent of active vents');
      }

      // 8. All 24 Spring Trail authored solutions replay unchanged (no Trail rescue)
      const sol = JSON.parse(fs.readFileSync(path.join(ROOT, 'tools', 'solutions.json'), 'utf8'));
      let solved = 0;
      for (const L of R.LEVELS) {
        const g = R.setupGame(Object.assign(R.freshGame('trail'), { rng: 1 }), { level: L.id });
        for (const [pid, r, c] of sol[L.id].solution) {
          const slot = g.tray.findIndex(x => x && x.id === pid);
          t.expect(slot >= 0 && R.applyMove(g, slot, r, c).ok, L.id + ': replay ' + pid + '@' + r + ',' + c);
        }
        t.expect(g.won, L.id + ': solved');
        solved++;
      }
      t.equal(solved, 24, 'all 24 authored Trail solutions intact');
    },
  },
  {
    name: 'W1-S2-01 browser E2E: move-219 Undo/resume/audio, pressure spent-tray loss at 481, Trail exhausted loss & Help exception copy',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);

      // 1. Live move-219 in browser: place r6v@(1,7) -> rescued -> check cues (deal, NO over) -> Undo -> save & reload -> resume -> replay identical rescued tray & RNG!
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        daily: '2026-12-14', round: 73, refilledRound: 73, rng: 1381509748,
        score: 5772, heat: 4, placed: 218, undoLeft: 1, undosUsed: 0, hintsUsed: 0,
        board: MOVE219_BOARD.slice(), tray: [null, null, { id: 'r6v' }],
      });
      await t.game('act', 'clearCues');
      const r1 = await t.game('act', 'place', 2, 1, 7);
      t.expect(r1.ok, 'placed r6v@(1,7) on live Daily');
      const s1 = await t.state();
      const cues1 = await t.game('act', 'cues');
      t.equal([s1.score, s1.over, s1.rng], [5778, false, 2581239891], 'live crowded move-219 rescued with score 5778, not over, RNG 2581239891');
      t.expect(s1.fits.some(Boolean), 'live rescued tray has legal placement: ' + JSON.stringify(s1.tray));
      t.expect(cues1.includes('deal') && !cues1.includes('over'), 'rescue emits deal cue and no premature over cue: ' + JSON.stringify(cues1));
      const rescuedIds = s1.tray.map(x => x.id);

      // Undo across refill, save & reload, resume, and replay exact move -> identical rescued tray & main RNG!
      const ur = await t.game('act', 'undo');
      t.expect(ur.ok, 'Undo across rescued refill succeeded');
      const afterUndo = await t.state();
      t.equal([afterUndo.score, afterUndo.round, afterUndo.rng], [5772, 73, 1381509748], 'pre-refill state restored');
      await p.click('#b-pause'); await p.click('#b-quit');
      await t.reload();
      await p.evaluate(() => { newGame({ mode: 'daily', date: '2026-12-14', resume: true }); });
      const resumed = await t.state();
      t.equal([resumed.score, resumed.round, resumed.rng], [5772, 73, 1381509748], 'resumed pre-refill Daily state');
      const r2 = await t.game('act', 'place', 2, 1, 7);
      t.expect(r2.ok, 'replayed r6v@(1,7) after Undo and resume');
      const s2 = await t.state();
      t.equal(s2.tray.map(x => x.id), rescuedIds, 'replayed rescue tray identical across Undo and resume');
      t.equal(s2.rng, 2581239891, 'replayed main RNG identical across Undo and resume');

      // 2. Pressure trial (partly spent tray): Classic alternating board, 480 score, 40 placements, o1/o4/i2h, 1 Undo -> drop o1@(0,1) -> STILL ends at 481 with 1 Undo!
      await t.game('newGame', { mode: 'classic', seed: 10 });
      await t.game('act', 'hideToast');
      const alt = Array.from({ length: 81 }, (_, i) => (i % 2 === 0 ? 1 : 0));
      await t.game('setState', {
        board: alt, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 480, placed: 40, groups: 12, heat: 3, undoLeft: 1, undosUsed: 0,
      });
      const pr = await t.game('act', 'place', 0, 0, 1);
      t.expect(pr.ok, 'placed pressure singleton o1@(0,1)');
      const sp = await t.state();
      t.equal([sp.score, sp.placed, sp.over, sp.won, sp.undoLeft], [481, 41, true, false, 1], 'partly spent pressure tray STILL loses at 481 with 1 Undo');
      t.equal(sp.tray.map(x => (x ? x.id : null)), [null, 'o4', 'i2h'], 'blocked o4 and i2h remain untouched');

      // 3. Trail fixed last tray exhausted without solving -> ends cleanly with no extra piece
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('setState', { tray: [{ id: 'o1' }, null, null], queue: [], goal: 'lines:99' });
      const tr = await t.game('act', 'place', 0, 0, 0);
      t.expect(tr.ok, 'placed last Trail piece');
      const st = await t.state();
      t.equal([st.over, st.won, st.tray.filter(Boolean).length, st.queue.length], [true, false, 0, 0], 'Trail ends with fixed queue exhausted and no extra piece');

      // 4. Help explains the limited Daily redraw exception cleanly (no internal jargon)
      await t.game('scene', 'help');
      const helpTxt = await p.textContent('#sc-help');
      t.expect(/redrawing a fresh tray only if none of its three pieces can fit/i.test(helpTxt), 'Help explains the limited Daily fresh zero-fit redraw exception: ' + helpTxt);
      t.expect(/without shifting later trays/i.test(helpTxt), 'Help notes later trays stay aligned');
      t.expect(!/PRNG|CD-WF|decision 72|side stream/i.test(helpTxt), 'Help contains zero internal spec/balance jargon');
    },
  },
];
