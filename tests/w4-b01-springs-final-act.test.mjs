// WF-7 W4-B01 — W1-S3-04 (merged W1-S2-09, W1-S4-08, W1-S5-04, W6-S3-13, W6-S1-04, W6-S2-08):
// Springs Act III uses neutral "Full Surge" (no hardcoded "Final 10" / "Final 11"), derives exact
// remainders (47 - opened: 12, 11, 10, 1, 0) across HUD, infoLine, landscape caption, Act toast
// (full + compact fallback), live speech, boardSummary, Pause goalSentence, Board Reader, Help,
// PRD/MECHANICS docs, and result rows; describes harder shapes without claiming faster base vent
// spawns; tailors overTip() to actual target availability (single-vent routing at 46, pairing only
// when >=2 active targets and >1 left); and preserves 20/36 thresholds, weights, caps, and immediate
// win at 47 with zero phantom refill.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const R = loadRules(path.join(REPO_ROOT, 'index.html'));
const OUT_DIR = process.env.W4_B01_OUT || '';
const EMPTY = () => new Array(81).fill(0);

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function writeTrace(t, name, payload) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'traces');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}-${t.viewport}.json`), JSON.stringify(payload, null, 2));
}

function makeRowVentBoard(ventSpecs) {
  // ventSpecs: array of [row, ventCols[]] with col 0 open so placing o1@(row,0) clears that row.
  const b = EMPTY();
  for (const [row, cols] of ventSpecs) {
    for (let c = 1; c < 9; c++) b[row * 9 + c] = 1;
    for (const vc of cols) b[row * 9 + vc] = 8;
  }
  b[80] = 2; // stray tile prevents accidental empty-board bonus from masking state
  return b;
}

async function inspectSprings(t) {
  const ct = await t.game('act', 'canvasText');
  const dom = await t.page.evaluate(() => {
    const toastEl = $('toast');
    const toastOn = !!(toastEl && toastEl.classList.contains('on'));
    return {
      vw: VW,
      vh: VH,
      land: !!(LAY && LAY.land),
      springs: S.springs,
      act: springsAct(S.springs || 0),
      actName: SPRINGS_ACTS[springsAct(S.springs || 0)].name,
      actSub: SPRINGS_ACTS[springsAct(S.springs || 0)].sub,
      rem: Math.max(0, 47 - Math.min(47, S.springs || 0)),
      activeVents: count(S.board, 8),
      round: S.round,
      won: S.won,
      over: S.over,
      scene: S.scene,
      trayIds: S.tray.map(x => (x ? x.id : null)),
      hud: [$('h-goal-lbl').textContent.trim(), $('h-goal-num').textContent.trim()],
      cvDesc: $('cv').getAttribute('aria-description') || '',
      infoLine: infoLine(),
      summary: boardSummary(),
      pauseGoal: goalSentence(),
      toastOn,
      toastText: toastOn ? toastEl.textContent.replace(/\s+/g, ' ').trim() : '',
      toastAria: toastOn ? (toastEl.getAttribute('aria-label') || '') : '',
      toastOverflow: toastOn ? (toastEl.scrollHeight > toastEl.clientHeight + 1 || toastEl.scrollWidth > toastEl.clientWidth + 1) : false,
      live: ($('live').textContent || '').trim(),
      tip: overTip(),
    };
  });
  return { ...dom, canvas: ct.texts.map(x => x.text).join(' | '), minFont: Math.min(...ct.texts.map(x => x.size)) };
}

export const tests = [
  {
    name: 'W1-S3-04 (thermal-springs-countdown, tb_rules_act_count, tb-w6s2-08-last): neutral Act III Full Surge in Help/docs/SPRINGS_ACTS, 35->36->Undo->35->36->37 remainders & harder-shapes toast across portrait and landscape',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      const trace = { viewport: t.viewport, checkpoints: {} };

      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      // 1. Docs & Help copy hygiene: no Final 10, no balance-patch aside (CD-WF1-07), accurate harder shapes & cap, verbatim local facts (CD-WF0-03).
      const prd = fs.readFileSync(path.join(REPO_ROOT, 'PRD.md'), 'utf8');
      const mech = fs.readFileSync(path.join(REPO_ROOT, 'MECHANICS.md'), 'utf8');
      t.expect(!/Final 10/i.test(prd) && /Act III Full Surge/.test(prd) && /36–47/.test(prd) && /11/.test(prd),
        'PRD.md aligns Springs Act III Full Surge (36–47, 11 left at entry) with zero Final 10');
      t.expect(/Full Surge/.test(mech) && /36–47/.test(mech) && /cap from 6 to 7|up to 7|6 to 7/i.test(mech),
        'MECHANICS.md aligns Springs Act III Full Surge and cap 6->7');

      await t.game('scene', 'help');
      await t.waitFrames(2);
      const help = await p.evaluate(() => {
        const items = [...document.querySelectorAll('#sc-help li')].map(el => el.textContent.replace(/\s+/g, ' ').trim());
        const springsItem = items.find(s => /^Springs:/i.test(s)) || '';
        const heatItem = items.find(s => /Every clear heats the water/i.test(s)) || '';
        return { full: $('sc-help').textContent.replace(/\s+/g, ' ').trim(), springsItem, heatItem };
      });
      await saveShot(t, 'help-springs');
      t.expect(!/Final 10/i.test(help.full) && !/vents rise faster|faster vents/i.test(help.full),
        'Help has zero Final 10 or faster-vents claims');
      t.expect(/Act I Valley of Vapors 0–19/.test(help.springsItem) && /Act II Rising Vapors 20–35/.test(help.springsItem) && /Act III Full Surge at 36–47/.test(help.springsItem) && /\b11\b/.test(help.springsItem),
        'Help names all 3 acts cleanly with 36–47 and 11 at entry: ' + help.springsItem);
      t.expect(/harder shapes/i.test(help.springsItem) && /7 active vents/i.test(help.springsItem),
        'Help explains harder shapes and up to 7 active vents accurately: ' + help.springsItem);
      t.expect(help.springsItem.includes('Hot Springs is usually said to have 47 springs; one source says 43 still flow, and NPS says "about four dozen".'),
        'Help preserves approved 47-springs local fact verbatim (CD-WF0-03)');
      t.expect(!/to balance \+1 heat/i.test(help.heatItem) && /dropping 2 steps from 102°F up/i.test(help.heatItem) && help.heatItem.includes('"the boiling springs"'),
        'Help trims CD-WF1-07 balance-patch aside while keeping cooling rule and Dunbar quote: ' + help.heatItem);

      // 2. Rules & SPRINGS_ACTS table constants stay intact except neutral Act III name.
      const rulesInfo = await p.evaluate(() => ({
        acts: [springsAct(19), springsAct(20), springsAct(35), springsAct(36), springsAct(37), springsAct(46), springsAct(47)],
        easy: SPRINGS_ACT_EASY.slice(),
        hard: SPRINGS_ACT_HARD.slice(),
        fatigue: SPRINGS_FATIGUE_ROUND,
        act3: SPRINGS_ACTS[3],
      }));
      t.equal(rulesInfo.acts, [1, 2, 2, 3, 3, 3, 3], 'Act thresholds remain strictly 20 and 36');
      t.equal(rulesInfo.easy, [1.0, 0.9, 0.52], 'SPRINGS_ACT_EASY unchanged');
      t.equal(rulesInfo.hard, [1.0, 1.15, 2.0], 'SPRINGS_ACT_HARD unchanged');
      t.equal(rulesInfo.fatigue, { relaxed: 30, standard: 30, master: 34 }, 'SPRINGS_FATIGUE_ROUND per-difficulty onset (W6-S3-02 / CD-WF1-03)');
      t.equal([rulesInfo.act3.name, rulesInfo.act3.sub, rulesInfo.act3.range], ['Full Surge', 'Act III · Full Surge', '36–47'],
        'SPRINGS_ACTS[3] uses neutral Full Surge without hardcoded 10 or 11');
      trace.help = help;
      trace.rulesInfo = rulesInfo;

      // 3. Drive Springs 35 -> 36 -> Undo -> 35 -> 36 -> 37 with 1-vent clears.
      await t.game('newGame', { mode: 'springs', seed: 42 });
      await t.game('act', 'hideToast');
      const b35 = makeRowVentBoard([[0, [4]], [1, [5]]]);
      await t.game('setState', {
        board: b35, springs: 35, placed: 20, score: 1200, heat: 2, undoLeft: 3,
        tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }],
      });
      await p.evaluate(() => { SAVE.ach['first-soak'] = '2026-12-01'; clearGoalToasts(); hideToast(true); });
      await t.waitFrames(2);

      const at35 = await inspectSprings(t);
      trace.checkpoints.at35 = at35;
      t.equal([at35.springs, at35.act, at35.rem, at35.hud, at35.cvDesc], [35, 2, 12, ['Vents', '35/47'], 'Rising Vapors'],
        'at 35: Act II Rising Vapors, 35/47, 12 remaining');
      t.expect(/12 left/.test(at35.canvas) && /Act III at 36/.test(at35.canvas) && !/Final 10|Final 11/i.test(at35.canvas),
        'at 35 canvas shows 12 left & Act III at 36 without Final 10/11: ' + at35.canvas);
      t.expect(/35 of 47 vents opened, 12 remaining/.test(at35.summary) && /35 of 47 opened, 12 remaining/.test(at35.pauseGoal),
        'at 35 summary & Pause agree on 12 remaining');
      await saveShot(t, 'springs-35');

      // 35 -> 36: Act III Full Surge begins with 11 remaining.
      await p.evaluate(() => { $('live').textContent = ''; });
      const r36 = await t.game('act', 'place', 0, 0, 0);
      t.equal([r36.ok, r36.vents], [true, 1], 'opened 36th vent');
      await p.waitForFunction(() => !liveTimer && ($('live').textContent || '').includes('Placed.'), null, { timeout: 3000 });
      await t.waitFrames(2);

      const at36 = await inspectSprings(t);
      trace.checkpoints.at36 = at36;
      t.equal([at36.springs, at36.act, at36.rem, at36.hud, at36.cvDesc], [36, 3, 11, ['Vents', '36/47'], 'Full Surge'],
        'at 36: Act III Full Surge, 36/47, 11 remaining');
      t.expect(at36.toastOn && !at36.toastOverflow, 'Act III arrival toast visible without overflow: ' + at36.toastText);
      t.expect(/Full Surge/.test(at36.toastText) && /11 left/.test(at36.toastText) && /harder shapes/i.test(at36.toastText),
        'Act III visible toast names Full Surge, 11 left, and harder shapes: ' + at36.toastText);
      t.expect(/Full Surge · Act III/.test(at36.toastAria) && /Act III surge \(11 left\): harder shapes arrive across the valley\./.test(at36.toastAria),
        'Act III toast aria-label carries full truthful message: ' + at36.toastAria);
      t.expect(!/Final 10|Final 11|faster|extra spawn|two vents/i.test(at36.toastText) && !/Final 10|Final 11|faster|extra spawn|two vents/i.test(at36.toastAria),
        'Act III toast never says Final 10/11 or promises faster vents: ' + at36.toastText + ' || ' + at36.toastAria);
      t.expect(/Full Surge/.test(at36.canvas) && /11 left/.test(at36.canvas) && !/Final 10|Final 11/i.test(at36.canvas),
        'at 36 canvas shows Full Surge and 11 left: ' + at36.canvas);
      t.expect(/Act III · Full Surge\. 36 of 47 vents opened, 11 remaining\./.test(at36.live),
        'at 36 #live announces Act III Full Surge and 11 remaining: ' + at36.live);
      t.expect(/36 of 47 vents opened, 11 remaining/.test(at36.summary) && /36 of 47 opened, 11 remaining/.test(at36.pauseGoal),
        'at 36 summary & Pause agree on 11 remaining');
      await saveShot(t, 'springs-36-act3-toast');

      // Board Reader at 36 agrees on Act III and 11 remaining.
      await p.keyboard.press('i');
      await p.waitForSelector('#sc-reader.on', { timeout: 3000 });
      const rd36 = await p.textContent('#rd-status');
      t.expect(/Springs, Act III: 36 of 47 vents opened, 11 remaining\./.test(rd36), 'Board Reader agrees at 36: ' + rd36);
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !$('sc-reader').classList.contains('on'));

      // Mobile compact checks at 36: 320x568 bigText and 568x320 landscape keep Full Surge / 11 left / Harder shapes clean.
      if (mobile) {
        await t.game('act', 'setting', 'bigText', true);
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320 && VH === 568);
        await t.waitFrames(2);
        const at36Compact = await inspectSprings(t);
        trace.checkpoints.at36_320_big = at36Compact;
        t.expect(at36Compact.toastOn && !at36Compact.toastOverflow && /11 left/.test(at36Compact.toastText) && /harder shapes/i.test(at36Compact.toastText) && !/faster|Final 10|Final 11/i.test(at36Compact.toastText),
          '320x568 bigText compact toast shows 11 left · Harder shapes without overflow: ' + at36Compact.toastText);
        t.expect(/11 left/.test(at36Compact.canvas) && !/Final 10|Final 11/i.test(at36Compact.canvas),
          '320x568 bigText canvas shows 11 left without Final 10/11: ' + at36Compact.canvas);
        await saveShot(t, 'springs-36-320-big');

        await p.setViewportSize({ width: 568, height: 320 });
        await p.waitForFunction(() => VW === 568 && VH === 320 && LAY.land === true);
        await t.waitFrames(2);
        const at36Land = await inspectSprings(t);
        trace.checkpoints.at36_568_land = at36Land;
        t.expect(/11 left/.test(at36Land.canvas) && !/Final 10|Final 11/i.test(at36Land.canvas) && at36Land.minFont >= 12,
          '568x320 bigText landscape caption shows 11 left at >=12px: ' + at36Land.canvas);
        await saveShot(t, 'springs-36-568x320-big');

        await t.game('act', 'setting', 'bigText', false);
        await p.setViewportSize(origVp);
        await p.waitForFunction(w => VW === w, origVp.width);
      }

      // Undo 36 -> 35 restores Act II, Rising Vapors, 12 remaining, and hides Act III toast.
      await p.evaluate(() => { $('live').textContent = ''; });
      const undo35 = await t.game('act', 'undo');
      t.equal(undo35.ok, true, 'Undo 36 -> 35 succeeded');
      await p.waitForFunction(() => !liveTimer && ($('live').textContent || '').includes('Undone.'), null, { timeout: 3000 });
      await t.waitFrames(2);
      const back35 = await inspectSprings(t);
      trace.checkpoints.back35 = back35;
      t.equal([back35.springs, back35.act, back35.rem, back35.cvDesc], [35, 2, 12, 'Rising Vapors'],
        'Undo 36 -> 35 restores Act II Rising Vapors and 12 remaining');
      t.expect(!/Act III|Full Surge/i.test(back35.toastText) && !/Act III|Full Surge/i.test(back35.toastAria),
        'Undo 36 -> 35 clears Act III toast (only Undo used notice if first undo): ' + back35.toastText);
      t.expect(/12 left/.test(back35.canvas) && /Act III at 36/.test(back35.canvas), 'Undo 36 -> 35 restores canvas 12 left & Act III at 36');
      t.expect(/Act II, 35 of 47 vents opened, 12 remaining\./.test(back35.live), 'Undo 36 -> 35 #live announces Act II and 12 remaining: ' + back35.live);

      // Re-cross 35 -> 36 -> 37 and check 10 remaining with neutral Full Surge everywhere.
      t.equal((await t.game('act', 'place', 0, 0, 0)).ok, true, 're-opened 36th vent');
      await t.game('act', 'hideToast');
      await p.evaluate(() => { $('live').textContent = ''; });
      t.equal((await t.game('act', 'place', 1, 1, 0)).ok, true, 'opened 37th vent');
      await p.waitForFunction(() => !liveTimer && ($('live').textContent || '').includes('Placed.'), null, { timeout: 3000 });
      await t.waitFrames(2);
      const at37 = await inspectSprings(t);
      trace.checkpoints.at37 = at37;
      t.equal([at37.springs, at37.act, at37.rem, at37.hud, at37.cvDesc], [37, 3, 10, ['Vents', '37/47'], 'Full Surge'],
        'at 37: Act III Full Surge, 37/47, 10 remaining');
      t.expect(/Full Surge/.test(at37.canvas) && /10 left/.test(at37.canvas) && !/Final 10|Final 11/i.test(at37.canvas),
        'at 37 canvas shows Full Surge and 10 left (zero Final 11 contradiction): ' + at37.canvas);
      t.expect(/37 of 47 vents opened, 10 remaining\./.test(at37.live), 'at 37 #live announces 10 remaining: ' + at37.live);
      t.expect(/37 of 47 vents opened, 10 remaining/.test(at37.summary) && /37 of 47 opened, 10 remaining/.test(at37.pauseGoal),
        'at 37 summary & Pause agree on 10 remaining');

      writeTrace(t, 'w1-s3-04-countdown', trace);
    },
  },
  {
    name: 'W1-S3-04 (s4_final_act_count, tone-last-vents, thermal-final-vent-count): 2-vent clear 35->37 skips 36 cleanly with 10 left, seeded spawn cadence/caps unchanged, and 46->47 wins immediately without phantom refill',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, doubleClear: null, spawnAudit: [], winBranches: {} };

      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      // 1. Simultaneous 2-vent clear crossing 35 -> 37 (skipping 36): Act III enters with 10 left, zero "Final 11" or "faster vents".
      await t.game('newGame', { mode: 'springs', seed: 55 });
      await t.game('act', 'hideToast');
      const bDouble = makeRowVentBoard([[0, [3, 6]]]);
      await t.game('setState', {
        board: bDouble, springs: 35, placed: 22, score: 1500, heat: 2, undoLeft: 2,
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
      });
      await p.evaluate(() => { SAVE.ach['first-soak'] = '2026-12-01'; clearGoalToasts(); hideToast(true); });

      await p.evaluate(() => { $('live').textContent = ''; });
      const rSkip = await t.game('act', 'place', 0, 0, 0);
      t.equal([rSkip.ok, rSkip.vents], [true, 2], 'simultaneous clear opened 2 vents (35 -> 37)');
      await p.waitForFunction(() => !liveTimer && ($('live').textContent || '').includes('Placed.'), null, { timeout: 3000 });
      await t.waitFrames(2);
      const afterSkip = await inspectSprings(t);
      trace.doubleClear = afterSkip;
      t.equal([afterSkip.springs, afterSkip.act, afterSkip.rem, afterSkip.hud, afterSkip.cvDesc], [37, 3, 10, ['Vents', '37/47'], 'Full Surge'],
        '35 -> 37 double clear enters Act III Full Surge with 10 remaining');
      t.expect(afterSkip.toastOn && /Full Surge/.test(afterSkip.toastText) && /10 left/.test(afterSkip.toastText) && /harder shapes/i.test(afterSkip.toastText),
        '35 -> 37 Act III toast announces 10 left & harder shapes: ' + afterSkip.toastText);
      t.expect(!/Final 10|Final 11|11 left|faster|extra spawn/i.test(afterSkip.toastText) && !/Final 10|Final 11|11 left|faster|extra spawn/i.test(afterSkip.toastAria),
        '35 -> 37 toast never contradicts 10 left with Final 11 or faster vents: ' + afterSkip.toastAria);
      t.expect(/Full Surge/.test(afterSkip.canvas) && /10 left/.test(afterSkip.canvas) && !/Final 11|11 left/i.test(afterSkip.canvas),
        '35 -> 37 canvas shows Full Surge & 10 left with zero Final 11: ' + afterSkip.canvas);
      t.expect(/Act III · Full Surge\. 37 of 47 vents opened, 10 remaining\./.test(afterSkip.live),
        '35 -> 37 live speech reports Act III Full Surge and 10 remaining: ' + afterSkip.live);
      await saveShot(t, 'springs-35-to-37-skip');

      // 2. Seeded spawn cadence & cap proof across Acts II & III (same 2-vent base cadence & 3-vent floor; cap 6 -> 7 clamped to 47 - springs).
      const spawnCases = [
        { label: 'act2_35_active3', springs: 35, active: 3, expSpawn: 2, expAfter: 5, expCap: 6 },
        { label: 'act2_35_active5', springs: 35, active: 5, expSpawn: 1, expAfter: 6, expCap: 6 },
        { label: 'act3_36_active3', springs: 36, active: 3, expSpawn: 2, expAfter: 5, expCap: 7 },
        { label: 'act3_37_active5', springs: 37, active: 5, expSpawn: 2, expAfter: 7, expCap: 7 },
        { label: 'act3_37_active0', springs: 37, active: 0, expSpawn: 3, expAfter: 3, expCap: 7 }, // floor=3 matches Act II
        { label: 'act2_35_active0', springs: 35, active: 0, expSpawn: 3, expAfter: 3, expCap: 6 }, // floor=3 identical
        { label: 'act3_45_active0', springs: 45, active: 0, expSpawn: 2, expAfter: 2, expCap: 2 }, // clamped to 47-45=2
        { label: 'act3_46_active0', springs: 46, active: 0, expSpawn: 1, expAfter: 1, expCap: 1 }, // clamped to 47-46=1
      ];
      for (const sc of spawnCases) {
        const g = R.freshGame('springs');
        g.rng = 777;
        g.springs = sc.springs;
        g.round = 20;
        const ventSpots = [0, 10, 20, 30, 40, 50, 60];
        for (let i = 0; i < sc.active; i++) g.board[ventSpots[i]] = 8;
        g.tray = [null, null, { id: 'o1' }];
        const res = R.applyMove(g, 2, 8, 8);
        const afterVents = R.count(g.board, 8);
        trace.spawnAudit.push({ ...sc, spawned: res.ventsSpawned.length, afterVents, newRound: res.newRound });
        t.equal([res.ok, res.newRound, res.ventsSpawned.length, afterVents], [true, true, sc.expSpawn, sc.expAfter],
          `${sc.label}: spawned=${res.ventsSpawned.length} (exp ${sc.expSpawn}), active=${afterVents} (cap ${sc.expCap})`);
      }

      // 3. Immediate win at 47 on BOTH mid-tray (spare pieces left) and last-piece-of-tray (no phantom refill or vent spawn).
      for (const branch of [
        { key: 'midTray', tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i3h' }], slot: 0, expTrayAfter: [null, 'o4', 'i3h'] },
        { key: 'lastPiece', tray: [null, null, { id: 'o1' }], slot: 2, expTrayAfter: [null, null, null] },
      ]) {
        await t.game('newGame', { mode: 'springs', seed: 91 });
        await t.game('act', 'hideToast');
        const b46 = makeRowVentBoard([[0, [4]]]);
        await t.game('setState', {
          board: b46, springs: 46, placed: 40, round: 15, score: 4200, heat: 4, undoLeft: 1,
          tray: branch.tray,
        });
        await p.evaluate(() => { SAVE.ach['first-soak'] = '2026-12-01'; clearGoalToasts(); hideToast(true); });
        const beforeRound = (await t.state()).round;
        const r47 = await p.evaluate(([sl, rr, cc]) => {
          const r = doPlace(sl, rr, cc);
          return { ok: !!r.ok, vents: r.vents || 0, newRound: !!r.newRound, ventsSpawned: (r.ventsSpawned || []).slice() };
        }, [branch.slot, 0, 0]);
        t.equal([r47.ok, r47.vents, r47.newRound, r47.ventsSpawned.length], [true, 1, false, 0],
          `win-${branch.key}: 47th vent wins immediately with zero refill and zero vent spawn`);
        await p.waitForSelector('#sc-over.on', { timeout: 5000 });
        await t.waitFrames(2);
        const winSnap = await p.evaluate(() => ({
          springs: S.springs,
          round: S.round,
          won: S.won,
          over: S.over,
          trayIds: S.tray.map(x => (x ? x.id : null)),
          activeVents: count(S.board, 8),
          title: $('ov-title').textContent.trim(),
          sub: $('ov-sub').textContent.trim(),
          era: $('ov-era').textContent.trim(),
          rows: [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]),
          summary: boardSummary(),
          live: ($('live').textContent || '').trim(),
        }));
        trace.winBranches[branch.key] = winSnap;
        t.equal([winSnap.springs, winSnap.round, winSnap.won, winSnap.over, winSnap.activeVents, winSnap.trayIds],
          [47, beforeRound, true, true, 0, branch.expTrayAfter],
          `win-${branch.key}: state frozen at 47/47 without phantom deal`);
        t.equal(winSnap.title, 'All 47 springs flowing!', `win-${branch.key}: win title`);
        t.expect(/47\s*\/\s*47/.test(winSnap.sub) && /47 of 47 vents opened, 0 remaining/.test(winSnap.summary),
          `win-${branch.key}: sub and summary show 47/47 and 0 remaining`);
        const openedRow = winSnap.rows.find(r => r[0] === 'Springs opened');
        const actRow = winSnap.rows.find(r => r[0] === 'Act reached');
        t.equal(openedRow, ['Springs opened', '47 / 47'], `win-${branch.key}: Springs opened row is 47 / 47`);
        t.equal(actRow, ['Act reached', 'Full Surge'], `win-${branch.key}: Act reached row is neutral Full Surge`);
        if (branch.key === 'lastPiece') await saveShot(t, 'springs-47-win');
      }

      writeTrace(t, 'w1-s3-04-skip-and-win', trace);
    },
  },
  {
    name: 'W1-S3-04 (cohesion-last-spring, thermal-springs-countdown): target-aware overTip at 35/36/37/46, actual 46/47 loss card rows & 320px bigText fit, Undo recovery and 47 win',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      const trace = { viewport: t.viewport, tips: {}, loss46: null, winAfterUndo: null };

      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      // 1. Target-aware overTip() matrix across 35, 36, 37, and 46 opened with 0, 1, or 2 active vents.
      await t.game('newGame', { mode: 'springs', seed: 101 });
      const tips = await p.evaluate(() => {
        const b0 = new Array(81).fill(1);
        const b1 = b0.slice(); b1[0] = 8;
        const b2 = b0.slice(); b2[0] = 8; b2[10] = 8;
        const dead = [null, { id: 'o4' }, { id: 'i2h' }];
        const run = (springs, board) => {
          Object.assign(S, { mode: 'springs', springs, board, tray: dead, placed: 40, groups: 12, bestG: 2, over: true, won: false });
          return overTip();
        };
        return {
          s35_v1: run(35, b1),
          s35_v2: run(35, b2),
          s36_v0: run(36, b0),
          s36_v1: run(36, b1),
          s36_v2: run(36, b2),
          s37_v1: run(37, b1),
          s37_v2: run(37, b2),
          s46_v0: run(46, b0),
          s46_v1: run(46, b1),
        };
      });
      trace.tips = tips;

      for (const [k, txt] of Object.entries(tips)) {
        t.expect(!/Final 10|Final 11/i.test(txt), `${k}: zero Final 10/11 text ("${txt}")`);
      }
      t.expect(/12 left to 47/.test(tips.s35_v1) && /active vent\b/.test(tips.s35_v1) && !/Act III|pair/i.test(tips.s35_v1),
        's35_v1: Act II 12 left with single active vent ("' + tips.s35_v1 + '")');
      t.expect(/12 left to 47/.test(tips.s35_v2) && /active vents\b/.test(tips.s35_v2) && !/Act III/i.test(tips.s35_v2),
        's35_v2: Act II 12 left with multiple active vents ("' + tips.s35_v2 + '")');
      t.expect(/Act III surge \(11 vents left\)/.test(tips.s36_v0) && !/pair|final vent/i.test(tips.s36_v0),
        's36_v0: Act III 11 left with 0 active vents neither pairs nor calls it final vent ("' + tips.s36_v0 + '")');
      t.expect(/Act III surge \(11 vents left\)/.test(tips.s36_v1) && !/pair|final vent/i.test(tips.s36_v1) && /active vent/i.test(tips.s36_v1),
        's36_v1: Act III 11 left with 1 active vent coaches single active vent without claiming final vent or pairing ("' + tips.s36_v1 + '")');
      t.expect(/Act III surge \(11 vents left\)/.test(tips.s36_v2) && /Pair active vents/i.test(tips.s36_v2),
        's36_v2: Act III 11 left with 2 active vents coaches pairing ("' + tips.s36_v2 + '")');
      t.expect(/Act III surge \(10 vents left\)/.test(tips.s37_v1) && !/pair|final vent/i.test(tips.s37_v1),
        's37_v1: Act III 10 left with 1 active vent neither pairs nor calls it final vent ("' + tips.s37_v1 + '")');
      t.expect(/Act III surge \(10 vents left\)/.test(tips.s37_v2) && /Pair active vents/i.test(tips.s37_v2),
        's37_v2: Act III 10 left with 2 active vents retains pairing tip ("' + tips.s37_v2 + '")');
      t.expect(/Act III surge \(1 vent left\)/.test(tips.s46_v0) && /final vent/i.test(tips.s46_v0) && !/pair/i.test(tips.s46_v0),
        's46_v0: Act III 1 vent left with 0 active vents guides toward refill & final vent without pairing ("' + tips.s46_v0 + '")');
      t.expect(/Act III surge \(1 vent left\)/.test(tips.s46_v1) && /through the final vent to finish/i.test(tips.s46_v1) && !/pair/i.test(tips.s46_v1),
        's46_v1: Act III 1 vent left with 1 active vent gives feasible single-vent routing tip ("' + tips.s46_v1 + '")');

      // 2. Real Springs 46/47 loss on a checkerboard with one reachable last vent on row 0:
      //    place o1 at a non-clearing cell (1,0) -> loses with [o4, i2h] blocked -> inspect #sc-over on desktop & 320x568 bigText ->
      //    Undo from #sc-over -> place o1 at (0,8) to open the 47th vent -> immediate victory!
      if (mobile) {
        await t.game('act', 'setting', 'bigText', true);
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320 && VH === 568);
      }
      await t.game('newGame', { mode: 'springs', seed: 102 });
      const b46Loss = EMPTY();
      for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b46Loss[i] = 1;
      for (let c = 0; c < 8; c++) b46Loss[c] = 1; // row 0 cols 0..7 filled
      b46Loss[8] = 0; // keep (0,8) open so row 0 has zero pre-clears and o1@(0,8) wins 47/47!
      b46Loss[4] = 8; // single active vent on row 0
      // (1,0) is empty (odd parity); placing o1@(1,0) leaves (0,8) open and all remaining odd cells isolated -> o4 & i2h cannot fit -> loss!
      await t.game('setState', {
        board: b46Loss, springs: 46, placed: 42, round: 15, score: 3800, heat: 3, undoLeft: 1,
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
      });
      await p.evaluate(() => { SAVE.ach['first-soak'] = '2026-12-01'; clearGoalToasts(); hideToast(true); });

      const rLoss = await t.game('act', 'place', 0, 1, 0);
      t.equal([rLoss.ok, rLoss.G], [true, 0], 'non-clearing placement at 46 triggers real loss');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      await t.waitFrames(2);

      const loss46 = await p.evaluate(() => {
        const dts = [...document.querySelectorAll('#ov-stats dt')];
        const dds = [...document.querySelectorAll('#ov-stats dd')];
        const clipped = [];
        for (let i = 0; i < dts.length; i++) {
          if (dts[i].scrollWidth > dts[i].clientWidth + 1.5) clipped.push('dt:' + dts[i].textContent);
          if (dds[i] && dds[i].scrollWidth > dds[i].clientWidth + 1.5) clipped.push('dd:' + dds[i].textContent);
        }
        return {
          title: $('ov-title').textContent.trim(),
          sub: $('ov-sub').textContent.trim(),
          era: $('ov-era').textContent.trim(),
          tip: $('ov-tip').textContent.trim(),
          rows: dts.map((dt, i) => [dt.textContent.trim(), dds[i].textContent.trim()]),
          clipped,
          horizOverflow: document.documentElement.scrollWidth > innerWidth + 1,
          undoVis: getComputedStyle($('b-ovundo')).display !== 'none',
        };
      });
      trace.loss46 = loss46;
      await saveShot(t, mobile ? 'springs-46-loss-320-big' : 'springs-46-loss-desktop');

      t.equal([loss46.title, loss46.clipped, loss46.horizOverflow, loss46.undoVis], ['No room left', [], false, true],
        '46/47 loss card renders cleanly without clipping or horizontal overflow');
      t.expect(/Act III · Full Surge\. 46 of 47 springs opened \(1 left\)\./.test(loss46.era),
        '46/47 loss #ov-era names Full Surge and exact 1 left: ' + loss46.era);
      t.equal(loss46.rows.find(r => r[0] === 'Springs opened'), ['Springs opened', '46 / 47 (1 left)'],
        '46/47 loss result row shows exact remainder: ' + JSON.stringify(loss46.rows));
      t.equal(loss46.rows.find(r => r[0] === 'Act reached'), ['Act reached', 'Full Surge'],
        '46/47 loss Act reached row shows neutral Full Surge');
      t.expect(/Act III surge \(1 vent left\)/.test(loss46.tip) && /through the final vent to finish/i.test(loss46.tip) && !/pair|Final 10|Final 11/i.test(loss46.tip),
        '46/47 loss #ov-tip gives feasible single-vent routing advice: ' + loss46.tip);

      // Undo from 46/47 loss card, then route o1@(0,8) through the final vent to win immediately at 47!
      if (mobile) await p.tap('#b-ovundo');
      else await p.click('#b-ovundo');
      await p.waitForFunction(() => S.scene === 'game' && !S.over && S.springs === 46, null, { timeout: 4000 });

      const beforeWinRound = (await t.state()).round;
      const rWin = await p.evaluate(() => {
        const r = doPlace(0, 0, 8);
        return { ok: !!r.ok, vents: r.vents || 0, newRound: !!r.newRound, ventsSpawned: (r.ventsSpawned || []).slice() };
      });
      t.equal([rWin.ok, rWin.vents, rWin.newRound, rWin.ventsSpawned.length], [true, 1, false, 0],
        'after Undo, placing o1@(0,8) opens the 47th vent and wins immediately without refill');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      await t.waitFrames(2);
      const winAfterUndo = await p.evaluate(() => ({
        springs: S.springs,
        round: S.round,
        won: S.won,
        over: S.over,
        title: $('ov-title').textContent.trim(),
        rows: [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]),
      }));
      trace.winAfterUndo = winAfterUndo;
      t.equal([winAfterUndo.springs, winAfterUndo.round, winAfterUndo.won, winAfterUndo.over, winAfterUndo.title], [47, beforeWinRound, true, true, 'All 47 springs flowing!'],
        '47th vent wins cleanly after Undo recovery with zero phantom deal');
      t.equal(winAfterUndo.rows.find(r => r[0] === 'Springs opened'), ['Springs opened', '47 / 47'],
        'win row reports 47 / 47');
      t.equal(winAfterUndo.rows.find(r => r[0] === 'Act reached'), ['Act reached', 'Full Surge'],
        'win Act reached row reports neutral Full Surge');

      if (mobile) {
        await t.game('act', 'setting', 'bigText', false);
        await p.setViewportSize(origVp);
      }
      writeTrace(t, 'w1-s3-04-loss-and-recovery', trace);
    },
  },
];
