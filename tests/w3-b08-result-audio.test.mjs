// WF-7 Wave 3, Batch W3-B08 — W4-S4-02 (merged W4-S2-14, W4-S3-11, W4-S5-04, W5-S4-03, W6-S5-08):
// Bind every result reward (best, card, end-of-game ach), trailStar cadence, scheduled gain,
// temporary dip, and end haptic to one private UI.resultId; fire Best/Card/Goals-earned strictly
// once on visible result reveal (never during Springs 2.4 s banner or Trail 1.05 s solve wait);
// cancel end cues/timers/dips/haptics on exit, detour (Cards, Lightbox, hosted Share Score),
// reversal, replacement, hide, and cancel pending audio timers on Sound/SFX off while keeping
// independent haptic choices alive; return silently with exact focus/scroll and retire sharing on Undo.
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const QUANTUM = 128 / 44100 + 0.0008;
const EMPTY = () => new Array(81).fill(0);
const checker = () => {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + i % 9) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
};

function writeTrace(name, data) {
  const dir = process.env.W3_B08_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

async function saveShot(t, name) {
  const dir = process.env.W3_B08_OUT;
  if (!dir) return;
  const sub = path.join(dir, 'frames', t.viewport);
  fs.mkdirSync(sub, { recursive: true });
  await t.page.screenshot({ path: path.join(sub, name + '.png') });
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
  await t.game('act', 'setting', 'haptics', true);
  await t.game('act', 'setting', 'motion', 'full');
  await t.game('act', 'audio', 'click');
  await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held && AU.ctx.currentTime > 0.2, null, { timeout: 6000 });
}

async function waitAudioDelta(t, sec) {
  const start = await t.page.evaluate(() => AU.ctx.currentTime);
  await t.page.waitForFunction(([t0, d]) => AU.ctx && AU.ctx.currentTime >= t0 + d, [start, sec], { timeout: 12000 });
  return t.page.evaluate(() => AU.ctx.currentTime);
}

const setHidden = (t, h) => t.page.evaluate(val => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => val });
  document.dispatchEvent(new Event('visibilitychange'));
}, h);

const hzToMidiPc = (f) => ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12;

async function installResultSpy(t) {
  await t.page.evaluate(() => {
    if (!window.__origPlayCueB08) window.__origPlayCueB08 = playCue;
    if (!window.__origToneB08) window.__origToneB08 = tone;
    if (!window.__origCreateOscB08) window.__origCreateOscB08 = AU.ctx.createOscillator.bind(AU.ctx);
    window.__b08Cues = [];
    window.__b08Oscs = [];
    window.__b08DuckMin = 1;
    if (window.__b08DuckPoll) clearInterval(window.__b08DuckPoll);
    window.__b08DuckPoll = setInterval(() => {
      if (AU.duck) window.__b08DuckMin = Math.min(window.__b08DuckMin, AU.duck.gain.value);
    }, 6);
    let curCue = null;
    AU.ctx.createOscillator = () => {
      const osc = window.__origCreateOscB08();
      if (curCue) {
        const rec = { cue: curCue.name, startAt: null, stops: [] };
        const st = osc.start.bind(osc), sp = osc.stop.bind(osc);
        osc.start = (when) => { rec.startAt = when; return st(when); };
        osc.stop = (when) => { rec.stops.push(when); return sp(when); };
        curCue.oscs.push(rec);
        window.__b08Oscs.push(rec);
      }
      return osc;
    };
    tone = (f, tt, dur, type = 'sine', vol = 0.25, f2 = null, att = 0.005) => {
      if (curCue) curCue.tones.push({ f: +f.toFixed(2), t: +tt.toFixed(4) });
      return window.__origToneB08(f, tt, dur, type, vol, f2, att);
    };
    playCue = (name, o, at) => {
      const rec = {
        name,
        star: o && o.star != null ? o.star : null,
        at: +at.toFixed(4),
        now: +(AU.ctx ? AU.ctx.currentTime : 0).toFixed(4),
        ahead: +(at - (AU.ctx ? AU.ctx.currentTime : 0)).toFixed(4),
        scene: S.scene,
        over: S.over,
        won: S.won,
        resultId: UI.resultId,
        tones: [],
        oscs: [],
      };
      window.__b08Cues.push(rec);
      const prev = curCue;
      curCue = rec;
      try { return window.__origPlayCueB08(name, o, at); } finally { curCue = prev; }
    };
  });
}

async function resetResultSpy(t) {
  await t.page.evaluate(() => {
    window.__b08Cues = [];
    window.__b08Oscs = [];
    window.__b08DuckMin = 1;
    if (window.__vibLog) window.__vibLog.length = 0;
    CUE_LOG.length = 0;
    HEARD_LOG.length = 0;
  });
}

async function removeResultSpy(t) {
  await t.page.evaluate(() => {
    if (window.__b08DuckPoll) { clearInterval(window.__b08DuckPoll); window.__b08DuckPoll = 0; }
    if (window.__origPlayCueB08) playCue = window.__origPlayCueB08;
    if (window.__origToneB08) tone = window.__origToneB08;
    if (window.__origCreateOscB08 && AU.ctx) AU.ctx.createOscillator = window.__origCreateOscB08;
  });
}

async function mountHostedParent(page, childUrl, parentPath = '/play/block-puzzle/') {
  const origin = new URL(childUrl).origin;
  const hostUrl = new URL(parentPath, origin).href;
  await page.route(`**${parentPath}`, route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{border:0;margin:0;box-sizing:border-box}html,body,iframe{width:100%;height:100%;display:block}</style></head><body><iframe id="game-frame" title="Game"></iframe><iframe id="sibling-frame" title="Sibling" src="about:blank"></iframe></body></html>`,
  }));
  await page.goto(hostUrl);
  await page.evaluate(({ url }) => {
    window.__msgs = [];
    const frame = document.getElementById('game-frame');
    window.addEventListener('message', e => {
      if (e.source === frame.contentWindow) window.__msgs.push({ origin: e.origin, data: e.data });
    });
    window.__send = (type, overrides = {}) => {
      frame.contentWindow.postMessage({ channel: 'hsg-scores-v1', game: 'block-puzzle', type, ...overrides }, location.origin);
    };
    frame.src = url;
  }, { url: childUrl });
  const frameHandle = await page.waitForSelector('#game-frame');
  const f = await frameHandle.contentFrame();
  await f.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
  await f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return {
    f,
    msgs: () => page.evaluate(() => window.__msgs.slice()),
    send: (type, overrides) => page.evaluate(([tp, ov]) => window.__send(tp, ov), [type, overrides || {}]),
    settle: () => f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))),
  };
}

export const tests = [
  {
    name: 'W4-S4-02 (sonic-result-exit, tb-w4s2-end-ownership, thermal_audio_finish_exit, vfx-end-beat): exits, detours (Cards/Lightbox), mute->unmute, hide, and Undo cancel result audio/timers/haptics without replay',
    viewports: BOTH,
    initScript: () => {
      window.__vibLog = [];
      Object.defineProperty(Navigator.prototype, 'vibrate', {
        configurable: true,
        value: (p) => { window.__vibLog.push({ p, t: performance.now(), scene: typeof S !== 'undefined' ? S.scene : '' }); return true; },
      });
    },
    async run(t) {
      await unlockAudio(t);
      await installResultSpy(t);
      const trace = { viewport: t.viewport, checks: {} };

      // 1. First Display Spring solve (i3h at 8,3) -> skip -> exit to chooser (#b-trail2) before 1.4 s.
      //    Must cancel pending trailStar future oscillators, card timer, ach, and win haptic; zero stale audio in #sc-trail!
      const runFirstSolveExit = async (exitKind) => {
        await t.game('act', 'setting', 'sound', true);
        await t.game('act', 'setting', 'sfx', true);
        await t.game('act', 'setting', 'motion', 'full');
        await t.page.evaluate(() => {
          SAVE.trail.done = [];
          SAVE.trail.stars = {};
          delete SAVE.ach['steady-hand'];
          delete SAVE.ach['first-soak'];
          persist();
        });
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        await resetResultSpy(t);
        const placed = await t.page.evaluate(() => {
          const r = doPlace(0, 8, 3);
          UI.skipEnd = true;
          return { ok: r.ok, over: S.over, won: S.won };
        });
        t.equal([placed.ok, placed.over, placed.won], [true, true, true], exitKind + ': Display Spring solved');
        await t.page.waitForSelector('#sc-win.on', { timeout: 4000 });
        const beforeExit = await t.page.evaluate(() => ({
          endTimers: UI.endTimers.length,
          endCues: AU.endCues.length,
          starCount: window.__b08Cues.filter(c => c.name === 'trailStar').length,
          achBefore: window.__b08Cues.filter(c => c.name === 'ach').length,
        }));
        t.equal(beforeExit.achBefore, 0, exitKind + ': steady-hand does NOT schedule unseen early ach on Trail win');
        await t.page.evaluate(() => { window.__vibLog.length = 0; });

        if (exitKind === 'chooser') {
          await t.page.click('#b-trail2');
          await t.page.waitForSelector('#sc-trail.on', { timeout: 4000 });
        } else if (exitKind === 'menu') {
          await t.page.click('#b-menu2');
          await t.page.waitForSelector('#sc-title.on', { timeout: 4000 });
        } else if (exitKind === 'escape') {
          await t.page.keyboard.press('Escape');
          await t.page.waitForSelector('#sc-trail.on', { timeout: 4000 });
        }

        const rightAfter = await t.page.evaluate(() => ({
          scene: S.scene,
          endTimers: UI.endTimers.length,
          endCues: AU.endCues.length,
          turnCues: AU.turnCues.length,
          futureStarStopped: window.__b08Oscs.filter(o => o.cue === 'trailStar' && o.startAt > AU.ctx.currentTime)
            .every(o => o.stops.some(s => s <= o.startAt + 0.001)),
          st: window.__game.act('audioState'),
        }));
        t.equal([rightAfter.endTimers, rightAfter.endCues, rightAfter.turnCues], [0, 0, 0],
          exitKind + ': exiting #sc-win cancels all endTimers, endCues, and turnCues');
        t.equal(rightAfter.futureStarStopped, true, exitKind + ': pending trailStar oscillators explicitly stopped');

        // Wait past 1.4 s (past old card timer and win haptic) to confirm zero stale cues/haptics/dips in destination!
        await waitAudioDelta(t, 1.45);
        const settled = await t.page.evaluate(() => ({
          scene: S.scene,
          lateCues: window.__b08Cues.filter(c => c.scene !== 'game' && c.scene !== 'win' && !['click'].includes(c.name)).map(c => c.name),
          cardCount: window.__b08Cues.filter(c => c.name === 'card').length,
          lateVibs: window.__vibLog.filter(v => v.scene !== 'win' && v.scene !== 'game'),
          duckGain: AU.kit.buses.duck ? AU.kit.buses.duck.gain.value : 1,
          music: window.__game.act('audioState').music,
        }));
        t.equal([settled.lateCues, settled.cardCount, settled.lateVibs.length, settled.music], [[], 0, 0, 'title'],
          exitKind + ': zero stale card/star/haptic/dip after waiting past 1.4 s in ' + settled.scene);
        t.expect(settled.duckGain > 0.95, exitKind + ': music duck cleared in destination (' + settled.duckGain.toFixed(3) + ')');
        return { beforeExit, rightAfter, settled };
      };

      trace.checks.trailChooser = await runFirstSolveExit('chooser');
      trace.checks.trailMenu = await runFirstSolveExit('menu');
      trace.checks.trailEscape = await runFirstSolveExit('escape');

      // 2. Trail win -> Fact cards detour (#b-win-cards) -> Back restores #sc-win scroll, focus, .settled, ZERO replay!
      {
        await t.page.evaluate(() => {
          SAVE.trail.done = LEVELS.map(l => l.id).filter(id => id !== 'display-spring');
          SAVE.trail.stars = Object.fromEntries(SAVE.trail.done.map(id => [id, 3]));
          persist();
        });
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        await resetResultSpy(t);
        await t.page.evaluate(() => { doPlace(0, 8, 3); UI.skipEnd = true; });
        await t.page.waitForSelector('#sc-win.on', { timeout: 4000 });
        await t.page.click('#b-win-cards');
        await t.page.waitForSelector('#sc-cards.on', { timeout: 4000 });
        const onCards = await t.page.evaluate(() => ({ endTimers: UI.endTimers.length, endCues: AU.endCues.length }));
        t.equal([onCards.endTimers, onCards.endCues], [0, 0], 'win -> Cards cancels pending star/card timers and cues');
        await resetResultSpy(t);
        await t.page.click('#sc-cards [data-back]');
        await t.page.waitForSelector('#sc-win.on', { timeout: 4000 });
        await waitAudioDelta(t, 0.9);
        const backToWin = await t.page.evaluate(() => ({
          settled: $('sc-win').classList.contains('settled'),
          starsSettled: $('win-stars').classList.contains('settled'),
          focusId: document.activeElement?.id || '',
          replayCues: window.__b08Cues.filter(c => ['win', 'trailStar', 'card', 'ach'].includes(c.name)).map(c => c.name),
        }));
        t.equal([backToWin.settled, backToWin.starsSettled, backToWin.focusId, backToWin.replayCues],
          [true, true, 'b-win-cards', []], 'Cards -> #sc-win returns silently with focus on #b-win-cards, .settled, and zero replay');
        trace.checks.winCardsReturn = { onCards, backToWin };
      }

      // 3. New-best Classic loss with earned Water card:
      //    (a) Mute -> quick Unmute on #sc-over BEFORE best/card delay MUST cancel pending audio timers (zero late best/card!).
      //    (b) Sound off during end-wait MUST STILL allow independent 25 ms over haptic (CD-WF4-05 / S5-06)!
      //    (c) Clicking #ov-hero (Lightbox detour) BEFORE best/card fires cancels pending best/card and returns silently to #ov-hero!
      const setupNewBestLossWithWaterCard = async (score = 920) => {
        await t.game('act', 'setting', 'sound', true);
        await t.game('act', 'setting', 'sfx', true);
        await t.game('act', 'setting', 'music', true);
        await t.game('act', 'setting', 'haptics', true);
        await t.game('act', 'setting', 'motion', 'full');
        await t.page.evaluate(() => {
          SAVE.best.classic = 500;
          SAVE.stats.lines = 24; // 1+ group finishes 25 -> earns Water card w250!
          SAVE.eraMax = 3;
          persist();
        });
        await t.game('newGame', { mode: 'classic', seed: 11 });
        await t.game('setState', {
          board: checker(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score, era: 3, heat: 6, bestHeat: 6, groups: 2, placed: 40, undoLeft: 1,
        });
        await t.game('scene', 'game');
        await waitAudioDelta(t, 0.10);
      };

      // 3a. Mute -> Unmute before best/card timer expires cancels pending audio timers!
      {
        await setupNewBestLossWithWaterCard(920);
        await resetResultSpy(t);
        await t.page.evaluate(() => { doPlace(0, 0, 1); UI.skipEnd = true; });
        await t.page.waitForSelector('#sc-over.on', { timeout: 4000 });
        const beforeMute = await t.page.evaluate(() => ({ endTimers: UI.endTimers.length, endCues: AU.endCues.length }));
        t.expect(beforeMute.endTimers >= 2, 'mute test: best & card timers armed on #sc-over (' + beforeMute.endTimers + ')');
        // Press M (mute Sound) -> immediately unmute 120 ms later -> wait past 1.8 s!
        await t.page.keyboard.press('m');
        const rightAfterMute = await t.page.evaluate(() => ({
          sound: SAVE.settings.sound,
          endCues: AU.endCues.length,
          audioTimersLeft: UI.endTimerMeta ? UI.endTimerMeta.filter(x => x.kind === 'audio').length : UI.endTimers.length,
        }));
        t.equal([rightAfterMute.sound, rightAfterMute.endCues, rightAfterMute.audioTimersLeft], [false, 0, 0],
          'muting Sound cancels pending audio endTimers and active endCues immediately');
        await t.page.waitForTimeout(120);
        await t.page.keyboard.press('m');
        await waitAudioDelta(t, 1.5);
        const afterUnmute = await t.page.evaluate(() => ({
          sound: SAVE.settings.sound,
          lateRewards: window.__b08Cues.filter(c => ['best', 'card', 'ach'].includes(c.name)).map(c => c.name),
          visibleNewBest: $('ov-new').textContent.trim(),
        }));
        t.equal([afterUnmute.sound, afterUnmute.lateRewards, afterUnmute.visibleNewBest], [true, [], 'New best!'],
          'unmuting after mute never replays cancelled best/card rewards while retaining visible New best!');
        trace.checks.muteUnmute = { beforeMute, rightAfterMute, afterUnmute };
      }

      // 3b. Sound OFF during end-wait keeps independent over haptic alive!
      {
        await setupNewBestLossWithWaterCard(930);
        await resetResultSpy(t);
        await t.page.evaluate(() => {
          doPlace(0, 0, 1); // schedules over haptic at +300 ms
          setSetting('sound', false); // mute Sound at ~+5 ms BEFORE +300 ms haptic!
        });
        await t.page.waitForFunction(() => window.__vibLog.some(v => v.p === 25), null, { timeout: 2500 });
        const hapticIndep = await t.page.evaluate(() => ({
          vibs: window.__vibLog.map(v => v.p),
          heardRewards: window.__b08Cues.filter(c => ['over', 'best', 'card'].includes(c.name)).map(c => c.name),
        }));
        t.expect(hapticIndep.vibs.includes(25), 'Sound off retains independent 25 ms over haptic (' + JSON.stringify(hapticIndep.vibs) + ')');
        await t.game('act', 'setting', 'sound', true);
        trace.checks.hapticIndependent = hapticIndep;
      }

      // 3c. Opening Lightbox (#ov-hero) on #sc-over BEFORE best/card fires cancels pending rewards & returns silently to #ov-hero!
      {
        await setupNewBestLossWithWaterCard(940);
        await resetResultSpy(t);
        await t.page.evaluate(() => { doPlace(0, 0, 1); UI.skipEnd = true; });
        await t.page.waitForSelector('#sc-over.on', { timeout: 4000 });
        await t.page.click('#ov-hero');
        await t.page.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
        const onLb = await t.page.evaluate(() => ({
          endTimers: UI.endTimers.length,
          endCues: AU.endCues.length,
          countRaf: UI.countRaf,
        }));
        t.equal([onLb.endTimers, onLb.endCues, onLb.countRaf], [0, 0, 0],
          'opening Postcard Lightbox from #sc-over cancels pending best/card timers, endCues, and settles countUp');
        await waitAudioDelta(t, 1.3);
        const lbLate = await t.page.evaluate(() => window.__b08Cues.filter(c => ['best', 'card', 'ach'].includes(c.name)).map(c => c.name));
        t.equal(lbLate, [], 'zero best/card cues fire while browsing Lightbox');
        await t.page.click('#lb-close');
        await t.page.waitForFunction(() => !$('sc-lightbox').classList.contains('on'), null, { timeout: 4000 });
        const lbReturn = await t.page.evaluate(() => ({
          scene: S.scene,
          focusId: document.activeElement?.id || '',
          scoreTxt: $('ov-count').textContent.trim(),
          lateRewards: window.__b08Cues.filter(c => ['best', 'card', 'ach'].includes(c.name)).map(c => c.name),
        }));
        t.equal([lbReturn.scene, lbReturn.focusId, lbReturn.scoreTxt, lbReturn.lateRewards],
          ['over', 'ov-hero', '941', []], 'closing Lightbox returns silently to #ov-hero with settled score and zero replay');
        trace.checks.lightboxDetour = { onLb, lbLate, lbReturn };
      }

      // 3d. Hide tab on #sc-over cancels audio AND haptics; returning restores calmly without replay; Undo restores era music once!
      {
        await setupNewBestLossWithWaterCard(950);
        await resetResultSpy(t);
        await t.page.evaluate(() => { doPlace(0, 0, 1); });
        await setHidden(t, true);
        await t.page.waitForFunction(() => AU.ctx.state === 'suspended', null, { timeout: 3000 });
        await t.page.waitForTimeout(450);
        const hiddenRes = await t.page.evaluate(() => ({
          endTimers: UI.endTimers.length,
          endCues: AU.endCues.length,
          vibs: window.__vibLog.filter(v => v.p === 25).length,
        }));
        t.equal([hiddenRes.endTimers, hiddenRes.endCues, hiddenRes.vibs], [0, 0, 0],
          'hiding tab cancels end audio AND delayed end haptic');
        await setHidden(t, false);
        await t.page.waitForFunction(() => AU.ctx.state === 'running', null, { timeout: 4000 });
        await t.page.waitForSelector('#sc-over.on', { timeout: 4000 });
        // Now Undo from #sc-over -> restores Era 3 Roaring music once and plays 'undo' cue!
        await resetResultSpy(t);
        await t.page.click('#b-ovundo');
        await t.page.waitForFunction(() => S.scene === 'game' && !S.over, null, { timeout: 4000 });
        const undoRes = await t.page.evaluate(() => ({
          score: S.score,
          undoLeft: S.undoLeft,
          cues: window.__b08Cues.map(c => c.name),
          st: window.__game.act('audioState'),
        }));
        t.equal([undoRes.score, undoRes.undoLeft, undoRes.st.music], [950, 0, 'roaring'],
          'Post-Loss Undo restores exact 950 state, decrements undo once, and restores Era 3 Roaring bed');
        t.expect(undoRes.cues.includes('undo'), 'successful Undo plays reversal cue');
        trace.checks.hideAndUndo = { hiddenRes, undoRes };
      }

      await removeResultSpy(t);
      writeTrace('w4-s4-02-exits-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-S4-02 (sonic-rewards-at-reveal, ui4_earned_reveal_sync, s5-one-result-phrase): Springs 2.4 s / 900 ms waits fire zero unseen rewards (best/card/ach/achtoast), dry loss uses A minor + 6 dB dip, Trail 1/2/3 stars stay 120 ms spaced in full & reduced, and no animated background-position',
    viewports: BOTH,
    async run(t) {
      await unlockAudio(t);
      await installResultSpy(t);
      const trace = { viewport: t.viewport, springs: {}, dryLoss: {}, trailStars: {} };

      // 1. Springs 47th vent (new best + Every Spring Flowing + Water card!) across full (2400 ms), reduced (900 ms), and skip!
      for (const mode of ['full', 'reduced', 'skip']) {
        await t.page.evaluate(() => {
          localStorage.clear();
          loadSave();
          SAVE.settings.tipsSeen = true;
          SAVE.settings.sound = true;
          SAVE.settings.sfx = true;
          SAVE.settings.music = true;
          SAVE.settings.ambience = true;
          SAVE.settings.musicVol = 0.5;
          SAVE.settings.ambVol = 0.5;
          SAVE.settings.volume = 0.7;
          SAVE.settings.haptics = true;
          SAVE.best.springs = 100;
          SAVE.stats.lines = 24; // crossing 25 earns w250 Water card
          persist();
          applySettings();
        });
        await t.game('act', 'setting', 'motion', mode === 'reduced' ? 'reduced' : 'full');
        await t.game('newGame', { mode: 'springs', seed: 18 });
        const bWin = EMPTY();
        for (let c = 0; c < 8; c++) bWin[c] = 1;
        bWin[4] = 8; bWin[80] = 2; // non-empty so focus is on vent 47 + every-spring + water card + new best
        await t.game('setState', {
          board: bWin, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
          springs: 46, score: 600, heat: 6, bestHeat: 6, groups: 1, placed: 30,
        });
        await t.game('scene', 'game');
        await waitAudioDelta(t, 0.10);
        await resetResultSpy(t);

        const atCommit = await t.page.evaluate((doSkip) => {
          const t0 = performance.now();
          const r = doPlace(0, 0, 8);
          const overIn = window.__game.getState().overIn;
          const toastOn = $('achtoast').classList.contains('on');
          if (doSkip) UI.skipEnd = true;
          return { ok: r.ok, over: S.over, won: S.won, overIn, toastOn, t0, music: window.__game.act('audioState').music };
        }, mode === 'skip');
        t.equal([atCommit.ok, atCommit.over, atCommit.won, atCommit.toastOn, atCommit.music], [true, true, true, false, 'win'],
          'springs_' + mode + ': vent 47 owns SCORES.win immediately and never flashes #achtoast over celebration');
        if (mode === 'full') {
          t.expect(atCommit.overIn >= 2150 && atCommit.overIn <= 2450, 'springs_full: retains ~2,400 ms wait (' + atCommit.overIn + ' ms)');
          // Wait to +1.45 s — strictly past old 0.48 s goalsOnPlace, 0.9 s goalsOnEnd, and 1.3 s old best!
          await waitAudioDelta(t, 1.45);
          const midWait = await t.page.evaluate(() => ({
            scene: S.scene,
            toastOn: $('achtoast').classList.contains('on'),
            unseenRewards: window.__b08Cues.filter(c => ['best', 'card', 'ach'].includes(c.name)).map(c => c.name),
          }));
          t.equal([midWait.scene, midWait.toastOn, midWait.unseenRewards], ['game', false, []],
            'springs_full at +1.45 s: ZERO unseen best/card/ach or #achtoast during Valley of Vapors banner');
        } else if (mode === 'reduced') {
          t.expect(atCommit.overIn >= 750 && atCommit.overIn <= 950, 'springs_reduced: retains ~900 ms wait (' + atCommit.overIn + ' ms)');
        }

        await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
        if (mode === 'full') await saveShot(t, 'w4-s4-02-springs-win-reveal');
        // Wait until all three visible rewards (best, card, ach for Every Spring Flowing) have fired on #sc-over!
        await t.page.waitForFunction(() => {
          const names = window.__b08Cues.map(c => c.name);
          return names.includes('best') && names.includes('card') && names.includes('ach');
        }, null, { timeout: 6000 });

        const post = await t.page.evaluate(() => {
          const toPc = f => ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12;
          const bests = window.__b08Cues.filter(c => c.name === 'best');
          const cards = window.__b08Cues.filter(c => c.name === 'card');
          const achs = window.__b08Cues.filter(c => c.name === 'ach');
          const wins = window.__b08Cues.filter(c => c.name === 'win');
          const afterAnim = getComputedStyle($('ov-new'), '::after').animationName;
          const sheetCss = [...document.styleSheets].flatMap(s => { try { return [...s.cssRules]; } catch { return []; } })
            .filter(r => r.type === CSSRule.KEYFRAMES_RULE && r.name === 'shine').map(r => r.cssText).join(' ');
          return {
            winCount: wins.length,
            winPc0: wins[0] ? toPc(wins[0].tones[0].f) : -1,
            bestScenes: bests.map(c => c.scene),
            cardScenes: cards.map(c => c.scene),
            achScenes: achs.map(c => c.scene),
            achSaved: !!SAVE.ach['every-spring'],
            duckMin: window.__b08DuckMin,
            afterAnim,
            shineHasBgPos: /background-position/i.test(sheetCss),
          };
        });
        t.equal([post.winCount, post.winPc0, post.bestScenes, post.cardScenes, post.achScenes, post.achSaved, post.shineHasBgPos],
          [1, 0, ['over'], ['over'], ['over'], true, false],
          'springs_' + mode + ': 1 C-major win tag, 1 reveal-bound best/card/ach each on #sc-over, zero background-position animation');
        t.expect(post.duckMin < 0.6, 'springs_' + mode + ': 6 dB tail dip active (min=' + post.duckMin.toFixed(2) + ')');
        trace.springs[mode] = { atCommit, post };
      }

      // 2. Dry Classic loss: full (~450 ms) & reduced (~350 ms) waits, A-minor {0,4,9} over tag, 6 dB dip, reveal-bound best.
      for (const mode of ['full', 'reduced']) {
        await t.page.evaluate(() => {
          localStorage.clear();
          loadSave();
          SAVE.settings.tipsSeen = true;
          SAVE.settings.sound = true;
          SAVE.settings.sfx = true;
          SAVE.settings.music = true;
          SAVE.settings.ambience = true;
          SAVE.settings.musicVol = 0.5;
          SAVE.settings.ambVol = 0.5;
          SAVE.settings.volume = 0.7;
          SAVE.settings.haptics = true;
          SAVE.best.classic = 100;
          persist();
          applySettings();
        });
        await t.game('act', 'setting', 'motion', mode);
        await t.game('newGame', { mode: 'classic', seed: 8 });
        await t.game('setState', {
          board: checker(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: 480, era: 2, heat: 3, bestHeat: 3, groups: 12, placed: 40, undoLeft: 1,
        });
        await t.game('scene', 'game');
        await waitAudioDelta(t, 0.10);
        await resetResultSpy(t);

        const waitInfo = await t.page.evaluate(() => {
          doPlace(0, 0, 1);
          return { overIn: window.__game.getState().overIn, music: window.__game.act('audioState').music };
        });
        if (mode === 'full') t.expect(waitInfo.overIn >= 350 && waitInfo.overIn <= 500, 'dry_full: ~450 ms wait (' + waitInfo.overIn + ' ms)');
        else t.expect(waitInfo.overIn >= 250 && waitInfo.overIn <= 400, 'dry_reduced: ~350 ms wait (' + waitInfo.overIn + ' ms)');
        t.equal(waitInfo.music, 'over', 'dry_' + mode + ': SCORES.over owns immediately');

        await t.page.waitForSelector('#sc-over.on', { timeout: 5000 });
        await t.page.waitForFunction(() => window.__b08Cues.some(c => c.name === 'best'), null, { timeout: 5000 });
        const lossPost = await t.page.evaluate(() => {
          const toPc = f => ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12;
          const ov = window.__b08Cues.find(c => c.name === 'over');
          const b = window.__b08Cues.find(c => c.name === 'best');
          const pcs = ov ? [...new Set(ov.tones.map(x => toPc(x.f)))].sort((a, b2) => a - b2) : [];
          return {
            overCount: window.__b08Cues.filter(c => c.name === 'over').length,
            bestCount: window.__b08Cues.filter(c => c.name === 'best').length,
            bestScene: b ? b.scene : null,
            pcs,
            duckMin: window.__b08DuckMin,
          };
        });
        t.equal([lossPost.overCount, lossPost.bestCount, lossPost.bestScene, lossPost.pcs],
          [1, 1, 'over', [0, 4, 9]], 'dry_' + mode + ': single A-minor over tag + reveal-bound best');
        trace.dryLoss[mode] = { waitInfo, lossPost };
      }

      // 3. Real 1-, 2-, and 3-star Trail solves in full, reduced, and muted settings.
      for (const [undos, wantStars, motion, muted] of [
        [0, 3, 'full', false],
        [0, 3, 'reduced', false],
        [1, 2, 'reduced', false],
        [3, 1, 'reduced', false],
        [0, 3, 'reduced', true],
      ]) {
        const tag = `${wantStars}s_${motion}_${muted ? 'muted' : 'on'}`;
        await t.game('act', 'setting', 'motion', motion);
        await t.game('act', 'setting', 'sound', !muted);
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        for (let u = 0; u < undos; u++) {
          await t.game('act', 'place', 0, 0, 0);
          await t.game('act', 'undo');
        }
        await resetResultSpy(t);
        const solveWait = await t.page.evaluate(() => {
          doPlace(0, 8, 3);
          return { overIn: window.__game.getState().overIn };
        });
        if (motion === 'full') t.expect(solveWait.overIn >= 900 && solveWait.overIn <= 1120, tag + ': ~1,050 ms wait (' + solveWait.overIn + ' ms)');
        else t.expect(solveWait.overIn >= 250 && solveWait.overIn <= 420, tag + ': ~350 ms reduced wait (' + solveWait.overIn + ' ms)');
        await t.page.waitForSelector('#sc-win.on', { timeout: 6000 });
        if (tag === '3s_reduced_on') await saveShot(t, 'w4-s4-02-trail-win-reduced');
        const starSnap = await t.page.evaluate(() => {
          const evs = window.__b08Cues.filter(c => c.name === 'trailStar');
          return {
            lit: document.querySelectorAll('#win-stars .star.lit').length,
            events: evs.map(e => ({ star: e.star, at: e.at })),
            achCount: window.__b08Cues.filter(c => c.name === 'ach').length,
          };
        });
        t.equal(starSnap.lit, wantStars, tag + ': exact lit stars');
        t.equal(starSnap.achCount, 0, tag + ': zero unseen early ach');
        if (muted) {
          t.equal(starSnap.events.length, 0, tag + ': muted schedules 0 star voices');
        } else {
          t.equal(starSnap.events.length, wantStars, tag + ': schedules exactly ' + wantStars + ' star voices');
          for (let i = 1; i < starSnap.events.length; i++) {
            const gap = starSnap.events[i].at - starSnap.events[i - 1].at;
            t.expect(Math.abs(gap - 0.12) <= QUANTUM, tag + ': 120 ms star spacing (gap=' + (gap * 1000).toFixed(2) + ' ms)');
          }
        }
        trace.trailStars[tag] = { solveWait, starSnap };
      }

      await t.game('act', 'setting', 'sound', true);
      await removeResultSpy(t);
      writeTrace('w4-s4-02-reveals-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-S4-02 (tb-w4s2-undo-after-compare, thermal_audio_finish_exit): hosted Share Score cancels pending result & click audio, rejects forged closes, restores exact focus silently with same runId, retires eligibility on Undo, assigns fresh runId on refinish, and works offline',
    viewports: BOTH,
    async run(t) {
      const p = t.page;
      const baseUrl = p.url();
      const externalReqs = [];
      const reqListener = req => {
        const u = req.url();
        if (!u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('about:') && !u.startsWith('blob:')) externalReqs.push(u);
      };
      p.on('request', reqListener);
      const trace = { viewport: t.viewport };

      try {
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        const f = host.f;
        await f.evaluate(() => {
          setSetting('tipsSeen', true);
          setSetting('sound', true);
          setSetting('sfx', true);
          setSetting('music', true);
          setSetting('motion', 'full');
          SAVE.best.classic = 100;
          SAVE.stats.lines = 24;
          persist();
          audioInit();
          sfx('click');
        });
        await f.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 6000 });
        await host.send('ready');
        await host.settle();

        // Install oscillator & cue spy inside the hosted iframe to prove ZERO unsounded click or reward leaks on return!
        await f.evaluate(() => {
          window.__fCues = [];
          window.__fOscs = [];
          const origPlay = playCue, origOsc = AU.ctx.createOscillator.bind(AU.ctx);
          let cur = null;
          AU.ctx.createOscillator = () => {
            const o = origOsc();
            const rec = { cue: cur, startAt: null, stops: [] };
            const st = o.start.bind(o), sp = o.stop.bind(o);
            o.start = (w) => { rec.startAt = w; return st(w); };
            o.stop = (w) => { rec.stops.push(w); return sp(w); };
            if (cur) window.__fOscs.push(rec);
            return o;
          };
          playCue = (name, o, at) => {
            window.__fCues.push({ name, at: +at.toFixed(4), scene: S.scene });
            const prev = cur; cur = name;
            try { return origPlay(name, o, at); } finally { cur = prev; }
          };
        });

        // Trigger eligible new-best Classic loss with Water card, skip to #sc-over, immediately open Share Score!
        await f.evaluate(() => {
          newGame({ mode: 'classic', seed: 8 });
          window.__game.setState({
            board: Array.from({ length: 81 }, (_, i) => ((Math.floor(i / 9) + i % 9) % 2 === 0 ? 1 + (i % 6) : 0)),
            tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
            score: 480, era: 2, heat: 3, bestHeat: 3, groups: 2, placed: 40, undoLeft: 1,
          });
          window.__fCues.length = 0;
          window.__fOscs.length = 0;
          doPlace(0, 0, 1);
          UI.skipEnd = true;
        });
        await f.waitForSelector('#b-ov-share', { state: 'visible', timeout: 6000 });

        // Click Share Score immediately BEFORE best/card fire!
        await f.locator('#b-ov-share').scrollIntoViewIfNeeded();
        if (t.viewport === 'mobile') await f.tap('#b-ov-share');
        else await f.click('#b-ov-share');
        await host.settle();

        const whileHostedOpen = await f.evaluate(() => {
          const clickOscs = window.__fOscs.filter(o => o.cue === 'click');
          const clickStopped = clickOscs.length === 0 || clickOscs.every(o => o.stops.some(s => s <= (o.startAt ?? 0) + 0.03));
          return {
            scene: S.scene,
            portalOpen: PORTAL.open,
            overInert: $('sc-over').inert,
            endTimers: UI.endTimers.length,
            endCues: AU.endCues.length,
            turnCues: AU.turnCues.length,
            uiCues: AU.uiCues.length,
            countRaf: UI.countRaf,
            scoreTxt: $('ov-count').textContent.trim(),
            clickStopped,
          };
        });
        t.equal([whileHostedOpen.scene, whileHostedOpen.portalOpen, whileHostedOpen.overInert, whileHostedOpen.endTimers,
          whileHostedOpen.endCues, whileHostedOpen.turnCues, whileHostedOpen.uiCues, whileHostedOpen.countRaf, whileHostedOpen.scoreTxt, whileHostedOpen.clickStopped],
          ['over', true, true, 0, 0, 0, 0, 0, '481', true],
          'opening Share Score keeps #sc-over mounted & inert, settles countUp, and cancels all end/turn/click oscillators');

        const msgs1 = await host.msgs();
        const share1 = msgs1[msgs1.length - 1].data;
        t.equal([share1.type, share1.board, share1.value], ['share', 'classic', 481], 'first Share Score sends exact payload');

        // Reject forged closes (wrong origin, sibling source, wrong game, wrong channel).
        await p.evaluate(() => {
          const gf = document.getElementById('game-frame').contentWindow;
          const sf = document.getElementById('sibling-frame').contentWindow;
          gf.dispatchEvent(new MessageEvent('message', { data: { channel: 'hsg-scores-v1', game: 'block-puzzle', type: 'closed' }, origin: 'https://evil.invalid', source: window }));
          gf.dispatchEvent(new MessageEvent('message', { data: { channel: 'hsg-scores-v1', game: 'block-puzzle', type: 'closed' }, origin: location.origin, source: sf }));
          gf.dispatchEvent(new MessageEvent('message', { data: { channel: 'hsg-scores-v1', game: 'other', type: 'closed' }, origin: location.origin, source: window }));
          gf.dispatchEvent(new MessageEvent('message', { data: { channel: 'other', game: 'block-puzzle', type: 'closed' }, origin: location.origin, source: window }));
        });
        await host.settle();
        t.equal(await f.evaluate(() => PORTAL.open && $('sc-over').inert), true, 'forged closed events ignored');

        // Accept valid closed -> restores #b-ov-share focus ONCE, ZERO new cues/countUp!
        await f.evaluate(() => { window.__fCues.length = 0; });
        await host.send('closed');
        await host.settle();
        await f.waitForFunction(() => AU.ctx.state === 'running', null, { timeout: 4000 });
        await f.waitForTimeout(300);
        const afterClose1 = await f.evaluate(() => ({
          portalOpen: PORTAL.open,
          focusId: document.activeElement?.id || '',
          scoreTxt: $('ov-count').textContent.trim(),
          cuesOnReturn: window.__fCues.map(c => c.name),
          games: SAVE.stats.games,
        }));
        t.equal([afterClose1.portalOpen, afterClose1.focusId, afterClose1.scoreTxt, afterClose1.cuesOnReturn],
          [false, 'b-ov-share', '481', []], 'valid closed returns silently to #b-ov-share without replay');

        // Repeat Share Score -> SAME runId!
        if (t.viewport === 'mobile') await f.tap('#b-ov-share');
        else await f.click('#b-ov-share');
        await host.settle();
        const msgs2 = await host.msgs();
        const share2 = msgs2[msgs2.length - 1].data;
        t.equal(share2.runId, share1.runId, 'repeated Share Score reuses exact same runId');
        await host.send('closed');
        await host.settle();

        // Undo from #sc-over -> retires sharing eligibility, restores exact 480 position once!
        if (t.viewport === 'mobile') await f.tap('#b-ovundo');
        else await f.click('#b-ovundo');
        await f.waitForFunction(() => S.scene === 'game' && !S.over, null, { timeout: 4000 });
        const afterUndo = await f.evaluate(() => ({
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          shareSnap: UI.shareSnapshot,
          resultId: UI.resultId,
          shareBtn: !!$('b-ov-share'),
          games: SAVE.stats.games,
        }));
        t.equal([afterUndo.score, afterUndo.placed, afterUndo.undoLeft, afterUndo.shareSnap, afterUndo.resultId, afterUndo.shareBtn],
          [480, 40, 0, null, 0, false], 'Post-Loss Undo retires sharing eligibility and restores exact 480 position once');

        // Play to another finish -> BRAND NEW runId, still 1 local run credit!
        await f.evaluate(() => { doPlace(0, 0, 1); UI.skipEnd = true; });
        await f.waitForSelector('#b-ov-share', { state: 'visible', timeout: 6000 });
        if (t.viewport === 'mobile') await f.tap('#b-ov-share');
        else await f.click('#b-ov-share');
        await host.settle();
        const msgs3 = await host.msgs();
        const share3 = msgs3[msgs3.length - 1].data;
        t.expect(share3.runId && share3.runId !== share1.runId, 'refinish after Undo gets a fresh runId (' + share3.runId + ' vs ' + share1.runId + ')');
        await host.send('closed');
        await host.settle();
        // W6-P-N01: reversible first loss defers games (0); irreversible refinish commits exactly 1 local game credit.
        t.equal([afterClose1.games, afterUndo.games, await f.evaluate(() => SAVE.stats.games)], [0, 0, 1],
          'reversible loss defers games; irreversible refinish commits exactly 1 local game credit');

        t.equal(externalReqs, [], 'zero external network calls');
        trace.hosted = { whileHostedOpen, share1, afterClose1, share2RunId: share2.runId, afterUndo, share3RunId: share3.runId };
      } finally {
        p.off('request', reqListener);
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.goto(baseUrl);
        await p.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
      }

      // Offline / standalone recovery (no parent): Undo works identically with zero hosted UI.
      await t.game('newGame', { mode: 'classic', seed: 8 });
      await t.game('setState', {
        board: checker(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 480, era: 2, heat: 3, bestHeat: 3, groups: 12, placed: 40, undoLeft: 1,
      });
      await t.game('act', 'place', 0, 0, 1);
      await t.page.waitForSelector('#sc-over.on', { timeout: 5000 });
      const offlinePre = await t.page.evaluate(() => ({ hasShare: !!$('b-ov-share'), score: S.score }));
      t.equal(offlinePre, { hasShare: false, score: 481 }, 'standalone loss hides hosted Share Score');
      await t.page.click('#b-ovundo');
      await t.page.waitForFunction(() => S.scene === 'game' && !S.over && S.score === 480, null, { timeout: 4000 });
      trace.offline = { offlinePre, restored: (await t.state()).score };
      writeTrace('w4-s4-02-hosted-' + t.viewport, trace);
    },
  },
];
