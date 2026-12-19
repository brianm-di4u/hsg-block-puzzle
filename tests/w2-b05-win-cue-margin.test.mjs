// Wave 2, Batch W2-B05 — W1-S1-11 (merged W1-S5-12, W4-S4-04, W4-S1-12, W4-S2-13, W4-S3-10, W4-S5-06,
// W6-S6-10, W6-S1-16, W6-S2-19, W6-S5-09, W6-S3-11):
// Win cue upper-excursion calibration across 8-repeat batches, 61/125-sample medians, deterministic loud-edge
// sweeps (fallback 392 Hz & live C root), 28 live dispatch branches, 250 Hz phone filter, 7 full-volume mixes,
// 6 dB duck handoff, and live audible vs. muted Trail victories.
import fs from 'node:fs';
import path from 'node:path';

const median = xs => { const s = xs.slice().sort((a, b) => a - b); return s[(s.length - 1) >> 1]; };
const fourthOf8 = xs => xs.slice().sort((a, b) => a - b)[3];
const render = (t, name, sec, opt) => t.page.evaluate(([n, s, o]) => window.__game.audioRender(n, s, false, o), [name, sec, opt || {}]);

// Deterministic loud-edge batch helper: renders playCue('win', ...) through the exact same master + reverb +
// limiter + soft ceiling chain as audioRender, with controlled (f, g, o) and optional live C harmony.
async function renderControlledWin(t, { f = 1, g = 1, o = 0, pan = 0, liveC = false, volume = 0.7 } = {}) {
  return t.page.evaluate(async (cfg) => {
    const res = await measureAudio((oc, dest) => {
      const m = oc.createGain(); m.gain.value = cfg.volume * MASTER_SCALE;
      const lim = makeLimiter(oc); m.connect(lim.input); lim.output.connect(dest);
      const rev = makeBathhouseReverb(oc, m, 0.12);
      const keep = { ...AU }, keepJ = JIT, keepSettings = { ...SAVE.settings };
      const fakeKit = cfg.liveC ? { held: false, music: { score: SCORES.win } } : null;
      if (cfg.liveC) { SAVE.settings.music = true; SAVE.settings.musicVol = 0.5; }
      Object.assign(AU, {
        ctx: oc, master: m, sum: m, noise: makeNoiseBuffer(oc), kit: fakeKit,
        reverb: rev ? rev.conv : null, reverbSend: rev ? rev.send : null, reverbHP: rev ? rev.hp : null,
      });
      try {
        cueAt('win', {}, 0.05, { f: cfg.f, g: cfg.g, o: cfg.o, pan: cfg.pan });
      } finally {
        Object.assign(AU, keep); JIT = keepJ; Object.assign(SAVE.settings, keepSettings);
      }
      return null;
    }, 2);
    return res;
  }, { f, g, o, pan, liveC, volume });
}

export const tests = [
  {
    name: 'W1-S1-11 win cue calibration: 125 random renders, 8-repeat batches, deterministic loud-edge fallback & live C sweeps, and ascending cue ladder',
    viewports: ['desktop'],
    async run(t) {
      // 1. Collect 125 random default win renders + 15 complete 8-repeat batches.
      const winPeaks = [], winRms = [], winBatches = [];
      for (let i = 0; i < 125; i++) {
        const r = await render(t, 'cue:win', 2);
        winPeaks.push(r.peak);
        winRms.push(r.rms);
      }
      for (let b = 0; b + 8 <= winPeaks.length; b += 8) {
        const sliceP = winPeaks.slice(b, b + 8);
        const sliceR = winRms.slice(b, b + 8);
        const distinct = new Set(sliceP.map((p, k) => p + '|' + sliceR[k])).size;
        const fourth = fourthOf8(sliceP);
        winBatches.push({ fourth, lo: Math.min(...sliceP), hi: Math.max(...sliceP), distinct });
        t.expect(distinct >= 7, `random win batch ${b / 8}: >=7 distinct peak|rms pairs (got ${distinct})`);
        t.expect(fourth >= 0.20 && fourth <= 0.45, `random win batch ${b / 8}: 4th-of-8 ${fourth} in [0.20, 0.45]`);
      }
      const winMed61 = median(winPeaks.slice(0, 61));
      const winMed125 = median(winPeaks);
      const winMin = Math.min(...winPeaks), winMax = Math.max(...winPeaks);
      t.log(`win random (125): med61=${winMed61}, med125=${winMed125}, min=${winMin}, max=${winMax}, max4thOf8=${Math.max(...winBatches.map(x => x.fourth))}`);
      t.expect(winMed61 >= 0.20 && winMed61 <= 0.45, `win 61-repeat median ${winMed61} in [0.20, 0.45]`);
      t.expect(winMed125 >= 0.20 && winMed125 <= 0.45, `win 125-repeat median ${winMed125} in [0.20, 0.45]`);
      t.expect(winMin >= 0.20 * 0.841 && winMax <= 0.45 * 1.189, `win individual repeats [${winMin}, ${winMax}] within [0.1682, 0.53505]`);

      // 2. Deterministic loud-edge high-gain sweeps across ±20 cents pitch & noise offsets, in BOTH fallback 392 Hz and live C root.
      const cents = [-20, -14, -7, 0, 7, 14, 18, 20];
      const offsets = [0.0, 0.11, 0.23, 0.37, 0.51, 0.64, 0.77, 0.88];
      const highGains = [0.975, 0.985, 0.992, 1.0, 0.98, 0.99, 0.996, 1.0];
      const loudPanels = {};
      for (const liveC of [false, true]) {
        const label = liveC ? 'liveC' : 'fallback392';
        const batchPeaks = [], batchRms = [];
        for (let k = 0; k < 8; k++) {
          const f = 2 ** (cents[k] / 1200);
          const r = await renderControlledWin(t, { f, g: highGains[k], o: offsets[k], liveC });
          batchPeaks.push(r.peak);
          batchRms.push(r.rms);
        }
        const fourth = fourthOf8(batchPeaks);
        const hi = Math.max(...batchPeaks), lo = Math.min(...batchPeaks);
        loudPanels[label] = { peaks: batchPeaks, rms: batchRms, fourth, lo, hi };
        t.log(`win loud-edge (${label}): 4th-of-8=${fourth}, range=[${lo}, ${hi}]`);
        t.expect(fourth >= 0.20 && fourth <= 0.45, `loud-edge ${label}: 4th-of-8 ${fourth} must stay in [0.20, 0.45]`);
        t.expect(lo >= 0.1682 && hi <= 0.53505, `loud-edge ${label}: repeats [${lo}, ${hi}] in [0.1682, 0.53505]`);

        // Also test a 100%-max-gain (g=1.0) batch across 8 pitch/noise pairs to ensure no upper-tail excursion breaks 0.45.
        const maxPeaks = [];
        for (let k = 0; k < 8; k++) {
          const f = 2 ** (cents[7 - k] / 1200);
          const r = await renderControlledWin(t, { f, g: 1.0, o: offsets[k], liveC });
          maxPeaks.push(r.peak);
        }
        const maxFourth = fourthOf8(maxPeaks);
        loudPanels[label + '_g1'] = { peaks: maxPeaks, fourth: maxFourth, max: Math.max(...maxPeaks) };
        t.log(`win g=1.0 sweep (${label}): 4th-of-8=${maxFourth}, max=${Math.max(...maxPeaks)}`);
        t.expect(maxFourth >= 0.20 && maxFourth <= 0.45, `g=1.0 ${label}: 4th-of-8 ${maxFourth} must stay in [0.20, 0.45]`);
      }

      // 3. 61-repeat neighboring cues: verify strict ascending ladder click < pick < place < G1 clear < win AND place > invalid.
      const ladder = {};
      for (const [key, cue, opt] of [
        ['click', 'click', {}],
        ['pick', 'pick', {}],
        ['place', 'place', {}],
        ['invalid', 'invalid', {}],
        ['clearG1', 'clear', { cue: { G: 1 } }],
      ]) {
        const ps = [];
        for (let i = 0; i < 61; i++) ps.push((await render(t, 'cue:' + cue, 2, opt)).peak);
        ladder[key] = { med: median(ps), lo: Math.min(...ps), hi: Math.max(...ps) };
      }
      ladder.win = { med: winMed61, med125: winMed125, lo: winMin, hi: winMax };
      t.log('ladder (61-repeat medians): ' + JSON.stringify(Object.fromEntries(Object.entries(ladder).map(([k, v]) => [k, v.med]))));
      t.expect(
        ladder.click.med < ladder.pick.med &&
        ladder.pick.med < ladder.place.med &&
        ladder.place.med < ladder.clearG1.med &&
        ladder.clearG1.med < winMed61 &&
        ladder.clearG1.med < winMed125,
        `ascending ladder violated: click=${ladder.click.med} < pick=${ladder.pick.med} < place=${ladder.place.med} < clearG1=${ladder.clearG1.med} < win61=${winMed61}/win125=${winMed125}`
      );
      t.expect(ladder.place.med > ladder.invalid.med, `place (${ladder.place.med}) > invalid (${ladder.invalid.med})`);

      // 4. Verify win structure: 7 rising arpeggio notes + bass + hiss + 3-note tail motif [0,7,12] at t+0.8 in fallback & live C.
      const struct = await t.page.evaluate(() => {
        const inspect = (liveC) => {
          const oscs = [], keep = { ...AU }, keepJ = JIT, keepS = { ...SAVE.settings };
          const oc = new OfflineAudioContext(2, 44100, 22050);
          const mk = oc.createOscillator.bind(oc);
          oc.createOscillator = () => {
            const o = mk(), set = o.frequency.setValueAtTime.bind(o.frequency);
            o.frequency.setValueAtTime = (v, tt) => { oscs.push({ f: +v.toFixed(2), t: +tt.toFixed(3) }); return set(v, tt); };
            return o;
          };
          const fakeKit = liveC ? { held: false, music: { score: SCORES.win } } : null;
          if (liveC) { SAVE.settings.music = true; SAVE.settings.musicVol = 0.5; }
          Object.assign(AU, { ctx: oc, master: oc.createGain(), sum: oc.createGain(), noise: makeNoiseBuffer(oc), kit: fakeKit });
          try { JIT = { f: 1, g: 1, o: 0, pan: 0 }; playCue('win', {}, 0.05); }
          finally { Object.assign(AU, keep); JIT = keepJ; Object.assign(SAVE.settings, keepS); }
          return oscs;
        };
        return { fallback392: inspect(false), liveC: inspect(true) };
      });
      for (const [lbl, oscs] of Object.entries(struct)) {
        const arp = oscs.slice(0, 7);
        const bass = oscs[7];
        const tail = oscs.slice(8, 11);
        t.equal(oscs.length, 11, lbl + ': 7 arpeggio + 1 bass + 3 motif notes');
        t.expect(arp.every((x, i) => i === 0 || (x.f > arp[i - 1].f && Math.abs((x.t - arp[i - 1].t) - 0.08) < 0.002)),
          lbl + ': 7 rising notes spaced 80 ms apart');
        t.expect(Math.abs(bass.f - arp[0].f / 2) < 0.5, lbl + ': bass is root/2');
        t.expect(tail.length === 3 && Math.abs(tail[0].t - 0.85) < 0.002 && Math.abs(tail[1].f / tail[0].f - Math.pow(2, 7 / 12)) < 0.01 && Math.abs(tail[2].f / tail[0].f - 2) < 0.01,
          lbl + ': quiet tail motif [0,7,12] at t+0.8');
      }

      if (process.env.W2_B05_AUDIO_OUT) {
        fs.mkdirSync(path.dirname(process.env.W2_B05_AUDIO_OUT), { recursive: true });
        fs.writeFileSync(process.env.W2_B05_AUDIO_OUT, JSON.stringify({
          winPeaks, winRms, winBatches, winMed61, winMed125, winMin, winMax, loudPanels, ladder, struct,
        }, null, 2));
      }
    },
  },
  {
    name: 'W1-S1-11 gain budget, 28 branches + 3 star degrees, 250 Hz phone filter, 7 era mixes, 6 dB win duck, and muted solve equivalence',
    viewports: ['desktop'],
    async run(t) {
      // 1. Constants intact: MASTER_SCALE=1.25, CEILING_KNEE=0.68, CEILING_MAX=0.89.
      const consts = await t.page.evaluate(() => ({ MASTER_SCALE, CEILING_KNEE, CEILING_MAX }));
      t.equal(consts, { MASTER_SCALE: 1.25, CEILING_KNEE: 0.68, CEILING_MAX: 0.89 }, 'mastering constants unchanged');

      // 2. All 28 dispatch branches (20 CUES + 8 extra branches including 3 trailStar degrees) at default, full master, and all-full.
      const extraBranches = [
        ['tufa', {}], ['ventSpawn', {}], ['cool', {}], ['boil', {}], ['hint', {}],
        ['step', {}], ['clearLock', {}],
        ['trailStar0', { name: 'trailStar', star: 0 }],
        ['trailStar1', { name: 'trailStar', star: 1 }],
        ['trailStar2', { name: 'trailStar', star: 2 }],
      ];
      const list = await t.game('audioList');
      t.equal(list.cues.length, 20, '20 original listed CUES preserved');
      const allFull = { volume: 1, musicVol: 1, ambVol: 1 };
      const fullMaster = { volume: 1, musicVol: 0.5, ambVol: 0.5 };
      for (const cue of list.cues) {
        for (const [lbl, opt] of [['default', {}], ['fullMaster', fullMaster], ['allFull', allFull]]) {
          const r = await render(t, 'cue:' + cue, 2, opt);
          t.expect(r.peak > 0 && r.peak < 0.89, `${cue} (${lbl}): peak ${r.peak} in (0, 0.89)`);
        }
      }
      for (const [tag, cfg] of extraBranches) {
        const cname = cfg.name || tag;
        const cueOpt = cfg.star != null ? { cue: { star: cfg.star } } : {};
        const rDef = await render(t, 'cue:' + cname, 2, cueOpt);
        const rFull = await render(t, 'cue:' + cname, 2, { ...allFull, ...cueOpt });
        t.expect(rDef.peak > 0 && rDef.peak < 0.89 && rFull.peak < 0.89, `${tag}: def=${rDef.peak}, allFull=${rFull.peak} < 0.89`);
        if (tag === 'step') t.expect(rDef.peak <= 0.06, `step quiet ceiling <= 0.06 (${rDef.peak})`);
        if (tag === 'clearLock') t.expect(rDef.peak <= 0.04, `clearLock quiet ceiling <= 0.04 (${rDef.peak})`);
      }

      // 3. 250 Hz high-pass phone-speaker floors: place, invalid, warn median >= 0.20; place/invalid RMS ratios >= 0.80.
      for (const cue of ['place', 'invalid', 'warn']) {
        const full = [], hp = [];
        for (let i = 0; i < 7; i++) {
          full.push(await render(t, 'cue:' + cue, 2));
          hp.push(await render(t, 'cue:' + cue, 2, { highpass: 250 }));
        }
        const hpMed = median(hp.map(x => x.peak));
        const rmsRatio = median(hp.map(x => x.rms)) / median(full.map(x => x.rms));
        t.expect(hpMed >= 0.20, `${cue} 250 Hz HPF median ${hpMed} >= 0.20`);
        if (cue !== 'warn') t.expect(rmsRatio >= 0.80, `${cue} 250 Hz RMS ratio ${rmsRatio.toFixed(2)} >= 0.80`);
      }

      // 4. All 7 staggered era mixes at default, fullMaster, and allFull strictly < 0.89.
      for (const id of list.mix) {
        for (const [lbl, opt] of [['default', {}], ['fullMaster', fullMaster], ['allFull', allFull]]) {
          const r = await render(t, 'mix:' + id, 12, opt);
          t.expect(r.peak < 0.89, `mix:${id} (${lbl}) peak ${r.peak} < 0.89`);
        }
      }

      // 5. Live 6 dB duck transition on win + audible vs muted Trail solve equivalence.
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'audio', 'click');
      await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.ctx.currentTime > 0.3, null, { timeout: 5000 });
      await t.page.evaluate(() => {
        window.__winDuck = { lowest: 1, winAt: null };
        const orig = playCue;
        playCue = (n, o, at) => { if (n === 'win') window.__winDuck.winAt = at; return orig(n, o, at); };
        window.__duckTimer = setInterval(() => { window.__winDuck.lowest = Math.min(window.__winDuck.lowest, AU.duck.gain.value); }, 8);
      });
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'place', 0, 8, 3);
      await t.page.waitForFunction(() => window.__winDuck.winAt !== null, null, { timeout: 5000 });
      await t.page.waitForFunction(() => AU.ctx.currentTime > window.__winDuck.winAt + 0.1, null, { timeout: 5000 });
      const duckRes = await t.page.evaluate(() => { clearInterval(window.__duckTimer); return { lowest: window.__winDuck.lowest, now: AU.duck.gain.value }; });
      t.expect(duckRes.lowest < 0.6 && duckRes.now > 0.99, `win 6 dB duck transition: lowest=${duckRes.lowest.toFixed(2)}, restored=${duckRes.now.toFixed(2)}`);
      await t.page.waitForSelector('#sc-win.on', { timeout: 5000 });
      const audibleWin = await t.page.evaluate(() => ({
        title: $('win-title').textContent,
        stars: document.querySelector('#win-stars .stars')?.getAttribute('aria-label'),
      }));
      // Muted solve produces the exact same visual & accessible result with zero heard cues.
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'clearCues');
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'place', 0, 8, 3);
      await t.page.waitForSelector('#sc-win.on', { timeout: 5000 });
      const mutedWin = await t.page.evaluate(() => ({
        title: $('win-title').textContent,
        stars: document.querySelector('#win-stars .stars')?.getAttribute('aria-label'),
        heard: window.__game.act('heardCues'),
        masterGain: AU.master ? AU.master.gain.value : 0,
      }));
      t.equal([mutedWin.title, mutedWin.stars], [audibleWin.title, audibleWin.stars], 'muted solve preserves exact visible and accessible star result');
      t.equal(mutedWin.heard, [], 'muted solve schedules zero heard cues');
      t.equal(mutedWin.masterGain, 0, 'muted solve keeps master gain at 0');
    },
  },
];
