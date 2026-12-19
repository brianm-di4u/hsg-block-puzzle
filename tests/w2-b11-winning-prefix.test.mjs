// WF-7 W2-B11 (W1-S4-03 / W1-S1-07 / W1-S2-03 / W1-S3-03 / W1-S5-05 / W4-S4-01 / W4-S5-08 / W6-S3-04 / W6-S1-09 / W6-S5-16):
// Goal-aware current-tray winning-prefix evaluation shared across trayFitState, drawTray, trayDesc, updateHud,
// audioPressure, useHint, findHint, and onset-rechecked cancellable delayed doPlace warnings.
import { loadRules } from '../tools/rules-node.mjs';

const R = loadRules();
const parseBoard = s => (s.includes('/') ? s.split('/').flatMap(r => [...r].map(Number)) : [...s].map(Number));
const slotCenter = (L, k) => { const s = L.slots[k]; return [s.x + s.w / 2, s.y + s.h / 2]; };

const S4_PREFIX_BOARD = '008111111/000101010/101010101/010101010/101010101/010101010/101010101/010101010/101010101';
const WF1_TWO_STEP_BOARD = '800011111/000101010/101010101/010101010/101010101/010101010/101010101/010101010/101010101';
const TBV_V5D_BOARD = '110180111111010101011000010011110101011111110111011101100111111011010110111010010';
const TBP_SPARE_BOARD = '801111111010101010101010101010001010101000101010101010101010101010101010101010101';
const THERMAL_LAST_VENT_BOARD = '801111111010101010101010101010101010101000101010100010101010101010101010101010101';
const TONE_I5V_BOARD = '811101111/010101010/101000101/010101010/101000101/010101010/101010101/010101010/101010101';

// Independent exhaustive prefix victory oracle (zero budget limit).
function oracleCanWin(board, ids, mode, goal, springs, groups) {
  const met = (b, sp, gr) => {
    if (mode === 'springs') return sp >= 47;
    if (mode !== 'trail' || !goal) return false;
    if (goal === 'stones') return b.every(v => v !== 7);
    if (goal === 'vents') return b.every(v => v !== 8);
    if (goal === 'stones+vents') return b.every(v => v !== 7 && v !== 8);
    if (goal.startsWith('lines:')) return gr >= +goal.slice(6);
    return false;
  };
  if (met(board, springs, groups)) return true;
  const go = (b, left, sp, gr) => {
    for (let i = 0; i < left.length; i++) {
      if (left.indexOf(left[i]) < i) continue;
      const p = R.PIECES[left[i]], rest = left.filter((_, j) => j !== i);
      for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
        if (!R.canPlace(b, p.id, r, c)) continue;
        const nb = b.slice();
        for (const [dr, dc] of p.cells) nb[(r + dr) * 9 + c + dc] = p.color;
        const clears = R.findClears(nb);
        let vents = 0;
        if (clears.length) {
          const gone = new Set();
          for (const g of clears) for (const x of g.cells) gone.add(x);
          gone.forEach(x => { if (nb[x] === 8) vents++; nb[x] = 0; });
        }
        if (met(nb, sp + vents, gr + clears.length)) return true;
        if (rest.length && go(nb, rest, sp + vents, gr + clears.length)) return true;
      }
    }
    return false;
  };
  return go(board, ids, springs, groups);
}

function trayLabelsFrom(ct, L) {
  const minX = Math.min(...L.slots.map(s => s.x)) - 2;
  const maxX = Math.max(...L.slots.map(s => s.x + s.w)) + 2;
  const minY = Math.min(...L.slots.map(s => s.y)) - 2;
  const maxY = Math.max(...L.slots.map(s => s.y + s.h)) + 2;
  return ct.texts.filter(x => x.x >= minX && x.x <= maxX && x.y >= minY && x.y <= maxY && !/^[123]$/.test(x.text));
}

async function dragPlace(t, slot, id, r, c) {
  const p = R.PIECES[id];
  const L = await t.game('layout');
  const b = L.board, cell = b.cell;
  const [sx, sy] = slotCenter(L, slot);
  const cx = b.gx + (c + p.wd / 2) * cell;
  if (t.viewport === 'desktop') {
    const cy = b.gy + (r + p.h / 2) * cell;
    await t.page.mouse.move(sx, sy);
    await t.page.mouse.down();
    for (let i = 1; i <= 10; i++) await t.page.mouse.move(sx + (cx - sx) * i / 10, sy + (cy - sy) * i / 10);
    const gh = (await t.state()).ghost;
    t.equal([gh?.slot, gh?.r, gh?.c, gh?.valid], [slot, r, c, true], `desktop drag snapped ${id} to (${r},${c})`);
    await t.page.mouse.up();
    return;
  }
  const cdp = await t.page.context().newCDPSession(t.page);
  const touch = (type, x, y) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: type === 'touchEnd' ? [] : [{ x, y, id: 0 }] });
  const sl = L.slots[slot];
  let cy = b.gy + (r + p.h) * cell + cell * 0.75;
  if (cy >= sl.y - 4) cy = sl.y - 6;
  await touch('touchStart', sx, sy);
  for (let i = 1; i <= 10; i++) await touch('touchMove', sx + (cx - sx) * i / 10, sy + (cy - sy) * i / 10);
  for (let tries = 0; tries < 16; tries++) {
    const gh = (await t.state()).ghost;
    if (gh && gh.valid && gh.r === r && gh.c === c) break;
    if (!gh || gh.r < r) cy += cell * 0.2;
    else cy -= cell * 0.2;
    await touch('touchMove', cx, cy);
  }
  const gh = (await t.state()).ghost;
  t.equal([gh?.slot, gh?.r, gh?.c, gh?.valid], [slot, r, c, true], `mobile drag snapped ${id} to (${r},${c})`);
  await touch('touchEnd', cx, cy);
}

async function unlockAudio(t) {
  await t.game('act', 'setting', 'sound', true);
  await t.game('act', 'setting', 'sfx', true);
  await t.game('act', 'setting', 'music', true);
  await t.game('act', 'audio', 'click');
  await t.page.waitForFunction(() => {
    const st = window.__game.act('audioState');
    return st && st.kit && st.state === 'running';
  }, null, { timeout: 4000 });
}

export const tests = [
  {
    name: 'W1-S4-03 s4_winning_prefix, s4_trail_early_goal, thermal-prefix-two, tbv-last-vent, tb_rules_winning_tray, thermal-last-vent-proof & thermal-trail-goal-before-empty: winning prefixes suppress collective danger across Springs & Trail with exact cache invalidation',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);

      // 1. s4_winning_prefix & s4_trail_early_goal: o4/o4/empty on S4_PREFIX_BOARD
      {
        const b46 = parseBoard(S4_PREFIX_BOARD);
        const b45 = b46.slice(); b45[80] = 8; // second vent at (8,8) -> at 45, 1 clear reaches 46 only
        await t.game('newGame', { mode: 'springs', seed: 1 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: b45.slice(), tray: [{ id: 'o4' }, { id: 'o4' }, null], springs: 45, undoLeft: 1, score: 5000 });
        await p.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), true, 's4_winning_prefix: 45 with second vent at (8,8) is genuinely doomed');
        t.equal(await p.evaluate(() => document.getElementById('b-undo').classList.contains('coach')), true, '45 coaches Undo');

        // Switch in-place (no reload) back to 46 on original board
        await p.evaluate(b => { S.board = b.slice(); S.springs = 46; updateHud(); dirty = true; }, b46);
        await t.waitFrames(2);
        t.equal(await t.game('act', 'doomed'), false, 's4_winning_prefix: 46 suppresses collective danger immediately');
        t.equal(await p.evaluate(() => document.getElementById('b-undo').classList.contains('coach')), false, '46 clears Undo coach');
        t.equal(trayLabelsFrom(await t.game('act', 'canvasText'), await t.game('layout')).length, 0, '46 has zero collective warning labels');
        t.expect(!/Not all of these/.test(await p.evaluate(() => trayDesc())), '46 trayDesc omits collective doom');
        const rw = await t.game('act', 'place', 0, 0, 0);
        const stW = await t.state();
        t.equal([rw.ok, stW.won, stW.over, stW.springs, stW.tray.filter(Boolean).length], [true, true, true, 47, 1], 's4_winning_prefix: first o4@(0,0) wins at 47 with 1 spare, zero refill');

        // s4_trail_early_goal: same board in Trail, lines:1 then lines:2 without changing occupancy
        await t.game('newGame', { mode: 'trail', level: 'display-spring' });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: b46.slice(), tray: [{ id: 'o4' }, { id: 'o4' }, null], queue: [], goal: 'lines:1', groups: 0 });
        t.equal(await t.game('act', 'doomed'), false, 's4_trail_early_goal: Trail lines:1 suppresses collective danger');
        t.expect(!(await p.isVisible('#b-hint')) && (await t.game('act', 'hint')).ok === false, 'Trail lines:1 keeps move-solver disabled');
        await p.evaluate(() => { S.goal = 'lines:2'; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), true, 's4_trail_early_goal: switching only S.goal to lines:2 restores real dead-end warning');
        t.expect(!(await p.isVisible('#b-hint')) && (await t.game('act', 'hint')).ok === false, 'Trail lines:2 keeps move-solver disabled');
        await p.evaluate(() => { S.goal = 'lines:1'; updateHud(); dirty = true; });
        const rt = await t.game('act', 'place', 0, 0, 0);
        const stT = await t.state();
        t.equal([rt.ok, stT.won, stT.over, stT.tray.filter(Boolean).length], [true, true, true, 1], 'Trail lines:1 wins early on o4@(0,0) with 1 spare');
      }

      // 2. thermal-prefix-two: Springs 46 <-> 45 without reload, then Trail vents <-> lines:2 on WF1_TWO_STEP_BOARD
      {
        const b = parseBoard(WF1_TWO_STEP_BOARD);
        await t.game('newGame', { mode: 'springs', seed: 2 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: b.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, undoLeft: 1, score: 4000 });
        await p.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), false, 'thermal-prefix-two: Springs 46 non-doomed');
        await p.evaluate(() => { S.springs = 45; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), true, 'thermal-prefix-two: Springs 45 doomed');
        await p.evaluate(() => { S.mode = 'trail'; S.goal = 'vents'; S.groups = 0; S.queue = []; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), false, 'thermal-prefix-two: Trail vents non-doomed');
        t.expect(!(await p.isVisible('#b-hint')) && (await t.game('act', 'hint')).ok === false, 'Trail vents keeps solver unavailable');
        await p.evaluate(() => { S.goal = 'lines:2'; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), true, 'thermal-prefix-two: Trail lines:2 doomed');
        await p.evaluate(() => { S.goal = 'vents'; updateHud(); dirty = true; });
        t.expect((await t.game('act', 'place', 1, 0, 1)).ok, 'Trail vents step 1 o4@(0,1)');
        t.expect((await t.game('act', 'place', 0, 0, 3)).ok, 'Trail vents step 2 o1@(0,3)');
        const stTv = await t.state();
        t.equal([stTv.won, stTv.over, stTv.tray.filter(Boolean).length], [true, true, 1], 'Trail vents wins with 1 unused o4 spare');
      }

      // 3. tbv-last-vent: [v5d, v5d, null] in BOTH transition orders + Trail vents early goal
      {
        const b = parseBoard(TBV_V5D_BOARD);
        const bClassic = b.map(v => (v === 8 ? 1 : v));
        await t.game('newGame', { mode: 'springs', seed: 3 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: b.slice(), tray: [{ id: 'v5d' }, { id: 'v5d' }, null], springs: 46, undoLeft: 1 });
        await p.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), false, 'tbv-last-vent (order A): Springs 46 non-doomed');
        await p.evaluate(bc => { S.mode = 'classic'; S.board = bc.slice(); updateHud(); dirty = true; }, bClassic);
        t.equal(await t.game('act', 'doomed'), true, 'tbv-last-vent (order A): identical occupancy Classic doomed');
        await p.evaluate(bs => { S.mode = 'springs'; S.board = bs.slice(); S.springs = 46; updateHud(); dirty = true; }, b);
        t.equal(await t.game('act', 'doomed'), false, 'tbv-last-vent (order B): switching back to Springs 46 clears doom');
        await p.evaluate(() => { S.mode = 'trail'; S.goal = 'vents'; S.queue = []; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), false, 'tbv-last-vent: Trail vents non-doomed');
        await p.evaluate(() => { S.mode = 'springs'; S.goal = null; S.springs = 46; updateHud(); dirty = true; });
        const rv = await t.game('act', 'place', 0, 0, 3);
        const stV = await t.state();
        t.equal([rv.ok, stV.won, stV.over, stV.springs, stV.tray.filter(Boolean).length], [true, true, true, 47, 1], 'tbv-last-vent: v5d@(0,3) wins at 47 with 1 spare, no refill');
      }

      // 4. tb_rules_winning_tray: even indices + row 0 = 801111111 + cleared 60,61,69,70; tray o1/o4/o4
      {
        const b = new Array(81).fill(0).map((_, i) => (i % 2 === 0 ? 1 : 0));
        [8, 0, 1, 1, 1, 1, 1, 1, 1].forEach((v, c) => { b[c] = v; });
        [60, 61, 69, 70].forEach(i => { b[i] = 0; });
        await t.game('newGame', { mode: 'springs', seed: 4 });
        await t.game('setState', { board: b.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, undoLeft: 1 });
        await p.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), false, 'tb_rules_winning_tray: Springs 46 non-doomed');
        await p.evaluate(() => { S.mode = 'classic'; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), true, 'tb_rules_winning_tray: Classic control keeps warning');
        await p.evaluate(() => { S.mode = 'trail'; S.goal = 'vents'; S.queue = []; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), false, 'tb_rules_winning_tray: Trail vents non-doomed');
        const rt = await t.game('act', 'place', 0, 0, 1);
        const stRt = await t.state();
        t.equal([rt.ok, stRt.won, stRt.over, stRt.tray.filter(Boolean).length], [true, true, true, 2], 'tb_rules_winning_tray: o1@(0,1) wins with 2 spares, no refill');
      }

      // 5. thermal-last-vent-proof & thermal-trail-goal-before-empty
      {
        const b = parseBoard(THERMAL_LAST_VENT_BOARD);
        await t.game('newGame', { mode: 'springs', seed: 5 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: b.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, undoLeft: 1, hintRound: -1, round: 3 });
        await p.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), false, 'thermal-last-vent-proof: Springs 46 non-doomed');
        const h46 = await t.game('act', 'hint');
        t.equal([h46.ok, h46.slot, h46.r, h46.c, h46.wins], [true, 0, 0, 1, true], 'thermal-last-vent-proof: Hint at 46 picks winning o1@(0,1)');
        await p.evaluate(() => { S.springs = 45; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), true, 'thermal-last-vent-proof: 45 detects impossible pair');
        await p.evaluate(() => { S.mode = 'trail'; S.goal = 'vents'; S.groups = 0; S.queue = []; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), false, 'thermal-trail-goal-before-empty: Trail vents non-doomed');
        await p.evaluate(() => { S.goal = 'lines:3'; updateHud(); dirty = true; });
        t.equal(await t.game('act', 'doomed'), true, 'thermal-trail-goal-before-empty: Trail lines:3 doomed');
        await p.evaluate(() => { S.goal = 'vents'; updateHud(); dirty = true; });
        const rWin = await t.game('act', 'place', 0, 0, 1);
        const stWin = await t.state();
        t.equal([rWin.ok, stWin.won, stWin.over, stWin.tray.filter(Boolean).length], [true, true, true, 2], 'thermal-trail-goal-before-empty: o1@(0,1) wins with 2 pieces left and solver disabled');
      }
    },
  },
  {
    name: 'W1-S4-03 tone-winning-spare & tone-same-shape-different-goal: real drag & keyboard placement on two-i5v winning board vs same-shape non-winning goal controls',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      const bWin = parseBoard(TONE_I5V_BOARD);
      const bClassic = bWin.map(v => (v === 8 ? 1 : v));

      // 1. Springs 46 with two i5v: no danger warning, real drag places i5v@(0,4) -> wins at 47 with spare i5v
      await t.game('newGame', { mode: 'springs', seed: 6 });
      await t.game('act', 'hideToast');
      await t.game('act', 'clearCues');
      await t.game('setState', { board: bWin.slice(), tray: [{ id: 'i5v' }, { id: 'i5v' }, null], springs: 46, undoLeft: 1, score: 5200 });
      await p.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
      await t.waitFrames(2);
      t.equal((await t.state()).fits, [true, true, null], 'both i5v pieces fit separately');
      t.equal(await t.game('act', 'doomed'), false, 'Springs 46 suppresses collective danger for two i5v');
      t.equal(trayLabelsFrom(await t.game('act', 'canvasText'), await t.game('layout')).length, 0, 'zero tray warning pills on winning Springs 46 board');
      await t.shot('w2-b11-tone-46-clean');

      // Switch goal context WITHOUT changing hole shape (Springs 45 and Classic with ceramic 1 instead of vent 8)
      await p.evaluate(() => { S.springs = 45; updateHud(); dirty = true; });
      await t.waitFrames(2);
      t.equal(await t.game('act', 'doomed'), true, 'same holes at Springs 45 restore collective danger');
      const lbl45 = trayLabelsFrom(await t.game('act', 'canvasText'), await t.game('layout'));
      t.expect(lbl45.length === 1 && /\ball\b/i.test(lbl45[0].text), 'Springs 45 shows collective "all" warning: ' + JSON.stringify(lbl45.map(x => x.text)));
      await t.shot('w2-b11-tone-45-warn');

      await p.evaluate(bc => { S.mode = 'classic'; S.board = bc.slice(); updateHud(); dirty = true; }, bClassic);
      await t.waitFrames(2);
      t.equal(await t.game('act', 'doomed'), true, 'same holes in Classic (ceramic 1 in place of vent 8) restore collective danger');

      // Restore Springs 46 and complete with real pointer/touch drag
      await p.evaluate(bs => { S.mode = 'springs'; S.board = bs.slice(); S.springs = 46; updateHud(); dirty = true; }, bWin);
      await t.waitFrames(2);
      t.equal(await t.game('act', 'doomed'), false, 'switching back to Springs 46 clears doom');
      await dragPlace(t, 0, 'i5v', 0, 4);
      const stDrag = await t.state();
      t.equal([stDrag.won, stDrag.over, stDrag.springs, stDrag.tray.filter(Boolean).length], [true, true, 47, 1], 'real drag places i5v@(0,4) and wins at 47 with spare i5v');
      t.expect(!(await t.game('act', 'cues')).includes('warn'), 'zero warn cues emitted on winning i5v drag');

      // 2. Trail vents early goal completed with real keyboard input on desktop (or direct select/move/confirm on mobile)
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: bWin.slice(), tray: [{ id: 'i5v' }, { id: 'i5v' }, null], queue: [], goal: 'vents', groups: 0 });
      t.equal(await t.game('act', 'doomed'), false, 'Trail vents with two i5v suppresses collective danger');
      await p.evaluate(() => document.getElementById('cv').focus());
      await p.keyboard.press('1');
      const g0 = (await t.state()).ghost;
      t.expect(!!g0 && g0.slot === 0, 'keyboard 1 selects first i5v');
      for (let i = 0; i < Math.abs(g0.r - 0); i++) await p.keyboard.press(g0.r > 0 ? 'ArrowUp' : 'ArrowDown');
      for (let i = 0; i < Math.abs(g0.c - 4); i++) await p.keyboard.press(g0.c > 4 ? 'ArrowLeft' : 'ArrowRight');
      await p.keyboard.press('Enter');
      const stKbd = await t.state();
      t.equal([stKbd.won, stKbd.over, stKbd.tray.filter(Boolean).length], [true, true, 1], 'keyboard placement wins Trail vents on first i5v with spare piece');
    },
  },
  {
    name: 'W1-S4-03 tbp-spare-alarm, sonic-winning-spare, sonic-real-spare-risk, thermal_audio_reachable_goal, thermal-vent-prefix, cohesion-vent-prefix, cohesion-goal-key & s5-pressure-truth: onset-rechecked warn cancellation, spare-alarm suppression, music intensity, open-board prefix & material cache invalidation',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await unlockAudio(t);

      // 1. tbp-spare-alarm: Springs 46 vs 45 (vent at (8,8)) with [o1, o1, o4], place o1@(3,3) -> o4 loses room
      for (const muted of [false, true]) {
        await t.game('act', 'setting', 'sound', !muted);
        const b46 = parseBoard(TBP_SPARE_BOARD);
        const b45 = b46.slice(); b45[80] = 8;

        // At 46: placing o1@(3,3) blocks o4, but o1@(0,1) wins -> NO warn even after waiting past +160 ms!
        await t.game('newGame', { mode: 'springs', seed: 7 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: b46.slice(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }], springs: 46, undoLeft: 1, score: 4500 });
        await t.game('act', 'clearCues');
        const r1 = await t.game('act', 'place', 0, 3, 3);
        t.expect(r1.ok, `tbp-spare-alarm 46 (muted=${muted}): o1@(3,3) placed`);
        t.equal((await t.state()).fits, [null, true, false], `tbp-spare-alarm 46 (muted=${muted}): o4 truthfully marked no-room`);
        await p.waitForTimeout(260); // strictly past the +160 ms dry warning window
        t.expect(!(await t.game('act', 'cues')).includes('warn'), `tbp-spare-alarm 46 (muted=${muted}): ZERO warn alarm after +260 ms`);
        t.equal(await p.evaluate(() => document.getElementById('b-undo').classList.contains('coach')), false, `tbp-spare-alarm 46 (muted=${muted}): zero Undo coach`);
        const r2 = await t.game('act', 'place', 1, 0, 1);
        const st46 = await t.state();
        t.equal([r2.ok, st46.won, st46.over, st46.springs], [true, true, true, 47], `tbp-spare-alarm 46 (muted=${muted}): second single wins at 47`);

        // Control at 45: placing o1@(3,3) blocks o4 and o1@(0,1) reaches only 46 -> warn DOES fire (and heard when sound on), then loses at 46
        await t.game('newGame', { mode: 'springs', seed: 7 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: b45.slice(), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o4' }], springs: 45, undoLeft: 1, score: 4500 });
        await t.game('act', 'clearCues');
        await t.game('act', 'place', 0, 3, 3);
        await p.waitForFunction(() => window.__game.act('cues').includes('warn'), null, { timeout: 2000 });
        if (!muted) {
          t.expect((await t.game('act', 'heardCues')).includes('warn'), 'tbp-spare-alarm 45 (sound on): blocked-piece warn is heard');
        } else {
          t.expect(!(await t.game('act', 'heardCues')).includes('warn'), 'tbp-spare-alarm 45 (muted): zero heard audio');
        }
        await t.game('act', 'place', 1, 0, 1);
        const st45 = await t.state();
        t.equal([st45.springs, st45.over, st45.won], [46, true, false], `tbp-spare-alarm 45 (muted=${muted}): reaches 46 and loses`);
      }

      // 2. sonic-winning-spare, thermal-vent-prefix, cohesion-vent-prefix & thermal_audio_reachable_goal (audio enabled + muted)
      await t.game('act', 'setting', 'sound', true);
      const bTwo = parseBoard(WF1_TWO_STEP_BOARD);

      // Compare music intensity at 46 vs 45 with IDENTICAL occupancy and heat=0 (zero false doom boost at 46!)
      await t.game('newGame', { mode: 'springs', seed: 8 });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: bTwo.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, heat: 0, undoLeft: 1, score: 5000 });
      const inten46 = (await t.game('act', 'audioState')).inten;
      await p.evaluate(() => { S.springs = 45; updateHud(); });
      const inten45 = (await t.game('act', 'audioState')).inten;
      t.expect(inten46 < inten45 - 0.05, `46 omits false doom intensity boost (${inten46.toFixed(3)}) vs real 45 doom (${inten45.toFixed(3)})`);

      // Both orders at 46: wait past +160 ms after move 1 -> zero warn, spare o4 stays labeled ! no room when blocked, move 2 wins at 47
      for (const [label, step1, step2] of [['square-first', [1, 0, 1], [0, 0, 3]], ['single-first', [0, 0, 3], [1, 0, 1]]]) {
        await t.game('newGame', { mode: 'springs', seed: 8 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: bTwo.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, heat: 0, undoLeft: 1, score: 5000 });
        await p.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
        await t.game('act', 'clearCues');
        await t.game('act', 'place', step1[0], step1[1], step1[2]);
        await p.waitForTimeout(260); // wait beyond +160 ms alert window
        const cuesMid = await t.game('act', 'cues');
        const heardMid = await t.game('act', 'heardCues');
        t.expect(!cuesMid.includes('warn') && !heardMid.includes('warn'), `sonic-winning-spare ${label}: zero warn after +260 ms`);
        if (label === 'square-first') {
          const lblMid = trayLabelsFrom(await t.game('act', 'canvasText'), await t.game('layout'));
          t.equal(lblMid.map(x => x.text), ['! no room'], 'square-first keeps visually blocked spare o4 labeled "! no room"');
          t.expect(/\(no room\)/.test(await p.evaluate(() => trayDesc())) && !/Not all of these/.test(await p.evaluate(() => trayDesc())), 'square-first trayDesc marks blocked spare without collective alarm');
          if (t.viewport === 'desktop') await t.shot('w2-b11-winning-spare-blocked');
        }
        await t.game('act', 'place', step2[0], step2[1], step2[2]);
        const stWin = await t.state();
        t.equal([stWin.won, stWin.over, stWin.springs, stWin.tray.filter(Boolean).length], [true, true, 47, 1], `sonic-winning-spare ${label}: wins at 47 with spare piece`);
      }

      // 3. sonic-real-spare-risk & thermal_audio_reachable_goal & s5-pressure-truth: at 45 (held vs immediate Undo vs quick reply finish)
      // 3a. Held run at 45: place o4@(0,1), hold past +160 ms -> exactly 1 warn, then o1@(0,3) loses at 46
      await t.game('newGame', { mode: 'springs', seed: 9 });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: bTwo.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 45, heat: 0, undoLeft: 1, score: 5000 });
      await t.game('act', 'clearCues');
      await t.game('act', 'place', 1, 0, 1);
      await p.waitForFunction(() => window.__game.act('heardCues').includes('warn'), null, { timeout: 2000 });
      t.equal((await t.game('act', 'cues')).filter(c => c === 'warn').length, 1, 'sonic-real-spare-risk held run: exactly 1 warn fired');
      await t.game('act', 'place', 0, 0, 3);
      const stHeld = await t.state();
      t.equal([stHeld.springs, stHeld.over, stHeld.won], [46, true, false], 'sonic-real-spare-risk held run: single reaches 46 and loses');

      // 3b. Immediate Undo before +160 ms: restores prior hand with ZERO late warn!
      await t.game('newGame', { mode: 'springs', seed: 9 });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: bTwo.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 45, heat: 0, undoLeft: 1, score: 5000 });
      await t.game('act', 'clearCues');
      await p.evaluate(() => {
        doPlace(1, 0, 1);
        doUndo();
      });
      await p.waitForTimeout(300);
      const undoCues = await t.game('act', 'cues');
      const undoHeard = await t.game('act', 'heardCues');
      t.expect(!undoCues.includes('warn') && !undoHeard.includes('warn'), `sonic-real-spare-risk reversal before +160 ms cancels late warn (cues=${JSON.stringify(undoCues)})`);
      const stUndone = await t.state();
      t.equal([stUndone.tray.map(x => x && x.id), stUndone.undoLeft, stUndone.over], [['o1', 'o4', 'o4'], 0, false], 'reversal restores original 3-piece hand and debits Undo');

      // 3c. Quick reply before +160 ms: square@(0,1) then immediately single@(0,3) -> reaches 46 loss with ZERO stale warn over finish!
      await t.game('newGame', { mode: 'springs', seed: 9 });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: bTwo.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 45, heat: 0, undoLeft: 1, score: 5000 });
      await t.game('act', 'clearCues');
      await p.evaluate(() => {
        doPlace(1, 0, 1);
        doPlace(0, 0, 3);
      });
      await p.waitForTimeout(300);
      const quickCues = await t.game('act', 'cues');
      const quickHeard = await t.game('act', 'heardCues');
      t.expect(!quickCues.includes('warn') && !quickHeard.includes('warn'), `thermal_audio_reachable_goal quick reply cancels stale +160 ms warn before finish (cues=${JSON.stringify(quickCues)})`);
      t.expect(quickCues.includes('over'), 'quick reply reaches terminal over cue');

      // 3d. Clear-delay +620 ms cancellation on Undo (s5-pressure-truth): clearing placement creates newly doomed tray (delay 620 ms), reversed before onset -> zero late warn!
      {
        // Board where row 0 has 8 tiles (cols 0..7) so o1@(0,8) clears row 0 (G=1 -> 620 ms warn delay) while leaving an L-cavity for [i2h, i2v] (doomed!)
        const bClearDoom = new Array(81).fill(0);
        for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) bClearDoom[i] = 1;
        for (let c = 0; c < 8; c++) bClearDoom[c] = 1;
        bClearDoom[8] = 0;
        // Make row 1 cols 0..8 all 1 EXCEPT (2,0) and (1,1)? Simpler: clear row 8 (cols 0..7 filled, (8,8)=0) and keep L-hole at (4,4),(4,5),(5,4) so i2h & i2v are blocked BEFORE clear...
        // Better: before clearing row 0, make a 2x2 hole at (0,0)-(1,1)? No, row 0 full except (0,8), so placing o1@(0,8) clears row 0 (making row 0 empty -> fits both i2h & i2v).
        // Instead, place o1 to clear row 8 (cols 0..7 filled, (8,8)=0) while putting a blocked piece? Wait: clearing only opens cells, so to become newly blocked or doomed after a clear:
        // Place i2v at (6,8) which fills (6,8) AND (7,8) where (6,8) plugs the ONLY 3x3 hole for o9 while (7,8) completes row 7!
        const bClrBlock = new Array(81).fill(1);
        // Open a 3x3 hole at rows 4..6, cols 6..8 (cells (4..6, 6..8) = 0) so o9 fits ONLY at (4,6)
        for (let r = 4; r <= 6; r++) for (let c = 6; c <= 8; c++) bClrBlock[r * 9 + c] = 0;
        // Open (7,8) so row 7 has 8 tiles (cols 0..7 filled, (7,8)=0) -> placing i2v at (6,8) fills (6,8) (kills o9!) and (7,8) (clears row 7, G=1 -> 620 ms delay!), leaving (0,0) open for remaining o1!
        bClrBlock[7 * 9 + 8] = 0;
        // Break any unintended full rows/cols/boxes
        for (let k = 0; k < 7; k++) bClrBlock[k * 9 + k] = 0;
        bClrBlock[8 * 9 + 0] = 0; bClrBlock[8 * 9 + 3] = 0; bClrBlock[8 * 9 + 6] = 0;
        bClrBlock[0 * 9 + 3] = 0; bClrBlock[0 * 9 + 6] = 0; bClrBlock[3 * 9 + 0] = 0;

        // Held run: verify +620 ms delay actually fires warn
        await t.game('newGame', { mode: 'classic', seed: 10 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: bClrBlock.slice(), tray: [{ id: 'i2v' }, { id: 'o1' }, { id: 'o9' }], undoLeft: 1, score: 100 });
        await t.game('act', 'clearCues');
        const rc1 = await t.game('act', 'place', 0, 6, 8);
        t.equal([rc1.ok, rc1.G], [true, 1], 'clearing-block fixture triggers 1-group clear (620 ms warn window)');
        t.equal((await t.state()).fits, [null, true, false], 'o9 became newly blocked on clearing move');
        await p.waitForFunction(() => window.__game.act('heardCues').includes('warn'), null, { timeout: 2500 });

        // Reversed run: Undo at +80 ms (before +620 ms) -> ZERO late warn after waiting 750 ms!
        await t.game('newGame', { mode: 'classic', seed: 10 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: bClrBlock.slice(), tray: [{ id: 'i2v' }, { id: 'o1' }, { id: 'o9' }], undoLeft: 1, score: 100 });
        await t.game('act', 'clearCues');
        await t.game('act', 'place', 0, 6, 8);
        await p.waitForTimeout(80);
        await t.game('act', 'undo');
        await p.waitForTimeout(750);
        const clrUndoCues = await t.game('act', 'cues');
        const clrUndoHeard = await t.game('act', 'heardCues');
        t.expect(!clrUndoCues.includes('warn') && !clrUndoHeard.includes('warn'), `s5-pressure-truth: Undo before +620 ms clear warn prevents late alert (cues=${JSON.stringify(clrUndoCues)})`);
      }

      // 4. cohesion-goal-key: material-code swap (vent 8 -> ceramic 1) invalidates warmed cache, open-board 2-move prefix matches exhaustive oracle, repeated calls leave RNG/aids intact
      {
        const bTwoWarm = parseBoard(WF1_TWO_STEP_BOARD);
        const res = await p.evaluate(b0 => {
          S.mode = 'springs'; S.board = b0.slice(); S.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }];
          S.springs = 46; S.groups = 0; S.over = false; S.won = false; S.rng = 12345; S.hintsUsed = 0; S.undoLeft = 1;
          const f46 = trayFitState();
          // Mutate ONLY material code at (0,0): vent 8 -> ceramic 1 (identical occupancy!)
          S.board[0] = 1;
          const fNoVent = trayFitState();
          // Restore vent 8, drop springs to 45
          S.board[0] = 8; S.springs = 45;
          const f45 = trayFitState();
          // Open-board 2-move prefix proof (row 8 = 811111000, tray [i2v, o1, i2h])
          const bOpen = new Array(81).fill(0);
          for (let c = 0; c < 6; c++) bOpen[8 * 9 + c] = c === 0 ? 8 : 1;
          const open46 = trayCanWin(bOpen, ['i2v', 'o1', 'i2h'], 'springs', null, 46, 0);
          const open45 = trayCanWin(bOpen, ['i2v', 'o1', 'i2h'], 'springs', null, 45, 0);
          // Immediate 1-move win outranks 2-move win in findHint
          const bBoth = b0.slice();
          // Add an immediate 1-move win on row 8 (cols 0..7 filled, vent at (8,0), open at (8,8) for o1)
          for (let c = 0; c < 8; c++) bBoth[8 * 9 + c] = c === 0 ? 8 : 1;
          bBoth[8 * 9 + 8] = 0;
          const gBoth = Object.assign(freshGame('springs'), { board: bBoth, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, rng: 777 });
          const hBoth = findHint(gBoth);
          // Repeat evaluations and check RNG/aids untouched
          for (let i = 0; i < 5; i++) { trayFitState(); findHint(S); }
          return {
            f46: { doomed: f46.doomed, canWin: f46.canWin },
            fNoVent: { doomed: fNoVent.doomed, canWin: fNoVent.canWin },
            f45: { doomed: f45.doomed, canWin: f45.canWin },
            open46, open45,
            hBoth: { slot: hBoth.slot, r: hBoth.r, c: hBoth.c, wins: hBoth.wins },
            rngAfter: S.rng, hintsAfter: S.hintsUsed, undoAfter: S.undoLeft, gBothRng: gBoth.rng,
          };
        }, bTwoWarm);
        t.equal(res.f46, { doomed: false, canWin: true }, 'warmed cache at Springs 46 sees winning prefix');
        t.equal(res.fNoVent, { doomed: true, canWin: false }, 'replacing vent 8 with ceramic 1 (same occupancy) immediately invalidates cache');
        t.equal(res.f45, { doomed: true, canWin: false }, 'dropping springs 46 -> 45 immediately invalidates cache');
        t.equal([res.open46, res.open45], [true, false], 'open-board 2-move prefix [i2v, o1, i2h] matches exhaustive oracle (46=true, 45=false)');
        t.equal(oracleCanWin(bTwoWarm, ['o1', 'o4', 'o4'], 'springs', null, 46, 0), true, 'independent exhaustive oracle agrees on 46');
        t.equal(oracleCanWin(bTwoWarm, ['o1', 'o4', 'o4'], 'springs', null, 45, 0), false, 'independent exhaustive oracle agrees on 45');
        t.equal(res.hBoth, { slot: 0, r: 8, c: 8, wins: true }, 'immediate 1-move win at (8,8) outranks 2-move win at (0,3)');
        t.equal([res.rngAfter, res.hintsAfter, res.undoAfter, res.gBothRng], [12345, 0, 1, 777], 'repeated evaluations leave RNG and aids completely unchanged');
      }
    },
  },
];
