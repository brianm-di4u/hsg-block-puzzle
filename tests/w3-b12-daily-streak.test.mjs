// WF-7 Wave 3, Batch W3-B12 — W6-S3-05 (thermal-midnight-streak-bridge & daily-stale-award-ownership):
// Reconcile Daily streak longest, eligibility, Water streak cards, and one-time award notices/audio
// from the accepted delta of the merged distinct-day result across out-of-order gap bridges,
// stale same-date finishes, overlapping finishes, Undo + re-finish, and direct stale earn() calls.
import fs from 'node:fs';
import path from 'node:path';

function writeTrace(name, data) {
  const dir = process.env.W3_B12_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

async function saveShot(page, name) {
  const dir = process.env.W3_B12_OUT;
  if (!dir) return;
  const sub = path.join(dir, 'frames');
  fs.mkdirSync(sub, { recursive: true });
  await page.screenshot({ path: path.join(sub, name + '.png') });
}

function checkerBoard() {
  const b = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) {
    if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  }
  return b;
}

async function unlockAndSpyAudio(page) {
  await page.evaluate(() => {
    SAVE.settings.sound = true;
    SAVE.settings.sfx = true;
    SAVE.settings.music = false;
    SAVE.settings.ambience = false;
    SAVE.settings.motion = 'reduced';
    SAVE.settings.tipsSeen = true;
    applySettings();
    audioInit();
    if (!window.__origPlayCueB12) window.__origPlayCueB12 = playCue;
    window.__b12Cues = [];
    playCue = (name, o, at) => {
      window.__b12Cues.push({ name, scene: S.scene, at: +at.toFixed(4) });
      return window.__origPlayCueB12(name, o, at);
    };
  });
  await page.evaluate(() => { sfx('click'); });
  await page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 6000 });
}

async function clearCues(page) {
  await page.evaluate(() => {
    window.__b12Cues = [];
    CUE_LOG.length = 0;
    HEARD_LOG.length = 0;
  });
}

async function waitOverSettled(page) {
  await page.waitForSelector('#sc-over.on', { timeout: 6000 });
  await page.waitForFunction(() => UI.overRewardsPlayedId === UI.resultId && UI.endTimers.length === 0, null, { timeout: 8000 });
}

async function finishDailyAndWait(page, { score, pushUndo = true, skipWait = true }) {
  await clearCues(page);
  const start = await page.evaluate(([score, pushUndo, skipWait]) => {
    const earnedStart = (UI.earned || []).length;
    if (pushUndo) S.undoStack.push(snapshot());
    S.score = score;
    S.over = true;
    endGame();
    if (skipWait) {
      UI.skipEnd = true;
      UI.endStartedAt = performance.now() - 800;
    }
    return {
      daily: S.daily,
      ledgerId: S.ledger?.id || null,
      finish: S.provBest?.finish || null,
      earnedNow: (UI.earned || []).slice(earnedStart),
      endGoalsEarned: UI.endGoalsEarned || 0,
      newCards: (UI.newCards || []).slice(),
      newBest: !!UI.newBest,
    };
  }, [score, pushUndo, skipWait]);
  await waitOverSettled(page);
  const after = await page.evaluate(() => {
    const cues = (window.__b12Cues || []).map(c => c.name);
    const statsText = $('ov-stats').textContent || '';
    return {
      cues,
      achCues: cues.filter(n => n === 'ach').length,
      cardCues: cues.filter(n => n === 'card').length,
      bestCues: cues.filter(n => n === 'best').length,
      statsText,
      ovNew: $('ov-new').textContent || '',
    };
  });
  return { ...start, ...after };
}

async function readDailyPersisted(page) {
  return page.evaluate(() => {
    const sv = JSON.parse(localStorage.getItem(STORE_KEY));
    return {
      played: (sv.daily?.played || []).slice(),
      longest: sv.daily?.longest || 0,
      computedLongest: dailyLongest(),
      ach: { ...(sv.ach || {}) },
      bestDaily: { ...(sv.best?.daily || {}) },
      games: sv.stats?.games || 0,
      d3Open: waterCardOpen(WATER_CARDS.find(c => c.id === 'd3')),
      d7Open: waterCardOpen(WATER_CARDS.find(c => c.id === 'd7')),
    };
  });
}

export const tests = [
  {
    name: 'W6-S3-05 (thermal-midnight-streak-bridge): out-of-order 3-day and 7-day Daily gap bridges update stored longest, earn streak goals and cards once, survive Undo/re-finish and parallel higher score, and retain historic max',
    viewports: ['desktop'],
    async run(t) {
      const a = t.page;
      const b = await a.context().newPage();
      const trace = { bridges: {}, historicMax: null };
      try {
        await b.goto(a.url());
        await b.waitForFunction(() => window.__game);

        const cases = [
          {
            label: 'three-day-bridge',
            priorPlayed: ['2026-12-10'],
            priorLongest: 1,
            priorAch: {},
            bridgeDay: '2026-12-11',
            newerDay: '2026-12-12',
            wantLongest: 3,
            wantGoalId: 'three-days',
            wantGoalName: 'Three Days Running',
            wantCardTitle: 'Daily Soak: 3 days running',
            wantAllDays: ['2026-12-10', '2026-12-11', '2026-12-12'],
          },
          {
            label: 'seven-day-penultimate-bridge',
            priorPlayed: ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10'],
            priorLongest: 5,
            priorAch: { 'three-days': '2026-12-08' },
            bridgeDay: '2026-12-11',
            newerDay: '2026-12-12',
            wantLongest: 7,
            wantGoalId: 'week-at-springs',
            wantGoalName: 'A Week at the Springs',
            wantCardTitle: 'Daily Soak: 7 days running',
            wantAllDays: ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'],
          },
          {
            label: 'seven-day-middle-bridge',
            priorPlayed: ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-10', '2026-12-11'],
            priorLongest: 3,
            priorAch: { 'three-days': '2026-12-08' },
            bridgeDay: '2026-12-09',
            newerDay: '2026-12-12',
            wantLongest: 7,
            wantGoalId: 'week-at-springs',
            wantGoalName: 'A Week at the Springs',
            wantCardTitle: 'Daily Soak: 7 days running',
            wantAllDays: ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12'],
          },
        ];

        for (const cfg of cases) {
          // Seed initial storage with prior played days and open BOTH tabs before either finishes.
          await a.evaluate(([priorPlayed, priorLongest, priorAch]) => {
            localStorage.clear();
            const sv = defaultSave();
            sv.settings.tipsSeen = true;
            sv.settings.motion = 'reduced';
            sv.settings.sound = true;
            sv.settings.sfx = true;
            sv.settings.music = false;
            sv.settings.ambience = false;
            sv.daily.played = priorPlayed.slice();
            sv.daily.longest = priorLongest;
            sv.ach = { ...priorAch };
            for (const d of priorPlayed) sv.best.daily[d] = 500;
            localStorage.setItem(STORE_KEY, JSON.stringify(sv));
            loadSave();
          }, [cfg.priorPlayed, cfg.priorLongest, cfg.priorAch]);
          await b.waitForFunction(len => JSON.parse(localStorage.getItem(STORE_KEY))?.daily?.played?.length === len, cfg.priorPlayed.length);
          await b.evaluate(() => loadSave());

          await unlockAndSpyAudio(a);
          await unlockAndSpyAudio(b);

          // Open older bridging day in Tab A (with 1 Undo) and newer day in Tab B BEFORE either finishes.
          await a.evaluate(([day, board]) => {
            newGame({ mode: 'daily', date: day, seed: 321 });
            S.board = board.slice();
            S.placed = 10;
            S.groups = 2;
            S.undoLeft = 1;
            S.undoStack = [];
          }, [cfg.bridgeDay, checkerBoard()]);
          await b.evaluate(([day, board]) => {
            newGame({ mode: 'daily', date: day, seed: 654 });
            S.board = board.slice();
            S.placed = 10;
            S.groups = 2;
            S.undoLeft = 1;
            S.undoStack = [];
          }, [cfg.newerDay, checkerBoard()]);

          // 1) Finish newer day (Dec 12) FIRST irreversibly in Tab B.
          const newerRes = await finishDailyAndWait(b, { score: 910, pushUndo: false });
          await a.waitForFunction(day => JSON.parse(localStorage.getItem(STORE_KEY))?.daily?.played?.includes(day), cfg.newerDay);
          const afterNewer = await readDailyPersisted(b);
          t.equal(afterNewer.bestDaily[cfg.newerDay], 910, cfg.label + ': newer day 910 persisted');
          t.expect(!afterNewer.ach[cfg.wantGoalId], cfg.label + ': goal stays unearned before gap closes');
          t.expect(!newerRes.earnedNow.includes(cfg.wantGoalName), cfg.label + ': newer day does not prematurely announce goal');
          t.equal(newerRes.achCues, 0, cfg.label + ': newer day fires 0 goal ach cues');

          // 2) Finish older bridging day reversibly (undoLeft=1) in stale Tab A (previews bridged streak/goal/card without prematurely committing).
          const bridgeRes = await finishDailyAndWait(a, { score: 700, pushUndo: true });
          const atRevBridge = await readDailyPersisted(a);
          t.expect(bridgeRes.earnedNow.includes(cfg.wantGoalName), cfg.label + ': bridging tab previews ' + cfg.wantGoalName);
          t.expect(bridgeRes.newCards.includes(cfg.wantCardTitle), cfg.label + ': bridging tab previews ' + cfg.wantCardTitle);
          t.expect(bridgeRes.statsText.includes(cfg.wantLongest + ' days'), cfg.label + ': results card displays bridged ' + cfg.wantLongest + ' days (' + bridgeRes.statsText + ')');
          t.equal(bridgeRes.achCues, 1, cfg.label + ': bridging tab sounds 1 ach cue');
          t.equal(bridgeRes.cardCues, 1, cfg.label + ': bridging tab sounds 1 card cue');
          t.equal(atRevBridge.bestDaily[cfg.bridgeDay] || 0, 0, cfg.label + ': reversible bridging day 700 deferred until irreversible commit');
          t.expect(!atRevBridge.played.includes(cfg.bridgeDay), cfg.label + ': reversible bridging day deferred from played');
          t.expect(!atRevBridge.ach[cfg.wantGoalId], cfg.label + ': reversible bridging goal deferred until irreversible commit');
          t.equal(atRevBridge.bestDaily[cfg.newerDay], 910, cfg.label + ': newer day 910 survives reversible bridge');

          if (cfg.label === 'three-day-bridge') {
            await saveShot(a, 'w6-s3-05-three-day-bridge-over');
          }

          // 3) Undo older game in Tab A -> provisional 700, bridge day, longest, and goal cleanly discarded; newer day 910 stays.
          const undoOk = await a.evaluate(() => doUndo().ok);
          t.equal(undoOk, true, cfg.label + ': bridging day Undo succeeds');
          const afterUndo = await readDailyPersisted(a);
          t.equal(afterUndo.bestDaily[cfg.bridgeDay] || 0, 0, cfg.label + ': provisional 700 absent after Undo');
          t.equal(afterUndo.bestDaily[cfg.newerDay], 910, cfg.label + ': newer day 910 untouched by Undo');
          t.expect(!afterUndo.played.includes(cfg.bridgeDay), cfg.label + ': undone bridge day never leaked into played');
          t.expect(!afterUndo.ach[cfg.wantGoalId], cfg.label + ': undone bridge goal never leaked into SAVE.ach');

          // 4) Parallel irreversible higher run (840) on bridgeDay in Tab B closes the gap cleanly once, then Tab A re-finishes lower (600) irreversibly -> 840 survives, no re-award!
          await b.evaluate(([day, board]) => {
            newGame({ mode: 'daily', date: day, seed: 888 });
            S.board = board.slice();
            S.placed = 9;
          }, [cfg.bridgeDay, checkerBoard()]);
          const parallelRes = await finishDailyAndWait(b, { score: 840, pushUndo: false });
          await a.waitForFunction(day => JSON.parse(localStorage.getItem(STORE_KEY))?.best?.daily?.[day] === 840, cfg.bridgeDay);
          const afterBridge = await readDailyPersisted(b);
          t.equal(afterBridge.played, cfg.wantAllDays, cfg.label + ': merged original challenge dates appear once');
          t.equal(afterBridge.longest, cfg.wantLongest, cfg.label + ': stored daily.longest reaches ' + cfg.wantLongest);
          t.equal(afterBridge.computedLongest, cfg.wantLongest, cfg.label + ': computed dailyLongest matches stored longest');
          t.expect(!!afterBridge.ach[cfg.wantGoalId], cfg.label + ': ' + cfg.wantGoalId + ' earned on irreversible gap bridge');
          t.expect(parallelRes.earnedNow.includes(cfg.wantGoalName), cfg.label + ': irreversible bridging tab announces ' + cfg.wantGoalName);
          t.expect(parallelRes.newCards.includes(cfg.wantCardTitle), cfg.label + ': irreversible bridging tab awards ' + cfg.wantCardTitle);

          const reFinishRes = await finishDailyAndWait(a, { score: 600, pushUndo: false });
          const afterReFinish = await readDailyPersisted(a);
          t.equal(afterReFinish.played, cfg.wantAllDays, cfg.label + ': dates still unique after re-finish');
          t.equal(afterReFinish.longest, cfg.wantLongest, cfg.label + ': stored longest stays ' + cfg.wantLongest);
          t.equal(afterReFinish.bestDaily[cfg.bridgeDay], 840, cfg.label + ': higher parallel 840 survives lower re-finish 600');
          t.equal(afterReFinish.bestDaily[cfg.newerDay], 910, cfg.label + ': newer day 910 survives');
          t.equal(parallelRes.achCues, 1, cfg.label + ': irreversible bridging run fires 1 ach cue');
          t.equal(reFinishRes.earnedNow, [], cfg.label + ': re-finish does not re-announce goal');
          t.equal(reFinishRes.newCards, [], cfg.label + ': re-finish does not re-award Water card');
          t.equal([reFinishRes.achCues, reFinishRes.cardCues, reFinishRes.bestCues], [0, 0, 0],
            cfg.label + ': re-finish fires 0 ach/card/best cues');

          // 5) Reload both tabs and verify exact persistence.
          await Promise.all([a.reload(), b.reload()]);
          await Promise.all([
            a.waitForFunction(() => window.__game),
            b.waitForFunction(() => window.__game),
          ]);
          const [reloadA, reloadB] = await Promise.all([readDailyPersisted(a), readDailyPersisted(b)]);
          for (const [tag, r] of [['reloadA', reloadA], ['reloadB', reloadB]]) {
            t.equal(r.played, cfg.wantAllDays, cfg.label + ' ' + tag + ': dates survive reload');
            t.equal(r.longest, cfg.wantLongest, cfg.label + ' ' + tag + ': stored longest survives reload');
            t.expect(!!r.ach[cfg.wantGoalId], cfg.label + ' ' + tag + ': goal survives reload');
            t.equal(r.bestDaily[cfg.bridgeDay], 840, cfg.label + ' ' + tag + ': higher bridge score survives reload');
            t.equal(r.bestDaily[cfg.newerDay], 910, cfg.label + ' ' + tag + ': newer day score survives reload');
            if (cfg.wantLongest === 3) t.equal(r.d3Open, true, cfg.label + ' ' + tag + ': d3 Water card open');
            if (cfg.wantLongest === 7) t.equal(r.d7Open, true, cfg.label + ' ' + tag + ': d7 Water card open');
          }

          trace.bridges[cfg.label] = { newerRes, afterNewer, bridgeRes, afterBridge, afterUndo, parallelRes, reFinishRes, afterReFinish, reloadA, reloadB };
        }

        // Historic maximum retention: historic daily.longest = 15 survives a 3-day bridge while still awarding three-days.
        await a.evaluate(() => {
          localStorage.clear();
          const sv = defaultSave();
          sv.settings.tipsSeen = true;
          sv.settings.motion = 'reduced';
          sv.daily.played = ['2026-12-10', '2026-12-12'];
          sv.daily.longest = 15;
          localStorage.setItem(STORE_KEY, JSON.stringify(sv));
          loadSave();
          newGame({ mode: 'daily', date: '2026-12-11', seed: 321 });
          S.placed = 5; S.score = 300; S.over = true; endGame();
        });
        const hist = await readDailyPersisted(a);
        t.equal(hist.longest, 15, 'historic daily.longest maximum (15) retained');
        t.expect(!!hist.ach['three-days'], 'bridged 3-day run still awards three-days even with higher historic longest');
        trace.historicMax = hist;
      } finally {
        await b.close();
      }
      writeTrace('w6-s3-05-streak-bridge', trace);
    },
  },
  {
    name: 'W6-S3-05 (daily-stale-award-ownership): stale same-date finishes, overlapping finishes, Undo/re-finish, and stale earn() award and sound threshold once across tabs for independent and duplicated runs',
    viewports: ['desktop'],
    async run(t) {
      const a = t.page;
      const b = await a.context().newPage();
      const trace = { sequential: {}, overlapping: {}, directEarn: null };
      try {
        await b.goto(a.url());
        await b.waitForFunction(() => window.__game);

        const thresholds = [
          {
            label: 'three-day',
            priorPlayed: ['2026-12-10', '2026-12-11'],
            priorLongest: 2,
            priorAch: {},
            targetDay: '2026-12-12',
            wantLongest: 3,
            wantGoalId: 'three-days',
            wantGoalName: 'Three Days Running',
            wantCardTitle: 'Daily Soak: 3 days running',
          },
          {
            label: 'seven-day',
            priorPlayed: ['2026-12-06', '2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11'],
            priorLongest: 6,
            priorAch: { 'three-days': '2026-12-08' },
            targetDay: '2026-12-12',
            wantLongest: 7,
            wantGoalId: 'week-at-springs',
            wantGoalName: 'A Week at the Springs',
            wantCardTitle: 'Daily Soak: 7 days running',
          },
        ];

        const seedFor = async (page, cfg, duplicateSaved) => {
          await page.evaluate(([priorPlayed, priorLongest, priorAch, targetDay, duplicateSaved, board]) => {
            localStorage.clear();
            const sv = defaultSave();
            sv.settings.tipsSeen = true;
            sv.settings.motion = 'reduced';
            sv.settings.sound = true;
            sv.settings.sfx = true;
            sv.settings.music = false;
            sv.settings.ambience = false;
            sv.daily.played = priorPlayed.slice();
            sv.daily.longest = priorLongest;
            sv.ach = { ...priorAch };
            for (const d of priorPlayed) sv.best.daily[d] = 400;
            localStorage.setItem(STORE_KEY, JSON.stringify(sv));
            loadSave();
            if (duplicateSaved) {
              newGame({ mode: 'daily', date: targetDay, seed: 321 });
              S.board = board.slice();
              S.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
              S.placed = 8;
              S.groups = 2;
              S.score = 350;
              S.undoLeft = 1;
              S.undoStack = [];
              saveResume();
            }
          }, [cfg.priorPlayed, cfg.priorLongest, cfg.priorAch, cfg.targetDay, duplicateSaved, checkerBoard()]);
        };

        const openRun = async (page, cfg, duplicateSaved, seed) => {
          return page.evaluate(([targetDay, duplicateSaved, seed, board]) => {
            loadSave();
            if (duplicateSaved) {
              newGame({ mode: 'daily', date: targetDay, resume: true });
            } else {
              newGame({ mode: 'daily', date: targetDay, seed });
              S.board = board.slice();
              S.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
              S.placed = 8;
              S.groups = 2;
              S.undoLeft = 1;
              S.undoStack = [];
            }
            return { ledgerId: S.ledger.id, daily: S.daily };
          }, [cfg.targetDay, duplicateSaved, seed, checkerBoard()]);
        };

        // 1) Sequential: higher finish in Tab A, then stale lower finish in Tab B, then Undo + re-finish, then reload.
        for (const cfg of thresholds) {
          for (const control of ['independent', 'duplicate']) {
            const dup = control === 'duplicate';
            const key = cfg.label + '-' + control;
            await seedFor(a, cfg, dup);
            await b.waitForFunction(([len, dup, day]) => {
              const sv = JSON.parse(localStorage.getItem(STORE_KEY));
              if (!sv || sv.daily?.played?.length !== len) return false;
              if (dup) return JSON.parse(localStorage.getItem(RUN_KEY))?.daily?.key === day;
              return true;
            }, [cfg.priorPlayed.length, dup, cfg.targetDay]);

            const runA = await openRun(a, cfg, dup, 321);
            const runB = await openRun(b, cfg, dup, 654);
            if (dup) t.equal(runA.ledgerId, runB.ledgerId, key + ': duplicate control shares ledger id');
            else t.expect(runA.ledgerId !== runB.ledgerId, key + ': independent control has distinct ledger ids');

            await unlockAndSpyAudio(a);
            await unlockAndSpyAudio(b);

            // Tab A finishes reversibly (920) -> deferred; then Tab A exits to Title OR we test irreversible Tab A (920) vs stale Tab B (540):
            // First verify reversible loss in Tab A stays deferred while Tab B finishes irreversibly (540) owning the streak award cleanly,
            // then Tab A Undoes 920 and re-finishes lower (480) irreversibly -> Tab B's 540 survives with 0 duplicate awards!
            const resA = await finishDailyAndWait(a, { score: 920, pushUndo: true });
            t.equal((await readDailyPersisted(a)).bestDaily[cfg.targetDay] || 0, 0, key + ': reversible 920 stays deferred before commit');

            // Stale Tab B finishes irreversibly (540) -> accepts & persists the threshold, card, and 540 best!
            const resB = await finishDailyAndWait(b, { score: 540, pushUndo: false });
            await a.waitForFunction(([day, gid]) => {
              const sv = JSON.parse(localStorage.getItem(STORE_KEY));
              return sv?.best?.daily?.[day] === 540 && !!sv?.ach?.[gid];
            }, [cfg.targetDay, cfg.wantGoalId]);
            const savedAfterB = await readDailyPersisted(b);

            t.equal(savedAfterB.played.filter(d => d === cfg.targetDay).length, 1, key + ': target date appears once');
            t.equal(savedAfterB.played.length, cfg.priorPlayed.length + 1, key + ': exact distinct date count');
            t.equal(savedAfterB.longest, cfg.wantLongest, key + ': stored longest is ' + cfg.wantLongest);
            t.expect(!!savedAfterB.ach[cfg.wantGoalId], key + ': target threshold persisted');
            t.equal(savedAfterB.bestDaily[cfg.targetDay], 540, key + ': Tab B 540 persisted cleanly');
            t.equal(savedAfterB.games, 1, key + ': only committed Tab B counted as 1 game');

            // Tab B earned and sounded the committed threshold, card, and best.
            t.expect(resB.earnedNow.includes(cfg.wantGoalName), key + ': Tab B announces ' + cfg.wantGoalName);
            t.expect(resB.newCards.includes(cfg.wantCardTitle), key + ': Tab B announces ' + cfg.wantCardTitle);
            t.equal([resB.achCues, resB.cardCues, resB.bestCues], [1, 1, 1], key + ': Tab B sounds 1 ach, 1 card, 1 best');

            // Tab A Undoes reversible 920 -> Tab B's unretracted 540 survives untouched; Tab A re-finishes lower (480) irreversibly -> 540 survives, 0 duplicate awards!
            t.equal(await a.evaluate(() => doUndo().ok), true, key + ': Tab A Undo succeeds');
            const afterUndoA = await readDailyPersisted(a);
            t.equal(afterUndoA.bestDaily[cfg.targetDay], 540, key + ': Undo of deferred 920 preserves Tab B 540');
            t.equal(afterUndoA.longest, cfg.wantLongest, key + ': longest stays ' + cfg.wantLongest + ' after Undo');
            t.expect(!!afterUndoA.ach[cfg.wantGoalId], key + ': achievement stays after Undo');

            const wantGames = dup ? 1 : 2;
            const reA = await finishDailyAndWait(a, { score: 480, pushUndo: false });
            const afterReA = await readDailyPersisted(a);
            t.equal(afterReA.bestDaily[cfg.targetDay], 540, key + ': stronger unretracted 540 survives 480 re-finish');
            t.equal(afterReA.games, wantGames, key + ': game count is ' + wantGames);
            t.equal(reA.earnedNow, [], key + ': stale re-finish announces 0 goals');
            t.equal(reA.newCards, [], key + ': stale re-finish announces 0 duplicate streak cards');
            t.equal(reA.newBest, false, key + ': stale re-finish does not claim New best');
            t.equal([reA.achCues, reA.cardCues, reA.bestCues], [0, 0, 0], key + ': stale re-finish fires 0 ach/card/best cues');

            // Reload both tabs and verify exact persistence.
            await Promise.all([a.reload(), b.reload()]);
            await Promise.all([
              a.waitForFunction(() => window.__game),
              b.waitForFunction(() => window.__game),
            ]);
            const [relA, relB] = await Promise.all([readDailyPersisted(a), readDailyPersisted(b)]);
            for (const [tag, r] of [['relA', relA], ['relB', relB]]) {
              t.equal(r.bestDaily[cfg.targetDay], 540, key + ' ' + tag + ': unretracted 540 survives reload');
              t.equal(r.longest, cfg.wantLongest, key + ' ' + tag + ': longest survives reload');
              t.equal(r.games, wantGames, key + ' ' + tag + ': games count survives reload');
              t.equal(r.played.filter(d => d === cfg.targetDay).length, 1, key + ' ' + tag + ': date unique after reload');
              t.expect(!!r.ach[cfg.wantGoalId], key + ' ' + tag + ': goal survives reload');
            }
            trace.sequential[key] = { runA, runB, resA, resB, savedAfterB, afterUndoA, reA, afterReA };
          }
        }

        // 2) Overlapping finishes via same-browsing-context popup (Promise.all) for both thresholds and both controls.
        for (const cfg of thresholds) {
          for (const control of ['independent', 'duplicate']) {
            const dup = control === 'duplicate';
            const key = cfg.label + '-' + control;
            await seedFor(a, cfg, dup);
            const popP = a.waitForEvent('popup');
            await a.evaluate((u) => window.open(u, '_blank'), a.url());
            const pop = await popP;
            try {
              await pop.waitForFunction(() => window.__game);
              await openRun(a, cfg, dup, 321);
              await openRun(pop, cfg, dup, 654);
              await unlockAndSpyAudio(a);
              await unlockAndSpyAudio(pop);

              const [ovA, ovB] = await Promise.all([
                finishDailyAndWait(a, { score: 920, pushUndo: false }),
                finishDailyAndWait(pop, { score: 540, pushUndo: false }),
              ]);
              const saved = await readDailyPersisted(a);
              const wantGames = dup ? 1 : 2;
              t.equal(saved.played.filter(d => d === cfg.targetDay).length, 1, 'overlap ' + key + ': date unique');
              t.equal(saved.longest, cfg.wantLongest, 'overlap ' + key + ': longest is ' + cfg.wantLongest);
              t.equal(saved.bestDaily[cfg.targetDay], 920, 'overlap ' + key + ': stronger 920 survives');
              t.equal(saved.games, wantGames, 'overlap ' + key + ': games count is ' + wantGames);
              const goalCount = [ovA, ovB].filter(r => r.earnedNow.includes(cfg.wantGoalName)).length;
              const cardCount = [ovA, ovB].filter(r => r.newCards.includes(cfg.wantCardTitle)).length;
              const totalAchCues = ovA.achCues + ovB.achCues;
              const totalCardCues = ovA.cardCues + ovB.cardCues;
              t.equal([goalCount, cardCount, totalAchCues, totalCardCues], [1, 1, 1, 1],
                'overlap ' + key + ': exactly one tab announces and sounds goal & streak card across both tabs');
              trace.overlapping[key] = { ovA, ovB, saved };
            } finally {
              await pop.close();
            }
          }
        }

        // 3) Direct stale earn() call: if Tab A already persisted 'first-soak', stale Tab B calling earn('first-soak')
        //    must return false, skip UI.earned / #achtoast / sfx('ach'), and preserve Tab A's earned date.
        await a.evaluate(() => {
          localStorage.clear();
          const sv = defaultSave();
          sv.settings.tipsSeen = true;
          sv.settings.motion = 'reduced';
          localStorage.setItem(STORE_KEY, JSON.stringify(sv));
          loadSave();
        });
        await b.waitForFunction(() => Object.keys(JSON.parse(localStorage.getItem(STORE_KEY))?.ach || {}).length === 0);
        await b.evaluate(() => loadSave());
        await unlockAndSpyAudio(a);
        await unlockAndSpyAudio(b);
        await a.evaluate(() => { newGame({ mode: 'classic', seed: 11 }); clearGoalToasts(); });
        await b.evaluate(() => { newGame({ mode: 'classic', seed: 22 }); clearGoalToasts(); });
        await clearCues(a);
        await clearCues(b);

        const earnA = await a.evaluate(() => {
          const origToday = todayStr;
          todayStr = () => '2026-12-10';
          try {
            const ok = earn('first-soak', 0.48);
            return { ok, date: SAVE.ach['first-soak'], earned: UI.earned.slice(), achCues: window.__b12Cues.filter(c => c.name === 'ach').length };
          } finally { todayStr = origToday; }
        });
        await b.waitForFunction(() => JSON.parse(localStorage.getItem(STORE_KEY))?.ach?.['first-soak'] === '2026-12-10');
        const earnB = await b.evaluate(() => {
          const origToday = todayStr;
          todayStr = () => '2026-12-12';
          try {
            const ok = earn('first-soak', 0.48);
            return {
              ok,
              date: SAVE.ach['first-soak'],
              earned: UI.earned.slice(),
              achToastOn: $('achtoast').classList.contains('on'),
              achCues: window.__b12Cues.filter(c => c.name === 'ach').length,
            };
          } finally { todayStr = origToday; }
        });
        t.equal([earnA.ok, earnA.date, earnA.achCues], [true, '2026-12-10', 1], 'direct earn: accepting Tab A earns & sounds once');
        t.equal([earnB.ok, earnB.date, earnB.earned, earnB.achToastOn, earnB.achCues],
          [false, '2026-12-10', [], false, 0],
          'direct earn: stale Tab B suppresses duplicate announcement/audio and preserves Tab A date');
        trace.directEarn = { earnA, earnB };

        await saveShot(a, 'w6-s3-05-stale-ownership');
      } finally {
        await b.close();
      }
      writeTrace('w6-s3-05-stale-ownership', trace);
    },
  },
];
