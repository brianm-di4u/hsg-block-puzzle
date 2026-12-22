// W3-B05 / W5-S5-04 (forecast-parity, group-parity):
// Concise R summary + on-demand accessible board reader (#sc-reader) with exact 81-cell row navigation
// (empty, tile, stone, vent coordinates), ordered oriented silhouettes for all visible Next entries and tray slots,
// remaining supply, active target, projected row/column/pool identities with shared cells counted once,
// semantic tap/keyboard actions bound to selectSlot / nextValidSpot (V) / confirmPlace / cancelCurrentAim / doUndo,
// automatic live refresh through refill and Undo, zero hidden draw leaks, zero solver suggestions,
// and zero persistent controls over play.
import fs from 'node:fs';
import path from 'node:path';

const SHOTS_DIR = process.env.W3_B05_SHOTS_DIR || '';
const TRACE_DIR = process.env.W3_B05_TRACE_DIR || '';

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

function EMPTY() { return new Array(81).fill(0); }

// Parse all 81 cells from the 9 row strings exposed by #rd-rows button textContent.
// Proves every cell (empty, tile, stone, vent) is losslessly recoverable from the accessibility tree.
function parseRowsToBoard(rowStrings) {
  if (!Array.isArray(rowStrings) || rowStrings.length !== 9) return null;
  const board = new Array(81).fill(-1);
  for (let r = 0; r < 9; r++) {
    const s = rowStrings[r] || '';
    if (!s.startsWith(`Row ${r + 1}: `)) return null;
    const body = s.slice(`Row ${r + 1}: `.length).replace(/\.$/, '');
    for (const seg of body.split('; ')) {
      if (seg === 'all empty (col 1 to col 9)') {
        for (let c = 0; c < 9; c++) board[r * 9 + c] = 0;
        continue;
      }
      if (seg === 'full (0 empty)') continue;
      const m = seg.match(/^(tile|stone|vent|empty) at (.+)$/);
      if (!m) return null;
      const code = m[1] === 'empty' ? 0 : m[1] === 'tile' ? 1 : m[1] === 'stone' ? 7 : 8;
      for (const cm of m[2].matchAll(/col (\d+)/g)) {
        const c = Number(cm[1]) - 1;
        if (c < 0 || c > 8 || board[r * 9 + c] !== -1) return null;
        board[r * 9 + c] = code;
      }
    }
  }
  return board.every(v => v >= 0) ? board : null;
}

function normalizeBoardKinds(board) {
  return board.map(v => (v === 0 ? 0 : v === 7 ? 7 : v === 8 ? 8 : 1));
}

async function readLiveAfter(page, fn) {
  await page.waitForFunction(() => !liveTimer, null, { timeout: 3000 });
  await page.evaluate(() => { document.getElementById('live').textContent = ''; });
  await fn();
  await page.waitForFunction(() => !liveTimer && (document.getElementById('live').textContent || '').trim().length > 0, null, { timeout: 3000 });
  return page.evaluate(() => document.getElementById('live').textContent.trim());
}

async function readConfirmStyle(page) {
  return page.evaluate(() => {
    const resolveColor = (prop) => {
      const probe = document.createElement('span');
      probe.style.color = `var(${prop})`;
      document.body.appendChild(probe);
      const val = getComputedStyle(probe).color;
      probe.remove();
      return val;
    };
    const styleOf = (el) => {
      const cs = getComputedStyle(el);
      return {
        disabled: !!el.disabled,
        bg: cs.backgroundColor,
        bgImg: cs.backgroundImage,
        color: cs.color,
        borderColor: cs.borderTopColor,
        borderStyle: cs.borderTopStyle,
        boxShadow: cs.boxShadow,
        fontWeight: cs.fontWeight,
        cursor: cs.cursor,
      };
    };
    return {
      confirm: styleOf($('rd-confirm')),
      cancel: styleOf($('rd-cancel')),
      tokens: {
        disabledBg: resolveColor('--color-disabled-bg'),
        disabledText: resolveColor('--color-disabled-text'),
        disabledBorder: resolveColor('--color-disabled-border'),
        primary: resolveColor('--color-primary'),
        onPrimary: resolveColor('--color-on-primary'),
      },
    };
  });
}

async function snapshotReader(page) {
  return page.evaluate(() => {
    const sc = $('sc-reader');
    const rowBtns = [...document.querySelectorAll('#rd-rows .rd-row-btn')];
    const cellBtns = [...document.querySelectorAll('#rd-cells .rd-cell')];
    const slotBtns = [...document.querySelectorAll('#rd-tray .rd-slot')];
    const nextItems = [...document.querySelectorAll('#rd-forecast li')].map(li => li.textContent.trim());
    const trayLbls = [...document.querySelectorAll('#rd-forecast .rd-tray-lbl')].map(p => p.textContent.trim());
    return {
      open: sc.classList.contains('on') && !!UI.reader,
      status: $('rd-status').textContent.trim(),
      supply: $('rd-supply').textContent.trim(),
      target: $('rd-target').textContent.trim(),
      forecastText: $('rd-forecast').textContent.trim(),
      nextItems,
      trayLbls,
      slots: slotBtns.map(b => ({ id: b.id, text: b.textContent.trim(), disabled: b.disabled, pressed: b.getAttribute('aria-pressed') })),
      rowInd: $('rd-row-ind').textContent.trim(),
      rowSummary: $('rd-row-summary').textContent.trim(),
      rows: rowBtns.map(b => b.textContent.trim()),
      cells: cellBtns.map(b => ({ label: b.getAttribute('aria-label') || '', text: b.textContent.trim() })),
      actions: {
        nextValidDis: $('rd-next-valid').disabled,
        confirmDis: $('rd-confirm').disabled,
        cancelDis: $('rd-cancel').disabled,
        undoDis: $('rd-undo').disabled,
      },
      cvInert: cv.inert,
      hudInert: $('hud').inert,
      activeId: document.activeElement?.id || '',
      hint: UI.hint,
      hintsUsed: S.hintsUsed || 0,
      board: S.board.slice(),
      tray: S.tray.map(x => (x ? x.id : null)),
      queue: S.queue.slice(),
    };
  });
}

export const tests = [
  {
    name: 'W5-S5-04 (forecast-parity): Valley of Vapors recovers all 81 cells & ordered oriented forecast, distinguishes reversed forecast and relocated stone, refreshes through place/refill/Undo, leaks no hidden draws or solver, keeps zero persistent play chrome',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const trace = { viewport: t.viewport, checks: {} };

      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'theme', 'light');
      await t.game('newGame', { mode: 'trail', level: 'valley-of-vapors', seed: 321 });
      await t.game('act', 'hideToast');
      await t.waitFrames(2);

      // 1. Zero persistent controls over play + 4-button HUD + non-persistent #b-reader trigger
      const idleChrome = await p.evaluate(() => {
        const hudBtns = [...document.querySelectorAll('#hud button')].filter(b => !b.hidden && b.offsetWidth > 0);
        const br = $('b-reader');
        const brCs = getComputedStyle(br);
        const brRect = br.getBoundingClientRect();
        return {
          hudCount: hudBtns.length,
          brHidden: br.hidden,
          brInert: br.inert,
          brOpacity: brCs.opacity,
          brPointerEvents: brCs.pointerEvents,
          brW: +brRect.width.toFixed(1),
          brH: +brRect.height.toFixed(1),
          brLeft: +brRect.left.toFixed(1),
          brRightGap: +(innerWidth - brRect.right).toFixed(1),
          readerOpen: $('sc-reader').classList.contains('on'),
          readerInert: $('sc-reader').inert,
        };
      });
      trace.checks.idleChrome = idleChrome;
      t.equal(idleChrome.hudCount, 4, 'HUD retains strictly 4 visible controls in Trail');
      t.equal([idleChrome.brHidden, idleChrome.brInert, idleChrome.brOpacity, idleChrome.brPointerEvents],
        [false, false, '0', 'none'], '#b-reader is accessible on demand with zero persistent visual or pointer footprint');
      t.expect(idleChrome.brW >= 44 && idleChrome.brH >= 44 && idleChrome.brLeft >= 32 && idleChrome.brRightGap >= 32,
        `#b-reader clears >=44x44 and >=32px Android edge guards (${JSON.stringify(idleChrome)})`);
      t.equal([idleChrome.readerOpen, idleChrome.readerInert], [false, true], '#sc-reader starts closed and inert');

      // 2. Concise R summary + open board reader via keyboard I (desktop) or focus-revealed #b-reader tap (mobile)
      await p.focus('#cv');
      const rCanonical = await readLiveAfter(p, () => p.keyboard.press('r'));
      t.expect(/Valley of Vapors/.test(rCanonical) && /Tufa 5/.test(rCanonical) && /vents 3/.test(rCanonical) && /6 pieces/.test(rCanonical),
        'R summary reports Valley of Vapors goal and supply: ' + rCanonical);
      t.expect(!/Score|Heat|degrees/i.test(rCanonical), 'Trail R summary suppresses Score/Heat: ' + rCanonical);

      // Ctrl+I must pass cleanly to browser (modifier guard)
      const ctrlI = await p.evaluate(() => {
        const ev = new KeyboardEvent('keydown', { key: 'i', ctrlKey: true, bubbles: true, cancelable: true });
        window.dispatchEvent(ev);
        return { prevented: ev.defaultPrevented, open: !!UI.reader };
      });
      t.equal(ctrlI, { prevented: false, open: false }, 'Ctrl+I passes cleanly to browser');

      if (mobile) {
        // Focus-revealed touch accessibility path: focus reveals #b-reader (opacity 1, pointer-events auto), tap opens reader
        await p.focus('#b-reader');
        const focusedBr = await p.evaluate(() => {
          const cs = getComputedStyle($('b-reader'));
          return { opacity: cs.opacity, pe: cs.pointerEvents, active: document.activeElement?.id };
        });
        t.equal(focusedBr, { opacity: '1', pe: 'auto', active: 'b-reader' }, 'mobile focus reveals #b-reader cleanly');
        await p.locator('#b-reader').tap();
      } else {
        await p.keyboard.press('i');
      }
      await p.waitForSelector('#sc-reader.on', { timeout: 3000 });

      const snapCanon = await snapshotReader(p);
      trace.checks.canonical = {
        status: snapCanon.status,
        supply: snapCanon.supply,
        slots: snapCanon.slots,
        nextItems: snapCanon.nextItems,
        rows: snapCanon.rows,
      };
      t.equal([snapCanon.open, snapCanon.cvInert, snapCanon.hudInert, snapCanon.activeId],
        [true, true, true, 'reader-close'], 'board reader opens modal, inerts board/HUD, focuses close');
      t.expect(!/Score|Heat|degrees/i.test(snapCanon.status + ' ' + snapCanon.supply), 'Trail board reader suppresses Score/Heat');
      t.expect(/5 tufa stones.*3 vents.*12 glazed tiles.*61 empty cells/i.test(snapCanon.status),
        'status reports exact cell-class breakdown: ' + snapCanon.status);
      t.expect(/6 pieces left \(3 in tray, 3 up next\)/i.test(snapCanon.supply),
        'supply reports 6 pieces (3 in tray, 3 up next): ' + snapCanon.supply);
      t.equal([snapCanon.hint, snapCanon.hintsUsed], [null, 0], 'board reader triggers no solver');
      await saveShot(t, 'w5-s5-04-valley-top-disabled');

      // Recover ALL 81 cells from the 9 row strings in #rd-rows and compare to S.board!
      const parsedCanon = parseRowsToBoard(snapCanon.rows);
      t.equal(parsedCanon, normalizeBoardKinds(snapCanon.board), 'all 81 cells of Valley of Vapors recovered exactly from #rd-rows');

      // Verify all 3 tray slots & all 3 visible Up Next entries expose exact ordered oriented silhouettes
      t.expect(
        snapCanon.slots[0].text.includes('3-tile top-right corner, 2 by 2, occupied columns by row 1, 2 / 2') &&
        snapCanon.slots[1].text.includes('5-tile U-shape opening up, 3 by 2, occupied columns by row 1, 3 / 1, 2, 3') &&
        snapCanon.slots[2].text.includes('2-tall vertical bar, occupied columns by row 1 / 1'),
        'tray slots expose exact oriented silhouettes: ' + JSON.stringify(snapCanon.slots.map(s => s.text)));
      t.equal(snapCanon.nextItems.length, 3, 'all 3 visible Next entries listed');
      t.expect(
        snapCanon.nextItems[0].includes('Next 1: 2-tall vertical bar, occupied columns by row 1 / 1') &&
        snapCanon.nextItems[1].includes('Next 2: 3-tile top-left corner, 2 by 2, occupied columns by row 1, 2 / 1') &&
        snapCanon.nextItems[2].includes('Next 3: 3-wide horizontal bar, occupied columns by row 1, 2, 3'),
        'Up Next exposes exact ordered oriented silhouettes: ' + JSON.stringify(snapCanon.nextItems));

      // Navigate rows 1..9 via Next row / Prev row (tap on mobile, keyboard ArrowDown on desktop) & verify spoken rows
      const spokenRows = [];
      if (mobile) {
        await p.locator('#rd-row-0').tap();
        await p.waitForFunction(() => /Row 1:/.test($('live').textContent), null, { timeout: 3000 });
        spokenRows.push(await p.evaluate(() => $('live').textContent.trim()));
        for (let r = 1; r < 9; r++) {
          const spoken = await readLiveAfter(p, () => p.locator('#rd-row-next').tap());
          spokenRows.push(spoken);
        }
        // Step back once with Prev row -> Row 8 (vent at col 5)
        const backRow = await readLiveAfter(p, () => p.locator('#rd-row-prev').tap());
        t.expect(/Row 8: vent at col 5; empty at/.test(backRow), 'mobile Prev row speaks Row 8 vent coordinate: ' + backRow);
      } else {
        await p.focus('#rd-row-0');
        spokenRows.push(await p.evaluate(() => $('rd-row-0').textContent.trim()));
        for (let r = 1; r < 9; r++) {
          const spoken = await readLiveAfter(p, () => p.keyboard.press('ArrowDown'));
          spokenRows.push(spoken);
        }
        const backRow = await readLiveAfter(p, () => p.keyboard.press('ArrowUp'));
        t.expect(/Row 8: vent at col 5; empty at/.test(backRow), 'desktop ArrowUp speaks Row 8 vent coordinate: ' + backRow);
      }
      t.equal(parseRowsToBoard(spokenRows), normalizeBoardKinds(snapCanon.board),
        'row-by-row spoken navigation recovers all 81 cells exactly');

      // Check WCAG contrast, disabled #rd-confirm styling & >=44px touch targets in BOTH Light and Dark themes + capture visual evidence
      await t.contrastReport({ fail: true, selector: '#sc-reader *', fallbackBg: [242, 239, 232] });
      const disLight = await readConfirmStyle(p);
      trace.checks.confirmDisabledLight = disLight;
      t.equal(
        [disLight.confirm.disabled, disLight.confirm.bg, disLight.confirm.bgImg, disLight.confirm.color, disLight.confirm.borderColor, disLight.confirm.borderStyle, disLight.confirm.boxShadow, disLight.confirm.fontWeight, disLight.confirm.cursor],
        [true, disLight.tokens.disabledBg, 'none', disLight.tokens.disabledText, disLight.tokens.disabledBorder, 'dashed', 'none', '400', 'not-allowed'],
        'Light theme: disabled #rd-confirm uses flat dashed disabled tokens without primary fill or 3D shadow');
      t.equal(
        [disLight.confirm.bg, disLight.confirm.color, disLight.confirm.borderStyle, disLight.confirm.boxShadow],
        [disLight.cancel.bg, disLight.cancel.color, disLight.cancel.borderStyle, disLight.cancel.boxShadow],
        'Light theme: disabled #rd-confirm matches sibling disabled #rd-cancel');
      await saveShot(t, 'w5-s5-04-reader-light');
      const smallBtns = await p.evaluate(() => [...document.querySelectorAll('#sc-reader button')]
        .filter(b => b.getClientRects().length > 0)
        .map(b => { const r = b.getBoundingClientRect(); return { id: b.id, w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; })
        .filter(b => b.w < 44 || b.h < 44));
      t.equal(smallBtns, [], 'every visible #sc-reader control meets >= 44x44 CSS px');
      await t.checkLayout();

      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      await t.contrastReport({ fail: true, selector: '#sc-reader *', fallbackBg: [24, 35, 38] });
      const disDark = await readConfirmStyle(p);
      trace.checks.confirmDisabledDark = disDark;
      t.equal(
        [disDark.confirm.disabled, disDark.confirm.bg, disDark.confirm.bgImg, disDark.confirm.color, disDark.confirm.borderColor, disDark.confirm.borderStyle, disDark.confirm.boxShadow, disDark.confirm.fontWeight, disDark.confirm.cursor],
        [true, disDark.tokens.disabledBg, 'none', disDark.tokens.disabledText, disDark.tokens.disabledBorder, 'dashed', 'none', '400', 'not-allowed'],
        'Dark theme: disabled #rd-confirm uses flat dashed disabled tokens without primary fill or 3D shadow');
      t.equal(
        [disDark.confirm.bg, disDark.confirm.color, disDark.confirm.borderStyle, disDark.confirm.boxShadow],
        [disDark.cancel.bg, disDark.cancel.color, disDark.cancel.borderStyle, disDark.cancel.boxShadow],
        'Dark theme: disabled #rd-confirm matches sibling disabled #rd-cancel');
      await saveShot(t, 'w5-s5-04-reader-dark');
      await t.game('act', 'setting', 'theme', 'light');

      // Compact phone 320x568 with Large text + Android edge guard verification
      if (mobile) {
        const origVp = p.viewportSize();
        try {
          await p.setViewportSize({ width: 320, height: 568 });
          await t.game('act', 'setting', 'bigText', true);
          await p.evaluate(() => { document.documentElement.classList.add('android'); resize(true); });
          await t.waitFrames(2);
          await t.checkLayout();
          const small320 = await p.evaluate(() => [...document.querySelectorAll('#sc-reader button')]
            .filter(b => b.getClientRects().length > 0)
            .map(b => { const r = b.getBoundingClientRect(); return { id: b.id, w: +r.width.toFixed(1), h: +r.height.toFixed(1) }; })
            .filter(b => b.w < 44 || b.h < 44));
          t.equal(small320, [], '320x568 bigText: every visible #sc-reader button >= 44x44 CSS px');
          await saveShot(t, 'w5-s5-04-reader-320-big');
        } finally {
          await p.evaluate(() => { document.documentElement.classList.remove('android'); });
          await t.game('act', 'setting', 'bigText', false);
          await p.setViewportSize(origVp);
          await p.evaluate(() => resize(true));
        }
      }

      // Tab trap inside #sc-reader (never escapes to #cv or #hud)
      if (!mobile) {
        const trapOk = await p.evaluate(() => {
          const list = padControls();
          return list.length >= 15 && list.every(el => $('sc-reader').contains(el));
        });
        t.equal(trapOk, true, '#sc-reader padControls() stays strictly inside #sc-reader');
        // Held repeat of I must close once only (not reopen!)
        const heldI = await p.evaluate(() => {
          const ev0 = new KeyboardEvent('keydown', { key: 'i', repeat: false, bubbles: true, cancelable: true });
          window.dispatchEvent(ev0);
          const after0 = !!UI.reader;
          const ev1 = new KeyboardEvent('keydown', { key: 'i', repeat: true, bubbles: true, cancelable: true });
          window.dispatchEvent(ev1);
          return { after0, after1: !!UI.reader, repPrevented: ev1.defaultPrevented, focusId: document.activeElement?.id };
        });
        t.equal(heldI, { after0: false, after1: false, repPrevented: true, focusId: 'cv' }, 'held I closes once and returns focus to #cv');
        await p.keyboard.press('i');
        await p.waitForSelector('#sc-reader.on', { timeout: 3000 });
      }

      // 3. Controlled copy #1: reverse the visible forecast [i3h, c3a, i2v] -> both reader and R MUST distinguish order!
      await p.evaluate(() => { S.queue = ['i3h', 'c3a', 'i2v']; renderBoardReader(); });
      const snapRev = await snapshotReader(p);
      const rRev = await p.evaluate(() => boardSummary());
      trace.checks.reversedForecast = { nextItems: snapRev.nextItems, rSummaryDiffers: rRev !== rCanonical };
      t.expect(snapRev.nextItems[0] !== snapCanon.nextItems[0] && snapRev.nextItems[2] !== snapCanon.nextItems[2],
        'reversed forecast changes Next 1 and Next 3 in board reader');
      t.expect(
        snapRev.nextItems[0].includes('Next 1: 3-wide horizontal bar') &&
        snapRev.nextItems[1].includes('Next 2: 3-tile top-left corner') &&
        snapRev.nextItems[2].includes('Next 3: 2-tall vertical bar'),
        'reversed forecast order matches [i3h, c3a, i2v]: ' + JSON.stringify(snapRev.nextItems));
      t.expect(rRev !== rCanonical, 'concise R summary also distinguishes reversed forecast');
      // Restore canonical queue
      await p.evaluate(() => { S.queue = ['i2v', 'c3a', 'i3h']; renderBoardReader(); });

      // 4. Controlled copy #2: relocate one tufa stone from (4,3) [Row 5 col 4] to (0,0) [Row 1 col 1]
      await p.evaluate(() => { S.board[4 * 9 + 3] = 0; S.board[0] = 7; renderBoardReader(); });
      const snapReloc = await snapshotReader(p);
      const rReloc = await p.evaluate(() => boardSummary());
      trace.checks.relocatedStone = { row1: snapReloc.rows[0], row5: snapReloc.rows[4], rDiffers: rReloc !== rCanonical };
      t.expect(snapReloc.rows[0].includes('stone at col 1') && !snapReloc.rows[4].includes('stone at col 4'),
        'relocated stone updates Row 1 and Row 5 exact coordinates: ' + snapReloc.rows[0] + ' | ' + snapReloc.rows[4]);
      t.equal(parseRowsToBoard(snapReloc.rows), normalizeBoardKinds(snapReloc.board), 'all 81 cells still exact after stone relocation');
      t.expect(rReloc !== rCanonical && rReloc.includes('row 1 column 1'), 'R summary also reflects relocated stone');
      // Restore canonical board
      await p.evaluate(() => { S.board[0] = 0; S.board[4 * 9 + 3] = 7; renderBoardReader(); });

      // 5. Place all 3 pieces of tray 1 through semantic #sc-reader actions -> triggers refill -> then Undo back to start!
      // Select slot 0 (c3b), aim via Next valid spot (V), confirm; repeat for slot 1 (u5a) and slot 2 (i2v).
      const pressBtn = async sel => (mobile ? p.locator(sel).tap() : p.locator(sel).click());
      for (const slotIdx of [0, 1, 2]) {
        await pressBtn(`#rd-slot-${slotIdx}`);
        const afterSel = await snapshotReader(p);
        t.equal(afterSel.slots[slotIdx].pressed, 'true', `slot ${slotIdx + 1} selected via semantic button`);
        t.equal(afterSel.actions.confirmDis, false, `slot ${slotIdx + 1} auto-snaps to valid target for confirm`);
        await pressBtn('#rd-confirm');
      }
      const snapRefill = await snapshotReader(p);
      trace.checks.afterRefill = {
        supply: snapRefill.supply,
        tray: snapRefill.tray,
        queue: snapRefill.queue,
        forecastText: snapRefill.forecastText,
        slots: snapRefill.slots.map(s => s.text),
      };
      t.equal(snapRefill.tray, ['i2v', 'c3a', 'i3h'], 'refill deals visible Next pieces [i2v, c3a, i3h] into tray');
      t.equal(snapRefill.queue, [], 'queue empties after refill');
      t.expect(/3 pieces left \(3 in tray, 0 up next — last tray\)/i.test(snapRefill.supply),
        'supply refreshes after refill: ' + snapRefill.supply);
      t.expect(/Last tray/i.test(snapRefill.forecastText) && snapRefill.nextItems.length === 0,
        'forecast refreshes to Last tray after refill: ' + snapRefill.forecastText);
      t.equal(parseRowsToBoard(snapRefill.rows), normalizeBoardKinds(snapRefill.board),
        'all 81 cells refresh accurately after placement and refill');

      // Undo all 3 moves via #rd-undo -> restores original board, tray, supply, and forecast!
      await pressBtn('#rd-undo');
      const snapUndo1 = await snapshotReader(p);
      t.equal(snapUndo1.queue, ['i2v', 'c3a', 'i3h'], 'first Undo across refill restores Next queue');
      t.equal(snapUndo1.nextItems, snapCanon.nextItems, 'board reader restores exact ordered Up Next after Undo across refill');
      await pressBtn('#rd-undo');
      await pressBtn('#rd-undo');
      const snapUndoAll = await snapshotReader(p);
      trace.checks.afterUndoAll = {
        supply: snapUndoAll.supply,
        nextItems: snapUndoAll.nextItems,
        rowsMatchCanon: JSON.stringify(snapUndoAll.rows) === JSON.stringify(snapCanon.rows),
      };
      t.equal(snapUndoAll.rows, snapCanon.rows, 'Undo restores exact original 81-cell row reports');
      t.equal(snapUndoAll.nextItems, snapCanon.nextItems, 'Undo restores exact original Up Next forecast');
      t.equal(snapUndoAll.supply, snapCanon.supply, 'Undo restores exact original supply readout');
      t.equal(snapUndoAll.tray, ['c3b', 'u5a', 'i2v'], 'Undo restores original tray pieces');

      // Close reader cleanly
      await pressBtn('#reader-done');
      await p.waitForFunction(() => !$('sc-reader').classList.contains('on'), null, { timeout: 3000 });

      // 6. Pause -> Board reader route (mobile & desktop) + multi-tray forecast grouping (Tufa Terrace Trail)
      await t.game('newGame', { mode: 'trail', level: 'tufa-terrace-trail', seed: 321 });
      await t.game('act', 'hideToast');
      await pressBtn('#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 3000 });
      await pressBtn('#b-pause-reader');
      await p.waitForSelector('#sc-reader.on', { timeout: 3000 });
      const snapMulti = await snapshotReader(p);
      t.equal(snapMulti.trayLbls, ['Tray 1', 'Tray 2'], 'Tufa Terrace Trail groups 6 forecast pieces into Tray 1 and Tray 2');
      t.equal(snapMulti.nextItems.length, 6, 'all 6 visible forecast shapes present in order');
      t.equal(parseRowsToBoard(snapMulti.rows), normalizeBoardKinds(snapMulti.board), 'all 81 cells recovered on Tufa Terrace Trail');
      await pressBtn('#reader-close');

      // 7. Non-Trail modes (Classic, Daily Soak, Springs): zero future hidden draws leaked!
      for (const mode of ['classic', 'daily', 'springs']) {
        await t.game('newGame', { mode, seed: 321 });
        await t.game('act', 'hideToast');
        const rngBefore = await p.evaluate(() => S.rng);
        await p.evaluate(() => openBoardReader(cv));
        const snapMode = await snapshotReader(p);
        const rngAfter = await p.evaluate(() => S.rng);
        t.equal(rngAfter, rngBefore, `${mode}: opening board reader never advances S.rng`);
        t.equal(snapMode.nextItems.length, 0, `${mode}: zero hidden future pieces listed`);
        t.expect(/hidden until refill/i.test(snapMode.forecastText), `${mode}: states future trays are hidden until refill`);
        t.equal(parseRowsToBoard(snapMode.rows), normalizeBoardKinds(snapMode.board), `${mode}: all 81 cells recovered`);
        t.equal(snapMode.slots.every(s => s.text.includes('occupied columns by row')), true, `${mode}: current tray slots expose oriented silhouettes`);
        await p.evaluate(() => closeBoardReader(true));
      }

      saveTrace(`w5-s5-04-forecast-parity-${t.viewport}`, trace);
    },
  },
  {
    name: 'W5-S5-04 (group-parity): crossing single identifies row 1 and column 1 with shared cell counted once via V and board reader, free cancel costs nothing, one confirmation clears 17-cell union, plus pool identity check',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const pressBtn = async sel => (mobile ? p.locator(sel).tap() : p.locator(sel).click());
      const trace = { viewport: t.viewport };

      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', false);
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.game('act', 'hideToast');

      const buildCrossing = () => {
        const b = EMPTY();
        for (let c = 1; c < 9; c++) b[c] = 1;       // row 0 cols 1..8
        for (let r = 1; r < 9; r++) b[r * 9] = 2;   // col 0 rows 1..8
        return b;
      };
      await t.game('setState', {
        board: buildCrossing(),
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 480,
        heat: 3,
        groups: 12,
        placed: 40,
        undoLeft: 1,
      });
      await t.waitFrames(2);

      // 1. Select slot 0 (o1) and jump via V (wrapping from (8,8) to first valid spot (0,0)) -> spoken output identifies row 1 & col 1 + 17 unique cells + shared cell counted once!
      await p.focus('#cv');
      await p.keyboard.press('1');
      await p.evaluate(() => { UI.cur = { r: 8, c: 8 }; });
      const vSpoken = await readLiveAfter(p, () => p.keyboard.press('v'));
      const previewState = await p.evaluate(() => {
        const gh = UI.ghost;
        const info = gh ? ghostClearInfo(S.tray[gh.slot].id, gh.r, gh.c) : null;
        return {
          ghost: gh,
          desc: ghostDesc(gh),
          groupIds: info ? info.groups.map(g => g.type + g.i) : [],
          unionLen: info ? info.union.length : 0,
        };
      });
      trace.vPreview = { vSpoken, previewState };
      t.equal([previewState.ghost.r, previewState.ghost.c, previewState.ghost.valid], [0, 0, true], 'V lands on crossing spot (0,0)');
      t.equal(previewState.groupIds, ['row0', 'col0'], 'visual preview identifies row0 and col0');
      t.equal(previewState.unionLen, 17, 'visual preview union is exactly 17 cells');
      t.expect(/Row 1, column 1, valid, clears 2 groups: row 1 and column 1 \(17 unique cells, 1 shared cell counted once\)\./.test(vSpoken),
        'V spoken preview identifies row 1, column 1, 17 unique cells, 1 shared cell counted once: ' + vSpoken);
      t.expect(/Valid spot 1 of 65\./.test(vSpoken), 'V reports exact valid spot index: ' + vSpoken);

      // 2. Open board reader preserving the live crossing aim -> verify reader target & cell detail match!
      if (mobile) {
        await p.focus('#b-reader');
        await p.locator('#b-reader').tap();
      } else {
        await p.keyboard.press('i');
      }
      await p.waitForSelector('#sc-reader.on', { timeout: 3000 });
      const snapCrossing = await snapshotReader(p);
      trace.readerCrossing = {
        target: snapCrossing.target,
        rowInd: snapCrossing.rowInd,
        cell0: snapCrossing.cells[0],
        actions: snapCrossing.actions,
      };
      t.expect(/row 1 and column 1 \(17 unique cells, 1 shared cell counted once\)/.test(snapCrossing.target),
        'board reader target matches crossing group identities & shared cell note: ' + snapCrossing.target);
      t.expect(/Row 1, column 1: empty, aimed, clears in row 1 and column 1\./.test(snapCrossing.cells[0].label),
        'cell (1,1) label identifies aim & clearing groups: ' + snapCrossing.cells[0].label);
      t.equal(snapCrossing.actions.confirmDis, false, 'Confirm placement enabled for valid crossing preview');
      await t.game('act', 'setting', 'theme', 'light');
      await t.waitFrames(2);
      const enLight = await readConfirmStyle(p);
      trace.confirmEnabledLight = enLight;
      t.equal(
        [enLight.confirm.disabled, enLight.confirm.bg, enLight.confirm.color, enLight.confirm.borderStyle, enLight.confirm.fontWeight],
        [false, enLight.tokens.primary, enLight.tokens.onPrimary, 'solid', '700'],
        'Light theme: enabled #rd-confirm renders with primary fill, primary text, solid border, and bold weight');
      t.expect(enLight.confirm.bgImg !== 'none' && enLight.confirm.boxShadow !== 'none',
        'Light theme: enabled #rd-confirm retains primary gradient and raised 3D shadow');
      await saveShot(t, 'w5-s5-04-crossing-reader');

      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      const enDark = await readConfirmStyle(p);
      trace.confirmEnabledDark = enDark;
      t.equal(
        [enDark.confirm.disabled, enDark.confirm.bg, enDark.confirm.color, enDark.confirm.borderStyle, enDark.confirm.fontWeight],
        [false, enDark.tokens.primary, enDark.tokens.onPrimary, 'solid', '700'],
        'Dark theme: enabled #rd-confirm renders with primary fill, primary text, solid border, and bold weight');
      t.expect(enDark.confirm.bgImg !== 'none' && enDark.confirm.boxShadow !== 'none',
        'Dark theme: enabled #rd-confirm retains primary gradient and raised 3D shadow');
      await saveShot(t, 'w5-s5-04-crossing-reader-dark');
      await t.game('act', 'setting', 'theme', 'light');
      await t.waitFrames(2);

      // 3. Cancel via #rd-cancel -> costs NOTHING!
      const beforeCancel = await p.evaluate(() => ({
        filled: S.board.filter(Boolean).length,
        score: S.score,
        groups: S.groups,
        placed: S.placed,
        undoLeft: S.undoLeft,
        tray: S.tray.map(x => x && x.id),
      }));
      await pressBtn('#rd-cancel');
      const afterCancel = await p.evaluate(() => ({
        sel: UI.sel,
        ghost: UI.ghost,
        filled: S.board.filter(Boolean).length,
        score: S.score,
        groups: S.groups,
        placed: S.placed,
        undoLeft: S.undoLeft,
        tray: S.tray.map(x => x && x.id),
        confirmDis: $('rd-confirm').disabled,
        cancelDis: $('rd-cancel').disabled,
      }));
      trace.afterCancel = afterCancel;
      t.equal([afterCancel.sel, afterCancel.ghost, afterCancel.confirmDis, afterCancel.cancelDis],
        [-1, null, true, true], 'cancel clears selection & ghost and disables confirm/cancel');
      const disAfterCancel = await readConfirmStyle(p);
      t.equal(
        [disAfterCancel.confirm.bg, disAfterCancel.confirm.bgImg, disAfterCancel.confirm.color, disAfterCancel.confirm.borderStyle, disAfterCancel.confirm.boxShadow],
        [disAfterCancel.tokens.disabledBg, 'none', disAfterCancel.tokens.disabledText, 'dashed', 'none'],
        'after cancel, #rd-confirm returns immediately to flat dashed disabled styling');
      await saveShot(t, 'w5-s5-04-confirm-disabled-light');
      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      await saveShot(t, 'w5-s5-04-confirm-disabled-dark');
      await t.game('act', 'setting', 'theme', 'light');
      await t.waitFrames(2);
      t.equal(
        { filled: afterCancel.filled, score: afterCancel.score, groups: afterCancel.groups, placed: afterCancel.placed, undoLeft: afterCancel.undoLeft, tray: afterCancel.tray },
        beforeCancel,
        'cancel costs nothing (board, score, groups, placed, undo, tray untouched)');

      // 4. Re-select slot 1, use #rd-next-valid (V semantic button) wrapping from (8,8) -> (0,0), verify preview, then confirm ONCE!
      await pressBtn('#rd-slot-0');
      await p.evaluate(() => { UI.cur = { r: 8, c: 8 }; });
      const btnVSpoken = await readLiveAfter(p, () => pressBtn('#rd-next-valid'));
      t.expect(/Row 1, column 1, valid, clears 2 groups: row 1 and column 1 \(17 unique cells, 1 shared cell counted once\)\./.test(btnVSpoken),
        'reader Next valid spot (V) button reproduces exact crossing preview speech: ' + btnVSpoken);
      await pressBtn('#rd-row-0');
      const cellSpoken = await readLiveAfter(p, () => pressBtn('#rd-cell-0'));
      t.expect(/Row 1, column 1, valid, clears 2 groups: row 1 and column 1 \(17 unique cells, 1 shared cell counted once\)\./.test(cellSpoken),
        'reader cell aim reproduces exact crossing preview speech: ' + cellSpoken);

      await pressBtn('#rd-confirm');
      const afterConfirm = await p.evaluate(() => ({
        filled: S.board.filter(Boolean).length,
        score: S.score,
        groups: S.groups,
        heat: S.heat,
        placed: S.placed,
        slot0: S.tray[0],
        readerOpen: $('sc-reader').classList.contains('on'),
        row1: $('rd-row-0').textContent.trim(),
      }));
      trace.afterConfirm = afterConfirm;
      t.equal([afterConfirm.filled, afterConfirm.score, afterConfirm.groups, afterConfirm.heat, afterConfirm.placed, afterConfirm.slot0],
        [0, 1318, 14, 5, 41, null], 'one confirmation clears the exact 17-cell union (+838 -> 1318, 14 groups, heat 5)');
      t.equal(afterConfirm.row1, 'Row 1: all empty (col 1 to col 9).', 'reader refreshes row 1 to empty after crossing clear');

      // 5. Pool identity check: row 1 + pool 1 with 1 vent at (0,2) -> identifies row 1 and pool 1 (15 unique cells, 3 shared cells counted once)!
      const bPool = EMPTY();
      for (let c = 1; c < 9; c++) bPool[c] = 1;
      bPool[2] = 8; // vent in shared row 1 + pool 1
      for (let r = 1; r <= 2; r++) for (let c = 0; c <= 2; c++) bPool[r * 9 + c] = 3;
      await t.game('setState', {
        board: bPool,
        tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
        score: 0,
        heat: 0,
        groups: 0,
        placed: 0,
        undoLeft: 1,
      });
      await pressBtn('#rd-slot-0');
      await pressBtn('#rd-row-0');
      const poolSpoken = await readLiveAfter(p, () => pressBtn('#rd-cell-0'));
      trace.poolPreview = poolSpoken;
      t.expect(/Row 1, column 1, valid, clears 2 groups, opens 1 vent: row 1 and pool 1 \(15 unique cells, 3 shared cells counted once\)\./.test(poolSpoken),
        'pool + row preview identifies row 1, pool 1, 1 vent, and 15 unique cells (3 shared counted once): ' + poolSpoken);

      await pressBtn('#reader-close');
      saveTrace(`w5-s5-04-group-parity-${t.viewport}`, trace);
    },
  },
];
