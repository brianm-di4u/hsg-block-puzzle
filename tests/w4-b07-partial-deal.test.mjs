// WF-7 Wave 4, Batch W4-B07 — W4-S4-05 (merged W4-S1-13, W6-S5-12):
// Acceptance checks: sonic-partial-trail, ceramic-count-arrivals, s5-partial-deal.
// Trail refills emit deal animations and audio ticks strictly for occupied arrival slots
// in slot order at 45 ms spacing (1 for Quapaw c3a, 2 for Thrust Faults i2v/x5, 3 for full
// deals at 0/45/90 ms, 0 for terminal wins/losses), support immediate per-slot reclaim &
// immediate reversal cancellation, immediate arrival in reduced motion, and muted parity.
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const EMPTY = () => new Array(81).fill(0);

function writeTrace(name, data) {
  const dir = process.env.W4_B07_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

async function saveFrame(page, name) {
  const dir = process.env.W4_B07_FRAMES;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: path.join(dir, name + '.png') });
}

// Instruments AU.ctx.createOscillator & playCue to record every triangle/sine note start
// spawned specifically inside the 'deal' cue branch (separately from scoring/ambience).
async function installDealProbe(page) {
  await page.evaluate(() => {
    window.__dealEvents = [];
    if (!window.__origPlayCueDeal) window.__origPlayCueDeal = playCue;
    if (!window.__origCreateOscDeal && AU.ctx) window.__origCreateOscDeal = AU.ctx.createOscillator.bind(AU.ctx);
    playCue = (name, o, at) => {
      if (name !== 'deal') return window.__origPlayCueDeal(name, o, at);
      const triStarts = [], sineStarts = [];
      const ctx = AU.ctx;
      const origCreate = ctx.createOscillator.bind(ctx);
      ctx.createOscillator = () => {
        const osc = origCreate();
        const origStart = osc.start.bind(osc);
        const origFreq = osc.frequency.setValueAtTime.bind(osc.frequency);
        let freq0 = 0;
        osc.frequency.setValueAtTime = (v, tt) => { if (!freq0) freq0 = v; return origFreq(v, tt); };
        osc.start = (when = 0) => {
          const dtMs = Math.round((when - at) * 1000);
          const rec = { dtMs, f: Math.round(freq0), absAt: +when.toFixed(4) };
          if (osc.type === 'triangle') triStarts.push(rec);
          else if (osc.type === 'sine') sineStarts.push(rec);
          return origStart(when);
        };
        return osc;
      };
      try {
        return window.__origPlayCueDeal(name, o, at);
      } finally {
        ctx.createOscillator = origCreate;
        window.__dealEvents.push({
          slotsArg: Array.isArray(o?.slots) ? o.slots.slice() : null,
          triStarts,
          sineStarts,
          at: +at.toFixed(4),
        });
      }
    };
  });
}

async function resetDealProbe(page) {
  await page.evaluate(() => {
    window.__dealEvents = [];
    window.__game.act('clearCues');
  });
}

export const tests = [
  {
    name: 'W4-S4-05 (sonic-partial-trail, ceramic-count-arrivals): Quapaw 1-piece, Thrust Faults 2-piece, Classic 3-piece & Display Spring 0-deal across Full, Reduced & Muted',
    viewports: BOTH,
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };

      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });
      await installDealProbe(p);

      const runQuapaw = async (moves, { sound = true, motion = 'full' } = {}) => {
        await t.game('act', 'setting', 'sound', sound);
        await t.game('act', 'setting', 'motion', motion);
        await t.game('newGame', { mode: 'trail', level: 'quapaw-bathhouse' });
        await resetDealProbe(p);
        const before = await p.evaluate(() => ({
          tray: S.tray.map(x => x ? x.id : null),
          queue: S.queue.slice(),
        }));
        for (const [slot, r, c] of moves) {
          const res = await t.game('act', 'place', slot, r, c);
          t.equal(res.ok, true, `Quapaw legal move slot ${slot} @ (${r},${c})`);
        }
        return p.evaluate((pre) => ({
          before: pre,
          tray: S.tray.map(x => x ? x.id : null),
          queue: S.queue.slice(),
          over: S.over,
          won: S.won,
          dealFx: FX.filter(f => f.type === 'deal').map(f => ({ slot: f.slot, delay: Math.round(f.t0 - (f.t0 - (f.delay || 0))), dur: f.dur })),
          dealFxSlots: FX.filter(f => f.type === 'deal').map(f => f.slot),
          dealFxT0s: (() => {
            const ds = FX.filter(f => f.type === 'deal');
            const minT = ds.length ? Math.min(...ds.map(f => f.t0)) : 0;
            return ds.map(f => ({ slot: f.slot, offsetMs: Math.round(f.t0 - minT), dur: f.dur }));
          })(),
          dealAudio: window.__dealEvents.slice(),
          cues: window.__game.act('cues').slice(),
          heard: window.__game.act('heardCues').slice(),
        }), before);
      };

      const runThrustFaults = async ({ sound = true, motion = 'full' } = {}) => {
        await t.game('act', 'setting', 'sound', sound);
        await t.game('act', 'setting', 'motion', motion);
        await t.game('newGame', { mode: 'trail', level: 'thrust-faults' });
        await resetDealProbe(p);
        const before = await p.evaluate(() => ({
          tray: S.tray.map(x => x ? x.id : null),
          queue: S.queue.slice(),
        }));
        for (const [slot, r, c] of [[0, 2, 3], [2, 5, 5], [1, 7, 2]]) {
          const res = await t.game('act', 'place', slot, r, c);
          t.equal(res.ok, true, `Thrust Faults legal move slot ${slot} @ (${r},${c})`);
        }
        return p.evaluate((pre) => {
          const ds = FX.filter(f => f.type === 'deal');
          const minT = ds.length ? Math.min(...ds.map(f => f.t0)) : 0;
          return {
            before: pre,
            tray: S.tray.map(x => x ? x.id : null),
            queue: S.queue.slice(),
            over: S.over,
            won: S.won,
            dealFxSlots: ds.map(f => f.slot),
            dealFxT0s: ds.map(f => ({ slot: f.slot, offsetMs: Math.round(f.t0 - minT), dur: f.dur })),
            dealAudio: window.__dealEvents.slice(),
            cues: window.__game.act('cues').slice(),
            heard: window.__game.act('heardCues').slice(),
          };
        }, before);
      };

      // 1a. Quapaw (sonic-partial-trail sequence: slots 0,1,2 at (0,0),(0,2),(0,6)) — Full + Sound ON.
      const qA = await runQuapaw([[0, 0, 0], [1, 0, 2], [2, 0, 6]], { sound: true, motion: 'full' });
      trace.quapawA = qA;
      t.equal(qA.tray, ['c3a', null, null], 'Quapaw refills only c3a in slot 0');
      t.equal(qA.queue, [], 'Quapaw queue empties without extra supply change');
      t.equal(qA.dealFxSlots, [0], 'Quapaw emits deal animation ONLY for occupied slot 0 (zero empty-well FX)');
      t.equal(qA.dealFxT0s, [{ slot: 0, offsetMs: 0, dur: 170 }], 'Quapaw slot 0 deal FX starts at 0 ms, dur 170 ms');
      t.equal(qA.dealAudio.length, 1, 'Quapaw triggers 1 deal cue');
      t.equal(qA.dealAudio[0].triStarts.map(x => x.dtMs), [0], 'Quapaw deal cue schedules exactly 1 triangle attack at 0 ms');
      t.equal(qA.dealAudio[0].sineStarts.map(x => x.dtMs), [0], 'Quapaw deal cue schedules matching 1 sine overtone at 0 ms');
      await saveFrame(p, `w4-s4-05-quapaw-full-${t.viewport}`);

      // 1b. Quapaw (ceramic-count-arrivals sequence: bars at (0,0) & (0,4), T at (2,0)) — Full + Sound ON.
      const qB = await runQuapaw([[0, 0, 0], [2, 0, 4], [1, 2, 0]], { sound: true, motion: 'full' });
      trace.quapawB = qB;
      t.equal(qB.tray, ['c3a', null, null], 'Quapaw ceramic-count-arrivals sequence refills only c3a');
      t.equal(qB.dealFxSlots, [0], 'Quapaw ceramic-count-arrivals emits 1 deal FX on slot 0');
      t.equal(qB.dealAudio[0].triStarts.map(x => x.dtMs), [0], 'Quapaw ceramic-count-arrivals schedules 1 tick at 0 ms');

      // 1c. Quapaw Reduced + Sound ON (immediate visual arrival: 0 deal FX, still 1 audio tick).
      const qRed = await runQuapaw([[0, 0, 0], [1, 0, 2], [2, 0, 6]], { sound: true, motion: 'reduced' });
      trace.quapawReduced = qRed;
      t.equal(qRed.tray, ['c3a', null, null], 'Quapaw reduced retains c3a');
      t.equal(qRed.dealFxSlots, [], 'Quapaw reduced motion skips deal animation for immediate arrival');
      t.equal(qRed.dealAudio[0].triStarts.map(x => x.dtMs), [0], 'Quapaw reduced motion still schedules 1 audio tick');

      // 1d. Quapaw Muted + Full (zero heard deal ticks, identical occupied count & 1 visual deal FX).
      const qMute = await runQuapaw([[0, 0, 0], [1, 0, 2], [2, 0, 6]], { sound: false, motion: 'full' });
      trace.quapawMuted = qMute;
      t.equal(qMute.tray, ['c3a', null, null], 'Quapaw muted retains c3a in slot 0');
      t.equal(qMute.dealFxSlots, [0], 'Quapaw muted emits 1 visual deal FX only for slot 0');
      t.equal(qMute.dealAudio.length, 0, 'Quapaw muted schedules 0 WebAudio deal ticks');
      t.equal(qMute.heard.length, 0, 'Quapaw muted records 0 heard cues');

      // 2a. Thrust Faults (slots 0,2,1 at (2,3),(5,5),(7,2)) — Full + Sound ON.
      const tfFull = await runThrustFaults({ sound: true, motion: 'full' });
      trace.thrustFaultsFull = tfFull;
      t.equal(tfFull.tray, ['i2v', 'x5', null], 'Thrust Faults refills i2v and x5 in slots 0 and 1');
      t.equal(tfFull.queue, [], 'Thrust Faults queue empties cleanly');
      t.equal(tfFull.dealFxSlots, [0, 1], 'Thrust Faults emits deal animations ONLY for occupied slots 0 and 1');
      t.equal(tfFull.dealFxT0s, [{ slot: 0, offsetMs: 0, dur: 170 }, { slot: 1, offsetMs: 45, dur: 170 }],
        'Thrust Faults deal FX stagger at 0 and 45 ms');
      t.equal(tfFull.dealAudio.length, 1, 'Thrust Faults triggers 1 deal cue');
      t.equal(tfFull.dealAudio[0].triStarts.map(x => x.dtMs), [0, 45], 'Thrust Faults schedules exactly 2 triangle attacks at 0/45 ms');
      t.equal(tfFull.dealAudio[0].sineStarts.map(x => x.dtMs), [0, 45], 'Thrust Faults schedules matching 2 sine overtones at 0/45 ms');
      await saveFrame(p, `w4-s4-05-thrust-faults-full-${t.viewport}`);

      // 2b. Thrust Faults Reduced + Muted.
      const tfRed = await runThrustFaults({ sound: true, motion: 'reduced' });
      const tfMute = await runThrustFaults({ sound: false, motion: 'full' });
      trace.thrustFaultsReduced = tfRed;
      trace.thrustFaultsMuted = tfMute;
      t.equal([tfRed.tray, tfRed.dealFxSlots, tfRed.dealAudio[0].triStarts.map(x => x.dtMs)],
        [['i2v', 'x5', null], [], [0, 45]],
        'Thrust Faults reduced skips deal FX while keeping 2 audio ticks at 0/45 ms');
      t.equal([tfMute.tray, tfMute.dealFxSlots, tfMute.dealAudio.length, tfMute.heard.length],
        [['i2v', 'x5', null], [0, 1], 0, 0],
        'Thrust Faults muted keeps [i2v, x5, null] and 2 visual deal FX with 0 audio starts');

      // 3. Regular Classic 3-piece refill — keeps 3 deal FX and 3 audio ticks at 0/45/90 ms.
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('newGame', { mode: 'classic', seed: 91 });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 0, round: 1 });
      await resetDealProbe(p);
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'place', 1, 0, 2);
      await t.game('act', 'place', 2, 0, 4);
      const fullDeal = await p.evaluate(() => {
        const ds = FX.filter(f => f.type === 'deal');
        const minT = ds.length ? Math.min(...ds.map(f => f.t0)) : 0;
        return {
          occupied: S.tray.filter(Boolean).length,
          dealFxT0s: ds.map(f => ({ slot: f.slot, offsetMs: Math.round(f.t0 - minT), dur: f.dur })),
          dealAudio: window.__dealEvents.slice(),
        };
      });
      trace.classicFullDeal = fullDeal;
      t.equal(fullDeal.occupied, 3, 'Classic refills 3 occupied slots');
      t.equal(fullDeal.dealFxT0s, [
        { slot: 0, offsetMs: 0, dur: 170 },
        { slot: 1, offsetMs: 45, dur: 170 },
        { slot: 2, offsetMs: 90, dur: 170 },
      ], 'Classic 3-piece refill emits 3 deal FX at 0/45/90 ms');
      t.equal(fullDeal.dealAudio.length, 1, 'Classic triggers 1 deal cue');
      t.equal(fullDeal.dealAudio[0].triStarts.map(x => x.dtMs), [0, 45, 90], 'Classic full deal keeps 3 triangle attacks at 0/45/90 ms');
      t.equal(fullDeal.dealAudio[0].sineStarts.map(x => x.dtMs), [0, 45, 90], 'Classic full deal keeps 3 sine overtones at 0/45/90 ms');

      // 4. Terminal Display Spring 1-move solve -> 0 deal FX and 0 deal ticks.
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await resetDealProbe(p);
      const winRes = await t.game('act', 'place', 0, 8, 3);
      const termWin = await p.evaluate(() => ({
        won: S.won, over: S.over,
        dealFx: FX.filter(f => f.type === 'deal').length,
        dealAudio: window.__dealEvents.length,
        cues: window.__game.act('cues').filter(c => c === 'deal').length,
      }));
      trace.displaySpringWin = termWin;
      t.equal(winRes.ok, true, 'Display Spring 1-move solve succeeds');
      t.equal(termWin, { won: true, over: true, dealFx: 0, dealAudio: 0, cues: 0 },
        'terminal Display Spring win emits zero deal FX and zero deal ticks');

      // 5. Terminal Trail refill loss (dealt c3a cannot fit on checkerboard -> S.over=true): suppresses deal FX & deal ticks.
      await t.game('newGame', { mode: 'trail', level: 'quapaw-bathhouse' });
      const packed = EMPTY();
      for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) packed[i] = 1;
      packed[80] = 7; // stone kept intact so puzzle is not won; every 2x2 block has 2 filled cells -> c3a cannot fit anywhere
      await t.game('setState', { board: packed, tray: [{ id: 'o1' }, null, null], queue: ['c3a'], round: 1, over: false, won: false });
      await resetDealProbe(p);
      const lossRes = await t.game('act', 'place', 0, 0, 1);
      const termLoss = await p.evaluate(() => ({
        over: S.over, won: S.won,
        tray: S.tray.map(x => x ? x.id : null),
        dealFx: FX.filter(f => f.type === 'deal').length,
        dealAudio: window.__dealEvents.length,
        cues: window.__game.act('cues').filter(c => c === 'deal').length,
      }));
      trace.terminalLossRefill = termLoss;
      t.equal(lossRes.ok, true, 'final move before impossible refill succeeds');
      t.equal(termLoss, { over: true, won: false, tray: ['c3a', null, null], dealFx: 0, dealAudio: 0, cues: 0 },
        'terminal refill loss suppresses both deal FX and deal audio');

      // 6. Default offline audioRender('cue:deal') retains 3-tick default & bounded peak < 0.89.
      const offDef = await p.evaluate(() => window.__game.audioRender('cue:deal', 1.2, false));
      const offOne = await p.evaluate(() => window.__game.audioRender('cue:deal', 1.2, false, { cue: { slots: [0] } }));
      const offTwo = await p.evaluate(() => window.__game.audioRender('cue:deal', 1.2, false, { cue: { slots: [0, 1] } }));
      const offZero = await p.evaluate(() => window.__game.audioRender('cue:deal', 1.2, false, { cue: { slots: [] } }));
      trace.offlineDeal = { offDef, offOne, offTwo, offZero };
      t.expect(offDef.peak > 0.15 && offDef.peak < 0.89, `default offline deal bounded (${offDef.peak})`);
      t.expect(offOne.peak > 0.10 && offOne.peak < 0.89 && offTwo.peak > 0.10 && offTwo.peak < 0.89,
        `partial offline deals bounded (1=${offOne.peak}, 2=${offTwo.peak})`);
      t.equal(offZero.peak, 0, 'empty slots offline deal produces 0 signal');

      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'sound', true);
      writeTrace(`w4-s4-05-partial-deal-${t.viewport}`, trace);
    },
  },
  {
    name: 'W4-S4-05 (s5-partial-deal): immediate single-slot reclaim preserves sibling arrival cadence, immediate Undo cancels unsounded ticks, reduced & muted stay consistent',
    viewports: BOTH,
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };

      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });
      await installDealProbe(p);

      // 1. Thrust Faults 2-piece refill -> immediately reclaim slot 1 while slot 0 is still animating.
      //    Slot 1 must drop its own deal FX cleanly while slot 0 retains its deal FX, zero empty-well FX, zero spend.
      await t.game('newGame', { mode: 'trail', level: 'thrust-faults' });
      await resetDealProbe(p);
      await t.game('act', 'place', 0, 2, 3);
      await t.game('act', 'place', 2, 5, 5);
      const reclaimTwo = await p.evaluate(() => {
        doPlace(1, 7, 2); // refills [i2v, x5, null]
        const beforeSlots = FX.filter(f => f.type === 'deal').map(f => f.slot);
        const beforeDealAudio = window.__dealEvents.slice();
        const placedBefore = S.placed;
        selectSlot(1); // immediately reclaim slot 1 (x5)
        const afterSlots = FX.filter(f => f.type === 'deal').map(f => f.slot);
        return {
          beforeSlots,
          afterSlots,
          sel: UI.sel,
          tray: S.tray.map(x => x ? x.id : null),
          placedDelta: S.placed - placedBefore,
          triOffsets: beforeDealAudio[0]?.triStarts.map(x => x.dtMs) || [],
        };
      });
      trace.reclaimThrustFaults = reclaimTwo;
      t.equal(reclaimTwo.beforeSlots, [0, 1], 'Thrust Faults refill creates deal FX only for slots 0 & 1');
      t.equal(reclaimTwo.afterSlots, [0], 'reclaiming slot 1 cancels only slot 1 deal FX and preserves slot 0 cadence');
      t.equal([reclaimTwo.sel, reclaimTwo.tray, reclaimTwo.placedDelta, reclaimTwo.triOffsets],
        [1, ['i2v', 'x5', null], 0, [0, 45]],
        'reclaim owns slot 1 immediately with zero spend and 2-tick audio');

      // 2. Quapaw 1-piece refill -> immediately reclaim slot 0 (c3a) on Frame 1.
      await t.game('newGame', { mode: 'trail', level: 'quapaw-bathhouse' });
      await resetDealProbe(p);
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'place', 1, 0, 2);
      const reclaimOne = await p.evaluate(() => {
        doPlace(2, 0, 6); // refills [c3a, null, null]
        const beforeSlots = FX.filter(f => f.type === 'deal').map(f => f.slot);
        const beforeAudio = window.__dealEvents.slice();
        selectSlot(0);
        const afterSlots = FX.filter(f => f.type === 'deal').map(f => f.slot);
        return {
          beforeSlots, afterSlots, sel: UI.sel,
          tray: S.tray.map(x => x ? x.id : null),
          triOffsets: beforeAudio[0]?.triStarts.map(x => x.dtMs) || [],
        };
      });
      trace.reclaimQuapaw = reclaimOne;
      t.equal(reclaimOne, { beforeSlots: [0], afterSlots: [], sel: 0, tray: ['c3a', null, null], triOffsets: [0] },
        'Quapaw single-slot refill reclaims slot 0 cleanly with 0 empty-well FX and 1 tick');

      // 3. Immediate Undo after Thrust Faults refill clears unsounded future deal ticks & deal FX.
      await t.game('newGame', { mode: 'trail', level: 'thrust-faults' });
      await resetDealProbe(p);
      await t.game('act', 'place', 0, 2, 3);
      await t.game('act', 'place', 2, 5, 5);
      const undoDeal = await p.evaluate(() => {
        doPlace(1, 7, 2); // schedules deal bus in AU.turnCues with 2 ticks at t+0 and t+0.045
        const dealBus = AU.turnCues.find(g => g._cue === 'deal');
        const trackedBefore = dealBus ? dealBus._sources.length : 0;
        const turnCountBefore = AU.turnCues.length;
        const undoRes = doUndo();
        return {
          trackedBefore,
          turnCountBefore,
          turnCountAfter: AU.turnCues.length,
          dealSourcesAfter: dealBus ? dealBus._sources.length : -1,
          dealFxAfter: FX.filter(f => f.type === 'deal').length,
          undoOk: undoRes.ok,
          trayAfter: S.tray.map(x => x ? x.id : null),
          queueAfter: S.queue.slice(),
        };
      });
      trace.undoAfterRefill = undoDeal;
      t.expect(undoDeal.trackedBefore >= 4, `deal cue tracks its oscillators/hiss for cancellation (got ${undoDeal.trackedBefore})`);
      t.equal([undoDeal.undoOk, undoDeal.turnCountAfter, undoDeal.dealSourcesAfter, undoDeal.dealFxAfter, undoDeal.queueAfter],
        [true, 0, 0, 0, ['i2v', 'x5']],
        'immediate Undo cancels unsounded deal ticks, clears deal FX, and restores queue [i2v, x5]');

      // 4. Classic 3-piece refill -> reclaim middle slot 1 preserves slots 0 and 2 at 0 and 90 ms.
      await t.game('newGame', { mode: 'classic', seed: 91 });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 0, round: 1 });
      await resetDealProbe(p);
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'place', 1, 0, 2);
      const reclaimThree = await p.evaluate(() => {
        doPlace(2, 0, 4);
        const before = FX.filter(f => f.type === 'deal').map(f => ({ slot: f.slot, t0: f.t0 }));
        const minT = before.length ? Math.min(...before.map(x => x.t0)) : 0;
        selectSlot(1);
        const after = FX.filter(f => f.type === 'deal').map(f => ({ slot: f.slot, offsetMs: Math.round(f.t0 - minT) }));
        return {
          beforeSlots: before.map(x => x.slot),
          after,
          triOffsets: window.__dealEvents[0]?.triStarts.map(x => x.dtMs) || [],
        };
      });
      trace.reclaimClassic = reclaimThree;
      t.equal(reclaimThree, {
        beforeSlots: [0, 1, 2],
        after: [{ slot: 0, offsetMs: 0 }, { slot: 2, offsetMs: 90 }],
        triOffsets: [0, 45, 90],
      }, 'reclaiming middle slot of 3-piece deal retains slots 0 (0ms) and 2 (90ms)');

      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'sound', true);
      writeTrace(`w4-s4-05-reclaim-deal-${t.viewport}`, trace);
    },
  },
];
