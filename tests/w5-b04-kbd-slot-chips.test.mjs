// WF-7 Wave 5, Batch W5-B04 — W6-S5-03 (CD-WF2-08):
// Paint drawTray() keyboard slot digits 1-3 AFTER tray piece tiles inside compact high-contrast
// dark-glass chips positioned cleanly above/outside piece geometry with zero tile occlusion and
// unchanged shared uniform deal tray cell scale.
import fs from 'node:fs';
import path from 'node:path';
import { loadRules } from '../tools/rules-node.mjs';

const R = loadRules();
const OUT_DIR = process.env.W5_B04_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s5-03', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function legalOrigins(board, id) {
  const p = R.PIECES[id], out = [];
  for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
    if (R.canPlace(board, id, r, c)) out.push([r, c]);
  }
  return out;
}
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

export const tests = [
  {
    name: 'W6-S5-03 (kbd_slot_digits_dark_glass_chip_bigtext): 320x568 bigText doomed tray renders keyboard digits 1-3 AFTER tray tiles inside high-contrast dark-glass chips with 0 tile occlusion and unchanged shared uniform deal pitch',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      const sc = doomedScenario();
      const origVp = { width: 390, height: 844 };
      try {
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320 && VH === 568, null, { timeout: 5000 });
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'sound', false);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'bigText', true);
        await t.game('newGame', { mode: 'classic', seed: 10 });
        await t.game('act', 'hideToast');
        await t.game('setState', { board: sc.before, tray: sc.ids.map(id => ({ id })), undoLeft: 1, score: 100 });
        await t.game('act', 'place', sc.slot, sc.r, sc.c);
        await t.waitFrames(2);

        // Measure shared uniform deal pitch BEFORE enabling keyboard mode
        const pitchNoKbd = await p.evaluate(() => [1, 2].map(k => slotPieceGeom(k).s));

        // Activate keyboard mode (as in w2-b03-joint-320-big.png)
        await p.evaluate(() => { UI.kbd = true; dirty = true; draw(performance.now()); });
        await t.waitFrames(2);
        await saveShot(t, 'w5-b04-kbd-chips-320-big-doomed');

        const audit = await p.evaluate(() => {
          const ops = [];
          let seq = 0;
          const origDrawPiece = drawPiece;
          const origText = text;
          const origRr = rr;
          const origFill = ctx.fill.bind(ctx);
          let lastRr = null;
          rr = function (c, x, y, w, h, rad) {
            if (c === ctx) lastRr = { x, y, w, h, rad, fill: null };
            return origRr.apply(this, arguments);
          };
          ctx.fill = function () {
            if (lastRr) {
              ops.push({ kind: 'rrFill', seq: ++seq, x: lastRr.x, y: lastRr.y, w: lastRr.w, h: lastRr.h, fill: String(ctx.fillStyle) });
              lastRr = null;
            }
            return origFill.apply(this, arguments);
          };
          drawPiece = function (id, x, y, s, alpha) {
            const pc = PIECES[id];
            const cells = pc.cells.map(([dr, dc]) => ({
              x0: x + dc * s, y0: y + dr * s, x1: x + (dc + 1) * s, y1: y + (dr + 1) * s,
            }));
            ops.push({ kind: 'piece', seq: ++seq, id, x, y, s, cells });
            return origDrawPiece.apply(this, arguments);
          };
          text = function (str, x, y, sz, col) {
            if (str === '1' || str === '2' || str === '3') {
              // Filter out board rim coordinates (y < LAY.slots[0].y - 25)
              if (y >= LAY.slots[0].y - 25) {
                ops.push({ kind: 'digit', seq: ++seq, digit: str, x, y, sz, col });
              }
            }
            return origText.apply(this, arguments);
          };
          try {
            dirty = true;
            draw(performance.now());
          } finally {
            drawPiece = origDrawPiece;
            text = origText;
            rr = origRr;
            ctx.fill = origFill;
          }

          const pitchWithKbd = [1, 2].map(k => slotPieceGeom(k).s);
          const digits = ops.filter(o => o.kind === 'digit');
          const pieces = ops.filter(o => o.kind === 'piece');
          const fills = ops.filter(o => o.kind === 'rrFill');
          const boardBottom = LAY.board.y + LAY.board.size;

          const perSlot = [0, 1, 2].map(k => {
            const dOp = digits.find(d => d.digit === String(k + 1));
            const t = S.tray[k];
            const pOp = t ? pieces.find(po => po.id === t.id) : null;
            // Find compact dark-glass chip fill immediately preceding the digit text and containing its center
            const chip = dOp ? fills.find(f =>
              f.seq < dOp.seq && f.seq > (pOp ? pOp.seq : 0) &&
              f.w >= 14 && f.w <= 28 && f.h >= 14 && f.h <= 28 &&
              dOp.x >= f.x && dOp.x <= f.x + f.w && dOp.y >= f.y && dOp.y <= f.y + f.h
            ) : null;
            let cellOverlap = false;
            if (chip && pOp) {
              for (const cell of pOp.cells) {
                if (chip.x < cell.x1 - 0.5 && chip.x + chip.w > cell.x0 + 0.5 &&
                    chip.y < cell.y1 - 0.5 && chip.y + chip.h > cell.y0 + 0.5) {
                  cellOverlap = true;
                }
              }
            }
            return {
              slot: k,
              id: t ? t.id : null,
              hasDigit: !!dOp,
              digitSeq: dOp ? dOp.seq : -1,
              pieceSeq: pOp ? pOp.seq : -1,
              afterPiece: !pOp || (!!dOp && dOp.seq > pOp.seq),
              hasDarkChip: !!(chip && /rgba?\(8,\s*24,\s*28/i.test(chip.fill)),
              chip,
              cellOverlap,
              clearsBoard: chip ? chip.y >= boardBottom - 0.5 : false,
              digitSize: dOp ? dOp.sz : 0,
            };
          });
          return { pitchWithKbd, perSlot, doomed: trayFitState().doomed };
        });

        t.equal(audit.doomed, true, 'doomed tray state active');
        t.expect(Math.abs(audit.pitchWithKbd[0] - pitchNoKbd[0]) < 0.001 && Math.abs(audit.pitchWithKbd[1] - pitchNoKbd[1]) < 0.001,
          `shared uniform deal cell pitch unchanged with keyboard chips (${JSON.stringify(pitchNoKbd)} vs ${JSON.stringify(audit.pitchWithKbd)})`);
        for (const s of audit.perSlot) {
          t.equal(s.hasDigit, true, `slot ${s.slot + 1}: keyboard digit rendered`);
          t.equal(s.afterPiece, true, `slot ${s.slot + 1} (${s.id || 'empty'}): keyboard digit paints AFTER tray piece tiles (digitSeq=${s.digitSeq} > pieceSeq=${s.pieceSeq})`);
          t.equal(s.hasDarkChip, true, `slot ${s.slot + 1}: keyboard digit renders inside compact high-contrast dark-glass chip (${JSON.stringify(s.chip)})`);
          t.equal(s.cellOverlap, false, `slot ${s.slot + 1} (${s.id || 'empty'}): dark-glass chip has 0 overlap with piece tiles`);
          t.equal(s.clearsBoard, true, `slot ${s.slot + 1}: chip stays clear below board bezel`);
          t.expect(s.digitSize >= 12, `slot ${s.slot + 1}: digit size >= 12px (${s.digitSize})`);
        }

        // Also select slot 3 (l4a, -3px lift) and verify chip STILL stays above tiles with zero occlusion!
        await p.focus('#cv');
        await p.keyboard.press('3');
        await t.waitFrames(2);
        await saveShot(t, 'w5-b04-kbd-chips-320-big-slot3-selected');
        const selCheck = await p.evaluate(() => {
          const gm = slotPieceGeom(2);
          const chip = typeof slotKbdChip === 'function' ? slotKbdChip(2, gm, -3) : null;
          if (!chip) return { hasHelper: false };
          const cells = PIECES.l4a.cells.map(([dr, dc]) => ({
            x0: gm.x + dc * gm.s, y0: gm.y - 3 + dr * gm.s,
            x1: gm.x + (dc + 1) * gm.s, y1: gm.y - 3 + (dr + 1) * gm.s,
          }));
          const overlap = cells.some(c =>
            chip.x < c.x1 - 0.5 && chip.x + chip.w > c.x0 + 0.5 &&
            chip.y < c.y1 - 0.5 && chip.y + chip.h > c.y0 + 0.5
          );
          return { hasHelper: true, chip, overlap, sel: UI.sel };
        });
        t.equal([selCheck.hasHelper, selCheck.sel, selCheck.overlap], [true, 2, false],
          `selected slot 3 (l4a lifted -3px): dark-glass chip stays cleanly clear of piece tiles (${JSON.stringify(selCheck)})`);
      } finally {
        await t.game('act', 'setting', 'bigText', false);
        await t.game('act', 'setting', 'sound', true);
        await p.setViewportSize(origVp);
        await p.waitForFunction(([W, H]) => VW === W && VH === H, [origVp.width, origVp.height], { timeout: 5000 });
      }
    },
  },
];
