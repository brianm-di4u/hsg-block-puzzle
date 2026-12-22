// Wave 5/6 (W6-S3-01 / CD-WF1-03 / CD-WF6-11): round-indexed Springs Basin Surge (Round 30 Relaxed/Standard,
// Round 34 Master; zero active-vent walls; zero tufa) + steeper 47/47 flow bonus, surge non-vent clear attenuation,
// surge mercy step-down, victory-only hosted board:springs gate, and local 47/47 best distinction.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';
import { measure, measureSpringsStrategy } from '../tools/difficulty-sim.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = path.join(HERE, '..', 'index.html');
const OUT_DIR = process.env.W6_B01_OUT || '';
const EMPTY = () => new Array(81).fill(0);

function quantile(arr, p) {
  const a = arr.slice().sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(p * a.length))];
}

function playSpringsBot(R, diff, seed, policy = 'honest') {
  let ns = seed;
  const noise = () => ((ns = (ns * 1103515245 + 12345) >>> 0) / 4294967296);
  const g = R.freshGame('springs');
  g.rng = 1000 + seed;
  g.diff = diff;
  R.setupGame(g, {});
  let n = 0;
  let accountingOk = true;
  while (!g.over && n < 3000) {
    let occ = 0;
    const vRow = new Int8Array(9), vCol = new Int8Array(9), vBox = new Int8Array(9);
    for (let i = 0; i < 81; i++) {
      if (g.board[i]) occ++;
      if (g.board[i] === 8) {
        const rr = Math.floor(i / 9), cc = i % 9;
        vRow[rr]++; vCol[cc]++; vBox[Math.floor(rr / 3) * 3 + Math.floor(cc / 3)]++;
      }
    }
    const wantStall =
      (policy === 'stall-46-forever' && g.springs >= 45) ||
      (policy === 'stall-46-then-win' && g.springs >= 45 && occ <= 44 && g.round < 76);

    let best = -1e9, bestM = null, fallback = -1e9, fallbackM = null;
    g.tray.forEach((t, k) => {
      if (!t) return;
      const p = R.PIECES[t.id];
      for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
        if (!R.canPlace(g.board, t.id, r, c)) continue;
        const b = g.board.slice();
        for (const [dr, dc] of p.cells) b[(r + dr) * 9 + c + dc] = 1;
        let contact = 0, holes = 0, ventAlign = 0;
        for (const [dr, dc] of p.cells) {
          const rr = r + dr, cc = c + dc;
          ventAlign += vRow[rr] + vCol[cc] + vBox[Math.floor(rr / 3) * 3 + Math.floor(cc / 3)];
          for (const [a, d] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const nr = rr + a, nc = cc + d;
            if (nr < 0 || nr > 8 || nc < 0 || nc > 8 || (b[nr * 9 + nc] && !p.cells.some(([x, y]) => x === dr + a && y === dc + d))) contact++;
          }
        }
        for (let i = 0; i < 81; i++) if (!b[i]) {
          const rr = Math.floor(i / 9), cc = i % 9;
          if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, d]) => { const x = rr + a, y = cc + d; return x < 0 || x > 8 || y < 0 || y > 8 || b[x * 9 + y]; })) holes++;
        }
        const clr = R.findClears(b);
        let clearedVents = 0;
        if (clr.length) {
          const seen = new Set();
          for (const gr of clr) for (const i of gr.cells) if (g.board[i] === 8 && !seen.has(i)) { seen.add(i); clearedVents++; }
        }
        const clears = clr.length;
        const wouldWin = g.springs + clearedVents >= 47;
        const sc = wantStall
          ? (clears * clears * 600 + clears * 400 - clearedVents * 300 + contact * 3 - holes * 25 + noise())
          : (clears * 1000 + clearedVents * 120 + Math.min(10, ventAlign * 0.4) + contact * 3 - holes * 25 + noise());
        if (wantStall && wouldWin) {
          if (sc > fallback) { fallback = sc; fallbackM = [k, r, c]; }
        } else if (sc > best) {
          best = sc; bestM = [k, r, c];
        }
      }
    });
    const m = bestM || fallbackM;
    if (!m) break;
    R.applyMove(g, m[0], m[1], m[2]);
    if ((g.ptsPlace | 0) + (g.ptsClear | 0) + (g.ptsBonus | 0) !== g.score) accountingOk = false;
    n++;
  }
  return { won: g.won, springs: g.springs, score: g.score, round: g.round, accountingOk };
}

async function saveFrame(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s3-01', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S3-02 Springs surge onset (R30 Standard/Relaxed, R34 Master), vent-independence, zero tufa & >=+18pp separation',
    node: true,
    async run(t) {
      const R = loadRules(HTML);
      t.equal(
        R.SPRINGS_FATIGUE_ROUND,
        { relaxed: 30, standard: 30, master: 34 },
        'SPRINGS_FATIGUE_ROUND locked at R30 Relaxed/Standard and R34 Master (CD-WF1-03 / CD-WF6-11)'
      );
      t.expect(typeof R.springsFatigueRound === 'function', 'springsFatigueRound helper exported');

      for (const diff of ['relaxed', 'standard', 'master']) {
        const onset = diff === 'master' ? 34 : 30;
        const draws = (round, activeVents) => {
          const g = Object.assign(R.freshGame('springs'), { diff, springs: 10, round, rng: 12345 });
          for (let i = 0; i < activeVents; i++) g.board[i * 2] = 8;
          return Array.from({ length: 80 }, () => R.pickPiece(g)).join(',');
        };
        t.equal(draws(onset - 2, 2), draws(onset - 1, 2), `${diff}: round ${onset - 2} === round ${onset - 1} (pre-surge)`);
        t.expect(draws(onset - 1, 2) !== draws(onset, 2), `${diff}: surge activates at round ${onset}`);
        t.equal(draws(onset - 1, 2), draws(onset - 1, 6), `${diff}: round ${onset - 1} independent of active vents (CD-WF1-03)`);
        t.equal(draws(onset, 2), draws(onset, 6), `${diff}: round ${onset} independent of active vents (CD-WF1-03)`);
      }

      // Zero tufa stones in Springs setup or across turns (CD-WF6-01).
      const gTufa = R.freshGame('springs');
      gTufa.rng = 42;
      R.setupGame(gTufa, {});
      t.equal(R.count(gTufa.board, 7), 0, 'Springs starts with zero tufa stones (CD-WF6-01)');

      // 120-game calibration + strategy separation gate.
      const sim = measure(['relaxed', 'standard', 'master'], 120);
      const spRel = sim.find(r => r.mode === 'springs' && r.diff === 'relaxed');
      const spStd = sim.find(r => r.mode === 'springs' && r.diff === 'standard');
      const spMas = sim.find(r => r.mode === 'springs' && r.diff === 'master');
      const strat = measureSpringsStrategy(120, 'standard');
      const chasePct = +(strat.chase.won * 100 / 120).toFixed(1);
      const blindPct = +(strat.blind.won * 100 / 120).toFixed(1);
      const sepPp = +(chasePct - blindPct).toFixed(1);
      const masPct = +(spMas.won * 100 / 120).toFixed(1);

      t.log(
        `springs relaxed=${spRel.won}/120, standard=${spStd.won}/120 (${chasePct}%), master=${spMas.won}/120 (${masPct}%); ` +
        `strategy chase=${chasePct}% (p50 ${strat.chase.score[1]}) vs blind=${blindPct}% (p50 ${strat.blind.score[1]}) -> +${sepPp} pp`
      );
      t.expect(chasePct >= 55, `Standard skilled win rate >= 55% (got ${chasePct}%)`);
      t.expect(masPct >= 28, `Master skilled win rate >= 28% (got ${masPct}%)`);
      t.expect(sepPp >= 18, `Standard vent-chase vs vent-blind separation >= +18 pp (got +${sepPp} pp)`);
      t.expect(
        strat.chase.score[1] > strat.blind.score[1],
        `Standard vent-chase median score (${strat.chase.score[1]}) > vent-blind (${strat.blind.score[1]})`
      );
      for (const s of [spRel, spStd, spMas]) {
        t.equal(s.overshootWins, 0, `${s.diff}: zero >47 overshoots`);
        t.equal(s.phantomDeals, 0, `${s.diff}: zero phantom deals`);
      }
    },
  },
  {
    name: 'W6-S3-01 (springs_honest_win_beats_stall_46_all_diffs): steeper 47/47 flow bonus + surge non-vent clear attenuation strictly beats stall-46-forever & stall-46-then-win across 100 paired seeds on Relaxed, Standard & Master',
    node: true,
    async run(t) {
      const R = loadRules(HTML);

      // 1. Deterministic bonus curve tapering cleanly to 0 by Round 66, surge non-vent clear attenuation, & exact integer accounting.
      const runWinAt = (round) => {
        const g = R.freshGame('springs');
        g.board = EMPTY();
        for (let c = 1; c < 9; c++) g.board[c] = 1;
        g.board[4] = 8;
        g.board[80] = 2;
        g.springs = 46;
        g.round = round;
        g.score = 4000; g.ptsPlace = 800; g.ptsClear = 3200; g.ptsBonus = 0;
        g.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
        const res = R.applyMove(g, 0, 0, 0);
        return { g, res };
      };
      const fast = runWinAt(25);
      const mid = runWinAt(35);
      const late = runWinAt(55);
      const slow = runWinAt(66);
      t.equal(fast.res.winBonus, 5740, 'round 25 winBonus = (66 - 25) * 140 = 5740');
      t.equal(mid.res.winBonus, 4340, 'round 35 winBonus = (66 - 35) * 140 = 4340');
      t.equal(late.res.winBonus, 1540, 'round 55 winBonus = (66 - 55) * 140 = 1540');
      t.equal(slow.res.winBonus, 0, 'round 66+ winBonus tapers to 0 (no flat stall floor)');
      for (const [lbl, x] of [['fast', fast], ['mid', mid], ['late', late], ['slow', slow]]) {
        t.expect(x.g.won && x.g.over, `${lbl}: 47th vent wins`);
        t.equal(
          x.g.ptsPlace + x.g.ptsClear + x.g.ptsBonus,
          x.g.score,
          `${lbl}: ptsPlace + ptsClear + ptsBonus === score`
        );
      }

      // Non-vent clears attenuate during active Basin Surge while vent-opening clears keep full points.
      const runClear = (round, withVent) => {
        const g = R.freshGame('springs');
        g.board = EMPTY();
        for (let c = 1; c < 9; c++) g.board[c] = 1;
        if (withVent) g.board[4] = 8;
        g.board[80] = 2;
        g.springs = 30;
        g.round = round;
        g.heat = 8;
        g.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
        const res = R.applyMove(g, 0, 0, 0);
        return { g, res };
      };
      const preSurgeNoVent = runClear(29, false);
      const surgeNoVentR30 = runClear(30, false);
      const surgeNoVentR45 = runClear(45, false);
      const surgeWithVentR45 = runClear(45, true);
      t.expect(surgeNoVentR30.res.clearPts < preSurgeNoVent.res.clearPts,
        `surge R30 non-vent clearPts (${surgeNoVentR30.res.clearPts}) < pre-surge R29 (${preSurgeNoVent.res.clearPts})`);
      t.expect(surgeNoVentR45.res.clearPts < surgeNoVentR30.res.clearPts,
        `deep surge R45 non-vent clearPts (${surgeNoVentR45.res.clearPts}) < R30 (${surgeNoVentR30.res.clearPts})`);
      t.expect(surgeWithVentR45.res.clearPts > preSurgeNoVent.res.clearPts,
        `surge R45 vent-opening clearPts (${surgeWithVentR45.res.clearPts}) stays unattenuated (+1 vent heat)`);

      // 2. 100 paired deterministic seeds across ALL THREE difficulties: honest 47/47 vs stall-46-forever AND stall-46-then-win.
      const SEEDS = 100;
      let allAccounted = true;
      for (const diff of ['relaxed', 'standard', 'master']) {
        const honestWins = [];
        const stallForever = [];
        const stallThenWin = [];
        for (let i = 0; i < SEEDS; i++) {
          const h = playSpringsBot(R, diff, 7 + i, 'honest');
          const sf = playSpringsBot(R, diff, 7 + i, 'stall-46-forever');
          const sw = playSpringsBot(R, diff, 7 + i, 'stall-46-then-win');
          if (!h.accountingOk || !sf.accountingOk || !sw.accountingOk) allAccounted = false;
          if (h.won) honestWins.push(h.score);
          stallForever.push(sf);
          stallThenWin.push(sw);
        }
        const hP50 = quantile(honestWins, 0.5), hP90 = quantile(honestWins, 0.9), hMax = Math.max(...honestWins);
        for (const [policy, runs] of [['stall-46-forever', stallForever], ['stall-46-then-win', stallThenWin]]) {
          const scores = runs.map(x => x.score);
          const sP50 = quantile(scores, 0.5), sP90 = quantile(scores, 0.9), sMax = Math.max(...scores);
          const loss46OverP50 = runs.filter(x => !x.won && x.springs >= 45 && x.score > hP50).length;
          t.log(`${diff} honest(${honestWins.length}/${SEEDS})=${hP50}/${hP90}/${hMax} vs ${policy}=${sP50}/${sP90}/${sMax} loss46>p50=${loss46OverP50}`);
          t.expect(hP50 > sP50, `${diff}: honest 47/47 p50 (${hP50}) > ${policy} p50 (${sP50})`);
          t.expect(hP90 > sP90, `${diff}: honest 47/47 p90 (${hP90}) > ${policy} p90 (${sP90})`);
          t.expect(hMax > sMax, `${diff}: honest 47/47 max (${hMax}) > ${policy} max (${sMax})`);
          t.equal(loss46OverP50, 0, `${diff}: 0 losing 46/47 ${policy} runs exceed honest winP50`);
        }
      }
      t.expect(allAccounted, 'ptsPlace + ptsClear + ptsBonus === score across all 900 runs');
    },
  },
  {
    name: 'W6-S3-02 Springs Help copy, active surge HUD/canvas cue (incl. 320px bigText) & 47/47 winBonus in SAVE.best.springs + buildShareSnapshot',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };

      try {
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
        });

        // 1. Help documents Round 30 / Round 34 Master basin surge & 47-spring flow bonus while preserving CD-WF0-03 & CD-WF1-07.
        await t.game('scene', 'help');
        const helpText = await p.locator('#sc-help .panel-body').innerText();
        t.expect(/Round 30/i.test(helpText) && /Round 34 on Master/i.test(helpText), 'Help documents Round 30 and Round 34 on Master surge');
        t.expect(/47-spring flow bonus/i.test(helpText), 'Help documents 47-spring flow bonus');
        t.expect(
          helpText.includes('Hot Springs is usually said to have 47 springs; one source says 43 still flow, and NPS says "about four dozen".'),
          'Help preserves verbatim 47-springs local fact (CD-WF0-03)'
        );
        t.expect(!/SPRINGS_FATIGUE|CD-WF|W6-S3|cap32|patch|calibrated/i.test(helpText), 'Help has zero internal spec prose (CD-WF1-07)');

        // 2. Active surge signal in infoLine() & canvasText() at Round 30 (Standard) and Round 34 (Master), silent before onset.
        await t.game('act', 'setting', 'difficulty', 'standard');
        await t.game('newGame', { mode: 'springs', seed: 47 });
        await t.game('act', 'hideToast');
        await t.game('setState', { springs: 24, round: 29, score: 2400 });
        await t.waitFrames(2);
        let info = await t.game('act', 'infoLine');
        let ct = await t.game('act', 'canvasText');
        let canvasAll = ct.texts.map(x => x.text).join(' | ');
        t.expect(!/Surge R/i.test(info) && !/Surge R/i.test(canvasAll), `Standard R29 has no active surge badge (info="${info}")`);

        await t.game('setState', { springs: 24, round: 30, score: 2400 });
        await t.waitFrames(2);
        info = await t.game('act', 'infoLine');
        ct = await t.game('act', 'canvasText');
        canvasAll = ct.texts.map(x => x.text).join(' | ');
        t.expect(/Surge R30/i.test(info), `Standard R30 infoLine surfaces active surge: "${info}"`);
        t.expect(/Surge R30/i.test(canvasAll), `Standard R30 canvasText surfaces active surge: "${canvasAll}"`);
        await saveFrame(t, 'springs-surge-r30');

        // Narrow 320x568 bigText mobile check to ensure surge cue stays legible and never clips.
        if (mobile) {
          await p.setViewportSize({ width: 320, height: 568 });
          await t.game('act', 'setting', 'bigText', true);
          await t.waitFrames(3);
          const ct320 = await t.game('act', 'canvasText');
          const txt320 = ct320.texts.map(x => x.text).join(' | ');
          t.expect(/Surge R30/i.test(txt320), `Mobile 320x568 bigText preserves Surge R30 cue: "${txt320}"`);
          await saveFrame(t, 'springs-surge-r30-320-bigtext');
          await t.game('act', 'setting', 'bigText', false);
          await p.setViewportSize(origVp);
          await t.waitFrames(2);
        }

        // Master starts at Round 34 (silent at R33, active at R34).
        await t.game('act', 'setting', 'difficulty', 'master');
        await t.game('newGame', { mode: 'springs', seed: 47 });
        await t.game('setState', { springs: 24, round: 33, score: 2400 });
        await t.waitFrames(2);
        info = await t.game('act', 'infoLine');
        ct = await t.game('act', 'canvasText');
        t.expect(!/Surge R/i.test(info) && !/Surge R/i.test(ct.texts.map(x => x.text).join(' | ')), 'Master R33 has no active surge badge');

        await t.game('setState', { springs: 24, round: 34, score: 2400 });
        await t.waitFrames(2);
        info = await t.game('act', 'infoLine');
        ct = await t.game('act', 'canvasText');
        t.expect(/Surge R34/i.test(info) && /Surge R34/i.test(ct.texts.map(x => x.text).join(' | ')), 'Master R34 surfaces Surge R34');

        // 3. Incomplete 46/47 loss marks local best incomplete & omits hosted share; 47/47 win awards flow bonus, records 47/47 best, and carries into buildShareSnapshot().
        await t.game('act', 'setting', 'difficulty', 'standard');
        await t.game('newGame', { mode: 'springs', seed: 90 });
        const bLoss = Array.from({ length: 81 }, (_, k) => (k % 2 ? 0 : (k % 6) + 1));
        await t.game('setState', {
          board: bLoss,
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          springs: 46,
          round: 38,
          score: 4000,
          ptsPlace: 800,
          ptsClear: 3200,
          ptsBonus: 0,
          heat: 4,
          bestHeat: 6,
          groups: 30,
          placed: 100,
          undoLeft: 0,
        });
        await t.game('act', 'place', 0, 0, 1);
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        await p.waitForFunction(() => !UI.countRaf, null, { timeout: 4000 });
        const lossAudit = await p.evaluate(() => ({
          won: S.won,
          ovNew: $('ov-new').textContent.trim(),
          share: UI.shareSnapshot,
          springsWinStd: SAVE.best.springsWin.standard,
          rows: [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]),
        }));
        t.equal([lossAudit.won, lossAudit.share, lossAudit.springsWinStd], [false, null, 0],
          'incomplete 46/47 loss omits hosted shareSnapshot and leaves SAVE.best.springsWin.standard at 0');
        t.expect(/incomplete/i.test(lossAudit.ovNew), '46/47 loss #ov-new distinguishes incomplete run: ' + lossAudit.ovNew);
        t.equal(lossAudit.rows.find(r => r[0] === '47/47 best'), ['47/47 best', 'None yet'], '46/47 loss shows 47/47 best: None yet');

        await t.game('scene', 'records');
        const recLossRows = await p.evaluate(() =>
          Object.fromEntries([...document.querySelectorAll('#rec-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]))
        );
        t.expect(/incomplete/i.test(recLossRows['Springs best'] || ''), 'Records distinguishes incomplete Springs best: ' + recLossRows['Springs best']);
        t.equal(recLossRows['Springs 47/47 best'], 'None yet', 'Records shows Springs 47/47 best: None yet before any victory');

        await t.game('newGame', { mode: 'springs', seed: 91 });
        const bWin = EMPTY();
        for (let c = 1; c < 9; c++) bWin[c] = 1;
        bWin[4] = 8;
        bWin[80] = 2;
        await t.game('setState', {
          board: bWin,
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          springs: 46,
          round: 35,
          score: 4000,
          ptsPlace: 800,
          ptsClear: 3200,
          ptsBonus: 0,
          heat: 4,
          bestHeat: 6,
          groups: 30,
          placed: 100,
        });
        const rWin = await t.game('act', 'place', 0, 0, 0);
        t.equal(rWin.winBonus, 4340, '47/47 win at round 35 awards 4340 flow bonus');
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        await p.waitForFunction(() => !UI.countRaf, null, { timeout: 4000 });
        await t.waitFrames(2);

        const winAudit = await p.evaluate(() => ({
          score: S.score,
          ptsPlace: S.ptsPlace,
          ptsClear: S.ptsClear,
          ptsBonus: S.ptsBonus,
          bestSprings: SAVE.best.springs,
          bestSpringsWin: SAVE.best.springsWin.standard,
          share: UI.shareSnapshot,
          rows: [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]),
        }));
        t.equal(winAudit.ptsPlace + winAudit.ptsClear + winAudit.ptsBonus, winAudit.score, 'exact integer score accounting on 47/47 win');
        t.equal(winAudit.ptsBonus, 4340, 'ptsBonus records the 4340 47-spring flow bonus');
        t.equal([winAudit.bestSprings, winAudit.bestSpringsWin], [winAudit.score, winAudit.score], 'SAVE.best.springs and SAVE.best.springsWin.standard persist full 47/47 victory score');
        t.equal(
          [winAudit.share?.board, winAudit.share?.dimensions?.difficulty, winAudit.share?.value],
          ['springs', 'standard', winAudit.score],
          'buildShareSnapshot hosted payload carries exact winBonus-boosted score on 47/47 victory'
        );
        const bonusRow = winAudit.rows.find(r => r[0] === 'Bonus points');
        t.equal(bonusRow, ['Bonus points', '4,340'], '#sc-over displays Bonus points 4,340 row');
        const winBestRow = winAudit.rows.find(r => r[0] === '47/47 best');
        t.equal(winBestRow, ['47/47 best', winAudit.score.toLocaleString('en-US')], '#sc-over displays 47/47 best victory score');
        await saveFrame(t, 'springs-47-win-bonus');

        await t.game('scene', 'records');
        const recWinRows = await p.evaluate(() =>
          Object.fromEntries([...document.querySelectorAll('#rec-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]))
        );
        t.equal(recWinRows['Springs 47/47 best'], winAudit.score.toLocaleString('en-US'), 'Records shows 47/47 victory best');
        t.expect(!/incomplete/i.test(recWinRows['Springs best'] || ''), 'Records clears incomplete marker once 47/47 victory holds top score');
      } finally {
        await t.game('act', 'setting', 'bigText', false).catch(() => {});
        await t.game('act', 'setting', 'difficulty', 'standard').catch(() => {});
        await p.setViewportSize(origVp).catch(() => {});
      }
    },
  },
];
