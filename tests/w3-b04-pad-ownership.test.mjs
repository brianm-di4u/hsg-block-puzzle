// WF-7 W3-B04 — W5-P-N03:
// Suspend gamepad command dispatch on blur, hide, hosted parent modal ownership, and disconnect;
// resample held controls and require neutral input before fresh presses on return; preserve
// focused standalone pad play, menu traversal, and prompt gamepad wake without imposing a timer.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W3_B04_OUT_DIR || '';
const CHANNEL = 'hsg-scores-v1';
const GAME = 'block-puzzle';

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

function doomedBoard() {
  return Array.from({ length: 81 }, (_, k) => (k % 2 ? 0 : (k % 6) + 1));
}

async function mountHostedWithSibling(page, childUrl) {
  const origin = new URL(childUrl).origin;
  const hostUrl = new URL('/play/block-puzzle/', origin).href;
  await page.route('**/play/block-puzzle/', route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
      <style>*{box-sizing:border-box}html,body{margin:0;width:100%;height:100%;display:flex;flex-direction:column}
      #parent-bar{display:flex;gap:8px;padding:4px;background:#111;color:#fff}
      #game-frame{flex:1;width:100%;border:0;display:block}
      #sibling-frame{width:0;height:0;border:0}</style></head>
      <body>
        <div id="parent-bar">
          <button id="outside-sibling" type="button">Outside Sibling</button>
          <button id="parent-share-close" type="button" hidden>Close Share Dialog</button>
        </div>
        <iframe id="game-frame" title="Game"></iframe>
        <iframe id="sibling-frame" title="Sibling" src="about:blank"></iframe>
      </body></html>`,
  }));
  await page.goto(hostUrl);
  await page.evaluate(({ url, channel, game }) => {
    window.__msgs = [];
    const frame = document.getElementById('game-frame');
    window.addEventListener('message', e => {
      if (e.source === frame.contentWindow) {
        window.__msgs.push({ origin: e.origin, data: e.data });
      }
    });
    window.__send = (type, overrides = {}) => {
      frame.contentWindow.postMessage({ channel, game, type, ...overrides }, location.origin);
    };
    frame.src = url;
  }, { url: childUrl, channel: CHANNEL, game: GAME });
  const frameHandle = await page.waitForSelector('#game-frame');
  const f = await frameHandle.contentFrame();
  await f.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
  await f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return {
    f,
    msgs: () => page.evaluate(() => window.__msgs.slice()),
    send: (type, ov) => page.evaluate(([tp, o]) => window.__send(tp, o), [type, ov || {}]),
    settle: () => f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))),
  };
}

export const tests = [
  {
    name: 'W5-P-N03 (pad_inactive_result): unfocused visible loss and hosted Share Score dialog block pad B/Start/A/dir without focus steal, sound, or ledger change; forged close stays locked; valid close restores opener once and requires neutral before fresh B Undo',
    async run(t) {
      const p = t.page;
      const baseUrl = p.url();
      const trace = { viewport: t.viewport, sibling: null, shareDialog: null };

      const host = await mountHostedWithSibling(p, baseUrl);
      const f = host.f;

      // Setup reusable helper to enter visible reversible loss (481 pts, 41 placed, 1 Undo left).
      const setupReversibleLoss = async () => {
        await f.evaluate(board => {
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('undo', 1);
          newGame({ mode: 'classic', seed: 12 });
          window.__game.setState({
            board,
            tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
            score: 480,
            placed: 40,
            groups: 12,
            heat: 3,
            undoLeft: 1,
          });
          doPlace(0, 0, 1);
          UI.skipEnd = true;
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        await host.settle();
      };

      const installFakePad = async () => {
        await f.evaluate(() => {
          const pad = {
            id: 'W5-P-N03 pad', index: 0, connected: true, mapping: 'standard',
            axes: [0, 0, 0, 0],
            buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
          };
          window.__w5pad = pad;
          window.__w5origGetPads = navigator.getGamepads;
          navigator.getGamepads = () => (pad.connected ? [pad, null, null, null] : []);
          PAD.connected = true; PAD.dir = ''; PAD.next = 0; PAD.prev = []; PAD.needNeutral = false;
        });
      };

      // --- Part 1: Visible loss with focus moved outside game to focusable sibling button ---
      await setupReversibleLoss();
      await installFakePad();

      // Move real focus to #outside-sibling in the parent document!
      await p.click('#outside-sibling');
      await host.settle();

      const preSibling = await f.evaluate(() => {
        window.__game.act('clearCues');
        return {
          hasFocus: document.hasFocus(),
          scene: S.scene,
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          stackLen: S.undoStack.length,
          resultId: UI.resultId,
          saveJson: JSON.stringify(SAVE.stats),
        };
      });
      const parentActivePre = await p.evaluate(() => document.activeElement?.id || '');
      t.equal([preSibling.hasFocus, parentActivePre, preSibling.scene, preSibling.placed, preSibling.undoLeft],
        [false, 'outside-sibling', 'over', 41, 1], 'game is visible but unfocused on loss with 1 Undo');

      // Press B, Start, A, and Down via pollPad + direct padButton/padDirection while unfocused!
      const whileUnfocused = await f.evaluate(() => {
        const pad = window.__w5pad;
        let tick = 1000;
        const tapBtn = idx => {
          pad.buttons[idx].pressed = true; pollPad(tick += 20);
          pad.buttons[idx].pressed = false; pollPad(tick += 20);
        };
        tapBtn(1); // B
        tapBtn(9); // START
        tapBtn(0); // A
        pad.buttons[13].pressed = true; pollPad(tick += 20); // Down
        pad.buttons[13].pressed = false; pollPad(tick += 20);
        // Also test direct dispatchers bypassed by prosecutor!
        padButton('B');
        padButton('START');
        padButton('A');
        padDirection('Down');
        return {
          hasFocus: document.hasFocus(),
          scene: S.scene,
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          stackLen: S.undoStack.length,
          resultId: UI.resultId,
          cues: window.__game.act('cues'),
          saveJson: JSON.stringify(SAVE.stats),
          needNeutral: PAD.needNeutral,
        };
      });
      const parentActiveDuring = await p.evaluate(() => document.activeElement?.id || '');
      t.equal(parentActiveDuring, 'outside-sibling', 'unfocused pad input never steals focus from sibling');
      t.equal([whileUnfocused.scene, whileUnfocused.score, whileUnfocused.placed, whileUnfocused.undoLeft, whileUnfocused.resultId],
        ['over', 481, 41, 1, preSibling.resultId], 'unfocused pad B/Start/A/Down perform zero in-game action');
      t.equal(whileUnfocused.cues, [], 'unfocused pad produces zero audio cues');
      t.equal(whileUnfocused.saveJson, preSibling.saveJson, 'unfocused pad produces zero ledger change');

      // Hold B during focus return into the game!
      await f.evaluate(() => {
        window.__w5pad.buttons[1].pressed = true;
        pollPad(2000);
      });
      // Return focus into the game iframe while B is STILL held!
      await f.focus('#b-again');
      await host.settle();
      const afterHeldReturn = await f.evaluate(() => {
        pollPad(2040);
        pollPad(2080);
        return {
          hasFocus: document.hasFocus(),
          activeId: document.activeElement?.id || '',
          scene: S.scene,
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          needNeutral: PAD.needNeutral,
          cues: window.__game.act('cues'),
        };
      });
      t.equal([afterHeldReturn.hasFocus, afterHeldReturn.scene, afterHeldReturn.score, afterHeldReturn.placed, afterHeldReturn.undoLeft],
        [true, 'over', 481, 41, 1], 'held B during focus return cannot fire Undo');
      t.equal(afterHeldReturn.cues, [], 'held B during focus return produces zero audio cues');

      // Release B (neutral), then press B anew -> reverses ONCE with board active!
      const afterFreshSiblingB = await f.evaluate(() => {
        const pad = window.__w5pad;
        pad.buttons[1].pressed = false;
        pollPad(2120);
        const neutralCleared = !PAD.needNeutral;
        pad.buttons[1].pressed = true;
        pollPad(2160);
        pad.buttons[1].pressed = false;
        pollPad(2200);
        return {
          neutralCleared,
          scene: S.scene,
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          activeId: document.activeElement?.id || '',
          cues: window.__game.act('cues'),
        };
      });
      t.equal([afterFreshSiblingB.neutralCleared, afterFreshSiblingB.scene, afterFreshSiblingB.score, afterFreshSiblingB.placed, afterFreshSiblingB.undoLeft],
        [true, 'game', 480, 40, 0], 'fresh B after neutral reverses loss once and restores active board');
      t.equal(afterFreshSiblingB.activeId, 'cv', 'reversing loss restores board focus to #cv');
      t.expect(afterFreshSiblingB.cues.includes('undo'), 'fresh B emits undo cue');

      trace.sibling = { preSibling, whileUnfocused, parentActiveDuring, afterHeldReturn, afterFreshSiblingB };

      // --- Part 2: Repeat during a valid same-origin Share Score dialog with forged close -> real close ---
      await host.send('ready');
      await setupReversibleLoss();
      await installFakePad();
      await f.waitForSelector('#b-ov-share', { timeout: 5000 });
      const preShare = await f.evaluate(() => ({
        resultId: UI.resultId,
        runId: UI.shareSnapshot?.runId || '',
        score: S.score,
        placed: S.placed,
        undoLeft: S.undoLeft,
      }));
      t.expect(!!preShare.runId, 'eligible loss has frozen public share runId');

      await f.focus('#b-ov-share');
      await f.click('#b-ov-share');
      await host.settle();
      // Parent displays its Share Score dialog and takes focus onto #parent-share-close.
      await p.evaluate(() => {
        const btn = document.getElementById('parent-share-close');
        btn.hidden = false;
        btn.focus();
      });
      await host.settle();

      const duringShare = await f.evaluate(() => {
        window.__game.act('clearCues');
        const pad = window.__w5pad;
        let tick = 3000;
        const tapBtn = idx => {
          pad.buttons[idx].pressed = true; pollPad(tick += 20);
          pad.buttons[idx].pressed = false; pollPad(tick += 20);
        };
        tapBtn(1); tapBtn(9); tapBtn(0);
        pad.buttons[13].pressed = true; pollPad(tick += 20);
        pad.buttons[13].pressed = false; pollPad(tick += 20);
        padButton('B'); padButton('START'); padButton('A'); padDirection('Down');
        // Now hold B continuously before forged close arrives!
        pad.buttons[1].pressed = true;
        pollPad(tick += 20);
        return {
          portalOpen: PORTAL.open,
          scene: S.scene,
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          runId: UI.shareSnapshot?.runId || '',
          cues: window.__game.act('cues'),
        };
      });
      const parentFocusDuringShare = await p.evaluate(() => document.activeElement?.id || '');
      t.equal([duringShare.portalOpen, duringShare.scene, duringShare.score, duringShare.placed, duringShare.undoLeft, duringShare.runId, parentFocusDuringShare],
        [true, 'over', 481, 41, 1, preShare.runId, 'parent-share-close'],
        'during Share Score dialog, pad actions do nothing and parent keeps focus');
      t.equal(duringShare.cues, [], 'zero cues during hosted Share Score dialog');

      // Inject forged closed messages while B is held -> must be rejected!
      await p.evaluate(({ channel, game }) => {
        const gf = document.getElementById('game-frame').contentWindow;
        const sf = document.getElementById('sibling-frame').contentWindow;
        const ok = { channel, game, type: 'closed' };
        gf.dispatchEvent(new MessageEvent('message', { data: ok, origin: 'https://forged.invalid', source: window }));
        gf.dispatchEvent(new MessageEvent('message', { data: ok, origin: location.origin, source: gf }));
        gf.dispatchEvent(new MessageEvent('message', { data: ok, origin: location.origin, source: sf }));
        gf.dispatchEvent(new MessageEvent('message', { data: { ...ok, channel: 'bad' }, origin: location.origin, source: window }));
        gf.dispatchEvent(new MessageEvent('message', { data: { ...ok, game: 'other' }, origin: location.origin, source: window }));
      }, { channel: CHANNEL, game: GAME });
      await host.settle();

      const afterForgedClose = await f.evaluate(() => {
        pollPad(3300);
        pollPad(3340);
        return {
          portalOpen: PORTAL.open,
          scene: S.scene,
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          cues: window.__game.act('cues'),
        };
      });
      t.equal([afterForgedClose.portalOpen, afterForgedClose.scene, afterForgedClose.placed, afterForgedClose.undoLeft],
        [true, 'over', 41, 1], 'forged closed messages leave hosted dialog locked and held B inert');

      // Track opener focus count and send valid real closed (plus a duplicate closed) while B is STILL held!
      await f.evaluate(() => {
        window.__openerFocusCount = 0;
        const btn = $('b-ov-share');
        const origFocus = btn.focus.bind(btn);
        btn.focus = function (...args) { window.__openerFocusCount++; return origFocus(...args); };
      });
      await host.send('closed');
      await host.send('closed'); // duplicate must not re-restore!
      await host.settle();

      const afterRealCloseHeld = await f.evaluate(() => {
        pollPad(3400);
        pollPad(3440);
        return {
          portalOpen: PORTAL.open,
          hasFocus: document.hasFocus(),
          activeId: document.activeElement?.id || '',
          openerFocusCount: window.__openerFocusCount,
          scene: S.scene,
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          runId: UI.shareSnapshot?.runId || '',
          cues: window.__game.act('cues'),
        };
      });
      t.equal([afterRealCloseHeld.portalOpen, afterRealCloseHeld.hasFocus, afterRealCloseHeld.activeId, afterRealCloseHeld.openerFocusCount],
        [false, true, 'b-ov-share', 1], 'valid hosted close restores exact opener #b-ov-share once with document focus');
      t.equal([afterRealCloseHeld.scene, afterRealCloseHeld.score, afterRealCloseHeld.placed, afterRealCloseHeld.undoLeft, afterRealCloseHeld.runId],
        ['over', 481, 41, 1, preShare.runId], 'held B across valid hosted close cannot fire Undo');

      // Release B, poll neutral, then press B anew -> reverses ONCE with board active!
      const afterFreshShareB = await f.evaluate(() => {
        const pad = window.__w5pad;
        pad.buttons[1].pressed = false;
        pollPad(3500);
        const neutralCleared = !PAD.needNeutral;
        pad.buttons[1].pressed = true;
        pollPad(3540);
        pad.buttons[1].pressed = false;
        pollPad(3580);
        return {
          neutralCleared,
          scene: S.scene,
          score: S.score,
          placed: S.placed,
          undoLeft: S.undoLeft,
          activeId: document.activeElement?.id || '',
          shareSnap: UI.shareSnapshot,
          cues: window.__game.act('cues'),
        };
      });
      t.equal([afterFreshShareB.neutralCleared, afterFreshShareB.scene, afterFreshShareB.score, afterFreshShareB.placed, afterFreshShareB.undoLeft, afterFreshShareB.activeId],
        [true, 'game', 480, 40, 0, 'cv'], 'fresh B after hosted close + neutral reverses once with board active');
      t.equal(afterFreshShareB.shareSnap, null, 'reversing loss retires shareSnapshot');

      trace.shareDialog = { preShare, duringShare, afterForgedClose, afterRealCloseHeld, afterFreshShareB };
      await saveTrace(`w5-p-n03-inactive-result-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W5-P-N03 (pad_restore_navigation): hide/show and disconnect/reconnect with held direction suppress stale repeats and auto-place, then fresh direction + A place cleanly; focused menu traversal and idle gamepad wake stay intact',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'sound', false);
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.waitFrames(2);

      const res = await p.evaluate(() => {
        const origGet = navigator.getGamepads;
        const pad = {
          id: 'W5-P-N03 nav pad', index: 0, connected: true, mapping: 'standard',
          axes: [0, 0, 0, 0],
          buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })),
        };
        let exposed = true;
        navigator.getGamepads = () => (exposed ? [pad, null, null, null] : []);
        PAD.connected = true; PAD.dir = ''; PAD.next = 0; PAD.prev = []; PAD.needNeutral = false;

        let hiddenVal = false;
        const hiddenDesc = Object.getOwnPropertyDescriptor(Document.prototype, 'hidden');
        Object.defineProperty(document, 'hidden', { configurable: true, get: () => hiddenVal });

        const log = [];
        try {
          // 1. Prompt gamepad wake from 30s idle + active navigation with selected piece 0 (i4h).
          cv.focus({ preventScroll: true });
          UI.lastInput = performance.now() - 35000;
          const staleLast = UI.lastInput;
          pad.axes[0] = 0.9; pad.axes[1] = 0; // Right -> auto-selects slot 0 (i4h)
          pollPad(1000);
          const woken = UI.lastInput > staleLast;
          const sel0 = { sel: UI.sel, cur: UI.cur ? { ...UI.cur } : null, ghost: UI.ghost ? { ...UI.ghost } : null };
          // Release, step Right once so we verify active movement.
          pad.axes[0] = 0; pollPad(1040);
          pad.axes[0] = 0.9; pollPad(1080);
          const movedRight = { sel: UI.sel, cur: UI.cur ? { ...UI.cur } : null, dir: PAD.dir, next: PAD.next };
          log.push({ step: 'preHide', woken, sel0, movedRight });

          // 2. Hide and show with Right STILL held (axes[0] = 0.9)!
          hiddenVal = true;
          document.dispatchEvent(new Event('visibilitychange'));
          pollPad(1400);
          pollPad(1600);
          const duringHide = { sel: UI.sel, ghost: UI.ghost, placed: S.placed, needNeutral: PAD.needNeutral };

          hiddenVal = false;
          document.dispatchEvent(new Event('visibilitychange'));
          const activeBeforeShow = document.activeElement?.id || '';
          pollPad(2000);
          pollPad(2300);
          pollPad(2500);
          const afterShowHeld = {
            sel: UI.sel,
            cur: UI.cur ? { ...UI.cur } : null,
            ghost: UI.ghost,
            placed: S.placed,
            score: S.score,
            needNeutral: PAD.needNeutral,
            activeAfterShow: document.activeElement?.id || '',
            activeBeforeShow,
          };
          log.push({ step: 'hideShowHeld', duringHide, afterShowHeld });

          // Release stick to neutral, choose fresh direction (Down), then place with A!
          pad.axes[0] = 0; pad.axes[1] = 0;
          pollPad(2540);
          const neutralAfterShow = !PAD.needNeutral;
          pad.axes[1] = 0.9; // fresh Down -> selects slot 0
          pollPad(2580);
          pad.axes[1] = 0;
          pollPad(2620);
          const aimedAfterShow = { sel: UI.sel, cur: UI.cur ? { ...UI.cur } : null, ghost: UI.ghost ? { ...UI.ghost } : null };
          pad.buttons[0].pressed = true; // A -> places i4h
          pollPad(2660);
          pad.buttons[0].pressed = false;
          pollPad(2700);
          const placedAfterShow = {
            score: S.score, placed: S.placed, tray: S.tray.map(x => x && x.id),
            cells: S.board.flatMap((v, i) => (v ? [i] : [])),
          };
          log.push({ step: 'afterShowFresh', neutralAfterShow, aimedAfterShow, placedAfterShow });

          // 3. Select slot 1 (l4a), hold Left, disconnect and reconnect with Left STILL held!
          pad.buttons[5].pressed = true; pollPad(3000); // RB -> selects slot 1 (l4a)
          pad.buttons[5].pressed = false; pollPad(3040);
          pad.axes[0] = -0.9; pollPad(3080); // Left
          const preDisconnect = { sel: UI.sel, cur: UI.cur ? { ...UI.cur } : null, placed: S.placed };

          // Disconnect while Left is held.
          exposed = false;
          pad.connected = false;
          window.dispatchEvent(new Event('gamepaddisconnected'));
          pollPad(3120);
          const afterDisconnect = { connected: PAD.connected, needNeutral: PAD.needNeutral, cur: UI.cur ? { ...UI.cur } : null };

          // Reconnect while Left is STILL held (and A pressed at connect instant)!
          exposed = true;
          pad.connected = true;
          pad.axes[0] = -0.9;
          pad.buttons[0].pressed = true;
          window.dispatchEvent(new Event('gamepadconnected'));
          pollPad(3500);
          pollPad(3800);
          pollPad(4000);
          const afterReconnectHeld = {
            connected: PAD.connected,
            needNeutral: PAD.needNeutral,
            sel: UI.sel,
            cur: UI.cur ? { ...UI.cur } : null,
            placed: S.placed,
            score: S.score,
          };
          log.push({ step: 'disconnectReconnectHeld', preDisconnect, afterDisconnect, afterReconnectHeld });

          // Release stick + button -> neutral -> fresh Right + A places l4a!
          pad.axes[0] = 0; pad.buttons[0].pressed = false;
          pollPad(4040);
          const neutralAfterReconnect = !PAD.needNeutral;
          const curBeforeFreshRight = UI.cur ? { ...UI.cur } : null;
          pad.axes[0] = 0.9; pollPad(4080);
          pad.axes[0] = 0; pollPad(4120);
          const curAfterFreshRight = UI.cur ? { ...UI.cur } : null;
          // Ensure valid spot (move down if colliding with placed i4h) then place with A.
          if (UI.ghost && !UI.ghost.valid) {
            for (let s = 0; s < 5 && UI.ghost && !UI.ghost.valid; s++) {
              pad.axes[1] = 0.9; pollPad(4160 + s * 80);
              pad.axes[1] = 0; pollPad(4200 + s * 80);
            }
          }
          const target2 = UI.ghost ? { ...UI.ghost } : null;
          pad.buttons[0].pressed = true; pollPad(4800);
          pad.buttons[0].pressed = false; pollPad(4840);
          const placedAfterReconnect = {
            score: S.score, placed: S.placed, tray: S.tray.map(x => x && x.id),
            filledCount: S.board.filter(Boolean).length,
          };
          log.push({ step: 'afterReconnectFresh', neutralAfterReconnect, curBeforeFreshRight, curAfterFreshRight, target2, placedAfterReconnect });

          // 4. Normal focused menu traversal stays intact (Title -> step Down -> A opens scene -> B back).
          showScene('title');
          const titleBefore = document.activeElement?.id || '';
          pad.buttons[13].pressed = true; pollPad(5000); // Down
          pad.buttons[13].pressed = false; pollPad(5040);
          const titleAfterDown = document.activeElement?.id || document.activeElement?.dataset?.mode || '';
          log.push({ step: 'menuTraversal', titleBefore, titleAfterDown });

          return { woken, sel0, movedRight, duringHide, afterShowHeld, neutralAfterShow, aimedAfterShow, placedAfterShow, preDisconnect, afterDisconnect, afterReconnectHeld, neutralAfterReconnect, curBeforeFreshRight, curAfterFreshRight, target2, placedAfterReconnect, titleBefore, titleAfterDown, log };
        } finally {
          if (hiddenDesc) Object.defineProperty(document, 'hidden', hiddenDesc);
          else delete document.hidden;
          navigator.getGamepads = origGet;
          PAD.connected = false; PAD.dir = ''; PAD.next = 0; PAD.prev = []; PAD.needNeutral = false;
        }
      });

      trace.result = res;
      await saveTrace(`w5-p-n03-restore-nav-${t.viewport}.json`, trace);

      t.equal(res.woken, true, 'pad input wakes promptly from 30s idle');
      t.equal(res.sel0.sel, 0, 'standalone focused pad selects slot 0');
      t.expect(res.movedRight.cur.c === res.sel0.cur.c + 1, 'standalone focused pad steps cursor Right');

      // Hide/show assertions
      t.equal([res.afterShowHeld.sel, res.afterShowHeld.ghost, res.afterShowHeld.placed, res.afterShowHeld.score],
        [-1, null, 0, 0], 'show with held direction produces zero stale repeats or automatic placement');
      t.equal(res.afterShowHeld.needNeutral, true, 'pad stays gated in needNeutral while direction remains held after show');
      t.equal(res.afterShowHeld.activeAfterShow, res.afterShowHeld.activeBeforeShow, 'no focus theft while held direction ignored');
      t.equal([res.neutralAfterShow, res.aimedAfterShow.sel, res.placedAfterShow.placed, res.placedAfterShow.score],
        [true, 0, 1, 4], 'releasing to neutral enables fresh direction and A placement (i4h, +4)');
      t.equal(res.placedAfterShow.cells.length, 4, 'exact 4 cells placed for i4h');

      // Disconnect/reconnect assertions
      t.equal(res.afterDisconnect.connected, false, 'disconnect marks PAD.connected false');
      t.equal([res.afterReconnectHeld.needNeutral, res.afterReconnectHeld.cur, res.afterReconnectHeld.placed, res.afterReconnectHeld.score],
        [true, res.preDisconnect.cur, 1, 4], 'reconnect with held direction + A produces zero stale repeats or automatic placement');
      t.equal(res.neutralAfterReconnect, true, 'releasing to neutral after reconnect clears needNeutral');
      t.expect(res.curAfterFreshRight.c === res.curBeforeFreshRight.c + 1, 'fresh Right moves cursor +1 col after reconnect neutral');
      t.equal([res.placedAfterReconnect.placed, res.placedAfterReconnect.score, res.placedAfterReconnect.filledCount],
        [2, 8, 8], 'fresh A after reconnect places l4a (+4, 8 filled cells)');

      // Menu traversal
      t.expect(res.titleAfterDown && res.titleAfterDown !== res.titleBefore,
        `focused menu traversal moves from ${res.titleBefore} to ${res.titleAfterDown}`);
    },
  },
];
