// WF-7 W2-B03 (W2-S4-12 / W5-S5-21):
// Daily Pure Soak visible & audible pre-aid stakes across desktop and mobile portrait (incl. 320px & bigText),
// rejected aid preserving eligibility, accepted Hint/Undo forfeiting for this run only across reload/resume,
// separate finished runs (Hint / Undo / neither), and unchanged regular draws & isolated zero-fit rescue.

const EMPTY = () => new Array(81).fill(0);
function blockedBoard() {
  const b = EMPTY();
  for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) if ((r + c) % 2 === 1) b[r * 9 + c] = 1;
  return b;
}

export const tests = [
  {
    name: 'W2-S4-12 tb-w2s4-pure-soak-stakes: player sees and hears no-aid requirement before first aid; rejected aid preserves eligibility; only unaided finish displays Pure Soak',
    async run(t) {
      const p = t.page;
      const origVp = t.viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      await t.game('act', 'setting', 'tipsSeen', true);

      // 1. Fresh Daily: visible & audible pre-aid no-aid requirement BEFORE any Hint or Undo
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      await p.waitForFunction(() => $('live').textContent.includes('Daily Soak'), null, { timeout: 3000 });
      const entryLive = await p.evaluate(() => $('live').textContent);
      t.expect(/Pure Soak.*without Hint or Undo/i.test(entryLive), 'entry announcement states Pure Soak no-aid requirement: ' + entryLive);

      // Visible canvas strip/caption discloses BOTH Pure Soak AND no-aid requirement on BOTH desktop and mobile portrait (390 & 320)!
      const checkVisibleCue = async (label) => {
        const ct = await t.game('act', 'canvasText');
        const joined = ct.texts.map(x => x.text).join(' | ');
        t.expect(/Pure(?:\s+Soak)?.*(?:no Hint\/Undo|no aid)/i.test(joined), `${label}: visible canvas discloses Pure Soak no-aid requirement -> ${joined}`);
        for (const x of ct.texts) t.expect(x.size >= 12, `${label}: canvas text >= 12px (${x.text}=${x.size})`);
      };
      await t.game('act', 'hideToast');
      await checkVisibleCue(t.viewport + ' default');
      await t.shot('w2-b03-pure-before-aid');

      if (t.viewport === 'mobile') {
        await p.setViewportSize({ width: 320, height: 568 });
        await t.waitFrames(2);
        await checkVisibleCue('mobile 320x568 norm');
        await t.game('act', 'setting', 'bigText', true);
        await t.waitFrames(2);
        await checkVisibleCue('mobile 320x568 big');
        await t.shot('w2-b03-pure-320-big');
        await t.game('act', 'setting', 'bigText', false);
        await p.setViewportSize(origVp);
        await t.waitFrames(2);
      }

      // Verify HUD controls & Pause & R disclose Pure Soak cost BEFORE first use without blocking prompts
      const preControls = await p.evaluate(() => ({
        hintLabel: $('b-hint').getAttribute('aria-label'),
        hintDesc: $('b-hint').getAttribute('aria-description'),
        undoLabel: $('b-undo').getAttribute('aria-label'),
        undoDesc: $('b-undo').getAttribute('aria-description'),
        pauseGoal: goalSentence(),
        summary: boardSummary(),
        pure: dailyPureEligible(),
      }));
      t.equal(preControls.pure, true, 'fresh Daily is Pure Soak eligible');
      t.expect(/Pure Soak/i.test(preControls.hintLabel) && /Pure Soak/i.test(preControls.hintDesc || ''), 'Hint discloses Pure Soak');
      t.expect(/Pure Soak/i.test(preControls.undoLabel) && /Pure Soak/i.test(preControls.undoDesc || ''), 'Undo discloses Pure Soak');
      t.expect(/Pure Soak active/i.test(preControls.pauseGoal) && /Pure Soak eligible/i.test(preControls.summary), 'Pause & R disclose Pure Soak');

      // 2. Rejected Undo (0 moves placed) preserves eligibility AND reassures via live region
      const badUndo = await t.game('act', 'undo');
      t.equal(badUndo.ok, false, 'unavailable Undo rejected');
      await p.waitForFunction(() => $('live').textContent.includes('Nothing to undo'), null, { timeout: 3000 });
      const badUndoLive = await p.evaluate(() => $('live').textContent);
      t.expect(/Pure Soak still eligible/i.test(badUndoLive), 'rejected Undo reassures Pure Soak eligibility: ' + badUndoLive);
      t.equal(await p.evaluate(() => [dailyPureEligible(), S.undosUsed, S.hintsUsed]), [true, 0, 0], 'rejected Undo leaves Pure Soak intact');

      // 3. Three separate finished Daily runs: (A) neither aid, (B) Hint only, (C) Undo only
      const bFin = blockedBoard();
      // (A) Unaided finish -> displays Pure Soak badge
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      await t.game('setState', { board: bFin.slice(), tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }], score: 3000, placed: 12, undosUsed: 0, hintsUsed: 0 });
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 4000 });
      const ovUnaided = await p.textContent('#ov-stats');
      t.expect(/Pure Soak \(no undo or hint\)/.test(ovUnaided), 'unaided finish displays Pure Soak badge: ' + ovUnaided);
      // Confirm #b-ovundo discloses Pure Soak cost before post-loss Undo too
      const ovUndoDesc = await p.evaluate(() => $('b-ovundo').getAttribute('aria-description') || '');
      t.expect(/forfeits.*Pure Soak/i.test(ovUndoDesc), 'post-loss Undo discloses Pure Soak forfeiture: ' + ovUndoDesc);

      // (B) Hint-only finish -> forfeits Pure Soak on a playable tray (zero blocking confirm dialogs on Hint!; doomed 0-undo trays stay protected per W6-S3-04)
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], score: 3000, placed: 12, undosUsed: 0, hintsUsed: 0, hintRound: -1, round: 5 });
      const hintRes = await t.game('act', 'hint');
      t.equal([hintRes.ok, await p.evaluate(() => !UI.confirm && !$('sc-confirm').classList.contains('on'))], [true, true], 'Hint works in one activation without blocking confirm');
      t.equal(await p.evaluate(() => [dailyPureEligible(), S.hintsUsed, S.undosUsed]), [false, 1, 0], 'accepted Hint forfeits Pure Soak');
      // Canvas strip drops Pure Soak immediately once forfeited
      const ctAfterHint = await t.game('act', 'canvasText');
      t.expect(!/Pure Soak/i.test(ctAfterHint.texts.map(x => x.text).join(' | ')), 'canvas drops Pure Soak once forfeited');
      await t.shot('w2-b03-pure-forfeited');
      await t.game('setState', { board: bFin.slice(), tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }], score: 3000, placed: 12, undosUsed: 0, hintsUsed: 1 });
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 4000 });
      const ovHint = await p.textContent('#ov-stats');
      t.expect(!/Pure Soak/.test(ovHint), 'Hint-assisted finish omits Pure Soak: ' + ovHint);

      // (C) Undo-only finish -> forfeits Pure Soak
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      const bUndo = bFin.slice(); bUndo[0] = 0; bUndo[2] = 0;
      await t.game('setState', { board: bUndo, tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }], score: 3000, placed: 12, undosUsed: 0, hintsUsed: 0, undoLeft: 1 });
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'undo');
      t.equal(await p.evaluate(() => [dailyPureEligible(), S.undosUsed, S.hintsUsed]), [false, 1, 0], 'accepted Undo forfeits Pure Soak');
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 4000 });
      const ovUndo = await p.textContent('#ov-stats');
      t.expect(!/Pure Soak/.test(ovUndo), 'Undo-assisted finish omits Pure Soak: ' + ovUndo);

      // Verify a fresh new Daily run starts eligible again (forfeiture was for that run only!)
      await t.game('newGame', { mode: 'daily', date: '2026-12-15' });
      t.equal(await p.evaluate(() => [dailyPureEligible(), S.undosUsed, S.hintsUsed]), [true, 0, 0], 'subsequent fresh Daily restores Pure Soak eligibility');
    },
  },
  {
    name: 'W2-S4-12 aid-eligibility: doomed-tray refused Hint keeps eligibility, accepted Hint at 0 placements persists across reload/resume with original date, Help explains rescued draw & Pure Soak, and regular/rescued Daily draws keep main stream unchanged',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);

      // 1. Doomed but individually legal tray -> refused Hint advises Undo, spends nothing, keeps Pure Soak eligible & announces cost
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      const doomedRes = await p.evaluate(() => {
        const b = new Array(81).fill(0);
        for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1;
        b[0] = 0; // L-cavity {(0,0),(0,1),(1,0)} where i2h & i2v each fit individually but not jointly
        S.board = b; S.tray = [{ id: 'i2h' }, { id: 'i2v' }, null];
        S.over = false; S.undoLeft = 1; S.hintRound = -1; S.round = 3; S.undosUsed = 0; S.hintsUsed = 0;
        S.undoStack = [snapshot()];
        updateHud();
        const r = useHint();
        return { ok: r.ok, adviseUndo: !!r.adviseUndo, pure: dailyPureEligible(), hints: S.hintsUsed, undos: S.undosUsed };
      });
      t.equal(doomedRes, { ok: false, adviseUndo: true, pure: true, hints: 0, undos: 0 }, 'doomed-tray refused Hint keeps Pure Soak eligible and spends zero aid');
      await p.waitForFunction(() => $('live').textContent.includes('using Undo forfeits it'), null, { timeout: 3000 });

      // 2. Fresh Daily -> use Hint at 0 placements -> reload -> resume -> preserves original date, forfeited Pure Soak, and announces forfeited status on resume
      await p.evaluate(() => { localStorage.clear(); });
      await t.reload();
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      const h0 = await t.game('act', 'hint');
      t.equal(h0.ok, true, 'Hint succeeds at 0 placements on fresh Daily');
      t.equal(await p.evaluate(() => [S.placed, S.hintsUsed, dailyPureEligible()]), [0, 1, false], 'Hint at 0 placements marks run meaningful & forfeits Pure Soak');
      await t.reload();
      await t.game('newGame', { mode: 'daily', date: '2026-12-14', resume: true });
      await p.waitForFunction(() => $('live').textContent.includes('Pure Soak forfeited'), null, { timeout: 3000 });
      t.equal(await p.evaluate(() => [S.daily, S.hintsUsed, S.undosUsed, dailyPureEligible()]), ['2026-12-14', 1, 0, false], 'resumed Daily retains original date & forfeited Pure Soak');

      // 3. Help clearly explains both Pure Soak and the fresh zero-fit draw exception
      const helpTxt = await p.textContent('#sc-help');
      t.expect(/Pure Soak/i.test(helpTxt) && /redrawing a fresh tray only if none of its three pieces can fit/i.test(helpTxt), 'Help explains Pure Soak & fresh zero-fit draw exception');

      // 4. Zero-fit rescue fixture keeps regular draws identical and main RNG stream unchanged
      const streamCheck = await p.evaluate(() => {
        const alt = new Array(81).fill(0).map((_, i) => (i % 2 === 0 ? 1 : 0));
        const gA = Object.assign(freshGame('daily'), { daily: '2026-12-14', round: 11, rng: 2, board: alt.slice() });
        const gB = Object.assign(freshGame('daily'), { daily: '2026-12-14', round: 11, rng: 2, board: new Array(81).fill(0) });
        dealTray(gA); dealTray(gB);
        const rescuedFit = gA.tray.some(x => fitsAnywhere(gA.board, x.id));
        const rngMatch = gA.rng === gB.rng;
        // Next ordinary round on open board matches identically!
        gA.board = new Array(81).fill(0); gB.board = new Array(81).fill(0);
        dealTray(gA); dealTray(gB);
        const nextMatch = gA.tray.map(x => x.id).join(',') === gB.tray.map(x => x.id).join(',');
        return { rescuedFit, rngMatch, nextMatch, nextRngMatch: gA.rng === gB.rng };
      });
      t.equal(streamCheck, { rescuedFit: true, rngMatch: true, nextMatch: true, nextRngMatch: true }, 'zero-fit Daily rescue leaves main stream & subsequent ordinary draws identical');
    },
  },
];
