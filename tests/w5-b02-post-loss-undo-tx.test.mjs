// WF-7 Wave 5, Batch W5-B02 — W6-P-N01:
// Transactional deferral of irreversible end-of-run ledger commits across Post-Loss Undo,
// visible #b-rec-daily whenever an active Daily resume offer exists, Title/Records Daily
// completion & streak consistency across Save & Menu / abandon / refinish, and zero phantom
// metrics (lines, boiled, bestHeat, Boiling goal) when a rescued run refinishes lower.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B02_OUT || process.env.W5_B02_OUT || '';
const KEY = 'hs-thermal-blocks-v1';

async function saveShot(t, name, sub = 'w6-p-n01') {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', sub, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

// Checkerboard with row 0 ready to clear when o1 is placed at (0,0), leaving no 2x2 or 3x3 room for o4/o9,
// OR placing o1 at an isolated non-clearing hole (2,1) (leaving no room for o4/o9) to end without clearing.
function row0OrNonClearFinishBoard() {
  const b = new Array(81).fill(0);
  // Checkerboard fills alternating cells so no 2x2 (o4) or 3x3 (o9) fits anywhere.
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      b[r * 9 + c] = (r + c) % 2 === 0 ? 1 : 0;
    }
  }
  // Fill row 0 columns 1..8 completely (leaving ONLY (0,0) empty in row 0 -> placing o1 at (0,0) clears row 0!).
  for (let c = 1; c < 9; c++) b[c] = 1;
  b[0] = 0;
  // Make sure clearing row 0 still leaves NO 2x2 or 3x3 hole:
  // row 1 has checkerboard (1,0)=0, (1,1)=1, (1,2)=0, (1,3)=1... so after row 0 clears (all 0),
  // row 0 + row 1 has no 2x2 empty square because every adjacent pair of cols in row 1 has a 1!
  // Check: col 0,1 in row 1 -> (0,1). Col 1,2 -> (1,0). Col 2,3 -> (0,1). Never two adjacent 0s in row 1!
  // So after row 0 clears, neither o4 (2x2) nor o9 (3x3) fits ANYWHERE!
  // And placing o1 at (2,1) (which is currently 0 because (2+1)%2===1) clears NO row, NO col, NO 3x3 pool,
  // and still leaves neither o4 nor o9 fitting anywhere!
  return b;
}

export const tests = [
  {
    name: 'W6-P-N01 (post_loss_undo_daily_records_consistency): Post-Loss Undo keeps #b-rec-daily Continue visible, aligns Title & Records across Save & Menu and abandon, and commits Daily once on irreversible finish',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      const today = await p.evaluate(() => todayStr());
      await t.game('newGame', { mode: 'daily', date: today });
      await t.game('setState', {
        board: row0OrNonClearFinishBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
        score: 580,
        heat: 4,
        bestHeat: 4,
        groups: 3,
        placed: 18,
        undoLeft: 1,
        undoStack: [],
      });

      // Trigger a reversible Daily Game Over by clearing row 0 at (0,0) -> o4 & o9 cannot fit.
      const pl1 = await t.game('act', 'place', 0, 0, 0);
      t.equal([pl1.ok, pl1.G, (await t.state()).over], [true, 1, true],
        'Daily move clears 1 group and triggers reversible Game Over');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });

      const atRevLoss = await p.evaluate(([k, day]) => {
        const raw = JSON.parse(localStorage.getItem(k));
        return {
          ovUndoVisible: getComputedStyle($('b-ovundo')).display !== 'none',
          ovStats: $('ov-stats').textContent,
          memPlayed: SAVE.daily.played.slice(),
          storedPlayed: raw.daily.played.slice(),
          memGames: SAVE.stats.games,
          storedGames: raw.stats.games,
          memBest: SAVE.best.daily[day] || 0,
          storedBest: raw.best.daily[day] || 0,
          storedRecent: raw.stats.recent.daily.slice(),
        };
      }, [KEY, today]);
      t.equal(atRevLoss.ovUndoVisible, true, 'Post-Loss Undo button visible on reversible Daily Game Over');
      t.expect(/1 day/.test(atRevLoss.ovStats), 'Game Over previews 1 day streak: ' + atRevLoss.ovStats);
      t.equal([atRevLoss.memPlayed, atRevLoss.storedPlayed, atRevLoss.memGames, atRevLoss.storedGames, atRevLoss.memBest, atRevLoss.storedBest, atRevLoss.storedRecent],
        [[], [], 0, 0, 0, 0, []],
        'reversible Daily Game Over defers played/games/best/recent until irreversible commit');

      // Click #b-ovundo (Post-Loss Undo), then Pause -> Save & Menu!
      await p.click('#b-ovundo');
      await p.waitForFunction(() => window.__game.getState().scene === 'game' && !window.__game.getState().over, null, { timeout: 5000 });
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
      t.equal((await p.textContent('#b-quit')).trim(), 'Save & Menu', 'Pause offers Save & Menu for rescued Daily run');
      await p.click('#b-quit');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });

      // Inspect Title (#sc-title) while rescued Daily run is saved.
      const titleSaved = await p.evaluate(() => ({
        sub: $('daily-sub').textContent.trim(),
        mtag: $('daily-mtag').textContent.trim(),
        unplayed: document.querySelector('#sc-title [data-mode="daily"]').classList.contains('unplayed'),
      }));
      t.equal(titleSaved.sub, 'Run in progress · tap to continue', 'Title shows Daily run in progress');
      t.equal(titleSaved.unplayed, false, 'Title does not show New pill while Daily run is in progress');

      // Inspect Records (#sc-records) while rescued Daily run is saved!
      await p.click('#b-records');
      await p.waitForSelector('#sc-records.on', { timeout: 4000 });
      await t.waitFrames(2);
      const recSaved = await p.evaluate(([k, day]) => {
        const raw = JSON.parse(localStorage.getItem(k));
        const rows = Object.fromEntries([...document.querySelectorAll('#rec-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]));
        const todayBtn = document.querySelector('#rec-cal button[data-day="' + day + '"]');
        const cta = $('b-rec-daily');
        return {
          ctaHidden: cta.hidden,
          ctaText: cta.textContent.trim(),
          todayDone: todayBtn?.classList.contains('on'),
          calDetail: $('rec-cal-detail').textContent.trim(),
          streakText: $('rec-streak').textContent.trim(),
          dailyPlayedRow: rows['Daily Soaks played'],
          todayBestRow: rows['Today’s Daily Soak'],
          gamesRow: rows['Games played'],
          recentDaily: [...document.querySelectorAll('#rec-recent li')].find(li => li.querySelector('b')?.textContent === 'Daily Soak')?.textContent.trim() || '',
          storedPlayed: raw.daily.played.slice(),
          storedGames: raw.stats.games,
        };
      }, [KEY, today]);
      t.equal(recSaved.ctaHidden, false, '#b-rec-daily is visible while rescued Daily run is saved');
      t.equal(recSaved.ctaText, 'Continue today’s Daily Soak', '#b-rec-daily reads Continue today’s Daily Soak');
      t.equal(recSaved.todayDone, false, 'today is NOT marked completed on 30-day calendar before irreversible finish');
      t.expect(/Not played yet today\./.test(recSaved.calDetail), 'calendar detail agrees today is not finished yet: ' + recSaved.calDetail);
      t.equal([recSaved.dailyPlayedRow, recSaved.todayBestRow, recSaved.gamesRow, recSaved.storedPlayed, recSaved.storedGames],
        ['0', '0', '0', [], 0],
        'Records and localStorage show zero premature Daily completion or game count');
      t.expect(/No finished games yet\./.test(recSaved.recentDaily), 'Recent games shows no finished Daily yet: ' + recSaved.recentDaily);
      await saveShot(t, 'records-post-loss-undo-resume');
      await p.evaluate(() => {
        const cta = $('b-rec-daily');
        if (cta) cta.scrollIntoView({ block: 'center', behavior: 'auto' });
      });
      await t.waitFrames(2);
      await saveShot(t, 'records-post-loss-undo-daily-cta');

      // Resume directly from Records via #b-rec-daily and finish irreversibly (undoLeft === 0)!
      await p.click('#b-rec-daily');
      await p.waitForFunction(() => window.__game.getState().scene === 'game' && window.__game.getState().mode === 'daily', null, { timeout: 5000 });
      t.equal((await t.state()).undoLeft, 0, 'resumed Daily run retains spent undoLeft === 0');
      const plFinal = await t.game('act', 'place', 0, 2, 1); // non-clearing move -> irreversible Game Over at 581!
      t.equal([plFinal.ok, (await t.state()).score, (await t.state()).over], [true, 581, true],
        'resumed Daily finishes irreversibly at 581');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });

      const afterIrrev = await p.evaluate(([k, day]) => {
        const raw = JSON.parse(localStorage.getItem(k));
        return {
          played: raw.daily.played.slice(),
          longest: raw.daily.longest,
          best: raw.best.daily[day] || 0,
          games: raw.stats.games,
          recent: raw.stats.recent.daily.slice(),
        };
      }, [KEY, today]);
      t.equal(afterIrrev, { played: [today], longest: 1, best: 581, games: 1, recent: [581] },
        'irreversible Daily finish commits played, longest, best, games, and recent cleanly once');

      // Also verify abandon consistency with an active prior-day 1-day streak:
      // Post-Loss Undo -> Save & Menu -> abandon saved run -> Title & Records MUST agree (neither claims today completed)!
      const yesterday = await p.evaluate(d => addDays(d, -1), today);
      await p.evaluate(y => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
        SAVE.daily.played = [y];
        SAVE.daily.longest = 1;
        SAVE.best.daily[y] = 300;
        persist();
      }, yesterday);
      await t.game('newGame', { mode: 'daily', date: today });
      await t.game('setState', {
        board: row0OrNonClearFinishBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
        score: 400, heat: 2, bestHeat: 2, groups: 2, placed: 12, undoLeft: 1, undoStack: [],
      });
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      await p.click('#b-ovundo');
      await p.waitForFunction(() => window.__game.getState().scene === 'game', null, { timeout: 5000 });
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
      await p.click('#b-quit');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });
      // Abandon the saved Daily run cleanly (clearing its saved slot) and compare Title vs Records!
      await p.evaluate(day => { clearRun('daily', day); fillTitle(); }, today);
      const abandonTitle = await p.evaluate(() => ({
        sub: $('daily-sub').textContent.trim(),
        unplayed: document.querySelector('#sc-title [data-mode="daily"]').classList.contains('unplayed'),
      }));
      await p.click('#b-records');
      await p.waitForSelector('#sc-records.on', { timeout: 4000 });
      const abandonRec = await p.evaluate(day => ({
        ctaHidden: $('b-rec-daily').hidden,
        ctaText: $('b-rec-daily').textContent.trim(),
        todayDone: document.querySelector('#rec-cal button[data-day="' + day + '"]')?.classList.contains('on'),
        streakText: $('rec-streak').textContent.trim(),
        calDetail: $('rec-cal-detail').textContent.trim(),
      }), today);
      t.expect(/1-day streak.*play today to keep it/i.test(abandonTitle.sub) && abandonTitle.unplayed,
        'abandoned Daily Title shows 1-day streak play today to keep it: ' + JSON.stringify(abandonTitle));
      t.equal([abandonRec.ctaHidden, abandonRec.ctaText, abandonRec.todayDone], [false, 'Play today’s Daily Soak', false],
        'abandoned Daily Records agrees: today not completed and Play today CTA visible');
      t.expect(/Streak: 1 day\. Play today to keep it\./.test(abandonRec.streakText),
        'abandoned Daily Records streak agrees with Title: ' + abandonRec.streakText);

      // Legacy-save fallback check: even if playedToday is true AND a saved Daily run exists, #b-rec-daily stays visible!
      await p.evaluate(day => {
        SAVE.daily.played = [day];
        persist();
        newGame({ mode: 'daily', date: day });
        S.placed = 4;
        saveRun();
        showScene('records');
      }, today);
      const legacyCta = await p.evaluate(() => ({ hidden: $('b-rec-daily').hidden, text: $('b-rec-daily').textContent.trim() }));
      t.equal(legacyCta, { hidden: false, text: 'Continue today’s Daily Soak' },
        'dailyCta.hidden = playedToday && !offer.resume keeps Continue visible even when playedToday is already true');
    },
  },
  {
    name: 'W6-P-N01 (post_loss_undo_lower_refinish_no_phantom_metrics): Post-Loss Undo from a 5-line 143F Boiling loss followed by a 4-line sub-Boiling irreversible refinish leaves lines=4, boiled=0, bestHeat<12, and no Boiling award',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
        setSetting('undo', 1);
      });

      await t.game('newGame', { mode: 'classic', seed: 303 });
      await t.game('setState', {
        board: row0OrNonClearFinishBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
        score: 300,
        heat: 11,
        bestHeat: 11,
        groups: 4,
        placed: 20,
        undoLeft: 1,
        undoStack: [],
      });

      // Timeline A (reversible loss): place o1 at (0,0) -> clears 5th group, hits heat 12 (143F Boiling), loses with undoLeft=1!
      const rA = await t.game('act', 'place', 0, 0, 0);
      t.equal([rA.ok, rA.G, (await t.state()).heat, (await t.state()).groups, (await t.state()).over],
        [true, 1, 12, 5, true],
        'Timeline A clears 5th group, reaches heat 12 (Boiling), and triggers reversible Game Over');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });

      const midCheck = await p.evaluate(k => {
        const raw = JSON.parse(localStorage.getItem(k));
        return {
          memLines: SAVE.stats.lines,
          memBoiled: SAVE.goals.boiled,
          memBestHeat: SAVE.stats.bestHeat,
          memBoilingAch: !!SAVE.ach.boiling,
          storedLines: raw.stats.lines,
          storedBoiled: raw.goals.boiled,
          storedBestHeat: raw.stats.bestHeat,
          storedBoilingAch: !!raw.ach.boiling,
        };
      }, KEY);
      t.equal(midCheck, {
        memLines: 0, memBoiled: 0, memBestHeat: 0, memBoilingAch: false,
        storedLines: 0, storedBoiled: 0, storedBestHeat: 0, storedBoilingAch: false,
      }, 'reversible Game Over does not leak undone-turn lines, boiled, bestHeat, or Boiling goal into SAVE');

      // Click #b-ovundo -> restores heat 11, groups 4, undoLeft 0!
      await p.click('#b-ovundo');
      await p.waitForFunction(() => window.__game.getState().scene === 'game' && !window.__game.getState().over, null, { timeout: 5000 });
      const rescued = await t.state();
      t.equal([rescued.heat, rescued.bestHeat, rescued.groups, rescued.undoLeft], [11, 11, 4, 0],
        'Post-Loss Undo restores exact pre-loss heat=11, bestHeat=11, groups=4, undoLeft=0');

      // Timeline B (irreversible lower refinish): place o1 at (2,1) -> clears NOTHING, cools below 12, ends irreversibly at 4 lines & bestHeat=11!
      const rB = await t.game('act', 'place', 0, 2, 1);
      t.equal([rB.ok, rB.G, (await t.state()).groups, (await t.state()).over], [true, 0, 4, true],
        'Timeline B places without clearing and ends irreversibly at 4 lines');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });

      const afterLower = await p.evaluate(k => {
        const raw = JSON.parse(localStorage.getItem(k));
        return {
          mem: {
            games: SAVE.stats.games,
            lines: SAVE.stats.lines,
            boiled: SAVE.goals.boiled,
            bestHeat: SAVE.stats.bestHeat,
            boilingAch: !!SAVE.ach.boiling,
            recent: SAVE.stats.recent.classic.slice(),
          },
          stored: {
            games: raw.stats.games,
            lines: raw.stats.lines,
            boiled: raw.goals.boiled,
            bestHeat: raw.stats.bestHeat,
            boilingAch: !!raw.ach.boiling,
            recent: raw.stats.recent.classic.slice(),
          },
          ovStats: $('ov-stats').textContent,
        };
      }, KEY);
      t.equal(afterLower.mem, { games: 1, lines: 4, boiled: 0, bestHeat: 11, boilingAch: false, recent: [301] },
        'in-memory SAVE records exact lower refinish metrics (lines=4, boiled=0, bestHeat=11, no boiling ach)');
      t.equal(afterLower.stored, { games: 1, lines: 4, boiled: 0, bestHeat: 11, boilingAch: false, recent: [301] },
        'localStorage records exact lower refinish metrics without phantom peaks');
      t.expect(!/Boiling Point/.test(afterLower.ovStats), 'Game Over does not list undone Boiling Point goal: ' + afterLower.ovStats);

      // Reload and confirm persisted metrics and Records match with zero Boiling award!
      await t.reload();
      await t.game('scene', 'records');
      const afterReload = await p.evaluate(k => {
        const raw = JSON.parse(localStorage.getItem(k));
        const boilingGot = [...document.querySelectorAll('#rec-goals li')].find(li => li.querySelector('b')?.textContent === 'Boiling Point')?.classList.contains('got');
        return {
          lines: raw.stats.lines,
          boiled: raw.goals.boiled,
          bestHeat: raw.stats.bestHeat,
          boilingAch: !!raw.ach.boiling,
          boilingGot,
        };
      }, KEY);
      t.equal(afterReload, { lines: 4, boiled: 0, bestHeat: 11, boilingAch: false, boilingGot: false },
        'after reload, Records and localStorage keep lines=4, boiled=0, bestHeat=11, and Boiling Point unearned');
    },
  },
  {
    name: 'W6-P-N01 (bfcache_daily_reversible_over_no_phantom_pure): pagehide/pageshow keeps persisted Daily Game Over reversible with zero premature writes, and non-persisted pagehide retires #b-ovundo cleanly',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const pressBtn = async sel => { if (mobile) await p.locator(sel).tap(); else await p.locator(sel).click(); };
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      const today = await p.evaluate(() => todayStr());
      await t.game('newGame', { mode: 'daily', date: today });
      await t.game('setState', {
        board: row0OrNonClearFinishBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
        score: 580,
        heat: 4,
        bestHeat: 4,
        groups: 3,
        placed: 18,
        undoLeft: 1,
        undoStack: [],
      });

      // Part A: Persisted bfcache pagehide -> pageshow on reversible Daily Game Over (Pure Soak eligible).
      const pl1 = await t.game('act', 'place', 0, 0, 0);
      t.equal([pl1.ok, pl1.G, (await t.state()).over], [true, 1, true],
        'Daily move clears row 0 and triggers reversible Game Over');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });

      const afterBfcache = await p.evaluate(([k, day]) => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        const raw = JSON.parse(localStorage.getItem(k) || 'null');
        return {
          ovUndoVisible: getComputedStyle($('b-ovundo')).display !== 'none',
          pendingExists: !!(S.pendingEnd && !S.pendingEnd.committed),
          memPlayed: SAVE.daily.played.slice(),
          memPure: (SAVE.daily.pure || []).slice(),
          memBest: SAVE.best.daily[day] || 0,
          memLines: SAVE.stats.lines,
          memGames: SAVE.stats.games,
          storedPlayed: raw ? raw.daily.played.slice() : [],
          storedPure: raw && Array.isArray(raw.daily.pure) ? raw.daily.pure.slice() : [],
          storedBest: raw && raw.best && raw.best.daily ? (raw.best.daily[day] || 0) : 0,
          storedLines: raw && raw.stats ? raw.stats.lines : 0,
          storedGames: raw && raw.stats ? raw.stats.games : 0,
        };
      }, [KEY, today]);

      t.equal(afterBfcache.ovUndoVisible, true, '#b-ovundo stays visible after persisted bfcache pageshow');
      t.equal(afterBfcache.pendingExists, true, 'S.pendingEnd stays deferred across persisted bfcache pagehide/pageshow');
      t.equal([
        afterBfcache.memPlayed, afterBfcache.memPure, afterBfcache.memBest, afterBfcache.memLines, afterBfcache.memGames,
        afterBfcache.storedPlayed, afterBfcache.storedPure, afterBfcache.storedBest, afterBfcache.storedLines, afterBfcache.storedGames,
      ], [[], [], 0, 0, 0, [], [], 0, 0, 0],
        'persisted bfcache pagehide/pageshow writes zero SAVE.daily.played/pure/best/stats before Undo is declined');
      await saveShot(t, 'bfcache-daily-over-reversible');

      // Click #b-ovundo and finish irreversibly on a lower non-clearing placement (score 581, lines 3, Pure Soak forfeited).
      await pressBtn('#b-ovundo');
      await p.waitForFunction(() => window.__game.getState().scene === 'game' && !window.__game.getState().over, null, { timeout: 5000 });
      t.equal((await t.state()).undoLeft, 0, 'Post-Loss Undo after bfcache consumes undoLeft to 0');
      const pl2 = await t.game('act', 'place', 0, 2, 1);
      t.equal([pl2.ok, pl2.G, (await t.state()).score, (await t.state()).over], [true, 0, 581, true],
        'refinished Daily run ends irreversibly at lower score 581 with 0 clears');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });

      const afterFinal = await p.evaluate(([k, day]) => {
        const raw = JSON.parse(localStorage.getItem(k));
        return {
          mem: { played: SAVE.daily.played.slice(), pure: (SAVE.daily.pure || []).slice(), best: SAVE.best.daily[day] || 0, lines: SAVE.stats.lines, games: SAVE.stats.games },
          stored: { played: raw.daily.played.slice(), pure: (raw.daily.pure || []).slice(), best: raw.best.daily[day] || 0, lines: raw.stats.lines, games: raw.stats.games },
        };
      }, [KEY, today]);
      t.equal(afterFinal.mem, { played: [today], pure: [], best: 581, lines: 3, games: 1 },
        'in-memory SAVE records exact lower Daily refinish without phantom Pure Soak');
      t.equal(afterFinal.stored, { played: [today], pure: [], best: 581, lines: 3, games: 1 },
        'localStorage records exact lower Daily refinish without phantom Pure Soak');

      // Part B: Non-persisted pagehide commits S.pendingEnd, clears S.undoStack, and hides #b-ovundo so it can never be undone.
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });
      await t.game('newGame', { mode: 'daily', date: today });
      await t.game('setState', {
        board: row0OrNonClearFinishBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
        score: 580, heat: 4, bestHeat: 4, groups: 3, placed: 18, undoLeft: 1, undoStack: [],
      });
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      const afterNonPersisted = await p.evaluate(([k, day]) => {
        $('b-ovundo').focus();
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
        const undoAttempt = doUndo();
        const raw = JSON.parse(localStorage.getItem(k));
        return {
          ovUndoVisible: getComputedStyle($('b-ovundo')).display !== 'none',
          ovRecHidden: $('ov-recovery').hidden,
          activeId: document.activeElement?.id || '',
          undoStackLen: S.undoStack.length,
          undoAttemptOk: undoAttempt.ok,
          scene: S.scene,
          storedPlayed: raw.daily.played.slice(),
          storedPure: (raw.daily.pure || []).slice(),
          storedBest: raw.best.daily[day] || 0,
          storedLines: raw.stats.lines,
        };
      }, [KEY, today]);
      t.equal([afterNonPersisted.ovUndoVisible, afterNonPersisted.ovRecHidden, afterNonPersisted.undoStackLen, afterNonPersisted.undoAttemptOk, afterNonPersisted.scene],
        [false, true, 0, false, 'over'],
        'non-persisted pagehide retires #b-ovundo and S.undoStack so committed Daily result cannot be undone');
      t.equal(afterNonPersisted.activeId, 'b-again', 'hiding focused #b-ovundo restores focus safely to #b-again');
      t.equal([afterNonPersisted.storedPlayed, afterNonPersisted.storedPure, afterNonPersisted.storedLines], [[today], [today], 4],
        'non-persisted pagehide commits Daily result cleanly once');
      t.expect(afterNonPersisted.storedBest > 581, 'non-persisted pagehide committed cleared Daily score (' + afterNonPersisted.storedBest + ')');
      await saveShot(t, 'nonpersisted-daily-over-retired');
    },
  },
  {
    name: 'W6-P-N01 (bfcache_classic_reversible_over_no_phantom_era_goal): pagehide/pageshow keeps persisted Classic Frontier/Boiling loss cleanly reversible across reload, and non-persisted pagehide retires #b-ovundo',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const pressBtn = async sel => { if (mobile) await p.locator(sel).tap(); else await p.locator(sel).click(); };
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
        setSetting('undo', 1);
      });

      await t.game('newGame', { mode: 'classic', seed: 307 });
      await t.game('setState', {
        board: row0OrNonClearFinishBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
        score: 148,
        heat: 11,
        bestHeat: 11,
        groups: 4,
        placed: 20,
        undoLeft: 1,
        undoStack: [],
      });

      // Timeline A: Clear row 0 -> crosses 150 (Frontier Springs) and reaches heat 12 (Boiling Point), ending in reversible Game Over.
      const rA = await t.game('act', 'place', 0, 0, 0);
      const stA = await t.state();
      t.equal([rA.ok, rA.G, stA.heat, stA.era, stA.over], [true, 1, 12, 1, true],
        'Classic move crosses Frontier Springs (era 1) and heat 12 (Boiling Point) into reversible Game Over');
      t.expect(stA.score >= 150, 'Classic score crossed 150 threshold (' + stA.score + ')');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });

      // Dispatch persisted bfcache pagehide -> pageshow and confirm zero premature commits.
      const afterBfcache = await p.evaluate(k => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        const raw = JSON.parse(localStorage.getItem(k) || 'null');
        return {
          ovUndoVisible: getComputedStyle($('b-ovundo')).display !== 'none',
          pendingExists: !!(S.pendingEnd && !S.pendingEnd.committed),
          memEraMax: SAVE.eraMax,
          memBoiling: !!SAVE.ach.boiling,
          memBestHeat: SAVE.stats.bestHeat,
          memLines: SAVE.stats.lines,
          storedEraMax: raw ? raw.eraMax : 0,
          storedBoiling: !!(raw && raw.ach && raw.ach.boiling),
          storedBestHeat: raw && raw.stats ? raw.stats.bestHeat : 0,
          storedLines: raw && raw.stats ? raw.stats.lines : 0,
        };
      }, KEY);
      t.equal([afterBfcache.ovUndoVisible, afterBfcache.pendingExists], [true, true],
        'persisted bfcache pagehide/pageshow keeps Classic Game Over deferred and #b-ovundo active');
      t.equal([
        afterBfcache.memEraMax, afterBfcache.memBoiling, afterBfcache.memBestHeat, afterBfcache.memLines,
        afterBfcache.storedEraMax, afterBfcache.storedBoiling, afterBfcache.storedBestHeat, afterBfcache.storedLines,
      ], [0, false, 0, 0, 0, false, 0, 0],
        'persisted bfcache pagehide/pageshow leaks zero Frontier eraMax, Boiling goal, bestHeat, or lines');

      // Take Post-Loss Undo -> finish irreversibly at score=149, heat<12 -> reload and verify Records + Fact Cards!
      await pressBtn('#b-ovundo');
      await p.waitForFunction(() => window.__game.getState().scene === 'game' && !window.__game.getState().over, null, { timeout: 5000 });
      const rB = await t.game('act', 'place', 0, 2, 1);
      const stB = await t.state();
      t.equal([rB.ok, rB.G, stB.score, stB.over], [true, 0, 149, true],
        'rescued Classic run finishes irreversibly at score=149 with 0 clears');
      t.expect(stB.heat < 12 && stB.bestHeat === 11, 'rescued Classic run stays below heat 12 (heat=' + stB.heat + ', bestHeat=' + stB.bestHeat + ')');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });

      await t.reload();
      await t.game('scene', 'records');
      const recAfterReload = await p.evaluate(k => {
        const raw = JSON.parse(localStorage.getItem(k));
        const boilingGot = [...document.querySelectorAll('#rec-goals li')].find(li => li.querySelector('b')?.textContent === 'Boiling Point')?.classList.contains('got');
        return {
          eraMax: raw.eraMax,
          boilingAch: !!raw.ach.boiling,
          bestHeat: raw.stats.bestHeat,
          lines: raw.stats.lines,
          bestClassic: raw.best.classic,
          boilingGot,
        };
      }, KEY);
      t.equal(recAfterReload, { eraMax: 0, boilingAch: false, bestHeat: 11, lines: 4, bestClassic: 149, boilingGot: false },
        'after reload, Classic localStorage and Records keep eraMax=0, boiling unset, bestHeat=11, lines=4, best=149');

      await t.game('scene', 'cards');
      const cardsAfterReload = await p.evaluate(() => {
        const frontier = document.querySelector('#cards-era article[data-card-id="era:frontier"]');
        return {
          exists: !!frontier,
          locked: frontier ? frontier.classList.contains('locked') : null,
          eraMax: SAVE.eraMax,
        };
      });
      t.equal(cardsAfterReload, { exists: true, locked: true, eraMax: 0 },
        'Fact Cards keeps Frontier Springs locked after bfcache Undo and lower refinish');
      await saveShot(t, 'bfcache-classic-cards-frontier-locked');

      // Non-persisted Classic pagehide commits Frontier + Boiling once and retires #b-ovundo cleanly.
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
        setSetting('undo', 1);
      });
      await t.game('newGame', { mode: 'classic', seed: 308 });
      await t.game('setState', {
        board: row0OrNonClearFinishBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
        score: 148, heat: 11, bestHeat: 11, groups: 4, placed: 20, undoLeft: 1, undoStack: [],
      });
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      const nonPersistedClassic = await p.evaluate(k => {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: false }));
        window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: false }));
        const raw = JSON.parse(localStorage.getItem(k));
        return {
          ovUndoVisible: getComputedStyle($('b-ovundo')).display !== 'none',
          undoStackLen: S.undoStack.length,
          undoOk: doUndo().ok,
          eraMax: raw.eraMax,
          boiling: !!(raw.ach && raw.ach.boiling),
          bestHeat: raw.stats.bestHeat,
        };
      }, KEY);
      t.equal(nonPersistedClassic, { ovUndoVisible: false, undoStackLen: 0, undoOk: false, eraMax: 1, boiling: true, bestHeat: 12 },
        'non-persisted Classic pagehide commits once and retires #b-ovundo so committed Frontier/Boiling cannot be undone');
    },
  },
];
