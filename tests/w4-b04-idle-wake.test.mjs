// WF-7 W4-B04 — W3-S5-04 (merging W6-S6-15):
// Put the frame callback loop to sleep when drawing stops; centralize wake/scheduling across
// dirty state, input, decode, tip/hint/end timers, resize, visibility, motion, and gamepad;
// suspend pad polling when unfocused, hidden, or behind a hosted parent dialog and require neutral on return.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W4_B04_OUT_DIR || '';
const CHANNEL = 'hsg-scores-v1';
const GAME = 'block-puzzle';

function saveTrace(t, name, data) {
  const dir = OUT_DIR ? path.join(OUT_DIR, 'traces') : t.shotDir;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2));
}

function emptyBoard() {
  return new Array(81).fill(0);
}

function doomedBoard() {
  return Array.from({ length: 81 }, (_, k) => (k % 2 ? 0 : (k % 6) + 1));
}

// External rAF scheduler instrumentation injected before page script runs.
// Separates game loop() rAF requests from harness/test rAF calls without mutating game code.
const RAF_PROBE_INIT = () => {
  const origRaf = window.requestAnimationFrame.bind(window);
  const origCancel = window.cancelAnimationFrame.bind(window);
  const activeGameIds = new Set();
  const stats = {
    gameScheduled: 0,
    gameExecuted: 0,
    gameCancelled: 0,
    otherScheduled: 0,
    activeGameCount: 0,
    maxConcurrentGame: 0,
  };
  window.__rafProbe = {
    stats,
    snap() {
      return { ...stats };
    },
  };
  window.requestAnimationFrame = function instrumentedRaf(cb) {
    const isGameLoop = !!(cb && cb.name === 'loop');
    if (!isGameLoop) {
      stats.otherScheduled++;
      return origRaf(cb);
    }
    stats.gameScheduled++;
    let id = 0;
    const wrapped = (ts) => {
      activeGameIds.delete(id);
      stats.activeGameCount = activeGameIds.size;
      stats.gameExecuted++;
      return cb(ts);
    };
    id = origRaf(wrapped);
    activeGameIds.add(id);
    stats.activeGameCount = activeGameIds.size;
    if (stats.activeGameCount > stats.maxConcurrentGame) {
      stats.maxConcurrentGame = stats.activeGameCount;
    }
    return id;
  };
  window.cancelAnimationFrame = function instrumentedCancel(id) {
    if (activeGameIds.delete(id)) {
      stats.gameCancelled++;
      stats.activeGameCount = activeGameIds.size;
    }
    return origCancel(id);
  };
};

async function measureQuietWindow(page, ms = 260) {
  // Wait 3 real frames so any single in-flight settle callback finishes before the quiet window opens.
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const before = await page.evaluate(() => ({
    raf: window.__rafProbe.snap(),
    perf: window.__game.act('perf'),
    needs: needsAnim(),
  }));
  await page.waitForTimeout(ms);
  const after = await page.evaluate(() => ({
    raf: window.__rafProbe.snap(),
    perf: window.__game.act('perf'),
    needs: needsAnim(),
  }));
  return {
    gameScheduledDelta: after.raf.gameScheduled - before.raf.gameScheduled,
    gameExecutedDelta: after.raf.gameExecuted - before.raf.gameExecuted,
    callbacksDelta: after.perf.callbacks - before.perf.callbacks,
    drawsDelta: after.perf.draws - before.perf.draws,
    waterDrawsDelta: after.perf.waterDraws - before.perf.waterDraws,
    activeGameCount: after.raf.activeGameCount,
    maxConcurrentGame: after.raf.maxConcurrentGame,
    needsBefore: before.needs,
    needsAfter: after.needs,
  };
}

async function mountHostedForPad(page, childUrl) {
  const origin = new URL(childUrl).origin;
  const hostUrl = new URL('/play/block-puzzle/', origin).href;
  await page.route('**/play/block-puzzle/', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;display:flex;flex-direction:column}
      #parent-bar{display:flex;gap:8px;padding:4px;background:#111;color:#fff}
      #game-frame{flex:1;width:100%;border:0;display:block}</style></head>
      <body>
        <div id="parent-bar">
          <button id="outside-btn" type="button">Outside Host</button>
          <button id="parent-dialog-close" type="button" hidden>Close Dialog</button>
        </div>
        <iframe id="game-frame" title="Game"></iframe>
      </body></html>`,
  }));
  await page.goto(hostUrl);
  await page.evaluate(({ url, channel, game }) => {
    window.__msgs = [];
    const frame = document.getElementById('game-frame');
    window.addEventListener('message', e => {
      if (e.source === frame.contentWindow) window.__msgs.push({ origin: e.origin, data: e.data });
    });
    window.__send = (type, overrides = {}) => {
      frame.contentWindow.postMessage({ channel, game, type, ...overrides }, location.origin);
    };
    frame.src = url;
  }, { url: childUrl, channel: CHANNEL, game: GAME });
  const handle = await page.waitForSelector('#game-frame');
  const f = await handle.contentFrame();
  await f.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
  await f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return {
    f,
    send: (type, ov) => page.evaluate(([tp, o]) => window.__send(tp, o), [type, ov || {}]),
    settle: () => f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))),
  };
}

export const tests = [
  {
    name: 'W3-S5-04 thermal_idle_wake: quiet scenes sleep with 0 loop callbacks/draws; single input, pad reconnect, short hint & pending result wake cleanly',
    url: 'index.html?gl=force',
    initScript: RAF_PROBE_INIT,
    async run(t) {
      const p = t.page;
      await t.seed(77);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'full');

      // Disconnect any virtual controllers cleanly.
      await p.evaluate(() => {
        navigator.getGamepads = () => [];
        PAD.connected = false;
      });

      const trace = { viewport: t.viewport, quiet: {}, wakes: {} };

      // 1. Quiet Title after 30 seconds
      await t.game('scene', 'title');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      await p.evaluate(() => { UI.lastInput = performance.now() - 31000; });
      trace.quiet.title30s = await measureQuietWindow(p, 260);
      t.equal(trace.quiet.title30s.gameScheduledDelta, 0, 'Title >30s schedules 0 game rAF callbacks');
      t.equal(trace.quiet.title30s.callbacksDelta, 0, 'Title >30s executes 0 loop callbacks');
      t.equal(trace.quiet.title30s.drawsDelta, 0, 'Title >30s executes 0 2D draws');
      t.equal(trace.quiet.title30s.waterDrawsDelta, 0, 'Title >30s executes 0 WebGL water draws');

      // 2. Quiet boiling Springs board after 30 seconds (vent + heat 12 + live WebGL water)
      await t.game('newGame', { mode: 'springs' });
      const bSpring = emptyBoard();
      bSpring[40] = 8;
      await t.game('setState', { board: bSpring, heat: 12, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }] });
      await t.game('act', 'hideToast');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      await p.evaluate(() => { UI.lastInput = performance.now() - 31000; });
      trace.quiet.springs30s = await measureQuietWindow(p, 260);
      t.equal(trace.quiet.springs30s.gameScheduledDelta, 0, 'Boiling Springs >30s schedules 0 game rAF callbacks');
      t.equal(trace.quiet.springs30s.callbacksDelta, 0, 'Boiling Springs >30s executes 0 loop callbacks');
      t.equal(trace.quiet.springs30s.drawsDelta, 0, 'Boiling Springs >30s executes 0 2D draws');
      t.equal(trace.quiet.springs30s.waterDrawsDelta, 0, 'Boiling Springs >30s executes 0 WebGL water draws');

      // 3. Pause modal (even with fresh UI.lastInput & active boiling Springs underneath)
      await p.evaluate(() => { UI.lastInput = performance.now(); });
      await t.game('act', 'pause');
      trace.quiet.pause = await measureQuietWindow(p, 260);
      t.equal(trace.quiet.pause.gameScheduledDelta, 0, 'Pause schedules 0 game rAF callbacks');
      t.equal(trace.quiet.pause.callbacksDelta, 0, 'Pause executes 0 loop callbacks');
      t.equal(trace.quiet.pause.drawsDelta, 0, 'Pause executes 0 2D draws');
      t.equal(trace.quiet.pause.waterDrawsDelta, 0, 'Pause executes 0 WebGL water draws');

      // 4. Settings modal
      await t.game('scene', 'settings');
      trace.quiet.settings = await measureQuietWindow(p, 260);
      t.equal(trace.quiet.settings.gameScheduledDelta, 0, 'Settings schedules 0 game rAF callbacks');
      t.equal(trace.quiet.settings.callbacksDelta, 0, 'Settings executes 0 loop callbacks');
      t.equal(trace.quiet.settings.drawsDelta, 0, 'Settings executes 0 2D draws');
      t.equal(trace.quiet.settings.waterDrawsDelta, 0, 'Settings executes 0 WebGL water draws');

      // 5. Reduced-motion idle board (fresh Classic game, immediately asleep without waiting 30s)
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: emptyBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 100, undoLeft: 1 });
      await t.game('act', 'hideToast');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      trace.quiet.reducedIdle = await measureQuietWindow(p, 260);
      t.equal(trace.quiet.reducedIdle.gameScheduledDelta, 0, 'Reduced idle board schedules 0 game rAF callbacks');
      t.equal(trace.quiet.reducedIdle.callbacksDelta, 0, 'Reduced idle board executes 0 loop callbacks');
      t.equal(trace.quiet.reducedIdle.drawsDelta, 0, 'Reduced idle board executes 0 2D draws');
      t.equal(trace.quiet.reducedIdle.waterDrawsDelta, 0, 'Reduced idle board executes 0 WebGL water draws');

      // 6. Resume from asleep reduced board with keyboard (1 -> select, Escape -> cancel) — 1 frame per input, then sleeps
      const kbdBefore = await p.evaluate(() => ({ raf: window.__rafProbe.snap(), perf: window.__game.act('perf') }));
      await p.keyboard.press('1');
      await t.waitFrames(2);
      const kbdSel = await p.evaluate(() => ({ sel: UI.sel, hasGhost: !!UI.ghost, raf: window.__rafProbe.snap(), perf: window.__game.act('perf') }));
      const kbdQuietSel = await measureQuietWindow(p, 180);
      await p.keyboard.press('Escape');
      await t.waitFrames(2);
      const kbdCancel = await p.evaluate(() => ({ sel: UI.sel, ghost: UI.ghost, raf: window.__rafProbe.snap(), perf: window.__game.act('perf') }));
      const kbdQuietAfter = await measureQuietWindow(p, 180);
      trace.wakes.keyboard = {
        selDraws: kbdSel.perf.draws - kbdBefore.perf.draws,
        selCallbacks: kbdSel.perf.callbacks - kbdBefore.perf.callbacks,
        sel: kbdSel.sel,
        hasGhost: kbdSel.hasGhost,
        quietWhileSelected: kbdQuietSel,
        cancelDraws: kbdCancel.perf.draws - kbdSel.perf.draws,
        cancelSel: kbdCancel.sel,
        quietAfterCancel: kbdQuietAfter,
      };
      t.equal(kbdSel.sel, 0, 'keyboard 1 wakes asleep board and selects slot 0');
      t.equal(kbdSel.hasGhost, true, 'keyboard 1 shows ghost preview');
      t.equal(trace.wakes.keyboard.selDraws, 1, 'single keyboard selection draws exactly once');
      t.equal(kbdQuietSel.gameScheduledDelta, 0, 'reduced selected board returns to 0 callbacks while held still');
      t.equal(kbdCancel.sel, -1, 'Escape clears selection');
      t.equal(kbdQuietAfter.gameScheduledDelta, 0, 'board returns to 0 callbacks after cancel');

      // 7. Pointer / tap / mouse wake from sleep
      const slot0 = await p.evaluate(() => {
        const sl = LAY.slots[0];
        return { x: Math.round(sl.x + sl.w / 2), y: Math.round(sl.y + sl.h / 2) };
      });
      const ptrBefore = await p.evaluate(() => ({ perf: window.__game.act('perf'), raf: window.__rafProbe.snap() }));
      if (t.viewport === 'mobile') {
        await t.game('act', 'setting', 'tapPlace', true);
        await t.tap([slot0.x, slot0.y]);
      } else {
        await p.mouse.click(slot0.x, slot0.y);
      }
      await t.waitFrames(2);
      const ptrAfter = await p.evaluate(() => ({ sel: UI.sel, perf: window.__game.act('perf'), raf: window.__rafProbe.snap() }));
      await p.keyboard.press('Escape');
      const ptrQuiet = await measureQuietWindow(p, 180);
      trace.wakes.pointer = {
        sel: ptrAfter.sel,
        drawsDelta: ptrAfter.perf.draws - ptrBefore.perf.draws,
        callbacksDelta: ptrAfter.perf.callbacks - ptrBefore.perf.callbacks,
        quietAfter: ptrQuiet,
      };
      t.equal(ptrAfter.sel, 0, `${t.viewport} pointer/tap wakes asleep board and selects slot 0`);
      t.expect(trace.wakes.pointer.drawsDelta >= 1 && trace.wakes.pointer.drawsDelta <= 3, `pointer wake updates promptly (${trace.wakes.pointer.drawsDelta} draws)`);
      t.equal(ptrQuiet.gameScheduledDelta, 0, 'board returns to 0 callbacks after pointer cancel');

      // 8. Controller reconnect wakes loop, accepts input, and disconnect returns to sleep
      const padRes = await p.evaluate(async () => {
        const pad = {
          id: 'W3-S5-04 pad', index: 0, connected: true, mapping: 'standard',
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
        };
        navigator.getGamepads = () => (pad.connected ? [pad, null, null, null] : []);
        const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
        window.dispatchEvent(new Event('gamepadconnected'));
        await waitFrames(3); // settle needNeutral while all buttons released
        const afterConnect = { connected: PAD.connected, needNeutral: PAD.needNeutral, callbacks: PERF.callbacks };
        pad.buttons[15].pressed = true; // Right -> selects slot 0
        await waitFrames(2);
        pad.buttons[15].pressed = false;
        await waitFrames(2);
        const afterRight = { sel: UI.sel, hasGhost: !!(UI.ghost && UI.ghost.valid) };
        pad.buttons[0].pressed = true; // A -> places slot 0 (o1)
        await waitFrames(2);
        pad.buttons[0].pressed = false;
        await waitFrames(2);
        const afterPlace = { placed: S.placed, score: S.score, slot0: S.tray[0] };
        pad.connected = false;
        window.dispatchEvent(new Event('gamepaddisconnected'));
        await waitFrames(3);
        return { afterConnect, afterRight, afterPlace, connectedAfterDisc: PAD.connected };
      });
      const padQuietAfter = await measureQuietWindow(p, 220);
      trace.wakes.gamepad = { ...padRes, quietAfterDisconnect: padQuietAfter };
      t.equal([padRes.afterConnect.connected, padRes.afterConnect.needNeutral], [true, false], 'gamepadconnected wakes polling and clears neutral');
      t.equal([padRes.afterRight.sel, padRes.afterRight.hasGhost], [0, true], 'connected pad navigates and selects slot 0 via live loop');
      t.equal([padRes.afterPlace.placed, padRes.afterPlace.score, padRes.afterPlace.slot0], [1, 101, null], 'connected pad places piece via live loop');
      t.equal(padRes.connectedAfterDisc, false, 'gamepaddisconnected clears PAD.connected');
      t.equal(padQuietAfter.gameScheduledDelta, 0, 'disconnecting controller returns loop to 0 callbacks');

      // 9. Short-lived Hint wakes on expiry and returns to sleep
      await t.game('setState', { board: emptyBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 100, round: 2, hintRound: 0 });
      await t.waitFrames(2);
      const hintStart = await p.evaluate(() => {
        const r = window.__game.act('hint');
        return { ok: r.ok, connectorDone: UI.hint ? UI.hint.connectorDone : null, perf: window.__game.act('perf'), raf: window.__rafProbe.snap() };
      });
      await t.waitFrames(2);
      const hintMidQuiet = await measureQuietWindow(p, 240);
      // Wait for reduced-motion 950 ms hint connector timer to fire naturally
      await p.waitForFunction(() => !!(UI.hint && UI.hint.connectorDone === true), null, { timeout: 3000 });
      await t.waitFrames(2);
      const hintExpired = await p.evaluate(() => ({ connectorDone: UI.hint?.connectorDone, perf: window.__game.act('perf'), raf: window.__rafProbe.snap() }));
      const hintPostQuiet = await measureQuietWindow(p, 220);
      trace.wakes.hint = {
        ok: hintStart.ok,
        midQuiet: hintMidQuiet,
        expiredConnectorDone: hintExpired.connectorDone,
        drawsAtExpiry: hintExpired.perf.draws - hintStart.perf.draws,
        postQuiet: hintPostQuiet,
      };
      t.equal(hintStart.ok, true, 'hint activated');
      t.equal(hintMidQuiet.gameScheduledDelta, 0, 'reduced hint sleeps during 950 ms connector wait');
      t.equal(hintExpired.connectorDone, true, 'short-lived hint connector retires automatically via timer');
      t.expect(trace.wakes.hint.drawsAtExpiry >= 1, 'hint expiry wakes and redraws board');
      t.equal(hintPostQuiet.gameScheduledDelta, 0, 'hint retirement returns loop to 0 callbacks');

      // 10. Pending result (UI.overAt) opens #sc-over ONCE without UI.skipEnd and then sleeps
      await t.game('setState', { board: doomedBoard(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, placed: 40, undoLeft: 1 });
      await t.waitFrames(2);
      await p.evaluate(() => {
        window.__showEndCount = 0;
        const scOver = document.getElementById('sc-over');
        const mo = new MutationObserver(() => {
          if (scOver.classList.contains('on')) window.__showEndCount++;
        });
        mo.observe(scOver, { attributes: true, attributeFilter: ['class'] });
        window.__overMo = mo;
      });
      const lossRes = await t.game('act', 'place', 0, 0, 1);
      t.equal(lossRes.ok, true, 'final single tile placed to trigger pending result');
      const pendingInfo = await p.evaluate(() => ({ over: S.over, scene: S.scene, overAt: UI.overAt }));
      t.equal([pendingInfo.over, pendingInfo.scene], [true, 'game'], 'game enters pending result state');
      t.expect(pendingInfo.overAt > 0, 'UI.overAt scheduled');
      await p.waitForSelector('#sc-over.on', { timeout: 3000 });
      const overQuiet = await measureQuietWindow(p, 260);
      const overInfo = await p.evaluate(() => {
        if (window.__overMo) window.__overMo.disconnect();
        return { scene: S.scene, overAt: UI.overAt, showEndCount: window.__showEndCount, maxConcurrent: window.__rafProbe.snap().maxConcurrentGame };
      });
      trace.wakes.pendingResult = { pendingInfo, overInfo, overQuiet };
      t.equal([overInfo.scene, overInfo.overAt, overInfo.showEndCount], ['over', 0, 1], 'pending result wakes once and opens #sc-over exactly once');
      t.equal(overQuiet.gameScheduledDelta, 0, '#sc-over settles to 0 game rAF callbacks');
      t.equal(overInfo.maxConcurrent, 1, 'never started duplicate concurrent game loops');

      saveTrace(t, `w4-b04-thermal-idle-wake-${t.viewport}.json`, trace);
      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'tapPlace', false);
    },
  },
  {
    name: 'W3-S5-04 tbqa_idle_wake: individual wake paths (input, decode, tip deadline, resize, visibility) and exception failSafe from sleep',
    url: 'index.html?gl=force',
    initScript: RAF_PROBE_INIT,
    async run(t) {
      const p = t.page;
      const origVp = t.viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      await t.seed(19);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');
      await p.evaluate(() => { navigator.getGamepads = () => []; PAD.connected = false; });

      const trace = { viewport: t.viewport, events: {} };

      try {
        // Start settled reduced board
        await t.game('newGame', { mode: 'classic' });
        await t.game('setState', { board: emptyBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 0, era: 0 });
        await t.game('act', 'hideToast');
        await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
        const baseQuiet = await measureQuietWindow(p, 220);
        t.equal([baseQuiet.gameScheduledDelta, baseQuiet.drawsDelta, baseQuiet.waterDrawsDelta], [0, 0, 0], 'settled reduced board sleeps at 0 callbacks and 0 draws');

        // 1. Input wake
        const in0 = await p.evaluate(() => ({ perf: window.__game.act('perf'), raf: window.__rafProbe.snap() }));
        await p.keyboard.press('1');
        await t.waitFrames(2);
        const in1 = await p.evaluate(() => ({ sel: UI.sel, perf: window.__game.act('perf'), raf: window.__rafProbe.snap() }));
        await p.keyboard.press('Escape');
        const inQuiet = await measureQuietWindow(p, 180);
        trace.events.input = { drawsDelta: in1.perf.draws - in0.perf.draws, sel: in1.sel, quiet: inQuiet };
        t.equal(in1.sel, 0, 'input wake updates selection');
        t.equal(trace.events.input.drawsDelta, 1, 'input wake draws on demand');
        t.equal(inQuiet.gameScheduledDelta, 0, 'input wake returns to sleep');

        // 2. Decode wake (delay assets/era-frontier.webp while asleep, then fulfill and verify wake + paint + sleep)
        let releaseFrontier = null;
        const frontierRoute = async route => {
          const resp = await route.fetch();
          const body = await resp.body();
          const headers = resp.headers();
          await new Promise(res => { releaseFrontier = res; });
          await route.fulfill({ status: resp.status(), headers, body });
        };
        await p.route('**/assets/era-frontier.webp*', frontierRoute);
        try {
          await p.evaluate(() => {
            releaseBackdrop('era-frontier');
            S.score = 160; S.era = 1;
            bgKey = '';
            dirty = true;
          });
          await t.waitFrames(3);
          const beforeDecode = await p.evaluate(() => ({
            loading: ART.loading,
            paintedState: ART.paintedState,
            paintedBackdrop: ART.paintedBackdrop,
            perf: window.__game.act('perf'),
          }));
          t.equal(beforeDecode.paintedState, 'pending', 'Frontier backdrop is pending while delayed');
          const pendingQuiet = await measureQuietWindow(p, 180);
          t.equal(pendingQuiet.gameScheduledDelta, 0, 'no spin while waiting for async image decode');
          t.expect(typeof releaseFrontier === 'function', 'Frontier decode request intercepted');
          releaseFrontier();
          await p.waitForFunction(() => ART.paintedBackdrop === 'era-frontier' && ART.paintedState === 'loaded' && ART.loading === 0, null, { timeout: 6000 });
          await t.waitFrames(2);
          const afterDecode = await p.evaluate(() => ({
            paintedBackdrop: ART.paintedBackdrop,
            paintedState: ART.paintedState,
            perf: window.__game.act('perf'),
          }));
          const decodeQuiet = await measureQuietWindow(p, 180);
          trace.events.decode = { pendingQuiet, drawsDelta: afterDecode.perf.draws - beforeDecode.perf.draws, paintedBackdrop: afterDecode.paintedBackdrop, decodeQuiet };
          t.equal(afterDecode.paintedBackdrop, 'era-frontier', 'decode completion wakes and paints era-frontier');
          t.expect(trace.events.decode.drawsDelta >= 1, 'decode completion triggered on-demand redraw');
          t.equal(decodeQuiet.gameScheduledDelta, 0, 'decode wake returns to 0 callbacks');
        } finally {
          await p.unroute('**/assets/era-frontier.webp*', frontierRoute);
        }

        // 3. Tip deadline wake (active tip expires on its own timer while asleep -> wakes canvas & retires tip pulse)
        await t.game('act', 'setting', 'tipsSeen', false);
        await t.game('newGame', { mode: 'classic' });
        await t.waitFrames(3);
        const tipPre = await p.evaluate(() => {
          // Shorten active tip timer to 140 ms cleanly to test real deadline firing without a 6.5 s wait
          const tObj = UI.tip;
          if (tObj && tObj.cur) {
            clearTimeout(tObj.timer);
            const k = tObj.cur;
            tObj.shown.add('verb'); // so expiring 'goal' retires tip instead of chaining 'verb'
            tObj.endsAt = performance.now() + 140;
            tObj.timer = setTimeout(() => tipExpire(k), 140);
          }
          return { cur: UI.tip?.cur || null, visible: document.getElementById('tip').classList.contains('on'), perf: window.__game.act('perf') };
        });
        await p.waitForFunction(() => !UI.tip || !UI.tip.cur, null, { timeout: 3000 });
        await t.waitFrames(2);
        const tipPost = await p.evaluate(() => ({ cur: UI.tip?.cur || null, visible: document.getElementById('tip').classList.contains('on'), perf: window.__game.act('perf') }));
        const tipQuiet = await measureQuietWindow(p, 180);
        trace.events.tipDeadline = { tipPreCur: tipPre.cur, tipPostCur: tipPost.cur, tipPostVisible: tipPost.visible, drawsDelta: tipPost.perf.draws - tipPre.perf.draws, tipQuiet };
        t.equal([tipPre.cur, tipPre.visible], ['goal', true], 'tip started visible');
        t.equal([tipPost.cur, tipPost.visible], [null, false], 'tip deadline fired and cleared tip');
        t.expect(trace.events.tipDeadline.drawsDelta >= 1, 'tip deadline woke canvas redraw to clear tip highlight');
        t.equal(tipQuiet.gameScheduledDelta, 0, 'tip wake returns to 0 callbacks');
        await t.game('act', 'setting', 'tipsSeen', true);

        // 4. Resize wake
        const rszPre = await p.evaluate(() => ({ vw: VW, vh: VH, perf: window.__game.act('perf') }));
        await p.setViewportSize({ width: origVp.width, height: origVp.height - 40 });
        await t.waitFrames(3);
        const rszMid = await p.evaluate(() => ({ vw: VW, vh: VH, perf: window.__game.act('perf') }));
        const rszQuiet = await measureQuietWindow(p, 180);
        await p.setViewportSize(origVp);
        await t.waitFrames(3);
        trace.events.resize = { prevH: rszPre.vh, nextH: rszMid.vh, drawsDelta: rszMid.perf.draws - rszPre.perf.draws, rszQuiet };
        t.equal(rszMid.vh, origVp.height - 40, 'resize applied new viewport height');
        t.expect(trace.events.resize.drawsDelta >= 1, 'resize woke on-demand render');
        t.equal(rszQuiet.gameScheduledDelta, 0, 'resize wake returns to 0 callbacks');

        // 5. Visibility wake (hide cancels callbacks, show wakes once and timers survive)
        const visRes = await p.evaluate(async () => {
          const waitMs = ms => new Promise(r => setTimeout(r, ms));
          const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
          let hiddenVal = false;
          const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => hiddenVal });
          try {
            // Hide while reduced board is settled
            hiddenVal = true;
            document.dispatchEvent(new Event('visibilitychange'));
            const h0 = { raf: window.__rafProbe.snap(), perf: window.__game.act('perf') };
            dirty = true; // even dirty while hidden must NOT schedule rAF until visible!
            await waitMs(140);
            const h1 = { raf: window.__rafProbe.snap(), perf: window.__game.act('perf') };
            // Show again -> must wake on demand and render!
            hiddenVal = false;
            document.dispatchEvent(new Event('visibilitychange'));
            await waitFrames(3);
            const s1 = { raf: window.__rafProbe.snap(), perf: window.__game.act('perf') };
            return {
              hiddenScheduled: h1.raf.gameScheduled - h0.raf.gameScheduled,
              hiddenDraws: h1.perf.draws - h0.perf.draws,
              showScheduled: s1.raf.gameScheduled - h1.raf.gameScheduled,
              showDraws: s1.perf.draws - h1.perf.draws,
              maxConcurrent: s1.raf.maxConcurrentGame,
            };
          } finally {
            if (desc) Object.defineProperty(document, 'hidden', desc);
            else delete document.hidden;
          }
        });
        const visQuiet = await measureQuietWindow(p, 180);
        trace.events.visibility = { ...visRes, visQuiet };
        t.equal([visRes.hiddenScheduled, visRes.hiddenDraws], [0, 0], 'zero game rAF callbacks or draws while hidden');
        t.expect(visRes.showScheduled >= 1 && visRes.showDraws >= 1, 'returning visible wakes loop and renders on demand');
        t.equal(visQuiet.gameScheduledDelta, 0, 'visibility wake returns to 0 callbacks');
        t.equal(visRes.maxConcurrent, 1, 'no duplicate loop started across all wake events');

        // 6. Exception recovery (failSafe) still triggers after 3 consecutive throws even when starting from sleep
        await p.evaluate(() => { S.tray = [{ id: 'zzz' }, { id: 'zzz' }, null]; dirty = true; });
        await p.waitForFunction(() => S.scene === 'title', null, { timeout: 3000 });
        await t.waitFrames(2);
        const failToast = await p.textContent('#toast');
        trace.events.exceptionRecovery = { scene: (await t.state()).scene, toast: failToast.trim() };
        t.expect(/Something went wrong/.test(failToast), 'exception recovery from sleep reaches failSafe and notifies player');
      } finally {
        await p.setViewportSize(origVp);
        await t.game('act', 'setting', 'motion', 'system');
        await t.game('act', 'setting', 'tipsSeen', true);
      }

      saveTrace(t, `w4-b04-tbqa-idle-wake-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W3-S5-04 tbqa_pad_focus: connected pad suspends loop and commands across blur, hide, hosted dialog and reconnect; fresh press works after neutral',
    url: 'index.html?gl=force',
    async run(t) {
      const p = t.page;
      const baseUrl = p.url();
      await p.context().addInitScript(RAF_PROBE_INIT);
      const host = await mountHostedForPad(p, baseUrl);
      const f = host.f;
      const trace = { viewport: t.viewport };

      // Configure reduced-motion Classic reversible loss + active play checks
      await f.evaluate(() => {
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
        setSetting('undo', 1);
      });
      await host.send('ready');

      // Install fake pad and connect via real gamepadconnected event
      await f.evaluate(() => {
        const pad = {
          id: 'W3-S5-04 focus pad', index: 0, connected: true, mapping: 'standard',
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
        };
        window.__b04pad = pad;
        navigator.getGamepads = () => (pad.connected ? [pad, null, null, null] : []);
        window.dispatchEvent(new Event('gamepadconnected'));
      });
      await f.evaluate(board => {
        newGame({ mode: 'classic', seed: 321 });
        window.__game.setState({ board, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, placed: 40, undoLeft: 1 });
        doPlace(0, 0, 1);
        UI.skipEnd = true;
      }, doomedBoard());
      await f.waitForSelector('#sc-over.on', { timeout: 5000 });
      await host.settle();

      // 1. Blur to parent outside button -> pad polling MUST suspend (0 game rAF callbacks) & ignore held A/B/Down across blur & focus return!
      await p.click('#outside-btn');
      await host.settle();
      const blurQuiet = await measureQuietWindow(f, 220);
      await f.evaluate(() => {
        window.__game.act('clearCues');
        const pad = window.__b04pad;
        pad.buttons[0].pressed = true; // A
        pad.buttons[1].pressed = true; // B
        pad.buttons[13].pressed = true; // Down
      });
      await f.waitForTimeout(160);
      const duringBlur = await f.evaluate(() => ({
        hasFocus: document.hasFocus(),
        scene: S.scene, score: S.score, placed: S.placed, undoLeft: S.undoLeft,
        cues: window.__game.act('cues'),
      }));
      // Return focus while A, B, Down are STILL held!
      await f.focus('#b-again');
      await f.waitForTimeout(180);
      const heldFocusReturn = await f.evaluate(() => ({
        hasFocus: document.hasFocus(),
        needNeutral: PAD.needNeutral,
        scene: S.scene, score: S.score, placed: S.placed, undoLeft: S.undoLeft,
        cues: window.__game.act('cues'),
      }));
      // Release to neutral, then press Down (menu step) + B (Undo loss once)
      await f.evaluate(() => {
        const pad = window.__b04pad;
        pad.buttons[0].pressed = false; pad.buttons[1].pressed = false; pad.buttons[13].pressed = false;
      });
      await f.waitForFunction(() => !PAD.needNeutral, null, { timeout: 3000 });
      await f.evaluate(() => { window.__b04pad.buttons[1].pressed = true; });
      await f.waitForFunction(() => S.scene === 'game', null, { timeout: 3000 });
      await f.evaluate(() => { window.__b04pad.buttons[1].pressed = false; });
      await host.settle();
      const afterFreshBlurUndo = await f.evaluate(() => ({ scene: S.scene, score: S.score, placed: S.placed, undoLeft: S.undoLeft }));
      trace.blur = { blurQuiet, duringBlur, heldFocusReturn, afterFreshBlurUndo };

      t.equal(blurQuiet.gameScheduledDelta, 0, 'connected pad sleeps (0 game rAF callbacks) while document unfocused');
      t.equal([duringBlur.hasFocus, duringBlur.scene, duringBlur.placed, duringBlur.undoLeft, duringBlur.cues], [false, 'over', 41, 1, []], 'blurred pad ignores held A/B/Down with zero audio');
      t.equal([heldFocusReturn.hasFocus, heldFocusReturn.needNeutral, heldFocusReturn.scene, heldFocusReturn.placed, heldFocusReturn.undoLeft, heldFocusReturn.cues], [true, true, 'over', 41, 1, []], 'held A/B/Down across focus return stays blocked until neutral');
      t.equal([afterFreshBlurUndo.scene, afterFreshBlurUndo.score, afterFreshBlurUndo.placed, afterFreshBlurUndo.undoLeft], ['game', 480, 40, 0], 'fresh B after neutral reverses loss once');

      // 2. Hosted Share Score dialog -> pad polling sleeps & ignores held B/A/Down across open and valid closed
      await f.evaluate(board => {
        window.__game.setState({ board, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, placed: 40, undoLeft: 1 });
        doPlace(0, 0, 1);
        UI.skipEnd = true;
      }, doomedBoard());
      await f.waitForSelector('#sc-over.on', { timeout: 5000 });
      await f.waitForSelector('#b-ov-share', { timeout: 5000 });
      await f.click('#b-ov-share');
      await p.evaluate(() => {
        const b = document.getElementById('parent-dialog-close');
        b.hidden = false; b.focus();
      });
      await host.settle();
      const portalQuiet = await measureQuietWindow(f, 220);
      await f.evaluate(() => {
        window.__game.act('clearCues');
        const pad = window.__b04pad;
        pad.buttons[0].pressed = true; pad.buttons[1].pressed = true; pad.buttons[13].pressed = true;
      });
      await f.waitForTimeout(160);
      await host.send('closed');
      await f.waitForTimeout(180);
      const afterPortalHeld = await f.evaluate(() => ({
        portalOpen: PORTAL.open, needNeutral: PAD.needNeutral,
        scene: S.scene, score: S.score, placed: S.placed, undoLeft: S.undoLeft,
        activeId: document.activeElement?.id || '',
        cues: window.__game.act('cues'),
      }));
      await f.evaluate(() => {
        const pad = window.__b04pad;
        pad.buttons[0].pressed = false; pad.buttons[1].pressed = false; pad.buttons[13].pressed = false;
      });
      await f.waitForFunction(() => !PAD.needNeutral, null, { timeout: 3000 });
      await f.evaluate(() => { window.__b04pad.buttons[1].pressed = true; });
      await f.waitForFunction(() => S.scene === 'game', null, { timeout: 3000 });
      await f.evaluate(() => { window.__b04pad.buttons[1].pressed = false; });
      await host.settle();
      const afterPortalFreshB = await f.evaluate(() => ({ scene: S.scene, score: S.score, placed: S.placed, undoLeft: S.undoLeft }));
      trace.hostedDialog = { portalQuiet, afterPortalHeld, afterPortalFreshB };

      t.equal(portalQuiet.gameScheduledDelta, 0, 'connected pad sleeps (0 game rAF callbacks) while hosted dialog is open');
      t.equal([afterPortalHeld.portalOpen, afterPortalHeld.needNeutral, afterPortalHeld.scene, afterPortalHeld.placed, afterPortalHeld.undoLeft, afterPortalHeld.activeId, afterPortalHeld.cues],
        [false, true, 'over', 41, 1, 'b-ov-share', []], 'hosted close restores opener #b-ov-share and blocks held A/B/Down');
      t.equal([afterPortalFreshB.scene, afterPortalFreshB.score, afterPortalFreshB.placed, afterPortalFreshB.undoLeft],
        ['game', 480, 40, 0], 'fresh B after hosted close + neutral reverses loss once');

      // 3. Hide/show + disconnect/reconnect with held direction + A, then verify fresh held navigation repeat works normally
      await f.evaluate(() => {
        newGame({ mode: 'classic', seed: 321 });
        window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 0, placed: 0, undoLeft: 1 });
        cv.focus({ preventScroll: true });
      });
      await host.settle();
      const hideDiscRes = await f.evaluate(async () => {
        const waitMs = ms => new Promise(r => setTimeout(r, ms));
        const waitFrames = n => new Promise(res => { const f = () => (n-- <= 0 ? res() : requestAnimationFrame(f)); f(); });
        const pad = window.__b04pad;
        let hiddenVal = false;
        const desc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hiddenVal });
        try {
          // Hide with A + Right held
          pad.buttons[0].pressed = true; pad.axes[0] = 0.9;
          hiddenVal = true;
          document.dispatchEvent(new Event('visibilitychange'));
          const h0 = window.__rafProbe.snap();
          await waitMs(150);
          const h1 = window.__rafProbe.snap();
          hiddenVal = false;
          document.dispatchEvent(new Event('visibilitychange'));
          await waitMs(150);
          const afterShowHeld = { sel: UI.sel, placed: S.placed, needNeutral: PAD.needNeutral, hiddenScheduled: h1.gameScheduled - h0.gameScheduled };
          // Disconnect while still held, verify 0 callbacks, then reconnect while still held
          pad.connected = false;
          window.dispatchEvent(new Event('gamepaddisconnected'));
          await waitFrames(3);
          const d0 = window.__rafProbe.snap();
          await waitMs(160);
          const d1 = window.__rafProbe.snap();
          pad.connected = true;
          window.dispatchEvent(new Event('gamepadconnected'));
          await waitMs(160);
          const afterReconnHeld = { sel: UI.sel, placed: S.placed, needNeutral: PAD.needNeutral, discScheduled: d1.gameScheduled - d0.gameScheduled };
          // Release -> neutral -> hold Right to verify fresh response AND held repeat navigation!
          pad.buttons[0].pressed = false; pad.axes[0] = 0;
          await waitFrames(3);
          const neutralCleared = !PAD.needNeutral;
          pad.axes[0] = 0.9; // select slot 0 and hold Right to trigger repeat
          await waitFrames(2);
          const firstCol = UI.cur ? UI.cur.c : -1;
          await waitMs(360); // > 240 ms initial repeat delay
          const heldCol = UI.cur ? UI.cur.c : -1;
          pad.axes[0] = 0;
          await waitFrames(2);
          pad.buttons[0].pressed = true; // fresh A places once
          await waitFrames(2);
          pad.buttons[0].pressed = false;
          await waitFrames(2);
          const finalState = { placed: S.placed, score: S.score, maxConcurrent: window.__rafProbe.snap().maxConcurrentGame };
          // Cleanly disconnect pad
          pad.connected = false;
          window.dispatchEvent(new Event('gamepaddisconnected'));
          return { afterShowHeld, afterReconnHeld, neutralCleared, firstCol, heldCol, finalState };
        } finally {
          if (desc) Object.defineProperty(document, 'hidden', desc);
          else delete document.hidden;
        }
      });
      trace.hideAndReconnect = hideDiscRes;

      t.equal([hideDiscRes.afterShowHeld.hiddenScheduled, hideDiscRes.afterShowHeld.sel, hideDiscRes.afterShowHeld.placed, hideDiscRes.afterShowHeld.needNeutral],
        [0, -1, 0, true], 'hidden pad has 0 callbacks and blocks held A+Right across show');
      t.equal([hideDiscRes.afterReconnHeld.discScheduled, hideDiscRes.afterReconnHeld.sel, hideDiscRes.afterReconnHeld.placed, hideDiscRes.afterReconnHeld.needNeutral],
        [0, -1, 0, true], 'disconnected pad has 0 callbacks and blocks held A+Right across reconnect');
      t.equal(hideDiscRes.neutralCleared, true, 'releasing inputs clears needNeutral');
      t.expect(hideDiscRes.firstCol >= 0 && hideDiscRes.heldCol > hideDiscRes.firstCol, `fresh held direction advances cursor normally (${hideDiscRes.firstCol} -> ${hideDiscRes.heldCol})`);
      t.equal([hideDiscRes.finalState.placed, hideDiscRes.finalState.score], [1, 1], 'fresh A places once');
      t.equal(hideDiscRes.finalState.maxConcurrent, 1, 'never started duplicate concurrent loops');

      saveTrace(t, `w4-b04-tbqa-pad-focus-${t.viewport}.json`, trace);
    },
  },
];
