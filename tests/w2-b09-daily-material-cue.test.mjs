// WF-7 W2-B09 — W2-S4-11 (tb-w2s4-daily-actual-material):
// Daily 2026-11-25 (empty center 3x3 pool) marks actual occupied code-7 tufa cells
// both on first entry and after Classic with tips seen, returning players receive the
// matching quiet cue synchronized with the existing opening notice, Springs marks real
// code-8 vents, Classic permits any first placement without promising a pool, Skip &
// Replay tips behave consistently, and grid/patterns stay legible across full/reduced
// motion, phone (320x568 & 390x844) and desktop (1280x800), and static fallback (ART.on=false).
import fs from 'node:fs';
import path from 'node:path';

const SHOTS_DIR = process.env.W2_B09_SHOTS_DIR || '';
const DAILY_DATE = '2026-11-25';
const DAILY_2026_11_25_TUFA = [5, 18, 22, 27, 35, 38, 57, 79];
const CENTER_POOL = [30, 31, 32, 39, 40, 41, 48, 49, 50];
const DAILY_2026_11_25_TRAY = ['v5c', 'c3a', 'c3d'];
const DAILY_2026_11_25_RNG = 524214401;
const DAILY_2026_11_25_ERA = 3;

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  await t.page.evaluate(() => Promise.all(
    [...document.querySelectorAll('#tip.on,#toast.on')].flatMap(el => el.getAnimations()).map(a => a.finished.catch(() => {})),
  ));
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function freshReset(t) {
  await t.page.evaluate(() => { localStorage.clear(); });
  await t.reload();
  await t.waitFrames(2);
}

async function setVp(t, width, height) {
  await t.page.setViewportSize({ width, height });
  await t.page.waitForFunction(([w, h]) => VW === w && VH === h, [width, height]);
  await t.waitFrames(2);
}

// Instrument one synchronous drawTipZonePulseBoard() pass inside draw() to measure exact stroke bounds,
// cell ownership, center-pool hits, and perimeter overflow without altering game state.
async function probeTipBoard(page) {
  return page.evaluate(() => {
    const strokes = [];
    const origTipBoard = drawTipZonePulseBoard;
    const origBegin = ctx.beginPath.bind(ctx);
    const origMove = ctx.moveTo.bind(ctx);
    const origLine = ctx.lineTo.bind(ctx);
    const origArc = ctx.arc.bind(ctx);
    const origStroke = ctx.stroke.bind(ctx);
    const origRr = rr;

    let inTip = false;
    let pts = [];
    let arcs = [];
    let rects = [];

    drawTipZonePulseBoard = (now) => {
      inTip = true;
      try { return origTipBoard(now); } finally { inTip = false; }
    };
    ctx.beginPath = function () {
      if (inTip) { pts = []; arcs = []; rects = []; }
      return origBegin();
    };
    ctx.moveTo = function (x, y) {
      if (inTip) pts.push([x, y]);
      return origMove(x, y);
    };
    ctx.lineTo = function (x, y) {
      if (inTip) pts.push([x, y]);
      return origLine(x, y);
    };
    ctx.arc = function (x, y, r, sa, ea, ccw) {
      if (inTip) arcs.push({ x, y, r });
      return origArc(x, y, r, sa, ea, ccw);
    };
    rr = function (g, x, y, w, h, r) {
      const res = origRr(g, x, y, w, h, r);
      if (inTip && g === ctx) rects.push({ x, y, w, h });
      return res;
    };
    ctx.stroke = function (...args) {
      if (inTip) {
        const lw = ctx.lineWidth;
        const cap = ctx.lineCap;
        const half = lw * 0.5;
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (const [px, py] of pts) {
          minX = Math.min(minX, px - half);
          maxX = Math.max(maxX, px + half);
          minY = Math.min(minY, py - half);
          maxY = Math.max(maxY, py + half);
        }
        for (const a of arcs) {
          minX = Math.min(minX, a.x - a.r - half);
          maxX = Math.max(maxX, a.x + a.r + half);
          minY = Math.min(minY, a.y - a.r - half);
          maxY = Math.max(maxY, a.y + a.r + half);
        }
        for (const rc of rects) {
          minX = Math.min(minX, rc.x - half);
          maxX = Math.max(maxX, rc.x + rc.w + half);
          minY = Math.min(minY, rc.y - half);
          maxY = Math.max(maxY, rc.y + rc.h + half);
        }
        strokes.push({
          style: ctx.strokeStyle,
          lw,
          cap,
          pts: pts.slice(),
          arcs: arcs.slice(),
          rects: rects.slice(),
          bounds: Number.isFinite(minX) ? { minX, minY, maxX, maxY } : null,
        });
      }
      return origStroke(...args);
    };

    try {
      const now = performance.now();
      draw(now);
      const b = LAY.board;
      const hitCells = new Set();
      let maxOverflowPx = 0;
      for (const st of strokes) {
        if (!st.bounds) continue;
        // Identify which cells received points/arcs (for cell-anchored modes).
        const samples = [];
        for (const [px, py] of st.pts) samples.push([px, py]);
        for (const a of st.arcs) samples.push([a.x, a.y]);
        for (const rc of st.rects) {
          samples.push([rc.x + rc.w * 0.5, rc.y + rc.h * 0.5]);
        }
        if (st.pts.length && !st.arcs.length && !st.rects.length) {
          const cx = (st.bounds.minX + st.bounds.maxX) * 0.5;
          const cy = (st.bounds.minY + st.bounds.maxY) * 0.5;
          const c = Math.floor((cx - b.gx) / b.cell);
          const r = Math.floor((cy - b.gy) / b.cell);
          if (r >= 0 && r < 9 && c >= 0 && c < 9) {
            const idx = r * 9 + c;
            hitCells.add(idx);
            const cellX0 = b.gx + c * b.cell, cellX1 = cellX0 + b.cell;
            const cellY0 = b.gy + r * b.cell, cellY1 = cellY0 + b.cell;
            const ov = Math.max(
              cellX0 - st.bounds.minX,
              st.bounds.maxX - cellX1,
              cellY0 - st.bounds.minY,
              st.bounds.maxY - cellY1,
              0,
            );
            if (ov > maxOverflowPx) maxOverflowPx = ov;
          }
        } else if (st.arcs.length) {
          const a = st.arcs[0];
          const c = Math.floor((a.x - b.gx) / b.cell);
          const r = Math.floor((a.y - b.gy) / b.cell);
          if (r >= 0 && r < 9 && c >= 0 && c < 9) {
            hitCells.add(r * 9 + c);
            const cellX0 = b.gx + c * b.cell, cellX1 = cellX0 + b.cell;
            const cellY0 = b.gy + r * b.cell, cellY1 = cellY0 + b.cell;
            const ov = Math.max(
              cellX0 - st.bounds.minX,
              st.bounds.maxX - cellX1,
              cellY0 - st.bounds.minY,
              st.bounds.maxY - cellY1,
              0,
            );
            if (ov > maxOverflowPx) maxOverflowPx = ov;
          }
        } else {
          for (const [px, py] of samples) {
            const c = Math.floor((px - b.gx) / b.cell);
            const r = Math.floor((py - b.gy) / b.cell);
            if (r >= 0 && r < 9 && c >= 0 && c < 9) hitCells.add(r * 9 + c);
          }
        }
      }
      return {
        strokeCount: strokes.length,
        hitCells: [...hitCells].sort((a, z) => a - z),
        rectCount: strokes.reduce((n, s) => n + s.rects.length, 0),
        arcCount: strokes.reduce((n, s) => n + s.arcs.length, 0),
        maxOverflowPx: Number(maxOverflowPx.toFixed(3)),
        cell: Number(b.cell.toFixed(2)),
        markedCells: tipMarkedCells(now),
        modePulse: UI.modePulse ? { mode: UI.modePulse.mode, pausedRem: UI.modePulse.pausedRem || 0, active: modePulseActive(now) } : null,
        tip: UI.tip ? { cur: UI.tip.cur, modeOnly: !!UI.tip.modeOnly, visible: $('tip').classList.contains('on'), text: $('tip-text').textContent } : null,
        toastOn: $('toast').classList.contains('on'),
        toastText: $('toast').textContent,
        toastAria: $('toast').getAttribute('aria-label') || '',
        artOn: ART.on,
        reduced: reducedMotion(),
      };
    } finally {
      drawTipZonePulseBoard = origTipBoard;
      ctx.beginPath = origBegin;
      ctx.moveTo = origMove;
      ctx.lineTo = origLine;
      ctx.arc = origArc;
      ctx.stroke = origStroke;
      rr = origRr;
    }
  });
}

async function dragAim(t, slot, r, c) {
  const p = t.page;
  const L = await t.game('layout');
  const sl = L.slots[slot], b = L.board;
  const st = await t.state();
  const pc = (await t.game('pieces'))[st.tray[slot].id];
  const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
  const ex = b.gx + (c + pc.wd / 2) * b.cell;
  if (t.viewport === 'mobile') {
    const baseLift = Math.max(b.cell * 0.75, L.land ? 40 : 0);
    const ey = b.gy + (r + pc.h) * b.cell + baseLift;
    const cdp = await p.context().newCDPSession(p);
    const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
      type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 0 }],
    });
    await send('touchStart', sx, sy);
    for (let i = 1; i <= 8; i++) await send('touchMove', sx + (ex - sx) * i / 8, sy + (ey - sy) * i / 8);
    await t.waitFrames(2);
    return {
      async cancel() {
        for (let i = 1; i <= 6; i++) await send('touchMove', ex + (sx - ex) * i / 6, ey + (sy - ey) * i / 6);
        await send('touchEnd', sx, sy);
        await cdp.detach();
        await t.waitFrames(2);
      },
    };
  }
  const ey = b.gy + (r + pc.h / 2) * b.cell;
  await p.mouse.move(sx, sy);
  await p.mouse.down();
  await p.mouse.move(ex, ey, { steps: 8 });
  await t.waitFrames(2);
  return {
    async cancel() {
      await p.mouse.move(sx, sy, { steps: 6 });
      await p.mouse.up();
      await t.waitFrames(2);
    },
  };
}

export const tests = [
  {
    name: 'W2-S4-11 Daily 2026-11-25 first entry & after Classic (completed, skipped, returning): actual tufa brackets stay inside cells at 320px/390px/1280px, yield during aim, preserve date & RNG stream',
    async run(t) {
      const p = t.page;
      const isMob = t.viewport === 'mobile';
      const origVp = isMob ? [390, 844] : [1280, 800];

      // 1. Open Daily 2026-11-25 FIRST on a fresh profile (compact 320x568 on mobile, 1280x800 on desktop).
      await freshReset(t);
      if (isMob) await setVp(t, 320, 568);
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await t.waitFrames(2);

      const stFirst = await t.state();
      const tufaFirst = stFirst.board.flatMap((v, i) => (v === 7 ? [i] : []));
      t.equal(stFirst.daily, DAILY_DATE, 'Daily date preserved as 2026-11-25');
      t.equal([stFirst.era, stFirst.rng], [DAILY_2026_11_25_ERA, DAILY_2026_11_25_RNG], 'Daily 2026-11-25 era and PRNG seed state untouched');
      t.equal(stFirst.tray.map(x => x && x.id), DAILY_2026_11_25_TRAY, 'Daily 2026-11-25 opening tray untouched');
      t.equal(tufaFirst, DAILY_2026_11_25_TUFA, 'Daily 2026-11-25 places 8 tufa strictly outside the center 3x3 pool');
      t.equal(CENTER_POOL.filter(i => stFirst.board[i] === 7).length, 0, 'center 3x3 pool has 0 tufa on 2026-11-25');

      const prFirst = await probeTipBoard(p);
      t.equal(prFirst.tip?.cur, 'goal', 'Daily first shows opening goal tip');
      t.equal(prFirst.tip?.modeOnly, false, 'Daily first runs full opening tip');
      t.equal(prFirst.markedCells, DAILY_2026_11_25_TUFA, 'tipMarkedCells reports exact 8 real tufa cells');
      t.equal(prFirst.hitCells, DAILY_2026_11_25_TUFA, 'canvas strokes anchor exclusively to the 8 real tufa cells (never center pool)');
      t.equal(prFirst.rectCount, 0, 'Daily never strokes the Classic center-pool rectangle');
      t.expect(prFirst.maxOverflowPx <= 0.1, `Daily bracket dark casing stays inside cell perimeter at cell=${prFirst.cell}px (overflow=${prFirst.maxOverflowPx}px)`);
      await saveShot(t, 's411-1-daily-first-full');

      // Aim during opening cue -> unobstructed aim (drag + keyboard + tap on mobile).
      const drag1 = await dragAim(t, 1, 4, 4); // c3a into empty center pool (4,4)
      const prAim = await probeTipBoard(p);
      t.equal([prAim.strokeCount, prAim.markedCells.length], [0, 0], 'active drag aim clears all Daily board marks');
      t.equal((await t.state()).ghost?.valid, true, 'aiming into empty center pool is valid and unobstructed');
      await saveShot(t, 's411-2-daily-aim');
      await drag1.cancel();

      // Skip tips immediately removes #tip & board cues without altering board/date/tray.
      await p.click('#tip-skip');
      await t.waitFrames(2);
      const prSkip = await probeTipBoard(p);
      t.equal([prSkip.strokeCount, prSkip.markedCells.length, prSkip.tip], [0, 0, null], 'Skip removes #tip and all board cues immediately');
      const stAfterSkip = await t.state();
      t.equal([stAfterSkip.daily, stAfterSkip.rng, stAfterSkip.tray.map(x => x && x.id)], [DAILY_DATE, DAILY_2026_11_25_RNG, DAILY_2026_11_25_TRAY], 'Skip preserves Daily date, seed stream, and tray');
      await saveShot(t, 's411-3-daily-after-skip');

      // 2. Open Daily 2026-11-25 AFTER completing Classic tips naturally -> 1-step skippable mode cue on real tufa.
      await freshReset(t);
      if (isMob) await setVp(t, 390, 844);
      await p.click('#b-classic');
      await t.waitFrames(2);
      // Finish Classic dry starter outside the center pool (o4@(0,0), i3h@(2,0), i2h@(3,0) -> 9 pts, 0 groups, round 2)
      const c0 = await t.state();
      t.equal(c0.tray.map(x => x && x.id), ['o4', 'i3h', 'i2h'], 'Classic unseeded starter tray preserved');
      const prClassic = await probeTipBoard(p);
      t.equal(prClassic.markedCells, ['center-pool'], 'Classic keeps center-pool example cue before pickup');
      t.equal(prClassic.rectCount, 1, 'Classic draws single center-pool example outline');
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'place', 1, 2, 0);
      await t.game('act', 'place', 2, 3, 0);
      const cDone = await t.state();
      t.equal([cDone.score, cDone.groups, cDone.round, cDone.tray.filter(Boolean).length], [9, 0, 2, 3], 'Classic allows any outside-center first placement without promising a pool');
      await p.evaluate(() => tipEnd(false)); // natural tip completion -> tipsSeen=true, hints['tips-done']=true

      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await t.waitFrames(2);
      const prAfterClassic = await probeTipBoard(p);
      t.equal([prAfterClassic.tip?.cur, prAfterClassic.tip?.modeOnly, prAfterClassic.tip?.visible], ['goal', true, true], 'Daily after completed Classic tips opens 1-step modeOnly cue');
      t.equal(prAfterClassic.hitCells, DAILY_2026_11_25_TUFA, 'Daily after Classic marks exact 8 real 2026-11-25 tufa cells');
      t.equal(prAfterClassic.rectCount, 0, 'Daily after Classic never outlines empty center pool');
      await saveShot(t, 's411-4-daily-after-classic');

      // Clicking #tip body (not Skip) on modeOnly tip must end UI.tip cleanly (not leave UI.tip dangling).
      await p.click('#tip-text');
      await t.waitFrames(1);
      const prDismissedModeOnly = await probeTipBoard(p);
      t.equal([prDismissedModeOnly.tip, prDismissedModeOnly.strokeCount], [null, 0], 'dismissing modeOnly Daily tip ends UI.tip cleanly');

      // 3. Returning player (tipsSeen=true, already saw Daily once OR skipped Classic tips) -> existing Daily opening notice + quiet modePulse on real 2026-11-25 tufa.
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await t.waitFrames(2);
      const prReturning = await probeTipBoard(p);
      t.equal(prReturning.tip, null, 'returning player does not reopen #tip card');
      t.equal(prReturning.toastOn, true, 'returning player sees existing Daily opening notice toast');
      t.expect(/Nov 25/i.test(prReturning.toastText + ' ' + prReturning.toastAria), `opening notice preserves 2026-11-25 date label: ${prReturning.toastText}`);
      t.equal(prReturning.modePulse?.active, true, 'returning player receives quiet modePulse with opening notice');
      t.equal(prReturning.hitCells, DAILY_2026_11_25_TUFA, 'returning quiet modePulse marks all 8 real 2026-11-25 tufa cells');
      await saveShot(t, 's411-5-daily-returning-notice');

      // Keyboard aim hides quiet modePulse; Escape restores it cleanly.
      await p.evaluate(() => $('cv').focus());
      await p.keyboard.press('1');
      await t.waitFrames(1);
      const prRetAim = await probeTipBoard(p);
      t.equal([prRetAim.strokeCount, prRetAim.markedCells.length], [0, 0], 'keyboard aim hides returning quiet modePulse');
      await p.keyboard.press('Escape');
      await t.waitFrames(1);
      const prRetBack = await probeTipBoard(p);
      t.equal(prRetBack.hitCells, DAILY_2026_11_25_TUFA, 'canceling keyboard aim restores quiet modePulse');

      if (isMob) await setVp(t, origVp[0], origVp[1]);
    },
  },
  {
    name: 'W2-S4-11 Pause/Resume, freezeFx, toast dismiss, Title exit/resumeSaved, and Replay-tips / Skip-after-Replay lifecycle',
    async run(t) {
      const p = t.page;
      await freshReset(t);

      // 1. Replay tips resets per-mode replay AND Skip after Replay cleanly suppresses Springs/Daily #tip.
      await p.click('#b-classic');
      await t.waitFrames(1);
      await p.evaluate(() => tipEnd(false)); // complete Classic tips naturally -> hints['tips-done']=true
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await t.waitFrames(1);
      t.equal((await probeTipBoard(p)).tip?.modeOnly, true, 'first Daily after Classic shows modeOnly tip');
      await p.evaluate(() => tipEnd(false)); // hints['mode-daily']=true

      // Click "Show tips again" in Settings -> complete Classic -> Daily MUST replay its modeOnly tip!
      await t.game('scene', 'settings');
      await p.click('#b-tips');
      await t.game('newGame', { mode: 'classic' });
      await t.waitFrames(1);
      t.equal((await probeTipBoard(p)).tip?.cur, 'goal', 'Replay tips restarts Classic tips');
      await p.evaluate(() => tipEnd(false));
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await t.waitFrames(1);
      const prDailyReplay = await probeTipBoard(p);
      t.equal([prDailyReplay.tip?.cur, prDailyReplay.tip?.modeOnly], ['goal', true], 'Replay tips also replays Daily first-encounter material cue after Classic');
      t.equal(prDailyReplay.hitCells, DAILY_2026_11_25_TUFA, 'replayed Daily cue marks actual 2026-11-25 tufa');

      // Click "Show tips again" in Help -> open Classic -> click Skip tips -> open Springs (first time) -> Springs MUST NOT pop up #tip, MUST use quiet modePulse + opening toast!
      await t.game('scene', 'help');
      await p.click('#b-tips-help');
      await t.game('newGame', { mode: 'classic' });
      await t.waitFrames(1);
      await p.click('#tip-skip');
      await t.waitFrames(1);
      await t.game('newGame', { mode: 'springs', seed: 19 });
      await t.waitFrames(2);
      const prSpringsAfterSkip = await probeTipBoard(p);
      t.equal(prSpringsAfterSkip.tip, null, 'Skip tips after Replay suppresses Springs #tip overlay');
      t.equal(prSpringsAfterSkip.toastOn, true, 'Springs shows existing opening notice toast after Skip');
      t.equal(prSpringsAfterSkip.modePulse?.active, true, 'Springs shows quiet modePulse vent rings after Skip');
      const spVents = (await t.state()).board.flatMap((v, i) => (v === 8 ? [i] : []));
      t.equal(spVents.length, 4, 'Springs seed 19 spawns 4 real vents');
      t.equal(prSpringsAfterSkip.hitCells, spVents, 'Springs quiet cue marks exact 4 real vent cells');
      t.expect(prSpringsAfterSkip.arcCount >= 8, 'Springs draws circular vent rings (dark casing + aqua ring)');

      // 2. Pause/Resume keeps quiet modePulse paused with the opening toast (does not expire behind Pause!).
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      // Shorten modePulse to 450 ms, pause immediately, wait 600 ms behind Pause, then resume -> must still be active!
      await p.evaluate(() => { startModePulse('daily', 450); });
      await t.waitFrames(1);
      await t.game('act', 'pause');
      const pausedMp = await p.evaluate(() => ({ pausedRem: UI.modePulse?.pausedRem || 0, timer: modePulseTimer }));
      t.expect(pausedMp.pausedRem > 0, `Pause suspends modePulse remaining time (${pausedMp.pausedRem}ms)`);
      t.equal(pausedMp.timer, 0, 'Pause clears live modePulseTimer');
      await p.waitForTimeout(600);
      const stillHeld = await p.evaluate(() => !!UI.modePulse && (UI.modePulse.pausedRem || 0) > 0);
      t.equal(stillHeld, true, 'modePulse does not expire while paused behind Pause dialog');
      await t.game('act', 'resume');
      await t.waitFrames(1);
      const afterResume = await probeTipBoard(p);
      t.equal(afterResume.modePulse?.active, true, 'modePulse resumes cleanly alongside the opening Daily notice');
      t.equal(afterResume.hitCells, DAILY_2026_11_25_TUFA, 'resumed modePulse still marks all 8 2026-11-25 tufa cells');

      // 3. Dismissing the opening Daily toast clears quiet modePulse in lockstep.
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await t.waitFrames(1);
      t.equal((await probeTipBoard(p)).modePulse?.active, true, 'fresh returning Daily starts quiet modePulse before toast dismiss');
      await p.click('#toast');
      await t.waitFrames(1);
      const afterToastDismiss = await probeTipBoard(p);
      t.equal([afterToastDismiss.toastOn, afterToastDismiss.modePulse, afterToastDismiss.strokeCount], [false, null, 0], 'dismissing opening Daily toast clears quiet modePulse');

      // 4. freezeFx protects active modePulse, and exiting to Title clears modePulse (never leaks to Title or resumed saved games).
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await p.evaluate(() => { startModePulse('daily', 300); UI.fxFrozen = performance.now(); });
      await p.waitForTimeout(420);
      const whileFrozen = await p.evaluate(() => !!UI.modePulse);
      t.equal(whileFrozen, true, 'freezeFx prevents modePulseTimer from deleting active modePulse');
      await t.game('act', 'unfreezeFx');
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await t.waitFrames(1);
      await t.game('scene', 'title');
      const onTitle = await p.evaluate(() => ({ mp: UI.modePulse, timer: modePulseTimer }));
      t.equal([onTitle.mp, onTitle.timer], [null, 0], 'exiting to Title clears modePulse and its timer completely');

      // Confirm resuming saved Daily and resumeSaved('springs') both clear any stale modePulse.
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await t.game('act', 'place', 1, 4, 4); // meaningful saved Daily move
      await p.evaluate(() => { saveResume(); startModePulse('daily', 4500); });
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE, resume: true });
      await t.waitFrames(1);
      const afterDailyResume = await p.evaluate(() => ({ mp: UI.modePulse, timer: modePulseTimer, placed: S.placed }));
      t.equal([afterDailyResume.mp, afterDailyResume.timer, afterDailyResume.placed], [null, 0, 1], 'resuming saved Daily clears stale modePulse and restores board');

      await t.game('newGame', { mode: 'springs', seed: 19 });
      await t.game('act', 'place', 0, 0, 0);
      await p.evaluate(() => { saveResume(); startModePulse('springs', 4500); });
      await t.game('act', 'resumeSaved', 'springs');
      await t.waitFrames(1);
      const afterSpringsResume = await p.evaluate(() => ({ mp: UI.modePulse, timer: modePulseTimer, placed: S.placed }));
      t.equal([afterSpringsResume.mp, afterSpringsResume.timer, afterSpringsResume.placed], [null, 0, 1], 'resumeSaved(springs) clears stale modePulse and restores board');
    },
  },
  {
    name: 'W2-S4-11 Reduced motion static Daily 2026-11-25 marks with 0 continuous idle draws and single expiry invalidation',
    async run(t) {
      const p = t.page;
      const isMob = t.viewport === 'mobile';
      const origVp = isMob ? [390, 844] : [1280, 800];
      if (isMob) await setVp(t, 320, 568);

      // 1. Reduced motion: static Daily 2026-11-25 marks with 0 idle draws and single clean expiry invalidation.
      await freshReset(t);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await p.evaluate(() => { startModePulse('daily', 500); dirty = true; });
      await t.waitFrames(2);
      const redDaily = await probeTipBoard(p);
      t.equal([redDaily.reduced, redDaily.modePulse?.active], [true, true], 'reduced motion Daily returning cue active');
      t.equal(redDaily.hitCells, DAILY_2026_11_25_TUFA, 'reduced motion marks exact 8 2026-11-25 tufa cells');
      t.expect(redDaily.maxOverflowPx <= 0.1, `reduced motion brackets stay inside cells at 320px/1280px (overflow=${redDaily.maxOverflowPx}px)`);
      const beforeIdle = await p.evaluate(() => ({ draws: PERF.draws, needs: needsAnim() }));
      t.equal(beforeIdle.needs, false, 'reduced motion Daily modePulse does not spin needsAnim');
      await saveShot(t, 's411-6-daily-reduced-320');
      await p.waitForFunction(() => !UI.modePulse, null, { timeout: 2000 });
      await t.waitFrames(2);
      const afterExp = await p.evaluate(() => ({ draws: PERF.draws, needs: needsAnim() }));
      t.expect(afterExp.draws >= beforeIdle.draws + 1 && afterExp.draws <= beforeIdle.draws + 3, `reduced modePulse expires with single invalidation (${beforeIdle.draws} -> ${afterExp.draws})`);
      t.equal(afterExp.needs, false, 'needsAnim stays false after reduced modePulse expiry');
      await t.waitFrames(12);
      t.equal(await p.evaluate(() => PERF.draws), afterExp.draws, '0 continuous idle draws after reduced modePulse expiry');
      if (isMob) await setVp(t, origVp[0], origVp[1]);
    },
  },
  {
    name: 'W2-S4-11 True static fallback (?art=0) & pattern legibility (relief/high/off) on Daily 2026-11-25, Springs, and Classic',
    url: 'index.html?art=0',
    async run(t) {
      const p = t.page;
      const isMob = t.viewport === 'mobile';
      const origVp = isMob ? [390, 844] : [1280, 800];
      if (isMob) await setVp(t, 320, 568);

      await freshReset(t);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'tipsSeen', false);
      const artInfo = await t.game('act', 'art');
      t.equal([artInfo.on, artInfo.loaded.length], [false, 0], 'true static fallback boots with ART.on=false and 0 decoded WebPs');

      await t.game('newGame', { mode: 'daily', date: DAILY_DATE });
      await t.waitFrames(2);
      for (const pat of ['relief', 'high', 'off']) {
        await t.game('act', 'setting', 'patterns', pat);
        await t.waitFrames(1);
        const fbDaily = await probeTipBoard(p);
        t.equal(fbDaily.artOn, false, `Daily static fallback (${pat}): ART.on=false`);
        t.equal(fbDaily.hitCells, DAILY_2026_11_25_TUFA, `Daily static fallback (${pat}): marks exact 8 2026-11-25 tufa cells`);
        t.equal(fbDaily.rectCount, 0, `Daily static fallback (${pat}): never outlines empty center pool`);
        t.expect(fbDaily.maxOverflowPx <= 0.1, `Daily static fallback (${pat}): casing stays inside cell perimeter (${fbDaily.maxOverflowPx}px)`);
        if (pat === 'high') await saveShot(t, 's411-7-daily-fallback-high');
      }

      // Springs in true static fallback + reduced motion
      await t.game('newGame', { mode: 'springs', seed: 19 });
      await t.waitFrames(2);
      const spVents = (await t.state()).board.flatMap((v, i) => (v === 8 ? [i] : []));
      const fbSprings = await probeTipBoard(p);
      t.equal(fbSprings.hitCells, spVents, 'Springs static fallback marks exact 4 real vents');
      t.expect(fbSprings.arcCount >= 8, 'Springs static fallback renders double-stroke circular vent rings');
      t.expect(fbSprings.maxOverflowPx <= 0.1, `Springs vent rings stay inside cell perimeter at cell=${fbSprings.cell}px (overflow=${fbSprings.maxOverflowPx}px)`);
      await saveShot(t, 's411-8-springs-fallback-reduced');

      // Classic in true static fallback + reduced motion
      await t.game('newGame', { mode: 'classic' });
      await t.waitFrames(2);
      const fbClassic = await probeTipBoard(p);
      t.equal(fbClassic.markedCells, ['center-pool'], 'Classic static fallback keeps center-pool example');
      t.equal(fbClassic.rectCount, 1, 'Classic static fallback draws 1 center-pool outline');
      await saveShot(t, 's411-9-classic-fallback-reduced');

      if (isMob) await setVp(t, origVp[0], origVp[1]);
    },
  },
];
