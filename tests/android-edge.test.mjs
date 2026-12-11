// Android: a tap or drag that starts inside the system Back-gesture strip at either side edge is read as Back and leaves the game
// (REPORT 2026-12-10). On Android no button may start inside that strip, the board and tray keep their pieces out of it, and a
// stray Back while a game is live is caught once.
const GUARD = 32;   // CSS px kept clear of each side edge by small controls and by the pieces (Android's strip: 24 dp, ~32 at high sensitivity)
const SLOT = 24;    // the board frame and the tray slots (a slot is a touch target; its piece sits >= 11 px further in)
const SIZES = [[412, 915], [915, 412], [863, 256]];   // phone portrait, phone landscape, the site player's landscape frame
const EMPTY = () => new Array(81).fill(0);
const checker = () => { const b = EMPTY(); for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + i % 9) % 2 === 0) b[i] = 1 + (i % 6); return b; };

const bg = (t, o) => t.game('backGuard', o);
const settle = (t, ms = 150) => t.page.waitForTimeout(ms);
async function sizeTo(t, w, h) {
  await t.page.setViewportSize({ width: w, height: h });
  await t.page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await settle(t, 120);
}
// Every visible button: its width and its distance from each viewport edge.
const controls = (t) => t.page.evaluate(() => [...document.querySelectorAll('button')].filter((e) => e.checkVisibility({ checkVisibilityCSS: true, visibilityProperty: true }) && !e.closest('[inert]')).map((e) => {
  const q = e.getBoundingClientRect();
  return { id: e.id || (e.dataset.mode || e.dataset.go || e.className || e.textContent.trim()).slice(0, 24), w: q.width, h: q.height, l: q.left, r: innerWidth - q.right, t: q.top, b: innerHeight - q.bottom };
}).filter((c) => c.w > 0 && c.h > 0));
// The HUD row: no overflow, and its buttons and figures do not overlap.
const hudRow = (t) => t.page.evaluate(() => {
  const hud = document.getElementById('hud');
  const kids = [...hud.children].filter((e) => e.getClientRects().length).map((e) => { const q = e.getBoundingClientRect(); return { id: e.id || e.className, l: q.left, r: q.right, t: q.top, b: q.bottom }; }).sort((a, b) => a.l - b.l);
  return { over: hud.scrollWidth - hud.clientWidth, kids, vw: innerWidth, vh: innerHeight };
});
async function startClassic(t) {
  await t.page.click('#b-classic');
  await settle(t, 200);
  if (await t.page.locator('#sc-confirm').isVisible()) { await t.page.click('#cf-yes'); await settle(t, 200); }
  await t.page.waitForFunction(() => window.__game.getState().scene === 'game', null, { timeout: 4000 });
}
// A press on an empty corner of the canvas: a user activation (the guard needs one before it may add a history entry).
async function tapEmpty(t) {
  await t.page.mouse.click(4, await t.page.evaluate(() => innerHeight - 4));
  await settle(t);
}
function checkControls(t, tag, list, { android }) {
  for (const c of list) {
    t.expect(c.l >= -.5 && c.r >= -.5, `${tag}: ${c.id} inside the viewport horizontally (left ${c.l.toFixed(0)}, right ${c.r.toFixed(0)})`);
    if (!android) continue;
    const wide = c.w > 0.6 * (c.l + c.w + c.r);
    const need = wide ? 12 : GUARD;
    t.expect(c.l >= need - .5 && c.r >= need - .5, `${tag}: ${c.id} (${c.w.toFixed(0)} px wide) clears the side strips by ${need} (left ${c.l.toFixed(0)}, right ${c.r.toFixed(0)})`);
  }
}
async function checkPlay(t, tag, { android }) {
  checkControls(t, tag, await controls(t), { android });
  const h = await hudRow(t);
  t.expect(h.over <= 1, `${tag}: the HUD does not overflow (${h.over}px)`);
  for (let i = 1; i < h.kids.length; i++) t.expect(h.kids[i - 1].r <= h.kids[i].l + .5, `${tag}: HUD ${h.kids[i - 1].id} and ${h.kids[i].id} do not overlap`);
  for (const k of h.kids) t.expect(k.t >= -.5 && k.b <= h.vh + .5, `${tag}: HUD ${k.id} inside the viewport vertically`);
  const L = await t.game('layout'), b = L.board, gr = b.gx + 9 * b.cell;
  t.expect(b.x >= -.5 && b.x + b.size <= h.vw + .5 && b.y + b.size <= h.vh + .5, `${tag}: the board fits (${b.x}, ${b.size})`);
  for (const [k, s] of L.slots.entries()) t.expect(s.x >= -.5 && s.x + s.w <= h.vw + .5 && s.y + s.h <= h.vh + .5, `${tag}: tray slot ${k + 1} fits`);
  if (!android) return L;
  t.expect(b.gx >= GUARD - .5 && h.vw - gr >= GUARD - .5, `${tag}: board cells clear the strips (left ${b.gx.toFixed(0)}, right ${(h.vw - gr).toFixed(0)})`);
  t.expect(b.x >= SLOT - .5 && h.vw - (b.x + b.size) >= SLOT - .5, `${tag}: board frame clears ${SLOT} (left ${b.x}, right ${(h.vw - b.x - b.size).toFixed(0)})`);
  for (const [k, s] of L.slots.entries()) {
    t.expect(s.x >= SLOT - .5 && h.vw - (s.x + s.w) >= SLOT - .5, `${tag}: tray slot ${k + 1} clears ${SLOT} (left ${s.x.toFixed(0)}, right ${(h.vw - s.x - s.w).toFixed(0)})`);
    t.expect(s.x + 11 >= GUARD - .5 && h.vw - (s.x + s.w - 11) >= GUARD - .5, `${tag}: tray slot ${k + 1}'s piece clears the strips`);
  }
  return L;
}

export const tests = [
  {
    name: 'android-01 controls, board and tray stay out of the Back-gesture strips',
    viewports: ['desktop'],
    async run(t) {
      await bg(t, { android: true });
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        checkControls(t, `title ${w}x${h}`, await controls(t), { android: true });
        const over = await t.page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
        t.expect(over <= 1, `title ${w}x${h}: no horizontal overflow (${over}px)`);
        await t.shot(`android-title-${w}x${h}`);
      }
      await sizeTo(t, 412, 915);
      await startClassic(t);
      // The first game shows tips, with a Skip button at the bottom (portrait) or on the side rail (landscape).
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        const tip = await t.game('act', 'tips');
        t.expect(tip.visible, `${w}x${h}: a tip shows in the first game`);
        await checkPlay(t, `tips ${w}x${h}`, { android: true });
        await t.shot(`android-tips-${w}x${h}`);
      }
      await t.page.click('#tip-skip');
      await settle(t, 300);
      for (const side of ['right', 'left']) {
        await t.game('act', 'setting', 'traySide', side);
        for (const [w, h] of SIZES) {
          await sizeTo(t, w, h);
          await bg(t, { android: true }); // relayout at this size
          const L = await checkPlay(t, `play ${w}x${h} tray ${side}`, { android: true });
          t.log(`${w}x${h} tray ${side}: board ${L.board.x}+${L.board.size} grid ${L.board.gx.toFixed(0)}, slots ${L.slots.map((s) => s.x.toFixed(0) + '..' + (s.x + s.w).toFixed(0)).join(' ')}`);
          await t.shot(`android-play-${w}x${h}-tray-${side}`);
        }
      }
      await t.game('act', 'setting', 'traySide', 'right');
      await bg(t, { android: false });
    },
  },
  {
    name: 'android-02 nothing is clipped at the three sizes without Android, and the layout there is unchanged',
    viewports: ['desktop'],
    async run(t) {
      for (const [w, h] of SIZES) {
        await sizeTo(t, w, h);
        checkControls(t, `title ${w}x${h}`, await controls(t), { android: false });
      }
      await sizeTo(t, 412, 915);
      await startClassic(t);
      await t.page.click('#tip-skip');
      await settle(t, 300);
      for (const side of ['right', 'left']) {
        await t.game('act', 'setting', 'traySide', side);
        for (const [w, h] of SIZES) {
          await sizeTo(t, w, h);
          const L = await checkPlay(t, `play ${w}x${h} tray ${side}`, { android: false });
          if (w === 412) t.expect(L.board.x <= 8 && L.board.size >= 398, `412x915: off Android the board keeps its full width (x ${L.board.x}, size ${L.board.size})`);
        }
      }
      const pad = await t.page.evaluate(() => getComputedStyle(document.getElementById('hud')).paddingLeft);
      t.equal(pad, '10px', 'off Android the HUD keeps its 10 px side padding');
      await t.game('act', 'setting', 'traySide', 'right');
    },
  },
  {
    name: 'android-03 one stray Back is caught while a game is live, a second one leaves',
    viewports: ['desktop'],
    async run(t) {
      // Put a page before the game so a Back that is not caught has somewhere to go.
      const url = t.page.url();
      await t.page.goto('about:blank');
      await t.page.goto(url, { waitUntil: 'load' });
      await t.page.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await startClassic(t);
      t.expect(!(await bg(t)).armed, 'off Android the guard never arms');
      await tapEmpty(t);
      let g = await bg(t);
      t.expect(!g.armed && !g.onEntry, 'off Android a press adds no history entry');

      await bg(t, { android: true });
      t.expect(!(await bg(t)).armed, 'not armed before a press');
      await tapEmpty(t);
      g = await bg(t);
      t.expect(g.armed && g.onEntry && g.arms === 1 && g.live, `a press in a live game arms the guard ${JSON.stringify(g)}`);
      await t.game('act', 'place', 0, 0, 0);
      await t.waitForStable();
      const pick = (s) => [s.scene, s.score, s.placed, s.board.join(''), JSON.stringify(s.tray)];
      const before = pick(await t.state());

      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      g = await bg(t);
      t.expect(g.caught === 1 && !g.armed, `the first Back is caught ${JSON.stringify(g)}`);
      t.equal(pick(await t.state()), before, 'still in the game, which is untouched');
      const toast = await t.page.evaluate(() => { const e = document.getElementById('toast'); return { on: e.classList.contains('on'), text: e.textContent }; });
      t.expect(toast.on && /again to leave the game/.test(toast.text), `a toast says how to leave (${toast.text})`);
      await t.shot('back-caught');

      // Back closes the pause card first, without the toast.
      await t.game('act', 'hideToast');
      await t.page.click('#b-pause');
      await settle(t, 300);
      t.equal((await t.state()).scene, 'pause', 'paused');
      t.expect((await bg(t)).armed, 'the press that paused re-armed the guard');
      await t.page.evaluate(() => history.back());
      await settle(t, 300);
      g = await bg(t);
      t.equal((await t.state()).scene, 'game', 'Back closed the pause card and stayed in the game');
      t.expect(g.caught === 2 && !(await t.page.evaluate(() => document.getElementById('toast').classList.contains('on'))), 'no toast when Back closed a card');

      // Unarmed, Back leaves as usual.
      t.expect(!(await bg(t)).armed, 'not armed again until the next press');
      await t.page.evaluate(() => { setTimeout(() => history.back(), 0); }); // the page goes away under the call, so let it return first
      await t.page.waitForURL('about:blank', { timeout: 5000 });
      t.equal(t.page.url(), 'about:blank', 'the next Back leaves the page');
    },
  },
  {
    name: 'android-04 the guard steps aside on the title screen and when the game ends',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await bg(t, { android: true });
      const len0 = await t.page.evaluate(() => history.length);
      await tapEmpty(t);
      let g = await bg(t);
      t.expect(!g.armed && !g.live, `a press on the title screen does not arm ${JSON.stringify(g)}`);
      t.equal(await t.page.evaluate(() => history.length), len0, 'no history entry from the title screen');

      await startClassic(t);
      g = await bg(t);
      t.expect(g.armed && g.onEntry, `Play Classic arms the game it opens ${JSON.stringify(g)}`);
      const len = await t.page.evaluate(() => history.length);
      await t.page.click('#b-pause');
      await settle(t, 300);
      await t.page.click('#b-quit');
      await settle(t, 300);
      g = await bg(t);
      t.equal((await t.state()).scene, 'title', 'back on the title screen');
      t.expect(!g.armed && !g.onEntry && !g.live, `the title screen disarms and steps off the entry ${JSON.stringify(g)}`);
      t.equal(g.caught, 0, 'stepping off is not counted as a caught Back');
      await tapEmpty(t);
      t.expect(!(await bg(t)).armed, 'a press on the title screen still does not arm');
      t.equal(await t.page.evaluate(() => history.length), len, 'no extra history entries');

      // A game that ends.
      await t.seed(8);
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: checker(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, heat: 3, placed: 40 });
      await t.game('act', 'hideToast');
      await tapEmpty(t);
      t.expect((await bg(t)).armed, 'armed one move from the end');
      await t.game('act', 'place', 0, 0, 1);
      await settle(t, 300);
      g = await bg(t);
      t.expect((await t.state()).over && !g.armed && !g.onEntry && !g.live, `the end of the game disarms ${JSON.stringify(g)}`);
      await tapEmpty(t);
      t.expect(!(await bg(t)).armed, 'a press after the end does not arm');
      await t.page.waitForFunction(() => window.__game.getState().scene === 'over', null, { timeout: 5000 });
      await t.shot('over-unguarded');
      await t.page.keyboard.press('Shift'); await settle(t); // a press on the results card (a tap on its backdrop would close it)
      g = await bg(t);
      t.expect(!g.armed && g.caught === 0, `the results card is not guarded ${JSON.stringify(g)}`);
      await bg(t, { android: false });
    },
  },
];
