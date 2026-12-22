// WF-7 W2-B01 (W1-S3-05 / W5-S1-10 / W6-S2-06 / W6-S3-16):
// Daily Soak continuous par targets (Bronze 2,500 / Silver 5,500 / Gold 9,000),
// dated tufa + par agreement across strip/caption/Pause/R/summary,
// Pure Soak disclosure before aid use, and midnight-safe Continue.

const EMPTY = () => new Array(81).fill(0);
const boardWithTufa = (n) => {
  const b = EMPTY();
  // Spread tufa stones across non-clearing cells in lower rows so row 0 stays free for crossing moves
  const cells = [27, 29, 31, 33, 45, 47, 49, 51];
  for (let i = 0; i < n && i < cells.length; i++) b[cells[i]] = 7;
  return b;
};

const setClock = async (p, y, m, d, hh, mm) => {
  const ts = await p.evaluate(([y, m, d, hh, mm]) => +new Date(y, m - 1, d, hh, mm, 0), [y, m, d, hh, mm]);
  await p.clock.setFixedTime(ts);
};

async function readSurfaces(t) {
  const p = t.page;
  const ct = await t.game('act', 'canvasText');
  const infoLine = await t.game('act', 'infoLine');
  // Press R for accessible board summary (flush the 35 ms live-region timer when clock is fixed)
  await p.evaluate(() => { $('cv').focus(); });
  await p.keyboard.press('r');
  await p.clock.runFor(50);
  await p.waitForFunction(() => $('live').textContent === boardSummary());
  const spoken = await p.evaluate(() => $('live').textContent);
  // Inspect active HUD aid controls before pausing
  const controls = await p.evaluate(() => {
    const h = $('b-hint'), u = $('b-undo');
    return {
      hint: { label: h.getAttribute('aria-label'), desc: h.getAttribute('aria-description'), title: h.title, disabled: h.disabled },
      undo: { label: u.getAttribute('aria-label'), desc: u.getAttribute('aria-description'), title: u.title, disabled: u.disabled },
    };
  });
  // Open Pause to read #pause-goal, then resume
  await p.click('#b-pause');
  const pauseGoal = await p.textContent('#pause-goal');
  await p.click('#b-resume');
  return { ct, infoLine, spoken, controls, pauseGoal };
}

function checkStripGeometry(t, ct, label) {
  t.expect(ct.texts.length > 0, label + ': canvas printed text');
  for (const x of ct.texts) {
    t.expect(x.size >= 12, label + ': text size >= 12px (' + x.text + ' = ' + x.size + ')');
  }
  if (!ct.land) {
    // Check row-2 strip items stay inside [info.x + 10, info.x + info.w - 10] and do not overlap horizontally
    const row2 = ct.texts.filter(x => x.y > ct.info.y + ct.info.h * 0.45 && x.y < ct.info.y + ct.info.h);
    t.expect(row2.length >= 2, label + ': portrait row 2 shows both left status and right par checkpoint: ' + JSON.stringify(row2.map(r => r.text)));
    if (row2.length >= 2) {
      const left = row2.find(x => x.align === 'left');
      const right = row2.find(x => x.align === 'right');
      t.expect(left && right, label + ': portrait row 2 has left and right items');
      if (left && right) {
        const leftRight = left.x + left.width;
        const rightLeft = right.x - right.width;
        t.expect(leftRight <= rightLeft - 4, label + ': row 2 left (' + left.text + ' ends ' + leftRight.toFixed(1) + ') clears right (' + right.text + ' starts ' + rightLeft.toFixed(1) + ')');
        t.expect(right.x <= ct.info.x + ct.info.w - 10, label + ': right checkpoint inside strip');
      }
    }
    // Check row 1 items do not collide either
    const row1 = ct.texts.filter(x => x.y >= ct.info.y && x.y <= ct.info.y + ct.info.h * 0.45);
    const r1L = row1.filter(x => x.align === 'left').reduce((m, x) => Math.max(m, x.x + x.width), 0);
    const r1R = row1.find(x => x.align === 'right');
    if (r1R) {
      t.expect(r1L <= r1R.x - r1R.width - 4, label + ': row 1 left (' + r1L.toFixed(1) + ') clears right (' + r1R.text + ' starts ' + (r1R.x - r1R.width).toFixed(1) + ')');
    }
  } else if (ct.cap) {
    const capItem = ct.texts.find(x => Math.abs(x.y - (ct.cap.y + ct.cap.h / 2)) < 4);
    t.expect(capItem, label + ': landscape caption rendered');
    if (capItem) {
      const minX = ct.cap.side ? ct.cap.x : ct.cap.minX;
      const maxX = ct.cap.side ? ct.cap.x + ct.cap.w : ct.cap.maxX;
      t.expect(capItem.width + 20 <= maxX - minX + 1, label + ': caption fits available width (' + capItem.text + ', w=' + capItem.width.toFixed(1) + ' of ' + (maxX - minX).toFixed(1) + ')');
    }
  }
}

function assertParAgreement(t, res, { dateLabel, tufaCount, parRe, nextRe, label }) {
  const joinedCanvas = res.ct.texts.map(x => x.text).join(' | ');
  // Date present across canvas, infoLine, Pause, and R
  t.expect(joinedCanvas.includes(dateLabel), label + ': canvas shows date ' + dateLabel + ' -> ' + joinedCanvas);
  t.expect(res.infoLine.includes(dateLabel), label + ': infoLine shows date ' + dateLabel + ' -> ' + res.infoLine);
  t.expect(res.pauseGoal.includes(dateLabel), label + ': Pause shows date ' + dateLabel + ' -> ' + res.pauseGoal);
  t.expect(res.spoken.includes(dateLabel), label + ': R summary shows date ' + dateLabel + ' -> ' + res.spoken);
  // Tufa count present across canvas, infoLine, Pause, and R
  const tufaCanvasRe = tufaCount > 0 ? new RegExp('\\b' + tufaCount + '\\s*(?:tufa|t\\b)', 'i') : /0 tufa|Tufa cleared|0t\b/i;
  const tufaFullRe = tufaCount > 0 ? new RegExp('\\b' + tufaCount + '\\b.*tufa', 'i') : /all 8 tufa.*cleared|0.*tufa/i;
  t.expect(tufaCanvasRe.test(joinedCanvas), label + ': canvas shows tufa (' + tufaCount + ') -> ' + joinedCanvas);
  t.expect(tufaFullRe.test(res.pauseGoal), label + ': Pause shows tufa (' + tufaCount + ') -> ' + res.pauseGoal);
  t.expect(tufaFullRe.test(res.spoken), label + ': R summary shows tufa (' + tufaCount + ') -> ' + res.spoken);
  // Earned par & next threshold present across canvas, infoLine, Pause, and R
  if (parRe) {
    t.expect(parRe.test(joinedCanvas), label + ': canvas shows earned par -> ' + joinedCanvas);
    t.expect(parRe.test(res.infoLine), label + ': infoLine shows earned par -> ' + res.infoLine);
    t.expect(parRe.test(res.pauseGoal), label + ': Pause shows earned par -> ' + res.pauseGoal);
    t.expect(parRe.test(res.spoken), label + ': R summary shows earned par -> ' + res.spoken);
  }
  t.expect(nextRe.test(joinedCanvas), label + ': canvas shows next/completion par -> ' + joinedCanvas);
  t.expect(nextRe.test(res.infoLine), label + ': infoLine shows next/completion par -> ' + res.infoLine);
  t.expect(nextRe.test(res.pauseGoal), label + ': Pause shows next/completion par -> ' + res.pauseGoal);
  t.expect(nextRe.test(res.spoken), label + ': R summary shows next/completion par -> ' + res.spoken);
}

export const tests = [
  {
    name: 'W1-S3-05 thermal-daily-next-par: continuous par thresholds before/at 2500, 5500, 9000 with & without tufa on 320px portrait (incl tips & bigText) and desktop',
    async run(t) {
      const p = t.page;
      const origVp = t.viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      if (t.viewport === 'mobile') await p.setViewportSize({ width: 320, height: 568 });
      await setClock(p, 2026, 12, 14, 12, 0);
      await t.reload();
      // Test first with tips visible (tipsSeen = false) on 320px portrait and desktop
      await t.game('act', 'setting', 'tipsSeen', false);
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      await t.waitFrames(2);
      const tipOn = await p.evaluate(() => $('tip').classList.contains('on'));
      t.expect(tipOn, 'opening Daily tip is active');
      const ctTip = await t.game('act', 'canvasText');
      checkStripGeometry(t, ctTip, 'tip-active');
      t.expect(ctTip.texts.some(x => /Bronze.*2,500/i.test(x.text)), 'Bronze 2,500 visible while tip is active: ' + ctTip.texts.map(x => x.text).join(' | '));
      await t.shot('w2-b01-daily-tip');

      await t.game('act', 'setting', 'tipsSeen', true);
      const cases = [
        { score: 2499, parRe: null, nextRe: /Bronze.*2,500/i, overRe: /Next:\s*Bronze\s*\(2,500\)/i },
        { score: 2500, parRe: /Bronze/i, nextRe: /Silver.*5,500/i, overRe: /Bronze\s*\(2,500\+\).*Next:\s*Silver\s*\(5,500\)/i },
        { score: 5499, parRe: /Bronze/i, nextRe: /Silver.*5,500/i, overRe: /Bronze\s*\(2,500\+\).*Next:\s*Silver\s*\(5,500\)/i },
        { score: 5500, parRe: /Silver/i, nextRe: /Gold.*9,000/i, overRe: /Silver\s*\(5,500\+\).*Next:\s*Gold\s*\(9,000\)/i },
        { score: 8999, parRe: /Silver/i, nextRe: /Gold.*9,000/i, overRe: /Silver\s*\(5,500\+\).*Next:\s*Gold\s*\(9,000\)/i },
        { score: 9000, parRe: /Gold/i, nextRe: /Gold.*(?:reached|complete)/i, overRe: /Gold\s*\(9,000\+\).*(?:Complete|reached)/i },
      ];

      for (const tufaCount of [8, 0]) {
        for (const c of cases) {
          await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
          await t.game('act', 'hideToast');
          await t.game('setState', {
            board: boardWithTufa(tufaCount),
            tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
            score: c.score,
            placed: 20,
            heat: 4,
            tufaSwept: tufaCount === 0,
            undosUsed: 0,
            hintsUsed: 0,
          });
          await t.waitFrames(2);
          const res = await readSurfaces(t);
          const lbl = `tufa=${tufaCount} score=${c.score}`;
          checkStripGeometry(t, res.ct, lbl);
          assertParAgreement(t, res, { dateLabel: 'Dec 14', tufaCount, parRe: c.parRe, nextRe: c.nextRe, label: lbl });
          // Verify heat reading stays visible and board is uncovered
          t.expect(res.ct.texts.some(x => /88°|Heat 88°F/.test(x.text)), lbl + ': heat reading remains visible');
          if (tufaCount === 8 && (c.score === 2500 || c.score === 9000)) {
            await t.shot('w2-b01-par-' + c.score + '-t8');
          }
          // Check #sc-over summary row too
          await t.game('setState', { board: boardWithTufa(tufaCount).map((v, i) => v || (i % 2 === 0 ? 1 : 0)), tray: [{ id: 'o9' }, { id: 'o9' }, null], score: c.score, placed: 20, over: true, undosUsed: 0, hintsUsed: 0 });
          await t.game('scene', 'over');
          await t.waitFrames(2);
          const ovStats = await p.textContent('#ov-stats');
          t.expect(c.overRe.test(ovStats), lbl + ': #ov-stats matches ' + c.overRe + ' -> ' + ovStats);
          const tufaOverRe = tufaCount > 0 ? new RegExp(tufaCount + '\\s+of\\s+8\\s+left', 'i') : /All 8 cleared/i;
          t.expect(tufaOverRe.test(ovStats), lbl + ': #ov-stats shows tufa state -> ' + ovStats);
        }
      }

      // Cross each boundary via real placement and Undo back across it (with bigText enabled too!)
      await t.game('act', 'setting', 'bigText', true);
      for (const [beforeScore, parRe, nextRe, prevNextRe] of [
        [2499, /Bronze/i, /Silver.*5,500/i, /Bronze.*2,500/i],
        [5499, /Silver/i, /Gold.*9,000/i, /Silver.*5,500/i],
        [8999, /Gold/i, /Gold.*(?:reached|complete)/i, /Gold.*9,000/i],
      ]) {
        await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
        await t.game('act', 'hideToast');
        await t.game('setState', {
          board: boardWithTufa(1),
          tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
          score: beforeScore,
          placed: 20,
          heat: 2,
          undoLeft: 1,
          undosUsed: 0,
          hintsUsed: 0,
        });
        const placeRes = await t.game('act', 'place', 0, 0, 0);
        t.expect(placeRes.ok, 'placed o1 to cross ' + (beforeScore + 1));
        await t.waitFrames(2);
        const crossed = await readSurfaces(t);
        checkStripGeometry(t, crossed.ct, 'bigText crossed ' + (beforeScore + 1));
        assertParAgreement(t, crossed, { dateLabel: 'Dec 14', tufaCount: 1, parRe, nextRe, label: 'crossed ' + (beforeScore + 1) });
        if (beforeScore === 2499) await t.shot('w2-b01-big-crossed-2500');
        // Undo back below boundary
        const undoRes = await t.game('act', 'undo');
        t.expect(undoRes.ok, 'undid across ' + (beforeScore + 1));
        await t.waitFrames(2);
        const undone = await readSurfaces(t);
        checkStripGeometry(t, undone.ct, 'bigText undone ' + beforeScore);
        assertParAgreement(t, undone, { dateLabel: 'Dec 14', tufaCount: 1, parRe: null, nextRe: prevNextRe, label: 'undone ' + beforeScore });
      }
      await t.game('act', 'setting', 'bigText', false);
      if (t.viewport === 'mobile') await p.setViewportSize(origVp);
    },
  },
  {
    name: 'W1-S3-05 w5s1_daily_par: short landscape + portrait agreement, R summary, resume, and Pure Soak aid cost vs refused aid',
    async run(t) {
      const p = t.page;
      const origVp = t.viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      if (t.viewport === 'desktop') await p.setViewportSize({ width: 568, height: 320 }); // short landscape
      await setClock(p, 2026, 12, 14, 15, 0);
      await t.reload();
      await t.game('act', 'setting', 'tipsSeen', true);

      // 1. Fresh Daily at 2,499 with 8 stones -> cross Bronze, check controls before aid, test refused Hint & Undo
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: boardWithTufa(8),
        tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
        score: 2499,
        placed: 0,
        heat: 2,
        undoLeft: 1,
        undoStack: [],
        undosUsed: 0,
        hintsUsed: 0,
      });
      await t.waitFrames(2);
      const before = await readSurfaces(t);
      checkStripGeometry(t, before.ct, 'short-or-port before');
      assertParAgreement(t, before, { dateLabel: 'Dec 14', tufaCount: 8, parRe: null, nextRe: /Bronze.*2,500/i, label: 'before 2500' });
      // Verify Pure Soak cost is disclosed BEFORE use on both controls and Pause/R
      t.expect(/Pure Soak/i.test(before.controls.hint.label) && /Pure Soak/i.test(before.controls.hint.desc || '') && /Pure Soak/i.test(before.controls.hint.title), 'Hint discloses Pure Soak before use: ' + JSON.stringify(before.controls.hint));
      t.expect(/Pure Soak/i.test(before.controls.undo.label) && /Pure Soak/i.test(before.controls.undo.desc || '') && /Pure Soak/i.test(before.controls.undo.title), 'Undo discloses Pure Soak before use: ' + JSON.stringify(before.controls.undo));
      t.expect(/Pure Soak active/i.test(before.pauseGoal) && /Hint or Undo/i.test(before.pauseGoal), 'Pause discloses Pure Soak cost: ' + before.pauseGoal);
      t.expect(/Pure Soak eligible/i.test(before.spoken), 'R summary discloses Pure Soak eligibility: ' + before.spoken);

      // Refused Undo (empty undoStack) must NOT forfeit Pure Soak
      const badUndo = await t.game('act', 'undo');
      t.equal(badUndo.ok, false, 'refused Undo returns ok:false');
      t.equal(await p.evaluate(() => [S.undosUsed, S.hintsUsed]), [0, 0], 'refused Undo spends nothing');

      // Refused Hint (doomed tray advising Undo) must NOT forfeit Pure Soak
      await t.game('act', 'place', 0, 0, 0); // now score 2500 (Bronze!) and undoStack has 1 entry
      await t.waitFrames(2);
      const bronze = await readSurfaces(t);
      checkStripGeometry(t, bronze.ct, 'crossed Bronze');
      assertParAgreement(t, bronze, { dateLabel: 'Dec 14', tufaCount: 8, parRe: /Bronze/i, nextRe: /Silver.*5,500/i, label: 'at 2500' });
      if (t.viewport === 'desktop') await t.shot('w2-b01-short-land-2500');

      const doomedCheck = await p.evaluate(() => {
        const prevBoard = S.board.slice(), prevTray = S.tray.slice();
        const b = new Array(81).fill(0);
        for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1;
        b[0] = 0; // L-cavity where i2h and i2v each fit alone but not jointly
        S.board = b; S.tray = [{ id: 'i2h' }, { id: 'i2v' }, null];
        const r = useHint();
        const after = { ok: r.ok, adviseUndo: !!r.adviseUndo, hintsUsed: S.hintsUsed, undosUsed: S.undosUsed, pureLabel: $('b-hint').getAttribute('aria-label') };
        S.board = prevBoard; S.tray = prevTray;
        updateHud(); dirty = true;
        return after;
      });
      t.equal(doomedCheck.ok, false, 'doomed-tray Hint refused');
      t.equal(doomedCheck.adviseUndo, true, 'doomed-tray Hint advised Undo');
      t.equal([doomedCheck.hintsUsed, doomedCheck.undosUsed], [0, 0], 'refused Hint spent zero aid');
      t.expect(/forfeits Pure Soak/i.test(doomedCheck.pureLabel), 'Pure Soak still eligible after refused Hint: ' + doomedCheck.pureLabel);

      // Successful Hint forfeits Pure Soak once and updates both controls + Pause + R
      const okHint = await t.game('act', 'hint');
      t.expect(okHint.ok, 'successful Hint');
      const afterHint = await readSurfaces(t);
      t.expect(/Pure Soak forfeited/i.test(afterHint.controls.hint.label) && /Pure Soak forfeited/i.test(afterHint.controls.undo.label), 'both controls reflect Pure Soak forfeited: ' + JSON.stringify(afterHint.controls));
      t.expect(/Pure Soak forfeited/i.test(afterHint.pauseGoal) && /Pure Soak forfeited/i.test(afterHint.spoken), 'Pause and R reflect Pure Soak forfeited');

      // Undo back across 2500 -> score 2499 -> par drops back to Next: Bronze 2,500, Pure Soak stays forfeited!
      const okUndo = await t.game('act', 'undo');
      t.expect(okUndo.ok, 'successful Undo across Bronze');
      await t.waitFrames(2);
      const afterUndo = await readSurfaces(t);
      assertParAgreement(t, afterUndo, { dateLabel: 'Dec 14', tufaCount: 8, parRe: null, nextRe: /Bronze.*2,500/i, label: 'undone to 2499' });
      t.expect(/Pure Soak forfeited/i.test(afterUndo.controls.hint.label) && /Pure Soak forfeited/i.test(afterUndo.controls.undo.label), 'Undo never restores Pure Soak');

      // Save & reload -> Resume preserves date, tufa, score, next par, and forfeited Pure Soak
      await p.click('#b-pause'); await p.click('#b-quit');
      await t.reload();
      await p.click('[data-mode="daily"]');
      await t.waitFrames(2);
      const resumed = await readSurfaces(t);
      assertParAgreement(t, resumed, { dateLabel: 'Dec 14', tufaCount: 8, parRe: null, nextRe: /Bronze.*2,500/i, label: 'resumed 2499' });
      t.expect(/Pure Soak forfeited/i.test(resumed.controls.undo.label) && /Pure Soak forfeited/i.test(resumed.pauseGoal), 'resumed run preserves Pure Soak forfeited');

      if (t.viewport === 'desktop') await p.setViewportSize(origVp);
    },
  },
  {
    name: 'W1-S3-05 tb-w6s2-06-par & thermal-daily-par-choice: midnight rollover, held Continue, original date & par across 2500/5500/9000, fresh Daily uses new day',
    async run(t) {
      const p = t.page;
      const touch = t.viewport === 'mobile';
      const client = touch ? await p.context().newCDPSession(p) : null;
      try {
        // Start on Dec 14 23:59 with 1 stone remaining at 2,499, no prior aid, save to Title
        await setClock(p, 2026, 12, 14, 23, 59);
        await p.evaluate(() => { showScene('title'); localStorage.clear(); });
        await t.reload();
        await p.evaluate(() => {
          setSetting('tipsSeen', true);
          newGame({ mode: 'daily', date: '2026-12-14' });
          const b = new Array(81).fill(0);
          b[50] = 7; // 1 tufa stone left
          S.board = b;
          S.tray = [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }];
          S.score = 2498;
          S.placed = 15;
          S.undoLeft = 1; S.undosUsed = 0; S.hintsUsed = 0; S.hintRound = -1;
          doPlace(0, 0, 0); // score becomes 2499, meaningful run saved!
          pauseGame(); saveAndLeave('title');
        });
        await t.waitFrames(2);

        // Hold Daily Continue button across local midnight (23:59 -> 00:01 Dec 15)
        const btn = '[data-mode="daily"]';
        const box = await p.locator(btn).boundingBox();
        const cx = box.x + box.width / 2, cy = box.y + box.height / 2;
        if (touch) await client.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: cx, y: cy }] });
        else { await p.mouse.move(cx, cy); await p.mouse.down(); }
        await setClock(p, 2026, 12, 15, 0, 1);
        if (touch) await client.send('Input.dispatchTouchEvent', { type: 'touchEnd', touchPoints: [] });
        else await p.mouse.up();
        await t.waitFrames(2);

        // Advertised Dec 14 run persisted across midnight!
        t.equal(await p.evaluate(() => [S.scene, S.daily, S.score, count(S.board, 7), S.undosUsed, S.hintsUsed]), ['game', '2026-12-14', 2499, 1, 0, 0], 'held Continue opened Dec 14 at 2,499 with 1 stone and clean aid');

        // Inspect controls before aid, then cross Bronze (2,500) -> inspect -> Undo -> reopen via explicit Continue Dec 14
        const pre = await readSurfaces(t);
        t.expect(/forfeits Pure Soak/i.test(pre.controls.hint.label) && /forfeits Pure Soak/i.test(pre.controls.undo.label), 'pre-aid Pure Soak warning present');
        await t.game('act', 'place', 1, 0, 1); // 2,500 Bronze!
        await t.waitFrames(2);
        const atBronze = await readSurfaces(t);
        assertParAgreement(t, atBronze, { dateLabel: 'Dec 14', tufaCount: 1, parRe: /Bronze/i, nextRe: /Silver.*5,500/i, label: 'post-midnight Bronze' });
        t.expect(/forfeits Pure Soak/i.test(atBronze.controls.undo.label), 'still Pure Soak eligible before Undo');

        // Undo across Bronze -> back to 2,499, Pure Soak forfeited
        await p.click('#b-undo');
        await t.waitFrames(2);
        const undone = await readSurfaces(t);
        assertParAgreement(t, undone, { dateLabel: 'Dec 14', tufaCount: 1, parRe: null, nextRe: /Bronze.*2,500/i, label: 'post-midnight undone' });
        t.expect(/Pure Soak forfeited/i.test(undone.controls.hint.label) && /Pure Soak forfeited/i.test(undone.controls.undo.label), 'Pure Soak forfeited after Undo');

        // Leave to Title on Dec 15 and explicitly reopen Dec 14 via Choose a Daily Soak -> Continue Dec 14
        await p.click('#b-pause'); await p.click('#b-quit');
        await p.click(btn);
        t.expect(await p.isVisible('#cf-other'), 'explicit choice offered between Dec 14 and Dec 15');
        await p.click('#cf-other');
        await t.waitFrames(2);
        const reopened = await readSurfaces(t);
        assertParAgreement(t, reopened, { dateLabel: 'Dec 14', tufaCount: 1, parRe: null, nextRe: /Bronze.*2,500/i, label: 'reopened Dec 14 on Dec 15' });
        t.expect(/Pure Soak forfeited/i.test(reopened.controls.undo.label), 'forfeited Pure Soak persists across reopen');

        // Repeat threshold crossing & Undo at 5,500 and 9,000 while keeping Dec 14 date and 1 stone
        for (const [baseScore, parRe, nextRe, prevNextRe] of [
          [5499, /Silver/i, /Gold.*9,000/i, /Silver.*5,500/i],
          [8999, /Gold/i, /Gold.*(?:reached|complete)/i, /Gold.*9,000/i],
        ]) {
          await p.evaluate((sc) => {
            S.score = sc; S.undoLeft = 1; S.tray = [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }];
            syncGauges(true); updateHud(); dirty = true;
          }, baseScore);
          await t.game('act', 'place', 0, 1, 0);
          await t.waitFrames(2);
          const crossed = await readSurfaces(t);
          assertParAgreement(t, crossed, { dateLabel: 'Dec 14', tufaCount: 1, parRe, nextRe, label: 'midnight cross ' + (baseScore + 1) });
          await p.click('#b-undo');
          await t.waitFrames(2);
          const back = await readSurfaces(t);
          assertParAgreement(t, back, { dateLabel: 'Dec 14', tufaCount: 1, parRe: null, nextRe: prevNextRe, label: 'midnight undo ' + baseScore });
        }

        // Finishing the Dec 14 run with forfeited Pure Soak omits Pure Soak badge, and Play again starts fresh Dec 15!
        await p.evaluate(() => { S.over = true; endGame(); showScene('over'); });
        await t.waitFrames(2);
        const overTxt = await p.textContent('#sc-over');
        t.expect(overTxt.includes('Dec 14') && !overTxt.includes('Pure Soak'), 'Dec 14 result omits Pure Soak after aid: ' + overTxt);
        await p.click('#b-again');
        await t.waitFrames(2);
        t.equal(await p.evaluate(() => [S.daily, S.undosUsed, S.hintsUsed]), ['2026-12-15', 0, 0], 'fresh Daily after midnight uses new day Dec 15 with clean Pure Soak');
        const fresh = await readSurfaces(t);
        assertParAgreement(t, fresh, { dateLabel: 'Dec 15', tufaCount: 8, parRe: null, nextRe: /Bronze.*2,500/i, label: 'fresh Dec 15' });
        t.expect(/forfeits Pure Soak/i.test(fresh.controls.hint.label), 'fresh Dec 15 restores Pure Soak disclosure');
      } finally {
        if (client) await client.detach();
      }
    },
  },
];
