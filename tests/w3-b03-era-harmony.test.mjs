// WF-7 Wave 3, Batch W3-B03 — W4-S5-03 (merged W6-S5-11):
// Use the sounding era until the next musical entrance:
// - activeHarmony resolves by intended onset time (scoreAt), so clearing moves before a
//   quantized pending entrance stay in the still-sounding key rather than clashing with
//   the incoming era key.
// - The 4-note era motif ([0, 7, 12, 16] semitones) aligns to the real pendingAt entrance
//   (within <= 1.2 s max quantization and 0.6 s handoff), while Undo, rapid double-era
//   advances, and terminal resolution cancel superseded handles and era oscillators cleanly.
// - Music-off preserves concert fallback pitches (440 / 330 Hz) and +0.48 s era cue while
//   still canceling undone era cues.
// - Springs Act I->II (19->20) and II->III (35->36) express Act through orchestration &
//   warmth floor (0.25 / 0.55), coalesce coincident heat and achievement accents while
//   preserving both goal notices, Clear Spring bonus, and 27 / 11 remaining counts, and
//   Spring Trail stays calm (inten=0, heat=0).
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const EMPTY = () => new Array(81).fill(0);

function writeTrace(name, data) {
  const dir = process.env.W3_B03_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

async function unlockAudio(t) {
  await t.game('act', 'setting', 'tipsSeen', true);
  await t.game('act', 'setting', 'sound', true);
  await t.game('act', 'setting', 'sfx', true);
  await t.game('act', 'setting', 'music', true);
  await t.game('act', 'setting', 'ambience', true);
  await t.game('act', 'setting', 'musicVol', 0.5);
  await t.game('act', 'setting', 'ambVol', 0.5);
  await t.game('act', 'setting', 'volume', 0.7);
  await t.game('act', 'audio', 'click');
  await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held && AU.ctx.currentTime > 0.2, null, { timeout: 6000 });
}

async function installSpy(t) {
  await t.page.evaluate(() => {
    if (!window.__origPlayCueS503) window.__origPlayCueS503 = playCue;
    if (!window.__origToneS503) window.__origToneS503 = tone;
    if (!window.__origOscStopS503) {
      window.__origOscStopS503 = OscillatorNode.prototype.stop;
      OscillatorNode.prototype.stop = function (when) {
        if (this.__s503Rec) {
          this.__s503Rec.stops.push(when === undefined ? null : +when.toFixed(4));
        }
        return window.__origOscStopS503.apply(this, arguments);
      };
    }
    if (!window.__origCreateOscS503) {
      window.__origCreateOscS503 = BaseAudioContext.prototype.createOscillator;
      BaseAudioContext.prototype.createOscillator = function () {
        const osc = window.__origCreateOscS503.apply(this, arguments);
        if (window.__s503CurTone) {
          osc.__s503Rec = window.__s503CurTone;
        }
        return osc;
      };
    }
    window.__s503Events = [];
    let curCue = null;
    tone = (f, tt, dur, type = 'sine', vol = 0.25, f2 = null, att = 0.005) => {
      const tRec = { f: +f.toFixed(2), t: +tt.toFixed(4), type, vol, stops: [] };
      if (curCue) curCue.tones.push(tRec);
      window.__s503CurTone = tRec;
      try { return window.__origToneS503(f, tt, dur, type, vol, f2, att); }
      finally { window.__s503CurTone = null; }
    };
    playCue = (name, o, at) => {
      const now = AU.ctx ? AU.ctx.currentTime : 0;
      const h = AU.kit ? AU.kit.music.handles() : null;
      const rec = {
        name,
        at: +at.toFixed(4),
        now: +now.toFixed(4),
        ahead: +(at - now).toFixed(4),
        sounding: AU.kit ? (Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.soundingScore) || null) : null,
        pending: AU.kit ? (Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.pendingScore) || null) : null,
        pendingAt: AU.kit && AU.kit.music.pendingAt != null ? +AU.kit.music.pendingAt.toFixed(4) : null,
        activeGain: h && h.active ? +h.active.gain.toFixed(4) : null,
        tones: [],
      };
      window.__s503Events.push(rec);
      const prev = curCue;
      curCue = rec;
      try { return window.__origPlayCueS503(name, o, at); }
      finally { curCue = prev; }
    };
  });
}

const resetSpy = (t) => t.page.evaluate(() => { window.__s503Events = []; });
const readSpy = (t) => t.page.evaluate(() => window.__s503Events.slice());

async function waitUntilAudioTime(t, target) {
  await t.page.waitForFunction((ts) => AU.ctx && AU.ctx.currentTime >= ts, target, { timeout: 10000 });
  return t.page.evaluate(() => AU.ctx.currentTime);
}

const hzToMidi = (f) => Math.round(69 + 12 * Math.log2(f / 440));
const hzToPc = (f) => ((hzToMidi(f) % 12) + 12) % 12;

// Prepare a Classic ancient board at score 149 with row 0 ready to clear (crosses 150 -> frontier)
// and row 1 ready to clear on a follow-up placement during the pending wait (stray tile at (8,8)
// prevents empty-board Clear Spring bonus from accidentally pushing score past 400).
function twoRowClassicBoard() {
  const b = EMPTY();
  for (let c = 0; c < 8; c++) b[c] = 1;           // row 0: 8 cells, (0,8) completes clear #1
  for (let c = 0; c < 8; c++) b[9 + c] = 2;       // row 1: 8 cells, (1,8) completes clear #2
  b[80] = 3;                                      // keeps board non-empty after row 1 clear
  return b;
}

const C_PENTA_PCS = [0, 2, 4, 7, 9];
const B_PENTA_PCS = [11, 1, 3, 6, 8];

async function waitHalfBarPhase(t, enterAt, minOff, maxOff) {
  await t.page.waitForFunction(([ea, lo, hi]) => {
    if (!AU.ctx) return false;
    const elapsed = AU.ctx.currentTime - ea;
    if (elapsed < 0.08) return false;
    const ph = ((elapsed % 2.0) + 2.0) % 2.0;
    return ph >= lo && ph <= hi;
  }, [enterAt, minOff, maxOff], { timeout: 10000 });
  return t.page.evaluate(() => AU.ctx.currentTime);
}

export const tests = [
  {
    name: 'W4-S5-03 (thermal_audio_era_boundary): early & late bar crossings keep contact immediate, keep fast follow-up clears in sounding ancient key, align 4-note era motif to pendingAt, cancel cleanly on Undo, and match music-off fallbacks',
    viewports: BOTH,
    async run(t) {
      await unlockAudio(t);
      await installSpy(t);
      const trace = { viewport: t.viewport, orders: {} };

      // Helper to start fresh Classic in ancient and return its bar anchor (enterAt).
      async function startAncient(musicOn) {
        await t.game('act', 'setting', 'music', musicOn);
        await t.game('newGame', { mode: 'classic', seed: 11 });
        await t.game('setState', {
          board: twoRowClassicBoard(),
          tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
          score: 149, era: 0, heat: 0, bestHeat: 0, groups: 0, placed: 5, undoLeft: 3,
        });
        await t.game('scene', 'game');
        await t.page.waitForFunction(() => {
          const h = AU.kit && AU.kit.music.handles();
          return h && h.active && h.active.score === SCORES.ancient && AU.ctx.currentTime >= h.active.enterAt + 0.08;
        }, null, { timeout: 6000 });
        return t.page.evaluate(() => {
          const h = AU.kit.music.handles();
          return { enterAt: h.active.enterAt, now: AU.ctx.currentTime };
        });
      }

      // 1A. Music ON — EARLY in half-bar (halfBar=2.0 s for ancient @ 60 bpm; phase in [0.12, 0.45] -> ~1.2 s clamped wait).
      {
        const anc = await startAncient(true);
        await waitHalfBarPhase(t, anc.enterAt, 0.12, 0.45);
        await resetSpy(t);

        const r1 = await t.game('act', 'place', 0, 0, 8);
        t.expect(r1.ok && r1.G === 1, 'early/music-on: move 1 clears row 0 and crosses 150');
        const snap1 = await t.page.evaluate(() => {
          const h = AU.kit.music.handles();
          return {
            now: +AU.ctx.currentTime.toFixed(4),
            era: S.era,
            score: S.score,
            sounding: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.soundingScore) || null,
            pending: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.pendingScore) || null,
            pendingAt: AU.kit.music.pendingAt != null ? +AU.kit.music.pendingAt.toFixed(4) : null,
            activeRetireAt: h.active ? +h.active.retireAt.toFixed(4) : null,
            activeRetireEnd: h.active ? +h.active.retireEnd.toFixed(4) : null,
            pendingFadeEnd: h.pending ? +h.pending.fadeEnd.toFixed(4) : null,
            harmNowPc: activeHarmony() ? activeHarmony().pc : null,
          };
        });
        t.equal(snap1.sounding, 'ancient', 'early/music-on: ancient remains the sounding era during wait');
        t.equal(snap1.pending, 'frontier', 'early/music-on: frontier is scheduled as pending');
        const waitSec = snap1.pendingAt - snap1.now;
        t.expect(waitSec >= 0.70 && waitSec <= 1.25, 'early/music-on: quantization wait is in [0.70, 1.25] s (got ' + waitSec.toFixed(3) + ' s)');
        t.expect(Math.abs((snap1.activeRetireEnd - snap1.activeRetireAt) - 0.6) <= 0.02, 'early/music-on: outgoing handoff fade is 0.6 s');
        t.expect(Math.abs((snap1.pendingFadeEnd - snap1.pendingAt) - 0.6) <= 0.02, 'early/music-on: incoming handoff fade is 0.6 s');
        t.equal(snap1.harmNowPc, 0, 'early/music-on: activeHarmony() before pendingAt resolves to ancient C-major (pc=0), NOT frontier B-major (pc=11)');

        // Fast follow-up clearing move BEFORE pendingAt: must use STILL-SOUNDING ancient key (pc=0, C5=523.25 Hz)!
        const r2 = await t.game('act', 'place', 1, 1, 8);
        t.expect(r2.ok && r2.G === 1, 'early/music-on: fast follow-up move 2 clears row 1 before pendingAt');
        const evs = await readSpy(t);
        const places = evs.filter(e => e.name === 'place');
        const clears = evs.filter(e => e.name === 'clear');
        const eras = evs.filter(e => e.name === 'era');
        t.equal(places.length, 2, 'early/music-on: both place strikes recorded');
        for (const p of places) t.expect(p.ahead <= 0.03, 'early/music-on: place contact is immediate (ahead=' + p.ahead + ')');
        t.equal(clears.length, 2, 'early/music-on: both clears recorded');
        const c2 = clears[1];
        t.expect(c2.at < snap1.pendingAt, 'early/music-on: follow-up clear starts before pendingAt (' + c2.at + ' < ' + snap1.pendingAt + ')');
        const c2FirstNote = c2.tones[0];
        const c2Pc = hzToPc(c2FirstNote.f);
        t.expect(C_PENTA_PCS.includes(c2Pc) && !B_PENTA_PCS.includes(c2Pc), 'early/music-on: follow-up clear during wait uses still-sounding ancient C-major pentatonic {0,2,4,7,9} (got f=' + c2FirstNote.f + ' pc=' + c2Pc + ')');

        t.equal(eras.length, 1, 'early/music-on: earned era motif occurs exactly once');
        const eraEv = eras[0];
        t.expect(Math.abs(eraEv.at - snap1.pendingAt) <= 0.025, 'early/music-on: era motif aligns to real pendingAt (' + eraEv.at + ' vs ' + snap1.pendingAt + ')');
        // All 4 primary attacks at semitones [0, 7, 12, 16] on frontier tonicNear(64) = B3 (MIDI 59, 246.94 Hz)
        const eraPrimary = eraEv.tones.filter((_, idx) => idx % 2 === 0);
        t.equal(eraPrimary.length, 4, 'early/music-on: era motif preserves all 4 note attacks');
        const eraBaseMidi = hzToMidi(eraPrimary[0].f);
        t.equal(eraBaseMidi % 12, 11, 'early/music-on: era motif at entrance is in destination frontier key B (pc=11)');
        const eraOffsets = eraPrimary.map(n => hzToMidi(n.f) - eraBaseMidi);
        t.equal(eraOffsets, [0, 7, 12, 16], 'early/music-on: era motif intervals are strictly [0, 7, 12, 16]');

        // Wait past pendingAt and confirm frontier enters cleanly as active & ancient retires.
        await waitUntilAudioTime(t, snap1.pendingAt + 0.15);
        const afterEntry = await t.page.evaluate(() => ({
          sounding: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.soundingScore) || null,
          pending: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.pendingScore) || null,
          harmPc: activeHarmony() ? activeHarmony().pc : null,
        }));
        t.equal(afterEntry.sounding, 'frontier', 'early/music-on: frontier becomes sounding at pendingAt');
        t.equal(afterEntry.pending, null, 'early/music-on: pending clears after promotion');
        t.equal(afterEntry.harmPc, 11, 'early/music-on: activeHarmony() switches to frontier (pc=11) once sounding');
        trace.orders.earlyMusicOn = { snap1, c2FirstNote, eraAt: eraEv.at, eraOffsets, afterEntry };
      }

      // 1B. Music ON — LATE in half-bar (phase in [1.62, 1.80] -> short ~0.20..0.38 s wait < 0.48 s).
      {
        const anc = await startAncient(true);
        await waitHalfBarPhase(t, anc.enterAt, 1.62, 1.80);
        await resetSpy(t);

        const r1 = await t.game('act', 'place', 0, 0, 8);
        t.expect(r1.ok && r1.G === 1, 'late/music-on: move 1 clears row 0 and crosses 150');
        const snapLate = await t.page.evaluate(() => ({
          now: +AU.ctx.currentTime.toFixed(4),
          sounding: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.soundingScore) || null,
          pending: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.pendingScore) || null,
          pendingAt: AU.kit.music.pendingAt != null ? +AU.kit.music.pendingAt.toFixed(4) : null,
        }));
        const waitLate = snapLate.pendingAt - snapLate.now;
        t.expect(waitLate > 0.02 && waitLate <= 0.45, 'late/music-on: short quantization wait <= 0.45 s (got ' + waitLate.toFixed(3) + ' s)');
        const evs = await readSpy(t);
        const placeEv = evs.find(e => e.name === 'place');
        const clearEv = evs.find(e => e.name === 'clear');
        const eraEv = evs.find(e => e.name === 'era');
        t.expect(placeEv.ahead <= 0.03, 'late/music-on: place contact is immediate');
        t.equal(hzToPc(clearEv.tones[0].f), 0, 'late/music-on: immediate clear before downbeat uses ancient pc=0');
        t.expect(Math.abs(eraEv.at - snapLate.pendingAt) <= 0.025, 'late/music-on: era motif tracks early downbeat pendingAt (' + eraEv.at + ' vs ' + snapLate.pendingAt + ') instead of hardcoded +0.48 s');
        trace.orders.lateMusicOn = { snapLate, waitLate: +waitLate.toFixed(4), eraAt: eraEv.at, clearPc: hzToPc(clearEv.tones[0].f) };
      }

      // 1C. Music ON — UNDO during pending wait cancels both pending frontier AND all 4 era motif pairs.
      {
        const anc = await startAncient(true);
        await waitHalfBarPhase(t, anc.enterAt, 0.12, 0.45);
        await resetSpy(t);

        await t.game('act', 'place', 0, 0, 8);
        const beforeUndo = await t.page.evaluate(() => ({
          now: +AU.ctx.currentTime.toFixed(4),
          pendingAt: AU.kit.music.pendingAt,
          eraCueCount: AU.eraCues.length,
        }));
        t.expect(beforeUndo.pendingAt - beforeUndo.now >= 0.70, 'undo/music-on: pending entrance is >= 0.70 s ahead');
        t.equal(beforeUndo.eraCueCount, 1, 'undo/music-on: era cue tracked in AU.eraCues');

        await waitUntilAudioTime(t, beforeUndo.now + 0.12);
        const undoRes = await t.game('act', 'undo');
        t.expect(undoRes.ok, 'undo/music-on: undo succeeded during wait');
        const afterUndo = await t.page.evaluate(() => {
          const h = AU.kit.music.handles();
          const eraEv = window.__s503Events.find(e => e.name === 'era');
          return {
            now: +AU.ctx.currentTime.toFixed(4),
            era: S.era,
            sounding: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.soundingScore) || null,
            pending: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.pendingScore) || null,
            activeRetireAt: h.active ? h.active.retireAt : null,
            eraCueCount: AU.eraCues.length,
            eraStopsBeforeStart: eraEv ? eraEv.tones.every(n => n.stops.some(st => st !== null && st < n.t)) : false,
            eraToneCount: eraEv ? eraEv.tones.length : 0,
          };
        });
        t.equal(afterUndo.era, 0, 'undo/music-on: era restored to ancient');
        t.equal(afterUndo.sounding, 'ancient', 'undo/music-on: ancient continues seamlessly');
        t.equal(afterUndo.pending, null, 'undo/music-on: pending frontier cancelled immediately');
        t.equal(afterUndo.activeRetireAt, Infinity, 'undo/music-on: ancient retire schedule cleared');
        t.equal(afterUndo.eraCueCount, 0, 'undo/music-on: AU.eraCues emptied');
        t.equal(afterUndo.eraToneCount, 8, 'undo/music-on: all 8 era oscillators observed');
        t.expect(afterUndo.eraStopsBeforeStart, 'undo/music-on: every era oscillator stopped before its scheduled startAt');

        // Wait past the old pendingAt and verify frontier NEVER enters!
        await waitUntilAudioTime(t, beforeUndo.pendingAt + 0.25);
        const pastOldEntry = await t.page.evaluate(() => {
          const h = AU.kit.music.handles();
          return {
            soundingMusic: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.soundingScore) || null,
            pendingMusic: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.pendingScore) || null,
            retiringFrontier: h.retiring.filter(x => x.score === SCORES.frontier).length,
          };
        });
        t.equal(pastOldEntry.soundingMusic, 'ancient', 'undo/music-on: past old pendingAt, ancient is still sounding');
        t.equal(pastOldEntry.pendingMusic, null, 'undo/music-on: past old pendingAt, no pending frontier');
        t.equal(pastOldEntry.retiringFrontier, 0, 'undo/music-on: zero leaked frontier handles');
        trace.orders.undoMusicOn = { beforeUndo, afterUndo, pastOldEntry };
      }

      // 1D. Music OFF — compare both early and late crossings + Undo cancellation.
      for (const phase of ['early', 'late']) {
        const anc = await startAncient(false);
        await waitHalfBarPhase(t, anc.enterAt, phase === 'early' ? 0.12 : 1.62, phase === 'early' ? 0.45 : 1.80);
        await resetSpy(t);

        await t.game('act', 'place', 0, 0, 8);
        const evs = await readSpy(t);
        const clearEv = evs.find(e => e.name === 'clear');
        const eraEv = evs.find(e => e.name === 'era');
        t.equal(Math.round(clearEv.tones[0].f), 440, 'music-off/' + phase + ': clear uses concert A=440 Hz fallback');
        t.equal(Math.round(eraEv.tones[0].f), 330, 'music-off/' + phase + ': era uses MOTIF_BASE=330 Hz fallback');
        t.expect(Math.abs(eraEv.ahead - 0.49) <= 0.04, 'music-off/' + phase + ': era uses +0.48 s fallback offset (ahead=' + eraEv.ahead + ')');
        const harmNull = await t.page.evaluate(() => activeHarmony() === null);
        t.expect(harmNull, 'music-off/' + phase + ': activeHarmony() is null');

        if (phase === 'early') {
          await t.game('act', 'undo');
          const stopped = await t.page.evaluate(() => {
            const e = window.__s503Events.find(x => x.name === 'era');
            return AU.eraCues.length === 0 && e.tones.every(n => n.stops.some(st => st !== null && st < n.t));
          });
          t.expect(stopped, 'music-off/early: Undo during +0.48 s wait still cancels every era oscillator before startAt');
        }
        trace.orders['musicOff_' + phase] = { clearF: clearEv.tones[0].f, eraF: eraEv.tones[0].f, eraAhead: eraEv.ahead };
      }

      await t.game('act', 'setting', 'music', true);
      writeTrace('w4-s5-03-era-boundary-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-S5-03 (s5-composed-change): quantization boundary, rapid double-era advance, terminal cancel before entry, Springs 19->20 & 35->36 coalesced heat/ach + dual notices + bonus + 27/11 remaining + warmth floor, Trail calm, and offline mono crossfade',
    viewports: BOTH,
    async run(t) {
      await unlockAudio(t);
      await installSpy(t);
      const trace = { viewport: t.viewport, sections: {} };

      // 2A. Cross an era boundary just BEFORE and just AFTER quantization (halfBar = 2.0 s at 60 bpm).
      for (const side of ['before', 'after']) {
        await t.game('newGame', { mode: 'classic', seed: 12 });
        await t.game('setState', {
          board: twoRowClassicBoard(),
          tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
          score: 149, era: 0, heat: 0, bestHeat: 0, groups: 0, placed: 5, undoLeft: 3,
        });
        await t.game('scene', 'game');
        await t.page.waitForFunction(() => {
          const h = AU.kit && AU.kit.music.handles();
          return h && h.active && h.active.score === SCORES.ancient && AU.ctx.currentTime >= h.active.enterAt + 0.08;
        }, null, { timeout: 6000 });
        const enterAt = await t.page.evaluate(() => AU.kit.music.handles().active.enterAt);
        // Half-bar boundary is enterAt + 2.0 * k. Test just before ([1.78, 1.90]) vs just after ([0.04, 0.20]).
        await waitHalfBarPhase(t, enterAt, side === 'before' ? 1.78 : 0.04, side === 'before' ? 1.90 : 0.20);
        await resetSpy(t);
        await t.game('act', 'place', 0, 0, 8);
        const snap = await t.page.evaluate(() => {
          const h = AU.kit.music.handles();
          const eraEv = window.__s503Events.find(e => e.name === 'era');
          const placeEv = window.__s503Events.find(e => e.name === 'place');
          return {
            now: +AU.ctx.currentTime.toFixed(4),
            pendingAt: h.pending ? +h.pending.enterAt.toFixed(4) : null,
            fadeIn: h.pending ? +(h.pending.fadeEnd - h.pending.enterAt).toFixed(3) : null,
            fadeOut: h.active ? +(h.active.retireEnd - h.active.retireAt).toFixed(3) : null,
            placeAhead: placeEv ? placeEv.ahead : null,
            eraAt: eraEv ? eraEv.at : null,
          };
        });
        const wait = snap.pendingAt - snap.now;
        t.expect(snap.placeAhead <= 0.03, 'boundary-' + side + ': strike is immediate');
        t.expect(wait > 0 && wait <= 1.25, 'boundary-' + side + ': entry within 1.2 s (wait=' + wait.toFixed(3) + ' s)');
        t.expect(Math.abs(snap.fadeIn - 0.6) <= 0.02 && Math.abs(snap.fadeOut - 0.6) <= 0.02, 'boundary-' + side + ': 0.6 s handoff');
        t.expect(Math.abs(snap.eraAt - snap.pendingAt) <= 0.025, 'boundary-' + side + ': era reply tracks actual entry');
        if (side === 'before') t.expect(wait <= 0.30, 'boundary-before: snaps to imminent half-bar (wait=' + wait.toFixed(3) + ')');
        else t.expect(wait >= 0.90, 'boundary-after: advances to next half-bar clamped <= 1.2 s (wait=' + wait.toFixed(3) + ')');
        trace.sections['boundary_' + side] = snap;
      }

      // 2B. Rapid double-era advance (ancient -> frontier pending -> gilded-spa pending before frontier enters).
      {
        await t.game('newGame', { mode: 'classic', seed: 13 });
        await t.game('setState', {
          board: twoRowClassicBoard(),
          tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
          score: 149, era: 0, heat: 0, bestHeat: 0, groups: 0, placed: 5, undoLeft: 3,
        });
        await t.game('scene', 'game');
        await t.page.waitForFunction(() => {
          const h = AU.kit && AU.kit.music.handles();
          return h && h.active && h.active.score === SCORES.ancient && AU.ctx.currentTime >= h.active.enterAt + 0.08;
        }, null, { timeout: 6000 });
        const enterAt = await t.page.evaluate(() => AU.kit.music.handles().active.enterAt);
        await waitHalfBarPhase(t, enterAt, 0.12, 0.45);
        await resetSpy(t);

        await t.game('act', 'place', 0, 0, 8); // crosses 150 -> frontier pending
        const firstPending = await t.page.evaluate(() => ({
          id: AU.kit.music.handles().pending.id,
          enterAt: AU.kit.music.handles().pending.enterAt,
        }));
        // Jump score to 399 without resetting audio handles, then clear row 1 to cross 400 -> gilded-spa!
        await t.page.evaluate(() => { S.score = 399; });
        await t.game('act', 'place', 1, 1, 8);
        const afterDouble = await t.page.evaluate(() => {
          const h = AU.kit.music.handles();
          const eras = window.__s503Events.filter(e => e.name === 'era');
          const era1Stopped = eras[0] ? eras[0].tones.every(n => n.stops.some(st => st !== null && st < n.t)) : false;
          return {
            now: +AU.ctx.currentTime.toFixed(4),
            era: S.era,
            sounding: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.soundingScore) || null,
            pending: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.pendingScore) || null,
            pendingId: h.pending ? h.pending.id : null,
            pendingAt: h.pending ? +h.pending.enterAt.toFixed(4) : null,
            retiringIds: h.retiring.map(x => x.id),
            eraCueCount: AU.eraCues.length,
            era1Stopped,
            era2At: eras[1] ? eras[1].at : null,
            era2BasePc: eras[1] ? ((Math.round(69 + 12 * Math.log2(eras[1].tones[0].f / 440)) % 12) + 12) % 12 : null,
          };
        });
        t.equal(afterDouble.sounding, 'ancient', 'double-advance: ancient remains sounding until gilded-spa enters');
        t.equal(afterDouble.pending, 'gilded-spa', 'double-advance: pending replaced with gilded-spa');
        t.expect(afterDouble.pendingId !== firstPending.id, 'double-advance: superseded frontier handle replaced');
        t.expect(!afterDouble.retiringIds.includes(firstPending.id), 'double-advance: superseded frontier handle cancelled immediately (not lingering in retiring)');
        t.expect(afterDouble.era1Stopped, 'double-advance: superseded frontier era motif oscillators stopped before startAt');
        t.equal(afterDouble.eraCueCount, 1, 'double-advance: only gilded-spa era cue remains live');
        t.expect(Math.abs(afterDouble.era2At - afterDouble.pendingAt) <= 0.025, 'double-advance: gilded-spa era cue aligns to gilded-spa pendingAt');
        t.equal(afterDouble.era2BasePc, 0, 'double-advance: gilded-spa era cue is in C major (pc=0)');

        // Wait past gilded-spa pendingAt: gilded-spa becomes active, frontier never sounds!
        await waitUntilAudioTime(t, afterDouble.pendingAt + 0.15);
        const afterGilded = await t.game('act', 'audioState');
        t.equal(afterGilded.soundingMusic, 'gilded-spa', 'double-advance: gilded-spa enters cleanly');
        t.equal(afterGilded.pendingMusic, null, 'double-advance: no stale pending handle');
        trace.sections.doubleAdvance = { firstPending, afterDouble, afterGilded };
      }

      // 2C. Terminal release before a pending section starts.
      {
        await t.game('newGame', { mode: 'classic', seed: 14 });
        const b = EMPTY();
        for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + i % 9) % 2 === 0) b[i] = 1 + (i % 6);
        // Leave row 0 missing only (0,8) to cross 150, and leave (1,0) open for a final losing o1 placement?
        // Simpler: set board with row 0 having 8 cells (0..7) and place o1 at (0,8) -> crosses 150;
        // then fill checker and place o1 into last non-clearing cell with o4 in tray -> S.over=true!
        const bStart = EMPTY();
        for (let c = 0; c < 8; c++) bStart[c] = 1;
        await t.game('setState', {
          board: bStart,
          tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }],
          score: 149, era: 0, heat: 0, bestHeat: 0, groups: 0, placed: 5, undoLeft: 2,
        });
        await t.game('scene', 'game');
        await t.page.waitForFunction(() => {
          const h = AU.kit && AU.kit.music.handles();
          return h && h.active && h.active.score === SCORES.ancient && AU.ctx.currentTime >= h.active.enterAt + 0.08;
        }, null, { timeout: 6000 });
        const enterAt = await t.page.evaluate(() => AU.kit.music.handles().active.enterAt);
        await waitHalfBarPhase(t, enterAt, 0.12, 0.45);
        await resetSpy(t);

        await t.game('act', 'place', 0, 0, 8); // frontier pending at ~+1.2 s
        // Fill checkerboard except (0,1) while frontier is still pending, then place o1 at (0,1) so o4 cannot fit -> S.over=true!
        const termSnap = await t.page.evaluate(() => {
          for (let i = 0; i < 81; i++) S.board[i] = ((Math.floor(i / 9) + i % 9) % 2 === 0) ? 1 : 0;
          const r = doPlace(1, 0, 1);
          const h = AU.kit.music.handles();
          const eraEv = window.__s503Events.find(e => e.name === 'era');
          const overEv = window.__s503Events.find(e => e.name === 'over');
          return {
            ok: r.ok,
            over: S.over,
            sounding: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.soundingScore) || null,
            pending: Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.pendingScore) || null,
            eraCueCount: AU.eraCues.length,
            eraStopped: eraEv ? eraEv.tones.every(n => n.stops.some(st => st !== null && st < n.t)) : false,
            overCueAt: overEv ? overEv.at : null,
            retiringMaxEnd: h.retiring.reduce((m, x) => Math.max(m, x.retireEnd), 0),
          };
        });
        t.expect(termSnap.ok && termSnap.over, 'terminal-before-entry: decisive loss triggered before frontier entered');
        t.equal(termSnap.sounding, 'over', 'terminal-before-entry: over owns music immediately');
        t.equal(termSnap.pending, null, 'terminal-before-entry: pending frontier cancelled');
        t.equal(termSnap.eraCueCount, 0, 'terminal-before-entry: pending era cue cancelled');
        t.expect(termSnap.eraStopped, 'terminal-before-entry: pending frontier era oscillators stopped before startAt');
        t.expect(termSnap.retiringMaxEnd <= termSnap.overCueAt, 'terminal-before-entry: retiring ancient settles before +300 ms over cue');
        trace.sections.terminalBeforeEntry = termSnap;
      }

      // 2D. Springs 19->20 (Act I->II) AND 35->36 (Act II->III) combining vent clear + heat threshold + Clear Spring empty bonus + TWO new goal credits!
      const springsCases = [
        {
          label: 'springs_19_20',
          springsStart: 19,
          heatStart: 4,              // 4 -> 6 crosses Warm threshold (tier 0 -> 1)
          clearAch: ['first-soak', 'clear-spring'],
          expectGoals: ['First Soak', 'Clear Spring'],
          expectAct: 2,
          expectRem: 27,
          expectFloor: 0.25,
          expectIntenMin: 0.20,
        },
        {
          label: 'springs_35_36',
          springsStart: 35,
          heatStart: 11,             // 11 -> 12 crosses Boiling threshold (tier 4 -> 5) + boil + boiling goal
          clearAch: ['boiling', 'clear-spring'],
          expectGoals: ['Boiling Point', 'Clear Spring'],
          expectAct: 3,
          expectRem: 11,
          expectFloor: 0.55,
          expectIntenMin: 0.48,
        },
      ];
      for (const sc of springsCases) {
        await t.game('newGame', { mode: 'springs', seed: 15 });
        const board = EMPTY();
        board[0] = 8; // vent at (0,0)
        for (let c = 1; c < 8; c++) board[c] = 1; // row 0 has 8 cells; placing o1 at (0,8) empties the ENTIRE board -> Clear Spring bonus!
        await t.game('setState', {
          board,
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          springs: sc.springsStart,
          heat: sc.heatStart,
          bestHeat: sc.heatStart,
          score: 500,
          groups: 5,
          placed: 10,
          undoLeft: 3,
        });
        await t.page.evaluate((ids) => {
          for (const id of ids) delete SAVE.ach[id];
          try {
            for (let i = 0; i < localStorage.length; i++) {
              const k = localStorage.key(i);
              const raw = localStorage.getItem(k);
              if (raw && raw.includes('"ach"')) {
                const parsed = JSON.parse(raw);
                if (parsed && parsed.ach) {
                  for (const id of ids) delete parsed.ach[id];
                  localStorage.setItem(k, JSON.stringify(parsed));
                }
              }
            }
          } catch (_) {}
          UI.earned = [];
          clearGoalToasts();
          hideToast(true);
        }, sc.clearAch);
        await t.game('scene', 'game');
        await resetSpy(t);

        const r = await t.game('act', 'place', 0, 0, 8);
        t.expect(r.ok && r.G === 1 && r.vents === 1, sc.label + ': cleared row 0 and opened vent');
        const snap = await t.page.evaluate((scObj) => {
          const evs = window.__s503Events.slice();
          const toastEl = $('toast');
          const toastText = toastEl ? (toastEl.textContent || '') : '';
          const goalEl = $('achtoast');
          const shownGoal = goalEl && goalEl.classList.contains('on') ? goalEl.textContent : '';
          const queuedGoals = goalQueue.map(g => g[1]);
          return {
            springs: S.springs,
            act: springsAct(S.springs),
            heat: S.heat,
            toastText,
            goalSentence: goalSentence(),
            earnedIds: scObj.clearAch.filter(id => !!SAVE.ach[id]),
            pendingIds: scObj.clearAch.filter(id => hasPendingAch(id)),
            uiEarned: (UI.earned || []).slice(),
            shownGoal,
            queuedGoals,
            placeEvs: evs.filter(e => e.name === 'place'),
            heatEvs: evs.filter(e => e.name === 'heat'),
            achEvs: evs.filter(e => e.name === 'ach'),
            bonusEvs: evs.filter(e => e.name === 'bonus'),
            boilEvs: evs.filter(e => e.name === 'boil'),
            ambHeat: AU.kit.amb.param('heat'),
            inten: AU.kit.music.inten,
          };
        }, sc);
        t.equal(snap.act, sc.expectAct, sc.label + ': reached Act ' + sc.expectAct);
        t.equal(snap.placeEvs.length, 1, sc.label + ': one place strike');
        t.expect(snap.placeEvs[0].ahead <= 0.03, sc.label + ': strike is immediate');
        t.equal(snap.heatEvs.length, 1, sc.label + ': SINGLE heat accent (coalesced; no coincident Act duplicate)');
        t.equal(snap.achEvs.length, 1, sc.label + ': SINGLE grouped achievement accent for 2 simultaneous goals');
        t.equal(snap.bonusEvs.length, 1, sc.label + ': Clear Spring empty-board bonus accent preserved');
        if (sc.expectAct === 3) t.equal(snap.boilEvs.length, 1, sc.label + ': Boiling bell preserved on 11->12');
        // W6-S1-01: with undoLeft=3, both simultaneous placement goals stage in pendingIds while deferring SAVE.ach write until past undo reach.
        t.equal([snap.earnedIds.length, snap.pendingIds.length], [0, 2], sc.label + ': both goals staged pending while undoable');
        for (const gn of sc.expectGoals) {
          t.expect(snap.uiEarned.includes(gn), sc.label + ': UI.earned preserves "' + gn + '"');
          t.expect(snap.shownGoal.includes(gn) || snap.queuedGoals.includes(gn), sc.label + ': notice queue preserves "' + gn + '"');
        }
        t.expect(snap.toastText.includes(sc.expectRem + ' left'), sc.label + ': Act toast shows "' + sc.expectRem + ' left" (got "' + snap.toastText + '")');
        t.expect(snap.goalSentence.includes(sc.expectRem + ' remaining'), sc.label + ': goalSentence shows "' + sc.expectRem + ' remaining"');
        t.expect(snap.ambHeat >= sc.expectFloor, sc.label + ': ambience heat >= warmth floor ' + sc.expectFloor);
        t.expect(snap.inten >= sc.expectIntenMin, sc.label + ': orchestration intensity reflects Act boost (inten=' + snap.inten.toFixed(3) + ')');

        // Verify warmth floor persists even if heat cools to 0!
        const coolFloor = await t.page.evaluate(() => {
          S.heat = 0;
          audioMood();
          return { ambHeat: AU.kit.amb.param('heat'), inten: AU.kit.music.inten };
        });
        t.expect(Math.abs(coolFloor.ambHeat - sc.expectFloor) <= 0.001, sc.label + ': warmth floor holds at exactly ' + sc.expectFloor + ' when S.heat=0 (got ' + coolFloor.ambHeat + ')');
        t.expect(coolFloor.inten >= sc.expectIntenMin - 0.001, sc.label + ': Act orchestration intensity holds >= ' + sc.expectIntenMin + ' when S.heat=0 (got ' + coolFloor.inten.toFixed(3) + ')');
        trace.sections[sc.label] = { snap, coolFloor };
      }

      // 2E. Spring Trail stays calm (inten=0, heat=0).
      {
        await t.game('newGame', { mode: 'trail', level: 1, seed: 16 });
        await t.game('scene', 'game');
        const st0 = await t.game('act', 'audioState');
        t.equal([st0.inten, st0.heat], [0, 0], 'trail: starts calm (inten=0, heat=0)');
        // Make a clearing placement in Trail and verify inten & heat stay 0.
        const b = EMPTY();
        for (let c = 0; c < 8; c++) b[c] = 1;
        b[80] = 2; // keep board unsolved so we stay in game
        await t.game('setState', { board: b, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], goal: 'clear' });
        await t.game('act', 'place', 0, 0, 8);
        const st1 = await t.game('act', 'audioState');
        t.equal([st1.inten, st1.heat], [0, 0], 'trail: stays strictly calm after clear (inten=0, ambHeat=0)');
        trace.sections.trailCalm = { st0, st1 };
      }

      // 2F. Offline rendered crossfade + mono fold-down verification (ancient -> frontier @ 0.6 s handoff + aligned era cue).
      if (t.viewport === 'desktop') {
        const offline = await t.page.evaluate(async () => {
          const res = await measureAudio((oc, dest) => {
            const kit = makeAudioKit(oc, dest, { music: 0.5, ambience: 0, seed: 42 });
            kit.music.play(SCORES.ancient, { fade: 0.05, at: 0 });
            kit.scheduleUntil(0.5);
            // Quantize transition from ancient to frontier (0.6 s handoff).
            kit.music.play(SCORES.frontier, { fade: 0.6, quantize: true });
            const h = kit.music.handles();
            kit.scheduleUntil(4.0);
            return {
              enterAt: h.pending ? +h.pending.enterAt.toFixed(4) : null,
              retireAt: h.active ? +h.active.retireAt.toFixed(4) : null,
              retireEnd: h.active ? +h.active.retireEnd.toFixed(4) : null,
            };
          }, 4.0);
          return res;
        });
        t.expect(offline.peak > 0.02 && offline.peak < 0.89, 'offline-crossfade: rendered ancient->frontier peak clean and < 0.89 (peak=' + offline.peak + ')');
        t.equal(offline.longestSilence, 0, 'offline-crossfade: zero silence gap across 0.6 s handoff');
        trace.sections.offlineCrossfade = offline;
      }

      writeTrace('w4-s5-03-composed-change-' + t.viewport, trace);
    },
  },
];
