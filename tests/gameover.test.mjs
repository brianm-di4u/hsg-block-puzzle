// M2: no-moves cue, game over summary, undo budget, high scores and blocked storage (AC11–AC13, AC17)
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const EMPTY = () => new Array(81).fill(0);
const checker = () => { const b = EMPTY(); for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + i % 9) % 2 === 0) b[i] = 1 + (i % 6); return b; };

export const tests = [
  {
    name: 'no fit ends game',
    async run(t) {
      await t.seed(8);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: checker(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, bestHeat: 7, groups: 12, placed: 40 });
      await t.game('act', 'hideToast');
      let s = await t.state();
      t.equal(s.fits, [true, false, false], 'only the single tile fits');
      t.equal(s.over, false, 'game continues while one piece fits');
      await t.shot('20-no-moves-dim');
      await t.game('act', 'place', 0, 0, 1);
      s = await t.state();
      t.equal(s.over, true, 'game over when nothing fits');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 4000 });
      const txt = await t.page.textContent('#sc-over');
      t.expect(/No room left/.test(txt), 'summary title');
      t.expect(/481/.test(txt), 'summary shows score');
      t.expect(/Groups cleared/.test(txt) && /Hottest water/.test(txt), 'summary shows stats');
      t.expect(/New best/.test(txt), 'new best flagged');
      await t.checkLayout();
      await t.shot('21-game-over');
      const u = await t.game('act', 'undo');   // S1-02: a lost game keeps its last move to take back
      t.expect(u.ok, 'the move that ended the game can be undone');
      t.equal((await t.state()).over, false, 'and the game is on again');
    },
  },
  {
    name: 'undo budget',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'setting', 'undo', 1);
      await t.seed(4);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }], score: 0 });
      await t.game('act', 'place', 0, 0, 0);
      let s = await t.state();
      t.equal(s.score, 1, 'scored');
      let u = await t.game('act', 'undo');
      t.expect(u.ok, 'first undo works');
      s = await t.state();
      t.equal(s.score, 0, 'score restored');
      t.equal(s.board[0], 0, 'board restored');
      t.expect(s.tray[0] && s.tray[0].id === 'o1', 'tray restored');
      await t.game('act', 'place', 0, 0, 0);
      u = await t.game('act', 'undo');
      t.expect(!u.ok, 'second undo in the same round refused');
      await t.game('act', 'setting', 'undo', 0);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }] });
      await t.game('act', 'place', 0, 4, 4);
      u = await t.game('act', 'undo');
      t.expect(!u.ok, 'undo disabled with setting 0');
      await t.game('act', 'setting', 'undo', 3);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }] });
      await t.game('act', 'place', 0, 4, 4); t.expect((await t.game('act', 'undo')).ok, 'undo 1 of 3');
      await t.game('act', 'place', 0, 4, 4); t.expect((await t.game('act', 'undo')).ok, 'undo 2 of 3');
      await t.game('act', 'place', 0, 4, 4); t.expect((await t.game('act', 'undo')).ok, 'undo 3 of 3');
      await t.game('act', 'place', 0, 4, 4); t.expect(!(await t.game('act', 'undo')).ok, 'fourth refused');
      await t.game('act', 'setting', 'undo', 1);
    },
  },
  {
    name: 'best persists and storage can be blocked',
    viewports: ['desktop'],
    async run(t) {
      await t.seed(8);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: checker(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 777 });
      await t.game('act', 'place', 0, 0, 1);
      await t.page.reload();
      await t.page.waitForFunction(() => !!window.__game);
      const save = await t.game('act', 'save');
      t.equal(save.best.classic, 778, 'best survives reload');
      await t.page.addInitScript(() => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('storage blocked'); } }); });
      await t.page.reload();
      await t.page.waitForFunction(() => !!window.__game);
      await t.game('newGame', { mode: 'classic' });
      const s = await t.state();
      t.equal(s.scene, 'game', 'game runs without storage');
      const L = await t.game('layout');
      t.expect(!!L.board, 'layout ok');
    },
  },
  {
    name: 'W6-P-N02 post-loss undo rolls back provisional SAVE.best and keeps New best! and deltas honest',
    viewports: ['desktop'],
    async run(t) {
      const KEY = 'hs-thermal-blocks-v1';
      // Board filled except a 3-cell horizontal gap at (0,0..2) plus 9 isolated 1-cell holes (1 per row, col, and 3x3 pool) preventing any clear.
      const twoLossBoard = () => {
        const b = new Array(81).fill(1);
        for (const [r, c] of [[0, 0], [0, 1], [0, 2], [0, 8], [1, 4], [2, 2], [3, 1], [4, 5], [5, 7], [6, 0], [7, 3], [8, 6]]) b[r * 9 + c] = 0;
        return b;
      };
      await t.page.evaluate(k => {
        const cur = JSON.parse(localStorage.getItem(k) || '{"v":1}');
        cur.v = 1;
        cur.settings = Object.assign(cur.settings || {}, { tipsSeen: true, undo: 3 });
        cur.best = Object.assign(cur.best || {}, { classic: 500, springs: 0, daily: {} });
        cur.resume = null;
        localStorage.setItem(k, JSON.stringify(cur));
      }, KEY);
      await t.reload();
      await t.seed(8);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: twoLossBoard(), tray: [{ id: 'i3h' }, { id: 'i2h' }, { id: 'o9' }], score: 618, heat: 0, bestHeat: 0, groups: 10, placed: 30, undoLeft: 3 });
      // First losing timeline: place i3h (+3 => 621), beating priorBest 500 by 121.
      const r1 = await t.game('act', 'place', 0, 0, 0);
      t.expect(r1.ok && r1.G === 0, 'i3h placed without clear');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
      // W6-P-N01: reversible loss defers persisting 621 until Undo is declined while celebrating New best!
      t.equal((await t.game('act', 'save')).best.classic, 500, 'reversible loss defers persisting 621 while undoLeft>0');
      t.equal((await t.page.textContent('#ov-new')).trim(), 'New best!', 'first loss shows New best!');
      // Post-Loss Undo keeps SAVE.best cleanly at 500 in memory and localStorage.
      await t.page.click('#b-ovundo');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'game', null, { timeout: 5000 });
      const storedAfterUndo = await t.page.evaluate(k => JSON.parse(localStorage.getItem(k)).best.classic, KEY);
      t.equal(storedAfterUndo, 500, 'localStorage best stays at priorBest 500 after Post-Loss Undo');
      t.equal((await t.game('act', 'save')).best.classic, 500, 'in-memory SAVE.best stays at 500');
      // Alternative losing timeline: place i2h (+2 => 620), still beating true priorBest 500 by 120.
      const r2 = await t.game('act', 'place', 1, 0, 0);
      t.expect(r2.ok && r2.G === 0, 'i2h placed without clear');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
      t.equal((await t.page.textContent('#ov-new')).trim(), 'New best!', 'rescued 620 still celebrates New best!');
      t.expect((await t.page.getAttribute('#ov-new', 'class')).includes('hit'), '#ov-new carries .hit class');
      const statsText = await t.page.textContent('#ov-stats');
      t.expect(/Best beaten by\s*120 points/.test(statsText), 'delta compares against true priorBest 500 (+120): ' + statsText);
      t.equal((await t.page.evaluate(k => JSON.parse(localStorage.getItem(k)).best.classic, KEY)), 500, 'reversible 620 stays deferred while undoLeft>0');
      // Second undo + quit must not leave undone 620 poisoned in localStorage.
      await t.page.click('#b-ovundo');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'game', null, { timeout: 5000 });
      await t.game('scene', 'title');
      t.equal((await t.page.evaluate(k => JSON.parse(localStorage.getItem(k)).best.classic, KEY)), 500, 'quitting after Post-Loss Undo keeps career best at 500');
    },
  },
  {
    name: 'W6-P-N03 end-wait pause soft-lock guard, pagehide {over:true} guard, and cross-mode Continue hintRound',
    viewports: ['desktop'],
    async run(t) {
      const KEY = 'hs-thermal-blocks-v1';
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.seed(8);
      await t.game('newGame', { mode: 'classic' });
      // Save a live Classic run first, then trigger a losing move and fire pagehide + pause attempts during end-wait.
      await t.game('setState', { board: checker(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 200, placed: 12, undoLeft: 1 });
      await t.game('act', 'place', 0, 0, 1);
      const duringWait = await t.page.evaluate(k => {
        const pauseDis = document.getElementById('b-pause').disabled;
        const pScene = window.__game.act('pause');
        window.dispatchEvent(new Event('pagehide'));
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
        document.dispatchEvent(new Event('visibilitychange'));
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
        const raw = JSON.parse(localStorage.getItem(k) || 'null');
        return { pauseDis, pScene, resume: raw && raw.resume, over: window.__game.getState().over };
      }, KEY);
      t.equal(duringWait.over, true, 'game is over during end-wait');
      t.equal(duringWait.pauseDis, true, '#b-pause is disabled during end-wait');
      t.equal(duringWait.pScene, 'game', 'pauseGame() is a no-op during end-wait');
      t.equal(duringWait.resume, null, 'pagehide/visibilitychange during end-wait never writes {over:true}');
      // Even if a non-game scene opens while UI.overAt is pending, returning to game still shows #sc-over (no soft-lock).
      await t.game('scene', 'settings');
      await t.page.waitForTimeout(700);
      await t.game('scene', 'game');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 4000 });
      t.expect(await t.page.isVisible('#sc-over'), 'results modal still opens cleanly after returning from overlay');
      // Cross-mode Continue hintRound independence: Daily Round-1 Hint must not disable Classic Round-1 Hint.
      await t.seed(15);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }], round: 1 });
      await t.game('act', 'place', 0, 4, 4);
      await t.game('scene', 'title');
      await t.game('newGame', { mode: 'daily', date: '2026-11-20' });
      t.equal((await t.game('act', 'hint')).ok, true, 'Daily Round-1 hint succeeds');
      await t.game('scene', 'title');
      await t.page.click('#b-continue');
      t.equal((await t.state()).mode, 'classic', 'continued Classic run');
      t.expect(!(await t.page.isDisabled('#b-hint')), '#b-hint is enabled on resumed Classic run');
      t.equal((await t.game('act', 'hint')).ok, true, 'Classic Round-1 hint succeeds independently');
      // Now that Classic used its Round-1 hint, reloading and continuing keeps Round-1 hint spent.
      await t.reload();
      await t.page.click('#b-continue');
      t.expect(await t.page.isDisabled('#b-hint'), 'spent Classic Round-1 hint stays spent after reload');
      t.equal((await t.game('act', 'hint')).ok, false, 'cannot bypass per-tray hint via reload');
    },
  },
  {
    name: 'W6-S6-02 unified rv>1 write-lock, validResume hardening, 4-mode non-colliding resumes, and z-index:40 critical alerts',
    viewports: ['desktop'],
    async run(t) {
      const KEY = 'hs-thermal-blocks-v1', RUN = 'hs-thermal-blocks-v1-run';
      await t.game('act', 'setting', 'tipsSeen', true);
      // 1. Hardened validResume() rejects {over:true}, all-null trays, invalid diff, and invalid undosUsed with z-index:40 alert.
      await t.seed(10);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }] });
      await t.game('act', 'place', 0, 0, 0);
      const validSave = await t.page.evaluate(k => JSON.parse(localStorage.getItem(k)), KEY);
      for (const [label, mut] of [
        ['over:true', r => { r.over = true; }],
        ['all-null tray', r => { r.tray = [null, null, null]; }],
        ['invalid diff', r => { r.diff = 'nightmare'; }],
        ['negative undosUsed', r => { r.undosUsed = -1; }],
      ]) {
        const bad = JSON.parse(JSON.stringify(validSave));
        mut(bad.resume);
        await t.page.evaluate(([k, v]) => localStorage.setItem(k, JSON.stringify(v)), [KEY, bad]);
        await t.reload();
        t.expect(!(await t.page.isVisible('#b-continue')), label + ': rejected and Continue hidden');
        const toastInfo = await t.page.evaluate(() => {
          const el = document.getElementById('toast');
          return { on: el.classList.contains('on'), above: el.classList.contains('above'), z: getComputedStyle(el).zIndex, text: el.textContent };
        });
        t.expect(toastInfo.on && toastInfo.above && toastInfo.z === '40' && /Saved game discarded/.test(toastInfo.text), label + ': badResumeToast visible at z-index:40 (' + JSON.stringify(toastInfo) + ')');
      }
      // 2. 4-mode non-colliding resumes + Trail undoStack preserved + deferred clear before Move 1.
      await t.game('act', 'hideToast');
      await t.game('newGame', { mode: 'classic', seed: 11 });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }] });
      await t.game('act', 'place', 0, 0, 0);
      await t.game('newGame', { mode: 'springs', seed: 12 });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }] });
      await t.game('act', 'place', 0, 1, 1);
      await t.game('newGame', { mode: 'daily', date: '2026-11-20' });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }] });
      await t.game('act', 'place', 0, 2, 2);
      await t.game('newGame', { mode: 'trail', level: 'hale-bathhouse' });
      let ts = await t.state();
      const o1Idx = ts.tray.findIndex(x => x && x.id === 'o1');
      t.expect((await t.game('act', 'place', o1Idx, 0, 0)).ok, 'placed first Trail piece');
      // Opening another Trail level with resume:true without placing must NOT wipe saved hale-bathhouse.
      await t.game('newGame', { mode: 'trail', level: 'display-spring', resume: true });
      await t.game('scene', 'title');
      await t.reload();
      const slots = await t.page.evaluate(([k, rk]) => ({ save: JSON.parse(localStorage.getItem(k)), run: JSON.parse(localStorage.getItem(rk)) }), [KEY, RUN]);
      t.expect(slots.save.resume && slots.save.resume.mode === 'classic', 'Classic preserved in SAVE.resume');
      t.expect(slots.run && slots.run.springs && slots.run.springs.state.mode === 'springs', 'Springs preserved in RUN_KEY.springs');
      t.expect(slots.run && slots.run.daily && slots.run.daily.key === '2026-11-20', 'Daily preserved in RUN_KEY.daily');
      t.expect(slots.run && slots.run.trail && slots.run.trail.key === 'hale-bathhouse', 'Trail hale-bathhouse preserved across peek at display-spring');
      // Resuming Trail preserves its compact undoStack so pre-reload moves can still be undone.
      await t.game('newGame', { mode: 'trail', level: 'hale-bathhouse', resume: true });
      const undoRes = await t.game('act', 'undo');
      t.equal(undoRes.ok, true, 'Trail undoStack survived reload and undo succeeded');
      t.equal((await t.state()).undosUsed, 1, 'Trail undo increments undosUsed');
      // 3. Protected z-index:40 cross-tab conflict alert survives #b-quit -> showScene('title').
      await t.game('newGame', { mode: 'classic', seed: 20 });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }] });
      await t.game('act', 'place', 0, 0, 0);
      await t.page.evaluate(k => {
        const s = JSON.parse(localStorage.getItem(k));
        s.resumeRevision = 'other-tab-rev';
        localStorage.setItem(k, JSON.stringify(s));
      }, KEY);
      await t.page.click('#b-pause');
      await t.page.click('#b-quit');
      t.expect(await t.page.isVisible('#sc-confirm') && /Stay/.test(await t.page.textContent('#cf-no')),
        'a failed Save & Menu offers to stay before returning to title');
      await t.page.click('#cf-yes');
      const quitToast = await t.page.evaluate(() => {
        const el = document.getElementById('toast');
        return { scene: window.__game.getState().scene, on: el.classList.contains('on'), above: el.classList.contains('above'), z: getComputedStyle(el).zIndex, text: el.textContent };
      });
      t.expect(quitToast.scene === 'title' && quitToast.on && quitToast.above && quitToast.z === '40' && /another tab/.test(quitToast.text), 'cross-tab conflict alert survives #b-quit at z-index:40 (' + JSON.stringify(quitToast) + ')');
      // 4. Unified rv>1 write-lock: RUN_KEY at rv:2 locks BOTH RUN_KEY and STORE_KEY persist() and shows boot notice at z-index:40.
      const baseSave = JSON.stringify({ v: 1, settings: { sound: true, volume: 0.7, tipsSeen: true }, best: { classic: 123, springs: 0, daily: {} }, trail: { done: [], stars: {} }, stats: { games: 1, lines: 2, bestHeat: 1, springs: 0 }, resume: null });
      const futureRun = JSON.stringify({ rv: 2, springs: null, daily: { key: '2026-11-20', state: { future: true } }, trail: null });
      await t.page.evaluate(([k, rk, sv, rn]) => { localStorage.setItem(k, sv); localStorage.setItem(rk, rn); }, [KEY, RUN, baseSave, futureRun]);
      await t.reload();
      await t.page.waitForFunction(() => { const el = document.getElementById('toast'); return el.classList.contains('on') && /not being saved/i.test(el.textContent); }, null, { timeout: 6000 });
      const lockToast = await t.page.evaluate(() => { const el = document.getElementById('toast'); return { above: el.classList.contains('above'), z: getComputedStyle(el).zIndex }; });
      t.expect(lockToast.above && lockToast.z === '40', 'rv>1 boot notice renders at z-index:40');
      await t.game('act', 'setting', 'sound', false);
      await t.game('newGame', { mode: 'classic', seed: 5 });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }] });
      await t.game('act', 'place', 0, 0, 0);
      const afterLock = await t.page.evaluate(([k, rk]) => ({ save: localStorage.getItem(k), run: localStorage.getItem(rk) }), [KEY, RUN]);
      t.equal(afterLock.save, baseSave, 'STORE_KEY stayed byte-for-byte untouched while RUN_KEY has rv>1');
      t.equal(afterLock.run, futureRun, 'RUN_KEY stayed byte-for-byte untouched while rv>1');
    },
  },
  {
    name: 'W6-S3-05 monotonic S.refilledRound blocks infinite Piece-3 Undo refills while keeping deterministic seed parity',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'setting', 'undo', 1);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'classic', seed: 42 });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], round: 1, refilledRound: 1, undoLeft: 1, rng: 42 });
      // Spend Round 1's single undo.
      t.expect((await t.game('act', 'place', 0, 0, 0)).ok, 'place p1');
      t.expect((await t.game('act', 'undo')).ok, 'spend Round 1 undo');
      t.equal((await t.state()).undoLeft, 0, 'Round 1 undo spent');
      // Place all 3 pieces -> crosses into Round 2, refilling undoLeft once.
      t.expect((await t.game('act', 'place', 0, 0, 0)).ok, 'p1');
      t.expect((await t.game('act', 'place', 1, 0, 2)).ok, 'p2');
      t.expect((await t.game('act', 'place', 2, 0, 4)).ok, 'p3 -> deals Round 2');
      const r2First = await t.state();
      t.equal(r2First.round, 2, 'at Round 2');
      t.equal(r2First.refilledRound, 2, 'refilledRound advanced to 2');
      t.equal(r2First.undoLeft, 1, 'undoLeft refilled once for Round 2');
      const r2TrayFirst = r2First.tray.map(x => x.id);
      // Undo Piece 3 back into Round 1: consumes the Round 2 undo, keeping refilledRound = 2.
      t.expect((await t.game('act', 'undo')).ok, 'undo Piece 3 back into Round 1');
      const backR1 = await t.state();
      t.equal(backR1.round, 1, 'back in Round 1');
      t.equal(backR1.undoLeft, 0, 'undoLeft is 0');
      t.equal(backR1.refilledRound, 2, 'refilledRound stays 2 across Undo');
      // Re-place Piece 3: returns to Round 2 with the exact deterministic tray, and MUST NOT refill undoLeft again!
      t.expect((await t.game('act', 'place', 2, 0, 4)).ok, 're-place Piece 3');
      const r2Again = await t.state();
      t.equal(r2Again.round, 2, 'back at Round 2');
      t.equal(r2Again.tray.map(x => x.id), r2TrayFirst, 'deterministic seed parity preserved on re-deal');
      t.equal(r2Again.undoLeft, 0, 'Piece-3 repeat does NOT refill undoLeft');
      t.equal((await t.game('act', 'undo')).ok, false, 'cannot loop Piece-3 Undo infinitely');
      // Also verify setSetting('undo', 3) after reload with placed > 0 does not refill spent mid-round undo.
      await t.reload();
      await t.game('act', 'resumeSaved', 'classic');
      await t.game('act', 'setting', 'undo', 3);
      t.equal((await t.state()).undoLeft, 0, 'changing Undo setting mid-run after resume does not refill spent Undo');
      // Finishing all 3 pieces of Round 2 reaches Round 3 (> refilledRound 2) and refills to the active run's locked undoCap (1, per W6-S3-03); a new run gets 3.
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], round: 2, refilledRound: 2, undoLeft: 0 });
      t.expect((await t.game('act', 'place', 0, 0, 0)).ok, 'r2 p1');
      t.expect((await t.game('act', 'place', 1, 0, 2)).ok, 'r2 p2');
      t.expect((await t.game('act', 'place', 2, 0, 4)).ok, 'r2 p3 -> deals Round 3');
      const r3 = await t.state();
      t.equal(r3.round, 3, 'reached Round 3');
      t.equal(r3.refilledRound, 3, 'refilledRound advanced to 3');
      t.equal(r3.undoLeft, 1, 'undoLeft refilled to active run locked cap (1) on Round 3');
      await t.game('newGame', { mode: 'classic', seed: 18 });
      t.equal((await t.state()).undoLeft, 3, 'subsequent new Classic run receives saved undo=3 setting');
      await t.game('act', 'setting', 'undo', 1);
    },
  },
  {
    name: 'W6-S3-06 incremental Loss-Undo ledger credits post-rescue lines, Boiling, Water Cards & updates recent without double-counting',
    viewports: ['desktop'],
    async run(t) {
      const KEY = 'hs-thermal-blocks-v1';
      await t.game('act', 'setting', 'undo', 3);
      await t.game('act', 'setting', 'tipsSeen', true);
      // Seed lifetime stats at 23 groups (2 away from Water's age: 250 years at 25 groups) and 0 Boiling games.
      await t.page.evaluate(k => {
        const sv = JSON.parse(localStorage.getItem(k));
        sv.stats.games = 5;
        sv.stats.lines = 23;
        sv.stats.bestHeat = 6;
        sv.stats.recent.classic = [300];
        sv.goals = { boiled: 0 };
        localStorage.setItem(k, JSON.stringify(sv));
      }, KEY);
      await t.reload();
      await t.game('newGame', { mode: 'classic', seed: 19 });
      // Provisional loss #1: checkerboard where placing o1 at (0,1) leaves i2h and o9 unplaceable, groups=1, score=620, bestHeat=6.
      await t.game('setState', { board: checker(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o9' }], score: 620, heat: 6, bestHeat: 6, groups: 1, placed: 30, undoLeft: 3 });
      t.expect((await t.game('act', 'place', 0, 0, 1)).ok, 'provisional loss move');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 4000 });
      // W6-P-N01: reversible loss defers ledger commit until Undo is declined or exhausted.
      const mid = await t.game('act', 'save');
      t.equal(mid.stats.games, 5, 'reversible loss defers incrementing games');
      t.equal(mid.stats.lines, 23, 'reversible loss defers crediting lines');
      t.equal(mid.stats.recent.classic, [300], 'reversible loss defers appending to recent');
      t.equal(mid.goals.boiled, 0, 'not Boiling yet');
      // Click Post-Loss Undo -> rescue the run, clear 2 rows hitting heat=12 (Boiling), then lose at a higher score and exit Game Over to commit.
      await t.page.click('#b-ovundo');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'game', null, { timeout: 4000 });
      const b2 = checker();
      for (let c = 0; c < 8; c++) { b2[c] = 1; b2[9 + c] = 2; }
      b2[8] = 0; b2[17] = 0;
      await t.game('setState', { board: b2, tray: [{ id: 'i2v' }, { id: 'o9' }, { id: 'o9' }], score: 620, heat: 10, bestHeat: 10, groups: 1, placed: 30, undoLeft: 2 });
      const clr = await t.game('act', 'place', 0, 0, 8);
      t.expect(clr.ok && clr.G >= 2, 'rescued run clears 2+ groups and reaches Boiling');
      const afterClear = await t.state();
      t.equal(afterClear.heat, 12, 'reached 143F Boiling post-undo');
      t.equal(afterClear.over, true, 'o9 pieces cannot fit on remaining checkerboard -> final loss');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 4000 });
      const ovTxt = await t.page.textContent('#ov-stats');
      t.expect(/Water’s age: 250 years/.test(ovTxt), 'Water Card earned post-undo announced on Game Over: ' + ovTxt);
      // Leave Game Over to Title (declining further Undo) -> commits rescued run cleanly once!
      await t.game('scene', 'title');
      const fin = await t.game('act', 'save');
      t.equal(fin.stats.games, 6, 'rescued run commits as ONE game total (zero double-counting)');
      t.equal(fin.stats.lines, 23 + afterClear.groups, 'ALL post-undo groups credited to lifetime lines (' + fin.stats.lines + ')');
      t.equal(fin.stats.bestHeat, 12, 'post-undo Boiling bestHeat recorded');
      t.equal(fin.goals.boiled, 1, 'post-undo Boiling game credited to SAVE.goals.boiled');
      t.equal(fin.stats.recent.classic, [300, afterClear.score], 'recent.classic records final rescued score once (no duplicate entry)');
      await t.game('act', 'setting', 'undo', 1);
    },
  },
  {
    name: 'W6-S5-01 interrupt state machine: pause clock offsets & sub-menu audio hold, immediate end-wait skip & no steam stall, single cancellable countUp(), end-cue cancel on undo',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'undo', 2);
      await t.game('act', 'audio', 'click');
      await t.page.waitForTimeout(150);

      // 1. Mid-clear Pause records UI.pausedAt, clears UI.sel, freezes & offsets FX/WATER clocks on resume, and keeps AU.kit held across Pause -> Help/Cards/Records.
      await t.game('newGame', { mode: 'classic', seed: 14 });
      const b1 = EMPTY(); for (let c = 0; c < 8; c++) b1[c] = 1; b1[80] = 1;
      await t.game('setState', { board: b1, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 200, heat: 4 });
      await t.game('act', 'select', 1);
      await t.game('act', 'place', 0, 0, 8);
      await t.game('act', 'select', 1);
      const beforePause = await t.page.evaluate(() => ({
        sel: UI.sel,
        fxCount: FX.length,
        t0: FX[0] ? FX[0].t0 : 0,
      }));
      t.equal(beforePause.sel, 1, 'slot selected before pause');
      t.expect(beforePause.fxCount > 0, 'clear FX active before pause');
      await t.game('act', 'pause');
      const whilePaused = await t.page.evaluate(() => ({
        sel: UI.sel,
        pausedAt: UI.pausedAt,
        held: AU.kit ? AU.kit.held : null,
      }));
      t.equal(whilePaused.sel, -1, 'pauseGame() clears UI.sel');
      t.expect(typeof whilePaused.pausedAt === 'number' && whilePaused.pausedAt > 0, 'pauseGame() records UI.pausedAt');
      if (whilePaused.held !== null) t.equal(whilePaused.held, true, 'AU.kit held on Pause');

      // Pause -> Help -> Cards -> Records must keep AU.kit held and UI.pausedAt frozen.
      for (const sub of ['help', 'cards', 'records']) {
        await t.game('scene', sub);
        const subSt = await t.page.evaluate(() => ({ held: AU.kit ? AU.kit.held : null, pausedAt: UI.pausedAt, returnTo: UI.returnTo }));
        t.equal(subSt.returnTo, 'pause', `${sub} preserves returnTo='pause'`);
        t.equal(subSt.pausedAt, whilePaused.pausedAt, `${sub} keeps UI.pausedAt frozen`);
        if (subSt.held !== null) t.equal(subSt.held, true, `AU.kit stays held on Pause -> ${sub}`);
      }
      await t.page.waitForTimeout(260);
      await t.game('scene', 'game');
      const afterResume = await t.page.evaluate(() => ({
        pausedAt: UI.pausedAt,
        fxCount: FX.length,
        t0: FX[0] ? FX[0].t0 : 0,
        held: AU.kit ? AU.kit.held : null,
      }));
      t.equal(afterResume.pausedAt, null, 'resume clears UI.pausedAt');
      t.expect(afterResume.fxCount > 0 && afterResume.t0 >= beforePause.t0 + 200, 'resume offsets FX[].t0 by paused duration');
      if (afterResume.held !== null) t.equal(afterResume.held, false, 'AU.kit releases cleanly on resume');

      // 2. blur & visibilitychange(hidden) clear UI.sel and UI.ghost cleanly.
      await t.game('act', 'select', 1);
      const afterBlur = await t.page.evaluate(() => {
        window.dispatchEvent(new Event('blur'));
        return { sel: UI.sel, ghost: UI.ghost };
      });
      t.equal(afterBlur, { sel: -1, ghost: null }, 'window blur clears UI.sel and UI.ghost');

      // 3. Immediate tap/Enter skip during long Springs win end-wait (2400 ms) opens #sc-over in < 300 ms,
      //    and Escape during end-wait does NOT open #sc-pause.
      await t.game('newGame', { mode: 'springs', seed: 18 });
      const bWin = EMPTY(); for (let c = 0; c < 8; c++) bWin[c] = 1; bWin[4] = 8;
      await t.game('setState', { board: bWin, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], springs: 46, score: 500 });
      const tStart = await t.page.evaluate(() => {
        window.__game.act('place', 0, 0, 8);
        return { over: S.over, overIn: window.__game.getState().overIn, scene: S.scene };
      });
      t.expect(tStart.over && tStart.scene === 'game' && tStart.overIn > 1500, 'Springs win sets ~2400ms ceremony wait (' + tStart.overIn + 'ms)');
      await t.page.keyboard.press('Escape');
      t.equal((await t.state()).scene, 'game', 'Escape during end-wait does not open Pause');
      const skipMs = await t.page.evaluate(() => new Promise(res => {
        const t0 = performance.now();
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        const poll = () => {
          if (S.scene === 'over') res(performance.now() - t0);
          else if (performance.now() - t0 > 1200) res(9999);
          else requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      }));
      t.expect(skipMs < 300, 'Enter immediately skips 2400ms end-wait without waiting for UI.overAt (' + Math.round(skipMs) + 'ms)');

      // 4. Non-skipping clear-loss transitions on UI.overAt (~1050ms) without stalling on 1600ms+ steam FX,
      //    and calls fillOver()/countUp() strictly ONCE with a single cancellable UI.countRaf.
      await t.game('newGame', { mode: 'classic', seed: 22 });
      const bClrLoss = checker();
      for (let c = 0; c < 8; c++) bClrLoss[c] = 1;
      bClrLoss[8] = 0;
      await t.game('setState', { board: bClrLoss, tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }], score: 900, heat: 6, undoLeft: 2 });
      const overFlow = await t.page.evaluate(() => new Promise(res => {
        let countCalls = 0;
        const origCountUp = countUp;
        countUp = (el, to) => { countCalls++; return origCountUp(el, to); };
        const t0 = performance.now();
        window.__game.act('place', 0, 0, 8);
        // Inject a long-lived 4000ms steam puff to prove showEnd() never stalls on trailing steam FX
        addFx({ type: 'steam', x: 200, y: 200, dur: 4000, h: 80, ph: 0, w: 40 });
        const endCuesBefore = AU.endCues.length, endTimersBefore = UI.endTimers.length;
        const poll = () => {
          if (S.scene === 'over') {
            const elapsed = performance.now() - t0;
            const rafActive = UI.countRaf;
            countUp = origCountUp;
            res({ elapsed, countCalls, rafActive, endCuesBefore, endTimersBefore });
          } else if (performance.now() - t0 > 2600) {
            countUp = origCountUp;
            res({ elapsed: 9999, countCalls, rafActive: UI.countRaf, endCuesBefore, endTimersBefore });
          } else requestAnimationFrame(poll);
        };
        requestAnimationFrame(poll);
      }));
      t.expect(overFlow.elapsed >= 950 && overFlow.elapsed < 1800, 'clear-loss opens at ~1050ms without stalling on 4000ms trailing steam (' + Math.round(overFlow.elapsed) + 'ms)');
      t.equal(overFlow.countCalls, 1, 'showEnd() -> showScene("over") invokes fillOver()/countUp() strictly once (no dual rAF race)');
      t.expect(overFlow.rafActive > 0, 'countUp() stores active cancellable UI.countRaf handle');

      // 5. Post-Loss Undo cancels UI.countRaf, clears UI.endTimers & AU.endCues, and spawns 160ms non-blocking undo-lift FX.
      const undoInfo = await t.page.evaluate(() => {
        const res = doUndo();
        const lift = FX.find(f => f.type === 'undo-lift');
        return { ok: res.ok, countRaf: UI.countRaf, endTimers: UI.endTimers.length, endCues: AU.endCues.length, liftDur: lift ? lift.dur : 0 };
      });
      t.equal(undoInfo.ok, true, 'Post-Loss Undo succeeds');
      t.equal(undoInfo.countRaf, 0, 'doUndo() cancels active UI.countRaf');
      t.equal(undoInfo.endTimers, 0, 'doUndo() cancels pending best/card endTimers');
      t.equal(undoInfo.endCues, 0, 'doUndo() cancels active end-cue GainNodes');
      t.equal(undoInfo.liftDur, 160, 'doUndo() spawns non-blocking 160ms undo-lift reverse flight');
      await t.game('act', 'setting', 'undo', 1);
    },
  },
  {
    name: 'W5-P-N01 resume_live_reversal: Classic, Springs and Daily resume reversible first move across direct Continue and reload while keeping Hale Trail reversible',
    async run(t) {
      const p = t.page;
      const KEY = 'hs-thermal-blocks-v1';
      const RUN = 'hs-thermal-blocks-v1-run';
      const DAY = '2026-12-14';
      const mobile = t.viewport === 'mobile';
      const setLocalClock = async () => {
        const ts = await p.evaluate(() => +new Date(2026, 11, 14, 12, 0, 0));
        await p.clock.setFixedTime(ts);
      };
      const snapState = () => ({
        scene: S.scene,
        mode: S.mode,
        diff: S.diff,
        daily: S.daily,
        level: S.level,
        board: S.board.slice(),
        tray: S.tray.map(x => (x ? { id: x.id } : null)),
        score: S.score,
        heat: S.heat,
        placed: S.placed,
        round: S.round,
        rng: S.rng,
        springs: S.springs,
        groups: S.groups,
        undoLeft: S.undoLeft,
        undosUsed: S.undosUsed,
        undoSpent: !!S.undoSpent,
        hintsUsed: S.hintsUsed,
        hintRound: S.hintRound,
        refilledRound: S.refilledRound,
        runId: S.ledger?.id || null,
        stackLen: S.undoStack.length,
        canUndo: canUndo(),
        undoCount: undoCount(),
        btnDisabled: $('b-undo').disabled,
        btnText: $('h-undo').textContent,
        btnAria: $('b-undo').getAttribute('aria-label') || '',
        btnTitle: $('b-undo').title || '',
        live: $('live').textContent || '',
      });
      const firstLegalMove = () => {
        for (let slot = 0; slot < 3; slot++) {
          const piece = S.tray[slot];
          if (!piece) continue;
          for (let i = 0; i < 81; i++) {
            const r = Math.floor(i / 9), c = i % 9;
            if (canPlace(S.board, piece.id, r, c)) {
              const res = doPlace(slot, r, c);
              if (res.ok) return { slot, id: piece.id, r, c, points: res.points, newRound: res.newRound };
            }
          }
        }
        throw new Error('No legal placement available');
      };
      const readStored = mode => {
        if (mode === 'classic') {
          const sv = JSON.parse(localStorage.getItem(STORE_KEY) || 'null');
          return { rev: sv?.resumeRevision || null, state: sv?.resume || null };
        }
        const rn = JSON.parse(localStorage.getItem(RUN_KEY) || 'null');
        const entry = rn?.[mode] || null;
        return { rev: entry?.rev || null, key: entry?.key || null, state: entry?.state || null };
      };
      const saveAndMenu = async () => {
        await p.click('#b-pause');
        await p.waitForSelector('#sc-pause.on');
        t.equal((await p.textContent('#b-quit')).trim(), 'Save & Menu', 'Pause offers Save & Menu for active run');
        await p.click('#b-quit');
        await p.waitForSelector('#sc-title.on');
      };
      const continueFromTitle = async mode => {
        if (mode === 'daily') {
          await p.click('#sc-title [data-mode="daily"]');
        } else {
          const sel = await p.evaluate(m => {
            if (UI.continueMode === m) return '#b-continue';
            if (UI.otherContinueMode === m) return '#b-continue-other';
            return null;
          }, mode);
          t.expect(!!sel, mode + ': direct Continue/Resume control visible on Title');
          await p.click(sel);
        }
        await p.waitForFunction(m => S.scene === 'game' && S.mode === m, mode, { timeout: 5000 });
      };
      const triggerUndoInput = async () => {
        if (mobile) await p.tap('#b-undo');
        else await p.keyboard.press('u');
      };

      await setLocalClock();
      await p.evaluate(() => { showScene('title'); localStorage.clear(); });
      await t.reload();
      await setLocalClock();
      await p.evaluate(() => {
        setSetting('tipsSeen', true);
        setSetting('undo', 1);
        setSetting('difficulty', 'standard');
        setSetting('motion', 'reduced');
        SAVE.trail.done = ['display-spring'];
        SAVE.trail.stars = { 'display-spring': 3 };
        persist();
      });

      // 1. Keep a separate Hale Trail save throughout all scored save/resume/undo cycles.
      await t.game('newGame', { mode: 'trail', level: 'hale-bathhouse' });
      const halePre = await p.evaluate(snapState);
      const haleO1 = halePre.tray.findIndex(x => x && x.id === 'o1');
      t.expect(haleO1 >= 0 && (await t.game('act', 'place', haleO1, 0, 0)).ok, 'Hale Trail first placement succeeds');
      await saveAndMenu();
      const haleRawInitial = await p.evaluate(rk => JSON.stringify(JSON.parse(localStorage.getItem(rk)).trail), RUN);
      t.expect(!!haleRawInitial && haleRawInitial !== 'null', 'Hale Trail save stored in RUN_KEY.trail');

      const trace = { viewport: t.viewport, day: DAY, modes: {}, hale: {} };

      // 2. Classic (seed 321), Springs (seed 321), Daily (2026-12-14): 1 placement -> Save & Menu -> Continue directly -> Save & Menu -> Reload -> Continue -> Undo -> Reload.
      for (const mode of ['classic', 'springs', 'daily']) {
        await p.evaluate(([m, d]) => {
          newGame(m === 'daily' ? { mode: m, date: d } : { mode: m, seed: 321 });
        }, [mode, DAY]);
        const preMove = await p.evaluate(snapState);
        // Compute reference Round-2 tray & RNG by simulating 3 deterministic placements from preMove without mutating live S.
        const mv1 = await p.evaluate(firstLegalMove);
        const postMove = await p.evaluate(snapState);
        t.equal(postMove.placed, 1, mode + ': 1 placement recorded');
        t.equal([postMove.canUndo, postMove.undoLeft, postMove.stackLen], [true, 1, 1], mode + ': reversible immediately after placement');

        await saveAndMenu();
        const storedBeforeUndo = await p.evaluate(readStored, mode);
        t.equal(storedBeforeUndo.state?.undoStack?.length, 1, mode + ': 1 compact snapshot persisted on disk');
        const h0 = storedBeforeUndo.state.undoStack[0];
        t.equal(Object.hasOwn(h0, 'undoStack'), false, mode + ': saved history entry is nonrecursive');
        t.equal([h0.mode, h0.diff, h0.daily, h0.runId],
          [mode, preMove.diff, mode === 'daily' ? DAY : null, preMove.runId],
          mode + ': saved history entry binds mode, diff, date, and private runId');

        // Direct Continue (without reload)
        await continueFromTitle(mode);
        const directResumed = await p.evaluate(snapState);
        t.equal([directResumed.board, directResumed.tray, directResumed.score, directResumed.heat, directResumed.daily, directResumed.rng, directResumed.runId],
          [postMove.board, postMove.tray, postMove.score, postMove.heat, postMove.daily, postMove.rng, postMove.runId],
          mode + ': direct Continue restores exact post-move board, tray, score, heat, date, rng, runId');
        t.equal([directResumed.canUndo, directResumed.stackLen, directResumed.btnDisabled, directResumed.btnText],
          [true, 1, false, '1'],
          mode + ': direct Continue keeps live reversal enabled');

        // For Springs also exercise the alternate newGame({ mode:'springs', resume:true }) restore path explicitly.
        if (mode === 'springs') {
          await p.evaluate(() => newGame({ mode: 'springs', resume: true }));
          const viaNewGame = await p.evaluate(snapState);
          t.equal([viaNewGame.board, viaNewGame.tray, viaNewGame.score, viaNewGame.rng, viaNewGame.canUndo, viaNewGame.stackLen, viaNewGame.btnDisabled],
            [postMove.board, postMove.tray, postMove.score, postMove.rng, true, 1, false],
            'springs: newGame({ resume:true }) path also restores live reversal');
        }

        // Save & Menu -> Reload -> Continue
        await saveAndMenu();
        const revBeforeUndo = (await p.evaluate(readStored, mode)).rev;
        await t.reload();
        await setLocalClock();
        await continueFromTitle(mode);
        const reloadResumed = await p.evaluate(snapState);
        t.equal([reloadResumed.board, reloadResumed.tray, reloadResumed.score, reloadResumed.heat, reloadResumed.daily, reloadResumed.rng, reloadResumed.runId],
          [postMove.board, postMove.tray, postMove.score, postMove.heat, postMove.daily, postMove.rng, postMove.runId],
          mode + ': reload Continue restores exact post-move state');
        t.equal([reloadResumed.canUndo, reloadResumed.stackLen, reloadResumed.btnDisabled, reloadResumed.btnText],
          [true, 1, false, '1'],
          mode + ': reload Continue keeps live reversal enabled');
        t.expect(/Undo \(1 left this round/.test(reloadResumed.btnAria),
          mode + ': enabled Undo control carries truthful accessible label: ' + reloadResumed.btnAria);
        if (mode === 'classic') await t.shot('w3-b09-resumed-classic');
        if (mode === 'daily') await t.shot('w3-b09-resumed-daily');

        // Press U (desktop) or tap #b-undo (mobile) before any new placement
        await triggerUndoInput();
        await p.waitForFunction(() => S.placed === 0 && S.undosUsed === 1 && /Undone\./.test($('live').textContent), null, { timeout: 5000 });
        const afterUndo = await p.evaluate(snapState);
        t.equal([afterUndo.board, afterUndo.tray, afterUndo.score, afterUndo.heat, afterUndo.daily, afterUndo.rng, afterUndo.placed, afterUndo.round, afterUndo.runId],
          [preMove.board, preMove.tray, preMove.score, preMove.heat, preMove.daily, preMove.rng, 0, 1, preMove.runId],
          mode + ': single Undo input restores original board, tray, points, heat, date, draw state, and runId');
        t.equal([afterUndo.undoLeft, afterUndo.undosUsed, afterUndo.undoSpent, afterUndo.stackLen, afterUndo.canUndo, afterUndo.btnDisabled, afterUndo.btnText],
          [0, 1, true, 0, false, true, '0'],
          mode + ': single Undo consumes exactly one allowance and disables button');
        t.expect(/Undone\./.test(afterUndo.live), mode + ': live region announces reversal: ' + afterUndo.live);
        if (mode === 'daily') {
          t.expect(/Pure Soak badge forfeited/.test(afterUndo.live), 'daily: live region announces Pure Soak forfeiture');
        }
        const storedAfterUndo = await p.evaluate(readStored, mode);
        t.expect(!!storedAfterUndo.rev && storedAfterUndo.rev !== revBeforeUndo,
          mode + ': stored revision advanced after Undo (' + revBeforeUndo + ' -> ' + storedAfterUndo.rev + ')');
        if (mode === 'classic') await t.shot('w3-b09-post-undo-classic');

        // Reload again -> restored post-Undo state persists and next deal matches deterministic reference
        await t.reload();
        await setLocalClock();
        await continueFromTitle(mode);
        const afterSecondReload = await p.evaluate(snapState);
        t.equal([afterSecondReload.board, afterSecondReload.tray, afterSecondReload.score, afterSecondReload.heat, afterSecondReload.daily, afterSecondReload.rng, afterSecondReload.placed, afterSecondReload.undoLeft, afterSecondReload.undosUsed, afterSecondReload.canUndo, afterSecondReload.runId],
          [preMove.board, preMove.tray, preMove.score, preMove.heat, preMove.daily, preMove.rng, 0, 0, 1, false, preMove.runId],
          mode + ': restored move-0 state and spent allowance persist across second reload');
        t.equal((await t.game('act', 'undo')).ok, false, mode + ': second Undo refused after reload');

        // Play out Round 1 (3 placements) and compare Round-2 deal with a fresh reference run from preMove!
        const refDeal = await p.evaluate(([pre, m1]) => {
          const g = { ...freshGame(pre.mode), board: pre.board.slice(), tray: pre.tray.map(x => x && { id: x.id }),
            rng: pre.rng, round: pre.round, diff: pre.diff, daily: pre.daily, springs: pre.springs, era: 0 };
          const chosen = [m1];
          const r1 = applyMove(g, m1.slot, m1.r, m1.c);
          if (!r1.ok) throw new Error('ref move 1 failed');
          while (g.round === 1 && !g.over) {
            let moved = false;
            for (let slot = 0; slot < 3 && !moved; slot++) {
              if (!g.tray[slot]) continue;
              for (let i = 0; i < 81 && !moved; i++) {
                const r = Math.floor(i / 9), c = i % 9;
                if (canPlace(g.board, g.tray[slot].id, r, c)) {
                  const res = applyMove(g, slot, r, c);
                  if (res.ok) { chosen.push({ slot, r, c }); moved = true; }
                }
              }
            }
            if (!moved) break;
          }
          return { chosen, round: g.round, tray: g.tray.map(x => x?.id ?? null), rng: g.rng };
        }, [preMove, mv1]);
        for (const m of refDeal.chosen) {
          t.equal((await t.game('act', 'place', m.slot, m.r, m.c)).ok, true, mode + ': replay Round-1 move');
        }
        const liveDeal = await p.evaluate(() => ({ round: S.round, tray: S.tray.map(x => x?.id ?? null), rng: S.rng }));
        t.equal(liveDeal, { round: refDeal.round, tray: refDeal.tray, rng: refDeal.rng },
          mode + ': Round-2 deal and RNG after Undo+reload match deterministic reference verbatim');

        await saveAndMenu();
        trace.modes[mode] = {
          mv1,
          revBeforeUndo,
          revAfterUndo: storedAfterUndo.rev,
          directResumed: { score: directResumed.score, canUndo: directResumed.canUndo, stackLen: directResumed.stackLen, btnText: directResumed.btnText },
          reloadResumed: { score: reloadResumed.score, canUndo: reloadResumed.canUndo, stackLen: reloadResumed.stackLen, btnAria: reloadResumed.btnAria },
          afterUndo: { score: afterUndo.score, placed: afterUndo.placed, undoLeft: afterUndo.undoLeft, undosUsed: afterUndo.undosUsed, live: afterUndo.live },
          afterSecondReload: { score: afterSecondReload.score, placed: afterSecondReload.placed, undoLeft: afterSecondReload.undoLeft, canUndo: afterSecondReload.canUndo },
          liveDeal,
        };
      }

      // 3. Verify Hale Trail save survived untouched and remains reversible!
      const haleRawAfter = await p.evaluate(rk => JSON.stringify(JSON.parse(localStorage.getItem(rk)).trail), RUN);
      t.equal(haleRawAfter, haleRawInitial, 'Hale Trail save stayed byte-for-byte untouched across all scored resumes & Undos');
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      t.equal(await p.isVisible('#b-trail-resume'), true, 'Resume Hale Bathhouse remains visible');
      await p.click('#b-trail-resume');
      await p.waitForFunction(() => S.scene === 'game' && S.mode === 'trail' && S.level === 'hale-bathhouse', null, { timeout: 5000 });
      const haleResumed = await p.evaluate(snapState);
      t.equal([haleResumed.placed, haleResumed.stackLen, haleResumed.canUndo, haleResumed.btnDisabled], [1, 1, true, false],
        'Hale Trail resumes with reversible compact history intact');
      await triggerUndoInput();
      await p.waitForFunction(() => S.placed === 0 && S.undosUsed === 1, null, { timeout: 5000 });
      const haleUndone = await p.evaluate(snapState);
      t.equal([haleUndone.board, haleUndone.tray, haleUndone.placed, haleUndone.undosUsed],
        [halePre.board, halePre.tray, 0, 1],
        'Hale Trail reversal restores original puzzle state');
      trace.hale = { resumed: { placed: haleResumed.placed, stackLen: haleResumed.stackLen }, undone: { placed: haleUndone.placed, undosUsed: haleUndone.undosUsed } };

      await mkdir(t.shotDir, { recursive: true });
      await writeFile(join(t.shotDir, 'w3-b09-live-reversal.json'), JSON.stringify(trace, null, 2));
    },
  },
  {
    name: 'W5-P-N01 resume_bounded_history: Classic 3-undo refill bound, Daily spent Hint, legacy save, and malformed/untrusted history on both restore paths',
    async run(t) {
      const p = t.page;
      const KEY = 'hs-thermal-blocks-v1';
      const RUN = 'hs-thermal-blocks-v1-run';
      const DAY = '2026-12-14';
      const mobile = t.viewport === 'mobile';
      const setLocalClock = async () => {
        const ts = await p.evaluate(() => +new Date(2026, 11, 14, 12, 0, 0));
        await p.clock.setFixedTime(ts);
      };
      const snapState = () => ({
        scene: S.scene,
        mode: S.mode,
        diff: S.diff,
        daily: S.daily,
        board: S.board.slice(),
        tray: S.tray.map(x => (x ? { id: x.id } : null)),
        score: S.score,
        heat: S.heat,
        placed: S.placed,
        round: S.round,
        rng: S.rng,
        undoLeft: S.undoLeft,
        undosUsed: S.undosUsed,
        hintsUsed: S.hintsUsed,
        hintRound: S.hintRound,
        refilledRound: S.refilledRound,
        runId: S.ledger?.id || null,
        stackLen: S.undoStack.length,
        canUndo: canUndo(),
        canHint: hintAvail(),
        undoCount: undoCount(),
        btnDisabled: $('b-undo').disabled,
        btnText: $('h-undo').textContent,
        btnAria: $('b-undo').getAttribute('aria-label') || '',
        btnTitle: $('b-undo').title || '',
        hintDisabled: $('b-hint').disabled,
        live: $('live').textContent || '',
      });
      const firstLegalMove = () => {
        for (let slot = 0; slot < 3; slot++) {
          const piece = S.tray[slot];
          if (!piece) continue;
          for (let i = 0; i < 81; i++) {
            const r = Math.floor(i / 9), c = i % 9;
            if (canPlace(S.board, piece.id, r, c)) {
              const res = doPlace(slot, r, c);
              if (res.ok) return { slot, id: piece.id, r, c };
            }
          }
        }
        throw new Error('No legal placement available');
      };
      const triggerUndoInput = async () => {
        if (mobile) await p.tap('#b-undo');
        else await p.keyboard.press('u');
      };

      const trace = { viewport: t.viewport, classicRefill: {}, dailyHint: {}, legacy: {}, malformed: {} };

      // ---- PART A: Classic with 3 undos and just-refilled Round-2 tray (plus 4th move to prove 3-entry cap) ----
      await setLocalClock();
      await p.evaluate(() => { showScene('title'); localStorage.clear(); });
      await t.reload();
      await setLocalClock();
      await p.evaluate(() => {
        setSetting('tipsSeen', true);
        setSetting('undo', 3);
        setSetting('difficulty', 'relaxed');
        setSetting('motion', 'reduced');
        newGame({ mode: 'classic', seed: 321 });
      });
      const clsStates = [], clsMoves = [];
      for (let step = 0; step < 4; step++) {
        clsStates.push(await p.evaluate(snapState));
        clsMoves.push(await p.evaluate(firstLegalMove));
      }
      const clsAt4 = await p.evaluate(snapState);
      t.equal([clsAt4.placed, clsAt4.round, clsAt4.refilledRound, clsAt4.undoLeft, clsAt4.stackLen],
        [4, 2, 2, 3, 3], 'Classic at 4 placements is in Round 2 with stack strictly bounded to 3');
      const clsRawStack = await p.evaluate(k => JSON.parse(localStorage.getItem(k)).resume.undoStack, KEY);
      t.equal(clsRawStack.length, 3, 'stored Classic undoStack is capped at 3 entries');
      t.equal(clsRawStack.every(e => !Object.hasOwn(e, 'undoStack') && e.mode === 'classic' && e.diff === 'relaxed' && e.daily === null && e.runId === clsAt4.runId),
        true, 'every Classic history entry is nonrecursive and binds mode/diff/daily/runId');

      await p.reload();
      await setLocalClock();
      await p.evaluate(() => { setSetting('undo', 0); setSetting('difficulty', 'master'); });
      await p.click('#b-continue');
      await p.waitForFunction(() => S.scene === 'game' && S.mode === 'classic', null, { timeout: 5000 });
      const clsResumed = await p.evaluate(snapState);
      t.equal([clsResumed.placed, clsResumed.round, clsResumed.refilledRound, clsResumed.undoLeft, clsResumed.diff, clsResumed.stackLen],
        [4, 2, 2, 3, 'relaxed', 3], 'Classic reload keeps bounded 3-entry stack, Relaxed diff, and refill ledger');

      // Reverse all 3 bounded steps (4 -> 3 -> 2 -> 1); cannot reach step 0!
      for (let u = 1; u <= 3; u++) {
        await triggerUndoInput();
        const st = await p.evaluate(snapState);
        const exp = clsStates[4 - u];
        t.equal([st.board, st.tray, st.score, st.placed, st.round, st.rng],
          [exp.board, exp.tray, exp.score, exp.placed, exp.round, exp.rng],
          'Classic bounded Undo ' + u + ' restores exact predecessor ' + (4 - u));
        t.equal([st.undoLeft, st.undosUsed, st.refilledRound], [3 - u, u, 2],
          'Classic bounded Undo ' + u + ' debits once and preserves refilledRound=2');
      }
      t.equal((await t.game('act', 'undo')).ok, false, '4th Undo refused (bounded history & exhausted allowance)');
      // Replay moves 2 and 3 to cross back into Round 2 -> identical Round-2 tray & ZERO extra Undo!
      for (const m of clsMoves.slice(1, 3)) {
        t.equal((await t.game('act', 'place', m.slot, m.r, m.c)).ok, true, 'Classic replay to refill');
      }
      const clsAfterRepeatRefill = await p.evaluate(snapState);
      t.equal([clsAfterRepeatRefill.round, clsAfterRepeatRefill.tray, clsAfterRepeatRefill.rng],
        [clsStates[3].round, clsStates[3].tray, clsStates[3].rng],
        'repeating previously reached Classic refill produces identical Round-2 tray and RNG');
      t.equal([clsAfterRepeatRefill.undoLeft, clsAfterRepeatRefill.refilledRound, clsAfterRepeatRefill.canUndo],
        [0, 2, false],
        'repeating previously reached Classic refill grants zero extra Undo');
      trace.classicRefill = {
        at4: { placed: clsAt4.placed, round: clsAt4.round, stackLen: clsRawStack.length },
        afterRepeatRefill: { round: clsAfterRepeatRefill.round, tray: clsAfterRepeatRefill.tray, undoLeft: clsAfterRepeatRefill.undoLeft, refilledRound: clsAfterRepeatRefill.refilledRound },
      };

      // ---- PART B: Daily (2026-12-14) with spent Hint + refill -> reload -> reverse -> repeat refill ----
      await p.evaluate(() => { showScene('title'); localStorage.clear(); });
      await t.reload();
      await setLocalClock();
      await p.evaluate(d => {
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        newGame({ mode: 'daily', date: d });
      }, DAY);
      await p.click('#b-hint');
      const dailyAfterR1Hint = await p.evaluate(snapState);
      t.equal([dailyAfterR1Hint.hintsUsed, dailyAfterR1Hint.hintRound, dailyAfterR1Hint.canHint, dailyAfterR1Hint.hintDisabled],
        [1, 1, false, true], 'Daily Round-1 Hint spent');
      const dailyMoves = [], dailyPre = [];
      for (let i = 0; i < 3; i++) {
        dailyPre.push(await p.evaluate(snapState));
        dailyMoves.push(await p.evaluate(firstLegalMove));
      }
      const dailyR2 = await p.evaluate(snapState);
      t.equal([dailyR2.round, dailyR2.refilledRound, dailyR2.canHint], [2, 2, true], 'Daily reached Round 2 with fresh Round-2 Hint');
      await p.click('#b-hint');
      const dailyR2HintSpent = await p.evaluate(snapState);
      t.equal([dailyR2HintSpent.hintsUsed, dailyR2HintSpent.hintRound, dailyR2HintSpent.canHint, dailyR2HintSpent.hintDisabled],
        [2, 2, false, true], 'Daily Round-2 Hint spent');

      await t.reload();
      await setLocalClock();
      await p.click('#sc-title [data-mode="daily"]');
      await p.waitForFunction(() => S.scene === 'game' && S.mode === 'daily', null, { timeout: 5000 });
      const dailyResumed = await p.evaluate(snapState);
      t.equal([dailyResumed.daily, dailyResumed.hintsUsed, dailyResumed.hintRound, dailyResumed.canHint, dailyResumed.hintDisabled, dailyResumed.undoLeft, dailyResumed.stackLen],
        [DAY, 2, 2, false, true, 1, 3], 'Daily reload preserves spent Hint, date, and 3-entry history');

      await triggerUndoInput();
      await p.waitForFunction(() => S.round === 1 && S.undosUsed === 1, null, { timeout: 5000 });
      const dailyUndone = await p.evaluate(snapState);
      t.equal([dailyUndone.board, dailyUndone.tray, dailyUndone.rng, dailyUndone.undoLeft, dailyUndone.hintsUsed, dailyUndone.hintRound, dailyUndone.refilledRound, dailyUndone.canHint, dailyUndone.canUndo],
        [dailyPre[2].board, dailyPre[2].tray, dailyPre[2].rng, 0, 2, 2, 2, false, false],
        'Daily reversal restores Round-1 board without refunding spent Hint or allowance');
      t.equal((await t.game('act', 'place', dailyMoves[2].slot, dailyMoves[2].r, dailyMoves[2].c)).ok, true, 'Daily replay into Round 2');
      const dailyRepeat = await p.evaluate(snapState);
      t.equal([dailyRepeat.round, dailyRepeat.tray, dailyRepeat.rng, dailyRepeat.undoLeft, dailyRepeat.hintsUsed, dailyRepeat.hintRound, dailyRepeat.canHint, dailyRepeat.hintDisabled],
        [2, dailyR2.tray, dailyR2.rng, 0, 2, 2, false, true],
        'repeating previously reached Daily refill yields identical tray with zero extra Undo or Hint');
      trace.dailyHint = {
        resumed: { daily: dailyResumed.daily, hintsUsed: dailyResumed.hintsUsed, hintRound: dailyResumed.hintRound, undoLeft: dailyResumed.undoLeft },
        repeat: { round: dailyRepeat.round, undoLeft: dailyRepeat.undoLeft, hintsUsed: dailyRepeat.hintsUsed, canHint: dailyRepeat.canHint },
      };

      // ---- PART C: Supported legacy saves with no history (Classic + Springs + Daily) ----
      const legacyClassicBoard = EMPTY();
      legacyClassicBoard[32] = 2; legacyClassicBoard[41] = 2;
      await p.evaluate(([k, b]) => {
        showScene('title');
        localStorage.clear();
        const sv = {
          v: 1,
          settings: { sound: true, volume: 0.7, motion: 'reduced', patterns: true, undo: 1, bigText: false, theme: 'system', effects: 'full', tapPlace: false, tipsSeen: true },
          best: { classic: 0, springs: 0, daily: {} },
          trail: { done: [] },
          stats: { games: 0, lines: 0, bestHeat: 0, springs: 0 },
          resume: {
            v: 1, mode: 'classic', board: b, tray: [null, { id: 'x5' }, { id: 'o4' }], queue: [],
            score: 2, heat: 0, bestHeat: 0, groups: 0, placed: 1, round: 1, undoLeft: 1, era: 0,
            springs: 0, level: null, goal: null, daily: null, over: false, won: false, rng: 3604793655,
          },
        };
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, legacyClassicBoard]);
      await t.reload();
      await setLocalClock();
      t.equal(await p.isVisible('#b-continue'), true, 'legacy v1 Classic save without undoStack/ledger stays continuable');
      await p.click('#b-continue');
      await p.waitForFunction(() => S.scene === 'game' && S.mode === 'classic', null, { timeout: 5000 });
      const legCls = await p.evaluate(snapState);
      t.equal([legCls.board, legCls.score, legCls.placed, legCls.undoLeft, legCls.stackLen, legCls.canUndo, legCls.btnDisabled, legCls.btnText],
        [legacyClassicBoard, 2, 1, 1, 0, false, true, '0'],
        'legacy Classic opens valid board cleanly with 0 fake undo count and disabled Undo button');
      t.expect(/No saved move history/i.test(legCls.btnAria) && /No saved move history/i.test(legCls.btnTitle),
        'legacy Classic #b-undo explains missing move history: ' + legCls.btnAria);
      await t.shot('w3-b09-legacy-no-history');

      // Pressing U on keyboard speaks truthful unavailable-history explanation, and Board Reader matches.
      await p.waitForFunction(() => liveQueue.length === 0 && committedTurns.length === 0, null, { timeout: 2000 });
      await p.keyboard.press('u');
      await p.waitForFunction(() => liveQueue.length === 0 && committedTurns.length === 0, null, { timeout: 2000 });
      const legAfterU = await p.evaluate(() => ({ live: $('live').textContent, placed: S.placed, undoLeft: S.undoLeft }));
      t.expect(/No saved move history/i.test(legAfterU.live), 'keyboard U announces unavailable history: ' + legAfterU.live);
      t.equal([legAfterU.placed, legAfterU.undoLeft], [1, 1], 'rejected legacy Undo mutates nothing');
      await p.evaluate(() => openBoardReader(cv));
      await p.waitForSelector('#sc-reader.on');
      const legReader = await p.evaluate(() => ({
        supply: $('rd-supply').textContent,
        undoDis: $('rd-undo').disabled,
        undoAria: $('rd-undo').getAttribute('aria-label') || '',
      }));
      t.expect(/no saved move history/i.test(legReader.supply) && legReader.undoDis && /No saved move history/i.test(legReader.undoAria),
        'Board Reader explains unavailable move history cleanly: ' + JSON.stringify(legReader));
      await p.evaluate(() => closeBoardReader(false));

      // Placing a real piece on the legacy board starts new history and enables Undo.
      const legMove = await p.evaluate(firstLegalMove);
      const legAfterMove = await p.evaluate(snapState);
      t.equal([legAfterMove.stackLen, legAfterMove.canUndo, legAfterMove.btnDisabled, legAfterMove.btnText], [1, true, false, '1'],
        'legacy Classic starts real Undo history on next placement');
      t.equal((await t.game('act', 'undo')).ok, true, 'new placement on legacy board is reversible');
      trace.legacy.classic = { opened: { score: legCls.score, btnAria: legCls.btnAria, btnText: legCls.btnText }, afterU: legAfterU, reader: legReader, legMove };

      // ---- PART D: Malformed & untrusted history variants on BOTH restore paths (resumeSaved & newGame({resume:true})) ----
      const mutationKinds = [
        'recursive', 'foreignMode', 'foreignDate', 'foreignRunId', 'missingRunId',
        'foreignDiff', 'badBudgetSnap', 'badRound', 'badBoard', 'badRng', 'tamperedScore', 'nonArray',
      ];

      // Test on Classic (resumeSaved), Springs (newGame resume:true), and Daily (newGame resume:true via UI)
      for (const target of [
        { mode: 'classic', path: 'resumeSaved', diff: 'relaxed', undo: 3 },
        { mode: 'springs', path: 'newGame', diff: 'relaxed', undo: 3 },
        { mode: 'daily', path: 'openDaily', diff: 'standard', undo: 1 },
      ]) {
        await p.evaluate(() => { showScene('title'); localStorage.clear(); });
        await t.reload();
        await setLocalClock();
        await p.evaluate(([mode, diff, undo, d]) => {
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('undo', undo);
          setSetting('difficulty', diff);
          newGame(mode === 'daily' ? { mode, date: d } : { mode, seed: 321 });
        }, [target.mode, target.diff, target.undo, DAY]);
        for (let i = 0; i < 3; i++) await p.evaluate(firstLegalMove);
        const baseline = await p.evaluate(snapState);
        const rawBase = await p.evaluate(([m, k, rk]) => (m === 'classic' ? localStorage.getItem(k) : localStorage.getItem(rk)), [target.mode, KEY, RUN]);
        const checkedKinds = [];

        for (const kind of mutationKinds) {
          await p.evaluate(([m, k, rk, raw, fnSrc]) => {
            showScene('title');
            const obj = JSON.parse(raw);
            const st = m === 'classic' ? obj.resume : obj[m].state;
            // Also inject an oversized outer undoLeft on badBudgetSnap to confirm restore clamps budget to mode max!
            if (fnSrc === 'badBudgetSnap') st.undoLeft = 99;
            if (fnSrc === 'recursive') st.undoStack.at(-1).undoStack = [{}];
            else if (fnSrc === 'foreignMode') st.undoStack.at(-1).mode = m === 'daily' ? 'classic' : 'daily';
            else if (fnSrc === 'foreignDate') st.undoStack.at(-1).daily = m === 'daily' ? '2026-12-13' : '2026-12-14';
            else if (fnSrc === 'foreignRunId') st.undoStack.at(-1).runId = 'foreign-run-id-00000000';
            else if (fnSrc === 'missingRunId') delete st.undoStack.at(-1).runId;
            else if (fnSrc === 'foreignDiff') st.undoStack.at(-1).diff = st.diff === 'master' ? 'relaxed' : 'master';
            else if (fnSrc === 'badBudgetSnap') st.undoStack.at(-1).undoLeft = 99;
            else if (fnSrc === 'badRound') st.undoStack.at(-1).round = 0;
            else if (fnSrc === 'badBoard') st.undoStack.at(-1).board = '9'.repeat(81);
            else if (fnSrc === 'badRng') st.undoStack.at(-1).rng = 0x100000000;
            else if (fnSrc === 'tamperedScore') st.undoStack.at(-1).score += 25;
            else if (fnSrc === 'nonArray') st.undoStack = 'corrupt';
            localStorage.setItem(m === 'classic' ? k : rk, JSON.stringify(obj));
          }, [target.mode, KEY, RUN, rawBase, kind]);

          await t.reload();
          await setLocalClock();
          if (target.path === 'resumeSaved') {
            await p.click('#b-continue');
            await p.waitForFunction(m => S.scene === 'game' && S.mode === m, target.mode, { timeout: 5000 });
          } else if (target.path === 'newGame') {
            await p.evaluate(m => newGame({ mode: m, resume: true }), target.mode);
          } else {
            await p.click('#sc-title [data-mode="daily"]');
            await p.waitForFunction(() => S.scene === 'game' && S.mode === 'daily', null, { timeout: 5000 });
          }

          const opened = await p.evaluate(snapState);
          t.equal([opened.board, opened.tray, opened.score, opened.placed, opened.rng, opened.runId],
            [baseline.board, baseline.tray, baseline.score, baseline.placed, baseline.rng, baseline.runId],
            `${target.mode}/${kind}: valid live board opens unchanged`);
          t.equal([opened.stackLen, opened.canUndo, opened.btnDisabled, opened.btnText], [0, false, true, '0'],
            `${target.mode}/${kind}: untrusted history rejected without creating turns`);
          t.expect(/No saved move history/i.test(opened.btnAria),
            `${target.mode}/${kind}: #b-undo explains unavailable history: ${opened.btnAria}`);
          if (kind === 'badBudgetSnap') {
            t.equal(opened.undoLeft, target.mode === 'daily' ? 1 : 3, `${target.mode}/badBudgetSnap: outer undoLeft clamped to mode max`);
          }
          t.equal((await t.game('act', 'undo')).ok, false, `${target.mode}/${kind}: Undo refused`);
          checkedKinds.push(kind);
        }

        // Also test oversized 5-entry array (capped to 3) and broken middle link (keeps only valid trailing suffix of 1).
        for (const extra of ['overCap5', 'brokenMiddle']) {
          await p.evaluate(([m, k, rk, raw, kind]) => {
            showScene('title');
            const obj = JSON.parse(raw);
            const st = m === 'classic' ? obj.resume : obj[m].state;
            if (kind === 'overCap5') st.undoStack = [st.undoStack[0], st.undoStack[0], ...st.undoStack];
            else st.undoStack[1] = null;
            localStorage.setItem(m === 'classic' ? k : rk, JSON.stringify(obj));
          }, [target.mode, KEY, RUN, rawBase, extra]);
          await t.reload();
          await setLocalClock();
          if (target.path === 'resumeSaved') {
            await p.click('#b-continue');
            await p.waitForFunction(m => S.scene === 'game' && S.mode === m, target.mode, { timeout: 5000 });
          } else if (target.path === 'newGame') {
            await p.evaluate(m => newGame({ mode: m, resume: true }), target.mode);
          } else {
            await p.click('#sc-title [data-mode="daily"]');
            await p.waitForFunction(() => S.scene === 'game' && S.mode === 'daily', null, { timeout: 5000 });
          }
          const opened = await p.evaluate(snapState);
          t.equal(opened.stackLen, extra === 'overCap5' ? 3 : 1,
            `${target.mode}/${extra}: restores bounded valid suffix (${extra === 'overCap5' ? 3 : 1})`);
          checkedKinds.push(extra);
        }

        trace.malformed[target.mode] = { path: target.path, checkedKinds };
      }

      await mkdir(t.shotDir, { recursive: true });
      await writeFile(join(t.shotDir, 'w3-b09-bounded-history.json'), JSON.stringify(trace, null, 2));
    },
  },
];
