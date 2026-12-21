// Wave 5 Batch W5-B01 — W6-S3-03: restore HEAT_CHAIN_BELOW = 8 (< 9 per CD-WF1-04) so Classic
// and Daily Standard hit the calibrated 143°F Boiling payoff band without altering Springs heat.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';
import { measure } from '../tools/difficulty-sim.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = path.join(HERE, '..', 'index.html');
const EMPTY = () => new Array(81).fill(0);

export const tests = [
  {
    name: 'W6-S3-03 chain heat adds +2 below heat 8 in Classic and Daily and leaves Springs unchanged',
    node: true,
    async run(t) {
      const R = loadRules(HTML);
      t.equal(R.HEAT_CHAIN_BELOW, 8, 'HEAT_CHAIN_BELOW restored to 8 (< 9 per CD-WF1-04)');

      for (const mode of ['classic', 'daily']) {
        for (const [h0, clearRun0, expDelta, label] of [
          [6, 1, 2, 'chain clear at heat 6 adds +2 (6 -> 8)'],
          [7, 1, 2, 'chain clear at heat 7 adds +2 (7 -> 9)'],
          [8, 1, 1, 'chain clear at heat 8 adds +1 (8 -> 9, chain cap reached)'],
          [6, 0, 1, 'non-chain first clear at heat 6 adds +1 (6 -> 7)'],
        ]) {
          const g = R.freshGame(mode);
          g.board = EMPTY();
          for (let c = 1; c < 9; c++) g.board[c] = 1;
          g.board[80] = 2; // prevent Clear Spring bonus distortion
          g.tray = [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }];
          g.heat = h0;
          g.clearRun = clearRun0;
          const res = R.applyMove(g, 0, 0, 0);
          t.expect(res.ok && res.G === 1, `${mode}: 1-group clear succeeded (${label})`);
          t.equal(g.heat - h0, expDelta, `${mode}: ${label}`);
        }
      }

      // Springs must stay unaffected: no chain bonus at heat 6 or 7, only +1 clear (+1 per opened vent).
      for (const [h0, hasVent, expDelta] of [
        [6, false, 1],
        [7, false, 1],
        [6, true, 2],
      ]) {
        const g = R.freshGame('springs');
        g.board = EMPTY();
        for (let c = 1; c < 9; c++) g.board[c] = 1;
        if (hasVent) g.board[4] = 8;
        g.board[80] = 2;
        g.tray = [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }];
        g.heat = h0;
        g.clearRun = 1;
        const res = R.applyMove(g, 0, 0, 0);
        t.expect(res.ok && res.G === 1, `springs: clear ok (heat ${h0}, vent=${hasVent})`);
        t.equal(g.heat - h0, expDelta, `springs: heat ${h0} vent=${hasVent} adds +${expDelta} (no chain heat)`);
      }
    },
  },
  {
    name: 'W6-S3-03 Classic Standard and Daily Standard boil rates sit in calibrated band (120 games)',
    node: true,
    async run(t) {
      const results = measure(['standard'], 120, { includeDaily: true });
      const classic = results.find(r => r.mode === 'classic' && r.diff === 'standard');
      const daily = results.find(r => r.mode === 'daily' && r.diff === 'standard');
      t.log(
        `classic standard: boil=${classic.boilGames}/${classic.games} (${classic.boilGamePct}%), ` +
        `boilMoves=${classic.boilMovePct}%, scoreP50=${classic.score[1]}; ` +
        `daily standard: boil=${daily.boilGames}/${daily.games} (${daily.boilGamePct}%), ` +
        `boilMoves=${daily.boilMovePct}%, scoreP50=${daily.score[1]}`
      );
      t.expect(
        classic.boilGamePct >= 30 && classic.boilGamePct <= 55,
        `Classic Standard boil-reach in 30%..55% (got ${classic.boilGamePct}%)`
      );
      t.expect(
        classic.boilMovePct <= 10,
        `Classic Standard boil-move share <= 10% (got ${classic.boilMovePct}%)`
      );
      t.expect(
        classic.score[1] >= 5800 && classic.score[1] <= 7600,
        `Classic Standard median score in 5800..7600 (got ${classic.score[1]})`
      );
      t.expect(
        daily.boilGamePct >= 22 && daily.boilGamePct <= 45,
        `Daily Standard boil-reach in 22%..45% (got ${daily.boilGamePct}%)`
      );
    },
  },
  {
    name: 'W6-S3-03 How to play documents below 115°F chain warmth in Classic and Daily Soak',
    async run(t) {
      await t.page.click('#sc-title button[data-go="help"]');
      await t.page.waitForFunction(() => document.querySelector('#sc-help.on') !== null);
      const helpText = await t.page.locator('#sc-help .panel-body').innerText();
      t.expect(
        /back-to-back clears warm water faster below 115°F in Classic and Daily Soak/i.test(helpText),
        'Help states back-to-back clears warm water faster below 115°F in Classic and Daily Soak'
      );
      t.expect(/dropping 2 steps from 102°F up/i.test(helpText), 'Help preserves Springs cooling wording');
      t.expect(/"the boiling springs"/.test(helpText), 'Help preserves verbatim Dunbar boiling springs quote');
      t.expect(
        !/HEAT_CHAIN_BELOW|CD-WF|W6-S3|OQ-WF|patch|calibrated/i.test(helpText),
        'Help contains zero internal spec or balance-patch prose (CD-WF1-07)'
      );
    },
  },
];
