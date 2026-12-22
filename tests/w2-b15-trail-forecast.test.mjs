// W2-B15 / W3-S1-02 (thermal_queued_bar_identity):
// Trail UP NEXT forecast uses one pitch per upcoming tray with width and height allocated to its ordered masks,
// preserves 5:4 ratio on Grand Promenade (i2v, i5h, i4h), retains two separate groups of three on Tufa Terrace Trail,
// agrees with on-demand boardSummary (R key) before refill, after refill, and after Undo across refill,
// keeps the forecast rail strictly passive, and adds 0 warm sprite allocations (<= 22 sprites).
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

async function captureForecastGeometry(page) {
  return page.evaluate(() => {
    warmSprites();
    const calls = [];
    const origDrawMini = drawMiniPiece;
    drawMiniPiece = function (id, cx, cy, maxW, maxH, maxCell = 13) {
      const pc = PIECES[id];
      const s = Math.max(3, Math.min(maxCell, maxW / pc.wd, maxH / pc.h));
      calls.push({
        id,
        name: pc.name,
        wd: pc.wd,
        h: pc.h,
        cx: +cx.toFixed(2),
        cy: +cy.toFixed(2),
        maxW: +maxW.toFixed(2),
        maxH: +maxH.toFixed(2),
        s: +s.toFixed(2),
        spanW: +(pc.wd * s).toFixed(2),
        spanH: +(pc.h * s).toFixed(2),
      });
      return origDrawMini(id, cx, cy, maxW, maxH, maxCell);
    };
    const a0 = PERF.spriteAllocs;
    try { dirty = true; draw(performance.now()); } finally { drawMiniPiece = origDrawMini; }

    // Inspect grayscale contrast inside each drawn forecast bounding box vs dark rail background
    const grayStats = calls.map(c => {
      const x0 = Math.max(0, Math.floor((c.cx - c.spanW / 2 - 2) * DPR));
      const y0 = Math.max(0, Math.floor((c.cy - c.spanH / 2 - 2) * DPR));
      const w = Math.max(2, Math.ceil((c.spanW + 4) * DPR));
      const h = Math.max(2, Math.ceil((c.spanH + 4) * DPR));
      const d = ctx.getImageData(x0, y0, w, h).data;
      let minL = 255, maxL = 0, brightPx = 0;
      for (let i = 0; i < d.length; i += 4) {
        const l = 0.2126 * d[i] + 0.7152 * d[i + 1] + 0.0722 * d[i + 2];
        if (l < minL) minL = l;
        if (l > maxL) maxL = l;
        if (l >= 70) brightPx++;
      }
      return { id: c.id, minL: +minL.toFixed(1), maxL: +maxL.toFixed(1), contrastDelta: +(maxL - minL).toFixed(1), brightPx };
    });

    return {
      vw: VW,
      vh: VH,
      land: !!LAY.land,
      info: { x: +LAY.info.x.toFixed(1), y: +LAY.info.y.toFixed(1), w: +LAY.info.w.toFixed(1), h: +LAY.info.h.toFixed(1) },
      queue: S.queue.slice(),
      tray: S.tray.map(x => (x ? x.id : null)),
      calls,
      grayStats,
      allocDelta: PERF.spriteAllocs - a0,
      spriteCount: spriteCache.size,
      summary: boardSummary(),
    };
  });
}

async function readViaKeyR(page) {
  await page.evaluate(() => {
    const cvEl = document.getElementById('cv');
    if (cvEl) cvEl.focus();
  });
  await page.keyboard.press('r');
  await page.waitForFunction(() => {
    const el = document.getElementById('live');
    return el && el.textContent === boardSummary();
  }, null, { timeout: 3000 });
  return page.evaluate(() => document.getElementById('live').textContent);
}

export const tests = [
  {
    name: 'W3-S1-02 Grand Promenade: one mask-allocated pitch across 1280x800, 320x568, 390x844, 863x256, exact 5:4 ratio, grayscale legibility, passive rail, and R speech parity through refill and Undo',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = p.viewportSize();
      const report = { level: 'grand-promenade', viewports: {} };
      try {
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await p.evaluate(() => { setSetting('tipsSeen', true); setSetting('sound', false); setSetting('patterns', 'relief'); setSetting('bigText', false); });

        await t.game('newGame', { mode: 'trail', level: 'grand-promenade' });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);

        const vps = [
          { tag: '1280x800', w: 1280, h: 800, minPitch: 16.0 },
          { tag: '320x568', w: 320, h: 568, minPitch: 9.5 },
          { tag: '390x844', w: 390, h: 844, minPitch: 9.5 },
          { tag: '863x256', w: 863, h: 256, minPitch: 13.0 },
        ];

        for (const vp of vps) {
          await setVp(p, vp.w, vp.h);
          const geom = await captureForecastGeometry(p);
          const spoken = await readViaKeyR(p);
          report.viewports[vp.tag] = { geom, spoken };
          await saveShot(t, `s102-grand-promenade-${vp.tag}`);

          t.equal(geom.queue, ['i2v', 'i5h', 'i4h'], `${vp.tag}: queue order is [i2v, i5h, i4h]`);
          t.equal(geom.calls.length, 3, `${vp.tag}: 3 forecast shapes rendered`);
          t.equal(geom.calls.map(c => c.id), ['i2v', 'i5h', 'i4h'], `${vp.tag}: rendered order matches [i2v, i5h, i4h]`);

          const [c2, c5, c4] = geom.calls;
          t.expect(Math.abs(c2.s - c5.s) < 0.05 && Math.abs(c5.s - c4.s) < 0.05,
            `${vp.tag}: all 3 bars share one pitch (${c2.s}, ${c5.s}, ${c4.s})`);
          t.expect(c5.s >= vp.minPitch,
            `${vp.tag}: mask-allocated pitch ${c5.s}px >= ${vp.minPitch}px`);
          t.expect(Math.abs(c5.spanW / c4.spanW - 5 / 4) < 0.01,
            `${vp.tag}: i5h (${c5.spanW}px) vs i4h (${c4.spanW}px) ratio is exact 5:4`);

          // Check monotonic order & non-overlapping bounding boxes (and proportional mask allocation: i2v is not given an equal wide compartment)
          if (geom.land) {
            // Vertical or horizontal in landscape box; verify strict separation and non-overlap
            const vertical = c5.cy > c2.cy + 4 && c4.cy > c5.cy + 4;
            const horizontal = c5.cx > c2.cx + 4 && c4.cx > c5.cx + 4;
            t.expect(vertical || horizontal, `${vp.tag}: ordered non-overlapping progression (${JSON.stringify(geom.calls.map(c => [c.cx, c.cy]))})`);
            if (vertical) {
              const gap1 = (c5.cy - c5.spanH / 2) - (c2.cy + c2.spanH / 2);
              const gap2 = (c4.cy - c4.spanH / 2) - (c5.cy + c5.spanH / 2);
              t.expect(gap1 >= 4 && gap2 >= 4 && Math.abs(gap1 - gap2) <= 2,
                `${vp.tag}: mask-allocated vertical spacing preserves balanced gaps (${gap1.toFixed(1)}px, ${gap2.toFixed(1)}px)`);
            }
          } else {
            const gap1 = (c5.cx - c5.spanW / 2) - (c2.cx + c2.spanW / 2);
            const gap2 = (c4.cx - c4.spanW / 2) - (c5.cx + c5.spanW / 2);
            t.expect(gap1 >= 4 && gap2 >= 4 && Math.abs(gap1 - gap2) <= 2,
              `${vp.tag}: portrait mask-allocated widths produce balanced gaps (${gap1.toFixed(1)}px, ${gap2.toFixed(1)}px) instead of equal compartments`);
            t.expect(c4.cx + c4.spanW / 2 <= geom.info.x + geom.info.w - 4,
              `${vp.tag}: rightmost forecast bar stays inside info strip`);
          }

          // Grayscale legibility: every bar visibly separates from dark rail background
          for (const gs of geom.grayStats) {
            t.expect(gs.contrastDelta >= 60 && gs.brightPx >= 12,
              `${vp.tag} ${gs.id}: legible in grayscale (delta=${gs.contrastDelta}, px=${gs.brightPx})`);
          }

          // Zero warm sprite allocations & <= 22 sprites
          t.equal(geom.allocDelta, 0, `${vp.tag}: 0 warm sprite allocations`);
          t.expect(geom.spriteCount <= 22, `${vp.tag}: spriteCache <= 22 (${geom.spriteCount})`);

          // R spoken summary names vertical 2, horizontal 5, horizontal 4 in order without move suggestion
          const upIdx = spoken.indexOf('Up next:');
          const i2Idx = spoken.indexOf('2-tall vertical bar', upIdx);
          const i5Idx = spoken.indexOf('5-wide horizontal bar', upIdx);
          const i4Idx = spoken.indexOf('4-wide horizontal bar', upIdx);
          t.expect(upIdx >= 0 && i2Idx > upIdx && i5Idx > i2Idx && i4Idx > i5Idx,
            `${vp.tag}: R announces vertical two -> horizontal five -> horizontal four in order: ${spoken}`);
          t.expect(!/try placing|suggested move|hint:/i.test(spoken),
            `${vp.tag}: R speech suggests no move`);

          // Clicking/dragging directly on forecast piece must remain strictly passive (not an available slot)
          await p.mouse.move(c5.cx, c5.cy);
          await p.mouse.down();
          await p.mouse.move(c5.cx + 80, c5.cy, { steps: 4 });
          const afterClick = await p.evaluate(() => ({ drag: !!UI.drag, sel: UI.sel, queue: S.queue.slice(), tray: S.tray.map(x => x && x.id) }));
          await p.mouse.up();
          t.equal([afterClick.drag, afterClick.sel, afterClick.queue], [false, -1, ['i2v', 'i5h', 'i4h']],
            `${vp.tag}: forecast piece cannot act as an available pickup slot`);
        }

        // Play into the next tray (refill), inspect display & R speech, then Undo across refill and inspect again!
        await setVp(p, 1280, 800);
        const m1 = await t.game('act', 'place', 0, 0, 0); // c3a
        const m2 = await t.game('act', 'place', 1, 0, 3); // i4h
        const m3 = await t.game('act', 'place', 2, 0, 8); // o1 -> triggers refill into [i2v, i5h, i4h]
        t.expect(m1.ok && m2.ok && m3.ok, 'Grand Promenade first tray consumed cleanly');

        const afterRefill = await captureForecastGeometry(p);
        const spokenAfterRefill = await readViaKeyR(p);
        report.afterRefill = { geom: afterRefill, spoken: spokenAfterRefill };
        await saveShot(t, 's102-grand-promenade-after-refill');
        t.equal(afterRefill.tray, ['i2v', 'i5h', 'i4h'], 'refilled active tray matches earlier forecast order');
        t.equal(afterRefill.queue, [], 'queue empty after refill');
        t.equal(afterRefill.calls.length, 0, 'no forecast mini-pieces drawn on Last tray');
        t.expect(/Last tray\./.test(spokenAfterRefill), `R announces Last tray after refill: ${spokenAfterRefill}`);

        // Undo across refill
        const undoRes = await t.game('act', 'undo');
        t.equal(!!(undoRes && undoRes.ok), true, 'Undo across refill succeeded');
        const afterUndo = await captureForecastGeometry(p);
        const spokenAfterUndo = await readViaKeyR(p);
        report.afterUndo = { geom: afterUndo, spoken: spokenAfterUndo };
        await saveShot(t, 's102-grand-promenade-after-undo');
        t.equal(afterUndo.queue, ['i2v', 'i5h', 'i4h'], 'queue restored after Undo across refill');
        t.equal(afterUndo.calls.map(c => c.id), ['i2v', 'i5h', 'i4h'], 'forecast display restored in exact order after Undo');
        t.expect(Math.abs(afterUndo.calls[1].spanW / afterUndo.calls[2].spanW - 5 / 4) < 0.01,
          '5:4 ratio preserved after Undo across refill');
        const uIdx = spokenAfterUndo.indexOf('Up next:');
        const ui2 = spokenAfterUndo.indexOf('2-tall vertical bar', uIdx);
        const ui5 = spokenAfterUndo.indexOf('5-wide horizontal bar', uIdx);
        const ui4 = spokenAfterUndo.indexOf('4-wide horizontal bar', uIdx);
        t.expect(uIdx >= 0 && ui2 > uIdx && ui5 > ui2 && ui4 > ui5,
          `R speech agrees after Undo across refill: ${spokenAfterUndo}`);

        saveTrace('w3-s1-02-grand-promenade', report);
      } finally {
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
  {
    name: 'W3-S1-02 Tufa Terrace Trail: two separate upcoming groups of three across 1280x800, 320x568, 390x844, 863x256, mask-allocated widths, grouped R speech, and refill/Undo parity',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = p.viewportSize();
      const report = { level: 'tufa-terrace-trail', viewports: {} };
      try {
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
        await p.evaluate(() => { setSetting('tipsSeen', true); setSetting('sound', false); setSetting('patterns', 'relief'); setSetting('bigText', false); });

        await t.game('newGame', { mode: 'trail', level: 'tufa-terrace-trail' });
        await t.game('act', 'hideToast');
        await t.waitFrames(2);

        const expectedQ = ['c3d', 'i2v', 'i4h', 'o4', 'i3h', 'i2h'];
        const vps = [
          { tag: '1280x800', w: 1280, h: 800, minPitch: 18.0 },
          { tag: '320x568', w: 320, h: 568, minPitch: 9.0 },
          { tag: '390x844', w: 390, h: 844, minPitch: 9.5 },
          { tag: '863x256', w: 863, h: 256, minPitch: 9.0 },
        ];

        for (const vp of vps) {
          await setVp(p, vp.w, vp.h);
          const geom = await captureForecastGeometry(p);
          const spoken = await readViaKeyR(p);
          report.viewports[vp.tag] = { geom, spoken };
          await saveShot(t, `s102-tufa-terrace-${vp.tag}`);

          t.equal(geom.queue, expectedQ, `${vp.tag}: Tufa Terrace queue has 6 ordered pieces`);
          t.equal(geom.calls.length, 6, `${vp.tag}: all 6 forecast pieces rendered`);
          t.equal(geom.calls.map(c => c.id), expectedQ, `${vp.tag}: rendered order matches queue`);

          const g1 = geom.calls.slice(0, 3);
          const g2 = geom.calls.slice(3, 6);
          t.expect(Math.abs(g1[0].s - g1[1].s) < 0.05 && Math.abs(g1[1].s - g1[2].s) < 0.05,
            `${vp.tag}: group 1 shares one pitch (${g1.map(c => c.s).join(', ')})`);
          t.expect(Math.abs(g2[0].s - g2[1].s) < 0.05 && Math.abs(g2[1].s - g2[2].s) < 0.05,
            `${vp.tag}: group 2 shares one pitch (${g2.map(c => c.s).join(', ')})`);
          t.expect(g1[0].s >= vp.minPitch && g2[0].s >= vp.minPitch,
            `${vp.tag}: mask-allocated pitches (${g1[0].s}px, ${g2[0].s}px) >= ${vp.minPitch}px`);

          // Verify 2 distinct groups visually (either vertically separated group frames or horizontally separated by divider > inner gap)
          if (geom.land) {
            const g1MaxY = Math.max(...g1.map(c => c.cy + c.spanH / 2));
            const g2MinY = Math.min(...g2.map(c => c.cy - c.spanH / 2));
            t.expect(g2MinY > g1MaxY + 8, `${vp.tag}: group 2 starts cleanly below group 1 (${g1MaxY.toFixed(1)} -> ${g2MinY.toFixed(1)})`);
          } else {
            const g1Inner1 = (g1[1].cx - g1[1].spanW / 2) - (g1[0].cx + g1[0].spanW / 2);
            const g1Inner2 = (g1[2].cx - g1[2].spanW / 2) - (g1[1].cx + g1[1].spanW / 2);
            const between = (g2[0].cx - g2[0].spanW / 2) - (g1[2].cx + g1[2].spanW / 2);
            t.expect(g1Inner1 >= 3 && g1Inner2 >= 3 && between > Math.max(g1Inner1, g1Inner2) + 2,
              `${vp.tag}: portrait divider separates group 1 & group 2 (${between.toFixed(1)}px > inner ${g1Inner1.toFixed(1)}/${g1Inner2.toFixed(1)}px)`);
          }

          // R spoken summary distinguishes both upcoming trays (Tray 1 & Tray 2) in exact order
          const t1Idx = spoken.indexOf('Tray 1:');
          const t2Idx = spoken.indexOf('Tray 2:');
          t.expect(t1Idx > 0 && t2Idx > t1Idx, `${vp.tag}: R speech separates Tray 1 and Tray 2: ${spoken}`);
          const s1 = spoken.slice(t1Idx, t2Idx), s2 = spoken.slice(t2Idx);
          const p1a = s1.indexOf(PIECES_NAME('c3d')), p1b = s1.indexOf(PIECES_NAME('i2v')), p1c = s1.indexOf(PIECES_NAME('i4h'));
          const p2a = s2.indexOf(PIECES_NAME('o4')), p2b = s2.indexOf(PIECES_NAME('i3h')), p2c = s2.indexOf(PIECES_NAME('i2h'));
          t.expect(p1a >= 0 && p1b > p1a && p1c > p1b, `${vp.tag}: Tray 1 ordered names in R speech: ${s1}`);
          t.expect(p2a >= 0 && p2b > p2a && p2c > p2b, `${vp.tag}: Tray 2 ordered names in R speech: ${s2}`);

          t.equal(geom.allocDelta, 0, `${vp.tag}: 0 warm sprite allocs`);
          t.expect(geom.spriteCount <= 22, `${vp.tag}: spriteCache <= 22 (${geom.spriteCount})`);
        }

        // Play into Tray 1 refill, check single remaining group visually and in R speech, then Undo across refill
        await setVp(p, 1280, 800);
        const r1 = await t.game('act', 'place', 0, 0, 4); // o1
        const r2 = await t.game('act', 'place', 1, 0, 6); // c3b
        const r3 = await t.game('act', 'place', 2, 2, 4); // i2h -> refills [c3d, i2v, i4h], leaves [o4, i3h, i2h]
        t.expect(r1.ok && r2.ok && r3.ok, 'Tufa Terrace first tray played cleanly');

        const midGeom = await captureForecastGeometry(p);
        const midSpoken = await readViaKeyR(p);
        report.afterRefill = { geom: midGeom, spoken: midSpoken };
        await saveShot(t, 's102-tufa-terrace-after-refill');
        t.equal(midGeom.tray, ['c3d', 'i2v', 'i4h'], 'refilled tray holds Group 1');
        t.equal(midGeom.queue, ['o4', 'i3h', 'i2h'], 'queue holds Group 2 after refill');
        t.equal(midGeom.calls.map(c => c.id), ['o4', 'i3h', 'i2h'], 'display shows only remaining Group 2');
        const upIdx = midSpoken.indexOf('Up next:');
        t.expect(upIdx >= 0 && !midSpoken.includes('Tray 2:') &&
          midSpoken.indexOf(PIECES_NAME('o4'), upIdx) > upIdx &&
          midSpoken.indexOf(PIECES_NAME('i3h'), upIdx) > midSpoken.indexOf(PIECES_NAME('o4'), upIdx) &&
          midSpoken.indexOf(PIECES_NAME('i2h'), upIdx) > midSpoken.indexOf(PIECES_NAME('i3h'), upIdx),
          `R speech matches remaining single upcoming group after refill: ${midSpoken}`);

        // Undo across refill
        const undoRes = await t.game('act', 'undo');
        t.equal(!!(undoRes && undoRes.ok), true, 'Undo across Tufa Terrace refill succeeded');
        const undoGeom = await captureForecastGeometry(p);
        const undoSpoken = await readViaKeyR(p);
        report.afterUndo = { geom: undoGeom, spoken: undoSpoken };
        t.equal(undoGeom.queue, expectedQ, '6-piece 2-group queue restored after Undo');
        t.equal(undoGeom.calls.map(c => c.id), expectedQ, 'both groups restored visually after Undo');
        t.expect(undoSpoken.includes('Tray 1:') && undoSpoken.includes('Tray 2:'),
          `R speech restores grouped Tray 1 & Tray 2 after Undo: ${undoSpoken}`);

        saveTrace('w3-s1-02-tufa-terrace', report);
      } finally {
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
];

function PIECES_NAME(id) {
  return {
    c3d: '3-tile bottom-right corner, 2 by 2',
    i2v: '2-tall vertical bar',
    i4h: '4-wide horizontal bar',
    o4: '2 by 2 square, 4 tiles',
    i3h: '3-wide horizontal bar',
    i2h: '2-wide horizontal bar',
  }[id];
}
