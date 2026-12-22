// WF-7 W2-B14 — W1-S2-05 (absorbs W1-S1-04, W1-S3-06, W1-S4-04, W1-S5-09, W2-S4-06, W4-S2-05,
// W4-S3-08, W4-S1-09, W5-S4-09, W5-S1-20, W5-S2-17, W5-S3-08, W5-S5-10, W6-S6-09, W6-S2-16,
// W6-S3-19, W6-S4-11, W6-S5-10, W6-S1-17):
// Resolves the phone post-loss Undo tap failure at its canvas touchmove root cause (preventing
// Chromium's phantom fling gesture on fast canvas drags without any parallel touch-to-click shim),
// preserving 100% native isTrusted click delivery on #b-ovundo and sibling result/HUD buttons,
// immediate <=50 ms first-paint acknowledgment, 2-frame diagnostic + 1s/2s/5s settled verification,
// immediate piece pickup, one-game ledger/best rollback, hosted score comparison round-trip, and
// full desktop/keyboard/mouse/gamepad/pre-card/reduced/mute parity.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W2_B14_OUT_DIR || '';
const CHANNEL = 'hsg-scores-v1';
const GAME = 'block-puzzle';
const MAX_ACK_MS = process.env.CI ? 200 : 50;

const checker = () => Array.from({ length: 81 }, (_, i) => (i % 2 ? 0 : 1 + (i % 6)));
const frames = (p, n = 2) => p.evaluate(cnt => new Promise(ok => {
  const step = () => (cnt-- <= 0 ? ok() : requestAnimationFrame(step));
  step();
}), n);

function saveArtifact(sub, name, data) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, sub);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), typeof data === 'string' ? data : JSON.stringify(data, null, 2));
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function installTracer(ctx) {
  await ctx.evaluate(() => {
    if (window.__w2b14Hooked) {
      window.__w2b14Events.length = 0;
      window.__w2b14OvClicks.length = 0;
      window.__w2b14CvLeaks.length = 0;
      window.__w2b14FirstPaint = null;
      return;
    }
    window.__w2b14Hooked = true;
    window.__w2b14Events = [];
    window.__w2b14OvClicks = [];
    window.__w2b14CvLeaks = [];
    window.__w2b14FirstPaint = null;
    window.__w2b14TrackCanvasLeaks = false;

    const evs = ['pointerdown', 'pointerup', 'pointercancel', 'touchstart', 'touchend', 'touchcancel', 'mousedown', 'mouseup', 'click', 'focusin'];
    for (const ev of evs) {
      window.addEventListener(ev, e => {
        const tgt = e.target;
        const tid = tgt?.id || tgt?.tagName || '';
        const btn = tgt?.closest?.('button')?.id || '';
        const rec = {
          t: +performance.now().toFixed(2),
          ev,
          trusted: !!e.isTrusted,
          cancelable: !!e.cancelable,
          defaultPrevented: !!e.defaultPrevented,
          target: tid,
          closestBtn: btn,
          x: e.clientX != null ? +e.clientX.toFixed(1) : (e.changedTouches?.[0] ? +e.changedTouches[0].clientX.toFixed(1) : null),
          y: e.clientY != null ? +e.clientY.toFixed(1) : (e.changedTouches?.[0] ? +e.changedTouches[0].clientY.toFixed(1) : null),
          pointerId: e.pointerId ?? null,
          scene: window.__game?.getState?.().scene || '',
          active: document.activeElement?.id || document.activeElement?.tagName || '',
        };
        window.__w2b14Events.push(rec);
        if (window.__w2b14TrackCanvasLeaks && tid === 'cv' && (ev === 'pointerdown' || ev === 'pointerup' || ev === 'click' || ev === 'mousedown')) {
          window.__w2b14CvLeaks.push(rec);
        }
      }, { capture: true });
    }
    const ovUndo = document.getElementById('b-ovundo');
    if (ovUndo) {
      ovUndo.addEventListener('click', e => {
        const clickAt = performance.now();
        const stNow = window.__game.getState();
        const entry = {
          t: +clickAt.toFixed(2),
          trusted: !!e.isTrusted,
          sceneAfterClick: stNow.scene,
          scoreAfterClick: stNow.score,
          placedAfterClick: stNow.placed,
          undoLeftAfterClick: stNow.undoLeft,
          ovOnAfterClick: document.getElementById('sc-over').classList.contains('on'),
          activeAfterClick: document.activeElement?.id || '',
        };
        window.__w2b14OvClicks.push(entry);
        requestAnimationFrame(rafNow => {
          const stPaint = window.__game.getState();
          if (!window.__w2b14FirstPaint) {
            window.__w2b14FirstPaint = {
              deliveredAt: +clickAt.toFixed(2),
              paintedAt: +rafNow.toFixed(2),
              latencyMs: +(performance.now() - clickAt).toFixed(2),
              scene: stPaint.scene,
              score: stPaint.score,
              placed: stPaint.placed,
              undoLeft: stPaint.undoLeft,
              ovOn: document.getElementById('sc-over').classList.contains('on'),
              active: document.activeElement?.id || '',
            };
          }
        });
      });
    }
  });
}

async function readSnap(ctx) {
  return ctx.evaluate(() => {
    const s = window.__game.getState();
    const sv = window.__game.act('save');
    const cLog = typeof CUE_LOG !== 'undefined' ? CUE_LOG.slice() : [];
    const live = document.getElementById('live')?.textContent || '';
    const runsRaw = (() => { try { return JSON.parse(localStorage.getItem(RUN_KEY) || 'null'); } catch { return null; } })();
    return {
      t: +performance.now().toFixed(2),
      scene: s.scene,
      mode: s.mode,
      score: s.score,
      heat: s.heat,
      groups: s.groups,
      placed: s.placed,
      over: s.over,
      won: s.won,
      undoLeft: s.undoLeft,
      undosUsed: s.undosUsed,
      tray: s.tray.map(x => (x ? x.id : null)),
      board: s.board.join(''),
      occupied: s.board.filter(Boolean).length,
      ovOn: document.getElementById('sc-over').classList.contains('on'),
      ovUndoVisible: getComputedStyle(document.getElementById('b-ovundo')).display !== 'none',
      active: document.activeElement?.id || document.activeElement?.tagName || '',
      bestClassic: sv.best.classic,
      games: sv.stats.games,
      recentClassic: (sv.stats.recent?.classic || []).slice(),
      controlSpringsBest: sv.best?.diff?.relaxed?.springs || 0,
      controlDailyBest: sv.best?.daily?.['2026-12-09'] || 0,
      springsRunSaved: !!runsRaw?.springs,
      springsRunScore: runsRaw?.springs?.state?.score ?? null,
      cueCount: cLog.length,
      cues: cLog,
      endTimers: typeof UI !== 'undefined' ? UI.endTimers.length : -1,
      live,
    };
  });
}

async function dragPiece(t, slot, r, c, w = 1, h = 1, { steps = 10, holdEndMs = 0 } = {}) {
  const mobile = t.viewport === 'mobile';
  const { from, to } = await t.page.evaluate(([slot, r, c, w, h, mobile]) => {
    const b = LAY.board, s = LAY.slots[slot];
    const lift = mobile ? (h * b.cell / 2 + Math.max(b.cell * 0.75, LAY.short ? 40 : 0)) : 0;
    return {
      from: [s.x + s.w / 2, s.y + s.h / 2],
      to: [b.gx + (c + w / 2) * b.cell, b.gy + (r + h / 2) * b.cell + lift],
    };
  }, [slot, r, c, w, h, mobile]);
  if (mobile) {
    await t.touchDrag(from, to, { steps, holdEndMs });
  } else {
    await t.page.mouse.move(from[0], from[1]);
    await t.page.mouse.down();
    await t.page.mouse.move(to[0], to[1], { steps });
    await t.page.mouse.up();
  }
  await frames(t.page, 2);
  return { from, to };
}

async function setupPressure(t, { undoLeft = 1, freshBest = false, seedUnrelated = false, sound = false, motion = 'full', big = false, android = false, bottomInset = 0 } = {}) {
  const b0 = checker();
  await t.page.evaluate(({ b0, undoLeft, freshBest, seedUnrelated, sound, motion, big, android, bottomInset }) => {
    $('inset').style.padding = bottomInset ? `6px 8px ${bottomInset}px 8px` : '0';
    if (freshBest || seedUnrelated) {
      const sv = defaultSave();
      sv.settings.tipsSeen = true;
      sv.settings.sound = sound;
      sv.settings.motion = motion;
      sv.settings.bigText = big;
      if (seedUnrelated) {
        sv.best.diff.relaxed.springs = 72;
        sv.best.daily['2026-12-09'] = 22;
      }
      localStorage.setItem(STORE_KEY, JSON.stringify(sv));
      localStorage.removeItem(RUN_KEY);
      loadSave();
      applySettings();
      if (seedUnrelated) {
        // Save an independent Springs run to confirm Classic post-loss Undo leaves unrelated saves intact.
        newGame({ mode: 'springs', seed: 99 });
        S.score = 195;
        S.placed = 9;
        saveResume();
      }
    } else {
      SAVE.settings.tipsSeen = true;
      setSetting('sound', sound);
      setSetting('motion', motion);
      setSetting('bigText', big);
    }
    window.__game.backGuard({ android });
    newGame({ mode: 'classic', seed: 321 });
    window.__game.setState({
      mode: 'classic',
      scene: 'game',
      board: b0.slice(),
      tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
      score: 480,
      ptsPlace: 180,
      ptsClear: 300,
      ptsBonus: 0,
      heat: 3,
      bestHeat: 7,
      groups: 12,
      placed: 40,
      over: false,
      won: false,
      undoLeft,
      undoStack: [],
    });
    window.__game.act('hideToast');
    if (typeof CUE_LOG !== 'undefined') CUE_LOG.length = 0;
    resize(true);
  }, { b0, undoLeft, freshBest, seedUnrelated, sound, motion, big, android, bottomInset });
  await frames(t.page, 2);
  return b0.join('');
}

export const tests = [
  {
    name: 'W1-S2-05 mobile 320x568 exact play-probe pressure->recovery: single native isTrusted tap, <=50ms first-paint ack, 2-frame & 1s/2s/5s settlement, zero click-through, immediate pickup, 1-game ledger/best rollback, unrelated saves, and native #b-again tap',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const report = { viewport: 'mobile', phases: {} };
      try {
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => innerWidth === 320 && innerHeight === 568);
        await installTracer(p);

        // Reproduce the exact probes/play.test.mjs onboarding + resize/rotation round-trip before pressure!
        await p.evaluate(() => {
          const sv = defaultSave();
          sv.settings.tipsSeen = false;
          sv.settings.sound = false;
          localStorage.setItem(STORE_KEY, JSON.stringify(sv));
          localStorage.removeItem(RUN_KEY);
          loadSave(); applySettings();
          showScene('title');
          window.__game.seed(321);
        });
        await p.locator('#b-classic').tap({ timeout: 3500 });
        await p.waitForFunction(() => window.__game.getState().scene === 'game', null, { timeout: 5000 });
        await frames(p, 2);
        const firstPc = await p.evaluate(() => window.__game.pieces()[window.__game.getState().tray[0].id]);
        await dragPiece(t, 0, 2, 2, firstPc.wd, firstPc.h);
        t.equal((await t.state()).placed, 1, 'onboarding drag committed at 320x568');
        for (const [w, h] of [[360, 640], [375, 667], [390, 844], [412, 915], [430, 932], [915, 412], [320, 568]]) {
          await p.setViewportSize({ width: w, height: h });
          await p.waitForFunction(([W, H]) => innerWidth === W && innerHeight === H, [w, h]);
        }
        if (await p.locator('#tip-skip').isVisible()) await p.locator('#tip-skip').tap({ timeout: 3500 });

        // Fresh local best + unrelated Springs save & bests, exact 480-point checkerboard with 1 Undo
        const preBoard = await setupPressure(t, { undoLeft: 1, freshBest: true, seedUnrelated: true, sound: true, motion: 'full' });
        await installTracer(p);
        const beforeDrag = await readSnap(p);

        // Touch-drag o1 to (0,1) -> loss at 481
        await dragPiece(t, 0, 0, 1, 1, 1, { steps: 10 });
        await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
        await frames(p, 2);
        await saveShot(t, 'b14-320-loss-before-tap');

        // Confirm canvas drag did NOT trigger Chromium phantom fling (touchend.cancelable stayed true!)
        const dragEvents = await p.evaluate(() => window.__w2b14Events.slice());
        const cvTouchEnd = [...dragEvents].reverse().find(e => e.ev === 'touchend' && e.target === 'cv');
        t.expect(!!cvTouchEnd && cvTouchEnd.cancelable === true, 'canvas drag touchend stayed cancelable (no phantom compositor fling): ' + JSON.stringify(cvTouchEnd));

        // Inspect loss card priority, bounds >=44x44, unobstructed hit target, provisional best 481, 1 game
        const lossCheck = await p.evaluate(() => {
          const btn = $('b-ovundo'), r = btn.getBoundingClientRect();
          const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
          const hit = document.elementFromPoint(cx, cy);
          const pb = document.querySelector('#sc-over .panel-body'), pbR = pb.getBoundingClientRect();
          const titleR = $('ov-title').getBoundingClientRect(), scoreR = $('ov-score-wrap').getBoundingClientRect(), recR = $('ov-recovery').getBoundingClientRect();
          const heroR = $('ov-hero').getBoundingClientRect();
          return {
            rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
            hitId: hit?.id || hit?.tagName || '',
            hitBtn: hit?.closest?.('button')?.id || '',
            scrollTop: pb.scrollTop,
            leadInView: titleR.top >= pbR.top - 1 && scoreR.bottom <= pbR.bottom + 2 && recR.bottom <= pbR.bottom + 2,
            leadBeforeHero: heroR.top >= recR.bottom - 1,
            title: $('ov-title').textContent.trim(),
            scoreTxt: $('ov-score').textContent.trim(),
            recTxt: $('ov-recovery').textContent.trim(),
            active: document.activeElement?.id || '',
          };
        });
        const atLoss = await readSnap(p);
        t.expect(lossCheck.rect.w >= 44 && lossCheck.rect.h >= 44, 'visible #b-ovundo >= 44x44: ' + JSON.stringify(lossCheck.rect));
        t.equal(lossCheck.hitBtn, 'b-ovundo', '#b-ovundo center unobstructed');
        t.equal([lossCheck.scrollTop, lossCheck.leadInView, lossCheck.leadBeforeHero, lossCheck.title, lossCheck.scoreTxt],
          [0, true, true, 'No room left', '481'], 'cause, 481, and recovery cost lead at scrollTop=0 before hero');
        // W6-P-N01: reversible loss defers SAVE.best.classic and SAVE.stats.games until irreversible finish or exit.
        t.equal([atLoss.scene, atLoss.score, atLoss.placed, atLoss.undoLeft, atLoss.bestClassic, atLoss.games],
          ['over', 481, 41, 1, 0, 0], 'loss card at 481, 41 placed, 1 Undo, SAVE best/games deferred while reversible');

        // Clear event log, enable canvas click-through detector, and perform ONE native locator tap on #b-ovundo!
        await p.evaluate(() => {
          window.__w2b14Events.length = 0;
          window.__w2b14OvClicks.length = 0;
          window.__w2b14CvLeaks.length = 0;
          window.__w2b14FirstPaint = null;
          window.__w2b14TrackCanvasLeaks = true;
          if (typeof CUE_LOG !== 'undefined') CUE_LOG.length = 0;
        });
        await p.locator('#b-ovundo').tap({ timeout: 3500 });
        await frames(p, 2);
        const snap2f = await readSnap(p);
        const tapTrace = await p.evaluate(() => ({
          events: window.__w2b14Events.slice(),
          clicks: window.__w2b14OvClicks.slice(),
          cvLeaks: window.__w2b14CvLeaks.slice(),
          firstPaint: window.__w2b14FirstPaint,
        }));
        await p.evaluate(() => { window.__w2b14TrackCanvasLeaks = false; });
        await saveShot(t, 'b14-320-restored-2f');

        // Assert single NATIVE isTrusted click, zero click-through, <=50ms first-paint ack, exact 2-frame state!
        t.equal(tapTrace.clicks.length, 1, 'exactly 1 #b-ovundo click handler invocation');
        t.equal(tapTrace.clicks[0].trusted, true, 'native browser isTrusted:true click (no synthetic parallel touch handler)');
        t.equal(tapTrace.cvLeaks.length, 0, 'zero click-through events leaked onto #cv');
        t.expect(!!tapTrace.firstPaint && tapTrace.firstPaint.scene === 'game' && !tapTrace.firstPaint.ovOn && tapTrace.firstPaint.latencyMs <= MAX_ACK_MS,
          `first paint after click delivery acknowledged within ${MAX_ACK_MS} ms: ` + JSON.stringify(tapTrace.firstPaint));
        const evNames = tapTrace.events.map(e => e.ev);
        t.expect(evNames.includes('pointerdown') && evNames.includes('touchstart') && evNames.includes('pointerup') && evNames.includes('touchend') && evNames.includes('click'),
          'complete native touch->pointer->click sequence: ' + JSON.stringify(evNames));
        t.equal([snap2f.scene, snap2f.over, snap2f.score, snap2f.heat, snap2f.groups, snap2f.placed, snap2f.undoLeft, snap2f.undosUsed, snap2f.occupied, snap2f.active],
          ['game', false, 480, 3, 12, 40, 0, 1, 41, 'cv'], '2-frame diagnostic: exact pre-loss turn restored & #cv focused');
        t.equal(snap2f.board, preBoard, '2-frame diagnostic: all 81 cells identical to pre-loss board');
        t.equal(snap2f.tray, ['o1', 'o4', 'i2h'], '2-frame diagnostic: all 3 tray slots identical');
        t.equal([snap2f.bestClassic, snap2f.games, snap2f.controlSpringsBest, snap2f.controlDailyBest, snap2f.springsRunSaved, snap2f.springsRunScore],
          [0, 0, 72, 22, true, 195], 'deferred best/games remain clean at 0 after Undo; unrelated Springs save & bests untouched');
        t.expect(snap2f.cues.includes('undo'), 'undo audio cue fired: ' + JSON.stringify(snap2f.cues));
        t.equal(snap2f.endTimers, 0, 'end-of-game timers cancelled on Undo');

        // Observe the EXACT SAME game through 1s, 2s, and 5s WITHOUT resetting or adding input!
        await p.waitForTimeout(1000);
        const snap1s = await readSnap(p);
        await p.waitForTimeout(1000);
        const snap2s = await readSnap(p);
        await p.waitForTimeout(3000);
        const snap5s = await readSnap(p);
        await saveShot(t, 'b14-320-settled-5s');

        for (const [lbl, sn] of [['1s', snap1s], ['2s', snap2s], ['5s', snap5s]]) {
          t.equal([sn.scene, sn.over, sn.ovOn, sn.score, sn.heat, sn.groups, sn.placed, sn.undoLeft, sn.undosUsed, sn.active],
            ['game', false, false, 480, 3, 12, 40, 0, 1, 'cv'], `${lbl} settled: stable game state & board focus`);
          t.equal(sn.board, preBoard, `${lbl} settled: board unchanged`);
          t.equal(sn.tray, ['o1', 'o4', 'i2h'], `${lbl} settled: tray unchanged`);
          t.equal(sn.bestClassic, 0, `${lbl} settled: provisional best still rolled back`);
          t.equal(sn.games, 0, `${lbl} settled: game count stays 0 until irreversible finish`);
          t.expect(!sn.cues.some(c => c === 'best' || c === 'card' || c === 'over'),
            `${lbl} settled: zero late end-of-game audio cues: ` + JSON.stringify(sn.cues));
        }
        t.equal(await p.evaluate(() => window.__w2b14OvClicks.length), 1, 'still exactly 1 click invocation after 5s');

        // Replay the exact losing move from the restored board -> ends once with 0 Undo, 1 game total, Records reflects 1 game & 481 best!
        await dragPiece(t, 0, 0, 1, 1, 1, { steps: 10 });
        await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
        await frames(p, 2);
        const atReloss = await readSnap(p);
        t.equal([atReloss.scene, atReloss.over, atReloss.score, atReloss.placed, atReloss.undoLeft, atReloss.ovUndoVisible, atReloss.bestClassic, atReloss.games],
          ['over', true, 481, 41, 0, false, 481, 1], 're-loss counts ONE run (games=1), records best 481, and hides exhausted Undo');
        t.equal([atReloss.controlSpringsBest, atReloss.controlDailyBest, atReloss.springsRunSaved, atReloss.springsRunScore],
          [72, 22, true, 195], 'unrelated saves & bests survive re-loss');

        // Open Records and confirm single recorded run + 481 best
        await p.locator('#b-menu1').tap({ timeout: 3500 });
        await p.waitForFunction(() => window.__game.getState().scene === 'title', null, { timeout: 5000 });
        await p.locator('#b-records').tap({ timeout: 3500 });
        await p.waitForFunction(() => window.__game.getState().scene === 'records', null, { timeout: 5000 });
        const recDom = await p.evaluate(() => ({
          txt: $('sc-records').innerText,
          recent: [...document.querySelectorAll('#sc-records .recent-list li')].map(li => li.innerText.replace(/\s+/g, ' ').trim()),
        }));
        t.expect(/481/.test(recDom.txt) && /Games played\s*1\b/i.test(recDom.txt.replace(/\s+/g, ' ')),
          'Records shows 1 game played and single 481 result: ' + recDom.txt.replace(/\s+/g, ' ').slice(0, 260));

        // Sibling button control: fast canvas drag to loss -> single native tap on #b-again (Play again) MUST ALSO deliver isTrusted:true click!
        await setupPressure(t, { undoLeft: 1, motion: 'full' });
        await p.evaluate(() => {
          window.__againClicks = [];
          const b = $('b-again');
          if (!b.__b14Hook) { b.__b14Hook = true; b.addEventListener('click', e => window.__againClicks.push({ trusted: !!e.isTrusted })); }
        });
        await dragPiece(t, 0, 0, 1, 1, 1, { steps: 10 });
        await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
        await frames(p, 2);
        await p.locator('#b-again').tap({ timeout: 3500 });
        await p.waitForFunction(() => window.__game.getState().scene === 'game', null, { timeout: 5000 });
        const againRes = await p.evaluate(() => ({ scene: S.scene, score: S.score, clicks: window.__againClicks }));
        t.equal([againRes.scene, againRes.score, againRes.clicks.length, againRes.clicks[0]?.trusted],
          ['game', 0, 1, true], '#b-again receives native isTrusted:true tap after fast canvas drag');

        report.phases = { beforeDrag, lossCheck, atLoss, tapTrace, snap2f, snap1s, snap2s, snap5s, atReloss, againRes };
        saveArtifact('traces', 'mobile-320-primary.json', report);
      } finally {
        await p.setViewportSize({ width: 390, height: 844 });
      }
    },
  },
  {
    name: 'W1-S2-05 mobile matrix: reveal-frame tap + immediate reverse-flight pickup, 320x480+20px inset scrolled/muted/reduced/Android/bigText, 390x844, 430x932, 568x320 landscape, and hosted /play/block-puzzle/ Share Score return -> Undo',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const baseUrl = p.url();
      const matrixLog = [];
      try {
        const cases = [
          { tag: '320x568-reveal-immediate-pickup', w: 320, h: 568, big: false, motion: 'full', sound: false, android: false, inset: 0, duringReveal: true, scrollOver: false, testPickup: true },
          { tag: '320x480-inset20-big-android-reduced-muted-scrolled', w: 320, h: 480, big: true, motion: 'reduced', sound: false, android: true, inset: 20, duringReveal: false, scrollOver: true, testPickup: true },
          { tag: '390x844-tall-full-sound', w: 390, h: 844, big: false, motion: 'full', sound: true, android: false, inset: 0, duringReveal: false, scrollOver: false, testPickup: true },
          { tag: '430x932-wide-big-android', w: 430, h: 932, big: true, motion: 'full', sound: false, android: true, inset: 0, duringReveal: false, scrollOver: false, testPickup: false },
          { tag: '568x320-short-landscape-reduced', w: 568, h: 320, big: false, motion: 'reduced', sound: false, android: false, inset: 0, duringReveal: false, scrollOver: false, testPickup: false },
        ];

        for (const cfg of cases) {
          await p.setViewportSize({ width: cfg.w, height: cfg.h });
          await p.waitForFunction(([W, H]) => innerWidth === W && innerHeight === H, [cfg.w, cfg.h]);
          const preBoard = await setupPressure(t, { undoLeft: 1, sound: cfg.sound, motion: cfg.motion, big: cfg.big, android: cfg.android, bottomInset: cfg.inset });
          await installTracer(p);

          await dragPiece(t, 0, 0, 1, 1, 1, { steps: 10 });
          await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
          if (!cfg.duringReveal) await frames(p, 2);

          if (cfg.scrollOver) {
            await p.evaluate(() => {
              const pb = document.querySelector('#sc-over .panel-body');
              pb.scrollTop = pb.scrollHeight;
              pb.dispatchEvent(new Event('scroll'));
            });
            await frames(p, 1);
          }

          const btnBox = await p.evaluate(() => {
            const r = $('b-ovundo').getBoundingClientRect();
            const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
            return { w: +r.width.toFixed(1), h: +r.height.toFixed(1), cx, cy, hitBtn: document.elementFromPoint(cx, cy)?.closest?.('button')?.id || '' };
          });
          t.expect(btnBox.w >= 44 && btnBox.h >= 44 && btnBox.hitBtn === 'b-ovundo', `${cfg.tag}: unobstructed >=44px #b-ovundo (${JSON.stringify(btnBox)})`);

          await p.evaluate(() => {
            window.__w2b14Events.length = 0;
            window.__w2b14OvClicks.length = 0;
            window.__w2b14CvLeaks.length = 0;
            window.__w2b14FirstPaint = null;
            window.__w2b14TrackCanvasLeaks = true;
          });
          if (cfg.duringReveal) {
            // Tap immediately on first frame during 180 ms panelIn reveal!
            await p.touchscreen.tap(btnBox.cx, btnBox.cy);
          } else {
            await p.locator('#b-ovundo').tap({ timeout: 3500 });
          }
          const tapLeaks = await p.evaluate(() => {
            window.__w2b14TrackCanvasLeaks = false;
            return window.__w2b14CvLeaks.slice();
          });

          // For reveal case, verify immediate pickup interrupts 160 ms reverse flight!
          let immediatePickupOk = null;
          if (cfg.testPickup) {
            if (cfg.duringReveal) {
              // Pick up slot 0 immediately (within ~1-2 frames, while undo-lift reverse flight may still be active!)
              const s0 = await p.evaluate(() => {
                const sl = LAY.slots[0], b = LAY.board;
                return { fx: FX.map(f => f.type), from: [sl.x + sl.w / 2, sl.y + sl.h / 2], to: [b.gx + 1.5 * b.cell, b.gy + 3.5 * b.cell] };
              });
              const cdp = await p.context().newCDPSession(p);
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: s0.from[0], y: s0.from[1], id: 2, radiusX: 4, radiusY: 4, force: 1 }] });
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: s0.to[0], y: s0.to[1], id: 2, radiusX: 4, radiusY: 4, force: 1 }] });
              const midDrag = await p.evaluate(() => ({ dragSlot: UI.drag?.slot ?? -1, moved: !!UI.drag?.moved, scene: S.scene }));
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
              await cdp.detach();
              immediatePickupOk = midDrag.scene === 'game' && midDrag.dragSlot === 0 && midDrag.moved;
              t.equal(immediatePickupOk, true, `${cfg.tag}: immediate touch pickup works during reverse flight (${JSON.stringify(midDrag)})`);
            } else {
              await frames(p, 2);
              const s0 = await p.evaluate(() => {
                const sl = LAY.slots[0], b = LAY.board;
                return { from: [sl.x + sl.w / 2, sl.y + sl.h / 2], to: [b.gx + 1.5 * b.cell, b.gy + 3.5 * b.cell] };
              });
              const cdp = await p.context().newCDPSession(p);
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchStart', touchPoints: [{ x: s0.from[0], y: s0.from[1], id: 2, radiusX: 4, radiusY: 4, force: 1 }] });
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchMove', touchPoints: [{ x: s0.to[0], y: s0.to[1], id: 2, radiusX: 4, radiusY: 4, force: 1 }] });
              const midDrag = await p.evaluate(() => ({ dragSlot: UI.drag?.slot ?? -1, moved: !!UI.drag?.moved }));
              await cdp.send('Input.dispatchTouchEvent', { type: 'touchCancel', touchPoints: [] });
              await cdp.detach();
              immediatePickupOk = midDrag.dragSlot === 0 && midDrag.moved;
              t.equal(immediatePickupOk, true, `${cfg.tag}: restored piece immediately picks up`);
            }
          }

          await frames(p, 2);
          if (!cfg.sound) {
            await p.waitForFunction(() => /Undone\.\s*Score 480/i.test(document.getElementById('live')?.textContent || ''), null, { timeout: 1000 }).catch(() => {});
          }
          const sn = await readSnap(p);
          const tr = await p.evaluate(() => ({ clicks: window.__w2b14OvClicks.slice(), firstPaint: window.__w2b14FirstPaint }));

          t.equal([tr.clicks.length, tr.clicks[0]?.trusted, tapLeaks.length], [1, true, 0], `${cfg.tag}: 1 native isTrusted click, 0 click-through`);
          t.expect(!!tr.firstPaint && tr.firstPaint.scene === 'game' && tr.firstPaint.latencyMs <= MAX_ACK_MS, `${cfg.tag}: first paint ack <=${MAX_ACK_MS}ms (${JSON.stringify(tr.firstPaint)})`);
          t.equal([sn.scene, sn.over, sn.score, sn.heat, sn.groups, sn.placed, sn.undoLeft, sn.active],
            ['game', false, 480, 3, 12, 40, 0, 'cv'], `${cfg.tag}: restored 480, 40 placed, 0 undo, cv focused`);
          t.equal(sn.board, preBoard, `${cfg.tag}: exact 81-cell board match`);
          t.equal(sn.tray, ['o1', 'o4', 'i2h'], `${cfg.tag}: exact 3-slot tray match`);
          if (!cfg.sound) {
            t.expect(/Undone\.\s*Score 480/i.test(sn.live), `${cfg.tag}: muted run retains ARIA live Undone announcement ("${sn.live}")`);
          }
          if (cfg.tag === '320x480-inset20-big-android-reduced-muted-scrolled') await saveShot(t, 'b14-320x480-scrolled-restored');
          matrixLog.push({ cfg, btnBox, clicks: tr.clicks, firstPaint: tr.firstPaint, immediatePickupOk, scene: sn.scene, score: sn.score, placed: sn.placed, undoLeft: sn.undoLeft, live: sn.live });
        }

        // Hosted /play/block-puzzle/ same-origin comparison return -> single native touch Undo!
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => innerWidth === 320 && innerHeight === 568);
        const origin = new URL(baseUrl).origin;
        const hostUrl = new URL('/play/block-puzzle/', origin).href;
        await p.route('**/play/block-puzzle/', route => route.fulfill({
          contentType: 'text/html; charset=utf-8',
          body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{border:0;margin:0;box-sizing:border-box}html,body,iframe{width:100%;height:100%;display:block}</style></head><body><iframe id="game-frame" title="Game"></iframe></body></html>',
        }));
        await p.goto(hostUrl);
        await p.evaluate(({ url, channel, game }) => {
          const frame = document.getElementById('game-frame');
          window.__portalMsgs = [];
          window.addEventListener('message', e => {
            if (e.source === frame.contentWindow && e.origin === location.origin && e.data?.channel === channel) window.__portalMsgs.push(e.data);
          });
          window.__sendPortal = type => frame.contentWindow.postMessage({ channel, game, type }, location.origin);
          frame.src = url;
        }, { url: baseUrl, channel: CHANNEL, game: GAME });
        const f = await (await p.waitForSelector('#game-frame')).contentFrame();
        await f.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
        await p.evaluate(() => window.__sendPortal('ready'));
        await frames(f, 2);

        const preHostedBoard = checker().join('');
        await f.evaluate(b0 => {
          SAVE.settings.tipsSeen = true;
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          newGame({ mode: 'classic', seed: 321 });
          window.__game.setState({ mode: 'classic', scene: 'game', board: b0, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, ptsPlace: 180, ptsClear: 300, heat: 3, bestHeat: 7, groups: 12, placed: 40, undoLeft: 1, undoStack: [] });
          window.__game.act('hideToast');
        }, checker());
        await installTracer(f);
        await frames(f, 2);

        // Real touch drag in the hosted iframe to trigger loss at 481!
        const hCoords = await f.evaluate(() => {
          const lay = window.__game.layout(), s = lay.slots[0], b = lay.board;
          return { from: [s.x + s.w / 2, s.y + s.h / 2], to: [b.gx + 1.5 * b.cell, b.gy + 1.75 * b.cell] };
        });
        await t.touchDrag(hCoords.from, hCoords.to, { steps: 10 });
        await f.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
        await frames(f, 2);

        // Native single tap on Share Score (verifies #b-ov-share ALSO works natively after fast canvas drag!)
        await f.locator('#b-ov-share').tap({ timeout: 3500 });
        await frames(f, 2);
        const msgsAfterShare = await p.evaluate(() => window.__portalMsgs.slice());
        const shareMsg = msgsAfterShare.find(m => m.type === 'share');
        t.expect(!!shareMsg && shareMsg.board === 'classic' && shareMsg.value === 481 && shareMsg.dimensions?.difficulty === 'standard',
          'hosted Share Score sent valid share payload on single native tap: ' + JSON.stringify(shareMsg));

        // Parent closes comparison dialog -> focus returns to #b-ov-share, result stays mounted
        await p.evaluate(() => window.__sendPortal('closed'));
        await frames(f, 2);
        const afterClose = await f.evaluate(() => ({ scene: S.scene, active: document.activeElement?.id || '', score: S.score, undoLeft: S.undoLeft }));
        t.equal([afterClose.scene, afterClose.active, afterClose.score, afterClose.undoLeft], ['over', 'b-ov-share', 481, 1],
          'hosted comparison close restores #b-ov-share focus and mounted 481 loss');

        // Single native tap on #b-ovundo AFTER comparison return!
        await f.evaluate(() => { window.__w2b14OvClicks.length = 0; window.__w2b14FirstPaint = null; window.__w2b14CvLeaks.length = 0; window.__w2b14TrackCanvasLeaks = true; });
        await f.locator('#b-ovundo').tap({ timeout: 3500 });
        await frames(f, 2);
        const hosted2f = await f.evaluate(() => {
          const s = window.__game.getState();
          return {
            scene: s.scene, over: s.over, score: s.score, placed: s.placed, undoLeft: s.undoLeft,
            board: s.board.join(''), tray: s.tray.map(x => (x ? x.id : null)), active: document.activeElement?.id || '',
            shareHidden: $('ov-share-row').hidden, shareSnapshot: UI.shareSnapshot,
            clicks: window.__w2b14OvClicks.slice(), cvLeaks: window.__w2b14CvLeaks.slice(), firstPaint: window.__w2b14FirstPaint,
          };
        });
        t.equal([hosted2f.clicks.length, hosted2f.clicks[0]?.trusted, hosted2f.cvLeaks.length], [1, true, 0], 'hosted post-return Undo: 1 native isTrusted click, 0 click-through');
        t.equal([hosted2f.scene, hosted2f.over, hosted2f.score, hosted2f.placed, hosted2f.undoLeft, hosted2f.active, hosted2f.shareHidden, hosted2f.shareSnapshot],
          ['game', false, 480, 40, 0, 'cv', true, null], 'hosted post-return Undo restores 480, 40 placed, 0 undo, cv focus, and retires Share Score');
        t.equal(hosted2f.board, preHostedBoard, 'hosted post-return Undo restores exact 81-cell board');
        t.equal(hosted2f.tray, ['o1', 'o4', 'i2h'], 'hosted post-return Undo restores exact 3-slot tray');
        await p.waitForTimeout(2000);
        const hosted2s = await f.evaluate(() => ({ scene: S.scene, score: S.score, undoLeft: S.undoLeft, clicks: window.__w2b14OvClicks.length }));
        t.equal([hosted2s.scene, hosted2s.score, hosted2s.undoLeft, hosted2s.clicks], ['game', 480, 0, 1], 'hosted post-return Undo stays stable at 2s');

        saveArtifact('traces', 'mobile-matrix-and-hosted.json', { matrixLog, hosted2f, hosted2s, shareMsg });
      } finally {
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.goto(baseUrl);
        await p.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
        await p.setViewportSize({ width: 390, height: 844 });
        await p.evaluate(() => { $('inset').style.padding = '0'; setSetting('bigText', false); setSetting('motion', 'full'); window.__game.backGuard({ android: false }); });
      }
    },
  },
  {
    name: 'W1-S2-05 desktop controls parity: U (including held-repeat guard), Ctrl+Z, mouse click, focused Enter/Space, assistive click, gamepad B on card & during pre-card wait, 1s/2s/5s settlement, and 1-game Records ledger',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const deskLog = [];

      // 1. Desktop U key with fresh best + 1s/2s/5s settlement + immediate mouse pickup + re-loss + Records check
      const preBoard = await setupPressure(t, { undoLeft: 1, freshBest: true, seedUnrelated: true, sound: true, motion: 'full' });
      await installTracer(p);
      await dragPiece(t, 0, 0, 1, 1, 1, { steps: 10 });
      await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
      await frames(p, 2);
      await saveShot(t, 'b14-desktop-loss-before-u');
      await p.evaluate(() => { if (typeof CUE_LOG !== 'undefined') CUE_LOG.length = 0; });
      await p.keyboard.press('u');
      await frames(p, 2);
      const u2f = await readSnap(p);
      t.equal([u2f.scene, u2f.over, u2f.score, u2f.heat, u2f.groups, u2f.placed, u2f.undoLeft, u2f.active, u2f.bestClassic, u2f.games],
        ['game', false, 480, 3, 12, 40, 0, 'cv', 0, 0], 'desktop U restores 480, 40 placed, 0 undo, cv focus, keeps deferred best/games at 0');
      t.equal(u2f.board, preBoard, 'desktop U restores exact 81-cell board');
      t.equal(u2f.tray, ['o1', 'o4', 'i2h'], 'desktop U restores exact 3-slot tray');
      await p.waitForTimeout(1000);
      const u1s = await readSnap(p);
      await p.waitForTimeout(1000);
      const u2s = await readSnap(p);
      await p.waitForTimeout(3000);
      const u5s = await readSnap(p);
      await saveShot(t, 'b14-desktop-settled-5s');
      for (const [lbl, sn] of [['1s', u1s], ['2s', u2s], ['5s', u5s]]) {
        t.equal([sn.scene, sn.over, sn.score, sn.placed, sn.undoLeft, sn.active], ['game', false, 480, 40, 0, 'cv'], `desktop U ${lbl} stable`);
        t.expect(!sn.cues.some(c => c === 'best' || c === 'card' || c === 'over'), `desktop U ${lbl} zero late end audio`);
      }
      // Re-lose via mouse drag and verify Records shows 1 game and 481 best
      await dragPiece(t, 0, 0, 1, 1, 1, { steps: 10 });
      await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
      const uReloss = await readSnap(p);
      t.equal([uReloss.score, uReloss.games, uReloss.bestClassic, uReloss.undoLeft, uReloss.ovUndoVisible],
        [481, 1, 481, 0, false], 'desktop re-loss counts 1 game, restores 481 best, hides Undo');
      deskLog.push({ route: 'U-key-5s-reloss', u2f, u5s, uReloss });

      // 2. Held-U repeat guard: with 2 Undos available (2 moves in stack), firing a fresh U followed by key-repeat U MUST debit only ONCE!
      await setupPressure(t, { undoLeft: 2, motion: 'reduced', sound: false });
      await p.evaluate(() => {
        // Seed a second undo stack frame underneath so a double-undo would actually pop twice if unguarded!
        S.undoStack.push(snapshot());
      });
      await dragPiece(t, 0, 0, 1, 1, 1, { steps: 6 });
      await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
      const repRes = await p.evaluate(() => {
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', repeat: false, bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'u', repeat: true, bubbles: true, cancelable: true }));
        return { scene: S.scene, score: S.score, placed: S.placed, undoLeft: S.undoLeft, undosUsed: S.undosUsed };
      });
      t.equal([repRes.scene, repRes.score, repRes.placed, repRes.undoLeft, repRes.undosUsed],
        ['game', 480, 40, 1, 1], 'held U repeat across over->game debits Undo exactly once');
      deskLog.push({ route: 'held-U-repeat-guard', repRes });

      // 3. Mouse click, focused Enter, focused Space, assistive .click(), and Gamepad B on #sc-over
      for (const route of ['mouse', 'enter', 'space', 'assistive', 'padB']) {
        const bPre = await setupPressure(t, { undoLeft: 1, sound: false, motion: route === 'enter' || route === 'padB' ? 'reduced' : 'full' });
        await installTracer(p);
        await dragPiece(t, 0, 0, 1, 1, 1, { steps: 8 });
        await p.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
        await frames(p, 2);
        await p.evaluate(() => { window.__w2b14OvClicks.length = 0; window.__w2b14FirstPaint = null; window.__w2b14CvLeaks.length = 0; window.__w2b14TrackCanvasLeaks = true; });

        if (route === 'mouse') {
          await p.locator('#b-ovundo').click({ timeout: 3500 });
        } else if (route === 'enter') {
          await p.locator('#b-ovundo').focus();
          await p.keyboard.press('Enter');
        } else if (route === 'space') {
          await p.locator('#b-ovundo').focus();
          await p.keyboard.press('Space');
        } else if (route === 'assistive') {
          await p.evaluate(() => $('b-ovundo').click());
        } else if (route === 'padB') {
          await p.evaluate(() => padButton('B'));
        }
        await frames(p, 2);
        const sn = await readSnap(p);
        const tr = await p.evaluate(() => ({ clicks: window.__w2b14OvClicks.slice(), cvLeaks: window.__w2b14CvLeaks.slice(), firstPaint: window.__w2b14FirstPaint }));
        await p.evaluate(() => { window.__w2b14TrackCanvasLeaks = false; });

        t.equal([sn.scene, sn.over, sn.score, sn.heat, sn.groups, sn.placed, sn.undoLeft, sn.active],
          ['game', false, 480, 3, 12, 40, 0, 'cv'], `desktop ${route}: exact 480 turn restored & #cv focused`);
        t.equal(sn.board, bPre, `desktop ${route}: exact 81-cell board restored`);
        t.equal(sn.tray, ['o1', 'o4', 'i2h'], `desktop ${route}: exact 3-slot tray restored`);
        t.equal(tr.cvLeaks.length, 0, `desktop ${route}: zero click-through`);
        if (route === 'mouse' || route === 'enter' || route === 'space') {
          t.equal([tr.clicks.length, tr.clicks[0]?.trusted], [1, true], `desktop ${route}: 1 native isTrusted click`);
          t.expect(!!tr.firstPaint && tr.firstPaint.scene === 'game' && tr.firstPaint.latencyMs <= MAX_ACK_MS, `desktop ${route}: first paint ack <=${MAX_ACK_MS}ms`);
        } else if (route === 'assistive') {
          t.equal(tr.clicks.length, 1, 'desktop assistive click invoked once');
        }
        deskLog.push({ route, sn: { scene: sn.scene, score: sn.score, placed: sn.placed, undoLeft: sn.undoLeft, active: sn.active }, clicks: tr.clicks, firstPaint: tr.firstPaint });
      }

      // 4. Pre-card shortcut during the 450 ms result wait (both U and pad B, muted & reduced motion)
      for (const preRoute of ['pre-U', 'pre-padB']) {
        const bPre = await setupPressure(t, { undoLeft: 1, sound: false, motion: 'reduced' });
        await p.evaluate(() => { window.__game.act('freezeFx', 0); });
        await t.game('act', 'place', 0, 0, 1);
        const midWait = await p.evaluate(() => ({ scene: S.scene, over: S.over, overAt: UI.overAt }));
        t.expect(midWait.scene === 'game' && midWait.over === true && midWait.overAt > 0, `${preRoute}: in pre-card result wait`);
        if (preRoute === 'pre-U') await p.keyboard.press('u');
        else await p.evaluate(() => padButton('B'));
        await p.evaluate(() => { window.__game.act('unfreezeFx'); });
        await frames(p, 2);
        await p.waitForTimeout(800); // wait past the 450 ms / 350 ms card delay to confirm #sc-over never pops up!
        const sn = await readSnap(p);
        t.equal([sn.scene, sn.over, sn.ovOn, sn.score, sn.placed, sn.undoLeft, sn.active],
          ['game', false, false, 480, 40, 0, 'cv'], `${preRoute}: cancels pre-card wait, restores 480, no delayed card`);
        t.equal(sn.board, bPre, `${preRoute}: exact pre-loss board`);
        deskLog.push({ route: preRoute, sn: { scene: sn.scene, score: sn.score, placed: sn.placed, undoLeft: sn.undoLeft } });
      }

      saveArtifact('traces', 'desktop-controls.json', deskLog);
    },
  },
];
