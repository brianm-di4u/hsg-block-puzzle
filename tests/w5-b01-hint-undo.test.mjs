// WF-7 W5-B01 — W6-S3-01: On partially-blocked (!allFit) unfinishable trays where no legal move
// rescues the tray or wins, trayFitState() exposes unfinishable: true while keeping doomed: false
// (preserving CD-WF2-11 "! no room" badges only on blocked slots), useHint() advises Undo without
// spending the hint or forfeiting Daily Pure Soak, and #b-undo.coach / trayDesc() / Board Reader
// surface undo-to-rethink guidance.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B01_OUT || '';
const EMPTY = () => new Array(81).fill(0);

function alternatingPressureBoard() {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if (i % 2 === 0) b[i] = 1;
  return b;
}

function trayLabelsFrom(ct, L) {
  const minX = Math.min(...L.slots.map(s => s.x)) - 2;
  const maxX = Math.max(...L.slots.map(s => s.x + s.w)) + 2;
  const minY = Math.min(...L.slots.map(s => s.y)) - 2;
  const maxY = Math.max(...L.slots.map(s => s.y + s.h)) + 2;
  return ct.texts.filter(x => x.x >= minX && x.x <= maxX && x.y >= minY && x.y <= maxY && !/^[123]$/.test(x.text));
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s3-01', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S3-01 (w6_s3_01_pressure_hint_advises_undo): WF-0 pressure checkerboard advises Undo via H & #b-hint, keeps Hint unspent, highlights #b-undo.coach, guides trayDesc/Board Reader, and preserves rescue/win Hints',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      const pressBoard = alternatingPressureBoard();

      // 1. Load WF-0 pressure checkerboard Classic board (score 480, heat 3, tray ['o1','o4','i2h'], fits [true,false,false]) with undoStack & undoLeft=1.
      await t.game('newGame', { mode: 'classic', seed: 11 });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: pressBoard.slice(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 480,
        heat: 3,
        groups: 12,
        placed: 40,
        round: 14,
        hintRound: -1,
        hintsUsed: 0,
        undoLeft: 1,
      });
      await p.evaluate(() => {
        S.undoStack = [snapshot()];
        hideToast(true);
        updateHud();
        dirty = true;
      });
      await t.waitFrames(2);

      const pre = await p.evaluate(() => {
        const fit = trayFitState();
        return {
          fit: { fits: fit.fits.slice(), doomed: fit.doomed, unfinishable: !!fit.unfinishable, canWin: fit.canWin },
          coach: $('b-undo').classList.contains('coach'),
          desc: trayDesc(),
          hintRound: S.hintRound,
          hintsUsed: S.hintsUsed,
        };
      });
      t.equal(pre.fit, { fits: [true, false, false], doomed: false, unfinishable: true, canWin: false },
        'trayFitState reports unfinishable=true while keeping doomed=false (CD-WF2-11)');
      t.equal(pre.coach, true, '#b-undo gets .coach highlight on !allFit unfinishable tray');
      t.expect(/undo to rethink/i.test(pre.desc) && !/Not all of these/.test(pre.desc) && (pre.desc.match(/\(no room\)/g) || []).length === 2,
        'trayDesc coaches undo to rethink without collective Not all of these label: ' + pre.desc);

      // Board Reader also surfaces undo-to-rethink guidance on !allFit unfinishable tray.
      await p.evaluate(() => openBoardReader(cv));
      await p.waitForSelector('#sc-reader.on', { timeout: 3000 });
      const rdSupply = await p.textContent('#rd-supply');
      t.expect(/undo to rethink/i.test(rdSupply), 'Board Reader #rd-supply coaches undo to rethink: ' + rdSupply);
      await p.evaluate(() => closeBoardReader(true));
      await p.waitForFunction(() => !$('sc-reader').classList.contains('on'), null, { timeout: 3000 });

      // Direct useHint() contract check
      const directRes = await t.game('act', 'hint');
      t.equal([directRes.ok, !!directRes.adviseUndo], [false, true], 'useHint() returns { ok: false, adviseUndo: true }');

      // Reset toast and invoke via real user input (H key on desktop, lightbulb #b-hint button on mobile & desktop)
      await p.evaluate(() => { hideToast(true); $('live').textContent = ''; });
      if (mobile) {
        const box = await p.locator('#b-hint').boundingBox();
        t.expect(!!box && box.width >= 44 && box.height >= 44, 'mobile #b-hint button >= 44x44');
        await t.tap([box.x + box.width / 2, box.y + box.height / 2]);
      } else {
        await p.focus('#cv');
        await p.keyboard.press('h');
      }
      await p.waitForFunction(() => $('toast').classList.contains('on') && !liveTimer && ($('live').textContent || '').includes('Undo'), null, { timeout: 3000 });
      await t.waitFrames(2);

      const post = await p.evaluate(() => ({
        hintRound: S.hintRound,
        hintsUsed: S.hintsUsed,
        uiHint: UI.hint,
        coach: $('b-undo').classList.contains('coach'),
        toastVis: $('toast').classList.contains('on'),
        toastText: $('toast').textContent.replace(/\s+/g, ' ').trim(),
        toastAria: $('toast').getAttribute('aria-label') || '',
        toastOverflow: $('toast').scrollHeight > $('toast').clientHeight + 1 || $('toast').scrollWidth > $('toast').clientWidth + 1,
        live: $('live').textContent.trim(),
      }));
      await saveShot(t, 'pressure-try-undo');

      t.equal([post.hintRound, post.hintsUsed, post.uiHint, post.coach], [-1, 0, null, true],
        'Hint stays unspent (hintRound=-1, hintsUsed=0, UI.hint=null) and #b-undo keeps .coach');
      t.expect(post.toastVis && !post.toastOverflow && /Try Undo/.test(post.toastText),
        'Try Undo toast visible without overflow: ' + post.toastText);
      t.expect(/Use Undo to rethink/i.test(post.live), 'ARIA live region advises Undo: ' + post.live);

      // Tray visuals still mark ONLY the two non-fitting pieces as "! no room" (no collective bracket on playable o1)
      const pressLbls = trayLabelsFrom(await t.game('act', 'canvasText'), await t.game('layout'));
      t.equal(pressLbls.map(x => x.text), ['! no room', '! no room'],
        'tray visuals keep "! no room" strictly on the 2 blocked pieces');

      // 2. Positive controls:
      // 2a. !allFit board where o1@(0,8) clears row 0 and RESCUES o4 -> unfinishable=false, no .coach, Hint suggests o1@(0,8)!
      const rescueBoard = pressBoard.slice();
      for (let c = 0; c < 8; c++) rescueBoard[c] = 1;
      rescueBoard[8] = 0; // row 0 cols 0..7 filled -> o1@(0,8) clears row 0; (1,1) already empty -> (0,0),(0,1),(1,0),(1,1)? Make (1,0)=0 & (1,1)=0 so o4 fits after clear!
      rescueBoard[1 * 9 + 0] = 0; rescueBoard[1 * 9 + 1] = 0; // (0,0)=1 & (0,1)=1 so o4 blocked before clear; after row 0 clears, o4@(0,0) fits!
      await t.game('setState', {
        board: rescueBoard,
        tray: [{ id: 'o1' }, { id: 'o4' }, null],
        score: 480, heat: 3, round: 15, hintRound: -1, hintsUsed: 0, undoLeft: 1,
      });
      await p.evaluate(() => { S.undoStack = [snapshot()]; hideToast(true); updateHud(); dirty = true; });
      const rescueCheck = await p.evaluate(() => ({
        fit: trayFitState(),
        coach: $('b-undo').classList.contains('coach'),
        hint: useHint(),
      }));
      t.equal([rescueCheck.fit.fits[0], rescueCheck.fit.fits[1], !!rescueCheck.fit.unfinishable, rescueCheck.coach], [true, false, false, false],
        'rescuable !allFit tray is NOT unfinishable and does NOT pulse #b-undo.coach');
      t.equal([rescueCheck.hint.ok, rescueCheck.hint.slot, rescueCheck.hint.r, rescueCheck.hint.c], [true, 0, 0, 8],
        'rescuable !allFit tray Hint recommends clearing rescue o1@(0,8)');

      // 2b. Springs 46/47 !allFit board where o1@(0,8) wins immediately -> unfinishable=false, no .coach, Hint recommends o1@(0,8)!
      await t.game('newGame', { mode: 'springs', seed: 12 });
      const winBoard = pressBoard.slice();
      for (let c = 0; c < 8; c++) winBoard[c] = c === 4 ? 8 : 1;
      winBoard[8] = 0;
      await t.game('setState', {
        board: winBoard,
        tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
        springs: 46, score: 4200, round: 20, hintRound: -1, hintsUsed: 0, undoLeft: 1,
      });
      await p.evaluate(() => { S.undoStack = [snapshot()]; hideToast(true); updateHud(); dirty = true; });
      const winCheck = await p.evaluate(() => ({
        fit: trayFitState(),
        coach: $('b-undo').classList.contains('coach'),
        hint: useHint(),
      }));
      t.equal([winCheck.fit.canWin, !!winCheck.fit.unfinishable, winCheck.coach], [true, false, false],
        'winnable !allFit Springs 46/47 tray is NOT unfinishable and omits #b-undo.coach');
      t.equal([winCheck.hint.ok, winCheck.hint.r, winCheck.hint.c, winCheck.hint.wins], [true, 0, 8, true],
        'winnable !allFit Springs 46/47 tray Hint recommends immediate winning move');
    },
  },
  {
    name: 'W6-S3-01 (w6_s3_01_daily_pure_soak_preserved): Daily Soak !allFit unfinishable tray Hint advises Undo, preserves Pure Soak (hintsUsed=0), announces eligibility, and keeps "! no room" badges strictly on blocked pieces',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      const pressBoard = alternatingPressureBoard();
      await t.game('newGame', { mode: 'daily', date: '2026-12-20', seed: 20 });
      await t.game('act', 'hideToast');
      await t.game('setState', {
        board: pressBoard.slice(),
        tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
        score: 2600,
        heat: 4,
        placed: 30,
        round: 11,
        undoLeft: 1,
        undosUsed: 0,
        hintsUsed: 0,
        hintRound: -1,
      });
      await p.evaluate(() => {
        S.undoStack = [snapshot()];
        hideToast(true);
        $('live').textContent = '';
        updateHud();
        dirty = true;
      });
      await t.waitFrames(2);

      // Press H (desktop) or tap #b-hint (mobile)
      if (mobile) {
        const box = await p.locator('#b-hint').boundingBox();
        await t.tap([box.x + box.width / 2, box.y + box.height / 2]);
      } else {
        await p.focus('#cv');
        await p.keyboard.press('h');
      }
      await p.waitForFunction(() => $('toast').classList.contains('on') && !liveTimer && ($('live').textContent || '').includes('Pure Soak'), null, { timeout: 3000 });
      await t.waitFrames(2);

      const res = await p.evaluate(() => ({
        pure: dailyPureEligible(),
        hintsUsed: S.hintsUsed,
        undosUsed: S.undosUsed,
        hintRound: S.hintRound,
        uiHint: UI.hint,
        coach: $('b-undo').classList.contains('coach'),
        hintLabel: $('b-hint').getAttribute('aria-label') || '',
        toastText: $('toast').textContent.replace(/\s+/g, ' ').trim(),
        live: $('live').textContent.trim(),
        fit: trayFitState(),
      }));
      await saveShot(t, 'daily-pure-preserved');

      t.equal([res.pure, res.hintsUsed, res.undosUsed, res.hintRound, res.uiHint, res.coach], [true, 0, 0, -1, null, true],
        'Daily !allFit unfinishable Hint keeps Pure Soak eligible, hintsUsed=0, UI.hint=null, #b-undo.coach=true');
      t.equal([res.fit.doomed, !!res.fit.unfinishable], [false, true],
        'Daily trayFitState keeps doomed=false and unfinishable=true');
      t.expect(/Pure Soak is still eligible; using Undo forfeits it\./.test(res.live),
        'ARIA announcement confirms Pure Soak still eligible before Undo is used: ' + res.live);
      t.expect(/forfeits Pure Soak/i.test(res.hintLabel),
        '#b-hint aria-label still reflects active Pure Soak eligibility: ' + res.hintLabel);
      t.expect(/Try Undo/.test(res.toastText), 'Try Undo toast surfaced: ' + res.toastText);

      // Tray slot visuals mark ONLY the two non-fitting o9 pieces as "! no room"
      const lbls = trayLabelsFrom(await t.game('act', 'canvasText'), await t.game('layout'));
      t.equal(lbls.map(x => x.text), ['! no room', '! no room'],
        'Daily tray slot visuals mark strictly the 2 blocked pieces as "! no room"');
    },
  },
];
