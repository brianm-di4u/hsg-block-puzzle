// WF-7 W2-B03 (W2-P-N01 / W5-S2-04 / W5-S3-11 / W5-S5-18 / W6-S4-08):
// Separate collective tray risk (one shared bracket + warning containing "all", legal picks bright & usable)
// from individual no-room blockage (dashed coral + dim + "! no room"), and honor multi-step winning prefixes.
import { loadRules } from '../tools/rules-node.mjs';

const R = loadRules();
const EMPTY = () => new Array(81).fill(0);
const parseRows = rows => rows.split('/').flatMap(r => [...r].map(Number));

// Exact WF-1 two-step Springs position: o4@(0,1) + o1@(0,3) (in either order) clear row 0 & vent at (0,0) -> +1 spring.
const SPRINGS_PREFIX_ROWS = '800011111/000101010/101010101/010101010/101010101/010101010/101010101/010101010/101010101';

// Independent oracle: all legal (r, c) origins for a piece on a board.
function legalOrigins(board, id) {
  const p = R.PIECES[id], out = [];
  for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
    if (R.canPlace(board, id, r, c)) out.push([r, c]);
  }
  return out;
}

// Same seeded S1-15 doomedScenario fixture as tests/council-w3-d.test.mjs (i2v, c3a, l4a; place i2v at (6,3)).
function playable(board, ids) {
  const go = (b, left) => {
    if (!left.length) return true;
    for (let i = 0; i < left.length; i++) {
      const p = R.PIECES[left[i]], rest = left.filter((_, j) => j !== i);
      for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
        if (!R.canPlace(b, p.id, r, c)) continue;
        const nb = b.slice();
        for (const [dr, dc] of p.cells) nb[(r + dr) * 9 + c + dc] = 1;
        for (const gr of R.findClears(nb)) for (const x of gr.cells) nb[x] = 0;
        if (go(nb, rest)) return true;
      }
    }
    return false;
  };
  return go(board, ids);
}
const fitsAny = (b, id) => legalOrigins(b, id).length > 0;
function doomedScenario() {
  const ids = Object.keys(R.PIECES);
  for (let seed = 1; seed < 4000; seed++) {
    let ns = seed * 7919; const rnd = () => ((ns = (ns * 1103515245 + 12345) >>> 0) / 4294967296);
    const board = new Array(81).fill(0).map(() => (rnd() < 0.62 ? 1 : 0));
    if (R.findClears(board).length) continue;
    const tray = [0, 1, 2].map(() => ids[Math.floor(rnd() * ids.length)]);
    if (!tray.every(id => fitsAny(board, id)) || !playable(board, tray)) continue;
    for (let slot = 0; slot < 3; slot++) {
      const p = R.PIECES[tray[slot]], rest = tray.filter((_, k) => k !== slot);
      for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
        if (!R.canPlace(board, p.id, r, c)) continue;
        const nb = board.slice();
        for (const [dr, dc] of p.cells) nb[(r + dr) * 9 + c + dc] = p.color;
        const probe = nb.map(v => (v ? 1 : 0));
        for (const gr of R.findClears(probe)) for (const x of gr.cells) { nb[x] = 0; probe[x] = 0; }
        if (rest.every(id => fitsAny(probe, id)) && !playable(probe, rest)) return { before: board, ids: tray, slot, r, c, after: nb, rest };
      }
    }
  }
  throw new Error('no doomed scenario found');
}

function alternatingPressureBoard() {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if (i % 2 === 0) b[i] = 1;
  return b;
}

function trayLabelsFrom(ct, L) {
  const minX = Math.min(...L.slots.map(s => s.x)) - 2;
  const maxX = Math.max(...L.slots.map(s => s.x + s.w)) + 2;
  const minY = Math.min(...L.slots.map(s => s.y)) - 2;
  const maxY = Math.max(...L.slots.map(s => s.y + s.h)) + 2;
  return ct.texts.filter(x => x.x >= minX && x.x <= maxX && x.y >= minY && x.y <= maxY && !/^[123]$/.test(x.text));
}

export const tests = [
  {
    name: 'W2-P-N01 tb_w2_joint_choice, tb_ui_tray_risk & joint-warning: S1-15 doomed fixture shows ONE collective "all" warning across 320x568, 390x844 & desktop (bigText, mute, patterns off, with/without Undo) while legal picks work',
    async run(t) {
      const p = t.page;
      const sc = doomedScenario();
      t.equal([sc.ids, sc.slot, sc.r, sc.c], [['i2v', 'c3a', 'l4a'], 0, 6, 3], 'S1-15 fixture is i2v/c3a/l4a placing i2v@(6,3)');
      t.equal(legalOrigins(sc.after, 'c3a'), [[1, 0], [4, 0]], 'independent oracle: c3a legal at (1,0) and (4,0)');
      t.equal(legalOrigins(sc.after, 'l4a'), [[2, 0]], 'independent oracle: l4a legal at (2,0)');

      const viewConfigs = t.viewport === 'mobile'
        ? [
          { w: 320, h: 568, big: false, tag: '320-norm' },
          { w: 320, h: 568, big: true, tag: '320-big' },
          { w: 390, h: 844, big: false, tag: '390-norm' },
        ]
        : [{ w: 1280, h: 800, big: false, tag: '1280-norm' }, { w: 1280, h: 800, big: true, tag: '1280-big' }];
      const origVp = t.viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };

      try {
        for (const vc of viewConfigs) {
          await p.setViewportSize({ width: vc.w, height: vc.h });
          await t.game('act', 'setting', 'tipsSeen', true);
          await t.game('act', 'setting', 'sound', false); // muted check
          await t.game('act', 'setting', 'bigText', vc.big);
          await t.game('act', 'setting', 'patterns', vc.tag === '320-norm' ? 'off' : 'relief');
          await t.game('newGame', { mode: 'classic', seed: 10 });
          await t.game('act', 'hideToast');
          await t.game('setState', { board: sc.before, tray: sc.ids.map(id => ({ id })), undoLeft: 1, score: 100 });
          await t.game('act', 'place', sc.slot, sc.r, sc.c);
          await t.waitFrames(2);

          // 1. With Undo available: ONE collective warning containing "all" AND "Undo", ZERO individual "no room" labels
          const L = await t.game('layout');
          const ct1 = await t.game('act', 'canvasText');
          const lbls1 = trayLabelsFrom(ct1, L);
          t.equal(lbls1.length, 1, `${vc.tag} (undo=1): exactly ONE collective tray warning label (got ${JSON.stringify(lbls1.map(x => x.text))})`);
          const txt1 = lbls1[0]?.text || '';
          t.expect(/\ball\b/i.test(txt1), `${vc.tag} (undo=1): collective label keeps the word "all": ${txt1}`);
          t.expect(/Undo/i.test(txt1), `${vc.tag} (undo=1): collective label coaches Undo when available: ${txt1}`);
          t.expect(!/no room/i.test(txt1), `${vc.tag} (undo=1): never says no room on legal pieces`);
          t.expect(lbls1[0].size >= 12, `${vc.tag}: warning font >= 12px (${lbls1[0].size})`);
          // Check bounds stay inside tray span
          const spanLeft = Math.min(...L.slots.map(s => s.x)), spanRight = Math.max(...L.slots.map(s => s.x + s.w));
          const leftEdge = lbls1[0].x - lbls1[0].width / 2, rightEdge = lbls1[0].x + lbls1[0].width / 2;
          t.expect(leftEdge >= spanLeft + 2 && rightEdge <= spanRight - 2, `${vc.tag}: collective label fits inside tray bounds [${spanLeft.toFixed(1)}, ${spanRight.toFixed(1)}] (text [${leftEdge.toFixed(1)}, ${rightEdge.toFixed(1)}])`);

          // Live description matches collective warning and never marks c3a or l4a "(no room)"
          const desc1 = await p.evaluate(() => trayDesc());
          t.expect(/Not all of these pieces will fit.*undo/i.test(desc1) && !/\(no room\)/.test(desc1), `${vc.tag} (undo=1): trayDesc is collective + Undo, zero false (no room): ${desc1}`);

          // Asking for Hint while Undo available advises Undo without spending hint
          const h1 = await t.game('act', 'hint');
          t.equal([h1.ok, !!h1.adviseUndo], [false, true], `${vc.tag}: Hint advises Undo on doomed tray`);
          t.equal((await t.game('act', 'hintState')).avail, true, `${vc.tag}: Hint stays unspent when advising Undo`);

          if (vc.tag === '320-big' || vc.tag === '390-norm' || vc.tag === '1280-norm') {
            await t.shot('w2-b03-joint-' + vc.tag);
          }

          // 2. Separately preview c3a at (1,0) and (4,0) and l4a at (2,0), canceling each preview cleanly
          const snapBefore = await t.state();
          for (const [slot, r, c] of [[1, 1, 0], [1, 4, 0], [2, 2, 0]]) {
            await p.evaluate(() => $('cv').focus());
            await p.keyboard.press(String(slot + 1));
            const g0 = (await t.state()).ghost;
            t.expect(!!g0 && g0.slot === slot, `${vc.tag}: legal piece slot ${slot} selectable despite collective warning`);
            for (let i = 0; i < Math.abs(g0.r - r); i++) await p.keyboard.press(g0.r > r ? 'ArrowUp' : 'ArrowDown');
            for (let i = 0; i < Math.abs(g0.c - c); i++) await p.keyboard.press(g0.c > c ? 'ArrowLeft' : 'ArrowRight');
            const g1 = (await t.state()).ghost;
            t.equal([g1.r, g1.c, g1.valid], [r, c, true], `${vc.tag}: preview slot ${slot} valid at (${r},${c})`);
            await p.keyboard.press('Escape');
            const afterCancel = await t.state();
            t.equal([afterCancel.sel, afterCancel.ghost, afterCancel.placed, afterCancel.score], [-1, null, snapBefore.placed, snapBefore.score], `${vc.tag}: Escape cancel preserves turn`);
          }

          // 3. With Undo spent (undoLeft = 0): ONE collective warning keeping "all" and OMITTING "Undo"!
          await p.evaluate(() => { S.undoLeft = 0; updateHud(); dirty = true; });
          await t.waitFrames(2);
          const ct0 = await t.game('act', 'canvasText');
          const lbls0 = trayLabelsFrom(ct0, L);
          t.equal(lbls0.length, 1, `${vc.tag} (undo=0): still exactly ONE collective warning`);
          const txt0 = lbls0[0]?.text || '';
          t.expect(/\ball\b/i.test(txt0) && !/Undo/i.test(txt0), `${vc.tag} (undo=0): keeps "all" and omits Undo when unavailable: ${txt0}`);
          const desc0 = await p.evaluate(() => trayDesc());
          t.expect(/Not all of these pieces will fit\./.test(desc0) && !/undo/i.test(desc0) && !/\(no room\)/.test(desc0), `${vc.tag} (undo=0): trayDesc omits Undo when unavailable: ${desc0}`);
          if (vc.tag === '320-norm') await t.shot('w2-b03-joint-320-noundo');

          // 4. Restore Undo and verify real Undo returns to pre-doomed 3-piece tray
          await p.evaluate(() => { S.undoLeft = 1; updateHud(); dirty = true; });
          const undoRes = await t.game('act', 'undo');
          t.equal(undoRes.ok, true, `${vc.tag}: Undo succeeds from doomed tray`);
          t.equal(await t.game('act', 'doomed'), false, `${vc.tag}: restored tray is not doomed`);
        }
      } finally {
        await t.game('act', 'setting', 'bigText', false);
        await t.game('act', 'setting', 'patterns', 'relief');
        await t.game('act', 'setting', 'sound', true);
        await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W2-P-N01 tb_w2_risk_vs_blocked, tb_ui_winning_prefix, erg-joint-versus-blocked & winning-prefix-read: pressure board vs Springs 46/45 winning prefix & Daily round-12 fresh rescue',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);

      // 1. Alternating Classic pressure board (score 480, 40 placements, 1 Undo, tray [o1, o4, i2h])
      const pressBoard = alternatingPressureBoard();
      await t.game('newGame', { mode: 'classic', seed: 11 });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: pressBoard, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, placed: 40, heat: 3, undoLeft: 1 });
      await t.waitFrames(2);
      const stPress = await t.state();
      t.equal(stPress.fits, [true, false, false], 'pressure board: o1 fits, o4 & i2h individually blocked');
      t.equal(await t.game('act', 'doomed'), false, 'pressure board: NOT collective doomed');
      const Lpress = await t.game('layout');
      const ctPress = await t.game('act', 'canvasText');
      const pressLbls = trayLabelsFrom(ctPress, Lpress);
      t.equal(pressLbls.map(x => x.text), ['! no room', '! no room'], 'pressure board labels ONLY the two impossible wells "! no room"');
      const pressDesc = await p.evaluate(() => trayDesc());
      t.expect(!/Not all of these/.test(pressDesc) && (pressDesc.match(/\(no room\)/g) || []).length === 2, 'pressure trayDesc flags exactly 2 blocked shapes and no collective warning: ' + pressDesc);
      await t.shot('w2-b03-pressure-blocked');

      // Placing o1 at (0,1) produces legitimate spent-tray loss at 481 with 1 Undo!
      await t.game('act', 'place', 0, 0, 1);
      const stLost = await t.state();
      t.equal([stLost.over, stLost.won, stLost.score, stLost.placed, stLost.undoLeft], [true, false, 481, 41, 1], 'pressure spent-tray loss remains exact 481 with 1 Undo');

      // 2. WF-1 two-step Springs winning prefix at 46 opened (both orders) vs 45 opened
      const spBoard = parseRows(SPRINGS_PREFIX_ROWS);
      for (const order of [[[1, 0, 1], [0, 0, 3]], [[0, 0, 3], [1, 0, 1]]]) {
        await t.game('newGame', { mode: 'springs', seed: 22 });
        await t.game('act', 'hideToast');
        await t.game('act', 'clearCues');
        await t.game('setState', { board: spBoard.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, undoLeft: 1, score: 5000 });
        await p.evaluate(() => { S.undoStack = [snapshot()]; updateHud(); dirty = true; });
        await t.waitFrames(2);
        const st46 = await t.state();
        t.equal(st46.fits, [true, true, true], 'Springs 46: all 3 shapes individually fit');
        t.equal(await t.game('act', 'doomed'), false, 'Springs 46: reachable 2-step win suppresses collective doom');
        const coach46 = await p.evaluate(() => $('b-undo').classList.contains('coach'));
        t.equal(coach46, false, 'Springs 46: no Undo coach pulse on winning tray');
        const lbls46 = trayLabelsFrom(await t.game('act', 'canvasText'), await t.game('layout'));
        t.equal(lbls46.length, 0, 'Springs 46: zero collective warning labels on tray: ' + JSON.stringify(lbls46));
        const desc46 = await p.evaluate(() => trayDesc());
        t.expect(!/Not all of these/.test(desc46), 'Springs 46: spoken trayDesc has zero collective alarm: ' + desc46);
        if (order[0][0] === 1) await t.shot('w2-b03-springs-46-clean');

        // Execute 2-step winning sequence
        const r1 = await t.game('act', 'place', order[0][0], order[0][1], order[0][2]);
        t.expect(r1.ok, 'Springs 46 step 1 placed');
        const cuesMid = await t.game('act', 'cues');
        t.expect(!cuesMid.includes('warn'), 'Springs 46 step 1 does NOT fire warn alarm while winning move remains');
        const r2 = await t.game('act', 'place', order[1][0], order[1][1], order[1][2]);
        const sWin = await t.state();
        t.equal([r2.ok, sWin.won, sWin.over, sWin.springs], [true, true, true, 47], 'Springs 46 wins at 47 with unused o4 spare');
        t.equal(sWin.tray.filter(Boolean).length, 1, 'Springs 46 ends with 1 spare piece');
      }

      // 3. Same exact board & tray at 45 opened: cache invalidates on S.springs change -> warns ONCE for joint risk, legal slots stay usable, and playing square + single ends in loss at 46!
      await t.game('newGame', { mode: 'springs', seed: 22 });
      await t.game('act', 'hideToast');
      await t.game('setState', { board: spBoard.slice(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }], springs: 46, undoLeft: 1, score: 5000 });
      await p.evaluate(() => { S.undoStack = [snapshot()]; });
      t.equal(await t.game('act', 'doomed'), false, '46 starts non-doomed');
      // Mutate ONLY S.springs 46 -> 45 (exact same board & tray) to verify goal-state cache invalidation!
      await p.evaluate(() => { S.springs = 45; updateHud(); dirty = true; });
      await t.waitFrames(2);
      t.equal(await t.game('act', 'doomed'), true, '46 -> 45 immediately invalidates cache and detects genuine joint risk');
      const L45 = await t.game('layout');
      const lbls45 = trayLabelsFrom(await t.game('act', 'canvasText'), L45);
      t.equal(lbls45.length, 1, 'Springs 45: exactly ONE collective warning label: ' + JSON.stringify(lbls45.map(x => x.text)));
      t.expect(/\ball\b/i.test(lbls45[0].text) && /Undo/i.test(lbls45[0].text), 'Springs 45 collective label: ' + lbls45[0].text);
      await t.shot('w2-b03-springs-45-warn');
      // Play square@(0,1) then single@(0,3) -> reaches 46 opened and loses cleanly because spare o4 doesn't fit
      t.expect((await t.game('act', 'place', 1, 0, 1)).ok, 'Springs 45: legal o4 still playable');
      t.expect((await t.game('act', 'place', 0, 0, 3)).ok, 'Springs 45: legal o1 still playable');
      const s45End = await t.state();
      t.equal([s45End.springs, s45End.over, s45End.won], [46, true, false], 'Springs 45 reaches 46 and loses cleanly');

      // 4. Daily round-12 fresh stress case (W6-S4-08 / winning-prefix-read): isolated rescue gives legal fit, identical ordinary draws, unchanged main RNG
      const dailyCheck = await p.evaluate(() => {
        const alt = new Array(81).fill(0).map((_, i) => (i % 2 === 0 ? 1 : 0));
        let misses = 0, rngDiv = 0, ordDiv = 0;
        for (let seed = 1; seed <= 40; seed++) {
          const gStress = Object.assign(freshGame('daily'), { daily: '2026-12-14', round: 11, rng: seed, board: alt.slice() });
          const gOpen = Object.assign(freshGame('daily'), { daily: '2026-12-14', round: 11, rng: seed, board: new Array(81).fill(0) });
          dealTray(gStress); dealTray(gOpen);
          if (!gStress.tray.some(x => fitsAnywhere(gStress.board, x.id))) misses++;
          if (gStress.rng !== gOpen.rng) rngDiv++;
          if (gOpen.tray.some(x => fitsAnywhere(alt, x.id)) && gStress.tray.map(x => x.id).join() !== gOpen.tray.map(x => x.id).join()) ordDiv++;
        }
        return { misses, rngDiv, ordDiv };
      });
      t.equal([dailyCheck.misses, dailyCheck.rngDiv, dailyCheck.ordDiv], [0, 0, 0], 'Daily round-12 fresh stress: 0 misses, 0 main-RNG divergence, 0 ordinary-tray divergence');
      await t.game('act', 'setting', 'sound', true);
    },
  },
];
