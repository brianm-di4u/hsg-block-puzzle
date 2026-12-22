// WF-7 W3-B01 — W4-S2-03 (merged W5-S5-05, W5-S1-22):
// One held discrete keyboard command must not spend multiple turns, cross scene boundaries,
// or trigger repeated native button activations, while preserving held arrow navigation,
// separate rapid presses, form fields, browser modifier shortcuts, visible #cv focus on aim,
// and pad B drag cancellation before Undo.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const OUT_DIR = process.env.W3_B01_OUT_DIR || '';

function checkerWithOpening(openIdx = 1) {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  b[openIdx] = 0;
  return b;
}

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

async function saveFrame(t, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames', t.viewport);
  await mkdir(dir, { recursive: true });
  await t.page.screenshot({ path: join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W4-S2-03 (tb-w4s2-repeat-confirm): held Enter and Space place only i4h at (4,2) for 4 while held arrows still move and fresh confirm places immediately',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, enterEvents: [], spaceEvents: [], arrowEvents: [] };
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');

      for (const confirmKey of ['Enter', ' ']) {
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('act', 'clearCues');
        await p.evaluate(() => { $('cv').focus({ preventScroll: true }); });
        await p.keyboard.press('1');

        const pre = await p.evaluate(() => ({
          active: document.activeElement?.id,
          sel: UI.sel,
          tray: S.tray.map(x => x && x.id),
          ghost: UI.ghost ? { ...UI.ghost } : null,
          score: S.score,
        }));
        t.equal(pre.active, 'cv', `${confirmKey}: #cv focused`);
        t.equal(pre.tray, ['i4h', 'l4a', 'i3v'], `${confirmKey}: seed 321 opening tray`);
        t.equal(pre.ghost, { slot: 0, r: 4, c: 2, valid: true }, `${confirmKey}: slot 1 aimed at (4,2)`);

        const events = await p.evaluate(key => {
          const log = [];
          const target = document.activeElement || window;
          for (const repeat of [false, true, true]) {
            const ev = new KeyboardEvent('keydown', { key, repeat, bubbles: true, cancelable: true });
            target.dispatchEvent(ev);
            log.push({
              type: 'keydown',
              key,
              repeat,
              defaultPrevented: ev.defaultPrevented,
              sel: UI.sel,
              ghost: UI.ghost ? { ...UI.ghost } : null,
              score: S.score,
              placed: S.placed,
              tray: S.tray.map(x => x && x.id),
              undoDepth: S.undoStack.length,
              cues: window.__game.act('cues').slice(),
            });
          }
          target.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
          return {
            log,
            boardCells: S.board.flatMap((v, i) => (v ? [i] : [])),
          };
        }, confirmKey);

        if (confirmKey === 'Enter') trace.enterEvents = events;
        else trace.spaceEvents = events;

        const [ev0, ev1, ev2] = events.log;
        t.equal([ev0.score, ev0.placed, ev0.sel, ev0.ghost, ev0.undoDepth], [4, 1, -1, null, 1],
          `${confirmKey} down: places i4h at (4,2) for 4`);
        t.equal(events.boardCells, [38, 39, 40, 41], `${confirmKey}: exact i4h cells at row 4 cols 2..5`);
        t.equal([ev1.defaultPrevented, ev1.score, ev1.placed, ev1.sel, ev1.ghost, ev1.undoDepth], [true, 4, 1, -1, null, 1],
          `${confirmKey} repeat #1: blocked, no implicit second selection or placement`);
        t.equal([ev2.defaultPrevented, ev2.score, ev2.placed, ev2.sel, ev2.ghost, ev2.undoDepth], [true, 4, 1, -1, null, 1],
          `${confirmKey} repeat #2: blocked, no second piece spent`);
        t.equal(ev2.tray, [null, 'l4a', 'i3v'], `${confirmKey}: l4a and i3v stay untouched`);
        t.equal(ev2.cues.filter(c => c === 'place').length, 1, `${confirmKey}: exactly 1 place cue`);
        t.equal(ev2.cues.filter(c => c === 'pick').length, 1, `${confirmKey}: no implicit second pick cue`);
      }

      // Held ArrowRight on a new selection still moves across cells, and a fresh Enter places immediately.
      await p.keyboard.press('2');
      const arrowCheck = await p.evaluate(() => {
        const before = { ...UI.ghost };
        const steps = [];
        for (const repeat of [false, true, true]) {
          const ev = new KeyboardEvent('keydown', { key: 'ArrowRight', repeat, bubbles: true, cancelable: true });
          window.dispatchEvent(ev);
          steps.push({ repeat, prevented: ev.defaultPrevented, r: UI.ghost?.r, c: UI.ghost?.c });
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true, cancelable: true }));
        const fresh = new KeyboardEvent('keydown', { key: 'Enter', repeat: false, bubbles: true, cancelable: true });
        $('cv').dispatchEvent(fresh);
        $('cv').dispatchEvent(new KeyboardEvent('keyup', { key: 'Enter', bubbles: true, cancelable: true }));
        return { before, steps, score: S.score, placed: S.placed, slot1: S.tray[1] };
      });
      trace.arrowEvents = arrowCheck;
      t.equal(arrowCheck.steps.map(s => s.c), [arrowCheck.before.c + 1, arrowCheck.before.c + 2, arrowCheck.before.c + 3],
        'held ArrowRight repeats cursor movement smoothly');
      t.equal([arrowCheck.score, arrowCheck.placed, arrowCheck.slot1], [8, 2, null],
        'separate fresh Enter after releasing arrow places l4a immediately');

      await saveTrace(`w4-s2-03-repeat-confirm-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W4-S2-03 (tb-w4s2-repeat-transition, held-input): held U/Ctrl+Z/Cmd+Z/P/Escape/M/Enter act once across scene boundaries; fresh presses, form fields, and browser shortcuts stay intact',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const trace = {};
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'undo', 3);

      // Helper: create reversible Classic loss with 2 prior moves in undoStack and 3 Undo credits.
      const setupTwoMoveLoss = async () => {
        await t.game('newGame', { mode: 'classic', seed: 321 });
        const b0 = checkerWithOpening(1);
        b0[3] = 0; // two open cells: (0,1) and (0,3)
        await t.game('setState', {
          board: b0,
          tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o9' }],
          score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 3,
        });
        t.equal((await t.game('act', 'place', 0, 0, 3)).ok, true, 'move 1 at (0,3)');
        t.equal((await t.game('act', 'place', 1, 0, 1)).ok, true, 'terminal move 2 at (0,1)');
        await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      };

      // 1. Hold U, Ctrl+Z, and Meta+Z across #sc-over -> game recovery: each hold reverses ONCE; two fresh presses reverse twice.
      for (const spec of [
        { label: 'U', init: { key: 'u' } },
        { label: 'Ctrl+Z', init: { key: 'z', ctrlKey: true } },
        { label: 'Cmd+Z', init: { key: 'z', metaKey: true } },
      ]) {
        await setupTwoMoveLoss();
        const res = await p.evaluate(({ init }) => {
          const target = document.activeElement || window;
          const afterHold = [];
          for (const repeat of [false, true, true]) {
            const ev = new KeyboardEvent('keydown', { ...init, repeat, bubbles: true, cancelable: true });
            target.dispatchEvent(ev);
            afterHold.push({ repeat, prevented: ev.defaultPrevented, scene: S.scene, placed: S.placed, score: S.score, undoLeft: S.undoLeft, stack: S.undoStack.length });
          }
          target.dispatchEvent(new KeyboardEvent('keyup', { ...init, bubbles: true, cancelable: true }));
          // Fresh distinct press reverses the second entry underneath!
          const evFresh = new KeyboardEvent('keydown', { ...init, repeat: false, bubbles: true, cancelable: true });
          (document.activeElement || window).dispatchEvent(evFresh);
          (document.activeElement || window).dispatchEvent(new KeyboardEvent('keyup', { ...init, bubbles: true, cancelable: true }));
          return {
            afterHold,
            afterFresh: { scene: S.scene, placed: S.placed, score: S.score, undoLeft: S.undoLeft, stack: S.undoStack.length },
          };
        }, spec);
        trace['undo_' + spec.label] = res;
        t.equal([res.afterHold[0].scene, res.afterHold[0].placed, res.afterHold[0].undoLeft], ['game', 41, 2],
          `${spec.label} down: recovers loss once`);
        t.equal([res.afterHold[1].prevented, res.afterHold[1].placed, res.afterHold[1].undoLeft], [true, 41, 2],
          `${spec.label} repeat #1 across scene change: blocked, does not undo second move`);
        t.equal([res.afterHold[2].prevented, res.afterHold[2].placed, res.afterHold[2].undoLeft], [true, 41, 2],
          `${spec.label} repeat #2: blocked`);
        t.equal([res.afterFresh.placed, res.afterFresh.score, res.afterFresh.undoLeft, res.afterFresh.stack], [40, 480, 1, 0],
          `${spec.label} fresh press after keyup: reverses second move immediately`);
      }

      // 2. Hold P, Escape, and M through their first transitions.
      await t.game('newGame', { mode: 'classic', seed: 321 });
      const transitionRes = await p.evaluate(() => {
        const out = {};
        // Hold P: game -> pause ONCE (repeats must not resume!)
        const pLog = [];
        for (const repeat of [false, true, true]) {
          const ev = new KeyboardEvent('keydown', { key: 'p', repeat, bubbles: true, cancelable: true });
          (document.activeElement || window).dispatchEvent(ev);
          pLog.push({ repeat, prevented: ev.defaultPrevented, scene: S.scene });
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'p', bubbles: true, cancelable: true }));
        // Fresh P resumes
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'p', repeat: false, bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'p', bubbles: true, cancelable: true }));
        out.P = { pLog, afterFresh: S.scene };

        // Hold Escape with selection: cancels selection ONCE (must not pause on repeat!)
        selectSlot(0);
        const escSelLog = [];
        for (const repeat of [false, true, true]) {
          const ev = new KeyboardEvent('keydown', { key: 'Escape', repeat, bubbles: true, cancelable: true });
          (document.activeElement || window).dispatchEvent(ev);
          escSelLog.push({ repeat, prevented: ev.defaultPrevented, sel: UI.sel, scene: S.scene });
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true, cancelable: true }));
        // Fresh Escape pauses
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: false, bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true, cancelable: true }));
        out.EscSel = { escSelLog, afterFreshScene: S.scene };

        // Open #sc-confirm from #sc-pause -> hold Escape: closes confirm ONCE (must not resume!)
        askConfirm('Restart?', 'Test confirm', 'Restart', 'Keep', () => {}, '', null, $('b-restart'));
        const escCfLog = [];
        for (const repeat of [false, true, true]) {
          const ev = new KeyboardEvent('keydown', { key: 'Escape', repeat, bubbles: true, cancelable: true });
          (document.activeElement || window).dispatchEvent(ev);
          escCfLog.push({ repeat, prevented: ev.defaultPrevented, confirm: !!UI.confirm, scene: S.scene });
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true, cancelable: true }));
        // Fresh Escape from pause resumes
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', repeat: false, bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true, cancelable: true }));
        out.EscConfirm = { escCfLog, afterFreshScene: S.scene };

        // Hold M: toggles sound ONCE (must not bounce back!)
        const soundBefore = SAVE.settings.sound;
        const mLog = [];
        for (const repeat of [false, true, true]) {
          const ev = new KeyboardEvent('keydown', { key: 'm', repeat, bubbles: true, cancelable: true });
          (document.activeElement || window).dispatchEvent(ev);
          mLog.push({ repeat, prevented: ev.defaultPrevented, sound: SAVE.settings.sound });
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'm', bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'm', repeat: false, bubbles: true, cancelable: true }));
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'm', bubbles: true, cancelable: true }));
        out.M = { soundBefore, mLog, afterFresh: SAVE.settings.sound };
        return out;
      });
      trace.transitions = transitionRes;
      t.equal(transitionRes.P.pLog.map(x => x.scene), ['pause', 'pause', 'pause'], 'held P pauses once and stays paused');
      t.equal(transitionRes.P.afterFresh, 'game', 'fresh P resumes');
      t.equal(transitionRes.EscSel.escSelLog.map(x => [x.sel, x.scene]), [[-1, 'game'], [-1, 'game'], [-1, 'game']],
        'held Escape cancels selection once without pausing');
      t.equal(transitionRes.EscSel.afterFreshScene, 'pause', 'fresh Escape pauses');
      t.equal(transitionRes.EscConfirm.escCfLog.map(x => [x.confirm, x.scene]), [[false, 'pause'], [false, 'pause'], [false, 'pause']],
        'held Escape closes #sc-confirm once without resuming game');
      t.equal(transitionRes.EscConfirm.afterFreshScene, 'game', 'fresh Escape resumes from pause');
      t.equal(transitionRes.M.mLog.map(x => x.sound), [!transitionRes.M.soundBefore, !transitionRes.M.soundBefore, !transitionRes.M.soundBefore],
        'held M toggles sound once');
      t.equal(transitionRes.M.afterFresh, transitionRes.M.soundBefore, 'fresh M toggles sound back');

      // 3. Hold Enter (and Space) on terminal placement through end-hold into #sc-over (#b-again focused):
      //    cannot skip the hold AND cannot natively activate #b-again to restart!
      for (const endKey of ['Enter', ' ']) {
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.game('act', 'setting', 'motion', 'full'); // 450 ms end hold
        await t.game('setState', {
          board: checkerWithOpening(1),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: 480, heat: 3, groups: 12, placed: 40, undoLeft: 1,
        });
        await p.evaluate(() => { $('cv').focus({ preventScroll: true }); selectSlot(0); UI.cur = { r: 0, c: 1 }; UI.ghost = ghostAt(0, 0, 1); });

        const holdPhase = await p.evaluate(key => {
          const ev0 = new KeyboardEvent('keydown', { key, repeat: false, bubbles: true, cancelable: true });
          $('cv').dispatchEvent(ev0);
          const midOver = { over: S.over, scene: S.scene, overAt: UI.overAt > 0, skipEnd: UI.skipEnd };
          const evRepHold = new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true });
          $('cv').dispatchEvent(evRepHold);
          return { midOver, repHoldPrevented: evRepHold.defaultPrevented, skipAfterRep: UI.skipEnd };
        }, endKey);
        t.equal(holdPhase.midOver, { over: true, scene: 'game', overAt: true, skipEnd: false }, `${endKey}: terminal placement enters hold`);
        t.equal([holdPhase.repHoldPrevented, holdPhase.skipAfterRep], [true, false], `${endKey}: repeat during end hold never skips`);

        // Wait for #sc-over to open with #b-again focused, then send repeated keydown onto #b-again!
        await p.waitForSelector('#sc-over.on', { timeout: 4000 });
        const overPhase = await p.evaluate(key => {
          let againClicks = 0;
          const btn = $('b-again');
          const onClick = () => { againClicks++; };
          btn.addEventListener('click', onClick);
          try {
            const focusedId = document.activeElement?.id;
            const evRepOver = new KeyboardEvent('keydown', { key, repeat: true, bubbles: true, cancelable: true });
            btn.dispatchEvent(evRepOver);
            btn.dispatchEvent(new KeyboardEvent('keyup', { key, bubbles: true, cancelable: true }));
            return { focusedId, repOverPrevented: evRepOver.defaultPrevented, againClicks, scene: S.scene, score: S.score };
          } finally {
            btn.removeEventListener('click', onClick);
          }
        }, endKey);
        trace['endHold_' + (endKey === ' ' ? 'Space' : endKey)] = { holdPhase, overPhase };
        t.equal([overPhase.focusedId, overPhase.repOverPrevented, overPhase.againClicks, overPhase.scene, overPhase.score],
          ['b-again', true, 0, 'over', 481], `${endKey}: repeat on #sc-over #b-again prevented, zero restart`);
      }

      // 4. Native browser modifier shortcuts & focused form controls retain native handling.
      await t.game('newGame', { mode: 'classic', seed: 321 });
      const nativeChecks = await p.evaluate(() => {
        const modCases = [
          { key: 'r', ctrlKey: true },
          { key: '1', ctrlKey: true },
          { key: 'ArrowLeft', altKey: true },
          { key: 'z', ctrlKey: true, shiftKey: true },
          { key: 'z', ctrlKey: true, altKey: true },
          { key: 'p', metaKey: true },
          { key: 'm', ctrlKey: true },
        ];
        const modResults = modCases.map(c => {
          const ev = new KeyboardEvent('keydown', { ...c, repeat: true, bubbles: true, cancelable: true });
          window.dispatchEvent(ev);
          return { key: c.key, prevented: ev.defaultPrevented };
        });

        // Focused text input retains native handling for u, p, m, Enter, Space, Ctrl+Z (both fresh & repeat).
        const inp = document.createElement('input');
        inp.type = 'text';
        document.body.appendChild(inp);
        inp.focus();
        const soundBefore = SAVE.settings.sound;
        const fieldKeys = [
          { key: 'u', repeat: true },
          { key: 'p', repeat: true },
          { key: 'm', repeat: true },
          { key: 'Enter', repeat: true },
          { key: ' ', repeat: true },
          { key: 'z', ctrlKey: true, repeat: true },
          { key: '1', repeat: false },
          { key: 'ArrowRight', repeat: false },
        ];
        const fieldResults = fieldKeys.map(c => {
          const ev = new KeyboardEvent('keydown', { ...c, bubbles: true, cancelable: true });
          inp.dispatchEvent(ev);
          return { key: c.key, repeat: c.repeat, prevented: ev.defaultPrevented };
        });
        const stateAfterField = { scene: S.scene, sel: UI.sel, soundSame: SAVE.settings.sound === soundBefore };
        inp.remove();

        // Focused Settings <select> and <input type="range"> retain native handling too.
        showScene('settings');
        const selEl = $('s-difficulty');
        selEl.focus();
        const selEv = new KeyboardEvent('keydown', { key: 'ArrowDown', repeat: true, bubbles: true, cancelable: true });
        selEl.dispatchEvent(selEv);
        const rngEl = $('s-volume');
        rngEl.focus();
        const rngEv = new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: true, bubbles: true, cancelable: true });
        rngEl.dispatchEvent(rngEv);
        return { modResults, fieldResults, stateAfterField, selPrevented: selEv.defaultPrevented, rngPrevented: rngEv.defaultPrevented };
      });
      trace.nativeChecks = nativeChecks;
      t.equal(nativeChecks.modResults.every(x => !x.prevented), true, 'browser modifier shortcuts never intercepted');
      t.equal(nativeChecks.fieldResults.every(x => !x.prevented), true, 'focused text field keys never intercepted');
      t.equal(nativeChecks.stateAfterField, { scene: 'game', sel: -1, soundSame: true }, 'focused text field never mutates game state');
      t.equal([nativeChecks.selPrevented, nativeChecks.rngPrevented], [false, false], 'Settings <select> and <input type=range> keep native arrow handling');

      await saveTrace('w4-s2-03-transitions-desktop.json', trace);
    },
  },
  {
    name: 'W4-S2-03 (focus-and-cancel, w5s1_held_command): HUD focus transfers visibly to #cv on Arrow/Q/E/V aim so Enter places once, direct button Enter stays native, Trail held commands act once, and pad B cancels moved drag without Undo',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, hudAim: [], trailHeld: {} };
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'undo', 3);

      // 1. Focus HUD button (#b-pause), then aim by ArrowRight, Q, E, and V -> focus moves to #cv and Enter places once.
      for (const aimKey of ['ArrowRight', 'q', 'e', 'v']) {
        await t.game('newGame', { mode: 'classic', seed: 321 });
        await t.waitFrames(2);
        await p.evaluate(() => { $('b-pause').focus({ preventScroll: true }); });
        t.equal(await p.evaluate(() => document.activeElement?.id), 'b-pause', `${aimKey}: #b-pause initially focused`);
        await p.keyboard.press(aimKey);
        const afterAim = await p.evaluate(() => ({
          active: document.activeElement?.id,
          focusVisible: document.activeElement === $('cv') && $('cv').matches(':focus-visible'),
          sel: UI.sel,
          ghost: UI.ghost ? { ...UI.ghost } : null,
          scene: S.scene,
        }));
        if (aimKey === 'ArrowRight') await saveFrame(t, 'w4-s2-03-focus-aim');
        t.equal([afterAim.active, afterAim.scene], ['cv', 'game'], `${aimKey}: focus transfers from #b-pause to #cv`);
        t.expect(afterAim.sel >= 0 && afterAim.ghost && afterAim.ghost.valid, `${aimKey}: acquires valid board aim`);

        // Now press Enter -> places aimed piece ONCE, never clicks #b-pause!
        await p.keyboard.press('Enter');
        const afterConfirm = await p.evaluate(() => ({ scene: S.scene, placed: S.placed, score: S.score, sel: UI.sel }));
        t.equal([afterConfirm.scene, afterConfirm.placed, afterConfirm.sel], ['game', 1, -1],
          `${aimKey} -> Enter: places piece once without pausing`);
        t.expect(afterConfirm.score > 0, `${aimKey} -> Enter: scored (${afterConfirm.score})`);
        trace.hudAim.push({ aimKey, afterAim, afterConfirm });
      }

      // Direct Enter on focused #b-pause (no prior aim key) stays native and pauses ONCE (repeat does not resume).
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await p.locator('#b-pause').focus();
      await p.keyboard.press('Enter');
      const pausedState = await p.evaluate(() => {
        const sc0 = S.scene;
        const rep = new KeyboardEvent('keydown', { key: 'Enter', repeat: true, bubbles: true, cancelable: true });
        (document.activeElement || window).dispatchEvent(rep);
        return { sc0, repPrevented: rep.defaultPrevented, scAfterRep: S.scene };
      });
      t.equal(pausedState, { sc0: 'pause', repPrevented: true, scAfterRep: 'pause' },
        'direct button Enter stays native to pause, and repeat is suppressed');

      // 2. Trail with 3 reversible moves: hold U, Ctrl+Z, H (Clue!), Escape, M, P, Enter, Space across boundaries.
      await t.game('newGame', { mode: 'trail', level: 'valley-of-vapors' });
      const trailRes = await p.evaluate(() => {
        const out = {};
        // Make 3 legal placements (using open cells in the puzzle) to build 3 reversible moves.
        const placedMoves = [];
        for (let step = 0; step < 3; step++) {
          let moved = false;
          for (let k = 0; k < 3 && !moved; k++) {
            const tr = S.tray[k]; if (!tr) continue;
            const pc = PIECES[tr.id];
            for (let r = 0; r <= 9 - pc.h && !moved; r++) {
              for (let c = 0; c <= 9 - pc.wd && !moved; c++) {
                if (canPlace(S.board, pc.id, r, c)) {
                  const res = doPlace(k, r, c);
                  if (res.ok && !S.over) { placedMoves.push([k, r, c]); moved = true; }
                }
              }
            }
          }
        }
        out.placedCount = placedMoves.length;
        out.stackBefore = S.undoStack.length;

        // Hold H in Trail: opens Clue sheet ONCE (repeats must not immediately close it!).
        const hLog = [];
        for (const repeat of [false, true, true]) {
          const ev = new KeyboardEvent('keydown', { key: 'h', repeat, bubbles: true, cancelable: true });
          (document.activeElement || window).dispatchEvent(ev);
          hLog.push({ repeat, prevented: ev.defaultPrevented, open: $('clue-sheet').open });
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'h', bubbles: true, cancelable: true }));
        // Hold Escape to close Clue sheet ONCE (must not pause on repeat!).
        const clueEscLog = [];
        for (const repeat of [false, true, true]) {
          const ev = new KeyboardEvent('keydown', { key: 'Escape', repeat, bubbles: true, cancelable: true });
          (document.activeElement || window).dispatchEvent(ev);
          clueEscLog.push({ repeat, prevented: ev.defaultPrevented, open: $('clue-sheet').open, scene: S.scene });
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'Escape', bubbles: true, cancelable: true }));
        out.clueHold = { hLog, clueEscLog };

        // Hold U on Trail with 3 moves in stack: reverses ONLY 1 move (3 -> 2), never drains stack!
        const uLog = [];
        for (const repeat of [false, true, true]) {
          const ev = new KeyboardEvent('keydown', { key: 'u', repeat, bubbles: true, cancelable: true });
          (document.activeElement || window).dispatchEvent(ev);
          uLog.push({ repeat, prevented: ev.defaultPrevented, stack: S.undoStack.length, undosUsed: S.undosUsed });
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'u', bubbles: true, cancelable: true }));
        out.trailUHold = uLog;

        // Hold Ctrl+Z: reverses ONLY 1 more move (2 -> 1).
        const zLog = [];
        for (const repeat of [false, true, true]) {
          const ev = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, repeat, bubbles: true, cancelable: true });
          (document.activeElement || window).dispatchEvent(ev);
          zLog.push({ repeat, prevented: ev.defaultPrevented, stack: S.undoStack.length, undosUsed: S.undosUsed });
        }
        window.dispatchEvent(new KeyboardEvent('keyup', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true }));
        out.trailZHold = zLog;
        return out;
      });
      trace.trailHeld = trailRes;
      t.equal(trailRes.placedCount, 3, 'Trail built 3 reversible moves');
      t.equal(trailRes.clueHold.hLog.map(x => x.open), [true, true, true], 'held H opens Trail Clue once and keeps it open');
      t.equal(trailRes.clueHold.clueEscLog.map(x => [x.open, x.scene]), [[false, 'game'], [false, 'game'], [false, 'game']],
        'held Escape closes Clue once without pausing');
      t.equal(trailRes.trailUHold.map(x => [x.stack, x.undosUsed]), [[2, 1], [2, 1], [2, 1]],
        'held U in Trail undoes exactly 1 of 3 moves');
      t.equal(trailRes.trailZHold.map(x => [x.stack, x.undosUsed]), [[1, 2], [1, 2], [1, 2]],
        'held Ctrl+Z in Trail undoes exactly 1 more move');

      // 3. Moved drag with history and no selection: pad B cancels drag without Undo debit, stale release is inert, fresh B reverses.
      await t.game('newGame', { mode: 'classic', seed: 321 });
      t.equal((await t.game('act', 'place', 0, 2, 2)).ok, true, 'opening i4h placed at (2,2)');
      const padCancel = await p.evaluate(() => {
        const b = LAY.board, sl = LAY.slots[1], rect = cv.getBoundingClientRect();
        const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
        const bx = b.gx + 4.5 * b.cell, by = b.gy + 4.5 * b.cell;
        const pType = innerWidth <= 640 ? 'touch' : 'mouse';
        cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 41, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + sx, clientY: rect.top + sy, bubbles: true }));
        cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 41, pointerType: pType, isPrimary: true, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
        const midDrag = { moved: !!(UI.drag && UI.drag.moved), sel: UI.sel, placed: S.placed, undoLeft: S.undoLeft };
        padButton('B');
        const afterB1 = { drag: UI.drag, ghost: UI.ghost, sel: UI.sel, placed: S.placed, undoLeft: S.undoLeft };
        // Stale release of original pointer must be inert
        cv.dispatchEvent(new PointerEvent('pointerup', { pointerId: 41, pointerType: pType, isPrimary: true, button: 0, clientX: rect.left + bx, clientY: rect.top + by, bubbles: true }));
        const afterStaleUp = { drag: UI.drag, placed: S.placed, undoLeft: S.undoLeft, score: S.score };
        // Fresh second B reverses the opening four
        padButton('B');
        const afterB2 = { placed: S.placed, undoLeft: S.undoLeft, score: S.score };
        return { midDrag, afterB1, afterStaleUp, afterB2 };
      });
      trace.padCancel = padCancel;
      t.equal(padCancel.midDrag, { moved: true, sel: -1, placed: 1, undoLeft: 3 }, 'moved drag has sel=-1 and history');
      t.equal(padCancel.afterB1, { drag: null, ghost: null, sel: -1, placed: 1, undoLeft: 3 }, 'first pad B cancels drag without Undo');
      t.equal(padCancel.afterStaleUp, { drag: null, placed: 1, undoLeft: 3, score: 4 }, 'stale pointerup after B cancel is inert');
      t.equal(padCancel.afterB2, { placed: 0, undoLeft: 2, score: 0 }, 'fresh second pad B reverses opening four');

      await saveTrace(`w4-s2-03-focus-trail-${t.viewport}.json`, trace);
    },
  },
];
