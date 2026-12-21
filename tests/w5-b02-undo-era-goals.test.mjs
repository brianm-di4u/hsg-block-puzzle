// WF-7 Wave 5, Batch W5-B02 — W6-S1-01 (absorbs W6-S3-05):
// Mid-run & Post-Loss Undo reconcile pending Classic Era postcards and mid-run placement goals
// without downward mutation against monotonic SAVE MERGE CORE (CD-WF6-13), commit them once past
// undo reach or irreversible run end, and pluralize '1 point' vs 'N points' in fillOver().
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B02_OUT || '';
const KEY = 'hs-thermal-blocks-v1';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-01', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

const empty = () => new Array(81).fill(0);

// Board with a 3-cell horizontal gap at (0,0..2) plus isolated 1-cell holes in other rows/cols/boxes
// so placing i3h (+3 -> 151) crosses Frontier Springs, undoing back to 148, and placing o1 at (0,0) (+1 -> 149)
// leaves zero room for o9 or o4 -> immediate Game Over at 149 (1 point short of Frontier Springs 150)!
function board148To151Or149() {
  const b = new Array(81).fill(1);
  // Leave (0,0), (0,1), (0,2) open (3-wide slot for i3h; placing o1 at (0,0) leaves (0,1),(0,2) too small for i3h/o4/o9)
  // Plus isolated 1-cell holes preventing any row/col/3x3 clear on either placement.
  for (const [r, c] of [[0, 0], [0, 1], [0, 2], [0, 8], [1, 4], [2, 2], [3, 1], [4, 5], [5, 7], [6, 0], [7, 3], [8, 6]]) {
    b[r * 9 + c] = 0;
  }
  return b;
}

// Board where placing o1 at (0,0) clears row 0 and empties the whole board (earning 'clear-spring' and 'first-soak')
// while keeping the run alive, AND placing o1 at (4,4) clears nothing and can end on a follow-up board.
function clearSpringBoard() {
  const b = empty();
  for (let c = 1; c < 9; c++) b[c] = 1;
  return b;
}

// Board where placing o1 at (0,0) clears row 0 from heat=11 -> heat=12 (earning 'boiling' and 'first-soak').
function boilingClearBoard() {
  const b = empty();
  for (let c = 1; c < 9; c++) b[c] = 1;
  b[80] = 2; // not empty so clear-spring does not trigger
  return b;
}

export const tests = [
  {
    name: 'W6-S1-01 (undo_rolls_back_era_postcard_and_pluralization): crossing 148->151 Frontier Springs then Undo and finishing at 149 omits postcard, keeps Frontier locked after reload, and renders singular 1 point',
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

      await t.game('newGame', { mode: 'classic', seed: 101 });
      await t.game('setState', {
        board: board148To151Or149(),
        tray: [{ id: 'i3h' }, { id: 'o1' }, { id: 'o4' }],
        score: 148,
        ptsPlace: 148,
        ptsClear: 0,
        ptsBonus: 0,
        era: 0,
        heat: 0,
        bestHeat: 0,
        groups: 0,
        placed: 20,
        undoLeft: 1,
        undoStack: [],
      });

      // Place i3h at (0,0) -> 148 + 3 = 151 (crosses Frontier Springs 150 and ends on reversible loss since o4/o1... wait: o1 still fits at (0,8)! So run stays alive mid-run!)
      const plCross = await t.game('act', 'place', 0, 0, 0);
      t.equal([plCross.ok, (await t.state()).score, (await t.state()).era], [true, 151, 1],
        'placing i3h crosses 150 into Frontier Springs (era 1) mid-run');

      const whilePending = await p.evaluate(k => ({
        memEraMax: SAVE.eraMax,
        storedEraMax: JSON.parse(localStorage.getItem(k)).eraMax,
        newEras: (UI.newEras || []).slice(),
        fresh: [...UI.freshCards],
      }), KEY);
      t.equal([whilePending.memEraMax, whilePending.storedEraMax], [0, 0],
        'SAVE.eraMax stays deferred at 0 while the crossing move is still within undo reach');
      t.equal(whilePending.newEras, ['Frontier Springs'], 'UI.newEras shows provisional Frontier Springs');

      // Immediately Undo back to 148!
      const u = await t.game('act', 'undo');
      t.equal(u.ok, true, 'mid-run Undo succeeds');
      const afterUndo = await p.evaluate(k => ({
        score: S.score,
        era: S.era,
        undoLeft: S.undoLeft,
        memEraMax: SAVE.eraMax,
        storedEraMax: JSON.parse(localStorage.getItem(k)).eraMax,
        newEras: (UI.newEras || []).slice(),
        freshEras: [...UI.freshCards].filter(id => id.startsWith('era:')),
      }), KEY);
      t.equal(afterUndo, {
        score: 148,
        era: 0,
        undoLeft: 0,
        memEraMax: 0,
        storedEraMax: 0,
        newEras: [],
        freshEras: [],
      }, 'Undo cleanly rolls back era, UI.newEras, UI.freshCards, and keeps SAVE.eraMax at 0');

      // Now finish at 149 with a 1-point move (o1 at (0,0) on a board where o4 and i3h cannot fit)!
      const bFinish = board148To151Or149();
      bFinish[0 * 9 + 1] = 1; // block (0,1) so i3h (3-wide) cannot fit anywhere; only o1 fits at (0,0), leaving o4 & i3h dead!
      bFinish[0 * 9 + 2] = 1;
      await p.evaluate(b => { S.board = b; S.tray = [{ id: 'i3h' }, { id: 'o1' }, { id: 'o4' }]; }, bFinish);
      const plEnd = await t.game('act', 'place', 1, 0, 0);
      t.equal([plEnd.ok, (await t.state()).score, (await t.state()).over], [true, 149, true],
        '1-point move finishes Classic irreversibly at 149');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      await t.waitFrames(2);

      const ov = await p.evaluate(() => ({
        rows: [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]),
        statsText: $('ov-stats').textContent,
        ovEra: $('ov-era').textContent,
      }));
      t.equal(ov.rows.find(([k]) => k === 'Era reached'), ['Era reached', 'Ancient Valley'],
        'Game Over reports Era reached: Ancient Valley');
      t.equal(ov.rows.find(([k]) => k === 'To Frontier Springs'), ['To Frontier Springs', '1 point'],
        'Game Over pluralizes singular "1 point" (not "1 points"): ' + JSON.stringify(ov.rows));
      t.expect(!ov.rows.some(([k]) => /Era postcard/i.test(k)),
        'Game Over omits Era postcard collected row after Undo: ' + JSON.stringify(ov.rows));
      await saveShot(t, 'over-149-singular-point');
      await p.evaluate(() => {
        const pb = document.querySelector('#sc-over .panel-body');
        if (pb) pb.scrollTop = pb.scrollHeight;
      });
      await t.waitFrames(2);
      await saveShot(t, 'over-149-singular-point-stats');

      // Reload and verify Fact Cards keeps Frontier Springs locked and localStorage eraMax === 0!
      await t.reload();
      await t.game('scene', 'cards');
      const cardsReload = await p.evaluate(k => ({
        storedEraMax: JSON.parse(localStorage.getItem(k)).eraMax,
        memEraMax: SAVE.eraMax,
        eraSub: $('cards-era-sub').textContent.trim(),
        frontierLocked: document.querySelector('#cards-era [data-card-id="era:frontier"]')?.classList.contains('locked'),
      }), KEY);
      t.equal([cardsReload.storedEraMax, cardsReload.memEraMax, cardsReload.frontierLocked], [0, 0, true],
        'Frontier Springs stays locked in Fact Cards and SAVE.eraMax === 0 after reload');
      t.expect(cardsReload.eraSub.startsWith('1 of 7 collected'), 'album stays at 1 of 7 collected: ' + cardsReload.eraSub);

      // Positive control: crossing 150 and advancing past undo reach DOES commit eraMax === 1 and unlocks Frontier Springs!
      await t.game('newGame', { mode: 'classic', seed: 102 });
      await t.game('setState', { board: empty(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 149, era: 0, undoLeft: 1, undoStack: [] });
      await t.game('act', 'place', 0, 0, 0); // score 150, era 1 (pending, undoLeft 1)
      t.equal(await p.evaluate(() => SAVE.eraMax), 0, 'positive control: eraMax deferred on crossing move while undoLeft=1');
      await t.game('act', 'place', 1, 0, 2); // second placement pushes crossing move past undo reach (undoLeft=1)
      t.equal(await p.evaluate(k => [SAVE.eraMax, JSON.parse(localStorage.getItem(k)).eraMax], KEY), [1, 1],
        'positive control: eraMax flushes to 1 once crossing move passes undo reach');
    },
  },
  {
    name: 'W6-S1-01 (undo_rolls_back_midrun_placement_goal): earning clear-spring or boiling mid-run then Undo and finishing without re-earning omits goal on Game Over and Records after reload',
    async run(t) {
      const p = t.page;
      for (const cfg of [
        { label: 'clear-spring', goalId: 'clear-spring', goalName: 'Clear Spring', board: clearSpringBoard(), heat: 0 },
        { label: 'boiling', goalId: 'boiling', goalName: 'Boiling Point', board: boilingClearBoard(), heat: 11 },
      ]) {
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('undo', 1);
        });
        await t.game('newGame', { mode: 'classic', seed: 202 });
        await t.game('setState', {
          board: cfg.board.slice(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }],
          score: 10,
          heat: cfg.heat,
          bestHeat: cfg.heat,
          groups: 0,
          placed: 5,
          undoLeft: 1,
          undoStack: [],
        });

        // Execute the placement that earns the placement goal mid-run.
        const r = await t.game('act', 'place', 0, 0, 0);
        t.equal([r.ok, r.G], [true, 1], cfg.label + ': clearing move placed');

        const whilePending = await p.evaluate(([k, gid]) => ({
          memAch: !!SAVE.ach[gid],
          storedAch: !!JSON.parse(localStorage.getItem(k)).ach[gid],
          earned: (UI.earned || []).slice(),
        }), [KEY, cfg.goalId]);
        t.equal([whilePending.memAch, whilePending.storedAch], [false, false],
          cfg.label + ': SAVE.ach stays deferred while move is still undoable');
        t.expect(whilePending.earned.includes(cfg.goalName),
          cfg.label + ': UI.earned provisionally includes ' + cfg.goalName);

        // Immediately trigger Undo!
        const u = await t.game('act', 'undo');
        t.equal(u.ok, true, cfg.label + ': Undo succeeds');

        const afterUndo = await p.evaluate(([k, gid]) => ({
          memAch: !!SAVE.ach[gid],
          storedAch: !!JSON.parse(localStorage.getItem(k)).ach[gid],
          earned: (UI.earned || []).slice(),
          undoLeft: S.undoLeft,
        }), [KEY, cfg.goalId]);
        t.equal([afterUndo.memAch, afterUndo.storedAch, afterUndo.earned, afterUndo.undoLeft],
          [false, false, [], 0], cfg.label + ': Undo clears provisional goal and leaves SAVE.ach clean');

        // Finish irreversibly without re-earning that goal (place on blocked board, no clear, undoLeft=0).
        const finBoard = board148To151Or149();
        finBoard[1] = 1; finBoard[2] = 1;
        await p.evaluate(b => { S.board = b; S.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }]; }, finBoard);
        await t.game('act', 'place', 0, 0, 0);
        await p.waitForSelector('#sc-over.on', { timeout: 5000 });

        const ovStats = await p.textContent('#ov-stats');
        t.expect(!ovStats.includes(cfg.goalName) && !/Goals earned/.test(ovStats),
          cfg.label + ': Game Over does not list undone goal: ' + ovStats);

        // Reload and inspect Records -> goal must remain unearned!
        await t.reload();
        await t.game('scene', 'records');
        const recCheck = await p.evaluate(([k, gid, gname]) => {
          const item = [...document.querySelectorAll('#rec-goals li')].find(li => li.textContent.includes(gname));
          return {
            storedAch: !!JSON.parse(localStorage.getItem(k)).ach[gid],
            memAch: !!SAVE.ach[gid],
            gotClass: !!item?.classList.contains('got'),
            text: item?.textContent || '',
          };
        }, [KEY, cfg.goalId, cfg.goalName]);
        t.equal([recCheck.storedAch, recCheck.memAch, recCheck.gotClass], [false, false, false],
          cfg.label + ': Records shows goal unearned after reload (' + recCheck.text + ')');
      }

      // Positive control: re-earning a previously undone goal and committing past undo reach DOES persist it!
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
        setSetting('undo', 1);
      });
      await t.game('newGame', { mode: 'classic', seed: 203 });
      await t.game('setState', {
        board: clearSpringBoard(),
        tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
        score: 10,
        heat: 0,
        groups: 0,
        placed: 5,
        undoLeft: 1,
        undoStack: [],
      });
      await t.game('act', 'place', 0, 0, 0); // earns clear-spring + first-soak (pending)
      await t.game('act', 'undo');           // rolls back both; undoLeft is now 0!
      await t.game('act', 'place', 0, 0, 0); // re-earns both with undoLeft=0 -> commits immediately!
      const reEarned = await p.evaluate(k => ({
        mem: [!!SAVE.ach['clear-spring'], !!SAVE.ach['first-soak']],
        stored: [!!JSON.parse(localStorage.getItem(k)).ach['clear-spring'], !!JSON.parse(localStorage.getItem(k)).ach['first-soak']],
        earned: (UI.earned || []).slice(),
      }), KEY);
      t.equal(reEarned.mem, [true, true], 'positive control: re-earned goals commit when undoLeft=0');
      t.equal(reEarned.stored, [true, true], 'positive control: re-earned goals persist in localStorage');
      t.expect(reEarned.earned.includes('Clear Spring') && reEarned.earned.includes('First Soak'),
        'positive control: re-earned goals appear in UI.earned');
    },
  },
  {
    name: 'W6-S1-01 (w6_s3_05_undo_reconciles_era_postcard): fresh Classic at 140 crossing 150 then Undo and finishing at 142 leaves Ancient Valley, empty UI.newEras, and SAVE.eraMax === 0',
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
      // Row 0 nearly full -> placing o1 at (0,0) clears row 0 (+1 + 18 = +19 -> 159 >= 150 Frontier Springs!)
      const bCross = clearSpringBoard();
      bCross[80] = 2; // prevent Clear Spring
      await t.game('setState', {
        board: bCross,
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o9' }],
        score: 140,
        ptsPlace: 140,
        ptsClear: 0,
        ptsBonus: 0,
        era: 0,
        heat: 0,
        bestHeat: 0,
        groups: 0,
        placed: 18,
        undoLeft: 1,
        undoStack: [],
      });

      const r1 = await t.game('act', 'place', 0, 0, 0);
      t.equal([r1.ok, (await t.state()).era], [true, 1], 'crossing move reaches Frontier Springs (era 1)');

      const u = await t.game('act', 'undo');
      t.equal([u.ok, (await t.state()).score, (await t.state()).era], [true, 140, 0],
        'Undo restores score 140 and era 0');

      // Now finish at 142 (placing i2h (+2) on a board leaving no room for o9/o1... wait: make only i2h fit and leave o4, o9 dead!)
      const b142 = board148To151Or149();
      b142[2] = 1; // leave strictly (0,0),(0,1) for i2h (+2 -> 142), and all other holes are isolated 1-cells so o4 & o9 cannot fit!
      await p.evaluate(b => { S.board = b; S.tray = [{ id: 'o4' }, { id: 'i2h' }, { id: 'o9' }]; }, b142);
      const r2 = await t.game('act', 'place', 1, 0, 0);
      t.equal([r2.ok, (await t.state()).score, (await t.state()).over], [true, 142, true],
        'finishes at 142 without re-crossing 150');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });

      const final = await p.evaluate(k => ({
        eraMax: SAVE.eraMax,
        storedEraMax: JSON.parse(localStorage.getItem(k)).eraMax,
        newEras: (UI.newEras || []).slice(),
        rows: [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]),
      }), KEY);
      t.equal([final.eraMax, final.storedEraMax, final.newEras], [0, 0, []],
        'SAVE.eraMax stays 0 and UI.newEras is empty');
      t.equal(final.rows.find(([k]) => k === 'Era reached'), ['Era reached', 'Ancient Valley'],
        'Game Over reports Era reached: Ancient Valley');
      t.equal(final.rows.find(([k]) => k === 'To Frontier Springs'), ['To Frontier Springs', '8 points'],
        'Game Over reports plural "8 points" to Frontier Springs');
      t.expect(!final.rows.some(([k]) => /Era postcard/i.test(k)),
        'Game Over omits Era postcard collected: Frontier Springs row');
    },
  },
];
