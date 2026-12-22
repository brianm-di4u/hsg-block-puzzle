// W2-B06 / W1-S1-10: Desktop/landscape Trail UP NEXT forecast reuses cached ceramic tiles & selected pattern marks at s >= 14 CSS px,
// preserves clean silhouettes below 14 px, keeps forecast passive/non-interactive, and allocates 0 extra sprite tiers (<= 22).
import fs from 'node:fs';
import path from 'node:path';

const SHOTS_DIR = process.env.W2_B06_SHOTS_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W1-S1-10 desktop Trail forecast (>=14px) renders ceramic bevel + relief/high/off marks across all 6 glazes, both tray sides & refill parity',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'loadAllArt');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);

      // 1. Visual shots & mark-on vs mark-off diffs on Quapaw (22px, green c3a) and Valley of Vapors (o1/i2v/c3a) on both tray sides
      for (const side of ['right', 'left']) {
        await t.game('act', 'setting', 'traySide', side);
        for (const lvId of ['quapaw-bathhouse', 'valley-of-vapors', 'grand-promenade']) {
          await t.game('newGame', { mode: 'trail', level: lvId });
          await t.game('act', 'hideToast');
          await t.waitFrames(2);
          if (side === 'right' && (lvId === 'quapaw-bathhouse' || lvId === 'valley-of-vapors')) {
            await t.game('act', 'setting', 'patterns', 'relief');
            await t.waitFrames(2);
            await saveShot(t, `s110-${lvId}-relief`);
            await t.game('act', 'setting', 'patterns', 'high');
            await t.waitFrames(2);
            await saveShot(t, `s110-${lvId}-high`);
          }
          if (side === 'left' && lvId === 'quapaw-bathhouse') {
            await t.game('act', 'setting', 'patterns', 'relief');
            await t.waitFrames(2);
            await saveShot(t, 's110-quapaw-trayleft-relief');
          }
        }
      }
      await t.game('act', 'setting', 'traySide', 'right');

      // 2. Measure mark-on minus mark-off pixel diffs at exact forecast display pitches 14, 16.4, and 22 CSS px across ALL 6 glaze codes,
      //    plus verify 0 warm sprite allocations & spriteCache <= 22, and real pointer click on UP NEXT rail cannot pick up!
      await t.game('newGame', { mode: 'trail', level: 'valley-of-vapors' });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);

      const audit = await t.page.evaluate(() => {
        const diffBuf = (a, b) => {
          let sum = 0, maxD = 0, n = a.length / 4;
          for (let i = 0; i < a.length; i += 4) {
            const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
            sum += d; if (d > maxD) maxD = d;
          }
          return { avg: +(sum / n).toFixed(2), maxD: +maxD.toFixed(1) };
        };
        const grabRail = () => {
          const I = LAY.info;
          return ctx.getImageData(Math.round(I.x * DPR), Math.round((I.y + 80) * DPR), Math.round(I.w * DPR), Math.round((I.h - 84) * DPR)).data;
        };

        // Test live Valley of Vapors rail across off / relief / high after warmup
        setSetting('patterns', 'off'); warmSprites();
        const a0 = PERF.spriteAllocs;
        dirty = true; draw(performance.now());
        const railOff = grabRail();
        const allocOff = PERF.spriteAllocs - a0;

        setSetting('patterns', 'relief'); warmSprites();
        const a1 = PERF.spriteAllocs;
        dirty = true; draw(performance.now());
        const railRel = grabRail();
        const allocRel = PERF.spriteAllocs - a1;

        setSetting('patterns', 'high'); warmSprites();
        const a2 = PERF.spriteAllocs;
        dirty = true; draw(performance.now());
        const railHi = grabRail();
        const allocHi = PERF.spriteAllocs - a2;

        // Also test exact pitches 14, 16.4, 22 AND sub-14 boundary (13.5) across ALL 6 glaze codes via drawMiniPiece on canvas
        const pieceByColor = { 1: 'o1', 2: 'i2h', 3: 'i3h', 4: 'c3a', 5: 'i5h', 6: 'o4' };
        const pitchAudit = {};
        for (const pitch of [13.5, 14, 16.4, 22]) {
          pitchAudit[pitch] = {};
          for (const [codeStr, pid] of Object.entries(pieceByColor)) {
            const p = PIECES[pid];
            const maxW = p.wd * pitch, maxH = p.h * pitch;
            const boxW = Math.ceil(maxW + 16), boxH = Math.ceil(maxH + 16);
            const bx = Math.floor(LAY.info.x + LAY.info.w / 2 - boxW / 2);
            const by = Math.floor(LAY.info.y + LAY.info.h * 0.55 - boxH / 2);
            const cx0 = bx + boxW / 2, cy0 = by + boxH / 2;
            const snapMini = (mode) => {
              setSetting('patterns', mode); warmSprites();
              const allocBefore = PERF.spriteAllocs;
              ctx.save();
              ctx.setTransform(DPR, 0, 0, DPR, 0, 0);
              ctx.fillStyle = '#051014';
              ctx.fillRect(bx - 2, by - 2, boxW + 4, boxH + 4);
              drawMiniPiece(pid, cx0, cy0, maxW, maxH, pitch);
              ctx.restore();
              const data = ctx.getImageData(bx * DPR, by * DPR, boxW * DPR, boxH * DPR).data;
              return { data, allocDelta: PERF.spriteAllocs - allocBefore, spriteCount: spriteCache.size };
            };
            const mOff = snapMini('off');
            const mRel = snapMini('relief');
            const mHi = snapMini('high');
            pitchAudit[pitch][codeStr] = {
              relVsOff: diffBuf(mRel.data, mOff.data),
              hiVsOff: diffBuf(mHi.data, mOff.data),
              allocs: mOff.allocDelta + mRel.allocDelta + mHi.allocDelta,
              maxSprites: Math.max(mOff.spriteCount, mRel.spriteCount, mHi.spriteCount),
            };
          }
        }
        setSetting('patterns', 'relief'); warmSprites();
        dirty = true; draw(performance.now());

        // Check actual desktop pitches for Quapaw (22) and Grand Promenade (16.4 for i5h)
        const I = LAY.info, pw = I.w - 12;
        const quapawPitch = Math.min(22, (pw - 14) / PIECES.c3a.wd);
        const grandPromPitch = Math.min(22, (pw - 14) / PIECES.i5h.wd);

        return {
          railRelVsOff: diffBuf(railRel, railOff),
          railHiVsOff: diffBuf(railHi, railOff),
          railAllocs: allocOff + allocRel + allocHi,
          spriteCount: spriteCache.size,
          trayScale: +LAY.trayScale.toFixed(2),
          quapawPitch: +quapawPitch.toFixed(2),
          grandPromPitch: +grandPromPitch.toFixed(2),
          pitchAudit,
        };
      });

      t.log(`desktop rail (${audit.trayScale}px source): relVsOff=${JSON.stringify(audit.railRelVsOff)} hiVsOff=${JSON.stringify(audit.railHiVsOff)} quapaw=${audit.quapawPitch}px grandProm=${audit.grandPromPitch}px sprites=${audit.spriteCount}`);
      t.expect(audit.railRelVsOff.maxD >= 14, `desktop Trail UP NEXT relief marks visibly differ from off (${audit.railRelVsOff.maxD})`);
      t.expect(audit.railHiVsOff.maxD > audit.railRelVsOff.maxD, `desktop Trail UP NEXT high-contrast marks (${audit.railHiVsOff.maxD}) stronger than relief (${audit.railRelVsOff.maxD})`);
      t.equal(audit.railAllocs, 0, 'zero warm sprite allocations on UP NEXT draws');
      t.expect(audit.spriteCount <= 22, `spriteCache <= 22 (${audit.spriteCount})`);

      for (const pitch of [14, 16.4, 22]) {
        for (let k = 1; k <= 6; k++) {
          const e = audit.pitchAudit[pitch][String(k)];
          t.expect(e.relVsOff.maxD >= 12, `pitch ${pitch}px glaze ${k} relief mark clearly visible (maxD=${e.relVsOff.maxD})`);
          t.expect(e.hiVsOff.maxD > e.relVsOff.maxD, `pitch ${pitch}px glaze ${k} high-contrast (${e.hiVsOff.maxD}) > relief (${e.relVsOff.maxD})`);
          t.equal(e.allocs, 0, `pitch ${pitch}px glaze ${k} adds 0 warm sprite allocations`);
          t.expect(e.maxSprites <= 22, `pitch ${pitch}px glaze ${k} spriteCount <= 22 (${e.maxSprites})`);
        }
      }
      // Below 14 px (13.5 px) stays clean flat silhouette (no ceramic sprite stamp noise)
      for (let k = 1; k <= 6; k++) {
        const sub = audit.pitchAudit[13.5][String(k)];
        t.equal(sub.relVsOff.maxD, 0, `sub-14px (13.5px) glaze ${k} stays flat silhouette (maxD=${sub.relVsOff.maxD})`);
        t.equal(sub.allocs, 0, `sub-14px (13.5px) glaze ${k} allocates 0 sprites`);
      }

      // 3. Real pointer click & drag attempt on UP NEXT rail MUST NOT pick up a piece or alter tray/queue;
      //    spending Quapaw's current tray deals exact queued piece c3a matching its forecast!
      await t.game('newGame', { mode: 'trail', level: 'quapaw-bathhouse' });
      await t.game('act', 'hideToast');
      const railBox = await t.page.evaluate(() => ({ x: LAY.info.x + LAY.info.w / 2, y: LAY.info.y + LAY.info.h * 0.45 }));
      await t.page.mouse.move(railBox.x, railBox.y);
      await t.page.mouse.down();
      await t.page.mouse.move(railBox.x + 120, railBox.y, { steps: 6 });
      const duringRailDrag = await t.page.evaluate(() => ({ drag: !!UI.drag, sel: UI.sel, queue: S.queue.slice(), tray: S.tray.map(x => x && x.id) }));
      await t.page.mouse.up();
      t.equal(duringRailDrag.drag, false, 'pointer drag on UP NEXT rail cannot start piece pickup');
      t.equal(duringRailDrag.sel, -1, 'pointer click on UP NEXT rail cannot select a piece');
      t.equal(duringRailDrag.queue, ['c3a'], 'Quapaw queue stays intact after rail pointer attempt');

      // Spend current 3 tray pieces cleanly on open top rows so queue refills c3a into slot 0
      const r1 = await t.game('act', 'place', 0, 0, 0);
      const r2 = await t.game('act', 'place', 1, 0, 3);
      const r3 = await t.game('act', 'place', 2, 0, 7);
      t.expect(r1.ok && r2.ok && r3.ok, 'spent current Quapaw tray');
      const afterRefill = await t.state();
      t.equal(afterRefill.tray[0]?.id, 'c3a', 'refilled tray slot 0 matches earlier green L forecast c3a');
      t.equal(afterRefill.queue.length, 0, 'queue empties after dealing c3a');
      await t.waitFrames(2);
      await saveShot(t, 's110-quapaw-after-refill');
    },
  },
  {
    name: 'W1-S1-10 portrait & compact landscape small forecasts stay crisp, non-overlapping & preserve state across rotation, reduced motion and ?art=0',
    async run(t) {
      await t.game('act', 'loadAllArt');
      await t.page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'patterns', 'relief');

      // Tufa Terrace Trail has 2 full upcoming trays (6 queued pieces across 5 glaze colors)
      await t.game('newGame', { mode: 'trail', level: 'tufa-terrace-trail' });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);
      await saveShot(t, 's110-tufa-terrace-initial');

      // Check repeated warm draws add 0 sprites, stake/queue text intact, and portrait/landscape rotation preserves exact queue & state
      const stateBefore = await t.page.evaluate(() => {
        warmSprites();
        const a0 = PERF.spriteAllocs;
        for (let k = 0; k < 5; k++) { dirty = true; draw(performance.now()); }
        return {
          queue: S.queue.slice(),
          tray: S.tray.map(x => x && x.id),
          allocDelta: PERF.spriteAllocs - a0,
          spriteCount: spriteCache.size,
          land: !!LAY.land,
        };
      });
      t.equal(stateBefore.queue, ['c3d', 'i2v', 'i4h', 'o4', 'i3h', 'i2h'], 'Tufa Terrace Trail holds exact 6-piece 2-group queue');
      t.equal(stateBefore.allocDelta, 0, '5 repeated warm draws add 0 sprite allocations');
      t.expect(stateBefore.spriteCount <= 22, `spriteCache <= 22 (${stateBefore.spriteCount})`);

      if (t.viewport === 'mobile') {
        // Test short portrait (320x568) with bigText, then rotate to compact landscape (568x320) and back
        await t.game('act', 'setting', 'bigText', true);
        await t.page.setViewportSize({ width: 320, height: 568 });
        await t.waitFrames(3);
        const port320 = await t.page.evaluate(() => {
          warmSprites();
          const a0 = PERF.spriteAllocs;
          dirty = true; draw(performance.now());
          return { queue: S.queue.slice(), allocDelta: PERF.spriteAllocs - a0, spriteCount: spriteCache.size, land: !!LAY.land };
        });
        await saveShot(t, 's110-tufa-terrace-320-big');
        await t.page.setViewportSize({ width: 568, height: 320 });
        await t.waitFrames(3);
        const land568 = await t.page.evaluate(() => {
          warmSprites();
          const a0 = PERF.spriteAllocs;
          dirty = true; draw(performance.now());
          return { queue: S.queue.slice(), allocDelta: PERF.spriteAllocs - a0, spriteCount: spriteCache.size, land: !!LAY.land };
        });
        await saveShot(t, 's110-tufa-terrace-568x320-big');
        await t.game('act', 'setting', 'bigText', false);
        await t.page.setViewportSize({ width: 390, height: 844 });
        await t.waitFrames(2);
        t.equal(port320.queue, stateBefore.queue, '320x568 bigText preserves exact 6-piece queue');
        t.equal(land568.queue, stateBefore.queue, '568x320 rotation preserves exact 6-piece queue');
        t.equal(port320.allocDelta, 0, '320x568 warm redraw adds 0 sprites');
        t.equal(land568.allocDelta, 0, '568x320 warm redraw adds 0 sprites');
        t.expect(port320.spriteCount <= 22 && land568.spriteCount <= 22, 'rotation keeps spriteCache <= 22');
      }

      // Also verify reduced motion preserves forecast cues with 0 extra allocations
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.waitFrames(2);
      const redCheck = await t.page.evaluate(() => {
        warmSprites();
        const a0 = PERF.spriteAllocs;
        dirty = true; draw(performance.now());
        return { allocDelta: PERF.spriteAllocs - a0, spriteCount: spriteCache.size };
      });
      await t.game('act', 'setting', 'motion', 'system');
      t.equal(redCheck.allocDelta, 0, 'reduced motion forecast adds 0 warm sprite allocations');
      t.expect(redCheck.spriteCount <= 22, `reduced motion spriteCache <= 22 (${redCheck.spriteCount})`);
    },
  },
  {
    name: 'W1-S1-10 ?art=0&gl=0 fallback preserves ceramic shoulder + pattern marks in desktop forecast (>=14px) with 0 warm allocations',
    url: 'index.html?art=0&gl=0',
    viewports: ['desktop'],
    async run(t) {
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('newGame', { mode: 'trail', level: 'valley-of-vapors' });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);
      await saveShot(t, 's110-valley-art0-relief');

      const fb = await t.page.evaluate(() => {
        const diffMax = (a, b) => {
          let maxD = 0;
          for (let i = 0; i < a.length; i += 4) {
            const d = (Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2])) / 3;
            if (d > maxD) maxD = d;
          }
          return +maxD.toFixed(1);
        };
        const I = LAY.info;
        const grab = () => ctx.getImageData(Math.round(I.x * DPR), Math.round((I.y + 80) * DPR), Math.round(I.w * DPR), Math.round((I.h - 84) * DPR)).data;
        setSetting('patterns', 'off'); warmSprites();
        const a0 = PERF.spriteAllocs;
        dirty = true; draw(performance.now());
        const dOff = grab();
        const al0 = PERF.spriteAllocs - a0;

        setSetting('patterns', 'relief'); warmSprites();
        const a1 = PERF.spriteAllocs;
        dirty = true; draw(performance.now());
        const dRel = grab();
        const al1 = PERF.spriteAllocs - a1;

        setSetting('patterns', 'high'); warmSprites();
        const a2 = PERF.spriteAllocs;
        dirty = true; draw(performance.now());
        const dHi = grab();
        const al2 = PERF.spriteAllocs - a2;
        setSetting('patterns', 'relief');

        return { relVsOff: diffMax(dRel, dOff), hiVsOff: diffMax(dHi, dOff), allocs: al0 + al1 + al2, spriteCount: spriteCache.size };
      });
      t.log(`?art=0&gl=0 desktop forecast: relVsOff=${fb.relVsOff}, hiVsOff=${fb.hiVsOff}, allocs=${fb.allocs}, sprites=${fb.spriteCount}`);
      t.expect(fb.relVsOff >= 14, `?art=0&gl=0 desktop forecast shows relief marks (${fb.relVsOff})`);
      t.expect(fb.hiVsOff > fb.relVsOff, `?art=0&gl=0 high-contrast (${fb.hiVsOff}) > relief (${fb.relVsOff})`);
      t.equal(fb.allocs, 0, '?art=0&gl=0 forecast adds 0 warm sprite allocations');
      t.expect(fb.spriteCount <= 22, `?art=0&gl=0 spriteCache <= 22 (${fb.spriteCount})`);
    },
  },
];
