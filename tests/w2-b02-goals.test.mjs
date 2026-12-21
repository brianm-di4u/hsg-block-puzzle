// W2-P-N04 (merged W5-S1-11, W6-S4-15): mixed Trail separate material counts + Springs Act III vent math.
const EMPTY = () => new Array(81).fill(0);

async function readMixedSurface(page) {
  return page.evaluate(() => {
    const hud = document.getElementById('hud');
    const lbl = document.getElementById('h-goal-lbl');
    const num = document.getElementById('h-goal-num');
    const goalEl = document.getElementById('h-goal');
    const btns = [...document.querySelectorAll('#hud button')].filter(b => b.offsetWidth > 0).map(b => {
      const r = b.getBoundingClientRect();
      return { id: b.id, l: r.left, r: r.right, t: r.top, b: r.bottom, w: r.width, h: r.height };
    });
    const lblBefore = getComputedStyle(lbl, '::before');
    const numBefore = getComputedStyle(num, '::before');
    return {
      mixed: hud.classList.contains('mixed'),
      scoreHidden: document.querySelector('#hud .stat.score').hidden,
      clueVisible: !document.getElementById('b-clue').hidden,
      hintHidden: document.getElementById('b-hint').hidden,
      goalHidden: goalEl.hidden,
      goalLbl: lbl.textContent,
      goalNum: num.textContent,
      lblDone: lbl.classList.contains('done-part'),
      numDone: num.classList.contains('done-part'),
      lblMark: lblBefore.content,
      numMark: numBefore.content,
      lblBgImg: lblBefore.backgroundImage,
      numBgImg: numBefore.backgroundImage,
      lblMarkW: parseFloat(lblBefore.width) || 0,
      numMarkW: parseFloat(numBefore.width) || 0,
      goalRect: goalEl.getBoundingClientRect().toJSON(),
      btns,
      hudGoal: hudGoal(),
      goalText: goalText(),
      infoLine: infoLine(),
      summary: boardSummary(),
      pauseGoal: goalSentence(),
      undoAria: document.getElementById('b-undo').getAttribute('aria-label') || '',
      undoTxt: document.getElementById('h-undo').textContent,
      tufa: count(S.board, 7),
      vents: count(S.board, 8),
      pieces: S.tray.filter(Boolean).length + S.queue.length,
      queueIds: S.queue.slice(),
      trayIds: S.tray.map(x => (x ? x.id : null)),
      undosUsed: S.undosUsed || 0,
      stars: trailStars(S.undosUsed || 0),
    };
  });
}

async function readCanvas(t) {
  return t.game('act', 'canvasText');
}

function checkNoHudOverlap(t, s, vw, tag) {
  t.expect(s.btns.length <= 4, tag + ': <= 4 visible HUD buttons (' + s.btns.length + ')');
  t.expect(s.btns.every(b => b.w >= 44 && b.h >= 44 && b.l >= -1 && b.r <= vw + 1),
    tag + ': all HUD buttons >= 44x44 on screen: ' + JSON.stringify(s.btns));
  const stacked = s.btns.some(b => b.t > s.goalRect.bottom - 2);
  if (!stacked) {
    const leftBtns = s.btns.filter(b => b.r <= s.goalRect.left + 2);
    const rightBtns = s.btns.filter(b => b.l >= s.goalRect.right - 2);
    t.equal(leftBtns.length + rightBtns.length, s.btns.length,
      tag + ': #h-goal never overlaps HUD buttons: ' + JSON.stringify({ goal: s.goalRect, btns: s.btns }));
  }
}

export const tests = [
  {
    name: 'W2-P-N04 tb_w2_trail_two_materials & trail-two-materials: separate tufa/vent/supply across viewports, text sizes, clear, depletion, rotation and Undo',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const sizes = mobile ? [[320, 568], [390, 844]] : [[1280, 800]];
      await t.game('act', 'setting', 'tipsSeen', true);

      for (const [vw, vh] of sizes) {
        await p.setViewportSize({ width: vw, height: vh });
        await p.waitForFunction(w => VW === w, vw);

        for (const big of [false, true]) {
          await t.game('act', 'setting', 'bigText', big);
          for (const lvId of ['valley-of-vapors', 'forty-seven-springs']) {
            await t.game('newGame', { mode: 'trail', level: lvId, seed: 321 });
            await t.game('act', 'hideToast');
            await t.waitFrames(2);

            const s = await readMixedSurface(p);
            const ct = await readCanvas(t);
            const tag = `${vw}x${vh} big=${big} ${lvId}`;
            const expTufa = lvId === 'valley-of-vapors' ? 5 : 10;
            const expVents = lvId === 'valley-of-vapors' ? 3 : 7;

            t.equal([s.tufa, s.vents, s.pieces], [expTufa, expVents, 6], tag + ': expected starting counts');
            t.expect(s.mixed && s.scoreHidden && s.clueVisible && s.hintHidden && !s.goalHidden, tag + ': mixed Trail HUD active without score/hint');
            t.expect(s.goalLbl.includes('Tufa ' + expTufa) && s.goalNum.includes('Vents ' + expVents),
              tag + ': HUD names separate tufa and vents: ' + JSON.stringify([s.goalLbl, s.goalNum]));
            t.expect(s.lblMarkW >= 8 && s.numMarkW >= 8 && s.lblBgImg !== s.numBgImg,
              tag + ': distinct non-color marks on HUD tufa vs vents');
            t.equal(s.hudGoal[1], expTufa + expVents, tag + ': hudGoal[1] tracks combined remaining count');
            checkNoHudOverlap(t, s, vw, tag);

            const allText = ct.texts.map(x => x.text).join(' | ');
            t.expect(ct.texts.every(x => x.size >= 12), tag + ': all canvas text >= 12px');
            t.expect(new RegExp(expTufa + '\\s+tufa|Tufa\\s+' + expTufa, 'i').test(allText),
              tag + ': canvas names tufa count separately: ' + allText);
            t.expect(new RegExp(expVents + '\\s+vents?|Vents?\\s+' + expVents, 'i').test(allText),
              tag + ': canvas names vent count separately: ' + allText);
            t.expect(/6 pieces?/i.test(allText), tag + ': canvas shows separate 6-piece supply: ' + allText);
            t.expect(/★{3}/.test(allText) && /Next|UP NEXT/i.test(allText), tag + ': stars and forecast visible: ' + allText);

            if (!ct.land) {
              // Portrait forecast row sits above the wrapped material & supply lines with zero overlap inside LAY.info.
              const nextTxt = ct.texts.find(x => x.text === 'Next');
              const matTxt = ct.texts.find(x => /tufa/i.test(x.text) || /vents?/i.test(x.text));
              const supTxt = ct.texts.find(x => /pieces?/i.test(x.text));
              t.expect(nextTxt && matTxt && supTxt, tag + ': portrait draws forecast, materials, and supply rows: ' + allText);
              t.expect(matTxt.y > nextTxt.y + 10 && supTxt.y > matTxt.y + 10,
                tag + ': vertical separation inside LAY.info: ' + JSON.stringify({ nextY: nextTxt?.y, matY: matTxt?.y, supY: supTxt?.y, info: ct.info }));
              t.expect(supTxt.y + supTxt.size / 2 <= ct.info.y + ct.info.h + 2,
                tag + ': portrait Trail strip fits inside LAY.info');
              t.expect(ct.texts.every(x => {
                if (x.y < ct.info.y - 2 || x.y > ct.info.y + ct.info.h + 2) return true;
                const left = x.align === 'center' ? x.x - x.width / 2 : x.align === 'right' ? x.x - x.width : x.x;
                const right = x.align === 'center' ? x.x + x.width / 2 : x.align === 'right' ? x.x : x.x + x.width;
                return left >= ct.info.x - 1 && right <= ct.info.x + ct.info.w + 1;
              }), tag + ': portrait Trail text stays horizontally inside LAY.info');
              t.expect(new RegExp(expTufa + ' tufa', 'i').test(s.infoLine) && new RegExp(expVents + ' vents?', 'i').test(s.infoLine) && /6 pieces left/.test(s.infoLine),
                tag + ': portrait infoLine carries tufa, vents, and supply: ' + s.infoLine);
            }

            t.expect(new RegExp('Tufa ' + expTufa, 'i').test(s.pauseGoal) && new RegExp('vents ' + expVents, 'i').test(s.pauseGoal) && /6 pieces/.test(s.pauseGoal),
              tag + ': Pause goal matches live mixed objective: ' + s.pauseGoal);
            t.expect(new RegExp('Tufa ' + expTufa, 'i').test(s.summary) && new RegExp('vents ' + expVents, 'i').test(s.summary) && /6 pieces/.test(s.summary),
              tag + ': R summary matches live mixed objective: ' + s.summary);

            if (lvId === 'valley-of-vapors' && ((mobile && (vw === 320 || vw === 390)) || (!mobile && !big))) {
              await t.shot(`w2-b02-mixed-${vw}-${big ? 'big' : 'norm'}`);
            }
          }
        }
      }

      // Single-material clear, depletion state, rotation, and Undo on Valley of Vapors.
      if (mobile) {
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320);
      }
      await t.game('act', 'setting', 'bigText', false);
      await t.game('newGame', { mode: 'trail', level: 'valley-of-vapors', seed: 321 });
      await t.game('act', 'hideToast');

      // Construct a board with 5 tufa (all on row 0 cols 0..4, rest filled cols 5..7) and 3 vents (row 8 cols 0,4,8) so one placement clears ONLY tufa -> tufa=0, vents=3, pieces=5.
      const bOnlyTufa = EMPTY();
      for (let c = 0; c < 5; c++) bOnlyTufa[c] = 7;
      for (let c = 5; c < 8; c++) bOnlyTufa[c] = 1;
      bOnlyTufa[8 * 9 + 0] = 8; bOnlyTufa[8 * 9 + 4] = 8; bOnlyTufa[8 * 9 + 8] = 8;
      await t.game('setState', { board: bOnlyTufa, tray: [{ id: 'o1' }, { id: 'i2v' }, { id: 'c3a' }], queue: ['u5a', 'l4a', 'c3b'], undosUsed: 0 });
      await p.evaluate(() => { SAVE.ach['first-soak'] = '2026-12-01'; clearGoalToasts(); });
      await t.waitFrames(2);
      const beforeDeplete = await readMixedSurface(p);
      t.equal([beforeDeplete.tufa, beforeDeplete.vents, beforeDeplete.pieces], [5, 3, 6], 'pre-depletion 5/3/6');

      const clrRes = await t.game('act', 'place', 0, 0, 8);
      t.expect(clrRes.ok && clrRes.G === 1, 'placing o1@(0,8) clears all 5 tufa on row 0 while 3 vents remain');
      await t.waitFrames(2);
      const depleted = await readMixedSurface(p);
      const depCanvas = await readCanvas(t);
      const depCanvasTxt = depCanvas.texts.map(x => x.text).join(' | ');
      t.equal([depleted.tufa, depleted.vents, depleted.pieces], [0, 3, 5], 'only tufa and supply changed; vents stayed 3');
      t.equal(depleted.hudGoal[1], 3, 'hudGoal[1] stays positive (3) when tufa depleted and vents remain');
      t.expect(depleted.lblDone && !depleted.numDone && /Tufa 0/.test(depleted.goalLbl) && /✓/.test(depleted.goalLbl) && /Vents 3/.test(depleted.goalNum),
        'depleted tufa marked cleared while vents remain active: ' + JSON.stringify([depleted.goalLbl, depleted.goalNum, depleted.lblDone, depleted.numDone]));
      t.expect(/0 tufa.*✓|Tufa 0.*cleared/i.test(depCanvasTxt) && /3 vents|Vents 3/i.test(depCanvasTxt) && /5 pieces/i.test(depCanvasTxt),
        'canvas marks depleted tufa and active vents: ' + depCanvasTxt);
      await t.shot('w2-b02-mixed-tufa-depleted');

      // Rotate viewport while depleted (portrait -> compact landscape -> portrait) and confirm occupancy & counts persist.
      await p.setViewportSize({ width: 568, height: 320 });
      await p.waitForFunction(() => VW === 568 && LAY.land === true);
      await t.waitFrames(2);
      const rotCanvas = await readCanvas(t);
      const rotTxt = rotCanvas.texts.map(x => x.text).join(' | ');
      t.expect(/Tufa 0.*cleared/i.test(rotTxt) && /vents 3/i.test(rotTxt) && /5 pieces/i.test(rotTxt),
        'landscape caption preserves depleted tufa, active vents, and 5-piece supply: ' + rotTxt);
      if (mobile) await t.shot('w2-b02-mixed-rotated-568x320');

      await p.setViewportSize({ width: mobile ? 320 : 1280, height: mobile ? 568 : 800 });
      await p.waitForFunction(w => VW === w, mobile ? 320 : 1280);
      await t.waitFrames(2);

      // Undo restores all three counts (5 tufa, 3 vents, 6 pieces) and drops star stake from 3★ to 2★.
      const undoRes = await t.game('act', 'undo');
      t.expect(undoRes.ok, 'Undo succeeded');
      await t.waitFrames(2);
      const restored = await readMixedSurface(p);
      t.equal([restored.tufa, restored.vents, restored.pieces, restored.stars], [5, 3, 6, 2], 'Undo restored 5 tufa, 3 vents, 6 pieces, and 2★ stake');
      t.expect(!restored.lblDone && !restored.numDone && /Tufa 5/.test(restored.goalLbl) && /Vents 3/.test(restored.goalNum),
        'Undo cleared depleted styling on HUD');
    },
  },
  {
    name: 'W2-P-N04 w5s1_mixed_goal: Valley of Vapors queue order, tray refill, Undo star cost, Pause, R speech and clean switch to Springs',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'trail', level: 'valley-of-vapors', seed: 321 });
      await t.game('act', 'hideToast');

      // Initial spoken review (R) and Pause verify 5 tufa, 3 vents, 6 pieces, ordered queue shapes, and prospective Undo cost.
      await p.keyboard.press('r');
      await p.waitForFunction(() => $('live').textContent === boardSummary());
      const init = await readMixedSurface(p);
      t.expect(/Tufa 5/.test(init.summary) && /vents 3/.test(init.summary) && /6 pieces/.test(init.summary), 'initial R summary counts 5/3/6: ' + init.summary);
      t.expect(/Worth 3 stars.*next undo drops to 2 stars/i.test(init.summary), 'R summary states prospective Undo cost at 0 undos: ' + init.summary);
      t.expect(/Worth 3 stars.*next undo drops to 2 stars/i.test(init.pauseGoal), 'Pause states prospective Undo cost: ' + init.pauseGoal);
      t.expect(/worth 3 stars.*next undo drops to 2 stars/i.test(init.undoAria), '#b-undo aria-label states prospective cost: ' + init.undoAria);
      // Queue order in Valley of Vapors is ['o1', 'i2v', 'c3a'] -> verify exact order in R spoken summary.
      const idxO1 = init.summary.indexOf('single tile, 1 by 1');
      const idxI2v = init.summary.indexOf('2-tall vertical bar');
      const idxC3a = init.summary.indexOf('3-tile top-left corner, 2 by 2');
      t.expect(idxO1 > 0 && idxI2v > idxO1 && idxC3a > idxI2v, 'Up next shapes spoken in exact queue order: ' + init.summary);

      // Play the authentic first 3 moves of Valley of Vapors to consume the first tray and trigger refill, then clear with o1@(3,5).
      const move = async (pid, r, c) => {
        const s = await t.state();
        const k = s.tray.findIndex(x => x && x.id === pid);
        const res = await t.game('act', 'place', k, r, c);
        t.expect(res.ok, `placed ${pid}@(${r},${c})`);
      };
      await move('u5a', 7, 3);
      await move('c3b', 3, 3);
      await move('l4a', 0, 2); // consumes tray -> refills [o1, i2v, c3a], 3 pieces left
      const afterRefill = await readMixedSurface(p);
      t.equal([afterRefill.tufa, afterRefill.vents, afterRefill.pieces, afterRefill.queueIds.length], [5, 3, 3, 0], 'tray refilled with 3 pieces left and empty queue');
      t.expect(/Last tray/i.test(afterRefill.summary) && /3 pieces/.test(afterRefill.summary), 'spoken review reflects Last tray & 3 pieces: ' + afterRefill.summary);

      await move('o1', 3, 5); // clears 3 tufa and 2 vents -> 2 tufa, 1 vent, 2 pieces left
      const afterClear = await readMixedSurface(p);
      t.equal([afterClear.tufa, afterClear.vents, afterClear.pieces], [2, 1, 2], 'authentic clear leaves 2 tufa, 1 vent, 2 pieces');
      t.expect(/Tufa 2/.test(afterClear.goalLbl) && /Vents 1/.test(afterClear.goalNum), 'HUD updated to Tufa 2 / Vents 1');

      // Undo twice (back across refill): 1st undo -> 2★ (1 more keeps 2★), 2nd undo -> 2★ (next drops to 1★), 3rd undo -> 1★ (minimum 1 star).
      await t.game('act', 'undo');
      const u1 = await readMixedSurface(p);
      t.equal([u1.tufa, u1.vents, u1.pieces, u1.undosUsed, u1.stars], [5, 3, 3, 1, 2], '1st Undo restores 5/3/3 at 2★');
      t.expect(/1 more undo keeps 2 stars/i.test(u1.summary) && /1 more undo keeps 2 stars/i.test(u1.pauseGoal), '1-undo cost copy: ' + u1.summary);

      await t.game('act', 'undo');
      const u2 = await readMixedSurface(p);
      t.equal([u2.tufa, u2.vents, u2.pieces, u2.undosUsed, u2.stars, u2.queueIds.length], [5, 3, 4, 2, 2, 3], '2nd Undo restores queue forecast and 4 pieces at 2★');
      t.expect(/next undo drops to 1 star/i.test(u2.summary), '2-undo cost copy: ' + u2.summary);

      await t.game('act', 'undo');
      const u3 = await readMixedSurface(p);
      t.equal([u3.undosUsed, u3.stars], [3, 1], '3rd Undo drops to 1★');
      t.expect(/minimum 1 star/i.test(u3.summary), '3-undo cost copy: ' + u3.summary);

      // Switch modes from mixed Trail -> Springs: zero stranded Trail classes or units.
      await t.game('newGame', { mode: 'springs', seed: 321 });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);
      const sp = await readMixedSurface(p);
      t.equal([sp.mixed, sp.scoreHidden, sp.clueVisible, sp.hintHidden, sp.lblDone, sp.numDone],
        [false, false, false, false, false, false], 'switching to Springs clears all Trail HUD flags');
      t.equal([sp.goalLbl, sp.goalNum], ['Vents', '0/47'], 'Springs HUD cleanly shows Vents 0/47');
      t.expect(/47 remaining/i.test(sp.summary) && !/Tufa|pieces left/i.test(sp.summary), 'Springs R summary has 47 remaining and no Trail text: ' + sp.summary);
      const spCanvas = (await readCanvas(t)).texts.map(x => x.text).join(' | ');
      t.expect(!/Tufa|pieces/i.test(sp.infoLine) && !/Tufa|pieces/i.test(spCanvas) && /47 left/.test(spCanvas),
        'Springs display has 47 left and no Trail text: ' + sp.infoLine + ' || ' + spCanvas);
    },
  },
  {
    name: 'W2-P-N04 w5s1_vent_math: Springs Act III begins at 36 with 11 remaining (remainders 12, 11, 10, 1, 0), Help/R/Pause/Undo and immediate win at 47',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);

      // Help screen has no off-by-one "Final 10" claim at 36.
      await t.game('scene', 'help');
      const helpTxt = await p.textContent('#sc-help');
      t.expect(!/Final 10/i.test(helpTxt) && /36–47/.test(helpTxt) && /11/.test(helpTxt),
        'Help states Act III 36–47 (11 remaining) with zero Final 10 text');

      // Check cadence and pressure constants remain untouched.
      const rulesCheck = await p.evaluate(() => ({
        acts: [springsAct(19), springsAct(20), springsAct(35), springsAct(36), springsAct(37), springsAct(46), springsAct(47)],
        easy: SPRINGS_ACT_EASY,
        hard: SPRINGS_ACT_HARD,
        fatigue: SPRINGS_FATIGUE_ROUND,
        act3Name: SPRINGS_ACTS[3].name,
      }));
      t.equal(rulesCheck.acts, [1, 2, 2, 3, 3, 3, 3], 'Act boundaries stay at 20 and 36');
      t.equal(rulesCheck.easy, [1.0, 0.9, 0.52], 'SPRINGS_ACT_EASY unchanged');
      t.equal(rulesCheck.hard, [1.0, 1.15, 2.0], 'SPRINGS_ACT_HARD unchanged');
      t.equal(rulesCheck.fatigue, { relaxed: 30, standard: 30, master: 34 }, 'SPRINGS_FATIGUE_ROUND per-difficulty onset (W6-S3-02 / CD-WF1-03)');
      t.expect(!/Final 10/i.test(rulesCheck.act3Name), 'SPRINGS_ACTS[3].name has no Final 10: ' + rulesCheck.act3Name);

      // Start Springs at 35 opened with a 1-move vent clear on row 0 (35 -> 36 -> 37).
      await t.game('newGame', { mode: 'springs', seed: 42 });
      await t.game('act', 'hideToast');
      const makeRowVent = (row, ventCol = 4) => {
        const b = EMPTY();
        for (let c = 1; c < 9; c++) b[row * 9 + c] = 1;
        b[row * 9 + ventCol] = 8;
        b[80] = 2; // keep board non-empty
        return b;
      };
      const b35 = makeRowVent(0, 4);
      for (let c = 1; c < 9; c++) b35[9 + c] = 1;
      b35[9 + 5] = 8; // second vent on row 1 for 36 -> 37
      await t.game('setState', { board: b35, springs: 35, placed: 20, score: 1000, undoLeft: 2, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }] });
      await p.evaluate(() => { SAVE.ach['first-soak'] = '2026-12-01'; clearGoalToasts(); });
      await t.waitFrames(2);

      const inspectSprings = async () => {
        const ct = await readCanvas(t);
        const dom = await p.evaluate(() => ({
          springs: S.springs,
          act: springsAct(S.springs),
          rem: Math.max(0, 47 - Math.min(47, S.springs)),
          hud: [$('h-goal-lbl').textContent, $('h-goal-num').textContent],
          infoLine: infoLine(),
          summary: boardSummary(),
          pauseGoal: goalSentence(),
          toast: $('toast').classList.contains('on') ? $('toast').textContent : '',
          toastAria: $('toast').getAttribute('aria-label') || '',
          tip: overTip(),
          won: S.won,
          over: S.over,
        }));
        return { ...dom, canvas: ct.texts.map(x => x.text).join(' | ') };
      };

      // 35 opened -> Act II, 12 remaining, promises Act III at 36 (NOT Final 10).
      const at35 = await inspectSprings();
      t.equal([at35.springs, at35.act, at35.rem, at35.hud], [35, 2, 12, ['Vents', '35/47']], 'at 35: Act II, 12 remaining');
      t.expect(!/Final 10/i.test(at35.canvas) && /12 left/.test(at35.canvas) && /Act III at 36/.test(at35.canvas),
        'at 35 canvas shows 12 left & Act III at 36: ' + at35.canvas);
      t.expect(/35 of 47 vents opened, 12 remaining/.test(at35.summary) && /Act II/.test(at35.summary),
        'at 35 R summary reports Act II & 12 remaining: ' + at35.summary);
      t.expect(/35 of 47 opened, 12 remaining/.test(at35.pauseGoal), 'at 35 Pause reports 12 remaining: ' + at35.pauseGoal);

      // 35 -> 36: Act III begins with 11 remaining!
      const r36 = await t.game('act', 'place', 0, 0, 0);
      t.expect(r36.ok, 'opened 36th vent');
      await t.waitFrames(2);
      const at36 = await inspectSprings();
      t.equal([at36.springs, at36.act, at36.rem, at36.hud], [36, 3, 11, ['Vents', '36/47']], 'at 36: Act III, 11 remaining');
      t.expect(!/Final 10/i.test(at36.toast) && !/Final 10/i.test(at36.toastAria) && /Act III/.test(at36.toastAria) && /11 left/.test(at36.toastAria),
        'Act III arrival toast reports 11 left with zero Final 10: ' + at36.toastAria);
      t.expect(!/Final 10/i.test(at36.canvas) && /11 left/.test(at36.canvas), 'at 36 canvas reports 11 left: ' + at36.canvas);
      t.expect(/36 of 47 vents opened, 11 remaining/.test(at36.summary) && /Act III/.test(at36.summary),
        'at 36 R summary reports Act III & 11 remaining: ' + at36.summary);
      t.expect(/36 of 47 opened, 11 remaining/.test(at36.pauseGoal), 'at 36 Pause reports 11 remaining: ' + at36.pauseGoal);
      t.expect(/Act III surge.*11 vents left/.test(at36.tip) && !/Final 10/i.test(at36.tip), 'at 36 overTip covers Act III with 11 vents left: ' + at36.tip);
      await t.shot('w2-b02-springs-act3-36');

      // 36 -> 37: Act III, 10 remaining.
      await t.game('act', 'hideToast');
      const r37 = await t.game('act', 'place', 1, 1, 0);
      t.expect(r37.ok, 'opened 37th vent');
      await t.waitFrames(2);
      const at37 = await inspectSprings();
      t.equal([at37.springs, at37.act, at37.rem, at37.hud], [37, 3, 10, ['Vents', '37/47']], 'at 37: Act III, 10 remaining');
      t.expect(/10 left/.test(at37.canvas) && /37 of 47 vents opened, 10 remaining/.test(at37.summary), 'at 37 shows 10 remaining');

      // Undo 37 -> 36 -> 35 restores Act II and 12 remaining cleanly.
      await t.game('act', 'undo');
      t.equal((await inspectSprings()).rem, 11, 'Undo 37->36 restores 11 remaining');
      await t.game('act', 'undo');
      const back35 = await inspectSprings();
      t.equal([back35.springs, back35.act, back35.rem], [35, 2, 12], 'Undo 36->35 restores Act II and 12 remaining');
      t.expect(/12 remaining/.test(back35.summary) && /Act II/.test(back35.summary), 'Undo restored R summary to Act II / 12 remaining');

      // 46 -> 47 with spare pieces remaining in tray -> immediate victory at 47 with 0 remaining!
      const b46 = makeRowVent(0, 4);
      await t.game('setState', { board: b46, springs: 46, score: 3000, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i3h' }] });
      await t.waitFrames(2);
      const at46 = await inspectSprings();
      t.equal([at46.springs, at46.act, at46.rem, at46.hud], [46, 3, 1, ['Vents', '46/47']], 'at 46: Act III, 1 remaining');
      t.expect(/1 left/.test(at46.canvas) && /46 of 47 vents opened, 1 remaining/.test(at46.summary), 'at 46 shows 1 remaining');

      const r47 = await t.game('act', 'place', 0, 0, 0);
      t.expect(r47.ok, 'opened 47th vent with 2 spare pieces still in tray');
      const at47 = await inspectSprings();
      t.equal([at47.springs, at47.rem, at47.won, at47.over, at47.hud], [47, 0, true, true, ['Vents', '47/47']], 'immediate victory at 47 with 0 remaining');
      t.expect(/47 of 47 vents opened, 0 remaining/.test(at47.summary), 'at 47 R summary shows 0 remaining: ' + at47.summary);
    },
  },
];
