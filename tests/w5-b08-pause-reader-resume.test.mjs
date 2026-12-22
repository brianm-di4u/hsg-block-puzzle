// WF-7 Wave 5, Batch W5-B08 — W6-S5-05:
// pause_reader_and_act_resume_lifecycle:
// Opening Board Reader from Pause (#b-pause-reader) keeps Pause state and held audio intact,
// lets the player inspect rows/tray/previews without spurious unpause, restores #sc-pause and
// #b-pause-reader focus on close (#reader-close / #reader-done / Escape) when no move was made,
// cleanly leaves Pause into active play if the player confirms a placement or Undo inside the reader,
// and routes both resumeGame() and window.__game.act('resume') through the canonical resume path
// firing sfx('resume') and restoring active audio consistently.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B08_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s5-05', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function pressBtn(p, mobile, sel) {
  if (mobile) await p.locator(sel).tap();
  else await p.locator(sel).click();
}

export const tests = [
  {
    name: 'W6-S5-05 pause_reader_and_act_resume_lifecycle (inspect-only returns to Pause with audio held; reader place/undo resumes into game)',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';

      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      await t.game('act', 'setting', 'music', true);
      await t.game('act', 'setting', 'ambience', true);

      // Start Classic via real gesture so WebAudio context unlocks cleanly and starts scheduling bars.
      await pressBtn(p, mobile, '#b-classic');
      await p.waitForFunction(() => S.scene === 'game' && AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held, null, { timeout: 5000 });
      await p.evaluate(() => {
        S.board.fill(0);
        S.tray = [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }];
        S.score = 40;
        S.placed = 0;
        S.undoLeft = 1;
        S.undoStack = [];
        dirty = true;
      });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);

      // 1. Pause via #b-pause -> audio held, UI.pausedAt set, #sc-pause.on.
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
      const atPause = await p.evaluate(() => ({
        scene: S.scene,
        pausedAt: UI.pausedAt,
        audio: window.__game.act('audioState'),
        cues: CUE_LOG.slice(),
        heard: HEARD_LOG.slice(),
      }));
      t.equal(atPause.scene, 'pause', 'Pause sets S.scene=pause');
      t.expect(typeof atPause.pausedAt === 'number' && atPause.pausedAt > 0, 'Pause records UI.pausedAt');
      t.equal(atPause.audio.held, true, 'Pause holds AU.kit.held=true');
      t.equal(atPause.cues.includes('pause'), true, 'Pause fires pause cue');
      const pausedAt0 = atPause.pausedAt;
      const heldBars0 = atPause.audio.bars;

      // 2. Open Board Reader via #b-pause-reader, inspect rows & preview slot WITHOUT placing, then close via #reader-close.
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#b-pause-reader');
      await p.waitForSelector('#sc-reader.on', { timeout: 4000 });
      const whileReaderOpen = await p.evaluate(() => ({
        scene: S.scene,
        pausedAt: UI.pausedAt,
        readerOpen: $('sc-reader').classList.contains('on'),
        pauseOn: $('sc-pause').classList.contains('on'),
        pauseInert: $('sc-pause').inert,
        readerInert: $('sc-reader').inert,
        activeId: document.activeElement?.id || '',
        doneText: $('reader-done').textContent.trim(),
        audio: window.__game.act('audioState'),
        cues: CUE_LOG.slice(),
        heard: HEARD_LOG.slice(),
      }));
      t.equal(whileReaderOpen.scene, 'pause', 'opening Board Reader from Pause keeps S.scene=pause');
      t.equal(whileReaderOpen.pausedAt, pausedAt0, 'opening Board Reader from Pause preserves UI.pausedAt');
      t.equal([whileReaderOpen.readerOpen, whileReaderOpen.pauseInert, whileReaderOpen.readerInert, whileReaderOpen.activeId],
        [true, true, false, 'reader-close'], 'Board Reader opens modal over inert Pause and focuses #reader-close');
      t.equal(whileReaderOpen.doneText, 'Back to pause', 'footer button reads Back to pause while opened from Pause');
      t.equal(whileReaderOpen.audio.held, true, 'audio stays held while Board Reader is open from Pause');
      t.equal(whileReaderOpen.audio.bars, heldBars0, 'held music bars do not advance when opening Board Reader from Pause');
      t.equal(whileReaderOpen.cues.includes('resume'), false, 'no spurious resume cue when opening Board Reader from Pause');
      await saveShot(t, 'pause-to-reader-open');

      // Inspect row 2, select slot 1, aim with Next valid spot, cancel aim — all WITHOUT placing!
      await pressBtn(p, mobile, '#rd-row-next');
      await pressBtn(p, mobile, '#rd-slot-0');
      await pressBtn(p, mobile, '#rd-next-valid');
      const midInspect = await p.evaluate(() => ({
        scene: S.scene,
        pausedAt: UI.pausedAt,
        sel: UI.sel,
        ghostValid: !!(UI.ghost && UI.ghost.valid),
        confirmDis: $('rd-confirm').disabled,
        held: AU.kit ? AU.kit.held : null,
        bars: window.__game.act('audioState').bars,
        placed: S.placed,
      }));
      t.equal([midInspect.scene, midInspect.pausedAt, midInspect.sel, midInspect.ghostValid, midInspect.confirmDis, midInspect.held, midInspect.bars, midInspect.placed],
        ['pause', pausedAt0, 0, true, false, true, heldBars0, 0],
        'inspecting slots and aiming inside Pause -> Board Reader keeps Pause and held audio intact');

      // Close via #reader-close WITHOUT placing -> restores #sc-pause cleanly, clears preview, restores focus to #b-pause-reader!
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#reader-close');
      await p.waitForFunction(() => !$('sc-reader').classList.contains('on'), null, { timeout: 4000 });
      const afterCloseBtn = await p.evaluate(() => ({
        scene: S.scene,
        pausedAt: UI.pausedAt,
        pauseOn: $('sc-pause').classList.contains('on'),
        pauseInert: $('sc-pause').inert,
        cvInert: cv.inert,
        sel: UI.sel,
        ghost: UI.ghost,
        activeId: document.activeElement?.id || '',
        doneText: $('reader-done').textContent.trim(),
        audio: window.__game.act('audioState'),
        cues: CUE_LOG.slice(),
        heard: HEARD_LOG.slice(),
      }));
      t.equal(afterCloseBtn.scene, 'pause', '#reader-close restores S.scene=pause');
      t.equal(afterCloseBtn.pausedAt, pausedAt0, '#reader-close preserves UI.pausedAt');
      t.equal([afterCloseBtn.pauseOn, afterCloseBtn.pauseInert, afterCloseBtn.cvInert], [true, false, true],
        '#reader-close restores active #sc-pause with board still inert');
      t.equal([afterCloseBtn.sel, afterCloseBtn.ghost], [-1, null], '#reader-close clears temporary preview aim when returning to Pause');
      t.equal(afterCloseBtn.activeId, 'b-pause-reader', '#reader-close restores focus to #b-pause-reader');
      t.equal([afterCloseBtn.audio.held, afterCloseBtn.audio.bars], [true, heldBars0], '#reader-close keeps audio held with 0 bar advance');
      t.equal(afterCloseBtn.cues, ['click'], '#reader-close fires single menu latch and zero resume cues');
      await saveShot(t, 'pause-restored-after-reader');

      // 3. Reopen via #b-pause-reader and close via Escape -> identical return to #sc-pause!
      await pressBtn(p, mobile, '#b-pause-reader');
      await p.waitForSelector('#sc-reader.on', { timeout: 4000 });
      await t.game('act', 'clearCues');
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !$('sc-reader').classList.contains('on'), null, { timeout: 4000 });
      const afterEsc = await p.evaluate(() => ({
        scene: S.scene,
        pausedAt: UI.pausedAt,
        pauseOn: $('sc-pause').classList.contains('on'),
        pauseInert: $('sc-pause').inert,
        activeId: document.activeElement?.id || '',
        held: AU.kit ? AU.kit.held : null,
        cues: CUE_LOG.slice(),
      }));
      t.equal([afterEsc.scene, afterEsc.pausedAt, afterEsc.pauseOn, afterEsc.pauseInert, afterEsc.activeId, afterEsc.held],
        ['pause', pausedAt0, true, false, 'b-pause-reader', true],
        'Escape from Pause -> Board Reader restores #sc-pause, focus, and held audio');
      t.equal(afterEsc.cues, ['click'], 'Escape fires single menu latch and zero resume cues');

      // 4. Open from Pause and ACTUALLY PLACE a piece via #rd-confirm -> transitions out of Pause into game, then Undo also works!
      await pressBtn(p, mobile, '#b-pause-reader');
      await p.waitForSelector('#sc-reader.on', { timeout: 4000 });
      await pressBtn(p, mobile, '#rd-slot-0');
      await pressBtn(p, mobile, '#rd-confirm');
      const afterReaderPlace = await p.evaluate(() => ({
        scene: S.scene,
        pausedAt: UI.pausedAt,
        pauseOn: $('sc-pause').classList.contains('on'),
        readerOn: $('sc-reader').classList.contains('on'),
        placed: S.placed,
        doneText: $('reader-done').textContent.trim(),
        held: AU.kit ? AU.kit.held : null,
      }));
      t.equal([afterReaderPlace.scene, afterReaderPlace.pausedAt, afterReaderPlace.pauseOn, afterReaderPlace.readerOn, afterReaderPlace.placed, afterReaderPlace.doneText, afterReaderPlace.held],
        ['game', null, false, true, 1, 'Back to board', false],
        'confirming a placement inside Pause -> Board Reader exits Pause cleanly into active play while keeping reader open');
      await pressBtn(p, mobile, '#reader-done');
      await p.waitForFunction(() => !$('sc-reader').classList.contains('on'), null, { timeout: 4000 });
      const afterPlaceClose = await p.evaluate(() => ({
        scene: S.scene,
        pauseOn: $('sc-pause').classList.contains('on'),
        activeId: document.activeElement?.id || '',
      }));
      t.equal([afterPlaceClose.scene, afterPlaceClose.pauseOn, afterPlaceClose.activeId], ['game', false, 'cv'],
        'closing reader after making a move returns to active game and focuses #cv');

      // Also verify Pause -> Board Reader -> #rd-undo transitions cleanly out of Pause and undoes the placement!
      await pressBtn(p, mobile, '#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
      await pressBtn(p, mobile, '#b-pause-reader');
      await p.waitForSelector('#sc-reader.on', { timeout: 4000 });
      const undoReadyInPausedReader = await p.evaluate(() => ({
        scene: S.scene,
        undoDis: $('rd-undo').disabled,
        held: AU.kit ? AU.kit.held : null,
      }));
      t.equal([undoReadyInPausedReader.scene, undoReadyInPausedReader.undoDis, undoReadyInPausedReader.held],
        ['pause', false, true], '#rd-undo stays enabled inside Pause -> Board Reader when undo is available');
      await pressBtn(p, mobile, '#rd-undo');
      const afterReaderUndo = await p.evaluate(() => ({
        scene: S.scene,
        pausedAt: UI.pausedAt,
        pauseOn: $('sc-pause').classList.contains('on'),
        readerOn: $('sc-reader').classList.contains('on'),
        placed: S.placed,
        held: AU.kit ? AU.kit.held : null,
      }));
      t.equal([afterReaderUndo.scene, afterReaderUndo.pausedAt, afterReaderUndo.pauseOn, afterReaderUndo.readerOn, afterReaderUndo.placed, afterReaderUndo.held],
        ['game', null, false, true, 0, false],
        'triggering #rd-undo inside Pause -> Board Reader exits Pause cleanly and restores prior board');
      await pressBtn(p, mobile, '#reader-close');
      await p.waitForFunction(() => !$('sc-reader').classList.contains('on'), null, { timeout: 4000 });
    },
  },
  {
    name: 'W6-S5-05 act(resume) parity: both resumeGame() and window.__game.act(resume) fire sfx(resume) and restore active audio consistently',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';

      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      await t.game('act', 'setting', 'music', true);
      await t.game('act', 'setting', 'ambience', true);

      await pressBtn(p, mobile, '#b-classic');
      await p.waitForFunction(() => S.scene === 'game' && AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held, null, { timeout: 5000 });

      // 1. Canonical #b-resume / resumeGame()
      await pressBtn(p, mobile, '#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#b-resume');
      await p.waitForFunction(() => S.scene === 'game' && AU.kit && !AU.kit.held, null, { timeout: 4000 });
      const viaBtn = await p.evaluate(() => ({
        scene: S.scene,
        pausedAt: UI.pausedAt,
        held: AU.kit ? AU.kit.held : null,
        state: AU.ctx ? AU.ctx.state : null,
        cues: CUE_LOG.slice(),
        heard: HEARD_LOG.slice(),
      }));
      t.equal([viaBtn.scene, viaBtn.pausedAt, viaBtn.held, viaBtn.state], ['game', null, false, 'running'],
        'resumeGame() restores active game and audio');
      t.equal([viaBtn.cues.filter(c => c === 'resume').length, viaBtn.heard.filter(c => c === 'resume').length], [1, 1],
        'resumeGame() fires and hears 1 resume cue');

      // 2. window.__game.act('resume') from Pause must match resumeGame() identically!
      await t.game('act', 'pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
      await t.game('act', 'clearCues');
      const actRet = await t.game('act', 'resume');
      await p.waitForFunction(() => S.scene === 'game' && AU.kit && !AU.kit.held, null, { timeout: 4000 });
      const viaAct = await p.evaluate(() => ({
        scene: S.scene,
        pausedAt: UI.pausedAt,
        held: AU.kit ? AU.kit.held : null,
        state: AU.ctx ? AU.ctx.state : null,
        cues: CUE_LOG.slice(),
        heard: HEARD_LOG.slice(),
      }));
      t.equal(actRet, 'game', "act('resume') returns 'game'");
      t.equal([viaAct.scene, viaAct.pausedAt, viaAct.held, viaAct.state], ['game', null, false, 'running'],
        "act('resume') restores active game and running unheld audio");
      t.equal([viaAct.cues.filter(c => c === 'resume').length, viaAct.heard.filter(c => c === 'resume').length], [1, 1],
        "act('resume') fires and hears 1 resume cue (matching resumeGame())");
    },
  },
];
