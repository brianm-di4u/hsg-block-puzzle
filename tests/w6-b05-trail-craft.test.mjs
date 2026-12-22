// WF-7 Wave 6, Batch W6-B05 — W6-S3-02:
// Deterministic 24-stop Spring Trail craft audit & live browser replay verifying:
// (1) #6 superior-bathhouse cannot be bypassed in <=3 moves (no 2-move Col-0 bypass) and clears Row 0 & Row 8 across 2 trays;
// (2) #13 valley-of-vapors has zero non-clearing Tray-1 flush-dump moves and forces Pool 4 cleared before Pool 7;
// (3) #16 hot-springs-creek uses 3 distinct pools with strict downhill cross-pool ordering (Pool 2 -> Pool 4 -> Pool 6);
// (4) #21 tufa-stone has zero unreachable final-tray pieces (Tray-3 x5 removed);
// (5) Across all 24 stops: zero unintended multi-tray bypasses, zero mandatory Tray-1 flush-dumps,
//     zero unreachable future trays (preserving #7 quapaw-bathhouse's pinned 1-piece forecast and #17/#23 winning-tray choices).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules, levelKey } from '../tools/rules-node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..');
const OUT_DIR = process.env.W6_B05_OUT || '';

function cloneState(g) {
  return {
    ...g,
    board: g.board.slice(),
    tray: g.tray.map(t => (t ? { ...t } : null)),
    queue: g.queue.slice(),
    undoStack: [],
  };
}

function minMovesBFS(R, L, maxDepth = 3, limit = 150000) {
  const g0 = R.setupGame(Object.assign(R.freshGame('trail'), { rng: 1 }), { level: L.id });
  const queue = [{ g: g0, path: [] }];
  const seen = new Set();
  let nodes = 0, qi = 0;
  while (qi < queue.length && nodes < limit) {
    const { g, path: pth } = queue[qi++];
    if (g.won) return { minLen: pth.length, path: pth, nodes };
    if (g.over || pth.length >= maxDepth) continue;
    const key = g.board.join('') + '|' + g.tray.map(t => (t ? t.id : '-')).sort().join(',') + '|' + g.queue.length + '|' + g.groups;
    if (seen.has(key)) continue;
    seen.add(key);
    nodes++;
    const tried = new Set();
    for (let k = 0; k < 3; k++) {
      const tr = g.tray[k];
      if (!tr || tried.has(tr.id)) continue;
      tried.add(tr.id);
      const pc = R.PIECES[tr.id];
      for (let r = 0; r <= 9 - pc.h; r++) {
        for (let c = 0; c <= 9 - pc.wd; c++) {
          if (!R.canPlace(g.board, tr.id, r, c)) continue;
          const h = cloneState(g);
          R.applyMove(h, k, r, c);
          const np = pth.concat([[tr.id, r, c]]);
          if (h.won) return { minLen: np.length, path: np, nodes };
          if (!h.over && np.length < maxDepth) queue.push({ g: h, path: np });
        }
      }
    }
  }
  return { minLen: null, path: null, nodes };
}

function replayAudit(R, L, sol) {
  const g = R.setupGame(Object.assign(R.freshGame('trail'), { rng: 1 }), { level: L.id });
  const steps = [];
  const cellOwner = new Array(81).fill(-1);
  const allGroups = [];
  for (let i = 0; i < sol.length; i++) {
    const [pid, r, c] = sol[i];
    const slot = g.tray.findIndex(x => x && x.id === pid);
    if (slot < 0) return { ok: false, error: `step ${i}: ${pid} missing from tray` };
    const pc = R.PIECES[pid];
    const cells = pc.cells.map(([dr, dc]) => (r + dr) * 9 + (c + dc));
    const before = g.board.slice();
    const afterPlace = before.slice();
    for (const idx of cells) afterPlace[idx] = pc.color;
    const clearedGroups = R.findClears(afterPlace).map(gr => gr.type + gr.i);
    allGroups.push(...clearedGroups);
    const res = R.applyMove(g, slot, r, c);
    if (!res.ok) return { ok: false, error: `step ${i}: illegal ${pid}@${r},${c}` };
    const clearedSet = new Set();
    if (res.G > 0) {
      for (let idx = 0; idx < 81; idx++) {
        if ((before[idx] !== 0 || cells.includes(idx)) && g.board[idx] === 0) clearedSet.add(idx);
      }
    }
    const selfCleared = cells.some(idx => clearedSet.has(idx));
    for (const idx of cells) if (!clearedSet.has(idx)) cellOwner[idx] = i;
    for (const idx of clearedSet) {
      if (cellOwner[idx] >= 0) {
        steps[cellOwner[idx]].usedLater = true;
        cellOwner[idx] = -1;
      }
    }
    steps.push({ step: i, trayIdx: Math.floor(i / 3) + 1, pid, r, c, G: res.G, clearedGroups, selfCleared, usedLater: false });
  }
  const deadAll = steps.filter(s => !s.selfCleared && !s.usedLater);
  const deadTray1 = deadAll.filter(s => s.trayIdx === 1);
  return {
    ok: g.won,
    won: g.won,
    steps,
    allGroups,
    deadAll,
    deadTray1,
    maxTrayReached: Math.ceil(sol.length / 3),
    totalTrays: Math.ceil(L.pieces.length / 3),
  };
}

function poolSig(board, boxIdx) {
  const br = Math.floor(boxIdx / 3) * 3, bc = (boxIdx % 3) * 3;
  let s = '';
  for (let dr = 0; dr < 3; dr++) {
    for (let dc = 0; dc < 3; dc++) {
      const v = board[(br + dr) * 9 + (bc + dc)];
      s += v === 0 ? '.' : v === 7 ? 's' : v === 8 ? 'v' : 'g';
    }
  }
  return s;
}

function piecesTouchingCell(R, board, pieceIds, targetR, targetC) {
  const hits = [];
  for (const pid of new Set(pieceIds)) {
    const pc = R.PIECES[pid];
    for (let r = 0; r <= 9 - pc.h; r++) {
      for (let c = 0; c <= 9 - pc.wd; c++) {
        if (!R.canPlace(board, pid, r, c)) continue;
        if (pc.cells.some(([dr, dc]) => r + dr === targetR && c + dc === targetC)) hits.push(`${pid}@${r},${c}`);
      }
    }
  }
  return hits;
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s3-02', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S3-02 (node) 24-stop Spring Trail craft audit: zero multi-tray bypasses, zero Tray-1 flush dumps, #16 cross-pool order, zero unreachable final trays',
    node: true,
    async run(t) {
      const htmlPath = path.join(ROOT, 'index.html');
      const solPath = path.join(ROOT, 'tools', 'solutions.json');
      const R = loadRules(htmlPath);
      const SOL = JSON.parse(fs.readFileSync(solPath, 'utf8'));

      t.equal(R.LEVELS.length, 24, 'all 24 Spring Trail levels present');

      // 1. Global 24-stop audit: valid key, zero pre-clears, solution wins, zero multi-tray bypasses,
      //    zero Tray-1 flush dumps on multi-tray stops, zero unreachable final-tray pieces on >=5-piece stops.
      //    (#7 quapaw-bathhouse keeps its 4-piece Ring-1 forecast pinned by w2-b06-trail-forecast.test.mjs.)
      for (const L of R.LEVELS) {
        const rec = SOL[L.id];
        t.expect(!!rec && rec.key === levelKey(L), `${L.id}: solutions.json key matches LEVELS`);
        t.expect(Array.isArray(rec?.solution) && rec.solution.length > 0, `${L.id}: has DFS solution`);
        const b = R.parseLevel(L);
        t.equal(R.findClears(b).length, 0, `${L.id}: zero board-start pre-clears`);
        const audit = replayAudit(R, L, rec.solution);
        t.equal(audit.ok, true, `${L.id}: reference solution wins (${audit.error || 'ok'})`);

        if (L.pieces.length >= 5) {
          const bfs = minMovesBFS(R, L, 3);
          t.equal(bfs.minLen, null,
            `${L.id}: zero Tray-1 (<=3-move) bypass on multi-tray stop (found ${bfs.minLen}: ${JSON.stringify(bfs.path)})`);
          t.equal(audit.maxTrayReached, audit.totalTrays,
            `${L.id}: reference solution reaches final tray (${audit.maxTrayReached}/${audit.totalTrays}; pieces=${L.pieces.length}, solLen=${rec.solution.length})`);
          t.equal(audit.deadTray1.length, 0,
            `${L.id}: zero dead/flush-dump placements in Tray 1 (${audit.deadTray1.map(d => `${d.pid}@${d.r},${d.c}`).join(', ')})`);
        }
      }

      // 2. Stop #6 superior-bathhouse: no 2-move Col-0 bypass, clue-aligned Row 0 + Row 8 clears across 2 trays, 0 dead moves.
      const lv6 = R.LEVELS[5];
      t.equal(lv6.id, 'superior-bathhouse', 'stop #6 is superior-bathhouse');
      const a6 = replayAudit(R, lv6, SOL[lv6.id].solution);
      t.expect(SOL[lv6.id].solution.length >= 4, `#6 requires >=4 moves (got ${SOL[lv6.id].solution.length})`);
      t.equal(a6.deadAll.length, 0, '#6 has zero dead placements');
      t.expect(a6.allGroups.includes('row0') && a6.allGroups.includes('row8'),
        `#6 clears both corner rows row0 & row8 matching clue (cleared: ${a6.allGroups.join(', ')})`);

      // 3. Stop #13 valley-of-vapors: 5 tufa, 3 vents, 6 pieces, 0 flush dumps, Pool 4 mathematically required before Pool 7.
      const lv13 = R.LEVELS[12];
      t.equal(lv13.id, 'valley-of-vapors', 'stop #13 is valley-of-vapors');
      const b13 = R.parseLevel(lv13);
      t.equal([R.count(b13, 7), R.count(b13, 8), lv13.pieces.length], [5, 3, 6],
        '#13 preserves 5 tufa, 3 vents, and 6-piece 2-tray supply');
      const a13 = replayAudit(R, lv13, SOL[lv13.id].solution);
      t.equal(a13.deadAll.length, 0,
        `#13 solves with zero non-clearing flush dumps (dead: ${a13.deadAll.map(d => `${d.pid}@${d.r},${d.c}`).join(', ')})`);
      t.equal(piecesTouchingCell(R, b13, lv13.pieces, 6, 4).length, 0,
        '#13 deeper spring cell (6,4) is unreachable until Pool 4 clears (5,4)');

      // 4. Stop #16 hot-springs-creek: 3 distinct pools (not 3x identical copy-paste) + strict downhill cross-pool ordering.
      const lv16 = R.LEVELS[15];
      t.equal(lv16.id, 'hot-springs-creek', 'stop #16 is hot-springs-creek');
      const b16 = R.parseLevel(lv16);
      const sigs16 = [poolSig(b16, 2), poolSig(b16, 4), poolSig(b16, 6)];
      t.equal(new Set(sigs16).size, 3,
        `#16 has 3 distinct pool silhouettes rather than 3x copy-paste (${JSON.stringify(sigs16)})`);
      t.equal(piecesTouchingCell(R, b16, lv16.pieces, 3, 5).length, 0,
        '#16 Pool 4 entry (3,5) is locked until Pool 2 clears (2,6)');
      t.equal(piecesTouchingCell(R, b16, lv16.pieces, 6, 2).length, 0,
        '#16 Pool 6 entry (6,2) is locked until Pool 4 clears (5,3)');
      const a16 = replayAudit(R, lv16, SOL[lv16.id].solution);
      t.equal(a16.deadAll.length, 0, '#16 solves with zero dead placements');
      const p2Idx = a16.steps.findIndex(s => s.clearedGroups.includes('box2'));
      const p4Idx = a16.steps.findIndex(s => s.clearedGroups.includes('box4'));
      const p6Idx = a16.steps.findIndex(s => s.clearedGroups.includes('box6'));
      t.expect(p2Idx >= 0 && p4Idx > p2Idx && p6Idx > p4Idx,
        `#16 clears downhill in strict Pool 2 -> Pool 4 -> Pool 6 order (steps ${p2Idx} < ${p4Idx} < ${p6Idx})`);

      // 5. Stop #21 tufa-stone: zero unreachable Tray-3 x5, reaches final tray cleanly, 0 dead placements.
      const lv21 = R.LEVELS[20];
      t.equal(lv21.id, 'tufa-stone', 'stop #21 is tufa-stone');
      t.equal(lv21.pieces.length, 6, `#21 has 6 pieces (2 reachable trays; got ${lv21.pieces.length})`);
      t.equal(lv21.pieces.includes('x5'), false, '#21 no longer carries unreachable Tray-3 x5');
      const a21 = replayAudit(R, lv21, SOL[lv21.id].solution);
      t.equal(a21.deadAll.length, 0, '#21 solves with zero dead placements');

      // 6. Preserve intentional winning-tray choice pieces on #17 noble-fountain and #23 gallons-a-day.
      const lv17 = R.LEVELS[16], lv23 = R.LEVELS[22];
      t.equal([lv17.id, lv17.pieces.length], ['noble-fountain', 6], '#17 noble-fountain preserves 6-piece winning-tray choice');
      t.equal([lv23.id, lv23.pieces.length], ['gallons-a-day', 6], '#23 gallons-a-day preserves 6-piece winning-tray choice');
    },
  },
  {
    name: 'W6-S3-02 live browser replay & visual verification of re-authored stops #6, #13, #16, #21',
    async run(t) {
      const solPath = path.join(t.gameDir || ROOT, 'tools', 'solutions.json');
      const SOL = JSON.parse(fs.readFileSync(solPath, 'utf8'));
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');

      const targets = ['superior-bathhouse', 'valley-of-vapors', 'hot-springs-creek', 'tufa-stone'];
      for (const id of targets) {
        await t.game('newGame', { mode: 'trail', level: id });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);
        await t.checkLayout();
        await saveShot(t, `${id}-start`);

        const init = await t.state();
        if (id === 'superior-bathhouse') {
          // Verify old 2-move Col-0 bypass (i2h@8,4 -> i2v@7,0) cannot exist on #6.
          t.expect(!init.tray.some(x => x && x.id === 'i2v'),
            '#6 Tray 1 no longer hands out the 2-move Col-0 bypass i2v');
        }
        if (id === 'valley-of-vapors') {
          t.expect(!init.tray.some(x => x && x.id === 'l4a'),
            '#13 Tray 1 no longer contains the flush-dump l4a');
        }
        if (id === 'hot-springs-creek') {
          t.expect(!(init.tray.filter(x => x && x.id === 'c3b').length === 2),
            '#16 Tray 1 no longer repeats identical c3b copy-paste fills');
        }
        if (id === 'tufa-stone') {
          t.equal(init.tray.filter(Boolean).length + init.queue.length, 6,
            '#21 live supply has 6 reachable pieces (no unreachable 7th piece)');
        }

        const moves = SOL[id].solution;
        for (const [pid, r, c] of moves) {
          const st = await t.state();
          const slot = st.tray.findIndex(x => x && x.id === pid);
          t.expect(slot >= 0, `${id}: ${pid} in live tray`);
          const res = await t.game('act', 'place', slot, r, c);
          t.expect(res.ok, `${id}: legal ${pid}@${r},${c}`);
        }
        const end = await t.state();
        t.equal(end.won, true, `${id}: replayed solution wins in browser`);
        await t.page.waitForFunction(() => window.__game.getState().scene === 'win', null, { timeout: 4000 });
        await t.checkLayout();
        await saveShot(t, `${id}-win`);
      }
    },
  },
];
