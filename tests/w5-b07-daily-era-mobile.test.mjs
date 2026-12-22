// WF-7 Wave 5, Batch W5-B07 — W6-S1-04:
// mobile_daily_surfaces_era_of_day_during_pure_soak:
// On mobile portrait (390x844) launching a fresh Daily Soak game while Pure Soak is
// still eligible, the Era of the Day name (ERAS[S.era].name) appears visibly across all
// active-play surfaces: opening toast (#toast), compact portrait info strip (canvasText),
// infoLine(), Pause modal (#pause-goal), Board Reader (#rd-status), and R boardSummary(),
// alongside Pure Soak status, across all 7 eras (including longest 'Midcentury Vapors')
// with zero text truncation or horizontal overflow.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B07_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-04', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S1-04 mobile_daily_surfaces_era_of_day_during_pure_soak: portrait Daily Soak displays Era of the Day alongside Pure Soak across opening toast, info strip, infoLine, Pause, and Board Reader with zero overflow',
    viewports: ['mobile'],
    async run(t) {
      const p = t.page;
      await p.evaluate(() => { localStorage.clear(); });
      await t.reload();
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'tipsSeen', true);

      // Find one deterministic calendar date in Dec 2026 for each of the 7 ERAS (including longest 'Midcentury Vapors').
      const datesByEra = await p.evaluate(() => {
        const found = {};
        for (let day = 1; day <= 31; day++) {
          const iso = '2026-12-' + String(day).padStart(2, '0');
          const idx = dateSeed(iso) % ERAS.length;
          if (found[idx] === undefined) found[idx] = { iso, name: ERAS[idx].name };
          if (Object.keys(found).length === ERAS.length) break;
        }
        return found;
      });
      t.equal(Object.keys(datesByEra).length, 7, 'located deterministic dates covering all 7 Daily eras');

      for (let ei = 0; ei < 7; ei++) {
        const { iso, name: eraName } = datesByEra[ei];
        await t.game('newGame', { mode: 'daily', date: iso });
        await t.waitFrames(2);

        // 1. Opening toast displays Era of the Day visibly with zero overflow.
        const toastObs = await p.evaluate(() => {
          const el = $('toast');
          const head = el.children[0], line = el.children[1];
          return {
            on: el.classList.contains('on'),
            text: el.textContent,
            head: head ? head.textContent : '',
            line: line ? line.textContent : '',
            headOver: head ? head.scrollWidth - head.clientWidth : 0,
            lineOver: line ? line.scrollWidth - line.clientWidth : 0,
            toastOverX: el.scrollWidth - el.clientWidth,
            toastOverY: el.scrollHeight - el.clientHeight,
            pure: dailyPureEligible(),
          };
        });
        t.equal([toastObs.on, toastObs.pure], [true, true], `${eraName}: fresh Daily starts Pure Soak eligible with visible toast`);
        t.expect(toastObs.text.includes(eraName), `${eraName}: opening toast names Era of the Day -> "${toastObs.text}"`);
        t.expect(toastObs.headOver <= 1 && toastObs.lineOver <= 1 && toastObs.toastOverX <= 1 && toastObs.toastOverY <= 1,
          `${eraName}: opening toast has zero truncation/overflow (${JSON.stringify({ headOver: toastObs.headOver, lineOver: toastObs.lineOver, overX: toastObs.toastOverX, overY: toastObs.toastOverY })})`);
        if (eraName === 'Midcentury Vapors') await saveShot(t, 'daily-mobile-toast-midcentury');

        // 2. Dismiss toast -> inspect portrait info strip & infoLine() while Pure Soak is eligible.
        await t.game('act', 'hideToast');
        await t.waitFrames(2);
        const strip = await p.evaluate(() => {
          const ct = window.__game.act('canvasText');
          const il = window.__game.act('infoLine');
          const sum = boardSummary();
          const r1 = ct.texts.filter(x => x.y >= ct.info.y && x.y <= ct.info.y + ct.info.h * 0.45);
          const r2 = ct.texts.filter(x => x.y > ct.info.y + ct.info.h * 0.45 && x.y < ct.info.y + ct.info.h);
          const r1L = r1.filter(x => x.align === 'left').reduce((m, x) => Math.max(m, x.x + x.width), 0);
          const r1R = r1.find(x => x.align === 'right');
          const r2L = r2.find(x => x.align === 'left');
          const r2R = r2.find(x => x.align === 'right');
          return {
            joined: ct.texts.map(x => x.text).join(' | '),
            minFont: Math.min(...ct.texts.map(x => x.size)),
            r1Clear: r1R ? (r1L <= r1R.x - r1R.width - 4) : false,
            r2Clear: (r2L && r2R) ? (r2L.x + r2L.width <= r2R.x - r2R.width - 4) : false,
            r1RightIn: r1R ? (r1R.x <= ct.info.x + ct.info.w - 10) : false,
            infoLine: il,
            summary: sum,
            infoAbbrev: UI.infoAbbrev,
            sw: document.documentElement.scrollWidth,
            vw: innerWidth,
          };
        });
        t.expect(strip.joined.includes(eraName), `${eraName}: portrait info strip visibly shows Era of the Day -> "${strip.joined}"`);
        t.expect(/Pure(?:\s+Soak)?.*(?:no Hint\/Undo|no aid)/i.test(strip.joined),
          `${eraName}: portrait info strip keeps Pure Soak no-aid cue -> "${strip.joined}"`);
        t.expect(strip.infoLine.includes(eraName), `${eraName}: infoLine() includes Era of the Day -> "${strip.infoLine}"`);
        t.expect(strip.summary.includes(eraName), `${eraName}: R boardSummary() includes Era of the Day -> "${strip.summary}"`);
        t.equal([strip.r1Clear, strip.r2Clear, strip.r1RightIn, strip.infoAbbrev], [true, true, true, false],
          `${eraName}: portrait info strip has zero overlap, zero clipping, and unabbreviated era (${strip.joined})`);
        t.expect(strip.minFont >= 12 && strip.sw <= strip.vw,
          `${eraName}: canvas text >= 12px (${strip.minFont}) and zero page overflow (${strip.sw}/${strip.vw})`);
        if (eraName === 'Midcentury Vapors') await saveShot(t, 'daily-mobile-strip-midcentury');
      }

      // 3. On the longest Era ('Midcentury Vapors'), inspect Pause (#pause-goal) and Board Reader (#rd-status) + Boiling Hold stress.
      const longest = datesByEra[4]; // Midcentury Vapors
      await t.game('newGame', { mode: 'daily', date: longest.iso });
      await t.game('act', 'hideToast');
      // Stress Row 1 with Heat 143F x4 · Hold -> Era of the Day must still remain visible on the strip!
      await t.game('setState', { heat: 12, boilHold: 1 });
      await t.waitFrames(2);
      const boilStrip = await p.evaluate(() => {
        const ct = window.__game.act('canvasText');
        const r1 = ct.texts.filter(x => x.y >= ct.info.y && x.y <= ct.info.y + ct.info.h * 0.45);
        const r2 = ct.texts.filter(x => x.y > ct.info.y + ct.info.h * 0.45 && x.y < ct.info.y + ct.info.h);
        const r1L = r1.filter(x => x.align === 'left').reduce((m, x) => Math.max(m, x.x + x.width), 0);
        const r1R = r1.find(x => x.align === 'right');
        const r2L = r2.find(x => x.align === 'left');
        const r2R = r2.find(x => x.align === 'right');
        return {
          joined: ct.texts.map(x => x.text).join(' | '),
          r1Clear: r1R ? (r1L <= r1R.x - r1R.width - 4) : false,
          r2Clear: (r2L && r2R) ? (r2L.x + r2L.width <= r2R.x - r2R.width - 4) : false,
        };
      });
      t.expect(boilStrip.joined.includes(longest.name) && /Pure(?:\s+Soak)?.*(?:no Hint\/Undo|no aid)/i.test(boilStrip.joined),
        `Boiling Hold stress keeps both ${longest.name} and Pure Soak visible -> "${boilStrip.joined}"`);
      t.equal([boilStrip.r1Clear, boilStrip.r2Clear], [true, true], 'Boiling Hold portrait rows stay collision-free');

      // Pause modal (#pause-goal)
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on #pause-goal', { timeout: 3000 });
      const pauseObs = await p.evaluate(() => {
        const pg = $('pause-goal');
        const pb = document.querySelector('#sc-pause .panel-body') || document.querySelector('#sc-pause .panel');
        return { text: pg.textContent, overX: pb.scrollWidth - pb.clientWidth };
      });
      t.expect(pauseObs.text.includes(longest.name) && /Pure Soak active/i.test(pauseObs.text),
        `#pause-goal displays Era of the Day and Pure Soak active: "${pauseObs.text}"`);
      t.expect(pauseObs.overX <= 1, `#pause-goal zero horizontal overflow (${pauseObs.overX})`);
      await saveShot(t, 'daily-mobile-pause-midcentury');

      // Board Reader (#rd-status) opened from Pause
      await p.click('#b-pause-reader');
      await p.waitForSelector('#sc-reader.on #rd-status', { timeout: 3000 });
      const rdObs = await p.evaluate(() => {
        const st = $('rd-status');
        const pb = document.querySelector('#sc-reader .panel-body');
        return { text: st.textContent, overX: pb.scrollWidth - pb.clientWidth };
      });
      t.expect(rdObs.text.includes(longest.name) && /Pure Soak eligible/i.test(rdObs.text),
        `#rd-status displays Era of the Day and Pure Soak eligible: "${rdObs.text}"`);
      t.expect(rdObs.overX <= 1, `#rd-status zero horizontal overflow (${rdObs.overX})`);
      await saveShot(t, 'daily-mobile-reader-midcentury');
      await p.click('#reader-close');
    },
  },
];
