// Wave 2, Batch W2-B05 — W1-S2-07 (merged W1-S1-01, W1-S3-08, W1-S4-05, W1-S5-01, W5-S1-07,
// W6-S3-12, W6-S1-01, W6-S2-15):
// Keep Spring Trail losses about the unmet puzzle goal, supply vs blockage reason, written clue,
// and Undo star cost — with zero arcade score, count-up, Heat, Best: 0, or Share Score — and
// restore full arcade result presentation & aria-describedby on subsequent scored modes; lead
// #sc-over with cause, principal metric, and next action on short 320x568 / large-text / landscape
// viewports; keep Trail early-vent clears free of hidden score bonus fanfare and heat pitch climb.

const EMPTY = () => Array(81).fill(0);
const checker = () => {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + i % 9) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
};

async function observeLive(t) {
  await t.page.evaluate(() => {
    window.__liveLog = [];
    const el = $('live');
    if (window.__liveObs) window.__liveObs.disconnect();
    window.__liveObs = new MutationObserver(() => {
      const txt = (el.textContent || '').trim();
      if (txt) window.__liveLog.push(txt);
    });
    window.__liveObs.observe(el, { childList: true, characterData: true, subtree: true });
  });
}

async function readOverSnapshot(t) {
  return t.page.evaluate(() => {
    const dlg = $('sc-over');
    const descIds = (dlg.getAttribute('aria-describedby') || '').trim().split(/\s+/).filter(Boolean);
    const descText = descIds.map(id => $(id)?.textContent?.trim() || '').filter(Boolean).join(' ');
    const scoreWrap = $('ov-score-wrap') || document.querySelector('#sc-over .big-score');
    const scoreVis = scoreWrap ? !scoreWrap.hidden && getComputedStyle(scoreWrap).display !== 'none' : false;
    const newVis = !$('ov-new').hidden && getComputedStyle($('ov-new')).display !== 'none';
    const trailGoal = $('ov-trail-goal');
    const trailGoalVis = trailGoal ? !trailGoal.hidden && getComputedStyle(trailGoal).display !== 'none' : false;
    const recEl = $('ov-recovery');
    const recTxt = recEl && !recEl.hidden ? recEl.textContent.trim() : '';
    const shareVis = !$('ov-share-row').hidden && !!$('b-ov-share');
    const visText = dlg.innerText;
    const rows = [...document.querySelectorAll('#ov-stats dt')].map(d => [d.textContent, d.nextElementSibling?.textContent || '']);
    return {
      title: $('ov-title').textContent.trim(),
      sub: $('ov-sub').textContent.trim(),
      era: $('ov-era').textContent.trim(),
      eraHidden: $('ov-era').hidden,
      scoreTxt: $('ov-score').textContent.trim(),
      countTxt: $('ov-count').textContent.trim(),
      scoreVis,
      newTxt: $('ov-new').textContent.trim(),
      newVis,
      trailGoalTxt: trailGoal ? trailGoal.textContent.trim() : '',
      trailGoalVis,
      recTxt,
      tip: $('ov-tip').textContent.trim(),
      shareVis,
      descIds,
      descText,
      visText,
      rows,
      countActive: !!UI.countRaf || !!UI.countJob,
      undoVisible: $('b-ovundo').style.display !== 'none',
      hintBtnHidden: $('b-hint').hidden,
    };
  });
}

export const tests = [
  {
    name: 'W1-S2-07 (exhaustion, blockage, Undo & Classic mode reset): Trail losses distinguish supply vs blockage, omit arcade score/Best/Heat/Share in DOM & a11y tree, show unmet goal + Undo star stake + clue, and Classic restores full scoring',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      await observeLive(t);

      // 1. Exhaustion path: fresh Display Spring, place slots 0, 1, 2 at (0,0), (0,4), (0,8) (8 internal pts, 1 vent unmet).
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await p.evaluate(() => { window.__liveLog = []; });
      for (const [k, r, c] of [[0, 0, 0], [1, 0, 4], [2, 0, 8]]) {
        const res = await t.game('act', 'place', k, r, c);
        t.equal(res.ok, true, `Display Spring slot ${k} at (${r},${c}) legal`);
      }
      // Wait for first committed announcement from doPlace AND the over dialog to appear.
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await p.waitForFunction(() => window.__liveLog.length >= 2 || window.__liveLog.some(m => /Out of pieces/i.test(m)), null, { timeout: 4000 });
      const exhLog = await p.evaluate(() => window.__liveLog.slice());
      const firstCommit = exhLog.find(m => /^Placed\./.test(m) && /0 pieces/i.test(m)) || exhLog[0] || '';
      t.expect(/Out of pieces/i.test(firstCommit) && !/No room left/i.test(firstCommit),
        'first committed announcement names Out of pieces (not No room left): ' + firstCommit);
      t.expect(/vent/i.test(firstCommit) && /1 left/i.test(firstCommit) && /2 star/i.test(firstCommit),
        'first committed announcement names unmet vent and 2-star Undo cost: ' + firstCommit);

      const exh = await readOverSnapshot(t);
      t.equal(exh.title, 'Out of pieces', 'exhaustion title is Out of pieces');
      t.expect(/Display Spring/i.test(exh.sub), 'sub identifies Display Spring cleanly: ' + exh.sub);
      t.equal(exh.trailGoalVis, true, 'Trail goal summary block is visible');
      t.expect(/1 vent left/i.test(exh.trailGoalTxt), 'Trail goal block shows 1 vent left cleanly: ' + exh.trailGoalTxt);
      t.expect(/2★/.test(exh.recTxt), 'recovery line states prospective 2★ Undo cost: ' + exh.recTxt);
      t.equal([exh.scoreVis, exh.newVis, exh.countActive, exh.shareVis, exh.eraHidden], [false, false, false, false, true],
        'score wrap, Best line, count-up, Share Score, and era text are hidden/inactive on Trail loss');
      t.equal([exh.scoreTxt, exh.countTxt, exh.newTxt], ['', '', ''], 'score, count, and Best text are cleared on Trail loss');
      t.expect(!exh.descIds.includes('ov-score') && !exh.descIds.includes('ov-new'),
        'Trail #sc-over aria-describedby omits ov-score and ov-new: ' + JSON.stringify(exh.descIds));
      t.expect(/1 vent/i.test(exh.descText) && /2 star|2★/i.test(exh.descText) && !/Best:|Score/i.test(exh.descText),
        'Trail accessible description reports unmet vent & Undo cost with zero Score/Best: ' + exh.descText);
      t.expect(exh.tip.includes('Clue: Fill the gap in the bottom row to open the vent.'), 'authored clue kept in #ov-tip with Clue: prefix: ' + exh.tip);
      t.expect(!/\bBest:\s*0\b|\bHottest water\b|\bPoints from\b|\bShare Score\b/.test(exh.visText),
        'visible Trail loss omits Best: 0, Heat, Points, and Share Score');
      t.equal(exh.hintBtnHidden, true, 'solver Hint button remains hidden in Trail');
      await t.shot('w2-b05-trail-loss-exhausted');

      // Undo from Trail exhaustion card -> restores single tile o1 in slot 2 and drops stake to 2★ (undosUsed=1).
      await p.click('#b-ovundo');
      const afterUndo1 = await t.state();
      t.equal([afterUndo1.scene, afterUndo1.over, afterUndo1.undosUsed], ['game', false, 1], 'Undo restores active Trail game with 1 undo used');
      t.equal(afterUndo1.tray.map(x => x && x.id), [null, null, 'o1'], 'Undo restores o1 in slot 2');
      t.equal(afterUndo1.undoCount, '2★', 'Trail Undo stake now 2★');

      // 2. Alternate Display Spring coordinates check (s4_trail_exhaustion / thermal-trail-empty-reason / cohesion-supply).
      for (const moves of [
        [[0, 0, 0], [1, 1, 3], [2, 5, 8]],
        [[0, 0, 0], [1, 1, 0], [2, 1, 2]],
        [[0, 0, 0], [1, 3, 3], [2, 5, 6]],
      ]) {
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        for (const [k, r, c] of moves) await t.game('act', 'place', k, r, c);
        await p.waitForSelector('#sc-over.on', { timeout: 5000 });
        const snap = await readOverSnapshot(t);
        t.equal([snap.title, snap.scoreVis, snap.newVis], ['Out of pieces', false, false],
          `Display Spring exhaustion (${JSON.stringify(moves)}) shows Out of pieces with zero arcade score/Best`);
      }

      // 3. Blocked Trail tray (pieces still in hand, no legal room, unmet vent objective).
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      const blockedBoard = checker();
      blockedBoard[8 * 9 + 4] = 8; // keep 1 unmet vent on the board
      blockedBoard[0 * 9 + 1] = 0; // only (0,1) is open for o1; remaining o4 & i3h cannot fit
      await t.game('setState', {
        board: blockedBoard,
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i3h' }],
        queue: [], goal: 'vents', undosUsed: 0, undoStack: [], over: false, won: false,
      });
      await p.evaluate(() => { window.__liveLog = []; });
      const bRes = await t.game('act', 'place', 0, 0, 1);
      t.equal(bRes.ok, true, 'blocked Trail setup places o1 at (0,1) leaving o4 and i3h blocked');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await p.waitForFunction(() => window.__liveLog.some(m => /No room left/i.test(m)), null, { timeout: 4000 });
      const blkLog = await p.evaluate(() => window.__liveLog.slice());
      t.expect(blkLog.some(m => /^Placed\./.test(m) && /No room left/i.test(m) && /vent/i.test(m) && /2 star/i.test(m)),
        'blocked Trail committed speech names No room left, unmet vent, and 2-star Undo cost: ' + JSON.stringify(blkLog));
      const blk = await readOverSnapshot(t);
      t.equal(blk.title, 'No room left', 'blocked Trail title is No room left');
      t.expect(/Display Spring/i.test(blk.sub), 'blocked Trail sub identifies Display Spring cleanly: ' + blk.sub);
      t.expect(/1 vent left/i.test(blk.trailGoalTxt) && /2 pieces left/i.test(blk.trailGoalTxt), 'blocked Trail goal block names unmet vent & 2 pieces left: ' + blk.trailGoalTxt);
      t.equal([blk.scoreVis, blk.newVis, blk.trailGoalVis, blk.shareVis], [false, false, true, false],
        'blocked Trail hides score/Best/Share and shows Trail goal block');
      t.expect(!blk.descIds.includes('ov-score') && !blk.descIds.includes('ov-new'),
        'blocked Trail aria-describedby omits arcade score/Best');
      await t.shot('w2-b05-trail-loss-blocked');

      // Undo from blocked Trail restores full 3-piece tray with 2★ stake.
      await p.click('#b-ovundo');
      const blkUndo = await t.state();
      t.equal([blkUndo.scene, blkUndo.undosUsed, blkUndo.undoCount], ['game', 1, '2★'], 'Undo on blocked Trail restores game at 2★');
      t.equal(blkUndo.tray.map(x => x && x.id), ['o1', 'o4', 'i3h'], 'Undo on blocked Trail restores exact 3-piece supply');

      // 4. Retry & solve Display Spring without Undo -> 3 stars and Display Spring card, zero hidden bonus fanfare or heat pitch.
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'clearCues');
      await t.game('act', 'place', 0, 8, 3);
      await p.waitForSelector('#sc-win.on', { timeout: 6000 });
      const winInfo = await p.evaluate(() => ({
        stars: document.querySelector('#win-stars .stars')?.getAttribute('aria-label'),
        card: $('win-card').textContent,
        cues: window.__game.act('cues'),
        done: SAVE.trail.done.includes('display-spring'),
        undoAvailNow: undoAvail(),
      }));
      t.equal([winInfo.stars, winInfo.done, winInfo.undoAvailNow], ['3 of 3 stars', true, false],
        'clean Display Spring solve earns 3 stars, unlocks card, and closes Undo');
      t.expect(winInfo.card.includes('Display Spring') && winInfo.card.includes('Maurice Bathhouse'), 'approved Display Spring card shown');
      t.expect(!winInfo.cues.includes('bonus'), 'Trail clear emits no hidden score bonus fanfare');

      // 5. Subsequent Classic loss in the SAME session restores score, Best, era text, and aria-describedby="ov-score ov-new"!
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: checker(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, bestHeat: 5, groups: 12, placed: 40, undoLeft: 1 });
      await t.game('act', 'place', 0, 0, 1);
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      const cl = await readOverSnapshot(t);
      t.equal(cl.title, 'No room left', 'Classic restores No room left title');
      t.equal([cl.scoreVis, cl.newVis, cl.trailGoalVis, cl.eraHidden], [true, true, false, false],
        'Classic restores visible score, Best line, era text, and hides Trail goal block');
      t.equal(cl.scoreTxt, '481', 'Classic restores exact run score 481');
      t.equal(cl.newTxt, 'New best!', 'Classic restores New best! comparison');
      t.equal(cl.descIds, ['ov-score', 'ov-new'], 'Classic restores aria-describedby="ov-score ov-new"');
      await t.shot('w2-b05-classic-loss-restored');
    },
  },
  {
    name: 'W1-S2-07 (cohesion-early-vent): empty-board Trail clear suppresses hidden score bonus fanfare and heat pitch climb while preserving clear/vent/win/star cues',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });

      await p.evaluate(() => {
        window.__trailDispatch = [];
        if (!window.__origPlayCueTrailLoss) window.__origPlayCueTrailLoss = playCue;
        playCue = (name, o, at) => {
          window.__trailDispatch.push({ name, heat: o?.heat, star: o?.star, at: +at.toFixed(4) });
          return window.__origPlayCueTrailLoss(name, o, at);
        };
      });

      // Set up Display Spring with ONLY row 8 filled except (8,3..5) and a vent at (8,7) -> placing i3h at (8,3) empties the WHOLE board (res.bonus > 0 internally) and wins!
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      const b = EMPTY();
      for (let c = 0; c < 9; c++) if (c < 3 || c > 5) b[8 * 9 + c] = 1;
      b[8 * 9 + 7] = 8;
      await t.game('setState', { board: b, tray: [{ id: 'i3h' }, { id: 'o4' }, { id: 'o1' }], queue: [], goal: 'vents', heat: 8, undosUsed: 0 });
      await t.game('act', 'clearCues');
      await p.evaluate(() => { window.__trailDispatch = []; });
      await t.game('act', 'place', 0, 8, 3);
      await p.waitForSelector('#sc-win.on', { timeout: 6000 });
      const disp = await p.evaluate(() => ({ cues: window.__game.act('cues'), calls: window.__trailDispatch.slice() }));
      t.expect(disp.cues.includes('clear') && disp.cues.includes('vent') && disp.cues.includes('win'),
        'Trail empty-board vent solve keeps clear, vent, and win cues: ' + JSON.stringify(disp.cues));
      t.expect(!disp.cues.includes('bonus') && !disp.cues.includes('heat') && !disp.cues.includes('boil'),
        'Trail empty-board solve emits ZERO hidden score bonus, heat, or boil fanfare: ' + JSON.stringify(disp.cues));
      const clearCall = disp.calls.find(c => c.name === 'clear');
      t.equal(clearCall?.heat, 0, 'Trail clear audio passes heat=0 (zero heat pitch climb)');
      t.equal(disp.calls.filter(c => c.name === 'trailStar').length, 3, '3 earned trailStar attacks scheduled');

      // Also verify 0, 1, and 3 prior reversals across normal & reduced motion, muted equivalence, and early-exit cancellation of delayed rewards.
      for (const [undos, wantStars, motion, soundOn] of [[1, 2, 'full', true], [3, 1, 'reduced', true], [0, 3, 'reduced', false]]) {
        await t.game('act', 'setting', 'motion', motion);
        await t.game('act', 'setting', 'sound', soundOn);
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        await t.game('setState', { undosUsed: undos });
        await t.game('act', 'clearCues');
        await p.evaluate(() => { window.__trailDispatch = []; });
        await t.game('act', 'place', 0, 8, 3);
        await p.waitForSelector('#sc-win.on', { timeout: 6000 });
        const stRes = await p.evaluate(() => ({
          stars: document.querySelector('#win-stars .stars')?.getAttribute('aria-label'),
          cues: window.__game.act('cues'),
          starCalls: window.__trailDispatch.filter(c => c.name === 'trailStar').map(c => c.at),
        }));
        t.equal(stRes.stars, `${wantStars} of 3 stars`, `undos=${undos} motion=${motion} sound=${soundOn}: exact star count`);
        t.expect(!stRes.cues.includes('bonus') && !stRes.cues.includes('heat') && !stRes.cues.includes('boil'),
          `undos=${undos}: zero hidden score bonus/heat/boil cue`);
        if (soundOn) {
          t.equal(stRes.starCalls.length, wantStars, `undos=${undos} audible: ${wantStars} star attacks`);
          for (let i = 1; i < stRes.starCalls.length; i++) {
            const dMs = (stRes.starCalls[i] - stRes.starCalls[i - 1]) * 1000;
            t.expect(Math.abs(dMs - 120) <= 2, `undos=${undos} star gap ${i - 1}->${i} = ${dMs.toFixed(1)} ms (~120 ms)`);
          }
        } else {
          t.equal(stRes.starCalls.length, 0, 'muted solve dispatches 0 audible star attacks while showing 3 stars');
        }
      }
      // Early exit from #sc-win cancels any pending end-of-run delayed audio rewards (card/ach/star).
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await p.evaluate(() => { SAVE.trail.done = []; delete SAVE.ach['steady-hand']; });
      await t.game('act', 'place', 0, 8, 3);
      await p.waitForSelector('#sc-win.on', { timeout: 6000 });
      await p.click('#b-trail2'); // leave #sc-win immediately for Spring Trail
      const postExit = await p.evaluate(() => ({
        scene: S.scene,
        endTimers: UI.endTimers.length,
        endCues: AU.endCues.length,
      }));
      t.equal([postExit.scene, postExit.endTimers, postExit.endCues], ['trail', 0, 0],
        'early exit from #sc-win clears all delayed reward timers and endCues');
    },
  },
  {
    name: 'W1-S2-07 (tb-w6s2-15-loss): first viewport leads with cause, principal value, and next action across 320x568, large text, landscape, and desktop; hold reversal & card reversal work while win cannot reverse',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);

      const checkViewportLead = async (w, h, bigText, mode) => {
        await p.setViewportSize({ width: w, height: h });
        await t.game('act', 'setting', 'bigText', bigText);
        await t.game('act', 'setting', 'motion', 'reduced');
        if (mode === 'classic') {
          await t.game('newGame', { mode: 'classic' });
          await t.game('setState', { board: checker(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, bestHeat: 5, groups: 12, placed: 40, undoLeft: 1 });
          await t.game('act', 'place', 0, 0, 1);
        } else {
          await t.game('newGame', { mode: 'trail', level: 'display-spring' });
          for (const [k, r, c] of [[0, 0, 0], [1, 0, 4], [2, 0, 8]]) await t.game('act', 'place', k, r, c);
        }
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        const geom = await p.evaluate((m) => {
          const pb = document.querySelector('#sc-over .panel-body').getBoundingClientRect();
          const title = $('ov-title').getBoundingClientRect();
          const metric = (m === 'classic' ? $('ov-count') : $('ov-trail-goal')).getBoundingClientRect();
          const hero = $('ov-hero').getBoundingClientRect();
          const again = $('b-again').getBoundingClientRect();
          const undo = $('b-ovundo').getBoundingClientRect();
          return {
            pbTop: pb.top, pbBottom: pb.bottom,
            titleTop: title.top, titleBottom: title.bottom,
            metricTop: metric.top, metricBottom: metric.bottom,
            heroTop: hero.top,
            againBottom: again.bottom, undoBottom: undo.bottom,
            innerH: innerHeight,
            sw: document.documentElement.scrollWidth, vw: innerWidth,
          };
        }, mode);
        const tag = `${w}x${h} big=${bigText} ${mode}`;
        t.expect(geom.titleTop >= geom.pbTop - 1 && geom.metricBottom <= geom.pbBottom + 2,
          `${tag}: cause and principal value sit inside initial panel-body without scrolling (metricBottom=${Math.round(geom.metricBottom)} vs pbBottom=${Math.round(geom.pbBottom)})`);
        t.expect(geom.heroTop >= geom.metricBottom - 1,
          `${tag}: hero art follows primary result (heroTop=${Math.round(geom.heroTop)} >= metricBottom=${Math.round(geom.metricBottom)})`);
        t.expect(geom.againBottom <= geom.innerH + 1 && geom.undoBottom <= geom.innerH + 1,
          `${tag}: pinned recovery actions fit in viewport`);
        t.expect(geom.sw <= geom.vw + 1, `${tag}: zero horizontal overflow`);
        const focusId = await p.evaluate(() => document.activeElement?.id || '');
        t.equal(focusId, 'b-again', `${tag}: initial focus lands on primary recovery action #b-again`);
        if (w === 320 && bigText) await t.shot(`w2-b05-over-320-big-${mode}`);
      };

      for (const [w, h, big] of [[320, 568, false], [320, 568, true], [568, 320, false], [1280, 800, false]]) {
        await checkViewportLead(w, h, big, 'classic');
        await checkViewportLead(w, h, big, 'trail');
      }

      // Restore desktop & test reversal DURING the end-wait hold (motion=full -> 450 ms hold) AND confirm win cannot reverse!
      await p.setViewportSize({ width: 1280, height: 800 });
      await t.game('act', 'setting', 'bigText', false);
      await t.game('act', 'setting', 'motion', 'full');

      // Classic reversal during 450 ms hold
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: checker(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, bestHeat: 5, groups: 12, placed: 40, undoLeft: 1 });
      await t.game('act', 'place', 0, 0, 1);
      const midHold = await t.state();
      t.expect(midHold.over && midHold.scene === 'game' && midHold.overIn > 0, 'Classic enters loss hold before #sc-over');
      await p.keyboard.press('u');
      const revHold = await t.state();
      t.equal([revHold.scene, revHold.over, revHold.score, revHold.undoLeft], ['game', false, 480, 0],
        'Classic U during hold reverses loss cleanly');

      // Trail exhaustion reversal during hold
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      for (const [k, r, c] of [[0, 0, 0], [1, 0, 4], [2, 0, 8]]) await t.game('act', 'place', k, r, c);
      const trailHold = await t.state();
      t.expect(trailHold.over && !trailHold.won && trailHold.scene === 'game' && trailHold.overIn > 0, 'Trail enters loss hold before #sc-over');
      await p.keyboard.press('u');
      const revTrail = await t.state();
      t.equal([revTrail.scene, revTrail.over, revTrail.undosUsed], ['game', false, 1],
        'Trail U during hold reverses loss cleanly');

      // Trail win CANNOT reverse during hold!
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'place', 0, 8, 3);
      await p.keyboard.press('u');
      const winTry = await t.state();
      t.equal([winTry.won, winTry.over], [true, true], 'win cannot be reversed with U during hold');
      await p.waitForSelector('#sc-win.on', { timeout: 5000 });
    },
  },
];
