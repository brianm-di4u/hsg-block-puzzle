// Wave 2, Batch W2-B05 — W1-P-N06 (merged W2-S5-03, W6-S1-05):
// Align Records, 440-group Goal, and Water card instructions with eligible groups from
// finished Classic, Daily Soak and Springs games; verify Trail exclusion, finish boundary,
// all three eligible scoring modes, Undo + re-finish once-only ledger accounting, and exact copy.
const KEY = 'hs-thermal-blocks-v1';
const RUN_KEY = 'hs-thermal-blocks-runs-v1';
const CARD1_TEXT = 'Tufa is the white-to-tan rock left where evaporating spring water drops dissolved minerals along the bluff.';

// Board where placing o1 at (0,0) clears strictly row 0 (1 group) and leaves zero room for o4 or o9.
function oneRowFinishBoard() {
  const b = Array(81).fill(2);
  for (const [r, c] of [[0,0],[1,4],[2,0],[2,8],[3,1],[4,2],[4,7],[5,3],[6,5],[7,0],[7,6],[8,7]]) {
    b[r * 9 + c] = 0;
  }
  return b;
}

// Board where placing o1 at (0,0) clears row 0 (1 group) while leaving room for o1 in slot 1 (game stays alive).
function oneRowMidGameBoard() {
  const b = Array(81).fill(0);
  for (let c = 1; c < 9; c++) b[c] = 1;
  b[40] = 2;
  return b;
}

async function seedAt24(t) {
  await t.page.evaluate(([k, rk]) => {
    localStorage.clear();
    localStorage.removeItem(rk);
    const sv = defaultSave();
    sv.settings.tipsSeen = true;
    sv.settings.motion = 'reduced';
    sv.stats.lines = 24;
    localStorage.setItem(k, JSON.stringify(sv));
  }, [KEY, RUN_KEY]);
  await t.reload();
}

export const tests = [
  {
    name: 'W1-P-N06 (tbp-water-eligibility): Records, 440-group goal, and Water cards match finished scoring-mode eligibility and finish boundary',
    async run(t) {
      const p = t.page;
      await seedAt24(t);

      // 1. Inspect Water cards and Records copy before any play.
      await t.game('scene', 'cards');
      const cardsCopy = await p.evaluate(() => ({
        placesSub: $('cards-sub').textContent,
        waterSub: $('cards-water-sub').textContent,
        firstCard: document.querySelectorAll('#cards-water .card')[0]?.textContent || '',
        streakCard: document.querySelectorAll('#cards-water .card')[6]?.textContent || '',
        firstLocked: document.querySelectorAll('#cards-water .card')[0]?.classList.contains('locked'),
      }));
      t.equal(cardsCopy.firstLocked, true, '25-group Water card starts locked at 24 lifetime groups');
      t.expect(!/in any mode/i.test(cardsCopy.placesSub) && !/in any mode/i.test(cardsCopy.waterSub) && !/in any mode/i.test(cardsCopy.firstCard),
        'no inaccurate "in any mode" wording remains on Fact cards');
      t.expect(/finished/i.test(cardsCopy.firstCard) && /Classic/.test(cardsCopy.firstCard) && /Daily Soak/.test(cardsCopy.firstCard) && /Springs/.test(cardsCopy.firstCard),
        'locked Water card identifies finished Classic, Daily Soak and Springs games: ' + cardsCopy.firstCard);
      t.expect(/finished/i.test(cardsCopy.waterSub) && /Classic/.test(cardsCopy.waterSub) && /Daily Soak/.test(cardsCopy.waterSub) && /Springs/.test(cardsCopy.waterSub),
        'Water section subtitle identifies finished Classic, Daily Soak and Springs games: ' + cardsCopy.waterSub);
      t.expect(/Daily Soak 3 days in a row/i.test(cardsCopy.streakCard), 'Daily streak card stays separate');

      await t.game('scene', 'records');
      const recBefore = await p.evaluate(() => ({
        aqYrs: $('rec-aq-yrs').textContent,
        recAge: $('rec-age').textContent,
        goal440: [...document.querySelectorAll('#rec-goals li')].find(li => li.textContent.includes('Four Thousand Years'))?.textContent || '',
      }));
      t.equal(recBefore.aqYrs, '240 / 4,400 years', 'Records aquifer starts at 240 / 4,400 years');
      t.expect(/finished/i.test(recBefore.recAge) && /Classic/.test(recBefore.recAge) && /Daily Soak/.test(recBefore.recAge) && /Springs/.test(recBefore.recAge),
        'Records #rec-age identifies finished Classic, Daily Soak and Springs games: ' + recBefore.recAge);
      t.expect(/finished/i.test(recBefore.goal440) && /Classic/.test(recBefore.goal440) && /Daily Soak/.test(recBefore.goal440) && /Springs/.test(recBefore.goal440),
        '440-group Goal identifies finished Classic, Daily Soak and Springs games: ' + recBefore.goal440);

      // 2. Solve Display Spring (Trail, 1 group cleared) -> stays at 24 / 240 years, card stays locked.
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      const tr = await t.game('act', 'place', 0, 8, 3);
      t.equal(tr.ok && tr.G === 1, true, 'Display Spring solved with 1 group clear');
      await p.waitForSelector('#sc-win.on', { timeout: 6000 });
      await t.game('scene', 'records');
      t.equal(await p.evaluate(() => [SAVE.stats.lines, $('rec-aq-yrs').textContent]), [24, '240 / 4,400 years'],
        'Trail solve leaves lifetime groups at 24 and aquifer at 240 / 4,400 years');
      await t.game('scene', 'cards');
      t.equal(await p.evaluate(() => document.querySelectorAll('#cards-water .card')[0].classList.contains('locked')), true,
        '25-group Water card stays locked after Trail solve');

      // 3. Finish boundary: clearing 1 group mid-Classic (not yet finished) still leaves SAVE.stats.lines === 24.
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: oneRowMidGameBoard(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 10, placed: 5, groups: 0, over: false, won: false });
      const mid = await t.game('act', 'place', 0, 0, 0);
      t.equal(mid.ok && mid.G === 1, true, 'mid-run Classic clears 1 row');
      t.equal(await p.evaluate(() => [S.over, SAVE.stats.lines]), [false, 24],
        'mid-run Classic clear does not credit lifetime lines until game finishes');

      // Now end the Classic run -> credits the 1 qualifying group (24 -> 25), reflects 250 years, opens 1 Water card.
      await t.game('setState', { board: Array(81).fill(2), tray: [{ id: 'o9' }, { id: 'o9' }, null] });
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await t.game('scene', 'records');
      const recAfter = await p.evaluate(() => ({
        lines: SAVE.stats.lines,
        aqYrs: $('rec-aq-yrs').textContent,
        recAge: $('rec-age').textContent,
      }));
      t.equal([recAfter.lines, recAfter.aqYrs], [25, '250 / 4,400 years'], 'finished Classic credits 25 groups and 250 / 4,400 years');
      t.expect(recAfter.recAge.includes('250 of 4,400 years'), 'Records age line updates to 250 of 4,400 years: ' + recAfter.recAge);
      await t.checkLayout();
      await t.shot('w2-b05-records-water');

      await t.game('scene', 'cards');
      const afterCards = await p.evaluate(() => {
        const cards = [...document.querySelectorAll('#cards-water .card')];
        return {
          openFlags: cards.map(c => !c.classList.contains('locked')),
          firstText: cards[0].textContent,
          waterSub: $('cards-water-sub').textContent,
        };
      });
      t.equal(afterCards.openFlags, [true, false, false, false, false, false, false, false], 'exactly 1 Water card opens at 25 groups');
      t.expect(afterCards.firstText.includes(CARD1_TEXT), 'exact approved Water card #1 text preserved');
      t.expect(afterCards.waterSub.startsWith('1 of 8 collected.'), 'Water subtitle reports 1 of 8 collected');
      await p.evaluate(() => document.getElementById('sec-water').scrollIntoView({ block: 'start' }));
      await t.waitFrames(2);
      await t.shot('w2-b05-cards-water');
    },
  },
  {
    name: 'W1-P-N06 (sight_water_path): separate copies from 24 groups verify Trail exclusion and Classic, Daily Soak, and Springs credit',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;

      // Path A: Spring Trail stays 24 and locked.
      await seedAt24(t);
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'place', 0, 8, 3);
      await p.waitForSelector('#sc-win.on', { timeout: 6000 });
      t.equal(await p.evaluate(() => SAVE.stats.lines), 24, 'Trail path stays at 24');

      // Paths B, C, D: each eligible scoring mode from a clean 24-group copy reaches 25 and opens card #1 once.
      for (const mode of ['classic', 'daily', 'springs']) {
        await seedAt24(t);
        await t.game('newGame', { mode });
        await t.game('setState', {
          board: oneRowFinishBoard(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
          score: 10, placed: 5, groups: 0, undoLeft: 0, over: false, won: false,
        });
        const r = await t.game('act', 'place', 0, 0, 0);
        t.equal(r.ok && r.G === 1, true, mode + ': clears 1 qualifying group and finishes');
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        const res = await p.evaluate(() => ({
          lines: SAVE.stats.lines,
          newCards: UI.newCards.slice(),
          openFlags: WATER_CARDS.map(c => waterCardOpen(c)),
          card1: WATER_CARDS[0].text,
        }));
        t.equal(res.lines, 25, mode + ': reaches 25 lifetime groups');
        t.equal(res.newCards, ['Water’s age: 250 years'], mode + ': awards first Water card once');
        t.equal(res.openFlags, [true, false, false, false, false, false, false, false],
          mode + ': only 250-year Water card opens; streak cards stay locked');
        t.equal(res.card1, CARD1_TEXT, mode + ': Water card wording exact');
      }
    },
  },
  {
    name: 'W1-P-N06 (cohesion-water-ledger): Trail exclusion plus Undo and re-finish credit each eligible group exactly once',
    async run(t) {
      const p = t.page;
      await seedAt24(t);

      // Trail solve first -> still 24 and locked.
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'place', 0, 8, 3);
      await p.waitForSelector('#sc-win.on', { timeout: 6000 });
      t.equal(await p.evaluate(() => SAVE.stats.lines), 24, 'Trail leaves 24');

      // Classic with 1 Undo left: clear 1 row and lose -> 25 groups, card unlocked.
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', {
        board: oneRowFinishBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
        score: 10, placed: 5, groups: 0, undoLeft: 1, undoStack: [], over: false, won: false,
      });
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      // W6-P-N01: reversible loss defers stats.lines commit until Undo is declined or exhausted.
      t.equal(await p.evaluate(() => SAVE.stats.lines), 24, 'reversible Classic finish defers stats.lines at 24 while undoLeft=1');

      // Undo the loss and replay the exact same 1-group loss -> must NOT double-count to 26.
      await p.click('#b-ovundo');
      t.equal((await t.state()).scene, 'game', 'Undo returns to game');
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      t.equal(await p.evaluate(() => SAVE.stats.lines), 25, 're-finishing same 1-group run after Undo stays at 25 (no double credit)');

      // Revisit Cards -> 250-year card unlocked once with exact wording.
      await t.game('scene', 'cards');
      const cardInfo = await p.evaluate(() => ({
        openCount: [...document.querySelectorAll('#cards-water .card:not(.locked)')].length,
        firstText: document.querySelectorAll('#cards-water .card')[0].textContent,
      }));
      t.equal(cardInfo.openCount, 1, 'exactly 1 Water card unlocked');
      t.expect(cardInfo.firstText.includes(CARD1_TEXT), 'exact approved Water card text intact after Undo re-finish');

      // Second check: Undo then clear 1 additional group (total 2 in run) -> increments strictly by +1 to 26.
      await seedAt24(t);
      await t.game('newGame', { mode: 'classic' });
      const bExtra = oneRowFinishBoard();
      await t.game('setState', {
        board: bExtra,
        tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
        score: 10, placed: 5, groups: 0, undoLeft: 1, undoStack: [], over: false, won: false,
      });
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      t.equal(await p.evaluate(() => SAVE.stats.lines), 24, 'initial reversible 1-group finish defers stats.lines at 24');
      await p.click('#b-ovundo');
      // Now complete col 0 while keeping rows 2, 7 and box 0 incomplete -> clears strictly row 0 + col 0 (2 groups) and leaves no room for o9.
      const bTwo = oneRowFinishBoard();
      bTwo[2 * 9 + 0] = 2; bTwo[7 * 9 + 0] = 2;
      bTwo[2 * 9 + 1] = 0; bTwo[7 * 9 + 1] = 0;
      await p.evaluate((b) => { S.board = b; }, bTwo);
      const r2 = await t.game('act', 'place', 0, 0, 0);
      t.equal(r2.G, 2, 'post-Undo placement clears 2 groups');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      t.equal(await p.evaluate(() => SAVE.stats.lines), 26, 'post-Undo 2-group finish credits only the +1 incremental group (24 + 2 = 26)');
    },
  },
];
