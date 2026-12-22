// WF-7 W2-B10 — W3-P-N03 (merged W4-S1-11):
// Keep active clear feedback attached to the basin across viewport rotation & resize:
// - Stable turn identifier & logical basin anchors (ac, ar) on popups, banners & directional ripples
// - Zero round-trip size/coordinate drift across 412x915 <-> 915x412, 320x568 <-> 568x320, 320x480+inset, 863x256+inset & desktop resize
// - Preserves elapsed age (including across Pause), score, heat, groups, tray, Undo, live speech & audio cues (0 replays)
// - Directional sweep follows the cleared row/column on the new basin; obsolete decorative particles settle cleanly on geometry change
// - Immediate next drag/aim over old banner position stays clear of gain card (both ghost & dragBody) and prior clear channels
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B10_SHOTS_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function row8DecisionState(extraCell = false) {
  const b = EMPTY();
  for (let c = 0; c < 8; c++) b[8 * 9 + c] = 1 + (c % 6);
  if (extraCell) b[0] = 2; // optional non-empty control where banner=false so drawGain anchors directly to f.y
  return {
    board: b,
    score: 480,
    era: 2,
    heat: 3,
    bestHeat: 3,
    groups: 12,
    placed: 40,
    clearRun: 0,
    undoLeft: 1,
    tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
  };
}

function crossingState() {
  const b = EMPTY();
  for (let i = 1; i < 9; i++) { b[i] = 1 + (i % 6); b[i * 9] = 1 + ((i + 2) % 6); }
  return {
    board: b,
    score: 480,
    era: 2,
    heat: 3,
    bestHeat: 3,
    groups: 12,
    placed: 40,
    clearRun: 0,
    undoLeft: 1,
    tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
  };
}

async function setSize(page, width, height, inset = '0') {
  await page.setViewportSize({ width, height });
  await page.evaluate(ins => {
    $('inset').style.padding = ins;
    resize(true);
  }, inset);
  await page.waitForFunction(([w, h]) => VW === w && VH === h, [width, height]);
}

// Inspect active FX metadata, rendered overlay bounds, pill collisions, target/drag clearance,
// ripple/beam channel geometry, viewport/tray/HUD containment, and text sizes at an exact event age.
async function inspectTurnFx(page, ageOffset = null) {
  return page.evaluate(ageOffset => {
    const b = LAY.board, cell = b.cell;
    const primary = FX.filter(f => f.type === 'flash' || f.type === 'beam' || f.type === 'ripple' || f.type === 'banner' || (f.type === 'popup' && f.gain));
    const baseT0 = primary.length ? primary.reduce((m, f) => Math.min(m, f.t0), Infinity) : performance.now();
    const prevFrozen = UI.fxFrozen;
    if (ageOffset != null) UI.fxFrozen = baseT0 + ageOffset;

    const overlayRects = [];
    const fillTextCalls = [];
    const rippleRects = [];
    const origFillText = ctx.fillText.bind(ctx);
    const origStrokeRect = ctx.strokeRect.bind(ctx);
    const origRR = rr;
    const origOverlay = drawOverlayFx;
    const origFx = drawFx;
    let inOverlay = false;
    let inFx = false;

    drawFx = now => {
      inFx = true;
      try { return origFx(now); } finally { inFx = false; }
    };
    drawOverlayFx = now => {
      inOverlay = true;
      try { return origOverlay(now); } finally { inOverlay = false; }
    };
    ctx.strokeRect = (x, y, w, h) => {
      if (inFx) {
        const m = ctx.getTransform();
        const sx = (m.a * x + m.c * y + m.e) / DPR;
        const sy = (m.b * x + m.d * y + m.f) / DPR;
        rippleRects.push({ x: +sx.toFixed(1), y: +sy.toFixed(1), w: +w.toFixed(1), h: +h.toFixed(1) });
      }
      return origStrokeRect(x, y, w, h);
    };
    ctx.fillText = (str, x, y, maxW) => {
      if (inOverlay) {
        const m = ctx.getTransform();
        const scaleX = Math.hypot(m.a, m.b) / DPR;
        const scaleY = Math.hypot(m.c, m.d) / DPR;
        const natW = ctx.measureText(str).width;
        const sizeMatch = /(\d+(?:\.\d+)?)px/.exec(ctx.font);
        const fontSize = sizeMatch ? parseFloat(sizeMatch[1]) : 0;
        const effSize = +(fontSize * Math.min(scaleX, scaleY)).toFixed(2);
        const sx = (m.a * x + m.c * y + m.e) / DPR;
        const sy = (m.b * x + m.d * y + m.f) / DPR;
        fillTextCalls.push({
          text: String(str),
          fontSize,
          effSize,
          natW: +natW.toFixed(1),
          maxW: maxW == null ? null : +maxW.toFixed(1),
          squished: maxW != null && natW > maxW + 1,
          x: +sx.toFixed(1),
          y: +sy.toFixed(1),
        });
      }
      return origFillText(str, x, y, maxW);
    };
    rr = (g, x, y, w, h, r) => {
      if (inOverlay && g === ctx) {
        overlayRects.push({ x: +x.toFixed(1), y: +y.toFixed(1), r: +(x + w).toFixed(1), b: +(y + h).toFixed(1), w: +w.toFixed(1), h: +h.toFixed(1) });
      }
      return origRR(g, x, y, w, h, r);
    };

    try {
      draw(performance.now());
    } finally {
      drawFx = origFx;
      drawOverlayFx = origOverlay;
      ctx.fillText = origFillText;
      ctx.strokeRect = origStrokeRect;
      rr = origRR;
      if (ageOffset != null) UI.fxFrozen = prevFrozen;
    }

    const overlaps = (a, c) => a.x < c.r - 0.5 && a.r > c.x + 0.5 && a.y < c.b - 0.5 && a.b > c.y + 0.5;
    const rectCollisions = [];
    for (let i = 0; i < overlayRects.length; i++) {
      for (let j = i + 1; j < overlayRects.length; j++) {
        if (overlaps(overlayRects[i], overlayRects[j])) rectCollisions.push([overlayRects[i], overlayRects[j]]);
      }
    }

    const outOfBoard = overlayRects.filter(rc => rc.x < b.x - 1 || rc.r > b.x + b.size + 1 || rc.y < b.y - 1 || rc.b > b.y + b.size + 1);
    const outOfViewport = overlayRects.filter(rc => rc.x < -0.5 || rc.r > VW + 0.5 || rc.y < -0.5 || rc.b > VH - INS.b + 0.5);
    const slotBoxes = LAY.slots.map(s => ({ x: s.x, y: s.y, r: s.x + s.w, b: s.y + s.h }));
    const trayCollisions = overlayRects.filter(rc => slotBoxes.some(sb => overlaps(rc, sb)));
    const hudBox = { x: 0, y: 0, r: VW, b: LAY.hud };
    const hudCollisions = overlayRects.filter(rc => overlaps(rc, hudBox));

    let targetBox = null;
    if (UI.ghost && S.tray[UI.ghost.slot]) {
      const p = PIECES[S.tray[UI.ghost.slot].id];
      targetBox = {
        x: +(b.gx + UI.ghost.c * cell).toFixed(1),
        y: +(b.gy + UI.ghost.r * cell).toFixed(1),
        r: +(b.gx + (UI.ghost.c + p.wd) * cell).toFixed(1),
        b: +(b.gy + (UI.ghost.r + p.h) * cell).toFixed(1),
      };
    }
    let dragBox = null;
    if (UI.drag && UI.drag.moved && S.tray[UI.drag.slot]) {
      const db = dragBody(UI.drag, performance.now());
      if (db) {
        const p = PIECES[db.id];
        const visLift = (!UI.drag.touch && !reducedMotion()) ? -0.12 * cell : 0;
        dragBox = {
          x: +db.x.toFixed(1),
          y: +(db.y + visLift).toFixed(1),
          r: +(db.x + p.wd * db.s).toFixed(1),
          b: +(db.y + visLift + p.h * db.s).toFixed(1),
        };
      }
    }
    const targetCollisions = targetBox ? overlayRects.filter(rc => overlaps(rc, targetBox)) : [];
    const dragCollisions = dragBox ? overlayRects.filter(rc => overlaps(rc, dragBox)) : [];

    const fxMeta = FX.map(f => ({
      type: f.type,
      turn: f.turn ?? null,
      text: f.text || '',
      gain: !!f.gain,
      gainCaption: !!f.gainCaption,
      x: Number.isFinite(f.x) ? +f.x.toFixed(2) : null,
      y: Number.isFinite(f.y) ? +f.y.toFixed(2) : null,
      ac: Number.isFinite(f.ac) ? +f.ac.toFixed(4) : null,
      ar: Number.isFinite(f.ar) ? +f.ar.toFixed(4) : null,
      size: f.size || 0,
      r: Number.isFinite(f.r) ? +f.r.toFixed(2) : null,
      t0: +f.t0.toFixed(2),
      dur: f.dur,
      staticOnly: !!f.staticOnly,
      g: f.g ? (f.g.type + f.g.i) : null,
    }));
    const decorativeCount = FX.filter(f => f.type === 'shard' || f.type === 'drop' || f.type === 'steam').length;

    return {
      vw: VW,
      vh: VH,
      land: !!LAY.land,
      board: { x: b.x, y: b.y, gx: b.gx, gy: b.gy, size: b.size, cell: +cell.toFixed(3) },
      fxMeta,
      decorativeCount,
      rippleRects,
      overlayRects,
      fillTextCalls,
      rectCollisions,
      outOfBoard,
      outOfViewport,
      trayCollisions,
      hudCollisions,
      targetBox,
      dragBox,
      targetCollisions,
      dragCollisions,
      score: S.score,
      heat: S.heat,
      groups: S.groups,
      placed: S.placed,
      tray: S.tray.map(x => (x ? x.id : null)),
      cues: CUE_LOG.slice(),
      pausedAt: UI.pausedAt,
      draws: PERF.draws,
      waterDraws: PERF.waterDraws,
    };
  }, ageOffset);
}

// Perform a real pointer or touch drag from slot k to board cell (r, c)
async function realDragPlace(t, slot, r, c) {
  const p = t.page;
  const geom = await p.evaluate(({ slot, r, c }) => {
    const s = LAY.slots[slot], b = LAY.board, id = S.tray[slot].id, pc = PIECES[id];
    const from = [s.x + s.w / 2, s.y + s.h / 2];
    const isTouch = !!(window.matchMedia && matchMedia('(pointer: coarse)').matches) || ('ontouchstart' in window && VW <= 920);
    // Compute destination pointer coordinate so dragTopLeft centers piece at (r, c)
    const tx = b.gx + (c + pc.wd / 2) * b.cell;
    let ty = b.gy + (r + pc.h / 2) * b.cell;
    if (isTouch) {
      // Solve d.y - pc.h*cell/2 - dragLift({touch:true, y:d.y}, pc, cell) = b.gy + r*cell
      let lo = b.gy, hi = VH - 2;
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2;
        const [, topY] = dragTopLeft({ x: tx, y: mid, touch: true }, pc);
        if (topY < b.gy + r * b.cell) lo = mid;
        else hi = mid;
      }
      ty = (lo + hi) / 2;
    }
    return { from, to: [tx, ty], isTouch };
  }, { slot, r, c });

  if (t.viewport === 'mobile') {
    await t.touchDrag(geom.from, geom.to, { steps: 10 });
  } else {
    await p.mouse.move(geom.from[0], geom.from[1]);
    await p.mouse.down();
    await p.mouse.move(geom.to[0], geom.to[1], { steps: 10 });
    await p.mouse.up();
  }
}

export const tests = [
  {
    name: 'W3-P-N03 (thermal_turn_gain_after_rotation): mirrored row-8 clear reprojects across 412x915 <-> 915x412, Pause, inset phone & desktop resize with exact turn/anchor/age & zero cue replay',
    async run(t) {
      const p = t.page, mobile = t.viewport === 'mobile';
      await p.clock.install({ time: new Date('2026-12-19T12:00:00Z') });
      await p.clock.pauseAt(new Date('2026-12-19T12:00:01Z'));

      await p.evaluate(() => {
        setSetting('tipsSeen', true);
        setSetting('effects', 'full');
        window.__liveLog = [];
        window.__liveObs?.disconnect();
        window.__liveObs = new MutationObserver(rs => {
          for (const r of rs) {
            const txt = r.target.textContent.trim();
            if (txt) window.__liveLog.push([performance.now(), txt]);
          }
        });
        window.__liveObs.observe($('live'), { childList: true });
      });

      const modes = mobile
        ? [['full', true], ['full', false], ['reduced', false]]
        : [['full', false], ['reduced', false]];

      for (const [motion, soundOn] of modes) {
        const tag = `${t.viewport}/${motion}/sound=${soundOn}`;
        const startSize = mobile ? [412, 915] : [1280, 800];
        const rotSize = mobile ? [915, 412] : [920, 680];

        // 1. No-rotation control at 412x915 (or 1280x800) to verify round-trip fidelity
        await setSize(p, startSize[0], startSize[1]);
        await p.evaluate(({ motion, soundOn }) => {
          setSetting('bigText', false);
          setSetting('motion', motion);
          setSetting('sound', soundOn);
          if (soundOn) audioInit();
          newGame({ mode: 'classic', seed: 321 });
        }, { motion, soundOn });
        await t.game('setState', row8DecisionState(false));
        await p.evaluate(() => { CUE_LOG.length = 0; window.__liveLog = []; });
        await realDragPlace(t, 0, 8, 8);
        const ctrl400 = await inspectTurnFx(p, 400);
        const ctrlGain = ctrl400.fxMeta.find(f => f.type === 'popup' && f.gain);
        t.expect(!!ctrlGain, `${tag} control has gain popup`);
        t.equal([ctrl400.score, ctrl400.heat, ctrl400.groups, ctrl400.placed], [1117, 4, 13, 41], `${tag} control rule state 1,117 / heat 4 / 13 groups`);

        // 2. Live rotation pass: startSize -> rotSize at +40 ms -> inspect at +400 ms -> rotate BACK to startSize
        await setSize(p, startSize[0], startSize[1]);
        await t.game('setState', row8DecisionState(false));
        await p.evaluate(() => { CUE_LOG.length = 0; window.__liveLog = []; });
        await realDragPlace(t, 0, 8, 8);

        const before = await inspectTurnFx(p, 40);
        if (mobile && motion === 'full' && !soundOn) {
          await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = (fl ? fl.t0 : performance.now()) + 260; dirty = true; draw(performance.now()); });
          await saveShot(t, 'b10-row8-412x915-before');
          await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
        }

        const beforeGain = before.fxMeta.find(f => f.type === 'popup' && f.gain);
        const beforeBan = before.fxMeta.find(f => f.type === 'banner');
        const beforeFlash = before.fxMeta.find(f => f.type === 'flash');
        const beforeRip = before.fxMeta.find(f => f.type === 'ripple');
        t.expect(beforeGain && Number.isInteger(beforeGain.turn) && beforeGain.turn > 0, `${tag} gain popup carries positive turn ID (got ${JSON.stringify(beforeGain)})`);
        t.equal(beforeGain.turn, beforeFlash.turn, `${tag} gain popup shares flash turn ID`);
        t.equal(beforeBan.turn, beforeFlash.turn, `${tag} banner shares flash turn ID`);
        t.equal([beforeGain.ac, beforeGain.ar], [4.5, 8.5], `${tag} gain popup stores exact logical row-8 basin anchor (4.5, 8.5)`);
        if (motion === 'full') {
          t.expect(beforeRip && beforeRip.ac === 4.5 && beforeRip.ar === 8.5, `${tag} directional ripple stores logical anchor (4.5, 8.5) (got ${JSON.stringify(beforeRip)})`);
        }

        const cuesBeforeRot = before.cues.slice();
        await p.clock.runFor(40);
        await setSize(p, rotSize[0], rotSize[1]);

        // Inspect at exact +400 ms event age (the exact W3-P-N03 prosecutor timestamp!)
        const rotated = await inspectTurnFx(p, 400);
        if (mobile && motion === 'full' && !soundOn) {
          await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = (fl ? fl.t0 : performance.now()) + 260; dirty = true; draw(performance.now()); });
          await saveShot(t, 'b10-row8-915x412-rotated');
          await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
        } else if (!mobile && motion === 'full' && !soundOn) {
          await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = (fl ? fl.t0 : performance.now()) + 260; dirty = true; draw(performance.now()); });
          await saveShot(t, 'b10-row8-desktop-resized');
          await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
        }

        const rotGain = rotated.fxMeta.find(f => f.type === 'popup' && f.gain);
        const rotBan = rotated.fxMeta.find(f => f.type === 'banner');
        const rotFlash = rotated.fxMeta.find(f => f.type === 'flash');
        const rotRip = rotated.fxMeta.find(f => f.type === 'ripple');

        t.expect(!!rotGain && !!rotBan, `${tag} rotated keeps gain popup and banner alive at +400 ms`);
        t.equal([rotGain.turn, rotBan.turn, rotFlash.turn], [beforeFlash.turn, beforeFlash.turn, beforeFlash.turn], `${tag} turn ID preserved across rotation`);
        t.equal([rotGain.t0, rotGain.dur, rotBan.t0, rotBan.dur], [beforeGain.t0, beforeGain.dur, beforeBan.t0, beforeBan.dur], `${tag} release t0 & dur preserved without replay`);
        t.equal([rotGain.ac, rotGain.ar], [4.5, 8.5], `${tag} logical anchor (4.5, 8.5) invariant across rotation`);
        t.equal(rotated.decorativeCount, 0, `${tag} obsolete decorative particles (shard/drop/steam) settled on geometry change (got ${rotated.decorativeCount})`);
        t.equal(rotated.cues, cuesBeforeRot, `${tag} rotation replays zero audio cues`);
        t.equal([rotated.score, rotated.heat, rotated.groups, rotated.placed, rotated.tray], [1117, 4, 13, 41, [null, 'o4', 'i2h']], `${tag} state & remaining pieces intact after rotation`);

        const rotText = rotated.fillTextCalls.map(c => c.text).join(' ');
        t.expect(rotText.includes('+637') && /\b1\b.*tile/.test(rotText) && /\b36\b/.test(rotText) && /\b600\b/.test(rotText) && /bonus/i.test(rotText),
          `${tag} rotated visual explanation shows 1 + 36 + 600 = +637: "${rotText}"`);
        t.equal(rotated.outOfBoard.length, 0, `${tag} rotated overlays inside board: ${JSON.stringify(rotated.outOfBoard)}`);
        t.equal(rotated.outOfViewport.length, 0, `${tag} rotated overlays inside viewport: ${JSON.stringify(rotated.outOfViewport)}`);
        t.equal(rotated.trayCollisions.length, 0, `${tag} rotated overlays clear of tray`);
        t.equal(rotated.hudCollisions.length, 0, `${tag} rotated overlays clear of HUD`);
        t.equal(rotated.rectCollisions.length, 0, `${tag} rotated overlays have 0 self-collisions`);

        if (motion === 'full') {
          const expY = +(rotated.board.gy + 8.5 * rotated.board.cell).toFixed(2);
          t.expect(rotRip && Math.abs(rotRip.y - expY) < 0.5, `${tag} rotated ripple follows row 8 (y=${rotRip?.y}, want ${expY})`);
          const row8Rect = rotated.rippleRects.find(rc => Math.abs(rc.y - (rotated.board.gy + 8 * rotated.board.cell + 1)) < 1.5);
          t.expect(!!row8Rect, `${tag} rotated directional sweep stroke drawn on row 8 (${JSON.stringify(rotated.rippleRects)})`);
        }

        // Rotate BACK to startSize and verify exact round-trip parity with no-rotation control
        await setSize(p, startSize[0], startSize[1]);
        const back = await inspectTurnFx(p, 400);
        const backGain = back.fxMeta.find(f => f.type === 'popup' && f.gain);
        t.equal([backGain.turn, backGain.ac, backGain.ar, backGain.size], [beforeFlash.turn, 4.5, 8.5, ctrlGain.size],
          `${tag} round-trip back to ${startSize.join('x')} restores exact size & anchor without drift`);
        t.expect(Math.abs(backGain.x - ctrlGain.x) < 0.5 && Math.abs(backGain.y - ctrlGain.y) < 0.5,
          `${tag} round-trip back matches no-rotation control (${backGain.x},${backGain.y}) vs (${ctrlGain.x},${ctrlGain.y})`);
        t.equal(back.cues, cuesBeforeRot, `${tag} rotating back replays zero audio cues`);
        if (mobile && motion === 'full' && !soundOn) {
          await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = (fl ? fl.t0 : performance.now()) + 260; dirty = true; draw(performance.now()); });
          await saveShot(t, 'b10-row8-412x915-back');
          await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
        }

        // Aim and cancel next piece (i2h at (4,4)) after round-trip rotation
        await p.evaluate(() => {
          UI.kbd = true;
          UI.cur = { r: 4, c: 4 };
          selectSlot(2, true);
        });
        const aimed = await inspectTurnFx(p, 420);
        t.equal(aimed.targetCollisions.length, 0, `${tag} aimed i2h clear of gain overlay`);
        t.equal(aimed.outOfBoard.length, 0, `${tag} docked gain overlay stays inside board`);
        await p.keyboard.press('Escape');
        const afterCancel = await t.state();
        t.equal([afterCancel.score, afterCancel.placed, afterCancel.tray.map(x => (x ? x.id : null))], [1117, 41, [null, 'o4', 'i2h']],
          `${tag} canceling next piece keeps 1,117 & both remaining pieces`);

        // 3. Repeat while PAUSED during release (412x915 -> pause at +40ms -> rotate to 915x412 while paused -> hold 500ms -> resume)
        await setSize(p, startSize[0], startSize[1]);
        await t.game('setState', row8DecisionState(false));
        await p.evaluate(() => { CUE_LOG.length = 0; window.__liveLog = []; });
        await realDragPlace(t, 0, 8, 8);
        await p.clock.runFor(40);
        await p.evaluate(() => pauseGame());
        const pausedBefore = await inspectTurnFx(p);
        const pauseGainBefore = pausedBefore.fxMeta.find(f => f.type === 'popup' && f.gain);
        const ageAtPause = +(pausedBefore.pausedAt - pauseGainBefore.t0).toFixed(2);
        const cuesAtPause = pausedBefore.cues.slice();
        await p.clock.runFor(250);
        await setSize(p, rotSize[0], rotSize[1]);
        await p.clock.runFor(250);
        const pausedAfterRot = await inspectTurnFx(p);
        const pauseGainAfter = pausedAfterRot.fxMeta.find(f => f.type === 'popup' && f.gain);
        t.equal(pausedAfterRot.cues, cuesAtPause, `${tag} pause+rotate replays 0 cues`);
        t.equal(+(pausedAfterRot.pausedAt - pauseGainAfter.t0).toFixed(2), ageAtPause, `${tag} elapsed age stays frozen while paused across rotation`);
        t.equal(pausedAfterRot.decorativeCount, 0, `${tag} pause+rotate settles decorative particles`);
        await p.evaluate(() => resumeGame());
        const resumed = await inspectTurnFx(p);
        const resGain = resumed.fxMeta.find(f => f.type === 'popup' && f.gain);
        const ageAfterResume = await p.evaluate(t0 => +(performance.now() - t0).toFixed(2), resGain.t0);
        t.expect(Math.abs(ageAfterResume - ageAtPause) <= 2, `${tag} resume preserves exact elapsed age (${ageAfterResume} vs ${ageAtPause})`);
        t.equal(resumed.outOfBoard.length, 0, `${tag} resumed rotated gain stays in bounds`);
        t.equal(resumed.outOfViewport.length, 0, `${tag} resumed rotated gain stays in viewport`);
        t.equal(resumed.cues.slice(cuesAtPause.length), ['resume'], `${tag} resume fires only resume cue (no clear/turn replay)`);
      }

      // 4. Short inset phone (320x480 + 20px bottom inset -> 863x256 + 21px bottom inset -> 412x915 round-trip) with bigText: true
      if (mobile) {
        await setSize(p, 412, 915, '0');
        await p.evaluate(() => {
          setSetting('bigText', true);
          setSetting('motion', 'full');
          setSetting('sound', false);
          newGame({ mode: 'classic', seed: 321 });
        });
        await t.game('setState', row8DecisionState(true)); // non-empty row-8 (banner=false, caption popup + gain popup)
        await t.game('act', 'place', 0, 8, 8);
        const neCtrl = await inspectTurnFx(p, 260);
        const neCtrlGain = neCtrl.fxMeta.find(f => f.type === 'popup' && f.gain);
        const neCtrlCap = neCtrl.fxMeta.find(f => f.type === 'popup' && f.gainCaption);
        await p.clock.runFor(40);
        await setSize(p, 863, 256, '0 0 21px 0');
        const neTiny = await inspectTurnFx(p, 260);
        t.equal(neTiny.outOfBoard.length, 0, `863x256 non-empty row-8 inside board: ${JSON.stringify(neTiny.outOfBoard)}`);
        t.equal(neTiny.outOfViewport.length, 0, `863x256 non-empty row-8 inside safe viewport: ${JSON.stringify(neTiny.outOfViewport)}`);
        await setSize(p, 412, 915, '0');
        const neBack = await inspectTurnFx(p, 260);
        const neBackGain = neBack.fxMeta.find(f => f.type === 'popup' && f.gain);
        const neBackCap = neBack.fxMeta.find(f => f.type === 'popup' && f.gainCaption);
        t.equal([neBackGain.size, neBackCap.size], [neCtrlGain.size, neCtrlCap.size],
          `412x915 -> 863x256 -> 412x915 round-trip preserves exact popup & caption sizes (no 12px clamp inflation!)`);
        t.expect(Math.abs(neBackGain.y - neCtrlGain.y) < 0.5 && Math.abs(neBackCap.y - neCtrlCap.y) < 0.5,
          `412x915 -> 863x256 -> 412x915 round-trip preserves exact popup y (${neBackGain.y} vs ${neCtrlGain.y})`);

        await setSize(p, 320, 480, '0 0 20px 0');
        await t.game('setState', row8DecisionState(false));
        await t.game('act', 'place', 0, 8, 8);
        await p.clock.runFor(40);
        await setSize(p, 863, 256, '0 0 21px 0');
        const insetRot = await inspectTurnFx(p, 260);
        await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = (fl ? fl.t0 : performance.now()) + 260; dirty = true; draw(performance.now()); });
        await saveShot(t, 'b10-row8-863x256-bigtext');
        await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
        const insText = insetRot.fillTextCalls.map(c => c.text).join(' ');
        t.expect(insText.includes('+637') && /\b1\b.*tile/.test(insText) && /\b36\b/.test(insText) && /\b600\b/.test(insText),
          `863x256 inset bigText retains complete +637 breakdown: "${insText}"`);
        t.equal(insetRot.outOfBoard.length, 0, `863x256 inset bigText overlays inside board: ${JSON.stringify(insetRot.outOfBoard)}`);
        t.equal(insetRot.outOfViewport.length, 0, `863x256 inset bigText overlays inside safe viewport: ${JSON.stringify(insetRot.outOfViewport)}`);
        t.equal(insetRot.rectCollisions.length, 0, `863x256 inset bigText 0 collisions`);
        for (const fc of insetRot.fillTextCalls.filter(c => c.text !== 'Clear Spring!' && c.text !== '+637')) {
          t.expect(fc.effSize >= 14, `863x256 inset bigText detail "${fc.text}" effSize ${fc.effSize} >= 14`);
        }
      }

      // Restore default viewport & settings
      await setSize(p, mobile ? 390 : 1280, mobile ? 844 : 800, '0');
      await p.evaluate(() => { setSetting('bigText', false); setSetting('motion', 'system'); });
      await p.clock.resume();
    },
  },
  {
    name: 'W3-P-N03 (vfx-reproject-gain, ceramic-turning-gain): both landscape tray hands + compact 320x568 crossing & non-empty row-8 rotate into immediate drag over old banner with matched speech & reduced parity',
    async run(t) {
      const p = t.page, mobile = t.viewport === 'mobile';
      await p.clock.install({ time: new Date('2026-12-19T12:00:00Z') });
      await p.clock.pauseAt(new Date('2026-12-19T12:00:01Z'));

      await p.evaluate(() => {
        setSetting('tipsSeen', true);
        setSetting('effects', 'full');
        setSetting('sound', false);
        window.__liveLog = [];
        window.__liveObs?.disconnect();
        window.__liveObs = new MutationObserver(rs => {
          for (const r of rs) {
            const txt = r.target.textContent.trim();
            if (txt) window.__liveLog.push([performance.now(), txt]);
          }
        });
        window.__liveObs.observe($('live'), { childList: true });
      });

      // 1. vfx-reproject-gain: mirror decision onto row 8, test BOTH traySide 'right' and 'left', rotate during release,
      //    then immediately drag o4 directly over the old banner position (center of board) and verify target & dragBody clearance!
      for (const side of ['right', 'left']) {
        const tag = `${t.viewport}/tray-${side}`;
        const startSize = mobile ? [412, 915] : [1280, 800];
        const rotSize = mobile ? [915, 412] : [960, 600];
        await setSize(p, startSize[0], startSize[1]);
        await p.evaluate(side => {
          setSetting('traySide', side);
          setSetting('motion', 'full');
          setSetting('bigText', false);
          newGame({ mode: 'classic', seed: 321 });
        }, side);
        await t.game('setState', row8DecisionState(false));
        await p.evaluate(() => { CUE_LOG.length = 0; window.__liveLog = []; });
        await t.game('act', 'place', 0, 8, 8);

        const pre = await inspectTurnFx(p, 40);
        const preGain = pre.fxMeta.find(f => f.type === 'popup' && f.gain);
        await p.clock.runFor(45);
        await setSize(p, rotSize[0], rotSize[1]);

        // Start an active pointer drag of slot 1 (o4) directly over the board center (old banner position, row 4, col 4)!
        const dragStart = await p.evaluate(isMobile => {
          const b = LAY.board, s = LAY.slots[1];
          const cx = b.gx + 4.5 * b.cell, cy = b.gy + 4.5 * b.cell;
          UI.drag = { slot: 1, x: cx, y: cy, sx: s.x + s.w / 2, sy: s.y + s.h / 2, moved: true, touch: isMobile, id: 1, t0: performance.now() - 200, t1: performance.now() - 200 };
          UI.ghost = dragGhost(UI.drag);
          dirty = true;
          return { ghost: UI.ghost, drag: { slot: UI.drag.slot, x: UI.drag.x, y: UI.drag.y } };
        }, mobile);
        t.expect(dragStart.ghost && dragStart.ghost.valid, `${tag} immediate drag over center resolves valid ghost`);

        const duringDrag = await inspectTurnFx(p, 260);
        if (mobile && side === 'right') {
          await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = (fl ? fl.t0 : performance.now()) + 260; dirty = true; draw(performance.now()); });
          await saveShot(t, 'b10-row8-915x412-aim-over-banner');
          await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
        }
        const dragGain = duringDrag.fxMeta.find(f => f.type === 'popup' && f.gain);
        const dragRip = duringDrag.fxMeta.find(f => f.type === 'ripple');
        t.equal([dragGain.turn, dragGain.ac, dragGain.ar, dragGain.t0], [preGain.turn, 4.5, 8.5, preGain.t0],
          `${tag} same turn, logical anchor & t0 survive rotation + immediate drag`);
        t.equal(duringDrag.fillTextCalls.filter(c => c.text === '+637').length, 1, `${tag} +637 drawn exactly once`);
        t.equal(duringDrag.targetCollisions.length, 0, `${tag} gain card does NOT mask active ghost target`);
        t.equal(duringDrag.dragCollisions.length, 0, `${tag} gain card does NOT mask active dragged piece body`);
        t.equal(duringDrag.outOfBoard.length, 0, `${tag} docked gain card stays inside board`);
        t.equal(duringDrag.outOfViewport.length, 0, `${tag} docked gain card stays inside viewport`);
        t.equal(duringDrag.decorativeCount, 0, `${tag} zero obsolete particles drift over controls`);
        t.expect(dragRip && Math.abs(dragRip.y - (duringDrag.board.gy + 8.5 * duringDrag.board.cell)) < 0.5,
          `${tag} directional sweep remains in cleared row-8 channel`);
        await p.evaluate(() => cancelDrag({ animate: false }));
      }

      // 2. ceramic-turning-gain: crossing (+838) AND mirrored row-8 (both Clear Spring +637 and non-empty banner=false +37)
      //    at 320x568 -> 568x320 (mobile) / 1280x800 -> 800x600 (desktop) with bigText: true, sound off, full & reduced!
      const cases = [
        { name: 'crossing', state: crossingState(), move: [0, 0, 0], total: '+838', score: 1318, ac: 44.5 / 17, ar: 44.5 / 17, partsRe: /1.*tile.*162.*675/, liveRe: /\+838.*1 placement.*162 groups.*675 empty board bonus.*1318/ },
        { name: 'row8-empty', state: row8DecisionState(false), move: [0, 8, 8], total: '+637', score: 1117, ac: 4.5, ar: 8.5, partsRe: /1.*tile.*36.*600/, liveRe: /\+637.*1 placement.*36 groups.*600 empty board bonus.*1117/ },
        { name: 'row8-nonempty', state: row8DecisionState(true), move: [0, 8, 8], total: '+37', score: 517, ac: 4.5, ar: 8.5, partsRe: /1.*tile.*36/, liveRe: /\+37.*1 placement.*36 groups.*517/ },
      ];
      for (const motion of ['full', 'reduced']) {
        for (const tc of cases) {
          const tag = `${t.viewport}/${motion}/${tc.name}`;
          const s0 = mobile ? [320, 568] : [1280, 800];
          const s1 = mobile ? [568, 320] : [800, 600];
          await setSize(p, s0[0], s0[1]);
          await p.evaluate(motion => {
            setSetting('traySide', 'right');
            setSetting('bigText', true);
            setSetting('motion', motion);
            setSetting('sound', false);
            newGame({ mode: 'classic', seed: 321 });
          }, motion);
          await t.game('setState', tc.state);
          await p.evaluate(() => { CUE_LOG.length = 0; window.__liveLog = []; });
          await t.game('act', 'place', ...tc.move);

          const atRest = await inspectTurnFx(p, 120);
          if (mobile && motion === 'full' && tc.name === 'crossing') {
            await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = (fl ? fl.t0 : performance.now()) + 200; dirty = true; draw(performance.now()); });
            await saveShot(t, 'b10-crossing-320x568-bigtext');
            await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
          }
          const restGain = atRest.fxMeta.find(f => f.type === 'popup' && f.gain);
          const cuesBefore = atRest.cues.slice();
          t.expect(restGain && Math.abs(restGain.ac - tc.ac) < 0.01 && Math.abs(restGain.ar - tc.ar) < 0.01,
            `${tag} rest anchor matches (${tc.ac},${tc.ar}) (got ${restGain?.ac},${restGain?.ar})`);

          await p.clock.runFor(60);
          await setSize(p, s1[0], s1[1]);
          const afterRot = await inspectTurnFx(p, 260);
          if (mobile && motion === 'full' && tc.name === 'crossing') {
            await p.evaluate(() => { const fl = FX.find(f => f.type === 'flash'); UI.fxFrozen = (fl ? fl.t0 : performance.now()) + 200; dirty = true; draw(performance.now()); });
            await saveShot(t, 'b10-crossing-568x320-rotated-bigtext');
            await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
          }
          const rotGain = afterRot.fxMeta.find(f => f.type === 'popup' && f.gain);
          t.equal([rotGain.turn, rotGain.t0, rotGain.dur], [restGain.turn, restGain.t0, restGain.dur], `${tag} same award tracked across rotation`);
          t.equal(afterRot.score, tc.score, `${tag} score preserved across rotation`);
          t.equal(afterRot.cues, cuesBefore, `${tag} rotation replays zero cues`);
          t.equal(afterRot.outOfBoard.length, 0, `${tag} rotated bigText overlays inside board: ${JSON.stringify(afterRot.outOfBoard)}`);
          t.equal(afterRot.outOfViewport.length, 0, `${tag} rotated bigText overlays inside viewport: ${JSON.stringify(afterRot.outOfViewport)}`);
          t.equal(afterRot.rectCollisions.length, 0, `${tag} rotated bigText 0 collisions`);
          const rotJoined = afterRot.fillTextCalls.map(c => c.text).join(' ');
          t.expect(afterRot.fillTextCalls.filter(c => c.text === tc.total).length === 1 && tc.partsRe.test(rotJoined),
            `${tag} rotated bigText shows exact breakdown once: "${rotJoined}"`);
          for (const fc of afterRot.fillTextCalls.filter(c => c.text !== 'Clear Spring!' && c.text !== 'Soak!' && c.text !== tc.total)) {
            t.expect(fc.effSize >= 14, `${tag} bigText detail "${fc.text}" size ${fc.effSize} >= 14`);
            t.expect(!fc.squished, `${tag} bigText detail "${fc.text}" un-squished`);
          }

          // Point/aim directly through the cleared area after rotation (e.g. (0,1) for crossing or (8,4) for row 8)
          const aimPos = tc.name === 'crossing' ? [0, 1] : [8, 4];
          const aimSlot = tc.name === 'crossing' ? 1 : 2;
          await p.evaluate(({ slot, r, c }) => {
            UI.kbd = true;
            UI.cur = { r, c };
            selectSlot(slot, true);
          }, { slot: aimSlot, r: aimPos[0], c: aimPos[1] });
          const afterAim = await inspectTurnFx(p, 280);
          t.equal(afterAim.targetCollisions.length, 0, `${tag} aiming through cleared cells stays clear of gain card`);
          t.equal(afterAim.decorativeCount, 0, `${tag} no obsolete particles cover next aim`);
          await p.evaluate(() => { UI.sel = -1; UI.ghost = null; UI.cur = null; dirty = true; });

          // Let live speech commit and confirm exact once-only delivery matching the visual gain
          await p.clock.runFor(800);
          const liveTexts = await p.evaluate(() => window.__liveLog.map(x => x[1]));
          const matching = liveTexts.filter(s => s.includes(tc.total));
          t.equal(matching.length, 1, `${tag} spoken turn delivered exactly once across rotation (got ${matching.length}: ${JSON.stringify(liveTexts)})`);
          t.expect(tc.liveRe.test(matching[0]), `${tag} spoken text matches visual breakdown: "${matching[0]}"`);
        }
      }

      // Restore default viewport & settings
      await setSize(p, mobile ? 390 : 1280, mobile ? 844 : 800, '0');
      await p.evaluate(() => { setSetting('traySide', 'right'); setSetting('bigText', false); setSetting('motion', 'system'); });
      await p.clock.resume();
    },
  },
];
