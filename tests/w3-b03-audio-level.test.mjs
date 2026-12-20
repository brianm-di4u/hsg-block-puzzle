// WF-7 Wave 3, Batch W3-B03 — W4-S5-02 (merged W4-S4-08, W6-S5-07):
// Separate persistent music preference gain from transient duck multiplier,
// clear stale duck state on hold/release/turn-cancel/SFX-disable, guard dimmed
// slider edits & Pause audition, expose explicit mute reasons on operable sliders,
// retire immediate & delayed SFX sends/children on disable without replay, and
// verify desktop & mobile deliberate Resume post-gain output and single resume cue.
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
  await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held, null, { timeout: 6000 });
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

// Renders 2.0 s of SCORES.title through makeAudioKit on an OfflineAudioContext,
// applying exact timed actions via oc.suspend(t) and returning per-100ms RMS slices.
async function renderTimedMusicScenario(t, actions, opt = {}) {
  return t.page.evaluate(async ({ acts, cfg }) => {
    const rate = 22050, secs = cfg.seconds || 2.0;
    const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const oc = new OC(2, Math.ceil(rate * secs), rate);
    const m = oc.createGain(); m.gain.value = (cfg.volume ?? 0.7) * MASTER_SCALE;
    const lim = makeLimiter(oc); m.connect(lim.input); lim.output.connect(oc.destination);
    const kit = makeAudioKit(oc, m, { seed: 11, music: cfg.music ?? 0.5, ambience: 0 });
    kit.music.play(SCORES[cfg.score || 'title'], { at: 0, fade: 0.02 });
    kit.scheduleUntil(secs + 0.5);

    const snaps = [];
    const sorted = acts.slice().sort((a, b) => a.at - b.at);
    for (const step of sorted) {
      if (step.at <= 0) {
        if (step.op === 'duck') kit.music.duck(step.db, step.ms, step.delay || 0);
        else if (step.op === 'level') kit.music.level(step.v);
        else if (step.op === 'hold') kit.hold(step.tc ?? 0.04);
        else if (step.op === 'release') kit.release(step.tc ?? 0.05);
        else if (step.op === 'clearDuck' && typeof kit.music.clearDuck === 'function') kit.music.clearDuck(step.tc ?? 0.02);
      } else {
        oc.suspend(step.at).then(() => {
          if (step.op === 'duck') kit.music.duck(step.db, step.ms, step.delay || 0);
          else if (step.op === 'level') kit.music.level(step.v);
          else if (step.op === 'hold') kit.hold(step.tc ?? 0.04);
          else if (step.op === 'release') kit.release(step.tc ?? 0.05);
          else if (step.op === 'clearDuck' && typeof kit.music.clearDuck === 'function') kit.music.clearDuck(step.tc ?? 0.02);
          snaps.push({
            at: +oc.currentTime.toFixed(3),
            op: step.op,
            musicBus: +kit.buses.music.gain.value.toFixed(4),
            duckBus: kit.buses.duck ? +kit.buses.duck.gain.value.toFixed(4) : null,
          });
          oc.resume();
        });
      }
    }

    const buf = await oc.startRendering();
    const L = buf.getChannelData(0), R = buf.getChannelData(1);
    const win = Math.round(rate * 0.1);
    const rms100ms = [];
    for (let i = 0; i < L.length; i += win) {
      const end = Math.min(L.length, i + win);
      let e = 0;
      for (let j = i; j < end; j++) { const mono = (L[j] + R[j]) * 0.5; e += mono * mono; }
      rms100ms.push(+Math.sqrt(e / Math.max(1, end - i)).toFixed(6));
    }
    const sliceRms = (fromSec, toSec) => {
      const a = Math.floor(fromSec * rate), b = Math.min(L.length, Math.floor(toSec * rate));
      let e = 0, pk = 0;
      for (let j = a; j < b; j++) {
        const mono = (L[j] + R[j]) * 0.5;
        e += mono * mono;
        const p = Math.max(Math.abs(L[j]), Math.abs(R[j]));
        if (p > pk) pk = p;
      }
      return { rms: +Math.sqrt(e / Math.max(1, b - a)).toFixed(6), peak: +pk.toFixed(5) };
    };
    return {
      rms100ms,
      tail06_20: sliceRms(0.65, secs),
      tail09_20: sliceRms(0.9, secs),
      tail15_20: sliceRms(1.5, secs),
      mid04_07: sliceRms(0.4, 0.7),
      hasSeparateDuck: !!kit.buses.duck,
      snaps,
    };
  }, { acts: actions, cfg: opt });
}

export const tests = [
  {
    name: 'W4-S5-02 (thermal_audio_preview_off): ambience preview duck followed by Music off or 20% never rebounds in rendered output, Title Settings, or Pause Settings audition',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport };

      // 1. Controlled offline music-only post-gain output proof (deterministic).
      const ctrl50 = await renderTimedMusicScenario(t, [], { music: 0.5, seconds: 2.0 });
      const ctrl20 = await renderTimedMusicScenario(t, [], { music: 0.2, seconds: 2.0 });
      const offAfterDuck = await renderTimedMusicScenario(t, [
        { at: 0.0, op: 'duck', db: 6, ms: 600 },
        { at: 0.2, op: 'level', v: 0 },
      ], { music: 0.5, seconds: 2.0 });
      const twentyAfterDuck = await renderTimedMusicScenario(t, [
        { at: 0.0, op: 'duck', db: 6, ms: 600 },
        { at: 0.2, op: 'level', v: 0.2 },
      ], { music: 0.5, seconds: 2.0 });

      trace.offline = { ctrl50, ctrl20, offAfterDuck, twentyAfterDuck };
      t.equal(offAfterDuck.hasSeparateDuck, true, 'makeAudioKit separates transient duck bus from preference music bus');
      t.expect(ctrl50.tail15_20.rms > 0.008, 'control 50% music renders audible signal (' + ctrl50.tail15_20.rms + ')');
      t.expect(offAfterDuck.tail06_20.rms < 0.0005 && offAfterDuck.tail06_20.peak < 0.001,
        'turning Music off 200 ms into 600 ms ambience preview stays silent past 600 ms..2.0 s (rms=' + offAfterDuck.tail06_20.rms + ', peak=' + offAfterDuck.tail06_20.peak + ')');
      const ratio20 = twentyAfterDuck.tail15_20.rms / Math.max(1e-6, ctrl20.tail15_20.rms);
      t.expect(ratio20 >= 0.88 && ratio20 <= 1.08 && twentyAfterDuck.tail15_20.rms < ctrl50.tail15_20.rms * 0.55,
        'changing Music to 20% during 600 ms ambience preview settles to 20% output (ratio vs 20% ctrl=' + ratio20.toFixed(3) + ', tail15_20=' + twentyAfterDuck.tail15_20.rms + ' vs 50%=' + ctrl50.tail15_20.rms + ')');

      // 2. Live Title Settings AND Pause -> Settings audition flows.
      await unlockAudio(t);

      const runSettingsPass = async (fromPause) => {
        if (fromPause) {
          await t.game('newGame', { mode: 'classic', seed: 11 });
          await t.game('act', 'setting', 'music', true);
          await t.game('act', 'setting', 'ambience', true);
          await t.game('act', 'setting', 'musicVol', 0.5);
          await t.game('act', 'setting', 'ambVol', 0.5);
          await t.game('act', 'pause');
          await t.page.click('#sc-pause [data-go="settings"]');
          await t.page.waitForSelector('#sc-settings.on', { timeout: 5000 });
          t.equal((await t.game('act', 'audioState')).held, true, 'Pause -> Settings starts held before audition');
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

        // Move Ambience slider (triggers 6 dB, 600 ms duck + audition if fromPause), then 200 ms later turn Music OFF.
        await t.page.evaluate(() => {
          const el = $('s-ambvol');
          el.value = '75';
          el.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await waitAudioDelta(t, 0.20);
        await t.page.uncheck('#s-music');
        // Wait past 600 ms recovery and past 1.5 s on audio clock.
        await waitAudioDelta(t, 0.65);
        const offAt850 = await t.game('act', 'audioState');
        await waitAudioDelta(t, 0.75);
        const offAt1600 = await t.game('act', 'audioState');

        t.expect(offAt850.musicGain < 0.01 && offAt1600.musicGain < 0.01,
          (fromPause ? 'Pause' : 'Title') + ' Settings: Music stays < 0.01 after ambience preview + Music off (850ms=' + offAt850.musicGain.toFixed(4) + ', 1600ms=' + offAt1600.musicGain.toFixed(4) + ')');
        t.expect(offAt1600.ambGain > 0.3,
          (fromPause ? 'Pause' : 'Title') + ' Settings: Ambience remains independently audible (' + offAt1600.ambGain.toFixed(3) + ')');

        // Ambience switch toggles independently while Music stays silent.
        await t.page.uncheck('#s-ambience');
        await waitAudioDelta(t, 0.30);
        const ambOffSt = await t.game('act', 'audioState');
        t.expect(ambOffSt.ambGain < 0.02 && ambOffSt.musicGain < 0.01, 'Ambience mutes independently while Music remains silent');
        await t.page.check('#s-ambience');

        // Turn Music back ON at 50%, then move Ambience and 200 ms later set Music to 20%.
        await t.page.check('#s-music');
        await t.page.evaluate(() => {
          const m = $('s-musicvol'); m.value = '50'; m.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await waitAudioDelta(t, 0.25);

        // Start sampler to verify no rebound above 0.22 after setting 20%.
        await t.page.evaluate(() => {
          const a = $('s-ambvol'); a.value = '60'; a.dispatchEvent(new Event('input', { bubbles: true }));
        });
        await waitAudioDelta(t, 0.20);
        await t.page.evaluate(() => {
          const m = $('s-musicvol'); m.value = '20'; m.dispatchEvent(new Event('input', { bubbles: true }));
          window.__mSamples = [];
          window.__mStart = AU.ctx.currentTime;
          window.__mPoll = setInterval(() => {
            if (!AU.kit || !AU.ctx) return;
            const dt = AU.ctx.currentTime - window.__mStart;
            const st = window.__game.act('audioState');
            if (dt >= 0.25) window.__mSamples.push({ dt: +dt.toFixed(3), g: +st.musicGain.toFixed(4) });
          }, 25);
        });
        await waitAudioDelta(t, 1.55);
        const settled20 = await t.page.evaluate(() => {
          clearInterval(window.__mPoll);
          const st = window.__game.act('audioState');
          const peakAfter = window.__mSamples.reduce((m, x) => Math.max(m, x.g), 0);
          return { st, peakAfter, n: window.__mSamples.length };
        });
        t.expect(Math.abs(settled20.st.musicGain - 0.20) <= 0.015,
          (fromPause ? 'Pause' : 'Title') + ' Settings: Music settles to 0.20 within 0.015 (got ' + settled20.st.musicGain.toFixed(4) + ')');
        t.expect(settled20.peakAfter <= 0.22,
          (fromPause ? 'Pause' : 'Title') + ' Settings: zero rebound above 0.22 after settling (peakAfter=' + settled20.peakAfter.toFixed(4) + ')');

        if (fromPause) {
          // Returning to Pause holds both buses silent again.
          await t.page.click('#sc-settings [data-back]');
          await t.page.waitForSelector('#sc-pause.on', { timeout: 5000 });
          await waitAudioDelta(t, 0.45);
          const pausedBack = await t.game('act', 'audioState');
          t.equal(pausedBack.held, true, 'Returning from Settings to Pause holds AU.kit again');
          t.expect(pausedBack.musicGain < 0.02 && pausedBack.ambGain < 0.02,
            'Returning to Pause fades both music and ambience silent (' + pausedBack.musicGain.toFixed(4) + ', ' + pausedBack.ambGain.toFixed(4) + ')');
          return { offAt850, offAt1600, settled20, pausedBack };
        }
        return { offAt850, offAt1600, settled20 };
      };

      trace.titlePass = await runSettingsPass(false);
      // Reload honors saved 20% music & 60% ambience.
      await t.reload();
      const reloaded = (await t.game('act', 'save')).settings;
      t.equal([reloaded.music, reloaded.musicVol, reloaded.ambience, reloaded.ambVol], [true, 0.2, true, 0.6],
        'Reload honors selected Music 20% and Ambience 60% levels');
      await unlockAudio(t);
      trace.pausePass = await runSettingsPass(true);
      await t.reload();
      const reloadedPause = (await t.game('act', 'save')).settings;
      t.equal([reloadedPause.music, reloadedPause.musicVol, reloadedPause.ambience, reloadedPause.ambVol], [true, 0.2, true, 0.6],
        'Reload after Pause audition honors selected levels');

      writeTrace('w4-s5-02-preview-off-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-S5-02 (sonic-music-edit-wins): delayed 6 dB 500 ms duck respects Music off, lower level, pause/hold, hidden return, and dimmed slider preadjustment without rebound or unintended unmute',
    viewports: ['desktop'],
    async run(t) {
      // 1. Controlled OfflineAudioContext: delayed duck (6 dB, 500 ms, delay 300 ms -> 0.3..0.8 s), Music off at 500 ms.
      const ctrl50 = await renderTimedMusicScenario(t, [], { score: 'ancient', music: 0.5, seconds: 2.0 });
      const ctrl20 = await renderTimedMusicScenario(t, [], { score: 'ancient', music: 0.2, seconds: 2.0 });
      const delayedOff = await renderTimedMusicScenario(t, [
        { at: 0.0, op: 'duck', db: 6, ms: 500, delay: 0.3 },
        { at: 0.5, op: 'level', v: 0 },
      ], { score: 'ancient', music: 0.5, seconds: 2.0 });
      const delayedLower = await renderTimedMusicScenario(t, [
        { at: 0.0, op: 'duck', db: 6, ms: 500, delay: 0.3 },
        { at: 0.5, op: 'level', v: 0.2 },
      ], { score: 'ancient', music: 0.5, seconds: 2.0 });
      const holdClearsDuck = await renderTimedMusicScenario(t, [
        { at: 0.0, op: 'duck', db: 6, ms: 500, delay: 0.3 },
        { at: 0.12, op: 'hold', tc: 0.02 },
        { at: 0.20, op: 'release', tc: 0.03 },
      ], { score: 'ancient', music: 0.5, seconds: 1.5 });
      const cancelClearsDuck = await renderTimedMusicScenario(t, [
        { at: 0.0, op: 'duck', db: 6, ms: 500, delay: 0.3 },
        { at: 0.15, op: 'clearDuck', tc: 0.02 },
      ], { score: 'ancient', music: 0.5, seconds: 1.5 });

      t.expect(delayedOff.tail09_20.rms < 0.0005 && delayedOff.tail09_20.peak < 0.001,
        'delayed 6 dB duck + Music off at 500 ms stays silent through 2.0 s (rms=' + delayedOff.tail09_20.rms + ')');
      const lowerRatio = delayedLower.tail15_20.rms / Math.max(1e-6, ctrl20.tail15_20.rms);
      t.expect(lowerRatio >= 0.85 && lowerRatio <= 1.10 && delayedLower.tail15_20.rms < ctrl50.tail15_20.rms * 0.55,
        'delayed 6 dB duck + lower Music 0.20 settles cleanly to 0.20 (ratio=' + lowerRatio.toFixed(3) + ')');
      // After hold+release or clearDuck before t=0.3, mid04_07 must NOT dip by 6 dB!
      const holdMidRatio = holdClearsDuck.mid04_07.rms / Math.max(1e-6, ctrl50.mid04_07.rms);
      const cancelMidRatio = cancelClearsDuck.mid04_07.rms / Math.max(1e-6, ctrl50.mid04_07.rms);
      t.expect(holdMidRatio > 0.85, 'hold+release clears stale delayed duck (mid04_07 ratio=' + holdMidRatio.toFixed(3) + ')');
      t.expect(cancelMidRatio > 0.90, 'clearDuck cancels stale delayed duck (mid04_07 ratio=' + cancelMidRatio.toFixed(3) + ')');

      // 2. Live AudioContext: pause, hidden return, and dragging dimmed sliders.
      await unlockAudio(t);
      await t.game('newGame', { mode: 'classic', seed: 12 });
      await waitAudioDelta(t, 0.2);

      // Schedule delayed duck, then pause & return from hidden: no stuck dip on resume!
      await t.page.evaluate(() => AU.kit.music.duck(6, 500, 0.3));
      await waitAudioDelta(t, 0.1);
      await t.game('act', 'pause');
      await setHidden(t, true);
      await t.page.waitForFunction(() => AU.ctx.state === 'suspended', null, { timeout: 3000 });
      await setHidden(t, false);
      await t.page.click('#b-resume');
      await t.page.waitForFunction(() => AU.ctx.state === 'running' && !AU.kit.held, null, { timeout: 3000 });
      await waitAudioDelta(t, 0.9);
      const afterReturn = await t.game('act', 'audioState');
      t.expect(afterReturn.musicGain > 0.42 && afterReturn.musicDuckGain > 0.95,
        'returning from pause+hidden leaves no stuck duck dip (musicGain=' + afterReturn.musicGain.toFixed(3) + ', duck=' + (afterReturn.musicDuckGain ?? 'n/a') + ')');

      // Drag dimmed sliders on Pause -> Settings without auto-unmuting or waking paused beds!
      await t.game('act', 'setting', 'music', false);
      await t.game('act', 'setting', 'ambience', false);
      await t.game('act', 'pause');
      await t.page.click('#sc-pause [data-go="settings"]');
      await t.page.waitForSelector('#sc-settings.on', { timeout: 5000 });
      const dimmedCheck = await t.page.evaluate(() => {
        const mv = $('s-musicvol'), av = $('s-ambvol');
        mv.value = '35'; mv.dispatchEvent(new Event('input', { bubbles: true }));
        av.value = '40'; av.dispatchEvent(new Event('input', { bubbles: true }));
        return {
          held: AU.kit.held,
          audition: UI.auditionAudio,
          settings: { ...SAVE.settings },
          mvOut: $('s-musicvol-val').textContent,
          avOut: $('s-ambvol-val').textContent,
          mvValText: mv.getAttribute('aria-valuetext'),
          avValText: av.getAttribute('aria-valuetext'),
          mvDesc: mv.getAttribute('aria-description'),
          avDesc: av.getAttribute('aria-description'),
          mvAriaDis: mv.getAttribute('aria-disabled'),
          avAriaDis: av.getAttribute('aria-disabled'),
        };
      });
      t.equal([dimmedCheck.held, dimmedCheck.audition], [true, false], 'dragging dimmed sliders in Pause -> Settings does not wake paused beds');
      t.equal([dimmedCheck.settings.music, dimmedCheck.settings.ambience, dimmedCheck.settings.musicVol, dimmedCheck.settings.ambVol],
        [false, false, 0.35, 0.40], 'dimmed slider edits persist immediately without auto-unmuting switches');
      t.equal([dimmedCheck.mvOut, dimmedCheck.avOut], ['35% (Off)', '40% (Off)'], 'dimmed slider outputs show % (Off)');
      t.equal([dimmedCheck.mvAriaDis, dimmedCheck.avAriaDis], [null, null], 'dimmed sliders stay operable (no aria-disabled)');
      t.expect(/music is off/i.test(dimmedCheck.mvDesc || '') && /music is off/i.test(dimmedCheck.mvValText || ''),
        'dimmed music slider exposes exact mute reason (' + dimmedCheck.mvDesc + ' / ' + dimmedCheck.mvValText + ')');
      t.expect(/ambience is off/i.test(dimmedCheck.avDesc || '') && /ambience is off/i.test(dimmedCheck.avValText || ''),
        'dimmed ambience slider exposes exact mute reason (' + dimmedCheck.avDesc + ' / ' + dimmedCheck.avValText + ')');

      // Reload verifies dimmed edits survived immediately.
      await t.reload();
      const afterReload = (await t.game('act', 'save')).settings;
      t.equal([afterReload.music, afterReload.ambience, afterReload.musicVol, afterReload.ambVol], [false, false, 0.35, 0.40],
        'dimmed slider edits survive immediate reload');

      writeTrace('w4-s5-02-music-edit-wins', { ctrl50, ctrl20, delayedOff, delayedLower, holdClearsDuck, cancelClearsDuck, afterReturn, dimmedCheck });
    },
  },
  {
    name: 'W4-S5-02 (s5-latest-level): Sound-off slider edits persist across reload, SFX disable retires immediate & delayed clear children without replay, Sound & Vibration stay independent, and deliberate Resume restores post-gain output with one resume cue',
    viewports: BOTH,
    initScript: () => {
      window.__vibLog = [];
      Object.defineProperty(Navigator.prototype, 'vibrate', {
        configurable: true,
        value: (p) => { window.__vibLog.push(p); return true; },
      });
    },
    async run(t) {
      await unlockAudio(t);

      // 1. Disable SFX with pending immediate G=1 clear children (+40/+110/+180 ms) AND delayed heat/ach (+280/+480 ms).
      await t.game('newGame', { mode: 'classic', seed: 19 });
      const row0 = EMPTY();
      for (let c = 1; c < 9; c++) row0[c] = 1;
      row0[80] = 1;
      await t.game('setState', { board: row0, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 0, heat: 4, placed: 5 });
      const sfxDisable = await t.page.evaluate(() => {
        const oscs = [];
        const origOsc = AU.ctx.createOscillator.bind(AU.ctx);
        AU.ctx.createOscillator = () => {
          const o = origOsc();
          const rec = { startAt: null, stops: [] };
          const st = o.start.bind(o), sp = o.stop.bind(o);
          o.start = (when) => { rec.startAt = when; return st(when); };
          o.stop = (when) => { rec.stops.push(when); return sp(when); };
          oscs.push(rec);
          return o;
        };
        const tBefore = AU.ctx.currentTime;
        let placeRes;
        try {
          placeRes = doPlace(0, 0, 0); // G=1 immediate clear (at=0, child bells at +40/+110/+180 ms), heat at +280 ms, ach at +480 ms
        } finally {
          AU.ctx.createOscillator = origOsc;
        }
        const turnCountBefore = AU.turnCues.length;
        const futureOscs = oscs.filter(x => x.startAt != null && x.startAt > tBefore + 0.03);
        // Disable SFX immediately while children are still pending!
        const tDisable = AU.ctx.currentTime;
        setSetting('sfx', false);
        const afterDisable = {
          turnCues: AU.turnCues.length,
          endCues: AU.endCues.length,
          warnCues: AU.warnCues.length,
          duckGain: AU.kit.buses.duck ? AU.kit.buses.duck.gain.value : null,
          allFutureStopped: futureOscs.length > 0 && futureOscs.every(x => x.stops.some(s => s <= x.startAt + 0.001)),
          futureCount: futureOscs.length,
          tDisable,
        };
        // Re-enable SFX: retired effects must stay retired (zero new oscillators from old turn).
        let replayed = 0;
        AU.ctx.createOscillator = () => { replayed++; return origOsc(); };
        try { setSetting('sfx', true); } finally { AU.ctx.createOscillator = origOsc; }
        return { ok: placeRes.ok, G: placeRes.G, turnCountBefore, afterDisable, replayed };
      });
      t.equal([sfxDisable.ok, sfxDisable.G], [true, 1], 'G=1 clearing placement succeeded');
      t.expect(sfxDisable.turnCountBefore >= 2, 'immediate clear + delayed cues tracked in AU.turnCues (got ' + sfxDisable.turnCountBefore + ')');
      t.equal([sfxDisable.afterDisable.turnCues, sfxDisable.afterDisable.endCues, sfxDisable.afterDisable.warnCues], [0, 0, 0],
        'disabling SFX retires all turn/end/warn cue buses');
      t.equal(sfxDisable.afterDisable.allFutureStopped, true,
        'every pending child oscillator of immediate G=1 clear and delayed cues stopped before its startAt (count=' + sfxDisable.afterDisable.futureCount + ')');
      t.equal(sfxDisable.replayed, 0, 're-enabling SFX never replays retired old effects');

      // 2. Edit sliders with Sound OFF -> reload -> re-enable; Sound OFF preserves Vibration independence.
      await t.game('scene', 'settings');
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'haptics', true);
      await t.game('act', 'setting', 'motion', 'full');
      const soundOffCheck = await t.page.evaluate(() => {
        const setR = (id, v) => { const el = $(id); el.value = String(v); el.dispatchEvent(new Event('input', { bubbles: true })); };
        setR('s-volume', 60);
        setR('s-musicvol', 25);
        setR('s-ambvol', 35);
        return {
          sound: SAVE.settings.sound,
          vol: SAVE.settings.volume,
          mVol: SAVE.settings.musicVol,
          aVol: SAVE.settings.ambVol,
          volDesc: $('s-volume').getAttribute('aria-description'),
          musDesc: $('s-musicvol').getAttribute('aria-description'),
          ambDesc: $('s-ambvol').getAttribute('aria-description'),
          outs: [$('s-volume-val').textContent, $('s-musicvol-val').textContent, $('s-ambvol-val').textContent],
        };
      });
      t.equal([soundOffCheck.sound, soundOffCheck.vol, soundOffCheck.mVol, soundOffCheck.aVol], [false, 0.6, 0.25, 0.35],
        'slider edits while Sound off save immediately without re-enabling Sound');
      t.equal(soundOffCheck.outs, ['60% (Off)', '25% (Off)', '35% (Off)'], 'all three muted sliders show % (Off)');
      t.expect(/sound is off/i.test(soundOffCheck.volDesc || '') && /sound is off/i.test(soundOffCheck.musDesc || '') && /sound is off/i.test(soundOffCheck.ambDesc || ''),
        'all three sliders explain Sound is off in aria-description');

      // Verify Vibration independence while Sound is OFF.
      await t.game('newGame', { mode: 'classic', seed: 7 });
      await t.page.evaluate(() => { window.__vibLog.length = 0; });
      await t.game('act', 'place', 0, 2, 2);
      t.expect((await t.page.evaluate(() => window.__vibLog.length)) > 0, 'Sound off preserves independent Vibration feedback');

      // Reload with Sound OFF, verify stored levels survived & remain silent, then re-enable Sound.
      await t.reload();
      const postReloadOff = (await t.game('act', 'save')).settings;
      t.equal([postReloadOff.sound, postReloadOff.volume, postReloadOff.musicVol, postReloadOff.ambVol], [false, 0.6, 0.25, 0.35],
        'Sound-off slider edits survive reload without auto-enabling playback');
      await t.game('act', 'audio', 'click');
      const silentSt = await t.game('act', 'audioState');
      if (silentSt.kit) t.equal(silentSt.master, 0, 'master stays 0 while Sound is off after reload');
      await t.game('act', 'setting', 'sound', true);
      await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });
      await waitAudioDelta(t, 0.45);
      const reEnabledSt = await t.game('act', 'audioState');
      t.expect(Math.abs(reEnabledSt.musicGain - 0.25) <= 0.02 && Math.abs(reEnabledSt.ambGain - 0.35) <= 0.02,
        're-enabling Sound restores stored 25% music and 35% ambience (' + reEnabledSt.musicGain.toFixed(3) + ', ' + reEnabledSt.ambGain.toFixed(3) + ')');

      // 3. Deliberate Resume after suspended Pause (desktop & mobile): post-gain smooth + music recover & single resume cue!
      await t.game('newGame', { mode: 'classic', seed: 11 });
      await t.game('act', 'pause');
      await setHidden(t, true);
      await t.page.waitForFunction(() => AU.ctx.state === 'suspended', null, { timeout: 3000 });
      await setHidden(t, false);
      await t.page.waitForTimeout(150);
      t.equal((await t.game('act', 'audioState')).state, 'suspended', 'hidden/visible return on Pause stays suspended');
      await t.game('act', 'clearCues');
      if (t.viewport === 'mobile') await t.page.locator('#b-resume').tap();
      else await t.page.click('#b-resume');
      await t.page.waitForFunction(() => AU.ctx.state === 'running' && AU.kit && !AU.kit.held && AU.smooth && AU.smooth.gain.value >= 0.70, null, { timeout: 4000 });
      await waitAudioDelta(t, 0.9);
      const resumeCheck = await t.page.evaluate(() => ({
        st: window.__game.act('audioState'),
        cues: window.__game.act('cues'),
        heard: window.__game.act('heardCues'),
        targetMaster: targetMasterGain(),
      }));
      const resumeCueRender = await t.page.evaluate(() => window.__game.audioRender('cue:resume', 1.5, false, { volume: SAVE.settings.volume }));
      t.equal(resumeCheck.cues.filter(c => c === 'resume').length, 1, t.viewport + ': deliberate resume emits exactly one resume cue');
      t.equal(resumeCheck.heard.filter(c => c === 'resume').length, 1, t.viewport + ': deliberate resume hears exactly one resume cue');
      t.expect(Math.abs(resumeCheck.st.smooth - resumeCheck.targetMaster) <= 0.02,
        t.viewport + ': AU.smooth recovers to post-gain targetMaster (' + resumeCheck.st.smooth.toFixed(3) + ' vs ' + resumeCheck.targetMaster.toFixed(3) + ')');
      t.expect(Math.abs(resumeCheck.st.musicGain - 0.25) <= 0.02,
        t.viewport + ': resumed musicGain recovers to configured 0.25 (' + resumeCheck.st.musicGain.toFixed(3) + ')');
      t.expect(resumeCueRender.peak >= 0.15 && resumeCueRender.peak < 0.89,
        t.viewport + ': resume cue post-gain output peak ' + resumeCueRender.peak + ' is clearly audible and unclipped');

      writeTrace('w4-s5-02-latest-level-' + t.viewport, { sfxDisable, soundOffCheck, reEnabledSt, resumeCheck, resumeCueRender });
    },
  },
];
