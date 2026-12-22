// WF-7 Wave 5, Batch W5-B07 — W6-S2-02:
// records_jump_pills_and_unread_route:
// Earning a lifetime goal ('First Soak') marks Title #b-records with '1/12' and .unread.
// Clicking unread #b-records on desktop (1280x800) and mobile (390x844) routes directly to
// #rec-goals-h and reveals the earned goal inside the visible .panel-body viewport.
// Returning to Title clears .unread; reopening #b-records lands at scrollTop === 0 with all
// sections present in DOM (no display:none tabs per CD-WF5-01), and clicking the section
// jump pills (Aquifer, Stats, Recent, Calendar, Goals) scrolls each target into view cleanly
// with >= 44px touch targets and zero horizontal overflow.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B07_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s2-02', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function measureRecordsView(p) {
  return p.evaluate(() => {
    const pb = document.querySelector('#sc-records .panel-body');
    const pr = pb.getBoundingClientRect();
    const box = id => {
      const el = $(id);
      if (!el) return { vis: false, inView: false, intersects: false, top: 0, bottom: 0 };
      const r = el.getBoundingClientRect();
      const vis = getComputedStyle(el).display !== 'none' && !el.hidden;
      const inView = r.top >= pr.top - 2 && r.bottom <= pr.bottom + 2;
      const intersects = r.bottom > pr.top + 4 && r.top < pr.bottom - 4;
      return { vis, inView, intersects, top: Math.round(r.top), bottom: Math.round(r.bottom) };
    };
    const firstGot = document.querySelector('#rec-goals li.got');
    const fgr = firstGot ? firstGot.getBoundingClientRect() : null;
    const jumps = [...document.querySelectorAll('#rec-jumps button')].map(b => {
      const r = b.getBoundingClientRect();
      return { target: b.dataset.jump, text: b.textContent.trim(), w: Math.round(r.width), h: Math.round(r.height) };
    });
    return {
      scrollTop: Math.round(pb.scrollTop),
      scrollHeight: pb.scrollHeight,
      clientHeight: pb.clientHeight,
      overX: pb.scrollWidth - pb.clientWidth,
      pbTop: Math.round(pr.top),
      pbBottom: Math.round(pr.bottom),
      jumps,
      sections: {
        aquifer: box('rec-aquifer'),
        stats: box('rec-stats'),
        recent: box('rec-recent-h'),
        daily: box('rec-daily-h'),
        goals: box('rec-goals-h'),
      },
      firstGotInView: fgr ? (fgr.top >= pr.top - 2 && fgr.bottom <= pr.bottom + 2) : false,
      firstGotText: firstGot ? firstGot.textContent : '',
      jumpNavPos: $('rec-jumps') ? getComputedStyle($('rec-jumps')).position : null,
    };
  });
}

export const tests = [
  {
    name: 'W6-S2-02 records_jump_pills_and_unread_route: unread #b-records click routes to #rec-goals-h, read reopen lands at scrollTop 0 with all sections visible, and jump pills scroll cleanly across desktop and mobile',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => { localStorage.clear(); });
      await t.reload();
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'tipsSeen', true);

      // Earn 'First Soak' via an actual Classic clear past undo reach (undoLeft: 0 so goal commits immediately) and return to Title.
      await t.game('newGame', { mode: 'classic', seed: 13 });
      const bClear = new Array(81).fill(0);
      for (let c = 0; c < 8; c++) bClear[c] = 1;
      bClear[80] = 1;
      await t.game('setState', { board: bClear, tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], undoLeft: 0 });
      await t.game('act', 'place', 0, 0, 8);
      await t.game('act', 'pause');
      await p.click('#b-quit');
      await p.waitForSelector('#sc-title.on #b-records', { timeout: 4000 });

      const titleBadge = await p.evaluate(() => ({
        unread: $('b-records').classList.contains('unread'),
        cnt: $('records-cnt').textContent.trim(),
        aria: $('b-records').getAttribute('aria-label') || '',
      }));
      t.equal([titleBadge.unread, titleBadge.cnt], [true, '1/12'],
        'Title #b-records displays 1/12 and class unread after earning First Soak');
      t.expect(/new goal earned/i.test(titleBadge.aria), 'unread #b-records aria-label announces new goal earned');

      // 1. Click unread #b-records -> reveals #rec-goals-h and earned 'First Soak' inside visible .panel-body.
      await p.click('#b-records');
      await p.waitForSelector('#sc-records.on', { timeout: 4000 });
      await t.waitFrames(2);
      const unreadView = await measureRecordsView(p);
      t.expect(unreadView.scrollTop > 0, `unread #b-records click scrolled to Goals (scrollTop=${unreadView.scrollTop})`);
      t.equal(unreadView.sections.goals.inView, true,
        `#rec-goals-h is visible inside .panel-body on unread open (${JSON.stringify(unreadView.sections.goals)}, pb=${unreadView.pbTop}..${unreadView.pbBottom})`);
      t.equal(unreadView.firstGotInView, true, 'earned First Soak goal card is visible inside .panel-body on unread open');
      t.expect(/First Soak/.test(unreadView.firstGotText), 'earned goal is First Soak: ' + unreadView.firstGotText);
      t.equal(unreadView.jumpNavPos, 'static', 'jump pills stay non-sticky inside .panel-body (CD-WF5-01)');
      t.expect(unreadView.overX <= 1, `unread Records has zero horizontal overflow (${unreadView.overX})`);
      await saveShot(t, 'records-unread-goals');

      // 2. Return to Title -> unread cleared -> reopen #b-records -> lands at scrollTop === 0 with all sections in DOM.
      await p.click('#sc-records [data-back]');
      await p.waitForSelector('#sc-title.on #b-records', { timeout: 4000 });
      t.equal(await p.evaluate(() => $('b-records').classList.contains('unread')), false,
        'returning to Title clears .unread on #b-records');

      await p.click('#b-records');
      await p.waitForSelector('#sc-records.on', { timeout: 4000 });
      await t.waitFrames(2);
      const readView = await measureRecordsView(p);
      t.equal(readView.scrollTop, 0, 'reopening read #b-records lands at scrollTop === 0');
      t.expect(Object.values(readView.sections).every(s => s.vis),
        'all Records sections stay present and unhidden in DOM (no display:none tabs): ' + JSON.stringify(readView.sections));
      t.equal(readView.jumps.map(j => j.target), ['rec-aquifer', 'rec-stats', 'rec-recent-h', 'rec-daily-h', 'rec-goals-h'],
        'Records jump pills expose Aquifer, Stats, Recent, Calendar, and Goals');
      t.expect(readView.jumps.some(j => j.target === 'rec-goals-h' && j.text === 'Goals (1/12)'),
        'Goals jump pill shows live tally Goals (1/12): ' + JSON.stringify(readView.jumps));
      t.expect(readView.jumps.every(j => j.h >= 44 && j.w >= 44),
        'every Records jump pill meets >=44px touch target: ' + JSON.stringify(readView.jumps));
      t.expect(readView.overX <= 1, `read Records top has zero horizontal overflow (${readView.overX})`);
      await saveShot(t, 'records-read-top');

      // 3. Click 'Goals' jump pill -> scrolls #rec-goals-h and earned goal into view.
      await p.click('#rec-jump-goals');
      await t.waitFrames(2);
      const jumpedGoals = await measureRecordsView(p);
      t.expect(jumpedGoals.scrollTop > 0, `Goals jump pill scrolls panel-body (scrollTop=${jumpedGoals.scrollTop})`);
      t.equal(jumpedGoals.sections.goals.inView, true, '#rec-goals-h visible after clicking Goals jump pill');
      t.equal(jumpedGoals.firstGotInView, true, 'earned First Soak visible after clicking Goals jump pill');
      await saveShot(t, 'records-jump-goals');

      // 4. Exercise Calendar, Stats, and Aquifer jump pills as well (plus verify programmatic showScene('records') keeps scrollTop=0 per CD-WF5-01).
      await p.click('#rec-jumps [data-jump="rec-aquifer"]');
      await t.waitFrames(1);
      t.equal((await measureRecordsView(p)).scrollTop, 0, 'Aquifer jump pill returns cleanly to scrollTop 0');

      await p.click('#rec-jumps [data-jump="rec-daily-h"]');
      await t.waitFrames(1);
      t.equal((await measureRecordsView(p)).sections.daily.inView, true, 'Calendar jump pill brings #rec-daily-h into view');

      await p.click('#rec-jumps [data-jump="rec-aquifer"]');
      await t.waitFrames(1);
      await p.click('#rec-jumps [data-jump="rec-stats"]');
      await t.waitFrames(1);
      t.equal((await measureRecordsView(p)).sections.stats.intersects, true, 'Stats jump pill brings #rec-stats into view');

      // Verify programmatic showScene('records') never auto-scrolls even when a new unread goal exists (CD-WF5-01).
      await p.evaluate(() => { UI.seenGoals = 0; });
      await t.game('scene', 'records');
      await t.waitFrames(1);
      t.equal((await measureRecordsView(p)).scrollTop, 0, 'programmatic showScene("records") keeps scrollTop === 0 (CD-WF5-01)');
    },
  },
];
