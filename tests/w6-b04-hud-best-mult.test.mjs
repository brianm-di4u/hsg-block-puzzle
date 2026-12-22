// WF-7 W6-B04 — W6-S5-05 (hud_best_tracks_score_rollup):
// During active score roll-up (!reducedMotion), #h-best must track
// Math.max(priorBest, displayed #h-score) in lockstep rather than snapping ahead
// to final S.score on Frame 0, snap immediately under reduced motion or settled
// undo, and share one canonical multiplier formatter with drawInfo() across all
// heat levels (including whole multipliers like ×2.0, ×3.0, ×4.0).
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const OUT_DIR = process.env.W6_B04_OUT || '';

function crossingBoard() {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  for (let r = 1; r < 9; r++) b[r * 9] = 1 + (r % 6);
  return b;
}

function terminalCrossingBoard() {
  // Clearing row 0 + col 0 via o1 at (0,0) leaves a dense checkerboard in rows 1..8, cols 1..8
  // so a remaining 3x3 o9 piece in slot 1 cannot fit anywhere -> irreversible Game Over on 0 undo.
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  for (let r = 1; r < 9; r++) b[r * 9] = 1 + (r % 6);
  for (let r = 1; r < 9; r++) {
    for (let c = 1; c < 9; c++) {
      if ((r + c) % 2 === 0) b[r * 9 + c] = 1 + ((r + c) % 6);
    }
  }
  return b;
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames', 'w6-s5-05', t.viewport);
  await mkdir(dir, { recursive: true });
  await t.page.screenshot({ path: join(dir, name + '.png') });
}

async function setClassicBest(p, val) {
  await p.evaluate((v) => {
    try { localStorage.removeItem(STORE_KEY); } catch {}
    SAVE.best.classic = 0;
    if (SAVE.best.diff) {
      for (const k of Object.keys(SAVE.best.diff)) {
        if (SAVE.best.diff[k]) SAVE.best.diff[k].classic = 0;
      }
    }
    persist();
    if (v > 0) {
      SAVE.best.classic = v;
      if (SAVE.best.diff) {
        for (const k of Object.keys(SAVE.best.diff)) {
          if (SAVE.best.diff[k]) SAVE.best.diff[k].classic = v;
        }
      }
      persist();
    }
  }, val);
}

export const tests = [
  {
    name: 'W6-S5-05 (hud_best_tracks_score_rollup): HUD BEST tracks SCORE roll-up in lockstep, snaps under reduced motion, and reverses cleanly on undo',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'full');

      // --- Part A: Deterministic frame stepping with priorBest = 600 crossing to 1,318 ---
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await setClassicBest(p, 600);
      await t.game('setState', {
        board: crossingBoard(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 480,
        heat: 3,
        dry: 0,
        clearRun: 0,
        groups: 12,
        placed: 40,
        undoLeft: 3,
        priorBest: 600,
      });

      const det = await p.evaluate(() => {
        const parseNum = (s) => Number(String(s).replace(/,/g, '').trim());
        const readHud = () => ({
          scoreTxt: $('h-score').textContent.trim(),
          bestTxt: $('h-best').textContent.trim(),
          scoreVal: parseNum($('h-score').textContent),
          bestVal: parseNum($('h-best').textContent),
          dispScore: Math.round(UI.dispScore),
          anim: !!UI.scoreAnim,
          bestGleamed: !!UI.bestGleamed,
          hasGleam: $('h-best').classList.contains('gleam'),
          targetScore: S.score,
        });

        const r = doPlace(0, 0, 0);
        const frame0 = readHud();
        const t0 = UI.scoreAnim ? UI.scoreAnim.t0 : performance.now();
        const steps = [0, 16, 45, 90, 140, 220, 260].map(dt => {
          stepHudScore(t0 + dt);
          return { dt, ...readHud() };
        });

        // Calling updateHud() mid-roll must NOT jump #h-best ahead to S.score
        doUndo();
        syncGauges(true);
        doPlace(0, 0, 0);
        const t1 = UI.scoreAnim ? UI.scoreAnim.t0 : performance.now();
        stepHudScore(t1 + 90);
        const beforeMidUpdateHud = readHud();
        updateHud();
        const afterMidUpdateHud = readHud();

        return { ok: r.ok, frame0, steps, beforeMidUpdateHud, afterMidUpdateHud };
      });

      t.equal(det.ok, true, 'crossing clear succeeded');
      t.equal(det.frame0.targetScore, 1318, 'crossing score reaches 1,318');
      t.equal(det.frame0.scoreVal, 480, 'Frame 0 #h-score starts at pre-clear 480');
      t.equal(det.frame0.bestVal, 600, `Frame 0 #h-best stays at priorBest 600 instead of snapping ahead to 1,318 (got ${det.frame0.bestTxt})`);
      t.equal([det.frame0.bestGleamed, det.frame0.hasGleam], [true, true], 'Frame 0 preserves UI.bestGleamed and #h-best.gleam trigger');

      for (const s of det.steps) {
        const expectedBest = Math.max(600, s.scoreVal);
        t.expect(s.bestVal <= expectedBest, `+${s.dt}ms: #h-best (${s.bestTxt}) never exceeds max(600, #h-score ${s.scoreTxt})`);
        t.equal(s.bestVal, expectedBest, `+${s.dt}ms: #h-best (${s.bestTxt}) tracks max(600, #h-score ${s.scoreTxt}) in lockstep`);
      }
      const mid90 = det.steps.find(s => s.dt === 90);
      t.expect(mid90.scoreVal > 600 && mid90.scoreVal < 1318, `+90ms #h-score (${mid90.scoreTxt}) is mid-roll-up between 600 and 1,318`);
      t.equal(mid90.bestVal, mid90.scoreVal, `+90ms #h-best (${mid90.bestTxt}) rises in exact lockstep with #h-score (${mid90.scoreTxt})`);
      const settled = det.steps.find(s => s.dt === 260);
      t.equal([settled.scoreVal, settled.bestVal, settled.anim], [1318, 1318, false], '+260ms settled #h-score and #h-best both equal 1,318 with scoreAnim null');
      t.equal(det.afterMidUpdateHud.bestVal, det.beforeMidUpdateHud.bestVal, `mid-roll updateHud() keeps #h-best locked at ${det.beforeMidUpdateHud.bestTxt} instead of snapping to 1,318 (got ${det.afterMidUpdateHud.bestTxt})`);

      // --- Part B: Real browser RAF roll-up + visual evidence captures at ~90 ms and settled ---
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await setClassicBest(p, 600);
      await t.game('setState', {
        board: crossingBoard(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 480,
        heat: 3,
        dry: 0,
        clearRun: 0,
        groups: 12,
        placed: 40,
        undoLeft: 3,
        priorBest: 600,
      });

      const liveSamples = await p.evaluate(() => new Promise(resolve => {
        const parseNum = (s) => Number(String(s).replace(/,/g, '').trim());
        const samples = [];
        requestAnimationFrame(() => {
          doPlace(0, 0, 0);
          const start = performance.now();
          const sample = () => {
            const dt = Math.round(performance.now() - start);
            samples.push({
              dt,
              score: parseNum($('h-score').textContent),
              best: parseNum($('h-best').textContent),
              anim: !!UI.scoreAnim,
            });
            if (dt >= 300 && !UI.scoreAnim) resolve(samples);
            else requestAnimationFrame(sample);
          };
          sample();
        });
      }));

      const liveViolations = liveSamples.filter(s => s.best > Math.max(600, s.score));
      t.equal(liveViolations.length, 0, `live RAF loop never showed #h-best > max(600, #h-score) across ${liveSamples.length} frames (violations: ${JSON.stringify(liveViolations.slice(0, 3))})`);
      const liveMid = liveSamples.find(s => s.score > 600 && s.score < 1318);
      if (liveMid) {
        t.equal(liveMid.best, liveMid.score, `live RAF mid-roll-up at +${liveMid.dt}ms kept #h-best (${liveMid.best}) === #h-score (${liveMid.score})`);
      }
      const liveEnd = liveSamples[liveSamples.length - 1];
      t.equal([liveEnd.score, liveEnd.best, liveEnd.anim], [1318, 1318, false], 'live RAF settled at 1,318 / 1,318');

      // Capture deterministic ~90 ms mid-roll-up and settled frames for visual inspection
      if (OUT_DIR) {
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await setClassicBest(p, 600);
        await t.game('setState', {
          board: crossingBoard(),
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 480,
          heat: 3,
          dry: 0,
          clearRun: 0,
          groups: 12,
          placed: 40,
          undoLeft: 3,
          priorBest: 600,
        });
        await p.evaluate(() => {
          doPlace(0, 0, 0);
          const tFreeze = (UI.scoreAnim ? UI.scoreAnim.t0 : performance.now()) + 90;
          UI.fxFrozen = tFreeze;
          stepHudScore(tFreeze);
          draw(tFreeze);
        });
        await t.waitFrames(2);
        await saveShot(t, 'rollup-mid-90ms');
        await p.evaluate(() => {
          const tEnd = (UI.scoreAnim ? UI.scoreAnim.t0 : performance.now()) + 300;
          UI.fxFrozen = null;
          stepHudScore(tEnd);
          draw(tEnd);
        });
        await t.waitFrames(2);
        await saveShot(t, 'rollup-settled');
      }

      // --- Part C: priorBest = 0, irreversible Game Over commit, Reduced Motion, and Undo ---
      // 1. Fresh run with priorBest = 0
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await setClassicBest(p, 0);
      await t.game('setState', {
        board: crossingBoard(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 100,
        heat: 3,
        dry: 0,
        clearRun: 0,
        groups: 4,
        placed: 10,
        undoLeft: 2,
        priorBest: 0,
      });
      const zeroBest = await p.evaluate(() => {
        const parseNum = (s) => Number(String(s).replace(/,/g, '').trim());
        doPlace(0, 0, 0);
        const f0 = { score: parseNum($('h-score').textContent), best: parseNum($('h-best').textContent), target: S.score };
        const t0 = UI.scoreAnim ? UI.scoreAnim.t0 : performance.now();
        stepHudScore(t0 + 90);
        const mid = { score: parseNum($('h-score').textContent), best: parseNum($('h-best').textContent) };
        stepHudScore(t0 + 260);
        const end = { score: parseNum($('h-score').textContent), best: parseNum($('h-best').textContent), anim: !!UI.scoreAnim };
        return { f0, mid, end };
      });
      t.equal([zeroBest.f0.score, zeroBest.f0.best], [100, 100], `priorBest=0 Frame 0 keeps #h-best=100 (got ${zeroBest.f0.best})`);
      t.expect(zeroBest.mid.score > 100 && zeroBest.mid.score < zeroBest.f0.target, `priorBest=0 +90ms mid-roll score=${zeroBest.mid.score}`);
      t.equal(zeroBest.mid.best, zeroBest.mid.score, `priorBest=0 +90ms #h-best (${zeroBest.mid.best}) tracks #h-score (${zeroBest.mid.score})`);
      t.equal([zeroBest.end.score, zeroBest.end.best, zeroBest.end.anim], [zeroBest.f0.target, zeroBest.f0.target, false], 'priorBest=0 settles at final score');

      // 2. Irreversible Game Over crossing (S.bestCommitted = true on Frame 0) still tracks roll-up
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await setClassicBest(p, 600);
      await t.game('setState', {
        board: terminalCrossingBoard(),
        tray: [{ id: 'o1' }, { id: 'o9' }, null],
        score: 480,
        heat: 3,
        dry: 0,
        clearRun: 0,
        groups: 12,
        placed: 40,
        undoLeft: 0,
        priorBest: 600,
      });
      const termCross = await p.evaluate(() => {
        const parseNum = (s) => Number(String(s).replace(/,/g, '').trim());
        doPlace(0, 0, 0);
        const f0 = {
          over: !!S.over,
          committed: !!S.bestCommitted,
          savedBest: bestFor('classic'),
          score: parseNum($('h-score').textContent),
          best: parseNum($('h-best').textContent),
          target: S.score,
        };
        const t0 = UI.scoreAnim ? UI.scoreAnim.t0 : performance.now();
        stepHudScore(t0 + 90);
        const mid = { score: parseNum($('h-score').textContent), best: parseNum($('h-best').textContent) };
        stepHudScore(t0 + 260);
        const end = { score: parseNum($('h-score').textContent), best: parseNum($('h-best').textContent) };
        UI.overAt = 0; // avoid transition to over screen during cleanup
        return { f0, mid, end };
      });
      t.equal([termCross.f0.over, termCross.f0.committed], [true, true], 'irreversible crossing triggers S.over and S.bestCommitted immediately');
      t.equal(termCross.f0.best, 600, `irreversible crossing Frame 0 #h-best stays at priorBest 600 despite SAVE.best=${termCross.f0.savedBest} (got ${termCross.f0.best})`);
      t.equal(termCross.mid.best, termCross.mid.score, `irreversible crossing +90ms #h-best (${termCross.mid.best}) tracks #h-score (${termCross.mid.score})`);
      t.equal(termCross.end.best, termCross.f0.target, 'irreversible crossing settles at final committed best');

      // 3. Same-frame Undo & partial-roll Undo
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await setClassicBest(p, 600);
      await t.game('setState', {
        board: crossingBoard(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 480,
        heat: 3,
        dry: 0,
        clearRun: 0,
        groups: 12,
        placed: 40,
        undoLeft: 3,
        priorBest: 600,
      });
      const undoCheck = await p.evaluate(() => {
        const parseNum = (s) => Number(String(s).replace(/,/g, '').trim());
        doPlace(0, 0, 0);
        doUndo();
        const sameFrame = {
          score: parseNum($('h-score').textContent),
          best: parseNum($('h-best').textContent),
          anim: !!UI.scoreAnim,
          bestGleamed: !!UI.bestGleamed,
          hasGleam: $('h-best').classList.contains('gleam'),
        };
        doPlace(0, 0, 0);
        const t0 = UI.scoreAnim ? UI.scoreAnim.t0 : performance.now();
        stepHudScore(t0 + 90);
        const midBeforeUndo = { score: parseNum($('h-score').textContent), best: parseNum($('h-best').textContent) };
        doUndo();
        const tU = UI.scoreAnim ? UI.scoreAnim.t0 : performance.now();
        const undoSteps = [0, 90, 240].map(dt => {
          stepHudScore(tU + dt);
          return { dt, score: parseNum($('h-score').textContent), best: parseNum($('h-best').textContent) };
        });
        return { sameFrame, midBeforeUndo, undoSteps };
      });
      t.equal(undoCheck.sameFrame, { score: 480, best: 600, anim: false, bestGleamed: false, hasGleam: false }, 'same-frame undo snaps #h-score=480, #h-best=600 and retires gleam');
      t.expect(undoCheck.midBeforeUndo.best === undoCheck.midBeforeUndo.score && undoCheck.midBeforeUndo.best > 600, 'partial-roll reached >600 before undo');
      for (const s of undoCheck.undoSteps) {
        t.equal(s.best, Math.max(600, s.score), `partial-roll undo +${s.dt}ms keeps #h-best (${s.best}) === max(600, #h-score ${s.score})`);
      }
      t.equal(undoCheck.undoSteps[2], { dt: 240, score: 480, best: 600 }, 'partial-roll undo settles cleanly at 480 / 600');

      // 4. Reduced Motion snaps immediately on Frame 0
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await setClassicBest(p, 600);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('setState', {
        board: crossingBoard(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 480,
        heat: 3,
        dry: 0,
        clearRun: 0,
        groups: 12,
        placed: 40,
        undoLeft: 2,
        priorBest: 600,
      });
      const redSnap = await p.evaluate(() => {
        const parseNum = (s) => Number(String(s).replace(/,/g, '').trim());
        doPlace(0, 0, 0);
        return {
          score: parseNum($('h-score').textContent),
          best: parseNum($('h-best').textContent),
          anim: !!UI.scoreAnim,
        };
      });
      t.equal(redSnap, { score: 1318, best: 1318, anim: false }, 'reducedMotion snaps both #h-score and #h-best to 1,318 immediately');
    },
  },
  {
    name: 'W6-S5-05 (hud_best_tracks_score_rollup): HUD #h-mult pill and canvas drawInfo thermometer/strip use identical multiplier formatting',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('newGame', { mode: 'classic', seed: 321 });

      const expected = [
        [0, null, '×1.0'],
        [1, '×1.25', '×1.25'],
        [2, '×1.5', '×1.5'],
        [3, '×1.75', '×1.75'],
        [4, '×2.0', '×2.0'],
        [6, '×2.5', '×2.5'],
        [8, '×3.0', '×3.0'],
        [10, '×3.5', '×3.5'],
        [12, '×4.0', '×4.0'],
      ];

      for (const [heat, wantHud, wantTherm] of expected) {
        await t.game('setState', { heat, score: 500 });
        await t.waitFrames(2);
        const snap = await p.evaluate(() => {
          const multEl = $('h-mult');
          const cs = getComputedStyle(multEl);
          const rect = multEl.getBoundingClientRect();
          const c = window.__game.act('canvasText');
          const thermEntry = c.texts.find(x => /^×\d/.test(x.text));
          const thermMatch = thermEntry ? thermEntry.text.match(/^×\d+(?:\.\d+)?/) : null;
          return {
            hidden: multEl.hidden,
            hudText: multEl.textContent.trim(),
            hudVisible: !multEl.hidden && cs.display !== 'none' && rect.width > 0,
            thermRaw: thermEntry ? thermEntry.text : null,
            thermMult: thermMatch ? thermMatch[0] : null,
          };
        });

        t.equal(snap.thermMult, wantTherm, `heat=${heat}: thermometer/strip renders ${wantTherm} (got ${snap.thermRaw})`);
        if (wantHud === null) {
          t.equal(snap.hidden, true, 'heat=0 hides #h-mult pill');
        } else {
          t.equal(snap.hidden, false, `heat=${heat} un-hides #h-mult pill`);
          t.equal(snap.hudText, wantHud, `heat=${heat}: #h-mult (${snap.hudText}) matches canonical ${wantHud}`);
          t.equal(snap.hudText, snap.thermMult, `heat=${heat}: #h-mult (${snap.hudText}) matches drawInfo() (${snap.thermMult}) identically`);
          if (t.viewport === 'desktop') {
            t.equal(snap.hudVisible, true, `desktop heat=${heat}: #h-mult pill is visibly rendered`);
          }
        }

        if (OUT_DIR && t.viewport === 'desktop' && (heat === 4 || heat === 12)) {
          await saveShot(t, `mult-heat-${heat}`);
        }
      }
    },
  },
];
