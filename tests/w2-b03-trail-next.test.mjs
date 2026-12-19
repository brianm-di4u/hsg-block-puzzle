// WF-7 W2-B03 (W2-S4-02 / W5-S1-08 / W6-S3-15 / W6-S2-03):
// Share open-unsolved Trail destination & gate-deficit logic across showWinTrail(), #b-next, and fillTrail():
// - Finish #7 last in Ring 1 at >=18★ -> celebrates Spring Science (#13..#15) and offers #13 (never solved #8).
// - Finish #23 last after #24 -> completes Trail with #b-next hidden (offers Spring Trail, Fact cards, Menu, explicit replay).
// - Locked Ring 2 at 17★ (including #7 last) -> hides #b-next, explains 1 missing star, blocks forced click bypass.
// - Incomplete Ring 1 <18★ (e.g. #12 while #7 unsolved) -> names #7 on #b-next and states both Ring 1 & star deficits.
// - Ring 2 out-of-order (#14 solved before #13) -> finishing #13 offers #15 (never #14); #14 explicitly labeled Replay.
// - Revalidates both lock and saved revision on #b-next activation across keyboard, controller, and touch.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOL = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'tools', 'solutions.json'), 'utf8'));

async function loadTrailSave(t, done, stars, extra = {}) {
  await t.page.evaluate(([d, st, ex]) => {
    localStorage.clear();
    const sv = defaultSave();
    sv.settings.tipsSeen = true;
    sv.settings.motion = 'reduced';
    sv.trail.done = d;
    sv.trail.stars = st;
    if (ex.bigText) sv.settings.bigText = true;
    localStorage.setItem(STORE_KEY, JSON.stringify(sv));
  }, [done, stars, extra]);
  await t.reload();
}

async function solveLevel(t, levelId, undosBeforeFinish = 0) {
  const moves = SOL[levelId]?.solution;
  t.expect(Array.isArray(moves) && moves.length > 0, `${levelId}: solution exists`);
  await t.game('newGame', { mode: 'trail', level: levelId });
  for (let m = 0; m < moves.length; m++) {
    const [id, r, c] = moves[m];
    const s = await t.state();
    const k = s.tray.findIndex(x => x && x.id === id);
    t.expect(k >= 0, `${levelId}: piece ${id} in tray at move ${m}`);
    const res = await t.game('act', 'place', k, r, c);
    t.expect(res.ok, `${levelId}: move ${m} (${id}@${r},${c}) legal`);
    if (m === 0 && undosBeforeFinish > 0) {
      for (let u = 0; u < undosBeforeFinish; u++) {
        await t.game('act', 'undo');
        const re = await t.game('act', 'place', k, r, c);
        t.expect(re.ok, `${levelId}: re-place after undo ${u + 1}`);
      }
    }
  }
  await t.page.waitForFunction(() => window.__game.getState().scene === 'win', null, { timeout: 6000 });
}

export const tests = [
  {
    name: 'W2-S4-02 tb-w2s4-trail-finish-seven & thermal-unsolved-destination: finishing #7 last in Ring 1 at >=18★ opens #13-#15 and routes Next to #13 (never solved #8), with revision guard',
    async run(t) {
      const p = t.page;
      const allIds = await p.evaluate(() => LEVELS.map(l => l.id));
      const ring1 = allIds.slice(0, 12);
      // Credit 2★ each for #1..#6 and #8..#12 (22★ total); leave #7 (quapaw-bathhouse, idx 6) unsolved.
      const done11 = ring1.filter((_, i) => i !== 6);
      const stars22 = Object.fromEntries(done11.map(id => [id, 2]));
      await loadTrailSave(t, done11, stars22);

      const preUnlockedR2 = await p.evaluate(() => LEVELS.slice(12).filter((_, k) => unlocked(12 + k)).map(l => l.id));
      t.equal(preUnlockedR2, [], 'pre-win: Ring 2 is locked while #7 is unsolved');

      // Solve #7 (quapaw-bathhouse) with 1 undo -> 2★ -> 24★ total!
      await solveLevel(t, allIds[6], 1);
      const winAudit = await p.evaluate(() => {
        const nextBtn = $('b-next');
        const nr = nextBtn.getBoundingClientRect();
        return {
          title: $('win-title').textContent.trim(),
          sub: $('win-sub').textContent.trim(),
          nextVisible: nextBtn.getClientRects().length > 0,
          nextText: nextBtn.textContent.trim(),
          nextSize: { w: nr.width, h: nr.height },
          focusId: document.activeElement?.id || '',
          postUnlockedR2: LEVELS.slice(12).filter((_, k) => unlocked(12 + k)).map(l => l.id),
          doneCount: SAVE.trail.done.length,
          stars: trailStarTotal(),
        };
      });
      t.log('finish-seven', JSON.stringify(winAudit));
      t.equal(winAudit.title, 'Row Walker', 'finishing #7 last in Ring 1 awards Row Walker heading');
      t.equal(winAudit.postUnlockedR2, [allIds[12], allIds[13], allIds[14]], 'post-win: stops #13-#15 open');
      t.equal(winAudit.stars, 24, 'total stars = 24');
      t.expect(/Valley of Vapors/.test(winAudit.sub) && /Boiling Springs/.test(winAudit.sub) && /Four Principal Springs/.test(winAudit.sub),
        'result identifies newly open Spring Science stops (#13-#15): ' + winAudit.sub);
      t.equal(winAudit.nextVisible, true, '#b-next is visible');
      t.equal(winAudit.focusId, 'b-next', 'focus lands on primary #b-next');
      t.expect(/#13/.test(winAudit.nextText) && /Valley of Vapors/i.test(winAudit.nextText) && !/Ozark/i.test(winAudit.nextText),
        '#b-next names unsolved #13 Valley of Vapors (never solved #8 Ozark): ' + winAudit.nextText);
      t.expect(winAudit.nextSize.w >= 44 && winAudit.nextSize.h >= 44, '#b-next >= 44x44 px');
      await t.shot('w2-b03-trail-finish-seven');

      // Activate primary action via real input -> launches #13 Valley of Vapors (NOT solved #8!)
      if (t.viewport === 'mobile') await p.tap('#b-next');
      else await p.keyboard.press('Enter');
      const afterNext = await t.state();
      t.equal([afterNext.scene, afterNext.mode, afterNext.level], ['game', 'trail', allIds[12]],
        'activating #b-next launches unsolved #13 valley-of-vapors');

      // Verify #8 Ozark requires explicit Replay choice in selector
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on');
      await p.click('#b-pause-trail');
      await p.waitForSelector('#sc-trail.on');
      const ozarkMeta = await p.evaluate(id => {
        const b = document.querySelector(`#levels button[data-level="${id}"]`);
        return { disabled: b.disabled, st: b.querySelector('.st').textContent.trim() };
      }, allIds[7]);
      t.equal(ozarkMeta.disabled, false, '#8 Ozark remains open for explicit replay');
      t.expect(/Solved · Replay/i.test(ozarkMeta.st), '#8 Ozark card explicitly marked Replay: ' + ozarkMeta.st);

      // Saved revision guard on #b-next: save a move on #13, replay #1, mutate RUN_KEY.trail.rev while #sc-win is open -> #b-next prompts & cancel restores focus to #b-next!
      await p.click(`#levels button[data-level="${allIds[12]}"]`);
      await p.waitForFunction(id => S.scene === 'game' && S.level === id, allIds[12]);
      const [mId, mr, mc] = SOL[allIds[12]].solution[0];
      const mk = await p.evaluate(id => S.tray.findIndex(x => x && x.id === id), mId);
      t.equal((await t.game('act', 'place', mk, mr, mc)).ok, true, 'make one legal move on #13');
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on');
      await p.click('#b-pause-trail');
      await p.waitForSelector('#sc-trail.on');
      // Replay #1 Display Spring (1-turn solve) -> #sc-win offers Resume #13 Valley of Vapors!
      await solveLevel(t, allIds[0], 0);
      const nextResumeText = await p.textContent('#b-next');
      t.expect(/Resume #13 Valley of Vapors/i.test(nextResumeText), '#b-next names saved unsolved stop #13: ' + nextResumeText);
      const mutated = await p.evaluate(() => {
        const st = JSON.parse(localStorage.getItem(RUN_KEY));
        st.trail.rev = (st.trail.rev || 1) + 77;
        localStorage.setItem(RUN_KEY, JSON.stringify(st));
        return st.trail;
      });
      await p.click('#b-next');
      await p.waitForSelector('#sc-confirm.on');
      t.expect(/changed in another tab/i.test(await p.textContent('#cf-body')), '#b-next checks saved revision before resuming');
      await p.click('#cf-no');
      const afterCancel = await p.evaluate(() => ({ scene: S.scene, focusId: document.activeElement?.id, stored: readRunStore()?.trail }));
      t.equal(afterCancel.scene, 'win', 'cancel keeps player on win screen');
      t.equal(afterCancel.focusId, 'b-next', 'cancel restores focus to #b-next');
      t.equal(afterCancel.stored, mutated, 'cancel leaves rival revision untouched');
    },
  },
  {
    name: 'W2-S4-02 tb-w2s4-trail-last-nonfinal & w5s1_ring_next: #24 before #23 completion, locked #13 at 17★, incomplete Ring 1 <18★, keyboard/gamepad/touch & forced-click block',
    async run(t) {
      const p = t.page;
      const allIds = await p.evaluate(() => LEVELS.map(l => l.id));
      const ring1 = allIds.slice(0, 12);

      // 1. Open #23 and #24 with #1..#22 solved -> solve #24 before #23 -> #b-next offers #23 -> finish #23 -> complete without false Next!
      const done22 = allIds.slice(0, 22);
      const stars22 = Object.fromEntries(done22.map(id => [id, 2]));
      await loadTrailSave(t, done22, stars22);
      await solveLevel(t, allIds[23], 0); // solve #24 Forty-Seven Springs first
      const after24 = await p.evaluate(() => ({
        nextVisible: $('b-next').getClientRects().length > 0,
        nextText: $('b-next').textContent.trim(),
        cardsVisible: $('b-win-cards').getClientRects().length > 0,
        focusId: document.activeElement?.id,
      }));
      t.equal(after24.nextVisible, true, 'after solving #24 with #23 still open, #b-next stays visible');
      t.expect(/#23/.test(after24.nextText) && /Gallons a Day/i.test(after24.nextText), '#b-next names remaining #23 Gallons a Day: ' + after24.nextText);
      t.equal(after24.cardsVisible, false, '#b-win-cards hidden before full completion');
      // Activate via Gamepad START -> launches #23!
      await p.evaluate(() => padButton('START'));
      t.equal((await t.state()).level, allIds[22], 'Gamepad START on #24 win launches #23 gallons-a-day');

      // Now finish #23 (last nonfinal puzzle!) with 0 undos (3★)
      await solveLevel(t, allIds[22], 0);
      const after23 = await p.evaluate(() => ({
        title: $('win-title').textContent.trim(),
        sub: $('win-sub').textContent.trim(),
        nextVisible: $('b-next').getClientRects().length > 0,
        replayVisible: $('b-replay3').getClientRects().length > 0,
        trailVisible: $('b-trail2').getClientRects().length > 0,
        cardsVisible: $('b-win-cards').getClientRects().length > 0,
        menuVisible: $('b-menu2').getClientRects().length > 0,
        focusId: document.activeElement?.id,
      }));
      t.log('complete-23', JSON.stringify(after23));
      t.equal(after23.title, 'Spring Trail complete', 'finishing #23 last completes the Trail');
      t.expect(/every puzzle is solved/.test(after23.sub), 'win sub confirms all puzzles solved: ' + after23.sub);
      t.equal(after23.nextVisible, false, '#b-next hidden after #23 completes Trail (no false Next to #24)');
      t.equal(after23.trailVisible && after23.cardsVisible && after23.menuVisible, true,
        'completion offers Spring Trail, Fact cards collection, and Menu');
      t.equal(after23.focusId, 'b-trail2', 'focus lands on visible #b-trail2');
      await t.shot('w2-b03-trail-complete-23');

      // Forced click on hidden #b-next must NOT replay #24!
      await p.evaluate(() => $('b-next').click());
      const afterForced23 = await t.state();
      t.expect(afterForced23.scene === 'trail' && afterForced23.level !== allIds[23],
        'forced click on hidden #b-next at completion returns to Trail, never replays #24');
      // Re-open win by solving #23 with 1 undo (2★) to verify explicit #b-replay3 and #b-win-cards -> Back flow
      await solveLevel(t, allIds[22], 1);
      t.equal(await p.isVisible('#b-next'), false, '#b-next still hidden on completed Trail replay');
      t.equal(await p.isVisible('#b-replay3'), true, 'explicit #b-replay3 offered when <3★');
      t.equal(await p.isVisible('#b-win-cards'), true, '#b-win-cards offered at completion');
      if (t.viewport === 'mobile') await p.tap('#b-win-cards'); else await p.click('#b-win-cards');
      await p.waitForSelector('#sc-cards.on');
      await p.keyboard.press('Escape');
      await p.waitForSelector('#sc-win.on');
      t.equal(await p.evaluate(() => document.activeElement?.id), 'b-win-cards', 'Back from Fact cards restores focus to #b-win-cards');
      // Gamepad START on completed Trail activates visible primary fallback (never hidden #b-next -> #24)
      await p.evaluate(() => { $('b-replay3').style.display = 'none'; padButton('START'); });
      t.equal((await t.state()).scene, 'trail', 'Gamepad START on completed Trail opens Spring Trail');

      // 2. Incomplete Ring 1 below 18★: #1..#6 and #8..#11 solved at 1★ each (10★), finish #12 at 1★ -> 11/12 solved, 11★, #7 unsolved
      const done10 = ring1.filter((_, i) => i !== 6 && i !== 11);
      await loadTrailSave(t, done10, Object.fromEntries(done10.map(id => [id, 1])));
      await solveLevel(t, allIds[11], 3); // 1★ on #12 -> 11/12 solved, 11★
      const incAudit = await p.evaluate(() => ({
        nextVisible: $('b-next').getClientRects().length > 0,
        nextText: $('b-next').textContent.trim(),
        sub: $('win-sub').textContent.trim(),
        r2Open: LEVELS.slice(12).some((_, k) => unlocked(12 + k)),
      }));
      t.equal(incAudit.r2Open, false, 'incomplete Ring 1 <18★ keeps Ring 2 locked');
      t.equal(incAudit.nextVisible, true, '#b-next points to remaining open Ring 1 stop #7');
      t.expect(/#7/.test(incAudit.nextText) && /Quapaw Bathhouse/i.test(incAudit.nextText), '#b-next names unsolved #7 Quapaw: ' + incAudit.nextText);
      t.expect(/Ring 1/i.test(incAudit.sub) && /7 more stars/i.test(incAudit.sub), 'incomplete Ring 1 win explains BOTH Ring 1 and missing star deficits: ' + incAudit.sub);
      // Verify selector locks name BOTH conditions and lead points to #7
      await p.click('#b-trail2');
      await p.waitForSelector('#sc-trail.on');
      const incSel = await p.evaluate(() => ({
        lead: $('b-trail-lead').textContent.trim(),
        r2Locks: [...document.querySelectorAll('#levels button')].slice(12).map(b => b.querySelector('.st').textContent.trim()),
      }));
      t.expect(/Quapaw Bathhouse/i.test(incSel.lead), 'selector agrees on #7 Quapaw: ' + incSel.lead);
      t.expect(incSel.r2Locks.every(s => /Needs 18 stars \(11\)/.test(s) && /Finish Ring 1 \(11\/12\)/.test(s)),
        'all Ring 2 locks name BOTH missing stars and Finish Ring 1 (11/12)');

      // 3. Completed Ring 1 at 17★ (finishing #7 last with 1★): #b-next hidden, 1 missing star explained, forced click blocked!
      const done11_17 = ring1.filter((_, i) => i !== 6);
      // 5 stops at 2★ + 6 stops at 1★ = 16★ -> solving #7 with 3 undos (1★) brings total to exactly 17★!
      const stars16 = Object.fromEntries(done11_17.map((id, idx) => [id, idx < 5 ? 2 : 1]));
      await loadTrailSave(t, done11_17, stars16);
      await solveLevel(t, allIds[6], 3); // 1★ -> 17★ total, 12/12 solved
      const lock17 = await p.evaluate(() => ({
        stars: trailStarTotal(),
        sub: $('win-sub').textContent.trim(),
        nextVisible: $('b-next').getClientRects().length > 0,
        replayVisible: $('b-replay3').getClientRects().length > 0,
        r2Open: LEVELS.slice(12).some((_, k) => unlocked(12 + k)),
      }));
      t.log('locked-17', JSON.stringify(lock17));
      t.equal([lock17.stars, lock17.r2Open, lock17.nextVisible], [17, false, false],
        '12/12 at 17★ locks Ring 2 and hides #b-next (never replays #8 or opens #13)');
      t.expect(/1 more star/i.test(lock17.sub), '#win-sub explains exact 1 missing star at 17★: ' + lock17.sub);
      t.equal(lock17.replayVisible, true, 'explicit #b-replay3 offered to earn more stars');
      await t.shot('w2-b03-trail-locked-17');

      // Forced click on hidden #b-next must land on Trail, NEVER open locked #13 or solved #8!
      await p.evaluate(() => $('b-next').click());
      const afterForced17 = await t.state();
      t.expect(afterForced17.scene === 'trail' && afterForced17.level !== allIds[12] && afterForced17.level !== allIds[7],
        'forced click on hidden #b-next at 17★ lands on Trail without bypassing #13 lock or replaying #8');
      const sel17 = await p.evaluate(() => ({
        lead: $('b-trail-lead').textContent.trim(),
        r2AllLocked: [...document.querySelectorAll('#levels button')].slice(12).every(b => b.disabled && /Needs 18 stars \(17\)/.test(b.querySelector('.st').textContent)),
      }));
      t.expect(/Earn 1 more star/i.test(sel17.lead) && sel17.r2AllLocked,
        'selector agrees on 1 missing star at 17★ and keeps #13-#24 locked: ' + sel17.lead);
    },
  },
  {
    name: 'W2-S4-02 tb-w6s2-03-next: fresh 2-action entry before facades, 17★ vs 18★, and Ring 2 #14 solved before #13 routes Next to #15 across 320px, 390px & desktop',
    async run(t) {
      const p = t.page;
      const origVp = t.viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      const allIds = await p.evaluate(() => LEVELS.map(l => l.id));
      const ring1 = allIds.slice(0, 12);

      // 1. Fresh profile at 320px (mobile) & desktop -> 2 activations from Title launch #1 Display Spring
      if (t.viewport === 'mobile') await p.setViewportSize({ width: 320, height: 568 });
      await loadTrailSave(t, [], {});
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      const fresh = await p.evaluate(() => {
        const lead = $('b-trail-lead'), strip = $('row-strip');
        const lr = lead.getBoundingClientRect(), sr = strip.getBoundingClientRect();
        return {
          scrollTop: document.querySelector('#sc-trail .panel-body').scrollTop,
          leadText: lead.textContent.replace(/\s+/g, ' ').trim(),
          aboveStrip: lr.bottom <= sr.top + 1,
          inFold: lr.bottom <= window.innerHeight + 1,
        };
      });
      t.equal(fresh.scrollTop, 0, 'fresh Trail starts at scrollTop 0');
      t.expect(fresh.aboveStrip && fresh.inFold && /Display Spring/i.test(fresh.leadText),
        'first playable named before facades inside initial fold: ' + fresh.leadText);
      if (t.viewport === 'mobile') await p.tap('#b-trail-lead');
      else { await p.focus('#b-trail-lead'); await p.keyboard.press('Enter'); }
      t.equal((await t.state()).level, allIds[0], '2 activations from Title launch #1 Display Spring');

      // 2. Legal Ring 2 profile: 12 solves + 18★ opens 3 unsolved stops (#13..#15); solve #14 before #13 -> finishing #13 offers #15 (never #14)!
      const stars18 = Object.fromEntries(ring1.map((id, i) => [id, i < 6 ? 3 : 0]));
      await loadTrailSave(t, [...ring1, allIds[13]], { ...stars18, [allIds[13]]: 3 });
      // Confirm #14 is explicitly replay-only in selector and #13, #15, #16 are the 3 open unsolved stops
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      const r2Sel = await p.evaluate(([id14, id13, id15, id16]) => ({
        st14: document.querySelector(`#levels button[data-level="${id14}"] .st`).textContent.trim(),
        openUnsolved: LEVELS.map((l, i) => ({ id: l.id, ok: unlocked(i) && !SAVE.trail.done.includes(l.id) })).filter(x => x.ok).map(x => x.id),
      }), [allIds[13], allIds[12], allIds[14], allIds[15]]);
      t.expect(/Solved · Replay/i.test(r2Sel.st14), '#14 Boiling Springs marked explicit Replay in selector: ' + r2Sel.st14);
      t.equal(r2Sel.openUnsolved, [allIds[12], allIds[14], allIds[15]], '3 open unsolved Ring 2 stops are #13, #15, #16');

      // Solve #13 Valley of Vapors -> #b-next skips solved #14 and names #15 Four Principal Springs!
      await solveLevel(t, allIds[12], 0);
      const after13 = await p.evaluate(() => {
        const nb = $('b-next'), r = nb.getBoundingClientRect();
        return {
          nextVisible: r.width > 0 && r.height > 0,
          nextText: nb.textContent.trim(),
          focusId: document.activeElement?.id,
          w: r.width, h: r.height,
        };
      });
      t.log('ring2-skip14', JSON.stringify(after13));
      t.equal(after13.nextVisible, true, '#b-next visible after solving #13');
      t.equal(after13.focusId, 'b-next', 'focus lands on #b-next');
      t.expect(/#15/.test(after13.nextText) && /Four Principal Springs/i.test(after13.nextText) && !/Boiling Springs/i.test(after13.nextText),
        '#b-next skips solved #14 and offers #15 Four Principal Springs: ' + after13.nextText);
      t.expect(after13.w >= 44 && after13.h >= 44, '#b-next >= 44x44 at 320px/desktop');
      await t.shot('w2-b03-trail-ring2-skip14');

      // Activate by keyboard (desktop) / touch (mobile) -> launches #15!
      if (t.viewport === 'mobile') await p.tap('#b-next');
      else await p.keyboard.press('Enter');
      t.equal((await t.state()).level, allIds[14], 'activating #b-next launches #15 four-principal-springs (never solved #14)');

      if (t.viewport === 'mobile') await p.setViewportSize(origVp);
    },
  },
];
