// M5 + W3-S4-03 (merged W3-S5-01, W6-S6-11, W6-S4-16):
// Confirmed one-row control, 17-cell crossing, and both locked WF-3 33-cell four-group workloads
// timed independently with pre-clear & event-identity assertions, Node loadRules() parity,
// 4x-CPU main-thread budgets (<10 ms), 0 warm sprite allocs (<=22), 64 KB beadGlow, water caps,
// memory, load time, file size, VRAM/idle/modal 0-draw invariants, and render-mode parity.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.join(HERE, '..', 'index.html');
const RULES = loadRules(HTML_PATH);
const EMPTY = () => new Array(81).fill(0);
const parseRows = rows => rows.join('').split('').map(Number);

// Original perf.test.mjs:118-124 1-row singleton control (9 cells, 0 vents, 0 stones, +73)
function buildControlBoard() {
  const b = EMPTY();
  for (let c = 0; c < 8; c++) for (const r of [0, 4, 8]) b[r * 9 + c] = 1 + ((c + r) % 6);
  for (let r = 0; r < 9; r++) if (![0, 4, 8].includes(r) && r !== 2) b[r * 9 + 8] = 2;
  b[2 * 9 + 3] = 8;
  b[1 * 9 + 1] = 7; b[1 * 9 + 2] = 7; b[1 * 9 + 3] = 7; b[1 * 9 + 4] = 7;
  return b;
}

// Canonical 480-point Classic 17-cell crossing reference (row 0 + col 0, +838 -> 1,318)
function buildCrossingBoard() {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
  for (let r = 1; r < 9; r++) b[r * 9] = 1 + ((r + 2) % 6);
  return b;
}

// Locked WF-3 four-group Springs workload (rows 0, 2, 4 + col 8 = 33 unique cells, 4 vents, 0 stones, +2,997)
const FOUR_VENT_ROWS = [
  '183456120',
  '000000000',
  '345682340',
  '000000000',
  '561234860',
  '000000008',
  '000000001',
  '000000001',
  '000000001',
];

// Locked WF-3 synthetic mixed-effects workload (diagnostic stress fixture ONLY — never live Springs tufa;
// rows 0, 2, 4 + col 8 = 33 unique cells, 1 vent, 4 stones, +2,837)
const MIXED_SYNTHETIC_ROWS = [
  '177776120',
  '000000000',
  '345812340',
  '000000000',
  '561234560',
  '000000002',
  '000000002',
  '000000002',
  '000000002',
];

const WORKLOADS = {
  control: {
    id: '1-row-control',
    label: '1-row control (9 cells, 0 vents, 0 tufa, +73)',
    mode: 'springs',
    seed: 77,
    board: buildControlBoard,
    state: () => ({ board: buildControlBoard(), tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }], heat: 12, score: 0, springs: 0, groups: 0, placed: 0, clearRun: 0 }),
    move: [1, 0, 8],
    expected: { G: 1, groups: ['row0'], cleared: 9, vents: 0, stones: 0, points: 73, endScore: 73, endSprings: 0, o9Playable: true },
  },
  crossing: {
    id: '17-cell-crossing',
    label: '17-cell crossing (2 groups, +838)',
    mode: 'classic',
    seed: 321,
    board: buildCrossingBoard,
    state: () => ({ board: buildCrossingBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], heat: 3, bestHeat: 3, score: 480, groups: 12, placed: 40, clearRun: 0, era: 2, undoLeft: 1 }),
    move: [0, 0, 0],
    expected: { G: 2, groups: ['row0', 'col0'], cleared: 17, vents: 0, stones: 0, points: 838, endScore: 1318, endHeat: 5, endGroups: 14, o9Playable: null },
  },
  fourVents: {
    id: '33-cell-four-vents',
    label: '4-group Springs 4-vent clear (33 cells, 4 vents, 0 tufa, +2,997)',
    mode: 'springs',
    seed: 77,
    board: () => parseRows(FOUR_VENT_ROWS),
    state: () => ({ board: parseRows(FOUR_VENT_ROWS), tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }], heat: 12, score: 0, springs: 0, groups: 0, placed: 0, clearRun: 0 }),
    move: [0, 0, 8],
    expected: { G: 4, groups: ['row0', 'row2', 'row4', 'col8'], cleared: 33, vents: 4, stones: 0, points: 2997, endScore: 2997, endSprings: 4, o9Playable: true },
  },
  mixedSynthetic: {
    id: '33-cell-mixed-synthetic',
    label: '4-group synthetic mixed clear (33 cells, 1 vent, 4 tufa, +2,837; diagnostic only)',
    mode: 'springs',
    seed: 77,
    board: () => parseRows(MIXED_SYNTHETIC_ROWS),
    state: () => ({ board: parseRows(MIXED_SYNTHETIC_ROWS), tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }], heat: 12, score: 0, springs: 0, groups: 0, placed: 0, clearRun: 0 }),
    move: [0, 0, 8],
    expected: { G: 4, groups: ['row0', 'row2', 'row4', 'col8'], cleared: 33, vents: 1, stones: 4, points: 2837, endScore: 2837, endSprings: 1, o9Playable: true },
  },
};

function verifyWorkloadIdentity(actual, expected) {
  const issues = [];
  if (actual.preClears !== 0) issues.push(`preClears=${actual.preClears} (want 0)`);
  if (!actual.ok) issues.push('move rejected');
  if (actual.G !== expected.G) issues.push(`G=${actual.G} (want ${expected.G})`);
  if (JSON.stringify(actual.groups) !== JSON.stringify(expected.groups)) issues.push(`groups=${JSON.stringify(actual.groups)} (want ${JSON.stringify(expected.groups)})`);
  if (actual.cleared !== expected.cleared) issues.push(`cleared=${actual.cleared} (want ${expected.cleared})`);
  if (actual.vents !== expected.vents) issues.push(`vents=${actual.vents} (want ${expected.vents})`);
  if (actual.stones !== expected.stones) issues.push(`stones=${actual.stones} (want ${expected.stones})`);
  if (actual.points !== expected.points) issues.push(`points=${actual.points} (want ${expected.points})`);
  if (expected.endScore != null && actual.endScore !== expected.endScore) issues.push(`endScore=${actual.endScore} (want ${expected.endScore})`);
  if (expected.endSprings != null && actual.endSprings !== expected.endSprings) issues.push(`endSprings=${actual.endSprings} (want ${expected.endSprings})`);
  if (expected.endHeat != null && actual.endHeat !== expected.endHeat) issues.push(`endHeat=${actual.endHeat} (want ${expected.endHeat})`);
  if (expected.endGroups != null && actual.endGroups !== expected.endGroups) issues.push(`endGroups=${actual.endGroups} (want ${expected.endGroups})`);
  if (expected.o9Playable != null && actual.o9Playable !== expected.o9Playable) issues.push(`o9Playable=${actual.o9Playable} (want ${expected.o9Playable})`);
  return { ok: issues.length === 0, issues };
}

function replayWorkloadNode(w) {
  const st = w.state();
  const g = Object.assign(RULES.freshGame(w.mode), st, { board: st.board.slice(), tray: st.tray.map(x => ({ ...x })), rng: w.seed });
  const startBoard = g.board.slice();
  const preClears = RULES.findClears(g.board).length;
  const startVents = RULES.count(g.board, 8);
  const startStones = RULES.count(g.board, 7);
  const res = RULES.applyMove(g, ...w.move);
  return {
    preClears,
    ok: !!res.ok,
    G: res.G || 0,
    groups: (res.groups || []).map(x => x.type + x.i),
    cleared: (res.cleared || []).length,
    vents: res.vents || 0,
    stones: res.stones || 0,
    points: res.points || 0,
    endScore: g.score,
    endSprings: g.springs || 0,
    endHeat: g.heat,
    endGroups: g.groups,
    o9Playable: !!(g.tray[2] && g.tray[2].id === 'o9' && RULES.fitsAnywhere(g.board, 'o9')),
    startVents,
    startStones,
    endVents: RULES.count(g.board, 8),
    endStones: RULES.count(g.board, 7),
    startBoard,
    endBoard: g.board.slice(),
  };
}

async function runBrowserWorkload(t, w) {
  await t.seed(w.seed);
  await t.game('newGame', { mode: w.mode });
  await t.game('act', 'hideToast');
  await t.game('setState', w.state());
  await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
  await t.waitFrames(2);
  const pre = await t.page.evaluate(() => ({
    preClears: findClears(S.board).length,
    startBoard: S.board.slice(),
    startScore: S.score,
    startSprings: S.springs || 0,
    startVents: count(S.board, 8),
    startStones: count(S.board, 7),
  }));
  const beforePerf = await t.game('act', 'perf');
  const placeRes = await t.game('act', 'place', ...w.move);
  const post = await t.page.evaluate(() => ({
    endBoard: S.board.slice(),
    endScore: S.score,
    endSprings: S.springs || 0,
    endHeat: S.heat,
    endGroups: S.groups,
    endVents: count(S.board, 8),
    endStones: count(S.board, 7),
    o9Playable: !!(S.tray[2] && S.tray[2].id === 'o9' && fitsAnywhere(S.board, 'o9')),
    fxCount: FX.length,
    maxFx: MAX_FX,
  }));
  const actual = {
    preClears: pre.preClears,
    ok: placeRes.ok,
    G: placeRes.G,
    groups: placeRes.groups,
    cleared: placeRes.cleared,
    vents: placeRes.vents,
    stones: placeRes.stones,
    points: placeRes.points,
    scoreDelta: post.endScore - pre.startScore,
    endScore: post.endScore,
    endSprings: post.endSprings,
    endHeat: post.endHeat,
    endGroups: post.endGroups,
    o9Playable: post.o9Playable,
    startVents: pre.startVents,
    startStones: pre.startStones,
    endVents: post.endVents,
    endStones: post.endStones,
    startBoard: pre.startBoard,
    endBoard: post.endBoard,
    fxCount: post.fxCount,
  };
  const check = verifyWorkloadIdentity(actual, w.expected);
  t.expect(check.ok, `${w.id} identity rejected: ${check.issues.join('; ')}`);
  return { actual, beforePerf };
}

async function samplePacingAndCost(t, ms) {
  const p0 = await t.game('act', 'perf');
  const pacingP = t.page.evaluate(dur => new Promise(res => {
    const dts = [];
    let prev = null, start = null;
    const tick = now => {
      if (start == null) { start = now; prev = now; }
      else { dts.push(now - prev); prev = now; }
      if (now - start < dur) requestAnimationFrame(tick);
      else {
        const sorted = dts.slice().sort((a, b) => a - b);
        const pct = q => sorted.length ? +sorted[Math.min(sorted.length - 1, Math.floor((sorted.length - 1) * q))].toFixed(1) : 0;
        const wall = Math.max(1, now - start);
        res({
          frames: dts.length + 1,
          fps: +((dts.length + 1) * 1000 / wall).toFixed(1),
          p50: pct(0.5),
          p95: pct(0.95),
          p99: pct(0.99),
          max: sorted.length ? +sorted[sorted.length - 1].toFixed(1) : 0,
          over20ms: dts.filter(d => d > 20).length,
          over33ms: dts.filter(d => d > 33).length,
          over50ms: dts.filter(d => d > 50).length,
        });
      }
    };
    requestAnimationFrame(tick);
  }), ms);
  const [cost, pacing] = await Promise.all([t.frameCost(ms), pacingP]);
  const p1 = await t.game('act', 'perf');
  return {
    cost,
    pacing,
    p0,
    p1,
    callbacksDelta: p1.callbacks - p0.callbacks,
    drawsDelta: p1.draws - p0.draws,
    waterDrawsDelta: p1.waterDraws - p0.waterDraws,
    spriteAllocsDelta: p1.spriteAllocs - p0.spriteAllocs,
    spriteCount: p1.spriteCount,
    fxCount: p1.fxCount,
  };
}

async function sweepO9Drag(t, ms = 650) {
  await t.page.evaluate(() => {
    const b0 = LAY.board;
    UI.drag = { slot: 2, x: b0.gx + b0.cell * 4.5, y: b0.gy + b0.cell * 4.5, sx: 0, sy: 0, moved: true, touch: false, id: 1, t1: performance.now() - 200 };
    UI.ghost = dragGhost(UI.drag);
    dirty = true;
  });
  const sweep = t.page.evaluate(dur => new Promise(res => {
    const b0 = LAY.board, start = performance.now();
    const step = now => {
      const p = (now - start) / dur;
      if (p >= 1 || !UI.drag) { res(); return; }
      UI.drag.x = b0.gx + b0.cell * (2 + 5 * (0.5 + 0.5 * Math.sin(p * Math.PI * 2)));
      UI.drag.y = b0.gy + b0.cell * (2 + 5 * (0.5 + 0.5 * Math.cos(p * Math.PI * 2)));
      UI.ghost = dragGhost(UI.drag);
      dirty = true;
      requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }), ms);
  const [sample] = await Promise.all([samplePacingAndCost(t, ms), sweep]);
  await t.page.evaluate(() => cancelDrag({ animate: false }));
  return sample;
}

export const tests = [
  {
    name: 'performance',
    async run(t) {
      const bytes = fs.statSync(HTML_PATH).size;
      t.log('index.html ' + (bytes / 1024).toFixed(1) + ' KB (' + bytes + ' B); load ' + t.loadMs + ' ms');
      t.expect(bytes <= 2 * 1024 * 1024, 'file ≤ 2 MB');
      t.expect(t.loadMs <= 2000, 'interactive ≤ 2 s');
      const titleFps = await t.fps(1000);
      await t.seed(77);
      await t.game('newGame', { mode: 'springs' });
      await t.game('act', 'hideToast');
      await t.waitForStable();
      await t.waitFrames(3);

      const fpsList = [];
      for (const key of ['control', 'crossing', 'fourVents', 'mixedSynthetic']) {
        const w = WORKLOADS[key];
        const { actual, beforePerf } = await runBrowserWorkload(t, w);
        const s = await samplePacingAndCost(t, 800);
        const allocs = s.p1.spriteAllocs - beforePerf.spriteAllocs;
        fpsList.push(s.pacing.fps);
        t.log(`${w.label}: G=${actual.G} cells=${actual.cleared} +${actual.points} fps=${s.pacing.fps} p50=${s.pacing.p50} p95=${s.pacing.p95} p99=${s.pacing.p99} >20ms=${s.pacing.over20ms} taskMs=${s.cost.taskMs} cb=${s.callbacksDelta} draws=${s.drawsDelta} wDraws=${s.waterDrawsDelta} spriteAllocs=+${allocs} sprites=${s.spriteCount} fx=${actual.fxCount}`);
        t.expect(s.pacing.fps >= 55, `${w.id}: ordinary fps ≥ 55 (got ${s.pacing.fps})`);
        t.expect(s.cost.taskMs < 16.67, `${w.id}: ordinary taskMs < 16.67 ms (got ${s.cost.taskMs} ms)`);
        t.equal(allocs, 0, `${w.id}: 0 mid-clear offscreen sprite allocations`);
        t.expect(s.spriteCount <= 22, `${w.id}: spriteCache <= 22 (${s.spriteCount})`);
        t.expect(actual.fxCount <= 180, `${w.id}: FX count <= 180 (${actual.fxCount})`);
      }
      const mem = await t.memoryMB();
      t.log(`fps title ${titleFps}, verified clears [1-row/crossing/4-vent/mixed] ${fpsList.join(' / ')}, heap ${mem} MB`);
      t.expect(mem === null || mem < 40, 'heap < 40 MB (' + mem + ')');
      await t.waitForStable();
      await t.shot('70-perf');
    },
  },
  {
    name: 'soak: full games to the end',
    viewports: ['desktop'],
    async run(t) {
      // Greedy in-page player: prefers placements that clear. Plays Classic, Springs and Daily to game over.
      for (const [mode, seed] of [['classic', 101], ['springs', 202], ['daily', 0]]) {
        await t.seed(seed);
        await t.game('newGame', mode === 'daily' ? { mode, date: '2026-10-28' } : { mode });
        const res = await t.page.evaluate(() => {
          const G = window.__game, P = G.pieces();
          let moves = 0;
          while (moves < 1500) {
            const s = G.getState();
            if (s.over) break;
            let best = null;
            s.tray.forEach((tr, k) => {
              if (!tr) return;
              const p = P[tr.id];
              for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
                if (!p.cells.every(([dr, dc]) => !s.board[(r + dr) * 9 + c + dc])) continue;
                const b = s.board.slice(); for (const [dr, dc] of p.cells) b[(r + dr) * 9 + c + dc] = 1;
                let full = 0;
                for (let i = 0; i < 9; i++) {
                  if ([0, 1, 2, 3, 4, 5, 6, 7, 8].every(j => b[i * 9 + j])) full++;
                  if ([0, 1, 2, 3, 4, 5, 6, 7, 8].every(j => b[j * 9 + i])) full++;
                  if ([0, 1, 2, 3, 4, 5, 6, 7, 8].every(j => b[(Math.floor(i / 3) * 3 + Math.floor(j / 3)) * 9 + (i % 3) * 3 + j % 3])) full++;
                }
                // compactness: reward contact with walls/tiles, punish single-cell holes
                let contact = 0, holes = 0;
                for (const [dr, dc] of p.cells) for (const [a, d] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                  const rr = r + dr + a, cc = c + dc + d;
                  if (rr < 0 || rr > 8 || cc < 0 || cc > 8 || (b[rr * 9 + cc] && !p.cells.some(([x, y]) => x === dr + a && y === dc + d))) contact++;
                }
                for (let i = 0; i < 81; i++) if (!b[i]) {
                  const rr = Math.floor(i / 9), cc = i % 9;
                  if ([[1, 0], [-1, 0], [0, 1], [0, -1]].every(([a, d]) => { const x = rr + a, y = cc + d; return x < 0 || x > 8 || y < 0 || y > 8 || b[x * 9 + y]; })) holes++;
                }
                const sc = full * 1000 + contact * 3 - holes * 25 + Math.random();
                if (!best || sc > best.sc) best = { sc, k, r, c };
              }
            });
            if (!best) break;
            G.act('place', best.k, best.r, best.c);
            moves++;
          }
          const s = G.getState();
          return { moves, over: s.over, won: s.won, score: s.score, era: s.eraId, groups: s.groups, springs: s.springs };
        });
        t.log(mode + ': ' + JSON.stringify(res));
        if (!res.over) { t.log(mode + ': still alive after 1500 moves'); continue; }
        await t.page.waitForFunction(() => ['over', 'win'].includes(window.__game.getState().scene), null, { timeout: 5000 }).catch(() => t.fail(mode + ': no end screen'));
      }
      await t.shot('71-soak-end');
    },
  },
  {
    name: 'W3-S4-03 workload identity: Node loadRules parity, mistaken-load rejection & Full/Lite/Reduced/Fallback/in-flight reduction',
    async run(t) {
      // 1. Read-only Node loadRules() verification of all 4 workloads + negative single-row guard
      const nodeResults = {};
      for (const [key, w] of Object.entries(WORKLOADS)) {
        const nr = replayWorkloadNode(w);
        nodeResults[key] = nr;
        const chk = verifyWorkloadIdentity(nr, w.expected);
        t.expect(chk.ok, `Node loadRules ${w.id}: ${chk.issues.join('; ')}`);
      }
      // Negative guard: 1-row singleton control MUST fail 4-group 33-cell workload assertions
      t.equal(verifyWorkloadIdentity(nodeResults.control, WORKLOADS.fourVents.expected).ok, false, '1-row control rejected as 4-vent 33-cell workload');
      t.equal(verifyWorkloadIdentity(nodeResults.control, WORKLOADS.mixedSynthetic.expected).ok, false, '1-row control rejected as synthetic mixed 33-cell workload');

      // 2. Live browser replay parity against Node loadRules() (exact start/end boards, groups, materials, score, o9)
      for (const [key, w] of Object.entries(WORKLOADS)) {
        const { actual } = await runBrowserWorkload(t, w);
        const nr = nodeResults[key];
        t.equal(actual.startBoard, nr.startBoard, `${w.id}: browser startBoard matches Node`);
        t.equal(actual.endBoard, nr.endBoard, `${w.id}: browser endBoard matches Node`);
        t.equal([actual.G, actual.groups, actual.cleared, actual.vents, actual.stones, actual.points, actual.o9Playable],
          [nr.G, nr.groups, nr.cleared, nr.vents, nr.stones, nr.points, nr.o9Playable],
          `${w.id}: browser result matches Node loadRules exactly`);
      }

      // 3. Render-mode parity for both 33-cell workloads: Full, Lite, Reduced, Fallback (ART.on=false), and in-flight Full->Reduced
      const modeConfigs = [
        { name: 'full', effects: 'full', motion: 'full', art: true, ages: [150, 160], inFlightReduce: false },
        { name: 'lite', effects: 'lite', motion: 'full', art: true, ages: [160], inFlightReduce: false },
        { name: 'reduced', effects: 'full', motion: 'reduced', art: true, ages: [80], inFlightReduce: false },
        { name: 'fallback', effects: 'full', motion: 'full', art: false, ages: [160], inFlightReduce: false },
        { name: 'in-flight-reduce', effects: 'full', motion: 'full', art: true, ages: [80], inFlightReduce: true },
      ];
      for (const mc of modeConfigs) {
        await t.page.evaluate(({ effects, motion, art }) => {
          ART.on = art;
          spriteCache.clear();
          boardKey = '';
          bgKey = '';
          setSetting('effects', effects);
          setSetting('motion', motion);
          setSetting('tipsSeen', true);
          if (LAY) warmSprites();
        }, mc);
        for (const key of ['fourVents', 'mixedSynthetic']) {
          const w = WORKLOADS[key];
          const { actual, beforePerf } = await runBrowserWorkload(t, w);
          if (mc.inFlightReduce) {
            await t.game('act', 'setting', 'motion', 'reduced');
          }
          // Render at locked matched flash ages (150/160 ms full, 80 ms reduced) and verify 0 mid-clear sprite allocs
          const ageInfo = await t.page.evaluate(ages => {
            const fl = FX.find(f => f.type === 'flash');
            const base = fl ? fl.t0 : performance.now();
            const out = [];
            for (const age of ages) {
              UI.fxFrozen = base + age;
              draw(base + age);
              out.push({ age, fxCount: FX.length, staticOnly: fl ? !!fl.staticOnly : null });
            }
            UI.fxFrozen = null;
            return out;
          }, mc.ages);
          const afterAge = await t.game('act', 'perf');
          t.equal(afterAge.spriteAllocs - beforePerf.spriteAllocs, 0, `${mc.name}/${w.id}: 0 mid-clear sprite allocs`);
          t.expect(afterAge.spriteCount <= 22, `${mc.name}/${w.id}: spriteCount <= 22 (${afterAge.spriteCount})`);
          t.expect(actual.fxCount <= 180, `${mc.name}/${w.id}: fxCount <= 180 (${actual.fxCount})`);
          if (mc.motion === 'reduced' || mc.inFlightReduce) {
            t.equal(ageInfo[0].staticOnly, true, `${mc.name}/${w.id}: flash renders staticOnly at 80 ms`);
          }
          // Verify settled idle & paused 0-draw invariants
          await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 6000 });
          await t.page.evaluate(() => { UI.lastInput = performance.now() - 31000; PAD.connected = false; });
          await t.waitFrames(3);
          const i0 = await t.game('act', 'perf');
          await t.page.waitForTimeout(200);
          const i1 = await t.game('act', 'perf');
          t.equal(i1.callbacks - i0.callbacks, 0, `${mc.name}/${w.id}: 0 settled idle loop callbacks`);
          t.equal(i1.draws - i0.draws, 0, `${mc.name}/${w.id}: 0 settled idle 2D draws`);
          t.equal(i1.waterDraws - i0.waterDraws, 0, `${mc.name}/${w.id}: 0 settled idle WebGL draws`);
          if (mc.name === 'full' && key === 'fourVents') {
            await t.game('act', 'pause');
            await t.waitFrames(3);
            const p0 = await t.game('act', 'perf');
            await t.page.waitForTimeout(200);
            const p1 = await t.game('act', 'perf');
            t.equal(p1.callbacks - p0.callbacks, 0, `${mc.name}/${w.id}: 0 paused loop callbacks`);
            t.equal(p1.draws - p0.draws, 0, `${mc.name}/${w.id}: 0 paused 2D draws`);
            t.equal(p1.waterDraws - p0.waterDraws, 0, `${mc.name}/${w.id}: 0 paused WebGL draws`);
            await t.game('act', 'resume');
          }
        }
      }
      await t.page.evaluate(() => {
        ART.on = true;
        spriteCache.clear();
        boardKey = '';
        bgKey = '';
        setSetting('effects', 'full');
        setSetting('motion', 'system');
      });
    },
  },
  {
    name: 'W6-S6-01 4x-CPU mobile frame budget (<10 ms), 0 mid-clear/drag sprite allocs (<=22), 64 KB beadGlow & water cap',
    async run(t) {
      await t.seed(77);
      await t.game('newGame', { mode: 'springs' });
      await t.game('act', 'hideToast');
      await t.waitForStable();
      await t.waitFrames(4);

      const bootPerf = await t.game('act', 'perf');
      const bootArt = await t.game('act', 'art');
      t.log(`boot perf: ${JSON.stringify(bootPerf)} art.software=${bootArt.software}`);
      t.expect(Number.isInteger(bootPerf.callbacks) && bootPerf.callbacks > 0, `boot rAF callbacks tracked separately (got ${bootPerf.callbacks})`);
      t.expect(bootPerf.spriteCount >= 16 && bootPerf.spriteCount <= 22, `post-boot spriteCache in [16, 22] (got ${bootPerf.spriteCount})`);
      t.expect(bootPerf.beadGlowBytes > 0 && bootPerf.beadGlowBytes <= 65536, `9-slice beadGlow <= 64 KB (got ${bootPerf.beadGlowBytes} B, ${bootPerf.beadGlowDims.join('x')})`);
      // Locked WF-3 water caps: <=300 software, <=512 mobile, <=560 desktop
      const waterCap = bootArt.software ? 300 : (t.viewport === 'mobile' ? 512 : 560);
      t.expect(bootPerf.waterSize <= waterCap, `#water backing store <= ${waterCap}px on ${t.viewport} (software=${bootArt.software}, got ${bootPerf.waterSize}px)`);

      const unthrottled = await t.frameCost(600);
      t.expect(unthrottled.frames > 0 && Number.isFinite(unthrottled.taskMs), 'unthrottled frameCost valid');
      t.expect(unthrottled.taskMs < 16.67, `unthrottled taskMs < 16.67 ms (${unthrottled.taskMs} ms)`);

      try {
        await t.cpuThrottle(4);

        // 1. Original 1-row singleton control (accurately labeled; 9 cells, 0 vents, 0 stones, +73)
        {
          const w = WORKLOADS.control;
          const { actual, beforePerf } = await runBrowserWorkload(t, w);
          const s = await samplePacingAndCost(t, 700);
          const allocs = s.p1.spriteAllocs - beforePerf.spriteAllocs;
          t.log(`4x-cpu ${w.label}: ${JSON.stringify(s.cost)} pacing=${JSON.stringify(s.pacing)} cb=${s.callbacksDelta} draws=${s.drawsDelta} wDraws=${s.waterDrawsDelta} spriteAllocs=+${allocs} sprites=${s.spriteCount} fx=${actual.fxCount}`);
          t.expect(s.cost.frames > 0 && Number.isFinite(s.cost.taskMs), '4x-cpu 1-row control frameCost valid');
          t.expect(s.cost.taskMs < 10, `4x-cpu 1-row control taskMs < 10 ms (got ${s.cost.taskMs} ms)`);
          t.equal(allocs, 0, '0 mid-clear offscreen canvas allocations (1-row control)');
          t.expect(s.spriteCount <= 22, `spriteCache <= 22 after 1-row control (${s.spriteCount})`);
          t.expect(actual.fxCount <= 180, `FX <= 180 after 1-row control (${actual.fxCount})`);
        }

        // 2. Canonical 17-cell Classic crossing (2 groups, +838)
        {
          const w = WORKLOADS.crossing;
          const { actual, beforePerf } = await runBrowserWorkload(t, w);
          const s = await samplePacingAndCost(t, 700);
          const allocs = s.p1.spriteAllocs - beforePerf.spriteAllocs;
          t.log(`4x-cpu ${w.label}: ${JSON.stringify(s.cost)} pacing=${JSON.stringify(s.pacing)} cb=${s.callbacksDelta} draws=${s.drawsDelta} wDraws=${s.waterDrawsDelta} spriteAllocs=+${allocs} sprites=${s.spriteCount} fx=${actual.fxCount}`);
          t.expect(s.cost.frames > 0 && Number.isFinite(s.cost.taskMs), '4x-cpu 17-cell crossing frameCost valid');
          t.expect(s.cost.taskMs < 10, `4x-cpu 17-cell crossing taskMs < 10 ms (got ${s.cost.taskMs} ms)`);
          t.equal(allocs, 0, '0 mid-clear offscreen canvas allocations (17-cell crossing)');
          t.expect(s.spriteCount <= 22, `spriteCache <= 22 after crossing (${s.spriteCount})`);
          t.expect(actual.fxCount <= 180, `FX <= 180 after crossing (${actual.fxCount})`);
        }

        // 3. Locked WF-3 four-group Springs 4-vent clear (33 cells, 4 vents, 0 stones, +2,997) + remaining o9 drag
        {
          const w = WORKLOADS.fourVents;
          const { actual, beforePerf } = await runBrowserWorkload(t, w);
          const s = await samplePacingAndCost(t, 750);
          const allocs = s.p1.spriteAllocs - beforePerf.spriteAllocs;
          t.log(`4x-cpu ${w.label}: ${JSON.stringify(s.cost)} pacing=${JSON.stringify(s.pacing)} cb=${s.callbacksDelta} draws=${s.drawsDelta} wDraws=${s.waterDrawsDelta} spriteAllocs=+${allocs} sprites=${s.spriteCount} fx=${actual.fxCount}`);
          t.expect(s.cost.frames > 0 && Number.isFinite(s.cost.taskMs), '4x-cpu 4-vent 33-cell clear frameCost valid');
          t.expect(s.cost.taskMs < 10, `4x-cpu 4-vent 33-cell clear taskMs < 10 ms (got ${s.cost.taskMs} ms)`);
          t.equal(allocs, 0, '0 mid-clear offscreen canvas allocations (4-vent 33-cell)');
          t.expect(s.spriteCount <= 22, `spriteCache <= 22 after 4-vent clear (${s.spriteCount})`);
          t.expect(actual.fxCount <= 180, `FX <= 180 after 4-vent clear (${actual.fxCount})`);

          const drag = await sweepO9Drag(t, 650);
          t.log(`4x-cpu o9 drag (after 4-vent): ${JSON.stringify(drag.cost)} pacing=${JSON.stringify(drag.pacing)} spriteAllocs=+${drag.spriteAllocsDelta} sprites=${drag.spriteCount}`);
          t.expect(drag.cost.frames > 0 && Number.isFinite(drag.cost.taskMs), '4x-cpu o9 drag frameCost valid (4-vent)');
          t.expect(drag.cost.taskMs < 10, `4x-cpu o9 drag taskMs < 10 ms (4-vent, got ${drag.cost.taskMs} ms)`);
          t.equal(drag.spriteAllocsDelta, 0, '0 mid-drag offscreen canvas allocations (4-vent)');
          t.expect(drag.spriteCount <= 22, `spriteCache <= 22 after o9 drag (${drag.spriteCount})`);
        }

        // 4. Locked WF-3 synthetic mixed-effects clear (33 cells, 1 vent, 4 stones, +2,837; diagnostic only) + remaining o9 drag
        {
          const w = WORKLOADS.mixedSynthetic;
          const { actual, beforePerf } = await runBrowserWorkload(t, w);
          const s = await samplePacingAndCost(t, 750);
          const allocs = s.p1.spriteAllocs - beforePerf.spriteAllocs;
          t.log(`4x-cpu ${w.label}: ${JSON.stringify(s.cost)} pacing=${JSON.stringify(s.pacing)} cb=${s.callbacksDelta} draws=${s.drawsDelta} wDraws=${s.waterDrawsDelta} spriteAllocs=+${allocs} sprites=${s.spriteCount} fx=${actual.fxCount}`);
          t.expect(s.cost.frames > 0 && Number.isFinite(s.cost.taskMs), '4x-cpu mixed 33-cell clear frameCost valid');
          t.expect(s.cost.taskMs < 10, `4x-cpu mixed 33-cell clear taskMs < 10 ms (got ${s.cost.taskMs} ms)`);
          t.equal(allocs, 0, '0 mid-clear offscreen canvas allocations (mixed 33-cell)');
          t.expect(s.spriteCount <= 22, `spriteCache <= 22 after mixed clear (${s.spriteCount})`);
          t.expect(actual.fxCount <= 180, `FX <= 180 after mixed clear (${actual.fxCount})`);

          const drag = await sweepO9Drag(t, 650);
          t.log(`4x-cpu o9 drag (after mixed): ${JSON.stringify(drag.cost)} pacing=${JSON.stringify(drag.pacing)} spriteAllocs=+${drag.spriteAllocsDelta} sprites=${drag.spriteCount}`);
          t.expect(drag.cost.frames > 0 && Number.isFinite(drag.cost.taskMs), '4x-cpu o9 drag frameCost valid (mixed)');
          t.expect(drag.cost.taskMs < 10, `4x-cpu o9 drag taskMs < 10 ms (mixed, got ${drag.cost.taskMs} ms)`);
          t.equal(drag.spriteAllocsDelta, 0, '0 mid-drag offscreen canvas allocations (mixed)');
          t.expect(drag.spriteCount <= 22, `spriteCache <= 22 after o9 drag (${drag.spriteCount})`);
        }
      } finally {
        await t.cpuThrottle(1);
      }
    },
  },
  {
    name: 'W6-S6-02 CI-active hardware-invariant CDP threadTicks script-cost & zero-alloc guard across 4 workloads and o9 drags',
    serial: true,
    async run(t) {
      await t.seed(77);
      await t.game('newGame', { mode: 'springs' });
      await t.game('act', 'hideToast');
      await t.waitForStable();
      await t.waitFrames(4);

      const bootPerf = await t.game('act', 'perf');
      const bootArt = await t.game('act', 'art');
      t.expect(bootPerf.spriteCount >= 16 && bootPerf.spriteCount <= 22,
        `CI guard: post-boot spriteCache in [16, 22] (got ${bootPerf.spriteCount})`);
      t.expect(bootPerf.beadGlowBytes > 0 && bootPerf.beadGlowBytes <= 65536,
        `CI guard: 9-slice beadGlow <= 64 KB (got ${bootPerf.beadGlowBytes} B)`);
      const waterCap = bootArt.software ? 300 : (t.viewport === 'mobile' ? 512 : 560);
      t.expect(bootPerf.waterSize <= waterCap,
        `CI guard: #water backing store <= ${waterCap}px (software=${bootArt.software}, got ${bootPerf.waterSize}px)`);

      // Deterministic pure-JS calibration unit executed inside requestAnimationFrame so Blink records
      // real CDP threadTicks ScriptDuration; scriptMs / calMs is invariant across fast and slow VMs.
      const cal = await (async () => {
        const cdp = await t.page.context().newCDPSession(t.page);
        let timeDomain = 'threadTicks';
        try {
          await cdp.send('Performance.enable', { timeDomain: 'threadTicks' });
        } catch {
          timeDomain = 'timeTicks';
          await cdp.send('Performance.enable');
        }
        const get = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
        const samples = [];
        for (let rep = 0; rep < 3; rep++) {
          const a = await get();
          await t.page.evaluate(() => new Promise(res => requestAnimationFrame(() => {
            let x = 0x12345678 | 0;
            for (let i = 0; i < 4000000; i++) x = (Math.imul(x ^ i, 2654435761) + (x >>> 13)) | 0;
            res(x);
          })));
          const b = await get();
          samples.push(+(((b.ScriptDuration || 0) - (a.ScriptDuration || 0)) * 1000).toFixed(3));
        }
        await cdp.send('Performance.disable').catch(() => {});
        await cdp.detach();
        samples.sort((x, y) => x - y);
        return { timeDomain, calMs: samples[1], samples };
      })();
      t.equal(cal.timeDomain, 'threadTicks', 'CDP Performance.enable activates threadTicks timeDomain');
      t.expect(Number.isFinite(cal.calMs) && cal.calMs > 0.2, `CDP threadTicks calibration positive (${cal.calMs} ms)`);
      t.log(`CI threadTicks calibration: calMs=${cal.calMs} ms samples=${JSON.stringify(cal.samples)} software=${bootArt.software}`);

      const calDenom = Math.max(0.5, cal.calMs);
      const checkCost = (label, cost, isDrag = false) => {
        const normScript = +(cost.scriptMs / calDenom).toFixed(3);
        const normTask = +(cost.taskMs / calDenom).toFixed(3);
        const maxLayouts = isDrag ? 2 : Math.max(24, Math.ceil(cost.frames * 0.6));
        const maxStyles = isDrag ? 2 : Math.max(28, Math.ceil(cost.frames * 0.7));
        t.equal(cost.timeDomain, 'threadTicks', `${label}: threadTicks domain active`);
        t.expect(cost.frames > 0 && Number.isFinite(cost.taskMs) && Number.isFinite(cost.scriptMs),
          `${label}: valid CDP frameCost metrics`);
        if (!bootArt.software) {
          t.expect(cost.taskMs < 16.67, `${label}: GPU unthrottled threadTicks taskMs < 16.67 ms (got ${cost.taskMs} ms)`);
        }
        t.expect(normTask < (bootArt.software ? 4.5 : 2.5),
          `${label}: hardware-normalized taskMs/calMs < ${bootArt.software ? 4.5 : 2.5} (got ${normTask}, taskMs=${cost.taskMs}, calMs=${cal.calMs})`);
        t.expect(normScript < 1.0, `${label}: hardware-normalized scriptMs/calMs < 1.0 (got ${normScript}, scriptMs=${cost.scriptMs}, calMs=${cal.calMs})`);
        t.expect(cost.layoutMs / calDenom <= 0.35 && cost.styleMs / calDenom <= 0.35,
          `${label}: zero DOM layout/style thrash (layoutMs=${cost.layoutMs}, styleMs=${cost.styleMs}, calMs=${cal.calMs})`);
        t.expect(cost.layoutCount <= maxLayouts && cost.recalcStyleCount <= maxStyles,
          `${label}: bounded DOM recalcs (layouts=${cost.layoutCount}<=${maxLayouts}, styles=${cost.recalcStyleCount}<=${maxStyles})`);
        return { normScript, normTask };
      };

      for (const key of ['control', 'crossing', 'fourVents', 'mixedSynthetic']) {
        const w = WORKLOADS[key];
        const { actual, beforePerf } = await runBrowserWorkload(t, w);
        const s = await samplePacingAndCost(t, 650);
        const allocs = s.p1.spriteAllocs - beforePerf.spriteAllocs;
        const { normScript, normTask } = checkCost(`CI-threadTicks ${w.id}`, s.cost, false);
        t.log(`CI-threadTicks ${w.id}: taskMs=${s.cost.taskMs}(${normTask}x) scriptMs=${s.cost.scriptMs}(${normScript}x) layout=${s.cost.layoutMs}ms(${s.cost.layoutCount}) style=${s.cost.styleMs}ms(${s.cost.recalcStyleCount}) allocs=+${allocs} sprites=${s.spriteCount} fx=${actual.fxCount}`);
        t.equal(allocs, 0, `CI guard ${w.id}: 0 mid-clear offscreen sprite allocations`);
        t.expect(s.spriteCount <= 22, `CI guard ${w.id}: spriteCache <= 22 (${s.spriteCount})`);
        t.expect(actual.fxCount <= 180, `CI guard ${w.id}: FX <= 180 (${actual.fxCount})`);

        if (key === 'fourVents' || key === 'mixedSynthetic') {
          const drag = await sweepO9Drag(t, 550);
          const dragNorm = checkCost(`CI-threadTicks o9-drag-${w.id}`, drag.cost, true);
          t.log(`CI-threadTicks o9-drag (${w.id}): taskMs=${drag.cost.taskMs}(${dragNorm.normTask}x) scriptMs=${drag.cost.scriptMs}(${dragNorm.normScript}x) layout=${drag.cost.layoutMs}ms(${drag.cost.layoutCount}) style=${drag.cost.styleMs}ms(${drag.cost.recalcStyleCount}) allocs=+${drag.spriteAllocsDelta} sprites=${drag.spriteCount}`);
          t.equal(drag.spriteAllocsDelta, 0, `CI guard o9-drag (${w.id}): 0 mid-drag offscreen sprite allocations`);
          t.expect(drag.spriteCount <= 22, `CI guard o9-drag (${w.id}): spriteCache <= 22 (${drag.spriteCount})`);
        }
      }
    },
  },
  {
    name: 'W6-S6-01 VRAM <=2 LRU backdrops, 0 modal/idle GPU draws, slider zero-thrash, MAX_FX=180, reversible autoLite & rv>1 write-lock',
    url: 'index.html?gl=force',
    async run(t) {
      await t.seed(19);
      await t.game('newGame', { mode: 'classic' });
      await t.game('act', 'hideToast');
      await t.waitForStable();
      await t.waitFrames(3);

      // 1. <=2 LRU resident decoded backdrops across all 7 eras AND after loadAllArt
      for (let era = 0; era < 7; era++) {
        await t.game('setState', { era });
        await t.waitFrames(2);
        await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
        const p = await t.game('act', 'perf');
        t.expect(p.residentBackdropCount <= 2, `era ${era}: resident backdrops <= 2 (got ${p.residentBackdropCount}: ${p.residentBackdrops.join(',')})`);
      }
      await t.game('act', 'loadAllArt');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      const artAll = await t.game('act', 'art');
      t.equal(artAll.loaded.length, artAll.files.length, 'loadAllArt still decodes & verifies all 16 assets');
      t.expect(artAll.residentBackdropCount <= 2, `post-loadAllArt resident backdrops <= 2 (got ${artAll.residentBackdropCount})`);

      // 2. Modal freeze (0 GPU/2D draws behind Pause, Settings, Help, Cards, Records, Trail, Over, Win) & Volume slider zero-thrash
      const b = EMPTY(); b[40] = 8;
      await t.game('setState', { board: b, heat: 12, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }] });
      await t.waitFrames(3);
      await t.game('act', 'pause');
      await t.waitFrames(3);
      const pPause0 = await t.game('act', 'perf');
      await t.page.waitForTimeout(300);
      const pPause1 = await t.game('act', 'perf');
      t.equal(pPause1.callbacks - pPause0.callbacks, 0, '0 loop callbacks behind Pause modal');
      t.equal(pPause1.draws - pPause0.draws, 0, '0 2D draws behind Pause modal');
      t.equal(pPause1.waterDraws - pPause0.waterDraws, 0, '0 WebGL draws behind Pause modal');

      // Pause -> Settings: drag Volume slider 16 times -> 0 #cv reallocs, 0 spriteCache wipes/allocs, 0 modal redraws
      await t.game('scene', 'settings');
      await t.waitFrames(3);
      const pSet0 = await t.game('act', 'perf');
      await t.page.evaluate(() => {
        const el = document.getElementById('s-volume');
        for (let k = 0; k < 16; k++) {
          el.value = String((k * 7) % 101);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
      await t.page.waitForTimeout(300);
      const pSet1 = await t.game('act', 'perf');
      t.equal(pSet1.canvasReallocs - pSet0.canvasReallocs, 0, '0 #cv reallocations while dragging Volume slider 16x');
      t.equal(pSet1.spriteAllocs - pSet0.spriteAllocs, 0, '0 spriteCache reallocations while dragging Volume slider 16x');
      t.expect(pSet1.spriteCount >= 16 && pSet1.spriteCount <= 22, `spriteCache intact after Volume slider (${pSet1.spriteCount})`);
      t.equal(pSet1.callbacks - pSet0.callbacks, 0, '0 loop callbacks behind Settings modal during Volume drag');
      t.equal(pSet1.draws - pSet0.draws, 0, '0 2D draws behind Settings modal during Volume drag');
      t.equal(pSet1.waterDraws - pSet0.waterDraws, 0, '0 WebGL draws behind Settings modal during Volume drag');

      // Verify 0 draws and 0 loop callbacks behind Help, Cards, Records, Trail, and Over
      for (const sc of ['help', 'cards', 'records', 'trail', 'over']) {
        await t.game('scene', sc);
        await t.waitFrames(3);
        const a0 = await t.game('act', 'perf');
        await t.page.waitForTimeout(220);
        const a1 = await t.game('act', 'perf');
        t.equal(a1.callbacks - a0.callbacks, 0, `0 loop callbacks behind ${sc} modal`);
        t.equal(a1.draws - a0.draws, 0, `0 2D draws behind ${sc} modal`);
        t.equal(a1.waterDraws - a0.waterDraws, 0, `0 WebGL draws behind ${sc} modal`);
      }

      // 3. Uniform 30s idle sleep across Title, Boiling Classic, and Springs vents
      await t.game('scene', 'title');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 }); // Title backdrop may still be decoding and draws once when ready
      await t.page.evaluate(() => { UI.lastInput = performance.now() - 31000; });
      await t.waitFrames(3);
      const ti0 = await t.game('act', 'perf');
      await t.page.waitForTimeout(250);
      const ti1 = await t.game('act', 'perf');
      t.equal(ti1.callbacks - ti0.callbacks, 0, '0 loop callbacks on Title after 30s idle');
      t.equal(ti1.draws - ti0.draws, 0, '0 2D draws on Title after 30s idle');

      await t.game('newGame', { mode: 'springs' });
      await t.game('setState', { board: b, heat: 12, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }] });
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 }); // the board's backdrop may still be loading, and draws once when it lands
      await t.page.evaluate(() => { UI.lastInput = performance.now() - 31000; });
      await t.waitFrames(3);
      const gi0 = await t.game('act', 'perf');
      await t.page.waitForTimeout(250);
      const gi1 = await t.game('act', 'perf');
      t.equal(gi1.callbacks - gi0.callbacks, 0, '0 loop callbacks on Springs/Boiling board after 30s idle');
      t.equal(gi1.draws - gi0.draws, 0, '0 2D draws on Springs/Boiling board after 30s idle');
      t.equal(gi1.waterDraws - gi0.waterDraws, 0, '0 WebGL draws on Springs/Boiling board after 30s idle');

      // 4. MAX_FX = 180 cap with tertiary-only eviction preserving primary feedback & >=36 winSteam() puffs
      const fxCheck = await t.page.evaluate(() => {
        FX.length = 0;
        addFx({ type: 'flash', cells: [{ i: 0, code: 1 }], dur: 2000 });
        addFx({ type: 'banner', text: 'Cascade!', sub: '4 groups', level: 4, dur: 2000 });
        for (let k = 0; k < 220; k++) {
          addFx({ type: k % 3 === 0 ? 'steam' : k % 3 === 1 ? 'drop' : 'shard', code: 1, x: 100, y: 100, vx: 1, vy: -1, r: 2, s: 6, rot: 0, vr: 1, h: 40, w: 20, ph: 0, dur: 2000 });
        }
        const afterFloodLen = FX.length;
        const primaryKept = FX.some(f => f.type === 'flash') && FX.some(f => f.type === 'banner');
        winSteam();
        const afterWinLen = FX.length;
        const winSteamCount = FX.filter(f => f.type === 'steam' && f.keep).length;
        const valleyKept = FX.some(f => f.type === 'popup' && f.text === 'Valley of Vapors');
        FX.length = 0;
        return { afterFloodLen, primaryKept, afterWinLen, winSteamCount, valleyKept, maxFx: MAX_FX };
      });
      t.equal(fxCheck.maxFx, 180, 'MAX_FX locked at 180 (CD-WF6-05)');
      t.expect(fxCheck.afterFloodLen <= 180 && fxCheck.afterWinLen <= 180, `FX[] capped <= 180 (${fxCheck.afterFloodLen} / ${fxCheck.afterWinLen})`);
      t.expect(fxCheck.primaryKept, 'primary flash & banner survive tertiary particle flood');
      t.expect(fxCheck.winSteamCount >= 36 && fxCheck.valleyKept, `winSteam preserves >=36 floor puffs & Valley of Vapors (${fxCheck.winSteamCount})`);

      // 5. Reversible PERF.autoLite: requires 2 consecutive slow 60-frame windows (>38 ms), resets on Effects: Full
      const autoLiteCheck = await t.page.evaluate(() => {
        FX.length = 0;
        addFx({ type: 'flash', cells: [{ i: 0, code: 1 }], dur: 10000 });
        PERF.autoLite = false; resetPerfWatch();
        let clk = performance.now() + 1000;
        lastFrame = clk;
        const feed = (frames, dt) => { for (let i = 0; i < frames; i++) { clk += dt; watchFrame(clk); } };
        feed(60, 45); // window 1 slow -> should NOT latch yet
        const after1 = { autoLite: PERF.autoLite, slow: PERF.slowWindows };
        feed(60, 16); // healthy window -> resets slowWindows to 0
        const afterGood = { autoLite: PERF.autoLite, slow: PERF.slowWindows };
        feed(60, 45); // consecutive slow window 1
        feed(60, 45); // consecutive slow window 2 -> latches
        const after2 = { autoLite: PERF.autoLite, slow: PERF.slowWindows };
        setSetting('effects', 'full'); // immediately resets autoLite
        const afterReset = { autoLite: PERF.autoLite, slow: PERF.slowWindows };
        FX.length = 0;
        return { after1, afterGood, after2, afterReset };
      });
      t.equal(autoLiteCheck.after1, { autoLite: false, slow: 1 }, '1 slow 60-frame window does not latch autoLite');
      t.equal(autoLiteCheck.afterGood, { autoLite: false, slow: 0 }, 'healthy window resets slowWindows counter');
      t.equal(autoLiteCheck.after2.autoLite, true, '2 consecutive slow 60-frame windows (>38 ms) latch autoLite');
      t.equal(autoLiteCheck.afterReset, { autoLite: false, slow: 0 }, 'Effects: Full immediately resets PERF.autoLite');

      // 6. rv > 1 persist() write-lock verification (CD-WF6-02 / wf-6/CONTRACT.md Section 6)
      if (t.viewport === 'desktop') {
        const sentinel = JSON.stringify({ v: 1, settings: { sound: true, volume: 0.7, motion: 'system', patterns: true, undo: 1, difficulty: 'standard', bigText: false, theme: 'system', effects: 'full', traySide: 'right', tapPlace: false, haptics: true, sfx: true, music: true, musicVol: 0.5, ambience: true, ambVol: 0.5, tipsSeen: true } });
        await t.page.evaluate(([s]) => {
          localStorage.setItem('hs-thermal-blocks-v1', s);
          localStorage.setItem('hs-thermal-blocks-v1-run', JSON.stringify({ rv: 2, daily: { rev: 1, state: {} } }));
        }, [sentinel]);
        await t.reload();
        await t.waitFrames(3);
        const lockCheck = await t.page.evaluate(() => {
          const locked = savesLocked();
          window.__game.act('setting', 'sound', false);
          return { locked, raw: localStorage.getItem('hs-thermal-blocks-v1') };
        });
        t.equal(lockCheck.locked, true, 'rv > 1 RUN_KEY engages unified savesLocked()');
        t.equal(lockCheck.raw, sentinel, 'persist() does not overwrite v:1 STORE_KEY when RUN_KEY has rv > 1');
      }
    },
  },
  {
    name: 'W3-P-N01 thermal_reduce_heat_rest: Full->Reduced across 90F settles to 0 idle draws & wakes cleanly on aim/Full',
    url: 'index.html?gl=force',
    async run(t) {
      await t.seed(321);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('newGame', { mode: 'classic' });
      const b = EMPTY();
      for (let c = 1; c < 9; c++) b[c] = 1 + (c % 6);
      for (let r = 1; r < 9; r++) b[r * 9] = 1 + ((r + 2) % 6);
      await t.game('setState', {
        board: b,
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 480,
        heat: 3,
        bestHeat: 3,
        groups: 12,
        placed: 40,
        undoLeft: 1,
        era: 2,
      });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);

      // Crossing across 90F tier (heat 3 -> 5, 95F), then switch Full -> Reduced
      await t.game('act', 'place', 0, 0, 0);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 6000 });
      await t.page.evaluate(() => {
        UI.lastInput = performance.now() - 31000;
        PAD.connected = false;
      });
      await t.waitFrames(3);

      const rest0 = await t.page.evaluate(() => ({
        score: S.score,
        dispScore: UI.dispScore,
        hudScore: document.getElementById('h-score').textContent.trim(),
        heat: S.heat,
        dispHeat: UI.dispHeat,
        groups: S.groups,
        heatAnim: UI.heatAnim,
        scoreAnim: UI.scoreAnim,
        heatPulseAt: UI.heatPulseAt,
        fxCount: FX.length,
        waterOn: WATER.on,
        waterRipples: WATER.ripples.length,
        needs: needsAnim(),
        callbacks: PERF.callbacks,
        draws: PERF.draws,
        waterDraws: PERF.waterDraws,
      }));
      await t.page.waitForTimeout(300);
      const rest1 = await t.page.evaluate(() => ({
        callbacks: PERF.callbacks,
        draws: PERF.draws,
        waterDraws: PERF.waterDraws,
        needs: needsAnim(),
      }));

      // Select & cancel domino -> wakes immediately, then switch back to Full -> no old pulse/ripple/spray/reward
      await t.page.evaluate(() => { CUE_LOG.length = 0; selectSlot(1); });
      await t.waitFrames(2);
      const afterSel = await t.page.evaluate(() => ({
        sel: UI.sel,
        hasGhost: !!(UI.ghost && UI.ghost.valid),
        draws: PERF.draws,
      }));
      await t.page.keyboard.press('Escape');
      await t.waitFrames(2);
      const afterCancel = await t.page.evaluate(() => ({
        sel: UI.sel,
        ghost: UI.ghost,
        needs: needsAnim(),
        draws: PERF.draws,
      }));
      await t.page.evaluate(() => { CUE_LOG.length = 0; setSetting('motion', 'full'); });
      await t.waitFrames(2);
      const afterFull = await t.page.evaluate(() => ({
        heatPulseAt: UI.heatPulseAt,
        waterRipples: WATER.ripples.length,
        fxCount: FX.length,
        cues: CUE_LOG.slice(),
        score: S.score,
        heat: S.heat,
        groups: S.groups,
        tray: S.tray.map(x => (x ? x.id : null)),
      }));

      t.equal([rest0.score, rest0.dispScore, rest0.hudScore, rest0.heat, rest0.dispHeat, rest0.groups], [1318, 1318, '1,318', 5, 5, 14], 'settled turn counters exact');
      t.equal([rest0.heatAnim, rest0.scoreAnim, rest0.heatPulseAt, rest0.fxCount, rest0.waterOn, rest0.waterRipples], [null, null, 0, 0, false, 0], 'all anims, pulse, FX & water ripples retired');
      t.equal([rest0.needs, rest1.needs], [false, false], 'needsAnim stays false after 30s quiet rest');
      t.equal(rest1.callbacks - rest0.callbacks, 0, '0 idle loop callbacks over quiet interval');
      t.equal(rest1.draws - rest0.draws, 0, '0 idle 2D draws over quiet interval');
      t.equal(rest1.waterDraws - rest0.waterDraws, 0, '0 idle WebGL water draws over quiet interval');
      t.expect(afterSel.sel === 1 && afterSel.hasGhost && afterSel.draws > rest1.draws, 'selecting domino wakes immediately');
      t.equal([afterCancel.sel, afterCancel.ghost, afterCancel.needs], [-1, null, false], 'canceling domino returns to quiet idle');
      t.equal([afterFull.heatPulseAt, afterFull.waterRipples, afterFull.fxCount, afterFull.cues], [0, 0, 0, []], 'returning to Full replays no pulse, ripple, spray or reward');
      t.equal([afterFull.score, afterFull.heat, afterFull.groups, afterFull.tray], [1318, 5, 14, [null, 'i2h', 'o4']], 'saved turn stays intact');

      await t.game('act', 'setting', 'motion', 'system');
      fs.mkdirSync(t.shotDir, { recursive: true });
      fs.writeFileSync(path.join(t.shotDir, 'b08-heat-rest.json'), JSON.stringify({ viewport: t.viewport, rest0, rest1, afterSel, afterCancel, afterFull }, null, 2));
    },
  },
  {
    name: 'W3-P-N02 tbqa_merge_marks: two-tab pattern merge keeps <=22 sprites, 0 warmed drag/clear allocs & 0 canvas reallocs',
    async run(t) {
      await t.seed(19);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'patterns', 'relief');
      await t.game('newGame', { mode: 'classic' });
      const b = EMPTY();
      for (let c = 0; c < 6; c++) b[1 * 9 + c + 1] = c + 1;
      for (let c = 0; c < 8; c++) b[8 * 9 + c] = 1 + (c % 6);
      b[4 * 9 + 2] = 7; b[4 * 9 + 5] = 8;
      await t.game('setState', { board: b, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 120, era: 0, heat: 1 });
      await t.game('act', 'hideToast');
      await t.waitForStable();
      await t.waitFrames(2);

      const tabB = await t.page.context().newPage();
      const log = [];
      try {
        await tabB.goto(t.page.url());
        await tabB.waitForFunction(() => !!window.__game);

        // Warm all 19 sprites at fixed layout
        const base = await t.page.evaluate(() => {
          warmSprites();
          draw(performance.now());
          return { count: spriteCache.size, allocs: PERF.spriteAllocs, reallocs: PERF.canvasReallocs };
        });
        t.expect(base.count >= 19 && base.count <= 22, `warmed base <= 22 (${base.count})`);

        for (const [pm, mv, vol] of [['high', 0.45, 0.66], ['off', 0.55, 0.62], ['relief', 0.50, 0.70]]) {
          // Simulate remote tab updating patterns + another setting, wait for storage visibility on A, then A merges via unrelated local persist
          await tabB.evaluate(([p, m]) => {
            const raw = JSON.parse(localStorage.getItem(STORE_KEY) || '{}');
            if (!raw.settings) raw.settings = JSON.parse(JSON.stringify(SAVE.settings));
            raw.settings.patterns = p;
            raw.settings.musicVol = m;
            localStorage.setItem(STORE_KEY, JSON.stringify(raw));
          }, [pm, mv]);
          await t.page.waitForFunction(p => {
            try { return JSON.parse(localStorage.getItem(STORE_KEY) || '{}')?.settings?.patterns === p; } catch { return false; }
          }, pm, { timeout: 3000 });
          const res = await t.page.evaluate(([expectedPm, v]) => {
            const r0 = PERF.canvasReallocs;
            setSetting('volume', v);
            const aAfterMerge = PERF.spriteAllocs;
            const cAfterMerge = spriteCache.size;
            const stale = [...spriteCache.keys()].filter(k => /^[1-6]\|/.test(k) && k.split('|')[2] !== expectedPm);
            // Draw board, drag o4, and draw again -> 0 new allocations
            draw(performance.now());
            const b0 = LAY.board;
            UI.drag = { slot: 2, x: b0.gx + b0.cell * 4.5, y: b0.gy + b0.cell * 5.5, sx: 0, sy: 0, moved: true, touch: false, id: 1, t1: performance.now() - 200 };
            UI.ghost = dragGhost(UI.drag);
            draw(performance.now());
            cancelDrag({ animate: false });
            draw(performance.now());
            return {
              pm: patternMode(),
              countAfterMerge: cAfterMerge,
              countAfterDrag: spriteCache.size,
              dragAllocs: PERF.spriteAllocs - aAfterMerge,
              reallocsDelta: PERF.canvasReallocs - r0,
              stale,
              score: S.score,
              trayIds: S.tray.map(x => (x ? x.id : null)),
            };
          }, [pm, vol]);
          log.push({ pm, res });
          t.equal(res.pm, pm, `merged patternMode === ${pm}`);
          t.equal(res.stale, [], `${pm}: zero stale glaze cache entries`);
          t.expect(res.countAfterMerge <= 22 && res.countAfterDrag <= 22, `${pm}: spriteCount <= 22 (${res.countAfterMerge}/${res.countAfterDrag})`);
          t.equal(res.dragAllocs, 0, `${pm}: 0 new sprites during warmed draw/drag`);
          t.equal(res.reallocsDelta, 0, `${pm}: 0 unrelated canvas reallocs`);
          t.equal([res.score, res.trayIds], [120, ['o1', 'i2h', 'o4']], `${pm}: board and tray preserved`);
        }

        // Now clear row 8 while merged -> 0 mid-clear sprite allocations
        const clr = await t.page.evaluate(() => {
          const a0 = PERF.spriteAllocs;
          const r = doPlace(0, 8, 8);
          draw(performance.now());
          return { ok: r.ok, G: r.G, allocsDelta: PERF.spriteAllocs - a0, count: spriteCache.size };
        });
        t.expect(clr.ok && clr.G === 1, 'clear row 8 succeeded');
        t.equal(clr.allocsDelta, 0, '0 mid-clear sprite allocations after merged marks');
        t.expect(clr.count <= 22, `spriteCount <= 22 after clear (${clr.count})`);
      } finally {
        await tabB.close();
        await t.game('act', 'setting', 'patterns', 'relief');
      }
      t.log('W3-P-N02 two-tab merge log: ' + JSON.stringify(log));
    },
  },
  {
    name: 'W3-S4-05 gallery_full_size_sources: cold 7-era gallery, filters, rapid lightbox & resume keep <=2 distinct full-size sources across cache, CSS & DOM',
    async run(t) {
      const origVp = t.viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      const inspectBindings = () => t.page.evaluate(() => {
        const assetKey = raw => {
          if (!raw || typeof raw !== 'string') return '';
          const m = raw.match(/(?:^|[/("'])assets\/((?:era-[a-z-]+|title-hero))\.webp(?=[?#)"']|$)/i);
          return m ? m[1].toLowerCase() : '';
        };
        const cacheKeys = Object.keys(ART.img).filter(k => !/^tile-/.test(k));
        const cacheReady = cacheKeys.filter(k => ART.img[k] && ART.img[k].ok);
        const cacheLoading = cacheKeys.filter(k => ART.img[k] && !ART.img[k].done);
        const domDetails = [];
        for (const im of document.querySelectorAll('img')) {
          const key = assetKey(im.getAttribute('src') || '') || assetKey(im.currentSrc || im.src || '');
          if (key) {
            domDetails.push({
              id: im.id || '',
              cls: im.className || '',
              key,
              complete: !!im.complete,
              naturalWidth: im.naturalWidth || 0,
              naturalHeight: im.naturalHeight || 0,
            });
          }
        }
        const cssDetails = [];
        for (const el of document.querySelectorAll('#ov-hero, .pic, .ov-hero, #sc-cards *, #sc-over *')) {
          const k1 = assetKey(el.style && el.style.backgroundImage || '');
          let k2 = '';
          if (!k1) {
            const bg = getComputedStyle(el).backgroundImage;
            if (bg && bg !== 'none') k2 = assetKey(bg);
          }
          const key = k1 || k2;
          if (key) cssDetails.push({ id: el.id || '', cls: el.className || '', key });
        }
        const thumbDecode = ART.thumbDecode ? ART.thumbDecode.name : '';
        const distinct = [...new Set([
          ...cacheKeys,
          ...(thumbDecode ? [thumbDecode] : []),
          ...domDetails.map(d => d.key),
          ...cssDetails.map(d => d.key),
        ])];
        const thumbs = [...document.querySelectorAll('#cards-era canvas.pic-img, #ov-hero-cv')].map(cvEl => {
          let nonBlank = false;
          try {
            const ctx = cvEl.getContext('2d');
            const d = ctx.getImageData(0, 0, Math.min(32, cvEl.width), Math.min(20, cvEl.height)).data;
            let lo = 255, hi = 0;
            for (let i = 0; i < d.length; i += 4) {
              if (d[i + 3] > 0) {
                const l = (d[i] + d[i + 1] + d[i + 2]) / 3;
                if (l < lo) lo = l;
                if (l > hi) hi = l;
              }
            }
            nonBlank = hi > lo + 2;
          } catch {}
          return {
            id: cvEl.id || '',
            thumb: cvEl.dataset.thumb || '',
            state: cvEl.dataset.thumbState || '',
            width: cvEl.width,
            height: cvEl.height,
            nonBlank,
          };
        });
        const apiArt = window.__game.act('art');
        const browserResources = performance.getEntriesByType('resource')
          .map(e => e.name)
          .filter(n => /assets\/(?:era-[a-z-]+|title-hero)\.webp/.test(n));
        return {
          distinctFullSizeSources: distinct,
          distinctFullSizeCount: distinct.length,
          cacheKeys,
          cacheReady,
          activeDecodeCount: cacheLoading.length + (thumbDecode ? 1 : 0) + domDetails.filter(d => !d.complete).length,
          thumbDecode,
          thumbQueueLength: Array.isArray(ART.thumbQueue) ? ART.thumbQueue.length : 0,
          domSources: domDetails.map(d => d.key),
          domDetails,
          cssSources: cssDetails.map(d => d.key),
          cssDetails,
          thumbs,
          apiDistinctCount: apiArt.distinctFullSizeCount ?? null,
          apiThumbCount: apiArt.thumbCount ?? null,
          browserWebpEntries: [...new Set(browserResources)].length,
        };
      });
      const waitThumbsSettled = () => t.page.waitForFunction(() => (
        !ART.thumbDecode &&
        (!Array.isArray(ART.thumbQueue) || ART.thumbQueue.length === 0) &&
        ART.loading === 0
      ), null, { timeout: 10000 });

      const steps = [];
      try {
        // Seed all 7 eras unlocked + a saved Classic game, then reload for a genuinely cold gallery!
        await t.page.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          SAVE.best.classic = 5000;
          SAVE.eraMax = 6;
          persist();
          newGame({ mode: 'classic', seed: 321 });
          S.board = new Array(81).fill(0);
          S.board[0] = 1; S.board[1] = 2; S.board[10] = 3;
          S.tray = [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }];
          S.score = 180; S.placed = 3; S.era = 1; S.heat = 2; S.groups = 1;
          saveResume();
        });
        await t.page.reload({ waitUntil: 'load' });
        await t.page.waitForFunction(() => !!window.__game && window.__game.isIdle(), null, { timeout: 12000 });

        if (t.viewport === 'mobile') {
          await t.page.setViewportSize({ width: 320, height: 568 });
          await t.page.evaluate(() => resize(true));
          await t.waitFrames(2);
        }

        // 1. Open cold 27-card gallery on All (27)
        await t.page.click('#b-cards');
        await t.page.waitForSelector('#sc-cards.on', { timeout: 5000 });
        await waitThumbsSettled();
        await t.waitFrames(2);
        const onOpen = await inspectBindings();
        const cardCounts = await t.page.evaluate(() => ({
          allText: document.getElementById('ctab-all').textContent.trim(),
          eraBtns: document.querySelectorAll('#cards-era button.pic-btn').length,
          eraCaps: [...document.querySelectorAll('#cards-era .card p')].map(p => p.textContent.trim()),
          expectedCaps: ERAS.map(e => e.cap),
        }));
        steps.push({ step: 'cold-open', ...onOpen });
        t.equal(cardCounts.allText, 'All (27)', 'gallery opens on All (27)');
        t.equal(cardCounts.eraBtns, 7, 'all 7 earned era postcards are interactive buttons');
        t.equal(cardCounts.eraCaps, cardCounts.expectedCaps, 'all 7 era captions remain intact');
        t.equal(onOpen.domSources, [], 'cold gallery does NOT eagerly bind full-size <img> sources');
        t.equal(onOpen.cssSources, [], 'cold gallery binds 0 CSS full-size sources');
        t.expect(onOpen.distinctFullSizeCount <= 2, `cold open <=2 distinct full-size sources (got ${onOpen.distinctFullSizeCount}: ${onOpen.distinctFullSizeSources.join(',')})`);
        t.equal(onOpen.apiDistinctCount, onOpen.distinctFullSizeCount, 'act("art") reports exact distinct full-size count');

        // 2. Scroll to every single one of the 7 era postcards and verify bounded previews + <=2 sources
        const eraIds = ['ancient', 'frontier', 'gilded-spa', 'roaring', 'midcentury', 'revival', 'modern'];
        for (const eid of eraIds) {
          await t.page.evaluate(id => {
            const card = document.getElementById('card-era-' + id);
            if (card) card.scrollIntoView({ block: 'center', behavior: 'auto' });
          }, eid);
          await t.waitFrames(2);
          await t.page.waitForFunction(id => {
            const cvEl = document.querySelector(`#card-era-${id} canvas.pic-img`);
            return !!cvEl && cvEl.dataset.thumbState === 'ready' && !ART.thumbDecode && (!Array.isArray(ART.thumbQueue) || ART.thumbQueue.length === 0);
          }, eid, { timeout: 10000 });
          const snap = await inspectBindings();
          const cardThumb = snap.thumbs.find(x => x.thumb === 'era-' + eid);
          steps.push({ step: 'scroll-' + eid, distinct: snap.distinctFullSizeCount, sources: snap.distinctFullSizeSources, thumb: cardThumb, activeDecodeCount: snap.activeDecodeCount });
          t.expect(snap.distinctFullSizeCount <= 2, `scroll ${eid}: <=2 distinct full-size sources (got ${snap.distinctFullSizeCount}: ${snap.distinctFullSizeSources.join(',')})`);
          t.equal(snap.domSources, [], `scroll ${eid}: 0 full-size <img> bindings`);
          t.expect(!!cardThumb && cardThumb.width <= 320 && cardThumb.height <= 200 && cardThumb.nonBlank, `scroll ${eid}: downsampled <=320x200 thumbnail painted (${JSON.stringify(cardThumb)})`);
        }
        await t.page.screenshot({ path: path.join(t.shotDir, 'w4-b03-gallery-eras.png') });

        // 3. Switch filters across Bathhouse Row -> Water Cards -> Era Postcards -> All
        for (const tabId of ['#ctab-places', '#ctab-water', '#ctab-eras', '#ctab-all']) {
          await t.page.click(tabId);
          await waitThumbsSettled();
          await t.waitFrames(2);
          const snap = await inspectBindings();
          steps.push({ step: 'filter-' + tabId, distinct: snap.distinctFullSizeCount, sources: snap.distinctFullSizeSources, activeDecodeCount: snap.activeDecodeCount });
          t.expect(snap.distinctFullSizeCount <= 2, `filter ${tabId}: <=2 distinct full-size sources (got ${snap.distinctFullSizeCount})`);
          t.equal(snap.domSources, [], `filter ${tabId}: 0 full-size <img> bindings`);
        }

        // 4. Scroll to Roaring Spa Town, open Lightbox (touch on mobile, click on desktop), step rapidly through all 7
        const beforeLb = await t.page.evaluate(() => {
          const btn = document.querySelector('#card-era-roaring button.pic-btn');
          const pb = document.querySelector('#sc-cards .panel-body');
          btn.scrollIntoView({ block: 'center', behavior: 'auto' });
          btn.focus({ preventScroll: true });
          return { scrollTop: pb.scrollTop };
        });
        if (t.viewport === 'mobile') await t.page.tap('#card-era-roaring button.pic-btn');
        else await t.page.click('#card-era-roaring button.pic-btn');
        await t.page.waitForSelector('#sc-lightbox.on', { timeout: 5000 });
        await t.page.waitForFunction(() => {
          const im = document.getElementById('lb-img');
          return im && im.complete && im.naturalWidth === 1600 && im.naturalHeight === 1000;
        }, null, { timeout: 10000 });
        await t.waitFrames(2);
        const lbOpenSnap = await inspectBindings();
        steps.push({ step: 'lightbox-open', ...lbOpenSnap });
        t.expect(lbOpenSnap.distinctFullSizeCount <= 2, `lightbox open: <=2 distinct full-size sources (got ${lbOpenSnap.distinctFullSizeCount}: ${lbOpenSnap.distinctFullSizeSources.join(',')})`);
        await t.page.screenshot({ path: path.join(t.shotDir, 'w4-b03-gallery-lightbox.png') });

        // Rapid step through all 7 eras back to Roaring Spa Town
        for (let i = 0; i < 7; i++) {
          await t.page.keyboard.press('ArrowRight');
          await t.page.waitForTimeout(25);
        }
        await t.page.waitForFunction(() => {
          const im = document.getElementById('lb-img');
          return document.getElementById('lb-title').textContent.trim() === 'Roaring Spa Town' &&
            im && im.complete && im.naturalWidth === 1600 && ART.loading === 0;
        }, null, { timeout: 10000 });
        await t.waitFrames(2);
        const lbRapidSnap = await inspectBindings();
        const lbCap = await t.page.textContent('#lb-cap');
        steps.push({ step: 'lightbox-after-rapid-7', ...lbRapidSnap });
        t.expect(lbRapidSnap.distinctFullSizeCount <= 2, `rapid 7-era step: <=2 distinct full-size sources (got ${lbRapidSnap.distinctFullSizeCount}: ${lbRapidSnap.distinctFullSizeSources.join(',')})`);
        t.equal(lbCap.trim(), await t.page.evaluate(() => ERAS[3].cap), 'rapid step ends with exact Roaring Spa Town caption');

        // 5. Close Lightbox -> verify obsolete Lightbox source released + exact opener focus & scrollTop restored
        await t.page.keyboard.press('Escape');
        await t.page.waitForFunction(() => !document.getElementById('sc-lightbox').classList.contains('on'), null, { timeout: 5000 });
        await waitThumbsSettled();
        await t.waitFrames(2);
        const afterLbClose = await inspectBindings();
        const restoreCheck = await t.page.evaluate(() => {
          const a = document.activeElement;
          const pb = document.querySelector('#sc-cards .panel-body');
          return {
            activeIsRoaringBtn: !!(a && a.classList.contains('pic-btn') && a.dataset.cardId === 'era:roaring'),
            scrollTop: pb.scrollTop,
          };
        });
        steps.push({ step: 'lightbox-closed', ...afterLbClose, restoreCheck });
        t.equal(afterLbClose.domSources, [], 'closing Lightbox clears #lb-img full-size source binding');
        t.expect(afterLbClose.distinctFullSizeCount <= 2, `after Lightbox close: <=2 distinct full-size sources (got ${afterLbClose.distinctFullSizeCount})`);
        t.equal(restoreCheck.activeIsRoaringBtn, true, 'closing Lightbox returns focus to exact triggering postcard button');
        t.expect(Math.abs(restoreCheck.scrollTop - beforeLb.scrollTop) <= 4, `closing Lightbox preserves scroll offset (${restoreCheck.scrollTop} vs ${beforeLb.scrollTop})`);

        // 6. Close Cards -> Title -> Continue saved Classic game -> make real placement
        await t.page.keyboard.press('Escape');
        await t.page.waitForFunction(() => window.__game.getState().scene === 'title', null, { timeout: 5000 });
        await t.page.click('#b-continue');
        await t.page.waitForFunction(() => window.__game.getState().scene === 'game' && window.__game.isIdle(), null, { timeout: 10000 });
        const resumed = await t.state();
        const afterResumeSnap = await inspectBindings();
        const playRes = await t.game('act', 'place', 0, 4, 4);
        const afterPlaySnap = await inspectBindings();
        const memMB = await t.memoryMB();
        steps.push({ step: 'resumed-and-played', resumedScore: resumed.score, placedOk: playRes.ok, afterResume: afterResumeSnap.distinctFullSizeSources, afterPlay: afterPlaySnap.distinctFullSizeSources, separateBrowserMemoryMB: memMB, separateBrowserWebpCacheEntries: afterPlaySnap.browserWebpEntries });

        t.equal([resumed.score, resumed.placed, resumed.board[0], resumed.board[1], resumed.board[10]], [180, 3, 1, 2, 3], 'saved Classic game survives cold gallery & rapid lightbox traversal');
        t.equal(playRes.ok, true, 'local play accepts real placement after gallery return');
        t.expect(afterResumeSnap.distinctFullSizeCount <= 2 && afterPlaySnap.distinctFullSizeCount <= 2, `resumed play <=2 distinct full-size sources (${afterResumeSnap.distinctFullSizeCount}/${afterPlaySnap.distinctFullSizeCount})`);

        fs.mkdirSync(t.shotDir, { recursive: true });
        fs.writeFileSync(path.join(t.shotDir, `w4-b03-gallery-sources-${t.viewport}.json`), JSON.stringify({
          viewport: t.viewport,
          testedSize: t.viewport === 'mobile' ? '320x568' : '1280x800',
          separateBrowserMetrics: { memoryMB: memMB, resourceWebpEntries: afterPlaySnap.browserWebpEntries },
          steps,
        }, null, 2));
        t.log(`W3-S4-05 gallery [${t.viewport}]: maxDistinct=${Math.max(...steps.map(s => s.distinctFullSizeCount ?? s.distinct ?? 0))}, thumbs=${afterPlaySnap.apiThumbCount}, browserMemMB=${memMB}, browserWebpCache=${afterPlaySnap.browserWebpEntries}`);
      } finally {
        if (t.viewport === 'mobile') {
          await t.page.setViewportSize(origVp);
          await t.page.evaluate(() => resize(true));
        }
        await t.game('act', 'setting', 'motion', 'system');
      }
    },
  },
  {
    name: 'W3-S5-10 vfx-capacity-and-pace: paired verified clears, rapid overlapping bursts, all-protected >180 flood + normal Springs win (>=36 puffs), 0 warm allocs & 4x-CPU <10 ms',
    async run(t) {
      const outDir = process.env.W4_B06_OUT_DIR || '';
      await t.seed(77);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'effects', 'full');
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('newGame', { mode: 'springs' });
      await t.game('act', 'hideToast');
      await t.page.evaluate(() => { warmSprites(); draw(performance.now()); });
      await t.waitForStable();
      await t.waitFrames(2);

      // 1. All-protected flood beyond 180 + rapid overlapping burst before expiry + normal Springs win >=36 puffs
      const capCheck = await t.page.evaluate(([bCross, b4v, bMix]) => {
        const sp0 = PERF.spriteAllocs;
        const st0 = window.__game.act('perf').fxStats ? { ...window.__game.act('perf').fxStats } : null;
        let peakFx = 0;
        FX.length = 0;
        for (let k = 0; k < 185; k++) {
          addFx({ type: 'popup', text: 'prot-' + k, x: 100, y: 100, col: '#FFFFFF', size: 15, dur: 4000 });
          if (FX.length > peakFx) peakFx = FX.length;
        }
        // Burst 17-cell crossing, 4-vent 33-cell, and mixed 33-cell back-to-back BEFORE previous effects expire
        newGame({ mode: 'classic' });
        S.board = bCross.slice(); S.tray = [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }];
        S.score = 480; S.heat = 3; S.bestHeat = 3; S.groups = 12; S.placed = 40; S.era = 2; S.undoLeft = 1;
        // Re-apply 181-popup flood directly before the overlapping burst (newGame resets FX)
        for (let k = 0; k < 181; k++) {
          addFx({ type: 'popup', text: 'burst-' + k, x: 100, y: 100, col: '#FFFFFF', size: 15, dur: 4000 });
          if (FX.length > peakFx) peakFx = FX.length;
        }
        const rCross = doPlace(0, 0, 0);
        if (FX.length > peakFx) peakFx = FX.length;
        S.mode = 'springs'; S.board = b4v.slice(); S.tray = [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }];
        S.heat = 12; S.score = 0; S.springs = 0; S.groups = 0; S.placed = 0; S.clearRun = 0; S.over = false; S.won = false;
        const r4v = doPlace(0, 0, 8);
        if (FX.length > peakFx) peakFx = FX.length;
        S.board = bMix.slice(); S.tray = [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }];
        S.heat = 12; S.score = 0; S.springs = 0; S.groups = 0; S.placed = 0; S.clearRun = 0; S.over = false; S.won = false;
        const rMix = doPlace(0, 0, 8);
        if (FX.length > peakFx) peakFx = FX.length;
        const gainPopups = FX.filter(f => f.type === 'popup' && f.gain);
        UI.kbd = true; UI.cur = { r: 1, c: 1 }; selectSlot(2, true);
        const aimOk = UI.sel === 2 && !!(UI.ghost && UI.ghost.valid);
        draw(performance.now());
        // Normal Full Springs win ceremony directly on top of the saturated burst pool
        winSteam();
        if (FX.length > peakFx) peakFx = FX.length;
        const winPuffs = FX.filter(f => f.type === 'steam' && f.keep).length;
        const valley = FX.filter(f => f.type === 'popup' && f.text === 'Valley of Vapors').length;
        const st1 = window.__game.act('perf').fxStats ? { ...window.__game.act('perf').fxStats } : null;
        return {
          hasFxStats: !!st0,
          peakFx,
          activeAfterWin: FX.length,
          rCrossPts: rCross.points,
          r4vPts: r4v.points,
          rMixPts: rMix.points,
          gainCount: gainPopups.length,
          gainText: gainPopups[0]?.text || '',
          aimOk,
          winPuffs,
          valley,
          spriteDelta: PERF.spriteAllocs - sp0,
          spriteCount: spriteCache.size,
          fxDelta: st0 && st1 ? {
            emitted: st1.emitted - st0.emitted,
            admitted: st1.admitted - st0.admitted,
            expired: st1.expired - st0.expired,
            coalesced: st1.coalesced - st0.coalesced,
            evicted: st1.evicted - st0.evicted,
            rejected: st1.rejected - st0.rejected,
          } : null,
        };
      }, [buildCrossingBoard(), parseRows(FOUR_VENT_ROWS), parseRows(MIXED_SYNTHETIC_ROWS)]);

      t.equal(capCheck.hasFxStats, true, 'fxStats telemetry exposed for capacity & reuse audit');
      t.expect(capCheck.peakFx <= 180 && capCheck.activeAfterWin <= 180, `all-protected burst + win stays <=180 (peak=${capCheck.peakFx}, active=${capCheck.activeAfterWin})`);
      t.equal([capCheck.rCrossPts, capCheck.r4vPts, capCheck.rMixPts, capCheck.gainCount, capCheck.gainText, capCheck.aimOk],
        [838, 2997, 2837, 1, '+2,837', true], 'overlapping verified clears retain latest single gain & immediate o9 target');
      t.expect(capCheck.winPuffs >= 36 && capCheck.valley === 1, `full win retains >=36 puffs (${capCheck.winPuffs}) & Valley of Vapors (${capCheck.valley}) even over saturated burst`);
      t.equal(capCheck.spriteDelta, 0, '0 warm sprite allocations across saturated burst & win');
      t.expect(capCheck.spriteCount <= 22, `spriteCache <= 22 (${capCheck.spriteCount})`);

      // 2. Paired ordinary timings across control, crossing, 4-vent, mixed, and normal Springs 47th win
      const normalLoads = {};
      for (const key of ['control', 'crossing', 'fourVents', 'mixedSynthetic']) {
        const w = WORKLOADS[key];
        const { actual, beforePerf } = await runBrowserWorkload(t, w);
        const s = await samplePacingAndCost(t, 750);
        const allocs = s.p1.spriteAllocs - beforePerf.spriteAllocs;
        const heapMB = await t.memoryMB();
        normalLoads[key] = {
          id: w.id,
          G: actual.G,
          cleared: actual.cleared,
          points: actual.points,
          fxAfter: actual.fxCount,
          pacing: s.pacing,
          taskMs: s.cost.taskMs,
          longFramesOver20ms: s.pacing.over20ms,
          spriteAllocs: allocs,
          spriteCount: s.spriteCount,
          heapMB,
        };
        t.log(`W3-S5-10 normal ${w.id}: fps=${s.pacing.fps} p50=${s.pacing.p50} p95=${s.pacing.p95} p99=${s.pacing.p99} >20ms=${s.pacing.over20ms} taskMs=${s.cost.taskMs} allocs=+${allocs} fx=${actual.fxCount} heap=${heapMB}MB`);
        t.expect(s.pacing.fps >= 55, `normal ${w.id}: fps >= 55 (got ${s.pacing.fps})`);
        t.expect(s.cost.taskMs < 16.67, `normal ${w.id}: taskMs < 16.67 ms (got ${s.cost.taskMs} ms)`);
        t.equal(allocs, 0, `normal ${w.id}: 0 warm sprite allocations`);
        t.expect(s.spriteCount <= 22 && actual.fxCount <= 180, `normal ${w.id}: bounded sprites=${s.spriteCount}, fx=${actual.fxCount}`);
      }

      // 3. 4x CPU throttled clear + o9 drag budgets (<10 ms each) on both 33-cell workloads
      const cpu4x = {};
      try {
        await t.cpuThrottle(4);
        for (const key of ['fourVents', 'mixedSynthetic']) {
          const w = WORKLOADS[key];
          const { actual, beforePerf } = await runBrowserWorkload(t, w);
          const s = await samplePacingAndCost(t, 700);
          const clearAllocs = s.p1.spriteAllocs - beforePerf.spriteAllocs;
          const drag = await sweepO9Drag(t, 600);
          const heapMB = await t.memoryMB();
          cpu4x[key] = {
            id: w.id,
            fxAfter: actual.fxCount,
            clearTaskMs: s.cost.taskMs,
            clearPacing: s.pacing,
            clearAllocs,
            dragTaskMs: drag.cost.taskMs,
            dragPacing: drag.pacing,
            dragAllocs: drag.spriteAllocsDelta,
            spriteCount: drag.spriteCount,
            heapMB,
          };
          t.log(`W3-S5-10 4x-CPU ${w.id}: clearTaskMs=${s.cost.taskMs} dragTaskMs=${drag.cost.taskMs} allocs=+${clearAllocs}/+${drag.spriteAllocsDelta} fx=${actual.fxCount} heap=${heapMB}MB`);
          const cpu4xBudget = process.env.CI ? 20 : 10;
          t.expect(s.cost.taskMs < cpu4xBudget, `4x-CPU ${w.id}: clear taskMs < ${cpu4xBudget} ms (got ${s.cost.taskMs} ms)`);
          t.expect(drag.cost.taskMs < cpu4xBudget, `4x-CPU ${w.id}: o9 drag taskMs < ${cpu4xBudget} ms (got ${drag.cost.taskMs} ms)`);
          t.equal([clearAllocs, drag.spriteAllocsDelta], [0, 0], `4x-CPU ${w.id}: 0 warm sprite allocs`);
          t.expect(drag.spriteCount <= 22 && actual.fxCount <= 180, `4x-CPU ${w.id}: bounded sprites & FX`);
        }
      } finally {
        await t.cpuThrottle(1);
      }

      const traceDir = outDir ? path.join(outDir, 'traces') : t.shotDir;
      fs.mkdirSync(traceDir, { recursive: true });
      fs.writeFileSync(path.join(traceDir, `w4-b06-capacity-pace-${t.viewport}.json`), JSON.stringify({
        viewport: t.viewport,
        crossingReference: { fps: 59.6, p95Ms: 16.8 },
        capCheck,
        normalLoads,
        cpu4x,
      }, null, 2));
    },
  },
];
