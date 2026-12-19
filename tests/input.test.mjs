// M2: pointer drag, touch drag (default) and tap-select/tap-place (setting), keyboard play (AC14–AC16)
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
const EMPTY = () => new Array(81).fill(0);

async function setup(t, tray) {
  await t.seed(3);
  await t.game('newGame', { mode: 'classic' });
  await t.game('setState', { board: EMPTY(), tray, score: 0, heat: 0 });
  await t.game('act', 'hideToast');
  return t.game('layout');
}
function cellCenter(L, r, c) { const b = L.board; return [b.gx + (c + 0.5) * b.cell, b.gy + (r + 0.5) * b.cell]; }
function slotCenter(L, k) { const s = L.slots[k]; return [s.x + s.w / 2, s.y + s.h / 2]; }

export const tests = [
  {
    name: 'pointer drag places with snapped ghost',
    viewports: ['desktop'],
    async run(t) {
      const L = await setup(t, [{ id: 't4a' }, { id: 'o1' }, { id: 'i2h' }]);
      const [sx, sy] = slotCenter(L, 0);
      // t4a is 3 wide × 2 tall; to land its top-left at (5,4) the pointer goes to the piece's center there
      const b = L.board, tx = b.gx + (4 + 1.5) * b.cell + 6, ty = b.gy + (5 + 1) * b.cell - 7;
      await t.page.mouse.move(sx, sy);
      await t.page.mouse.down();
      for (let k = 1; k <= 12; k++) await t.page.mouse.move(sx + (tx - sx) * k / 12, sy + (ty - sy) * k / 12);
      const s = await t.state();
      t.expect(s.ghost && s.ghost.valid && s.ghost.r === 5 && s.ghost.c === 4, 'ghost snapped to 5,4: ' + JSON.stringify(s.ghost));
      await t.game('act', 'freezeFx');
      await t.shot('30-drag-ghost');
      await t.game('act', 'unfreezeFx');
      await t.page.mouse.up();
      const s2 = await t.state();
      t.equal([45 + 4, 45 + 5, 45 + 6, 54 + 5].map(i => s2.board[i] > 0), [true, true, true, true], 't4a placed at 5,4');
      t.equal(s2.tray[0], null, 'slot 1 used');
      // a drop off the board returns the piece
      const [ax, ay] = slotCenter(L, 1);
      await t.page.mouse.move(ax, ay); await t.page.mouse.down();
      await t.page.mouse.move(ax - 300, ay + 10, { steps: 6 }); await t.page.mouse.move(ax - 900, ay + 10, { steps: 6 });
      await t.page.mouse.up();
      const s3 = await t.state();
      t.expect(s3.tray[1] && s3.tray[1].id === 'o1', 'piece returned to tray');
      // click-select then click-place
      const [bx, by] = slotCenter(L, 2);
      await t.page.mouse.click(bx, by);
      const [cx, cy] = cellCenter(L, 0, 0);
      await t.page.mouse.move(cx, cy);
      await t.page.mouse.click(cx, cy);
      const s4 = await t.state();
      t.expect(s4.board[0] > 0 && s4.board[1] > 0, 'click-select then click-place puts i2h at 0,0');
      await t.checkLayout();
    },
  },
  {
    name: 'touch drag is the default',
    viewports: ['mobile'],
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true); // first-run tips (S2-01) hold the drag-hint toast back; this test is about the hint
      const L = await setup(t, [{ id: 'i5v' }, { id: 'o1' }, { id: 'i2h' }]);
      const b = L.board, cell = b.cell;
      const cdp = await t.page.context().newCDPSession(t.page);
      const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      // the finger point that puts a w×h piece's top-left at (r, c): the piece floats with its bottom 3/4 cell above the finger
      const fingerFor = (w, h, r, c) => [b.gx + c * cell + w * cell / 2, b.gy + r * cell + h * cell + cell * 0.75];
      async function drag(k, [ex, ey], mid) {
        const [ax, ay] = slotCenter(L, k);
        await touch('touchStart', ax, ay);
        for (let i = 1; i <= 10; i++) await touch('touchMove', ax + (ex - ax) * i / 10, ay + (ey - ay) * i / 10);
        if (mid) await mid();
        await touch('touchEnd', ex, ey);
      }
      // a tap on a tray piece hints at dragging instead of selecting; a board tap does nothing
      const [sx, sy] = slotCenter(L, 1);
      await t.page.touchscreen.tap(sx, sy);
      let s = await t.state();
      t.equal(s.sel, -1, 'tray tap does not select');
      t.expect(await t.page.evaluate(() => document.getElementById('toast').classList.contains('on')), 'drag hint shown');
      await t.game('act', 'hideToast');
      const [cx, cy] = cellCenter(L, 4, 4);
      await t.page.touchscreen.tap(cx, cy); await t.page.touchscreen.tap(cx, cy);
      s = await t.state();
      t.equal(s.board.filter(Boolean).length, 0, 'board taps place nothing');
      // a tall piece stays clear of the finger and lands where its ghost shows
      await drag(0, fingerFor(1, 5, 1, 2), async () => {
        await t.page.evaluate(() => new Promise(r => requestAnimationFrame(() => r()))); // pointermoves arrive once per frame
        const m = await t.state();
        t.expect(m.ghost && m.ghost.valid && m.ghost.r === 1 && m.ghost.c === 2, 'i5v ghost at 1,2 above the finger: ' + JSON.stringify(m.ghost));
        await t.game('act', 'freezeFx');
        await t.shot('34-touch-drag');
        await t.game('act', 'unfreezeFx');
      });
      s = await t.state();
      t.equal([1, 2, 3, 4, 5].map(r => s.board[r * 9 + 2] > 0), [true, true, true, true, true], 'i5v placed at 1,2');
      // snap assist: a drop 0.4 cell off an open spot, next to a blocked one, takes the open spot
      const board = EMPTY(); board[2 * 9 + 3] = 1;
      await t.game('setState', { board, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }] });
      await drag(0, fingerFor(1, 1, 2, 3.4));
      s = await t.state();
      t.expect(s.tray[0] === null && s.board[2 * 9 + 4] > 0, 'o1 snapped to the open cell 2,4');
      // a small overhang past the board edge is pulled back in
      await drag(2, fingerFor(2, 1, 6, -0.55));
      s = await t.state();
      t.expect(s.tray[2] === null && s.board[54] > 0 && s.board[55] > 0, 'i2h hanging off the left edge lands at 6,0');
      await t.checkLayout();
    },
  },
  {
    name: 'touch tap select and place',
    viewports: ['mobile'],
    async run(t) {
      const L = await setup(t, [{ id: 'o4' }, { id: 'o1' }, { id: 'i3v' }]);
      await t.game('act', 'setting', 'tapPlace', true);
      const [sx, sy] = slotCenter(L, 0);
      await t.page.touchscreen.tap(sx, sy);
      let s = await t.state();
      t.equal(s.sel, 0, 'slot 1 selected by tap');
      const [cx, cy] = cellCenter(L, 3, 3);
      await t.page.touchscreen.tap(cx, cy);
      s = await t.state();
      t.expect(s.ghost && s.ghost.valid, 'first tap shows ghost');
      t.equal(s.board.filter(Boolean).length, 0, 'nothing placed yet');
      await t.shot('31-tap-ghost');
      await t.page.touchscreen.tap(cx, cy);
      s = await t.state();
      t.equal(s.board.filter(Boolean).length, 4, 'second tap on ghost places the piece');
      // real touch drag with lift
      const [ax, ay] = slotCenter(L, 2);
      const tgt = cellCenter(L, 6, 7);
      const cdp = await t.page.context().newCDPSession(t.page);
      const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y }] });
      await touch('touchStart', ax, ay);
      const lift = L.board.cell * (3 / 2 + 0.75); // i3v is 3 tall: half its height plus 3/4 cell
      const ex = tgt[0], ey = tgt[1] + lift;
      for (let k = 1; k <= 10; k++) await touch('touchMove', ax + (ex - ax) * k / 10, ay + (ey - ay) * k / 10);
      s = await t.state();
      t.expect(s.ghost && s.ghost.valid, 'touch drag shows a valid ghost above the finger: ' + JSON.stringify(s.ghost));
      await touch('touchEnd', ex, ey);
      s = await t.state();
      t.equal(s.tray[2], null, 'i3v placed by touch drag');
      await t.checkLayout();
    },
  },
  {
    name: 'keyboard turn and pause',
    async run(t) {
      await setup(t, [{ id: 'l4a' }, { id: 'o1' }, { id: 'i2v' }]);
      await t.page.focus('#cv');
      await t.page.keyboard.press('1');
      let s = await t.state();
      t.equal(s.sel, 0, 'key 1 selects slot 1');
      await t.page.keyboard.press('ArrowLeft'); await t.page.keyboard.press('ArrowLeft');
      await t.page.keyboard.press('ArrowDown');
      s = await t.state();
      t.expect(s.ghost && s.ghost.valid, 'ghost follows arrows');
      await t.shot('32-keyboard-cursor');
      const g = s.ghost;
      await t.page.keyboard.press('Enter');
      s = await t.state();
      t.equal(s.board[g.r * 9 + g.c] > 0, true, 'Enter placed the piece at the ghost');
      t.equal(s.tray[0], null, 'slot 1 used');
      await t.page.keyboard.press('Tab');
      s = await t.state();
      t.equal(s.sel, 1, 'Tab cycles to the next piece');
      await t.page.keyboard.press('Escape');
      await t.page.keyboard.press('Escape');
      s = await t.state();
      t.equal(s.scene, 'pause', 'Escape twice: cancel, then pause');
      await t.checkLayout();
      await t.shot('33-pause');
      await t.page.keyboard.press('Escape');
      s = await t.state();
      t.equal(s.scene, 'game', 'Escape resumes');
    },
  },
  {
    name: 'W6-S6-04 mid-drag doUndo() and blur/contextmenu/Escape aborts never throw',
    viewports: ['desktop'],
    async run(t) {
      const L = await setup(t, [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }]);
      await t.game('act', 'setting', 'undo', 3);
      await t.game('newGame', { mode: 'classic', seed: 12 });
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], undoLeft: 3 });
      await t.game('act', 'hideToast');
      // Place 3 pieces so Round 2 deals a fresh tray; snapshot on undoStack has slot 0 = null, slot 1 = null, slot 2 = o1.
      t.expect((await t.game('act', 'place', 0, 0, 0)).ok, 'piece 1 placed');
      t.expect((await t.game('act', 'place', 1, 0, 2)).ok, 'piece 2 placed');
      t.expect((await t.game('act', 'place', 2, 0, 4)).ok, 'piece 3 placed -> Round 2 dealt');
      // Begin dragging slot 0 of Round 2 across the board (slot 0 was null in Round 1's pre-Piece-3 snapshot!).
      const [sx, sy] = slotCenter(L, 0);
      const [bx, by] = cellCenter(L, 4, 4);
      await t.page.mouse.move(sx, sy);
      await t.page.mouse.down();
      await t.page.mouse.move(bx, by, { steps: 6 });
      // Trigger Undo mid-drag: must cancelDrag cleanly without TypeError on null S.tray[0].
      const u = await t.game('act', 'undo');
      t.equal(u.ok, true, 'mid-drag undo succeeds');
      await t.page.mouse.move(bx + 20, by + 20, { steps: 3 });
      await t.page.mouse.up();
      const afterUndo = await t.page.evaluate(() => ({ drag: UI.drag, ghost: UI.ghost, slot0: S.tray[0] }));
      t.equal(afterUndo.drag, null, 'drag cleared on mid-drag undo');
      t.equal(afterUndo.ghost, null, 'ghost cleared on mid-drag undo');
      t.equal(afterUndo.slot0, null, 'restored Round 1 slot 0 is null without crashing');
      // Verify blur, contextmenu, Escape, and hidden-tab aborts cleanly cancel active drags.
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o4' }, { id: 'o1' }, { id: 'i2h' }], undoLeft: 3 });
      for (const abortKind of ['blur', 'contextmenu', 'Escape']) {
        await t.page.mouse.move(sx, sy);
        await t.page.mouse.down();
        await t.page.mouse.move(bx, by, { steps: 5 });
        t.expect(await t.page.evaluate(() => !!(UI.drag && UI.drag.moved)), abortKind + ': drag started');
        if (abortKind === 'blur') await t.page.evaluate(() => window.dispatchEvent(new Event('blur')));
        else if (abortKind === 'contextmenu') await t.page.evaluate(() => document.getElementById('cv').dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true })));
        else await t.page.keyboard.press('Escape');
        await t.page.mouse.up();
        const cleared = await t.page.evaluate(() => ({ drag: UI.drag, ghost: UI.ghost }));
        t.equal(cleared.drag, null, abortKind + ': drag cancelled cleanly');
        t.equal(cleared.ghost, null, abortKind + ': ghost cleared');
      }
    },
  },
  {
    name: 'W6-S5-04 40/40 concave Tap-to-Place double-tap, strict non-bbox confirmation & shared resolveSnapTarget()',
    viewports: ['mobile'],
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'tapPlace', true);
      const L = await setup(t, [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }]);
      const pieces = await t.game('pieces');
      const ids = Object.keys(pieces);
      t.equal(ids.length, 40, 'all 40 pieces tested');
      const [sx, sy] = slotCenter(L, 0);
      const [cx, cy] = cellCenter(L, 3, 3); // (3,3) keeps 3x3 o9 straddling 4 pools (2,2..4,4) so none of the 40 pieces auto-clears a 3x3 pool
      // 1. Every single piece (all 40/40, including 10 concave pieces c3d, l4c, l4d, j4a, j4b, v5a..d, u5a) confirms on two identical center taps.
      for (const id of ids) {
        await t.game('setState', { board: EMPTY(), tray: [{ id }, { id: 'o1' }, { id: 'o1' }], score: 0, heat: 0, placed: 0 });
        await t.page.touchscreen.tap(sx, sy);
        await t.page.touchscreen.tap(cx, cy);
        const mid = await t.state();
        t.expect(mid.ghost && mid.ghost.valid && mid.board.filter(Boolean).length === 0, id + ': first center tap shows valid preview without placing');
        await t.page.touchscreen.tap(cx, cy);
        const after = await t.state();
        t.equal(after.tray[0], null, id + ': second identical center tap places piece');
        t.equal(after.placed, 1, id + ': placed counter incremented');
        t.equal(after.board.filter(Boolean).length, pieces[id].n, id + ': exact tile count placed (' + pieces[id].n + ')');
      }
      // 2. Strict non-bbox confirmation (CD-WF6-06): concave v5a previewed at (3,3) does NOT confirm on empty bbox corner (5,5),
      //    but DOES confirm on occupied ghost cell (3,3).
      const [c44x0, c44y0] = cellCenter(L, 4, 4);
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'v5a' }, { id: 'o1' }, { id: 'o1' }], score: 0, heat: 0 });
      await t.page.touchscreen.tap(sx, sy);
      await t.page.touchscreen.tap(c44x0, c44y0);
      let s = await t.state();
      t.expect(s.ghost && s.ghost.r === 3 && s.ghost.c === 3 && s.ghost.valid, 'v5a previewed at 3,3');
      const [c55x, c55y] = cellCenter(L, 5, 5);
      await t.page.touchscreen.tap(c55x, c55y);
      s = await t.state();
      t.equal(s.board.filter(Boolean).length, 0, 'empty bbox corner (5,5) repositions preview instead of loose-bbox placing');
      t.expect(s.ghost && s.ghost.r === 4 && s.ghost.c === 4, 'preview moved to 4,4');
      const [c44x, c44y] = cellCenter(L, 4, 4); // (4,4) is an occupied cell of v5a at (4,4)
      await t.page.touchscreen.tap(c44x, c44y);
      s = await t.state();
      t.equal(s.board.filter(Boolean).length, 5, 'tap on occupied ghost cell confirms placement');
      // 3. Shared resolveSnapTarget() 0.75-cell nearest-valid snap assist works in Tap-to-Place too.
      const board = EMPTY(); board[2 * 9 + 3] = 1;
      await t.game('setState', { board, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 0, heat: 0 });
      await t.page.touchscreen.tap(sx, sy);
      const b = L.board;
      const snapX = b.gx + (3 + 0.9) * b.cell, snapY = b.gy + (2 + 0.5) * b.cell; // 0.4 cells right of blocked (2,3) -> 0.6 cells from open (2,4)
      await t.page.touchscreen.tap(snapX, snapY);
      s = await t.state();
      t.expect(s.ghost && s.ghost.valid && s.ghost.r === 2 && s.ghost.c === 4, 'Tap-to-Place snaps past blocked (2,3) to open (2,4): ' + JSON.stringify(s.ghost));
      await t.page.touchscreen.tap(snapX, snapY);
      s = await t.state();
      t.expect(s.tray[0] === null && s.board[2 * 9 + 4] > 0, 'second tap confirms snapped placement at (2,4)');
    },
  },
  {
    name: 'W6-P-N04 W6-S5-04 fresh-boot & Level-24 focusFirst() (getClientRects), Title #cv containment & <main> landmark',
    viewports: ['desktop'],
    async run(t) {
      // Fresh boot straight on #sc-title (no prior game or clicks):
      const bootInfo = await t.page.evaluate(() => {
        const ae = document.activeElement;
        const main = document.querySelector('main');
        const cv = document.getElementById('cv');
        const hud = document.getElementById('hud');
        const title = document.getElementById('sc-title');
        return {
          scene: window.__game.getState().scene,
          hasMain: !!main,
          mainWrapsCv: !!(main && main.contains(cv)),
          mainWrapsTitle: !!(main && main.contains(title)),
          hudOutsideMain: !!(main && hud && !main.contains(hud)),
          activeTag: ae && ae.tagName,
          activeMode: ae && ae.dataset ? ae.dataset.mode : null,
          activeId: ae && ae.id,
          activeRects: ae ? ae.getClientRects().length : 0,
          cvInert: cv.inert,
          cvTabIndex: cv.tabIndex,
          hudInert: hud.inert,
          usesOffsetParent: /offsetParent/.test(focusFirst.toString() + isVisibleControl.toString()),
          usesGetClientRects: /getClientRects/.test(isVisibleControl.toString()),
        };
      });
      t.equal(bootInfo.scene, 'title', 'fresh boot starts on Title');
      t.equal(bootInfo.hasMain, true, 'semantic <main> landmark present');
      t.equal(bootInfo.mainWrapsCv && bootInfo.mainWrapsTitle && bootInfo.hudOutsideMain, true, '<main> wraps #cv and #sc-title while <header id="hud"> stays top-level');
      t.equal(bootInfo.activeMode, 'classic', 'fresh-boot focusFirst() skips hidden #b-continue and focuses Play Classic (got ' + JSON.stringify(bootInfo) + ')');
      t.expect(bootInfo.activeRects > 0, 'focused Play Classic button is visible via getClientRects()');
      t.equal(bootInfo.cvInert, true, '#cv is inert on non-modal #sc-title');
      t.equal(bootInfo.cvTabIndex, -1, '#cv tabIndex is -1 on #sc-title');
      t.equal(bootInfo.hudInert, true, '#hud is inert on #sc-title');
      t.equal(bootInfo.usesOffsetParent, false, 'focusFirst() never relies on offsetParent (CD-WF6-04)');
      t.equal(bootInfo.usesGetClientRects, true, 'focusFirst() filters visibility strictly via getClientRects()');

      // Shift+Tab from Play Classic must NEVER escape onto hidden #cv behind Title (W6-P-N04).
      await t.page.keyboard.press('Shift+Tab');
      const afterShiftTab = await t.page.evaluate(() => ({ id: document.activeElement && document.activeElement.id, tag: document.activeElement && document.activeElement.tagName }));
      t.expect(afterShiftTab.id !== 'cv', 'Shift+Tab on Title never lands on #cv (got ' + JSON.stringify(afterShiftTab) + ')');

      // Even if blurred to <body>, pressing Tab once on Title must land on Play Classic, never #cv.
      await t.page.evaluate(() => { if (document.activeElement && document.activeElement.blur) document.activeElement.blur(); });
      await t.page.keyboard.press('Tab');
      const afterBodyTab = await t.page.evaluate(() => ({ id: document.activeElement && document.activeElement.id, mode: document.activeElement && document.activeElement.dataset && document.activeElement.dataset.mode }));
      t.equal(afterBodyTab.mode, 'classic', 'first Tab from <body> on Title lands on Play Classic, skipping inert #cv');

      // Level-24 Win (#sc-win with #b-next hidden): focusFirst() must land on visible #b-trail2, never <body> or hidden #b-next.
      const lvl24Focus = await t.page.evaluate(() => {
        const last = LEVELS[LEVELS.length - 1];
        newGame({ mode: 'trail', level: last.id });
        S.over = true; S.won = true; S.undosUsed = 0;
        showWinTrail();
        const ae = document.activeElement;
        return {
          scene: S.scene,
          nextHidden: $('b-next').getClientRects().length === 0,
          activeId: ae && ae.id,
          activeTag: ae && ae.tagName,
          activeVisible: !!(ae && ae.getClientRects().length > 0),
          inWin: $('sc-win').contains(ae),
          cvInert: cv.inert,
          cvTabIndex: cv.tabIndex,
        };
      });
      t.equal(lvl24Focus.scene, 'win', 'Level-24 win screen opened');
      t.equal(lvl24Focus.nextHidden, true, '#b-next is hidden on final Level 24');
      t.equal(lvl24Focus.inWin && lvl24Focus.activeVisible && lvl24Focus.activeId === 'b-trail2', true, 'Level-24 focusFirst() focuses visible #b-trail2 instead of <body> (' + JSON.stringify(lvl24Focus) + ')');
      t.equal(lvl24Focus.cvInert && lvl24Focus.cvTabIndex === -1, true, '#cv is inert with tabIndex=-1 on #sc-win');
    },
  },
  {
    name: 'W6-S5-04 all 9 dialogs Tab-trap & #cv inertness, back() opener restore, boundary-releasing #cv Tab, numeric 1-9 rim & pointer UI.kbd clear',
    viewports: ['desktop'],
    async run(t) {
      // 1. Verify all 8 non-confirm aria-modal dialogs trap Tab/Shift+Tab and hold #cv/#hud/<main> inert.
      const dialogSpecs = [
        { name: 'trail', id: 'sc-trail', open: () => t.game('scene', 'trail') },
        { name: 'cards', id: 'sc-cards', open: () => t.game('scene', 'cards') },
        { name: 'records', id: 'sc-records', open: () => t.game('scene', 'records') },
        { name: 'help', id: 'sc-help', open: () => t.game('scene', 'help') },
        { name: 'settings', id: 'sc-settings', open: () => t.game('scene', 'settings') },
        { name: 'pause', id: 'sc-pause', open: async () => { await t.game('newGame', { mode: 'classic', seed: 5 }); await t.game('act', 'pause'); } },
        { name: 'over', id: 'sc-over', open: async () => { await t.game('newGame', { mode: 'classic', seed: 5 }); await t.game('scene', 'over'); } },
        { name: 'win', id: 'sc-win', open: async () => { await t.game('newGame', { mode: 'trail', level: 'display-spring' }); await t.game('act', 'place', 0, 8, 3); await t.page.waitForFunction(() => window.__game.getState().scene === 'win', null, { timeout: 6000 }); } },
      ];
      for (const d of dialogSpecs) {
        await d.open();
        const st = await t.page.evaluate(id => {
          const root = document.getElementById(id), list = padControls(), ae = document.activeElement;
          return {
            modal: root.getAttribute('aria-modal'),
            count: list.length,
            inRoot: root.contains(ae),
            cvInert: cv.inert,
            cvTab: cv.tabIndex,
            hudInert: $('hud').inert,
            mainInert: $('main').inert,
          };
        }, d.id);
        t.equal(st.modal, 'true', d.name + ': aria-modal="true"');
        t.expect(st.count >= 1 && st.inRoot, d.name + ': active focus is inside dialog (' + JSON.stringify(st) + ')');
        t.equal(st.cvInert && st.cvTab === -1 && st.hudInert && st.mainInert, true, d.name + ': #cv, #hud, and <main> inert behind dialog');
        // Focus first control and press Shift+Tab -> must wrap to last control inside dialog.
        await t.page.evaluate(() => { const l = padControls(); l[0].focus({ preventScroll: true }); });
        await t.page.keyboard.press('Shift+Tab');
        const wrappedBack = await t.page.evaluate(id => {
          const l = padControls();
          return document.getElementById(id).contains(document.activeElement) && document.activeElement === l[l.length - 1];
        }, d.id);
        t.equal(wrappedBack, true, d.name + ': Shift+Tab wraps cleanly from first to last control inside dialog');
        // Now on last control -> press Tab -> must wrap to first control inside dialog.
        await t.page.keyboard.press('Tab');
        const wrappedFwd = await t.page.evaluate(id => {
          const l = padControls();
          return document.getElementById(id).contains(document.activeElement) && document.activeElement === l[0];
        }, d.id);
        t.equal(wrappedFwd, true, d.name + ': Tab wraps cleanly from last to first control inside dialog');
      }

      // 2. 9th dialog (#sc-confirm) inerts underlying screen, traps Tab/Shift+Tab, and restores opener focus on Escape.
      await t.game('newGame', { mode: 'classic', seed: 9 });
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'pause');
      await t.page.focus('#b-restart');
      await t.page.click('#b-restart');
      const cfState = await t.page.evaluate(() => ({
        on: $('sc-confirm').classList.contains('on'),
        activeId: document.activeElement && document.activeElement.id,
        pauseInert: $('sc-pause').inert,
        cvInert: cv.inert,
      }));
      t.equal(cfState.on && cfState.activeId === 'cf-no' && cfState.pauseInert && cfState.cvInert, true, '#sc-confirm inerts underlying #sc-pause & #cv and focuses #cf-no');
      await t.page.keyboard.press('Shift+Tab');
      t.equal(await t.page.evaluate(() => document.activeElement.id), 'cf-yes', '#sc-confirm Shift+Tab wraps to #cf-yes');
      await t.page.keyboard.press('Tab');
      t.equal(await t.page.evaluate(() => document.activeElement.id), 'cf-no', '#sc-confirm Tab wraps to #cf-no');
      await t.page.keyboard.press('Escape');
      const afterCf = await t.page.evaluate(() => ({ pauseInert: $('sc-pause').inert, activeId: document.activeElement && document.activeElement.id }));
      t.equal(afterCf.pauseInert, false, 'closing #sc-confirm un-inerts #sc-pause');
      t.equal(afterCf.activeId, 'b-restart', 'closing #sc-confirm restores opener focus to #b-restart');

      // 3. Opener focus restore in back() from both #sc-pause and #sc-title.
      await t.page.focus('#sc-pause [data-go="help"]');
      await t.page.click('#sc-pause [data-go="help"]');
      t.equal((await t.state()).scene, 'help', 'opened Help from Pause');
      await t.page.keyboard.press('Escape');
      t.equal(await t.page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-go') === 'help' && $('sc-pause').contains(document.activeElement)), true, 'back() restores focus to Pause How to play opener');

      await t.game('scene', 'title');
      await t.page.focus('#sc-title [data-go="settings"]');
      await t.page.click('#sc-title [data-go="settings"]');
      t.equal((await t.state()).scene, 'settings', 'opened Settings from Title');
      await t.page.keyboard.press('Escape');
      t.equal(await t.page.evaluate(() => document.activeElement && document.activeElement.getAttribute('data-go') === 'settings' && $('sc-title').contains(document.activeElement)), true, 'back() restores focus to Title Settings opener');

      // 4. Boundary-releasing #cv Tab (WCAG 2.1.2) + Q/E infinite wrap + UI.kbd-only numeric 1-9 rim indices + pointer drag clear.
      await t.game('act', 'setting', 'tipsSeen', false);
      const L = await setup(t, [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }]);
      await t.page.evaluate(() => { tipShow('goal'); cv.focus({ preventScroll: true }); });
      await t.page.keyboard.press('Tab');
      t.equal((await t.state()).sel, 0, '#cv Tab 1 selects slot 0');
      await t.page.keyboard.press('Tab');
      t.equal((await t.state()).sel, 1, '#cv Tab 2 selects slot 1');
      await t.page.keyboard.press('Tab');
      t.equal((await t.state()).sel, 2, '#cv Tab 3 selects slot 2');
      await t.page.keyboard.press('Tab');
      const releasedId = await t.page.evaluate(() => document.activeElement && document.activeElement.id);
      t.equal(releasedId, 'b-pause', '#cv Tab past last occupied slot releases cleanly to #hud (#b-pause)');
      // Continue tabbing across #hud until reaching #tip-skip (zero WCAG 2.1.2 trap!).
      let hitSkip = false;
      for (let step = 0; step < 8; step++) {
        if (await t.page.evaluate(() => document.activeElement && document.activeElement.id === 'tip-skip')) { hitSkip = true; break; }
        await t.page.keyboard.press('Tab');
      }
      t.equal(hitSkip, true, 'forward Tab from #cv reaches #tip-skip cleanly');

      // Shift+Tab from slot 0 on #cv releases backward cleanly; Q/E wrap infinitely.
      await t.page.focus('#cv');
      await t.page.keyboard.press('1');
      await t.page.keyboard.press('Shift+Tab');
      t.expect(await t.page.evaluate(() => document.activeElement && document.activeElement.id !== 'cv'), '#cv Shift+Tab at slot 0 releases backward off #cv');
      await t.page.focus('#cv');
      await t.page.keyboard.press('1');
      await t.page.keyboard.press('e'); t.equal((await t.state()).sel, 1, 'E steps 0 -> 1');
      await t.page.keyboard.press('e'); t.equal((await t.state()).sel, 2, 'E steps 1 -> 2');
      await t.page.keyboard.press('e'); t.equal((await t.state()).sel, 0, 'E wraps 2 -> 0 infinitely');
      await t.page.keyboard.press('q'); t.equal((await t.state()).sel, 2, 'Q wraps 0 -> 2 infinitely');

      // Numeric 1-9 rim indices drawn ONLY when UI.kbd is active (zero A-I letters, all >=12px), cleared on pointer drag.
      const kbdTexts = await t.game('act', 'canvasText');
      const rimNums = kbdTexts.texts.filter(x => /^[1-9]$/.test(x.text) && x.size === 12);
      const alphaCols = kbdTexts.texts.filter(x => /^[A-I]$/.test(x.text));
      t.equal(rimNums.length, 18, 'UI.kbd renders 18 numeric 1-9 rim indices (9 cols + 9 rows) at 12px');
      t.equal(alphaCols.length, 0, 'zero A-I column letters on board rim (CD-WF5-07)');
      const [sx, sy] = slotCenter(L, 0), [bx, by] = cellCenter(L, 4, 4);
      await t.page.mouse.move(sx, sy);
      await t.page.mouse.down();
      await t.page.mouse.move(bx, by, { steps: 5 });
      await t.page.mouse.up();
      const afterDragKbd = await t.page.evaluate(() => UI.kbd);
      t.equal(afterDragKbd, false, 'pointer drag clears UI.kbd');
      const ptrTexts = await t.game('act', 'canvasText');
      t.equal(ptrTexts.texts.filter(x => /^[1-9]$/.test(x.text) && x.size === 12).length, 0, 'numeric rim indices hidden once UI.kbd clears');
    },
  },
  {
    name: 'W6-S5-04 modifier-key passthrough preserving (Ctrl|Cmd)+Z Undo & #sc-over/#sc-win Escape/U/Gamepad B/START',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'setting', 'undo', 3);
      await t.game('act', 'setting', 'tipsSeen', true);
      await setup(t, [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }]);
      await t.game('setState', { board: EMPTY(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], undoLeft: 3 });
      t.expect((await t.game('act', 'place', 0, 0, 0)).ok, 'initial piece placed for undo check');

      // 1. Modifier shortcuts MUST NOT be intercepted (no preventDefault, no game state mutation, no UI.kbd latch).
      const modChecks = await t.page.evaluate(() => {
        UI.kbd = false; UI.sel = -1; UI.ghost = null; UI.hint = null;
        const cases = [
          { label: 'Ctrl+1', key: '1', ctrlKey: true },
          { label: 'Meta+2', key: '2', metaKey: true },
          { label: 'Alt+3', key: '3', altKey: true },
          { label: 'Ctrl+q', key: 'q', ctrlKey: true },
          { label: 'Alt+e', key: 'e', altKey: true },
          { label: 'Alt+ArrowLeft', key: 'ArrowLeft', altKey: true },
          { label: 'Ctrl+ArrowDown', key: 'ArrowDown', ctrlKey: true },
          { label: 'Ctrl+h', key: 'h', ctrlKey: true },
          { label: 'Meta+h', key: 'h', metaKey: true },
          { label: 'Ctrl+u', key: 'u', ctrlKey: true },
          { label: 'Alt+u', key: 'u', altKey: true },
          { label: 'Ctrl+p', key: 'p', ctrlKey: true },
          { label: 'Meta+p', key: 'p', metaKey: true },
          { label: 'Ctrl+m', key: 'm', ctrlKey: true },
          { label: 'Ctrl+Alt+z', key: 'z', ctrlKey: true, altKey: true },
        ];
        const soundBefore = SAVE.settings.sound, placedBefore = S.placed;
        const results = cases.map(c => {
          const ev = new KeyboardEvent('keydown', { key: c.key, ctrlKey: !!c.ctrlKey, metaKey: !!c.metaKey, altKey: !!c.altKey, bubbles: true, cancelable: true });
          window.dispatchEvent(ev);
          return { label: c.label, prevented: ev.defaultPrevented };
        });
        return {
          results,
          scene: S.scene,
          sel: UI.sel,
          ghost: UI.ghost,
          hint: UI.hint,
          kbd: UI.kbd,
          placedSame: S.placed === placedBefore,
          soundSame: SAVE.settings.sound === soundBefore,
        };
      });
      for (const r of modChecks.results) t.equal(r.prevented, false, r.label + ' not intercepted');
      t.equal(modChecks.scene === 'game' && modChecks.sel === -1 && modChecks.ghost === null && modChecks.hint === null && modChecks.kbd === false && modChecks.placedSame && modChecks.soundSame, true, 'zero game state mutated by browser modifier shortcuts');

      // 2. (Ctrl|Cmd)+Z (without Alt) STILL triggers Undo cleanly!
      const ctrlZ = await t.page.evaluate(() => {
        const before = S.placed;
        const ev = new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true });
        window.dispatchEvent(ev);
        return { prevented: ev.defaultPrevented, delta: S.placed - before };
      });
      t.equal(ctrlZ.prevented && ctrlZ.delta === -1, true, 'Ctrl+Z Undo preserved (' + JSON.stringify(ctrlZ) + ')');

      t.expect((await t.game('act', 'place', 0, 0, 0)).ok, 're-placed piece for Cmd+Z check');
      const metaZ = await t.page.evaluate(() => {
        const before = S.placed;
        const ev = new KeyboardEvent('keydown', { key: 'z', metaKey: true, bubbles: true, cancelable: true });
        window.dispatchEvent(ev);
        return { prevented: ev.defaultPrevented, delta: S.placed - before };
      });
      t.equal(metaZ.prevented && metaZ.delta === -1, true, 'Cmd+Z (Meta+Z) Undo preserved (' + JSON.stringify(metaZ) + ')');

      // 3. #sc-over Escape, U, Ctrl+Z, Gamepad B (undoable vs non-undoable) & Gamepad START.
      const triggerLoss = async (undoLeft) => {
        await t.game('newGame', { mode: 'classic', seed: 11 });
        const bFull = EMPTY();
        for (let i = 0; i < 81; i++) bFull[i] = ((Math.floor(i / 9) + (i % 9)) % 2) ? 1 + (i % 6) : 0;
        bFull[0] = 0;
        await t.game('setState', { board: bFull, tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }], undoLeft });
        await t.game('act', 'place', 0, 0, 0);
        await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 6000 });
      };
      await triggerLoss(2);
      await t.page.keyboard.press('u');
      t.equal((await t.state()).scene, 'game', '#sc-over U rescues run via doUndo()');

      await triggerLoss(2);
      await t.page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'z', ctrlKey: true, bubbles: true, cancelable: true })));
      t.equal((await t.state()).scene, 'game', '#sc-over Ctrl+Z rescues run via doUndo()');

      await triggerLoss(2);
      await t.page.evaluate(() => padButton('B'));
      t.equal((await t.state()).scene, 'game', '#sc-over Gamepad B rescues run when undoAvail()');

      await triggerLoss(0);
      await t.page.evaluate(() => padButton('B'));
      t.equal((await t.state()).scene, 'title', '#sc-over Gamepad B returns to Title when non-undoable');

      await triggerLoss(0);
      await t.page.keyboard.press('Escape');
      t.equal((await t.state()).scene, 'title', '#sc-over Escape returns cleanly to Title');

      await triggerLoss(0);
      await t.page.evaluate(() => padButton('START'));
      const afterStartOver = await t.state();
      t.equal(afterStartOver.scene === 'game' && afterStartOver.placed === 0, true, '#sc-over Gamepad START activates Play again');

      // 4. #sc-win Escape, Gamepad B & Gamepad START (both Level 1 with #b-next and Level 24 without #b-next).
      const solveLevel1 = async () => {
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        await t.game('act', 'place', 0, 8, 3);
        await t.page.waitForFunction(() => window.__game.getState().scene === 'win', null, { timeout: 6000 });
      };
      await solveLevel1();
      await t.page.evaluate(() => padButton('START'));
      const afterWinStart = await t.state();
      t.equal(afterWinStart.scene === 'game' && afterWinStart.level === 'hale-bathhouse', true, '#sc-win Gamepad START launches visible #b-next');

      await solveLevel1();
      await t.page.keyboard.press('Escape');
      t.equal((await t.state()).scene, 'trail', '#sc-win Escape returns cleanly to Spring Trail');

      await solveLevel1();
      await t.page.evaluate(() => padButton('B'));
      t.equal((await t.state()).scene, 'trail', '#sc-win Gamepad B returns cleanly to Spring Trail');

      // Level 24 (#b-next hidden): Gamepad START falls back to visible #b-trail2 instead of dead 'p'.
      await t.page.evaluate(() => {
        const last = LEVELS[LEVELS.length - 1];
        newGame({ mode: 'trail', level: last.id });
        S.over = true; S.won = true; S.undosUsed = 0;
        showWinTrail();
        padButton('START');
      });
      t.equal((await t.state()).scene, 'trail', 'Level-24 #sc-win Gamepad START activates visible #b-trail2');
    },
  },
  {
    name: 'W6-S2-17 shape-rich tray narration, coalesced live announcements, moveCursor/V/R shortcuts, Trail score suppression & #b-tips markup',
    viewports: ['desktop'],
    async run(t) {
      // 1. All 40 PIECES expose concise geometric shape names/dimensions & #b-tips is not wrapped in <label>.
      const meta = await t.page.evaluate(() => {
        const all = Object.values(PIECES);
        const missing = all.filter(p => !p.name || p.name.length < 6).map(p => p.id);
        const tipsBtn = document.getElementById('b-tips');
        return {
          count: all.length,
          missing,
          samples: { o1: PIECES.o1.name, i3h: PIECES.i3h.name, o4: PIECES.o4.name, t4a: PIECES.t4a.name, v5a: PIECES.v5a.name },
          tipsInLabel: !!(tipsBtn && tipsBtn.closest('label')),
          tipsParentTag: tipsBtn && tipsBtn.parentElement && tipsBtn.parentElement.tagName,
        };
      });
      t.equal(meta.count, 40, 'all 40 pieces inspected');
      t.equal(meta.missing.length, 0, 'all 40 pieces have geometric shape names');
      t.expect(/square/i.test(meta.samples.o4) && /horizontal bar/i.test(meta.samples.i3h) && /T-shape/i.test(meta.samples.t4a), 'concise geometric names: ' + JSON.stringify(meta.samples));
      t.equal(meta.tipsInLabel, false, '#b-tips is unwrapped from <label class="set"> (W6-S2-17)');
      t.equal(meta.tipsParentTag, 'DIV', '#b-tips lives inside <div class="set">');

      // 2. trayDesc(), selectSlot() nearest-valid snap on blocked center, moveCursor() live narration & coalescing.
      const board = EMPTY();
      for (let c = 1; c < 9; c++) board[c] = 1; // row 0 ready to clear at (0,0)
      board[0 * 9 + 5] = 8; // vent in row 0 so placing o1 at (0,0) clears 1 group & opens 1 vent
      board[4 * 9 + 4] = 2; // block center (4,4) to test nearest-valid snap on selectSlot
      await t.game('act', 'setting', 'tipsSeen', true);
      await setup(t, [{ id: 'o1' }, { id: 'i3h' }, { id: 'o4' }]);
      await t.game('setState', { board, tray: [{ id: 'o1' }, { id: 'i3h' }, { id: 'o4' }], score: 0, heat: 0 });
      await t.page.focus('#cv');

      const tDesc = await t.page.evaluate(() => trayDesc());
      t.expect(tDesc.includes('single tile') && tDesc.includes('3-wide horizontal bar') && tDesc.includes('2 by 2 square'), 'trayDesc() narrates geometric shapes: ' + tDesc);

      await t.page.keyboard.press('1');
      const snapCur = await t.state();
      t.expect(snapCur.ghost && snapCur.ghost.valid && !(snapCur.ghost.r === 4 && snapCur.ghost.c === 4), 'selectSlot() snaps past blocked center (4,4) to nearest valid spot: ' + JSON.stringify(snapCur.ghost));
      await t.page.waitForFunction(() => /single tile/.test(document.getElementById('live').textContent) && /Row \d+, column \d+/.test(document.getElementById('live').textContent), null, { timeout: 3000 });

      // Rapid moveCursor burst coalesces cleanly via clearTimeout to the final cell (0,0) and reports predicted clear + vent!
      await t.page.evaluate(() => {
        UI.cur = { r: 0, c: 3 };
        moveCursor(0, -1); // (0,2) blocked
        moveCursor(0, -1); // (0,1) blocked
        moveCursor(0, -1); // (0,0) valid, clears 1 group, opens 1 vent
      });
      await t.page.waitForFunction(() => /Row 1, column 1, valid, clears 1 group, opens 1 vent/.test(document.getElementById('live').textContent), null, { timeout: 3000 });
      t.expect(true, 'coalesced moveCursor() announces 1-indexed Row 1, column 1 + valid + predicted clear + vent');

      // Moving onto blocked (0,1) announces blocked state.
      await t.page.keyboard.press('ArrowRight');
      await t.page.waitForFunction(() => /Row 1, column 2, blocked/.test(document.getElementById('live').textContent), null, { timeout: 3000 });

      // 3. V jumps to next valid spot; R reads board summary; Ctrl+V and Ctrl+R still pass through to browser.
      await t.page.keyboard.press('v');
      const afterV = await t.state();
      t.expect(afterV.ghost && afterV.ghost.valid, 'V jumped from blocked (0,1) to a valid spot: ' + JSON.stringify(afterV.ghost));
      await t.page.waitForFunction(() => /Valid spot \d+ of \d+/.test(document.getElementById('live').textContent), null, { timeout: 3000 });

      await t.page.keyboard.press('r');
      await t.page.waitForFunction(() => /of 81 cells filled/.test(document.getElementById('live').textContent) && /row 1 \(8 of 9\)/.test(document.getElementById('live').textContent), null, { timeout: 3000 });

      const modVR = await t.page.evaluate(() => ['v', 'r'].map(key => {
        const ev = new KeyboardEvent('keydown', { key, ctrlKey: true, bubbles: true, cancelable: true });
        window.dispatchEvent(ev);
        return { key, prevented: ev.defaultPrevented };
      }));
      t.equal(modVR.every(x => !x.prevented), true, 'Ctrl+V and Ctrl+R pass cleanly to browser (CD-WF5-07)');

      // 4. Spring Trail suppresses inert Score/Heat speech in R summary, placement, and announce() itself.
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.page.keyboard.press('r');
      await t.page.waitForFunction(() => /Display Spring/.test(document.getElementById('live').textContent), null, { timeout: 3000 });
      const trailLive = await t.page.textContent('#live');
      t.expect(!/Score|Heat|degrees/i.test(trailLive), 'Spring Trail board summary suppresses Score/Heat: ' + trailLive);
    },
  },
  {
    name: 'W6-S5-08 own-slot calm cancel, off-board hover clear, desktop hoverSlot/grab, clearLock <=0.04 & radial gamepad steering',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'undo', 3);
      const bClr = EMPTY();
      for (let c = 1; c < 9; c++) bClr[c] = 1;
      const L = await setup(t, [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }]);
      await t.game('setState', { board: bClr, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], undoLeft: 3 });

      // 1. Desktop tray hover sets UI.hoverSlot & grab cursor; pointerleave clears hoverSlot, cursor & off-board hover ghost.
      const [s0x, s0y] = slotCenter(L, 0);
      await t.page.mouse.move(s0x, s0y);
      const hov = await t.page.evaluate(() => ({ hoverSlot: UI.hoverSlot, cursor: cv.style.cursor }));
      t.equal(hov.hoverSlot, 0, 'hovering occupied slot 0 sets UI.hoverSlot = 0');
      t.equal(hov.cursor, 'grab', 'hovering occupied slot 0 sets grab cursor');

      // Click-select slot 0, hover valid board cell -> ghost appears, then move off board -> ghost clears!
      await t.page.mouse.click(s0x, s0y);
      const [c22x, c22y] = cellCenter(L, 2, 2);
      await t.page.mouse.move(c22x, c22y);
      t.expect((await t.state()).ghost && (await t.state()).ghost.valid, 'mouse hover over board shows valid ghost');
      await t.page.mouse.move(4, 4);
      t.equal((await t.state()).ghost, null, 'moving mouse off board clears sticky hover ghost');

      // Hover slot 1 then fire mouse pointerleave -> clears hoverSlot & cursor.
      const [s1x, s1y] = slotCenter(L, 1);
      await t.page.mouse.move(s1x, s1y);
      await t.page.evaluate(() => cv.dispatchEvent(new PointerEvent('pointerleave', { pointerType: 'mouse', bubbles: false })));
      const afterLeave = await t.page.evaluate(() => ({ hoverSlot: UI.hoverSlot, cursor: cv.style.cursor }));
      t.equal(afterLeave.hoverSlot, -1, 'pointerleave clears UI.hoverSlot');
      t.equal(afterLeave.cursor, '', 'pointerleave resets canvas cursor');

      // 2. Own-slot drag release cancels calmly (zero invalid buzz or off-board announcement) AND clearLock fires once <=0.04 peak.
      await t.game('act', 'clearCues');
      await t.page.evaluate(() => { document.getElementById('live').textContent = ''; });
      const [c00x, c00y] = cellCenter(L, 0, 0);
      await t.page.mouse.move(s0x, s0y);
      await t.page.mouse.down();
      await t.page.mouse.move(c00x, c00y, { steps: 6 }); // enters would-clear cell (0,0) -> clearLock fires once
      const dragCursor = await t.page.evaluate(() => cv.style.cursor);
      t.equal(dragCursor, 'grabbing', 'active mouse drag sets grabbing cursor');
      await t.page.mouse.move(s0x, s0y, { steps: 6 }); // drag back onto own slot 0 and release
      await t.page.mouse.up();
      const ownDrop = await t.page.evaluate(() => ({
        cues: window.__game.act('cues'),
        live: document.getElementById('live').textContent,
        kept: !!(S.tray[0] && S.tray[0].id === 'o1'),
      }));
      t.equal(ownDrop.kept, true, 'own-slot drop returns piece to slot 0');
      t.equal(ownDrop.cues.includes('clearLock'), true, 'entering 0 -> >=1 would-clear fires clearLock once');
      t.equal(ownDrop.cues.includes('invalid'), false, 'own-slot drop produces zero invalid error buzz');
      t.expect(!/Drop the piece on the board/.test(ownDrop.live), 'own-slot drop does not fire off-board error announcement');
      const clPeak = await t.page.evaluate(async () => (await window.__game.audioRender('cue:clearLock', 0.5, false, {})).peak);
      t.expect(clPeak > 0 && clPeak <= 0.04, 'clearLock peak stays whisper-quiet <= 0.04 (' + clPeak + ')');

      // 3. Gamepad radial deadzone (>0.35), dominant-axis diagonal steering, Board B cancel-before-Undo & padStep scrollIntoView.
      const padCheck = await t.page.evaluate(() => {
        const fake = { id: 'W4B04 pad', index: 0, connected: true, mapping: 'standard', axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, () => ({ pressed: false, value: 0 })) };
        const origGet = navigator.getGamepads;
        navigator.getGamepads = () => [fake, null, null, null];
        PAD.connected = true; PAD.dir = ''; PAD.next = 0; PAD.prev = [];
        try {
          selectSlot(0);
          UI.cur = { r: 4, c: 4 }; UI.ghost = ghostAt(0, 4, 4);
          // Inside radial deadzone (0.20, 0.20 => r=0.283 <= 0.35): must not move.
          fake.axes[0] = 0.20; fake.axes[1] = 0.20;
          pollPad(1000);
          const afterSmall = { r: UI.cur.r, c: UI.cur.c, dir: PAD.dir };
          // Diagonal with dominant X (0.80, 0.55): must steer Right (not hijacked vertically by Y-before-X!).
          fake.axes[0] = 0.80; fake.axes[1] = 0.55;
          pollPad(1020);
          const afterDiag = { r: UI.cur.r, c: UI.cur.c, dir: PAD.dir, nextDelta: PAD.next - 1020 };
          // Repeat at full tilt fires in <=85 ms after initial 240 ms hold.
          pollPad(1265);
          const afterRep = { r: UI.cur.r, c: UI.cur.c, repDelta: PAD.next - 1265 };
          fake.axes[0] = 0; fake.axes[1] = 0; pollPad(1300);

          // Place once so Undo is available, then select slot 1: first B cancels selection (placed unchanged), second B undoes!
          doPlace(0, 4, 4);
          const placedBeforeB = S.placed;
          selectSlot(1);
          padButton('B');
          const afterB1 = { sel: UI.sel, placed: S.placed };
          padButton('B');
          const afterB2 = { sel: UI.sel, placed: S.placed };

          // padStep calls scrollIntoView on tall Settings modal.
          showScene('settings');
          let scrolled = 0;
          const ctrls = padControls();
          const lastCtrl = ctrls[ctrls.length - 1];
          const origSiv = lastCtrl.scrollIntoView;
          lastCtrl.scrollIntoView = function () { scrolled++; return origSiv ? origSiv.apply(this, arguments) : undefined; };
          ctrls[0].focus({ preventScroll: true });
          padStep('Up'); // wraps to lastCtrl and invokes scrollIntoView
          lastCtrl.scrollIntoView = origSiv;
          return { afterSmall, afterDiag, afterRep, placedBeforeB, afterB1, afterB2, scrolled };
        } finally {
          navigator.getGamepads = origGet;
          PAD.connected = false; PAD.dir = ''; PAD.prev = [];
        }
      });
      t.equal(padCheck.afterSmall, { r: 4, c: 4, dir: '' }, 'radial deadzone ignores (0.20, 0.20) stick noise');
      t.equal(padCheck.afterDiag.r, 4, 'dominant-axis diagonal (0.80, 0.55) does not hijack row vertically');
      t.equal(padCheck.afterDiag.c, 5, 'dominant-axis diagonal (0.80, 0.55) moves right along dominant X axis');
      t.equal(padCheck.afterDiag.nextDelta, 240, 'snappy 240 ms initial hold delay (down from 380 ms)');
      t.equal(padCheck.afterRep.c, 6, 'held stick repeats smoothly at 240 ms');
      t.expect(padCheck.afterRep.repDelta >= 70 && padCheck.afterRep.repDelta <= 85, 'full-tilt deflection repeat scales to ~75 ms (got ' + padCheck.afterRep.repDelta + ')');
      t.equal(padCheck.afterB1.sel, -1, 'first board B cancels active piece selection');
      t.equal(padCheck.afterB1.placed, padCheck.placedBeforeB, 'first board B does not prematurely undo');
      t.equal(padCheck.afterB2.placed, padCheck.placedBeforeB - 1, 'second board B (no piece aimed) triggers Undo');
      t.expect(padCheck.scrolled >= 1, 'padStep() invokes scrollIntoView() on tall modals');
    },
  },
  {
    name: 'W6-S5-08 W6-S2-17 mobile 90ms eased touch lift vs 0ms dragGhost & Tap-to-Place preview narration',
    viewports: ['mobile'],
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      const L = await setup(t, [{ id: 'i3v' }, { id: 'o1' }, { id: 'o4' }]);
      // 1. Eased 90 ms touch visual lift in dragBody() while dragGhost() hit-tests at 0 ms lag and converges <0.5 px.
      const liftCheck = await t.page.evaluate(() => {
        const b = LAY.board, cell = b.cell, p = PIECES.i3v;
        const fx = b.gx + 4 * cell + p.wd * cell / 2, fy = b.gy + 2 * cell + p.h * cell + cell * 0.75;
        const d = { slot: 0, x: fx, y: fy, sx: fx, sy: fy + 20, t0: 1000, t1: 1000, grabOx: 0, grabOy: 0, moved: true, touch: true, id: 1 };
        const gh0 = dragGhost(d);
        UI.ghost = gh0;
        const b0 = dragBody(d, 1000);
        const bMid = dragBody(d, 1045);
        const bEnd = dragBody(d, 1120);
        const [tlx, tly] = dragTopLeft(d, p);
        UI.ghost = null;
        return { gh0, y0: b0.y, yMid: bMid.y, yEnd: bEnd.y, tly, errEnd: Math.abs(bEnd.y - tly) };
      });
      t.expect(liftCheck.gh0 && liftCheck.gh0.valid && liftCheck.gh0.r === 2 && liftCheck.gh0.c === 4, 'dragGhost() resolves at full lift with 0 ms latency: ' + JSON.stringify(liftCheck.gh0));
      t.expect(liftCheck.y0 > liftCheck.yMid && liftCheck.yMid > liftCheck.yEnd, 'touch dragBody() lifts smoothly over 90 ms instead of teleporting in 1 frame (' + [liftCheck.y0, liftCheck.yMid, liftCheck.yEnd].map(v => v.toFixed(1)).join(' -> ') + ')');
      t.expect(liftCheck.errEnd < 0.5, 'touch dragBody() converges within <0.5 px of dragTopLeft after 90 ms (err=' + liftCheck.errEnd.toFixed(3) + ')');

      // 2. Tap-to-Place preview narrates 1-indexed Row/Column + valid + Tap again to place.
      await t.game('act', 'setting', 'tapPlace', true);
      const [sx, sy] = slotCenter(L, 1), [cx, cy] = cellCenter(L, 3, 4);
      await t.page.touchscreen.tap(sx, sy);
      await t.page.touchscreen.tap(cx, cy);
      await t.page.waitForFunction(() => /Row 4, column 5, valid\. Tap again to place\./.test(document.getElementById('live').textContent), null, { timeout: 3000 });
      t.expect(true, 'Tap-to-Place first tap narrates Row 4, column 5, valid. Tap again to place.');
    },
  },
  {
    name: 'W4-S2-01 tb-w4s2-well-return & s5-return-boundary source well return, visual cue, pose continuity & mid-flight reclaim',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const cdp = await p.context().newCDPSession(p);
      const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: pt ? [{ x: pt[0], y: pt[1], id: 11, radiusX: 4, radiusY: 4, force: 1 }] : [],
      });
      const touchMoveWait = async (pt) => {
        await touch('touchMove', pt);
        await p.waitForFunction(([x, y]) => !UI.drag || Math.hypot(UI.drag.x - x, UI.drag.y - y) < 1.5, pt, { timeout: 2000 });
      };
      const sizeTo = async (w, h) => {
        await p.setViewportSize({ width: w, height: h });
        await p.waitForFunction(([W, H]) => VW === W && VH === H, [w, h]);
      };
      const snapState = () => p.evaluate(() => ({
        board: S.board.slice(),
        tray: S.tray.map(x => (x ? x.id : null)),
        score: S.score,
        rng: S.rng,
        undoLeft: S.undoLeft,
        placed: S.placed,
        sel: UI.sel,
        ghost: UI.ghost,
        drag: UI.drag ? { slot: UI.drag.slot, moved: UI.drag.moved, x: UI.drag.x, y: UI.drag.y } : null,
      }));
      const record = {};
      try {
        // 1. tb-w4s2-well-return: 320x568 seed 321, opening tip, standard text.
        await sizeTo(320, 568);
        await p.evaluate(() => {
          $('inset').style.padding = '0px';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('motion', 'full');
          setSetting('sound', false);
          setSetting('haptics', true);
          SAVE.settings.tipsSeen = false;
          window.__vibLog = [];
          navigator.vibrate = (pat) => { window.__vibLog.push(pat); return true; };
          newGame({ mode: 'classic', seed: 321 });
          resize(true);
        });
        const before320 = await snapState();
        const lay320 = await p.evaluate(() => ({ board: LAY.board, slots: LAY.slots }));
        const sl0 = lay320.slots[0], b320 = lay320.board;
        const start0 = [sl0.x + sl0.w / 2, sl0.y + sl0.h / 2];
        const legalPt = [b320.gx + 4 * b320.cell, b320.gy + 3 * b320.cell + b320.cell * 0.75];
        const edgeReturnPt = [sl0.x + sl0.w * 0.75, sl0.y + 4];
        const centerReturnPt = [sl0.x + sl0.w * 0.5, sl0.y + sl0.h * 0.5];

        await t.game('act', 'clearCues');
        await p.evaluate(() => { window.__vibLog = []; document.getElementById('live').textContent = ''; });
        await touch('touchStart', start0);
        await touchMoveWait(legalPt);
        const overBoard = await p.evaluate(() => {
          draw(performance.now());
          const sl = LAY.slots[0], dpr = DPR;
          // Sample top border of slot 0 while piece is carried over the board (not returning).
          const d = ctx.getImageData(Math.round((sl.x + 16) * dpr), Math.round((sl.y + 3) * dpr), Math.max(8, Math.round((sl.w - 32) * dpr)), Math.max(2, Math.round(3 * dpr))).data;
          let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1];
          return { ghost: UI.ghost, borderBright: sum / (d.length / 4) };
        });
        t.expect(overBoard.ghost && overBoard.ghost.valid, '320x568 drag onto board produces a valid preview');

        await touchMoveWait(edgeReturnPt);
        const overWell320 = await p.evaluate(() => {
          draw(performance.now());
          const sl = LAY.slots[0], dpr = DPR;
          const d = ctx.getImageData(Math.round((sl.x + 16) * dpr), Math.round((sl.y + 3) * dpr), Math.max(8, Math.round((sl.w - 32) * dpr)), Math.max(2, Math.round(3 * dpr))).data;
          let sum = 0; for (let i = 0; i < d.length; i += 4) sum += d[i] + d[i + 1];
          return { ghost: UI.ghost, borderBright: sum / (d.length / 4), inWell: slotAt(UI.drag) === UI.drag.slot };
        });
        await t.shot('w4-s2-01-well-return-320', { wait: false });
        t.equal(overWell320.ghost, null, '320x568 return zone (75% across, 4px below top) suppresses accepting ghost');
        t.expect(overWell320.borderBright > overBoard.borderBright + 20, 'source well visually indicates return state (' + overBoard.borderBright.toFixed(1) + ' -> ' + overWell320.borderBright.toFixed(1) + ')');

        await touch('touchEnd');
        const afterEdge320 = await snapState();
        const edgeFeedback = await p.evaluate(() => ({
          cues: window.__game.act('cues'),
          vibs: window.__vibLog.slice(),
          live: document.getElementById('live').textContent,
        }));
        t.equal(afterEdge320.board, before320.board, '320x568 inner-edge return leaves board unchanged');
        t.equal(afterEdge320.tray, before320.tray, '320x568 inner-edge return leaves tray unchanged');
        t.equal([afterEdge320.score, afterEdge320.rng, afterEdge320.undoLeft, afterEdge320.placed],
          [before320.score, before320.rng, before320.undoLeft, before320.placed],
          '320x568 inner-edge return preserves score, rng, undoLeft and placed');
        t.equal(edgeFeedback.cues.includes('place'), false, '320x568 inner-edge return fires no place cue');
        t.equal(edgeFeedback.cues.includes('invalid'), false, '320x568 inner-edge return fires no invalid cue');
        t.equal(edgeFeedback.vibs.length, 0, '320x568 inner-edge return fires zero vibration');
        t.expect(!/Drop the piece on the board/.test(edgeFeedback.live), '320x568 inner-edge return avoids off-board error speech');

        // Repeat at well center and with pointercancel.
        for (const mode of ['center', 'cancel']) {
          await t.game('act', 'clearCues');
          await p.evaluate(() => { window.__vibLog = []; document.getElementById('live').textContent = ''; });
          await touch('touchStart', start0);
          await touchMoveWait(legalPt);
          await touchMoveWait(centerReturnPt);
          t.equal((await snapState()).ghost, null, '320x568 ' + mode + ': return zone has no ghost');
          await touch(mode === 'cancel' ? 'touchCancel' : 'touchEnd');
          const after = await snapState();
          const fb = await p.evaluate(() => ({ cues: window.__game.act('cues'), vibs: window.__vibLog.slice() }));
          t.equal([after.board, after.tray, after.score, after.rng, after.undoLeft, after.placed],
            [before320.board, before320.tray, before320.score, before320.rng, before320.undoLeft, before320.placed],
            '320x568 ' + mode + ': full state unchanged');
          t.equal(fb.cues.includes('place') || fb.cues.includes('invalid'), false, '320x568 ' + mode + ': no place or invalid cue');
          t.equal(fb.vibs.length, 0, '320x568 ' + mode + ': zero vibration');
        }
        record.wellReturn320 = { lay320, edgeReturnPt, centerReturnPt, overBoard, overWell320, edgeFeedback };

        // 2. s5-return-boundary: 390x844 live sweep + explicit wellTop=548 fixture replay at (79,552) + pose continuity + mid-flight reclaim.
        await sizeTo(390, 844);
        await p.evaluate(() => {
          SAVE.settings.tipsSeen = true;
          setSetting('motion', 'full');
          newGame({ mode: 'classic', seed: 321 });
          window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'i4h' }, { id: 'v5a' }], score: 0, heat: 0, placed: 0 });
          resize(true);
        });
        const lay390 = await p.evaluate(() => ({ board: LAY.board, slots: LAY.slots }));
        const b390 = lay390.board, s390 = lay390.slots[0];
        const sweep390 = [];
        for (let col = 0; col < 9; col++) {
          await p.evaluate(() => { window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'i4h' }, { id: 'v5a' }], score: 0, heat: 0, placed: 0 }); });
          const tx = b390.gx + (col + 0.5) * b390.cell;
          const ty = Math.min(s390.y - 2, b390.gy + 9 * b390.cell + b390.cell * 0.75);
          await touch('touchStart', [s390.x + s390.w / 2, s390.y + s390.h / 2]);
          await touchMoveWait([tx, ty]);
          const prev = await p.evaluate(() => UI.ghost);
          if (col === 1) await t.shot('w4-s2-01-bottom-reach-390', { wait: false });
          await touch('touchEnd');
          const after = await snapState();
          sweep390.push({ col, ty, slotTop: s390.y, prev, placed: after.placed, cellFilled: after.board[8 * 9 + col] > 0 });
          t.expect(ty < s390.y && prev && prev.valid && prev.r === 8 && prev.c === col && after.placed === 1 && after.board[8 * 9 + col] > 0,
            '390x844 bottom col ' + col + ' reachable above well (ty=' + ty.toFixed(1) + ' < ' + s390.y + ')');
        }

        // Hover over well 0 at 390x844 and capture screenshot + check top/inner/center/foot return points.
        await p.evaluate(() => { window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'i4h' }, { id: 'v5a' }], score: 0, heat: 0, placed: 0 }); });
        const returnPts390 = [
          ['topEdge', [79, s390.y]],
          ['inner4px', [79, s390.y + 4]],
          ['center', [s390.x + s390.w / 2, s390.y + s390.h / 2]],
          ['foot', [s390.x + s390.w / 2, s390.y + s390.h - 2]],
        ];
        for (const [label, rpt] of returnPts390) {
          await t.game('act', 'clearCues');
          await touch('touchStart', [s390.x + s390.w / 2, s390.y + s390.h / 2]);
          await touchMoveWait([b390.gx + 1.5 * b390.cell, b390.gy + 4.5 * b390.cell]);
          await touchMoveWait(rpt);
          t.equal(await p.evaluate(() => UI.ghost), null, '390x844 ' + label + ' inside well 0 has no ghost');
          if (label === 'inner4px') await t.shot('w4-s2-01-well-return-390', { wait: false });
          await touch('touchEnd');
          const after = await snapState();
          const cues = await t.game('act', 'cues');
          t.equal(after.placed, 0, '390x844 ' + label + ' return commits nothing');
          t.equal(cues.includes('invalid'), false, '390x844 ' + label + ' return fires no invalid cue');
        }

        // Explicit old fixture geometry (wellTop = 548, board = {x:6, y:160, size:378, frame:15, cell:38.6667, gx:21, gy:175}):
        // replay (79,552) inside well 0 -> cancels; and verify o1, i4h, i5v, v5a all reach exact bottom row above y=548.
        const fixture548 = await p.evaluate(() => {
          const savedSlots = LAY.slots.map(s => ({ ...s }));
          const savedBoard = { ...LAY.board };
          try {
            LAY.board = { x: 6, y: 160, size: 378, frame: 15, cell: 348 / 9, gx: 21, gy: 175 };
            LAY.slots = [
              { x: 6, y: 548, w: 362 / 3, h: 219 },
              { x: 6 + 362 / 3 + 8, y: 548, w: 362 / 3, h: 219 },
              { x: 6 + 2 * (362 / 3 + 8), y: 548, w: 362 / 3, h: 219 },
            ];
            window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'i4h' }, { id: 'v5a' }], score: 0, heat: 0, placed: 0 });
            window.__game.act('clearCues');
            // Replay single at (79,552) inside y=548 well through real endDrag path.
            UI.drag = { slot: 0, x: 79, y: 552, sx: 66, sy: 650, t0: 100, t1: 120, grabOx: 0, grabOy: 0, moved: true, touch: true, id: 91 };
            const ghAt552 = dragGhost(UI.drag);
            const rect = cv.getBoundingClientRect();
            endDrag({ pointerId: 91, clientX: rect.left + 79, clientY: rect.top + 552 }, false);
            const after552 = { placed: S.placed, cell73: S.board[73], cues: window.__game.act('cues') };

            // Check exact bottom-row reach strictly above y=548 (at y=546) for o1, i4h, i5v, v5a.
            const reachAbove548 = {};
            for (const id of ['o1', 'i4h', 'i5v', 'v5a']) {
              S.tray[0] = { id };
              const pc = PIECES[id], cell = LAY.board.cell;
              const d = { slot: 0, x: LAY.board.gx + (1 + pc.wd / 2) * cell, y: 546, sx: 66, sy: 650, t0: 100, t1: 120, moved: true, touch: true, id: 92 };
              const gh = dragGhost(d);
              const [, tlY] = dragTopLeft(d, pc);
              const fr = (tlY - LAY.board.gy) / cell;
              const liftClear = d.y - (tlY + pc.h * cell);
              reachAbove548[id] = { gh, fr, expectedR: 9 - pc.h, frErr: Math.abs(fr - (9 - pc.h)), liftClear };
            }
            return { ghAt552, after552, reachAbove548 };
          } finally {
            LAY.board = savedBoard;
            LAY.slots = savedSlots;
          }
        });
        t.equal(fixture548.ghAt552, null, 'y=548 fixture: (79,552) inside well 0 has no ghost');
        t.equal(fixture548.after552.placed, 0, 'y=548 fixture: releasing at (79,552) does not commit');
        t.equal(fixture548.after552.cues.includes('invalid'), false, 'y=548 fixture: (79,552) fires no invalid cue');
        for (const id of ['o1', 'i4h', 'i5v', 'v5a']) {
          const r = fixture548.reachAbove548[id];
          t.expect(r.gh && r.gh.valid && r.gh.r === r.expectedR && r.frErr < 0.05 && r.liftClear >= 14,
            'y=548 fixture: ' + id + ' reaches exact bottom row above y=548 (' + JSON.stringify(r) + ')');
        }

        // 3. Warning-aware pose continuity across grab -> 90 ms visual lift -> carry -> return (W6-S5-02).
        const poseCheck = await p.evaluate(() => {
          const blocked = Array.from({ length: 81 }, (_, i) => ((Math.floor(i / 9) + (i % 9)) % 2 === 0 ? 1 : 0));
          window.__game.setState({ board: blocked, tray: [{ id: 'o9' }, { id: 'o1' }, { id: 'o1' }], score: 0, heat: 0, placed: 0 });
          const sl = LAY.slots[0], pc = PIECES.o9;
          const warnGm = slotPieceGeom(0);
          const unwarnGm = slotPieceGeom(0, 0);
          const rect = cv.getBoundingClientRect();
          const px = warnGm.x + pc.wd * warnGm.s * 0.75, py = warnGm.y + pc.h * warnGm.s * 0.25;
          cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 77, pointerType: 'touch', clientX: rect.left + px, clientY: rect.top + py, bubbles: true }));
          UI.drag.t0 = performance.now() - 65; // fully pressed (1.08x swell, -4px lift)
          cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 77, pointerType: 'touch', clientX: rect.left + px, clientY: rect.top + py - 12, bubbles: true }));
          const d = UI.drag;
          const bStart = dragBody(d, d.t1);
          const bSettled = dragBody(d, d.t1 + 140);
          const [tlx, tly] = dragTopLeft(d, pc);
          const expectedStartX = warnGm.x - (pc.wd * warnGm.s * 0.08) / 2;
          const expectedStartY = warnGm.y - 12 - 4 - (pc.h * warnGm.s * 0.08) / 2;
          cancelDrag({ animate: false });
          return {
            warnY: warnGm.y,
            unwarnY: unwarnGm.y,
            startScaleRatio: bStart.s / warnGm.s,
            dxStart: Math.abs(bStart.x - expectedStartX),
            dyStart: Math.abs(bStart.y - expectedStartY),
            endErr: Math.hypot(bSettled.x - tlx, bSettled.y - tly),
          };
        });
        t.expect(poseCheck.warnY < poseCheck.unwarnY - 6, 'slotPieceGeom(0) uses warning-reserved pose when piece has no room (' + poseCheck.warnY.toFixed(1) + ' < ' + poseCheck.unwarnY.toFixed(1) + ')');
        t.expect(Math.abs(poseCheck.startScaleRatio - 1.08) < 0.02, 'drag starts from 1.08x pressed pose scale (' + poseCheck.startScaleRatio.toFixed(3) + ')');
        t.expect(poseCheck.dxStart < 1.0 && poseCheck.dyStart < 1.0, 'drag starts at actual grasped pressed pose with zero Frame-0 jump (' + poseCheck.dxStart.toFixed(2) + ',' + poseCheck.dyStart.toFixed(2) + ')');
        t.expect(poseCheck.endErr < 0.5, 'dragBody converges to dragTopLeft within <0.5px (' + poseCheck.endErr.toFixed(3) + ')');

        // 4. Return starts from actual pose (no stale ghost pull) & mid-flight reclaim via keyboard & touch owns next paint.
        await p.evaluate(() => {
          window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'i4h' }, { id: 'v5a' }], score: 0, heat: 0, placed: 0 });
        });
        await touch('touchStart', [s390.x + s390.w / 2, s390.y + s390.h / 2]);
        await touchMoveWait([b390.gx + 1.5 * b390.cell, b390.gy + 8.5 * b390.cell + b390.cell * 0.75 - 4]);
        await touchMoveWait([79, s390.y + 4]);
        // Settle carry elapsed >= 130 ms deterministically before sampling pre-return pose.
        const preReturnBody = await p.evaluate(() => {
          UI.drag.t1 = performance.now() - 200;
          return dragBody(UI.drag, performance.now());
        });
        await touch('touchEnd');
        const midFlight = await p.evaluate(() => {
          // Add an unrelated deal FX on slot 2 to verify reclaiming slot 0 preserves other deals.
          addFx({ type: 'deal', slot: 2, dur: 170, delay: 90 });
          const ret = FX.find(f => f.type === 'return' && f.slot === 0);
          return {
            ret: ret ? { x: ret.x, y: ret.y, s: ret.s, dur: ret.dur } : null,
            hasSlot2Deal: FX.some(f => f.type === 'deal' && f.slot === 2),
          };
        });
        t.expect(midFlight.ret && Math.hypot(midFlight.ret.x - preReturnBody.x, midFlight.ret.y - preReturnBody.y) < 3,
          'return flight starts from actual live pose (' + JSON.stringify({ preReturnBody, ret: midFlight.ret }) + ')');

        // Reclaim mid-flight via keyboard '1': clears slot 0 return FX immediately, preserves slot 2 deal, sets valid ghost.
        await p.focus('#cv');
        await p.keyboard.press('1');
        const afterKbdReclaim = await p.evaluate(() => ({
          sel: UI.sel,
          ghost: UI.ghost,
          slot0Ret: FX.some(f => f.type === 'return' && f.slot === 0),
          slot2Deal: FX.some(f => f.type === 'deal' && f.slot === 2),
        }));
        t.equal(afterKbdReclaim.sel, 0, 'mid-flight keyboard reclaim selects slot 0');
        t.equal(afterKbdReclaim.slot0Ret, false, 'mid-flight keyboard reclaim cancels slot 0 return FX for next paint');
        t.equal(afterKbdReclaim.slot2Deal, true, 'reclaiming slot 0 preserves slot 2 deal FX');
        t.expect(afterKbdReclaim.ghost && afterKbdReclaim.ghost.valid, 'mid-flight keyboard reclaim owns valid ghost immediately');

        // Reclaim mid-flight via touchStart on slot 0.
        await p.keyboard.press('Escape');
        await touch('touchStart', [s390.x + s390.w / 2, s390.y + s390.h / 2]);
        await touchMoveWait([b390.gx + 2.5 * b390.cell, b390.gy + 4.5 * b390.cell]);
        await touchMoveWait([s390.x + s390.w / 2, s390.y + s390.h / 2]);
        await touch('touchEnd');
        t.equal(await p.evaluate(() => FX.some(f => f.type === 'return' && f.slot === 0)), true, 'second return flight active');
        await touch('touchStart', [s390.x + s390.w / 2, s390.y + s390.h / 2]);
        const afterTouchReclaim = await p.evaluate(() => ({
          dragSlot: UI.drag ? UI.drag.slot : -1,
          slot0Ret: FX.some(f => f.type === 'return' && f.slot === 0),
        }));
        t.equal(afterTouchReclaim, { dragSlot: 0, slot0Ret: false }, 'mid-flight touch reclaim clears return FX and owns next paint');
        await touch('touchCancel');

        record.sweep390 = sweep390;
        record.fixture548 = fixture548;
        record.poseCheck = poseCheck;
        record.midFlight = { preReturnBody, midFlight, afterKbdReclaim, afterTouchReclaim };
        await mkdir(t.shotDir, { recursive: true });
        await writeFile(join(t.shotDir, 'w4-s2-01-return.json'), JSON.stringify(record, null, 2));
      } finally {
        await cdp.detach();
        await p.evaluate(() => {
          $('inset').style.padding = '0px';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('traySide', 'right');
          SAVE.settings.tipsSeen = true;
        });
        await sizeTo(390, 844);
      }
    },
  },
  {
    name: 'W4-S2-01 tb-w4s2-last-row-reach, erg-return-or-place & return-to-well across portrait/landscape/insets/cancellations',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const cdp = await p.context().newCDPSession(p);
      const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', {
        type,
        touchPoints: pt ? [{ x: pt[0], y: pt[1], id: 12, radiusX: 4, radiusY: 4, force: 1 }] : [],
      });
      const touchMoveWait = async (pt) => {
        await touch('touchMove', pt);
        await p.waitForFunction(([x, y]) => !UI.drag || Math.hypot(UI.drag.x - x, UI.drag.y - y) < 1.5, pt, { timeout: 2000 });
      };
      const sizeTo = async (w, h) => {
        await p.setViewportSize({ width: w, height: h });
        await p.waitForFunction(([W, H]) => VW === W && VH === H, [w, h]);
      };
      const record = { portrait: [], landscape: [], cancellations: {} };
      try {
        // 1. Portrait matrix: 320, 360, 375, 390, 412, 430 + short 320x480 with safe insets + Android + 390x844 home bar.
        const portraitCases = [
          { w: 320, h: 480, ins: '24px 5px 20px 17px', insB: 20, android: true, tip: true },
          { w: 320, h: 568, ins: '0px', insB: 0, android: true, tip: true },
          { w: 360, h: 640, ins: '0px', insB: 0, android: false, tip: true },
          { w: 375, h: 667, ins: '0px', insB: 0, android: false, tip: true },
          { w: 390, h: 844, ins: '47px 0px 34px 0px', insB: 34, android: false, tip: false },
          { w: 412, h: 915, ins: '0px', insB: 0, android: true, tip: false },
          { w: 430, h: 932, ins: '59px 0px 34px 0px', insB: 34, android: false, tip: false },
        ];
        const testIds = ['o1', 'i4h', 'i5v', 'v5a', 'u5a'];
        for (const vc of portraitCases) {
          await sizeTo(vc.w, vc.h);
          await p.evaluate(({ ins, android, tip }) => {
            $('inset').style.padding = ins;
            window.__game.backGuard({ android });
            setSetting('bigText', false);
            setSetting('motion', 'reduced');
            setSetting('sound', false);
            SAVE.settings.tipsSeen = !tip;
            newGame({ mode: 'classic', seed: 321 });
            resize(true);
          }, vc);

          // Check every bottom-aligned origin for o1, i4h, i5v, v5a, u5a across all 3 wells, plus return into top/middle/foot.
          const matrix = await p.evaluate(({ testIds, insB }) => {
            const b = LAY.board, cell = b.cell, safeBottom = VH - insB;
            const issues = [];
            for (let slot = 0; slot < 3; slot++) {
              const sl = LAY.slots[slot];
              for (const id of testIds) {
                S.tray[slot] = { id };
                const pc = PIECES[id], expR = 9 - pc.h;
                const fy = Math.min(sl.y - 1.5, b.gy + 9 * cell + cell * 0.75);
                for (let c = 0; c <= 9 - pc.wd; c++) {
                  const fx = b.gx + (c + pc.wd / 2) * cell;
                  const d = { slot, x: fx, y: fy, sx: sl.x + sl.w / 2, sy: sl.y + sl.h / 2, t0: 0, t1: 0, moved: true, touch: true, id: 1 };
                  const gh = dragGhost(d);
                  const [, tlY] = dragTopLeft(d, pc);
                  const clearance = fy - (tlY + pc.h * cell);
                  const minClear = Math.min(cell * 0.75 - 0.1, 14);
                  if (fy >= sl.y || fy > safeBottom || !gh || !gh.valid || gh.r !== expR || gh.c !== c || clearance < minClear) {
                    issues.push({ slot, id, c, fy, slotTop: sl.y, gh, clearance, minClear });
                  }
                }
                for (const ry of [sl.y + 1, sl.y + sl.h / 2, sl.y + sl.h - 1]) {
                  const dr = { slot, x: sl.x + sl.w / 2, y: ry, sx: sl.x + sl.w / 2, sy: sl.y + sl.h / 2, t0: 0, t1: 0, moved: true, touch: true, id: 1 };
                  if (dragGhost(dr) !== null) issues.push({ slot, id, returnLeak: ry });
                }
              }
            }
            return { slotTop: LAY.slots[0].y, gridBot: b.gy + 9 * cell, cell, issues };
          }, { testIds, insB: vc.insB });
          t.equal(matrix.issues.length, 0, vc.w + 'x' + vc.h + ' portrait bottom-reach & return matrix clean: ' + JSON.stringify(matrix.issues.slice(0, 2)));

          // Execute real touch drags on this viewport: bottom-left o1 from slot 0, bottom-right i4h from slot 1, vertical i5v from slot 2.
          for (const [slot, id, col] of [[0, 'o1', 0], [1, 'i4h', 5], [2, 'i5v', 8]]) {
            const geom = await p.evaluate(({ slot, id, col }) => {
              window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'i4h' }, { id: 'i5v' }], score: 0, heat: 0, placed: 0 });
              if (UI.tipPending) tipRender();
              const b = LAY.board, sl = LAY.slots[slot], pc = PIECES[id];
              const from = [sl.x + sl.w / 2, sl.y + sl.h / 2];
              const to = [b.gx + (col + pc.wd / 2) * b.cell, Math.min(sl.y - 2, b.gy + 9 * b.cell + b.cell * 0.75)];
              return { from, to, expR: 9 - pc.h, n: pc.n };
            }, { slot, id, col });
            await touch('touchStart', geom.from);
            await touchMoveWait(geom.to);
            const prev = await p.evaluate(() => UI.ghost);
            await touch('touchEnd');
            const after = await p.evaluate(() => ({ placed: S.placed, score: S.score, trayNull: S.tray[0] === null || S.tray[1] === null || S.tray[2] === null }));
            t.expect(prev && prev.valid && prev.r === geom.expR && prev.c === col && after.placed === 1 && after.score === geom.n,
              vc.w + 'x' + vc.h + ' real touch bottom drop ' + id + ' at (' + geom.expR + ',' + col + ')');
          }

          // On 320x568 seed 321 with Android on: verify ordinary opening bar at (2,2) earns 4 and Back guard stays armed.
          if (vc.w === 320 && vc.h === 568) {
            const openPts = await p.evaluate(() => {
              newGame({ mode: 'classic', seed: 321 }); resize(true);
              const b = LAY.board, sl = LAY.slots[0], pc = PIECES[S.tray[0].id];
              return {
                id: pc.id,
                from: [sl.x + sl.w / 2, sl.y + sl.h / 2],
                to: [b.gx + (2 + pc.wd / 2) * b.cell, b.gy + (2 + pc.h) * b.cell + b.cell * 0.75],
              };
            });
            await touch('touchStart', openPts.from);
            await touchMoveWait(openPts.to);
            await touch('touchEnd');
            await p.waitForFunction(() => BG.armed === true, null, { timeout: 2000 });
            const openAfter = await p.evaluate(() => ({
              score: S.score,
              placed: S.placed,
              cells: S.board.flatMap((v, i) => (v ? [i] : [])),
              armed: window.__game.backGuard().armed,
            }));
            t.equal(openAfter, { score: 4, placed: 1, cells: [20, 21, 22, 23], armed: true }, '320x568 opening bar at (2,2) earns 4 and Android Back stays armed');
          }
          record.portrait.push({ ...vc, slotTop: matrix.slotTop, gridBot: matrix.gridBot, cell: matrix.cell });
        }

        // 2. Mirrored landscape: 568x320, 863x256 (insB=21), 915x412 on BOTH right and left tray sides.
        const landCases = [
          { w: 568, h: 320, ins: '0px', insB: 0 },
          { w: 863, h: 256, ins: '0px 0px 21px 0px', insB: 21 },
          { w: 915, h: 412, ins: '0px', insB: 0 },
        ];
        for (const lc of landCases) {
          for (const side of ['right', 'left']) {
            await sizeTo(lc.w, lc.h);
            await p.evaluate(({ ins, side }) => {
              $('inset').style.padding = ins;
              window.__game.backGuard({ android: false });
              setSetting('traySide', side);
              setSetting('motion', 'reduced');
              SAVE.settings.tipsSeen = true;
              newGame({ mode: 'classic', seed: 321 });
              resize(true);
            }, { ins: lc.ins, side });

            // Verify 40 px short-landscape clearance before bottom taper + all 9 bottom cols reachable + inner-edge & center return cancel.
            const landCheck = await p.evaluate(({ insB }) => {
              const b = LAY.board, cell = b.cell, safeBottom = VH - insB;
              const p1 = PIECES.o1;
              const liftRow6 = dragLift({ touch: true, x: b.gx + 4.5 * cell, y: Math.min(b.gy + 6 * cell, VH - 48) }, p1, cell) - p1.h * cell / 2;
              const liftBezel = dragLift({ touch: true, x: b.gx + 4.5 * cell, y: VH - 48 }, p1, cell) - p1.h * cell / 2;
              const findYForBottom = (pc) => {
                const expR = 9 - pc.h;
                let bestY = null, bestErr = 999;
                for (let y = b.gy; y <= safeBottom; y += 0.5) {
                  const [, tlY] = dragTopLeft({ touch: true, x: b.gx + 4.5 * cell, y }, pc);
                  const fr = (tlY - b.gy) / cell;
                  const err = Math.abs(fr - expR);
                  if (err < bestErr) { bestErr = err; bestY = y; }
                }
                return { bestY, bestErr };
              };
              const issues = [];
              for (const id of ['o1', 'i4h', 'i5v', 'v5a']) {
                S.tray[0] = { id };
                const pc = PIECES[id], expR = 9 - pc.h;
                const { bestY } = findYForBottom(pc);
                for (let c = 0; c <= 9 - pc.wd; c++) {
                  const fx = b.gx + (c + pc.wd / 2) * cell;
                  const d = { slot: 0, x: fx, y: bestY, sx: LAY.slots[0].x + 10, sy: LAY.slots[0].y + 10, t0: 0, t1: 0, moved: true, touch: true, id: 1 };
                  const gh = dragGhost(d);
                  if (!gh || !gh.valid || gh.r !== expR || gh.c !== c) issues.push({ id, c, bestY, gh });
                }
              }
              return { liftRow6, liftBezel, bestO1Y: findYForBottom(p1).bestY, safeBottom, sl0: LAY.slots[0], b, issues };
            }, { insB: lc.insB });
            t.expect(landCheck.liftRow6 >= 39.9 && landCheck.liftBezel >= 39.9,
              lc.w + 'x' + lc.h + ' ' + side + ' keeps >=40px short-landscape clearance before VH-48 (' + landCheck.liftRow6.toFixed(1) + ')');
            t.equal(landCheck.issues.length, 0, lc.w + 'x' + lc.h + ' ' + side + ' all bottom origins reachable: ' + JSON.stringify(landCheck.issues.slice(0, 2)));

            // Real touch drag in landscape: return across inner edge & center of well 0, then place o1 on bottom row (8,0) and (8,8).
            const sl0 = landCheck.sl0, bL = landCheck.b;
            const from0 = [sl0.x + sl0.w / 2, sl0.y + sl0.h / 2];
            const innerEdgeX = side === 'right' ? sl0.x + 2 : sl0.x + sl0.w - 2;
            for (const [tag, rpt] of [['innerEdge', [innerEdgeX, sl0.y + sl0.h / 2]], ['center', from0]]) {
              await p.evaluate(() => { window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'i4h' }, { id: 'v5a' }], score: 0, heat: 0, placed: 0 }); window.__game.act('clearCues'); });
              await touch('touchStart', from0);
              await touchMoveWait([bL.gx + 4.5 * bL.cell, Math.min(bL.gy + 4.5 * bL.cell, lc.h - lc.insB - 10)]);
              await touchMoveWait(rpt);
              t.equal(await p.evaluate(() => UI.ghost), null, lc.w + 'x' + lc.h + ' ' + side + ' ' + tag + ' well return has no ghost');
              if (lc.w === 915 && side === 'right' && tag === 'innerEdge') await t.shot('w4-s2-01-land-return', { wait: false });
              await touch('touchEnd');
              const st = await p.evaluate(() => ({ placed: S.placed, cues: window.__game.act('cues') }));
              t.equal(st.placed, 0, lc.w + 'x' + lc.h + ' ' + side + ' ' + tag + ' commits nothing');
              t.equal(st.cues.includes('invalid'), false, lc.w + 'x' + lc.h + ' ' + side + ' ' + tag + ' fires no invalid cue');
            }
            for (const col of [0, 4, 8]) {
              await p.evaluate(() => { window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'i4h' }, { id: 'v5a' }], score: 0, heat: 0, placed: 0 }); });
              await touch('touchStart', from0);
              await touchMoveWait([bL.gx + (col + 0.5) * bL.cell, landCheck.bestO1Y]);
              const prev = await p.evaluate(() => UI.ghost);
              if (lc.w === 915 && side === 'left' && col === 0) await t.shot('w4-s2-01-land-bottom', { wait: false });
              await touch('touchEnd');
              const after = await p.evaluate((c) => ({ placed: S.placed, filled: S.board[8 * 9 + c] > 0 }), col);
              t.expect(prev && prev.valid && prev.r === 8 && prev.c === col && after.placed === 1 && after.filled,
                lc.w + 'x' + lc.h + ' ' + side + ' real bottom drop o1 at (8,' + col + ')');
            }
            record.landscape.push({ ...lc, side, liftRow6: landCheck.liftRow6, bestO1Y: landCheck.bestO1Y });
          }
        }

        // 3. erg-return-or-place: cancellations by Gamepad B, Escape, Android Back, and lostpointercapture never debit Undo;
        //    plus concave snapping (<0.75 cell nearest legal assist + 0.6 overhang pull-in) preserved on bottom row.
        await sizeTo(390, 844);
        await p.evaluate(() => {
          $('inset').style.padding = '0px';
          setSetting('traySide', 'right');
          setSetting('motion', 'full');
          setSetting('undo', 3);
          SAVE.settings.tipsSeen = true;
          window.__game.backGuard({ android: true });
          newGame({ mode: 'classic', seed: 321 });
          window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'v5a' }, { id: 'u5a' }], score: 0, heat: 0, placed: 0, undoLeft: 3 });
          doPlace(0, 0, 0); // now S.placed === 1, S.undoLeft === 3, undoAvail() === true
          resize(true);
        });
        const cancelLay = await p.evaluate(() => ({ b: LAY.board, sl1: LAY.slots[1] }));
        const dragFrom1 = [cancelLay.sl1.x + cancelLay.sl1.w / 2, cancelLay.sl1.y + cancelLay.sl1.h / 2];
        const dragToBoard = [cancelLay.b.gx + 4.5 * cancelLay.b.cell, cancelLay.b.gy + 4.5 * cancelLay.b.cell + cancelLay.b.cell * 0.75];

        for (const kind of ['padB', 'Escape', 'androidBack', 'lostCapture']) {
          await touch('touchStart', dragFrom1);
          await touchMoveWait(dragToBoard);
          t.equal(await p.evaluate(() => !!(UI.drag && UI.drag.moved && UI.ghost && UI.ghost.valid)), true, kind + ': active moved drag with valid ghost');
          if (kind === 'padB') {
            await p.evaluate(() => padButton('B'));
          } else if (kind === 'Escape') {
            await p.keyboard.press('Escape');
          } else if (kind === 'androidBack') {
            const bg = await t.game('backGuard', { arm: true });
            await p.evaluate(() => history.back());
            await p.waitForFunction((n) => BG.caught > n && !UI.drag, bg.caught);
          } else {
            await p.evaluate(() => {
              const id = UI.drag.id;
              cv.dispatchEvent(new PointerEvent('lostpointercapture', { pointerId: id, pointerType: 'touch', bubbles: true }));
            });
          }
          // Stale release after cancellation must never commit.
          await touch('touchEnd');
          const after = await p.evaluate(() => ({
            drag: UI.drag,
            ghost: UI.ghost,
            placed: S.placed,
            undoLeft: S.undoLeft,
            slot1: S.tray[1] ? S.tray[1].id : null,
          }));
          record.cancellations[kind] = after;
          t.equal(after, { drag: null, ghost: null, placed: 1, undoLeft: 3, slot1: 'v5a' },
            kind + ': cancels active drag cleanly without committing or debiting Undo');
        }
        // A later fresh Gamepad B (when no drag or selection is active) DOES trigger Undo.
        await p.evaluate(() => padButton('B'));
        const afterFreshB = await p.evaluate(() => ({ placed: S.placed, undoLeft: S.undoLeft }));
        t.equal(afterFreshB, { placed: 0, undoLeft: 2 }, 'subsequent fresh Gamepad B triggers eligible Undo');
        record.cancellations.freshBAfterCancel = afterFreshB;

        // Concave bottom-row snapping (<0.75 cell nearest legal assist + 0.6 overhang pull-in) preserved outside source well.
        const concaveSnap = await p.evaluate(() => {
          const bd = new Array(81).fill(0);
          bd[6 * 9 + 3] = 1; // blocks v5a at (6,3) so aiming slightly left/right snaps to (6,2) or (6,4)
          window.__game.setState({ board: bd, tray: [{ id: 'v5a' }, { id: 'u5a' }, { id: 'o1' }], score: 0, heat: 0, placed: 0 });
          const b = LAY.board, sl = LAY.slots[0], pV = PIECES.v5a;
          const fy = Math.min(sl.y - 2, b.gy + 9 * b.cell + b.cell * 0.75);
          // Aim 0.35 cells right of blocked (6,3) -> snaps to valid (6,4) (<0.75 assist).
          const ghAssist = dragGhost({ slot: 0, x: b.gx + (3.35 + pV.wd / 2) * b.cell, y: fy, touch: true });
          // Aim with -0.5 cell left overhang -> pulls back in to (6,0) (<=0.6 overhang).
          const ghOverhang = dragGhost({ slot: 0, x: b.gx + (-0.5 + pV.wd / 2) * b.cell, y: fy, touch: true });
          return { ghAssist, ghOverhang };
        });
        t.expect(concaveSnap.ghAssist && concaveSnap.ghAssist.valid && concaveSnap.ghAssist.r === 6 && concaveSnap.ghAssist.c === 4,
          'concave v5a bottom-row <0.75 snap assist preserved: ' + JSON.stringify(concaveSnap.ghAssist));
        t.expect(concaveSnap.ghOverhang && concaveSnap.ghOverhang.valid && concaveSnap.ghOverhang.r === 6 && concaveSnap.ghOverhang.c === 0,
          'concave v5a bottom-row 0.6 overhang pull-in preserved: ' + JSON.stringify(concaveSnap.ghOverhang));
        record.concaveSnap = concaveSnap;

        await mkdir(t.shotDir, { recursive: true });
        await writeFile(join(t.shotDir, 'w4-s2-01-reach.json'), JSON.stringify(record, null, 2));
      } finally {
        await cdp.detach();
        await p.evaluate(() => {
          $('inset').style.padding = '0px';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('traySide', 'right');
          setSetting('motion', 'full');
          SAVE.settings.tipsSeen = true;
        });
        await sizeTo(390, 844);
      }
    },
  },
];
