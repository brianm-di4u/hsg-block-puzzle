// WF-7 W2-B03 (W2-S4-13 / W6-S2-02):
// First-run refill lesson on the last starter piece, spent-well cues, dry 9-point refill,
// real Daily tufa / Springs vent shape+color board markings, and concise per-mode cue after Classic tips.

const EMPTY = () => new Array(81).fill(0);
const words = s => s.trim().split(/\s+/).length;

async function placeReal(t, method, slot, r, c) {
  const p = t.page;
  const L = await t.game('layout');
  const sl = L.slots[slot], b = L.board;
  const st0 = await t.state();
  const id = st0.tray[slot]?.id;
  t.expect(!!id, `${method}: slot ${slot} occupied`);
  const piece = (await t.game('pieces'))[id];
  if (method === 'key') {
    await p.evaluate(() => $('cv').focus());
    await p.keyboard.press(String(slot + 1));
    const g0 = (await t.state()).ghost;
    t.expect(!!g0, 'keyboard picked slot ' + slot);
    for (let i = 0; i < Math.abs(g0.r - r); i++) await p.keyboard.press(g0.r > r ? 'ArrowUp' : 'ArrowDown');
    for (let i = 0; i < Math.abs(g0.c - c); i++) await p.keyboard.press(g0.c > c ? 'ArrowLeft' : 'ArrowRight');
    const g1 = (await t.state()).ghost;
    t.equal([g1.r, g1.c, g1.valid], [r, c, true], `keyboard aimed ${id} at (${r},${c})`);
    await p.keyboard.press('Enter');
  } else if (method === 'tap') {
    await t.game('act', 'setting', 'tapPlace', true);
    await t.waitFrames(1);
    const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
    const tx = b.gx + (c + piece.wd / 2) * b.cell, ty = b.gy + (r + piece.h / 2) * b.cell;
    await p.touchscreen.tap(sx, sy);
    await p.touchscreen.tap(tx, ty);
    const g1 = (await t.state()).ghost;
    t.equal([g1?.r, g1?.c, g1?.valid], [r, c, true], `touch tap aimed ${id} at (${r},${c})`);
    await p.touchscreen.tap(tx, ty);
  } else if (method === 'touch') {
    await t.game('act', 'setting', 'tapPlace', false);
    await t.waitFrames(1);
    const cdp = await p.context().newCDPSession(p);
    try {
      const baseLift = Math.max(b.cell * 0.75, L.land ? 40 : 0);
      const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
      const ex = b.gx + (c + piece.wd / 2) * b.cell;
      const ey = b.gy + (r + piece.h) * b.cell + baseLift;
      const send = (type, x, y) => cdp.send('Input.dispatchTouchEvent', {
        type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 0 }],
      });
      await send('touchStart', sx, sy);
      for (let i = 1; i <= 10; i++) await send('touchMove', sx + (ex - sx) * i / 10, sy + (ey - sy) * i / 10);
      await t.waitFrames(2);
      const g1 = (await t.state()).ghost;
      t.equal([g1?.r, g1?.c, g1?.valid], [r, c, true], `touch drag aimed ${id} at (${r},${c})`);
      await send('touchEnd', ex, ey);
    } finally {
      await cdp.detach();
    }
  } else {
    const sx = sl.x + sl.w / 2, sy = sl.y + sl.h / 2;
    const ex = b.gx + (c + piece.wd / 2) * b.cell;
    const ey = b.gy + (r + piece.h / 2) * b.cell;
    await p.mouse.move(sx, sy);
    await p.mouse.down();
    await p.mouse.move(ex, ey, { steps: 10 });
    await t.waitFrames(2);
    const g1 = (await t.state()).ghost;
    t.equal([g1?.r, g1?.c, g1?.valid], [r, c, true], `mouse drag aimed ${id} at (${r},${c})`);
    await p.mouse.up();
  }
  await t.waitFrames(2);
}

async function freshReset(t) {
  await t.page.evaluate(() => { localStorage.clear(); });
  await t.reload();
}

export const tests = [
  {
    name: 'W2-S4-13 tb-w2s4-teach-first-refill: starter o4/i3h/i2h teaches refill on last bar across mouse/touch/tap/keyboard & Skip',
    async run(t) {
      const p = t.page;
      const methods = t.viewport === 'mobile' ? ['touch', 'tap', 'key'] : ['mouse', 'key'];
      for (const method of methods) {
        await freshReset(t);
        // Enter unseeded Classic with zero games via Title Play Classic button
        await p.click('#b-classic');
        await t.waitFrames(2);
        const s0 = await t.state();
        t.equal(s0.tray.map(x => x && x.id), ['o4', 'i3h', 'i2h'], `${method}: unseeded starter tray is [o4, i3h, i2h]`);
        t.equal([s0.score, s0.groups, s0.round], [0, 0, 1], `${method}: starts at 0 pts, 0 groups, round 1`);

        // Move 1: square o4 at (0,0)
        await placeReal(t, method, 0, 0, 0);
        const s1 = await t.state();
        t.equal([s1.score, s1.groups, s1.round], [4, 0, 1], `${method}: after o4@(0,0) -> 4 pts, 0 groups, round 1`);
        t.equal(s1.tray.filter(Boolean).length, 2, `${method}: 2 pieces left after move 1`);

        // Move 2: i3h at (2,0) -> leaves ONLY i2h (1 left)
        await placeReal(t, method, 1, 2, 0);
        const s2 = await t.state();
        t.equal([s2.score, s2.groups, s2.round], [7, 0, 1], `${method}: after i3h@(2,0) -> 7 pts, 0 groups, round 1`);
        t.equal(s2.tray.map(x => x && x.id), [null, null, 'i2h'], `${method}: only i2h remains before refill`);

        const tip2 = await t.game('act', 'tips');
        t.equal(tip2.cur, 'rule', `${method}: rule tip active with 1 piece left`);
        t.expect(tip2.visible, `${method}: tip card visible on last starter piece`);
        t.expect(/refill|all 3|fresh tray/i.test(tip2.text), `${method}: last-piece rule teaches refill: ${tip2.text}`);
        t.expect(/never turn/i.test(tip2.text), `${method}: keeps fixed-orientation guidance: ${tip2.text}`);
        t.expect(words(tip2.text) <= 12, `${method}: <=12 words (${words(tip2.text)}): ${tip2.text}`);
        await p.waitForFunction(() => $('live').textContent.includes('Score 7'), null, { timeout: 3000 });
        const live2 = await p.evaluate(() => $('live').textContent);
        t.expect(/refill|all 3|fresh tray/i.test(live2), `${method}: accessible speech announces refill before move 3: ${live2}`);
        // Spent wells visually mark used slots during first-run tips
        const ct2 = await t.game('act', 'canvasText');
        t.expect(ct2.texts.some(x => /✓/.test(x.text)), `${method}: spent wells show non-color check mark during first-run lesson`);
        if (method === 'mouse' || method === 'touch') await t.shot('w2-b03-refill-before');

        // Move 3: i2h at (3,0) -> 9 pts, 0 groups, round 2, 3 new pieces!
        await placeReal(t, method, 2, 3, 0);
        const s3 = await t.state();
        t.equal([s3.score, s3.groups, s3.round], [9, 0, 2], `${method}: dry starter finishes at 9 pts, 0 groups, round 2`);
        t.equal(s3.tray.filter(Boolean).length, 3, `${method}: fresh tray of 3 dealt after 3rd piece`);
        await p.waitForFunction(() => $('live').textContent.includes('Score 9'), null, { timeout: 3000 });
        const live3 = await p.evaluate(() => $('live').textContent);
        t.expect(/New tray|Fresh tray/i.test(live3), `${method}: live speech confirms fresh tray dealt: ${live3}`);
        // Rule tip must no longer show stale "1 left" copy once refilled; loss guidance stays available
        const tip3 = await t.game('act', 'tips');
        if (tip3.cur === 'rule') {
          t.expect(!/1 left/i.test(tip3.text) && /none fit/i.test(tip3.text), `${method}: post-refill rule shifts to loss guidance: ${tip3.text}`);
        }
        if (method === 'mouse' || method === 'touch') await t.shot('w2-b03-refill-after');
      }

      // Repeat with Skip tips: skipping never delays play or changes the 9-point round-2 rule
      await freshReset(t);
      await p.click('#b-classic');
      await t.waitFrames(2);
      await p.click('#tip-skip');
      const tipAfterSkip = await t.game('act', 'tips');
      t.equal([tipAfterSkip.on, tipAfterSkip.visible, tipAfterSkip.seen], [false, false, true], 'Skip tips ends lesson immediately and persists tipsSeen');
      const m = t.viewport === 'mobile' ? 'touch' : 'mouse';
      await placeReal(t, m, 0, 0, 0);
      await placeReal(t, m, 1, 2, 0);
      await placeReal(t, m, 2, 3, 0);
      const sSkip = await t.state();
      t.equal([sSkip.score, sSkip.groups, sSkip.round, sSkip.tray.filter(Boolean).length], [9, 0, 2, 3], 'Skip preserves exact 9 pts, 0 groups, round 2, 3-piece refill');
    },
  },
  {
    name: 'W2-S4-13 tb-w6s2-02-dry: Daily identifies real tufa cells (even with empty center pool) both on new profile & after Classic tips; Springs marks vents; never announces refill on win/exhausted Trail',
    async run(t) {
      const p = t.page;

      // 1. Fresh profile completes Classic starter & Classic tips, then enters Daily -> Daily still identifies real tufa cells & concise mode cue with Skip available
      await freshReset(t);
      await p.click('#b-classic');
      await t.waitFrames(2);
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'place', 1, 2, 0);
      await t.game('act', 'place', 2, 3, 0);
      const sDry = await t.state();
      t.equal([sDry.score, sDry.groups, sDry.round], [9, 0, 2], 'Classic dry opening reaches 9 pts, 0 groups, round 2');
      // Finish Classic tips naturally (not skipped)
      await p.evaluate(() => { tipEnd(false); });
      t.equal((await t.game('act', 'tips')).seen, true, 'Classic tips completed');

      // Enter Daily Soak after completing Classic tips
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      // Verify specifically with an empty center 3x3 pool (rows 3..5, cols 3..5 all 0) and 8 real tufa outside center
      const tufaCoords = [0, 2, 6, 8, 72, 74, 78, 80];
      const bNoCenter = EMPTY();
      for (const idx of tufaCoords) bNoCenter[idx] = 7;
      await p.evaluate((b) => { S.board = b.slice(); dirty = true; draw(performance.now()); }, bNoCenter);
      await t.waitFrames(2);
      const dailyAfterClassic = await t.game('act', 'tips');
      t.equal(dailyAfterClassic.cur, 'goal', 'Daily shows concise mode goal cue on first entry after Classic tips');
      t.equal(dailyAfterClassic.modeOnly, true, 'Daily mode cue does not restart general verb/heat/rule tips');
      t.expect(/8 tufa/i.test(dailyAfterClassic.text), 'Daily mode cue names 8 tufa: ' + dailyAfterClassic.text);
      t.expect(await p.isVisible('#tip-skip'), 'Skip tips remains available on Daily mode cue');
      t.equal(dailyAfterClassic.markedCells, tufaCoords, 'Daily marks exact 8 real tufa coordinates (never arbitrary center pool)');
      await t.shot('w2-b03-daily-after-classic');
      // Placing 1 piece ends the concise mode-only cue without restarting verb/rule/heat
      await t.game('act', 'place', 0, 4, 4);
      const afterDailyMove = await t.game('act', 'tips');
      t.equal([afterDailyMove.on, afterDailyMove.cur], [false, null], 'mode-only Daily cue closes cleanly after 1 move without restarting general tips');

      // Second Daily entry uses quiet modePulse on real tufa cells without reopening #tip
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      await p.evaluate((b) => { S.board = b.slice(); dirty = true; draw(performance.now()); }, bNoCenter);
      await t.waitFrames(1);
      const dailyRepeat = await t.game('act', 'tips');
      t.equal(dailyRepeat.on, false, 'second Daily entry does not reopen #tip');
      t.equal(dailyRepeat.markedCells, tufaCoords, 'quiet modePulse still marks real occupied tufa coordinates');

      // 2. Enter Daily FIRST on a brand new profile -> full tip flow marks exact real tufa coordinates (not center pool)
      await freshReset(t);
      await t.game('newGame', { mode: 'daily', date: '2026-12-14' });
      await p.evaluate((b) => { S.board = b.slice(); dirty = true; draw(performance.now()); }, bNoCenter);
      await t.waitFrames(2);
      const dailyFirst = await t.game('act', 'tips');
      t.equal([dailyFirst.cur, dailyFirst.modeOnly], ['goal', false], 'Daily first on new profile runs full opening tip');
      t.equal(dailyFirst.markedCells, tufaCoords, 'Daily first marks exact 8 real tufa coordinates (empty center pool untouched)');
      // Verify reducedMotion keeps static markings without throwing or clearing prematurely
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.waitFrames(2);
      t.equal((await t.game('act', 'tips')).markedCells, tufaCoords, 'reduced motion preserves static real tufa markings');
      await t.shot('w2-b03-daily-first-reduced');
      await t.game('act', 'setting', 'motion', 'system');

      // 3. Springs marks exact real vent coordinates
      await freshReset(t);
      await t.game('newGame', { mode: 'springs', seed: 19 });
      await t.waitFrames(2);
      const spState = await t.state();
      const ventCoords = spState.board.flatMap((v, i) => (v === 8 ? [i] : []));
      t.equal(ventCoords.length, 4, 'Springs starts with 4 vents');
      t.equal((await t.game('act', 'tips')).markedCells, ventCoords, 'Springs marks exact 4 real vent coordinates');

      // 4. Never announce refill on early victory (Springs 47) or exhausted Trail
      await t.game('newGame', { mode: 'springs', seed: 19 });
      const bWin = EMPTY();
      for (let c = 1; c < 9; c++) bWin[c] = 1;
      bWin[4] = 8;
      await t.game('setState', { board: bWin, tray: [null, null, { id: 'o1' }], springs: 46 });
      await t.game('act', 'place', 2, 0, 0);
      const winCheck = await p.evaluate(() => ({ over: S.over, won: S.won, ruleTxt: tipText('rule'), live: $('live').textContent }));
      t.equal([winCheck.over, winCheck.won], [true, true], 'Springs 47 wins immediately');
      t.expect(!/refill|New tray/i.test(winCheck.ruleTxt) && !/New tray/i.test(winCheck.live), 'early victory never announces refill');

      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      const bTrail = EMPTY(); bTrail[8 * 9 + 4] = 8;
      await t.game('setState', { board: bTrail, tray: [null, null, { id: 'o1' }], queue: [] });
      const trailRuleTxt = await p.evaluate(() => tipText('rule'));
      t.expect(!/refill/i.test(trailRuleTxt), 'exhausted Trail queue never promises refill: ' + trailRuleTxt);
      await t.game('act', 'place', 2, 0, 0);
      const trailLive = await p.evaluate(() => $('live').textContent);
      t.expect(!/New tray|refill/i.test(trailLive), 'exhausted Trail move never announces new tray: ' + trailLive);
    },
  },
];
