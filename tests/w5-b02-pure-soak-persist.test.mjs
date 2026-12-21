// WF-7 Wave 5, Batch W5-B02 — W6-S3-04:
// Daily Soak Pure Soak badge persists in v1-compatible monotonic SAVE.daily.pure,
// renders on the 30-day calendar, #rec-cal-detail, and Records stats (incl. 320x568 bigText Light & Dark),
// and retracts cleanly on Post-Loss Undo when the run refinishes with Undo/Hint.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B02_OUT || '';
const KEY = 'hs-thermal-blocks-v1';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s3-04', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function blockedCheckerBoard() {
  const b = new Array(81).fill(0);
  for (let r = 0; r < 9; r++) {
    for (let c = 0; c < 9; c++) {
      b[r * 9 + c] = (r + c) % 2 === 1 ? 1 : 0;
    }
  }
  return b;
}

export const tests = [
  {
    name: 'W6-S3-04 (w6_s3_04_pure_soak_persists_in_records): unaided Daily Soak completion persists SAVE.daily.pure across reload, marks today on 30-day calendar, updates #rec-cal-detail and Pure Soaks earned row, and fits 320x568 bigText Light & Dark',
    async run(t) {
      const p = t.page;
      const origVp = t.viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      try {
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
        });

        const today = await p.evaluate(() => todayStr());
        await t.game('newGame', { mode: 'daily', date: today });
        await t.game('setState', {
          board: blockedCheckerBoard(),
          tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
          score: 1240,
          placed: 18,
          groups: 4,
          heat: 5,
          bestHeat: 5,
          undosUsed: 0,
          hintsUsed: 0,
          undoLeft: 1,
          undoStack: [],
        });

        // Finish today's Daily Soak unaided (S.placed > 0, hintsUsed = 0, undosUsed = 0) -> #sc-over shows Pure Soak badge!
        const pl = await t.game('act', 'place', 0, 0, 0);
        t.equal([pl.ok, (await t.state()).over], [true, true], 'unaided Daily move ends the run');
        await p.waitForSelector('#sc-over.on', { timeout: 5000 });
        t.expect(/Pure Soak \(no undo or hint\)/.test(await p.textContent('#ov-stats')),
          'Game Over displays Pure Soak badge before exit');

        // Close Game Over to Menu (declining Undo -> irreversible commit!), reload the page, and open Records!
        await p.click('#b-menu1');
        await p.waitForSelector('#sc-title.on', { timeout: 4000 });
        await t.reload();
        await t.game('scene', 'records');
        await t.waitFrames(2);

        // Click today's square on the 30-day calendar and verify SAVE.daily.pure + marker + detail + stat row!
        const todaySel = '#rec-cal button[data-day="' + today + '"]';
        await p.locator(todaySel).scrollIntoViewIfNeeded();
        await p.click(todaySel);
        await t.waitFrames(2);

        const rec = await p.evaluate(([k, day]) => {
          const raw = JSON.parse(localStorage.getItem(k));
          const btn = document.querySelector('#rec-cal button[data-day="' + day + '"]');
          const rows = Object.fromEntries([...document.querySelectorAll('#rec-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]));
          const r = btn?.getBoundingClientRect();
          return {
            memPure: (SAVE.daily.pure || []).slice(),
            storedPure: (raw.daily.pure || []).slice(),
            hasOn: !!btn?.classList.contains('on'),
            hasPure: !!btn?.classList.contains('pure'),
            mark: btn?.querySelector('.cal-mark')?.textContent || '',
            aria: btn?.getAttribute('aria-label') || '',
            calAria: $('rec-cal')?.getAttribute('aria-label') || '',
            detail: $('rec-cal-detail')?.textContent.trim() || '',
            pureRow: rows['Pure Soaks earned'],
            sw: btn?.scrollWidth || 0,
            cw: btn?.clientWidth || 0,
            w: r?.width || 0,
            h: r?.height || 0,
          };
        }, [KEY, today]);

        t.equal([rec.memPure, rec.storedPure], [[today], [today]],
          'SAVE.daily.pure persists today ISO date across reload');
        t.equal([rec.hasOn, rec.hasPure], [true, true],
          'today calendar square carries .on and .pure markers');
        t.expect(rec.mark.includes('★') && rec.mark.includes('✓'),
          'non-color-only Pure Soak calendar marker present: ' + rec.mark);
        t.expect(/Pure Soak/i.test(rec.aria) && /1 of the last 30/i.test(rec.calAria) && /1 Pure Soak/i.test(rec.calAria),
          'calendar & day aria-labels expose Pure Soak: ' + JSON.stringify([rec.aria, rec.calAria]));
        t.expect(/Pure Soak earned/i.test(rec.detail),
          '#rec-cal-detail explicitly notes Pure Soak earned: ' + rec.detail);
        t.equal(rec.pureRow, '1', 'Records stat row reports Pure Soaks earned: 1');
        t.expect(rec.w >= 44 && rec.h >= 44 && rec.sw <= rec.cw + 1,
          'today calendar cell keeps >=44px target and zero horizontal clip: ' + JSON.stringify(rec));
        await saveShot(t, 'records-pure-soak-light');

        // Verify 320x568 bigText + Dark theme calendar fit and contrast on mobile!
        if (t.viewport === 'mobile') {
          await p.setViewportSize({ width: 320, height: 568 });
          await p.evaluate(() => { setSetting('bigText', true); setSetting('theme', 'dark'); });
          await t.waitFrames(2);
          await p.locator(todaySel).scrollIntoViewIfNeeded();
          await t.waitFrames(2);
          const fit320 = await p.evaluate(day => {
            const btn = document.querySelector('#rec-cal button[data-day="' + day + '"]');
            const cal = $('rec-cal');
            return {
              btnSw: btn.scrollWidth, btnCw: btn.clientWidth,
              calSw: cal.scrollWidth, calCw: cal.clientWidth,
              w: btn.getBoundingClientRect().width,
              h: btn.getBoundingClientRect().height,
            };
          }, today);
          t.expect(fit320.btnSw <= fit320.btnCw + 1 && fit320.calSw <= fit320.calCw + 1 && fit320.w >= 44 && fit320.h >= 44,
            '320x568 bigText Dark calendar keeps >=44px cells with zero clip: ' + JSON.stringify(fit320));
          await saveShot(t, 'records-pure-soak-320-big-dark');
        }
      } finally {
        await p.evaluate(() => { setSetting('bigText', false); setSetting('theme', 'system'); });
        await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W6-S3-04 (w6_s3_04_pure_soak_retracted_on_post_loss_undo): unaided Daily reversible loss followed by Post-Loss Undo and aided refinish leaves today absent from SAVE.daily.pure and omits Pure Soak on #sc-over and Records',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      const today = await p.evaluate(() => todayStr());
      await t.game('newGame', { mode: 'daily', date: today });
      await t.game('setState', {
        board: blockedCheckerBoard(),
        tray: [{ id: 'o1' }, { id: 'o9' }, { id: 'o9' }],
        score: 980,
        placed: 14,
        groups: 3,
        heat: 3,
        bestHeat: 3,
        undosUsed: 0,
        hintsUsed: 0,
        undoLeft: 1,
        undoStack: [],
      });

      // Reversible unaided Daily finish -> shows Pure Soak on #sc-over, while SAVE.daily.pure stays empty pending commit!
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      const firstOver = await p.evaluate(k => ({
        ovStats: $('ov-stats').textContent,
        memPure: (SAVE.daily.pure || []).slice(),
        storedPure: (JSON.parse(localStorage.getItem(k)).daily.pure || []).slice(),
      }), KEY);
      t.expect(/Pure Soak \(no undo or hint\)/.test(firstOver.ovStats),
        'first reversible Game Over displays Pure Soak badge');
      t.equal([firstOver.memPure, firstOver.storedPure], [[], []],
        'reversible Game Over does not prematurely commit SAVE.daily.pure');

      // Invoke Post-Loss Undo from Game Over -> undosUsed becomes 1 (Pure Soak forfeited!), undoLeft becomes 0!
      await p.click('#b-ovundo');
      await p.waitForFunction(() => window.__game.getState().scene === 'game' && !window.__game.getState().over, null, { timeout: 5000 });
      const afterUndo = await p.evaluate(k => ({
        undosUsed: S.undosUsed,
        undoLeft: S.undoLeft,
        pureEligible: dailyPureEligible(),
        memPure: (SAVE.daily.pure || []).slice(),
        storedPure: (JSON.parse(localStorage.getItem(k)).daily.pure || []).slice(),
      }), KEY);
      t.equal(afterUndo, { undosUsed: 1, undoLeft: 0, pureEligible: false, memPure: [], storedPure: [] },
        'Post-Loss Undo forfeits Pure Soak and leaves SAVE.daily.pure empty');

      // Refinish the run (now with undosUsed = 1, undoLeft = 0 -> irreversible commit!)
      await t.game('act', 'place', 0, 0, 0);
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      const secondOver = await p.evaluate(([k, day]) => {
        const raw = JSON.parse(localStorage.getItem(k));
        return {
          ovStats: $('ov-stats').textContent,
          played: raw.daily.played.slice(),
          memPure: (SAVE.daily.pure || []).slice(),
          storedPure: (raw.daily.pure || []).slice(),
          best: raw.best.daily[day] || 0,
        };
      }, [KEY, today]);
      t.expect(!/Pure Soak/.test(secondOver.ovStats),
        'aided refinish Game Over no longer displays Pure Soak badge: ' + secondOver.ovStats);
      t.equal(secondOver.played, [today], 'today is recorded in SAVE.daily.played on irreversible refinish');
      t.equal([secondOver.memPure, secondOver.storedPure], [[], []],
        'today remains absent from SAVE.daily.pure after aided refinish');
      t.equal(secondOver.best, 981, 'today best score still persisted normally');

      // Reload and verify Records shows today completed WITHOUT Pure Soak marker or Pure Soak earned text!
      await t.reload();
      await t.game('scene', 'records');
      const rec = await p.evaluate(day => {
        const btn = document.querySelector('#rec-cal button[data-day="' + day + '"]');
        const rows = Object.fromEntries([...document.querySelectorAll('#rec-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]));
        return {
          hasOn: !!btn?.classList.contains('on'),
          hasPure: !!btn?.classList.contains('pure'),
          mark: btn?.querySelector('.cal-mark')?.textContent || '',
          detail: $('rec-cal-detail')?.textContent.trim() || '',
          pureRow: rows['Pure Soaks earned'],
        };
      }, today);
      t.equal([rec.hasOn, rec.hasPure, rec.mark, rec.pureRow], [true, false, '✓', '0'],
        'Records shows ordinary completion checkmark without Pure Soak marker after reload');
      t.expect(!/Pure Soak/i.test(rec.detail), '#rec-cal-detail does not claim Pure Soak after aided refinish: ' + rec.detail);
    },
  },
];
