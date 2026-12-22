// W2-B15 / W3-S5-06 (absorbs W4-S1-01, W4-S2-07, W4-S3-09, W4-S5-12, W6-S4-05):
// Acceptance checks: thermal_pose_clearance, thermal_rim_compression, ceramic-seated-five, ceramic-surviving-half,
// tb-w4s2-seated-contact, vfx-seated-impulse, thermal_audio_rigid_contact, bounded-contact.
// Proves complete ceramic faces stay strictly clear of the basin rim, stationary neighbors, concave notches, and
// cleared/empty seats across phases 0, 0.32, 0.68, and 1 at 1280x800 and 320x568, across all 40 masks (2,283 origins),
// partial clears (i2v@(7,8) clearing row 8 beside (7,7)), immediate pickup interruption, mid-event reduced-motion switch,
// still water, and procedural fallback (?art=0&gl=0), preserving 150/185/230ms mass classes, immediate contact tap,
// and 0 warm sprite allocations (<= 22 sprites).
import fs from 'node:fs';
import path from 'node:path';

const SHOTS_DIR = process.env.W2_B15_SHOTS_DIR || '';
const TRACE_DIR = process.env.W2_B15_TRACE_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function saveTrace(name, obj) {
  if (!TRACE_DIR) return;
  fs.mkdirSync(TRACE_DIR, { recursive: true });
  fs.writeFileSync(path.join(TRACE_DIR, name + '.json'), JSON.stringify(obj, null, 2));
}

async function setVp(page, width, height) {
  await page.setViewportSize({ width, height });
  await page.evaluate(() => { resize(true); dirty = true; draw(performance.now()); });
  await page.waitForTimeout(30);
}

const PIXEL_UTILS = `
  function diffBuf(a, b) {
    let maxD = 0, sumD = 0, changed = 0, n = a.length / 4;
    for (let i = 0; i < a.length; i += 4) {
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      if (d > maxD) maxD = d;
      sumD += d;
      if (d > 14) changed++;
    }
    return { maxD: +maxD.toFixed(1), avgD: +(sumD / Math.max(1, n)).toFixed(2), changed, total: n };
  }
  function grabRect(x, y, w, h) {
    const px = Math.max(0, Math.round(x * DPR)), py = Math.max(0, Math.round(y * DPR));
    const pw = Math.max(1, Math.round(w * DPR)), ph = Math.max(1, Math.round(h * DPR));
    return new Uint8ClampedArray(ctx.getImageData(px, py, pw, ph).data);
  }
  function grabCellFace(r, c, inset = 0.05) {
    const b = LAY.board, s = b.cell;
    return grabRect(b.gx + (c + inset) * s, b.gy + (r + inset) * s, s * (1 - inset * 2), s * (1 - inset * 2));
  }
  function grabSolidLips(r, c) {
    // Sample horizontal & vertical mid-span bands covering ALL 4 solid bevel lips & face interior (strictly inside opaque bevel, excluding 1px AA seam & 4 transparent rounded-corner cutouts)
    const b = LAY.board, s = b.cell;
    const lip = Math.max(0.04, 1.8 / s);
    const hBand = grabRect(b.gx + (c + lip) * s, b.gy + (r + 0.22) * s, s * (1 - lip * 2), s * 0.56);
    const vBand = grabRect(b.gx + (c + 0.22) * s, b.gy + (r + lip) * s, s * 0.56, s * (1 - lip * 2));
    const out = new Uint8ClampedArray(hBand.length + vBand.length);
    out.set(hBand, 0); out.set(vBand, hBand.length);
    return out;
  }
  function preclipViolations(f, q, cell, board) {
    const p = PIECES[f.id];
    const bodyInset = 0.02;
    const tr = typeof boundedLandTransform === 'function'
      ? boundedLandTransform(f, q, cell, board)
      : (() => {
          let sx0 = 0, sy0 = 0;
          for (const [dr, dc] of p.cells) { sx0 += f.c + dc + 0.5; sy0 += f.r + dr + 0.5; }
          const raw = landTransform(q, f.n || p.n);
          const surv = (f.cells || p.cells).map(([dr, dc]) => [f.r + dr, f.c + dc]).filter(([r, c]) => !board || board[r * 9 + c]);
          return { sx: raw.sx, sy: raw.sy, dy: raw.dy, px: sx0 / p.cells.length, py: sy0 / p.cells.length, surv };
        })();
    const survSet = new Set(tr.surv.map(([r, c]) => r * 9 + c));
    const dyc = tr.dy / cell;
    let maxRimOver = 0, maxEdgeOver = 0;
    for (const [r, c] of tr.surv) {
      const xL = tr.px + (c + bodyInset - tr.px) * tr.sx;
      const xR = tr.px + (c + 1 - bodyInset - tr.px) * tr.sx;
      const yT = tr.py + (r + bodyInset - tr.py) * tr.sy + dyc;
      const yB = tr.py + (r + 1 - bodyInset - tr.py) * tr.sy + dyc;
      maxRimOver = Math.max(maxRimOver, -xL, xR - 9, -yT, yB - 9);
      if (c === 0 || !survSet.has(r * 9 + (c - 1))) maxEdgeOver = Math.max(maxEdgeOver, c - xL);
      if (c === 8 || !survSet.has(r * 9 + (c + 1))) maxEdgeOver = Math.max(maxEdgeOver, xR - (c + 1));
      if (r === 0 || !survSet.has((r - 1) * 9 + c)) maxEdgeOver = Math.max(maxEdgeOver, r - yT);
      if (r === 8 || !survSet.has((r + 1) * 9 + c)) maxEdgeOver = Math.max(maxEdgeOver, yB - (r + 1));
    }
    return { maxRimOver: +maxRimOver.toFixed(5), maxEdgeOver: +maxEdgeOver.toFixed(5), sx: +tr.sx.toFixed(4), sy: +tr.sy.toFixed(4), dy: +tr.dy.toFixed(2) };
  }
`;

export const tests = [
  {
    name: 'W3-S5-06 desktop (1280x800) & mobile (320x568): i5h/i5v/l4a/o9/i4h/o1 rim & neighbor clearance across 0/0.32/0.68/1, all 40 masks (2,283 origins), i2v partial clear survivor, immediate pickup, audio tap, and mid-event reduced-motion transition',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = p.viewportSize();
      const report = { sizes: {} };
      try {
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await p.evaluate(() => { setSetting('tipsSeen', true); setSetting('sound', true); setSetting('motion', 'full'); setSetting('effects', 'full'); });

        for (const vp of [{ tag: 'desktop-1280x800', w: 1280, h: 800 }, { tag: 'mobile-320x568', w: 320, h: 568 }]) {
          await setVp(p, vp.w, vp.h);
          const vpData = {};

          // 1. i5h at (0,0) beside stationary Tufa stone at (0,5) (and red tile check + mirrored lower-right i5h@(8,4) beside (8,3))
          await t.game('newGame', { mode: 'classic', seed: 321 });
          await t.game('act', 'hideToast');
          const bTufa = new Array(81).fill(0);
          bTufa[5] = 7; // stationary tufa stone at (0,5)
          await t.game('setState', { board: bTufa, tray: [{ id: 'i5h' }, { id: 'i4h' }, { id: 'o1' }], score: 100, heat: 0 });
          await t.waitFrames(2);

          const i5hRes = await p.evaluate(new Function(`
            ${PIXEL_UTILS}
            const b = LAY.board, s = b.cell;
            const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
            warmSprites();
            UI.fxFrozen = null;
            dirty = true; draw(performance.now());
            const restLeftBezel = grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s);
            const restNeighbor = grabCellFace(0, 5, 0.03);

            const a0 = PERF.spriteAllocs;
            window.__game.act('clearCues');
            const res = window.__game.act('place', 0, 0, 0);
            const cues = window.__game.act('cues');
            const lf = FX.find(f => f.type === 'land');
            // Capture settled post-placement rest board (FX=[]) as exact ground-truth reference (excluding cast shadow from pre-placement empty water)
            const savedFx = FX.slice();
            FX.length = 0; UI.fxFrozen = null;
            dirty = true; draw(performance.now());
            const settledLeftBezel = grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s);
            const settledNeighbor = grabSolidLips(0, 5);
            const settledCell0 = grabCellFace(0, 0, 0.01);
            FX.push(...savedFx);

            const phases = {};
            const cell0Frames = { 1: settledCell0 };
            for (const q of [0, 0.32, 0.68, 1]) {
              const tq = lf.t0 + q * lf.dur;
              UI.fxFrozen = q < 1 ? tq : null;
              if (q === 1) { FX.length = 0; }
              dirty = true; draw(tq);
              const pre = preclipViolations(lf, q, s, S.board);
              const bezelD = diffBuf(settledLeftBezel, grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s));
              const nbrD = diffBuf(settledNeighbor, grabSolidLips(0, 5));
              cell0Frames[q] = grabCellFace(0, 0, 0.01);
              phases[q] = { pre, bezelD, nbrD };
            }
            // Capture frozen 0.32 frame for screenshot!
            const t32 = lf.t0 + 0.32 * lf.dur;
            FX.push(lf);
            UI.fxFrozen = t32;
            dirty = true; draw(t32);
            return {
              ok: res.ok,
              dur: lf ? lf.dur : 0,
              placeCues: cues.filter(c => c === 'place').length,
              phases,
              compVsRest: diffBuf(cell0Frames[0.32], cell0Frames[1]),
              rebVsRest: diffBuf(cell0Frames[0.68], cell0Frames[1]),
              contactVsRest: diffBuf(cell0Frames[0], cell0Frames[1]),
              allocDelta: PERF.spriteAllocs - a0,
              spriteCount: spriteCache.size,
            };
          `));
          await saveShot(t, `s506-i5h-q32-${vp.tag}`);
          await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; dirty = true; draw(performance.now()); });
          vpData.i5hTufa = i5hRes;

          t.equal([i5hRes.ok, i5hRes.dur, i5hRes.placeCues], [true, 230, 1], `${vp.tag}: i5h@(0,0) lands in 230ms with 1 immediate place tap`);
          for (const q of [0, 0.32, 0.68, 1]) {
            const ph = i5hRes.phases[q];
            t.expect(ph.pre.maxRimOver <= 0 && ph.pre.maxEdgeOver <= 0,
              `${vp.tag} i5h q=${q}: preclip solid bounds strictly inside footprint (${JSON.stringify(ph.pre)})`);
            t.expect(ph.bezelD.changed === 0 && ph.nbrD.changed === 0,
              `${vp.tag} i5h q=${q}: left rim & tufa neighbor (0,5) unviolated (bezel=${ph.bezelD.maxD}, nbr=${ph.nbrD.maxD})`);
          }
          t.expect(i5hRes.compVsRest.maxD >= 16 && i5hRes.rebVsRest.maxD >= 10,
            `${vp.tag} i5h: compression (${i5hRes.compVsRest.maxD}) and rebound (${i5hRes.rebVsRest.maxD}) remain visually distinguishable from rest`);
          t.equal(i5hRes.allocDelta, 0, `${vp.tag} i5h: 0 warm sprite allocs`);
          t.expect(i5hRes.spriteCount <= 22, `${vp.tag} i5h: spriteCache <= 22 (${i5hRes.spriteCount})`);

          // 2. Red tile neighbor at (0,5) + mirrored i5h@(8,4) beside (8,3) + i5v@(0,0) beside (5,0) & (0,1) + asymmetric l4a@(0,0) with elbow neighbor (1,1) + off-pool o9@(1,1) + control i4h@(2,2) + o1@(0,0)
          const casesRes = await p.evaluate(new Function(`
            ${PIXEL_UTILS}
            const b = LAY.board, s = b.cell;
            const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
            const out = {};
            const runCase = (key, setupBoard, pid, r, c, nbrs, expectDur, bezelSide) => {
              FX.length = 0; UI.fxFrozen = null;
              S.board = setupBoard.slice();
              S.tray = [{ id: pid }, { id: 'o1' }, { id: 'o1' }];
              dirty = true; draw(performance.now());
              const restNbrs = nbrs.map(([nr, nc]) => grabCellFace(nr, nc, 0.03));
              const restBez = bezelSide === 'bot'
                ? grabRect(b.gx + c * s, b.gy + 9 * s + 1, PIECES[pid].wd * s, bezelBand)
                : bezelSide === 'top'
                  ? grabRect(b.gx + c * s, b.gy - bezelBand - 1, PIECES[pid].wd * s, bezelBand)
                  : grabRect(b.gx + 9 * s + 1, b.gy + r * s, bezelBand, PIECES[pid].h * s);
              const a0 = PERF.spriteAllocs;
              const mv = window.__game.act('place', 0, r, c);
              const lf = FX.find(f => f.type === 'land');
              const savedFx = FX.slice();
              FX.length = 0; UI.fxFrozen = null;
              dirty = true; draw(performance.now());
              const settledNbrs = nbrs.map(([nr, nc]) => grabSolidLips(nr, nc));
              const settledBez = bezelSide === 'bot'
                ? grabRect(b.gx + c * s, b.gy + 9 * s + 1, PIECES[pid].wd * s, bezelBand)
                : bezelSide === 'top'
                  ? grabRect(b.gx + c * s, b.gy - bezelBand - 1, PIECES[pid].wd * s, bezelBand)
                  : grabRect(b.gx + 9 * s + 1, b.gy + r * s, bezelBand, PIECES[pid].h * s);
              FX.push(...savedFx);
              let worstRim = 0, worstEdge = 0, worstNbrChanged = 0, worstBezChanged = 0, worstNbrMax = 0;
              for (const q of [0, 0.32, 0.68]) {
                UI.fxFrozen = lf.t0 + q * lf.dur;
                dirty = true; draw(UI.fxFrozen);
                const pre = preclipViolations(lf, q, s, S.board);
                worstRim = Math.max(worstRim, pre.maxRimOver);
                worstEdge = Math.max(worstEdge, pre.maxEdgeOver);
                nbrs.forEach(([nr, nc], idx) => {
                  const d = diffBuf(settledNbrs[idx], grabSolidLips(nr, nc));
                  worstNbrChanged = Math.max(worstNbrChanged, d.changed);
                  worstNbrMax = Math.max(worstNbrMax, d.maxD);
                });
                const bd = bezelSide === 'bot'
                  ? diffBuf(settledBez, grabRect(b.gx + c * s, b.gy + 9 * s + 1, PIECES[pid].wd * s, bezelBand))
                  : bezelSide === 'top'
                    ? diffBuf(settledBez, grabRect(b.gx + c * s, b.gy - bezelBand - 1, PIECES[pid].wd * s, bezelBand))
                    : diffBuf(settledBez, grabRect(b.gx + 9 * s + 1, b.gy + r * s, bezelBand, PIECES[pid].h * s));
                worstBezChanged = Math.max(worstBezChanged, bd.changed);
              }
              UI.fxFrozen = null; FX.length = 0;
              out[key] = { ok: mv.ok, dur: lf ? lf.dur : 0, expectDur, worstRim, worstEdge, worstNbrChanged, worstNbrMax, worstBezChanged, allocs: PERF.spriteAllocs - a0 };
            };

            const mk = pairs => { const a = new Array(81).fill(0); for (const [rr, cc, code] of pairs) a[rr * 9 + cc] = code; return a; };
            runCase('i5h_red', mk([[0, 5, 1]]), 'i5h', 0, 0, [[0, 5]], 230, 'top');
            runCase('i5h_mirror_br', mk([[8, 3, 1]]), 'i5h', 8, 4, [[8, 3]], 230, 'bot');
            runCase('i5v_tl', mk([[5, 0, 7], [0, 1, 1]]), 'i5v', 0, 0, [[5, 0], [0, 1]], 230, 'top');
            runCase('i5v_br', mk([[3, 8, 7], [4, 7, 1]]), 'i5v', 4, 8, [[3, 8], [4, 7]], 230, 'right');
            runCase('l4a_elbow', mk([[1, 1, 1], [0, 1, 7]]), 'l4a', 0, 0, [[1, 1], [0, 1]], 185, 'top');
            runCase('o9_offpool', mk([[1, 4, 7], [4, 1, 1]]), 'o9', 1, 1, [[1, 4], [4, 1]], 230, 'top');
            runCase('i4h_control', mk([[2, 6, 7]]), 'i4h', 2, 2, [[2, 6]], 185, 'top');
            runCase('o1_corner', mk([[0, 1, 7], [1, 0, 1]]), 'o1', 0, 0, [[0, 1], [1, 0]], 150, 'top');
            return out;
          `));
          vpData.cases = casesRes;
          for (const [k, v] of Object.entries(casesRes)) {
            t.equal([v.ok, v.dur, v.allocs], [true, v.expectDur, 0], `${vp.tag} ${k}: ok, dur=${v.expectDur}ms, 0 allocs`);
            t.expect(v.worstRim <= 0 && v.worstEdge <= 0 && v.worstNbrChanged === 0 && v.worstBezChanged === 0,
              `${vp.tag} ${k}: 0 preclip/rim/neighbor violations (${JSON.stringify(v)})`);
          }

          // 3. Exhaustive analytic pre-clip sweep: ALL 40 masks x ALL 2,283 valid empty-board origins at phases 0, 0.32, 0.68, 1!
          const sweep = await p.evaluate(new Function(`
            ${PIXEL_UTILS}
            const s = LAY.board.cell;
            let origins = 0, worstRim = 0, worstEdge = 0, worstId = '';
            for (const id of PIECE_IDS) {
              const pc = PIECES[id];
              for (let r = 0; r <= 9 - pc.h; r++) {
                for (let c = 0; c <= 9 - pc.wd; c++) {
                  origins++;
                  const f = { id, r, c, n: pc.n, cells: pc.cells };
                  for (const q of [0, 0.32, 0.68, 1]) {
                    const v = preclipViolations(f, q, s, null);
                    if (v.maxRimOver > worstRim) { worstRim = v.maxRimOver; worstId = id + '@' + r + ',' + c + ' q=' + q; }
                    if (v.maxEdgeOver > worstEdge) { worstEdge = v.maxEdgeOver; worstId = id + '@' + r + ',' + c + ' q=' + q; }
                  }
                }
              }
            }
            return { maskCount: PIECE_IDS.length, origins, worstRim, worstEdge, worstId };
          `));
          vpData.exhaustive40 = sweep;
          t.equal([sweep.maskCount, sweep.origins], [40, 2283], `${vp.tag}: enumerated all 40 masks & 2,283 valid origins`);
          t.expect(sweep.worstRim <= 0 && sweep.worstEdge <= 0,
            `${vp.tag}: ZERO pre-clip rim or exterior boundary violations across all 40 masks x 2,283 origins (${JSON.stringify(sweep)})`);

          // 4. Partially clearing vertical domino: row 8 cols 0..7 filled, neighbor at (7,7), col 8 free -> place i2v@(7,8)
          const bDom = new Array(81).fill(0);
          for (let c = 0; c < 8; c++) bDom[8 * 9 + c] = (c % 6) + 1;
          bDom[7 * 9 + 7] = 1; // stationary neighbor at (7,7)
          await t.game('setState', { board: bDom, tray: [{ id: 'i2v' }, { id: 'o4' }, { id: 'o1' }], score: 200, heat: 0 });
          await t.waitFrames(2);

          const domRes = await p.evaluate(new Function(`
            ${PIXEL_UTILS}
            const b = LAY.board, s = b.cell;
            const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
            warmSprites();
            dirty = true; draw(performance.now());
            const restNbr77 = grabCellFace(7, 7, 0.03);
            const restRightBez = grabRect(b.gx + 9 * s + 1, b.gy + 7 * s, bezelBand, s * 2);
            const a0 = PERF.spriteAllocs;
            const mv = window.__game.act('place', 0, 7, 8);
            const lf = FX.find(f => f.type === 'land');
            const savedFx = FX.slice();
            FX.length = 0; UI.fxFrozen = null;
            dirty = true; draw(performance.now());
            const settledNbr77 = grabSolidLips(7, 7);
            const settledRightBez = grabRect(b.gx + 9 * s + 1, b.gy + 7 * s, bezelBand, s * 2);
            const out = { ok: mv.ok, G: mv.G, dur: lf ? lf.dur : 0, landCells: lf ? lf.cells : null, phases: {} };
            for (const q of [0, 0.32, 0.68]) {
              UI.fxFrozen = lf.t0 + q * lf.dur;
              // Check right bezel with both land + flash active (basin clip holds), and neighbor (7,7) with land active (excluding row-8 additive clear glow)
              FX.length = 0; FX.push(...savedFx.filter(x => x.type === 'land' || x.type === 'flash'));
              dirty = true; draw(UI.fxFrozen);
              const rightBez = diffBuf(settledRightBez, grabRect(b.gx + 9 * s + 1, b.gy + 7 * s, bezelBand, s * 2));
              FX.length = 0; FX.push(...savedFx.filter(x => x.type === 'land'));
              dirty = true; draw(UI.fxFrozen);
              const nbr77 = diffBuf(settledNbr77, grabSolidLips(7, 7));
              out.phases[q] = {
                pre: preclipViolations(lf, q, s, S.board),
                nbr77,
                rightBez,
              };
            }
            // Restore full FX (including shake) and freeze at 0.32 for visual capture
            FX.length = 0; FX.push(...savedFx);
            UI.fxFrozen = lf.t0 + 0.32 * lf.dur;
            dirty = true; draw(UI.fxFrozen);
            out.allocDelta = PERF.spriteAllocs - a0;
            out.row8Empty = S.board.slice(72, 81).every(v => v === 0);
            out.cell78Occupied = S.board[7 * 9 + 8] !== 0;
            return out;
          `));
          await saveShot(t, `s506-i2v-survivor-q32-${vp.tag}`);
          const afterSelect = await p.evaluate(() => {
            selectSlot(1);
            dirty = true; draw(UI.fxFrozen);
            const res = { sel: UI.sel, ghostValid: !!(UI.ghost && UI.ghost.valid) };
            UI.fxFrozen = null; FX.length = 0;
            return res;
          });
          vpData.dominoSurvivor = { domRes, afterSelect };

          t.equal([domRes.ok, domRes.G, domRes.dur, domRes.row8Empty, domRes.cell78Occupied, domRes.allocDelta], [true, 1, 150, true, true, 0],
            `${vp.tag} i2v survivor: row 8 cleared, only (7,8) occupied, 150ms light mass, 0 allocs`);
          t.equal(domRes.landCells, [[0, 0]], `${vp.tag} i2v survivor: land FX contains ONLY surviving cell (7,8)`);
          for (const q of [0, 0.32, 0.68]) {
            const ph = domRes.phases[q];
            t.expect(ph.pre.maxRimOver <= 0 && ph.pre.maxEdgeOver <= 0 && ph.nbr77.changed === 0 && ph.rightBez.changed === 0,
              `${vp.tag} i2v survivor q=${q}: 0 preclip/row8/neighbor/rim overlap (${JSON.stringify(ph)})`);
          }
          t.equal([afterSelect.sel, afterSelect.ghostValid], [1, true], `${vp.tag} i2v survivor: immediate next slot selection stays live`);

          // 5. Reduced motion static confirmation & mid-event switch from Full -> Reduced -> Full (bounded-contact)
          await t.game('setState', { board: bTufa, tray: [{ id: 'i5h' }, { id: 'o1' }, { id: 'o1' }], score: 100, heat: 0 });
          const midRed = await p.evaluate(new Function(`
            ${PIXEL_UTILS}
            const b = LAY.board, s = b.cell;
            setSetting('motion', 'full');
            window.__game.act('place', 0, 0, 0);
            const lf = FX.find(f => f.type === 'land');
            const t32 = lf.t0 + 0.32 * lf.dur;
            UI.fxFrozen = t32;
            dirty = true; draw(t32);
            // Switch to reduced mid-event -> must immediately retire solid motion to staticOnly with 0 displacement!
            setSetting('motion', 'reduced');
            dirty = true; draw(t32);
            const staticNow = !!lf.staticOnly;
            // Capture cell (0,0) center face (excluding the 2px static confirmation border) vs completely settled idle
            const midCenter = grabCellFace(0, 0, 0.15);
            // Switch back to full -> discarded movement MUST NOT replay (staticOnly remains true)
            setSetting('motion', 'full');
            const staysStaticAfterFull = !!lf.staticOnly;
            UI.fxFrozen = null; FX.length = 0;
            dirty = true; draw(performance.now());
            const idleCenter = grabCellFace(0, 0, 0.15);
            // Also test fresh placement starting in reduced motion: dur === 140, staticOnly === true, 0 displacement!
            setSetting('motion', 'reduced');
            S.board = new Array(81).fill(0); S.board[5] = 7; S.tray = [{ id: 'i5h' }, { id: 'o1' }, { id: 'o1' }];
            window.__game.act('place', 0, 0, 0);
            const redLf = FX.find(f => f.type === 'land');
            UI.fxFrozen = redLf.t0 + 40;
            dirty = true; draw(UI.fxFrozen);
            const redCenter = grabCellFace(0, 0, 0.15);
            const redNbr = grabSolidLips(0, 5);
            UI.fxFrozen = null; FX.length = 0;
            setSetting('motion', 'full');
            dirty = true; draw(performance.now());
            const idleNbr = grabSolidLips(0, 5);
            return {
              staticNow,
              staysStaticAfterFull,
              midVsIdleCenter: diffBuf(midCenter, idleCenter),
              redDur: redLf ? redLf.dur : 0,
              redStatic: !!(redLf && redLf.staticOnly),
              redVsIdleCenter: diffBuf(redCenter, idleCenter),
              redNbrDiff: diffBuf(redNbr, idleNbr),
            };
          `));
          vpData.reducedMidEvent = midRed;
          t.equal([midRed.staticNow, midRed.staysStaticAfterFull, midRed.redDur, midRed.redStatic], [true, true, 140, true],
            `${vp.tag}: mid-event switch retires land to staticOnly without replay; fresh reduced land is 140ms static`);
          t.expect(midRed.midVsIdleCenter.changed === 0 && midRed.redVsIdleCenter.changed === 0 && midRed.redNbrDiff.changed === 0,
            `${vp.tag}: reduced-motion contact has zero solid displacement & 0 neighbor change (${JSON.stringify(midRed)})`);

          report.sizes[vp.tag] = vpData;
        }

        saveTrace('w3-s5-06-land-clearance-full', report);
      } finally {
        await p.evaluate(() => { UI.fxFrozen = null; FX.length = 0; setSetting('motion', 'system'); setSetting('effects', 'full'); });
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
  {
    name: 'W3-S5-06 still water & procedural fallback (?art=0&gl=0): i5h, i5v, and partial-clear i2v keep complete faces inside rim & clear of neighbors at desktop & 320px with 0 warm allocs',
    url: 'index.html?art=0&gl=0',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = p.viewportSize();
      const out = {};
      try {
        await p.evaluate(() => { setSetting('tipsSeen', true); setSetting('sound', false); setSetting('motion', 'full'); setSetting('effects', 'full'); });
        for (const vp of [{ tag: 'desktop-1280x800', w: 1280, h: 800 }, { tag: 'mobile-320x568', w: 320, h: 568 }]) {
          await setVp(p, vp.w, vp.h);
          await t.game('newGame', { mode: 'classic', seed: 321 });
          await t.game('act', 'hideToast');
          const res = await p.evaluate(new Function(`
            ${PIXEL_UTILS}
            const b = LAY.board, s = b.cell;
            const bezelBand = Math.max(3, Math.min(7, b.frame - 2));
            warmSprites();
            const a0 = PERF.spriteAllocs;

            // i5h@(0,0) beside tufa (0,5)
            S.board = new Array(81).fill(0); S.board[5] = 7; S.tray = [{ id: 'i5h' }, { id: 'o1' }, { id: 'o1' }];
            window.__game.act('place', 0, 0, 0);
            const lf = FX.find(f => f.type === 'land');
            const sv1 = FX.slice(); FX.length = 0; UI.fxFrozen = null; dirty = true; draw(performance.now());
            const restL = grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s);
            const rest5 = grabSolidLips(0, 5);
            FX.push(...sv1);
            UI.fxFrozen = lf.t0 + 0.32 * lf.dur;
            dirty = true; draw(UI.fxFrozen);
            const i5hPre32 = preclipViolations(lf, 0.32, s, S.board);
            const i5hBez32 = diffBuf(restL, grabRect(b.gx - bezelBand - 1, b.gy, bezelBand, s));
            const i5hNbr32 = diffBuf(rest5, grabSolidLips(0, 5));

            // i2v@(7,8) clearing row 8 beside (7,7)
            UI.fxFrozen = null; FX.length = 0;
            S.board = new Array(81).fill(0);
            for (let c = 0; c < 8; c++) S.board[8 * 9 + c] = 2;
            S.board[7 * 9 + 7] = 1;
            S.tray = [{ id: 'i2v' }, { id: 'o1' }, { id: 'o1' }];
            window.__game.act('place', 0, 7, 8);
            const df = FX.find(f => f.type === 'land');
            const sv2 = FX.slice(); FX.length = 0; UI.fxFrozen = null; dirty = true; draw(performance.now());
            const rest77 = grabSolidLips(7, 7);
            const restR = grabRect(b.gx + 9 * s + 1, b.gy + 7 * s, bezelBand, s * 2);
            FX.push(...sv2.filter(x => x.type === 'land' || x.type === 'flash'));
            UI.fxFrozen = df.t0 + 0.32 * df.dur;
            dirty = true; draw(UI.fxFrozen);
            const domPre32 = preclipViolations(df, 0.32, s, S.board);
            const domNbr32 = diffBuf(rest77, grabSolidLips(7, 7));
            const domBez32 = diffBuf(restR, grabRect(b.gx + 9 * s + 1, b.gy + 7 * s, bezelBand, s * 2));
            UI.fxFrozen = null; FX.length = 0;

            return {
              artOn: ART.on, waterOn: WATER.on,
              i5hDur: lf.dur, i5hPre32, i5hBez32, i5hNbr32,
              domDur: df.dur, domPre32, domNbr32, domBez32,
              allocDelta: PERF.spriteAllocs - a0,
              spriteCount: spriteCache.size,
            };
          `));
          out[vp.tag] = res;
          t.equal([res.artOn, res.waterOn, res.i5hDur, res.domDur, res.allocDelta], [false, false, 230, 150, 0],
            `${vp.tag} fallback: procedural still water, 230/150ms, 0 allocs`);
          t.expect(res.i5hPre32.maxRimOver <= 0 && res.i5hPre32.maxEdgeOver <= 0 && res.i5hBez32.changed === 0 && res.i5hNbr32.changed === 0,
            `${vp.tag} fallback i5h: 0 rim/neighbor overlap (${JSON.stringify({ pre: res.i5hPre32, bez: res.i5hBez32.maxD, nbr: res.i5hNbr32.maxD })})`);
          t.expect(res.domPre32.maxRimOver <= 0 && res.domPre32.maxEdgeOver <= 0 && res.domBez32.changed === 0 && res.domNbr32.changed === 0,
            `${vp.tag} fallback i2v survivor: 0 rim/neighbor/row8 overlap (${JSON.stringify({ pre: res.domPre32, bez: res.domBez32.maxD, nbr: res.domNbr32.maxD })})`);
          t.expect(res.spriteCount <= 22, `${vp.tag} fallback spriteCache <= 22 (${res.spriteCount})`);
        }
        await saveShot(t, 's506-fallback-art0-gl0');
        saveTrace('w3-s5-06-land-clearance-fallback', out);
      } finally {
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
];
