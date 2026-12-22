// WF-7 W4-B10 — W4-S3-05 (vfx-vent-independent):
// Isolate each vent ring stroke in drawFx pass two from preceding cell glow globalAlpha residue.
// Verifies the two 33-cell workloads (4-vent Springs 2,997 pts & synthetic 1-vent/4-stone 2,837 pts)
// across desktop & mobile at 160 ms and each vent's local phase QQ=0.22 in normal vs reversed cell
// traversal, retaining own decay, seated bore/liquid surge, Lite static ring, motionless Reduced mark,
// 4-vs-1 opening distinguishability at normal scale, and zero tufa in live Springs.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const OUT_DIR = process.env.W4_B10_OUT_DIR || '';

function saveTrace(t, name, data) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'traces');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2));
}

async function saveFrame(t, name) {
  if (!OUT_DIR) return null;
  const dir = path.join(OUT_DIR, 'frames', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  const outPath = path.join(dir, name);
  await t.page.screenshot({ path: outPath });
  return outPath;
}

function parseRows(rows) {
  const b = EMPTY();
  rows.forEach((line, r) => {
    for (let c = 0; c < 9; c++) b[r * 9 + c] = Number(line[c]);
  });
  return b;
}

const FOUR_VENTS_33 = [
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

const MIXED_33 = [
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

// Shared page-side helpers for inspecting drawFx vent ring strokes, liquid surge, and matched crops.
const PAGE_HELPERS = `
  function parseRgbaAlpha(style) {
    const m = String(style || '').match(/rgba\\(\\s*([0-9.]+)\\s*,\\s*([0-9.]+)\\s*,\\s*([0-9.]+)\\s*,\\s*([0-9.eE+-]+)\\s*\\)/);
    if (!m) return null;
    return { r: +m[1], g: +m[2], b: +m[3], a: +m[4] };
  }
  function grabCellCrop(r, c, inset = 1) {
    const b = LAY.board, s = b.cell;
    const x = b.gx + c * s + inset, y = b.gy + r * s + inset;
    const w = Math.max(2, s - inset * 2), h = Math.max(2, s - inset * 2);
    const px = Math.max(0, Math.round(x * DPR)), py = Math.max(0, Math.round(y * DPR));
    const pw = Math.max(1, Math.round(w * DPR)), ph = Math.max(1, Math.round(h * DPR));
    return new Uint8ClampedArray(ctx.getImageData(px, py, pw, ph).data);
  }
  function grabRingCrop(r, c) {
    // Inner 56% x 56% seated ring & aperture crop ([0.22..0.78]): encloses the vent aperture and
    // expanding seated ring while staying clear of neighboring 1.08x tile downward drop-shadow overhang (~21%).
    const inset = Math.ceil(LAY.board.cell * 0.22);
    return grabCellCrop(r, c, inset);
  }
  function rgbDiffStats(a, b) {
    let maxD = 0, sumD = 0, changed = 0, n = Math.min(a.length, b.length) / 4;
    for (let i = 0; i < n * 4; i += 4) {
      const d = Math.max(Math.abs(a[i] - b[i]), Math.abs(a[i + 1] - b[i + 1]), Math.abs(a[i + 2] - b[i + 2]));
      if (d > maxD) maxD = d;
      sumD += d;
      if (d > 8) changed++;
    }
    return { maxD: +maxD.toFixed(2), avgD: +(sumD / Math.max(1, n)).toFixed(3), changed, total: n };
  }
  function countAquaPx(buf) {
    let cnt = 0, total = buf.length / 4;
    for (let i = 0; i < buf.length; i += 4) {
      if (buf[i + 1] > 165 && buf[i + 2] > 155 && (buf[i + 1] - buf[i]) > 16) cnt++;
    }
    return { aquaPx: cnt, total, ratio: +(cnt / Math.max(1, total)).toFixed(4) };
  }
  function setupWorkload(cfg) {
    setSetting('tipsSeen', true);
    setSetting('sound', false);
    setSetting('effects', cfg.effects);
    setSetting('motion', cfg.motion);
    setCosmeticCapture({ seed: 105, waterPhase: 1.25 });
    newGame({ mode: 'springs', seed: 41 });
    if (window.__game && window.__game.act) window.__game.act('hideToast');
    window.__game.setState({
      board: cfg.board.slice(),
      tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o9' }],
      score: 0,
      heat: 12,
      groups: 0,
      placed: 0,
      springs: 0,
      clearRun: 0,
      boilHold: 1,
    });
    warmSprites();
    UI.fxFrozen = null;
    dirty = true;
    draw(performance.now());
    const spriteAllocsBefore = PERF.spriteAllocs;
    const res = doPlace(0, 0, 8);
    const fl = FX.find(f => f.type === 'flash');
    return {
      res,
      fl,
      spriteAllocsBefore,
      o9Fits: fitsAnywhere(S.board, 'o9'),
    };
  }
  function sampleVentDraw(fl, tAt, { reverse = false, isolateFlash = false, preAlpha = null, cropCells = [] } = {}) {
    const b = LAY.board, cell = b.cell;
    const origCells = fl.cells.slice();
    const savedFx = FX.slice();
    if (reverse) fl.cells = origCells.slice().reverse();
    if (isolateFlash) {
      for (let k = FX.length - 1; k >= 0; k--) {
        if (FX[k] !== fl && FX[k].type !== 'land') FX.splice(k, 1);
      }
    }

    const ventRings = [];
    const surgeArcs = [];
    const nonVentFills = [];
    let lastArc = null;
    const origArc = ctx.arc.bind(ctx);
    const origStroke = ctx.stroke.bind(ctx);
    const origFill = ctx.fill.bind(ctx);
    const origDrawFx = drawFx;

    let inDrawFx = false;
    let postDrawFxAlpha = null;
    drawFx = function (nowArg) {
      inDrawFx = true;
      if (preAlpha != null) ctx.globalAlpha = preAlpha;
      try {
        return origDrawFx.call(this, nowArg);
      } finally {
        postDrawFxAlpha = +ctx.globalAlpha.toFixed(6);
        if (preAlpha != null) ctx.globalAlpha = 1;
        inDrawFx = false;
      }
    };
    ctx.arc = function (x, y, rad, a0, a1, ccw) {
      if (inDrawFx) {
        const cc = Math.floor((x - b.gx) / cell), rr = Math.floor((y - b.gy) / cell);
        lastArc = { x, y, rad, a0, a1, r: rr, c: cc, idx: (rr >= 0 && rr < 9 && cc >= 0 && cc < 9) ? rr * 9 + cc : -1 };
      }
      return origArc(x, y, rad, a0, a1, ccw);
    };
    ctx.stroke = function (...args) {
      if (inDrawFx && lastArc && lastArc.idx >= 0) {
        const parsed = parseRgbaAlpha(ctx.strokeStyle);
        const fullCircle = Math.abs(Math.abs(lastArc.a1 - lastArc.a0) - Math.PI * 2) < 0.05;
        if (parsed && fullCircle && ((parsed.r === 145 && parsed.g === 252 && parsed.b === 232) || (parsed.r === 130 && parsed.g === 250 && parsed.b === 232))) {
          const gA = ctx.globalAlpha;
          const elapsed = Math.max(0, tAt - fl.t0);
          const antic = fl.antic || 0;
          const redNow = reducedMotion() || !!fl.staticOnly;
          const d = (!redNow && fl.delayOf) ? fl.delayOf(lastArc.idx) : 0;
          const waveDur = Math.max(1, fl.dur - antic);
          const Qw = clamp01((elapsed - antic) / waveDur);
          const phase = redNow ? clamp01(elapsed / fl.dur) : clamp01((Qw - d) / Math.max(0.01, 1 - d));
          const expectedStroke = redNow
            ? 0.88 * (1 - phase)
            : 0.88 * Math.pow(clamp01(1 - phase / 0.56), 1.6);
          ventRings.push({
            idx: lastArc.idx,
            r: lastArc.r,
            c: lastArc.c,
            phase: +phase.toFixed(6),
            strokeAlpha: +parsed.a.toFixed(6),
            canvasMultiplier: +gA.toFixed(6),
            effectiveAlpha: +(parsed.a * gA).toFixed(6),
            expectedStroke: +expectedStroke.toFixed(6),
            vRad: +lastArc.rad.toFixed(3),
            vRadFrac: +(lastArc.rad / cell).toFixed(4),
            lineWidth: +ctx.lineWidth.toFixed(3),
            compositeOp: ctx.globalCompositeOperation,
            style: String(ctx.strokeStyle),
          });
        } else if (parsed && !fullCircle && parsed.r === 236 && parsed.g === 255 && parsed.b === 252) {
          surgeArcs.push({
            idx: lastArc.idx,
            r: lastArc.r,
            c: lastArc.c,
            strokeAlpha: +parsed.a.toFixed(6),
            canvasMultiplier: +ctx.globalAlpha.toFixed(6),
            radFrac: +(lastArc.rad / cell).toFixed(4),
          });
        }
      }
      lastArc = null;
      return origStroke(...args);
    };
    ctx.fill = function (...args) {
      if (inDrawFx && ctx.globalCompositeOperation === 'lighter') {
        nonVentFills.push(+ctx.globalAlpha.toFixed(6));
      }
      return origFill(...args);
    };

    let crops = {};
    let ringCrops = {};
    try {
      UI.fxFrozen = tAt;
      dirty = true;
      draw(tAt);
      for (const idx of cropCells) {
        const cr = Math.floor(idx / 9), cc = idx % 9;
        crops[idx] = grabCellCrop(cr, cc, 1);
        ringCrops[idx] = grabRingCrop(cr, cc);
      }
    } finally {
      drawFx = origDrawFx;
      ctx.arc = origArc;
      ctx.stroke = origStroke;
      ctx.fill = origFill;
      fl.cells = origCells;
      FX.length = 0;
      FX.push(...savedFx);
    }

    return {
      tOffsetMs: +(tAt - fl.t0).toFixed(3),
      ventRings,
      surgeArcs,
      nonVentFillAlphas: [...new Set(nonVentFills)],
      postDrawFxAlpha,
      crops,
      ringCrops,
      fxCount: FX.length,
    };
  }
`;

export const tests = [
  {
    name: 'W4-S3-05 (vfx-vent-independent): synthetic 33-cell mixed clear vent (2,3) ring opacity, matched crop, decay curve, Lite static ring & pre-call state restore are traversal-order independent',
    url: 'index.html?gl=force',
    async run(t) {
      const p = t.page;
      await t.game('act', 'loadAllArt');
      await t.game('newGame', { mode: 'springs', seed: 41 });
      await p.waitForFunction(() => window.__game.isIdle() && !ART.loading && ART.paintedState !== 'pending', null, { timeout: 15000 });

      const mixedBoard = parseRows(MIXED_33);
      const report = await p.evaluate(new Function('mixedBoard', `
        ${PAGE_HELPERS}
        // 1. Live Springs zero-tufa check (CD-WF6-01): start real Springs & place several moves
        setSetting('tipsSeen', true);
        setSetting('sound', false);
        newGame({ mode: 'springs', seed: 19 });
        let liveSpringsTufa = S.board.filter(v => v === 7).length;
        for (let step = 0; step < 6 && !S.over; step++) {
          const h = findHint(S);
          if (!h) break;
          doPlace(h.slot, h.r, h.c);
          liveSpringsTufa += S.board.filter(v => v === 7).length;
        }

        // 2. Synthetic 33-cell mixed workload (Full motion)
        const w = setupWorkload({ board: mixedBoard, effects: 'full', motion: 'full' });
        const fl = w.fl;
        const antic = fl.antic || 0;
        const waveDur = Math.max(1, fl.dur - antic);
        const ventIdx = 2 * 9 + 3; // (2,3)
        const dVent = fl.delayOf ? fl.delayOf(ventIdx) : 0;
        const tForQQ = qq => fl.t0 + antic + (dVent + qq * (1 - dVent)) * waveDur;
        const t160 = fl.t0 + 160;
        const t22 = tForQQ(0.22);

        const norm160Full = sampleVentDraw(fl, t160, { reverse: false, isolateFlash: false, cropCells: [ventIdx] });
        const rev160Full = sampleVentDraw(fl, t160, { reverse: true, isolateFlash: false, cropCells: [ventIdx] });
        const norm160Iso = sampleVentDraw(fl, t160, { reverse: false, isolateFlash: true, cropCells: [ventIdx] });
        const rev160Iso = sampleVentDraw(fl, t160, { reverse: true, isolateFlash: true, cropCells: [ventIdx] });

        const norm22Iso = sampleVentDraw(fl, t22, { reverse: false, isolateFlash: true, cropCells: [ventIdx] });
        const rev22Iso = sampleVentDraw(fl, t22, { reverse: true, isolateFlash: true, cropCells: [ventIdx] });

        // Pre-call drawing state restoration check (caller enters drawFx with globalAlpha=0.73)
        const preStateCheck = sampleVentDraw(fl, t160, { reverse: false, isolateFlash: true, preAlpha: 0.73 });

        // Decay sweep on vent (2,3): QQ = 0.05, 0.22, 0.40, 0.50 (active > 8-bit floor) and 0.60 (retired)
        const decaySweep = [];
        for (const qq of [0.05, 0.22, 0.40, 0.50, 0.60]) {
          const ts = tForQQ(qq);
          const sn = sampleVentDraw(fl, ts, { reverse: false, isolateFlash: true });
          const sr = sampleVentDraw(fl, ts, { reverse: true, isolateFlash: true });
          decaySweep.push({
            qq,
            normal: sn.ventRings[0] || null,
            reversed: sr.ventRings[0] || null,
          });
        }

        // Lite staticVentRing check on same mixed workload
        const wLite = setupWorkload({ board: mixedBoard, effects: 'lite', motion: 'full' });
        const flL = wLite.fl;
        const t160L = flL.t0 + 160;
        const liteNorm = sampleVentDraw(flL, t160L, { reverse: false, isolateFlash: true });
        const liteRev = sampleVentDraw(flL, t160L, { reverse: true, isolateFlash: true });

        const spriteAllocsDelta = PERF.spriteAllocs - w.spriteAllocsBefore;
        const spriteCount = spriteCache.size;

        // Leave full-motion mixed workload frozen at 160 ms (normal order) for visual capture
        const wCap = setupWorkload({ board: mixedBoard, effects: 'full', motion: 'full' });
        UI.fxFrozen = wCap.fl.t0 + 160;
        dirty = true; draw(UI.fxFrozen);

        return {
          liveSpringsTufa,
          workload: {
            ok: !!w.res.ok,
            G: w.res.G,
            points: w.res.points,
            clearedCount: w.res.cleared.length,
            vents: w.res.vents,
            stones: w.res.stones,
            o9Fits: w.o9Fits,
            dVent: +dVent.toFixed(4),
            t22OffsetMs: +(t22 - fl.t0).toFixed(2),
          },
          at160: {
            normal: norm160Full.ventRings[0] || null,
            reversed: rev160Full.ventRings[0] || null,
            surgeNormal: norm160Full.surgeArcs.filter(a => a.idx === ventIdx),
            nonVentFillAlphas: norm160Full.nonVentFillAlphas,
            fullRingCropDiff: rgbDiffStats(norm160Full.ringCrops[ventIdx], rev160Full.ringCrops[ventIdx]),
            isoRingCropDiff: rgbDiffStats(norm160Iso.ringCrops[ventIdx], rev160Iso.ringCrops[ventIdx]),
            isoAquaNorm: countAquaPx(norm160Iso.ringCrops[ventIdx]),
            isoAquaRev: countAquaPx(rev160Iso.ringCrops[ventIdx]),
          },
          at22: {
            normal: norm22Iso.ventRings[0] || null,
            reversed: rev22Iso.ventRings[0] || null,
            surgeNormal: norm22Iso.surgeArcs.filter(a => a.idx === ventIdx),
            isoRingCropDiff: rgbDiffStats(norm22Iso.ringCrops[ventIdx], rev22Iso.ringCrops[ventIdx]),
            isoAquaNorm: countAquaPx(norm22Iso.ringCrops[ventIdx]),
            isoAquaRev: countAquaPx(rev22Iso.ringCrops[ventIdx]),
          },
          preStateCheck: {
            ring: preStateCheck.ventRings[0] || null,
            postDrawFxAlpha: preStateCheck.postDrawFxAlpha,
          },
          decaySweep,
          lite160: {
            normal: liteNorm.ventRings[0] || null,
            reversed: liteRev.ventRings[0] || null,
          },
          fxCount: w.fl ? FX.length : 0,
          spriteAllocsDelta,
          spriteCount,
        };
      `), mixedBoard);

      await saveFrame(t, 'w4-b10-mixed33-160ms-normal.png');
      // Reverse f.cells at the exact same frozen frame and capture matched reversed frame
      await p.evaluate(() => {
        const fl = FX.find(f => f.type === 'flash');
        if (fl) fl.cells = fl.cells.slice().reverse();
        dirty = true; draw(UI.fxFrozen);
      });
      await saveFrame(t, 'w4-b10-mixed33-160ms-reversed.png');
      await p.evaluate(() => { UI.fxFrozen = null; setCosmeticCapture({ reset: true }); FX.length = 0; });

      saveTrace(t, `w4-b10-mixed33-${t.viewport}.json`, { viewport: t.viewport, report });

      t.equal(report.liveSpringsTufa, 0, 'live Springs gameplay remains 100% free of tufa (CD-WF6-01)');
      t.equal(
        [report.workload.ok, report.workload.G, report.workload.points, report.workload.clearedCount, report.workload.vents, report.workload.stones, report.workload.o9Fits],
        [true, 4, 2837, 33, 1, 4, true],
        'synthetic 33-cell mixed clear matches contracted 4 groups, 2,837 pts, 1 vent, 4 stones, o9 playable',
      );

      for (const [label, sample] of [['160ms', report.at160], ['local QQ=0.22', report.at22]]) {
        t.expect(!!sample.normal && !!sample.reversed, `${label}: vent (2,3) ring stroked in both traversal orders`);
        t.expect(Math.abs(sample.normal.canvasMultiplier - 1) <= 1e-4, `${label} normal: canvas globalAlpha multiplier is 1.0 (got ${sample.normal.canvasMultiplier})`);
        t.expect(Math.abs(sample.reversed.canvasMultiplier - 1) <= 1e-4, `${label} reversed: canvas globalAlpha multiplier is 1.0 (got ${sample.reversed.canvasMultiplier})`);
        const diff = Math.abs(sample.normal.effectiveAlpha - sample.reversed.effectiveAlpha);
        t.expect(diff <= 0.01, `${label}: effective stroke opacity matches within 0.01 across normal (${sample.normal.effectiveAlpha}) vs reversed (${sample.reversed.effectiveAlpha}), delta=${diff.toFixed(6)}`);
        t.expect(Math.abs(sample.normal.effectiveAlpha - sample.normal.expectedStroke) <= 0.002,
          `${label}: effective opacity (${sample.normal.effectiveAlpha}) equals own decay envelope (${sample.normal.expectedStroke})`);
        t.expect(sample.normal.vRadFrac >= 0.175 && sample.normal.vRadFrac <= 0.325,
          `${label}: seated ring radius stays inside brass lugs (${sample.normal.vRadFrac} * cell)`);
        t.expect(sample.surgeNormal.length >= 1, `${label}: liquid surge specular arc renders in Pass 1`);
        t.expect(sample.isoRingCropDiff.maxD <= 2 && sample.isoRingCropDiff.avgD <= 0.25,
          `${label}: spray-isolated vent ring crop matches across normal vs reversed (${JSON.stringify(sample.isoRingCropDiff)})`);
        t.equal(sample.isoAquaNorm.aquaPx, sample.isoAquaRev.aquaPx,
          `${label}: full-cell aqua pixel count identical across normal vs reversed (${sample.isoAquaNorm.aquaPx} vs ${sample.isoAquaRev.aquaPx})`);
      }

      t.expect(report.at160.fullRingCropDiff.maxD <= 2 && report.at160.fullRingCropDiff.avgD <= 0.25,
        `160ms full-scene fixed-cosmetic vent ring crop matches across normal vs reversed (${JSON.stringify(report.at160.fullRingCropDiff)})`);
      t.expect(report.at160.nonVentFillAlphas.every(a => Math.abs(a - 1) <= 1e-4),
        `non-vent Pass 2 highlights start at unit globalAlpha (${report.at160.nonVentFillAlphas.join(',')})`);

      // Pre-call state preservation check
      t.expect(!!report.preStateCheck.ring && Math.abs(report.preStateCheck.ring.canvasMultiplier - 1) <= 1e-4,
        `pre-call non-unit globalAlpha isolated from vent stroke (got ${report.preStateCheck.ring?.canvasMultiplier})`);
      t.expect(Math.abs(report.preStateCheck.postDrawFxAlpha - 0.73) <= 1e-4,
        `drawFx Pass 2 restores previous drawing state globalAlpha=0.73 (got ${report.preStateCheck.postDrawFxAlpha})`);

      // Own decay curve check: strictly monotone through QQ < 0.56 and absent at QQ >= 0.56
      const activeDecay = report.decaySweep.slice(0, 4);
      for (const step of activeDecay) {
        t.expect(!!step.normal && !!step.reversed, `decay QQ=${step.qq}: active in both orders`);
        t.expect(Math.abs(step.normal.canvasMultiplier - 1) <= 1e-4 && Math.abs(step.reversed.canvasMultiplier - 1) <= 1e-4,
          `decay QQ=${step.qq}: unit multiplier in both orders (${step.normal.canvasMultiplier}/${step.reversed.canvasMultiplier})`);
        t.expect(Math.abs(step.normal.effectiveAlpha - step.reversed.effectiveAlpha) <= 0.01,
          `decay QQ=${step.qq}: normal (${step.normal.effectiveAlpha}) == reversed (${step.reversed.effectiveAlpha})`);
        t.expect(Math.abs(step.normal.effectiveAlpha - step.normal.expectedStroke) <= 0.002,
          `decay QQ=${step.qq}: matches 0.88*(1-QQ/0.56)^1.6 (${step.normal.effectiveAlpha} vs ${step.normal.expectedStroke})`);
      }
      t.expect(
        activeDecay[0].normal.effectiveAlpha > activeDecay[1].normal.effectiveAlpha &&
        activeDecay[1].normal.effectiveAlpha > activeDecay[2].normal.effectiveAlpha &&
        activeDecay[2].normal.effectiveAlpha > activeDecay[3].normal.effectiveAlpha &&
        activeDecay[3].normal.effectiveAlpha > 0,
        `vent ring retains strictly decreasing local decay (${activeDecay.map(s => s.normal.effectiveAlpha).join(' > ')})`,
      );
      t.equal([report.decaySweep[4].normal, report.decaySweep[4].reversed], [null, null], 'vent ring retires cleanly at QQ=0.60 (>=0.56)');

      // Lite staticVentRing order independence
      t.expect(!!report.lite160.normal && !!report.lite160.reversed, 'Lite 160ms: static vent ring active in both orders');
      t.expect(Math.abs(report.lite160.normal.canvasMultiplier - 1) <= 1e-4 && Math.abs(report.lite160.reversed.canvasMultiplier - 1) <= 1e-4,
        `Lite 160ms: unit globalAlpha in both orders (${report.lite160.normal.canvasMultiplier}/${report.lite160.reversed.canvasMultiplier})`);
      t.expect(Math.abs(report.lite160.normal.effectiveAlpha - report.lite160.reversed.effectiveAlpha) <= 0.01,
        `Lite 160ms: normal (${report.lite160.normal.effectiveAlpha}) == reversed (${report.lite160.reversed.effectiveAlpha})`);
      t.expect(Math.abs(report.lite160.normal.vRadFrac - 0.42) <= 0.005,
        `Lite 160ms: fixed seated staticVentRing radius 0.42*cell (got ${report.lite160.normal.vRadFrac})`);

      t.expect(report.fxCount <= 180, `active FX stays <=180 (${report.fxCount})`);
      t.equal(report.spriteAllocsDelta, 0, '0 warm sprite allocations during 33-cell clear');
      t.expect(report.spriteCount <= 22, `spriteCache <=22 (${report.spriteCount})`);
    },
  },
  {
    name: 'W4-S3-05 (vfx-vent-independent): 33-cell 4-vent clear (2,997 pts) rings at 160 ms & each vent local 0.22 are order-independent, 4 vs 1 openings distinguishable at normal scale, with motionless Reduced mark',
    url: 'index.html?gl=force',
    async run(t) {
      const p = t.page;
      await t.game('act', 'loadAllArt');
      await t.game('newGame', { mode: 'springs', seed: 41 });
      await p.waitForFunction(() => window.__game.isIdle() && !ART.loading && ART.paintedState !== 'pending', null, { timeout: 15000 });

      const fourVentsBoard = parseRows(FOUR_VENTS_33);
      const mixedBoard = parseRows(MIXED_33);
      const report = await p.evaluate(new Function('arg', `
        const { fourVentsBoard, mixedBoard } = arg;
        ${PAGE_HELPERS}
        const fourVentIds = [1, 22, 42, 53]; // (0,1), (2,4), (4,6), (5,8)
        const mixedVentId = 21;              // (2,3)

        // 1. 33-cell 4-vent Full motion workload
        const w4 = setupWorkload({ board: fourVentsBoard, effects: 'full', motion: 'full' });
        const fl4 = w4.fl;
        const antic4 = fl4.antic || 0;
        const waveDur4 = Math.max(1, fl4.dur - antic4);

        // Hold at 160 ms
        const t160 = fl4.t0 + 160;
        const s160Norm = sampleVentDraw(fl4, t160, { reverse: false, isolateFlash: true, cropCells: fourVentIds });
        const s160Rev = sampleVentDraw(fl4, t160, { reverse: true, isolateFlash: true, cropCells: fourVentIds });
        const byIdx = arr => Object.fromEntries(arr.map(x => [x.idx, x]));
        const at160 = {
          normal: byIdx(s160Norm.ventRings),
          reversed: byIdx(s160Rev.ventRings),
          ringCropDiffs: Object.fromEntries(fourVentIds.map(idx => [idx, rgbDiffStats(s160Norm.ringCrops[idx], s160Rev.ringCrops[idx])])),
        };

        // Hold at EACH of the 4 vents' own local QQ = 0.22
        const perVent22 = {};
        for (const idx of fourVentIds) {
          const d = fl4.delayOf ? fl4.delayOf(idx) : 0;
          const t22 = fl4.t0 + antic4 + (d + 0.22 * (1 - d)) * waveDur4;
          const sn = sampleVentDraw(fl4, t22, { reverse: false, isolateFlash: true, cropCells: [idx, 0] }); // compare vent cell vs ceramic (0,0)
          const sr = sampleVentDraw(fl4, t22, { reverse: true, isolateFlash: true, cropCells: [idx] });
          perVent22[idx] = {
            r: Math.floor(idx / 9),
            c: idx % 9,
            d: +d.toFixed(4),
            tOffsetMs: +(t22 - fl4.t0).toFixed(2),
            normal: sn.ventRings.find(x => x.idx === idx) || null,
            reversed: sr.ventRings.find(x => x.idx === idx) || null,
            surgeCount: sn.surgeArcs.filter(x => x.idx === idx).length,
            ringCropDiff: rgbDiffStats(sn.ringCrops[idx], sr.ringCrops[idx]),
            ventAqua: countAquaPx(sn.ringCrops[idx]),
            ventAquaRev: countAquaPx(sr.ringCrops[idx]),
            ceramicControlAqua: countAquaPx(sn.ringCrops[0]),
          };
        }

        // Also sample mixed 1-vent at its own local QQ = 0.22 across all 5 probe cells to confirm 4 vs 1 distinguishability
        const w1 = setupWorkload({ board: mixedBoard, effects: 'full', motion: 'full' });
        const fl1 = w1.fl;
        const d1 = fl1.delayOf ? fl1.delayOf(mixedVentId) : 0;
        const t1_22 = fl1.t0 + (fl1.antic || 0) + (d1 + 0.22 * (1 - d1)) * Math.max(1, fl1.dur - (fl1.antic || 0));
        const m1Iso = sampleVentDraw(fl1, t1_22, { reverse: false, isolateFlash: true, cropCells: [mixedVentId, ...fourVentIds] });
        const fullDistinguish = {
          fourVentStrokeIndices: fourVentIds.filter(idx => !!perVent22[idx].normal),
          mixedStrokeIndices: m1Iso.ventRings.map(x => x.idx),
          mixedVentAqua: countAquaPx(m1Iso.crops[mixedVentId]),
          mixedNonVentAquas: Object.fromEntries(fourVentIds.map(idx => [idx, countAquaPx(m1Iso.crops[idx])])),
        };

        // 2. Reduced motion (still mark, zero travel, 4 openings vs 1 opening, order independent)
        const w4Red = setupWorkload({ board: fourVentsBoard, effects: 'full', motion: 'reduced' });
        const fl4R = w4Red.fl;
        const r4_40N = sampleVentDraw(fl4R, fl4R.t0 + 40, { reverse: false, isolateFlash: true, cropCells: fourVentIds });
        const r4_80N = sampleVentDraw(fl4R, fl4R.t0 + 80, { reverse: false, isolateFlash: true, cropCells: [...fourVentIds, 0] });
        const r4_80R = sampleVentDraw(fl4R, fl4R.t0 + 80, { reverse: true, isolateFlash: true, cropCells: fourVentIds });
        const r4NonFlashFx = FX.filter(f => f.type === 'drop' || f.type === 'shard' || f.type === 'steam').length;

        const w1Red = setupWorkload({ board: mixedBoard, effects: 'full', motion: 'reduced' });
        const fl1R = w1Red.fl;
        const r1_40N = sampleVentDraw(fl1R, fl1R.t0 + 40, { reverse: false, isolateFlash: true, cropCells: [mixedVentId] });
        const r1_80N = sampleVentDraw(fl1R, fl1R.t0 + 80, { reverse: false, isolateFlash: true, cropCells: [mixedVentId, ...fourVentIds] });
        const r1_80R = sampleVentDraw(fl1R, fl1R.t0 + 80, { reverse: true, isolateFlash: true, cropCells: [mixedVentId] });
        const r1NonFlashFx = FX.filter(f => f.type === 'drop' || f.type === 'shard' || f.type === 'steam').length;

        const spriteAllocsDelta = PERF.spriteAllocs - w4.spriteAllocsBefore;
        const spriteCount = spriteCache.size;

        return {
          workload4: {
            ok: !!w4.res.ok,
            G: w4.res.G,
            points: w4.res.points,
            clearedCount: w4.res.cleared.length,
            vents: w4.res.vents,
            stones: w4.res.stones,
            o9Fits: w4.o9Fits,
          },
          at160,
          perVent22,
          fullDistinguish,
          reduced4: {
            staticOnly: !!fl4R.staticOnly,
            nonFlashTravelFx: r4NonFlashFx,
            at40: byIdx(r4_40N.ventRings),
            at80Normal: byIdx(r4_80N.ventRings),
            at80Reversed: byIdx(r4_80R.ventRings),
            cropDiffs80: Object.fromEntries(fourVentIds.map(idx => [idx, rgbDiffStats(r4_80N.crops[idx], r4_80R.crops[idx])])),
            ventAquas80: Object.fromEntries(fourVentIds.map(idx => [idx, countAquaPx(r4_80N.crops[idx])])),
            ceramicControlAqua80: countAquaPx(r4_80N.crops[0]),
          },
          reduced1: {
            staticOnly: !!fl1R.staticOnly,
            nonFlashTravelFx: r1NonFlashFx,
            at40: r1_40N.ventRings,
            at80Normal: r1_80N.ventRings,
            at80Reversed: r1_80R.ventRings,
            cropDiff80: rgbDiffStats(r1_80N.crops[mixedVentId], r1_80R.crops[mixedVentId]),
            ventAqua80: countAquaPx(r1_80N.crops[mixedVentId]),
            nonVentAquas80: Object.fromEntries(fourVentIds.map(idx => [idx, countAquaPx(r1_80N.crops[idx])])),
          },
          fxCount: FX.length,
          spriteAllocsDelta,
          spriteCount,
        };
      `), { fourVentsBoard, mixedBoard });

      // Capture visual comparison frames: 4-vent Full 160ms, 4-vent Reduced 80ms, 1-vent Reduced 80ms
      await p.evaluate(new Function('fourVentsBoard', `
        ${PAGE_HELPERS}
        const w = setupWorkload({ board: fourVentsBoard, effects: 'full', motion: 'full' });
        UI.fxFrozen = w.fl.t0 + 160;
        dirty = true; draw(UI.fxFrozen);
      `), fourVentsBoard);
      await saveFrame(t, 'w4-b10-fourvents33-160ms-full.png');

      await p.evaluate(new Function('fourVentsBoard', `
        ${PAGE_HELPERS}
        const w = setupWorkload({ board: fourVentsBoard, effects: 'full', motion: 'reduced' });
        UI.fxFrozen = w.fl.t0 + 80;
        dirty = true; draw(UI.fxFrozen);
      `), fourVentsBoard);
      await saveFrame(t, 'w4-b10-fourvents33-80ms-reduced.png');

      await p.evaluate(new Function('mixedBoard', `
        ${PAGE_HELPERS}
        const w = setupWorkload({ board: mixedBoard, effects: 'full', motion: 'reduced' });
        UI.fxFrozen = w.fl.t0 + 80;
        dirty = true; draw(UI.fxFrozen);
      `), mixedBoard);
      await saveFrame(t, 'w4-b10-mixed33-80ms-reduced.png');

      await p.evaluate(() => { UI.fxFrozen = null; setCosmeticCapture({ reset: true }); FX.length = 0; });

      saveTrace(t, `w4-b10-fourvents33-${t.viewport}.json`, { viewport: t.viewport, report });

      t.equal(
        [report.workload4.ok, report.workload4.G, report.workload4.points, report.workload4.clearedCount, report.workload4.vents, report.workload4.stones, report.workload4.o9Fits],
        [true, 4, 2997, 33, 4, 0, true],
        '33-cell 4-vent clear matches contracted 4 groups, 2,997 pts, 4 vents, 0 stones, o9 playable',
      );

      // At 160 ms, vents (2,4)=22, (4,6)=42, (5,8)=53 are active (d<=0.12 < Qw=0.1903); (0,1)=1 is still waiting (d=0.25)
      for (const idx of [22, 42, 53]) {
        const n = report.at160.normal[idx], r = report.at160.reversed[idx];
        t.expect(!!n && !!r, `160ms vent idx=${idx}: active in both normal & reversed traversal`);
        t.expect(Math.abs(n.canvasMultiplier - 1) <= 1e-4 && Math.abs(r.canvasMultiplier - 1) <= 1e-4,
          `160ms vent idx=${idx}: unit globalAlpha in both orders (${n.canvasMultiplier}/${r.canvasMultiplier})`);
        const diff = Math.abs(n.effectiveAlpha - r.effectiveAlpha);
        t.expect(diff <= 0.01, `160ms vent idx=${idx}: effective opacity normal (${n.effectiveAlpha}) == reversed (${r.effectiveAlpha}), delta=${diff.toFixed(6)}`);
        t.expect(Math.abs(n.effectiveAlpha - n.expectedStroke) <= 0.002,
          `160ms vent idx=${idx}: effective opacity matches own decay (${n.effectiveAlpha} vs ${n.expectedStroke})`);
        const cd = report.at160.ringCropDiffs[idx];
        t.expect(cd.maxD <= 2 && cd.avgD <= 0.25, `160ms vent idx=${idx}: spray-isolated ring crop matches (${JSON.stringify(cd)})`);
      }

      // At EACH of the 4 vents' local QQ = 0.22: all 4 vents independent of traversal order & visibly aqua vs ceramic
      for (const idx of [1, 22, 42, 53]) {
        const v = report.perVent22[idx];
        t.expect(!!v.normal && !!v.reversed, `QQ=0.22 vent idx=${idx}: active in both orders`);
        t.expect(Math.abs(v.normal.canvasMultiplier - 1) <= 1e-4 && Math.abs(v.reversed.canvasMultiplier - 1) <= 1e-4,
          `QQ=0.22 vent idx=${idx}: unit globalAlpha in both orders (${v.normal.canvasMultiplier}/${v.reversed.canvasMultiplier})`);
        const diff = Math.abs(v.normal.effectiveAlpha - v.reversed.effectiveAlpha);
        t.expect(diff <= 0.01, `QQ=0.22 vent idx=${idx}: effective opacity normal (${v.normal.effectiveAlpha}) == reversed (${v.reversed.effectiveAlpha}), delta=${diff.toFixed(6)}`);
        t.expect(Math.abs(v.normal.effectiveAlpha - v.normal.expectedStroke) <= 0.002,
          `QQ=0.22 vent idx=${idx}: matches own decay envelope (${v.normal.effectiveAlpha} vs ${v.normal.expectedStroke})`);
        t.expect(v.normal.vRadFrac >= 0.25 && v.normal.vRadFrac <= 0.32,
          `QQ=0.22 vent idx=${idx}: seated expanding radius stays inside lugs (${v.normal.vRadFrac} * cell)`);
        t.expect(v.surgeCount >= 1, `QQ=0.22 vent idx=${idx}: liquid surge present`);
        t.expect(v.ringCropDiff.maxD <= 2 && v.ringCropDiff.avgD <= 0.25,
          `QQ=0.22 vent idx=${idx}: spray-isolated ring crop matches across order (${JSON.stringify(v.ringCropDiff)})`);
        t.equal(v.ventAqua.aquaPx, v.ventAquaRev.aquaPx,
          `QQ=0.22 vent idx=${idx}: aqua pixel count identical across order (${v.ventAqua.aquaPx} vs ${v.ventAquaRev.aquaPx})`);
        t.expect(v.ventAqua.aquaPx >= 12 && v.ventAqua.aquaPx > v.ceramicControlAqua.aquaPx,
          `QQ=0.22 vent idx=${idx}: clearly distinguishable from ceramic (${v.ventAqua.aquaPx} vs ${v.ceramicControlAqua.aquaPx} aqua px)`);
      }

      // 4 vs 1 distinguishability in Full motion
      t.equal(report.fullDistinguish.fourVentStrokeIndices, [1, 22, 42, 53], '4-vent workload renders 4 distinct opening rings');
      t.equal(report.fullDistinguish.mixedStrokeIndices, [21], 'mixed 1-vent workload renders exactly 1 opening ring at (2,3)');
      t.expect(report.fullDistinguish.mixedVentAqua.aquaPx >= 12,
        `mixed 1-vent opening at (2,3) has clear aqua signal (${report.fullDistinguish.mixedVentAqua.aquaPx} px)`);
      for (const idx of [1, 22, 42, 53]) {
        t.expect(report.fullDistinguish.mixedVentAqua.aquaPx > report.fullDistinguish.mixedNonVentAquas[idx].aquaPx,
          `mixed 1-vent (2,3) aqua (${report.fullDistinguish.mixedVentAqua.aquaPx}) exceeds non-vent idx=${idx} (${report.fullDistinguish.mixedNonVentAquas[idx].aquaPx})`);
      }

      // Reduced motion: stationary still mark (0 travel), 4 vs 1 distinct, order-independent, own decay
      t.equal([report.reduced4.staticOnly, report.reduced4.nonFlashTravelFx], [true, 0], 'Reduced 4-vent: staticOnly with 0 travel particles');
      t.equal([report.reduced1.staticOnly, report.reduced1.nonFlashTravelFx], [true, 0], 'Reduced 1-vent: staticOnly with 0 travel particles');
      t.equal(Object.keys(report.reduced4.at80Normal).map(Number).sort((a, b) => a - b), [1, 22, 42, 53], 'Reduced 4-vent shows all 4 stationary marks');
      t.equal(report.reduced1.at80Normal.map(x => x.idx), [21], 'Reduced 1-vent shows exactly 1 stationary mark at (2,3)');

      for (const idx of [1, 22, 42, 53]) {
        const s40 = report.reduced4.at40[idx], s80N = report.reduced4.at80Normal[idx], s80R = report.reduced4.at80Reversed[idx];
        t.expect(!!s40 && !!s80N && !!s80R, `Reduced 4-vent idx=${idx}: still mark present at 40ms & 80ms`);
        t.expect(Math.abs(s40.vRadFrac - 0.42) <= 0.005 && Math.abs(s80N.vRadFrac - 0.42) <= 0.005 && Math.abs(s40.vRad - s80N.vRad) <= 0.05,
          `Reduced 4-vent idx=${idx}: motionless ring radius stays fixed at 0.42*cell (${s40.vRadFrac} -> ${s80N.vRadFrac})`);
        t.expect(Math.abs(s80N.canvasMultiplier - 1) <= 1e-4 && Math.abs(s80R.canvasMultiplier - 1) <= 1e-4,
          `Reduced 4-vent idx=${idx}: unit globalAlpha in both orders`);
        t.expect(Math.abs(s80N.effectiveAlpha - s80R.effectiveAlpha) <= 0.01,
          `Reduced 4-vent idx=${idx}: normal (${s80N.effectiveAlpha}) == reversed (${s80R.effectiveAlpha})`);
        t.expect(s40.effectiveAlpha > s80N.effectiveAlpha && s80N.effectiveAlpha > 0,
          `Reduced 4-vent idx=${idx}: retains own calm fade (${s40.effectiveAlpha} -> ${s80N.effectiveAlpha})`);
        t.expect(report.reduced4.ventAquas80[idx].aquaPx >= 12 && report.reduced4.ventAquas80[idx].aquaPx > report.reduced4.ceramicControlAqua80.aquaPx,
          `Reduced 4-vent idx=${idx}: stationary aqua mark distinguishes vent (${report.reduced4.ventAquas80[idx].aquaPx} vs ${report.reduced4.ceramicControlAqua80.aquaPx})`);
      }

      const r1_40 = report.reduced1.at40[0], r1_80N = report.reduced1.at80Normal[0], r1_80R = report.reduced1.at80Reversed[0];
      t.expect(!!r1_40 && !!r1_80N && !!r1_80R, 'Reduced 1-vent (2,3): still mark present at 40ms & 80ms');
      t.expect(Math.abs(r1_40.vRadFrac - 0.42) <= 0.005 && Math.abs(r1_80N.vRadFrac - 0.42) <= 0.005,
        `Reduced 1-vent (2,3): fixed still ring radius 0.42*cell (${r1_40.vRadFrac} -> ${r1_80N.vRadFrac})`);
      t.expect(Math.abs(r1_80N.effectiveAlpha - r1_80R.effectiveAlpha) <= 0.01,
        `Reduced 1-vent (2,3): normal (${r1_80N.effectiveAlpha}) == reversed (${r1_80R.effectiveAlpha})`);
      t.expect(r1_40.effectiveAlpha > r1_80N.effectiveAlpha && r1_80N.effectiveAlpha > 0,
        `Reduced 1-vent (2,3): retains own calm fade (${r1_40.effectiveAlpha} -> ${r1_80N.effectiveAlpha})`);
      t.expect(report.reduced1.ventAqua80.aquaPx >= 12,
        `Reduced 1-vent (2,3): clear stationary aqua signal (${report.reduced1.ventAqua80.aquaPx} px)`);
      for (const idx of [1, 22, 42, 53]) {
        t.expect(report.reduced1.ventAqua80.aquaPx > report.reduced1.nonVentAquas80[idx].aquaPx,
          `Reduced 1-vent (2,3) aqua (${report.reduced1.ventAqua80.aquaPx}) exceeds non-vent idx=${idx} (${report.reduced1.nonVentAquas80[idx].aquaPx})`);
      }

      t.expect(report.fxCount <= 180, `active FX stays <=180 (${report.fxCount})`);
      t.equal(report.spriteAllocsDelta, 0, '0 warm sprite allocations');
      t.expect(report.spriteCount <= 22, `spriteCache <=22 (${report.spriteCount})`);
    },
  },
];
