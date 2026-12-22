// WF-7 W2-B11 (W1-S4-02 / W1-S1-06 / W1-S2-02 / W1-S3-02 / W1-S5-06 / W6-S3-03 / W6-S2-09):
// Lexicographic Hint ranking (immediate win -> winning prefix -> surviving continuation -> tactical score),
// preserving deterministic tie ordering, once-per-tray cost, no Trail solver, and player freedom to take risky moves.
import { loadRules } from '../tools/rules-node.mjs';

const R = loadRules();
const parseBoard = s => (s.includes('/') ? s.split('/').flatMap(r => [...r].map(Number)) : [...s].map(Number));
const slotCenter = (L, k) => { const s = L.slots[k]; return [s.x + s.w / 2, s.y + s.h / 2]; };

// Exact WF-1 4-group lethal trap vs playable pool (o4@(2,2) +580 loss vs o4@(6,6) +27 then o9@(6,6) +41).
const FOUR_GROUP_BOARD = '101110101/011111010/110011111/110011111/111110101/011101010/101110001/011101001/101110111';
// Exact WF-1 two-step Springs winning prefix board (o4@(0,1) + o1@(0,3) in either order opens vent at (0,0)).
const SPRINGS_PREFIX_BOARD = '800011111/000101010/101010101/010101010/101010101/010101010/101010101/010101010/101010101';
// Seat-specific 3-group trap counterexamples.
const TBV_SURVIVAL_BOARD = '000000011010101110110011010100110011111101011111111001111110011111110111011111110';
const TB_RULES_SURVIVAL_BOARD = '000111111/101111111/111100000/111110111/101011110/111101001/111101011/101001110/111000110';
const THERMAL_CONT_BOARD = '011111111111000101111111100111001111111010001101101011100101111110011010101011100';

// Independent exhaustive continuation oracle (zero budget shortcuts): returns a legal sequence completing remaining
// pieces or reaching an early Springs goal, or null when no continuation exists.
function findContinuation(board, ids, { mode = 'classic', springs = 0 } = {}) {
  const step = (b, left, sp, path) => {
    if (mode === 'springs' && sp >= 47) return path;
    if (!left.length) return path;
    for (let i = 0; i < left.length; i++) {
      const id = left[i], p = R.PIECES[id], rest = left.filter((_, j) => j !== i);
      for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
        if (!R.canPlace(b, id, r, c)) continue;
        const nb = b.slice();
        for (const [dr, dc] of p.cells) nb[(r + dr) * 9 + c + dc] = p.color;
        const clears = R.findClears(nb);
        let vents = 0;
        if (clears.length) {
          const gone = new Set();
          for (const gr of clears) for (const x of gr.cells) gone.add(x);
          gone.forEach(x => { if (nb[x] === 8) vents++; nb[x] = 0; });
        }
        const witness = step(nb, rest, sp + vents, path.concat([[id, r, c]]));
        if (witness) return witness;
      }
    }
    return null;
  };
  return step(board, ids, springs, []);
}

function applyOracleMove(board, id, r, c) {
  const p = R.PIECES[id], nb = board.slice();
  for (const [dr, dc] of p.cells) nb[(r + dr) * 9 + c + dc] = p.color;
  const clears = R.findClears(nb), gone = new Set();
  for (const gr of clears) for (const x of gr.cells) gone.add(x);
  let vents = 0;
  gone.forEach(x => { if (nb[x] === 8) vents++; nb[x] = 0; });
  return { board: nb, G: clears.length, vents };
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
  // Account for portrait touch lift (0.75 cell below bottom edge) and stay above the source well if tapered.
  const sl = L.slots[slot];
  let cy = b.gy + (r + p.h) * cell + cell * 0.75;
  if (cy >= sl.y - 4) cy = sl.y - 6;
  await touch('touchStart', sx, sy);
  for (let i = 1; i <= 10; i++) await touch('touchMove', sx + (cx - sx) * i / 10, sy + (cy - sy) * i / 10);
  // Nudge vertically in small steps if portrait bottom taper shifts the snapped origin slightly.
  for (let tries = 0; tries < 16; tries++) {
    const gh = (await t.state()).ghost;
    if (gh && gh.valid && gh.r === r && gh.c === c) break;
    if (!gh || gh.r < r) cy += cell * 0.2;
    else cy -= cell * 0.2;
    await touch('touchMove', cx, cy);
  }
  const gh = (await t.state()).ghost;
  t.equal([gh?.slot, gh?.r, gh?.c, gh?.valid], [slot, r, c, true], `mobile touch drag snapped ${id} to (${r},${c})`);
  await touch('touchEnd', cx, cy);
}

export const tests = [
  {
    name: 'W1-S4-02 s4_hint_four_group_trap, s4_risky_clear_undo, thermal-four-group-escape & tb-w6s2-09-room: Hint picks surviving o4@(6,6) over lethal +580 4-group o4@(2,2), risky move stays legal and Undo escapes without refunding Hint',
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      const board0 = parseBoard(FOUR_GROUP_BOARD);

      // Part A: s4_hint_four_group_trap (Hint chooses o4@(6,6), 2nd Hint unavailable, no mutation until placement, +27 then +41 -> fresh tray)
      await t.game('newGame', { mode: 'classic', seed: 1 });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: board0.slice(), tray: [{ id: 'o4' }, { id: 'o9' }, null], score: 0, heat: 0, rng: 1, round: 1, hintRound: -1, hintsUsed: 0, undoLeft: 1 });
      const before = await t.state();

      // Trigger Hint through real user input (H on desktop, #b-hint tap on mobile)
      if (t.viewport === 'mobile') {
        const box = await t.page.locator('#b-hint').boundingBox();
        await t.tap([box.x + box.width / 2, box.y + box.height / 2]);
      } else {
        await t.page.keyboard.press('h');
      }
      await t.page.waitForFunction(() => !!window.__game.act('hintState').hint, null, { timeout: 3000 });
      const hs1 = await t.game('act', 'hintState');
      t.equal([hs1.hint.slot, hs1.hint.id, hs1.hint.r, hs1.hint.c], [0, 'o4', 6, 6], 'first Hint selects surviving o4@(6,6) instead of lethal 4-group o4@(2,2)');
      t.equal(hs1.avail, false, 'Hint is spent for this tray');
      t.expect(await t.page.isDisabled('#b-hint'), '#b-hint button disabled after first Hint');

      const afterHint = await t.state();
      t.equal([afterHint.board, afterHint.score, afterHint.rng, afterHint.hintsUsed], [before.board, 0, 1, 1], 'Hint leaves board, score and RNG unchanged while charging 1 hint');
      const h2 = await t.game('act', 'hint');
      t.equal(h2.ok, false, 'second Hint request in same tray is refused');

      await t.shot('w2-b11-hint-6-6');

      const r1 = await t.game('act', 'place', 0, 6, 6);
      t.equal([r1.ok, r1.G, r1.points], [true, 1, 27], 'playing o4@(6,6) clears 1 group for +27');
      const r2 = await t.game('act', 'place', 1, 6, 6);
      const afterSafe = await t.state();
      t.equal([r2.ok, r2.G, r2.points, afterSafe.score, afterSafe.over], [true, 1, 41, 68, false], 'fitting o9@(6,6) adds +41 (total 68) and continues');
      t.equal(afterSafe.tray.filter(Boolean).length, 3, 'completing o4 + o9 brings a fresh 3-piece tray');
      t.equal(afterSafe.round, before.round + 1, 'round advances after fresh tray');

      // Part B: s4_risky_clear_undo & thermal-four-group-escape (real pointer/touch drag onto (2,2) -> +580 loss -> Undo -> (6,6) + o9 -> 68 & fresh tray; Hint NOT refunded)
      await t.game('newGame', { mode: 'classic', seed: 1 });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: board0.slice(), tray: [{ id: 'o4' }, { id: 'o9' }, null], score: 0, heat: 0, rng: 1, round: 1, hintRound: -1, hintsUsed: 0, undoLeft: 1, undoSpent: false });

      // Spend Hint first (points at (6,6)), then deliberately ignore it and drag o4 onto (2,2)
      const hPre = await t.game('act', 'hint');
      t.equal([hPre.ok, hPre.slot, hPre.r, hPre.c], [true, 0, 6, 6], 'Hint offers (6,6) before voluntary risky move');
      await dragPlace(t, 0, 'o4', 2, 2);

      // Wait for loss card (#sc-over.on)
      await t.page.waitForFunction(() => document.getElementById('sc-over').classList.contains('on'), null, { timeout: 4000 });
      const lostState = await t.state();
      t.equal([lostState.over, lostState.won, lostState.score, lostState.undoLeft], [true, false, 580, 1], 'voluntary 4-group o4@(2,2) stays legal, earns 580, and loses with 1 Undo');

      // Reverse loss from the loss card using real input
      if (t.viewport === 'mobile') {
        const uBox = await t.page.locator('#b-ovundo').boundingBox();
        t.expect(!!uBox && uBox.width >= 44 && uBox.height >= 44, 'loss card Undo button visible and >= 44px');
        await t.tap([uBox.x + uBox.width / 2, uBox.y + uBox.height / 2]);
      } else {
        await t.page.keyboard.press('u');
      }
      await t.page.waitForFunction(() => !document.getElementById('sc-over').classList.contains('on') && window.__game.getState().scene === 'game', null, { timeout: 3000 });
      const restored = await t.state();
      t.equal([restored.board, restored.score, restored.heat, restored.rng, restored.undoLeft, restored.over], [board0, 0, 0, 1, 0, false], 'Undo restores exact board, 0 score, 0 heat, RNG 1, and debits Undo to 0');
      t.equal((await t.game('act', 'hintState')).avail, false, 'Undo does NOT refund a second Hint in the same tray');

      // Follow the safer line with real pointer/touch drags: o4@(6,6) then o9@(6,6)
      await dragPlace(t, 0, 'o4', 6, 6);
      t.equal((await t.state()).score, 27, 'o4@(6,6) reaches 27');
      await dragPlace(t, 1, 'o9', 6, 6);
      const afterEscape = await t.state();
      t.equal([afterEscape.score, afterEscape.over, afterEscape.tray.filter(Boolean).length], [68, false, 3], 'o9@(6,6) reaches 68 and deals fresh tray');
    },
  },
  {
    name: 'W1-S4-02 tbv-survival-hint, tb_rules_hint_survival, thermal-hint-continuation, tb_rules_hint_victory & tone-safe-hint: all 3-group traps excluded, immediate win beats all, Trail has no solver',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);

      // 1. tbv-survival-hint: Classic [s4h, o9, null], trap at (5,5) (3 groups, strands o9) vs (2,1) (clears pool, opens (3,0) for o9)
      {
        const b = parseBoard(TBV_SURVIVAL_BOARD);
        await t.game('newGame', { mode: 'classic', seed: 1 });
        await t.game('setState', { board: b.slice(), tray: [{ id: 's4h' }, { id: 'o9' }, null], score: 0, heat: 0, rng: 7, round: 1, hintRound: -1, hintsUsed: 0 });
        const before = await t.state();
        const h = await t.game('act', 'hint');
        const afterAsk = await t.state();
        t.equal([h.ok, h.slot, h.id], [true, 0, 's4h'], 'tbv-survival-hint returns s4h');
        t.expect(!(h.r === 5 && h.c === 5), `tbv-survival-hint excludes 3-group trap (5,5); got (${h.r},${h.c})`);
        t.equal([afterAsk.board, afterAsk.score, afterAsk.rng, afterAsk.hintsUsed], [before.board, before.score, before.rng, 1], 'Hint charges 1 use, 0 tiles, 0 RNG');
        const sim = applyOracleMove(b, h.id, h.r, h.c);
        t.expect(R.fitsAnywhere(sim.board, 'o9'), 'tbv-survival-hint leaves o9 placeable');
        // Verify control (5,5) clears 3 groups and strands o9 while (2,1) clears pool and opens (3,0)
        const trap = applyOracleMove(b, 's4h', 5, 5);
        const safe = applyOracleMove(b, 's4h', 2, 1);
        t.equal([trap.G, R.fitsAnywhere(trap.board, 'o9')], [3, false], 'control (5,5) clears 3 groups and strands o9');
        t.equal([safe.G, R.canPlace(safe.board, 'o9', 3, 0)], [1, true], '(2,1) clears pool and opens (3,0) for o9');
        const rPlay = await t.game('act', 'place', h.slot, h.r, h.c);
        t.expect(rPlay.ok && !(await t.state()).over, 'playing suggested s4h keeps game alive for o9');
      }

      // 2. tb_rules_hint_survival: Classic round 12, rng 1, score 480, heat 3, groups 12, [i3h, z4v, r6v]
      {
        const b = parseBoard(TB_RULES_SURVIVAL_BOARD);
        await t.game('newGame', { mode: 'classic', seed: 1 });
        await t.game('setState', { board: b.slice(), round: 12, rng: 1, score: 480, heat: 3, dry: 0, clearRun: 0, groups: 12, tray: [{ id: 'i3h' }, { id: 'z4v' }, { id: 'r6v' }], hintRound: -1, hintsUsed: 0 });
        const h = await t.game('act', 'hint');
        t.expect(h.ok, 'tb_rules_hint_survival finds hint');
        t.expect(!(h.slot === 0 && h.r === 0 && h.c === 0), `excludes triple-clear trap i3h@(0,0); got slot ${h.slot} ${h.id}@(${h.r},${h.c})`);
        t.equal((await t.game('act', 'hint')).ok, false, 'same-tray second Hint refused');
        const restIds = ['i3h', 'z4v', 'r6v'].filter((_, idx) => idx !== h.slot);
        const sim = applyOracleMove(b, h.id, h.r, h.c);
        const witness = findContinuation(sim.board, restIds);
        t.expect(!!witness, `independent enumeration finds continuation after ${h.id}@(${h.r},${h.c}): ${JSON.stringify(witness)}`);
        const rPlay = await t.game('act', 'place', h.slot, h.r, h.c);
        t.expect(rPlay.ok && !(await t.state()).over, 'applying hint succeeds without losing');
      }

      // 3. thermal-hint-continuation: Classic [o1, r6v, j4a] with witness (0,5,1),(1,3,0),(2,4,1) vs triple-clear trap (0,0)
      {
        const b = parseBoard(THERMAL_CONT_BOARD);
        await t.game('newGame', { mode: 'classic', seed: 1 });
        await t.game('setState', { board: b.slice(), tray: [{ id: 'o1' }, { id: 'r6v' }, { id: 'j4a' }], hintRound: -1, hintsUsed: 0 });
        const h = await t.game('act', 'hint');
        t.expect(h.ok, 'thermal-hint-continuation finds hint');
        t.expect(!(h.slot === 0 && h.r === 0 && h.c === 0), `excludes triple-clear trap o1@(0,0); got slot ${h.slot} ${h.id}@(${h.r},${h.c})`);
        t.equal((await t.game('act', 'hint')).ok, false, 'same-tray second Hint refused');
        const restIds = ['o1', 'r6v', 'j4a'].filter((_, idx) => idx !== h.slot);
        const sim = applyOracleMove(b, h.id, h.r, h.c);
        const witness = findContinuation(sim.board, restIds);
        t.expect(!!witness, `independent enumeration confirms remaining 2 pieces complete tray: ${JSON.stringify(witness)}`);
      }

      // 4. tb_rules_hint_victory: Springs 46-vent 1-line win vs 2-line decoy through normal #b-hint control, plus Trail Clue-only exclusion
      {
        await t.game('newGame', { mode: 'springs', seed: 11 });
        await t.page.evaluate(() => {
          const b = new Array(81).fill(0);
          for (let c = 0; c < 8; c++) b[c] = c === 4 ? 8 : 1;
          for (let c = 1; c < 9; c++) b[8 * 9 + c] = 2;
          for (let r = 1; r < 8; r++) b[r * 9] = 3;
          S.board = b; S.springs = 46; S.over = false; S.round = 2; S.hintRound = -1;
          S.tray = [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }];
          S.undoLeft = 1; S.undoStack = [snapshot()];
          updateHud(); dirty = true;
        });
        await t.page.click('#b-hint');
        const hs = await t.game('act', 'hintState');
        t.equal([hs.hint.slot, hs.hint.r, hs.hint.c, hs.hint.wins], [0, 0, 8, true], 'normal #b-hint click prioritizes immediate 47th-vent win at (0,8) over 2-line decoy at (8,0)');
        t.expect(hs.hint.score >= 50000, 'immediate win preserves >= 50000 diagnostic score');

        await t.game('newGame', { mode: 'trail', level: 'hale-bathhouse' });
        await t.game('act', 'hideToast');
        t.expect(!(await t.page.isVisible('#b-hint')), 'Trail hides #b-hint move solver');
        t.expect(await t.page.isVisible('#b-clue'), 'Trail exposes written #b-clue button');
        t.equal((await t.game('act', 'hint')).ok, false, 'Trail refuses move-solver hint');
        await t.page.keyboard.press('h');
        const trailHint = await t.game('act', 'hintState');
        t.equal(trailHint.hint, null, 'pressing H in Trail never creates a move suggestion');
        const toastTxt = await t.page.locator('#toast').textContent();
        t.expect(/Two rows can clear/i.test(toastTxt), 'pressing H in Trail shows authored written clue: ' + toastTxt);
      }

      // 5. tone-safe-hint: generated crowded Classic & Springs boards with BOTH high-value stranding traps AND surviving routes
      {
        const cases = [];
        // Construct deterministic crowded boards (3-group / 2-group stranding trap + surviving route) in Classic and Springs
        const trapFixtures = [
          { tag: 'classic-4g', mode: 'classic', springs: 0, board: parseBoard(FOUR_GROUP_BOARD), tray: ['o4', 'o9'] },
          { tag: 'classic-tbv', mode: 'classic', springs: 0, board: parseBoard(TBV_SURVIVAL_BOARD), tray: ['s4h', 'o9'] },
          { tag: 'classic-3g-a', mode: 'classic', springs: 0, board: parseBoard(TB_RULES_SURVIVAL_BOARD), tray: ['i3h', 'z4v', 'r6v'] },
          { tag: 'classic-3g-b', mode: 'classic', springs: 0, board: parseBoard(THERMAL_CONT_BOARD), tray: ['o1', 'r6v', 'j4a'] },
          {
            tag: 'springs-46-1move-vs-2line', mode: 'springs', springs: 46,
            board: (() => {
              const b = new Array(81).fill(0);
              for (let c = 0; c < 8; c++) b[c] = c === 4 ? 8 : 1;
              for (let c = 1; c < 9; c++) b[8 * 9 + c] = 2;
              for (let r = 1; r < 8; r++) b[r * 9] = 3;
              return b;
            })(),
            tray: ['o1', 'o9', 'o9'],
          },
          { tag: 'springs-46-2step', mode: 'springs', springs: 46, board: parseBoard(SPRINGS_PREFIX_BOARD), tray: ['o1', 'o4', 'o4'] },
          {
            tag: 'springs-40-4g-trap', mode: 'springs', springs: 40,
            board: (() => { const b = parseBoard(FOUR_GROUP_BOARD); b[2 * 9 + 0] = 8; return b; })(), // vent in row 2 makes 4-group trap even higher tactical score!
            tray: ['o4', 'o9'],
          },
        ];
        // Also deterministically mine 4 additional seeded crowded boards where a lethal clear outscores a surviving placement
        let s = 20261219;
        const rnd = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
        const pool = ['o1', 'i2h', 'i2v', 'i3h', 'i3v', 'o4', 'o9', 'r6h', 'r6v'];
        for (let attempt = 0; attempt < 2500 && cases.length < 4; attempt++) {
          const b = new Array(81).fill(0).map(() => (rnd() < 0.72 ? 1 : 0));
          if (R.findClears(b).length) continue;
          const tray = [pool[(rnd() * 6) | 0], pool[6 + ((rnd() * 3) | 0)]];
          let hasLethalClear = false, hasSurvivor = false;
          for (let k = 0; k < tray.length; k++) {
            const id = tray[k], p = R.PIECES[id], rest = tray.filter((_, j) => j !== k);
            for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
              if (!R.canPlace(b, id, r, c)) continue;
              const sim = applyOracleMove(b, id, r, c);
              const surv = !!findContinuation(sim.board, rest);
              if (!surv && sim.G >= 2) hasLethalClear = true;
              if (surv) hasSurvivor = true;
            }
          }
          if (hasLethalClear && hasSurvivor) {
            const isSp = cases.length % 2 === 1;
            cases.push({ tag: `mined-${cases.length}`, mode: isSp ? 'springs' : 'classic', springs: isSp ? 30 : 0, board: b, tray });
          }
        }
        t.expect(cases.length >= 2, `mined ${cases.length} additional crowded trap-vs-survivor boards`);

        for (const fx of [...trapFixtures, ...cases]) {
          await t.game('newGame', { mode: fx.mode, seed: 3 });
          const trayObjs = [0, 1, 2].map(i => (fx.tray[i] ? { id: fx.tray[i] } : null));
          await t.game('setState', { board: fx.board.slice(), tray: trayObjs, springs: fx.springs, score: 0, heat: 0, round: 3, hintRound: -1, undoLeft: 0 });
          const h = await t.game('act', 'hint');
          t.expect(h.ok, `${fx.tag}: hint returned a move`);
          const restIds = fx.tray.filter((_, j) => j !== h.slot);
          const sim = applyOracleMove(fx.board, h.id, h.r, h.c);
          const immWin = fx.mode === 'springs' && fx.springs + sim.vents >= 47;
          // Check independently if ANY immediate win existed
          let anyImmWin = false;
          for (let k = 0; k < fx.tray.length; k++) {
            const id = fx.tray[k], p = R.PIECES[id];
            for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
              if (!R.canPlace(fx.board, id, r, c)) continue;
              if (fx.mode === 'springs' && fx.springs + applyOracleMove(fx.board, id, r, c).vents >= 47) anyImmWin = true;
            }
          }
          if (anyImmWin) {
            t.expect(immWin, `${fx.tag}: immediate win prioritized first`);
          } else {
            const w = findContinuation(sim.board, restIds, { mode: fx.mode, springs: fx.springs + sim.vents });
            t.expect(!!w, `${fx.tag}: suggested ${h.id}@(${h.r},${h.c}) preserves playable/winning route (witness=${JSON.stringify(w)})`);
          }
          t.equal((await t.game('act', 'hint')).ok, false, `${fx.tag}: second hint refused`);
        }
      }
    },
  },
  {
    name: 'W1-S4-02 thermal-prefix-advice & tb-w6s2-09-prefix: Springs 46/47 2-step prefix suggests winning move with/without Undo and refreshes cleanly when progress drops to 45',
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      const spBoard = parseBoard(SPRINGS_PREFIX_BOARD);

      // Separate runs at 46: with Undo available and without Undo
      for (const withUndo of [true, false]) {
        await t.game('newGame', { mode: 'springs', seed: 17 });
        await t.game('act', 'hideToast');
        await t.game('act', 'clearCues');
        await t.game('setState', { board: spBoard.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, score: 4200, rng: 99, round: 5, hintRound: -1, hintsUsed: 0, undoLeft: withUndo ? 1 : 0 });
        if (withUndo) await t.page.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
        const before = await t.state();
        const coach46 = await t.page.evaluate(() => document.getElementById('b-undo').classList.contains('coach'));
        t.equal(coach46, false, `Springs 46 (undo=${withUndo}): no Undo coach on winning prefix`);

        const h = await t.game('act', 'hint');
        t.equal([h.ok, !!h.adviseUndo], [true, false], `Springs 46 (undo=${withUndo}): Hint returns winning move without advising Undo`);
        const isSquare = h.id === 'o4' && h.r === 0 && h.c === 1;
        const isSingle = h.id === 'o1' && h.r === 0 && h.c === 3;
        t.expect(isSquare || isSingle, `Springs 46 (undo=${withUndo}): suggests o4@(0,1) or o1@(0,3), got ${h.id}@(${h.r},${h.c})`);
        const afterAsk = await t.state();
        t.equal([afterAsk.board, afterAsk.rng, afterAsk.hintsUsed], [before.board, 99, 1], `Springs 46 (undo=${withUndo}): Hint preserves board & RNG and spends 1 Hint`);
        t.expect(!(await t.game('act', 'cues')).includes('warn'), `Springs 46 (undo=${withUndo}): zero warn cues`);

        // Play suggested move and complementary move -> wins at 47/47
        const r1 = await t.game('act', 'place', h.slot, h.r, h.c);
        t.expect(r1.ok, `Springs 46 (undo=${withUndo}): suggested move placed`);
        const comp = isSquare ? [0, 0, 3] : [1, 0, 1];
        const r2 = await t.game('act', 'place', comp[0], comp[1], comp[2]);
        const wonSt = await t.state();
        t.equal([r2.ok, wonSt.won, wonSt.over, wonSt.springs], [true, true, true, 47], `Springs 46 (undo=${withUndo}): complementary move wins at 47/47`);
      }

      // tb-w6s2-09-prefix: same board & tray, mutate ONLY S.springs 46 -> 45 with Undo available -> refreshes advice to Undo coaching, then (0,1)+(0,3) loses at 46
      await t.game('newGame', { mode: 'springs', seed: 17 });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: spBoard.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, score: 4200, round: 5, hintRound: -1, hintsUsed: 0, undoLeft: 1 });
      await t.page.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
      t.equal(await t.game('act', 'doomed'), false, 'starts non-doomed at 46');
      await t.page.evaluate(() => { S.springs = 45; updateHud(); dirty = true; });
      t.equal(await t.game('act', 'doomed'), true, '46 -> 45 refreshes doomed without reload');
      const coach45 = await t.page.evaluate(() => document.getElementById('b-undo').classList.contains('coach'));
      t.equal(coach45, true, '46 -> 45 refreshes Undo coach');
      const h45 = await t.game('act', 'hint');
      t.equal([h45.ok, !!h45.adviseUndo], [false, true], 'at 45 with Undo, Hint advises Undo instead of offering losing prefix');
      t.equal((await t.game('act', 'hintState')).avail, true, 'advising Undo does not spend Hint');
      t.expect((await t.game('act', 'place', 1, 0, 1)).ok, 'at 45 square@(0,1) still legal');
      t.expect((await t.game('act', 'place', 0, 0, 3)).ok, 'at 45 single@(0,3) still legal');
      const lost45 = await t.state();
      t.equal([lost45.springs, lost45.over, lost45.won], [46, true, false], 'at 45 the same two moves reach 46 and lose');
    },
  },
];
