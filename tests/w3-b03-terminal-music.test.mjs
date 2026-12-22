// WF-7 Wave 3, Batch W3-B03 — W4-S5-01 (merged W4-S1-15):
// Decisive placement immediately takes musical ownership on terminal resolution (loss,
// Springs 47-vent win, Trail solve across full/reduced/skipped waits), retires all
// active/pending/retiring gameplay handles and sends by the +300 ms outcome tag, routes
// loss cue & pad strictly to A natural minor (tonic, fifth, minor third), keeps win in C
// with active music, binds best/card rewards to visible card reveals without replay on
// navigation/portal return, and cleanly restores prior era/pressure on Post-Loss Undo.
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const EMPTY = () => new Array(81).fill(0);
const checker = () => {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + i % 9) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
};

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

async function waitAudioDelta(t, sec) {
  const start = await t.page.evaluate(() => AU.ctx.currentTime);
  await t.page.waitForFunction(([t0, d]) => AU.ctx && AU.ctx.currentTime >= t0 + d, [start, sec], { timeout: 10000 });
  return t.page.evaluate(() => AU.ctx.currentTime);
}

const setHidden = (t, h) => t.page.evaluate(val => {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => val });
  document.dispatchEvent(new Event('visibilitychange'));
}, h);

const hzToMidiPc = (f) => ((Math.round(69 + 12 * Math.log2(f / 440)) % 12) + 12) % 12;

export const tests = [
  {
    name: 'W4-S5-01 (thermal_audio_decisive_note, sonic-terminal-ownership): checker loss, Springs 47-vent win, and Trail solve take over during game wait across full, reduced & skipped waits with A-minor loss, C-major win, +300 ms dip, and reveal-bound rewards',
    viewports: BOTH,
    async run(t) {
      await unlockAudio(t);
      const trace = { viewport: t.viewport, cases: {} };

      // Helper to capture playCue tones (pre-jitter frequencies), cue times, AU.duck lowest, and music handles.
      await t.page.evaluate(() => {
        if (!window.__origPlayCueW3) window.__origPlayCueW3 = playCue;
        if (!window.__origToneW3) window.__origToneW3 = tone;
        window.__cueEvents = [];
        window.__duckMin = 1;
        window.__duckPoll = setInterval(() => {
          if (AU.duck) window.__duckMin = Math.min(window.__duckMin, AU.duck.gain.value);
        }, 6);
        let curCue = null;
        tone = (f, tt, dur, type = 'sine', vol = 0.25, f2 = null, att = 0.005) => {
          if (curCue) curCue.tones.push({ f: +f.toFixed(2), t: +tt.toFixed(4), type, vol });
          return window.__origToneW3(f, tt, dur, type, vol, f2, att);
        };
        playCue = (name, o, at) => {
          const rec = {
            name,
            at: +at.toFixed(4),
            now: +(AU.ctx ? AU.ctx.currentTime : 0).toFixed(4),
            ahead: +(at - (AU.ctx ? AU.ctx.currentTime : 0)).toFixed(4),
            scene: S.scene,
            over: S.over,
            won: S.won,
            music: AU.kit ? (Object.keys(SCORES).find(k => SCORES[k] === AU.kit.music.score) || null) : null,
            tones: [],
          };
          window.__cueEvents.push(rec);
          const prev = curCue;
          curCue = rec;
          try { return window.__origPlayCueW3(name, o, at); } finally { curCue = prev; }
        };
      });

      const resetSpy = () => t.page.evaluate(() => { window.__cueEvents = []; window.__duckMin = 1; });

      // 1. Classic checker loss in Era 4 (midcentury) across full, reduced, and skipped waits.
      for (const mode of ['full', 'reduced', 'skip']) {
        await t.game('act', 'setting', 'motion', mode === 'reduced' ? 'reduced' : 'full');
        await t.game('newGame', { mode: 'classic', seed: 8 });
        await t.game('setState', {
          board: checker(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: 1700, era: 4, heat: 9, bestHeat: 9, groups: 12, placed: 40, undoLeft: 2,
        });
        await t.game('scene', 'game');
        await waitAudioDelta(t, 0.12);
        const before = await t.game('act', 'audioState');
        t.equal([before.music, before.amb], ['midcentury', 'bath-midcentury'], mode + ': pre-loss plays midcentury');
        await resetSpy();

        const atPlace = await t.page.evaluate((doSkip) => {
          const r = doPlace(0, 0, 1);
          const st = window.__game.act('audioState');
          const handles = AU.kit.music.handles ? AU.kit.music.handles() : null;
          const activeName = handles && handles.active ? (Object.keys(SCORES).find(k => SCORES[k] === handles.active.score) || null) : null;
          if (doSkip) UI.skipEnd = true;
          return { ok: r.ok, over: S.over, scene: S.scene, st, handles, activeName, now: AU.ctx.currentTime };
        }, mode === 'skip');

        t.equal([atPlace.ok, atPlace.over, atPlace.scene], [true, true, 'game'], mode + ': loss resolved during game wait');
        t.equal([atPlace.st.music, atPlace.st.amb, atPlace.st.season, atPlace.st.heat, atPlace.st.inten],
          ['over', 'bath-ancient', 'winter', 0, 0],
          mode + ': loss immediately takes musical ownership with calm bath-ancient winter, heat=0, inten=0');
        t.expect(!!atPlace.handles, mode + ': makeAudioKit exposes handle lifecycle tracking');
        if (atPlace.handles) {
          t.equal(atPlace.activeName, 'over',
            mode + ': active handle is SCORES.over immediately');
          t.expect(atPlace.handles.retiring.every(h => h.retireEnd <= atPlace.now + 0.28),
            mode + ': outgoing midcentury handle retires strictly before +300 ms tag (' + JSON.stringify(atPlace.handles.retiring) + ')');
        }

        // Wait for results card AND for audio clock to pass the +300 ms over tag.
        await t.page.waitForSelector('#sc-over.on', { timeout: 5000 });
        await t.page.waitForFunction(() => {
          const ov = window.__cueEvents.find(e => e.name === 'over');
          return ov && AU.ctx.currentTime > ov.at + 0.12;
        }, null, { timeout: 5000 });

        const post = await t.page.evaluate(() => {
          const ov = window.__cueEvents.find(e => e.name === 'over');
          const st = window.__game.act('audioState');
          const handles = AU.kit.music.handles ? AU.kit.music.handles() : null;
          return {
            overCount: window.__cueEvents.filter(e => e.name === 'over').length,
            ov,
            duckMin: window.__duckMin,
            duckNow: AU.duck.gain.value,
            st,
            handles,
            activeName: handles && handles.active ? Object.keys(SCORES).find(k => SCORES[k] === handles.active.score) : null,
          };
        });

        t.equal(post.overCount, 1, mode + ': exactly one over cue scheduled');
        t.expect(post.ov && post.ov.ahead >= 0.30 && post.ov.ahead < 0.60,
          mode + ': over cue scheduled 0.30..0.60 s ahead (' + (post.ov && post.ov.ahead) + ')');
        t.expect(post.duckMin < 0.6 && post.duckNow > 0.98,
          mode + ': 6 dB tail dip survives ' + mode + ' (min=' + post.duckMin.toFixed(2) + ', now=' + post.duckNow.toFixed(2) + ')');
        t.equal([post.st.music, post.st.amb, post.st.heat, post.st.inten], ['over', 'bath-ancient', 0, 0],
          mode + ': calm over parameters persist on card entry');
        if (post.handles) {
          t.equal(post.handles.retiring.length, 0, mode + ': old midcentury handle fully retired & disconnected by tag');
          t.equal(post.activeName, 'over', mode + ': only SCORES.over remains active on card entry');
        }

        // Check every pre-jitter pitch of the loss cue is strictly in A natural minor {A=9, C=0, E=4}!
        const pcs = [...new Set(post.ov.tones.map(x => hzToMidiPc(x.f)))].sort((a, b) => a - b);
        t.equal(pcs, [0, 4, 9], mode + ': loss phrase & pad use exact A-minor pitch classes {C=0, E=4, A=9} (got ' + JSON.stringify(pcs) + ', freqs=' + JSON.stringify(post.ov.tones.map(x => x.f)) + ')');
        trace.cases['loss_' + mode] = { atPlace, post, pcs };
      }

      // 2. Springs 47-vent victory (new best!) across full (2400 ms wait!) and skipped waits:
      //    SCORES.win takes over immediately on vent 47; win cue resolves to C with music on;
      //    best reward cue NEVER fires prematurely during the 2400 ms board wait — only after #sc-over opens!
      for (const mode of ['full', 'skip']) {
        await t.game('act', 'setting', 'motion', 'full');
        await t.game('newGame', { mode: 'springs', seed: 18 });
        const bWin = EMPTY();
        for (let c = 0; c < 8; c++) bWin[c] = 1;
        bWin[4] = 8;
        bWin[80] = 1;
        await t.game('setState', {
          board: bWin,
          tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
          springs: 46, score: 5000 + (mode === 'skip' ? 2000 : 0), heat: 8, bestHeat: 8, groups: 20, placed: 50,
        });
        await t.game('scene', 'game');
        await waitAudioDelta(t, 0.12);
        await resetSpy();

        const winAtPlace = await t.page.evaluate((doSkip) => {
          const r = doPlace(0, 0, 8);
          const st = window.__game.act('audioState');
          const handles = AU.kit.music.handles ? AU.kit.music.handles() : null;
          if (doSkip) UI.skipEnd = true;
          return { ok: r.ok, over: S.over, won: S.won, scene: S.scene, overIn: window.__game.getState().overIn, st, handles, now: AU.ctx.currentTime };
        }, mode === 'skip');

        t.equal([winAtPlace.ok, winAtPlace.over, winAtPlace.won, winAtPlace.scene], [true, true, true, 'game'],
          'springs_' + mode + ': vent 47 ends run during game wait');
        t.equal([winAtPlace.st.music, winAtPlace.st.amb, winAtPlace.st.heat, winAtPlace.st.inten], ['win', 'bath-ancient', 0, 0],
          'springs_' + mode + ': SCORES.win takes over immediately on vent 47 with heat=0, inten=0');

        if (mode === 'full') {
          // Sample at +1.45 s into the 2.4 s Springs wait: old hardcoded 1300 ms timer would have fired 'best' on the board!
          await waitAudioDelta(t, 1.45);
          const midWait = await t.page.evaluate(() => ({
            scene: S.scene,
            bestCount: window.__cueEvents.filter(e => e.name === 'best').length,
            st: window.__game.act('audioState'),
            retiring: AU.kit.music.handles ? AU.kit.music.handles().retiring.length : -1,
          }));
          t.equal(midWait.scene, 'game', 'springs_full: still on Valley of Vapors celebration wait at +1.45 s');
          t.equal(midWait.bestCount, 0, 'springs_full: best cue does NOT fire prematurely before #sc-over opens');
          t.equal(midWait.retiring, 0, 'springs_full: old gameplay handle already retired during wait');
        }

        await t.page.waitForSelector('#sc-over.on', { timeout: 6000 });
        await t.page.waitForFunction(() => window.__cueEvents.some(e => e.name === 'best'), null, { timeout: 5000 });
        const winPost = await t.page.evaluate(() => {
          const w = window.__cueEvents.find(e => e.name === 'win');
          const b = window.__cueEvents.find(e => e.name === 'best');
          return {
            winCount: window.__cueEvents.filter(e => e.name === 'win').length,
            bestCount: window.__cueEvents.filter(e => e.name === 'best').length,
            w, b,
            st: window.__game.act('audioState'),
          };
        });
        t.equal([winPost.winCount, winPost.bestCount], [1, 1], 'springs_' + mode + ': exactly 1 win cue and 1 reveal-bound best cue');
        t.equal(winPost.b.scene, 'over', 'springs_' + mode + ': best cue fires on visible #sc-over reveal');
        t.expect(winPost.w.ahead >= 0.30 && winPost.w.ahead < 0.60, 'springs_' + mode + ': win cue scheduled 0.30..0.60 s ahead');
        // Win cue resolves to C (MIDI 60 = 261.63 Hz -> pitch class 0) with live music on!
        t.equal(hzToMidiPc(winPost.w.tones[0].f), 0, 'springs_' + mode + ': win cue resolves to C (pc=0, got ' + winPost.w.tones[0].f + ' Hz)');
        trace.cases['springs_' + mode] = { winAtPlace, winPost };
      }

      // 3. Trail solve (Display Spring): SCORES.win takes over immediately during game wait, win resolves to C!
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await waitAudioDelta(t, 0.12);
      await resetSpy();
      const trailPlace = await t.page.evaluate(() => {
        const r = doPlace(0, 8, 3);
        return { ok: r.ok, over: S.over, won: S.won, scene: S.scene, st: window.__game.act('audioState') };
      });
      t.equal([trailPlace.ok, trailPlace.over, trailPlace.won, trailPlace.scene], [true, true, true, 'game'], 'trail solve enters win wait');
      t.equal([trailPlace.st.music, trailPlace.st.amb, trailPlace.st.heat, trailPlace.st.inten], ['win', 'bath-ancient', 0, 0],
        'trail solve takes over with SCORES.win immediately during game wait');
      await t.page.waitForSelector('#sc-win.on', { timeout: 5000 });
      await t.page.waitForFunction(() => window.__cueEvents.some(e => e.name === 'win'), null, { timeout: 4000 });
      const trailWinPost = await t.page.evaluate(() => ({
        win: window.__cueEvents.find(e => e.name === 'win'),
        winCount: window.__cueEvents.filter(e => e.name === 'win').length,
        st: window.__game.act('audioState'),
      }));
      t.equal(trailWinPost.winCount, 1, 'trail solve plays exactly 1 win cue');
      t.equal(hzToMidiPc(trailWinPost.win.tones[0].f), 0, 'trail win cue resolves to C with music on');
      trace.cases.trailWin = { trailPlace, trailWinPost };

      await t.page.evaluate(() => {
        clearInterval(window.__duckPoll);
        playCue = window.__origPlayCueW3;
        tone = window.__origToneW3;
      });
      writeTrace('w4-s5-01-decisive-' + t.viewport, trace);
    },
  },
  {
    name: 'W4-S5-01 (thermal_audio_pending_loss): Classic 149 -> 150 pending frontier followed by 151 loss retires both ancient and pending frontier + sends before +300 ms tag with zero bar resurrection across skip, Undo, mute, and exit',
    viewports: ['desktop'],
    async run(t) {
      await unlockAudio(t);
      const trace = {};

      const setupPendingLoss = async (score = 149, era = 0) => {
        await t.game('act', 'setting', 'motion', 'full');
        await t.game('act', 'setting', 'sound', true);
        await t.game('act', 'setting', 'music', true);
        await t.game('newGame', { mode: 'classic', seed: 14 });
        const b = checker();
        // Open two dry single-cell pockets at (0,1) and (0,3), while leaving all other empty cells isolated
        // so o1 fits at (0,1) and (0,3) and o4 NEVER fits!
        // Note: checker() has (r+c)%2===0 filled, so (0,1) and (0,3) are ALREADY empty!
        // Fill every OTHER empty cell on checker() except (0,1) and (0,3) so placing at (0,1) -> 150 (not over),
        // then placing at (0,3) -> 151 (LOSS because o4 cannot fit anywhere and no empty cells remain)!
        for (let i = 0; i < 81; i++) {
          if (i !== 1 && i !== 3 && b[i] === 0) b[i] = 1 + (i % 6);
        }
        // Clear one interior cell (4,4)? No, keep (0,1) and (0,3) as the ONLY two empty cells,
        // wait: make sure filling (0,1) does NOT clear row 0 or col 1 or pool 0!
        // Wait: if all other cells are filled, filling (0,1) would clear col 1!
        // Instead keep checker() as-is so o4 NEVER fits anywhere on checker(), and give tray [o1, o1, o4]!
        // On pure checker(): placing o1 at (0,1) -> score 149+1=150, tray becomes [null, o1, o4], o1 STILL fits at (0,3) -> NOT OVER!
        // Wait: then placing o1 at (0,3) -> score 150+1=151, tray becomes [null, null, o4], o4 CANNOT fit anywhere -> LOSS!!
        await t.game('setState', {
          board: checker(),
          tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }],
          score, era, heat: 0, bestHeat: 0, groups: 0, placed: 40, undoLeft: 2,
        });
        await t.game('scene', 'game');
        await waitAudioDelta(t, 0.15);
      };

      // 1. Core pending-loss scenario: 149 -> 150 (quantized frontier scheduled >300 ms ahead) -> 151 LOSS before frontier enters!
      await setupPendingLoss();
      const pendingLoss = await t.page.evaluate(() => {
        const origTone = tone, origPlay = playCue;
        const overTones = [], eraHeard = [];
        let inOver = false;
        tone = (f, tt, dur, type = 'sine', vol = 0.25, f2 = null, att = 0.005) => {
          if (inOver) overTones.push(+f.toFixed(2));
          return origTone(f, tt, dur, type, vol, f2, att);
        };
        playCue = (n, o, at) => {
          if (n === 'era') eraHeard.push({ at, now: AU.ctx.currentTime });
          if (n === 'over') {
            inOver = true;
            try { return origPlay(n, o, at); } finally { inOver = false; }
          }
          return origPlay(n, o, at);
        };
        try {
          // Ensure ancient bar boundary is well over 300 ms away (advance/align by reading handles).
          const before150 = AU.kit.music.handles ? AU.kit.music.handles() : null;
          const r1 = doPlace(0, 0, 1); // 149 -> 150 (ancient -> pending frontier!)
          const after150 = {
            score: S.score, era: S.era, over: S.over,
            st: window.__game.act('audioState'),
            handles: AU.kit.music.handles ? AU.kit.music.handles() : null,
            eraCues: AU.eraCues ? AU.eraCues.length : -1,
            now: AU.ctx.currentTime,
          };
          // Immediately before frontier enters, fill (0,3) -> 151 LOSS!
          const r2 = doPlace(1, 0, 3);
          const after151 = {
            score: S.score, over: S.over, won: S.won,
            st: window.__game.act('audioState'),
            handles: AU.kit.music.handles ? AU.kit.music.handles() : null,
            eraCues: AU.eraCues ? AU.eraCues.length : -1,
            now: AU.ctx.currentTime,
          };
          return { r1, r2, before150, after150, after151, overTones, eraHeard };
        } finally {
          tone = origTone;
          playCue = origPlay;
        }
      });

      t.equal([pendingLoss.r1.ok, pendingLoss.after150.score, pendingLoss.after150.over], [true, 150, false],
        '149 -> 150 crosses into Frontier without ending run');
      t.expect(pendingLoss.after150.handles && pendingLoss.after150.handles.pending &&
        pendingLoss.after150.handles.pending.enterAt > pendingLoss.after150.now + 0.02,
        '150 schedules pending Frontier handle ahead of now');
      t.equal([pendingLoss.r2.ok, pendingLoss.after151.score, pendingLoss.after151.over, pendingLoss.after151.won],
        [true, 151, true, false], '150 -> 151 resolves to Classic loss');
      t.equal(pendingLoss.after151.st.music, 'over', '151 loss immediately owns SCORES.over');
      t.equal(pendingLoss.after151.handles.pending, null, 'pending Frontier handle cancelled immediately at 151');
      t.equal(pendingLoss.after151.eraCues, 0, 'pending Frontier era cue cancelled on 151 loss');
      t.expect(pendingLoss.after151.handles.retiring.every(h => h.retireEnd <= pendingLoss.after151.now + 0.28),
        'ancient handle forced to retire strictly before +300 ms tag');
      const lossPcs = [...new Set(pendingLoss.overTones.map(hzToMidiPc))].sort((a, b) => a - b);
      t.equal(lossPcs, [0, 4, 9], '151 loss cue uses exact A-minor pitch classes {C, E, A}');

      // Wait past the old frontier enterAt (+1.35 s) to prove NO pending frontier bar ever resurrects!
      await waitAudioDelta(t, 1.35);
      const afterOldDownbeat = await t.page.evaluate(() => ({
        st: window.__game.act('audioState'),
        handles: AU.kit.music.handles ? AU.kit.music.handles() : null,
      }));
      t.equal([afterOldDownbeat.st.music, afterOldDownbeat.st.soundingMusic, afterOldDownbeat.st.pendingMusic, afterOldDownbeat.handles.retiring.length],
        ['over', 'over', null, 0],
        'past old Frontier downbeat: both earlier parts disconnected, zero pending resurrection, only SCORES.over active');
      trace.corePendingLoss = { pendingLoss, afterOldDownbeat };

      // 2. Pending loss -> immediate Post-Loss Undo -> restores Frontier (score 150, era 1) cleanly, NOT over!
      await setupPendingLoss();
      await t.page.evaluate(() => { doPlace(0, 0, 1); doPlace(1, 0, 3); });
      const undoFromLoss = await t.page.evaluate(() => {
        const u = doUndo();
        return {
          ok: u.ok, score: S.score, era: S.era, over: S.over, scene: S.scene,
          st: window.__game.act('audioState'),
          handles: AU.kit.music.handles ? AU.kit.music.handles() : null,
        };
      });
      t.equal([undoFromLoss.ok, undoFromLoss.score, undoFromLoss.era, undoFromLoss.over], [true, 150, 1, false],
        'Post-Loss Undo from 151 restores score 150 / Era 1 Frontier');
      t.equal([undoFromLoss.st.music, undoFromLoss.st.amb], ['frontier', 'bath-frontier'],
        'Post-Loss Undo restores Frontier music & ambience');
      trace.undoFromLoss = undoFromLoss;

      // 3. Pending loss -> early skip -> destination change (Title) -> cancels end cues & enters Title cleanly.
      await setupPendingLoss();
      await t.page.evaluate(() => { doPlace(0, 0, 1); doPlace(1, 0, 3); UI.skipEnd = true; });
      await t.page.waitForSelector('#sc-over.on', { timeout: 4000 });
      await t.page.click('#b-menu1');
      await t.page.waitForSelector('#sc-title.on', { timeout: 4000 });
      const titleAfterExit = await t.page.evaluate(() => ({
        st: window.__game.act('audioState'),
        endCues: AU.endCues.length,
        endTimers: UI.endTimers.length,
        pending: AU.kit.music.pendingScore,
      }));
      t.equal([titleAfterExit.st.music, titleAfterExit.endCues, titleAfterExit.endTimers, titleAfterExit.pending],
        ['title', 0, 0, null], 'early skip + Title exit leaves Title music with 0 end cues/timers and no pending frontier');
      trace.skipToTitle = titleAfterExit;

      // 4. Pending entrance interrupted by Mute + loss -> Unmute cannot resurrect obsolete Frontier!
      await setupPendingLoss();
      await t.page.evaluate(() => {
        doPlace(0, 0, 1); // schedules pending frontier
        setSetting('music', false); // mute while pending
        doPlace(1, 0, 3); // loss while muted
      });
      await waitAudioDelta(t, 0.35);
      await t.game('act', 'setting', 'music', true);
      await waitAudioDelta(t, 0.35);
      const afterMuteUnmute = await t.page.evaluate(() => ({
        st: window.__game.act('audioState'),
        handles: AU.kit.music.handles ? AU.kit.music.handles() : null,
      }));
      t.equal([afterMuteUnmute.st.music, afterMuteUnmute.st.soundingMusic, afterMuteUnmute.st.pendingMusic],
        ['over', 'over', null], 'unmuting after loss during pending entrance plays SCORES.over, never obsolete Frontier');
      trace.muteUnmute = afterMuteUnmute;

      writeTrace('w4-s5-01-pending-loss', trace);
    },
  },
  {
    name: 'W4-S5-01 (tb-w4s2-ending-key, ceramic-finish-once): immediate exits cancel end cues/timers/haptics, Post-Loss Undo restores exact era & intensity once, hide/mute never leaks obsolete entrance, and Cards/Portal return never replays ceremony',
    viewports: ['desktop'],
    initScript: () => {
      window.__vibCalls = [];
      Object.defineProperty(Navigator.prototype, 'vibrate', {
        configurable: true,
        value: (p) => { window.__vibCalls.push(p); return true; },
      });
    },
    async run(t) {
      await unlockAudio(t);
      const trace = {};

      // 1. New-best Classic loss -> skip -> immediate detour to Fact cards -> Back returns to #sc-over with ZERO ceremony replay!
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('newGame', { mode: 'classic', seed: 9 });
      await t.game('setState', {
        board: checker(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 900, era: 3, heat: 8, bestHeat: 8, groups: 30, placed: 40, undoLeft: 2,
      });
      await t.game('scene', 'game');
      await waitAudioDelta(t, 0.12);
      const preInten = (await t.game('act', 'audioState')).inten;
      t.expect(preInten > 0.1, 'pre-loss Era 3 board has active intensity (' + preInten.toFixed(3) + ')');

      await t.game('act', 'clearCues');
      await t.page.evaluate(() => { UI.newEras = ['Roaring Spa Town']; doPlace(0, 0, 1); UI.skipEnd = true; });
      await t.page.waitForSelector('#sc-over.on', { timeout: 4000 });
      // Immediately exit to Fact cards via award link BEFORE best/card timers fire!
      const hasAwardLink = await t.page.locator('#ov-stats button.stat-link').count();
      t.expect(hasAwardLink >= 1, 'Game Over exposes earned award link to Fact cards');
      await t.page.locator('#ov-stats button.stat-link').first().click();
      await t.page.waitForSelector('#sc-cards.on', { timeout: 4000 });
      const onCardsExit = await t.page.evaluate(() => ({
        endCues: AU.endCues.length,
        endTimers: UI.endTimers.length,
        music: window.__game.act('audioState').music,
      }));
      t.equal([onCardsExit.endCues, onCardsExit.endTimers], [0, 0], 'exiting #sc-over to Fact cards cancels all end cues and reward timers');

      // Return via Back to #sc-over: must NOT replay over/best/card cues!
      await t.game('act', 'clearCues');
      await t.page.click('#sc-cards [data-back]');
      await t.page.waitForSelector('#sc-over.on', { timeout: 4000 });
      await waitAudioDelta(t, 0.9);
      const afterCardsBack = await t.page.evaluate(() => ({
        cues: window.__game.act('cues'),
        heard: window.__game.act('heardCues'),
        st: window.__game.act('audioState'),
      }));
      t.equal(afterCardsBack.cues.filter(c => ['over', 'win', 'best', 'card'].includes(c)), [],
        'returning from Fact cards to #sc-over replays zero end/reward cues');
      t.equal(afterCardsBack.st.music, 'over', 'returning to #sc-over restores SCORES.over calmly');

      // 2. Post-Loss Undo from #sc-over restores Roaring (Era 3) and its real pressure ONCE!
      await t.game('act', 'clearCues');
      await t.page.click('#b-ovundo');
      await t.page.waitForFunction(() => S.scene === 'game' && !S.over, null, { timeout: 4000 });
      const afterUndo = await t.game('act', 'audioState');
      t.equal([afterUndo.music, afterUndo.amb], ['roaring', 'bath-roaring'], 'Post-Loss Undo restores Era 3 Roaring music & ambience');
      t.expect(afterUndo.inten > 0.1 && afterUndo.heat > 0.5,
        'Post-Loss Undo restores live board intensity and heat (' + afterUndo.inten.toFixed(3) + ', ' + afterUndo.heat.toFixed(3) + ')');
      trace.undoAndCards = { preInten, onCardsExit, afterCardsBack, afterUndo };

      // 3. First Trail solve -> early exit to #sc-trail cancels all pending star/card/haptic timers!
      await t.page.evaluate(() => { SAVE.trail.done = []; SAVE.trail.stars = {}; persist(); window.__vibCalls.length = 0; });
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'clearCues');
      await t.page.evaluate(() => { doPlace(0, 8, 3); UI.skipEnd = true; });
      await t.page.waitForSelector('#sc-win.on', { timeout: 4000 });
      await t.page.click('#b-trail2');
      await t.page.waitForSelector('#sc-trail.on', { timeout: 4000 });
      await waitAudioDelta(t, 0.9);
      const afterTrailExit = await t.page.evaluate(() => ({
        endCues: AU.endCues.length,
        endTimers: UI.endTimers.length,
        cardCount: window.__game.act('cues').filter(c => c === 'card').length,
        st: window.__game.act('audioState'),
      }));
      t.equal([afterTrailExit.endCues, afterTrailExit.endTimers, afterTrailExit.cardCount, afterTrailExit.st.music],
        [0, 0, 0, 'title'], 'early exit from #sc-win to #sc-trail cancels star/card timers and switches cleanly to title');

      // 4. Hidden tab during terminal wait cancels end cues/haptics and returning visible does not resurrect an obsolete entrance!
      await t.game('newGame', { mode: 'classic', seed: 11 });
      await t.game('setState', {
        board: checker(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 480, era: 2, heat: 3, placed: 40, undoLeft: 1,
      });
      await t.game('scene', 'game');
      await t.page.evaluate(() => { window.__vibCalls.length = 0; doPlace(0, 0, 1); });
      await setHidden(t, true);
      await t.page.waitForFunction(() => AU.ctx.state === 'suspended', null, { timeout: 3000 });
      const hiddenSnap = await t.page.evaluate(() => ({
        endCues: AU.endCues.length,
        endTimers: UI.endTimers.length,
        pending: AU.kit.music.pendingScore,
      }));
      t.equal([hiddenSnap.endCues, hiddenSnap.endTimers, hiddenSnap.pending], [0, 0, null],
        'hiding tab during terminal wait cancels end cues, timers, and pending entrances');
      await setHidden(t, false);
      await t.page.waitForFunction(() => AU.ctx.state === 'running', null, { timeout: 4000 });
      const visibleBack = await t.game('act', 'audioState');
      t.equal([visibleBack.music, visibleBack.pendingMusic], ['over', null],
        'returning from hide keeps SCORES.over cleanly with zero obsolete entrance');
      trace.trailAndHide = { afterTrailExit, hiddenSnap, visibleBack };

      writeTrace('w4-s5-01-ending-lifecycle', trace);
    },
  },
];
