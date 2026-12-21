// Wave 5 Batch W5-B01 — W6-S3-02: restore locked round-indexed Springs surge (Round 30 Relaxed/Standard,
// Round 34 Master; zero active-vent walls; zero tufa) + 47/47 completion/efficiency bonus across local & hosted payloads.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';
import { measure, measureSpringsStrategy } from '../tools/difficulty-sim.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML = path.join(HERE, '..', 'index.html');
const FRAMES_ROOT = 'C:/HSAR Games/_game_pipeline/runs/hsg-block-puzzle-deep-1212/wf-7/wave-5-suites/W5-B01/frames/w6-s3-02';
const EMPTY = () => new Array(81).fill(0);

function quantile(arr, p) {
  const a = arr.slice().sort((x, y) => x - y);
  return a[Math.min(a.length - 1, Math.floor(p * a.length))];
}

function playSpringsBot(R, seed, { stallAt46 = false } = {}) {
  let ns = seed;
  const noise = () => ((ns = (ns * 1103515245 + 12345) >>> 0) / 4294967296);
  const g = R.freshGame('springs');
  g.rng = 1000 + seed;
  g.diff = 'standard';
  R.setupGame(g, {});
  let n = 0;
  let accountingOk = true;
  while (!g.over && n < 3000) {
    const vRow = new Int8Array(9), vCol = new Int8Array(9), vBox = new Int8Array(9);
    for (let i = 0; i < 81; i++) if (g.board[i] === 8) {
      const rr = Math.floor(i / 9), cc = i % 9;
      vRow[rr]++; vCol[cc]++; vBox[Math.floor(rr / 3) * 3 + Math.floor(cc / 3)]++;
    }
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
        const sc = clears * 1000 + (stallAt46 && g.springs >= 45 ? 0 : clearedVents * 120 + Math.min(10, ventAlign * 0.4)) + contact * 3 - holes * 25 + noise();
        if (stallAt46 && wouldWin) {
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
  const dir = path.join(FRAMES_ROOT, t.viewport);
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
    name: 'W6-S3-02 Springs 47/47 win bonus strictly outscores 46/47 stalling across 60 seeds with exact accounting',
    node: true,
    async run(t) {
      const R = loadRules(HTML);

      // Deterministic bonus scaling by completion round & exact integer accounting.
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
      const slow = runWinAt(65);
      t.equal(fast.res.winBonus, 3250, 'round 25 winBonus = 1500 + 35*50 = 3250');
      t.equal(mid.res.winBonus, 2750, 'round 35 winBonus = 1500 + 25*50 = 2750');
      t.equal(slow.res.winBonus, 1500, 'round 65 winBonus floors at 1500');
      for (const [lbl, x] of [['fast', fast], ['mid', mid], ['slow', slow]]) {
        t.expect(x.g.won && x.g.over, `${lbl}: 47th vent wins`);
        t.equal(
          x.g.ptsPlace + x.g.ptsClear + x.g.ptsBonus,
          x.g.score,
          `${lbl}: ptsPlace + ptsClear + ptsBonus === score`
        );
      }

      // 60-seed head-to-head: 47/47 wins vs 46/47 stalling strategy.
      const wins = [], stalls = [];
      let allAccounted = true;
      for (let i = 0; i < 60; i++) {
        const w = playSpringsBot(R, 7 + i, { stallAt46: false });
        const s = playSpringsBot(R, 7 + i, { stallAt46: true });
        if (!w.accountingOk || !s.accountingOk) allAccounted = false;
        if (w.won) wins.push(w.score);
        if (!s.won && s.springs >= 45) stalls.push(s.score);
      }
      t.expect(allAccounted, 'ptsPlace + ptsClear + ptsBonus === score across all 120 runs');
      t.expect(wins.length >= 25 && stalls.length >= 15, `sufficient samples (wins=${wins.length}, stalls=${stalls.length})`);
      const winP50 = quantile(wins, 0.5), winP90 = quantile(wins, 0.9);
      const stallP50 = quantile(stalls, 0.5), stallP90 = quantile(stalls, 0.9);
      t.log(`60-seed 47/47 win p50=${winP50} p90=${winP90} (n=${wins.length}) vs 46/47 stall p50=${stallP50} p90=${stallP90} (n=${stalls.length})`);
      t.expect(winP50 > stallP50, `47/47 win median (${winP50}) > 46/47 stall median (${stallP50})`);
      t.expect(winP90 > stallP90, `47/47 win p90 (${winP90}) > 46/47 stall p90 (${stallP90})`);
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

        // 3. 47/47 win awards winBonus, persists to SAVE.best.springs, and carries into buildShareSnapshot() hosted payload.
        await t.game('act', 'setting', 'difficulty', 'standard');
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
        t.equal(rWin.winBonus, 2750, '47/47 win at round 35 awards 2750 flow bonus');
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        await p.waitForFunction(() => !UI.countRaf, null, { timeout: 4000 });
        await t.waitFrames(2);

        const winAudit = await p.evaluate(() => ({
          score: S.score,
          ptsPlace: S.ptsPlace,
          ptsClear: S.ptsClear,
          ptsBonus: S.ptsBonus,
          bestSprings: SAVE.best.springs,
          share: UI.shareSnapshot,
          rows: [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]),
        }));
        t.equal(winAudit.ptsPlace + winAudit.ptsClear + winAudit.ptsBonus, winAudit.score, 'exact integer score accounting on 47/47 win');
        t.equal(winAudit.ptsBonus, 2750, 'ptsBonus records the 2750 47-spring flow bonus');
        t.equal(winAudit.bestSprings, winAudit.score, 'SAVE.best.springs persists full score including winBonus');
        t.equal(
          [winAudit.share?.board, winAudit.share?.dimensions?.difficulty, winAudit.share?.value],
          ['springs', 'standard', winAudit.score],
          'buildShareSnapshot hosted payload carries exact winBonus-boosted score'
        );
        const bonusRow = winAudit.rows.find(r => r[0] === 'Bonus points');
        t.equal(bonusRow, ['Bonus points', '2,750'], '#sc-over displays Bonus points 2,750 row');
        await saveFrame(t, 'springs-47-win-bonus');
      } finally {
        await t.game('act', 'setting', 'bigText', false).catch(() => {});
        await t.game('act', 'setting', 'difficulty', 'standard').catch(() => {});
        await p.setViewportSize(origVp).catch(() => {});
      }
    },
  },
];
