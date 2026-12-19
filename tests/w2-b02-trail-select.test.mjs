// W2-S4-09 (+ W2-S5-05, W5-S3-13):
// Surface named guarded Resume, sole open next stop, cluster jump, star-replay jump,
// or Fact cards completion CTA above Bathhouse Row strip at scrollTop === 0,
// unify Ring 2 lock hints across all stops #13..#24, and preserve focus on cancel.

const ROW_NAMES = ['Superior', 'Hale', 'Maurice Spring Fountain', 'Fordyce', 'Quapaw', 'Ozark', 'Buckstaff', 'Lamar'];

async function trailFoldAudit(page) {
  return page.evaluate(() => {
    const body = document.querySelector('#sc-trail .panel-body');
    const br = body.getBoundingClientRect();
    const res = $('b-trail-resume');
    const lead = $('b-trail-lead');
    const strip = $('row-strip');
    const sr = strip.getBoundingClientRect();
    const vis = el => !!el && !el.hidden && el.getBoundingClientRect().height > 0;
    const activeCta = vis(res) ? res : vis(lead) ? lead : null;
    const ar = activeCta ? activeCta.getBoundingClientRect() : null;
    return {
      scrollTop: body.scrollTop,
      resVisible: vis(res),
      leadVisible: vis(lead),
      ctaId: activeCta ? activeCta.id : null,
      ctaText: activeCta ? activeCta.textContent.replace(/\s+/g, ' ').trim() : '',
      ctaRect: ar ? { x: ar.x, y: ar.y, w: ar.width, h: ar.height, top: ar.top, bottom: ar.bottom } : null,
      inInitialFold: !!ar && ar.top >= br.top - 1 && ar.bottom <= br.bottom + 1 && ar.bottom <= window.innerHeight + 1,
      aboveStrip: !!ar && ar.bottom <= sr.top + 1,
      stripNames: [...document.querySelectorAll('#row-strip button')].map(b => b.textContent),
      introText: $('trail-intro').textContent.trim(),
      activeFocusId: document.activeElement?.id || document.activeElement?.className || '',
    };
  });
}

export const tests = [
  {
    name: 'W2-S4-09 tb-w2s4-trail-first-reachable & erg-trail-first-choice: fresh 2-activation entry to Display Spring at 320x480, 320x568, 390x844, 568x320 & desktop',
    async run(t) {
      const p = t.page;
      await t.seed(21);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');

      const viewports = t.viewport === 'mobile'
        ? [
            { name: '320x480-norm', w: 320, h: 480, big: false },
            { name: '320x568-norm', w: 320, h: 568, big: false },
            { name: '320x568-big', w: 320, h: 568, big: true },
            { name: '390x844-big', w: 390, h: 844, big: true },
            { name: '430x932-norm', w: 430, h: 932, big: false },
            { name: '568x320-land', w: 568, h: 320, big: false },
          ]
        : [
            { name: '1280x800-norm', w: 1280, h: 800, big: false },
            { name: '1280x800-big', w: 1280, h: 800, big: true },
          ];

      for (const vp of viewports) {
        await p.setViewportSize({ width: vp.w, height: vp.h });
        await t.game('act', 'setting', 'bigText', vp.big);
        await p.evaluate(() => {
          localStorage.clear();
          SAVE = defaultSave();
          SAVE.settings.tipsSeen = true;
          SAVE.settings.motion = 'reduced';
          persist();
          showScene('title');
        });
        await t.waitFrames(2);

        // Activation 1: open Spring Trail from fresh Title
        await p.click('#sc-title [data-go="trail"]');
        await p.waitForSelector('#sc-trail.on');
        await t.waitFrames(1);

        const fold = await trailFoldAudit(p);
        t.log('fresh-' + vp.name, JSON.stringify(fold));
        t.equal(fold.scrollTop, 0, `${vp.name}: initial scrollTop stays 0 (no forced scroll)`);
        t.equal(fold.resVisible, false, `${vp.name}: #b-trail-resume hidden on fresh save`);
        t.equal(fold.leadVisible, true, `${vp.name}: #b-trail-lead visible on fresh save`);
        t.expect(fold.inInitialFold, `${vp.name}: primary CTA visible inside initial fold without scrolling`);
        t.expect(fold.aboveStrip, `${vp.name}: primary CTA precedes locked Bathhouse Row skyline`);
        t.expect(fold.ctaRect && fold.ctaRect.w >= 44 && fold.ctaRect.h >= 44,
          `${vp.name}: CTA >= 44x44 CSS px (${fold.ctaRect?.w?.toFixed(1)}x${fold.ctaRect?.h?.toFixed(1)})`);
        t.expect(/Display Spring/i.test(fold.ctaText) && /Open the vents/i.test(fold.ctaText),
          `${vp.name}: CTA names Display Spring and its vent objective ("${fold.ctaText}")`);
        t.equal(fold.stripNames, ROW_NAMES, `${vp.name}: Bathhouse Row street order N->S intact`);
        t.expect(/12 Bathhouse Row/.test(fold.introText) && /12 Spring Science/.test(fold.introText),
          `${vp.name}: concise intro preserves 12+12 identity`);

        if (vp.name === '320x568-big' || vp.name === '390x844-big' || vp.name === '1280x800-norm') {
          await t.shot('w2-b02-trail-fresh-' + vp.name);
        }

        // Verify Tab 1 from sticky Close lands directly on #b-trail-lead, then Enter activates (Activation 2 -> Display Spring)
        if (vp.name === '320x568-norm' || vp.name === '1280x800-norm') {
          await p.keyboard.press('Tab');
          t.equal(await p.evaluate(() => document.activeElement?.id), 'b-trail-lead', `${vp.name}: Tab 1 from Close reaches #b-trail-lead`);
          await p.keyboard.press('Enter');
          const st = await t.state();
          t.equal([st.scene, st.mode, st.level], ['game', 'trail', 'display-spring'],
            `${vp.name}: 2 activations from fresh Title launch Display Spring`);
          t.equal(await p.isVisible('#tip.on'), false, `${vp.name}: no new mandatory tutorial on Trail`);
          // Horizontal 3 at (8, 3) solves Display Spring & reveals its local fact card
          const mv = await t.game('act', 'place', 0, 8, 3);
          t.equal(mv.ok, true, `${vp.name}: Display Spring horizontal 3 at (8,3) places cleanly`);
          await p.waitForSelector('#sc-win.on');
          const winCard = await p.textContent('#win-card');
          t.expect(/Display Spring/i.test(winCard), `${vp.name}: local Display Spring fact card revealed on win`);
          await p.click('#b-trail2');
          await p.waitForSelector('#sc-trail.on');
          const afterWinFold = await trailFoldAudit(p);
          t.equal(afterWinFold.scrollTop, 0, `${vp.name}: returning to Trail resets scrollTop to 0`);
          t.expect(/Hale Bathhouse/i.test(afterWinFold.ctaText), `${vp.name}: after solving #1, lead advances to #2 Hale Bathhouse ("${afterWinFold.ctaText}")`);
        }
      }
      await t.game('act', 'setting', 'bigText', false);
      if (t.viewport === 'mobile') await p.setViewportSize({ width: 390, height: 844 });
    },
  },
  {
    name: 'W2-S4-09 tb-w2s4-trail-live-cluster & sight_trail_gate_labels: 3 solves, 4 Row solves, incomplete Ring 1, 17★, 18★, out-of-order Science rollover, legacy 0★, all 24 solved',
    async run(t) {
      const p = t.page;
      await t.seed(22);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');

      const allIds = await p.evaluate(() => LEVELS.map(l => l.id));
      const ring1 = allIds.slice(0, 12);

      const loadState = async (done, stars, theme = 'light') => {
        await p.evaluate(([d, st, th]) => {
          localStorage.clear();
          const sv = defaultSave();
          sv.settings.tipsSeen = true;
          sv.settings.motion = 'reduced';
          sv.settings.theme = th;
          sv.trail.done = d;
          sv.trail.stars = st;
          localStorage.setItem(STORE_KEY, JSON.stringify(sv));
        }, [done, stars, theme]);
        await t.reload();
        await p.click('#sc-title [data-go="trail"]');
        await p.waitForSelector('#sc-trail.on');
        await t.waitFrames(1);
      };

      // 1. Incomplete Ring 1 with < 18 stars (2 solves, 6 stars): ALL Ring 2 locks #13..#24 state BOTH stars & Finish Ring 1
      await loadState(ring1.slice(0, 2), { [ring1[0]]: 3, [ring1[1]]: 3 }, 'light');
      const inc2 = await p.evaluate(() => {
        const btns = [...document.querySelectorAll('#levels button')];
        return {
          r2Texts: btns.slice(12).map(b => b.querySelector('.st').textContent),
          r2AllDisabled: btns.slice(12).every(b => b.disabled),
          solvedTicks: btns.slice(0, 2).map(b => b.querySelector('.st').textContent),
          stripLockedAria: document.querySelectorAll('#row-strip button')[3].getAttribute('aria-label'),
        };
      });
      t.equal(inc2.r2AllDisabled, true, 'incomplete Ring 1 <18★: all 12 Science stops disabled');
      t.expect(inc2.r2Texts.every(txt => /Needs 18 stars \(6\)/.test(txt) && /Finish Ring 1/.test(txt)),
        'incomplete Ring 1 <18★: ALL #13..#24 locks state BOTH unmet stars and Finish Ring 1: ' + JSON.stringify(inc2.r2Texts.slice(0, 3)));
      t.expect(inc2.solvedTicks.every(txt => txt.includes('\u2713')),
        'solved level cards carry grayscale checkmark: ' + JSON.stringify(inc2.solvedTicks));
      t.expect(/locked/i.test(inc2.stripLockedAria) && /Maurice/i.test(inc2.stripLockedAria),
        'locked Row strip button exposes lock hint in aria-label: ' + inc2.stripLockedAria);

      // 2. 3 solves (#1..#3) -> 6 open Bathhouse Row choices (#4..#9), explicit cluster jump focuses #4
      await loadState(ring1.slice(0, 3), Object.fromEntries(ring1.slice(0, 3).map(id => [id, 3])));
      const s3Fold = await trailFoldAudit(p);
      t.equal(s3Fold.scrollTop, 0, '3 solves: scrollTop 0');
      t.expect(/6 open Bathhouse Row/i.test(s3Fold.ctaText) && /Buckstaff/i.test(s3Fold.ctaText),
        '3 solves: jump CTA names 6 open Row stops & first open #4 Buckstaff: ' + s3Fold.ctaText);
      const s3Enabled = await p.$$eval('#levels button', bs => bs.map((b, i) => !b.disabled ? i : -1).filter(i => i >= 3 && i < 12));
      t.equal(s3Enabled, [3, 4, 5, 6, 7, 8], '3 solves: exact 6 Row stops open (#4..#9)');
      await p.click('#b-trail-lead');
      t.equal(await p.evaluate(() => document.activeElement?.dataset.level), allIds[3], '3 solves: clicking cluster jump focuses #4 Buckstaff');

      // 3. 4 Row solves (#1..#3 + 4 of #4..#9 = 7 solves, 21 stars >= 18) -> 2 Row + 3 Park open; ALL Ring 2 locks state Finish Ring 1 (NOT stars)
      const done7 = [...ring1.slice(0, 3), ring1[3], ring1[5], ring1[7], ring1[8]];
      await loadState(done7, Object.fromEntries(done7.map(id => [id, 3])));
      const s7Fold = await trailFoldAudit(p);
      t.expect(/2 Row, 3 Park/i.test(s7Fold.ctaText), '4 Row solves: jump CTA names remaining Row & 3 Park stops: ' + s7Fold.ctaText);
      const s7Locks = await p.$$eval('#levels button', bs => bs.slice(12).map(b => ({ dis: b.disabled, st: b.querySelector('.st').textContent })));
      t.expect(s7Locks.every(x => x.dis && /Finish Ring 1/.test(x.st) && !/Needs 18 stars/.test(x.st)),
        '7 solves 21★: ALL #13..#24 locks state Finish Ring 1 without false star demand: ' + JSON.stringify(s7Locks.slice(0, 2)));

      // 4. 12 solves / 17 stars -> star-replay lead & ALL #13..#24 state Needs 18 stars (17)
      const stars17 = Object.fromEntries(ring1.map((id, i) => [id, i < 5 ? 3 : i === 5 ? 2 : 0]));
      await loadState(ring1, stars17);
      const s17Fold = await trailFoldAudit(p);
      t.equal(s17Fold.scrollTop, 0, '12/17★: scrollTop 0');
      t.expect(/Earn 1 more star/i.test(s17Fold.ctaText), '12/17★: CTA guides to earn 1 more star: ' + s17Fold.ctaText);
      const s17Locks = await p.$$eval('#levels button', bs => bs.slice(12).map(b => ({ dis: b.disabled, st: b.querySelector('.st').textContent })));
      t.expect(s17Locks.every(x => x.dis && /Needs 18 stars \(17\)/.test(x.st)),
        '12/17★: ALL #13..#24 locks state Needs 18 stars (17)');
      await p.click('#b-trail-lead');
      t.equal(await p.evaluate(() => document.activeElement?.dataset.level), ring1[5], '12/17★: jump focuses first <3★ replay stop (#6 Superior)');
      await t.shot('w2-b02-trail-17stars-light');

      // 5. Legacy completed Ring 1 with 0 recorded stars -> all 12 replayable for stars, lead guides star replay
      await loadState(ring1, {});
      const sOldFold = await trailFoldAudit(p);
      t.expect(/Earn 18 more stars/i.test(sOldFold.ctaText), 'legacy 0★ Ring 1: CTA guides star replay: ' + sOldFold.ctaText);
      const oldCards = await p.$$eval('#levels button', bs => bs.slice(0, 12).map(b => ({ dis: b.disabled, st: b.querySelector('.st').textContent })));
      t.expect(oldCards.every(x => !x.dis && /Solved · replay for stars/.test(x.st)), 'legacy 0★ Ring 1: all 12 remain replayable for stars');

      // 6. 12 solves / 18 stars -> 3 open Science stops (#13..#15) + cluster jump, #16..#24 state 3-open-window condition (Dark capture too)
      const stars18 = Object.fromEntries(ring1.map((id, i) => [id, i < 6 ? 3 : 0]));
      await loadState(ring1, stars18, 'dark');
      const s18Fold = await trailFoldAudit(p);
      t.equal(s18Fold.scrollTop, 0, '12/18★: scrollTop 0 (no forced scroll)');
      t.expect(/3 open Spring Science/i.test(s18Fold.ctaText) && /#13/i.test(s18Fold.ctaText),
        '12/18★: jump CTA names 3 open Science stops & #13: ' + s18Fold.ctaText);
      await t.shot('w2-b02-trail-ring2-18stars-dark');
      const r2State18 = await p.$$eval('#levels button', bs => bs.slice(12).map(b => ({ dis: b.disabled, st: b.querySelector('.st').textContent })));
      t.equal(r2State18.slice(0, 4).map(x => x.dis), [false, false, false, true], '12/18★: #13..#15 open, #16 locked');
      t.expect(r2State18.slice(3).every(x => x.dis && /3 open at a time/i.test(x.st)),
        '12/18★: #16..#24 state rolling 3-open-window condition: ' + r2State18[3].st);

      // Click jump -> scrolls & focuses #13
      await p.click('#b-trail-lead');
      const jump18 = await p.evaluate(() => ({
        focused: document.activeElement?.dataset.level,
        scrollTop: document.querySelector('#sc-trail .panel-body').scrollTop,
      }));
      t.equal(jump18.focused, allIds[12], '12/18★: player-activated jump focuses #13');
      t.expect(jump18.scrollTop > 0, '12/18★: player-activated jump scrolled to reveal Ring 2');

      // 7. Solve #14 out of order -> window rolls over to #13, #15, #16!
      await loadState([...ring1, allIds[13]], { ...stars18, [allIds[13]]: 3 }, 'light');
      const rollDis = await p.$$eval('#levels button', bs => bs.slice(12, 18).map(b => b.disabled));
      t.equal(rollDis, [false, false, false, false, true, true],
        'out-of-order solve of #14 rolls open Science window to #13, #15, #16 (#14 solved stays replayable, #17 locked)');
      const rollFold = await trailFoldAudit(p);
      t.expect(/3 open Spring Science/i.test(rollFold.ctaText), 'rollover: 3 open unsolved Science stops still reported: ' + rollFold.ctaText);

      // 8. All 24 solved -> leads toward Fact cards collection & Back returns to Trail
      await loadState(allIds, Object.fromEntries(allIds.map(id => [id, 3])), 'light');
      const allFold = await trailFoldAudit(p);
      t.expect(/Fact cards/i.test(allFold.ctaText), 'all 24 solved: CTA leads to Fact cards collection: ' + allFold.ctaText);
      await p.click('#b-trail-lead');
      await p.waitForSelector('#sc-cards.on');
      await p.click('#sc-cards [data-back]');
      await p.waitForSelector('#sc-trail.on');
      t.equal((await t.state()).scene, 'trail', 'all 24 solved: Back from Fact cards returns to Trail');
    },
  },
  {
    name: 'W2-S4-09 tb_w2_trail_guarded_jump & sight_trail_landmark: guarded Resume (Hale & Science), stale-revision cancel restores focus on keyboard & touch, replace decline preserves saved board',
    async run(t) {
      const p = t.page;
      await t.seed(23);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      if (t.viewport === 'mobile') {
        await p.setViewportSize({ width: 320, height: 568 });
        await t.game('act', 'setting', 'bigText', true);
      }

      const allIds = await p.evaluate(() => LEVELS.map(l => l.id));

      // 1. Save Hale in progress -> open Trail via Title -> guarded Resume visible above strip at scrollTop 0
      await p.evaluate(() => {
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        sv.trail.done = ['display-spring'];
        sv.trail.stars = { 'display-spring': 3 };
        localStorage.setItem(STORE_KEY, JSON.stringify(sv));
      });
      await t.reload();
      if (t.viewport === 'mobile') {
        await p.setViewportSize({ width: 320, height: 568 });
        await t.game('act', 'setting', 'bigText', true);
      }
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      await p.click('#b-trail-lead'); // sole open unsolved stop: #2 Hale Bathhouse
      await p.waitForFunction(() => S.scene === 'game' && S.level === 'hale-bathhouse');
      t.equal((await t.game('act', 'place', 0, 0, 0)).ok, true, 'Hale first placement succeeds');
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on');
      await p.click('#b-quit'); // saves Hale & returns to Title
      await p.waitForSelector('#sc-title.on');
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      const haleFold = await trailFoldAudit(p);
      t.equal(haleFold.scrollTop, 0, 'Hale saved: scrollTop 0');
      t.equal(haleFold.resVisible, true, 'Hale saved: #b-trail-resume visible');
      t.equal(haleFold.leadVisible, false, 'Hale saved: #b-trail-lead hidden (strictly one top CTA)');
      t.equal(haleFold.ctaText, 'Resume Hale Bathhouse', 'Hale saved: exact named Resume CTA');
      t.expect(haleFold.inInitialFold && haleFold.aboveStrip, 'Hale saved: Resume CTA in initial fold above street');
      await t.shot('w2-b02-trail-resume-hale');

      // 2. Simulate stale revision (rival tab mutated RUN_KEY.trail.rev) before activating #b-trail-resume by touch/keyboard -> cancel restores focus to #b-trail-resume & preserves saved board!
      const savedBefore = await p.evaluate(() => {
        const store = JSON.parse(localStorage.getItem(RUN_KEY));
        store.trail.rev = (store.trail.rev || 1) + 99;
        localStorage.setItem(RUN_KEY, JSON.stringify(store));
        return store.trail;
      });
      if (t.viewport === 'mobile') {
        await p.tap('#b-trail-resume');
      } else {
        await p.focus('#b-trail-resume');
        await p.keyboard.press('Enter');
      }
      await p.waitForSelector('#sc-confirm.on');
      t.expect(/changed in another tab/i.test(await p.textContent('#cf-body')), 'stale Resume triggers guarded revision confirmation');
      await p.click('#cf-no'); // Stay here (cancel)
      const afterStaleCancel = await p.evaluate(() => ({
        scene: S.scene,
        focusId: document.activeElement?.id,
        stored: readRunStore()?.trail,
      }));
      t.equal(afterStaleCancel.scene, 'trail', 'stale cancel stays on Trail');
      t.equal(afterStaleCancel.focusId, 'b-trail-resume', 'stale cancel restores focus to invoking #b-trail-resume (even on touch)');
      t.equal(afterStaleCancel.stored, savedBefore, 'stale cancel preserves saved Hale board untouched');

      // 3. erg-trail-first-choice: open a different stop (#1 Display Spring), make a move, attempt to leave/replace Hale and decline -> Hale preserved & focus restored!
      await p.click('#levels button[data-level="display-spring"]');
      await p.waitForFunction(() => S.scene === 'game' && S.level === 'display-spring');
      const mv = await t.game('act', 'place', 2, 0, 0);
      t.equal(mv.ok, true, 'legal non-terminal move on Display Spring');
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on');
      if (t.viewport === 'mobile') await p.tap('#b-pause-trail');
      else await p.click('#b-pause-trail');
      await p.waitForSelector('#sc-confirm.on');
      t.expect(/Hale Bathhouse/.test(await p.textContent('#cf-body')), 'replacement guard names saved Hale Bathhouse');
      await p.click('#cf-no');
      const afterDecline = await p.evaluate(() => ({
        scene: S.scene,
        focusId: document.activeElement?.id,
        stored: readRunStore()?.trail,
      }));
      t.equal(afterDecline.scene, 'pause', 'decline keeps player on Pause');
      t.equal(afterDecline.focusId, 'b-pause-trail', 'decline restores focus to invoking #b-pause-trail');
      t.equal(afterDecline.stored, savedBefore, 'decline preserves original saved Hale attempt untouched');

      // 4. Separately save a Ring 2 Science stop (#13) in progress -> named guarded Resume appears above strip!
      const sciId = allIds[12];
      await p.evaluate(() => {
        localStorage.removeItem(RUN_KEY);
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        sv.trail.done = LEVELS.slice(0, 12).map(l => l.id);
        sv.trail.stars = Object.fromEntries(sv.trail.done.map(k => [k, 2])); // 24 stars >= 18
        localStorage.setItem(STORE_KEY, JSON.stringify(sv));
      });
      await t.reload();
      if (t.viewport === 'mobile') {
        await p.setViewportSize({ width: 320, height: 568 });
        await t.game('act', 'setting', 'bigText', true);
      }
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      await p.click('#b-trail-lead'); // jumps & focuses #13 Valley of Vapors
      await p.click(`#levels button[data-level="${sciId}"]`);
      await p.waitForFunction(id => S.scene === 'game' && S.level === id, sciId);
      const sciMove = await p.evaluate(() => {
        const piece = S.tray[0];
        for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
          if (piece && canPlace(S.board, piece.id, r, c)) return { r, c };
        }
        return null;
      });
      t.expect(!!sciMove, 'Science stop #13 has a legal opening move');
      t.equal((await t.game('act', 'place', 0, sciMove.r, sciMove.c)).ok, true, 'Science stop #13 placement succeeds');
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on');
      await p.click('#b-quit');
      await p.waitForSelector('#sc-title.on');
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      const sciFold = await trailFoldAudit(p);
      const sciName = await p.evaluate(id => LEVELS.find(l => l.id === id).name, sciId);
      t.equal(sciFold.scrollTop, 0, 'Science saved: scrollTop 0');
      t.equal(sciFold.resVisible, true, 'Science saved: #b-trail-resume visible');
      t.equal(sciFold.leadVisible, false, 'Science saved: #b-trail-lead hidden');
      t.equal(sciFold.ctaText, 'Resume ' + sciName, 'Science saved: exact named Resume CTA');
      t.expect(sciFold.inInitialFold && sciFold.aboveStrip, 'Science saved: Resume CTA in initial fold above street');

      // Activate Resume by Tab+Enter -> resumes exact Science stop
      await p.keyboard.press('Tab');
      t.equal(await p.evaluate(() => document.activeElement?.id), 'b-trail-resume', 'Science saved: Tab 1 from Close reaches #b-trail-resume');
      await p.keyboard.press('Enter');
      const resumed = await t.state();
      t.equal([resumed.scene, resumed.mode, resumed.level, resumed.placed >= 1], ['game', 'trail', sciId, true],
        'Science saved: Resume enters saved Science stop with placement intact');

      await t.game('act', 'setting', 'bigText', false);
      if (t.viewport === 'mobile') await p.setViewportSize({ width: 390, height: 844 });
    },
  },
  {
    name: 'W2-S4-09 CD-WF1-07 #sc-help & #trail-intro copy hygiene: zero raw unlock-window formulas or rolling-window jargon in Help and Trail intro',
    async run(t) {
      const p = t.page;
      const forbidden = /#\d+\s*[–-]\s*#\d+|any\s+\d+\s+Row\s+solves|rolling(?:\s+\d+-puzzle)?\s+window|3 at a time|\(18 stars & Ring 1|Ring 1:\s*\d+\/12|Ring 2 open/i;

      await t.seed(24);
      await p.evaluate(() => {
        localStorage.clear();
        SAVE = defaultSave();
        SAVE.settings.tipsSeen = true;
        SAVE.settings.motion = 'reduced';
        persist();
        showScene('title');
      });
      await p.waitForSelector('#sc-title.on');

      // 1. Open How to play (#sc-help) and inspect both full text and the Spring Trail mode item.
      await p.click('#sc-title [data-go="help"]');
      await p.waitForSelector('#sc-help.on');
      await t.waitFrames(1);

      const help = await p.evaluate(() => {
        const body = document.querySelector('#sc-help .panel-body');
        const initialScrollTop = body.scrollTop;
        const trailLi = [...document.querySelectorAll('#sc-help li')].find(li => /^Spring Trail\b/i.test(li.textContent.trim()));
        if (trailLi) trailLi.scrollIntoView({ block: 'center', behavior: 'auto' });
        return {
          initialScrollTop,
          fullText: $('sc-help').textContent.replace(/\s+/g, ' ').trim(),
          trailText: trailLi ? trailLi.textContent.replace(/\s+/g, ' ').trim() : '',
          sw: document.documentElement.scrollWidth,
          vw: innerWidth,
        };
      });
      await t.shot('w2-b17-help-trail');
      t.log('help-trail', JSON.stringify({ initialScrollTop: help.initialScrollTop, trailText: help.trailText, sw: help.sw, vw: help.vw }));

      t.equal(help.initialScrollTop, 0, '#sc-help opens at scrollTop 0 (CD-WF5-01)');
      t.expect(help.sw <= help.vw, `#sc-help has no horizontal overflow (${help.sw} <= ${help.vw})`);
      t.expect(help.trailText.length > 0, '#sc-help includes the Spring Trail list item');
      t.expect(/12 Bathhouse Row landmarks plus 12 Spring Science mastery boards/.test(help.trailText),
        'Help Spring Trail item preserves calm 12+12 identity: ' + help.trailText);
      t.expect(/Up Next/.test(help.trailText) && /zero arcade Score or Heat/.test(help.trailText) && /unlimited Undo graded by stars/.test(help.trailText),
        'Help Spring Trail item preserves pure deduction, Up Next, zero arcade Score/Heat, and Undo star grading: ' + help.trailText);
      t.expect(/Row Walker/.test(help.trailText) && /Trail Master/.test(help.trailText),
        'Help Spring Trail item preserves Row Walker and Trail Master titles: ' + help.trailText);
      t.expect(!forbidden.test(help.trailText),
        'CD-WF1-07: #sc-help Spring Trail item has zero raw unlock-window formulas or rolling-window jargon ("' + help.trailText + '")');
      t.expect(!forbidden.test(help.fullText),
        'CD-WF1-07: entire #sc-help dialog has zero raw Trail unlock-window formulas or rolling-window jargon');

      await p.keyboard.press('Escape');
      await p.waitForSelector('#sc-title.on');

      // 2. Also confirm #trail-intro stays free of raw unlock-window formulas and rolling-window jargon.
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      const introText = await p.evaluate(() => $('trail-intro').textContent.replace(/\s+/g, ' ').trim());
      t.expect(!forbidden.test(introText),
        'CD-WF1-07: #trail-intro has zero raw unlock-window formulas or rolling-window jargon ("' + introText + '")');
    },
  },
];
