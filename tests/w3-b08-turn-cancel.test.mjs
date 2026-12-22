// WF-7 Wave 3, Batch W3-B08 — W4-P-N03 (merged W6-S5-06, W6-S6-19):
// Track immediate turn cues with internal children (clear, deal, place, heat) by logical owner,
// silence dry and reverb-send input on Undo, Pause, replacement, Sound off, exit, or hide/suspend
// with a short click-free fade and bounded cleanup, cancel in-flight turn vibration on turn cancel,
// preserve independent control feedback and valid cue timing, and verify music rebase across
// 600 ms ambience preview, Pause hold, and reload.
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const EMPTY = () => new Array(81).fill(0);
// On 64 Hz Windows Server CI runners (15.625 ms system timer tick), setTimeout(35) consistently
// quantizes to 4 ticks (~62.5-70 ms), overshooting the 63 ms turn vibration window; 20 ms lands at ~32-47 ms.
const REVERSAL_WAIT_MS = process.env.CI ? 20 : 35;

function writeTrace(name, data) {
  const dir = process.env.W3_B08_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

async function saveFrame(t, name) {
  const dir = process.env.W3_B08_OUT;
  if (!dir) return;
  const fdir = path.join(dir, 'frames', t.viewport);
  fs.mkdirSync(fdir, { recursive: true });
  await t.page.screenshot({ path: path.join(fdir, name + '.png') });
}

function decisionRowBoard() {
  const b = EMPTY();
  const row0 = [1, 2, 3, 4, 5, 6, 1, 2];
  for (let c = 0; c < 8; c++) b[c] = row0[c];
  b[80] = 2; // surviving remote tile -> prevents empty bonus, yields 480 -> 517, G=1, clearAt=0
  return b;
}

function crossingBoard() {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  for (let r = 1; r < 9; r++) b[r * 9] = 1 + (r % 6);
  return b;
}

function lossBoard() {
  // Checkerboard: every empty cell is orthogonally isolated, so neither o4 (2x2) nor i2h (1x2) fits anywhere.
  // Placing o1 at (0, 1) clears nothing and immediately ends the run.
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

async function unlockAudio(t) {
  await t.game('act', 'setting', 'tipsSeen', true);
  await t.game('act', 'setting', 'sound', true);
  await t.game('act', 'setting', 'sfx', true);
  await t.game('act', 'setting', 'music', true);
  await t.game('act', 'setting', 'ambience', true);
  await t.game('act', 'setting', 'musicVol', 0.5);
  await t.game('act', 'setting', 'ambVol', 0.6);
  await t.game('act', 'setting', 'volume', 0.7);
  await t.game('act', 'setting', 'haptics', true);
  await t.game('act', 'setting', 'motion', 'full');
  await t.game('act', 'audio', 'click');
  await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held, null, { timeout: 6000 });
  // Ensure warm clock (> FIRST_CUE_CLOCK = 0.15 s)
  await t.page.waitForFunction(() => AU.ctx && AU.ctx.currentTime > 0.25, null, { timeout: 6000 });
}

async function waitAudioDelta(t, sec) {
  const start = await t.page.evaluate(() => AU.ctx.currentTime);
  await t.page.waitForFunction(([t0, d]) => AU.ctx && AU.ctx.currentTime >= t0 + d, [start, sec], { timeout: 10000 });
  return t.page.evaluate(() => AU.ctx.currentTime);
}

const setHidden = (t, h) => t.page.evaluate(val => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => val });
  document.dispatchEvent(new Event('visibilitychange'));
}, h);

async function installProbes(t) {
  await t.page.evaluate(() => {
    window.__vibs = [];
    const origVib = navigator.vibrate ? navigator.vibrate.bind(navigator) : null;
    navigator.vibrate = function (pat) {
      window.__vibs.push({ t: Math.round(performance.now()), scene: S.scene, pat: Array.isArray(pat) ? pat.slice() : pat });
      return origVib ? origVib(pat) : true;
    };
    window.__oscStarts = [];
    const AC = window.AudioContext || window.webkitAudioContext;
    if (AC && !AC.prototype.__w3b08Patched) {
      AC.prototype.__w3b08Patched = true;
      const origOsc = AC.prototype.createOscillator;
      AC.prototype.createOscillator = function () {
        const osc = origOsc.call(this);
        const origStart = osc.start.bind(osc);
        const origStop = osc.stop.bind(osc);
        const rec = {
          cue: CUE_BUS ? (CUE_BUS._cue || 'unknown') : 'bed',
          owner: CUE_BUS ? (CUE_BUS._owner || 'none') : 'bed',
          turnId: CUE_BUS ? (CUE_BUS._turnId || 0) : 0,
          startAt: null,
          stopAt: null,
          stopped: false,
          cancelledBeforeStart: false,
        };
        osc.start = function (when = 0) {
          rec.startAt = when;
          if (rec.owner === 'turn' || rec.owner === 'end' || rec.owner === 'ui' || rec.owner === 'era') {
            window.__oscStarts.push(rec);
          }
          return origStart(when);
        };
        osc.stop = function (when = 0) {
          rec.stopAt = when;
          rec.stopped = true;
          if (rec.startAt != null && when <= rec.startAt + 0.001) rec.cancelledBeforeStart = true;
          return origStop(when);
        };
        return osc;
      };
    }
  });
}

async function setupDecisionRow(t, opts = {}) {
  await t.game('newGame', { mode: 'classic', seed: 403 });
  await t.game('setState', {
    board: opts.board || decisionRowBoard(),
    tray: opts.tray || [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
    score: 480,
    heat: 3,
    dry: 0,
    clearRun: 0,
    groups: 12,
    placed: 40,
    undoLeft: opts.undoLeft ?? 1,
    priorBest: 2000,
  });
}

// Offline deterministic render of turn cues (dry, reverbSend input, and full master+room output)
// with optional cancelTurnTimers() at cancelAt seconds via OfflineAudioContext.suspend().
async function renderTurnCancelProbe(t, cfg) {
  return t.page.evaluate(async (opt) => {
    const rate = 44100, secs = opt.seconds || 0.7;
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const renderTap = async (tapMode) => {
      const oc = new OC(2, Math.ceil(rate * secs), rate);
      // OfflineAudioContext starts with state='suspended' before startRendering(); expose 'running' so production sfx() executes verbatim.
      Object.defineProperty(oc, 'state', { configurable: true, get: () => 'running' });
      const dryBus = oc.createGain(); dryBus.gain.value = 1;
      const sendTap = oc.createGain(); sendTap.gain.value = 1;
      const rev = makeBathhouseReverb(oc, dryBus, 0.12);
      const master = oc.createGain(); master.gain.value = 0.7 * MASTER_SCALE;
      const lim = makeLimiter(oc);

      if (tapMode === 'dry') {
        // Measure ONLY dry bus input (no reverb convolver connected to dryBus)
        const dryOnly = oc.createGain(); dryOnly.gain.value = 1;
        dryOnly.connect(master); master.connect(lim.input); lim.output.connect(oc.destination);
        const keep = { ...AU }, keepJ = JIT;
        const turnList = [];
        Object.assign(AU, {
          ctx: oc, master, sum: dryOnly, smooth: master, duck: oc.createGain(),
          noise: makeNoiseBuffer(oc), kit: null,
          reverb: rev.conv, reverbSend: sendTap, reverbHP: rev.hp,
          turnCues: turnList, eraCues: [], warnCues: [], endCues: [], uiCues: [],
          turnCueSeq: -1, turnCueKeys: new Set(),
        });
        try {
          for (const cue of opt.cues) {
            sfx(cue.name, { ...(cue.o || {}), baseAt: 0.01 });
          }
          const ownership = turnList.map(g => ({
            cue: g._cue || null,
            owner: g._owner || null,
            startAt: g._startAt,
            sources: Array.isArray(g._sources) ? g._sources.length : 0,
            hasGainRefs: Array.isArray(g._sources) && g._sources.length > 0 && g._sources.every(s => !!s.gain),
          }));
          if (opt.cancelAt != null) {
            oc.suspend(opt.cancelAt).then(() => {
              cancelTurnTimers();
              oc.resume();
            });
          }
          const buf = await oc.startRendering();
          return { buf, ownership, remainingAfter: turnList.length };
        } finally {
          Object.assign(AU, keep); JIT = keepJ;
        }
      } else if (tapMode === 'sendInput') {
        // Measure ONLY the signal entering AU.reverbSend (before convolver)
        sendTap.connect(oc.destination);
        const sinkDry = oc.createGain(); sinkDry.gain.value = 0; sinkDry.connect(oc.destination);
        const keep = { ...AU }, keepJ = JIT;
        const turnList = [];
        Object.assign(AU, {
          ctx: oc, master: sinkDry, sum: sinkDry, smooth: sinkDry, duck: oc.createGain(),
          noise: makeNoiseBuffer(oc), kit: null,
          reverb: null, reverbSend: sendTap, reverbHP: null,
          turnCues: turnList, eraCues: [], warnCues: [], endCues: [], uiCues: [],
          turnCueSeq: -1, turnCueKeys: new Set(),
        });
        try {
          for (const cue of opt.cues) {
            sfx(cue.name, { ...(cue.o || {}), baseAt: 0.01 });
          }
          if (opt.cancelAt != null) {
            oc.suspend(opt.cancelAt).then(() => {
              cancelTurnTimers();
              oc.resume();
            });
          }
          const buf = await oc.startRendering();
          return { buf };
        } finally {
          Object.assign(AU, keep); JIT = keepJ;
        }
      } else {
        // 'roomOnly': isolate convolver output (dry muted) to distinguish room decay from fresh attacks
        const sinkDry = oc.createGain(); sinkDry.gain.value = 0; sinkDry.connect(oc.destination);
        const roomRev = makeBathhouseReverb(oc, oc.destination, 0.12);
        const keep = { ...AU }, keepJ = JIT;
        const turnList = [];
        Object.assign(AU, {
          ctx: oc, master: sinkDry, sum: sinkDry, smooth: sinkDry, duck: oc.createGain(),
          noise: makeNoiseBuffer(oc), kit: null,
          reverb: roomRev.conv, reverbSend: roomRev.send, reverbHP: roomRev.hp,
          turnCues: turnList, eraCues: [], warnCues: [], endCues: [], uiCues: [],
          turnCueSeq: -1, turnCueKeys: new Set(),
        });
        try {
          for (const cue of opt.cues) {
            sfx(cue.name, { ...(cue.o || {}), baseAt: 0.01 });
          }
          if (opt.cancelAt != null) {
            oc.suspend(opt.cancelAt).then(() => {
              cancelTurnTimers();
              oc.resume();
            });
          }
          const buf = await oc.startRendering();
          return { buf };
        } finally {
          Object.assign(AU, keep); JIT = keepJ;
        }
      }
    };

    const stats = (buf, aSec, bSec) => {
      const L = buf.getChannelData(0), R = buf.getChannelData(1);
      const a = Math.max(0, Math.floor(aSec * rate));
      const b = Math.min(L.length, Math.floor(bSec * rate));
      let e = 0, pk = 0;
      for (let i = a; i < b; i++) {
        const m = (L[i] + R[i]) * 0.5;
        e += m * m;
        const p = Math.max(Math.abs(L[i]), Math.abs(R[i]));
        if (p > pk) pk = p;
      }
      return { rms: +Math.sqrt(e / Math.max(1, b - a)).toFixed(6), peak: +pk.toFixed(6) };
    };

    const dryRes = await renderTap('dry');
    const sendRes = await renderTap('sendInput');
    const roomRes = await renderTap('roomOnly');

    return {
      ownership: dryRes.ownership,
      remainingAfter: dryRes.remainingAfter,
      dryEarly: stats(dryRes.buf, 0.01, 0.06),
      dryPostFade: stats(dryRes.buf, 0.075, 0.50),
      dryBell1: stats(dryRes.buf, 0.075, 0.145),
      dryBell2: stats(dryRes.buf, 0.145, 0.25),
      dryLate: stats(dryRes.buf, 0.28, 0.50),
      sendEarly: stats(sendRes.buf, 0.01, 0.06),
      sendPostFade: stats(sendRes.buf, 0.075, 0.50),
      roomW1: stats(roomRes.buf, 0.075, 0.14),
      roomW2: stats(roomRes.buf, 0.14, 0.22),
      roomW3: stats(roomRes.buf, 0.22, 0.34),
      roomW4: stats(roomRes.buf, 0.34, 0.50),
    };
  }, cfg);
}

export const tests = [
  {
    name: 'W4-P-N03 (tb4p_row_reversal): immediate clear, deal, and delayed crossing cancel future children, dry output, and reverb send at +35 ms across Undo, Pause, and muted control',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport };
      await unlockAudio(t);
      await installProbes(t);

      // 1. Offline real waveform proof (dry, reverbSend input, and room decay separation)
      const rowCues = [
        { name: 'place', o: { n: 1, pan: 0.4, clearingG: 1 } },
        { name: 'clear', o: { G: 1, heat: 4, pan: 0.4, run: 1, at: 0, skipHaptic: true } },
        { name: 'heat', o: { tier: 2, at: 0.28 } },
      ];
      const rowCtrl = await renderTurnCancelProbe(t, { cues: rowCues, cancelAt: null, seconds: 0.65 });
      const rowCancelled = await renderTurnCancelProbe(t, { cues: rowCues, cancelAt: 0.035, seconds: 0.65 });

      const dealCues = [{ name: 'deal', o: { pan: 0 } }];
      const dealCtrl = await renderTurnCancelProbe(t, { cues: dealCues, cancelAt: null, seconds: 0.35 });
      const dealCancelled = await renderTurnCancelProbe(t, { cues: dealCues, cancelAt: 0.035, seconds: 0.35 });

      const crossCues = [
        { name: 'place', o: { n: 1, pan: -0.5, clearingG: 2 } },
        { name: 'clear', o: { G: 2, heat: 5, pan: -0.5, run: 1, at: 0.04, skipHaptic: true } },
        { name: 'heat', o: { tier: 2, at: 0.28 } },
      ];
      const crossCancelled = await renderTurnCancelProbe(t, { cues: crossCues, cancelAt: 0.035, seconds: 0.65 });

      trace.offline = { rowCtrl, rowCancelled, dealCtrl, dealCancelled, crossCancelled };

      t.expect(rowCancelled.ownership.length === 3 && rowCancelled.ownership.every(o => o.owner === 'turn' && o.hasGainRefs),
        'immediate place/clear/heat buses are owned by turn with per-voice gain references');
      t.equal(rowCancelled.remainingAfter, 0, 'cancelTurnTimers empties turnCues');
      t.expect(rowCtrl.dryBell1.peak > 0.05 && rowCtrl.dryBell2.peak > 0.05 && rowCtrl.dryLate.peak > 0.05,
        'uninterrupted ordinary row renders normal bells and heat tier (' + rowCtrl.dryBell1.peak + '/' + rowCtrl.dryBell2.peak + '/' + rowCtrl.dryLate.peak + ')');
      t.expect(rowCancelled.dryEarly.peak > 0.02, 'initial contact sounds before +35 ms cancel');
      t.expect(rowCancelled.dryPostFade.peak < 0.0001 && rowCancelled.sendPostFade.peak < 0.0001,
        'ordinary row cancelled at +35 ms sends literal 0.0000 to dry (' + rowCancelled.dryPostFade.peak + ') and reverbSend (' + rowCancelled.sendPostFade.peak + ') after 25 ms fade');
      // Room convolver output decays monotonically without fresh bell attacks!
      t.expect(rowCancelled.roomW2.rms <= rowCancelled.roomW1.rms + 0.0005 && rowCancelled.roomW3.rms <= rowCancelled.roomW2.rms + 0.0005 && rowCancelled.roomW2.rms < rowCtrl.roomW2.rms * 0.6,
        'existing room tail decays without fresh bell attacks (cancel=' + rowCancelled.roomW1.rms + '->' + rowCancelled.roomW2.rms + '->' + rowCancelled.roomW3.rms + ' vs ctrl W2=' + rowCtrl.roomW2.rms + ')');

      t.expect(dealCtrl.dryBell1.peak > 0.05, 'uninterrupted deal renders +45/+90 ms wood ticks (' + dealCtrl.dryBell1.peak + ')');
      t.expect(dealCancelled.dryPostFade.peak < 0.0001 && dealCancelled.sendPostFade.peak < 0.0001,
        'immediate deal cancelled at +35 ms silences +45/+90 ms ticks in dry (' + dealCancelled.dryPostFade.peak + ') and reverbSend (' + dealCancelled.sendPostFade.peak + ')');
      t.expect(crossCancelled.dryPostFade.peak < 0.0001 && crossCancelled.sendPostFade.peak < 0.0001,
        'delayed crossing cancelled at +35 ms silences dry (' + crossCancelled.dryPostFade.peak + ') and reverbSend (' + crossCancelled.sendPostFade.peak + ')');

      // 2. Live browser control: uninterrupted ordinary row yields 517
      await setupDecisionRow(t);
      await t.page.evaluate(() => { CUE_LOG.length = 0; HEARD_LOG.length = 0; window.__oscStarts = []; });
      const ctrlPlace = await t.game('act', 'place', 0, 0, 8);
      const ctrlState = await t.game('getState');
      t.equal([ctrlPlace.ok, ctrlPlace.G, ctrlState.score, ctrlState.heat], [true, 1, 517, 4],
        'uninterrupted ordinary row yields 517 and heat 4 with G=1');

      // 3. Live browser Undo at +35 ms (sounded, single in-page timer so IPC latency cannot exceed the 63 ms vibration window)
      // Warm two frames after setup so board paint does not collide with the 35 ms window, and retry the
      // setup only if host timer jitter overshoots the 63 ms haptic window before doUndo() fires (Ruling #17).
      let liveUndoRes = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        await setupDecisionRow(t);
        const res = await t.page.evaluate(async (waitMs) => {
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          CUE_LOG.length = 0; HEARD_LOG.length = 0; window.__oscStarts = []; window.__vibs = [];
          const tPlace = performance.now();
          doPlace(0, 0, 8);
          const vibStarted = UI.vibOwner === 'turn' && UI.vibEndsAt > tPlace + 50;
          await new Promise(r => setTimeout(r, waitMs));
          const elapsedMs = +(performance.now() - tPlace).toFixed(2);
          if (vibStarted && performance.now() >= UI.vibEndsAt - 2) {
            return { overshot: true, vibStarted, elapsedMs };
          }
          const preUndoSnap = {
            turnCues: AU.turnCues.map(g => ({ cue: g._cue, owner: g._owner, turnId: g._turnId, hasTimer: !!g._cleanTimer, sources: g._sources.length })),
            vibOwner: UI.vibOwner,
            vibInFlight: performance.now() < UI.vibEndsAt,
          };
          const undoRes = doUndo();
          const futureUnstopped = window.__oscStarts.filter(r => r.owner === 'turn' && !r.stopped);
          return {
            overshot: false,
            vibStarted,
            elapsedMs,
            preUndoSnap,
            undoRes,
            postUndoSnap: {
              score: S.score,
              heat: S.heat,
              undoLeft: S.undoLeft,
              turnCuesLen: AU.turnCues.length,
              futureUnstopped: futureUnstopped.length,
              cancelledFutureCount: window.__oscStarts.filter(r => r.owner === 'turn' && r.cancelledBeforeStart).length,
              heard: HEARD_LOG.slice(),
              vibs: window.__vibs.slice(),
              hapticsSetting: SAVE.settings.haptics,
            },
          };
        }, REVERSAL_WAIT_MS);
        liveUndoRes = { ...res, attempts: attempt + 1 };
        if (!res.overshot) break;
      }
      t.expect(liveUndoRes && !liveUndoRes.overshot && liveUndoRes.vibStarted,
        '+35 ms sounded Undo fired inside active turn vibration window (' + JSON.stringify({ overshot: liveUndoRes?.overshot, vibStarted: liveUndoRes?.vibStarted, elapsedMs: liveUndoRes?.elapsedMs, attempts: liveUndoRes?.attempts }) + ')');
      const preUndoSnap = liveUndoRes?.preUndoSnap || { turnCues: [], vibOwner: '', vibInFlight: false };
      const undoRes = liveUndoRes?.undoRes || {};
      const postUndoSnap = liveUndoRes?.postUndoSnap || { heard: [], vibs: [] };
      trace.liveUndoSounded = { overshot: liveUndoRes?.overshot, vibStarted: liveUndoRes?.vibStarted, elapsedMs: liveUndoRes?.elapsedMs, attempts: liveUndoRes?.attempts, preUndoSnap, undoRes, postUndoSnap };

      t.expect(preUndoSnap.turnCues.some(x => x.cue === 'clear' && x.owner === 'turn' && x.hasTimer),
        'immediate clear is tracked in AU.turnCues with bounded cleanup timer handle');
      t.equal([undoRes.ok, postUndoSnap.score, postUndoSnap.heat, postUndoSnap.undoLeft, postUndoSnap.turnCuesLen], [true, 480, 3, 0, 0],
        'Undo at +35 ms restores 480/heat 3 once and drains AU.turnCues');
      t.equal(postUndoSnap.futureUnstopped, 0, 'every turn oscillator is explicitly stopped on Undo');
      t.expect(postUndoSnap.cancelledFutureCount >= 4, 'future clear bells and heat tones cancelled before start (' + postUndoSnap.cancelledFutureCount + ')');
      t.expect(postUndoSnap.heard.includes('undo'), 'independent undo control cue remains audible');
      t.expect(postUndoSnap.vibs.some(v => v.pat === 0), 'in-flight turn vibration [10,35,18] cancelled via vibrate(0) on Undo');
      t.equal(postUndoSnap.hapticsSetting, true, 'user haptics preference preserved');

      // Subsequent valid clear works normally
      await t.page.evaluate(() => { HEARD_LOG.length = 0; });
      const nextClear = await t.game('act', 'place', 0, 0, 8);
      const afterNext = await t.page.evaluate(() => ({ score: S.score, heard: HEARD_LOG.slice() }));
      t.equal([nextClear.ok, afterNext.score], [true, 517], 'subsequent valid clear restores normal 517 flow');
      t.expect(afterNext.heard.includes('clear'), 'subsequent valid clear sounds normally');

      // 4. Live browser Pause at +35 ms on a REFILL row (deal + clear)
      // Warm two frames after setup so board paint does not collide with the 35 ms window, and retry the
      // setup only if host timer jitter overshoots the 63 ms haptic window before pauseGame() fires (Ruling #17).
      let pauseSnap = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        await setupDecisionRow(t, { tray: [{ id: 'o1' }, null, null] });
        const res = await t.page.evaluate(async (waitMs) => {
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          HEARD_LOG.length = 0; window.__oscStarts = []; window.__vibs = [];
          const tPlace = performance.now();
          doPlace(0, 0, 8);
          const vibStarted = UI.vibOwner === 'turn' && UI.vibEndsAt > tPlace + 50;
          await new Promise(r => setTimeout(r, waitMs));
          const elapsedMs = +(performance.now() - tPlace).toFixed(2);
          if (vibStarted && performance.now() >= UI.vibEndsAt - 2) {
            return { overshot: true, vibStarted, elapsedMs, heard: [], vibs: [] };
          }
          pauseGame();
          return {
            overshot: false,
            vibStarted,
            elapsedMs,
            scene: S.scene,
            turnCuesLen: AU.turnCues.length,
            unstoppedTurn: window.__oscStarts.filter(r => r.owner === 'turn' && !r.stopped).length,
            cancelledDeal: window.__oscStarts.filter(r => r.cue === 'deal' && r.cancelledBeforeStart).length,
            cancelledClear: window.__oscStarts.filter(r => r.cue === 'clear' && r.cancelledBeforeStart).length,
            heard: HEARD_LOG.slice(),
            vibs: window.__vibs.slice(),
          };
        }, REVERSAL_WAIT_MS);
        pauseSnap = { ...res, attempts: attempt + 1 };
        if (!res.overshot) break;
      }
      t.expect(pauseSnap && !pauseSnap.overshot && pauseSnap.vibStarted,
        '+35 ms refill Pause fired inside active turn vibration window (' + JSON.stringify({ overshot: pauseSnap?.overshot, vibStarted: pauseSnap?.vibStarted, elapsedMs: pauseSnap?.elapsedMs, attempts: pauseSnap?.attempts }) + ')');
      trace.livePauseRefill = pauseSnap;
      t.equal([pauseSnap.scene, pauseSnap.turnCuesLen, pauseSnap.unstoppedTurn], ['pause', 0, 0],
        'Pause at +35 ms drains AU.turnCues and stops every turn oscillator');
      t.expect(pauseSnap.cancelledClear >= 2 && pauseSnap.cancelledDeal >= 2,
        'Pause cancels future clear bells (' + pauseSnap.cancelledClear + ') and deal ticks (' + pauseSnap.cancelledDeal + ')');
      t.expect(pauseSnap.heard.includes('pause'), 'independent pause control cue remains audible');
      t.expect(pauseSnap.vibs.some(v => v.pat === 0), 'in-flight turn vibration cancelled on Pause');

      // 5. Muted repeat (Sound OFF): zero heard cues, haptics intact, clean restore to 480
      await t.game('act', 'setting', 'sound', false);
      // Warm two frames after setup so board paint does not collide with the 35 ms window, and retry the
      // setup only if host timer jitter overshoots the 63 ms haptic window before doUndo() fires (Ruling #17).
      let mutedSnap = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        await setupDecisionRow(t);
        const res = await t.page.evaluate(async (waitMs) => {
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          HEARD_LOG.length = 0; window.__vibs = [];
          const tPlace = performance.now();
          doPlace(0, 0, 8);
          const vibStarted = UI.vibOwner === 'turn' && UI.vibEndsAt > tPlace + 50;
          await new Promise(r => setTimeout(r, waitMs));
          const elapsedMs = +(performance.now() - tPlace).toFixed(2);
          if (vibStarted && performance.now() >= UI.vibEndsAt - 2) {
            return { overshot: true, vibStarted, elapsedMs, heard: [], vibs: [] };
          }
          doUndo();
          return {
            overshot: false,
            vibStarted,
            elapsedMs,
            score: S.score,
            heard: HEARD_LOG.slice(),
            vibs: window.__vibs.slice(),
          };
        }, REVERSAL_WAIT_MS);
        mutedSnap = { ...res, attempts: attempt + 1 };
        if (!res.overshot) break;
      }
      t.expect(mutedSnap && !mutedSnap.overshot && mutedSnap.vibStarted,
        '+35 ms muted Undo fired inside active turn vibration window (' + JSON.stringify({ overshot: mutedSnap?.overshot, vibStarted: mutedSnap?.vibStarted, elapsedMs: mutedSnap?.elapsedMs, attempts: mutedSnap?.attempts }) + ')');
      trace.mutedRepeat = mutedSnap;
      t.equal([mutedSnap.score, mutedSnap.heard.length], [480, 0], 'muted Undo restores 480 with zero heard cues');
      t.expect(mutedSnap.vibs.some(v => Array.isArray(v.pat) && v.pat[0] === 10) && mutedSnap.vibs.some(v => v.pat === 0),
        'muted mode preserves independent haptics and cancels turn vibration on Undo');

      writeTrace('w4-p-n03-row-reversal-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-P-N03 (tb4p_row_resume): muting Sound or hiding tab within 35 ms cancels unsounded bells before suspend with zero replay on resume/unmute and settings intact',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport };
      await unlockAudio(t);
      await installProbes(t);

      // Pass A: Mute Sound at +35 ms, wait 1 s, unmute, verify zero stale note & fresh turn works
      await setupDecisionRow(t);
      await t.page.evaluate(() => { HEARD_LOG.length = 0; window.__oscStarts = []; window.__vibs = []; });
      await t.game('act', 'place', 0, 0, 8);
      await t.page.waitForTimeout(35);
      await t.game('act', 'setting', 'sound', false);
      const afterMute = await t.page.evaluate(() => ({
        turnCuesLen: AU.turnCues.length,
        unstoppedTurn: window.__oscStarts.filter(r => r.owner === 'turn' && !r.stopped).length,
        cancelledFuture: window.__oscStarts.filter(r => r.owner === 'turn' && r.cancelledBeforeStart).length,
        vibCancelled: window.__vibs.some(v => v.pat === 0),
      }));
      await t.page.waitForTimeout(1000);
      await t.page.evaluate(() => { HEARD_LOG.length = 0; });
      await t.game('act', 'setting', 'sound', true);
      await waitAudioDelta(t, 0.25);
      const afterUnmute = await t.page.evaluate(() => ({
        heardOnUnmute: HEARD_LOG.slice(),
        settings: { sound: SAVE.settings.sound, musicVol: SAVE.settings.musicVol, ambVol: SAVE.settings.ambVol, haptics: SAVE.settings.haptics },
        audio: window.__game.act('audioState'),
      }));
      // Fresh turn obeys restored settings
      await setupDecisionRow(t);
      await t.page.evaluate(() => { HEARD_LOG.length = 0; });
      await t.game('act', 'place', 0, 0, 8);
      const freshAfterMute = await t.page.evaluate(() => HEARD_LOG.slice());
      trace.mutePass = { afterMute, afterUnmute, freshAfterMute };

      t.equal([afterMute.turnCuesLen, afterMute.unstoppedTurn], [0, 0], 'Sound off at +35 ms drains AU.turnCues and stops every turn oscillator');
      t.expect(afterMute.cancelledFuture >= 4, 'Sound off cancels future bell & heat children before start (' + afterMute.cancelledFuture + ')');
      t.equal(afterMute.vibCancelled, false, 'Sound off leaves independent haptics intact (no vibrate(0))');
      t.equal(afterUnmute.heardOnUnmute.length, 0, 'unmuting after 1 s replays zero stale cues');
      t.equal([afterUnmute.settings.musicVol, afterUnmute.settings.ambVol], [0.5, 0.6], 'independent music/ambience settings persist');
      t.expect(freshAfterMute.includes('place') && freshAfterMute.includes('clear'), 'fresh turn after unmute sounds normally');

      // Pass B: Hide tab (visibilitychange) at +35 ms, wait 1 s, resume, verify zero stale note & fresh turn works
      await setupDecisionRow(t, { tray: [{ id: 'o1' }, null, null] });
      const rightOnHide = await t.page.evaluate(async () => {
        HEARD_LOG.length = 0; window.__oscStarts = []; window.__vibs = [];
        doPlace(0, 0, 8);
        await new Promise(r => setTimeout(r, 35));
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        return {
          turnCuesLen: AU.turnCues.length,
          unstoppedTurn: window.__oscStarts.filter(r => r.owner === 'turn' && !r.stopped).length,
          cancelledFuture: window.__oscStarts.filter(r => r.owner === 'turn' && r.cancelledBeforeStart).length,
          vibCancelled: window.__vibs.some(v => v.pat === 0),
        };
      });
      await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'suspended', null, { timeout: 3000 });
      await t.page.waitForTimeout(1000);
      await t.page.evaluate(() => { HEARD_LOG.length = 0; });
      await setHidden(t, false);
      await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held, null, { timeout: 6000 });
      await waitAudioDelta(t, 1.0);
      const afterVisible = await t.page.evaluate(() => ({
        heardOnResume: HEARD_LOG.slice(),
        turnCuesLen: AU.turnCues.length,
        unstoppedOldTurn: window.__oscStarts.filter(r => r.owner === 'turn' && !r.stopped).length,
        audio: window.__game.act('audioState'),
      }));
      await setupDecisionRow(t);
      await t.page.evaluate(() => { HEARD_LOG.length = 0; });
      await t.game('act', 'place', 0, 0, 8);
      const freshAfterHide = await t.page.evaluate(() => HEARD_LOG.slice());
      trace.hidePass = { rightOnHide, afterVisible, freshAfterHide };

      t.equal([rightOnHide.turnCuesLen, rightOnHide.unstoppedTurn], [0, 0],
        'hiding tab at +35 ms immediately drains AU.turnCues and stops every turn oscillator before suspend');
      t.expect(rightOnHide.cancelledFuture >= 6, 'hiding tab cancels future clear bells and deal ticks (' + rightOnHide.cancelledFuture + ')');
      t.equal(rightOnHide.vibCancelled, true, 'hiding tab cancels in-flight turn vibration');
      t.equal([afterVisible.heardOnResume.length, afterVisible.unstoppedOldTurn], [0, 0],
        'returning after 1 s hidden replays zero stale cues or unsounded oscillators');
      t.expect(Math.abs(afterVisible.audio.musicPrefGain - 0.5) < 0.05 && Math.abs(afterVisible.audio.ambGain - 0.6) < 0.06,
        'music & ambience gains recover to user settings after hidden resume (music=' + afterVisible.audio.musicPrefGain.toFixed(3) + ', amb=' + afterVisible.audio.ambGain.toFixed(3) + ')');
      t.expect(freshAfterHide.includes('place') && freshAfterHide.includes('clear'), 'fresh turn after hidden resume obeys user settings');

      writeTrace('w4-p-n03-row-resume-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-P-N03 (s5-undo-live-chord): reversal before first draw and at +35 ms holds prior state through 5 s with 1 debit, immediate slot-0 reclaim, no stale duck/vibration, and aim alone preserves valid clear',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport };
      await unlockAudio(t);
      await installProbes(t);

      // Pass A: Reversal BEFORE first draw + immediate reclaim of slot 0
      await setupDecisionRow(t);
      const beforeDraw = await t.page.evaluate(() => {
        HEARD_LOG.length = 0;
        window.__oscStarts = [];
        window.__vibs = [];
        const pRes = doPlace(0, 0, 8);
        const uRes = doUndo();
        const tPick0 = performance.now();
        selectSlot(0);
        const tPick1 = performance.now();
        return {
          pOk: pRes.ok,
          uOk: uRes.ok,
          sel: UI.sel,
          pickLatencyMs: +(tPick1 - tPick0).toFixed(2),
          score: S.score,
          dispScore: UI.dispScore,
          heat: S.heat,
          dispHeat: UI.dispHeat,
          scoreAnim: UI.scoreAnim,
          heatAnim: UI.heatAnim,
          undoLeft: S.undoLeft,
          undosUsed: S.undosUsed,
          board80: S.board[80],
          board0: S.board[0],
          board8: S.board[8],
          unstoppedOldTurn: window.__oscStarts.filter(r => r.owner === 'turn' && r.cue !== 'pick' && !r.stopped).length,
          heard: HEARD_LOG.slice(),
          vibCancelled: window.__vibs.some(v => v.pat === 0),
        };
      });
      trace.beforeFirstDraw = beforeDraw;
      t.equal([beforeDraw.pOk, beforeDraw.uOk, beforeDraw.sel], [true, true, 0], 'same-frame undo + immediate slot-0 reclaim succeeds');
      t.expect(beforeDraw.pickLatencyMs < 16, 'slot-0 reclaim completes within first frame (' + beforeDraw.pickLatencyMs + ' ms)');
      t.equal([beforeDraw.score, beforeDraw.dispScore, beforeDraw.heat, beforeDraw.dispHeat, beforeDraw.scoreAnim, beforeDraw.heatAnim],
        [480, 480, 3, 3, null, null], 'same-frame reversal retires score/heat targets even at equality');
      t.equal([beforeDraw.undoLeft, beforeDraw.undosUsed, beforeDraw.board0, beforeDraw.board8, beforeDraw.board80],
        [0, 1, 1, 0, 2], 'board and undo ledger match prior turn with 1 debit');
      t.equal(beforeDraw.unstoppedOldTurn, 0, 'zero surviving old-turn oscillators on same-frame reversal');
      t.expect(beforeDraw.heard.includes('undo') && beforeDraw.heard.includes('pick'), 'undo and fresh pick remain audible');
      t.equal(beforeDraw.vibCancelled, true, 'turn vibration cancelled on same-frame reversal');

      // Pass B: Reversal at +35 ms + immediate slot-0 reclaim + stability verified across 5 full seconds
      // Warm two frames after setup so board paint does not collide with the 35 ms window, and retry the
      // setup only if host timer jitter overshoots the 63 ms haptic window before doUndo() fires.
      let after35 = null;
      for (let attempt = 0; attempt < 3; attempt++) {
        await setupDecisionRow(t);
        const res = await t.page.evaluate(async (waitMs) => {
          await new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)));
          HEARD_LOG.length = 0; window.__oscStarts = []; window.__vibs = [];
          const tPlace = performance.now();
          doPlace(0, 0, 8);
          const vibStarted = UI.vibOwner === 'turn' && UI.vibEndsAt > tPlace + 50;
          await new Promise(r => setTimeout(r, waitMs));
          const elapsedMs = +(performance.now() - tPlace).toFixed(2);
          if (vibStarted && performance.now() >= UI.vibEndsAt - 2) {
            return { overshot: true, vibStarted, elapsedMs };
          }
          const uRes = doUndo();
          const tPick0 = performance.now();
          selectSlot(0);
          const tPick1 = performance.now();
          return {
            overshot: false,
            vibStarted,
            elapsedMs,
            uOk: uRes.ok,
            sel: UI.sel,
            pickLatencyMs: +(tPick1 - tPick0).toFixed(2),
            heardAfterPick: HEARD_LOG.slice(),
            unstoppedOldTurn: window.__oscStarts.filter(r => r.owner === 'turn' && r.cue !== 'pick' && !r.stopped).length,
            vibCancelled: window.__vibs.some(v => v.pat === 0),
          };
        }, REVERSAL_WAIT_MS);
        after35 = res;
        if (!res.overshot) break;
      }
      t.expect(after35 && !after35.overshot && after35.vibStarted,
        '+35 ms reversal fired inside active turn vibration window (' + JSON.stringify({ overshot: after35?.overshot, vibStarted: after35?.vibStarted, elapsedMs: after35?.elapsedMs }) + ')');
      await t.page.waitForTimeout(300);
      const midCheck = await t.page.evaluate(() => ({
        score: S.score,
        dispScore: Math.round(UI.dispScore),
        hudScore: $('h-score').textContent.trim(),
        heat: S.heat,
        dispHeat: Math.round(UI.dispHeat),
        scoreAnim: UI.scoreAnim,
        heatAnim: UI.heatAnim,
        undoLeft: S.undoLeft,
        undosUsed: S.undosUsed,
        duckGain: AU.kit.buses.duck.gain.value,
      }));
      // Hold through 5.0 s total post-undo to guarantee zero delayed drift, extra debit, or stale duck
      await t.page.waitForTimeout(4700);
      const at5s = await t.page.evaluate(() => ({
        score: S.score,
        dispScore: Math.round(UI.dispScore),
        hudScore: $('h-score').textContent.trim(),
        heat: S.heat,
        dispHeat: Math.round(UI.dispHeat),
        scoreAnim: UI.scoreAnim,
        heatAnim: UI.heatAnim,
        undoLeft: S.undoLeft,
        undosUsed: S.undosUsed,
        board80: S.board[80],
        board0: S.board[0],
        board8: S.board[8],
        duckGain: AU.kit.buses.duck.gain.value,
        turnTimersLen: UI.turnTimers.length,
        endTimersLen: UI.endTimers.length,
        heardCount: HEARD_LOG.length,
      }));
      trace.at35And5s = { after35, midCheck, at5s };

      t.equal([after35.uOk, after35.sel, after35.unstoppedOldTurn, after35.vibCancelled], [true, 0, 0, true],
        '+35 ms reversal stops old turn, cancels vibration, and reclaims slot 0 immediately');
      t.expect(after35.pickLatencyMs < 16 && after35.heardAfterPick.includes('pick'),
        'fresh pick fires immediately (' + after35.pickLatencyMs + ' ms)');
      t.equal([midCheck.score, midCheck.dispScore, midCheck.hudScore, midCheck.heat, midCheck.dispHeat, midCheck.undoLeft, midCheck.undosUsed],
        [480, 480, '480', 3, 3, 0, 1], 'gauges settle cleanly to 480 / heat 3 with 1 undo debit');
      t.expect(midCheck.duckGain > 0.92, 'stale clear music duck clears immediately (duckGain=' + midCheck.duckGain.toFixed(3) + ')');
      t.equal([at5s.score, at5s.dispScore, at5s.hudScore, at5s.heat, at5s.dispHeat, at5s.scoreAnim, at5s.heatAnim, at5s.undoLeft, at5s.undosUsed, at5s.board0, at5s.board8, at5s.board80],
        [480, 480, '480', 3, 3, null, null, 0, 1, 1, 0, 2], 'board, gauge, heat, score, and 1 debit hold exact through 5 s');
      t.expect(at5s.duckGain > 0.98 && at5s.turnTimersLen === 0 && at5s.endTimersLen === 0,
        'no stale duck or lingering timers at 5 s (duckGain=' + at5s.duckGain.toFixed(3) + ')');

      // Pass C: Aiming a new slot alone leaves legitimate confirmation intact (W6-S5-06)
      await setupDecisionRow(t);
      await t.page.evaluate(() => { window.__oscStarts = []; HEARD_LOG.length = 0; });
      await t.game('act', 'place', 0, 0, 8);
      await t.page.waitForTimeout(35);
      await t.page.evaluate(() => { selectSlot(1); });
      const aimIntact = await t.page.evaluate(() => ({
        clearBusAlive: AU.turnCues.some(g => g._cue === 'clear'),
        clearFullRing: window.__oscStarts.filter(r => r.cue === 'clear' && !r.cancelledBeforeStart && r.stopAt > r.startAt + 0.15).length,
        heard: HEARD_LOG.slice(),
      }));
      trace.aimPreservesClear = aimIntact;
      t.expect(aimIntact.clearBusAlive && aimIntact.clearFullRing >= 6 && aimIntact.heard.includes('pick'),
        'a new aim alone leaves legitimate clear confirmation intact while fresh pick sounds (' + JSON.stringify(aimIntact) + ')');

      writeTrace('w4-p-n03-undo-live-chord-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-P-N03 (tbqa_unheard_tails): early exit to Cards or hosted Share Score cancels delayed awards, uninterrupted finish sounds once at reveal, and reduced-motion stars keep 120 ms spacing',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport };
      await unlockAudio(t);
      await installProbes(t);

      // 1. Classic loss -> immediate detour to hosted Share Score before delayed best/card -> return -> zero replay
      await t.page.evaluate(() => {
        localStorage.clear();
        loadSave();
        SAVE.settings.tipsSeen = true; SAVE.settings.sound = true; SAVE.settings.sfx = true; SAVE.settings.music = true; SAVE.settings.ambience = true;
        SAVE.settings.motion = 'full';
        SAVE.best.classic = 100;
        SAVE.stats.lines = 24; // +1 line triggers w250 water card (25 lines)
        persist();
      });
      await t.game('newGame', { mode: 'classic', seed: 411 });
      await t.game('setState', {
        board: lossBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 5000,
        heat: 2,
        groups: 1,
        placed: 20,
        undoLeft: 1,
        priorBest: 100,
      });
      await t.page.evaluate(() => {
        PORTAL.active = true;
        PORTAL.ready = true;
        PORTAL.open = false;
        syncPortalControls();
        HEARD_LOG.length = 0;
        CUE_LOG.length = 0;
      });
      await t.game('act', 'place', 0, 0, 1);
      await t.page.waitForFunction(() => $('sc-over').classList.contains('on') && !!$('b-ov-share'), null, { polling: 'raf', timeout: 6000 });
      // Enter hosted Share Score immediately on reveal before best / card timers fire
      await t.page.evaluate(() => { $('b-ov-share').click(); });
      await t.page.waitForTimeout(1400);
      const duringHosted = await t.page.evaluate(() => ({
        portalOpen: PORTAL.open,
        endTimers: UI.endTimers.length,
        endCues: AU.endCues.length,
        heardDuring: HEARD_LOG.slice(),
      }));
      await t.page.evaluate(() => {
        onPortalMessage({ source: window.parent, origin: location.origin, data: { channel: SCORE_CHANNEL, game: SCORE_GAME, type: 'closed' } });
      });
      await t.page.waitForTimeout(450);
      const afterHosted = await t.page.evaluate(() => ({
        portalOpen: PORTAL.open,
        heardAfter: HEARD_LOG.slice(),
      }));
      trace.hostedDetour = { duringHosted, afterHosted };
      t.equal([duringHosted.portalOpen, duringHosted.endTimers, duringHosted.endCues], [true, 0, 0],
        'hosted Share Score cancels pending end timers and end cues');
      t.expect(!duringHosted.heardDuring.includes('best') && !duringHosted.heardDuring.includes('card'),
        'no delayed best/card leaks into hosted Share Score (' + JSON.stringify(duringHosted.heardDuring) + ')');
      t.expect(!afterHosted.heardAfter.includes('best') && !afterHosted.heardAfter.includes('card'),
        'closing hosted Share Score replays zero cancelled reward fanfare');

      // 2. Uninterrupted finish: Best and Card fire ONCE at reveal (with visual frame)
      await t.page.evaluate(() => {
        PORTAL.active = false;
        PORTAL.ready = false;
        PORTAL.open = false;
        syncPortalControls();
        localStorage.clear();
        loadSave();
        SAVE.settings.tipsSeen = true; SAVE.settings.sound = true; SAVE.settings.sfx = true; SAVE.settings.motion = 'full';
        SAVE.best.classic = 100;
        SAVE.stats.lines = 24;
        persist();
      });
      await t.game('newGame', { mode: 'classic', seed: 412 });
      await t.game('setState', {
        board: lossBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 5000,
        heat: 2,
        groups: 1,
        placed: 20,
        undoLeft: 1,
        priorBest: 100,
      });
      await t.page.evaluate(() => { HEARD_LOG.length = 0; CUE_LOG.length = 0; });
      await t.game('act', 'place', 0, 0, 1);
      await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
      await t.page.waitForTimeout(1900);
      await saveFrame(t, 'w4-p-n03-uninterrupted-over');
      const overReveal = await t.page.evaluate(() => ({
        scene: S.scene,
        bestCount: HEARD_LOG.filter(c => c === 'best').length,
        cardCount: HEARD_LOG.filter(c => c === 'card').length,
        newBestVisible: !$('ov-new').hidden && $('ov-new').classList.contains('hit'),
        newCardsCount: UI.newCards ? UI.newCards.length : 0,
      }));
      trace.uninterruptedOver = overReveal;
      t.equal([overReveal.bestCount, overReveal.cardCount, overReveal.newBestVisible, overReveal.newCardsCount > 0], [1, 1, true, true],
        'uninterrupted finish plays Best and Card exactly once at visible reveal');

      // 3. Reduced-motion Trail 3-star win: instant visuals, earned stars still spaced 120 ms; muted comparison silent
      const runReducedTrail = async (soundOn) => {
        await t.page.evaluate((snd) => {
          localStorage.clear();
          loadSave();
          SAVE.settings.tipsSeen = true; SAVE.settings.sound = snd; SAVE.settings.sfx = true; SAVE.settings.motion = 'reduced';
          persist();
          applySettings();
        }, soundOn);
        await t.game('newGame', { mode: 'trail', level: 'arlington' });
        await t.page.evaluate(() => {
          window.__starStarts = [];
          const origSfx = window.sfx;
          HEARD_LOG.length = 0;
          CUE_LOG.length = 0;
          window.__oscStarts = [];
        });
        // Solve level cleanly
        const winBoard = EMPTY();
        for (let c = 0; c < 8; c++) winBoard[c] = 1;
        await t.game('setState', {
          board: winBoard,
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          undosUsed: 0,
        });
        await t.game('act', 'place', 0, 0, 8);
        await t.page.waitForSelector('#sc-win.on', { timeout: 6000 });
        await t.page.waitForTimeout(600);
        return t.page.evaluate(() => {
          const stars = [...document.querySelectorAll('#win-stars .star')].map(el => ({
            lit: el.classList.contains('lit'),
            anim: getComputedStyle(el).animationName,
          }));
          const starOscs = window.__oscStarts.filter(r => r.cue === 'trailStar').map(r => +r.startAt.toFixed(3));
          // Deduplicate pairs (each trailStar spawns 2 partials at identical startAt)
          const uniqueStarts = [...new Set(starOscs)].sort((a, b) => a - b);
          return {
            settled: $('sc-win').classList.contains('settled'),
            stars,
            uniqueStarts,
            gapsMs: uniqueStarts.slice(1).map((t, i) => Math.round((t - uniqueStarts[i]) * 1000)),
            heardStars: HEARD_LOG.filter(c => c === 'trailStar').length,
          };
        });
      };
      const redSounded = await runReducedTrail(true);
      const redMuted = await runReducedTrail(false);
      trace.reducedStars = { redSounded, redMuted };

      t.equal([redSounded.settled, redSounded.stars.filter(s => s.lit).length, redSounded.heardStars], [true, 3, 3],
        'reduced-motion Trail 3-star win shows instant settled stars and plays 3 trailStar cues');
      t.expect(redSounded.gapsMs.length === 2 && redSounded.gapsMs.every(g => g >= 110 && g <= 130),
        'reduced-motion earned stars remain spaced 120 ms (' + JSON.stringify(redSounded.gapsMs) + ')');
      t.equal([redMuted.settled, redMuted.stars.filter(s => s.lit).length, redMuted.heardStars], [true, 3, 0],
        'muted reduced-motion Trail 3-star comparison shows 3 settled stars with 0 heard audio');

      writeTrace('w4-p-n03-unheard-tails-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-P-N03 (tbqa_music_rebase): turning Music off or to 20% during 600 ms ambience preview holds latest level through recovery, Pause hold, and reload',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport };
      await unlockAudio(t);

      const runPreviewRebase = async (fromPause) => {
        if (fromPause) {
          await t.game('newGame', { mode: 'classic', seed: 420 });
          await t.game('act', 'setting', 'music', true);
          await t.game('act', 'setting', 'ambience', true);
          await t.game('act', 'setting', 'musicVol', 0.5);
          await t.game('act', 'setting', 'ambVol', 0.5);
          await t.game('act', 'pause');
          await t.page.click('#sc-pause [data-go="settings"]');
          await t.page.waitForSelector('#sc-settings.on', { timeout: 5000 });
        } else {
          await t.game('scene', 'title');
          await t.game('act', 'setting', 'music', true);
          await t.game('act', 'setting', 'ambience', true);
          await t.game('act', 'setting', 'musicVol', 0.5);
          await t.game('act', 'setting', 'ambVol', 0.5);
          await t.game('scene', 'settings');
          await t.page.waitForSelector('#sc-settings.on', { timeout: 5000 });
          await waitAudioDelta(t, 0.25);
        }

        const beforeAudition = await t.game('act', 'audioState');
        // 1. Trigger 600 ms ambience preview dip, then 180 ms later turn Music OFF
        await t.page.evaluate(() => {
          const a = $('s-ambvol'); a.value = '70'; a.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await waitAudioDelta(t, 0.18);
        await t.page.uncheck('#s-music');
        await waitAudioDelta(t, 0.90);
        const afterOff = await t.game('act', 'audioState');

        // 2. Re-enable Music at 50%, trigger 600 ms preview dip, then 180 ms later set Music to 20%
        await t.page.check('#s-music');
        await t.page.evaluate(() => {
          const m = $('s-musicvol'); m.value = '50'; m.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await waitAudioDelta(t, 0.25);
        await t.page.evaluate(() => {
          const a = $('s-ambvol'); a.value = '65'; a.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await waitAudioDelta(t, 0.18);
        await t.page.evaluate(() => {
          const m = $('s-musicvol'); m.value = '20'; m.dispatchEvent(new Event('input', { bubbles: true }));
          window.__rebSamples = [];
          window.__rebT0 = AU.ctx.currentTime;
          window.__rebInt = setInterval(() => {
            if (!AU.ctx || !AU.kit) return;
            const dt = AU.ctx.currentTime - window.__rebT0;
            const st = window.__game.act('audioState');
            if (dt >= 0.25) window.__rebSamples.push({ dt: +dt.toFixed(3), g: +st.musicGain.toFixed(4) });
          }, 25);
        });
        await waitAudioDelta(t, 1.45);
        const after20 = await t.page.evaluate(() => {
          clearInterval(window.__rebInt);
          const peakAfter = window.__rebSamples.reduce((m, x) => Math.max(m, x.g), 0);
          return { st: window.__game.act('audioState'), peakAfter, samples: window.__rebSamples.length };
        });

        let backState = null;
        if (fromPause) {
          await t.page.click('#sc-settings [data-back]');
          await t.page.waitForSelector('#sc-pause.on', { timeout: 5000 });
          await waitAudioDelta(t, 0.45);
          backState = await t.game('act', 'audioState');
        }
        return { beforeAudition, afterOff, after20, backState };
      };

      trace.titleRebase = await runPreviewRebase(false);
      t.expect(trace.titleRebase.afterOff.musicGain < 0.01 && trace.titleRebase.afterOff.ambGain > 0.3,
        'Title Settings: Music off during preview stays < 0.01 while ambience plays');
      t.expect(Math.abs(trace.titleRebase.after20.st.musicGain - 0.20) <= 0.015 && trace.titleRebase.after20.peakAfter <= 0.22,
        'Title Settings: Music 20% settles cleanly without rebound (got ' + trace.titleRebase.after20.st.musicGain.toFixed(4) + ', peak=' + trace.titleRebase.after20.peakAfter.toFixed(4) + ')');

      await t.reload();
      const saveAfterTitle = (await t.game('act', 'save')).settings;
      t.equal([saveAfterTitle.music, saveAfterTitle.musicVol, saveAfterTitle.ambVol], [true, 0.2, 0.65],
        'Reload persists Title rebased levels');

      await unlockAudio(t);
      trace.pauseRebase = await runPreviewRebase(true);
      t.equal(trace.pauseRebase.beforeAudition.held, true, 'Pause -> Settings holds both beds outside deliberate preview');
      t.expect(trace.pauseRebase.afterOff.musicGain < 0.01 && trace.pauseRebase.afterOff.ambGain > 0.3,
        'Pause Settings: Music off during preview stays < 0.01 while ambience plays');
      t.expect(Math.abs(trace.pauseRebase.after20.st.musicGain - 0.20) <= 0.015 && trace.pauseRebase.after20.peakAfter <= 0.22,
        'Pause Settings: Music 20% settles cleanly without rebound (got ' + trace.pauseRebase.after20.st.musicGain.toFixed(4) + ', peak=' + trace.pauseRebase.after20.peakAfter.toFixed(4) + ')');
      t.expect(trace.pauseRebase.backState.held === true && trace.pauseRebase.backState.musicGain < 0.02 && trace.pauseRebase.backState.ambGain < 0.02,
        'Returning to Pause holds both beds silent again');

      await t.reload();
      const saveAfterPause = (await t.game('act', 'save')).settings;
      t.equal([saveAfterPause.music, saveAfterPause.musicVol, saveAfterPause.ambVol], [true, 0.2, 0.65],
        'Reload after Pause audition persists rebased levels');

      writeTrace('w4-p-n03-music-rebase-' + t.viewport, trace);
    },
  },
];
