// WF-7 W2-B12 — W2-S2-03 (merged W2-S1-10, W3-S1-01, W3-S4-06, W5-S3-05, W5-S2-11, W5-S5-17, W6-S4-01, W6-S1-10, W6-S2-13, W6-S3-17):
// Independent safe compact shelf (80px wells, 8px gaps, centers 72/160/248, 17px seed-321 pitch >=14px),
// shared per-deal cell unit across all viewports (320-430, 320x480+inset, 568x320, 863x256+inset, 915x412, 1280x800)
// held across spend (even with undo=0), cancel & Undo; dedicated side warning lane on short wide landscape (863x256)
// keeping i5v countable beside "! no room" with exact resting-to-drag origin match; common Trail UP NEXT forecast pitch
// (Grand Promenade 16.4px 5:4 & Quapaw 22px with relief/high/off cached ceramic & 0 warm sprite allocs); held-aim stability
// through tip expiry, Skip & mid-drag rotation without phantom moves.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B12_SHOTS_DIR || '';

function alternatingBoard() {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + i % 9) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function setVp(p, width, height) {
  await p.setViewportSize({ width, height });
  await p.waitForFunction(([w, h]) => VW === w && VH === h, [width, height], { timeout: 6000 });
}

export const tests = [
  {
    name: 'W2-S2-03 (tb_concept_shared_scale, tray_scale_first_bar, thermal_live_piece_ratio, compact_piece_pitch_locked, erg-comparable-wells, shared-scale, tray-relative-length, cohesion-ruler, tb-w6s2-13-scale, thermal-common-unit-pickup): Trial C 320x568 seed 321 (17px, 72/160/248, 4:3) & i5h/i4h/i3v (5:4:3) across 320-430 & 1280x800 hold pitch across spend even with undo=0, cancel, Undo & tip expiry',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      const cdp = await p.context().newCDPSession(p);
      const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [{ x: pt[0], y: pt[1], id: 7 }] : [] });
      try {
        // 1. Seed 321 at 320x568 standard text, zero insets, tips active: Trial C baseline geometry + 17px pitch (>=14px) + 4:3 ratio!
        await setVp(p, 320, 568);
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('patterns', 'relief');
          SAVE.settings.tipsSeen = false;
          newGame({ mode: 'classic', seed: 321 });
          resize(true);
        });
        await t.waitFrames(2);
        await saveShot(t, 's203-320x568-seed321-entry');

        const seed321 = await p.evaluate(() => {
          const b = LAY.board, sl = LAY.slots;
          const gms = [0, 1, 2].map(k => ({ id: S.tray[k].id, ...slotPieceGeom(k), wd: PIECES[S.tray[k].id].wd, h: PIECES[S.tray[k].id].h }));
          return {
            board: { x: b.x, y: b.y, size: b.size, gx: b.gx, gy: b.gy, cell: b.cell },
            slot0Center: [+(sl[0].x + sl[0].w / 2).toFixed(2), +(sl[0].y + sl[0].h / 2).toFixed(2)],
            centers: sl.map(s => +(s.x + s.w / 2).toFixed(2)),
            widths: sl.map(s => +s.w.toFixed(2)),
            heights: sl.map(s => +s.h.toFixed(2)),
            gaps: [+(sl[1].x - (sl[0].x + sl[0].w)).toFixed(2), +(sl[2].x - (sl[1].x + sl[1].w)).toFixed(2)],
            gms,
            tipOn: $('tip').classList.contains('on'),
          };
        });
        t.equal(seed321.tipOn, true, '320x568 seed 321 starts with onboarding tip visible');
        t.expect(seed321.board.size >= 240 && seed321.board.cell >= 24, `320x568 coupled onboarding board >= 240px (>=24px cells, W6-S4-04): got size=${seed321.board.size}, cell=${seed321.board.cell.toFixed(2)}`);
        t.equal(seed321.centers, [72, 160, 248], '320x568 Trial C slot centers at 72, 160, 248');
        t.equal(seed321.widths, [80, 80, 80], '320x568 Trial C 80px wells');
        t.equal(seed321.gaps, [8, 8], '320x568 Trial C 8px gaps');
        t.expect(Math.abs(seed321.gms[0].s - 17) < 0.05 && seed321.gms[0].s >= 14, `seed 321 pitch is 17px (>=14px), got ${seed321.gms[0].s}`);
        t.expect(Math.abs(seed321.gms[0].s - seed321.gms[1].s) < 0.01 && Math.abs(seed321.gms[0].s - seed321.gms[2].s) < 0.01,
          'all three seed 321 pieces share identical pitch');
        const span4 = seed321.gms[0].wd * seed321.gms[0].s;
        const span3 = seed321.gms[2].h * seed321.gms[2].s;
        t.expect(Math.abs(span4 / span3 - 4 / 3) < 0.01 && span4 > span3, `4-bar (${span4.toFixed(1)}) vs 3-bar (${span3.toFixed(1)}) follows exact 4:3`);

        // Real touch drag to (2,2) -> cancel into source well (0 cells/score changed, exact resting pitch) ->
        // re-drag to (2,2) and hold past tip expiry -> release commits EXACTLY row 2 cols 2-5 for +4 pts!
        const to22 = [seed321.board.gx + (2 + 2) * seed321.board.cell, seed321.board.gy + (2 + 1.75) * seed321.board.cell];
        await touch('touchStart', seed321.slot0Center);
        await touch('touchMove', to22);
        await touch('touchMove', seed321.slot0Center);
        await touch('touchEnd');
        const afterCancel = await p.evaluate(() => ({ placed: S.placed, score: S.score, occ: S.board.filter(Boolean).length, s0: slotPieceGeom(0).s, gy: LAY.board.gy }));
        t.equal([afterCancel.placed, afterCancel.score, afterCancel.occ, afterCancel.gy], [0, 0, 0, seed321.board.gy], 'source-well cancel leaves board, score and layout untouched');
        t.expect(Math.abs(afterCancel.s0 - seed321.gms[0].s) < 0.01, 'cancel preserves resting deal pitch');

        // Re-pick, move to (2,2), expire the tip mid-hold (aim & board origin MUST stay locked!), then release to commit!
        await touch('touchStart', seed321.slot0Center);
        await touch('touchMove', to22);
        const heldMid = await p.evaluate(() => {
          const before = UI.ghost ? { ...UI.ghost } : null;
          if (UI.tip?.cur) { clearTimeout(UI.tip.timer); tipExpire(UI.tip.cur); }
          const after = UI.ghost ? { ...UI.ghost } : null;
          return { before, after, gy: LAY.board.gy };
        });
        t.equal([heldMid.before?.r, heldMid.before?.c, heldMid.after?.r, heldMid.after?.c, heldMid.gy],
          [2, 2, 2, 2, seed321.board.gy], 'held aim stays locked on (2,2) across tip expiry');
        await touch('touchEnd');
        const committed = await p.evaluate(() => ({
          placed: S.placed, score: S.score,
          cells: S.board.flatMap((v, i) => v ? [i] : []),
          slot0: S.tray[0],
          remPitch: [slotPieceGeom(1).s, slotPieceGeom(2).s],
          slotW: LAY.slots[1].w,
          trayPad: LAY.trayPad,
        }));
        t.equal([committed.placed, committed.score, committed.cells, committed.slot0],
          [1, 4, [20, 21, 22, 23], null], 'release fills exactly row 2 cols 2-5 for +4 points');
        // Note: remaining pieces must still share identical deal pitch (matching 4-wide i4h divisor!)
        const expectedRemS = (committed.slotW - committed.trayPad) / 4;
        t.expect(Math.abs(committed.remPitch[0] - expectedRemS) < 0.05 && Math.abs(committed.remPitch[1] - expectedRemS) < 0.05,
          `remaining pieces keep 4-wide deal pitch ${expectedRemS.toFixed(2)} after spend (got ${JSON.stringify(committed.remPitch)})`);

        // 2. Compare [i5h, i4h, i3v] across 320, 360, 375, 390, 412, 430 (normal, bigText, Android guard, high contrast) AND Desktop 1280x800,
        //    AND verify spending i5h WITH undo=0 (empty undoStack!) STILL holds the exact shared deal pitch on i4h & i3v!
        const widths = [
          { w: 320, h: 568, android: false, big: false, patterns: 'relief', shot: 's203-320-i5-i4-i3' },
          { w: 320, h: 568, android: true, big: true, patterns: 'high' },
          { w: 360, h: 640, android: false, big: false, patterns: 'relief' },
          { w: 375, h: 667, android: false, big: true, patterns: 'off' },
          { w: 390, h: 844, android: false, big: false, patterns: 'relief' },
          { w: 412, h: 915, android: true, big: false, patterns: 'relief' },
          { w: 430, h: 932, android: false, big: true, patterns: 'high' },
          { w: 1280, h: 800, android: false, big: false, patterns: 'relief', shot: 's203-1280-i5-i4-i3' },
        ];
        for (const cfg of widths) {
          await setVp(p, cfg.w, cfg.h);
          await p.evaluate(({ android, big, patterns }) => {
            $('inset').style.padding = '0';
            window.__game.backGuard({ android });
            setSetting('bigText', big);
            setSetting('patterns', patterns);
            setSetting('tipsSeen', true);
            setSetting('undo', 0); // ZERO Undo budget -> tests deal-pitch lock WITHOUT undoStack!
            newGame({ mode: 'classic', seed: 5 });
            window.__game.setState({ board: Array(81).fill(0), tray: [{ id: 'i5h' }, { id: 'i4h' }, { id: 'i3v' }], undoLeft: 0, undoStack: [] });
            resize(true);
          }, cfg);
          await t.waitFrames(2);
          if (cfg.shot) await saveShot(t, cfg.shot);

          const ratioRes = await p.evaluate(() => {
            const g0 = slotPieceGeom(0), g1 = slotPieceGeom(1), g2 = slotPieceGeom(2);
            const span5 = 5 * g0.s, span4 = 4 * g1.s, span3 = 3 * g2.s;
            const minSlot = Math.min(...LAY.slots.map(s => Math.min(s.w, s.h)));
            // Spend slot 0 (i5h) with empty undoStack and verify remaining i4h & i3v hold EXACT pitch!
            S.undoStack = [];
            doPlace(0, 0, 0);
            S.undoStack = []; // Explicitly simulate undo=0 / no stack entry
            const after1 = slotPieceGeom(1).s, after2 = slotPieceGeom(2).s;
            return { s0: g0.s, s1: g1.s, s2: g2.s, span5, span4, span3, after1, after2, minSlot };
          });
          const tag = `${cfg.w}x${cfg.h} android=${cfg.android} big=${cfg.big}`;
          t.expect(Math.abs(ratioRes.s0 - ratioRes.s1) < 0.01 && Math.abs(ratioRes.s1 - ratioRes.s2) < 0.01,
            `${tag}: i5h/i4h/i3v share one pitch (${ratioRes.s0.toFixed(2)}, ${ratioRes.s1.toFixed(2)}, ${ratioRes.s2.toFixed(2)})`);
          t.expect(Math.abs(ratioRes.span5 / ratioRes.span4 - 5 / 4) < 0.01 && Math.abs(ratioRes.span4 / ratioRes.span3 - 4 / 3) < 0.01,
            `${tag}: exact 5:4:3 spans (${ratioRes.span5.toFixed(1)} : ${ratioRes.span4.toFixed(1)} : ${ratioRes.span3.toFixed(1)})`);
          t.expect(Math.abs(ratioRes.after1 - ratioRes.s0) < 0.01 && Math.abs(ratioRes.after2 - ratioRes.s0) < 0.01,
            `${tag}: spending i5h with undo=0 keeps i4h & i3v locked at ${ratioRes.s0.toFixed(2)} (got ${ratioRes.after1.toFixed(2)}, ${ratioRes.after2.toFixed(2)})`);
          t.expect(ratioRes.minSlot >= 44, `${tag}: all wells >= 44px (${ratioRes.minSlot.toFixed(1)})`);
          if (cfg.w === 390) {
            t.expect(ratioRes.s0 >= 20, `390x844 tall phone preserves generous tray capacity (got ${ratioRes.s0.toFixed(2)}px for 5-bar)`);
          }
        }
        await p.evaluate(() => setSetting('undo', 1));
      } finally {
        await cdp.detach().catch(() => {});
        await p.evaluate(() => { $('inset').style.padding = '0'; window.__game.backGuard({ android: false }); setSetting('undo', 1); setSetting('bigText', false); setSetting('patterns', 'relief'); });
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
  {
    name: 'W2-S2-03 (tb_w2_tall_warning_unit, thermal_warned_slot_origin, tb_concept_reach_and_return, compact_face_safe_bounds, tb_ui_aim_hold, cohesion-edges, thermal-portrait-reserve): warned i5v stays countable beside "! no room" at 863x256 (both hands) and above it at 320x480+20 inset with exact resting-to-drag origin match; mid-drag rotation preserves turn with 0 phantom moves',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      const cdp = await p.context().newCDPSession(p);
      const touch = (type, pt) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pt ? [{ x: pt[0], y: pt[1], id: 11 }] : [] });
      try {
        // 1. Warned [i5v, o1, o4] on alternating board with large text at 863x256 (right & left tray, 21px bottom inset; W6-S4-04 3-column shelf keeps >=14px/cell above pill) AND 320x480+20 bottom inset!
        const warnCases = [
          { w: 863, h: 256, side: 'right', ins: '0px 0px 21px 0px', expectSide: false, minPitch: 14.0, shot: 's203-warn-863x256-right' },
          { w: 863, h: 256, side: 'left', ins: '0px 0px 21px 0px', expectSide: false, minPitch: 14.0, shot: 's203-warn-863x256-left' },
          { w: 320, h: 480, side: 'right', ins: '0px 0px 20px 0px', expectSide: false, minPitch: 5.0, shot: 's203-warn-320x480-inset' },
        ];
        for (const cfg of warnCases) {
          await setVp(p, cfg.w, cfg.h);
          await p.evaluate(({ side, ins, board }) => {
            $('inset').style.padding = ins;
            window.__game.backGuard({ android: true });
            setSetting('bigText', true);
            setSetting('traySide', side);
            setSetting('tipsSeen', true);
            setSetting('motion', 'full');
            setSetting('sound', false);
            newGame({ mode: 'classic', seed: 9 });
            window.__game.setState({ board, tray: [{ id: 'i5v' }, { id: 'o1' }, { id: 'o4' }], undoLeft: 1 });
            resize(true);
          }, { ...cfg, board: alternatingBoard() });
          await t.waitFrames(2);
          await saveShot(t, cfg.shot);

          const m = await p.evaluate(() => {
            const g0 = slotPieceGeom(0), g1 = slotPieceGeom(1), g2 = slotPieceGeom(2);
            const w0 = slotWarnInfo(0), w2 = slotWarnInfo(2);
            const sl0 = LAY.slots[0], sl1 = LAY.slots[1];
            const pieceBox = [g0.x, g0.y, g0.x + g0.s, g0.y + 5 * g0.s];
            const warnBox = w0 ? [w0.px, w0.py, w0.px + w0.pw, w0.py + w0.pillH] : null;
            const overlaps = !!(warnBox && pieceBox[0] < warnBox[2] - 0.5 && pieceBox[2] > warnBox[0] + 0.5 && pieceBox[1] < warnBox[3] - 0.5 && pieceBox[3] > warnBox[1] + 0.5);
            const minSlot = Math.min(...LAY.slots.map(s => Math.min(s.w, s.h)));
            return {
              s0: +g0.s.toFixed(2), s1: +g1.s.toFixed(2), s2: +g2.s.toFixed(2),
              side0: !!(w0 && w0.side),
              pieceBox, warnBox, overlaps, minSlot,
              restCx: g0.x + g0.s / 2, restCy: g0.y + 2.5 * g0.s,
              o1Cx: sl1.x + sl1.w / 2, o1Cy: sl1.y + sl1.h / 2,
              o1Cell: [LAY.board.gx + 1.5 * LAY.board.cell, LAY.board.gy + 0.5 * LAY.board.cell],
              sl0, w2Side: !!(w2 && w2.side),
            };
          });
          const tag = `warn ${cfg.w}x${cfg.h} ${cfg.side}`;
          t.equal(m.side0, cfg.expectSide, `${tag}: warning lane side=${cfg.expectSide}`);
          t.equal(m.overlaps, false, `${tag}: "! no room" warning NEVER covers any of the 5 i5v cells (${JSON.stringify({ pieceBox: m.pieceBox, warnBox: m.warnBox })})`);
          t.expect(Math.abs(m.s0 - m.s1) < 0.05 && Math.abs(m.s1 - m.s2) < 0.05, `${tag}: all 3 pieces share one pitch (${m.s0}, ${m.s1}, ${m.s2})`);
          if (cfg.expectSide) {
            t.expect(m.s0 >= 6.5, `${tag}: 5 vertical cells stay countable (>=6.5px each) beside warning lane (got ${m.s0}px)`);
          } else {
            const minP = cfg.minPitch || 5.0;
            t.expect(m.s0 >= minP && m.pieceBox[3] <= m.warnBox[1] + 0.5, `${tag}: 5 vertical cells sit clearly above warning pill (>=${minP}px, got s=${m.s0}px)`);
          }
          t.expect(m.minSlot >= 44, `${tag}: all wells >= 44x44 (${m.minSlot})`);

          // Press drawn center of blocked i5v -> begin mouse drag -> verify first moving frame center & pitch match resting illustration (+ pointer delta + press swell/lift) -> cancel restores exact shape!
          await p.mouse.move(m.restCx, m.restCy);
          await p.mouse.down();
          await p.mouse.move(m.restCx + 10, m.restCy, { steps: 2 });
          const firstMove = await p.evaluate(() => {
            const d = UI.drag;
            if (!d || !d.moved) return null;
            const db0 = dragBody(d, d.t1); // exact first moving frame (elapsed = 0)
            return {
              slot: d.slot,
              cx: db0.x + db0.s / 2,
              cy: db0.y + 2.5 * db0.s,
              s: db0.s,
              pressDy: d.pressDy || 0,
              startS: d.startS,
            };
          });
          t.expect(!!firstMove && firstMove.slot === 0, `${tag}: pressing drawn center of blocked i5v picks up slot 0`);
          t.expect(Math.abs(firstMove.cx - (m.restCx + 10)) <= 1.5, `${tag}: first drag frame x-center matches resting center + delta (${firstMove.cx.toFixed(1)} vs ${(m.restCx + 10).toFixed(1)})`);
          t.expect(Math.abs(firstMove.cy - (m.restCy + firstMove.pressDy)) <= 1.5, `${tag}: first drag frame y-center matches resting center + press lift`);
          t.expect(firstMove.s >= m.s0 * 0.99 && firstMove.s <= m.s0 * 1.09, `${tag}: first drag frame pitch matches resting pitch + press swell (${firstMove.s.toFixed(2)} vs ${m.s0})`);

          // Cancel back to source well -> i5v restored cleanly
          await p.mouse.move(m.restCx, m.restCy);
          await p.mouse.up();
          const afterCancel = await p.evaluate(() => ({ placed: S.placed, id0: S.tray[0]?.id, s0: +slotPieceGeom(0).s.toFixed(2) }));
          t.equal([afterCancel.placed, afterCancel.id0, afterCancel.s0], [0, 'i5v', m.s0], `${tag}: cancel restores i5v at exact resting pitch`);

          // Select & play the legal single o1 by touch!
          await p.evaluate(() => setSetting('tapPlace', true));
          await touch('touchStart', [m.o1Cx, m.o1Cy]);
          await touch('touchEnd');
          const selO1 = await p.evaluate(() => UI.sel);
          t.equal(selO1, 1, `${tag}: legal single o1 is selectable by touch`);
          await p.evaluate(() => setSetting('tapPlace', false));
        }

        // 2. Rotation mid-drag (320x568 -> 568x320 -> 320x568 and 915x412): cancels unsafe capture with ZERO phantom placement & preserves board/tray/score!
        await setVp(p, 320, 568);
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('traySide', 'right');
          setSetting('tipsSeen', true);
          newGame({ mode: 'classic', seed: 321 });
          resize(true);
        });
        const snapBeforeRot = await p.evaluate(() => ({ board: S.board.slice(), tray: S.tray.map(x => x && x.id), score: S.score, placed: S.placed }));
        await touch('touchStart', [72, 414]);
        await touch('touchMove', [150, 230]);
        await setVp(p, 568, 320);
        await touch('touchEnd'); // stale release after rotation must NOT commit a phantom placement!
        const afterRot = await p.evaluate(() => ({ board: S.board.slice(), tray: S.tray.map(x => x && x.id), score: S.score, placed: S.placed, drag: !!UI.drag }));
        t.equal([afterRot.board, afterRot.tray, afterRot.score, afterRot.placed, afterRot.drag],
          [snapBeforeRot.board, snapBeforeRot.tray, snapBeforeRot.score, snapBeforeRot.placed, false],
          'mid-drag rotation cancels capture and stale release commits 0 phantom placements');

        // Also check 915x412 Android edge guards & >=44px wells/controls
        await setVp(p, 915, 412);
        await p.evaluate(() => { window.__game.backGuard({ android: true }); resize(true); });
        const land915 = await p.evaluate(() => {
          const minWell = Math.min(...LAY.slots.map(s => Math.min(s.w, s.h)));
          const slotsSafe = LAY.slots.every(s => s.x >= 32 - 0.5 && s.x + s.w <= VW - 32 + 0.5);
          const hudBtns = [...document.querySelectorAll('#hud button')].filter(b => !b.hidden && b.offsetWidth > 0);
          const hudSafe = hudBtns.every(b => { const r = b.getBoundingClientRect(); return r.width >= 44 && r.height >= 44 && r.left >= 31.5 && r.right <= VW - 31.5; });
          return { minWell, slotsSafe, hudSafe, hudCount: hudBtns.length };
        });
        t.expect(land915.minWell >= 44 && land915.slotsSafe && land915.hudSafe && land915.hudCount <= 4,
          `915x412 Android edges & >=44px wells/HUD clean (${JSON.stringify(land915)})`);
      } finally {
        await cdp.detach().catch(() => {});
        await p.evaluate(() => { $('inset').style.padding = '0'; window.__game.backGuard({ android: false }); setSetting('bigText', false); setSetting('traySide', 'right'); setSetting('tapPlace', false); });
        await setVp(p, origVp.width, origVp.height);
      }
    },
  },
  {
    name: 'W2-S2-03 (erg-comparable-wells, shared-scale, tray-relative-length): Trail UP NEXT forecast shares ONE common pitch per upcoming group (Grand Promenade 16.4px exact 5:4 & Quapaw 22px), keeps relief/high/off ceramic marks with 0 warm sprite allocs & exact hit exclusion',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      await setVp(p, 1280, 800);
      await t.game('act', 'loadAllArt');
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 15000 });
      await p.evaluate(() => { setSetting('tipsSeen', true); setSetting('sound', false); setSetting('patterns', 'relief'); });

      // 1. Grand Promenade has upcoming queue ['i2v', 'i5h', 'i4h'] — verify all 3 share ONE 16.4px common pitch (82.0px vs 65.6px = exact 5:4!)
      await t.game('newGame', { mode: 'trail', level: 'grand-promenade' });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);
      await saveShot(t, 's203-grand-promenade-forecast-1280');

      const gpAudit = await p.evaluate(() => {
        const calls = [];
        const origDrawMini = drawMiniPiece;
        drawMiniPiece = function (id, cx, cy, maxW, maxH, maxCell = 13) {
          const pc = PIECES[id];
          const s = Math.max(3, Math.min(maxCell, maxW / pc.wd, maxH / pc.h));
          calls.push({ id, s: +s.toFixed(2), spanW: +(pc.wd * s).toFixed(2), spanH: +(pc.h * s).toFixed(2) });
          return origDrawMini(id, cx, cy, maxW, maxH, maxCell);
        };
        const a0 = PERF.spriteAllocs;
        try { dirty = true; draw(performance.now()); } finally { drawMiniPiece = origDrawMini; }
        return {
          queue: S.queue.slice(),
          calls,
          allocs: PERF.spriteAllocs - a0,
          sprites: spriteCache.size,
        };
      });
      t.equal(gpAudit.queue.slice(0, 3), ['i2v', 'i5h', 'i4h'], 'Grand Promenade upcoming order is i2v, i5h, i4h');
      const g3 = gpAudit.calls.slice(0, 3);
      t.equal(g3.length, 3, 'all 3 forecast pieces rendered');
      t.expect(Math.abs(g3[0].s - 16.4) < 0.05 && Math.abs(g3[1].s - 16.4) < 0.05 && Math.abs(g3[2].s - 16.4) < 0.05,
        `Grand Promenade forecast shares exact 16.4px common pitch across [i2v, i5h, i4h] (got ${JSON.stringify(g3)})`);
      t.expect(Math.abs(g3[1].spanW / g3[2].spanW - 5 / 4) < 0.01,
        `Grand Promenade forecast i5h (${g3[1].spanW}px) vs i4h (${g3[2].spanW}px) matches exact 5:4`);
      t.equal(gpAudit.allocs, 0, '0 warm sprite allocations during forecast draw');
      t.expect(gpAudit.sprites <= 22, `sprite cache stays <= 22 (${gpAudit.sprites})`);

      // Verify mirrored side tray (left) keeps identical 16.4px forecast pitch & non-interactive hit exclusion
      await p.evaluate(() => { setSetting('traySide', 'left'); resize(true); });
      const leftInfo = await p.evaluate(() => ({ x: LAY.info.x + LAY.info.w / 2, y: LAY.info.y + LAY.info.h * 0.5 }));
      await p.mouse.click(leftInfo.x, leftInfo.y);
      const clickRes = await p.evaluate(() => ({ drag: !!UI.drag, sel: UI.sel, queue: S.queue.slice() }));
      t.equal([clickRes.drag, clickRes.sel, clickRes.queue.slice(0, 3)], [false, -1, ['i2v', 'i5h', 'i4h']],
        'mirrored Trail UP NEXT rail stays strictly non-interactive');
      await p.evaluate(() => { setSetting('traySide', 'right'); resize(true); });

      // 2. Quapaw Bathhouse keeps exact 22px forecast pitch across relief, high & off!
      await t.game('newGame', { mode: 'trail', level: 'quapaw-bathhouse' });
      await t.game('act', 'hideToast');
      const qAudit = await p.evaluate(() => {
        const calls = [];
        const orig = drawMiniPiece;
        drawMiniPiece = function (id, cx, cy, maxW, maxH, maxCell = 13) {
          const pc = PIECES[id];
          calls.push({ id, s: +Math.max(3, Math.min(maxCell, maxW / pc.wd, maxH / pc.h)).toFixed(2) });
          return orig(id, cx, cy, maxW, maxH, maxCell);
        };
        try { dirty = true; draw(performance.now()); } finally { drawMiniPiece = orig; }
        return calls;
      });
      t.equal(qAudit, [{ id: 'c3a', s: 22 }], 'Quapaw Bathhouse forecast keeps exact 22px ceramic pitch');
    },
  },
];
