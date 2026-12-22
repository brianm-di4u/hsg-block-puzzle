// Wave 2, Batch W2-B05 — W1-S1-12 (merged W4-S4-03, W4-S1-14, W4-S2-12, W4-S5-07):
// Trail star audio stagger independent of reduced motion, anchored to a single shared reveal lead
// (even across the 150 ms FIRST_CUE_CLOCK boundary), honoring earned count (1/2/3 stars even below
// an earlier 3-star best), skipping/full waits, muting & SFX-off silence, hard cancellation of
// pending future star oscillators on early exit, and zero replay on return.

const QUANTUM = 128 / 44100 + 0.0005; // ~3.4 ms tolerance (1 render quantum)

async function startLiveAudio(t) {
  await t.game('act', 'setting', 'tipsSeen', true);
  await t.game('act', 'setting', 'sound', true);
  await t.game('act', 'setting', 'sfx', true);
  await t.game('act', 'audio', 'click');
  await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });
}

async function installStarSpy(t) {
  await t.page.evaluate(() => {
    window.__starEvents = [];
    window.__starOscs = [];
    if (!window.__origPlayCueStar) window.__origPlayCueStar = playCue;
    if (!window.__origCreateOscStar) window.__origCreateOscStar = AU.ctx.createOscillator.bind(AU.ctx);
    let inStar = -1;
    AU.ctx.createOscillator = () => {
      const osc = window.__origCreateOscStar();
      if (inStar >= 0) {
        const rec = { star: inStar, startAt: null, stopCalls: [], freqs: [] };
        const origStart = osc.start.bind(osc);
        const origStop = osc.stop.bind(osc);
        const origFreq = osc.frequency.setValueAtTime.bind(osc.frequency);
        osc.start = (when) => { rec.startAt = when; return origStart(when); };
        osc.stop = (when) => { rec.stopCalls.push(when); return origStop(when); };
        osc.frequency.setValueAtTime = (v, tt) => { rec.freqs.push(v); return origFreq(v, tt); };
        window.__starOscs.push(rec);
      }
      return osc;
    };
    playCue = (name, o, at) => {
      if (name === 'trailStar') {
        window.__starEvents.push({ star: o.star, at, reqOffset: o.at, now: AU.ctx.currentTime });
        inStar = o.star;
        try { return window.__origPlayCueStar(name, o, at); } finally { inStar = -1; }
      }
      return window.__origPlayCueStar(name, o, at);
    };
  });
}

async function clearStarSpy(t) {
  await t.page.evaluate(() => { window.__starEvents = []; window.__starOscs = []; });
}

async function solveDisplaySpringWithUndos(t, undosUsed, { motion = 'full', music = true, skipWait = false } = {}) {
  await t.game('act', 'setting', 'motion', motion);
  await t.game('act', 'setting', 'music', music);
  await clearStarSpy(t);
  await t.game('newGame', { mode: 'trail', level: 'display-spring' });
  if (undosUsed > 0) {
    // Perform real undo transitions so S.undosUsed matches genuine gameplay.
    for (let u = 0; u < undosUsed; u++) {
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'undo');
    }
  }
  const r = await t.game('act', 'place', 0, 8, 3);
  t.equal(r.ok, true, `Display Spring solve (${undosUsed} undos, motion=${motion}) accepted`);
  if (skipWait) {
    await t.page.evaluate(() => { UI.skipEnd = true; });
  }
  await t.page.waitForSelector('#sc-win.on', { timeout: 6000 });
  return t.page.evaluate(() => {
    const lit = [...document.querySelectorAll('#win-stars .star.lit')];
    return {
      events: window.__starEvents.slice(),
      oscs: window.__starOscs.map(x => ({ star: x.star, startAt: x.startAt, stopCalls: x.stopCalls.slice(), freq0: x.freqs[0] || 0 })),
      litCount: lit.length,
      delays: lit.map(el => el.style.animationDelay),
      settled: $('win-stars').classList.contains('settled'),
      ariaLabel: document.querySelector('#win-stars .stars')?.getAttribute('aria-label') || '',
      winTitle: $('win-title').textContent,
      savedBestStars: SAVE.trail.stars['display-spring'] || 0,
      endBusCount: AU.endCues.length,
    };
  });
}

export const tests = [
  {
    name: 'W1-S1-12 (sonic-stars-by-result, ceramic-stagger-stars, tb-w4s2-separate-star-attacks, thermal_audio_star_spacing): 1/2/3 earned stars stagger at +160/+280/+400 ms in full & reduced motion, honoring current solve below saved 3-star best, music off, skip wait, and muted/SFX-off silence',
    async run(t) {
      await startLiveAudio(t);
      await installStarSpy(t);

      // 1. Solve Display Spring cleanly with 0 Undos (3 stars) in FULL motion -> establishes saved 3-star best.
      const full3 = await solveDisplaySpringWithUndos(t, 0, { motion: 'full', music: true });
      t.equal(full3.litCount, 3, 'full 0-undo solve lights 3 stars');
      t.equal(full3.ariaLabel, '3 of 3 stars', 'full 0-undo aria-label is 3 of 3 stars');
      t.equal(full3.delays, ['0ms', '120ms', '240ms'], 'full motion keeps staggered visual delays');
      t.equal(full3.events.length, 3, 'full 3-star schedules exactly 3 trailStar chimes');
      t.expect(Math.abs((full3.events[1].at - full3.events[0].at) - 0.12) <= QUANTUM &&
        Math.abs((full3.events[2].at - full3.events[1].at) - 0.12) <= QUANTUM,
        'full 3-star chimes spaced 120 ms apart: ' + JSON.stringify(full3.events.map(e => +e.at.toFixed(4))));
      // Ascending pitches for stars 0 < 1 < 2
      const fullFreqs = [0, 1, 2].map(k => full3.oscs.find(o => o.star === k)?.freq0 || 0);
      t.expect(fullFreqs[0] > 0 && fullFreqs[0] < fullFreqs[1] && fullFreqs[1] < fullFreqs[2],
        'full 3-star chimes ascend in pitch: ' + JSON.stringify(fullFreqs.map(x => Math.round(x))));

      // 2. Reduced motion with 0 Undos (3 stars) + skipped wait + music disabled: visual stars settle immediately, audio STILL staggers at +160/+280/+400 ms!
      const red3 = await solveDisplaySpringWithUndos(t, 0, { motion: 'reduced', music: false, skipWait: true });
      t.equal(red3.litCount, 3, 'reduced 3-star lights 3 stars');
      t.equal(red3.settled, true, 'reduced #win-stars carries .settled');
      t.equal(red3.delays, ['0ms', '0ms', '0ms'], 'reduced visual stars appear immediately with 0ms delay');
      t.equal(red3.ariaLabel, '3 of 3 stars', 'reduced stars immediately labeled 3 of 3 stars');
      t.equal(red3.events.length, 3, 'reduced 3-star still schedules 3 distinct trailStar chimes');
      t.equal(red3.events.map(e => +e.reqOffset.toFixed(2)), [0.16, 0.28, 0.40], 'requested offsets are +160, +280, +400 ms');
      t.expect(Math.abs((red3.events[1].at - red3.events[0].at) - 0.12) <= QUANTUM &&
        Math.abs((red3.events[2].at - red3.events[1].at) - 0.12) <= QUANTUM,
        'reduced 3-star audio stays 120 ms apart: ' + JSON.stringify(red3.events.map(e => +e.at.toFixed(4))));
      await t.shot('w2-b05-trail-win-reduced');

      // 3. Earned count strictly follows THIS solve (2 stars for 1 undo, 1 star for 3 undos) even though saved best is 3 stars!
      const red2 = await solveDisplaySpringWithUndos(t, 1, { motion: 'reduced', music: true });
      t.equal([red2.savedBestStars, red2.litCount, red2.events.length, red2.ariaLabel], [3, 2, 2, '2 of 3 stars'],
        '1-undo solve below 3-star best schedules exactly 2 stars');
      t.expect(Math.abs((red2.events[1].at - red2.events[0].at) - 0.12) <= QUANTUM,
        '2-star solve spaced 120 ms apart: ' + JSON.stringify(red2.events.map(e => +e.at.toFixed(4))));

      const red1 = await solveDisplaySpringWithUndos(t, 3, { motion: 'reduced', music: true, skipWait: true });
      t.equal([red1.savedBestStars, red1.litCount, red1.events.length, red1.ariaLabel], [3, 1, 1, '1 of 3 stars'],
        '3-undo solve below 3-star best schedules exactly 1 star');
      t.equal(+red1.events[0].reqOffset.toFixed(2), 0.16, '1-star solve uses +160 ms offset');

      // 4. Sound muted AND SFX off separately: zero star voices scheduled while visual & accessible result stay intact.
      await t.game('act', 'setting', 'sound', false);
      const muted3 = await solveDisplaySpringWithUndos(t, 0, { motion: 'reduced', music: true });
      t.equal([muted3.litCount, muted3.ariaLabel, muted3.events.length, muted3.oscs.length], [3, '3 of 3 stars', 0, 0],
        'muted solve retains 3 of 3 stars visually & accessibly with zero scheduled star voices');

      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', false);
      const sfxOff3 = await solveDisplaySpringWithUndos(t, 0, { motion: 'reduced', music: true });
      t.equal([sfxOff3.litCount, sfxOff3.ariaLabel, sfxOff3.events.length, sfxOff3.oscs.length], [3, '3 of 3 stars', 0, 0],
        'SFX-off solve retains 3 of 3 stars visually & accessibly with zero scheduled star voices');
      await t.game('act', 'setting', 'sfx', true);
    },
  },
  {
    name: 'W1-S1-12 (vfx-end-star-clock, tbv-star-stagger): single shared reveal lead survives the 150 ms FIRST_CUE_CLOCK boundary, early exit stops pending future star notes, and returning to win never replays',
    async run(t) {
      await startLiveAudio(t);
      await installStarSpy(t);
      await t.game('act', 'setting', 'motion', 'reduced');

      // 1. Simulate AU.ctx.currentTime crossing FIRST_CUE_CLOCK (0.150 s) mid-reveal between star 0 and star 1!
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      const boundary = await t.page.evaluate(() => {
        window.__starEvents = [];
        window.__starOscs = [];
        const realDesc = Object.getOwnPropertyDescriptor(BaseAudioContext.prototype, 'currentTime');
        const ticks = [0.148, 0.148, 0.149, 0.152, 0.153, 0.155, 0.156, 0.158, 0.160];
        let idx = 0;
        Object.defineProperty(AU.ctx, 'currentTime', {
          configurable: true,
          get() { return ticks[Math.min(idx++, ticks.length - 1)]; },
        });
        try {
          S.won = true; S.over = true;
          UI.resultId = 0;
          UI.trailWin = { stars: 3, prev: 0, undos: 0, first: false };
          showWinTrail();
          return { events: window.__starEvents.slice() };
        } finally {
          if (realDesc) Object.defineProperty(AU.ctx, 'currentTime', realDesc);
          else delete AU.ctx.currentTime;
        }
      });
      t.equal(boundary.events.length, 3, 'boundary reveal scheduled 3 star chimes');
      const d01 = boundary.events[1].at - boundary.events[0].at;
      const d12 = boundary.events[2].at - boundary.events[1].at;
      t.log(`150 ms lead-boundary deltas: d01=${(d01 * 1000).toFixed(2)} ms, d12=${(d12 * 1000).toFixed(2)} ms`);
      t.expect(Math.abs(d01 - 0.12) <= QUANTUM && Math.abs(d12 - 0.12) <= QUANTUM,
        `150 ms boundary must keep 120 ms spacing from one shared lead (got d01=${(d01 * 1000).toFixed(2)} ms, d12=${(d12 * 1000).toFixed(2)} ms)`);

      // 2. Early exit after scheduling (before stars 1 & 2 start) must cancel & stop pending future oscillators cleanly!
      await clearStarSpy(t);
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'place', 0, 8, 3);
      await t.page.evaluate(() => { UI.skipEnd = true; });
      await t.page.waitForSelector('#sc-win.on', { timeout: 5000 });
      // Immediately leave #sc-win via Spring Trail button (before +280/+400 ms stars fire).
      await t.page.click('#b-trail2');
      await t.page.waitForSelector('#sc-trail.on', { timeout: 5000 });
      const afterExit = await t.page.evaluate(() => {
        const now = AU.ctx.currentTime;
        return {
          now,
          endCuesLeft: AU.endCues.length,
          endTimersLeft: UI.endTimers.length,
          oscs: window.__starOscs.map(o => ({ star: o.star, startAt: o.startAt, stopCalls: o.stopCalls.slice() })),
        };
      });
      t.equal([afterExit.endCuesLeft, afterExit.endTimersLeft], [0, 0], 'early exit clears AU.endCues and UI.endTimers');
      // Every star oscillator scheduled for the future must have received an early stop call (at or before its scheduled startAt, or <= now + 0.035).
      const futureStars = afterExit.oscs.filter(o => o.star >= 1);
      t.expect(futureStars.length >= 2, 'captured star 1 & 2 oscillators before exit');
      for (const fo of futureStars) {
        const earlyStop = fo.stopCalls.some(st => st <= fo.startAt + 0.001);
        t.expect(earlyStop, `star ${fo.star} future oscillator must be explicitly stopped on exit (startAt=${fo.startAt.toFixed(3)}, stops=${JSON.stringify(fo.stopCalls.map(x => +x.toFixed(3)))})`);
      }

      // 3. Visiting Fact cards from #sc-win and clicking Back (and calling showWinTrail on same resultId) must NOT replay star chimes!
      await clearStarSpy(t);
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'place', 0, 8, 3);
      await t.page.evaluate(() => { UI.skipEnd = true; });
      await t.page.waitForSelector('#sc-win.on', { timeout: 5000 });
      const firstCount = await t.page.evaluate(() => window.__starEvents.length);
      t.equal(firstCount, 3, 'initial win plays 3 star chimes once');
      // Detour to #sc-cards and return via back()
      await t.page.evaluate(() => showScene('cards'));
      await t.page.waitForSelector('#sc-cards.on', { timeout: 5000 });
      await t.page.evaluate(() => back());
      await t.page.waitForSelector('#sc-win.on', { timeout: 5000 });
      t.equal(await t.page.evaluate(() => window.__starEvents.length), 3, 'returning from Fact cards to #sc-win does not replay star chimes');
      // Even re-running showWinTrail() on the same UI.resultId must not replay star chimes!
      await t.page.evaluate(() => showWinTrail());
      t.equal(await t.page.evaluate(() => window.__starEvents.length), 3, 'same resultId never double-plays trailStar chimes');
    },
  },
];
