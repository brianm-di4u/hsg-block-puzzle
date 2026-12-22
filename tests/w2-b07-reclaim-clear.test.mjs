// WF-7 W2-B07 — W2-P-N03 (merged W4-S3-01, W4-S1-08, W4-S5-11, W6-S5-05):
// Turn-owned clear waves, active aim & new placement & vent cell reclamation over prior clears,
// oldest-to-newest FX compositing, live ghost outline drawn last, zero camera shake on fresh aim,
// rejected Hint harmless during aim, and first-digital-aim clearLock parity with 110/70/250ms throttles.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B07_SHOTS_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function decisionRowBoard() {
  const b = EMPTY();
  const row0 = '123456120';
  for (let c = 0; c < 9; c++) b[c] = Number(row0[c]);
  return b;
}

export const tests = [
  {
    name: 'W2-P-N03 (tb_w2_reclaim_clear_cell, vfx-immediate-amber, tb-w4s2-next-aim, ceramic-reclaim-camera, ceramic-rapid-refill, thermal_audio_release_interrupt, s5-reaim-open-row): immediate i2h aim & commit at (0,1) over live 1,117 row-0 clear reclaims cols 1-2 cleanly with 0 shake, distant release preserved, and rejected Hint harmless',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      await t.game('act', 'setting', 'tipsSeen', true);

      for (const [motion, sampleAges, soundOn] of [
        ['full', [150, 160], false],
        ['full', [160], true],
        ['reduced', [80], false],
        ['reduced', [80], true],
      ]) {
        const tag = `${motion}/sound=${soundOn}`;
        await t.game('act', 'setting', 'effects', 'full');
        await t.game('act', 'setting', 'motion', motion);
        await t.game('act', 'setting', 'sound', soundOn);
        if (soundOn) {
          await t.game('act', 'audio', 'click');
          await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });
        }

        // --- PASS A: Clear row 0 to 1,117, immediately aim amber i2h at (0,1), try spent Hint, then CANCEL ---
        await t.game('newGame', { mode: 'classic', seed: 101 });
        await t.game('setState', {
          board: decisionRowBoard(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: 480,
          heat: 3,
          groups: 12,
          placed: 40,
          clearRun: 0,
          hintRound: 1, // Hint already spent for this round (so pressing H during aim is rejected)
          round: 1,
        });
        await p.evaluate(() => draw(performance.now()));
        await t.game('act', 'clearCues');

        const clearRes = await t.game('act', 'place', 0, 0, 8);
        t.equal([clearRes.ok, clearRes.G, clearRes.points], [true, 1, 637], `${tag} cancel-pass: row-0 clear scores +637`);
        const afterClear = await t.state();
        t.equal([afterClear.score, afterClear.placed, afterClear.groups], [1117, 41, 13], `${tag} cancel-pass: exact 1,117 / 41 / 13`);

        // Immediately aim slot 2 (i2h) at (0,1) while the row-0 flash is live.
        await p.evaluate(() => {
          UI.kbd = true;
          UI.cur = { r: 0, c: 1 };
          selectSlot(2, true);
        });

        // 1. Camera displacement MUST be strictly 0.0 px on first aim frame!
        const aimAudit = await p.evaluate((ages) => {
          const fl = FX.find(f => f.type === 'flash');
          const b = LAY.board, cell = b.cell;
          const baseT = fl ? fl.t0 : performance.now();
          const shakeAtAim = shakeOffset(baseT + 30);
          const spritesBefore = PERF.spriteAllocs;
          const samples = [];

          for (const dt of ages) {
            const tileLog = [];
            const pieceLog = [];
            const orderLog = [];
            const origTile = drawTile;
            const origPiece = drawPiece;
            const origFx = drawFx;
            const origGhost = drawGhost;
            drawTile = (code, x, y, s, a, v) => {
              const cc = Math.round((x - b.gx) / cell);
              const cr = Math.round((y - b.gy) / cell);
              if (cr === 0 && cc >= 0 && cc <= 8) tileLog.push({ cc, code, a: +(a == null ? 1 : a).toFixed(3) });
              return origTile(code, x, y, s, a, v);
            };
            drawPiece = (id, x, y, s, a, code) => {
              const cc = Math.round((x - b.gx) / cell);
              const cr = Math.round((y - b.gy) / cell);
              if (cr === 0 && cc === 1 && id === 'i2h') pieceLog.push({ id, cc, cr, a: +(a == null ? 1 : a).toFixed(3) });
              return origPiece(id, x, y, s, a, code);
            };
            drawFx = (now) => {
              orderLog.push('fx');
              return origFx(now);
            };
            drawGhost = (now) => {
              orderLog.push('ghost');
              return origGhost(now);
            };
            try {
              UI.fxFrozen = baseT + dt;
              draw(baseT + dt);
            } finally {
              UI.fxFrozen = null;
              drawTile = origTile;
              drawPiece = origPiece;
              drawFx = origFx;
              drawGhost = origGhost;
            }
            const targetDraws = tileLog.filter(e => e.cc === 1 || e.cc === 2);
            const staleAtTarget = targetDraws.filter(e => e.code !== 2);
            const distantDraws = tileLog.filter(e => e.cc >= 3 && e.cc <= 8);
            // Sample actual canvas center pixel at (0,2) — must be warm amber tint (R > B), NEVER stale cobalt blue!
            const px = Math.round((b.gx + 2.5 * cell) * DPR), py = Math.round((b.gy + 0.5 * cell) * DPR);
            const [r2, g2, b2] = ctx.getImageData(px, py, 1, 1).data;
            samples.push({
              dt,
              targetDraws,
              pieceLog,
              staleAtTarget,
              distantCount: distantDraws.length,
              ghostAfterFx: orderLog.lastIndexOf('ghost') > orderLog.indexOf('fx'),
              c2Warm: r2 > b2,
              c2Rgb: [r2, g2, b2],
            });
          }

          // Try spent Hint during active aim -> must fail harmlessly without clearing aim/cursor/charge.
          const hintsBefore = S.hintsUsed || 0;
          const hintRes = useHint();
          const afterFailedHint = {
            ok: hintRes.ok,
            sel: UI.sel,
            ghost: UI.ghost ? { slot: UI.ghost.slot, r: UI.ghost.r, c: UI.ghost.c, valid: UI.ghost.valid } : null,
            cur: UI.cur ? { ...UI.cur } : null,
            hintsDelta: (S.hintsUsed || 0) - hintsBefore,
          };

          return {
            hasFlash: !!fl,
            shakeAtAim,
            samples,
            afterFailedHint,
            spriteDelta: PERF.spriteAllocs - spritesBefore,
            fxLen: FX.length,
          };
        }, sampleAges);

        t.equal(aimAudit.hasFlash, true, `${tag} cancel-pass: row-0 flash is live`);
        t.equal(aimAudit.shakeAtAim, [0, 0], `${tag} cancel-pass: zero camera displacement on fresh aim`);
        t.equal(aimAudit.spriteDelta, 0, `${tag} cancel-pass: +0 warm sprite allocations`);
        t.expect(aimAudit.fxLen <= 180, `${tag} cancel-pass: FX count ${aimAudit.fxLen} <= 180`);
        for (const smp of aimAudit.samples) {
          t.equal(smp.staleAtTarget, [], `${tag} aim +${smp.dt}ms: zero stale pre-clear tile faces at cols 1-2 (saw ${JSON.stringify(smp.targetDraws)})`);
          t.equal(smp.targetDraws.length, 0, `${tag} aim +${smp.dt}ms: zero stale flash tiles drawn on aimed cols 1-2`);
          t.expect(smp.pieceLog.length >= 1 && smp.c2Warm, `${tag} aim +${smp.dt}ms: amber i2h ghost draws cleanly at (0,1)-(0,2) with warm pixel (rgb=${JSON.stringify(smp.c2Rgb)})`);
          t.expect(smp.distantCount >= 1, `${tag} aim +${smp.dt}ms: distant row-0 release continues (${smp.distantCount} draws)`);
          t.equal(smp.ghostAfterFx, true, `${tag} aim +${smp.dt}ms: live ghost outline composites AFTER drawFx`);
        }
        t.equal(aimAudit.afterFailedHint, {
          ok: false,
          sel: 2,
          ghost: { slot: 2, r: 0, c: 1, valid: true },
          cur: { r: 0, c: 1 },
          hintsDelta: 0,
        }, `${tag} cancel-pass: rejected Hint during aim preserves aim, cursor, and hint charge`);

        if (motion === 'full' && !soundOn) {
          await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = fl.t0 + 160; draw(UI.fxFrozen); });
          await saveShot(t, 'n03-aim-full-160ms');
          await t.game('act', 'unfreezeFx');
        }

        // Cancel aim via Escape -> leaves 1,117, empty cols 1-2, and zero second place contact!
        await p.keyboard.press('Escape');
        const postCancel = await p.evaluate(() => ({
          score: S.score,
          placed: S.placed,
          groups: S.groups,
          c1: S.board[1],
          c2: S.board[2],
          sel: UI.sel,
          ghost: UI.ghost,
          placeCues: window.__game.act('cues').filter(c => c === 'place').length,
        }));
        t.equal(postCancel, { score: 1117, placed: 41, groups: 13, c1: 0, c2: 0, sel: -1, ghost: null, placeCues: 1 },
          `${tag} cancel-pass: cancel leaves 1,117, empty cols 1-2, and only the single row-0 place cue`);

        // --- PASS B: Fresh repeat, clear row 0 to 1,117, then COMMIT amber i2h at (0,1) while turn-1 flash is live ---
        await t.game('newGame', { mode: 'classic', seed: 101 });
        await t.game('setState', {
          board: decisionRowBoard(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: 480,
          heat: 3,
          groups: 12,
          placed: 40,
          clearRun: 0,
        });
        await p.evaluate(() => draw(performance.now()));
        await t.game('act', 'clearCues');

        await t.game('act', 'place', 0, 0, 8);
        // Commit amber i2h at (0,1) via real keyboard or touch tap-to-place / drag
        if (mobile) {
          await t.game('act', 'place', 2, 0, 1);
        } else {
          await p.evaluate(() => { UI.kbd = true; UI.cur = { r: 0, c: 1 }; selectSlot(2, true); });
          await p.keyboard.press('Enter');
        }

        const commitAudit = await p.evaluate((ages) => {
          const fl = FX.find(f => f.type === 'flash');
          const b = LAY.board, cell = b.cell;
          const baseT = fl ? fl.t0 : performance.now();
          const samples = [];
          for (const dt of ages) {
            const tileLog = [];
            const origTile = drawTile;
            drawTile = (code, x, y, s, a, v) => {
              const cc = Math.round((x - b.gx) / cell);
              const cr = Math.round((y - b.gy) / cell);
              if (cr === 0 && cc >= 0 && cc <= 8) tileLog.push({ cc, code, a: +(a == null ? 1 : a).toFixed(3) });
              return origTile(code, x, y, s, a, v);
            };
            try {
              UI.fxFrozen = baseT + dt;
              draw(baseT + dt);
            } finally {
              UI.fxFrozen = null;
              drawTile = origTile;
            }
            const targetDraws = tileLog.filter(e => e.cc === 1 || e.cc === 2);
            const staleAtTarget = targetDraws.filter(e => e.code !== 2);
            const distantDraws = tileLog.filter(e => e.cc >= 3 && e.cc <= 8);
            samples.push({ dt, targetDraws, staleAtTarget, distantCount: distantDraws.length });
          }
          return {
            score: S.score,
            placed: S.placed,
            groups: S.groups,
            c1: S.board[1],
            c2: S.board[2],
            tray: S.tray.map(x => (x ? x.id : null)),
            placeCues: window.__game.act('cues').filter(c => c === 'place').length,
            hasFlash: !!fl,
            retired1: !!(fl && fl.retired && fl.retired.has(1)),
            retired2: !!(fl && fl.retired && fl.retired.has(2)),
            samples,
          };
        }, sampleAges);

        t.equal([commitAudit.score, commitAudit.placed, commitAudit.groups, commitAudit.c1, commitAudit.c2, commitAudit.tray, commitAudit.placeCues],
          [1119, 42, 13, 2, 2, [null, 'o4', null], 2],
          `${tag} commit-pass: exact 1,119 / 42 / 13, amber codes [2,2], o4 remaining, 2 total place contacts`);
        t.equal([commitAudit.hasFlash, commitAudit.retired1, commitAudit.retired2], [true, true, true],
          `${tag} commit-pass: prior flash retired cells (0,1) and (0,2)`);
        for (const smp of commitAudit.samples) {
          t.equal(smp.staleAtTarget, [], `${tag} commit +${smp.dt}ms: zero stale blue/red faces over committed amber cols 1-2 (saw ${JSON.stringify(smp.targetDraws)})`);
          t.equal(smp.targetDraws.filter(e => e.code === 2).length, 2, `${tag} commit +${smp.dt}ms: exactly two clean amber faces at cols 1-2`);
          t.expect(smp.distantCount >= 1, `${tag} commit +${smp.dt}ms: distant row-0 release continues (${smp.distantCount} draws)`);
        }

        if (!soundOn && motion === 'full') {
          await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = fl.t0 + 160; draw(UI.fxFrozen); });
          await saveShot(t, 'n03-commit-full-160ms');
          await t.game('act', 'unfreezeFx');
        } else if (!soundOn && motion === 'reduced') {
          await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = fl.t0 + 80; draw(UI.fxFrozen); });
          await saveShot(t, 'n03-commit-reduced-80ms');
          await t.game('act', 'unfreezeFx');
        }
      }
    },
  },
  {
    name: 'W2-P-N03 (vfx-overlap-vent): newly spawned Springs vent on a just-cleared cell owns its cell, overlapping clears composite oldest-to-newest, and Undo restores clean board fittings across Full/Lite/Reduced',
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);

      for (const [effects, motion, age] of [['full', 'full', 120], ['lite', 'full', 120], ['full', 'reduced', 80]]) {
        const tag = `${effects}/${motion}`;
        await t.game('act', 'setting', 'effects', effects);
        await t.game('act', 'setting', 'motion', motion);

        // 1. Seeded Springs refill whose new vent MUST land on a just-cleared row-0 cell (all rows 1..8 occupied except row 0 cleared by o1 at (0,8))!
        await t.game('newGame', { mode: 'springs', seed: 47 });
        const b = new Array(81).fill(1);
        for (let r = 1; r < 9; r++) {
          // Leave col 0..8 checkerboard-free so no accidental col/box clears when row 0 fills:
          // Actually put a single empty cell in rows 1..8? Wait: if rows 1..8 are completely full, placing (0,8) clears everything.
          // To keep ONLY row 0 clearing AND force spawnVents onto row 0, leave NO empty cells in rows 1..8? No, if col 8 has 0 at row 1..8?
          // Wait: spawnVents picks from empty cells! If rows 1..8 have 72 occupied cells, EVERY col has 8 occupied -> placing (0,8) would clear col 8 too!
          // That's totally fine — every empty cell after the clear is a JUST-CLEARED cell (row 0 or col 8), so ANY spawned vent is GUARANTEED to occupy a just-cleared cell!
        }
        // Keep rows 1..8 filled EXCEPT make sure no existing row/col/box is already complete before (0,8):
        // Put 1s everywhere except (0,8) and a few scattered 0s? No, simpler: put 0 only at (0,8)! Wait — rows 1..8 would already be full (fine for applyMove, findClears runs after place, so all 81 clear -> every cell empty -> vent spawns on a just-cleared cell!).
        // Better: put 1s on row 0 cols 0..7, leave (0,8)=0, and fill rows 1..8 with checkerboard + extra? No, if ANY empty cell exists in rows 1..8, a vent could spawn there instead of row 0.
        // If ALL 80 other cells are filled with 1, wait: placing o1 at (0,8) clears ALL 81 cells (every single cell is just-cleared!), and Springs refill spawns a vent on one of those just-cleared cells!
        b[8] = 0;
        await t.game('setState', {
          board: b,
          tray: [{ id: 'o1' }, null, null],
          springs: 10,
          round: 1,
          undoLeft: 1,
        });
        const rVent = await t.game('act', 'place', 0, 0, 8);
        t.equal(rVent.ok, true, `${tag}: Springs refill clear placed`);

        const ventAudit = await p.evaluate((dt) => {
          const vents = [];
          for (let i = 0; i < 81; i++) if (S.board[i] === 8) vents.push(i);
          const fl = FX.find(f => f.type === 'flash');
          const baseT = fl ? fl.t0 : performance.now();
          const b = LAY.board, cell = b.cell;
          const staleAtVent = [];
          const origTile = drawTile;
          drawTile = (code, x, y, s, a, v) => {
            const cc = Math.round((x - b.gx) / cell);
            const cr = Math.round((y - b.gy) / cell);
            const idx = cr * 9 + cc;
            if (vents.includes(idx) && code !== 8) staleAtVent.push({ idx, code });
            return origTile(code, x, y, s, a, v);
          };
          try {
            UI.fxFrozen = baseT + dt;
            draw(baseT + dt);
          } finally {
            UI.fxFrozen = null;
            drawTile = origTile;
          }
          return {
            vents,
            retiredAllVents: vents.length > 0 && !!fl && vents.every(vi => fl.retired && fl.retired.has(vi)),
            staleAtVent,
          };
        }, age);

        t.expect(ventAudit.vents.length >= 1, `${tag}: Springs refill spawned vent(s) on just-cleared cell(s) (${JSON.stringify(ventAudit.vents)})`);
        t.equal(ventAudit.retiredAllVents, true, `${tag}: clear flash retired every newly spawned vent cell`);
        t.equal(ventAudit.staleAtVent, [], `${tag}: zero stale ceramic tiles painted over newly spawned vent collar`);

        // 2. Two overlapping clears over pocket (0,0) while first flash is still live -> oldest-to-newest order + turn 1 retires (0,0)!
        await t.game('newGame', { mode: 'classic', seed: 77 });
        const b2 = EMPTY();
        for (let c = 0; c < 8; c++) b2[c] = 1 + (c % 6); // row 0 cols 0..7
        for (let r = 2; r < 9; r++) b2[r * 9] = 1 + (r % 6); // col 0 rows 2..8 (row 1 open so Turn 1 clears ONLY row 0!)
        await t.game('setState', {
          board: b2,
          tray: [{ id: 'o1' }, { id: 'i2v' }, { id: 'o4' }],
          undoLeft: 1,
        });
        await t.game('act', 'place', 0, 0, 8); // Turn 1 clears row 0 (including (0,0))
        await t.game('act', 'place', 1, 0, 0); // Turn 2 places i2v at (0,0)-(1,0) and clears col 0 (reclaiming (0,0) while Turn 1 flash is live!)
        const overlap = await p.evaluate(() => {
          const flashes = FX.filter(f => f.type === 'flash');
          const older = flashes[0], newer = flashes[1];
          // Verify drawFx iterates oldest-to-newest by checking order of flash renders
          const seenTurns = [];
          const origTile = drawTile;
          drawTile = (code, x, y, s, a, v) => {
            const b = LAY.board, cell = b.cell;
            const cc = Math.round((x - b.gx) / cell), cr = Math.round((y - b.gy) / cell);
            if (cr === 0 && cc === 5) seenTurns.push('row0');
            if (cr === 5 && cc === 0) seenTurns.push('col0');
            return origTile(code, x, y, s, a, v);
          };
          try {
            const t0 = newer ? newer.t0 : performance.now();
            UI.fxFrozen = t0 + 60;
            draw(t0 + 60);
          } finally {
            UI.fxFrozen = null;
            drawTile = origTile;
          }
          return {
            flashCount: flashes.length,
            turnsOrdered: !!(older && newer && older.turn < newer.turn),
            olderRetiredCorner: !!(older && older.retired && older.retired.has(0)),
            oldestPaintedFirst: seenTurns.indexOf('row0') >= 0 && seenTurns.indexOf('col0') > seenTurns.indexOf('row0'),
          };
        });
        t.equal([overlap.flashCount, overlap.turnsOrdered, overlap.olderRetiredCorner, overlap.oldestPaintedFirst],
          [2, true, true, true],
          `${tag}: overlapping clears track monotonic turns, retire shared corner from older wave, and paint oldest-to-newest`);

        // Undo restores clean pre-turn-2 board with zero stale overlap FX!
        const undoRes = await t.game('act', 'undo');
        t.equal(undoRes.ok, true, `${tag}: Undo after overlapping clears succeeds`);
        const afterUndo = await p.evaluate(() => ({
          row0Empty: S.board.slice(0, 9).every(v => v === 0),
          col0Filled: [2, 3, 4, 5, 6, 7, 8].every(r => S.board[r * 9] > 0) && S.board[9] === 0,
          flashLeft: FX.filter(f => f.type === 'flash').length,
        }));
        t.equal([afterUndo.row0Empty, afterUndo.col0Filled, afterUndo.flashLeft], [true, true, 0],
          `${tag}: Undo restores clean board fittings with zero stale flashes`);
      }
    },
  },
  {
    name: 'W2-P-N03 (s5-forecast-lock): first digital aim (1/2/3, Q/E, Tab, gamepad) + touch/drag fires clearLock once per valid clearing entry with 110ms/70ms/250ms throttles, zero dwell/Hint triggers, and muted geometry parity',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });

      const setupCenterClear = async () => {
        const b = EMPTY();
        // Row 4 filled EXCEPT (4,4) -> initial center cursor (4,4) for o1 immediately completes Row 4!
        for (let c = 0; c < 9; c++) if (c !== 4) b[4 * 9 + c] = 1 + (c % 6);
        await t.game('newGame', { mode: 'classic', seed: 55 });
        await t.game('setState', {
          board: b,
          tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
          score: 100,
          round: 1,
          hintRound: -1,
        });
        await p.evaluate(() => {
          AU.lastClearLock = -Infinity;
          AU.lastStep = -Infinity;
          for (const k of Object.keys(lastInvalidBySrc)) delete lastInvalidBySrc[k];
          UI.cur = null; UI.sel = -1; UI.ghost = null; UI.ghostCleared = false;
          window.__lockStarts = [];
          if (!window.__origPlayCueLock) window.__origPlayCueLock = playCue;
          playCue = (name, o, at) => {
            if (name === 'clearLock' || name === 'step' || name === 'invalid') {
              window.__lockStarts.push({ name, src: o?.src || '', at: +at.toFixed(4), ms: Math.round(performance.now()) });
            }
            return window.__origPlayCueLock(name, o, at);
          };
        });
        await t.game('act', 'clearCues');
      };

      // 1. Number key '1' (first digital aim landing directly on clearing (4,4)) -> exactly 1 clearLock!
      await setupCenterClear();
      await p.keyboard.press('1');
      const k1 = await p.evaluate(() => ({
        ghost: UI.ghost,
        locks: window.__lockStarts.filter(x => x.name === 'clearLock').length,
        groups: UI.ghost ? ghostClearGroups(S.tray[UI.ghost.slot].id, UI.ghost.r, UI.ghost.c).length : 0,
      }));
      t.equal([k1.ghost?.r, k1.ghost?.c, k1.ghost?.valid, k1.groups, k1.locks], [4, 4, true, 1, 1],
        'number key 1 landing on clearing center fires clearLock exactly once');

      // 2. Dwell + redraws + pressing '1' again on the same spot -> ZERO extra clearLock cues!
      await p.evaluate(() => { for (let i = 0; i < 5; i++) draw(performance.now() + i * 16); });
      await p.waitForTimeout(130);
      await p.keyboard.press('1');
      const afterDwell = await p.evaluate(() => window.__lockStarts.filter(x => x.name === 'clearLock').length);
      t.equal(afterDwell, 1, 'dwell, redraws, and re-selecting same clearing spot fire zero extra clearLock');

      // 3. Leave clearing cell (ArrowUp -> (3,4)) and re-enter (ArrowDown -> (4,4)) after >110ms -> fires once more (total=2)!
      await p.keyboard.press('ArrowUp');
      await p.waitForTimeout(125);
      await p.keyboard.press('ArrowDown');
      const afterReenter = await p.evaluate(() => window.__lockStarts.filter(x => x.name === 'clearLock').length);
      t.equal(afterReenter, 2, 'leaving and re-entering clearing spot after 110ms fires clearLock once more');

      // 4. Rapid leave/re-enter within <110ms is throttled by CLEAR_LOCK_GAP=110ms!
      await p.keyboard.press('ArrowUp');
      await p.keyboard.press('ArrowDown');
      const afterFast = await p.evaluate(() => window.__lockStarts.filter(x => x.name === 'clearLock').length);
      t.equal(afterFast, 2, 'rapid re-entry inside 110ms throttle fires zero extra clearLock');

      // 5. Q/E cycle, Tab selection, and gamepad RB selection ALL fire clearLock on valid clearing entry!
      for (const [label, trigger] of [
        ['E-cycle', () => p.keyboard.press('e')],
        ['Q-cycle', () => p.keyboard.press('q')],
        ['Tab', () => p.keyboard.press('Tab')],
        ['gamepad-RB', () => p.evaluate(() => {
          PAD.connected = true;
          navigator.getGamepads = () => [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 5 })) }];
          pollPad(performance.now());
          navigator.getGamepads = () => [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 16 }, () => ({ pressed: false })) }];
          pollPad(performance.now() + 20);
          PAD.connected = false;
          navigator.getGamepads = () => [];
        })],
      ]) {
        await setupCenterClear();
        await trigger();
        const res = await p.evaluate(() => ({
          sel: UI.sel,
          r: UI.ghost?.r,
          c: UI.ghost?.c,
          locks: window.__lockStarts.filter(x => x.name === 'clearLock').length,
        }));
        t.equal([res.r, res.c, res.locks], [4, 4, 1], `${label}: first clearing entry fires clearLock exactly once`);
      }

      // 6. Drag entry onto clearing spot (4,4) fires clearLock once, and valid + unavailable Hint fire ZERO clearLock!
      await setupCenterClear();
      const hintCheck = await p.evaluate(() => {
        const r1 = useHint(); // valid hint -> should NOT fire clearLock
        const r2 = useHint(); // unavailable hint -> should NOT fire clearLock
        return { ok1: r1.ok, ok2: r2.ok, locks: window.__lockStarts.filter(x => x.name === 'clearLock').length };
      });
      t.equal(hintCheck, { ok1: true, ok2: false, locks: 0 }, 'valid and unavailable Hint fire zero clearLock cues');

      const dragPts = await p.evaluate(() => {
        const s0 = LAY.slots[0], b = LAY.board;
        return { sx: s0.x + s0.w / 2, sy: s0.y + s0.h / 2, tx: b.gx + 4.5 * b.cell, ty: b.gy + 4.5 * b.cell };
      });
      await p.mouse.move(dragPts.sx, dragPts.sy);
      await p.mouse.down();
      await p.mouse.move(dragPts.tx, dragPts.ty, { steps: 6 });
      const dragLock = await p.evaluate(() => ({
        r: UI.ghost?.r, c: UI.ghost?.c, valid: UI.ghost?.valid,
        locks: window.__lockStarts.filter(x => x.name === 'clearLock').length,
      }));
      await p.mouse.move(dragPts.sx, dragPts.sy, { steps: 3 });
      await p.mouse.up();
      t.equal(dragLock, { r: 4, c: 4, valid: true, locks: 1 }, 'drag entry onto clearing cell fires clearLock once');

      // 7. Movement (70ms) and per-source invalid (250ms) throttles remain exact.
      const throttleAudit = await p.evaluate(() => {
        window.__lockStarts = [];
        AU.lastStep = -Infinity;
        for (const k of Object.keys(lastInvalidBySrc)) delete lastInvalidBySrc[k];
        sfx('step'); sfx('step'); // second within 70ms throttled
        sfx('invalid', { src: 'kbd' }); sfx('invalid', { src: 'kbd' }); // same source within 250ms throttled
        sfx('invalid', { src: 'hint' }); // different source NOT blocked by kbd
        return {
          steps: window.__lockStarts.filter(x => x.name === 'step').length,
          invalids: window.__lockStarts.filter(x => x.name === 'invalid').map(x => x.src),
          gaps: [CLEAR_LOCK_GAP, STEP_GAP, INVALID_GAP],
        };
      });
      t.equal(throttleAudit, { steps: 1, invalids: ['kbd', 'hint'], gaps: [110, 70, 250] },
        '110ms clearLock, 70ms step, and 250ms per-source invalid throttles remain exact');

      // 8. Muted geometry agrees 1:1 with zero audible node starts!
      await t.game('act', 'setting', 'sound', false);
      await setupCenterClear();
      await p.keyboard.press('1');
      const muted = await p.evaluate(() => ({
        ghost: UI.ghost,
        groups: UI.ghost ? ghostClearGroups(S.tray[UI.ghost.slot].id, UI.ghost.r, UI.ghost.c).map(g => g.type + ':' + g.i) : [],
        starts: window.__lockStarts.length,
      }));
      t.equal([muted.ghost?.r, muted.ghost?.c, muted.ghost?.valid, muted.groups, muted.starts],
        [4, 4, true, ['row:4'], 0],
        'muted mode produces identical clearing forecast geometry with zero audible node starts');
    },
  },
];
