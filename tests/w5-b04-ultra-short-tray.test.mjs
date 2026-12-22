// WF-7 Wave 5, Batch W5-B04 — W6-S4-04 (CD-WF2-08):
// On ultra-short landscape viewports (863x256, Normal & Large Text, right & left tray, with/without Android insets),
// switch the landscape tray panel to a 3-column horizontal shelf maintaining >=44x44 CSS px slots, 0 overlap with
// sideCaption or board, locked single shared uniform deal cell scale, and >=14 px/cell for 4- and 5-cell vertical pieces.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B04_OUT || '';
const EMPTY = () => new Array(81).fill(0);

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s4-04', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function rectsOverlap(a, b, tol = 0.5) {
  return a.x < b.x + b.w - tol && a.x + a.w > b.x + tol && a.y < b.y + b.h - tol && a.y + a.h > b.y + tol;
}

export const tests = [
  {
    name: 'W6-S4-04 (ultra_short_landscape_tray_cell_pitch): 863x256 (Normal & Large Text, right & left, Android insets) renders 3-column >=44x44 horizontal shelf with >=14px/cell for i5v/l4a, shared uniform deal scale, and 0 overlap with board or sideCaption',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      try {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'sound', false);
        await t.game('act', 'setting', 'patterns', 'relief');

        const cases = [
          { tag: '863x256-normal-right', w: 863, h: 256, big: false, side: 'right', android: false, ins: '0', tray: ['i5v', 'l4a', 'o4'], shot: 'w5-b04-863x256-normal-right' },
          { tag: '863x256-big-right', w: 863, h: 256, big: true, side: 'right', android: false, ins: '0', tray: ['i5v', 'l4a', 'o4'], shot: 'w5-b04-863x256-big-right' },
          { tag: '863x256-big-android-ins21-right', w: 863, h: 256, big: true, side: 'right', android: true, ins: '0px 0px 21px 0px', tray: ['i5v', 'i4v', 'o4'], shot: 'w5-b04-863x256-big-android-right' },
          { tag: '863x256-big-android-ins21-left', w: 863, h: 256, big: true, side: 'left', android: true, ins: '0px 0px 21px 0px', tray: ['i5v', 'l4a', 'o4'], shot: 'w5-b04-863x256-big-android-left' },
        ];

        for (const cfg of cases) {
          await p.setViewportSize({ width: cfg.w, height: cfg.h });
          await p.waitForFunction(([W, H]) => VW === W && VH === H, [cfg.w, cfg.h], { timeout: 5000 });
          await p.evaluate(({ big, side, android, ins, tray }) => {
            $('inset').style.padding = ins;
            window.__game.backGuard({ android });
            setSetting('bigText', big);
            setSetting('traySide', side);
            setSetting('patterns', 'relief');
            setSetting('undo', 0);
            newGame({ mode: 'classic', seed: 17 });
            window.__game.setState({ board: Array(81).fill(0), tray: tray.map(id => ({ id })), undoLeft: 0, undoStack: [] });
            resize(true);
            dirty = true;
            draw(performance.now());
          }, cfg);
          await t.waitFrames(2);
          await saveShot(t, cfg.shot);

          const m = await p.evaluate(() => {
            const sl = LAY.slots.map(s => ({ x: s.x, y: s.y, w: s.w, h: s.h }));
            const board = { x: LAY.board.x, y: LAY.board.y, w: LAY.board.size, h: LAY.board.size };
            const cap = LAY.cap ? { x: LAY.cap.x, y: LAY.cap.y, w: LAY.cap.w, h: LAY.cap.h, side: !!LAY.cap.side } : null;
            const gms = [0, 1, 2].map(k => ({ id: S.tray[k].id, ...slotPieceGeom(k) }));
            // Spend slot 0 with undo=0 to verify shared uniform deal pitch holds across spend (CD-WF2-08)
            const sBefore = gms.map(g => g.s);
            doPlace(0, 0, 0);
            S.undoStack = [];
            const sAfter1 = slotPieceGeom(1).s;
            const sAfter2 = slotPieceGeom(2).s;
            return {
              vw: VW, vh: VH, insB: INS.b || 0,
              land: LAY.land,
              trayRow: !!LAY.trayRow,
              sl, board, cap, gms, sBefore, sAfter1, sAfter2,
            };
          });

          t.equal(m.trayRow, true, `${cfg.tag}: ultra-short landscape activates 3-column horizontal shelf (trayRow=true)`);
          // 3 horizontal columns side-by-side sharing the same top y and strictly increasing x
          t.expect(Math.abs(m.sl[0].y - m.sl[1].y) < 0.5 && Math.abs(m.sl[1].y - m.sl[2].y) < 0.5,
            `${cfg.tag}: 3 slots aligned horizontally on one row (${JSON.stringify(m.sl.map(s => s.y))})`);
          t.expect(m.sl[0].x + m.sl[0].w <= m.sl[1].x + 0.5 && m.sl[1].x + m.sl[1].w <= m.sl[2].x + 0.5,
            `${cfg.tag}: 3 columns strictly non-overlapping left-to-right (${JSON.stringify(m.sl)})`);
          for (let k = 0; k < 3; k++) {
            const s = m.sl[k];
            t.expect(s.w >= 44 && s.h >= 44, `${cfg.tag}: slot ${k} >= 44x44 (${s.w.toFixed(1)}x${s.h.toFixed(1)})`);
            t.expect(s.x >= -0.5 && s.x + s.w <= m.vw + 0.5 && s.y >= -0.5 && s.y + s.h <= m.vh - m.insB + 0.5,
              `${cfg.tag}: slot ${k} inside safe viewport bounds`);
            t.equal(rectsOverlap(s, m.board), false, `${cfg.tag}: slot ${k} has 0 overlap with board`);
            if (m.cap) t.equal(rectsOverlap(s, m.cap), false, `${cfg.tag}: slot ${k} has 0 overlap with sideCaption`);
          }
          // Single uniform shared deal pitch across all 3 slots and across spend (CD-WF2-08)
          t.expect(Math.abs(m.sBefore[0] - m.sBefore[1]) < 0.01 && Math.abs(m.sBefore[1] - m.sBefore[2]) < 0.01,
            `${cfg.tag}: all 3 slots share one uniform deal cell pitch (${m.sBefore.map(v => v.toFixed(2)).join(', ')})`);
          t.expect(Math.abs(m.sAfter1 - m.sBefore[0]) < 0.01 && Math.abs(m.sAfter2 - m.sBefore[0]) < 0.01,
            `${cfg.tag}: shared uniform pitch holds after spending i5v with undo=0`);
          t.expect(m.sBefore[0] >= 14.0,
            `${cfg.tag}: 4- and 5-cell vertical pieces render at >= 14 px/cell (got ${m.sBefore[0].toFixed(2)} px/cell)`);
        }

        // Verify non-ultra-short landscape viewports stay vertical (trayRow=false) so normal layouts are untouched
        for (const [w, h] of [[568, 320], [844, 390], [1280, 800]]) {
          await p.setViewportSize({ width: w, height: h });
          await p.waitForFunction(([W, H]) => VW === W && VH === H, [w, h], { timeout: 5000 });
          await p.evaluate(() => { $('inset').style.padding = '0'; window.__game.backGuard({ android: false }); setSetting('bigText', false); setSetting('traySide', 'right'); resize(true); });
          const isRow = await p.evaluate(() => !!LAY.trayRow);
          t.equal(isRow, false, `${w}x${h}: non-ultra-short landscape keeps vertical 3-row tray stack`);
        }
      } finally {
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('traySide', 'right');
          setSetting('undo', 1);
          setSetting('patterns', 'relief');
        });
        await p.setViewportSize(origVp);
        await p.waitForFunction(([W, H]) => VW === W && VH === H, [origVp.width, origVp.height], { timeout: 5000 });
      }
    },
  },
];
