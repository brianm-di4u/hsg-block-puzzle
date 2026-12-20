// WF-7 Wave 4, Batch W4-B07 — W4-P-N04 (tb4p_initial_detent):
// Verify consistent clearLock entry transitions across first keyboard/gamepad cursor creation,
// hold/dwell suppression, >110ms re-entry & <110ms throttle, blocked/Hint/cursorless exclusions,
// blocked-click & blur state resets, muted audio silence, reduced-motion vibration suppression,
// and default clearLock whisper ceiling (<= 0.04).
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const EMPTY = () => new Array(81).fill(0);

function writeTrace(name, data) {
  const dir = process.env.W4_B07_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

export const tests = [
  {
    name: 'W4-P-N04 (tb4p_initial_detent): first qualifying keyboard/gamepad preview detent, hold, 110ms throttle, blocked/Hint/cursorless exclusions, blur/blocked reset, muted & reduced parity',
    viewports: BOTH,
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };

      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      await t.game('act', 'setting', 'haptics', true);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });

      const setupCenterClear = async ({ sound = true, motion = 'full', haptics = true } = {}) => {
        const b = EMPTY();
        for (let c = 0; c < 9; c++) if (c !== 4) b[4 * 9 + c] = 1;
        await t.game('act', 'setting', 'sound', sound);
        await t.game('act', 'setting', 'motion', motion);
        await t.game('act', 'setting', 'haptics', haptics);
        await t.game('newGame', { mode: 'classic', seed: 71 });
        await t.game('setState', {
          board: b,
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: 100,
          round: 1,
          hintRound: -1,
        });
        await p.evaluate(() => {
          AU.lastClearLock = -Infinity;
          AU.lastStep = -Infinity;
          for (const k of Object.keys(lastInvalidBySrc)) delete lastInvalidBySrc[k];
          UI.cur = null; UI.sel = -1; UI.ghost = null; UI.ghostCleared = false; UI.hint = null;
          window.__detentHeard = [];
          window.__detentVibs = [];
          if (!window.__origPlayCueDetent) window.__origPlayCueDetent = playCue;
          playCue = (name, o, at) => {
            window.__detentHeard.push({ name, pan: +(o?.pan || 0).toFixed(4), at: +at.toFixed(4) });
            return window.__origPlayCueDetent(name, o, at);
          };
          navigator.vibrate = (pat) => {
            window.__detentVibs.push(Array.isArray(pat) ? pat.slice() : pat);
            return true;
          };
          document.getElementById('live').textContent = '';
          window.__game.act('clearCues');
        });
      };

      // 1. Sound ON + Full motion + Haptics ON: pressing '1' from no cursor lands on (4,4) clearing Row 4.
      await setupCenterClear({ sound: true, motion: 'full', haptics: true });
      await p.keyboard.press('1');
      await p.waitForFunction(() => /clears 1 group/i.test(document.getElementById('live').textContent), null, { timeout: 2000 });
      const k1 = await p.evaluate(() => ({
        sel: UI.sel,
        cur: UI.cur,
        ghost: UI.ghost,
        ghostCleared: UI.ghostCleared,
        groups: UI.ghost ? ghostClearGroups(S.tray[UI.ghost.slot].id, UI.ghost.r, UI.ghost.c).map(g => g.type + ':' + g.i) : [],
        cues: window.__game.act('cues').slice(),
        heard: window.__detentHeard.map(x => x.name),
        vibs: window.__detentVibs.slice(),
        live: document.getElementById('live').textContent,
      }));
      trace.firstSelect = k1;
      t.equal([k1.sel, k1.cur?.r, k1.cur?.c, k1.ghost?.valid, k1.ghostCleared, k1.groups], [0, 4, 4, true, true, ['row:4']],
        'first key 1 selection creates clearing preview at (4,4) with UI.ghostCleared=true');
      t.equal(k1.cues, ['pick', 'clearLock'], 'first key 1 emits pick + clearLock with zero step tick');
      t.equal(k1.heard, ['pick', 'clearLock'], 'routed audio plays pick + clearLock once');
      t.equal(k1.vibs, [4], 'full motion with haptics triggers 4 ms clearLock detent vibration');
      t.expect(/Row 5, column 5.*valid.*clears 1 group/i.test(k1.live), 'spoken prediction reports clearing spot: ' + k1.live);

      // 2. Hold the same position (passive redraws + re-pressing '1' after 140ms): zero extra detents.
      await p.evaluate(() => { for (let i = 0; i < 4; i++) draw(performance.now() + i * 16); });
      await p.waitForTimeout(140);
      await p.keyboard.press('1');
      const held = await p.evaluate(() => ({
        lockCues: window.__game.act('cues').filter(c => c === 'clearLock').length,
        lockHeard: window.__detentHeard.filter(x => x.name === 'clearLock').length,
        lockVibs: window.__detentVibs.filter(v => v === 4).length,
      }));
      trace.held = held;
      t.equal(held, { lockCues: 1, lockHeard: 1, lockVibs: 1 }, 'staying on clearing cell adds zero extra detents');

      // 3. Leave (ArrowUp -> (3,4)) and return after 140 ms (ArrowDown -> (4,4)): allows one new detent.
      await p.keyboard.press('ArrowUp');
      const leftState = await p.evaluate(() => ({ r: UI.ghost?.r, c: UI.ghost?.c, ghostCleared: UI.ghostCleared }));
      t.equal(leftState, { r: 3, c: 4, ghostCleared: false }, 'leaving clearing row clears UI.ghostCleared');
      await p.waitForTimeout(140);
      await p.keyboard.press('ArrowDown');
      const reenter = await p.evaluate(() => ({
        r: UI.ghost?.r,
        c: UI.ghost?.c,
        ghostCleared: UI.ghostCleared,
        lockCues: window.__game.act('cues').filter(c => c === 'clearLock').length,
        lockHeard: window.__detentHeard.filter(x => x.name === 'clearLock').length,
        lockVibs: window.__detentVibs.filter(v => v === 4).length,
      }));
      trace.reenter = reenter;
      t.equal(reenter, { r: 4, c: 4, ghostCleared: true, lockCues: 2, lockHeard: 2, lockVibs: 2 },
        'returning after 140 ms allows one fresh clearLock detent');

      // 4. Rapid leave + return inside 110 ms guard stays throttled.
      await p.keyboard.press('ArrowUp');
      await p.keyboard.press('ArrowDown');
      const fastReenter = await p.evaluate(() => ({
        gap: CLEAR_LOCK_GAP,
        lockCues: window.__game.act('cues').filter(c => c === 'clearLock').length,
        lockHeard: window.__detentHeard.filter(x => x.name === 'clearLock').length,
        lockVibs: window.__detentVibs.filter(v => v === 4).length,
      }));
      trace.fastReenter = fastReenter;
      t.equal(fastReenter, { gap: 110, lockCues: 2, lockHeard: 2, lockVibs: 2 },
        're-entry within 110 ms throttle adds zero extra detents');

      // 5. Controller equivalent (RB -> cycleSel(1) -> slot 0 at (4,4)) without cursor fires one detent & zero step.
      await setupCenterClear({ sound: true, motion: 'full', haptics: true });
      const padRes = await p.evaluate(() => {
        PAD.connected = true;
        navigator.getGamepads = () => [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 5 })) }];
        pollPad(performance.now());
        navigator.getGamepads = () => [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) }];
        pollPad(performance.now() + 20);
        PAD.connected = false;
        navigator.getGamepads = () => [];
        return {
          sel: UI.sel,
          r: UI.ghost?.r,
          c: UI.ghost?.c,
          ghostCleared: UI.ghostCleared,
          cues: window.__game.act('cues').slice(),
          heard: window.__detentHeard.map(x => x.name),
          vibs: window.__detentVibs.slice(),
        };
      });
      trace.padSelect = padRes;
      t.equal(padRes, { sel: 0, r: 4, c: 4, ghostCleared: true, cues: ['pick', 'clearLock'], heard: ['pick', 'clearLock'], vibs: [4] },
        'controller RB initial selection emits pick + clearLock with zero step tick');

      // 6. Exclusions: blocked selection, Hint, cursorless selection — zero false detents.
      await setupCenterClear({ sound: true, motion: 'full', haptics: true });
      const exclusions = await p.evaluate(() => {
        // 6a. Hint (valid + unavailable) must never emit clearLock.
        const h1 = useHint();
        const h2 = useHint();
        const afterHint = {
          ok1: h1.ok, ok2: h2.ok,
          ghostCleared: UI.ghostCleared,
          locks: window.__game.act('cues').filter(c => c === 'clearLock').length,
        };
        // 6b. Cursorless selection (selectSlot(0, false, 'touch')) must emit pick only, zero clearLock or step.
        window.__game.act('clearCues');
        window.__detentHeard = [];
        window.__detentVibs = [];
        selectSlot(0, false, 'touch');
        const afterCursorless = {
          sel: UI.sel, cur: UI.cur, ghost: UI.ghost, ghostCleared: UI.ghostCleared,
          cues: window.__game.act('cues').slice(),
          heard: window.__detentHeard.map(x => x.name),
          vibs: window.__detentVibs.slice(),
        };
        // 6c. Blocked piece selection (all 81 cells occupied -> valid=false) must emit zero clearLock.
        window.__game.setState({ board: new Array(81).fill(1), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 100 });
        UI.cur = null; UI.sel = -1; UI.ghost = null; UI.ghostCleared = false;
        window.__game.act('clearCues');
        window.__detentHeard = [];
        window.__detentVibs = [];
        selectSlot(0, true);
        const afterBlocked = {
          valid: UI.ghost?.valid, ghostCleared: UI.ghostCleared,
          cues: window.__game.act('cues').slice(),
          heard: window.__detentHeard.map(x => x.name),
          vibs: window.__detentVibs.slice(),
        };
        return { afterHint, afterCursorless, afterBlocked };
      });
      trace.exclusions = exclusions;
      t.equal(exclusions.afterHint, { ok1: true, ok2: false, ghostCleared: false, locks: 0 }, 'Hint emits zero clearLock');
      t.equal(exclusions.afterCursorless, { sel: 0, cur: null, ghost: null, ghostCleared: false, cues: ['pick'], heard: ['pick'], vibs: [] },
        'cursorless selection emits pick only with zero clearLock or step');
      t.equal(exclusions.afterBlocked, { valid: false, ghostCleared: false, cues: ['pick'], heard: ['pick'], vibs: [] },
        'blocked selection emits zero clearLock');

      // 7. Blocked board click & window blur transitions clear UI.ghostCleared cleanly so subsequent re-entry detents fire.
      await setupCenterClear({ sound: true, motion: 'full', haptics: true });
      await p.keyboard.press('1');
      await p.waitForTimeout(140);
      const blockedClickCoords = await p.evaluate(() => {
        const b = LAY.board;
        return {
          bx: b.gx + 0.5 * b.cell, by: b.gy + 4.5 * b.cell, // occupied (4,0) -> blocked!
          cx: b.gx + 4.5 * b.cell, cy: b.gy + 4.5 * b.cell, // open clearing (4,4)
        };
      });
      // Dispatch direct mouse pointerdown on blocked cell (4,0) without prior hover on (4,0)
      await p.evaluate(({ bx, by }) => {
        cv.dispatchEvent(new PointerEvent('pointerdown', {
          clientX: bx, clientY: by, button: 0, buttons: 1, pointerId: 11, pointerType: 'mouse', isPrimary: true, bubbles: true, cancelable: true,
        }));
        cv.dispatchEvent(new PointerEvent('pointerup', {
          clientX: bx, clientY: by, button: 0, buttons: 0, pointerId: 11, pointerType: 'mouse', isPrimary: true, bubbles: true, cancelable: true,
        }));
      }, blockedClickCoords);
      const afterBlockedClick = await p.evaluate(() => ({
        r: UI.ghost?.r, c: UI.ghost?.c, valid: UI.ghost?.valid, ghostCleared: UI.ghostCleared,
        locks: window.__detentHeard.filter(x => x.name === 'clearLock').length,
      }));
      await p.waitForTimeout(140);
      await p.evaluate(({ cx, cy }) => {
        cv.dispatchEvent(new PointerEvent('pointermove', {
          clientX: cx, clientY: cy, button: 0, buttons: 0, pointerId: 11, pointerType: 'mouse', isPrimary: true, bubbles: true,
        }));
      }, blockedClickCoords);
      const afterReturnFromBlocked = await p.evaluate(() => ({
        r: UI.ghost?.r, c: UI.ghost?.c, valid: UI.ghost?.valid, ghostCleared: UI.ghostCleared,
        locks: window.__detentHeard.filter(x => x.name === 'clearLock').length,
      }));
      // Window blur while holding a clearing preview must also reset UI.ghostCleared to false.
      await p.evaluate(() => window.dispatchEvent(new Event('blur')));
      const afterBlur = await p.evaluate(() => ({ sel: UI.sel, ghost: UI.ghost, ghostCleared: UI.ghostCleared }));
      trace.blockedAndBlur = { afterBlockedClick, afterReturnFromBlocked, afterBlur };
      t.equal(afterBlockedClick, { r: 4, c: 0, valid: false, ghostCleared: false, locks: 1 },
        'clicking a blocked cell clears UI.ghostCleared without firing false clearLock');
      t.equal(afterReturnFromBlocked, { r: 4, c: 4, valid: true, ghostCleared: true, locks: 2 },
        'returning from blocked click onto clearing cell fires one fresh clearLock');
      t.equal(afterBlur, { sel: -1, ghost: null, ghostCleared: false },
        'window blur resets UI.ghostCleared alongside selection and ghost');

      // 8. Muted audio (sound: false): silent audio, intact visual/spoken prediction.
      await setupCenterClear({ sound: false, motion: 'full', haptics: true });
      await p.keyboard.press('1');
      await p.waitForFunction(() => /clears 1 group/i.test(document.getElementById('live').textContent), null, { timeout: 2000 });
      const muted = await p.evaluate(() => ({
        r: UI.ghost?.r, c: UI.ghost?.c, valid: UI.ghost?.valid, ghostCleared: UI.ghostCleared,
        cues: window.__game.act('cues').slice(),
        heard: window.__detentHeard.slice(),
        heardLog: window.__game.act('heardCues').slice(),
        live: document.getElementById('live').textContent,
      }));
      trace.muted = muted;
      t.equal([muted.r, muted.c, muted.valid, muted.ghostCleared, muted.cues, muted.heard.length, muted.heardLog.length],
        [4, 4, true, true, ['pick', 'clearLock'], 0, 0],
        'muted mode keeps preview state and cues while producing zero scheduled audio');
      t.expect(/clears 1 group/i.test(muted.live), 'muted mode preserves spoken clear prediction');

      // 9. Reduced motion (sound: true, motion: 'reduced', haptics: true): quiet audio detent plays, ZERO vibration.
      await setupCenterClear({ sound: true, motion: 'reduced', haptics: true });
      await p.keyboard.press('1');
      const reduced = await p.evaluate(() => ({
        r: UI.ghost?.r, c: UI.ghost?.c, valid: UI.ghost?.valid, ghostCleared: UI.ghostCleared,
        heard: window.__detentHeard.map(x => x.name),
        vibs: window.__detentVibs.slice(),
      }));
      trace.reduced = reduced;
      t.equal(reduced, { r: 4, c: 4, valid: true, ghostCleared: true, heard: ['pick', 'clearLock'], vibs: [] },
        'reduced motion preserves audio detent with zero vibration');

      // 10. Default clearLock whisper ceiling <= 0.04 (nonzero) across 7 offline renders.
      const lockPeaks = [];
      for (let i = 0; i < 7; i++) {
        lockPeaks.push((await p.evaluate(() => window.__game.audioRender('cue:clearLock', 0.6, false))).peak);
      }
      lockPeaks.sort((a, b) => a - b);
      const lockMed = lockPeaks[3], lockMax = lockPeaks[6], lockMin = lockPeaks[0];
      trace.clearLockLevels = { lockPeaks, lockMin, lockMed, lockMax };
      t.expect(lockMin > 0 && lockMed <= 0.04 && lockMax <= 0.04,
        `clearLock default peaks stay nonzero and <= 0.04 (min=${lockMin}, med=${lockMed}, max=${lockMax})`);

      // Restore settings cleanly
      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'sound', true);
      writeTrace(`w4-p-n04-initial-detent-${t.viewport}`, trace);
    },
  },
];
