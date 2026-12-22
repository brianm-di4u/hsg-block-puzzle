// WF-7 W2-B08 — W2-S5-10 (merged W2-S1-04, W4-S3-04, W4-S2-11, W4-S5-14, W5-S3-15, W5-S1-17, W5-S2-12, W5-S4-04, W6-S5-04, W6-S1-13, W6-S3-21, W6-S4-09, W6-S2-17):
// Crossing & clear turn gain accounting at short phone scale (320x568 / 320x480+inset) through desktop:
// - Reconciled total (+838 = 1 + 162 + 675; +637 = 1 + 36 + 600; Daily sweep; Springs vents; dry single = no clear bonus; Trail = scoreless)
// - Independent >= 12 CSS px rest detail (strictly larger in bigText), >= 4.5:1 contrast, un-squished wrapped banner subtitle,
//   zero overlap across banner, gain card, and material callouts (8-Tufa Cleared! +150, N spring(s) opened)
// - Survives rapid next-aim (+25/+45/+65 ms) off target, cancel/commit/Undo, viewport rotation, mid-flight reduced motion, and fallback rendering
// - Ordered once-only committed live speech across R board reads, rapid previews, two fast turns, and selective Undo withdrawal
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B08_SHOTS_DIR || '';

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function crossing480() {
  const b = EMPTY();
  for (let i = 1; i < 9; i++) { b[i] = 1; b[i * 9] = 1; }
  return { board: b, score: 480, era: 2, heat: 3, groups: 12, placed: 40, undoLeft: 1, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }] };
}

function row480(row = 0) {
  const b = EMPTY();
  for (let c = 0; c < 8; c++) b[row * 9 + c] = 1;
  return { board: b, score: 480, era: 2, heat: 3, groups: 12, placed: 40, undoLeft: 1, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }] };
}

function dailySweepBoard(multi = false) {
  const b = EMPTY();
  for (let c = 1; c < 9; c++) b[c] = 1;
  b[4] = 7; // last remaining tufa stone on the board
  if (multi) {
    for (let r = 1; r < 9; r++) b[r * 9] = 2; // makes a 2-arm crossing + Clear Spring + 8-Tufa sweep all at once!
  } else {
    b[80] = 2; // stray tile so single-group sweep without Clear Spring
  }
  return b;
}

function rowPoolVentBoard() {
  const b = EMPTY();
  for (let c = 0; c < 9; c++) b[9 + c] = 1;
  for (let r = 0; r < 3; r++) for (let c = 3; c < 6; c++) b[r * 9 + c] = 1;
  b[9 + 4] = 0;
  b[9 + 5] = 8;
  b[80] = 2; // non-empty so vents + 2 groups without empty bonus
  return b;
}

// Inspect active canvas overlay text items, exact bounding boxes, natural unwrapped widths,
// banner/gain/material overlap, ghost target overlap, and pixel contrast.
async function inspectOverlay(page, fxTimeOffset = null) {
  return page.evaluate(fxTimeOffset => {
    const b = LAY.board;
    if (fxTimeOffset != null) {
      const ovFx = FX.filter(f => f.type === 'banner' || f.type === 'popup');
      const base = ovFx.length ? ovFx.reduce((m, f) => Math.min(m, f.t0), Infinity) : FX.reduce((m, f) => Math.max(m, f.t0), 0);
      UI.fxFrozen = base + fxTimeOffset;
    }
    const overlayRects = [];
    const fillTextCalls = [];
    const origFillText = ctx.fillText.bind(ctx);
    const origRR = rr;
    let inOverlay = false;
    const origOverlay = drawOverlayFx;

    drawOverlayFx = now => {
      inOverlay = true;
      try { return origOverlay(now); } finally { inOverlay = false; }
    };
    ctx.fillText = (str, x, y, maxW) => {
      if (inOverlay) {
        const m = ctx.getTransform();
        const scaleX = Math.hypot(m.a, m.b) / DPR;
        const scaleY = Math.hypot(m.c, m.d) / DPR;
        const rot = Math.atan2(m.b, m.a);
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
          rot: +rot.toFixed(3),
          x: +sx.toFixed(1),
          y: +sy.toFixed(1),
          fillStyle: String(ctx.fillStyle),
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

    let texts = [];
    try {
      TEXT_LOG = [];
      draw(performance.now());
      texts = TEXT_LOG.slice();
    } finally {
      TEXT_LOG = null;
      drawOverlayFx = origOverlay;
      ctx.fillText = origFillText;
      rr = origRR;
      if (fxTimeOffset != null) UI.fxFrozen = null;
    }

    const overlaps = (a, c) => a.x < c.r - 0.5 && a.r > c.x + 0.5 && a.y < c.b - 0.5 && a.b > c.y + 0.5;
    const rectCollisions = [];
    for (let i = 0; i < overlayRects.length; i++) {
      for (let j = i + 1; j < overlayRects.length; j++) {
        if (overlaps(overlayRects[i], overlayRects[j])) rectCollisions.push([overlayRects[i], overlayRects[j]]);
      }
    }

    let ghostBox = null;
    if (UI.ghost && S.tray[UI.ghost.slot]) {
      const p = PIECES[S.tray[UI.ghost.slot].id];
      ghostBox = {
        x: +(b.gx + UI.ghost.c * b.cell).toFixed(1),
        y: +(b.gy + UI.ghost.r * b.cell).toFixed(1),
        r: +(b.gx + (UI.ghost.c + p.wd) * b.cell).toFixed(1),
        b: +(b.gy + (UI.ghost.r + p.h) * b.cell).toFixed(1),
      };
    }
    const ghostCollisions = ghostBox ? overlayRects.filter(rc => overlaps(rc, ghostBox)) : [];
    const outOfBoard = overlayRects.filter(rc => rc.x < b.x - 1 || rc.r > b.x + b.size + 1 || rc.y < b.y - 1 || rc.b > b.y + b.size + 1);

    const relLum = ([r, g, b0]) => {
      const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b0);
    };
    const parseHex = h => /^#[0-9a-f]{6}$/i.test(h) ? [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16)) : null;
    const pillBg = [8, 24, 28];
    const minContrast = fillTextCalls.reduce((mn, c) => {
      const rgb = parseHex(c.fillStyle);
      if (!rgb) return mn;
      const l1 = relLum(rgb), l2 = relLum(pillBg);
      const cr = (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      return Math.min(mn, cr);
    }, 21);

    const fxSummary = FX.filter(f => f.type === 'popup' || f.type === 'banner').map(f => ({
      type: f.type, text: f.text, sub: f.sub || '', gain: !!f.gain, material: !!f.material, staticOnly: !!f.staticOnly,
    }));

    return {
      board: { x: b.x, y: b.y, size: b.size, cell: +b.cell.toFixed(2) },
      texts,
      fillTextCalls,
      overlayRects,
      rectCollisions,
      ghostBox,
      ghostCollisions,
      outOfBoard,
      minContrast: +minContrast.toFixed(2),
      fxSummary,
      score: S.score,
      dispScore: UI.dispScore,
      hudScore: $('h-score').textContent,
      heat: S.heat,
      temp: tempF(S.heat),
      groups: S.groups,
      placed: S.placed,
    };
  }, fxTimeOffset);
}

export const tests = [
  {
    name: 'W2-S5-10 (sight_cross_receipt, tb_w2_turn_component_read, clear_subtitle_at_scale, tb-w6s2-17-sum): crossing, single-row, Daily sweep, Springs vent, dry & Trail breakdowns at rest without squishing or overlap',
    async run(t) {
      const p = t.page, mobile = t.viewport === 'mobile';
      const sizes = mobile ? [[320, 568, '0'], [320, 480, '0 0 20px 0'], [430, 932, '0']] : [[1280, 800, '0']];

      for (const [w, h, inset] of sizes) {
        await p.setViewportSize({ width: w, height: h });
        await p.waitForFunction(([vw, vh]) => VW === vw && VH === vh, [w, h]);
        for (const big of [false, true]) {
          for (const red of [false, true]) {
            const tag = `${w}x${h}-${big ? 'big' : 'std'}-${red ? 'red' : 'full'}`;
            await p.evaluate(({ inset, big, red }) => {
              $('inset').style.padding = inset;
              setSetting('tipsSeen', true);
              setSetting('sound', !red);
              setSetting('motion', red ? 'reduced' : 'full');
              setSetting('bigText', big);
              newGame({ mode: 'classic', seed: 321 });
              resize(true);
            }, { inset, big, red });

            // 1. Official 480-point corner crossing (1 + 162 + 675 = +838 -> 1,318, 14 groups, 95°F x2.25)
            await t.game('setState', crossing480());
            const rCross = await t.game('act', 'place', 0, 0, 0);
            t.equal([rCross.ok, rCross.G, rCross.points, rCross.cleared], [true, 2, 838, 17], `${tag} crossing exact math`);
            // Check BOTH early entrance (+40 ms) and settled presentation (+320 ms)
            for (const dt of [40, 320]) {
              const ov = await inspectOverlay(p, dt);
              const detailFloor = big ? 14 : 12;
              const gainTotal = ov.fillTextCalls.filter(c => c.text === '+838');
              t.equal(gainTotal.length, 1, `${tag} @+${dt}ms: +838 total drawn once`);
              const detailCalls = ov.fillTextCalls.filter(c => c.text !== 'Clear Spring!' && c.text !== '+838');
              t.expect(detailCalls.length >= 2, `${tag} @+${dt}ms: detail & subtitle lines present (${detailCalls.map(c => c.text).join(' | ')})`);
              const joined = detailCalls.map(c => c.text).join(' ');
              t.expect(/\b1\b.*tile/.test(joined) && /\b162\b/.test(joined) && /\b675\b/.test(joined) && /bonus/i.test(joined),
                `${tag} @+${dt}ms: all components 1 + 162 + 675 labeled with bonus at rest: "${joined}"`);
              t.expect(/2 groups/.test(joined) && /2\.25/.test(joined),
                `${tag} @+${dt}ms: 2 groups & x2.25 shown at rest: "${joined}"`);
              // Every supporting text line is >= 12px std / >= 14px bigText, un-squished, un-rotated, and >= 4.5:1 contrast
              for (const dc of detailCalls) {
                t.expect(dc.effSize >= detailFloor, `${tag} @+${dt}ms: "${dc.text}" effective size ${dc.effSize}px >= ${detailFloor}px`);
                t.expect(!dc.squished, `${tag} @+${dt}ms: "${dc.text}" never horizontally squished (natW=${dc.natW}, maxW=${dc.maxW})`);
                t.expect(Math.abs(dc.rot) < 0.001, `${tag} @+${dt}ms: "${dc.text}" unrotated (rot=${dc.rot})`);
              }
              t.expect(ov.minContrast >= 4.5, `${tag} @+${dt}ms: WCAG contrast ${ov.minContrast}:1 >= 4.5:1`);
              t.equal(ov.rectCollisions.length, 0, `${tag} @+${dt}ms: 0 overlay pill collisions: ${JSON.stringify(ov.rectCollisions)}`);
              t.equal(ov.outOfBoard.length, 0, `${tag} @+${dt}ms: 0 out-of-board overlays: ${JSON.stringify(ov.outOfBoard)}`);
            }
            if ((w === 320 && h === 568 && red) || (!mobile && red && !big)) {
              await p.evaluate(() => { const last = FX.reduce((m, f) => Math.max(m, f.t0), 0); UI.fxFrozen = last + 260; dirty = true; draw(performance.now()); });
              await saveShot(t, `s510-crossing-${big ? 'big' : 'std'}`);
              await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
            }

            // 2. Official 480-point single-row clear (1 + 36 + 600 = +637 -> 1,117, 13 groups, 88°F x2.0), row 0 & mirrored row 8
            for (const rowIdx of (w === 320 && h === 568 ? [0, 8] : [0])) {
              await t.game('setState', row480(rowIdx));
              const rRow = await t.game('act', 'place', 0, rowIdx, 8);
              t.equal([rRow.ok, rRow.G, rRow.points, rRow.cleared], [true, 1, 637, 9], `${tag} row ${rowIdx}: +637`);
              const ov = await inspectOverlay(p, 260);
              const joined = ov.fillTextCalls.map(c => c.text).join(' ');
              t.expect(joined.includes('+637') && /\b1\b.*tile/.test(joined) && /\b36\b/.test(joined) && /\b600\b/.test(joined) && /bonus/i.test(joined),
                `${tag} row ${rowIdx}: explains 1 + 36 + 600 = +637 with bonus: "${joined}"`);
              t.equal(ov.rectCollisions.length, 0, `${tag} row ${rowIdx}: 0 overlay collisions`);
              t.equal(ov.outOfBoard.length, 0, `${tag} row ${rowIdx}: 0 out-of-board overlays`);
            }

            // 3. Dry single placement claims NO clear bonus or gain card
            await t.game('setState', { board: EMPTY(), score: 480, era: 2, heat: 3, groups: 12, placed: 40, undoLeft: 1, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }] });
            const rDry = await t.game('act', 'place', 0, 4, 4);
            t.equal([rDry.ok, rDry.G, rDry.points], [true, 0, 1], `${tag} dry single +1 only`);
            const ovDry = await inspectOverlay(p, 100);
            t.equal(ovDry.fxSummary.length, 0, `${tag} dry single shows 0 clear gain/banner popups`);
          }
        }
      }

      // 4. Late Daily 8-Tufa sweep (both single-group AND multi-group+Clear Spring!) & Springs row+pool+vent on 320x568 / desktop
      if (mobile) {
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320 && VH === 568);
      }
      for (const big of [false, true]) {
        for (const red of [false, true]) {
          await p.evaluate(({ big, red }) => {
            $('inset').style.padding = '0';
            setSetting('bigText', big);
            setSetting('motion', red ? 'reduced' : 'full');
            setSetting('sound', false);
          }, { big, red });

          // Daily single-group 8-Tufa sweep (no banner, material callout + gain card must NOT collide!)
          await p.evaluate(() => { localStorage.clear(); loadSave(); setSetting('tipsSeen', true); setSetting('sound', false); });
          await t.game('newGame', { mode: 'daily', date: '2026-11-15', seed: 321 });
          await p.evaluate(({ big, red }) => { setSetting('bigText', big); setSetting('motion', red ? 'reduced' : 'full'); hideToast(true); }, { big, red });
          await t.game('setState', { board: dailySweepBoard(false), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], heat: 0, score: 200, tufaSwept: false });
          const rSw1 = await t.game('act', 'place', 0, 0, 0);
          t.equal(rSw1.points, 1 + 27 + 30 + 150, `daily single sweep total = 208 (big=${big}, red=${red})`);
          const ovSw1 = await inspectOverlay(p, 260);
          const jSw1 = ovSw1.fillTextCalls.map(c => c.text).join(' ');
          t.expect(jSw1.includes('+208') && jSw1.includes('8-Tufa Cleared! +150') && jSw1.includes('30') && jSw1.includes('150'),
            `daily single sweep reconciles +208 & material message: "${jSw1}"`);
          t.equal(ovSw1.rectCollisions.length, 0, `daily single sweep 0 collisions (big=${big}, red=${red}): ${JSON.stringify(ovSw1.rectCollisions)}`);
          t.equal(ovSw1.outOfBoard.length, 0, `daily single sweep in-bounds`);

          // Daily multi-group Clear Spring + 8-Tufa sweep (material + banner + gain all at once on 208px board!)
          await p.evaluate(() => { localStorage.clear(); loadSave(); setSetting('tipsSeen', true); setSetting('sound', false); });
          await t.game('newGame', { mode: 'daily', date: '2026-11-15', seed: 321 });
          await p.evaluate(({ big, red }) => { setSetting('bigText', big); setSetting('motion', red ? 'reduced' : 'full'); hideToast(true); }, { big, red });
          await t.game('setState', { board: dailySweepBoard(true), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], heat: 3, score: 480, tufaSwept: false });
          const rSw2 = await t.game('act', 'place', 0, 0, 0);
          // heat 3 + 2 groups + 1 sweepHeat = 6 -> mult 2.5 -> 1 + 18*4*2.5(180) + 20*2.5(50) + 300*2.5(750) + 150 = 1131
          t.equal(rSw2.points, 1 + 180 + 50 + 750 + 150, `daily crossing sweep total = 1131 (big=${big}, red=${red})`);
          const ovSw2 = await inspectOverlay(p, 260);
          t.equal(ovSw2.fxSummary.filter(f => /8-Tufa Cleared!/.test(f.text)).length, 1, 'Daily sweep popup appears once');
          t.equal(ovSw2.rectCollisions.length, 0, `daily crossing+sweep 0 collisions (big=${big}, red=${red}): ${JSON.stringify(ovSw2.rectCollisions)}`);
          t.equal(ovSw2.outOfBoard.length, 0, `daily crossing+sweep in-bounds`);
          for (const fc of ovSw2.fillTextCalls.filter(c => c.text !== 'Clear Spring!' && c.text !== '+1,131')) {
            t.expect(fc.effSize >= (big ? 14 : 12), `daily sweep detail "${fc.text}" size ${fc.effSize} >= ${big ? 14 : 12}`);
            t.expect(!fc.squished, `daily sweep detail "${fc.text}" un-squished`);
          }
          if (big && red) {
            await p.evaluate(() => { const last = FX.reduce((m, f) => Math.max(m, f.t0), 0); UI.fxFrozen = last + 260; dirty = true; draw(performance.now()); });
            await saveShot(t, 's510-daily-sweep-big');
            await p.evaluate(() => { UI.fxFrozen = null; dirty = true; });
          }

          // Springs row+pool (15 unique) with vent -> ventPts reconciled & "1 spring opened" never overlaps banner/gain
          await t.game('newGame', { mode: 'springs', seed: 321 });
          await t.game('setState', { board: rowPoolVentBoard(), tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], heat: 2, score: 300, springs: 10 });
          const rSp = await t.game('act', 'place', 0, 1, 4);
          // heat 2 + 2 groups + 1 vent = 5 -> mult 2.25 -> 1 + round(18*4*2.25)=162 + round(40*2.25)=90 = 253
          t.equal([rSp.cleared, rSp.G, rSp.points], [15, 2, 253], `springs row+pool+vent 15 unique & +253`);
          const ovSp = await inspectOverlay(p, 260);
          const jSp = ovSp.fillTextCalls.map(c => c.text).join(' ');
          t.expect(jSp.includes('+253') && jSp.includes('162') && jSp.includes('90') && jSp.includes('1 spring opened'),
            `springs vent breakdown + material popup visible: "${jSp}"`);
          t.equal(ovSp.rectCollisions.length, 0, `springs row+pool+vent 0 overlay collisions (big=${big}, red=${red}): ${JSON.stringify(ovSp.rectCollisions)}`);
          t.equal(ovSp.outOfBoard.length, 0, `springs row+pool+vent in-bounds`);
        }
      }
    },
  },
  {
    name: 'W2-S5-10 (vfx-precise-gain, ceramic-read-the-gain, tb-w4s2-gain-in-silence, thermal_audio_silent_credit, erg-crossing-read, w5s1_gain, tb_ui_whole_gain, ui4_complete_turn_gain, s5-committed-gain, cohesion-whole-gain, thermal-crossing-total, crossing-accounting): rapid aim +25/+45/+65ms, R read, 2 fast turns + Undo, rotation, in-flight reduction & Trail scoreless',
    async run(t) {
      const p = t.page, mobile = t.viewport === 'mobile';
      if (mobile) {
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320 && VH === 568);
      }

      // Install fake clock for deterministic +25 / +45 / +65 ms speech & interruption testing
      await p.clock.install({ time: new Date('2026-12-19T12:00:00Z') });
      await p.clock.pauseAt(new Date('2026-12-19T12:00:01Z'));

      await p.evaluate(() => {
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

      // 1. Rapid aim & R board read at +25, +45, +65 ms (cancel -> 1,318; commit -> 1,320) across std/bigText & full/reduced
      for (const big of [false, true]) {
        for (const red of [false, true]) {
          for (const at of [25, 45, 65]) {
            await p.evaluate(({ big, red }) => {
              setSetting('tipsSeen', true);
              setSetting('sound', false);
              setSetting('bigText', big);
              setSetting('motion', red ? 'reduced' : 'full');
              newGame({ mode: 'classic', seed: 321 });
            }, { big, red });
            await t.game('setState', crossing480());
            await p.evaluate(() => { window.__liveLog = []; doPlace(0, 0, 0); });
            await p.clock.runFor(at);

            // Start domino preview at (0,1) AND press R on the +45 ms pass
            await p.evaluate(at => {
              selectSlot(1);
              UI.cur = { r: 0, c: 1 };
              UI.ghost = ghostAt(1, 0, 1);
              announce(ghostDesc(UI.ghost), { replace: true });
              if (at === 45) announce(boardSummary(), { replace: true });
              dirty = true;
            }, at);

            const ovAim = await inspectOverlay(p);
            const detailFloor = big ? 14 : 12;
            const aimText = ovAim.fillTextCalls.map(c => c.text).join(' ');
            t.expect(aimText.includes('+838') && /\b1\b.*tile/.test(aimText) && /\b162\b/.test(aimText) && /\b675\b/.test(aimText) && /bonus/i.test(aimText),
              `aim @+${at}ms (big=${big},red=${red}): reconciled gain stays visible: "${aimText}"`);
            t.expect(/2 groups/.test(aimText) && /2\.25/.test(aimText),
              `aim @+${at}ms (big=${big},red=${red}): 2 groups & x2.25 remain readable during aim: "${aimText}"`);
            for (const dc of ovAim.fillTextCalls.filter(c => c.text !== '+838')) {
              t.expect(dc.effSize >= detailFloor, `aim @+${at}ms: "${dc.text}" size ${dc.effSize} >= ${detailFloor}`);
            }
            t.equal(ovAim.ghostCollisions.length, 0, `aim @+${at}ms: gain card does NOT overlap aimed domino at (0,1)`);
            t.equal(ovAim.outOfBoard.length, 0, `aim @+${at}ms: gain card stays in board bounds`);

            if (at === 45 && !red && !big) {
              await saveShot(t, 's510-crossing-aim-docked');
            }

            // Let speech deliver completely
            await p.clock.runFor(700);
            const log = await p.evaluate(() => window.__liveLog.slice());
            const gainLines = log.filter(([, s]) => s.includes('+838'));
            t.equal(gainLines.length, 1, `aim @+${at}ms (big=${big},red=${red}): +838 spoken exactly once (got ${gainLines.length})`);
            t.expect(/1 placement.*162 groups.*675 empty board bonus.*1318.*95.*2\.25/.test(gainLines[0][1]),
              `aim @+${at}ms: exact spoken ledger: ${gainLines[0][1]}`);
            if (at === 45) {
              t.expect(log.some(([, s]) => /Classic,.*score 1318/.test(s)), `R board read delivered after committed turn`);
            } else {
              t.expect(log.some(([, s]) => /Row 1, column 2, valid/.test(s)), `preview speech delivered after committed turn`);
            }

            // Cancel leaves 1,318; commit on +65 ms pass reaches 1,320
            if (at === 65) {
              await p.evaluate(() => confirmPlace());
              const s2 = await t.state();
              t.equal([s2.score, s2.placed], [1320, 42], `commit after crossing reaches 1,320`);
            } else {
              await p.evaluate(() => { UI.sel = -1; UI.ghost = null; UI.cur = null; dirty = true; });
              const s1 = await t.state();
              t.equal([s1.score, s1.placed], [1318, 41], `cancel after crossing stays at 1,318`);
            }
          }
        }
      }

      // 2. Two fast turns delivered in order once each, AND two fast turns + Undo of Turn 2 keeps Turn 1 spoken while silencing Turn 2!
      await p.evaluate(() => {
        setSetting('bigText', false);
        setSetting('motion', 'full');
        setSetting('sound', false);
        newGame({ mode: 'classic', seed: 321 });
      });
      // 2a: Two fast turns (Turn 1 = crossing +838 at t=0, Turn 2 = dry domino +2 at t=15ms) -> BOTH spoken in order once
      await t.game('setState', crossing480());
      await p.evaluate(() => { window.__liveLog = []; doPlace(0, 0, 0); });
      await p.clock.runFor(15);
      await p.evaluate(() => { doPlace(1, 0, 1); });
      await p.clock.runFor(900);
      const twoLog = await p.evaluate(() => window.__liveLog.map(x => x[1]));
      const idx1 = twoLog.findIndex(s => s.includes('+838') && s.includes('Score 1318'));
      const idx2 = twoLog.findIndex(s => s.includes('Score 1320'));
      t.expect(idx1 >= 0 && idx2 > idx1 && twoLog.filter(s => s.includes('+838')).length === 1 && twoLog.filter(s => s.includes('Score 1320')).length === 1,
        `two fast turns delivered once each in exact order: ${JSON.stringify(twoLog)}`);

      // 2b: Two fast turns + Undo of Turn 2 at t=20ms -> Turn 1 (+838, retained) STILL delivered once, Turn 2 (1320, withdrawn) stays SILENT, Undone follows!
      await t.game('setState', crossing480());
      await p.evaluate(() => { window.__liveLog = []; doPlace(0, 0, 0); });
      await p.clock.runFor(10);
      await p.evaluate(() => { doPlace(1, 0, 1); });
      await p.clock.runFor(10);
      await p.evaluate(() => { doUndo(); });
      await p.clock.runFor(900);
      const undo2Log = await p.evaluate(() => window.__liveLog.map(x => x[1]));
      const u1 = undo2Log.findIndex(s => s.includes('+838') && s.includes('Score 1318'));
      const uUndone = undo2Log.findIndex(s => s.includes('Undone.') && s.includes('Score 1318'));
      t.expect(u1 >= 0 && uUndone > u1, `retained Turn 1 (+838) delivered before Undone: ${JSON.stringify(undo2Log)}`);
      t.equal(undo2Log.some(s => s.includes('Score 1320')), false, `withdrawn Turn 2 (Score 1320) stays silent: ${JSON.stringify(undo2Log)}`);

      // 2c: Single turn + Undo at +20ms -> withdrawn pending Turn 1 (+838) stays completely SILENT, Undone to 480 delivered!
      await t.game('setState', crossing480());
      await p.evaluate(() => { window.__liveLog = []; doPlace(0, 0, 0); });
      await p.clock.runFor(20);
      await p.evaluate(() => { doUndo(); });
      await p.clock.runFor(600);
      const undo1Log = await p.evaluate(() => window.__liveLog.map(x => x[1]));
      t.equal(undo1Log.some(s => s.includes('+838') || s.includes('1318')), false, `withdrawn single turn stays silent: ${JSON.stringify(undo1Log)}`);
      t.expect(undo1Log.some(s => s.includes('Undone.') && s.includes('Score 480')), `single Undo announces Score 480`);

      // 3. Rotation mid-clear + in-flight switch to reducedMotion() (full -> reduced) keeps reconciled +838 & settles immediately
      await t.game('setState', crossing480());
      await p.evaluate(() => { window.__liveLog = []; doPlace(0, 0, 0); });
      await p.clock.runFor(50);
      // Rotate viewport mid-release!
      const rotW = mobile ? 568 : 800, rotH = mobile ? 320 : 1280;
      await p.setViewportSize({ width: rotW, height: rotH });
      await p.waitForFunction(([w, h]) => VW === w && VH === h, [rotW, rotH]);
      const ovRot = await inspectOverlay(p);
      t.expect(ovRot.fillTextCalls.some(c => c.text === '+838') && ovRot.fillTextCalls.some(c => c.text.includes('675')),
        `rotated mid-clear keeps reconciled +838 & 675 bonus`);
      t.equal(ovRot.rectCollisions.length, 0, `rotated mid-clear has 0 overlay collisions`);
      t.equal(ovRot.outOfBoard.length, 0, `rotated mid-clear stays in board bounds`);

      // Switch to reducedMotion() mid-flight!
      await p.evaluate(() => setSetting('motion', 'reduced'));
      const ovMidRed = await inspectOverlay(p);
      t.equal([ovMidRed.score, ovMidRed.dispScore, ovMidRed.hudScore, ovMidRed.heat, ovMidRed.groups],
        [1318, 1318, '1,318', 5, 14], `in-flight reduction settles 1,318 / heat 5 / 14 groups immediately`);
      t.expect(ovMidRed.fillTextCalls.some(c => c.text === '+838') && ovMidRed.fxSummary.every(f => f.staticOnly),
        `in-flight reduction keeps static +838 gain visible`);
      // Restore viewport
      const origW = mobile ? 320 : 1280, origH = mobile ? 568 : 800;
      await p.setViewportSize({ width: origW, height: origH });
      await p.waitForFunction(([w, h]) => VW === w && VH === h, [origW, origH]);

      // 4. Spring Trail clear shows ZERO points, ZERO heat in both canvas overlay AND live announcements (CD-WF1-02)
      await p.evaluate(() => {
        setSetting('motion', 'reduced');
        newGame({ mode: 'trail', level: 'display-spring', seed: 321 });
        window.__liveLog = [];
      });
      const rTrail = await t.game('act', 'place', 0, 8, 3);
      t.equal(rTrail.ok, true, 'Trail Display Spring solves');
      const ovTrail = await inspectOverlay(p);
      t.equal(ovTrail.fillTextCalls.some(c => /\+\d+/.test(c.text)), false, 'Trail clear draws 0 point popups');
      await p.clock.runFor(600);
      const trailLog = await p.evaluate(() => window.__liveLog.map(x => x[1]).join(' '));
      t.equal(/\+\d+|Score|Heat/.test(trailLog), false, `Trail live speech omits points/Score/Heat: ${trailLog}`);

      // 5. Fallback rendering (ART.on = false) preserves exact gain layout & contrast
      await p.evaluate(() => {
        ART.on = false; spriteCache.clear(); boardKey = ''; bgKey = '';
        setSetting('bigText', true);
        newGame({ mode: 'classic', seed: 321 });
      });
      await t.game('setState', crossing480());
      await t.game('act', 'place', 0, 0, 0);
      const ovFb = await inspectOverlay(p, 200);
      t.expect(ovFb.fillTextCalls.some(c => c.text === '+838') && ovFb.fillTextCalls.some(c => c.text.includes('675')),
        'fallback rendering preserves +838 & 675 breakdown');
      t.equal(ovFb.rectCollisions.length, 0, 'fallback rendering has 0 overlay collisions');
      await p.evaluate(() => { ART.on = true; spriteCache.clear(); boardKey = ''; bgKey = ''; });

      await p.clock.resume();
    },
  },
];
