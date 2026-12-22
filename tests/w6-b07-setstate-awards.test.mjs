// WF-7 Wave 6 Batch W6-B07 — W6-S1-07 (w6_s1_07_setstate_clears_prior_awards):
// window.__game.setState() resets UI.earned, UI.newEras, and UI.newCards so sequential
// test-harness scenarios never leak prior-scenario awards into Game Over #ov-stats.

function checkerBoard() {
  const b = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) {
    if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  }
  return b;
}

// Row 0 cols 1..8 filled, rows 1..8 checkerboard (no 3x3 o9 fits even after row 0 clears).
function row0EndBoard() {
  const b = checkerBoard();
  for (let c = 0; c < 9; c++) b[c] = c === 0 ? 0 : 1;
  return b;
}

export const tests = [
  {
    name: 'W6-S1-07 (w6_s1_07_setstate_clears_prior_awards): sequential setState resets UI.earned, UI.newEras, and UI.newCards with zero Game Over leakage',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        SAVE.stats.lines = 24; // 1 group away from 25 -> Water's age: 250 years
        SAVE.eraMax = 2;       // Gilded Spa already owned; crossing 800 earns Roaring Spa Town
        persist();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      // Scenario 1: single real clearing placement populates UI.earned, UI.newEras, AND UI.newCards natively.
      await t.game('newGame', { mode: 'classic', seed: 71 });
      await t.game('setState', {
        board: row0EndBoard(),
        tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
        score: 790,
        ptsPlace: 790,
        ptsClear: 0,
        ptsBonus: 0,
        era: 2,
        heat: 0,
        bestHeat: 0,
        groups: 0,
        placed: 20,
        undoLeft: 0,
        undoStack: [],
        over: false,
        won: false,
      });
      const r1 = await t.game('act', 'place', 0, 0, 0);
      t.equal([r1.ok, r1.G], [true, 1], 'Scenario 1: row-0 clear placed cleanly');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await t.waitFrames(2);

      const afterScen1 = await p.evaluate(() => ({
        earned: (UI.earned || []).slice(),
        newEras: (UI.newEras || []).slice(),
        newCards: (UI.newCards || []).slice(),
        rows: [...document.querySelectorAll('#ov-stats dt')].map(d => [d.textContent.trim(), d.nextElementSibling.textContent.trim()]),
      }));
      t.expect(afterScen1.earned.includes('First Soak'), 'Scenario 1 populated UI.earned: ' + JSON.stringify(afterScen1.earned));
      t.expect(afterScen1.newEras.includes('Roaring Spa Town'), 'Scenario 1 populated UI.newEras: ' + JSON.stringify(afterScen1.newEras));
      t.expect(afterScen1.newCards.includes('Water’s age: 250 years'), 'Scenario 1 populated UI.newCards: ' + JSON.stringify(afterScen1.newCards));

      // Scenario 2: immediately call setState() on the same page WITHOUT newGame() for a separate pressure-loss board.
      await t.game('setState', {
        scene: 'game',
        mode: 'classic',
        board: checkerBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 480,
        ptsPlace: 180,
        ptsClear: 300,
        ptsBonus: 0,
        era: 2,
        heat: 3,
        bestHeat: 3,
        groups: 12,
        placed: 40,
        undoLeft: 1,
        undoStack: [],
        over: false,
        won: false,
      });

      const rightAfterSetState = await p.evaluate(() => ({
        earned: (UI.earned || []).slice(),
        newEras: (UI.newEras || []).slice(),
        newCards: (UI.newCards || []).slice(),
      }));
      t.equal(rightAfterSetState, { earned: [], newEras: [], newCards: [] },
        'setState() immediately clears UI.earned, UI.newEras, and UI.newCards');

      // Place losing o1 at (0,1) to open #sc-over on Scenario 2.
      const r2 = await t.game('act', 'place', 0, 0, 1);
      t.equal([r2.ok, (await t.state()).over], [true, true], 'Scenario 2: losing placement ends game');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await t.waitFrames(2);

      const afterScen2 = await p.evaluate(() => ({
        earned: (UI.earned || []).slice(),
        newEras: (UI.newEras || []).slice(),
        newCards: (UI.newCards || []).slice(),
        rows: [...document.querySelectorAll('#ov-stats dt')].map(d => [d.textContent.trim(), d.nextElementSibling.textContent.trim()]),
        awardLinks: [...document.querySelectorAll('#ov-stats [data-link-key^="award:"]')].map(el => el.textContent.trim()),
      }));
      t.equal({ earned: afterScen2.earned, newEras: afterScen2.newEras, newCards: afterScen2.newCards },
        { earned: [], newEras: [], newCards: [] },
        'Scenario 2 Game Over holds zero leaked award arrays');
      t.equal(afterScen2.awardLinks, [],
        'Scenario 2 #ov-stats exposes zero leaked award links');
      t.expect(!afterScen2.rows.some(([k]) => /Goals earned|Era postcard|Fact card collected/i.test(k)),
        'Scenario 2 #ov-stats leaks zero prior Goals/Era/Fact card rows: ' + JSON.stringify(afterScen2.rows));
      t.expect(!afterScen2.rows.some(([, v]) => v.includes('First Soak') || v.includes('250 years') || v === 'Roaring Spa Town'),
        'Scenario 2 #ov-stats contains zero leaked award values from Scenario 1: ' + JSON.stringify(afterScen2.rows));

      // Scenario 3 (positive control): setState() clearing prior awards still permits Scenario 3's own genuine awards.
      await p.evaluate(() => {
        SAVE.stats.lines = 49; // 1 group away from 50 -> Water's age: 500 years
        persist();
        S.ledger = normalizeLedger(freshLedger());
      });
      await t.game('setState', {
        scene: 'game',
        mode: 'classic',
        board: row0EndBoard(),
        tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
        score: 1490,
        ptsPlace: 1490,
        ptsClear: 0,
        ptsBonus: 0,
        era: 3,
        heat: 0,
        bestHeat: 0,
        groups: 0,
        placed: 30,
        undoLeft: 0,
        undoStack: [],
        over: false,
        won: false,
      });
      const r3 = await t.game('act', 'place', 0, 0, 0);
      t.equal([r3.ok, r3.G], [true, 1], 'Scenario 3: row-0 clear placed cleanly');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await t.waitFrames(2);
      const afterScen3 = await p.evaluate(() => ({
        newEras: (UI.newEras || []).slice(),
        newCards: (UI.newCards || []).slice(),
        rows: [...document.querySelectorAll('#ov-stats dt')].map(d => [d.textContent.trim(), d.nextElementSibling.textContent.trim()]),
      }));
      t.equal(afterScen3.newEras, ['Midcentury Vapors'], 'Scenario 3 legitimately earns only Midcentury Vapors (no leaked Roaring Spa Town)');
      t.equal(afterScen3.newCards, ['Water’s age: 500 years'], 'Scenario 3 legitimately earns only Water’s age: 500 years (no leaked 250 years)');
      t.expect(afterScen3.rows.some(([k, v]) => k === 'Era postcard collected' && v === 'Midcentury Vapors'),
        'Scenario 3 #ov-stats shows its own Era postcard link');
      t.expect(afterScen3.rows.some(([k, v]) => k === 'Fact card collected' && v === 'Water’s age: 500 years'),
        'Scenario 3 #ov-stats shows its own Water card link');
    },
  },
];
