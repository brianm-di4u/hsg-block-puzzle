// WF-7 W1-B10 (W6-S6-03 / W6-S3-10 / W6-S3-06): validate live positions & compact history against mode/LEVELS,
// canonical Trail goal recovery, impossible live save decline, known-only Trail star progression & future-lock precedence.
import fs from 'node:fs';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOL = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'tools', 'solutions.json'), 'utf8'));
const RULES = loadRules();
const KEY = 'hs-thermal-blocks-v1';
const RUN = 'hs-thermal-blocks-v1-run';
const RING1 = RULES.LEVELS.slice(0, 12).map(l => l.id);
const RING2 = RULES.LEVELS.slice(12).map(l => l.id);
const PRESSURE = Array.from({ length: 81 }, (_, i) => (i % 2 === 0 ? 1 : 0));

const readRaw = (t, key) => t.page.evaluate(k => localStorage.getItem(k), key);
const readJson = (t, key) => t.page.evaluate(k => JSON.parse(localStorage.getItem(k) || 'null'), key);
const toastInfo = t => t.page.evaluate(() => {
  const el = document.getElementById('toast');
  return { on: el.classList.contains('on'), above: el.classList.contains('above'), z: getComputedStyle(el).zIndex, text: el.textContent };
});
async function writeTrace(t, name, data) {
  await mkdir(t.shotDir, { recursive: true });
  await writeFile(path.join(t.shotDir, name + '.json'), JSON.stringify(data, null, 2));
}

async function seedNeighbors(t) {
  await t.page.evaluate(() => { showScene('title'); localStorage.clear(); });
  await t.reload();
  return t.page.evaluate(() => {
    setSetting('tipsSeen', true);
    setSetting('undo', 1);
    SAVE.best.classic = 1234;
    SAVE.ach['first-soak'] = '2026-12-10';
    SAVE.stats.games = 7;
    SAVE.trail.done = ['display-spring'];
    SAVE.trail.stars = { 'display-spring': 3 };
    persist();
    // Valid Classic save
    newGame({ mode: 'classic', seed: 30 });
    for (let r = 0; r < 9; r++) if (canPlace(S.board, S.tray[0].id, r, 0)) { doPlace(0, r, 0); break; }
    // Valid Springs save
    newGame({ mode: 'springs', seed: 31 });
    for (let r = 0; r < 9; r++) if (canPlace(S.board, S.tray[0].id, r, 0)) { doPlace(0, r, 0); break; }
    // Valid Daily save
    newGame({ mode: 'daily', date: '2026-12-12' });
    for (let r = 0; r < 9; r++) if (canPlace(S.board, S.tray[0].id, r, 0)) { doPlace(0, r, 0); break; }
    // Valid Hale Trail save with 1 real move (so undoStack has sound S0)
    newGame({ mode: 'trail', level: 'hale-bathhouse' });
    const k = S.tray.findIndex(x => x && x.id === 'o1');
    doPlace(k, 0, 0);
    showScene('title');
    return {
      store: JSON.parse(localStorage.getItem(STORE_KEY)),
      runs: JSON.parse(localStorage.getItem(RUN_KEY)),
    };
  });
}

async function playSolution(t, id, undos = 0) {
  const sol = SOL[id].solution;
  await t.game('newGame', { mode: 'trail', level: id });
  for (let u = 0; u < undos; u++) {
    const s = await t.state();
    const [pid, r, c] = sol[0];
    t.expect((await t.game('act', 'place', s.tray.findIndex(x => x && x.id === pid), r, c)).ok, id + ': setup undo move');
    t.expect((await t.game('act', 'undo')).ok, id + ': setup undo ' + (u + 1));
  }
  for (const [pid, r, c] of sol) {
    const s = await t.state();
    const k = s.tray.findIndex(x => x && x.id === pid);
    t.expect(k >= 0 && (await t.game('act', 'place', k, r, c)).ok, id + ': replay ' + pid);
  }
  await t.page.waitForFunction(() => window.__game.getState().scene === 'win', null, { timeout: 5000 });
}

export const tests = [
  {
    name: 'W6-S6-03 tbqa_bad_trail: Hale goal recovery/decline, all-null undo tray isolation, neighbor survival & 24-level invariants',
    async run(t) {
      const trace = { viewport: t.viewport, variants: {} };
      // 1. All 24 authored Trail solutions pass validResume & expandTrailStack at every non-terminal step and fail once goalMet.
      if (t.viewport === 'desktop') {
        const audit = await t.page.evaluate((solMap) => {
          const fails = [];
          let stepsChecked = 0;
          for (const L of LEVELS) {
            const moves = solMap[L.id]?.solution || [];
            const g = setupGame(Object.assign(freshGame('trail'), { rng: 1 }), { level: L.id });
            const stack = [];
            for (let i = 0; i < moves.length; i++) {
              if (!validResume(g, ['trail'])) fails.push(`${L.id}@${i}: validResume rejected live step`);
              const compact = stack.map(compactTrailSnap);
              const expanded = expandTrailStack(g, compact);
              if (expanded.length !== stack.length) fails.push(`${L.id}@${i}: expandTrailStack kept ${expanded.length}/${stack.length}`);
              stepsChecked++;
              stack.push(JSON.parse(JSON.stringify(g)));
              const [pid, r, c] = moves[i];
              const k = g.tray.findIndex(x => x && x.id === pid);
              if (k < 0 || !applyMove(g, k, r, c).ok) { fails.push(`${L.id}@${i}: move failed`); break; }
            }
            if (!g.won) fails.push(`${L.id}: did not win`);
            const forgedLive = { ...g, over: false, won: false, tray: [{ id: L.pieces[L.pieces.length - 1] }, null, null] };
            if (validResume(forgedLive, ['trail'])) fails.push(`${L.id}: already-won board passed validResume`);
          }
          return { levels: LEVELS.length, stepsChecked, fails };
        }, SOL);
        t.equal(audit.fails, [], 'all 24 authored solutions valid before every move and rejected once won (' + audit.stepsChecked + ' steps)');
        trace.solutionsAudit = audit;
      }

      // 2. Unambiguous recovery: Hale with goal: null AND goal absent, plus an all-null undo tray in an otherwise sound history.
      for (const variant of ['null', 'absent']) {
        const base = await seedNeighbors(t);
        const modRuns = structuredClone(base.runs);
        const st = modRuns.trail.state;
        const soundSnap = st.undoStack[0];
        t.expect(soundSnap && soundSnap.t.some(Boolean), variant + ': fixture has sound Hale predecessor');
        const badNullTray = { ...structuredClone(soundSnap), t: [null, null, null] };
        const badUnplayable = { ...structuredClone(soundSnap), b: new Array(81).fill(1) };
        st.undoStack = [badUnplayable, soundSnap, badNullTray];
        if (variant === 'null') st.goal = null;
        else delete st.goal;
        await t.page.evaluate(([rk, runs]) => localStorage.setItem(rk, JSON.stringify(runs)), [RUN, modRuns]);
        await t.reload();

        const bootToast = await toastInfo(t);
        t.expect(!/Saved game discarded/.test(bootToast.text), variant + ': unambiguous Hale goal not discarded on boot');
        await t.page.click('#sc-title [data-go="trail"]');
        t.equal(await t.page.isVisible('#b-trail-resume'), true, variant + ': Resume Hale Bathhouse offered');
        t.equal(await t.page.textContent('#b-trail-resume'), 'Resume Hale Bathhouse', variant + ': exact resume label');
        await t.page.click('#b-trail-resume');
        await t.waitFrames(3);

        const resumed = await t.page.evaluate(() => ({
          scene: S.scene, level: S.level, goal: S.goal, placed: S.placed,
          tray: S.tray, stackLen: S.undoStack.length,
          stackTrays: S.undoStack.map(x => x.t || x.tray.map(p => p?.id ?? null)),
          goalText: goalText(), hudGoal: hudGoal(),
        }));
        t.equal(resumed.scene, 'game', variant + ': Hale opened in game');
        t.equal(resumed.goal, 'stones', variant + ': canonical stones goal recovered');
        t.expect(/Clear the tufa: 12 left/.test(resumed.goalText), variant + ': goalText renders cleanly: ' + resumed.goalText);
        t.equal(resumed.hudGoal, ['Tufa left', 12], variant + ': hudGoal renders cleanly');
        t.equal(resumed.stackLen, 1, variant + ': all-null and unplayable undo snapshots isolated, sound predecessor kept');
        t.equal(resumed.stackTrays, [['o1', 'i2v', 'o4']], variant + ': retained sound predecessor tray');
        if (variant === 'null') await t.shot('w1-b10-hale-recovered');

        // Legal move + Undo twice (must restore resumed then sound S0, never an empty tray).
        const moveRes = await t.game('act', 'place', 1, 7, 2);
        t.equal(moveRes.ok, true, variant + ': legal move succeeds on recovered Hale');
        const undo1 = await t.game('act', 'undo');
        t.equal(undo1.ok, true, variant + ': first undo reverses new move');
        t.equal((await t.state()).placed, 1, variant + ': back to resumed move 1');
        const undo2 = await t.game('act', 'undo');
        t.equal(undo2.ok, true, variant + ': second undo restores sound pre-reload predecessor');
        const afterUndo2 = await t.state();
        t.equal(afterUndo2.placed, 0, variant + ': restored to initial move 0');
        t.equal(afterUndo2.tray.map(x => x?.id ?? null), ['o1', 'i2v', 'o4'], variant + ': non-empty tray restored');
        t.equal(afterUndo2.goal, 'stones', variant + ': canonical goal survives undo');
        t.equal((await t.game('act', 'undo')).ok, false, variant + ': no damaged snapshot left to restore');

        // Neighboring valid modes survive and open cleanly.
        await t.page.click('#b-pause');
        await t.page.click('#b-quit');
        const afterClassic = await t.page.evaluate(() => {
          const runs = readRunStore();
          return { classicScore: SAVE.resume?.score, best: SAVE.best.classic, ach: SAVE.ach['first-soak'], springs: runs?.springs?.state?.score, dailyKey: runs?.daily?.key };
        });
        t.equal(afterClassic, {
          classicScore: base.store.resume.score,
          best: 1234,
          ach: '2026-12-10',
          springs: base.runs.springs.state.score,
          dailyKey: '2026-12-12',
        }, variant + ': all neighboring saves and records survived');
        await t.game('act', 'resumeSaved', 'classic');
        t.equal((await t.state()).mode, 'classic', variant + ': valid Classic resumes cleanly');
        trace.variants[variant] = { resumed, afterClassic };
      }

      // 3. Invalid / contradictory Hale goal variants: object, contradictory string, null-with-already-won board, wrong supply.
      for (const [variant, mutate] of [
        ['object', st => { st.goal = { type: 'stones' }; }],
        ['contradictory', st => { st.goal = 'vents'; }],
        ['null-already-won', st => { st.goal = null; st.board = st.board.map(v => (v === 7 ? 0 : v)); }],
        ['wrong-supply', st => { st.tray = [{ id: 'o9' }, null, null]; }],
      ]) {
        const base = await seedNeighbors(t);
        const modRuns = structuredClone(base.runs);
        mutate(modRuns.trail.state);
        await t.page.evaluate(([rk, runs]) => localStorage.setItem(rk, JSON.stringify(runs)), [RUN, modRuns]);
        await t.reload();

        const stTitle = await t.state();
        const ti = await toastInfo(t);
        const storedRuns = await readJson(t, RUN);
        const storedSave = await readJson(t, KEY);
        t.equal(stTitle.scene, 'title', variant + ': stays cleanly on title (no crash/loop)');
        t.expect(ti.on && ti.above && ti.z === '40' && /Saved game discarded/.test(ti.text), variant + ': visible explanation toast at z=40: ' + JSON.stringify(ti));
        t.equal(storedRuns?.trail, null, variant + ': damaged Trail slot cleared');
        t.equal(storedRuns?.springs, base.runs.springs, variant + ': neighboring Springs save preserved');
        t.equal(storedRuns?.daily, base.runs.daily, variant + ': neighboring Daily save preserved');
        t.equal(storedSave.resume, base.store.resume, variant + ': neighboring Classic save preserved');
        t.equal(storedSave.best.classic, 1234, variant + ': best preserved');
        t.equal(storedSave.ach['first-soak'], '2026-12-10', variant + ': achievements preserved');
        if (variant === 'contradictory') await t.shot('w1-b10-hale-declined');

        // Opening Trail starts clean canonical Hale with working move, Undo, and save (no false cross-tab conflict).
        await t.page.click('#sc-title [data-go="trail"]');
        t.equal(await t.page.isVisible('#b-trail-resume'), false, variant + ': no Resume button for declined Trail');
        await t.page.click('#levels button:nth-of-type(2)');
        const freshHale = await t.state();
        t.equal([freshHale.scene, freshHale.level, freshHale.goal, freshHale.placed], ['game', 'hale-bathhouse', 'stones', 0], variant + ': fresh canonical Hale opens');
        t.equal((await t.game('act', 'place', 0, 0, 0)).ok, true, variant + ': legal move works after decline');
        t.equal((await t.game('act', 'undo')).ok, true, variant + ': Undo works after decline');
        // Another valid mode still opens cleanly.
        await t.game('act', 'resumeSaved', 'springs');
        t.equal((await t.state()).mode, 'springs', variant + ': neighboring Springs still resumes');
        trace.variants[variant] = { toast: ti, freshHale: { scene: freshHale.scene, level: freshHale.level, goal: freshHale.goal } };
      }

      // 4. Post-boot (no reload) injection of contradictory Hale goal into RUN_KEY.trail -> openTrail declines visibly without installing bad state.
      const basePost = await seedNeighbors(t);
      const badPost = structuredClone(basePost.runs);
      badPost.trail.state.goal = 'vents';
      await t.page.evaluate(([rk, runs]) => localStorage.setItem(rk, JSON.stringify(runs)), [RUN, badPost]);
      await t.page.click('#sc-title [data-go="trail"]');
      await t.page.click('#levels button:nth-of-type(2)');
      const postState = await t.state();
      const postToast = await toastInfo(t);
      t.equal(postState.scene, 'trail', 'post-boot contradictory Hale declined on Trail screen');
      t.expect(postToast.on && postToast.above && /Saved game discarded/.test(postToast.text), 'post-boot decline explains discard: ' + JSON.stringify(postToast));
      t.equal((await readJson(t, RUN))?.springs, basePost.runs.springs, 'post-boot decline preserves Springs neighbor');
      trace.postBootDecline = { scene: postState.scene, toast: postToast };

      await writeTrace(t, 'w1-b10-bad-trail', trace);
    },
  },
  {
    name: 'W6-S6-03 tbqa_unknown_star & W6-S3-06: unknown/unsolved stars ignored at 17, 18 real stars unlock stops 13-15, legacy solved stop kept',
    async run(t) {
      const trace = { viewport: t.viewport };
      // 1. tbqa_unknown_star exact setup: 12 solved Ring 1 stops (5 twos + 7 ones = 17 real stars) + 1 unrecognized 1-star key.
      const stars17 = {};
      RING1.forEach((id, i) => { stars17[id] = i < 5 ? 2 : 1; });
      stars17['unrecognized-stop'] = 1;
      await t.page.evaluate(([k, done, stars]) => {
        showScene('title');
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.trail.done = done;
        sv.trail.stars = stars;
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, RING1, stars17]);
      await t.reload();

      const snap17 = await t.page.evaluate(() => {
        const titleSub = $('trail-sub').textContent;
        const titleTag = $('trail-mtag').textContent;
        showScene('records');
        const recStats = $('rec-stats').textContent;
        showScene('trail');
        const intro = $('trail-intro').textContent;
        const ringHead = document.querySelector('#levels h3.ring')?.textContent || '';
        const btns = [...document.querySelectorAll('#levels button')].map(b => ({ dis: b.disabled, txt: b.textContent }));
        return { total: trailStarTotal(), titleSub, titleTag, recStats, intro, ringHead, btns };
      });
      t.equal(snap17.total, 17, '17 real stars (unrecognized 1-star key ignored)');
      t.expect(/12 of 24 solved · 17 stars/.test(snap17.titleSub), 'Title sub shows 17 stars: ' + snap17.titleSub);
      t.expect(/12\/24 · 17★/.test(snap17.titleTag), 'Title mtag shows 17★: ' + snap17.titleTag);
      t.expect(/Spring Trail12 \/ 24 · Row Walker/.test(snap17.recStats) && /Trail stars17 \/ 72/.test(snap17.recStats), 'Records shows 12/24 Row Walker and 17/72 stars: ' + snap17.recStats);
      t.expect(/17 stars/.test(snap17.intro) && /17\/18★/.test(snap17.ringHead), 'Trail intro/header show 17 stars');
      t.equal(snap17.btns.slice(0, 12).every(b => !b.dis), true, 'all 12 solved Ring 1 stops remain available');
      t.equal(snap17.btns[12].dis, true, 'stop 13 locked at 17 real stars');
      t.expect(/Needs 18 stars \(17\)/.test(snap17.btns[12].txt), 'stop 13 lock text reports 17 stars: ' + snap17.btns[12].txt);
      await t.shot('w1-b10-stars-17-locked');

      // 2. Earn a legitimate 18th star: replay stop #6 (superior-bathhouse, currently 1★) with 1 undo -> 2★ (total 17 -> 18).
      await playSolution(t, RING1[5], 1);
      await t.page.click('#b-trail2');
      await t.waitFrames(2);
      const snap18 = await t.page.evaluate(() => ({
        total: trailStarTotal(),
        ringHead: document.querySelector('#levels h3.ring')?.textContent || '',
        btns: [...document.querySelectorAll('#levels button')].map(b => b.disabled),
        stars: SAVE.trail.stars,
      }));
      t.equal(snap18.total, 18, 'legitimate 18th star raises real total to 18 (unknown key still ignored)');
      t.equal(snap18.btns.slice(0, 12), Array(12).fill(false), 'all 12 Ring 1 stops stay open');
      t.equal(snap18.btns.slice(12, 16), [false, false, false, true], 'stops 13-15 open at 18 real stars, stop 16 waits');
      await t.shot('w1-b10-stars-18-open');

      // Reload persistence check at 18 stars.
      await t.reload();
      const snap18Reload = await t.page.evaluate(() => {
        showScene('records');
        const recStats = $('rec-stats').textContent;
        showScene('trail');
        return {
          total: trailStarTotal(),
          recStats,
          btns: [...document.querySelectorAll('#levels button')].map(b => b.disabled),
        };
      });
      t.equal(snap18Reload.total, 18, '18 real stars persist after reload');
      t.expect(/Trail stars18 \/ 72/.test(snap18Reload.recStats), 'Records persists 18/72 after reload');
      t.equal(snap18Reload.btns.slice(12, 16), [false, false, false, true], 'stops 13-15 remain open after reload');

      // 3. W6-S3-06 fixture + legacy solved science control + unknown done/unsolved star keys.
      const stars12 = {};
      RING1.forEach(id => { stars12[id] = 1; });
      stars12['unknown-a'] = 3;
      stars12['unknown-b'] = 3;
      stars12[RING2[1]] = 3; // known Ring 2 id NOT in done -> must be ignored!
      await t.page.evaluate(([k, done, stars]) => {
        showScene('title');
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.trail.done = [...done, 'unknown-a'];
        sv.trail.stars = stars;
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, RING1, stars12]);
      await t.reload();
      const s12 = await t.page.evaluate(() => {
        showScene('records');
        const rec = $('rec-stats').textContent;
        showScene('trail');
        return { total: trailStarTotal(), doneCount: trailDoneCount(), rec, dis13: document.querySelector('#levels button:nth-of-type(13)').disabled };
      });
      t.equal([s12.total, s12.doneCount, s12.dis13], [12, 12, true], '12 real stars, 12 real solves, stop 13 locked despite 2 unknown 3★ and unsolved Ring 2 key');
      t.expect(/Spring Trail12 \/ 24 · Row Walker/.test(s12.rec) && /Trail stars12 \/ 72/.test(s12.rec), 'Records counts only known solved stops/stars');

      // Legacy solved science stop remains accessible even below 18 stars.
      await t.page.evaluate(([k, done, stars, legId]) => {
        showScene('title');
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.trail.done = [...done, legId];
        sv.trail.stars = { ...stars, [legId]: 1 };
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, RING1, stars12, RING2[0]]);
      await t.reload();
      const legacy = await t.page.evaluate(() => {
        showScene('trail');
        const btns = [...document.querySelectorAll('#levels button')].map(b => b.disabled);
        return { total: trailStarTotal(), doneCount: trailDoneCount(), r2: btns.slice(12, 16) };
      });
      t.equal(legacy, { total: 13, doneCount: 13, r2: [false, true, true, true] }, 'legacy solved science stop stays open while unsolved Ring 2 stops wait for 18 real stars');

      trace.snap17 = { total: snap17.total, titleSub: snap17.titleSub, dis13: snap17.btns[12].dis };
      trace.snap18 = { total: snap18.total, r2: snap18.btns.slice(12, 16), reloadTotal: snap18Reload.total };
      trace.s12 = s12;
      trace.legacy = legacy;
      await writeTrace(t, 'w1-b10-stars', trace);
    },
  },
  {
    name: 'W6-S6-03 / W6-S3-10 thermal-impossible-live-save: impossible Classic declined, valid o1 control loads, bad compact history isolated, future lock wins',
    async run(t) {
      const trace = { viewport: t.viewport };
      const base = await seedNeighbors(t);
      const runsBefore = await readRaw(t, RUN);

      // 1. Impossible Classic v1 freshGame state: pressure board, 40 placements, score 480, round 14, tray [null,o4,i2h], over:false, won:false.
      const impossibleClassic = await t.page.evaluate((board) => {
        const g = freshGame('classic');
        g.board = board.slice();
        g.placed = 40; g.score = 480; g.round = 14; g.groups = 12; g.heat = 3; g.bestHeat = 3;
        g.tray = [null, { id: 'o4' }, { id: 'i2h' }];
        g.over = false; g.won = false;
        const sv = JSON.parse(localStorage.getItem(STORE_KEY));
        sv.resume = g;
        localStorage.setItem(STORE_KEY, JSON.stringify(sv));
        return g;
      }, PRESSURE);
      await t.reload();

      const impState = await t.state();
      const impToast = await toastInfo(t);
      const impSave = await readJson(t, KEY);
      const impRunsRaw = await readRaw(t, RUN);
      const contTxt = await t.page.isVisible('#b-continue') ? await t.page.textContent('#b-continue') : '';
      t.equal(impState.scene, 'title', 'impossible Classic never opens as active play');
      t.expect(impToast.on && impToast.above && impToast.z === '40' && /Saved game discarded/.test(impToast.text), 'readable recovery toast shown: ' + JSON.stringify(impToast));
      t.equal(impSave.resume, null, 'impossible Classic resume cleared');
      t.equal(impSave.best.classic, 1234, 'Classic best preserved');
      t.equal(impSave.ach['first-soak'], '2026-12-10', 'achievements preserved');
      t.equal(impSave.stats.games, 7, 'stats preserved');
      t.equal(impRunsRaw, runsBefore, 'other mode slots (RUN_KEY) preserved byte-for-byte');
      t.expect(!/Continue Classic/.test(contTxt), 'Continue does not offer impossible Classic: ' + contTxt);
      await t.shot('w1-b10-impossible-declined');

      // Direct resumeSaved('classic') also declines without entering game.
      await t.page.evaluate(([k, g]) => {
        const sv = JSON.parse(localStorage.getItem(k));
        sv.resume = g;
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, impossibleClassic]);
      await t.game('act', 'resumeSaved', 'classic');
      t.equal((await t.state()).scene, 'title', 'direct resumeSaved declines impossible Classic');
      t.equal((await readJson(t, KEY)).resume, null, 'direct resumeSaved clears impossible Classic slot');
      trace.impossible = { scene: impState.scene, toast: impToast, contTxt, runsPreserved: impRunsRaw === runsBefore };

      // 2. Valid one-fit control with o1 + separate bad compact snapshot in undoStack.
      await t.page.evaluate(() => localStorage.removeItem(RUN_KEY));
      const controlBefore = await t.page.evaluate((board) => {
        const g = freshGame('classic');
        g.board = board.slice();
        g.placed = 40; g.score = 480; g.round = 14; g.groups = 12; g.heat = 3; g.bestHeat = 3;
        g.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
        g.over = false; g.won = false;
        g.undoStack = [{ b: board.slice(), t: [null, null, null], q: [] }, { board: board.join(''), tray: [null, null, null], move: [0, 0, 0] }];
        const sv = JSON.parse(localStorage.getItem(STORE_KEY));
        sv.resume = g;
        localStorage.setItem(STORE_KEY, JSON.stringify(sv));
        return localStorage.getItem(STORE_KEY);
      }, PRESSURE);
      await t.reload();

      const ctrlToast = await toastInfo(t);
      const ctrlRawAfter = await readRaw(t, KEY);
      t.expect(!/Saved game discarded/.test(ctrlToast.text), 'valid o1 control is not discarded');
      t.equal(ctrlRawAfter, controlBefore, 'valid o1 control bytes preserved across reload');
      t.equal(await t.page.isVisible('#b-continue'), true, 'Continue visible for valid o1 control');
      t.expect(/Continue Classic · 480/.test(await t.page.textContent('#b-continue')), 'Continue names Classic · 480');
      await t.page.click('#b-continue');
      await t.waitFrames(2);
      const ctrlState = await t.state();
      t.equal([ctrlState.scene, ctrlState.placed, ctrlState.score, ctrlState.round], ['game', 40, 480, 14], 'valid control loaded unchanged');
      t.equal(ctrlState.board, PRESSURE, 'exact pressure board preserved');
      t.equal(ctrlState.tray.map(x => x?.id ?? null), ['o1', 'o4', 'i2h'], 'exact tray preserved');
      t.equal(ctrlState.fits, [true, false, false], 'exact fit flags [true,false,false]');
      t.equal(ctrlState.undoStack.length, 0, 'bad compact snapshot rejected without discarding active board');
      t.equal(await t.page.isDisabled('#b-undo'), true, 'Undo disabled for malformed history');
      t.equal((await t.game('act', 'undo')).ok, false, 'attempted reversal cannot trap or restore bad snapshot');
      await t.shot('w1-b10-control-o1-loaded');
      // Legal o1 placement still works (leads to genuine loss at 481 with 1 Undo back to 480!).
      t.equal((await t.game('act', 'place', 0, 0, 1)).ok, true, 'legal o1 move succeeds on valid control');
      const afterO1 = await t.state();
      t.equal([afterO1.score, afterO1.placed, afterO1.over], [481, 41, true], 'genuine spent-tray loss after o1');
      t.equal((await t.game('act', 'undo')).ok, true, 'real post-load move is reversible');
      t.equal((await t.state()).score, 480, 'reversal restores exact 480');
      trace.control = { fits: ctrlState.fits, stackLen: ctrlState.undoStack.length, afterO1: [afterO1.score, afterO1.placed, afterO1.over] };

      // 3. Impossible Springs save (springs: 47 with over:false) declined without touching Classic/Daily/Trail.
      const baseSp = await seedNeighbors(t);
      const badSpRuns = structuredClone(baseSp.runs);
      badSpRuns.springs.state.springs = 47;
      await t.page.evaluate(([rk, runs]) => localStorage.setItem(rk, JSON.stringify(runs)), [RUN, badSpRuns]);
      await t.reload();
      const spAfter = await readJson(t, RUN);
      t.equal(spAfter?.springs, null, 'already-won Springs save declined');
      t.equal(spAfter?.daily, baseSp.runs.daily, 'Daily neighbor survived Springs decline');
      t.equal(spAfter?.trail, baseSp.runs.trail, 'Trail neighbor survived Springs decline');
      t.equal((await readJson(t, KEY)).resume, baseSp.store.resume, 'Classic neighbor survived Springs decline');

      // 4. Future-version lock precedence: impossible Classic save + rv:2 RUN_KEY (and v:2 STORE_KEY + bad Trail) leaves BOTH stores byte-for-byte untouched!
      for (const futureSide of ['run', 'main']) {
        const svObj = structuredClone(baseSp.store);
        const rnObj = structuredClone(baseSp.runs);
        if (futureSide === 'run') {
          svObj.resume = impossibleClassic;
          rnObj.rv = 2;
        } else {
          svObj.v = 2;
          rnObj.trail.state.goal = 'vents';
        }
        const rawStore = JSON.stringify(svObj);
        const rawRun = JSON.stringify(rnObj);
        await t.page.evaluate(([k, rk, s, r]) => { localStorage.setItem(k, s); localStorage.setItem(rk, r); }, [KEY, RUN, rawStore, rawRun]);
        await t.reload();
        await t.page.waitForFunction(() => /not being saved/i.test($('toast').textContent), null, { timeout: 6000 });
        const afterFuture = await t.page.evaluate(([k, rk]) => ({
          store: localStorage.getItem(k),
          run: localStorage.getItem(rk),
          locked: savesLocked(),
          toast: $('toast').textContent,
        }), [KEY, RUN]);
        t.equal(afterFuture.locked, true, futureSide + ': future-version lock engaged first');
        t.equal(afterFuture.store, rawStore, futureSide + ': STORE_KEY untouched byte-for-byte');
        t.equal(afterFuture.run, rawRun, futureSide + ': RUN_KEY untouched byte-for-byte');
        t.expect(!/Saved game discarded/.test(afterFuture.toast), futureSide + ': no discard toast when future-locked');
      }
      trace.futureLock = 'verified-both-stores-untouched';
      await writeTrace(t, 'w1-b10-impossible', trace);
    },
  },
];
