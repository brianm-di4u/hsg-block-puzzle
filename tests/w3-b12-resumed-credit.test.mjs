// WF-7 Wave 3, Batch W3-B12 — W6-P-N01 (resumed-run-credit-once):
// Preserve ownership of a local credited run across resume, multi-tab stale/near-simultaneous
// finishes, Undo + re-finish with legitimate additional progress, legacy saves lacking ledger.id,
// and separate new runs, without double-counting games/lines/Water cards or clobbering stronger bests.
import fs from 'node:fs';
import path from 'node:path';

function writeTrace(name, data) {
  const dir = process.env.W3_B12_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

async function saveShot(t, name) {
  const dir = process.env.W3_B12_OUT;
  if (!dir) return;
  const sub = path.join(dir, 'frames');
  fs.mkdirSync(sub, { recursive: true });
  await t.page.screenshot({ path: path.join(sub, name + '.png') });
}

function checkerBoard() {
  const b = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) {
    if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  }
  return b;
}

async function seedSavedPosition(page, { mode, date = '2026-12-12', lines = 20, groups = 6, score = 400, undoLeft = 1, stripLedger = false }) {
  return page.evaluate(([mode, date, lines, groups, score, undoLeft, stripLedger, board]) => {
    localStorage.clear();
    const initial = defaultSave();
    initial.settings.tipsSeen = true;
    initial.settings.motion = 'reduced';
    initial.settings.undo = Math.max(1, undoLeft);
    initial.stats.lines = lines;
    initial.best.daily['2026-12-10'] = 333;
    localStorage.setItem(STORE_KEY, JSON.stringify(initial));
    loadSave();
    newGame({ mode, date, seed: 321 });
    S.board = board.slice();
    S.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
    S.score = score;
    S.groups = groups;
    S.placed = 20;
    S.heat = 2;
    S.bestHeat = 4;
    S.undoLeft = undoLeft;
    S.undoStack = [];
    saveResume();
    if (stripLedger) {
      if (mode === 'classic') {
        const sv = JSON.parse(localStorage.getItem(STORE_KEY));
        delete sv.resume.ledger;
        localStorage.setItem(STORE_KEY, JSON.stringify(sv));
      } else {
        const rk = JSON.parse(localStorage.getItem(RUN_KEY));
        delete rk[mode].state.ledger;
        localStorage.setItem(RUN_KEY, JSON.stringify(rk));
      }
    }
    return {
      mode,
      date,
      ledgerId: stripLedger ? null : S.ledger.id,
      rawStore: localStorage.getItem(STORE_KEY),
      rawRun: localStorage.getItem(RUN_KEY),
    };
  }, [mode, date, lines, groups, score, undoLeft, stripLedger, checkerBoard()]);
}

async function resumeInTab(page, mode, date = '2026-12-12') {
  return page.evaluate(([mode, date]) => {
    loadSave();
    if (mode === 'classic') resumeSaved('classic');
    else newGame({ mode, date, resume: true });
    return {
      mode: S.mode,
      daily: S.daily,
      score: S.score,
      groups: S.groups,
      placed: S.placed,
      undoLeft: S.undoLeft,
      ledgerId: S.ledger?.id || null,
      memLines: SAVE.stats.lines,
      memGames: SAVE.stats.games,
    };
  }, [mode, date]);
}

async function finishTab(page, { score, groups, pushUndo = true }) {
  return page.evaluate(([score, groups, pushUndo]) => {
    if (pushUndo) S.undoStack.push(snapshot());
    else { S.undoStack = []; S.undoLeft = 0; }
    S.score = score;
    S.groups = groups;
    S.over = true;
    endGame();
    return {
      ledgerId: S.ledger?.id || null,
      finish: S.provBest?.finish || S.pendingEnd?.op?.finish || null,
      score: S.score,
      groups: S.groups,
      newBest: !!UI.newBest,
      prevBest: UI.prevBest,
      newCards: (UI.newCards || []).slice(),
      earned: (UI.earned || []).slice(),
      memLines: SAVE.stats.lines,
      memGames: SAVE.stats.games,
    };
  }, [score, groups, pushUndo]);
}

async function readPersisted(page, mode, date = '2026-12-12') {
  return page.evaluate(([mode, date]) => {
    const sv = JSON.parse(localStorage.getItem(STORE_KEY));
    return {
      games: sv.stats.games,
      lines: sv.stats.lines,
      best: readBestFromObj(sv.best, mode, 'standard', date),
      priorDayBest: sv.best.daily['2026-12-10'] || 0,
      recent: (sv.stats.recent[mode] || []).slice(),
      owners: (sv.recentOwners?.[mode + ':standard'] || []).slice(),
      w250: sv.stats.lines >= 25,
      w500: sv.stats.lines >= 50,
    };
  }, [mode, date]);
}

export const tests = [
  {
    name: 'W6-P-N01 (resumed-run-credit-once): duplicated Daily and Classic saves credit once across near-simultaneous and stale tabs, keep stronger score across Undo, and credit legitimate extra progress and separate runs once',
    viewports: ['desktop'],
    async run(t) {
      const a = t.page;
      const b = await a.context().newPage();
      const trace = { modes: {} };
      try {
        await b.goto(a.url());
        await b.waitForFunction(() => window.__game);

        for (const mode of ['daily', 'classic']) {
          const date = '2026-12-12';
          const modeTrace = {};

          // 1) Near-simultaneous finishes of the same saved position across two tabs in the same browsing context group
          //    (window.open shares the synchronous localStorage backing store so Promise.all exercises true overlapping finishes).
          await seedSavedPosition(a, { mode, date, lines: 20, groups: 6, score: 400, undoLeft: 1 });
          const simPopupPromise = a.waitForEvent('popup');
          await a.evaluate((u) => window.open(u, '_blank'), a.url());
          const simB = await simPopupPromise;
          try {
            await simB.waitForFunction(() => window.__game);
            const simLoadA = await resumeInTab(a, mode, date);
            const simLoadB = await resumeInTab(simB, mode, date);
            t.equal(simLoadA.ledgerId, simLoadB.ledgerId, mode + ' sim: both tabs share saved run identity');
            t.expect(!!simLoadA.ledgerId, mode + ' sim: run identity is populated');

            const [simEndA, simEndB] = await Promise.all([
              finishTab(a, { score: 620, groups: 7, pushUndo: false }),
              finishTab(simB, { score: 480, groups: 6, pushUndo: false }),
            ]);
            const simSaved = await readPersisted(a, mode, date);
            t.equal(simSaved.games, 1, mode + ' sim: duplicated save counts 1 game');
            t.equal(simSaved.lines, 27, mode + ' sim: duplicated save credits max 7 lines (20 + 7 = 27), not 33');
            t.equal(simSaved.best, 620, mode + ' sim: stronger 620 result survives near-simultaneous 480');
            t.equal(simSaved.recent, [620], mode + ' sim: single owned recent row keeps 620');
            t.equal(simSaved.w250, true, mode + ' sim: 250-year Water card unlocked at 27 lines');
            t.equal(simSaved.priorDayBest, 333, mode + ' sim: prior unrelated earned record survives');
            const waterAwarders = [simEndA, simEndB].filter(x => x.newCards.includes('Water’s age: 250 years')).length;
            t.equal(waterAwarders, 1, mode + ' sim: exactly one tab announces w250 Water card');
            modeTrace.nearSimultaneous = { simLoadA, simLoadB, simEndA, simEndB, simSaved };
          } finally {
            await simB.close();
          }

          // 2) Stale second tab finish -> Undo -> legitimate additional progress -> Undo rollback -> separate run -> reload.
          const undoCap = mode === 'classic' ? 2 : 1;
          await seedSavedPosition(a, { mode, date, lines: 20, groups: 6, score: 400, undoLeft: undoCap });
          await b.waitForFunction(([m, d]) => {
            if (m === 'classic') return JSON.parse(localStorage.getItem(STORE_KEY))?.resume?.groups === 6;
            return JSON.parse(localStorage.getItem(RUN_KEY))?.[m]?.key === d;
          }, [mode, date]);
          const staleLoadA = await resumeInTab(a, mode, date);
          const staleLoadB = await resumeInTab(b, mode, date);
          t.equal(staleLoadA.ledgerId, staleLoadB.ledgerId, mode + ' stale: both tabs share saved run identity');

          // Tab A finishes first irreversibly: 7 lines (20 -> 27, opens w250), score 620.
          const endA = await finishTab(a, { score: 620, groups: 7, pushUndo: false });
          await b.waitForFunction(() => JSON.parse(localStorage.getItem(STORE_KEY))?.stats?.games === 1);
          const afterA = await readPersisted(a, mode, date);
          t.equal([afterA.games, afterA.lines, afterA.best], [1, 27, 620], mode + ' stale: Tab A commits 1 game, 27 lines, 620');
          t.equal(endA.newCards, ['Water’s age: 250 years'], mode + ' stale: Tab A earns w250 Water card');
          t.equal(endA.newBest, true, mode + ' stale: Tab A marks New best');

          // Tab B is stale (in-memory SAVE still at lines=20, games=0, best=0) and finishes the SAME saved run reversibly lower (6 lines, 480).
          const endB = await finishTab(b, { score: 480, groups: 6, pushUndo: true });
          const afterB = await readPersisted(b, mode, date);
          t.equal(afterB.games, 1, mode + ' stale: Tab B does not double-count games');
          t.equal(afterB.lines, 27, mode + ' stale: Tab B does not double-count lines');
          t.equal(afterB.best, 620, mode + ' stale: Tab B lower finish (480) does not overwrite stronger 620');
          t.equal(afterB.recent, [620], mode + ' stale: recent history keeps stronger 620 once');
          t.equal(endB.newCards, [], mode + ' stale: Tab B does not falsely re-award w250 Water card');
          t.equal(endB.newBest, false, mode + ' stale: Tab B does not falsely claim New best over 620');

          // Tab B Undoes its reversible 480 finish: Tab A's unretracted 620 MUST survive!
          const undoB1 = await b.evaluate(() => doUndo().ok);
          t.equal(undoB1, true, mode + ' stale: Tab B can undo its finish');
          const afterUndoB1 = await readPersisted(b, mode, date);
          t.equal([afterUndoB1.games, afterUndoB1.lines, afterUndoB1.best, afterUndoB1.recent],
            [1, 27, 620, [620]], mode + ' stale: Tab B Undo leaves Tab A unretracted 620 and counts intact');

          // On Classic (undoCap=2), first verify reversible 750 -> Undo cleanly discards 750 without mutating lines/best!
          let afterUndoB2 = null;
          if (undoCap >= 2) {
            await finishTab(b, { score: 750, groups: 10, pushUndo: true });
            const undoB2 = await b.evaluate(() => doUndo().ok);
            t.equal(undoB2, true, mode + ' extra: second Undo discards reversible 750 cleanly');
            afterUndoB2 = await readPersisted(b, mode, date);
            t.equal([afterUndoB2.games, afterUndoB2.lines, afterUndoB2.best, afterUndoB2.recent],
              [1, 27, 620, [620]], mode + ' extra: discarding reversible 750 leaves Tab A unretracted 620 and 27 lines intact');
          }

          // Tab B plays further for legitimate additional progress (+3 lines beyond 7 => total 10 lines, score 750) and finishes irreversibly!
          const endB2 = await finishTab(b, { score: 750, groups: 10, pushUndo: false });
          const afterB2 = await readPersisted(b, mode, date);
          t.equal(afterB2.games, 1, mode + ' extra: re-finish of same run keeps 1 game');
          t.equal(afterB2.lines, 30, mode + ' extra: credits strictly +3 additional lines (27 -> 30)');
          t.equal(afterB2.best, 750, mode + ' extra: stronger 750 updates best');
          t.equal(afterB2.recent, [750], mode + ' extra: owned recent row updates to 750');
          t.equal(endB2.newCards, [], mode + ' extra: w250 stays already earned (not re-awarded)');
          const expectedBestBeforeSep = 750;

          // Play and finish a distinct separate new run (wait for renderer storage receipt of Tab B's 30 lines first).
          await a.waitForFunction(([m, d, wantLines, wantBest]) => {
            const sv = JSON.parse(localStorage.getItem(STORE_KEY));
            return sv?.stats?.lines === wantLines && readBestFromObj(sv.best, m, 'standard', d) === wantBest;
          }, [mode, date, 30, expectedBestBeforeSep]);
          const sepEnd = await a.evaluate(([mode, date]) => {
            newGame({ mode, date, seed: 777 });
            S.placed = 8;
            S.groups = 4;
            S.score = 500;
            S.over = true;
            endGame();
            return { ledgerId: S.ledger.id, score: S.score, groups: S.groups };
          }, [mode, date]);
          t.expect(sepEnd.ledgerId !== staleLoadA.ledgerId, mode + ' separate: new run gets distinct identity');
          const afterSep = await readPersisted(a, mode, date);
          t.equal(afterSep.games, 2, mode + ' separate: distinct run credits +1 game (total 2)');
          t.equal(afterSep.lines, 34, mode + ' separate: distinct run credits +4 lines (30 -> 34)');
          t.equal(afterSep.best, expectedBestBeforeSep, mode + ' separate: stronger best survives lower separate run');
          t.equal(afterSep.recent, [expectedBestBeforeSep, 500], mode + ' separate: separate run appends its own recent row');
          t.equal(afterSep.priorDayBest, 333, mode + ' separate: prior unrelated progress survives');

          // Reload both tabs and confirm persistence & Water card state.
          await Promise.all([a.reload(), b.reload()]);
          await Promise.all([
            a.waitForFunction(() => window.__game),
            b.waitForFunction(() => window.__game),
          ]);
          const [reloadA, reloadB] = await Promise.all([
            a.evaluate(([mode, date]) => ({
              games: SAVE.stats.games,
              lines: SAVE.stats.lines,
              best: readBestFromObj(SAVE.best, mode, 'standard', date),
              w250: waterCardOpen(WATER_CARDS[0]),
              w500: waterCardOpen(WATER_CARDS[1]),
              priorDayBest: SAVE.best.daily['2026-12-10'] || 0,
            }), [mode, date]),
            b.evaluate(([mode, date]) => ({
              games: SAVE.stats.games,
              lines: SAVE.stats.lines,
              best: readBestFromObj(SAVE.best, mode, 'standard', date),
              w250: waterCardOpen(WATER_CARDS[0]),
              w500: waterCardOpen(WATER_CARDS[1]),
              priorDayBest: SAVE.best.daily['2026-12-10'] || 0,
            }), [mode, date]),
          ]);
          const expectedReload = { games: 2, lines: 34, best: expectedBestBeforeSep, w250: true, w500: false, priorDayBest: 333 };
          t.equal(reloadA, expectedReload, mode + ' reload A: exact persisted counts, best, and Water card state');
          t.equal(reloadB, expectedReload, mode + ' reload B: exact persisted counts, best, and Water card state');

          if (mode === 'daily') {
            await a.evaluate(() => showScene('records'));
            await saveShot(t, 'w6-p-n01-daily-records');
          }

          modeTrace.staleAndExtra = { staleLoadA, staleLoadB, endA, afterA, endB, afterB, afterUndoB1, endB2, afterB2, afterUndoB2, sepEnd, afterSep, reloadA, reloadB };
          trace.modes[mode] = modeTrace;
        }
      } finally {
        await b.close();
      }
      writeTrace('w6-p-n01-resumed-credit', trace);
    },
  },
  {
    name: 'W6-P-N01 (resumed-run-credit-once legacy): pre-Wave-1 saved Daily and Classic runs without ledger.id still share one credit across tabs',
    viewports: ['desktop'],
    async run(t) {
      const a = t.page;
      const b = await a.context().newPage();
      const trace = {};
      try {
        await b.goto(a.url());
        await b.waitForFunction(() => window.__game);
        for (const mode of ['daily', 'classic']) {
          const date = '2026-12-12';
          await seedSavedPosition(a, { mode, date, lines: 20, groups: 6, score: 400, undoLeft: 1, stripLedger: true });
          await b.waitForFunction(([m, d]) => {
            if (m === 'classic') return JSON.parse(localStorage.getItem(STORE_KEY))?.resume?.groups === 6;
            return JSON.parse(localStorage.getItem(RUN_KEY))?.[m]?.key === d;
          }, [mode, date]);
          const loadA = await resumeInTab(a, mode, date);
          const loadB = await resumeInTab(b, mode, date);
          t.equal(loadA.ledgerId, loadB.ledgerId, mode + ' legacy: both tabs derive identical deterministic run identity');
          t.expect(/^legacy-[0-9a-f]{8}-[0-9a-f]{8}$/.test(loadA.ledgerId), mode + ' legacy: deterministic id format (' + loadA.ledgerId + ')');

          const endA = await finishTab(a, { score: 550, groups: 6, pushUndo: false });
          await b.waitForFunction(() => JSON.parse(localStorage.getItem(STORE_KEY))?.stats?.games === 1);
          const endB = await finishTab(b, { score: 450, groups: 6, pushUndo: false });
          const saved = await readPersisted(a, mode, date);
          t.equal([saved.games, saved.lines, saved.best, saved.recent], [1, 26, 550, [550]],
            mode + ' legacy: duplicated legacy save credits 1 game, 6 lines (20 -> 26), and preserves 550');
          t.equal(endA.newCards, ['Water’s age: 250 years'], mode + ' legacy: first finish unlocks w250');
          t.equal(endB.newCards, [], mode + ' legacy: stale duplicate does not re-award w250');
          trace[mode] = { loadA, loadB, endA, endB, saved };
        }
      } finally {
        await b.close();
      }
      writeTrace('w6-p-n01-legacy-credit', trace);
    },
  },
];
