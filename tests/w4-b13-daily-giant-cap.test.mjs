// WF-7 W4-B13 (W6-S3-02 / thermal-giant-exhaustion):
// Complete the early/mid Daily Soak giant (5+ cell) cap deterministically on 8-attempt exhaustion:
// - Independent of board, consuming zero extra main g.rng values, applied before fresh zero-fit rescue
// - Exact 2027-02-05 round 41 -> 42 fixture (RNG 1772742221 -> 445129684; next open r6h,c3b,i2v @ 1013024157)
// - Full 2025-2028 calendar scan (105,192 capped trays): 0 multi-giant trays, 105,168 conforming trays
//   byte-identical to original dealer, exact 24 cap-exhaustion fixes separated from zero-fit exceptions,
//   and step 5 (tray 73+) remaining uncapped.

import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const R = loadRules(path.resolve(HERE, '..', 'index.html'));

const FIXTURE_DATE = '2027-02-05';
const FIXTURE_BOARD_STR = '020500050020240050000300052000200050000200050000200000000000043222400044222440004';
const FIXTURE_BOARD = [...FIXTURE_BOARD_STR].map(Number);
const EMPTY = () => new Array(81).fill(0);
const CHECKER = Array.from({ length: 81 }, (_, i) => (i % 2 === 0 ? 1 : 0));

// Exact pre-W6-S3-02 Daily ordinary dealer (3 draws + 8-try giant cap without exhaustion fallback, no rescue).
function originalDailyDeal(g) {
  g.tray = [0, 1, 2].map(() => ({ id: R.pickPiece(g) }));
  if (R.dailyPressureStep(g.round || 0) < 5) {
    let giants = 0;
    for (let k = 0; k < 3; k++) {
      if (R.PIECES[g.tray[k].id].n >= 5 && ++giants > 1) {
        for (let tr = 0; tr < 8; tr++) {
          const nid = R.pickPiece(g);
          if (R.PIECES[nid].n < 5) { g.tray[k] = { id: nid }; break; }
        }
      }
    }
  }
  g.round++;
}

async function writeTrace(t, name, data) {
  const dir = t.shotDir || path.resolve(HERE, '..', 'screenshots', t.milestone || 'latest', 'node');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

export const tests = [
  {
    name: 'W6-S3-02 thermal-giant-exhaustion (Node): 2027-02-05 fixture, 2025-2028 calendar diff, zero-fit separation & step-5 parity',
    node: true,
    async run(t) {
      // 1. Exact 2027-02-05 pre-draw round 41, RNG 1772742221, 122 placements, slot 1 i3v -> place at (3,8).
      const g = Object.assign(R.freshGame('daily'), {
        daily: FIXTURE_DATE, round: 41, rng: 1772742221, placed: 122,
        board: FIXTURE_BOARD.slice(), tray: [null, { id: 'i3v' }, null],
      });
      const res = R.applyMove(g, 1, 3, 8);
      t.expect(res.ok && res.newRound, 'i3v@(3,8) places legally and deals round 42');
      t.equal(g.placed, 123, 'placement counter advances to 123');
      t.equal(g.round, 42, 'crowded control reaches round 42');
      t.equal(g.rng, 445129684, 'crowded control leaves exact RNG 445129684');
      t.equal(g.over, false, 'crowded control stays alive');

      // Open board control at exact same draw
      const open = Object.assign(R.freshGame('daily'), {
        daily: FIXTURE_DATE, round: 41, rng: 1772742221, board: EMPTY(),
      });
      R.dealTray(open);
      t.equal(open.round, 42, 'open control reaches round 42');
      t.equal(open.rng, 445129684, 'open control leaves exact RNG 445129684');

      // Third distinct playable board control (arbitrary corner stone) proving board independence
      const altBoard = EMPTY();
      altBoard[0] = 7; altBoard[80] = 7;
      const alt = Object.assign(R.freshGame('daily'), {
        daily: FIXTURE_DATE, round: 41, rng: 1772742221, board: altBoard,
      });
      R.dealTray(alt);

      const gIds = g.tray.map(x => x.id);
      const openIds = open.tray.map(x => x.id);
      const altIds = alt.tray.map(x => x.id);
      const gGiants = gIds.filter(id => R.PIECES[id].n >= 5).length;

      t.equal(gIds, openIds, 'crowded and open controls deal identical ordered tray at round 42: ' + gIds.join(','));
      t.equal(altIds, openIds, 'alternate playable board deals identical ordered tray: ' + altIds.join(','));
      t.equal(gIds.slice(0, 2), ['j4b', 'i5h'], 'non-overflowing slots 0-1 stay j4b,i5h');
      t.expect(R.PIECES[gIds[2]].n < 5, 'exhausted slot 2 becomes a <5-cell piece: ' + gIds[2] + ' (n=' + R.PIECES[gIds[2]].n + ')');
      t.expect(gGiants <= 1, 'at most one giant (>=5 cells) in round 42 tray: ' + gIds.join(','));
      t.expect(gIds.every(id => R.fitsAnywhere(g.board, id)), 'all three pieces fit on crowded board without rescue');

      // Next open draw from round 42 RNG 445129684 stays r6h,c3b,i2v at 1013024157
      R.dealTray(open);
      g.board = EMPTY();
      R.dealTray(g);
      t.equal(open.tray.map(x => x.id), ['r6h', 'c3b', 'i2v'], 'next open draw remains r6h,c3b,i2v');
      t.equal(open.rng, 1013024157, 'next open draw remains at RNG 1013024157');
      t.equal(g.tray.map(x => x.id), ['r6h', 'c3b', 'i2v'], 'crowded branch rejoins next open draw r6h,c3b,i2v');
      t.equal(g.rng, 1013024157, 'crowded branch rejoins next open RNG 1013024157');

      // 2. Full 2025-2028 calendar scan (trays 1-72) diffed against original pre-fix dealer
      let scanned = 0, multiGiantAfter = 0, conformingChanged = 0, rngDiffs = 0;
      let step5Total = 0, step5MultiOrig = 0, step5MultiNew = 0, step5Diffs = 0;
      const capExhaustionDiffs = [];

      const start = new Date(Date.UTC(2025, 0, 1));
      const end = new Date(Date.UTC(2028, 11, 31));
      for (let d = new Date(start); d <= end; d.setUTCDate(d.getUTCDate() + 1)) {
        const iso = d.toISOString().slice(0, 10);
        const cur = Object.assign(R.freshGame('daily'), { daily: iso, rng: R.dateSeed(iso) });
        const ref = Object.assign(R.freshGame('daily'), { daily: iso, rng: R.dateSeed(iso) });
        R.setupGame(cur, {});
        // Mirror setupGame's 8 opening tufa + era on ref, then call originalDailyDeal for tray 1
        ref.era = R.dateSeed(iso) % R.ERAS.length;
        let placed = 0, guard = 0;
        while (placed < 8 && guard++ < 200) {
          const idx = Math.floor(((ref.rng = (ref.rng + 0x6D2B79F5) >>> 0), (() => {
            let x = Math.imul(ref.rng ^ (ref.rng >>> 15), ref.rng | 1);
            x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
            return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
          })()) * 81);
          if (ref.board[idx]) continue;
          ref.board[idx] = 7;
          if (R.findClears(ref.board).length) { ref.board[idx] = 0; continue; }
          placed++;
        }
        originalDailyDeal(ref);

        for (let tr = 1; tr <= 72; tr++) {
          const preRound = tr - 1;
          const preRng = cur.rng; // recorded for tr > 1 before deal; for tr === 1 not needed since 0 exhaustions at round 0
          if (tr > 1) {
            R.dealTray(cur);
            originalDailyDeal(ref);
          }
          scanned++;
          const curIds = cur.tray.map(x => x.id);
          const refIds = ref.tray.map(x => x.id);
          const curGiants = curIds.filter(id => R.PIECES[id].n >= 5).length;
          const refGiants = refIds.filter(id => R.PIECES[id].n >= 5).length;

          if (curGiants > 1) multiGiantAfter++;
          if (cur.rng !== ref.rng) rngDiffs++;
          if (refGiants <= 1) {
            if (curIds.join(',') !== refIds.join(',')) conformingChanged++;
          } else {
            capExhaustionDiffs.push({
              date: iso, trayNum: tr, preRound, preRng, postRng: cur.rng,
              orig: refIds, fixed: curIds, curGiants,
            });
          }
        }

        // Step 5 (tray 73, round 72 -> 73): must remain uncapped and identical to original dealer
        R.dealTray(cur);
        originalDailyDeal(ref);
        step5Total++;
        const s5Cur = cur.tray.map(x => x.id);
        const s5Ref = ref.tray.map(x => x.id);
        if (s5Ref.filter(id => R.PIECES[id].n >= 5).length > 1) step5MultiOrig++;
        if (s5Cur.filter(id => R.PIECES[id].n >= 5).length > 1) step5MultiNew++;
        if (s5Cur.join(',') !== s5Ref.join(',') || cur.rng !== ref.rng) step5Diffs++;
      }

      t.equal(scanned, 105192, 'scanned all 1,461 dates x 72 capped trays (105,192)');
      t.equal(multiGiantAfter, 0, 'zero capped trays have >1 giant (>=5 cells)');
      t.equal(capExhaustionDiffs.length, 24, 'identified all 24 original cap-exhaustion trays');
      t.equal(conformingChanged, 0, 'all 105,168 previously conforming trays stay byte-identical');
      t.equal(rngDiffs, 0, '0/105,192 post-draw main RNG divergences from original dealer');
      t.equal(step5Diffs, 0, 'step 5 (tray 73) stays 100% identical to original dealer');
      t.equal(step5MultiNew, step5MultiOrig, 'step 5 remains uncapped (' + step5MultiNew + ' multi-giant trays)');
      t.expect(step5MultiNew > 500, 'step 5 actually produces uncapped multi-giant trays (' + step5MultiNew + '/' + step5Total + ')');

      // 3. Separate cap exhaustion from zero-fit exceptions across all 24 exhaustion draws on a checkerboard board
      let zeroFitFailures = 0, zeroFitRngDiffs = 0, zeroFitMultiGiants = 0, zeroFitRescued = 0, zeroFitRejoinDiffs = 0;
      for (const hit of capExhaustionDiffs) {
        const oHit = Object.assign(R.freshGame('daily'), { daily: hit.date, round: hit.preRound, rng: hit.preRng, board: EMPTY() });
        const cHit = Object.assign(R.freshGame('daily'), { daily: hit.date, round: hit.preRound, rng: hit.preRng, board: CHECKER.slice() });
        R.dealTray(oHit);
        R.dealTray(cHit);
        if (cHit.rng !== oHit.rng || cHit.rng !== hit.postRng) zeroFitRngDiffs++;
        if (!cHit.tray.some(x => R.fitsAnywhere(CHECKER, x.id))) zeroFitFailures++;
        if (cHit.tray.filter(x => R.PIECES[x.id].n >= 5).length > 1) zeroFitMultiGiants++;
        if (!oHit.tray.some(x => R.fitsAnywhere(CHECKER, x.id))) zeroFitRescued++;
        oHit.board = EMPTY(); cHit.board = EMPTY();
        R.dealTray(oHit); R.dealTray(cHit);
        if (oHit.tray.map(x => x.id).join(',') !== cHit.tray.map(x => x.id).join(',') || oHit.rng !== cHit.rng) {
          zeroFitRejoinDiffs++;
        }
      }
      t.equal(zeroFitFailures, 0, 'all 24 cap-exhaustion trays on checkerboard still guarantee a legal move');
      t.equal(zeroFitRngDiffs, 0, '0/24 main RNG divergence when cap exhaustion meets zero-fit rescue');
      t.equal(zeroFitMultiGiants, 0, '0/24 multi-giant trays after cap exhaustion + zero-fit rescue');
      t.expect(zeroFitRescued >= 15, 'exercised combined cap-exhaustion + zero-fit rescue (' + zeroFitRescued + '/24)');
      t.equal(zeroFitRejoinDiffs, 0, 'all 24 combined cap-exhaustion + zero-fit branches rejoin next open draw identically');

      await writeTrace(t, 'w4-b13-giant-cap-node', {
        fixture: { date: FIXTURE_DATE, preRound: 41, preRng: 1772742221, postRound: 42, postRng: 445129684, tray: openIds, nextTray: open.tray.map(x => x.id), nextRng: open.rng },
        scan: { scanned, multiGiantAfter, conformingChanged, rngDiffs, capExhaustionCount: capExhaustionDiffs.length, step5Total, step5MultiOrig, step5MultiNew, step5Diffs },
        zeroFitSeparation: { tested: capExhaustionDiffs.length, zeroFitRescued, zeroFitFailures, zeroFitRngDiffs, zeroFitMultiGiants, zeroFitRejoinDiffs },
        capExhaustionDiffs,
      });
    },
  },
  {
    name: 'W6-S3-02 thermal-giant-exhaustion (Browser E2E): live Daily 2027-02-05 placement 123 deals <=1 giant matching open control and replays across Undo',
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'daily', date: FIXTURE_DATE });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        daily: FIXTURE_DATE, round: 41, refilledRound: 41, rng: 1772742221,
        placed: 122, undoLeft: 1, undosUsed: 0, hintsUsed: 0,
        board: FIXTURE_BOARD.slice(), tray: [null, { id: 'i3v' }, null],
      });

      const placedRes = await t.game('act', 'place', 1, 3, 8);
      t.expect(placedRes.ok, 'placed i3v@(3,8) in live Daily browser session');
      const liveState = await t.state();
      const liveIds = liveState.tray.map(x => x && x.id);
      const liveGiants = await t.page.evaluate(() => S.tray.filter(x => x && PIECES[x.id].n >= 5).length);

      t.equal([liveState.round, liveState.rng, liveState.placed, liveState.over], [42, 445129684, 123, false], 'live round 42, RNG 445129684, placed 123, active');
      t.equal(liveIds.slice(0, 2), ['j4b', 'i5h'], 'live slots 0-1 stay j4b,i5h');
      t.expect(liveGiants <= 1, 'live capped tray has <=1 giant: ' + JSON.stringify(liveIds));
      t.equal(liveState.fits, [true, true, true], 'all three live shapes fit on crowded board');
      await t.shot('w4-b13-daily-capped-tray');

      // Compare open control and next open draw in the live page context
      const openCheck = await t.page.evaluate((date) => {
        const o = Object.assign(freshGame('daily'), { daily: date, round: 41, rng: 1772742221 });
        dealTray(o);
        const first = { round: o.round, rng: o.rng, tray: o.tray.map(x => x.id) };
        dealTray(o);
        const next = { round: o.round, rng: o.rng, tray: o.tray.map(x => x.id) };
        return { first, next };
      }, FIXTURE_DATE);

      t.equal(liveIds, openCheck.first.tray, 'live crowded tray matches open control identically');
      t.equal(openCheck.first.rng, 445129684, 'open control RNG matches 445129684');
      t.equal(openCheck.next, { round: 43, rng: 1013024157, tray: ['r6h', 'c3b', 'i2v'] }, 'next open draw remains r6h,c3b,i2v at 1013024157');

      // Undo and replay produce the exact same capped tray and RNG
      t.expect((await t.game('act', 'undo')).ok, 'Undo across round-42 deal succeeds');
      const undone = await t.state();
      t.equal([undone.round, undone.rng, undone.placed], [41, 1772742221, 122], 'Undo restores pre-draw round 41 and RNG 1772742221');
      t.expect((await t.game('act', 'place', 1, 3, 8)).ok, 'Re-placing i3v@(3,8) succeeds');
      const replayed = await t.state();
      t.equal(replayed.tray.map(x => x && x.id), liveIds, 'replayed capped tray is deterministic across Undo');
      t.equal(replayed.rng, 445129684, 'replayed RNG stays 445129684');

      await writeTrace(t, 'w4-b13-giant-cap-browser', {
        viewport: t.viewport,
        live: { round: liveState.round, rng: liveState.rng, placed: liveState.placed, tray: liveIds, fits: liveState.fits, giants: liveGiants },
        openCheck,
        replayed: { round: replayed.round, rng: replayed.rng, tray: replayed.tray.map(x => x && x.id) },
      });
    },
  },
];
