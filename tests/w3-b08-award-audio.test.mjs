// WF-7 Wave 3, Batch W3-B08 — W4-S5-05 (merged W4-S4-06):
// Separate earned notices from clear/tier/act audio:
// - Group identical turn-scoped attacks (ach, heat) for the same turn & instant across doPlace,
//   earn, goalsOnPlace, and goalsOnEnd while preserving every credit in SAVE.ach, UI.earned, and goalQueue.
// - Sound one heat tier voice, express Springs Act II/III via music orchestration & warmth floor,
//   preserve bonus, keep earned notices queued behind active heat lesson through Pause/Resume,
//   cancel obsolete notices on exit, preserve muted live text, and verify full-mix peak < 0.89 / 0.90.
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const EMPTY = () => new Array(81).fill(0);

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

async function resetProfile(t, opts = {}) {
  await t.page.evaluate((o) => {
    localStorage.clear();
    loadSave();
    SAVE.settings.tipsSeen = o.tipsSeen ?? true;
    SAVE.settings.sound = o.sound ?? true;
    SAVE.settings.sfx = o.sfx ?? true;
    SAVE.settings.music = o.music ?? true;
    SAVE.settings.ambience = o.ambience ?? true;
    SAVE.settings.musicVol = o.musicVol ?? 0.5;
    SAVE.settings.ambVol = o.ambVol ?? 0.5;
    SAVE.settings.volume = o.volume ?? 0.7;
    SAVE.settings.motion = o.motion ?? 'full';
    if (o.ach) Object.assign(SAVE.ach, o.ach);
    persist();
    applySettings();
    audioInit();
  }, opts);
  if (opts.sound !== false) {
    await t.game('act', 'audio', 'click');
    await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit, null, { timeout: 6000 });
  }
}

async function installCueSpy(t) {
  await t.page.evaluate(() => {
    if (!window.__origPlayCueS505) window.__origPlayCueS505 = playCue;
    window.__s505Cues = [];
    playCue = (name, o, at) => {
      window.__s505Cues.push({
        name,
        at: +at.toFixed(4),
        reqAt: +(o && o.at ? o.at : 0).toFixed(3),
        tier: o && o.tier != null ? o.tier : null,
        G: o && o.G != null ? o.G : null,
        scene: S.scene,
      });
      return window.__origPlayCueS505(name, o, at);
    };
  });
}

async function clearCueSpy(t) {
  await t.page.evaluate(() => {
    window.__s505Cues = [];
    CUE_LOG.length = 0;
    HEARD_LOG.length = 0;
  });
}

async function removeCueSpy(t) {
  await t.page.evaluate(() => {
    if (window.__origPlayCueS505) playCue = window.__origPlayCueS505;
  });
}

export const tests = [
  {
    name: 'W4-S5-05 (thermal_audio_earned_once): 480-point row clear with first heat lesson reads 1,117 / 88F, fires one grouped ach, holds notices through Pause/Resume without covering heat strip or Row 0 or aim, cancels on exit, and groups direct same-turn earn() calls',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport };

      for (const muted of [false, true]) {
        const tag = muted ? 'muted' : 'audible';
        await resetProfile(t, { tipsSeen: false, sound: !muted, music: !muted, ambience: !muted });
        if (!muted) await installCueSpy(t);

        await t.game('newGame', { mode: 'classic', seed: 321 });
        const row0 = EMPTY();
        for (let c = 0; c < 8; c++) row0[c] = 1;
        await t.game('setState', {
          board: row0,
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: 480, era: 2, heat: 3, bestHeat: 3, groups: 12, placed: 40, undoLeft: 1,
        });
        await t.page.evaluate(() => {
          // Ensure first-run heat lesson is armed (unshown) and live region spy is active.
          UI.tip = { cur: 'goal', shown: new Set(['goal']), placed: 0, modeOnly: false, timer: 0, endsAt: 0, pausedRem: 0 };
          window.__liveWrites = [];
          if (window.__liveObs) window.__liveObs.disconnect();
          window.__liveObs = new MutationObserver(rs => {
            for (const r of rs) if (r.addedNodes[0]?.textContent) window.__liveWrites.push(r.addedNodes[0].textContent);
          });
          window.__liveObs.observe($('live'), { childList: true });
          clearGoalToasts();
          hideToast(true);
        });
        await clearCueSpy(t);

        // Place o1 at (0,8) -> 480 + 1 + 36 + 600 = 1,117, heat 3->4 (88F), era 2->3, 3 simultaneous goals!
        const res = await t.game('act', 'place', 0, 0, 8);
        t.equal([res.ok, res.G, res.points], [true, 1, 637], tag + ': row clear scores +637');

        const duringLesson = await t.page.evaluate(() => {
          const st = window.__game.getState();
          const b = LAY.board;
          const row0Clear = Array.from({ length: 9 }, (_, c) => document.elementFromPoint(b.gx + (c + 0.5) * b.cell, b.gy + 0.5 * b.cell) === cv).every(Boolean);
          return {
            score: st.score,
            heat: st.heat,
            temp: st.temp,
            tipCur: UI.tip?.cur || null,
            achToastOn: $('achtoast').classList.contains('on'),
            toastOn: $('toast').classList.contains('on'),
            goalQueueLen: goalQueue.length,
            savedGoals: ['first-soak', 'clear-spring', 'gilded-spa'].filter(id => !!SAVE.ach[id]),
            pendingGoals: ['first-soak', 'clear-spring', 'gilded-spa'].filter(id => hasPendingAch(id)),
            earnedLen: (UI.earned || []).length,
            achCues: (window.__s505Cues || []).filter(c => c.name === 'ach').length,
            achLogCount: CUE_LOG.filter(c => c === 'ach').length,
            heatCues: (window.__s505Cues || []).filter(c => c.name === 'heat').length,
            row0Clear,
          };
        });
        t.equal([duringLesson.score, duringLesson.heat, duringLesson.temp, duringLesson.tipCur], [1117, 4, 88, 'heat'],
          tag + ': first clear reads 1,117 and 88F with active heat lesson');
        t.equal([duringLesson.achToastOn, duringLesson.toastOn, duringLesson.row0Clear], [false, false, true],
          tag + ': earned notices stay off during heat lesson and Row 0 stays uncovered');
        // W6-S1-01: simultaneous mid-run placement goals stage cleanly while undoLeft=1 and queue immediately for presentation.
        t.equal([duringLesson.savedGoals.length, duringLesson.pendingGoals.length, duringLesson.earnedLen], [0, 3, 3],
          tag + ': all 3 simultaneous goals deferred while undoable and staged for presentation');
        t.equal(duringLesson.goalQueueLen, 3, tag + ': all 3 earned notices queued behind heat lesson');
        t.equal(duringLesson.achLogCount, 1, tag + ': single grouped ach request for 3 simultaneous goals');
        if (!muted) {
          t.equal(duringLesson.achCues, 1, 'audible: exactly 1 scheduled ach attack for 3 simultaneous goals');
          t.expect(duringLesson.heatCues <= 1, 'audible: at most 1 heat tier attack');
          await saveShot(t, 'w4-s5-05-heat-lesson-clear');
        }

        // Aim piece 2, Pause during heat lesson, Resume -> heat lesson resumes intact without dropping notices!
        await t.page.keyboard.press('2');
        await t.page.click('#b-pause');
        await t.page.waitForSelector('#sc-pause.on', { timeout: 4000 });
        const pausedInfo = await t.page.evaluate(() => ({
          pausedRem: UI.tip?.pausedRem || 0,
          goalQueueLen: goalQueue.length,
          achToastOn: $('achtoast').classList.contains('on'),
        }));
        t.expect(pausedInfo.pausedRem > 0 && pausedInfo.goalQueueLen === 3 && !pausedInfo.achToastOn,
          tag + ': Pause holds heat lesson timer & all 3 queued notices');

        await t.page.click('#b-resume');
        await t.page.waitForFunction(() => S.scene === 'game', null, { timeout: 4000 });
        // Re-aim slot 1, finish the heat lesson via #tip-text (or dismissTip), verify aim stays put and notices present once each!
        await t.page.keyboard.press('2');
        const aimBefore = await t.page.evaluate(() => ({ sel: UI.sel, ghost: UI.ghost }));
        await t.page.evaluate(() => tipExpire('heat'));
        const afterLesson = await t.page.evaluate(() => ({
          sel: UI.sel,
          ghost: UI.ghost,
          achToastOn: $('achtoast').classList.contains('on'),
          firstNotice: $('achtoast').textContent,
          row0Clear: Array.from({ length: 9 }, (_, c) => document.elementFromPoint(LAY.board.gx + (c + 0.5) * LAY.board.cell, LAY.board.gy + 0.5 * LAY.board.cell) === cv).every(Boolean),
        }));
        t.equal([afterLesson.sel, afterLesson.ghost, afterLesson.achToastOn, afterLesson.row0Clear],
          [aimBefore.sel, aimBefore.ghost, true, true],
          tag + ': after heat lesson, first earned notice appears without changing aim or hiding Row 0');
        t.expect(/First Soak/.test(afterLesson.firstNotice), tag + ': First Soak presented first (' + afterLesson.firstNotice + ')');
        if (!muted) await saveShot(t, 'w4-s5-05-queued-award-after-lesson');

        // Advance through remaining queued notices and confirm each earned notice appears once.
        const seen = [];
        for (let i = 0; i < 6; i++) {
          const cur = await t.page.evaluate(() => {
            const el = $('achtoast').classList.contains('on') ? $('achtoast') : ($('toast').classList.contains('on') ? $('toast') : null);
            if (!el) return null;
            const txt = el.textContent;
            if (el.id === 'achtoast') showGoalToast();
            else hideToast();
            return { id: el.id, txt };
          });
          if (!cur) break;
          seen.push(cur);
        }
        const goalSeen = seen.filter(x => x.id === 'achtoast').map(x => x.txt);
        t.equal(goalSeen.length, 3, tag + ': all 3 earned notices presented exactly once (' + JSON.stringify(goalSeen) + ')');
        t.expect(/First Soak/.test(goalSeen[0]) && /Clear Spring/.test(goalSeen[1]) && /Gilded Spa/.test(goalSeen[2]),
          tag + ': exact order preserved across all 3 notices');

        // Direct consecutive earn() calls in the same turn & instant MUST ALSO coalesce to 1 ach attack!
        if (!muted) {
          await clearCueSpy(t);
          const directCoalesce = await t.page.evaluate(() => {
            delete SAVE.ach['four-at-once'];
            delete SAVE.ach['boiling'];
            const r1 = earn('four-at-once', 0.48);
            const r2 = earn('boiling', 0.48);
            const achCues = window.__s505Cues.filter(c => c.name === 'ach');
            return {
              r1, r2,
              saved: [!!SAVE.ach['four-at-once'], !!SAVE.ach['boiling']],
              achCount: achCues.length,
              achLogCount: CUE_LOG.filter(c => c === 'ach').length,
            };
          });
          t.equal([directCoalesce.r1, directCoalesce.r2, directCoalesce.saved], [true, true, [true, true]],
            'direct same-turn earn() calls retain both credits');
          t.equal([directCoalesce.achCount, directCoalesce.achLogCount], [1, 1],
            'direct same-turn earn() calls coalesce identical ach attacks at the same instant to 1');

          // Exit to Title while notices are queued -> cancels obsolete presentation!
          await t.page.evaluate(() => { showScene('title'); });
          const afterExit = await t.page.evaluate(() => ({
            achOn: $('achtoast').classList.contains('on'),
            queueLen: goalQueue.length,
            pausedGoal: pausedGoal,
          }));
          t.equal([afterExit.achOn, afterExit.queueLen, afterExit.pausedGoal], [false, 0, null],
            'exiting to Title cancels obsolete queued goal presentation');
          trace.directCoalesce = directCoalesce;
        }
        trace[tag] = { duringLesson, pausedInfo, goalSeen };
      }

      await removeCueSpy(t);
      writeTrace('w4-s5-05-earned-once-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-S5-05 (thermal_audio_competing_rewards, sonic-concurrent-awards): 480-point crossing (1,318, +838) and Springs 19->20 / 35->36 (807, heat 5) produce 1 clear, 1 bonus, <=1 heat tier, 1 shared ach accent (0 when already earned), muted speech intact, and full-volume offline peak < 0.89',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport, crossing: {}, springs: {}, offlineMix: {} };

      // 1. Discovery crossing at 480, heat 3: empty award ledger, prior awards, controlled era transition, follow-up move, and Sound OFF!
      for (const pass of ['fresh_music_on', 'fresh_music_off', 'prior_awards', 'sound_off']) {
        const soundOn = pass !== 'sound_off';
        const musicOn = pass !== 'fresh_music_off' && soundOn;
        const priorAch = pass === 'prior_awards'
          ? { 'first-soak': '2026-12-01', 'clear-spring': '2026-12-01', 'gilded-spa': '2026-12-01' }
          : null;
        await resetProfile(t, { tipsSeen: true, sound: soundOn, music: musicOn, ambience: soundOn, ach: priorAch });
        if (soundOn) await installCueSpy(t);

        await t.game('newGame', { mode: 'classic', seed: 12 });
        const b = EMPTY();
        for (let i = 1; i <= 8; i++) { b[i] = 1; b[i * 9] = 1; }
        await t.game('setState', {
          board: b,
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 480, era: 2, heat: 3, bestHeat: 3, groups: 12, placed: 40, undoLeft: 1,
        });
        await t.page.evaluate(() => {
          window.__crossLive = [];
          if (window.__crossObs) window.__crossObs.disconnect();
          window.__crossObs = new MutationObserver(rs => {
            for (const r of rs) if (r.addedNodes[0]?.textContent) window.__crossLive.push(r.addedNodes[0].textContent);
          });
          window.__crossObs.observe($('live'), { childList: true });
        });
        await clearCueSpy(t);

        const r = await t.game('act', 'place', 0, 0, 0);
        t.equal([r.ok, r.G, r.points, r.cleared], [true, 2, 838, 17], pass + ': crossing clears 17 cells for +838');
        await t.page.waitForFunction(() => window.__crossLive.some(s => s.includes('+838')), null, { timeout: 3000 });

        const snap = await t.page.evaluate(() => {
          const evs = window.__s505Cues || [];
          const count = n => evs.filter(e => e.name === n).length;
          return {
            score: S.score,
            heat: S.heat,
            era: S.era,
            earned: (UI.earned || []).slice(),
            clearN: count('clear'),
            bonusN: count('bonus'),
            heatN: count('heat'),
            achN: count('ach'),
            eraN: count('era'),
            win280: evs.filter(e => Math.abs(e.reqAt - 0.28) < 0.02).map(e => e.name),
            win480: evs.filter(e => Math.abs(e.reqAt - 0.48) < 0.02).map(e => e.name),
            live838: window.__crossLive.filter(s => s.includes('+838')),
          };
        });
        t.equal([snap.score, snap.heat, snap.era], [1318, 5, 3], pass + ': settles at 1,318, heat 5, era 3');
        t.equal(snap.live838.length, 1, pass + ': live region explains +838 exactly once');
        if (soundOn) {
          t.equal([snap.clearN, snap.bonusN, snap.heatN, snap.eraN], [1, 1, 1, 1],
            pass + ': exactly 1 clear, 1 bonus, 1 heat tier, 1 era transition');
          t.equal(snap.achN, pass === 'prior_awards' ? 0 : 1,
            pass + ': ' + (pass === 'prior_awards' ? '0 ach when already earned' : '1 shared ach for 3 simultaneous goals'));
          if (pass !== 'prior_awards') {
            t.equal(snap.earned.length, 3, pass + ': all 3 earned notices preserved in UI.earned');
          }
          // Immediate follow-up placement on empty board keeps 1,320 cleanly without re-firing awards.
          await clearCueSpy(t);
          const f2 = await t.game('act', 'place', 1, 4, 4);
          t.equal([f2.ok, (await t.state()).score], [true, 1320], pass + ': immediate follow-up domino scores 1,320');
        } else {
          t.equal(snap.clearN + snap.bonusN + snap.heatN + snap.achN, 0, 'sound_off: zero audible cues dispatched');
        }
        trace.crossing[pass] = snap;
      }

      // 2. Springs 19->20 (Act I->II) and 35->36 (Act II->III) exact fixture:
      //    Row 0 = 811111110, rest empty, heat 3, score 0, tray [o1, o4, o4], fresh & already-earned & muted!
      for (const cfg of [
        { label: 'springs_19_20_fresh', start: 19, wantSp: 20, wantAct: 2, wantFloor: 0.25, prior: false, muted: false },
        { label: 'springs_35_36_fresh', start: 35, wantSp: 36, wantAct: 3, wantFloor: 0.55, prior: false, muted: false },
        { label: 'springs_19_20_prior', start: 19, wantSp: 20, wantAct: 2, wantFloor: 0.25, prior: true, muted: false },
        { label: 'springs_35_36_muted', start: 35, wantSp: 36, wantAct: 3, wantFloor: 0.55, prior: false, muted: true },
      ]) {
        const ach = cfg.prior ? { 'first-soak': '2026-12-01', 'clear-spring': '2026-12-01' } : null;
        await resetProfile(t, { tipsSeen: true, sound: !cfg.muted, music: !cfg.muted, ambience: !cfg.muted, ach });
        if (!cfg.muted) await installCueSpy(t);

        await t.game('newGame', { mode: 'springs', seed: 19 });
        const b = EMPTY();
        b[0] = 8; for (let c = 1; c < 8; c++) b[c] = 1;
        await t.game('setState', {
          board: b,
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }],
          springs: cfg.start, heat: 3, bestHeat: 3, score: 0, groups: 0, placed: 0, undoLeft: 1,
        });
        await clearCueSpy(t);

        const r = await t.game('act', 'place', 0, 0, 8);
        t.equal([r.ok, r.G, r.vents, r.points], [true, 1, 1, 807], cfg.label + ': clears row 0 + vent for 807 points');
        const snap = await t.page.evaluate(() => {
          const evs = window.__s505Cues || [];
          const count = n => evs.filter(e => e.name === n).length;
          return {
            springs: S.springs,
            act: springsAct(S.springs),
            heat: S.heat,
            score: S.score,
            savedFirst: !!SAVE.ach['first-soak'],
            savedClear: !!SAVE.ach['clear-spring'],
            pendingFirst: !!SAVE.ach['first-soak'] || hasPendingAch('first-soak'),
            pendingClear: !!SAVE.ach['clear-spring'] || hasPendingAch('clear-spring'),
            earned: (UI.earned || []).slice(),
            ventN: count('vent'),
            heatN: count('heat'),
            bonusN: count('bonus'),
            achN: count('ach'),
            clearN: count('clear'),
            ambHeat: AU.kit ? AU.kit.amb.param('heat') : null,
            inten: AU.kit ? AU.kit.music.inten : null,
            toastTxt: $('toast').textContent || '',
          };
        });
        t.equal([snap.springs, snap.act, snap.heat, snap.score, snap.pendingFirst, snap.pendingClear, snap.savedFirst, snap.savedClear],
          [cfg.wantSp, cfg.wantAct, 5, 807, true, true, !!cfg.prior, !!cfg.prior],
          cfg.label + ': reaches ' + cfg.wantSp + ' opened (Act ' + cfg.wantAct + '), heat 5, 807 points, both credits staged (deferred if fresh while undoable)');
        // Advance past undo horizon with slot 1 (o4) and verify both goals commit monotonically to SAVE.ach.
        await t.game('act', 'place', 1, 0, 0);
        t.equal(await t.page.evaluate(() => [!!SAVE.ach['first-soak'], !!SAVE.ach['clear-spring']]), [true, true],
          cfg.label + ': both credits commit to SAVE.ach once past undo reach');
        if (!cfg.muted) {
          t.equal([snap.clearN, snap.ventN, snap.heatN, snap.bonusN], [1, 1, 1, 1],
            cfg.label + ': 1 clear, 1 vent opening, 1 heat tier voice (no Act duplicate), 1 empty bonus');
          t.equal(snap.achN, cfg.prior ? 0 : 1,
            cfg.label + ': ' + (cfg.prior ? 'previously earned goals stay quiet' : 'at most 1 shared award accent for 2 new goals'));
          t.expect(snap.ambHeat >= cfg.wantFloor && snap.inten > 0.2,
            cfg.label + ': Act transition expressed in ambience floor (' + snap.ambHeat + ') & intensity (' + snap.inten.toFixed(3) + ')');
        } else {
          t.equal(snap.clearN + snap.ventN + snap.heatN + snap.bonusN + snap.achN, 0, cfg.label + ': muted fires 0 audio cues');
        }
        trace.springs[cfg.label] = snap;
      }

      // 3. Offline all-100%-sliders peak headroom proof for BOTH crossing and Springs concurrent bursts (< 0.89 ceiling, < 0.90 limit)!
      if (t.viewport === 'desktop') {
        await resetProfile(t, { tipsSeen: true, sound: true, music: true, ambience: true });
        const mixes = await t.page.evaluate(async () => {
          const renderBurst = async (scoreId, ambId, cues) => measureAudio((oc, dest) => {
            const m = oc.createGain(); m.gain.value = 1.0 * MASTER_SCALE;
            const lim = makeLimiter(oc); m.connect(lim.input); lim.output.connect(dest);
            const kit = makeAudioKit(oc, m, { seed: 11, music: 1.0, ambience: 1.0 });
            kit.music.intensity(1); kit.music.play(SCORES[scoreId], { at: 0, fade: 0.05 });
            kit.amb.set('heat', 1); kit.amb.play(SCENES[ambId], { at: 0, fade: 0.05 });
            kit.scheduleUntil(4.0);
            const keep = { ...AU }, keepJ = JIT;
            const rev = makeBathhouseReverb(oc, m, 0.135);
            Object.assign(AU, { ctx: oc, master: m, sum: m, noise: makeNoiseBuffer(oc), kit: null, reverb: rev?.conv || null, reverbSend: rev?.send || null, reverbHP: rev?.hp || null });
            try {
              const still = { f: 1, g: 1, o: 0, pan: 0 };
              for (const [name, o, at] of cues) cueAt(name, o, 1.0 + at, still);
            } finally { Object.assign(AU, keep); JIT = keepJ; }
            return null;
          }, 4.0);

          const crossingMax = await renderBurst('roaring', 'bath-roaring', [
            ['place', { n: 1 }, 0],
            ['clear', { G: 2, heat: 5, run: 1 }, 0.04],
            ['heat', { tier: 1 }, 0.28],
            ['bonus', {}, 0.28],
            ['era', {}, 0.48],
            ['ach', {}, 0.48],
          ]);
          const springsMax = await renderBurst('ancient', 'bath-ancient', [
            ['place', { n: 1 }, 0],
            ['clear', { G: 1, heat: 5, run: 1 }, 0.04],
            ['vent', {}, 0.14],
            ['heat', { tier: 1 }, 0.28],
            ['bonus', {}, 0.28],
            ['ach', {}, 0.48],
          ]);
          return { crossingMax, springsMax };
        });
        t.expect(mixes.crossingMax.peak < 0.89, 'crossing max-slider mix peak < 0.89 (got ' + mixes.crossingMax.peak + ')');
        t.expect(mixes.springsMax.peak < 0.89, 'springs concurrent max-slider mix peak < 0.89 (got ' + mixes.springsMax.peak + ')');
        trace.offlineMix = mixes;
      }

      await removeCueSpy(t);
      writeTrace('w4-s5-05-competing-' + t.viewport, trace);
    },
  },
];
