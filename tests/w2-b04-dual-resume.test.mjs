// W1-P-N03 (+ W2-S4-03, W5-S1-03, W5-S2-06, W5-S5-09, W6-S2-05):
// When both Classic and Springs have saved runs, Title preserves one prominent
// newest Continue CTA and exposes a direct 1-activation Resume CTA for the older
// saved mode with its exact score and actual difficulty, plus separate guarded
// New actions per mode with revision recheck, Keep focus, and cancel focus return.

const KEY = 'hs-thermal-blocks-v1';
const RUN = 'hs-thermal-blocks-v1-run';

async function seedDualSaves(p, { classicDiff, classicScore, classicAt, springsDiff, springsScore, springsAt, prefDiff }) {
  return p.evaluate(([k, rk, cfg]) => {
    localStorage.clear();
    const sv = defaultSave();
    sv.settings.tipsSeen = true;
    sv.settings.motion = 'reduced';
    sv.settings.difficulty = cfg.prefDiff;

    const cBoard = Array(81).fill(0);
    cBoard[0] = 1; cBoard[1] = 2; cBoard[10] = 3;
    const classicRun = {
      v: RESUME_VERSION, mode: 'classic', diff: cfg.classicDiff,
      board: cBoard, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], queue: [],
      score: cfg.classicScore, heat: 4, bestHeat: 5, groups: 3, placed: 12,
      round: 5, undoLeft: cfg.classicDiff === 'master' ? 1 : 2, undosUsed: 1, undoSpent: true, hintsUsed: 0, hintRound: -1,
      refilledRound: 5, clearRun: 1, boilHold: 0, tufaSwept: false,
      springs: 0, level: null, daily: null, dry: 0, cooled: 0, bestG: 1,
      ptsPlace: 30, ptsClear: cfg.classicScore - 30, ptsBonus: 0,
      rng: 135792468, era: 1, over: false, won: false,
      priorBest: 0, updatedAt: cfg.classicAt, undoStack: [],
    };
    sv.resume = classicRun;
    sv.resumeGeneration = 'gen-classic-1';
    sv.resumeRevision = 'rev-classic-1';

    const sBoard = Array(81).fill(0);
    sBoard[40] = 8; sBoard[41] = 5; sBoard[42] = 6;
    const springsRun = {
      v: RESUME_VERSION, mode: 'springs', diff: cfg.springsDiff,
      board: sBoard, tray: [{ id: 'i3v' }, { id: 'o1' }, { id: 'i2v' }], queue: [],
      score: cfg.springsScore, heat: 3, bestHeat: 4, groups: 2, placed: 9,
      round: 4, undoLeft: cfg.springsDiff === 'master' ? 1 : 3, undosUsed: 0, undoSpent: false, hintsUsed: 1, hintRound: 4,
      refilledRound: 4, clearRun: 0, boilHold: 0, tufaSwept: false,
      springs: 7, level: null, daily: null, dry: 0, cooled: 0, bestG: 1,
      ptsPlace: 24, ptsClear: cfg.springsScore - 24, ptsBonus: 0,
      rng: 246813579, era: 0, over: false, won: false,
      priorBest: 0, updatedAt: cfg.springsAt, undoStack: [],
    };
    const runs = {
      rv: RESUME_VERSION,
      springs: { key: 'springs', rev: 'rev-springs-1', updatedAt: cfg.springsAt, state: springsRun },
      daily: null, trail: null,
    };
    localStorage.setItem(k, JSON.stringify(sv));
    localStorage.setItem(rk, JSON.stringify(runs));
    return { classicRun, springsRun };
  }, [KEY, RUN, { classicDiff, classicScore, classicAt, springsDiff, springsScore, springsAt, prefDiff }]);
}

export const tests = [
  {
    name: 'W1-P-N03 tbp-two-saves, tb-w2s4-both-saves-return, w5s1_two_saves & resume-other: both recency orders + tied timestamp resume older & newer directly in 1 activation with exact state/difficulty, guarded separate New restores focus on cancel',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });

      const activate = async sel => {
        if (mobile) await p.tap(sel);
        else { await p.focus(sel); await p.keyboard.press('Enter'); }
      };

      // ---- ORDER A: Master Classic (480, t=2000) newer than Relaxed Springs (190, t=1000); preference = Standard ----
      const seededA = await seedDualSaves(p, {
        classicDiff: 'master', classicScore: 480, classicAt: 2000,
        springsDiff: 'relaxed', springsScore: 190, springsAt: 1000,
        prefDiff: 'standard',
      });
      await t.reload();
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });
      await p.waitForSelector('#sc-title.on');

      const auditA = await p.evaluate(() => {
        const cont = $('b-continue'), other = $('b-continue-other');
        const newCls = $('b-classic'), newSp = $('b-new-springs');
        const row1 = $('cta-row'), row2 = $('saved-other-row');
        const rect = el => { const r = el.getBoundingClientRect(); return { w: r.width, h: r.height, top: r.top, left: r.left }; };
        const color = s => s.match(/\d+/g).map(Number);
        const lum = s => color(s).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4).reduce((a, n, i) => a + n * [0.2126, 0.7152, 0.0722][i], 0.05);
        const ratio = (a, b) => Math.max(lum(a) / lum(b), lum(b) / lum(a));
        const otherContrast = other ? ratio(getComputedStyle(other).color, getComputedStyle(other).backgroundColor) : 0;
        const newSpContrast = newSp ? ratio(getComputedStyle(newSp).color, getComputedStyle(newSp).backgroundColor) : 0;
        return {
          row2Hidden: !row2 || row2.hidden,
          contText: cont.textContent.trim(),
          otherText: other ? other.textContent.trim() : '',
          contPrimary: cont.classList.contains('primary'),
          otherPrimary: other ? other.classList.contains('primary') : false,
          row1Ids: [...row1.querySelectorAll('button')].map(b => b.id),
          row2Ids: row2 ? [...row2.querySelectorAll('button')].map(b => b.id) : [],
          newClsAria: newCls.getAttribute('aria-label') || '',
          newSpAria: newSp ? (newSp.getAttribute('aria-label') || '') : '',
          rects: {
            cont: rect(cont),
            other: other ? rect(other) : null,
            newCls: rect(newCls),
            newSp: newSp ? rect(newSp) : null,
          },
          otherContrast,
          newSpContrast,
          sw: document.documentElement.scrollWidth,
          vw: innerWidth,
        };
      });

      t.equal(auditA.row2Hidden, false, 'Order A: second saved-mode row is visible');
      t.expect(/Continue Classic.*Master.*480/.test(auditA.contText), 'Order A: Continue names newest Master Classic · 480: ' + auditA.contText);
      t.expect(/Resume Springs.*Relaxed.*190/.test(auditA.otherText), 'Order A: Resume names older Relaxed Springs · 190: ' + auditA.otherText);
      t.equal([auditA.contPrimary, auditA.otherPrimary], [true, false], 'only Continue carries .primary');
      t.equal(auditA.row1Ids, ['b-continue', 'b-classic'], 'Order A: row 1 pairs Continue Classic with Classic New');
      t.equal(auditA.row2Ids, ['b-continue-other', 'b-new-springs'], 'Order A: row 2 pairs Resume Springs with Springs New');
      t.expect(auditA.rects.other && auditA.rects.other.h >= 44 && auditA.rects.newSp && auditA.rects.newSp.h >= 44,
        'Order A: Resume & New touch targets >= 44px');
      t.expect(auditA.otherContrast >= 4.5 && auditA.newSpContrast >= 4.5,
        `Order A: contrast >= 4.5 (${auditA.otherContrast.toFixed(2)}, ${auditA.newSpContrast.toFixed(2)})`);
      t.expect(auditA.sw <= auditA.vw, 'Order A: zero horizontal overflow');
      await t.shot('w2-b04-dual-title-classic-newest');

      // 1-activation Resume of older Relaxed Springs -> exact board, tray, undo, rng, diff, while Classic slot stays untouched.
      const classicRawBefore = await p.evaluate(k => JSON.stringify(JSON.parse(localStorage.getItem(k)).resume), KEY);
      await activate('#b-continue-other');
      await p.waitForFunction(() => S.scene === 'game');
      const spLive = await t.state();
      t.equal([spLive.mode, spLive.diff, spLive.score, spLive.placed, spLive.undoLeft, spLive.rng, spLive.springs, spLive.hintsUsed],
        ['springs', 'relaxed', 190, 9, 3, seededA.springsRun.rng, 7, 1],
        'Order A: 1-activation Resume restores exact Relaxed Springs state');
      t.equal(spLive.tray.map(x => x && x.id), ['i3v', 'o1', 'i2v'], 'Order A: Springs tray preserved');
      t.equal(spLive.board[40], 8, 'Order A: Springs board preserved');
      t.equal(await p.evaluate(k => JSON.stringify(JSON.parse(localStorage.getItem(k)).resume), KEY), classicRawBefore,
        'Order A: Classic save untouched after resuming Springs');

      // Return to Title via Pause -> Save & Menu (no new move), then test canceling New for BOTH modes.
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on');
      await p.click('#b-quit');
      await p.waitForSelector('#sc-title.on');

      const bothBeforeCancel = await p.evaluate(([k, rk]) => ({ c: localStorage.getItem(k), r: localStorage.getItem(rk) }), [KEY, RUN]);
      // Cancel Springs New via Escape (desktop) / Keep button (mobile) -> focus returns to #b-new-springs!
      await activate('#b-new-springs');
      await p.waitForSelector('#sc-confirm.on');
      t.equal(await p.evaluate(() => document.activeElement?.id), 'cf-no', 'New Springs confirm focuses Keep');
      t.expect((await p.textContent('#cf-body')).includes('Springs') && (await p.textContent('#cf-body')).includes('190'),
        'New Springs confirm names Springs run at 190');
      if (mobile) await p.tap('#cf-no'); else await p.keyboard.press('Escape');
      await p.waitForFunction(() => !$('sc-confirm').classList.contains('on'));
      t.equal(await p.evaluate(() => document.activeElement?.id), 'b-new-springs', 'canceling Springs New restores focus to #b-new-springs');

      // Cancel Classic New -> focus returns to #b-classic!
      await activate('#b-classic');
      await p.waitForSelector('#sc-confirm.on');
      t.equal(await p.evaluate(() => document.activeElement?.id), 'cf-no', 'New Classic confirm focuses Keep');
      if (mobile) await p.tap('#cf-no'); else await p.keyboard.press('Escape');
      await p.waitForFunction(() => !$('sc-confirm').classList.contains('on'));
      t.equal(await p.evaluate(() => document.activeElement?.id), 'b-classic', 'canceling Classic New restores focus to #b-classic');
      const bothAfterCancel = await p.evaluate(([k, rk]) => ({ c: localStorage.getItem(k), r: localStorage.getItem(rk) }), [KEY, RUN]);
      t.equal(bothAfterCancel, bothBeforeCancel, 'canceling New leaves both saved slots byte-for-byte untouched');

      // Returning from Springs saved Springs with a newer timestamp, so Continue is now Springs and Resume is Master Classic!
      const afterReturn = await p.evaluate(() => ({
        cont: $('b-continue').textContent.trim(),
        other: $('b-continue-other').textContent.trim(),
      }));
      t.expect(/Continue Springs.*Relaxed.*190/.test(afterReturn.cont) && /Resume Classic.*Master.*480/.test(afterReturn.other),
        'Order A after Springs visit: Continue tracks newly visited Springs while Resume tracks Master Classic: ' + JSON.stringify(afterReturn));

      // 1-activation Resume of Master Classic -> exact Classic state restored.
      await activate('#b-continue-other');
      await p.waitForFunction(() => S.scene === 'game');
      const clsLive = await t.state();
      t.equal([clsLive.mode, clsLive.diff, clsLive.score, clsLive.placed, clsLive.undoLeft, clsLive.rng],
        ['classic', 'master', 480, 12, 1, seededA.classicRun.rng],
        'Order A: Resume restores exact Master Classic state (W6-S3-07 Master 1-undo cap)');

      // ---- ORDER B: Relaxed Springs (310, t=5000) newer than Standard Classic (260, t=3000); preference = Master ----
      const seededB = await seedDualSaves(p, {
        classicDiff: 'standard', classicScore: 260, classicAt: 3000,
        springsDiff: 'relaxed', springsScore: 310, springsAt: 5000,
        prefDiff: 'master',
      });
      await t.reload();
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });
      await p.waitForSelector('#sc-title.on');

      const auditB = await p.evaluate(() => ({
        contText: $('b-continue').textContent.trim(),
        otherText: $('b-continue-other').textContent.trim(),
        row1Ids: [...$('cta-row').querySelectorAll('button')].map(b => b.id),
        row2Ids: [...$('saved-other-row').querySelectorAll('button')].map(b => b.id),
      }));
      t.expect(/Continue Springs.*Relaxed.*310/.test(auditB.contText), 'Order B: Continue names newest Relaxed Springs · 310: ' + auditB.contText);
      t.expect(/Resume Classic.*Standard.*260/.test(auditB.otherText), 'Order B: Resume reveals actual Standard difficulty when preference is Master: ' + auditB.otherText);
      t.equal(auditB.row1Ids, ['b-continue', 'b-new-springs'], 'Order B: row 1 pairs Continue Springs with Springs New');
      t.equal(auditB.row2Ids, ['b-continue-other', 'b-classic'], 'Order B: row 2 pairs Resume Classic with Classic New');
      await t.shot('w2-b04-dual-title-springs-newest');

      // 1-activation Resume of older Standard Classic while preference is Master!
      const springsRawBefore = await p.evaluate(rk => localStorage.getItem(rk), RUN);
      await activate('#b-continue-other');
      await p.waitForFunction(() => S.scene === 'game');
      const clsLiveB = await t.state();
      t.equal([clsLiveB.mode, clsLiveB.diff, clsLiveB.score, clsLiveB.undoLeft, clsLiveB.rng], ['classic', 'standard', 260, 2, seededB.classicRun.rng],
        'Order B: 1-activation Resume restores older Standard Classic with actual Standard difficulty and undoLeft=2');
      t.equal(await p.evaluate(rk => localStorage.getItem(rk), RUN), springsRawBefore, 'Order B: Springs save untouched');

      // Explicit confirmed replacement of Classic replaces ONLY Classic and keeps Springs intact.
      await p.click('#b-pause'); await p.waitForSelector('#sc-pause.on');
      await p.click('#b-quit'); await p.waitForSelector('#sc-title.on');
      await activate('#b-classic');
      await p.waitForSelector('#sc-confirm.on');
      await p.click('#cf-yes');
      await p.waitForFunction(() => S.scene === 'game');
      const freshCls = await t.state();
      t.equal([freshCls.mode, freshCls.diff, freshCls.score], ['classic', 'master', 0], 'confirmed New Classic starts fresh at Master');
      t.equal(await p.evaluate(rk => localStorage.getItem(rk), RUN), springsRawBefore, 'replacing Classic leaves Springs untouched');

      // ---- ORDER C: Tied timestamp (both t=4000) ----
      await seedDualSaves(p, {
        classicDiff: 'relaxed', classicScore: 150, classicAt: 4000,
        springsDiff: 'master', springsScore: 220, springsAt: 4000,
        prefDiff: 'standard',
      });
      await t.reload();
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });
      await p.waitForSelector('#sc-title.on');
      const auditC = await p.evaluate(() => ({
        cont: $('b-continue').textContent.trim(),
        other: $('b-continue-other').textContent.trim(),
      }));
      t.expect(/Continue Classic.*Relaxed.*150/.test(auditC.cont) && /Resume Springs.*Master.*220/.test(auditC.other),
        'Order C (tied): deterministic Continue Classic + Resume Springs: ' + JSON.stringify(auditC));

      if (mobile) await p.setViewportSize(origVp);
    },
  },
  {
    name: 'W1-P-N03 tb_ui_double_save, resume-other & tb-w6s2-05-both: 0-placement Hint save, rival-tab stale Resume & New revision protection, and future-version lock preservation',
    async run(t) {
      const p = t.page;
      // 1. 0-placement Hint in Master Springs alongside Relaxed Classic (with preference changed to Standard).
      await p.evaluate(k => {
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        sv.settings.difficulty = 'relaxed';
        localStorage.setItem(k, JSON.stringify(sv));
      }, KEY);
      await t.reload();
      await t.game('newGame', { mode: 'classic', seed: 101 });
      t.equal((await t.game('act', 'place', 0, 0, 0)).ok, true, 'place 1 tile in Relaxed Classic');
      const clsSnap = await t.state();
      await p.click('#b-pause'); await p.waitForSelector('#sc-pause.on');
      await p.click('#b-quit'); await p.waitForSelector('#sc-title.on');

      await t.game('act', 'setting', 'difficulty', 'master');
      await t.game('newGame', { mode: 'springs', seed: 202 });
      const hintRes = await t.game('act', 'hint');
      t.equal(hintRes.ok, true, '0-placement Hint succeeds in Master Springs');
      const spBeforeLeave = await t.state();
      t.equal([spBeforeLeave.placed, spBeforeLeave.hintsUsed, spBeforeLeave.diff], [0, 1, 'master'], 'Springs has 0 placements + 1 Hint at Master');
      await p.click('#b-pause'); await p.waitForSelector('#sc-pause.on');
      await p.click('#b-quit'); await p.waitForSelector('#sc-title.on');

      await t.game('act', 'setting', 'difficulty', 'standard');
      await t.reload();
      await p.waitForSelector('#sc-title.on');
      const hintTitle = await p.evaluate(() => ({
        row2Hidden: $('saved-other-row').hidden,
        cont: $('b-continue').textContent.trim(),
        other: $('b-continue-other').textContent.trim(),
      }));
      t.equal(hintTitle.row2Hidden, false, '0-placement Hint Springs + Relaxed Classic both appear on Title');
      t.expect(/Master/.test(hintTitle.cont + ' ' + hintTitle.other) && /Relaxed/.test(hintTitle.cont + ' ' + hintTitle.other),
        'Title names both Master Springs and Relaxed Classic: ' + JSON.stringify(hintTitle));

      // Resume the Master Springs 0-placement Hint run directly and confirm RNG + aid state preserved.
      const spSel = /Springs/.test(hintTitle.cont) ? '#b-continue' : '#b-continue-other';
      await p.click(spSel);
      await p.waitForFunction(() => S.scene === 'game');
      const spAfter = await t.state();
      t.equal([spAfter.mode, spAfter.diff, spAfter.placed, spAfter.hintsUsed, spAfter.hintRound, spAfter.rng],
        ['springs', 'master', 0, 1, 1, spBeforeLeave.rng],
        '0-placement Hint Master Springs resumes with exact RNG, difficulty, and spent Hint');

      // 2. Rival-tab stale revision protection on BOTH Resume and New replacement.
      await seedDualSaves(p, {
        classicDiff: 'master', classicScore: 400, classicAt: 2000,
        springsDiff: 'relaxed', springsScore: 120, springsAt: 1000,
        prefDiff: 'standard',
      });
      await t.reload();
      await p.waitForSelector('#sc-title.on');

      // Rival tab updates Springs in RUN_KEY while Title displays 120.
      await p.evaluate(rk => {
        const o = JSON.parse(localStorage.getItem(rk));
        o.springs.rev = 'rev-springs-rival-2';
        o.springs.updatedAt = 9000;
        o.springs.state.score = 777;
        localStorage.setItem(rk, JSON.stringify(o));
      }, RUN);

      // Clicking stale #b-continue-other refreshes safely instead of resuming stale 120.
      await p.click('#b-continue-other');
      await t.waitFrames(2);
      t.equal((await t.state()).scene, 'title', 'stale Resume stays on Title and refreshes safely');
      t.expect((await p.textContent('#b-continue')).includes('777'), 'Title refreshed with rival-tab Springs 777');

      // Now open New Classic confirm, then rival tab updates Classic BEFORE confirm Yes.
      await p.click('#b-classic');
      await p.waitForSelector('#sc-confirm.on');
      await p.evaluate(k => {
        const sv = JSON.parse(localStorage.getItem(k));
        sv.resumeRevision = 'rev-classic-rival-2';
        sv.resume.score = 999;
        localStorage.setItem(k, JSON.stringify(sv));
      }, KEY);
      await p.click('#cf-yes');
      await t.waitFrames(2);
      t.equal((await t.state()).scene, 'title', 'stale New replacement refuses to overwrite rival-tab Classic');
      t.equal(await p.evaluate(k => JSON.parse(localStorage.getItem(k)).resume.score, KEY), 999,
        'rival-tab Classic 999 survives stale replacement');

      // 3. Future-version save lock (v: 99) hides locked saves and never overwrites stored bytes.
      const futureRaw = await p.evaluate(k => {
        const raw = JSON.stringify({ v: 99, resume: { v: 99, mode: 'classic', score: 1234 } });
        localStorage.setItem(k, raw);
        return raw;
      }, KEY);
      await t.reload();
      await p.waitForSelector('#sc-title.on');
      t.equal(await p.$eval('#saved-other-row', e => e.hidden), true, 'future-version lock hides dual resume row');
      t.equal(await p.isVisible('#b-continue'), false, 'future-version lock hides Continue');
      await p.click('#b-classic');
      await p.waitForFunction(() => S.scene === 'game');
      t.equal(await p.evaluate(k => localStorage.getItem(k), KEY), futureRaw, 'future-version save bytes preserved verbatim');
    },
  },
];
