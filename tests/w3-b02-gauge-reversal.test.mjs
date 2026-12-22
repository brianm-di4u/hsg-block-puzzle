// WF-7 W3-B02 — W5-S4-01:
// A fast reversal must retire prior score and heat interpolation targets, bulb pulse,
// and HUD CSS accents (#h-score.pop, #h-best.gleam) even when the restored display already
// equals the target, roll smoothly without overshoot from a partial frame, and settle both
// gauges on early terminal skip before showing the end card (keeping Undo available).
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const OUT_DIR = process.env.W3_B02_OUT_DIR || '';

function crossingBoard() {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  for (let r = 1; r < 9; r++) b[r * 9] = 1 + (r % 6);
  return b;
}

function checkerBoard() {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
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
    name: 'W5-S4-01 (ui4_reversal_before_paint): same-frame reversal retires old score/heat targets & accents, partial roll turns cleanly without overshoot, and dry follow-up counts only to 481',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'full');

      // --- Part A & B: deterministic frame stepping at 0, 16, 110, 200, 220 ms ---
      await t.game('newGame', { mode: 'classic', seed: 321 });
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
        const readTherm = (ts) => {
          TEXT_LOG = [];
          try {
            drawInfo(ts);
            return TEXT_LOG.map(x => x.text);
          } finally {
            TEXT_LOG = null;
          }
        };
        const snapAt = (ts) => {
          stepHudScore(ts);
          const texts = readTherm(ts);
          return {
            score: S.score,
            dispScore: Number(UI.dispScore.toFixed(4)),
            hudScore: $('h-score').textContent.trim(),
            scoreAnim: UI.scoreAnim ? { from: Number(UI.scoreAnim.from.toFixed(4)), to: UI.scoreAnim.to } : null,
            hasPop: $('h-score').classList.contains('pop'),
            hasGleam: $('h-best').classList.contains('gleam'),
            bestGleamed: !!UI.bestGleamed,
            heat: S.heat,
            dispHeat: Number(UI.dispHeat.toFixed(4)),
            heatAnim: UI.heatAnim ? { from: Number(UI.heatAnim.from.toFixed(4)), to: UI.heatAnim.to } : null,
            heatPulseAt: UI.heatPulseAt,
            has81: texts.some(s => s.includes('81°')),
            has74: texts.some(s => s.includes('74°')),
            texts,
          };
        };

        // Part A: Same-frame crossing + reversal before any gauge update
        const r1 = doPlace(0, 0, 0);
        const afterCross = {
          ok: r1.ok,
          score: S.score,
          heat: S.heat,
          G: r1.G,
          scoreAnim: UI.scoreAnim ? { from: UI.scoreAnim.from, to: UI.scoreAnim.to } : null,
          heatAnim: UI.heatAnim ? { from: UI.heatAnim.from, to: UI.heatAnim.to } : null,
          heatPulseAt: UI.heatPulseAt,
          hasPop: $('h-score').classList.contains('pop'),
          hasGleam: $('h-best').classList.contains('gleam'),
          bestGleamed: !!UI.bestGleamed,
        };
        const u1 = doUndo();
        const tUndo1 = performance.now();
        const sameFrameSteps = [0, 16, 110, 200, 220].map(dt => ({ dt, ...snapAt(tUndo1 + dt) }));

        // Also check direct syncGauges(false) reversal without opts (isolated Seat-4 pattern)
        const rSyn = doPlace(0, 0, 0);
        S.score = 480;
        S.heat = 3;
        syncGauges(false);
        const tSyn = performance.now();
        const directSyncSteps = [0, 16, 110, 200, 220].map(dt => ({ dt, ...snapAt(tSyn + dt) }));
        // Restore exact crossing state via undo before Part B
        S.score = 1318;
        S.heat = 5;
        doUndo();

        // Part B: Commit crossing, step ONE intermediate frame (+16 ms), then Undo
        const r2 = doPlace(0, 0, 0);
        const tCross2 = UI.scoreAnim ? UI.scoreAnim.t0 : performance.now();
        const midFrame = snapAt(tCross2 + 16);
        const u2 = doUndo();
        const tUndo2 = UI.scoreAnim ? UI.scoreAnim.t0 : performance.now();
        const rightAfterUndo2 = {
          ok: u2.ok,
          score: S.score,
          heat: S.heat,
          scoreAnim: UI.scoreAnim ? { from: Number(UI.scoreAnim.from.toFixed(4)), to: UI.scoreAnim.to } : null,
          heatAnim: UI.heatAnim ? { from: Number(UI.heatAnim.from.toFixed(4)), to: UI.heatAnim.to } : null,
          heatPulseAt: UI.heatPulseAt,
          hasPop: $('h-score').classList.contains('pop'),
          hasGleam: $('h-best').classList.contains('gleam'),
          bestGleamed: !!UI.bestGleamed,
        };
        const partialUndoSteps = [0, 16, 110, 200, 220].map(dt => ({ dt, ...snapAt(tUndo2 + dt) }));

        // Dry single placement after settled reversal: must count ONLY 480 -> 481
        const rDry = doPlace(0, 4, 4);
        const tDry = UI.scoreAnim ? UI.scoreAnim.t0 : performance.now();
        const dryStart = {
          ok: rDry.ok,
          score: S.score,
          heat: S.heat,
          scoreAnim: UI.scoreAnim ? { from: Number(UI.scoreAnim.from.toFixed(4)), to: UI.scoreAnim.to } : null,
          heatAnim: UI.heatAnim ? { from: Number(UI.heatAnim.from.toFixed(4)), to: UI.heatAnim.to } : null,
        };
        const drySteps = [0, 16, 110, 200, 220].map(dt => ({ dt, ...snapAt(tDry + dt) }));

        return {
          afterCross,
          u1Ok: u1.ok,
          sameFrameSteps,
          rSynOk: rSyn.ok,
          directSyncSteps,
          r2Ok: r2.ok,
          midFrame,
          rightAfterUndo2,
          partialUndoSteps,
          dryStart,
          drySteps,
        };
      });
      trace.deterministic = det;

      t.equal(det.afterCross.ok, true, 'crossing placed cleanly');
      t.equal([det.afterCross.score, det.afterCross.heat, det.afterCross.G], [1318, 5, 2], 'crossing reaches 1318 / heat 5 / G=2');
      t.equal(det.afterCross.scoreAnim, { from: 480, to: 1318 }, 'crossing starts 480 -> 1318 scoreAnim');
      t.equal(det.afterCross.heatAnim, { from: 3, to: 5 }, 'crossing starts 3 -> 5 heatAnim');
      t.expect(det.afterCross.heatPulseAt > 0, 'crossing starts heat tier bulb pulse');
      t.equal([det.afterCross.hasPop, det.afterCross.hasGleam, det.afterCross.bestGleamed], [true, true, true], 'crossing triggers pop and best gleam');
      t.equal(det.u1Ok, true, 'same-frame undo succeeds');

      for (const s of det.sameFrameSteps) {
        t.equal([s.score, s.dispScore, s.hudScore, s.scoreAnim], [480, 480, '480', null], `same-frame +${s.dt}ms: score stays 480 with null scoreAnim`);
        t.equal([s.heat, s.dispHeat, s.heatAnim, s.heatPulseAt], [3, 3, null, 0], `same-frame +${s.dt}ms: heat stays 3 with null heatAnim and 0 pulse`);
        t.equal([s.hasPop, s.hasGleam, s.bestGleamed, s.has81], [false, false, false, true], `same-frame +${s.dt}ms: pop/gleam retired and thermostat shows 81°`);
      }

      for (const s of det.directSyncSteps) {
        t.equal([s.dispScore, s.hudScore, s.scoreAnim, s.dispHeat, s.heatAnim, s.heatPulseAt, s.hasPop, s.hasGleam], [480, '480', null, 3, null, 0, false, false], `direct syncGauges +${s.dt}ms: retires old targets and accents even without opts`);
      }

      t.expect(det.midFrame.dispScore > 480 && det.midFrame.dispScore < 1318, `partial frame +16ms rolled score (${det.midFrame.dispScore})`);
      t.expect(det.midFrame.dispHeat > 3 && det.midFrame.dispHeat < 5, `partial frame +16ms rolled heat (${det.midFrame.dispHeat})`);
      t.equal(det.rightAfterUndo2.ok, true, 'partial-roll undo succeeds');
      t.equal([det.rightAfterUndo2.heatPulseAt, det.rightAfterUndo2.hasPop, det.rightAfterUndo2.hasGleam, det.rightAfterUndo2.bestGleamed], [0, false, false, false], 'partial-roll undo retires pulse, pop, and gleam immediately');
      t.equal(det.rightAfterUndo2.scoreAnim, { from: det.midFrame.dispScore, to: 480 }, 'partial-roll undo interpolates from real display toward 480');
      t.equal(det.rightAfterUndo2.heatAnim, { from: det.midFrame.dispHeat, to: 3 }, 'partial-roll undo interpolates heat from real display toward 3');

      let prevScore = det.midFrame.dispScore + 0.001;
      let prevHeat = det.midFrame.dispHeat + 0.001;
      for (const s of det.partialUndoSteps) {
        t.expect(s.dispScore <= prevScore && s.dispScore >= 480, `partial undo +${s.dt}ms: dispScore ${s.dispScore} monotonic without overshoot`);
        t.expect(s.dispHeat <= prevHeat && s.dispHeat >= 3, `partial undo +${s.dt}ms: dispHeat ${s.dispHeat} monotonic without overshoot`);
        t.equal([s.heatPulseAt, s.hasPop, s.hasGleam, s.has81], [0, false, false, true], `partial undo +${s.dt}ms: no accents and thermostat reads 81°`);
        prevScore = s.dispScore;
        prevHeat = s.dispHeat;
      }
      const endPartial = det.partialUndoSteps[det.partialUndoSteps.length - 1];
      t.equal([endPartial.dispScore, endPartial.hudScore, endPartial.scoreAnim, endPartial.dispHeat, endPartial.heatAnim], [480, '480', null, 3, null], 'partial undo settles exactly at 480 and heat 3');

      t.equal(det.dryStart.scoreAnim, { from: 480, to: 481 }, 'dry follow-up starts strictly from 480 to 481');
      for (const s of det.drySteps) {
        const parsed = Number(s.hudScore.replace(/,/g, ''));
        t.expect(parsed >= 480 && parsed <= 481, `dry follow-up +${s.dt}ms: hudScore ${s.hudScore} stays in [480, 481]`);
      }
      const endDry = det.drySteps[det.drySteps.length - 1];
      t.equal([endDry.score, endDry.dispScore, endDry.hudScore, endDry.scoreAnim, endDry.heat, endDry.dispHeat, endDry.heatAnim, endDry.has81], [481, 481, '481', null, 3, 3, null, true], 'dry follow-up settles cleanly at 481 and 81° (1st dry move holds <6 heat)');

      // --- Part C: Cooling-across-tier dry move + Undo must NOT fire celebration heatPulseAt ---
      await t.game('setState', {
        board: EMPTY(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 480,
        heat: 4,
        dry: 1,
        clearRun: 0,
        groups: 12,
        placed: 40,
        undoLeft: 2,
      });
      const coolUndo = await p.evaluate(() => {
        doPlace(0, 4, 4); // dry move cools heat 4 (88°F Warm) -> 3 (81°F Cool)
        const afterCool = { heat: S.heat, score: S.score };
        doUndo(); // restores heat 4 (Warm) > prevHeat 3 (Cool): must NOT pulse!
        return { afterCool, heat: S.heat, heatPulseAt: UI.heatPulseAt, heatAnim: UI.heatAnim ? { from: UI.heatAnim.from, to: UI.heatAnim.to } : null };
      });
      trace.coolingTierUndo = coolUndo;
      t.equal(coolUndo.afterCool, { heat: 3, score: 481 }, 'dry move cooled heat 4 -> 3');
      t.equal([coolUndo.heat, coolUndo.heatPulseAt, coolUndo.heatAnim], [4, 0, null], 'undoing a tier-cooling move does not trigger a celebration heatPulseAt');

      // --- Part D: Real browser input + interrupted live clear + follow-up dry placement ---
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.game('setState', {
        board: crossingBoard(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 480,
        heat: 3,
        clearRun: 0,
        groups: 12,
        placed: 40,
        undoLeft: 2,
        priorBest: 600,
      });
      await p.evaluate(() => {
        window.__hudObs = [];
        const sc = $('h-score');
        if (window.__hudMo) window.__hudMo.disconnect();
        window.__hudMo = new MutationObserver(() => {
          window.__hudObs.push({ t: Math.round(performance.now()), text: sc.textContent.trim(), sScore: S.score });
        });
        window.__hudMo.observe(sc, { childList: true, characterData: true, subtree: true });
      });

      if (t.viewport === 'desktop') {
        await p.evaluate(() => $('cv').focus({ preventScroll: true }));
        await p.keyboard.press('1');
        // Move cursor deterministically to (0,0) and confirm via Enter
        const cur = await p.evaluate(() => ({ ...UI.cur }));
        for (let i = 0; i < cur.r; i++) await p.keyboard.press('ArrowUp');
        for (let i = 0; i < cur.c; i++) await p.keyboard.press('ArrowLeft');
        await p.keyboard.press('Enter');
      } else {
        const lay = await t.game('layout');
        const s0 = lay.slots[0], b = lay.board;
        const fx = s0.x + s0.w / 2, fy = s0.y + s0.h / 2;
        const tx = b.gx + 0.5 * b.cell, ty = b.gy + 0.5 * b.cell + b.cell * 1.25;
        await p.evaluate(({ fx, fy, tx, ty }) => {
          const r = cv.getBoundingClientRect();
          const mk = (type, x, y) => new PointerEvent(type, { clientX: r.left + x, clientY: r.top + y, pointerId: 11, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true, cancelable: true });
          cv.dispatchEvent(mk('pointerdown', fx, fy));
          cv.dispatchEvent(mk('pointermove', tx, ty));
          cv.dispatchEvent(mk('pointerup', tx, ty));
        }, { fx, fy, tx, ty });
      }

      const midClear = await p.evaluate(() => ({
        score: S.score,
        heat: S.heat,
        fxCount: FX.length,
        hasScoreAnim: !!UI.scoreAnim,
        hasHeatAnim: !!UI.heatAnim,
      }));
      t.equal([midClear.score, midClear.heat], [1318, 5], 'real input committed crossing');
      t.expect(midClear.fxCount > 0, 'crossing clear FX active before real Undo');

      // Clear mutation log right before issuing real Undo so we verify ZERO upward climb after Undo lands
      await p.evaluate(() => { window.__hudObs = []; });
      if (t.viewport === 'desktop') {
        await p.keyboard.press('u');
      } else {
        const ub = await p.evaluate(() => {
          const r = $('b-undo').getBoundingClientRect();
          return { x: r.left + r.width / 2, y: r.top + r.height / 2 };
        });
        await p.touchscreen.tap(ub.x, ub.y);
      }
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 4000 });
      const afterRealUndo = await p.evaluate(() => {
        const obs = window.__hudObs.slice();
        const ct = window.__game.act('canvasText');
        return {
          score: S.score,
          dispScore: UI.dispScore,
          hudScore: $('h-score').textContent.trim(),
          scoreAnim: UI.scoreAnim,
          heat: S.heat,
          dispHeat: UI.dispHeat,
          heatAnim: UI.heatAnim,
          heatPulseAt: UI.heatPulseAt,
          hasPop: $('h-score').classList.contains('pop'),
          hasGleam: $('h-best').classList.contains('gleam'),
          bestGleamed: !!UI.bestGleamed,
          has81: ct.texts.some(x => x.text.includes('81°')),
          obs,
        };
      });
      await saveFrame(t, 'w5-s4-01-after-real-undo');
      t.equal([afterRealUndo.score, afterRealUndo.dispScore, afterRealUndo.hudScore, afterRealUndo.scoreAnim], [480, 480, '480', null], 'real Undo settles HUD score at 480');
      t.equal([afterRealUndo.heat, afterRealUndo.dispHeat, afterRealUndo.heatAnim, afterRealUndo.heatPulseAt, afterRealUndo.has81], [3, 3, null, 0, true], 'real Undo settles heat at 3 / 81°');
      t.equal([afterRealUndo.hasPop, afterRealUndo.hasGleam, afterRealUndo.bestGleamed], [false, false, false], 'real Undo clears pop and best gleam');
      // Verify every HUD write after Undo actually landed (sScore === 480) is strictly non-increasing and >= 480
      const postUndoObs = afterRealUndo.obs.filter(o => o.sScore === 480);
      for (let i = 1; i < postUndoObs.length; i++) {
        const prev = Number(postUndoObs[i - 1].text.replace(/,/g, ''));
        const cur = Number(postUndoObs[i].text.replace(/,/g, ''));
        t.expect(cur <= prev && cur >= 480, `real Undo HUD roll monotonic (${prev} -> ${cur})`);
      }

      // Now place dry o1 at (4,4) via real input and confirm it counts ONLY 480 -> 481
      await p.evaluate(() => { window.__hudObs = []; });
      await p.evaluate(() => $('cv').focus({ preventScroll: true }));
      await p.keyboard.press('1');
      const curDry = await p.evaluate(() => ({ ...UI.cur }));
      for (let i = 0; i < Math.abs(4 - curDry.r); i++) await p.keyboard.press(4 > curDry.r ? 'ArrowDown' : 'ArrowUp');
      for (let i = 0; i < Math.abs(4 - curDry.c); i++) await p.keyboard.press(4 > curDry.c ? 'ArrowRight' : 'ArrowLeft');
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 4000 });
      const afterRealDry = await p.evaluate(() => {
        if (window.__hudMo) { window.__hudMo.disconnect(); delete window.__hudMo; }
        const obs = window.__hudObs.slice();
        delete window.__hudObs;
        return {
          score: S.score,
          dispScore: UI.dispScore,
          hudScore: $('h-score').textContent.trim(),
          scoreAnim: UI.scoreAnim,
          heat: S.heat,
          dispHeat: UI.dispHeat,
          obs,
        };
      });
      trace.realInput = { midClear, afterRealUndo, afterRealDry };
      t.equal([afterRealDry.score, afterRealDry.dispScore, afterRealDry.hudScore, afterRealDry.scoreAnim], [481, 481, '481', null], 'real dry follow-up settles at 481');
      for (const o of afterRealDry.obs) {
        const v = Number(o.text.replace(/,/g, ''));
        t.expect(v >= 480 && v <= 481, `real dry follow-up HUD write ${o.text} stays in [480, 481]`);
      }

      await saveTrace(`w5-s4-01-reversal-${t.viewport}.json`, trace);
      await t.game('act', 'setting', 'motion', 'system');
    },
  },
  {
    name: 'W5-S4-01 (ui4_skip_pending_gauges): early Enter and tap skips before 220 ms settle both gauges before summary, run one countUp, reach idle, and preserve Undo',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, cases: {} };
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'full');

      // Case 1 (Enter skip) & Case 2 (fresh canvas tap/click skip) on clearing terminal loss (score + heat both change, beats priorBest 500)
      for (const skipMethod of ['enter', 'tap']) {
        await t.game('newGame', { mode: 'classic', seed: 41 });
        const bLoss = checkerBoard();
        for (let c = 0; c < 8; c++) bLoss[c] = 1;
        bLoss[8] = 0;
        await t.game('setState', {
          board: bLoss,
          tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
          score: 480,
          heat: 3,
          clearRun: 0,
          groups: 12,
          placed: 40,
          undoLeft: 2,
          priorBest: 500,
        });

        const preSkip = await p.evaluate(() => {
          window.__w3b02Counts = 0;
          if (!window.__w3b02OrigCountUp) {
            window.__w3b02OrigCountUp = countUp;
            countUp = (el, to) => { window.__w3b02Counts++; return window.__w3b02OrigCountUp(el, to); };
          }
          const r = doPlace(0, 0, 8);
          return {
            ok: r.ok,
            over: S.over,
            won: S.won,
            scene: S.scene,
            score: S.score,
            heat: S.heat,
            overIn: window.__game.getState().overIn,
            hasScoreAnim: !!UI.scoreAnim,
            hasHeatAnim: !!UI.heatAnim,
            scoreTarget: UI.scoreAnim ? UI.scoreAnim.to : null,
            heatTarget: UI.heatAnim ? UI.heatAnim.to : null,
          };
        });
        t.equal([preSkip.ok, preSkip.over, preSkip.won, preSkip.scene], [true, true, false, 'game'], `${skipMethod}: terminal clearing loss enters game end-hold`);
        t.expect(preSkip.score > 480 && preSkip.heat > 3 && preSkip.overIn > 500, `${skipMethod}: score (${preSkip.score}) and heat (${preSkip.heat}) changed with pending hold (${preSkip.overIn}ms)`);
        t.equal([preSkip.hasScoreAnim, preSkip.hasHeatAnim], [true, true], `${skipMethod}: both gauge anims pending before skip`);

        // Issue fresh skip well before 220 ms elapse (immediately on next turn)
        if (skipMethod === 'enter') {
          await p.keyboard.press('Enter');
        } else {
          const lay = await t.game('layout');
          const cx = lay.board.x + lay.board.size / 2;
          const cy = lay.board.y + lay.board.size / 2;
          if (t.viewport === 'mobile') await p.touchscreen.tap(cx, cy);
          else await p.mouse.click(cx, cy);
        }

        await p.waitForFunction(() => S.scene === 'over', null, { timeout: 2000 });
        const rightAtOver = await p.evaluate(() => ({
          scene: S.scene,
          score: S.score,
          dispScore: UI.dispScore,
          hudScore: $('h-score').textContent.trim(),
          ovScore: $('ov-score').textContent.trim(),
          scoreAnim: UI.scoreAnim,
          heat: S.heat,
          dispHeat: UI.dispHeat,
          heatAnim: UI.heatAnim,
          heatPulseAt: UI.heatPulseAt,
          hasPop: $('h-score').classList.contains('pop'),
          hasGleam: $('h-best').classList.contains('gleam'),
          countCalls: window.__w3b02Counts,
          undoVisible: getComputedStyle($('b-ovundo')).display !== 'none',
        }));

        const expectedTxt = preSkip.score.toLocaleString('en-US');
        t.equal([rightAtOver.dispScore, rightAtOver.hudScore, rightAtOver.ovScore, rightAtOver.scoreAnim], [preSkip.score, expectedTxt, expectedTxt, null], `${skipMethod}: score gauge settled immediately when #sc-over opens`);
        t.equal([rightAtOver.dispHeat, rightAtOver.heatAnim, rightAtOver.heatPulseAt], [preSkip.heat, null, 0], `${skipMethod}: heat gauge & pulse settled immediately when #sc-over opens`);
        t.equal([rightAtOver.hasPop, rightAtOver.hasGleam, rightAtOver.countCalls, rightAtOver.undoVisible], [false, false, 1, true], `${skipMethod}: accents retired, 1 countUp call, Undo available`);

        // Wait for summary countUp and UI to settle cleanly to isIdle() WITHOUT starting another game
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 3000 });
        const settled = await p.evaluate(() => ({
          isIdle: window.__game.isIdle(),
          scene: S.scene,
          score: S.score,
          dispScore: UI.dispScore,
          hudScore: $('h-score').textContent.trim(),
          ovScore: $('ov-score').textContent.trim(),
          ovCount: $('ov-count').textContent.trim(),
          scoreAnim: UI.scoreAnim,
          heat: S.heat,
          dispHeat: UI.dispHeat,
          heatAnim: UI.heatAnim,
          heatPulseAt: UI.heatPulseAt,
          countRaf: UI.countRaf,
          countJob: UI.countJob,
          countCalls: window.__w3b02Counts,
          draws0: PERF.draws,
        }));
        await p.waitForTimeout(220);
        const drawsAfterRest = await p.evaluate(() => PERF.draws);

        t.equal(settled.isIdle, true, `${skipMethod}: reaches isIdle() on #sc-over without starting another game`);
        t.equal([settled.hudScore, settled.ovScore, settled.ovCount, settled.dispScore], [expectedTxt, expectedTxt, expectedTxt, preSkip.score], `${skipMethod}: resting HUD and summary counters match final score`);
        t.equal([settled.dispHeat, settled.scoreAnim, settled.heatAnim, settled.heatPulseAt, settled.countRaf, settled.countJob, settled.countCalls], [preSkip.heat, null, null, 0, 0, null, 1], `${skipMethod}: single countUp completed and all gauge anims null`);
        t.equal(drawsAfterRest - settled.draws0, 0, `${skipMethod}: 0 idle canvas draws while resting on #sc-over`);

        if (skipMethod === 'enter') await saveFrame(t, 'w5-s4-01-skip-summary');

        // Exercise subsequent Undo from #sc-over
        if (t.viewport === 'mobile') await p.locator('#b-ovundo').tap();
        else await p.locator('#b-ovundo').click();
        await p.waitForFunction(() => S.scene === 'game' && window.__game.isIdle(), null, { timeout: 3000 });
        const afterUndo = await p.evaluate(() => {
          const ct = window.__game.act('canvasText');
          return {
            scene: S.scene,
            over: S.over,
            score: S.score,
            dispScore: UI.dispScore,
            hudScore: $('h-score').textContent.trim(),
            scoreAnim: UI.scoreAnim,
            heat: S.heat,
            dispHeat: UI.dispHeat,
            heatAnim: UI.heatAnim,
            heatPulseAt: UI.heatPulseAt,
            undoLeft: S.undoLeft,
            hasPop: $('h-score').classList.contains('pop'),
            hasGleam: $('h-best').classList.contains('gleam'),
            bestGleamed: !!UI.bestGleamed,
            has81: ct.texts.some(x => x.text.includes('81°')),
          };
        });
        t.equal([afterUndo.scene, afterUndo.over, afterUndo.score, afterUndo.dispScore, afterUndo.hudScore, afterUndo.scoreAnim], ['game', false, 480, 480, '480', null], `${skipMethod}: post-skip Undo restores 480 cleanly`);
        t.equal([afterUndo.heat, afterUndo.dispHeat, afterUndo.heatAnim, afterUndo.heatPulseAt, afterUndo.undoLeft, afterUndo.has81], [3, 3, null, 0, 1, true], `${skipMethod}: post-skip Undo restores heat 3 / 81° and decrements undoLeft`);
        t.equal([afterUndo.hasPop, afterUndo.hasGleam, afterUndo.bestGleamed], [false, false, false], `${skipMethod}: post-skip Undo clears accents & bestGleamed`);

        trace.cases[skipMethod] = { preSkip, rightAtOver, settled, drawsDelta: drawsAfterRest - settled.draws0, afterUndo };
      }

      // Case 3: Dry cooling terminal loss (Pressure fixture with dry=1: 480 -> 481, heat 3 -> 2) skipped early via fresh tap/click
      await t.game('newGame', { mode: 'classic', seed: 42 });
      const bDry = checkerBoard();
      await t.game('setState', {
        board: bDry,
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 480,
        heat: 3,
        dry: 1,
        clearRun: 0,
        groups: 12,
        placed: 40,
        undoLeft: 1,
      });
      await p.evaluate(() => { window.__w3b02Counts = 0; doPlace(0, 0, 1); });
      const layDry = await t.game('layout');
      if (t.viewport === 'mobile') await p.touchscreen.tap(layDry.board.x + layDry.board.size / 2, layDry.board.y + layDry.board.size / 2);
      else await p.mouse.click(layDry.board.x + layDry.board.size / 2, layDry.board.y + layDry.board.size / 2);
      await p.waitForFunction(() => S.scene === 'over' && window.__game.isIdle(), null, { timeout: 3000 });
      const dryOver = await p.evaluate(() => ({
        score: S.score,
        dispScore: UI.dispScore,
        hudScore: $('h-score').textContent.trim(),
        ovCount: $('ov-count').textContent.trim(),
        heat: S.heat,
        dispHeat: UI.dispHeat,
        scoreAnim: UI.scoreAnim,
        heatAnim: UI.heatAnim,
        countCalls: window.__w3b02Counts,
        undoVisible: getComputedStyle($('b-ovundo')).display !== 'none',
      }));
      t.equal([dryOver.score, dryOver.dispScore, dryOver.hudScore, dryOver.ovCount, dryOver.heat, dryOver.dispHeat, dryOver.scoreAnim, dryOver.heatAnim, dryOver.countCalls, dryOver.undoVisible], [481, 481, '481', '481', 2, 2, null, null, 1, true], 'dry cooling terminal skip settles 481 and heat 2 with Undo available');

      // Case 4: Springs winning terminal clear (2400 ms hold) skipped early via fresh Enter
      await t.game('newGame', { mode: 'springs', seed: 43 });
      const bWin = EMPTY();
      for (let c = 0; c < 8; c++) bWin[c] = 1;
      bWin[4] = 8;
      await t.game('setState', {
        board: bWin,
        tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
        springs: 46,
        score: 500,
        heat: 3,
      });
      const winPre = await p.evaluate(() => {
        window.__w3b02Counts = 0;
        doPlace(0, 0, 8);
        return { score: S.score, heat: S.heat, over: S.over, won: S.won, hasScoreAnim: !!UI.scoreAnim, hasHeatAnim: !!UI.heatAnim };
      });
      t.equal([winPre.over, winPre.won, winPre.hasScoreAnim, winPre.hasHeatAnim], [true, true, true, true], 'Springs win has pending score & heat anims');
      await p.keyboard.press('Enter');
      await p.waitForFunction(() => S.scene === 'over' && window.__game.isIdle(), null, { timeout: 3000 });
      const winOver = await p.evaluate(() => {
        if (window.__w3b02OrigCountUp) { countUp = window.__w3b02OrigCountUp; delete window.__w3b02OrigCountUp; }
        const countCalls = window.__w3b02Counts;
        delete window.__w3b02Counts;
        return {
          score: S.score,
          dispScore: UI.dispScore,
          hudScore: $('h-score').textContent.trim(),
          ovCount: $('ov-count').textContent.trim(),
          heat: S.heat,
          dispHeat: UI.dispHeat,
          scoreAnim: UI.scoreAnim,
          heatAnim: UI.heatAnim,
          heatPulseAt: UI.heatPulseAt,
          countCalls,
          undoVisible: getComputedStyle($('b-ovundo')).display !== 'none',
        };
      });
      const winTxt = winPre.score.toLocaleString('en-US');
      t.equal([winOver.dispScore, winOver.hudScore, winOver.ovCount, winOver.dispHeat, winOver.scoreAnim, winOver.heatAnim, winOver.heatPulseAt, winOver.countCalls, winOver.undoVisible], [winPre.score, winTxt, winTxt, winPre.heat, null, null, 0, 1, false], 'Springs win early skip settles both gauges cleanly with 1 countUp and no Undo on win');

      trace.cases.dryTap = dryOver;
      trace.cases.springsWinEnter = { winPre, winOver };
      await saveTrace(`w5-s4-01-skip-${t.viewport}.json`, trace);
      await t.game('act', 'setting', 'motion', 'system');
    },
  },
];
