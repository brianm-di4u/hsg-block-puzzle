// WF-7 W3-B07 — W6-S1-02 (cohesion-last-fit, cohesion-base-heat):
// Teach the actual last-fit rule (play continues while any remaining piece fits; game ends only when none fit)
// and actual post-heating scoring rules (18/72/162 explicitly labeled as bases; heating happens before multiplying:
// cold single=23, cold crossing=108, heat-3 single=36, heat-3 crossing=162; placement & empty bonus distinct;
// zero unobserved turn-count diagnoses like "scattered pieces" or "crowded edges").
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W3_B07_OUT || '';
const EMPTY = () => new Array(81).fill(0);

function checkerBoard() {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

function rowBoard(withStray = false) {
  const b = EMPTY();
  for (let c = 0; c < 8; c++) b[c] = 1;
  if (withStray) b[80] = 2;
  return b;
}

function crossBoard(withStray = false) {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1;
  for (let r = 1; r < 9; r++) b[r * 9] = 2;
  if (withStray) b[80] = 3;
  return b;
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-02', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function writeTrace(t, name, payload) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'traces');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}-${t.viewport}.json`), JSON.stringify(payload, null, 2));
}

export const tests = [
  {
    name: 'W6-S1-02 cohesion-last-fit: checkerboard loss states none fit and play continues while any piece fits across bestG 1 & 2, Undo restores coexisting blocked wells, and no branch diagnoses unobserved causes',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, runs: [], reachableTips: {} };

      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      for (const bestG of [1, 2]) {
        await t.game('newGame', { mode: 'classic', seed: 8 });
        await t.game('setState', {
          board: checkerBoard(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: 480,
          ptsPlace: 180,
          ptsClear: 300,
          ptsBonus: 0,
          era: 2,
          heat: 3,
          bestHeat: 7,
          groups: 12,
          bestG,
          placed: 40,
          undoLeft: 1,
        });

        const before = await p.evaluate(() => ({
          score: S.score,
          placed: S.placed,
          over: S.over,
          fits: S.tray.map(x => (x ? fitsAnywhere(S.board, x.id) : null)),
          blockedCount: S.tray.filter(x => x && !fitsAnywhere(S.board, x.id)).length,
        }));
        t.equal([before.over, before.fits, before.blockedCount], [false, [true, false, false], 2],
          `bestG=${bestG}: two blocked pieces coexist with legal single o1`);
        if (bestG === 1) await saveShot(t, 'pressure-board-before');

        const res = await t.game('act', 'place', 0, 0, 1);
        t.equal(res.ok, true, `bestG=${bestG}: placing o1 at (0,1) succeeds`);
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        await t.waitFrames(2);

        const card = await p.evaluate(() => ({
          title: $('ov-title').textContent.trim(),
          sub: $('ov-sub').textContent.trim(),
          score: $('ov-score').textContent.trim(),
          tip: $('ov-tip').textContent.trim(),
          over: S.over,
          placed: S.placed,
          fits: S.tray.map(x => (x ? fitsAnywhere(S.board, x.id) : null)),
          undoVis: getComputedStyle($('b-ovundo')).display !== 'none',
        }));

        await saveShot(t, `pressure-over-bestG${bestG}`);

        t.equal([card.title, card.score, card.over, card.placed, card.fits, card.undoVis],
          ['No room left', '481', true, 41, [null, false, false], true],
          `bestG=${bestG}: loss card matches 481 checkerboard with 0 of 2 remaining fits`);

        // 1. States the actual cause in #ov-sub without repeating the preamble inside #ov-tip (W6-S1-06).
        t.expect(/none of your (?:2 )?remaining pieces fits?\b/i.test(card.sub),
          `bestG=${bestG}: #ov-sub states actual no-fit cause ("${card.sub}")`);
        t.expect(!/^None of your .*remaining pieces fits?\b/i.test(card.tip),
          `bestG=${bestG}: #ov-tip omits redundant cause preamble ("${card.tip}")`);

        // 2. On bestG >= 2 default tip, explicitly explains play continues while any remaining piece fits.
        if (bestG >= 2) {
          t.expect(/play continues while any remaining piece fits/i.test(card.tip),
            `bestG=${bestG}: #ov-tip explains play continues while any remaining piece fits ("${card.tip}")`);
        }

        // 3. Never says one blocked/stranded piece ends play or attributes an unobserved cause.
        t.expect(!/stranded piece ends|one blocked piece ends|scattered pieces|crowded edges|Early .*losses come from/i.test(card.tip),
          `bestG=${bestG}: #ov-tip avoids false single-block or unobserved-cause claim ("${card.tip}")`);

        if (bestG === 1) {
          // Explicit base labels + fourfold base + cold heated group amounts (108 vs 23) — never bare "scores 72".
          t.expect(!/2 at once scores 72\b/i.test(card.tip),
            `bestG=1: #ov-tip does not call unheated base 72 the score ("${card.tip}")`);
          t.expect(/72\s+base/i.test(card.tip) && /18\b[^.]*base/i.test(card.tip) && /4×/.test(card.tip),
            `bestG=1: #ov-tip explicitly labels 72 and 18 as bases with 4× base ratio ("${card.tip}")`);
          t.expect(/108\b/.test(card.tip) && /\b23\b/.test(card.tip) && /group/i.test(card.tip),
            `bestG=1: #ov-tip states cold heated group awards 108 vs 23 ("${card.tip}")`);
        }

        // Undo from loss card -> restores exact pre-loss board with 2 blocked pieces + 1 legal single!
        if (t.viewport === 'mobile') await p.tap('#b-ovundo');
        else await p.click('#b-ovundo');
        await p.waitForFunction(() => S.scene === 'game' && !S.over, null, { timeout: 4000 });
        await t.waitFrames(2);

        const afterUndo = await p.evaluate(() => ({
          scene: S.scene,
          over: S.over,
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          fits: S.tray.map(x => (x ? fitsAnywhere(S.board, x.id) : null)),
        }));
        t.equal(afterUndo, { scene: 'game', over: false, score: 480, placed: 40, undoLeft: 0, fits: [true, false, false] },
          `bestG=${bestG}: Undo restores 480 with both blocked wells coexisting alongside legal o1`);
        if (bestG === 1) await saveShot(t, 'pressure-after-undo');

        trace.runs.push({ bestG, before, card, afterUndo });
      }

      // Inspect every reachable overTip() branch across Classic, Daily Soak, and Springs.
      const reachable = await p.evaluate(() => {
        const bFull = new Array(81).fill(1);
        const bFourVents = bFull.slice(); bFourVents[0] = bFourVents[10] = bFourVents[20] = bFourVents[30] = 8;
        const bOneVent = bFull.slice(); bOneVent[0] = 8;
        const bTufa8 = bFull.slice(); for (let i = 0; i < 8; i++) bTufa8[i] = 7;
        const bTufa2 = bFull.slice(); bTufa2[0] = bTufa2[1] = 7;
        const dead2 = [null, { id: 'o4' }, { id: 'i2h' }];
        const dead1 = [null, null, { id: 'o9' }];
        const runTip = patch => {
          Object.assign(S, {
            mode: 'classic', board: bFull, tray: dead2, placed: 20, groups: 5, bestG: 2,
            cooled: 0, bestHeat: 6, heat: 2, springs: 0, over: true, won: false,
          }, patch);
          return { cause: overNoFitCause(), tip: overTip() };
        };
        return {
          classicShort0: runTip({ placed: 3, groups: 0, bestG: 0 }),
          classicZero40: runTip({ placed: 40, groups: 0, bestG: 0 }),
          classicBestG1: runTip({ placed: 40, groups: 6, bestG: 1, cooled: 0 }),
          classicCooled: runTip({ placed: 40, groups: 6, bestG: 2, cooled: 9, bestHeat: 3 }),
          classicDefault2: runTip({ placed: 40, groups: 12, bestG: 2, cooled: 0, tray: dead2 }),
          classicDefault1: runTip({ placed: 40, groups: 12, bestG: 2, cooled: 0, tray: dead1 }),
          dailyShort8Tufa: runTip({ mode: 'daily', placed: 3, groups: 0, board: bTufa8 }),
          dailyMid2Tufa: runTip({ mode: 'daily', placed: 20, groups: 4, board: bTufa2 }),
          dailyAllCleared: runTip({ mode: 'daily', placed: 30, groups: 10, bestG: 2, board: bFull }),
          springsShort0: runTip({ mode: 'springs', placed: 4, springs: 0, board: bOneVent }),
          springsZero12: runTip({ mode: 'springs', placed: 12, springs: 0, board: bOneVent }),
          springsPileup4: runTip({ mode: 'springs', placed: 20, springs: 12, board: bFourVents }),
          springsAct3At36: runTip({ mode: 'springs', placed: 35, springs: 36, board: bFourVents }),
          springsAct3At46: runTip({ mode: 'springs', placed: 45, springs: 46, board: bOneVent }),
          springsMid: runTip({ mode: 'springs', placed: 25, springs: 15, board: bOneVent }),
        };
      });
      trace.reachableTips = reachable;

      for (const [k, { cause, tip }] of Object.entries(reachable)) {
        t.expect(/^none of your .*remaining pieces fits?\b/i.test(cause), `${k}: overNoFitCause() states actual no-fit cause ("${cause}")`);
        t.expect(!/^None of your .*remaining pieces fits?\b/i.test(tip), `${k}: overTip() omits redundant cause preamble ("${tip}")`);
        t.expect(!/stranded piece ends|one blocked piece ends|scattered pieces|crowded edges|Early .*losses come from/i.test(tip),
          `${k}: no false single-block or unobserved turn-count diagnosis ("${tip}")`);
      }
      t.expect(/play continues while any remaining piece fits/i.test(reachable.classicDefault2.tip) &&
        /play continues while any remaining piece fits/i.test(reachable.classicDefault1.tip),
        'default branches retain any-fit continuation teaching');
      t.expect(!/pair .*vents/i.test(reachable.springsAct3At46.tip),
        `springsAct3At46: with 1 vent left does not advise pairing vents ("${reachable.springsAct3At46.tip}")`);

      await writeTrace(t, 'w6-s1-02-cohesion-last-fit', trace);
    },
  },
  {
    name: 'W6-S1-02 cohesion-base-heat: cold and heat-3 single & crossing group awards match 23/108/36/162 with distinct placement and empty bonus beside Help and loss text',
    async run(t) {
      const p = t.page;
      const fixtures = [
        { key: 'cold-single-nonempty', heat0: 0, board: rowBoard(true), place: [0, 0, 8], expHeat: 1, expMult: 1.25, expPlace: 1, expGroup: 23, expBonus: 0, expTotal: 24 },
        { key: 'cold-single-empty',    heat0: 0, board: rowBoard(false), place: [0, 0, 8], expHeat: 1, expMult: 1.25, expPlace: 1, expGroup: 23, expBonus: 375, expTotal: 399 },
        { key: 'cold-cross-nonempty',  heat0: 0, board: crossBoard(true), place: [0, 0, 0], expHeat: 2, expMult: 1.5, expPlace: 1, expGroup: 108, expBonus: 0, expTotal: 109 },
        { key: 'cold-cross-empty',     heat0: 0, board: crossBoard(false), place: [0, 0, 0], expHeat: 2, expMult: 1.5, expPlace: 1, expGroup: 108, expBonus: 450, expTotal: 559 },
        { key: 'heat3-single-nonempty',heat0: 3, board: rowBoard(true), place: [0, 0, 8], expHeat: 4, expMult: 2.0, expPlace: 1, expGroup: 36, expBonus: 0, expTotal: 37 },
        { key: 'heat3-single-empty',   heat0: 3, board: rowBoard(false), place: [0, 0, 8], expHeat: 4, expMult: 2.0, expPlace: 1, expGroup: 36, expBonus: 600, expTotal: 637 },
        { key: 'heat3-cross-nonempty', heat0: 3, board: crossBoard(true), place: [0, 0, 0], expHeat: 5, expMult: 2.25, expPlace: 1, expGroup: 162, expBonus: 0, expTotal: 163 },
        { key: 'heat3-cross-empty',    heat0: 3, board: crossBoard(false), place: [0, 0, 0], expHeat: 5, expMult: 2.25, expPlace: 1, expGroup: 162, expBonus: 675, expTotal: 838 },
      ];

      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      const results = [];
      for (const fx of fixtures) {
        await t.game('newGame', { mode: 'classic', seed: 12 });
        await t.game('setState', {
          board: fx.board,
          tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
          score: 0,
          ptsPlace: 0,
          ptsClear: 0,
          ptsBonus: 0,
          heat: fx.heat0,
          bestHeat: fx.heat0,
          groups: 0,
          placed: 0,
          clearRun: 0,
        });
        const [slot, r, c] = fx.place;
        const obs = await p.evaluate(([s, rr, cc]) => {
          const res = doPlace(s, rr, cc);
          const parts = pointParts(res);
          const pops = FX.filter(f => f.type === 'popup' || f.type === 'banner').map(f => ({
            type: f.type, text: f.text, sub: f.sub || '',
          }));
          return {
            ok: res.ok,
            G: res.G,
            heat: S.heat,
            mult: res.mult,
            points: res.points,
            clearPts: res.clearPts,
            bonus: res.bonus,
            ptsPlace: S.ptsPlace,
            ptsClear: S.ptsClear,
            ptsBonus: S.ptsBonus,
            parts,
            pops,
          };
        }, [slot, r, c]);
        await p.waitForFunction(() => $('live').textContent.includes('points.'), null, { timeout: 2000 });
        obs.live = await p.evaluate(() => $('live').textContent.trim());

        t.equal([obs.ok, obs.heat, obs.mult, obs.ptsPlace, obs.clearPts, obs.bonus, obs.points],
          [true, fx.expHeat, fx.expMult, fx.expPlace, fx.expGroup, fx.expBonus, fx.expTotal],
          `${fx.key}: exact rules table arithmetic (group=${fx.expGroup}, place=${fx.expPlace}, bonus=${fx.expBonus}, total=${fx.expTotal})`);
        t.equal(obs.ptsPlace + obs.ptsClear + obs.ptsBonus, obs.points,
          `${fx.key}: distinct breakdown sums to total`);
        t.expect(obs.parts.some(([v, k]) => v === fx.expPlace && k === 'placement') &&
          obs.parts.some(([v, k]) => v === fx.expGroup && k === 'groups') &&
          (fx.expBonus === 0 || obs.parts.some(([v, k]) => v === fx.expBonus && k === 'empty board bonus')),
          `${fx.key}: pointParts keeps placement, groups, and empty bonus distinct (${JSON.stringify(obs.parts)})`);
        t.expect(obs.live.includes(`+${fx.expTotal} points.`) &&
          obs.live.includes(`${fx.expPlace} placement`) &&
          obs.live.includes(`${fx.expGroup} groups`),
          `${fx.key}: spoken award keeps placement and group points distinct ("${obs.live}")`);
        if (fx.expBonus > 0) {
          t.expect(obs.live.includes(`${fx.expBonus} empty board bonus`),
            `${fx.key}: spoken award distinguishes empty board bonus ${fx.expBonus}`);
        }
        results.push({ key: fx.key, ...obs });
      }

      // Inspect #sc-help Scoring & heat copy and game-over bestG=1 tip side by side.
      await t.game('scene', 'help');
      await t.waitFrames(2);
      await saveShot(t, 'help-scoring-and-heat');

      const help = await p.evaluate(() => {
        const items = [...document.querySelectorAll('#sc-help li')].map(el => el.textContent.replace(/\s+/g, ' ').trim());
        const paras = [...document.querySelectorAll('#sc-help p')].map(el => el.textContent.replace(/\s+/g, ' ').trim());
        const scoringLine = items.find(s => /18\s*×\s*groups²/i.test(s)) || '';
        const placeLine = items.find(s => /\+1 for each tile/i.test(s)) || '';
        const emptyLine = items.find(s => /\+300\s*×\s*heat multiplier/i.test(s)) || '';
        const endPara = paras.find(s => /game ends when none/i.test(s)) || '';
        const dunbarLine = items.find(s => /the boiling springs/i.test(s)) || '';
        return { scoringLine, placeLine, emptyLine, endPara, dunbarLine };
      });

      t.expect(/base/i.test(help.scoringLine) && /\b18\b/.test(help.scoringLine) && /\b72\b/.test(help.scoringLine) && /\b162\b/.test(help.scoringLine),
        `#sc-help labels 18, 72, and 162 explicitly as base points ("${help.scoringLine}")`);
      t.expect(!/Clearing 1 group scores 18\b/i.test(help.scoringLine),
        `#sc-help no longer calls unheated 18 the score ("${help.scoringLine}")`);
      t.expect(/heats the water first/i.test(help.scoringLine) && /\b23\b/.test(help.scoringLine) && /\b108\b/.test(help.scoringLine),
        `#sc-help explains heating happens before multiplying with cold 23 and 108 group awards ("${help.scoringLine}")`);
      t.expect(help.placeLine.length > 0 && help.emptyLine.length > 0,
        '#sc-help keeps placement (+1/tile) and empty-board (+300 × heat multiplier) bullets distinct');
      t.expect(/play continues while any/i.test(help.endPara) && /game ends when none/i.test(help.endPara),
        `#sc-help explains play continues while any piece fits ("${help.endPara}")`);
      t.expect(help.dunbarLine.includes('"the boiling springs"'),
        'CD-WF1-07: Dunbar "the boiling springs" wording preserved verbatim');

      const lossTip = await p.evaluate(() => {
        Object.assign(S, { mode: 'classic', board: new Array(81).fill(1), tray: [null, { id: 'o4' }, { id: 'i2h' }], placed: 40, groups: 12, bestG: 1, cooled: 0, bestHeat: 5, over: true, won: false });
        return overTip();
      });
      t.expect(/72\s+base/i.test(lossTip) && /18\b[^.]*base/i.test(lossTip) && /108\b/.test(lossTip) && /\b23\b/.test(lossTip),
        `loss tip aligns with rules table and labels 18/72 as base ("${lossTip}")`);

      await writeTrace(t, 'w6-s1-02-cohesion-base-heat', { viewport: t.viewport, results, help, lossTip });
    },
  },
];
