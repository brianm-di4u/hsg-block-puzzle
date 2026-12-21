// WF-7 Wave 5, Batch W5-B07 — W6-S2-01:
// 1) daily_fallback_tufa_rule_after_skip:
//    After skipping Classic tips (#tip-skip) on a fresh profile and returning to Title,
//    entering Daily Soak for the first time suppresses #tip, pulses the 8 real tufa cells,
//    and displays a visible #toast explaining clearing 8 tufa stones in rows, columns, or
//    pools (+150 sweep bonus) alongside the device-local daily reset note, matching ARIA.
// 2) fourth_tip_early_dismiss_persists_seen:
//    With SAVE.settings.tipsSeen === false, triggering all 4 tips (goal, verb, rule, heat)
//    within < 14 placements and clicking #tip (not #tip-skip) before the 7 s timer expires
//    immediately persists SAVE.settings.tipsSeen === true (and SAVE.hints['tips-done'] === true)
//    so starting a new Classic game does not replay the 4-beat tutorial (UI.tip === null).
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B07_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s2-01', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S2-01 daily_fallback_tufa_rule_after_skip: Daily Soak non-tip entry after Skip tips visibly explains clearing 8 tufa in rows/columns/pools (+150) plus device-local daily reset with zero overflow or board overlap',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => { localStorage.clear(); });
      await t.reload();
      await t.game('act', 'setting', 'motion', 'reduced');

      // Start fresh Classic from Title and click Skip tips (#tip-skip).
      await p.click('#b-classic');
      await p.waitForSelector('#tip.on #tip-skip', { timeout: 4000 });
      await p.click('#tip-skip');
      await p.waitForFunction(() => !$('tip').classList.contains('on'), null, { timeout: 3000 });
      const afterSkip = await p.evaluate(() => ({
        tipsSeen: SAVE.settings.tipsSeen,
        tipsDone: !!SAVE.hints['tips-done'],
        skippedSession: UI.tipsSkippedSession,
      }));
      t.equal(afterSkip, { tipsSeen: true, tipsDone: false, skippedSession: true },
        'Skip tips marks tipsSeen=true while leaving tips-done unset');

      // Return to Title via Pause -> Quit to menu, then launch Daily Soak from Title.
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on #b-quit', { timeout: 4000 });
      await p.click('#b-quit');
      await p.waitForSelector('#sc-title.on [data-mode="daily"]', { timeout: 4000 });
      await p.click('#sc-title [data-mode="daily"]');
      await p.waitForFunction(() => S.scene === 'game' && S.mode === 'daily' && $('toast').classList.contains('on'), null, { timeout: 4000 });
      await p.waitForFunction(() => $('live').textContent.includes('Clear 8 tufa'), null, { timeout: 4000 });
      await t.waitFrames(2);

      const obs = await p.evaluate(() => {
        const el = $('toast');
        const head = el.children[0], line = el.children[1];
        const tr = el.getBoundingClientRect();
        const L = window.__game.layout();
        const b = L.board;
        const bRect = { left: b.x, top: b.y, right: b.x + b.size, bottom: b.y + b.size };
        const tufaCount = S.board.filter(v => v === 7).length;
        const hitBoard = !(tr.right <= bRect.left + 0.5 || tr.left >= bRect.right - 0.5 || tr.bottom <= bRect.top + 0.5 || tr.top >= bRect.bottom - 0.5);
        return {
          tipOn: $('tip').classList.contains('on'),
          toastOn: el.classList.contains('on'),
          headText: head ? head.textContent : '',
          lineText: line ? line.textContent : '',
          fullText: el.textContent,
          aria: el.getAttribute('aria-label') || '',
          live: $('live').textContent || '',
          dateLbl: dayLabel(S.daily),
          modePulse: UI.modePulse ? { mode: UI.modePulse.mode, cells: tufaCount } : null,
          headOver: head ? head.scrollWidth - head.clientWidth : 0,
          lineOver: line ? line.scrollWidth - line.clientWidth : 0,
          toastOverX: el.scrollWidth - el.clientWidth,
          toastOverY: el.scrollHeight - el.clientHeight,
          hitBoard,
          land: L.land,
          infoH: L.info ? L.info.h : 0,
          toastH: tr.height,
        };
      });

      t.equal(obs.tipOn, false, 'Daily Soak suppresses #tip after Classic Skip tips');
      t.equal(obs.toastOn, true, 'Daily Soak shows visible #toast on non-tip entry');
      t.equal(obs.modePulse, { mode: 'daily', cells: 8 }, 'Daily Soak pulses all 8 real tufa stones');
      t.expect(/8 tufa/i.test(obs.fullText), 'visible #toast names 8 tufa: ' + obs.fullText);
      t.expect(/rows/i.test(obs.fullText) && /col/i.test(obs.fullText) && /pools/i.test(obs.fullText),
        'visible #toast explains clearing rows, columns, or pools: ' + obs.fullText);
      t.expect(/\+150/.test(obs.fullText), 'visible #toast includes +150 sweep bonus: ' + obs.fullText);
      t.expect(/device|midnight|daily/i.test(obs.fullText) && obs.fullText.includes(obs.dateLbl),
        'visible #toast preserves device-local daily date note: ' + obs.fullText);
      t.expect(/Clear 8 tufa in rows, columns or pools \(\+150 when all 8 dissolve\)\./.test(obs.aria)
        && obs.aria.includes('Today’s board on this device, ' + obs.dateLbl)
        && obs.aria.includes('midnight'),
        'ARIA label carries complete tufa rule and device-local midnight note: ' + obs.aria);
      t.expect(/Clear 8 tufa stones in rows, columns or pools \(\+150 when all 8 dissolve\)\./.test(obs.live),
        'spoken ARIA cue matches tufa rule and +150 bonus: ' + obs.live);
      t.equal(obs.hitBoard, false, 'opening Daily #toast does not overlap the 9x9 board');
      t.expect(obs.headOver <= 1 && obs.lineOver <= 1 && obs.toastOverX <= 1 && obs.toastOverY <= 1,
        `zero #toast truncation or overflow (headOver=${obs.headOver}, lineOver=${obs.lineOver}, overX=${obs.toastOverX}, overY=${obs.toastOverY})`);
      if (!obs.land) {
        t.expect(obs.toastH <= obs.infoH + 1, `portrait #toast stays clamped inside --info-h (${obs.toastH.toFixed(1)} <= ${obs.infoH})`);
      }
      await saveShot(t, 'daily-fallback-after-skip');
    },
  },
  {
    name: 'W6-S2-01 fourth_tip_early_dismiss_persists_seen: clicking #tip on beat 4 (<14 placements) immediately persists tipsSeen and prevents tutorial replay on next Classic game',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => { localStorage.clear(); });
      await t.reload();
      await t.game('act', 'setting', 'motion', 'reduced');

      // Start fresh Classic with SAVE.settings.tipsSeen === false.
      await p.click('#b-classic');
      await p.waitForSelector('#tip.on', { timeout: 4000 });
      t.equal((await t.game('act', 'tips')).cur, 'goal', 'beat 1 starts on goal tip');

      // Beat 2: picking a piece advances goal -> verb.
      await p.evaluate(() => { tipPicked(); });
      t.equal((await t.game('act', 'tips')).cur, 'verb', 'beat 2 advances to verb tip');

      // Dismissing an earlier beat (beat 2, shown.size === 2) must NOT prematurely end tips.
      await p.click('#tip-text');
      const afterEarly = await p.evaluate(() => ({
        tips: window.__game.act('tips'),
        savedSeen: JSON.parse(localStorage.getItem(STORE_KEY) || '{}')?.settings?.tipsSeen,
      }));
      t.equal([afterEarly.tips.on, afterEarly.tips.cur, afterEarly.tips.seen], [true, null, false],
        'dismissing beat 2 keeps tutorial active and tipsSeen=false');
      t.equal(afterEarly.savedSeen, false, 'persisted tipsSeen stays false after dismissing beat 2');

      // Beat 3 (rule) & Beat 4 (heat) triggered within < 14 placements (placed = 3).
      const EMPTY = new Array(81).fill(0);
      await t.game('act', 'place', 0, 0, 0); // placed 1
      await t.game('act', 'place', 1, 2, 0); // placed 2 -> triggers 'rule' (shown.size = 3)
      const atBeat3 = await t.game('act', 'tips');
      t.equal([atBeat3.cur, atBeat3.shown.length], ['rule', 3], 'beat 3 triggers rule tip (3 shown)');

      // Set up row 0 with 8 filled cells so placing o1 at (0,8) clears a row and triggers beat 4 ('heat').
      const bClear = EMPTY.slice();
      for (let c = 0; c < 8; c++) bClear[c] = 1;
      bClear[80] = 1;
      await t.game('setState', { board: bClear, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }] });
      await t.game('act', 'place', 0, 0, 8); // placed 3 -> clears row 0 -> triggers 'heat' (shown.size = 4)
      await p.waitForFunction(() => UI.tip && UI.tip.cur === 'heat' && $('tip').classList.contains('on'), null, { timeout: 3000 });
      const atBeat4 = await p.evaluate(() => ({
        tips: window.__game.act('tips'),
        placed: UI.tip.placed,
        shown: [...UI.tip.shown],
      }));
      t.equal(atBeat4.tips.cur, 'heat', 'beat 4 shows heat tip');
      t.equal(atBeat4.shown.length, 4, 'all 4 tutorial tips have been shown');
      t.expect(atBeat4.placed < 14, 'still well below 14 placements (' + atBeat4.placed + ')');
      t.equal(atBeat4.tips.seen, false, 'tipsSeen is still false while beat 4 is open');

      // Click #tip pill (specifically #tip-text, NOT #tip-skip) to dismiss beat 4 early.
      await p.click('#tip-text');
      await p.waitForFunction(() => !$('tip').classList.contains('on'), null, { timeout: 3000 });

      const afterBeat4 = await p.evaluate(() => ({
        tips: window.__game.act('tips'),
        tipsDone: !!SAVE.hints['tips-done'],
        skippedSession: UI.tipsSkippedSession,
        storedSeen: JSON.parse(localStorage.getItem(STORE_KEY) || '{}')?.settings?.tipsSeen,
        storedDone: !!JSON.parse(localStorage.getItem(STORE_KEY) || '{}')?.hints?.['tips-done'],
      }));
      t.equal(afterBeat4.tips.seen, true, 'SAVE.settings.tipsSeen becomes true immediately on dismissing beat 4');
      t.equal(afterBeat4.tips.on, false, 'UI.tip ends cleanly upon dismissing beat 4');
      t.equal(afterBeat4.storedSeen, true, 'tipsSeen=true persisted to localStorage');
      t.equal([afterBeat4.tipsDone, afterBeat4.storedDone, afterBeat4.skippedSession], [true, true, false],
        'early dismissal of beat 4 records natural completion (tips-done=true, not skipped)');

      // Starting a new Classic game must NOT replay the 4-beat tutorial (UI.tip stays null).
      await t.game('newGame', { mode: 'classic', seed: 11 });
      await t.waitFrames(2);
      const nextClassic = await p.evaluate(() => ({
        tipObj: UI.tip,
        tipOn: $('tip').classList.contains('on'),
        tips: window.__game.act('tips'),
      }));
      t.equal(nextClassic.tipObj, null, 'UI.tip stays null on next Classic start');
      t.equal(nextClassic.tipOn, false, '#tip does not reappear on next Classic start');
      t.equal(nextClassic.tips.seen, true, 'tipsSeen remains true on next Classic start');
    },
  },
];
