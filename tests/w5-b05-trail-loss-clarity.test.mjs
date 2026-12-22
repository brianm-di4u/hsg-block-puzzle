// WF-7 Wave 5, Batch W5-B05 — W6-S1-03 (trail_loss_deduplicated_and_clue_terminology_consistent):
// On Spring Trail:
// - Pause #pause-goal and Game Over #ov-tip both use "Clue:" (never "Hint:").
// - #ov-hero remains visible below #ov-trail-goal/#ov-recovery (CD-WF2-14 / CD-WF6-10) with clean
//   solid framing in Light & Dark themes, strips Classic "Preview painting" tag & lightbox routing,
//   and cleanly restores interactive postcard preview on subsequent Classic/Daily/Springs results.
// - Remaining goal, pieces left, and undo star cost appear cleanly once (no 4x repetition).
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B05_OUT || '';

function checkerBoard() {
  const b = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-03', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S1-03 trail_loss_deduplicated_and_clue_terminology_consistent: Clue: unified across Pause & Over, Trail #ov-hero visible without Classic Preview/lightbox, deduplicated goal/undo copy, and Classic hero restores cleanly',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      // 1. Open Spring Trail display-spring (era 3 = Roaring Spa Town, locked in Classic on fresh save eraMax=0).
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      const hintLine = 'Fill the gap in the bottom row to open the vent.';

      // Check Pause #pause-goal uses "Clue:" and never "Hint:".
      await t.game('act', 'pause');
      const pauseGoal = (await p.textContent('#pause-goal') || '').trim();
      t.expect(pauseGoal.includes('Clue: ' + hintLine), 'Pause #pause-goal prefixes authored clue with "Clue:": ' + pauseGoal);
      t.expect(!/\bHint:\s/.test(pauseGoal), 'Pause #pause-goal never uses legacy "Hint:" prefix: ' + pauseGoal);
      await p.click('#b-resume');
      await p.waitForFunction(() => S.scene === 'game', null, { timeout: 4000 });

      const inspectTrailOver = async (kind) => {
        const snap = await p.evaluate(() => {
          const hero = $('ov-hero');
          const tag = hero.querySelector('.ov-hero-tag');
          const tagCs = tag ? getComputedStyle(tag) : null;
          const heroCs = getComputedStyle(hero);
          const metricR = $('ov-trail-goal').getBoundingClientRect();
          const recR = $('ov-recovery').getBoundingClientRect();
          const heroR = hero.getBoundingClientRect();
          const pb = document.querySelector('#sc-over .panel-body');
          const statsRows = [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling?.textContent?.trim() || '']);
          const vis = $('sc-over').innerText;
          // Attempt programmatic click & dispatch on #ov-hero to prove lightbox cannot open on Trail loss
          hero.click();
          hero.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }));
          const lbOpened = $('sc-lightbox').classList.contains('on');
          return {
            title: $('ov-title').textContent.trim(),
            sub: $('ov-sub').textContent.trim(),
            goal: $('ov-trail-goal').textContent.trim(),
            rec: $('ov-recovery').textContent.trim(),
            tip: $('ov-tip').textContent.trim(),
            statsRows,
            vis,
            heroOn: hero.classList.contains('on') && heroCs.display !== 'none',
            heroDisabled: hero.disabled,
            heroBorderStyle: heroCs.borderTopStyle,
            heroCursor: heroCs.cursor,
            heroTop: heroR.top,
            heroHeight: heroR.height,
            metricBottom: metricR.bottom,
            recBottom: recR.bottom,
            tagVisible: !!(tag && !tag.hidden && tagCs && tagCs.display !== 'none'),
            tagText: tag ? tag.textContent.trim() : '',
            lbOpened,
            eraMax: SAVE.eraMax,
            sw: document.documentElement.scrollWidth,
            vw: innerWidth,
            pbSw: pb.scrollWidth,
            pbCw: pb.clientWidth,
          };
        });

        t.equal(snap.title, kind === 'exhausted' ? 'Out of pieces' : 'No room left', `${kind}: exact cause title`);
        t.expect(snap.tip.includes('Clue: ' + hintLine), `${kind}: #ov-tip uses "Clue:" prefix ("${snap.tip}")`);
        t.expect(!/\bHint:\s/.test(snap.tip), `${kind}: #ov-tip never uses "Hint:" ("${snap.tip}")`);

        // Locked CD-WF2-14 / CD-WF6-10: #ov-hero stays visible below metric & recovery without Classic Preview or lightbox!
        t.equal(snap.heroOn, true, `${kind}: #ov-hero stays visible on Trail loss (CD-WF2-14 / CD-WF6-10)`);
        t.expect(snap.heroTop >= snap.metricBottom - 1 && snap.heroTop >= snap.recBottom - 1,
          `${kind}: #ov-hero sits below #ov-trail-goal & #ov-recovery (heroTop=${Math.round(snap.heroTop)} >= metricBottom=${Math.round(snap.metricBottom)})`);
        t.equal(snap.heroDisabled, true, `${kind}: Trail #ov-hero is non-interactive (disabled)`);
        t.equal(snap.heroBorderStyle, 'solid', `${kind}: static #ov-hero keeps solid brass frame (never dashed disabled style)`);
        t.equal(snap.heroCursor, 'default', `${kind}: static #ov-hero uses default cursor`);
        t.equal(snap.tagVisible, false, `${kind}: Classic "Preview painting" pill is hidden on Trail loss`);
        t.expect(!/Preview painting|View postcard|Reach 800/i.test(snap.vis),
          `${kind}: Trail loss exposes zero Classic preview prompt text`);
        t.equal(snap.lbOpened, false, `${kind}: clicking Trail #ov-hero never opens Classic era lightbox`);
        t.equal(snap.eraMax, 0, `${kind}: SAVE.eraMax remains 0`);

        // Deduplication: remaining goal and undo star cost appear cleanly once (never 4x across sub/goal/rec/stats).
        const goalMentions = (snap.vis.match(/1 vent left/gi) || []).length;
        t.equal(goalMentions, 1, `${kind}: "1 vent left" appears once (got ${goalMentions} in ${JSON.stringify([snap.sub, snap.goal, snap.rec, snap.statsRows])})`);
        t.expect(!/vent|star|undo|piece/i.test(snap.sub),
          `${kind}: #ov-sub identifies stop cleanly without repeating goal/undo ("${snap.sub}")`);
        t.expect(/1 vent left/i.test(snap.goal) && !/undo|★|star/i.test(snap.goal),
          `${kind}: #ov-trail-goal states remaining goal cleanly without repeating undo star cost ("${snap.goal}")`);
        if (kind === 'blocked') {
          t.expect(/2 pieces left/i.test(snap.goal), `${kind}: #ov-trail-goal includes blocked pieces count ("${snap.goal}")`);
          const pcsMentions = (snap.vis.match(/2 pieces left/gi) || []).length;
          t.equal(pcsMentions, 1, `${kind}: "2 pieces left" appears once (got ${pcsMentions})`);
        }
        t.expect(/2★/.test(snap.rec), `${kind}: #ov-recovery states undo star cost once ("${snap.rec}")`);
        const rowKeys = snap.statsRows.map(([k]) => k);
        t.expect(!rowKeys.includes('Remaining goal') && !rowKeys.includes('Pieces left') && !rowKeys.includes('Undo star stake'),
          `${kind}: #ov-stats omits duplicated goal/pieces/undo-stake rows (${JSON.stringify(rowKeys)})`);
        t.expect(rowKeys.includes('Pieces placed') && rowKeys.includes('Groups cleared'),
          `${kind}: #ov-stats retains Pieces placed and Groups cleared`);
        t.expect(snap.sw <= snap.vw + 1 && snap.pbSw <= snap.pbCw + 1.5, `${kind}: zero horizontal overflow`);
      };

      // 2. Exhausted-supply loss on Display Spring
      for (const [k, r, c] of [[0, 0, 0], [1, 0, 4], [2, 0, 8]]) {
        t.equal((await t.game('act', 'place', k, r, c)).ok, true, `exhausted slot ${k}`);
      }
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await t.waitFrames(2);
      await inspectTrailOver('exhausted');
      await saveShot(t, 'w5-b05-trail-loss-exhausted-light');

      // Also verify Dark theme static #ov-hero border style (STANDARDS.md ruling 11).
      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      const darkHeroStyle = await p.evaluate(() => ({
        borderStyle: getComputedStyle($('ov-hero')).borderTopStyle,
        cursor: getComputedStyle($('ov-hero')).cursor,
      }));
      t.equal(darkHeroStyle, { borderStyle: 'solid', cursor: 'default' }, 'dark theme static #ov-hero keeps solid frame and default cursor');
      await saveShot(t, 'w5-b05-trail-loss-exhausted-dark');
      await t.game('act', 'setting', 'theme', 'light');

      // 3. Blocked-board loss on Display Spring
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      const b = checkerBoard();
      b[8 * 9 + 4] = 8;
      b[1] = 0;
      await t.game('setState', {
        board: b,
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i3h' }],
        queue: [], goal: 'vents', undosUsed: 0, undoStack: [], over: false, won: false,
      });
      t.equal((await t.game('act', 'place', 0, 0, 1)).ok, true, 'blocked o1 placement');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await t.waitFrames(2);
      await inspectTrailOver('blocked');
      await saveShot(t, 'w5-b05-trail-loss-blocked-light');

      // 4. Subsequent Classic loss cleanly restores interactive #ov-hero and Lightbox routing!
      await t.game('newGame', { mode: 'classic', seed: 8 });
      await t.game('setState', {
        board: checkerBoard(),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        score: 900, ptsPlace: 200, ptsClear: 700, groups: 12, placed: 40, undoLeft: 1,
      });
      t.equal((await t.game('act', 'place', 0, 0, 1)).ok, true, 'classic o1 placement');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      await t.waitFrames(2);
      const classicHero = await p.evaluate(() => ({
        disabled: $('ov-hero').disabled,
        tagVisible: !$('ov-hero').querySelector('.ov-hero-tag').hidden && getComputedStyle($('ov-hero').querySelector('.ov-hero-tag')).display !== 'none',
        tagTxt: $('ov-hero-txt').textContent.trim(),
      }));
      t.equal([classicHero.disabled, classicHero.tagVisible], [false, true],
        'Classic loss restores enabled #ov-hero and visible postcard tag');
      await p.click('#ov-hero');
      await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
      t.equal(await p.textContent('#lb-title'), 'Roaring Spa Town', 'Classic #ov-hero still opens Era Postcard Lightbox');
      await p.keyboard.press('Escape');
    },
  },
];
