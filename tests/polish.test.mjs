// M4: clear effects, reduced motion, audio, patterns, settings, help, dark scheme, touch targets (AC23–AC29)
import fs from 'node:fs';
import path from 'node:path';
const EMPTY = () => new Array(81).fill(0);

async function clearSetup(t) {
  await t.seed(6);
  await t.game('newGame', { mode: 'classic' });
  const b = EMPTY();
  for (let c = 0; c < 8; c++) { b[3 * 9 + c] = 1 + (c % 6); b[4 * 9 + c] = 1 + ((c + 2) % 6); }
  for (let r = 0; r < 9; r++) if (r !== 3 && r !== 4) b[r * 9 + 8] = 3;
  b[0] = 2;
  await t.game('setState', { board: b, tray: [{ id: 'i2v' }, { id: 'o1' }, { id: 'o4' }], score: 1100, heat: 6, era: 2 });
  await t.game('act', 'hideToast');
}

export const tests = [
  {
    name: 'clear effects',
    async run(t) {
      await clearSetup(t);
      const r = await t.game('act', 'place', 0, 3, 8);
      t.expect(r.G >= 3, 'two rows and a column clear at once (G=' + r.G + ')');
      const types = await t.game('act', 'fxTypes');
      for (const k of ['flash', 'ripple', 'steam', 'popup', 'shake']) t.expect(types.includes(k), 'effect ' + k);
      await t.game('act', 'freezeFx', 280);
      await t.shot('60-clear-fx');
      const snap60 = await t.game('act', 'captureState');
      t.log(`60-clear-fx: turn=${snap60.turn} event=${snap60.event} t0=${snap60.eventT0} elapsed=${snap60.elapsedMs}ms phase=${snap60.phase} req=${snap60.requestedBackdrop} painted=${snap60.paintedBackdrop} state=${snap60.backdropState}`);
      t.equal([snap60.paintedEra, snap60.inFlight], [snap60.requestedEra, false], '60-clear-fx settled onto requested era before capture');
      await t.game('act', 'unfreezeFx');
      await t.waitForStable();
      t.equal((await t.game('act', 'fxTypes')).length, 0, 'effects finish');
    },
  },
  {
    name: 'reduced motion clear',
    reducedMotion: true,
    async run(t) {
      await clearSetup(t);
      await t.game('act', 'place', 0, 3, 8);
      const types = await t.game('act', 'fxTypes');
      t.expect(types.includes('flash') && types.includes('popup'), 'flash and popup remain');
      t.expect(!types.includes('steam') && !types.includes('ripple') && !types.includes('shake'), 'no particles, ripples or shake: ' + types.join(','));
      await t.game('act', 'freezeFx', 60);
      await t.shot('61-clear-reduced');
      const snap61 = await t.game('act', 'captureState');
      t.log(`61-clear-reduced: turn=${snap61.turn} event=${snap61.event} t0=${snap61.eventT0} elapsed=${snap61.elapsedMs}ms phase=${snap61.phase} req=${snap61.requestedBackdrop} painted=${snap61.paintedBackdrop} state=${snap61.backdropState}`);
      t.equal([snap61.paintedEra, snap61.inFlight], [snap61.requestedEra, false], '61-clear-reduced settled onto Midcentury (never stale Ancient under Midcentury caption)');
      await t.game('act', 'unfreezeFx');
    },
  },
  {
    name: 'audio',
    viewports: ['desktop'],
    async run(t) {
      await t.page.mouse.click(10, 10);
      let a = await t.game('act', 'audio', 'clear');
      t.expect(a.ctx, 'AudioContext created');
      const scale = await t.page.evaluate(() => MASTER_SCALE);   // the master gain is Volume x MASTER_SCALE (wave 3 CL-01 raised it from 0.6)
      t.expect(Math.abs(a.gain - 0.7 * scale) < 0.01, 'default volume applied: ' + a.gain);
      for (const n of ['place', 'invalid', 'deal', 'undo', 'vent', 'era', 'over', 'win', 'bonus', 'pick']) await t.game('act', 'audio', n);
      await t.game('act', 'setting', 'sound', false);
      a = await t.game('act', 'audio', 'place');
      t.equal(a.gain, 0, 'muted');
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'volume', 0.5);
      a = await t.game('act', 'audio', 'place');
      t.expect(Math.abs(a.gain - 0.5 * scale) < 0.01, 'volume 50%');
      await t.game('newGame', { mode: 'classic' });
      await t.page.focus('#cv');
      await t.page.keyboard.press('m');
      t.equal((await t.game('act', 'save')).settings.sound, false, 'M mutes');
      t.equal(await t.page.getAttribute('#b-sound', 'aria-pressed'), 'false', 'sound button reflects mute');
    },
  },
  {
    name: 'patterns',
    async run(t) {
      await t.seed(1);
      await t.game('newGame', { mode: 'classic' });
      const b = EMPTY();
      for (let k = 0; k < 6; k++) { b[1 * 9 + k + 1] = k + 1; b[2 * 9 + k + 1] = k + 1; }
      b[5 * 9 + 2] = 7; b[5 * 9 + 4] = 8;
      await t.game('setState', { board: b, tray: [{ id: 'x5' }, { id: 'u5a' }, { id: 'v5b' }], era: 3, score: 2100 });
      await t.game('act', 'hideToast');
      await t.shot('62-patterns');
      const h1 = await t.game('act', 'canvasHash');
      await t.game('act', 'setting', 'patterns', 'high');
      await t.waitFrames(2);
      const hHigh = await t.game('act', 'canvasHash');
      t.expect(h1 !== hHigh, 'high-contrast marks differ from default glaze relief');
      await t.game('act', 'setting', 'patterns', false);
      await t.shot('63-patterns-off');
      const h2 = await t.game('act', 'canvasHash');
      t.expect(h1 !== h2 && hHigh !== h2, 'patterns toggle changes the tiles across all 3 states');
      await t.game('act', 'setting', 'patterns', true);
    },
  },
  {
    name: 'settings persist',
    async run(t) {
      await t.game('scene', 'settings');
      await t.page.selectOption('#s-patterns', 'off');
      await t.page.selectOption('#s-motion', 'reduced');
      await t.page.selectOption('#s-undo', '3');
      await t.page.click('#s-big');
      await t.page.selectOption('#s-theme', 'dark');
      await t.checkLayout();
      await t.shot('64-settings');
      const fs = await t.page.evaluate(() => getComputedStyle(document.body).fontSize);
      t.equal(fs, '20px', 'large text applied');
      await t.page.reload();
      await t.page.waitForFunction(() => !!window.__game);
      const s = (await t.game('act', 'save')).settings;
      t.equal([s.patterns, s.motion, s.undo, s.bigText, s.theme], ['off', 'reduced', 3, true, 'dark'], 'settings survive reload');
      const bg = await t.page.evaluate(() => getComputedStyle(document.querySelector('#sc-title .panel')).backgroundColor);
      t.equal(bg, 'rgb(24, 35, 38)', 'dark theme applied from setting');
      const g = await t.game('newGame', { mode: 'classic' });
      t.equal(g.undoLeft, 3, 'undo setting used by new games');
    },
  },
  {
    name: 'help',
    async run(t) {
      await t.game('scene', 'help');
      const txt = await t.page.textContent('#sc-help');
      for (const k of ['row', 'column', '3×3', 'Pieces never rotate', 'heat', 'Daily Soak', 'Springs', 'Spring Trail', 'Keyboard', 'Undo']) t.expect(txt.includes(k), 'help mentions ' + k);
      await t.checkLayout();
      await t.shot('65-help');
      await t.page.keyboard.press('Escape');
      t.equal((await t.state()).scene, 'title', 'Escape backs out of help');
    },
  },
  {
    name: 'dark scheme',
    colorScheme: 'dark',
    async run(t) {
      const bg = await t.page.evaluate(() => getComputedStyle(document.querySelector('#sc-title .panel')).backgroundColor);
      t.equal(bg, 'rgb(24, 35, 38)', 'dark panel');
      await t.checkLayout();
      await t.shot('66-dark-title');
      await t.seed(12);
      await t.game('newGame', { mode: 'springs' });
      await t.game('act', 'hideToast');
      await t.shot('67-dark-game');
      await t.game('scene', 'pause');
      await t.shot('68-dark-pause');
    },
  },
  {
    name: 'touch targets',
    viewports: ['mobile'],
    async run(t) {
      const check = async where => {
        const small = await t.page.$$eval('button, select, input', els => els.filter(e => e.offsetParent && getComputedStyle(e).visibility !== 'hidden')
          .map(e => { const r = e.getBoundingClientRect(); return { id: e.id || e.textContent.trim().slice(0, 20), w: r.width, h: r.height, type: e.type }; })
          .filter(b => (b.type === 'checkbox' ? b.w < 24 : (b.w < 44 || b.h < 44))));
        t.equal(small, [], 'controls ≥ 44 px on ' + where);
      };
      await check('title');
      await t.game('newGame', { mode: 'classic' });
      await check('game');
      for (const sc of ['pause', 'settings', 'trail', 'records', 'help']) { await t.game('scene', sc); await check(sc); }
    },
  },
  {
    name: 'W6-S1-03 winter Title ambience (7 scenes intact), activeHarmony() live transposition, ceramic-brass Settings clicks & doUndo() audio sync',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'audio', 'click');
      await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 }).catch(() => {});

      // 1. Title uses bath-ancient with season:'winter' (no winter birds, heat=0, inten=0) while preserving 7 ambience scenes for S5-02.
      await t.game('scene', 'title');
      const titleSt = await t.game('act', 'audioState');
      const list = await t.game('audioList');
      t.equal(list.ambience.length, 7, 'ambience keeps exactly 7 scenes (CD-WF4-04 / S5-02)');
      t.equal(titleSt.amb, 'bath-ancient', 'Title uses bath-ancient');
      t.equal(titleSt.season, 'winter', 'Title applies season:winter modifier');
      t.equal([titleSt.heat, titleSt.inten], [0, 0], 'Title enforces calm heat=0 and inten=0 (CD-WF6-04)');

      // Verify winter modifier actually suppresses summer bird spots in bath-ancient.
      const birdCheck = await t.page.evaluate(() => {
        const sc = SCENES['bath-ancient'];
        const birdSpot = sc.spots.find(sp => sp.make === 'bird');
        return { hasBird: !!birdSpot, noWinter: !!(birdSpot && birdSpot.noWinter) };
      });
      t.equal(birdCheck, { hasBird: true, noWinter: true }, 'bath-ancient bird spot is gated by noWinter');

      // 2. activeHarmony() transposes live clear chimes to active score key (roaring Bb -> 466.2 Hz) when music is playing,
      //    and returns null offline (AU.kit === null) or when music is muted (preserving S5-04 A=440 / S5-14 E=330).
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { era: 3, score: 900, heat: 0 });
      await t.game('scene', 'game');
      const harm = await t.page.evaluate(() => {
        const liveRoaring = activeHarmony();
        const mutedBefore = SAVE.settings.music;
        SAVE.settings.music = false;
        const mutedH = activeHarmony();
        SAVE.settings.music = mutedBefore;
        const keepKit = AU.kit;
        AU.kit = null;
        const offlineH = activeHarmony();
        AU.kit = keepKit;
        return {
          livePc: liveRoaring ? liveRoaring.pc : null,
          liveClearRoot: liveRoaring ? +liveRoaring.tonicNear(69).toFixed(1) : null,
          mutedH,
          offlineH,
        };
      });
      t.equal(harm.livePc, 10, 'Roaring (key 58 = Bb) resolves to Bb major-pentatonic pitch class 10');
      t.expect(Math.abs(harm.liveClearRoot - 466.2) < 0.5, 'Roaring live clear root transposes to Bb4 (~466.2 Hz): ' + harm.liveClearRoot);
      t.equal(harm.mutedH, null, 'activeHarmony() returns null when music is muted');
      t.equal(harm.offlineH, null, 'activeHarmony() returns null offline (AU.kit === null)');

      // 3. Glazed-ceramic/antique-brass click wired across Settings & Confirm controls (no bare 660 Hz triangle).
      const clickTone = await t.page.evaluate(() => {
        const out = [], keep = { ...AU }, realTone = tone, oc = new OfflineAudioContext(2, 4410, 22050);
        tone = (f, tt, dur, type = 'sine', vol = 0.25) => { out.push({ f, dur, type, vol }); return realTone(f, tt, dur, type, vol); };
        Object.assign(AU, { ctx: oc, master: oc.createGain(), noise: makeNoiseBuffer(oc), kit: null });
        try { JIT = { f: 1, g: 1, o: 0, pan: 0 }; playCue('click', { dir: 1 }, 0.01); } finally { tone = realTone; Object.assign(AU, keep); }
        return out;
      });
      t.expect(clickTone.length >= 2 && clickTone[0].type === 'sine' && clickTone[0].f !== 660, 'click uses ceramic+brass sine overtones instead of bare 660 Hz triangle');

      await t.game('scene', 'settings');
      await t.game('act', 'clearCues');
      await t.page.selectOption('#s-theme', 'dark');
      await t.page.selectOption('#s-patterns', 'high');
      await t.page.selectOption('#s-theme', 'system');
      await t.page.selectOption('#s-patterns', 'relief');
      await t.page.click('#s-big');
      await t.page.click('#s-big');
      const settingsClicks = (await t.game('act', 'cues')).filter(c => c === 'click').length;
      t.expect(settingsClicks >= 6, 'Settings selects and toggles emit ceramic/brass click feedback (' + settingsClicks + ')');

      // 4. doUndo() across era & heat boundary immediately syncs era music, ambience, and heat level.
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'setting', 'tipsSeen', true);
      const b = EMPTY(); for (let c = 0; c < 8; c++) b[c] = 1; b[80] = 1; // keep 1 tile so Clear Spring +300 doesn't leap past Frontier to Gilded Spa
      await t.game('setState', { board: b, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 145, era: 0, heat: 0, undoLeft: 1 });
      await t.game('scene', 'game');
      await t.game('act', 'place', 0, 0, 8); // clears row 0 -> jumps score >= 150 (era 1 Frontier) & raises heat >= 1
      const afterPlace = await t.game('act', 'audioState');
      t.equal([afterPlace.music, afterPlace.amb], ['frontier', 'bath-frontier'], 'crossing into Frontier switches music & ambience');
      t.expect(afterPlace.heat > 0, 'clear raised ambience heat (' + afterPlace.heat + ')');
      await t.game('act', 'undo');
      const afterUndo = await t.game('act', 'audioState');
      t.equal([afterUndo.music, afterUndo.amb], ['ancient', 'bath-ancient'], 'doUndo() reverts music & ambience back to Ancient Valley');
      t.equal(afterUndo.heat, 0, 'doUndo() reverts ambience heat back to 0');
    },
  },
  {
    name: 'W3-P-N01 mid-crossing reduction (Pause Settings, OS media, merged & cross-tab), mid-return, rotate & no Full replay',
    url: 'index.html?gl=force',
    async run(t) {
      const crossingBoard = () => {
        const b = EMPTY();
        for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
        for (let r = 1; r < 9; r++) b[r * 9] = 1 + ((r + 2) % 6);
        return b;
      };
      const loadCrossing = async (motion, soundOn = true) => {
        await t.seed(321);
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'effects', 'full');
        await t.game('act', 'setting', 'sound', soundOn);
        await t.game('act', 'setting', 'sfx', true);
        await t.game('act', 'setting', 'motion', motion);
        await t.game('newGame', { mode: 'classic' });
        await t.game('setState', {
          board: crossingBoard(),
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 480,
          heat: 3,
          bestHeat: 3,
          groups: 12,
          placed: 40,
          undoLeft: 1,
          era: 2,
        });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);
      };
      const inspectReducedFrame = async (ageMs = 40) => t.page.evaluate(age => {
        const fl = FX.find(f => f.type === 'flash');
        const base = fl ? fl.t0 : performance.now();
        const sampleT = base + age;
        let dropEllipses = 0;
        const origEllipse = ctx.ellipse.bind(ctx);
        ctx.ellipse = (...a) => { dropEllipses++; return origEllipse(...a); };
        UI.fxFrozen = sampleT;
        let sh = [0, 0];
        try {
          sh = shakeOffset(sampleT);
          draw(sampleT);
        } finally {
          ctx.ellipse = origEllipse;
          UI.fxFrozen = null;
        }
        const badTypes = ['shake', 'beam', 'ripple', 'shard', 'drop', 'steam', 'deal', 'return', 'undo-lift', 'nudge'];
        const badFx = FX.filter(f => badTypes.includes(f.type)).map(f => f.type);
        const gainFx = FX.find(f => f.type === 'popup' && f.gain);
        return {
          shake: sh,
          dropEllipses,
          badFx,
          waterOn: WATER.on,
          waterRipples: WATER.ripples.length,
          waterShift: WATER.shift,
          flash: fl ? { staticOnly: !!fl.staticOnly, antic: fl.antic || 0, hasDelayOf: !!fl.delayOf, groups: (fl.groups || []).length, cells: (fl.cells || []).length } : null,
          gain: gainFx ? { text: gainFx.text, parts: gainFx.gain, x: gainFx.x, y: gainFx.y, staticOnly: !!gainFx.staticOnly, rise: gainFx.rise } : null,
          score: S.score,
          dispScore: UI.dispScore,
          hudScore: document.getElementById('h-score').textContent.trim(),
          heat: S.heat,
          dispHeat: UI.dispHeat,
          groups: S.groups,
          heatAnim: UI.heatAnim,
          scoreAnim: UI.scoreAnim,
          heatPulseAt: UI.heatPulseAt,
          sound: SAVE.settings.sound,
          reduced: reducedMotion(),
          board: { x: LAY.board.x, y: LAY.board.y, size: LAY.board.size },
        };
      }, ageMs);

      const trace = { viewport: t.viewport, passes: {} };
      await t.page.mouse.click(10, 10);
      await t.game('act', 'audio', 'click');

      // 1. Cold-reduced control
      await loadCrossing('reduced', true);
      await t.game('act', 'place', 0, 0, 0);
      const ctrl = await inspectReducedFrame(40);
      trace.passes.coldReducedControl = ctrl;
      t.equal(ctrl.shake, [0, 0], 'control: zero shake');
      t.equal(ctrl.badFx, [], 'control: zero moving FX');
      t.equal(ctrl.dropEllipses, 0, 'control: zero drop ellipses');
      t.equal([ctrl.score, ctrl.heat, ctrl.groups], [1318, 5, 14], 'control: crossing reaches 1,318 / heat 5 / 14 groups');
      t.expect(ctrl.flash && ctrl.flash.staticOnly && ctrl.flash.groups === 2 && ctrl.flash.cells === 17, 'control: static 2-arm 17-cell flash');
      t.expect(ctrl.gain && ctrl.gain.text === '+838', 'control: +838 gain visible');
      await t.game('act', 'freezeFx', 40);
      await t.shot('b08-control-reduced');
      await t.game('act', 'unfreezeFx');

      // 2. Full -> Pause within 100ms -> Settings -> Reduced -> Resume (both sound ON and muted)
      for (const soundOn of [true, false]) {
        await loadCrossing('full', soundOn);
        await t.game('act', 'clearCues');
        const beforeFull = await t.page.evaluate(() => {
          const r = doPlace(0, 0, 0);
          const fl = FX.find(f => f.type === 'flash');
          const t0 = fl ? fl.t0 : performance.now();
          const fullTypes = FX.map(f => f.type);
          const fullRipples = WATER.ripples.length;
          const hadPulse = UI.heatPulseAt > 0;
          pauseGame();
          UI.pausedAt = t0 + 30;
          showScene('settings');
          return { ok: r.ok, G: r.G, points: r.points, fullTypes, fullRipples, hadPulse };
        });
        t.expect(beforeFull.ok && beforeFull.G === 2 && beforeFull.points === 838, 'full crossing placed');
        t.expect(beforeFull.fullTypes.includes('shake') && beforeFull.fullTypes.includes('beam') && beforeFull.fullTypes.includes('drop'), 'full spawned moving FX');
        t.expect(beforeFull.hadPulse, 'full crossing raised heat pulse across 90F');
        await t.page.selectOption('#s-motion', 'reduced');
        // Advance paused interval then resume (prosecutor repro: +30ms paused, check first frame and +150ms active age)
        await t.page.evaluate(() => {
          UI.pausedAt -= 10000;
          resumeGame();
        });
        const firstReduced = await inspectReducedFrame(35);
        const at150 = await inspectReducedFrame(150);
        trace.passes[soundOn ? 'pauseSettingsAudible' : 'pauseSettingsMuted'] = { beforeFull, firstReduced, at150 };
        for (const [lbl, snap] of [['first', firstReduced], ['150ms', at150]]) {
          t.equal(snap.shake, [0, 0], `${lbl} (sound=${soundOn}): zero shake`);
          t.equal(snap.dropEllipses, 0, `${lbl} (sound=${soundOn}): 0 droplet ellipses`);
          t.equal(snap.badFx, [], `${lbl} (sound=${soundOn}): zero moving FX (${snap.badFx.join(',')})`);
          t.equal([snap.waterOn, snap.waterRipples, snap.waterShift], [false, 0, ''], `${lbl} (sound=${soundOn}): water stopped & ripples cleared`);
          t.expect(snap.flash && snap.flash.staticOnly && snap.flash.antic === 0 && !snap.flash.hasDelayOf && snap.flash.groups === 2, `${lbl}: still 2-arm flash survives`);
          t.expect(snap.gain && snap.gain.text === '+838' && snap.gain.staticOnly, `${lbl}: static +838 gain survives`);
          t.equal([snap.score, snap.dispScore, snap.hudScore, snap.heat, snap.dispHeat, snap.groups], [1318, 1318, '1,318', 5, 5, 14], `${lbl}: counters settled`);
          t.equal([snap.heatAnim, snap.scoreAnim, snap.heatPulseAt], [null, null, 0], `${lbl}: gauge anims and heatPulseAt retired`);
          t.equal(snap.sound, soundOn, `${lbl}: sound policy preserved`);
        }
        if (soundOn) {
          await t.game('act', 'freezeFx', 40);
          await t.shot('b08-live-reduced');
          await t.game('act', 'unfreezeFx');
        }
        // Promptly restore Full -> zero discarded motion or audio replays; next piece responds immediately
        const afterRestore = await t.page.evaluate(() => {
          CUE_LOG.length = 0; HEARD_LOG.length = 0;
          setSetting('motion', 'full');
          const fl = FX.find(f => f.type === 'flash');
          const sampleT = (fl ? fl.t0 : performance.now()) + 60;
          const sh = shakeOffset(sampleT);
          draw(sampleT);
          const badTypes = ['shake', 'beam', 'ripple', 'shard', 'drop', 'steam'];
          const badFx = FX.filter(f => badTypes.includes(f.type)).map(f => f.type);
          const cuesAfterRestore = CUE_LOG.slice();
          const heardAfterRestore = HEARD_LOG.slice();
          selectSlot(1);
          const selOk = UI.sel === 1 && !!(UI.ghost && UI.ghost.valid);
          return {
            sh,
            badFx,
            waterRipples: WATER.ripples.length,
            heatPulseAt: UI.heatPulseAt,
            flashStillStatic: !fl || !!fl.staticOnly,
            cuesAfterRestore,
            heardAfterRestore,
            selOk,
            score: S.score,
            groups: S.groups,
          };
        });
        trace.passes[soundOn ? 'restoreFullAudible' : 'restoreFullMuted'] = afterRestore;
        t.equal(afterRestore.sh, [0, 0], 'restore Full: zero shake replay');
        t.equal(afterRestore.badFx, [], 'restore Full: zero moving FX replay');
        t.equal(afterRestore.waterRipples, 0, 'restore Full: zero stale water wakes');
        t.equal(afterRestore.heatPulseAt, 0, 'restore Full: zero stale heat pulse');
        t.equal(afterRestore.flashStillStatic, true, 'restore Full: surviving flash stays staticOnly');
        t.equal(afterRestore.cuesAfterRestore, [], 'restore Full: zero duplicate cues');
        t.equal(afterRestore.selOk, true, 'restore Full: next piece (domino) responds immediately');
      }

      // 3. Live OS prefers-reduced-motion during 42ms rise (+20ms) and mid-wave (+150ms)
      for (const switchAge of [20, 150]) {
        await t.page.emulateMedia({ reducedMotion: 'no-preference' });
        await loadCrossing('system', true);
        await t.page.evaluate(age => {
          doPlace(0, 0, 0);
          const fl = FX.find(f => f.type === 'flash');
          if (fl) {
            const shift = age;
            for (const f of FX) f.t0 -= shift;
          }
        }, switchAge);
        await t.page.emulateMedia({ reducedMotion: 'reduce' });
        await t.waitFrames(1);
        const osSnap = await inspectReducedFrame(switchAge + 10);
        await t.page.emulateMedia({ reducedMotion: 'no-preference' });
        const osRestored = await t.page.evaluate(() => ({
          badFx: FX.filter(f => ['shake', 'beam', 'ripple', 'shard', 'drop', 'steam'].includes(f.type)).map(f => f.type),
          waterRipples: WATER.ripples.length,
          heatPulseAt: UI.heatPulseAt,
          score: S.score,
        }));
        trace.passes['osReduceAt' + switchAge] = { osSnap, osRestored };
        t.equal(osSnap.shake, [0, 0], `OS reduce at +${switchAge}ms: zero shake`);
        t.equal(osSnap.badFx, [], `OS reduce at +${switchAge}ms: zero moving FX`);
        t.equal(osSnap.waterRipples, 0, `OS reduce at +${switchAge}ms: zero water ripples`);
        t.expect(osSnap.flash && osSnap.flash.staticOnly && osSnap.flash.groups === 2, `OS reduce at +${switchAge}ms: 2-arm static flash survives`);
        t.expect(osSnap.gain && osSnap.gain.text === '+838', `OS reduce at +${switchAge}ms: +838 gain survives`);
        t.equal(osRestored.badFx, [], `OS restore from +${switchAge}ms: no replay`);
        t.equal(osRestored.waterRipples, 0, `OS restore from +${switchAge}ms: no ripples`);
      }

      // 4. Merged-settings path (persist()) AND live cross-tab storage event (desktop)
      await loadCrossing('full', true);
      const mergedSnap = await t.page.evaluate(() => {
        doPlace(0, 0, 0);
        const raw = JSON.parse(localStorage.getItem(STORE_KEY));
        raw.settings.motion = 'reduced';
        localStorage.setItem(STORE_KEY, JSON.stringify(raw));
        persist();
        return {
          reduced: reducedMotion(),
          badFx: FX.filter(f => ['shake', 'beam', 'ripple', 'shard', 'drop', 'steam'].includes(f.type)).map(f => f.type),
          waterOn: WATER.on,
          waterRipples: WATER.ripples.length,
          heatPulseAt: UI.heatPulseAt,
          hudScore: document.getElementById('h-score').textContent.trim(),
        };
      });
      trace.passes.mergedPersist = mergedSnap;
      t.equal(mergedSnap.reduced, true, 'merged persist adopts reduced motion');
      t.equal(mergedSnap.badFx, [], 'merged persist retires moving FX');
      t.equal([mergedSnap.waterOn, mergedSnap.waterRipples, mergedSnap.heatPulseAt], [false, 0, 0], 'merged persist retires water & heat pulse');
      t.equal(mergedSnap.hudScore, '1,318', 'merged persist settles HUD score');

      if (t.viewport === 'desktop') {
        await loadCrossing('full', true);
        const tabB = await t.page.context().newPage();
        try {
          await tabB.goto(t.page.url());
          await tabB.waitForFunction(() => !!window.__game);
          await t.page.evaluate(() => { doPlace(0, 0, 0); });
          await tabB.evaluate(() => { setSetting('motion', 'reduced'); });
          await t.page.waitForFunction(() => reducedMotion() === true, null, { timeout: 3000 });
          const xtabSnap = await inspectReducedFrame(45);
          await tabB.evaluate(() => { setSetting('motion', 'full'); });
          await t.page.waitForFunction(() => reducedMotion() === false, null, { timeout: 3000 });
          const xtabRestore = await t.page.evaluate(() => ({
            badFx: FX.filter(f => ['shake', 'beam', 'ripple', 'shard', 'drop', 'steam'].includes(f.type)).map(f => f.type),
            waterRipples: WATER.ripples.length,
            heatPulseAt: UI.heatPulseAt,
          }));
          trace.passes.crossTab = { xtabSnap, xtabRestore };
          t.equal(xtabSnap.shake, [0, 0], 'cross-tab storage reduce: zero shake');
          t.equal(xtabSnap.badFx, [], 'cross-tab storage reduce: zero moving FX');
          t.equal(xtabSnap.waterRipples, 0, 'cross-tab storage reduce: zero water ripples');
          t.equal(xtabRestore.badFx, [], 'cross-tab restore Full: no FX replay');
          t.equal(xtabRestore.waterRipples, 0, 'cross-tab restore Full: no ripple replay');
        } finally {
          await tabB.close();
        }
      }

      // 5. Material release (tufa + vent) + Viewport rotation mid-turn + Undo reversal
      await loadCrossing('full', true);
      const matBoard = EMPTY();
      for (let c = 0; c < 8; c++) matBoard[c] = c === 2 ? 7 : c === 5 ? 8 : 1;
      matBoard[80] = 2;
      await t.game('setState', { board: matBoard, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 200, heat: 3, groups: 4, placed: 10, undoLeft: 1 });
      await t.page.evaluate(() => {
        doPlace(0, 0, 8);
        setSetting('motion', 'reduced');
        const fl = FX.find(f => f.type === 'flash');
        UI.fxFrozen = (fl ? fl.t0 : performance.now()) + 20;
      });
      const origVp = t.page.viewportSize();
      const rotVp = t.viewport === 'mobile' ? { width: 844, height: 390 } : { width: 800, height: 900 };
      await t.page.setViewportSize(rotVp);
      await t.waitFrames(2);
      const matRot = await inspectReducedFrame(45);
      await t.page.setViewportSize(origVp);
      await t.waitFrames(2);
      const matUndo = await t.page.evaluate(() => {
        setSetting('motion', 'full');
        const u = doUndo();
        return { ok: u.ok, score: S.score, sound: SAVE.settings.sound, badFx: FX.filter(f => f.type === 'shake').length };
      });
      trace.passes.materialRotateUndo = { matRot, matUndo };
      t.equal(matRot.badFx, [], 'material release reduced: zero moving FX');
      t.expect(matRot.flash && matRot.flash.staticOnly, 'material release reduced: static flash survives rotation');
      t.expect(matRot.gain && matRot.gain.x >= matRot.board.x && matRot.gain.x <= matRot.board.x + matRot.board.size && matRot.gain.y >= matRot.board.y && matRot.gain.y <= matRot.board.y + matRot.board.size, 'material release reduced: gain stays in board bounds after rotation');
      t.equal([matUndo.ok, matUndo.score, matUndo.sound], [true, 200, true], 'material release: Undo and sound policy survive');

      // 6. Mid-return drag-cancel transition (ceramic-reduce-live) & Lite fallback path (tb-w4s2-motion-during-crossing)
      await loadCrossing('full', true);
      const midReturn = await t.page.evaluate(() => {
        const b0 = LAY.board;
        UI.drag = { slot: 1, x: b0.gx + b0.cell * 3, y: b0.gy + b0.cell * 3, sx: 0, sy: 0, moved: true, touch: false, id: 1, t1: performance.now() - 100 };
        cancelDrag({ animate: true });
        const hadReturn = FX.some(f => f.type === 'return');
        setSetting('motion', 'reduced');
        const afterReduce = FX.some(f => f.type === 'return');
        setSetting('motion', 'full');
        const afterFull = FX.some(f => f.type === 'return');
        return { hadReturn, afterReduce, afterFull };
      });
      trace.passes.midReturn = midReturn;
      t.equal(midReturn, { hadReturn: true, afterReduce: false, afterFull: false }, 'mid-return flight retired on reduce and never resumes on Full');

      await loadCrossing('full', true);
      await t.game('act', 'setting', 'effects', 'lite');
      await t.page.evaluate(() => { doPlace(0, 0, 0); setSetting('motion', 'reduced'); });
      const liteSnap = await inspectReducedFrame(45);
      trace.passes.liteFallback = liteSnap;
      t.equal(liteSnap.shake, [0, 0], 'Lite fallback reduced: zero shake');
      t.equal(liteSnap.badFx, [], 'Lite fallback reduced: zero moving FX');
      t.expect(liteSnap.flash && liteSnap.flash.staticOnly, 'Lite fallback reduced: static confirmation retained');

      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'sound', true);
      fs.mkdirSync(t.shotDir, { recursive: true });
      fs.writeFileSync(path.join(t.shotDir, 'b08-crossing.json'), JSON.stringify(trace, null, 2));
    },
  },
  {
    name: 'W3-P-N01 live countUp/reveal interruption, explicit Full override, Cards return, Hint expiry/suspend & Trail reduced stars',
    async run(t) {
      const trace = { viewport: t.viewport, checks: {} };
      await t.page.mouse.click(10, 10);
      await t.game('act', 'audio', 'click');
      await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 }).catch(() => {});

      // 1. ui4_motion_count_interruption: 4,800-pt New Best under Follow system -> OS reduce at ~90ms -> restore no-preference -> explicit Full control
      const cssShine = await t.page.evaluate(() => {
        const css = [...document.querySelectorAll('style')].map(s => s.textContent).join('\n');
        const m = css.match(/@keyframes\s+shine\s*\{[^}]*\}/);
        return { rule: m ? m[0] : '', usesBgPos: !!(m && /background-position/i.test(m[0])) };
      });
      t.equal(cssShine.usesBgPos, false, 'shine keyframe uses GPU transform/opacity, never background-position (CD-WF5-05 / W5-S1-18)');

      await t.page.emulateMedia({ reducedMotion: 'no-preference' });
      await t.game('act', 'setting', 'motion', 'system');
      await t.game('newGame', { mode: 'classic', seed: 10 });
      await t.page.evaluate(() => {
        UI.newBest = true; UI.prevBest = 1000; UI.newEras = ['Gilded Spa']; UI.newCards = ['Water’s age: 250 years'];
        S.score = 4800; S.era = eraFor(4800); S.placed = 60; S.groups = 25; S.over = true; S.won = false;
        UI.resultId = nextRevision(); UI.overShownId = null;
        showScene('over');
      });
      await t.page.waitForTimeout(90);
      const beforeReduce = await t.page.evaluate(() => ({
        text: document.getElementById('ov-count').textContent.trim(),
        raf: UI.countRaf,
      }));
      await t.page.emulateMedia({ reducedMotion: 'reduce' });
      await t.waitFrames(1);
      const firstRedOver = await t.page.evaluate(() => {
        const sc = document.getElementById('sc-over');
        const running = sc.getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => a.animationName || 'anon');
        return {
          text: document.getElementById('ov-count').textContent.trim(),
          raf: UI.countRaf,
          until: UI.countUntil,
          hit: document.getElementById('ov-new').classList.contains('hit'),
          settled: document.getElementById('ov-new').classList.contains('settled'),
          afterAnim: getComputedStyle(document.getElementById('ov-new'), '::after').animationName,
          running,
        };
      });
      t.equal(firstRedOver.text, '4,800', 'first reduced paint commits exact final 4,800');
      t.equal([firstRedOver.raf, firstRedOver.until], [0, 0], 'countUp callback cancelled on reduce');
      t.equal([firstRedOver.hit, firstRedOver.settled, firstRedOver.afterAnim], [true, true, 'none'], 'New best badge stable without shine');
      t.equal(firstRedOver.running, [], 'zero running CSS animations on #sc-over after reduce');
      await t.shot('b08-over-reduced-settled');

      // Hide/return & restore OS no-preference -> zero replay of count, shine, row, panel, or audio
      await t.page.evaluate(() => {
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        document.dispatchEvent(new Event('visibilitychange'));
      });
      await t.page.emulateMedia({ reducedMotion: 'no-preference' });
      await t.waitFrames(2);
      const afterRestoreOver = await t.page.evaluate(() => {
        const sc = document.getElementById('sc-over');
        const running = sc.getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => a.animationName || 'anon');
        return {
          text: document.getElementById('ov-count').textContent.trim(),
          raf: UI.countRaf,
          running,
        };
      });
      t.equal(afterRestoreOver.text, '4,800', 'restoring Full keeps final 4,800');
      t.equal(afterRestoreOver.raf, 0, 'restoring Full does not restart countUp');
      t.equal(afterRestoreOver.running, [], 'restoring Full does not replay shine/rowIn/panelIn/scrimIn');

      // w5s1_reduce_live: navigate from #sc-over -> #sc-cards via stat-link -> back() to #sc-over
      const backReturn = await t.page.evaluate(() => {
        let countCalls = 0;
        const orig = countUp;
        countUp = (el, to) => { countCalls++; return orig(el, to); };
        CUE_LOG.length = 0;
        const link = document.querySelector('#ov-stats button.stat-link');
        link.focus();
        link.click();
        const inCards = S.scene === 'cards';
        back();
        countUp = orig;
        const sc = document.getElementById('sc-over');
        const running = sc.getAnimations({ subtree: true }).filter(a => a.playState === 'running').map(a => a.animationName || 'anon');
        const endCues = CUE_LOG.filter(c => ['over', 'win', 'best', 'card'].includes(c));
        return {
          inCards,
          scene: S.scene,
          countCalls,
          text: document.getElementById('ov-count').textContent.trim(),
          focusRestored: document.activeElement === link && document.contains(link),
          running,
          endCues,
        };
      });
      t.equal(backReturn, { inCards: true, scene: 'over', countCalls: 0, text: '4,800', focusRestored: true, running: [], endCues: [] }, 'back() from Cards preserves settled result, exact link focus, 0 recount & 0 replayed animations/audio');

      // Explicit Full control over OS reduce (ui4_motion_count_interruption & reduce-in-flight)
      await t.game('act', 'setting', 'motion', 'full');
      await t.page.evaluate(() => {
        UI.newBest = true; S.score = 4800; S.over = true; UI.resultId = nextRevision(); UI.overShownId = null;
        showScene('over');
      });
      await t.page.waitForTimeout(90);
      await t.page.emulateMedia({ reducedMotion: 'reduce' });
      await t.waitFrames(1);
      const explicitFull = await t.page.evaluate(() => ({
        reduced: reducedMotion(),
        durPanel: getComputedStyle(document.documentElement).getPropertyValue('--dur-panel').trim(),
        raf: UI.countRaf,
        settled: document.getElementById('ov-new').classList.contains('settled'),
      }));
      await t.page.emulateMedia({ reducedMotion: 'no-preference' });
      t.equal(explicitFull.reduced, false, 'explicit Full overrides OS reduce');
      t.equal(explicitFull.durPanel, '180ms', 'explicit Full keeps 180ms motion token');
      t.expect(explicitFull.raf > 0 && !explicitFull.settled, 'explicit Full continues countUp and keeps reveal active');

      // 481 tally & scrolling panel settle under reduce-in-flight
      await t.game('act', 'setting', 'motion', 'system');
      await t.page.evaluate(() => {
        S.score = 481; S.over = true; UI.newBest = false; UI.resultId = nextRevision(); UI.overShownId = null;
        showScene('over');
      });
      await t.page.emulateMedia({ reducedMotion: 'reduce' });
      await t.waitFrames(1);
      t.equal(await t.page.textContent('#ov-count'), '481', '481 tally settles immediately on OS reduce');
      await t.page.emulateMedia({ reducedMotion: 'no-preference' });
      trace.checks.countAndReveal = { cssShine, beforeReduce, firstRedOver, afterRestoreOver, backReturn, explicitFull };

      // 2. ui4_hint_last_paint: reduced 950ms & Full 1,250ms connector expiry, aim suspension & cancel restore without idle loop
      const hintCheck = {};
      for (const mode of ['reduced', 'full']) {
        await t.game('act', 'setting', 'motion', mode);
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('newGame', { mode: 'classic', seed: 12 });
        const b = EMPTY(); for (let c = 0; c < 9; c++) if (c !== 3 && c !== 4) b[8 * 9 + c] = 1;
        await t.game('setState', { board: b, tray: [{ id: 't4a' }, { id: 'i2h' }, { id: 'o1' }], score: 100, heat: 0 });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);
        const hr = await t.game('act', 'hint');
        t.expect(hr.ok && hr.slot === 1 && hr.r === 8 && hr.c === 3, `${mode}: Hint finds domino (8,3)`);
        await t.waitFrames(1);
        const beforeExp = await t.page.evaluate(() => ({
          done: !!(UI.hint && UI.hint.connectorDone),
          draws: PERF.draws,
          hintsUsed: S.hintsUsed,
        }));
        t.equal(beforeExp.done, false, `${mode}: connector active before expiry`);
        const maxDur = mode === 'reduced' ? 950 : 1250;
        await t.page.waitForFunction(() => !!(UI.hint && UI.hint.connectorDone), null, { timeout: maxDur + 1200 });
        const elapsedAtDone = await t.page.evaluate(() => Math.round(performance.now() - UI.hint.t0));
        await t.waitFrames(2);
        const afterExp = await t.page.evaluate(() => ({
          done: !!(UI.hint && UI.hint.connectorDone),
          draws: PERF.draws,
          needs: needsAnim(),
        }));
        let idleDelta = 0;
        if (mode === 'reduced') {
          await t.page.waitForTimeout(250);
          idleDelta = await t.page.evaluate(d0 => PERF.draws - d0, afterExp.draws);
        }
        // Aim another piece (slot 2 = o1): ONLY chosen aim projects (drawHint skipped); cancel restores paid Hint without charging again
        const aimCycle = await t.page.evaluate(() => {
          let hintDrawsWhileAiming = 0;
          const origDrawPiece = drawPiece;
          selectSlot(2);
          drawPiece = (...a) => { if (a[0] === 'i2h' && a[4] < 0.7) hintDrawsWhileAiming++; return origDrawPiece(...a); };
          try { draw(performance.now()); } finally { drawPiece = origDrawPiece; }
          const aimState = { sel: UI.sel, hasGhost: !!UI.ghost, hintKept: !!UI.hint, hintDrawsWhileAiming };
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          return {
            aimState,
            restoredHint: UI.hint ? { slot: UI.hint.slot, r: UI.hint.r, c: UI.hint.c } : null,
            hintsUsed: S.hintsUsed,
            needsAfterCancel: needsAnim(),
          };
        });
        let postCancelIdleDelta = 0;
        if (mode === 'reduced') {
          await t.waitFrames(2);
          const d0 = await t.page.evaluate(() => PERF.draws);
          await t.page.waitForTimeout(250);
          postCancelIdleDelta = await t.page.evaluate(base => PERF.draws - base, d0);
        }
        hintCheck[mode] = { beforeExp, elapsedAtDone, afterExp, idleDelta, aimCycle, postCancelIdleDelta };
        t.expect(elapsedAtDone >= maxDur - 20 && elapsedAtDone <= maxDur + 180, `${mode}: connector expired near ${maxDur}ms (got ${elapsedAtDone}ms)`);
        t.expect(afterExp.draws > beforeExp.draws, `${mode}: expiry triggered repaint`);
        if (mode === 'reduced') {
          t.equal(afterExp.needs, false, 'reduced Hint: needsAnim false after expiry');
          t.equal(idleDelta, 0, 'reduced Hint: 0 idle redraws after expiry');
          t.equal(postCancelIdleDelta, 0, 'reduced Hint: 0 idle redraws after aim cancel');
        }
        t.equal(aimCycle.aimState.hintDrawsWhileAiming, 0, `${mode}: Hint suppressed while aiming another piece`);
        t.equal(aimCycle.restoredHint, { slot: 1, r: 8, c: 3 }, `${mode}: cancel restores paid Hint`);
        t.equal(aimCycle.hintsUsed, 1, `${mode}: cancel does not charge a second Hint`);
      }
      trace.checks.hint = hintCheck;

      // 3. w5s1_stars: Reduced 3-star Trail solve -> instant visual stars + 120ms sequenced audio + early exit cancel + muted
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      const solveStars = async (leaveEarly, muted) => {
        await t.game('act', 'setting', 'sound', !muted);
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        await t.page.evaluate(() => {
          window.__starLog = [];
          if (!window.__origPlayCue) window.__origPlayCue = playCue;
          playCue = (name, o, start) => {
            if (name === 'trailStar') window.__starLog.push({ star: o.star, start });
            return window.__origPlayCue(name, o, start);
          };
          CUE_LOG.length = 0; HEARD_LOG.length = 0;
          window.__game.act('place', 0, 8, 3);
        });
        await t.page.waitForFunction(() => window.__game.getState().scene === 'win', null, { timeout: 6000 });
        const snap = await t.page.evaluate(early => {
          const stars = [...document.querySelectorAll('#win-stars .star.lit')].map(el => ({
            opacity: getComputedStyle(el).opacity,
            anim: getComputedStyle(el).animationName,
            transform: getComputedStyle(el).transform,
          }));
          const endCuesBeforeExit = AU.endCues.length;
          const logged = window.__starLog.slice();
          const heard = HEARD_LOG.filter(c => c === 'trailStar').length;
          if (early) showScene('trail');
          const endCuesAfterExit = AU.endCues.length;
          const endTimersAfterExit = UI.endTimers.length;
          if (window.__origPlayCue) playCue = window.__origPlayCue;
          return { stars, logged, heard, endCuesBeforeExit, endCuesAfterExit, endTimersAfterExit };
        }, leaveEarly);
        return snap;
      };
      const starStay = await solveStars(false, false);
      const starExit = await solveStars(true, false);
      const starMuted = await solveStars(false, true);
      trace.checks.trailStars = { starStay, starExit, starMuted };
      t.equal(starStay.stars.length, 3, 'reduced Trail win shows 3 lit stars');
      t.expect(starStay.stars.every(s => s.opacity === '1' && s.anim === 'none'), 'reduced Trail stars appear immediately without travel');
      t.equal(starStay.logged.length, 3, '3 audible trailStar chimes scheduled in reduced motion');
      const d01 = +(starStay.logged[1].start - starStay.logged[0].start).toFixed(3);
      const d12 = +(starStay.logged[2].start - starStay.logged[1].start).toFixed(3);
      t.expect(Math.abs(d01 - 0.12) < 0.005 && Math.abs(d12 - 0.12) < 0.005, `reduced trailStar chimes spaced by 120ms (${d01}s, ${d12}s)`);
      t.equal([starExit.endCuesAfterExit, starExit.endTimersAfterExit], [0, 0], 'leaving Trail win early cancels pending end cues and timers');
      t.equal([starMuted.stars.length, starMuted.logged.length, starMuted.heard], [3, 0, 0], 'muted Trail win keeps 3 visible stars with 0 scheduled/heard chimes');

      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'sound', true);
      fs.mkdirSync(t.shotDir, { recursive: true });
      fs.writeFileSync(path.join(t.shotDir, 'b08-ui-motion.json'), JSON.stringify(trace, null, 2));
    },
  },
  {
    name: 'W3-P-N02 thermal_shared_pattern_budget: two-tab merged pattern invalidation across board, tray & Trail forecast',
    async run(t) {
      // Warm all 6 glazes, 4 tufa variants, and vent on page A in relief at fixed size
      await t.seed(41);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'patterns', 'relief');
      await t.game('newGame', { mode: 'classic' });
      const mkBoard = () => {
        const b = EMPTY();
        for (let c = 0; c < 6; c++) b[1 * 9 + c + 1] = c + 1;
        b[3 * 9 + 0] = 7; b[3 * 9 + 1] = 7; b[3 * 9 + 2] = 7; b[3 * 9 + 3] = 7;
        b[3 * 9 + 5] = 8;
        for (let c = 0; c < 8; c++) b[7 * 9 + c] = 1 + (c % 6);
        return b;
      };
      await t.game('setState', { board: mkBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 200, era: 1, heat: 2, placed: 5, groups: 1 });
      await t.game('act', 'hideToast');
      await t.waitForStable();
      await t.waitFrames(2);

      // Snapshot obstacle sprite object identities & initial warmed state
      const initSnap = await t.page.evaluate(() => {
        warmSprites();
        draw(performance.now());
        window.__obsRefs = {};
        for (const [k, sp] of spriteCache.entries()) {
          if (k.startsWith('7|') || k.startsWith('8|')) window.__obsRefs[k] = sp.c;
        }
        return {
          pm: patternMode(),
          keys: [...spriteCache.keys()].sort(),
          spriteCount: spriteCache.size,
          obsKeys: Object.keys(window.__obsRefs).sort(),
          allocs: PERF.spriteAllocs,
          reallocs: PERF.canvasReallocs,
        };
      });
      t.equal(initSnap.pm, 'relief', 'starts in relief');
      t.expect(initSnap.spriteCount >= 19 && initSnap.spriteCount <= 22, `initial warmed spriteCache in [19,22] (got ${initSnap.spriteCount})`);
      t.equal(initSnap.obsKeys.length, 7, 'all 7 obstacle sprites warmed (7 board+tray+v1..v3, 8 board+tray)');

      const tabB = await t.page.context().newPage();
      const trace = { viewport: t.viewport, init: initSnap, steps: [] };
      try {
        await tabB.goto(t.page.url());
        await tabB.waitForFunction(() => !!window.__game);

        // Helper to sample board glaze cell pixel hash, tray pixel hash, and cache audit on Page A
        const sampleFaceCrops = () => t.page.evaluate(() => {
          if (dirty) { draw(performance.now()); dirty = false; }
          const b = LAY.board, cell = b.cell, sl0 = LAY.slots[0];
          const hashRect = (x, y, w, h) => {
            const d = ctx.getImageData(Math.round(x * DPR), Math.round(y * DPR), Math.max(4, Math.round(w * DPR)), Math.max(4, Math.round(h * DPR))).data;
            let hash = 2166136261 >>> 0;
            for (let i = 0; i < d.length; i += 4) {
              hash = Math.imul(hash ^ d[i], 16777619) >>> 0;
              hash = Math.imul(hash ^ d[i + 1], 16777619) >>> 0;
              hash = Math.imul(hash ^ d[i + 2], 16777619) >>> 0;
            }
            return hash >>> 0;
          };
          const boardGlazeHash = hashRect(b.gx + cell, b.gy + cell, cell * 6, cell);
          const trayHash = hashRect(sl0.x, sl0.y, sl0.w, sl0.h);
          const keys = [...spriteCache.keys()].sort();
          const glazeKeys = keys.filter(k => /^[1-6]\|/.test(k));
          const staleGlazeKeys = glazeKeys.filter(k => k.split('|')[2] !== patternMode());
          const obsPreserved = Object.entries(window.__obsRefs).every(([k, c]) => spriteCache.get(k)?.c === c);
          return {
            pm: patternMode(),
            keys,
            spriteCount: spriteCache.size,
            staleGlazeKeys,
            obsPreserved,
            allocs: PERF.spriteAllocs,
            reallocs: PERF.canvasReallocs,
            boardGlazeHash,
            trayHash,
            rev: SAVE_STORE.currentSlot().rev,
            score: S.score,
            placed: S.placed,
          };
        });

        const baseCrops = await sampleFaceCrops();
        const hashesByMode = { relief: { board: baseCrops.boardGlazeHash, tray: baseCrops.trayHash } };

        // Step through high, off, and relief from Tab B alongside a second remote setting (so persist() merges multiple keys
        // and routes through unkeyed applySettings()), without relying on an earlier storage event catching a single key.
        const cycle = [
          { pm: 'high', auxKey: 'musicVol', auxVal: 0.42, localVol: 0.68 },
          { pm: 'off', auxKey: 'musicVol', auxVal: 0.54, localVol: 0.64 },
          { pm: 'relief', auxKey: 'musicVol', auxVal: 0.50, localVol: 0.70 },
        ];
        for (const step of cycle) {
          // Mutate storage from Tab B with patterns + unrelated remote key so A's merge routes through multi-key applySettings().
          await tabB.evaluate(({ pm, auxKey, auxVal }) => {
            const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
            if (!raw.settings) raw.settings = JSON.parse(JSON.stringify(SAVE.settings));
            raw.settings.patterns = pm;
            raw.settings[auxKey] = auxVal;
            localStorage.setItem(STORE_KEY, JSON.stringify(raw));
          }, step);
          await t.page.waitForFunction(p => {
            try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}')?.settings?.patterns === p; } catch { return false; }
          }, step.pm, { timeout: 3000 });
          // Trigger ordinary persist on A with an unrelated local setting, then wait a frame and exercise warmed drag
          const beforePersist = await t.page.evaluate(() => ({ allocs: PERF.spriteAllocs, reallocs: PERF.canvasReallocs, rev: SAVE_STORE.currentSlot().rev }));
          await t.page.evaluate(v => { setSetting('volume', v); }, step.localVol);
          await t.waitFrames(2);
          const afterMerge = await sampleFaceCrops();
          if (step.pm === 'high' || step.pm === 'off') await t.shot('w4-b03-pat-' + step.pm);
          // Warmed drag sweep on same board -> must allocate 0 new sprites
          const dragDelta = await t.page.evaluate(() => {
            const a0 = PERF.spriteAllocs, r0 = PERF.canvasReallocs;
            const b = LAY.board;
            UI.drag = { slot: 2, x: b.gx + b.cell * 4.5, y: b.gy + b.cell * 5.5, sx: 0, sy: 0, moved: true, touch: false, id: 1, t1: performance.now() - 200 };
            UI.ghost = dragGhost(UI.drag);
            draw(performance.now());
            cancelDrag({ animate: false });
            draw(performance.now());
            return { allocsDelta: PERF.spriteAllocs - a0, reallocsDelta: PERF.canvasReallocs - r0, spriteCount: spriteCache.size };
          });
          hashesByMode[step.pm] = { board: afterMerge.boardGlazeHash, tray: afterMerge.trayHash };
          trace.steps.push({ step, beforePersist, afterMerge, dragDelta });

          t.equal(afterMerge.pm, step.pm, `A adopted merged patternMode=${step.pm}`);
          t.equal(afterMerge.staleGlazeKeys, [], `${step.pm}: zero stale glaze keys left in spriteCache (${afterMerge.staleGlazeKeys.join(',')})`);
          t.expect(afterMerge.spriteCount <= 22, `${step.pm}: spriteCache <= 22 after merge (got ${afterMerge.spriteCount})`);
          t.equal(afterMerge.obsPreserved, true, `${step.pm}: obstacle canvases (7/v1..v3/8) preserved untouched`);
          t.equal(afterMerge.reallocs - beforePersist.reallocs, 0, `${step.pm}: 0 unrelated canvas reallocations`);
          t.equal(dragDelta.allocsDelta, 0, `${step.pm}: 0 new sprites allocated during warmed drag`);
          t.expect(dragDelta.spriteCount <= 22, `${step.pm}: spriteCache <= 22 after warmed drag (${dragDelta.spriteCount})`);
          t.equal([afterMerge.score, afterMerge.placed], [200, 5], `${step.pm}: active turn state survived merge`);
        }

        t.expect(hashesByMode.high.board !== hashesByMode.off.board && hashesByMode.high.board !== hashesByMode.relief.board, 'merged high/off/relief visibly update board glazes');
        t.expect(hashesByMode.high.tray !== hashesByMode.off.tray, 'merged high/off visibly update tray glazes');

        // Repeat with an actual move save + clear on A after Tab B changes patterns to 'high' + aux setting
        await tabB.evaluate(() => {
          const raw = JSON.parse(localStorage.getItem(STORE_KEY));
          raw.settings.patterns = 'high';
          raw.settings.ambVol = 0.44;
          localStorage.setItem(STORE_KEY, JSON.stringify(raw));
        });
        await t.page.waitForFunction(() => {
          try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}')?.settings?.patterns === 'high'; } catch { return false; }
        }, null, { timeout: 3000 });
        const moveRes = await t.page.evaluate(() => {
          const r0 = PERF.canvasReallocs;
          const res = doPlace(0, 7, 8); // clears row 7 and calls saveResume() -> persist('update')
          const aAfterPlace = PERF.spriteAllocs;
          draw(performance.now());
          const aAfterDraw = PERF.spriteAllocs;
          const stale = [...spriteCache.keys()].filter(k => /^[1-6]\|/.test(k) && k.split('|')[2] !== patternMode());
          return {
            ok: res.ok, G: res.G, pm: patternMode(),
            spriteCount: spriteCache.size, stale,
            drawAllocsDelta: aAfterDraw - aAfterPlace,
            reallocsDelta: PERF.canvasReallocs - r0,
          };
        });
        t.expect(moveRes.ok && moveRes.G === 1, 'clear placement succeeded');
        t.equal(moveRes.pm, 'high', 'move save merged remote high-contrast marks');
        t.equal(moveRes.stale, [], 'zero stale glaze keys after move save merge');
        t.expect(moveRes.spriteCount <= 22, `spriteCache <= 22 after move save clear (got ${moveRes.spriteCount})`);
        t.equal(moveRes.drawAllocsDelta, 0, '0 new sprites during post-merge clear draw');
        t.equal(moveRes.reallocsDelta, 0, '0 canvas reallocations during move save merge');

        // Unrelated audio-only changes on A and B must cause 0 sprite churn
        const audioChurn = await t.page.evaluate(() => {
          const a0 = PERF.spriteAllocs, c0 = spriteCache.size, r0 = PERF.canvasReallocs;
          const raw = JSON.parse(localStorage.getItem(STORE_KEY));
          raw.settings.musicVol = 0.33;
          raw.settings.ambVol = 0.37;
          localStorage.setItem(STORE_KEY, JSON.stringify(raw));
          setSetting('volume', 0.55);
          return { allocsDelta: PERF.spriteAllocs - a0, countDelta: spriteCache.size - c0, reallocsDelta: PERF.canvasReallocs - r0 };
        });
        t.equal(audioChurn, { allocsDelta: 0, countDelta: 0, reallocsDelta: 0 }, 'unrelated audio-only changes cause 0 sprite churn and 0 resize');

        // Desktop large Trail forecast (s >= 14 px) also updates consistently on merged pattern change
        if (t.viewport === 'desktop') {
          await t.game('newGame', { mode: 'trail', level: 'grand-promenade' });
          await t.game('act', 'hideToast');
          await t.waitForStable();
          const sampleForecast = () => t.page.evaluate(() => {
            if (dirty) { draw(performance.now()); dirty = false; }
            const info = LAY.info;
            const d = ctx.getImageData(Math.round(info.x * DPR), Math.round(info.y * DPR), Math.max(8, Math.round(info.w * DPR)), Math.max(8, Math.round(info.h * DPR))).data;
            let hash = 2166136261 >>> 0;
            for (let i = 0; i < d.length; i += 4) hash = Math.imul(hash ^ (d[i] + (d[i + 1] << 8) + (d[i + 2] << 16)), 16777619) >>> 0;
            return { hash: hash >>> 0, pm: patternMode(), spriteCount: spriteCache.size };
          });
          const fHigh = await sampleForecast();
          await tabB.evaluate(() => {
            const raw = JSON.parse(localStorage.getItem(STORE_KEY));
            raw.settings.patterns = 'off';
            raw.settings.ambVol = 0.48;
            localStorage.setItem(STORE_KEY, JSON.stringify(raw));
          });
          await t.page.waitForFunction(() => {
            try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}')?.settings?.patterns === 'off'; } catch { return false; }
          }, null, { timeout: 3000 });
          await t.page.evaluate(() => { setSetting('volume', 0.62); });
          await t.waitFrames(2);
          const fOff = await sampleForecast();
          trace.desktopForecast = { fHigh, fOff };
          t.equal([fHigh.pm, fOff.pm], ['high', 'off'], 'desktop Trail forecast adopted merged off marks');
          t.expect(fHigh.hash !== fOff.hash, 'desktop Trail large forecast visually reflects merged pattern change');
          t.expect(fOff.spriteCount <= 22, `desktop Trail forecast keeps spriteCache <= 22 (${fOff.spriteCount})`);
        }
      } finally {
        await tabB.close();
        await t.game('act', 'setting', 'patterns', 'relief');
        await t.game('act', 'setting', 'motion', 'system');
      }
      fs.mkdirSync(t.shotDir, { recursive: true });
      fs.writeFileSync(path.join(t.shotDir, `w4-b03-pattern-merge-${t.viewport}.json`), JSON.stringify(trace, null, 2));
    },
  },
  {
    name: 'W3-S5-02 thermal_contact_clock: event-relative flash/landing capture, cosmetic determinism & late backdrop separation',
    async run(t) {
      const trace = { viewport: t.viewport, rowClear: {}, doubleClear: {}, lateBackdrop: {} };
      const buildRowBoard = () => {
        const b = EMPTY();
        for (let c = 0; c < 8; c++) b[c] = 1 + (c % 6);
        b[80] = 2; // stays in era 2 (Gilded Spa, 400..799)
        return b;
      };
      const buildDoubleBoard = () => {
        const b = EMPTY();
        for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
        for (let r = 1; r < 9; r++) b[r * 9] = 1 + ((r + 2) % 6);
        b[80] = 2; // keep 1 tile so score stays in era 2 (Gilded Spa, 400..799)
        return b;
      };
      const setupWarmed = async (kind, motion, cosmeticSeed, waterPhase = 1.25) => {
        await t.seed(321);
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'effects', 'full');
        await t.game('act', 'setting', 'motion', motion);
        await t.game('act', 'cosmeticSeed', { seed: cosmeticSeed, waterPhase });
        // Isolate one-time lifetime goals so seedA/seedB/seedA2 share identical portrait Channel-1 drawInfo() state (W6-S4-01 / 24b74f2).
        await t.page.evaluate(() => {
          SAVE.ach['first-soak'] = '2026-12-01';
          SAVE.ach['gilded-spa'] = '2026-12-01';
        });
        await t.game('newGame', { mode: 'classic' });
        const b = kind === 'row' ? buildRowBoard() : buildDoubleBoard();
        const pos = kind === 'row' ? [0, 0, 8] : [0, 0, 0];
        await t.game('setState', {
          board: b,
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 480,
          heat: 3,
          bestHeat: 3,
          groups: 12,
          placed: 40,
          era: 2,
          undoLeft: 1,
        });
        await t.game('act', 'hideToast');
        // Warm target era (Gilded Spa) before timed comparison clear
        await t.page.waitForFunction(() => window.__game.isIdle() && artReady('era-gilded-spa'), null, { timeout: 10000 });
        await t.waitFrames(2);
        const res = await t.game('act', 'place', ...pos);
        const st = await t.state();
        return { res, st };
      };

      try {
        // 1. Row clear & Double clear across two distinct cosmetic seeds (different steam delays) + exact repeat + reduced 80 ms
        for (const kind of ['row', 'double']) {
          const runs = {};
          for (const [label, seed] of [['seedA', 101], ['seedB', 909], ['seedA2', 101]]) {
            const { res, st } = await setupWarmed(kind, 'full', seed, 1.25);
            const turn = await t.page.evaluate(() => UI.turnSeq);
            const c0 = await t.game('act', 'freezeEvent', { event: 'flash', turn, offset: 0, waterPhase: 1.25 });
            const c150 = await t.game('act', 'freezeEvent', { event: 'flash', turn, offset: 150, waterPhase: 1.25 });
            const h150 = await t.game('act', 'canvasHash');
            if (kind === 'double' && label === 'seedA') await t.shot('w4-b03-clock-150-full');
            const c160 = await t.game('act', 'freezeEvent', { event: 'flash', turn, offset: 160, waterPhase: 1.25 });
            if (kind === 'double' && label === 'seedA') await t.shot('w4-b03-clock-160-full');
            await t.game('act', 'unfreezeFx');
            // Surviving placement (i2h) spawns a 'land' event on a new turn; verify event:'land' anchor at 0 ms
            const lr = await t.game('act', 'place', 1, 4, 3);
            const landTurn = await t.page.evaluate(() => UI.turnSeq);
            const land0 = await t.game('act', 'freezeEvent', { event: 'land', turn: landTurn, offset: 0, waterPhase: 1.25 });
            await t.game('act', 'unfreezeFx');
            runs[label] = { res, rng: st.rng, score: st.score, tray: st.tray, turn, c0, c150, h150, c160, landOk: lr.ok, landTurn, land0 };
          }
          // Reduced motion 80 ms capture on the same warmed era & layout
          const { res: rRes, st: rSt } = await setupWarmed(kind, 'reduced', 101, 1.25);
          const rTurn = await t.page.evaluate(() => UI.turnSeq);
          const r80 = await t.game('act', 'freezeEvent', { event: 'flash', turn: rTurn, offset: 80 });
          if (kind === 'double') await t.shot('w4-b03-clock-80-reduced');
          await t.game('act', 'unfreezeFx');
          runs.reduced = { res: rRes, rng: rSt.rng, score: rSt.score, tray: rSt.tray, turn: rTurn, r80 };

          if (kind === 'row') trace.rowClear = runs; else trace.doubleClear = runs;

          // Assertions: flash age agrees with requested age within 1 frame (<=16.67ms) regardless of delayed steam
          for (const lbl of ['seedA', 'seedB', 'seedA2']) {
            const run = runs[lbl];
            t.expect(run.c0.ok && Math.abs(run.c0.elapsedMs - 0) <= 1, `${kind}/${lbl}: contact age 0ms (got ${run.c0.elapsedMs})`);
            t.expect(run.c150.ok && Math.abs(run.c150.elapsedMs - 150) <= 1, `${kind}/${lbl}: 150ms flash age exact despite steam delay +${run.c150.maxFxDelayOverEventMs}ms (got ${run.c150.elapsedMs})`);
            t.expect(run.c160.ok && Math.abs(run.c160.elapsedMs - 160) <= 1, `${kind}/${lbl}: 160ms flash age exact (got ${run.c160.elapsedMs})`);
            t.expect(run.c150.maxFxDelayOverEventMs >= 40, `${kind}/${lbl}: delayed steam exists (+${run.c150.maxFxDelayOverEventMs}ms) without shifting flash age`);
            t.expect(run.land0.ok && run.land0.event === 'land' && Math.abs(run.land0.elapsedMs - 0) <= 1, `${kind}/${lbl}: landing anchor works at 0ms`);
            t.equal([run.c150.requestedEra, run.c150.paintedEra, run.c150.backdropState, run.c150.inFlight], ['gilded-spa', 'gilded-spa', 'loaded', false], `${kind}/${lbl}: matched warmed era backdrop`);
          }
          // Gameplay RNG, result, score, tray & layout stay 100% invariant across cosmetic seeds & reduced motion
          t.equal(runs.seedA.rng, runs.seedB.rng, `${kind}: gameplay RNG invariant across cosmetic seeds`);
          t.equal(runs.seedA.rng, runs.reduced.rng, `${kind}: gameplay RNG invariant in reduced motion`);
          t.equal(runs.seedA.res, runs.seedB.res, `${kind}: move result invariant across cosmetic seeds`);
          t.equal(runs.seedA.score, runs.reduced.score, `${kind}: score invariant in reduced motion`);
          t.equal(runs.seedA.c150.layout, runs.reduced.r80.layout, `${kind}: matched full & reduced layout`);
          // Identical cosmetic seed + water phase yields reproducible comparison frame hash
          t.equal(runs.seedA.h150, runs.seedA2.h150, `${kind}: identical cosmetic seed + waterPhase produces identical 150ms comparison frame`);
          // Reduced 80 ms flash age & staticOnly
          t.expect(runs.reduced.r80.ok && Math.abs(runs.reduced.r80.elapsedMs - 80) <= 1 && runs.reduced.r80.staticOnly === true, `${kind}: reduced 80ms flash anchored & staticOnly`);
          t.equal([runs.reduced.r80.requestedEra, runs.reduced.r80.paintedEra, runs.reduced.r80.inFlight], ['gilded-spa', 'gilded-spa', false], `${kind}: reduced frame matches Gilded Spa`);
        }

        // 2. Late incoming backdrop (delayed era-midcentury.webp): separate intentional in-flight frame from settled matched capture
        await t.reload();
        await t.page.waitForFunction(() => !!window.__game);
        let releaseMid = null;
        const midGate = new Promise(r => { releaseMid = r; });
        const midHandler = async route => { await midGate; await route.continue(); };
        await t.page.route('**/assets/era-midcentury.webp', midHandler);
        try {
          await t.seed(6);
          await t.game('act', 'setting', 'tipsSeen', true);
          await t.game('act', 'setting', 'motion', 'reduced');
          await t.game('newGame', { mode: 'classic' });
          const b = EMPTY();
          for (let c = 0; c < 8; c++) b[c] = 1 + (c % 6);
          b[80] = 2;
          await t.game('setState', { board: b, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 1995, era: 2, heat: 0 });
          await t.game('act', 'hideToast');
          await t.page.waitForFunction(() => window.__game.isIdle() && artReady('era-gilded-spa'), null, { timeout: 10000 });
          await t.waitFrames(2);
          await t.game('act', 'place', 0, 0, 8); // crosses into era 4 (Midcentury)
          await t.page.waitForFunction(() => S.era === 4 && ART.loading > 0, null, { timeout: 5000 });
          const turn = await t.page.evaluate(() => UI.turnSeq);

          // Intentional in-flight transition capture (allowPending: true) -> explicitly labeled inFlight: true, paintedEra: 'gilded-spa'
          const inFlightSnap = await t.game('act', 'freezeEvent', { event: 'flash', turn, offset: 80, allowPending: true });
          const idleWhenAllowed = await t.game('isIdle');
          fs.mkdirSync(t.shotDir, { recursive: true });
          await t.page.screenshot({ path: path.join(t.shotDir, 'w4-b03-clock-inflight.png') });

          // Matched capture (allowPending: false) -> isIdle() MUST stay false while era-midcentury is still decoding!
          const matchedWaitSnap = await t.game('act', 'freezeEvent', { event: 'flash', turn, offset: 80, allowPending: false });
          const idleWhilePending = await t.game('isIdle');
          releaseMid();
          await t.waitForStable();
          const settledSnap = await t.game('act', 'captureState');
          await t.shot('w4-b03-clock-settled-midcentury');
          await t.game('act', 'unfreezeFx');

          trace.lateBackdrop = { inFlightSnap, idleWhenAllowed, matchedWaitSnap, idleWhilePending, settledSnap };
          t.equal([inFlightSnap.inFlight, inFlightSnap.backdropState, inFlightSnap.requestedEra, inFlightSnap.paintedEra, idleWhenAllowed],
            [true, 'pending', 'midcentury', 'gilded-spa', true], 'intentional in-flight frame explicitly labeled pending/inFlight');
          t.equal(idleWhilePending, false, 'matched capture holds isIdle() === false while late backdrop decodes');
          t.equal([settledSnap.inFlight, settledSnap.backdropState, settledSnap.requestedEra, settledSnap.paintedEra],
            [false, 'loaded', 'midcentury', 'midcentury'], 'matched capture settles onto Midcentury before screenshot');
          t.expect(Math.abs(settledSnap.elapsedMs - 80) <= 1, `settled flash age preserved at 80ms after backdrop decode (got ${settledSnap.elapsedMs})`);
        } finally {
          releaseMid();
          await t.page.unroute('**/assets/era-midcentury.webp', midHandler);
        }
      } finally {
        await t.game('act', 'unfreezeFx');
        await t.game('act', 'cosmeticSeed', { reset: true });
        await t.game('act', 'setting', 'motion', 'system');
      }
      fs.mkdirSync(t.shotDir, { recursive: true });
      fs.writeFileSync(path.join(t.shotDir, `w4-b03-contact-clock-${t.viewport}.json`), JSON.stringify(trace, null, 2));
    },
  },
];
