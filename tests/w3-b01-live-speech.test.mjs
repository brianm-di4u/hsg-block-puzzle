// WF-7 W3-B01 — W4-P-N02 (merged W5-S1-21, W5-S5-13):
// Keep committed turns ordered once-only in #live across +25/+45/+65 ms reselection, held arrows,
// R reads, second turns, Undo, reset, and exits to Title/Trail/Pause; keep input-specific selection
// instructions for touch tapPlace (preview -> confirm, concave hole retarget, occupied ghost commit,
// blocked rejection, free cancel) and mouse two-click mode; verify reconciled +838 static labels at
// 320px large text and unified Trail loss speech/DOM for empty supply and blocked trays (0 and 1 Undo).
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const OUT_DIR = process.env.W3_B01_OUT_DIR || '';

function crossing480() {
  const b = EMPTY();
  for (let i = 1; i < 9; i++) { b[i] = 1; b[i * 9] = 1; }
  return {
    board: b,
    tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
    score: 480,
    era: 2,
    heat: 3,
    groups: 12,
    placed: 40,
    undoLeft: 1,
  };
}

function checkerBoard() {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

async function saveFrame(t, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames', t.viewport);
  await mkdir(dir, { recursive: true });
  await t.page.screenshot({ path: join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W4-P-N02 (tb4p_live_turn, tb4p_live_restore, w5s1_speech, spoken-gain): muted crossing +25/+45/+65ms reselection + held arrows + R + second turn + Undo/reset/exit retirement + 320px bigText static gain',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const trace = { viewport: t.viewport, offsets: [], restore: {}, static320: null };

      if (mobile) {
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320 && VH === 568);
      }

      await p.clock.install({ time: new Date('2026-12-20T01:00:00Z') });
      await p.clock.pauseAt(new Date('2026-12-20T01:00:01Z'));

      try {
        await p.evaluate(() => {
          window.__w3LiveLog = [];
          window.__w3LiveObs?.disconnect();
          window.__w3LiveObs = new MutationObserver(() => {
            const txt = ($('live').textContent || '').trim();
            if (txt) window.__w3LiveLog.push([Math.round(performance.now()), txt]);
          });
          window.__w3LiveObs.observe($('live'), { childList: true });
        });

        // 1. Muted 480-point crossing on full & reduced motion: select piece 2 at +25, +45, +65 ms + held arrow repeats.
        for (const motion of ['full', 'reduced']) {
          for (const delayMs of [25, 45, 65]) {
            await p.evaluate(motion => {
              setSetting('tipsSeen', true);
              setSetting('sound', false);
              setSetting('motion', motion);
              newGame({ mode: 'classic', seed: 321 });
            }, motion);
            await t.game('setState', crossing480());
            await p.evaluate(() => { window.__w3LiveLog = []; $('cv').focus({ preventScroll: true }); doPlace(0, 0, 0); });
            await p.clock.runFor(delayMs);

            // Immediate selection of piece 2 + held ArrowRight repeats (earlier aims must coalesce, never replace crossing).
            const aimImmediate = await p.evaluate(delayMs => {
              selectSlot(1);
              for (const rep of [false, true, true]) {
                window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', repeat: rep, bubbles: true, cancelable: true }));
              }
              window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowRight', bubbles: true, cancelable: true }));
              if (delayMs === 45) window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r', repeat: false, bubbles: true, cancelable: true }));
              return { sel: UI.sel, ghost: UI.ghost ? { ...UI.ghost } : null, score: S.score };
            }, delayMs);

            t.equal([aimImmediate.sel, aimImmediate.score], [1, 1318], `${motion} @+${delayMs}ms: board responds immediately`);
            t.expect(aimImmediate.ghost && aimImmediate.ghost.valid, `${motion} @+${delayMs}ms: valid aim established immediately`);

            await p.clock.runFor(800);
            const log = await p.evaluate(() => window.__w3LiveLog.slice());
            trace.offsets.push({ motion, delayMs, aimImmediate, log });

            const crossIdx = log.findIndex(([, s]) => s.includes('Cleared 2 groups') && s.includes('+838') && s.includes('Score 1318'));
            const crossCount = log.filter(([, s]) => s.includes('+838')).length;
            t.equal(crossCount, 1, `${motion} @+${delayMs}ms: crossing +838 spoken exactly once (log=${JSON.stringify(log)})`);
            t.expect(crossIdx >= 0, `${motion} @+${delayMs}ms: crossing announcement present`);
            t.expect(/1 placement.*162 groups.*675 empty board bonus.*1318.*95.*2\.25/.test(log[crossIdx]?.[1] || ''),
              `${motion} @+${delayMs}ms: placement 1 + clears 162 + bonus 675 = 838 reconciled: ${log[crossIdx]?.[1] || ''}`);
            if (delayMs === 45) {
              const rIdx = log.findIndex(([, s]) => /Classic,.*score 1318/.test(s));
              t.expect(rIdx > crossIdx, `${motion} @+45ms: R board read follows committed crossing (${crossIdx} < ${rIdx})`);
            } else {
              const aimIdx = log.findIndex(([, s]) => new RegExp(`Row ${aimImmediate.ghost.r + 1}, column ${aimImmediate.ghost.c + 1}, valid`).test(s));
              t.expect(aimIdx > crossIdx, `${motion} @+${delayMs}ms: latest valid arrow aim follows committed crossing (${crossIdx} < ${aimIdx})`);
            }
          }
        }

        // 2. Two committed turns in order before current preview (w5s1_speech).
        await p.evaluate(() => { setSetting('motion', 'reduced'); newGame({ mode: 'classic', seed: 321 }); });
        await t.game('setState', crossing480());
        await p.evaluate(() => { window.__w3LiveLog = []; doPlace(0, 0, 0); });
        await p.clock.runFor(15);
        await p.evaluate(() => { doPlace(1, 0, 1); });
        await p.clock.runFor(10);
        await p.evaluate(() => { selectSlot(2); });
        await p.clock.runFor(1000);
        const orderLog = await p.evaluate(() => window.__w3LiveLog.map(x => x[1]));
        const o1 = orderLog.findIndex(s => s.includes('+838') && s.includes('Score 1318'));
        const o2 = orderLog.findIndex(s => s.includes('Score 1320'));
        const o3 = orderLog.findIndex(s => /Piece 3 selected/.test(s));
        trace.restore.twoTurns = orderLog;
        t.expect(o1 >= 0 && o2 > o1 && o3 > o2, `two committed turns precede latest preview: ${JSON.stringify(orderLog)}`);

        // 3. tb4p_live_restore: Undo before pending write retires stale score; exit to Trail / Pause / reset retires pending speech;
        //    Trail never narrates inert score or heat, and 3rd Trail undo says singular "1 star now".
        await t.game('setState', crossing480());
        await p.evaluate(() => { window.__w3LiveLog = []; doPlace(0, 0, 0); });
        await p.clock.runFor(20); // before 35 ms write!
        await p.evaluate(() => { doUndo(); });
        await p.clock.runFor(600);
        const undoBeforeWrite = await p.evaluate(() => window.__w3LiveLog.map(x => x[1]));
        trace.restore.undoBeforeWrite = undoBeforeWrite;
        t.equal(undoBeforeWrite.some(s => /\+838|1318/.test(s)), false,
          `Undo before write suppresses stale +838/1318: ${JSON.stringify(undoBeforeWrite)}`);
        t.equal(undoBeforeWrite.some(s => /Undone\.\s*Score 480/.test(s)), true,
          `Undo announces restored Score 480: ${JSON.stringify(undoBeforeWrite)}`);

        // Exit to Trail selector (showScene('trail')) and Pause (showScene('pause')) before pending write MUST retire stale speech!
        for (const exitTarget of ['trail', 'pause', 'title']) {
          await p.evaluate(() => { newGame({ mode: 'classic', seed: 321 }); });
          await t.game('setState', crossing480());
          await p.evaluate(() => { window.__w3LiveLog = []; doPlace(0, 0, 0); });
          await p.clock.runFor(20); // crossing still pending in committedTurns!
          await p.evaluate(sc => { showScene(sc); }, exitTarget);
          await p.clock.runFor(600);
          const exitLog = await p.evaluate(() => window.__w3LiveLog.map(x => x[1]));
          trace.restore['exit_' + exitTarget] = exitLog;
          t.equal(exitLog.some(s => /\+838|1318/.test(s)), false,
            `exiting to ${exitTarget} before pending write emits zero stale crossing speech: ${JSON.stringify(exitLog)}`);
        }

        // Reset directly into Trail (newGame) before pending Classic write -> zero Classic score/heat leaks, Trail narrates goal only,
        // and Trail undo at 1 star uses singular "1 star now".
        await p.evaluate(() => { newGame({ mode: 'classic', seed: 321 }); });
        await t.game('setState', crossing480());
        await p.evaluate(() => { window.__w3LiveLog = []; doPlace(0, 0, 0); });
        await p.clock.runFor(20);
        await p.evaluate(() => { newGame({ mode: 'trail', level: 'display-spring' }); });
        await p.clock.runFor(600);
        const resetToTrail = await p.evaluate(() => window.__w3LiveLog.map(x => x[1]));
        trace.restore.resetToTrail = resetToTrail;
        t.equal(resetToTrail.some(s => /\+838|1318|Score|Heat|degrees/i.test(s)), false,
          `resetting to Trail suppresses stale Classic score and Trail never narrates Score/Heat: ${JSON.stringify(resetToTrail)}`);

        // Trail 3rd undo (3 -> 2 -> 2 -> 1 star) narrates singular "1 star now".
        await p.evaluate(() => {
          newGame({ mode: 'trail', level: 'display-spring' });
          S.undosUsed = 2;
          doPlace(0, 0, 0);
          window.__w3LiveLog = [];
          doUndo();
        });
        await p.clock.runFor(600);
        const trail1Star = await p.evaluate(() => window.__w3LiveLog.map(x => x[1]).join(' '));
        trace.restore.trail1Star = trail1Star;
        t.expect(/Worth 1 star now\./.test(trail1Star) && !/1 stars/.test(trail1Star) && !/Score|Heat/i.test(trail1Star),
          `Trail 1-star undo uses singular "1 star now" without Score/Heat: "${trail1Star}"`);

        // 4. spoken-gain static labels at 320px large text (reduced motion): readable >= 14 px, un-squished, in-bounds.
        if (mobile) {
          await p.evaluate(() => {
            setSetting('bigText', true);
            setSetting('motion', 'reduced');
            setSetting('sound', false);
            newGame({ mode: 'classic', seed: 321 });
            resize(true);
          });
          await t.game('setState', crossing480());
          await p.evaluate(() => { doPlace(0, 0, 0); });
          const st320 = await p.evaluate(() => {
            const b = LAY.board;
            const ovFx = FX.filter(f => f.type === 'banner' || f.type === 'popup');
            const base = ovFx.reduce((m, f) => Math.min(m, f.t0), Infinity);
            UI.fxFrozen = base + 240;
            const calls = [];
            const origFill = ctx.fillText.bind(ctx);
            const origOv = drawOverlayFx;
            let inOv = false;
            drawOverlayFx = now => { inOv = true; try { return origOv(now); } finally { inOv = false; } };
            ctx.fillText = (str, x, y, maxW) => {
              if (inOv) {
                const m = ctx.getTransform();
                const sz = parseFloat((/(\d+(?:\.\d+)?)px/.exec(ctx.font) || [0, 0])[1]);
                const eff = +(sz * Math.min(Math.hypot(m.a, m.b) / DPR, Math.hypot(m.c, m.d) / DPR)).toFixed(2);
                const natW = +ctx.measureText(str).width.toFixed(1);
                calls.push({ text: String(str), eff, natW, maxW: maxW == null ? null : +maxW.toFixed(1), squished: maxW != null && natW > maxW + 1 });
              }
              return origFill(str, x, y, maxW);
            };
            try { draw(performance.now()); } finally {
              drawOverlayFx = origOv; ctx.fillText = origFill; UI.fxFrozen = null;
            }
            return { board: { x: b.x, size: b.size }, calls };
          });
          await p.evaluate(() => {
            const ovFx = FX.filter(f => f.type === 'banner' || f.type === 'popup');
            UI.fxFrozen = ovFx.reduce((m, f) => Math.min(m, f.t0), Infinity) + 240;
            draw(performance.now());
          });
          await saveFrame(t, 'w4-p-n02-320-bigtext-gain');
          await p.evaluate(() => { UI.fxFrozen = null; });
          trace.static320 = st320;
          const joined = st320.calls.map(c => c.text).join(' ');
          t.expect(joined.includes('+838') && /\b1\b.*tile/.test(joined) && /\b162\b/.test(joined) && /\b675\b/.test(joined),
            `320px bigText static gain reconciles +838 = 1 + 162 + 675: "${joined}"`);
          for (const c of st320.calls.filter(x => x.text !== '+838' && x.text !== 'Clear Spring!')) {
            t.expect(c.eff >= 14 && !c.squished, `320px bigText static label "${c.text}" >=14px & unsquished (${c.eff}px)`);
          }
          await p.evaluate(() => { setSetting('bigText', false); });
        }

        await saveTrace(`w4-p-n02-live-turn-${t.viewport}.json`, trace);
      } finally {
        await p.clock.resume();
        if (mobile) {
          await p.setViewportSize({ width: 390, height: 844 });
          await p.waitForFunction(() => VW === 390 && VH === 844);
        }
      }
    },
  },
  {
    name: 'W4-P-N02 (w5s1_tap_language): touch tapPlace and mouse click-select announce accurate next action, concave hole retargets without cost, occupied ghost or same origin commits, blocked and cancel narrate clearly',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const trace = { viewport: t.viewport, steps: [] };
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');

      const readLive = async (re) => {
        await p.waitForFunction(src => new RegExp(src, 'i').test($('live').textContent || ''), re.source, { timeout: 3000 });
        return p.evaluate(() => $('live').textContent.trim());
      };

      if (mobile) {
        // Touch tapPlace=true with concave v5a (cells: (0,0),(0,1),(0,2),(1,0),(2,0)).
        await t.game('act', 'setting', 'tapPlace', true);
        await t.game('newGame', { mode: 'classic', seed: 321 });
        const b = EMPTY();
        b[0] = 1; // block (0,0) for blocked-preview check
        await t.game('setState', { board: b, tray: [{ id: 'v5a' }, { id: 'o1' }, { id: 'i2h' }], score: 0, heat: 0, placed: 0 });
        const L = await t.game('layout');
        const sl0 = L.slots[0], bd = L.board;
        const cellXY = (r, c) => [bd.gx + (c + 0.5) * bd.cell, bd.gy + (r + 0.5) * bd.cell];

        // 1. Tap slot 0 -> must say "Tap the board to preview", NOT "Tap the board to place it."!
        await p.touchscreen.tap(sl0.x + sl0.w / 2, sl0.y + sl0.h / 2);
        const selMsg = await readLive(/Piece 1 selected/);
        trace.steps.push({ step: 'touch-select', msg: selMsg, sel: (await t.state()).sel });
        t.expect(/Tap the board to preview/i.test(selMsg) && !/Tap the board to place it/i.test(selMsg),
          `touch tapPlace select names preview first (not immediate place): "${selMsg}"`);

        // 2. Tap blocked corner (0,0) -> announces blocked + next action without spending.
        const [b00x, b00y] = cellXY(0, 0);
        await p.touchscreen.tap(b00x, b00y);
        const blkMsg = await readLive(/blocked/i);
        const stBlk = await t.state();
        trace.steps.push({ step: 'touch-blocked', msg: blkMsg, placed: stBlk.placed, ghost: stBlk.ghost });
        t.equal(stBlk.placed, 0, 'touch blocked tap spends nothing');
        t.expect(/Tap another spot or outside to cancel/i.test(blkMsg), `touch blocked tap names next action: "${blkMsg}"`);

        // 3. Tap (4,4) -> centers v5a at origin (3,3) (valid preview, does not commit).
        const [c44x, c44y] = cellXY(4, 4);
        await p.touchscreen.tap(c44x, c44y);
        const prev1 = await readLive(/Row 4, column 4, valid\. Tap again to place/i);
        const stPrev1 = await t.state();
        trace.steps.push({ step: 'touch-preview-3-3', msg: prev1, placed: stPrev1.placed, ghost: stPrev1.ghost });
        t.equal([stPrev1.placed, stPrev1.ghost?.r, stPrev1.ghost?.c], [0, 3, 3], 'first valid tap previews v5a at (3,3) without placing');

        // 4. Tap concave hole (5,5) (empty bbox corner resolving to origin (4,4)) -> retargets preview to (4,4) without committing!
        const [c55x, c55y] = cellXY(5, 5);
        await p.touchscreen.tap(c55x, c55y);
        const prev2 = await readLive(/Row 5, column 5, valid\. Tap again to place/i);
        const stPrev2 = await t.state();
        trace.steps.push({ step: 'touch-hole-retarget-4-4', msg: prev2, placed: stPrev2.placed, ghost: stPrev2.ghost });
        t.equal([stPrev2.placed, stPrev2.ghost?.r, stPrev2.ghost?.c], [0, 4, 4], 'tapping concave hole (5,5) retargets to (4,4) without cost');

        // 5. Cancel by tapping outside board -> announces "Selection cleared." without cost.
        await p.touchscreen.tap(4, 4);
        const cancelMsg = await readLive(/Selection cleared/i);
        const stCan = await t.state();
        trace.steps.push({ step: 'touch-cancel-outside', msg: cancelMsg, sel: stCan.sel, placed: stCan.placed });
        t.equal([stCan.sel, stCan.ghost, stCan.placed], [-1, null, 0], 'tapping outside cancels freely without cost');

        // 6. Select again, preview at (4,4) via (5,5), then tap occupied ghost cell (4,4) -> commits v5a!
        await p.touchscreen.tap(sl0.x + sl0.w / 2, sl0.y + sl0.h / 2);
        await p.touchscreen.tap(c55x, c55y);
        t.equal((await t.state()).placed, 0, 're-preview at (4,4) does not place');
        await p.touchscreen.tap(c44x, c44y); // (4,4) is an occupied cell of v5a@(4,4)
        const stCommit = await t.state();
        trace.steps.push({ step: 'touch-commit-occupied-ghost', placed: stCommit.placed, score: stCommit.score, tray0: stCommit.tray[0] });
        t.equal([stCommit.placed, stCommit.score, stCommit.tray[0]], [1, 5, null], 'tapping occupied valid ghost cell commits v5a');

        await t.game('act', 'setting', 'tapPlace', false);
      } else {
        // Desktop mouse two-click mode with concave v5a.
        await t.game('newGame', { mode: 'classic', seed: 321 });
        const b = EMPTY();
        b[0] = 1;
        await t.game('setState', { board: b, tray: [{ id: 'v5a' }, { id: 'o1' }, { id: 'i2h' }], score: 0, heat: 0, placed: 0 });
        const L = await t.game('layout');
        const sl0 = L.slots[0], bd = L.board;
        const cellXY = (r, c) => [bd.gx + (c + 0.5) * bd.cell, bd.gy + (r + 0.5) * bd.cell];

        // 1. Mouse click slot 0 -> announces "Click the board to place it." (NOT "Tap the board").
        await p.mouse.click(sl0.x + sl0.w / 2, sl0.y + sl0.h / 2);
        const selMsg = await readLive(/Piece 1 selected/);
        trace.steps.push({ step: 'mouse-select', msg: selMsg, sel: (await t.state()).sel });
        t.expect(/Click the board to place it\./i.test(selMsg) && !/Tap the board/i.test(selMsg),
          `mouse click-select announces click instruction: "${selMsg}"`);

        // 2. Click blocked corner (0,0) -> rejects without cost and names next action.
        const [b00x, b00y] = cellXY(0, 0);
        await p.mouse.move(b00x, b00y);
        await p.mouse.click(b00x, b00y);
        const blkMsg = await readLive(/blocked/i);
        t.equal((await t.state()).placed, 0, 'mouse blocked click spends nothing');
        t.expect(/Choose another spot or click outside to cancel/i.test(blkMsg), `mouse blocked click names next action: "${blkMsg}"`);

        // 3. Click outside board -> cancels freely and announces "Selection cleared."
        await p.mouse.click(4, 4);
        const canMsg = await readLive(/Selection cleared/i);
        const stCan = await t.state();
        trace.steps.push({ step: 'mouse-cancel', msg: canMsg, sel: stCan.sel, placed: stCan.placed });
        t.equal([stCan.sel, stCan.ghost, stCan.placed], [-1, null, 0], 'mouse outside click cancels freely');

        // 4. Two-click placement: click slot 0, move to (4,4) and click -> commits v5a at (3,3) for 5 points!
        await p.mouse.click(sl0.x + sl0.w / 2, sl0.y + sl0.h / 2);
        const [c44x, c44y] = cellXY(4, 4);
        await p.mouse.move(c44x, c44y);
        await p.mouse.click(c44x, c44y);
        const stPlace = await t.state();
        trace.steps.push({ step: 'mouse-two-click-commit', placed: stPlace.placed, score: stPlace.score, tray0: stPlace.tray[0] });
        t.equal([stPlace.placed, stPlace.score, stPlace.tray[0]], [1, 5, null], 'mouse two-click commits concave v5a cleanly');
      }

      await saveTrace(`w4-p-n02-tap-language-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W4-P-N02 (spoken-finish): Trail empty-supply and blocked losses (0 and 1 prior Undo, plus 0-stack unavailable Undo) match visible & spoken reason, remaining goal, legal actions, and zero inert score/heat/best across keyboard and touch',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const trace = { viewport: t.viewport, cases: [] };
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');
      if (mobile) await t.game('act', 'setting', 'tapPlace', true);

      await p.evaluate(() => {
        window.__finLog = [];
        window.__finObs?.disconnect();
        window.__finObs = new MutationObserver(() => {
          const txt = ($('live').textContent || '').trim();
          if (txt) window.__finLog.push(txt);
        });
        window.__finObs.observe($('live'), { childList: true });
      });

      // Helper: commit final move via real keyboard Enter (desktop) or touch tapPlace (mobile).
      const commitFinalMove = async (slot, r, c) => {
        if (!mobile) {
          await p.evaluate(({ slot, r, c }) => {
            $('cv').focus({ preventScroll: true });
            selectSlot(slot);
            UI.cur = { r, c };
            UI.ghost = ghostAt(slot, r, c);
            dirty = true;
          }, { slot, r, c });
          await p.keyboard.press('Enter');
        } else {
          const L = await t.game('layout');
          const sl = L.slots[slot], bd = L.board;
          const pc = (await t.game('pieces'))[(await t.state()).tray[slot].id];
          const tx = bd.gx + (c + pc.wd / 2) * bd.cell;
          const ty = bd.gy + (r + pc.h / 2) * bd.cell;
          await p.touchscreen.tap(sl.x + sl.w / 2, sl.y + sl.h / 2);
          await p.touchscreen.tap(tx, ty);
          await p.touchscreen.tap(tx, ty);
        }
      };

      for (const kind of ['empty-supply', 'blocked']) {
        for (const undosUsed of [0, 1]) {
          await t.game('newGame', { mode: 'trail', level: 'display-spring' });
          if (kind === 'empty-supply') {
            // Place first 2 pieces off row 8, leaving only slot 2 (o1) and 1 unmet vent on Display Spring.
            await t.game('act', 'place', 0, 0, 0);
            await t.game('act', 'place', 1, 0, 4);
            await p.evaluate(u => { S.undosUsed = u; window.__finLog = []; }, undosUsed);
            await commitFinalMove(2, 0, 8);
          } else {
            const b = checkerBoard();
            b[8 * 9 + 4] = 8; // 1 unmet vent
            b[0 * 9 + 1] = 0; // sole legal cell for o1; o4 and i3h remain blocked
            await t.game('setState', {
              board: b,
              tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i3h' }],
              queue: [],
              goal: 'vents',
              undosUsed,
              undoStack: [],
              over: false,
              won: false,
            });
            await p.evaluate(() => { window.__finLog = []; });
            await commitFinalMove(0, 0, 1);
          }

          await p.waitForSelector('#sc-over.on', { timeout: 6000 });
          const wantReason = kind === 'empty-supply' ? 'Out of pieces' : 'No room left';
          await p.waitForFunction(r => window.__finLog.some(m => m.includes(r)), wantReason, { timeout: 4000 });
          // Let end-card announcement settle too.
          await p.waitForFunction(r => window.__finLog.filter(m => m.includes(r)).length >= 2, wantReason, { timeout: 4000 });

          const snap = await p.evaluate(() => {
            const dlg = $('sc-over');
            const descIds = (dlg.getAttribute('aria-describedby') || '').trim().split(/\s+/).filter(Boolean);
            return {
              title: $('ov-title').textContent.trim(),
              sub: $('ov-sub').textContent.trim(),
              goal: $('ov-trail-goal').textContent.trim(),
              rec: !$('ov-recovery').hidden ? $('ov-recovery').textContent.trim() : '',
              scoreHidden: $('ov-score-wrap').hidden,
              newHidden: $('ov-new').hidden,
              eraHidden: $('ov-era').hidden,
              shareHidden: $('ov-share-row').hidden,
              undoVisible: $('b-ovundo').style.display !== 'none',
              againText: $('b-again').textContent.trim(),
              descIds,
              visText: dlg.innerText,
              liveLog: window.__finLog.slice(),
            };
          });

          if (kind === 'empty-supply' && undosUsed === 0) await saveFrame(t, 'w4-p-n02-trail-finish');
          trace.cases.push({ kind, undosUsed, snap });
          const tag = `${kind}/undosUsed=${undosUsed}/${mobile ? 'touch' : 'kbd'}`;
          t.equal(snap.title, wantReason, `${tag}: visible title matches "${wantReason}"`);
          t.expect(/Display Spring/i.test(snap.sub) && snap.goal.includes('1 vent left'), `${tag}: stop identified & remaining goal shown once`);
          t.equal([snap.scoreHidden, snap.newHidden, snap.eraHidden, snap.shareHidden, snap.undoVisible],
            [true, true, true, true, true], `${tag}: arcade score/best/era/share hidden and legal Undo visible`);
          t.expect(!/\b(Score|Best:|Hottest water|Heat|Points from)\b/i.test(snap.visText),
            `${tag}: visible card omits inert score/heat/best`);
          t.expect(!snap.descIds.includes('ov-score') && !snap.descIds.includes('ov-new'),
            `${tag}: aria-describedby omits score/new`);
          const joinedLive = snap.liveLog.join(' | ');
          t.expect(joinedLive.includes(wantReason) && joinedLive.includes('1 vent left'),
            `${tag}: spoken transcript matches reason & remaining goal: ${joinedLive}`);
          t.expect(!/\b(Score|Best:|Heat|degrees)\b/i.test(joinedLive),
            `${tag}: spoken transcript omits inert score/heat/best: ${joinedLive}`);
          if (undosUsed === 0) {
            t.expect(/drops rating to 2★/i.test(snap.rec) && /drops to 2 stars/i.test(joinedLive),
              `${tag}: 0 prior undos states 2-star drop`);
          } else {
            t.expect(/keeps 2★ rating/i.test(snap.rec) && /stays at 2 stars/i.test(joinedLive),
              `${tag}: 1 prior undo states 2-star hold`);
          }
        }
      }

      // Also verify zero-available-Undo Trail loss (empty undoStack -> Undo hidden, no impossible Undo promised).
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await p.evaluate(() => {
        S.tray = [null, null, null];
        S.queue = [];
        S.undoStack = [];
        S.over = true;
        S.won = false;
        window.__finLog = [];
        showScene('over');
        const ovTitle = $('ov-title').textContent.replace(/[.!]$/, '');
        announce(ovTitle + '. ' + $('ov-sub').textContent);
      });
      await p.waitForFunction(() => window.__finLog.some(m => m.includes('Out of pieces')), null, { timeout: 3000 });
      const noUndoSnap = await p.evaluate(() => ({
        title: $('ov-title').textContent.trim(),
        sub: $('ov-sub').textContent.trim(),
        goal: $('ov-trail-goal').textContent.trim(),
        undoVisible: $('b-ovundo').style.display !== 'none',
        live: window.__finLog.slice(),
      }));
      trace.cases.push({ kind: 'zero-available-undo', snap: noUndoSnap });
      t.equal([noUndoSnap.title, noUndoSnap.undoVisible], ['Out of pieces', false], 'zero-stack Trail loss hides #b-ovundo');
      t.expect(!/Undo last move/i.test(noUndoSnap.sub) && !/Undo last move/i.test(noUndoSnap.live.join(' ')),
        'zero-stack Trail loss makes no impossible Undo promise');

      // Rapid 3-move Trail exhaustion under reduced motion: when #sc-over opens immediately (skipping wait
      // while turns 2 and 3 are still queued in committedTurns), flushTerminalSpeech() must deliver the
      // terminal "0 pieces ... Out of pieces" turn synchronously, discard superseded intermediate turns
      // ("1 piece"), leave committedTurns empty at open, and follow directly with the end-card summary.
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      const rapidSetup = await p.evaluate(isMobile => {
        retireSpeech();
        window.__finLog = [];
        window.__rapidAtOpen = null;
        window.__rapidOverObs?.disconnect();
        window.__rapidOverObs = new MutationObserver(() => {
          if (!window.__rapidAtOpen && $('sc-over').classList.contains('on')) {
            window.__rapidAtOpen = {
              log: window.__finLog.slice(),
              liveText: ($('live').textContent || '').trim(),
              queuedLeft: committedTurns.length,
            };
          }
        });
        window.__rapidOverObs.observe($('sc-over'), { attributes: true, attributeFilter: ['class'] });
        doPlace(0, 0, 0);
        doPlace(1, 0, 4);
        doPlace(2, 0, 8);
        const queuedBeforeSkip = committedTurns.length;
        const overPending = UI.overAt > 0;
        if (isMobile) {
          $('cv').dispatchEvent(new PointerEvent('pointerdown', {
            pointerId: 1, button: 0, isPrimary: true, pointerType: 'touch',
            clientX: 10, clientY: 10, bubbles: true, cancelable: true,
          }));
        } else {
          $('cv').focus({ preventScroll: true });
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        }
        return { queuedBeforeSkip, overPending, skipArmed: !!UI.skipEnd };
      }, mobile);
      t.equal(rapidSetup, { queuedBeforeSkip: 3, overPending: true, skipArmed: true },
        'rapid 3-move Trail finish queues all 3 committed turns and arms immediate end-wait skip');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await p.waitForFunction(() => !!window.__rapidAtOpen, null, { timeout: 3000 });
      const rapidOpenSnap = await p.evaluate(() => {
        window.__rapidOverObs?.disconnect();
        return window.__rapidAtOpen;
      });
      const rapidAtOpen = rapidOpenSnap.log;
      const lastAtOpen = rapidAtOpen[rapidAtOpen.length - 1] || '';
      t.equal(rapidOpenSnap.queuedLeft, 0,
        `rapid 3-move Trail finish flushes committedTurns to 0 when #sc-over opens (got ${rapidOpenSnap.queuedLeft})`);
      t.expect(/^Placed\./.test(lastAtOpen) && /0 pieces/i.test(lastAtOpen) && /Out of pieces/i.test(lastAtOpen),
        `rapid 3-move Trail finish ends with terminal committed turn at #sc-over open: ${JSON.stringify(rapidAtOpen)}`);
      t.expect(/^Placed\./.test(rapidOpenSnap.liveText) && /0 pieces/i.test(rapidOpenSnap.liveText) && /Out of pieces/i.test(rapidOpenSnap.liveText),
        `rapid 3-move Trail finish sets #live directly to terminal turn at #sc-over open: "${rapidOpenSnap.liveText}"`);
      t.equal(rapidAtOpen.some(m => /\b1 piece\b/i.test(m)), false,
        `rapid 3-move Trail finish discards superseded intermediate "1 piece" turn before #sc-over open: ${JSON.stringify(rapidAtOpen)}`);
      await p.waitForFunction(() => window.__finLog.some(m => /^Out of pieces\./.test(m)), null, { timeout: 3000 });
      const rapidSettled = await p.evaluate(() => ({
        log: window.__finLog.slice(),
        queuedAfter: committedTurns.length,
      }));
      trace.cases.push({ kind: 'rapid-3-move-finish', rapidSetup, rapidOpenSnap, rapidAtOpen, rapidSettled: rapidSettled.log });
      const termIdx = rapidSettled.log.findIndex(m => /^Placed\./.test(m) && /0 pieces/i.test(m) && /Out of pieces/i.test(m));
      const endIdx = rapidSettled.log.findIndex(m => /^Out of pieces\./.test(m) && /1 vent left/i.test(m));
      t.equal(rapidSettled.log.some(m => /\b1 piece\b/i.test(m)), false,
        `rapid 3-move Trail finish never strands superseded "1 piece" turn after #sc-over opens: ${JSON.stringify(rapidSettled.log)}`);
      t.equal(rapidSettled.queuedAfter, 0, 'no stranded committed turns remain after end-card summary');
      t.expect(termIdx >= 0 && endIdx === termIdx + 1,
        `rapid 3-move Trail finish follows flushed terminal turn directly with end-card summary: ${JSON.stringify(rapidSettled.log)}`);

      if (mobile) await t.game('act', 'setting', 'tapPlace', false);
      await saveTrace(`w4-p-n02-spoken-finish-${t.viewport}.json`, trace);
    },
  },
];
