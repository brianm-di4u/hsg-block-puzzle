// W1-S1-02 (+ W1-S2-08, W1-S5-03, W2-S5-02, W6-S1-03, W6-S2-12):
// Borrowed paintings from Display Spring or Daily Soak above eraReached() are labeled
// as Preview in ink and speech with their Classic unlock threshold, never inflate
// unlocked postcard counts or album progress, and restore focus to #ov-hero on exit.
// Reaching the era in Classic flips both viewer and album to the true earned count.
// Water card instructions accurately state finished Classic, Daily Soak and Springs games.

const KEY = 'hs-thermal-blocks-v1';

function doomedBoard() {
  // Checkerboard leaves no 2x1 or 2x2 room after placing o1 at (0,1), and triggers zero clears.
  return Array.from({ length: 81 }, (_, k) => (k % 2 ? 0 : (k % 6) + 1));
}
async function waitSpeech(p) {
  await p.waitForTimeout(90);
  return p.evaluate(() => $('live').textContent.trim());
}

export const tests = [
  {
    name: 'W1-S1-02 tbv-unearned-preview, tbv-earned-preview, tb_rules_preview, tone-preview-earned, sight_preview_count & cohesion-preview: borrowed paintings read as Preview in ink & speech without inflating unlocked count, flip to earned after Classic 800',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';

      // Start fresh with only era 0 (Ancient Valley) earned.
      await p.evaluate(k => {
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        localStorage.setItem(k, JSON.stringify(sv));
      }, KEY);
      await t.reload();

      // 1. Lose Display Spring (Trail stop): W6-S1-03 keeps #ov-hero visible as static scenery without Classic Preview/lightbox.
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      t.equal((await t.game('act', 'place', 0, 0, 0)).ok, true, 'place i3h at 0,0');
      t.equal((await t.game('act', 'place', 1, 2, 0)).ok, true, 'place o4 at 2,0');
      t.equal((await t.game('act', 'place', 2, 4, 0)).ok, true, 'place o1 at 4,0');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });

      const dsHero = await p.evaluate(() => {
        const h = $('ov-hero'), tag = h.querySelector('.ov-hero-tag');
        h.click();
        return {
          on: h.classList.contains('on'),
          disabled: h.disabled,
          tagHidden: !!(tag && tag.hidden),
          lbOn: $('sc-lightbox').classList.contains('on'),
          eraMax: SAVE.eraMax,
        };
      });
      t.equal([dsHero.on, dsHero.disabled, dsHero.tagHidden, dsHero.lbOn, dsHero.eraMax], [true, true, true, false, 0],
        'Display Spring Trail loss keeps static #ov-hero visible with zero Classic Preview prompt or lightbox');

      // 1b. Daily Soak 2026-11-25 (Roaring Spa Town, era 3, threshold 800): verify Preview label, threshold, spoken text, stepping & focus return!
      await t.game('newGame', { mode: 'daily', date: '2026-11-25' });
      await t.game('setState', { board: doomedBoard(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 20, placed: 5, over: false, won: false });
      t.equal((await t.game('act', 'place', 0, 0, 1)).ok, true, 'Daily 2026-11-25 final placement ends game');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });

      const dailyHero = await p.evaluate(() => ({
        era: $('ov-hero').dataset.era,
        tag: document.querySelector('#ov-hero .ov-hero-tag').textContent.trim(),
        aria: $('ov-hero').getAttribute('aria-label') || '',
        eraMax: SAVE.eraMax,
      }));
      t.equal(dailyHero.era, '3', 'Daily 2026-11-25 result hero is era 3');
      t.expect(/preview/i.test(dailyHero.tag), 'Daily unearned hero tag says Preview: ' + dailyHero.tag);
      t.expect(/preview/i.test(dailyHero.aria) && /800/.test(dailyHero.aria), 'unearned hero aria-label names Preview and 800 threshold: ' + dailyHero.aria);

      // Open lightbox from #ov-hero and inspect Preview label, threshold, spoken text, and stepping.
      await p.click('#ov-hero');
      await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
      await p.waitForFunction(() => { const im = $('lb-img'); return im.complete && im.naturalWidth > 0; }, null, { timeout: 10000 });
      await waitSpeech(p);

      const dsLb = await p.evaluate(() => ({
        title: $('lb-title').textContent,
        badgeHidden: $('lb-badge') ? $('lb-badge').hidden : true,
        badgeText: $('lb-badge') ? $('lb-badge').textContent.trim() : '',
        pos: $('lb-pos').textContent.trim(),
        cap: $('lb-cap').textContent.trim(),
        live: $('live').textContent.trim(),
        activeId: document.activeElement?.id,
        donePrimary: $('lb-done').classList.contains('primary'),
        eraMax: SAVE.eraMax,
        earned: eraReached(),
      }));
      const roaringCap = await p.evaluate(() => ERAS[3].cap);
      t.equal(dsLb.title, 'Roaring Spa Town', 'lightbox opens Roaring Spa Town');
      t.equal(dsLb.badgeHidden, false, 'Preview badge is visible for unearned era');
      t.expect(/preview/i.test(dsLb.badgeText), 'Preview badge text says Preview');
      t.expect(/preview/i.test(dsLb.pos) && /800/.test(dsLb.pos) && /1 of 7 unlocked/i.test(dsLb.pos),
        'unearned #lb-pos states Preview, 800 Classic threshold, and 1 of 7 unlocked: ' + dsLb.pos);
      t.expect(!/2 of 2 unlocked/i.test(dsLb.pos), 'never claims 2 of 2 unlocked');
      t.equal(dsLb.cap, roaringCap, 'approved Roaring Spa Town caption preserved verbatim');
      t.expect(/preview/i.test(dsLb.live) && /800/.test(dsLb.live), 'spoken announcement states Preview and 800: ' + dsLb.live);
      t.equal(dsLb.activeId, 'lb-close', 'initial lightbox focus lands on Close');
      t.equal(dsLb.donePrimary, false, 'passive Close button is not .primary');
      t.equal([dsLb.eraMax, dsLb.earned], [0, 0], 'viewing preview never mutates eraMax');
      await t.shot('w2-b04-preview-lightbox');

      // Step to Ancient Valley (earned) and back to Roaring Spa Town (preview).
      if (mobile) await p.click('#lb-next'); else await p.keyboard.press('ArrowRight');
      await waitSpeech(p);
      const stepEarned = await p.evaluate(() => ({
        title: $('lb-title').textContent,
        badgeHidden: $('lb-badge') ? $('lb-badge').hidden : true,
        pos: $('lb-pos').textContent.trim(),
        live: $('live').textContent.trim(),
      }));
      t.equal(stepEarned.title, 'Ancient Valley', 'stepping moves to earned Ancient Valley');
      t.equal(stepEarned.badgeHidden, true, 'Preview badge hides on earned Ancient Valley');
      t.equal(stepEarned.pos, '1 of 1 unlocked', 'earned page reports strictly 1 of 1 unlocked (not 1 of 2)');
      t.expect(/1 of 1 unlocked/i.test(stepEarned.live) && !/preview/i.test(stepEarned.live),
        'spoken step on earned page announces 1 of 1 unlocked: ' + stepEarned.live);

      if (mobile) await p.click('#lb-prev'); else await p.keyboard.press('ArrowLeft');
      await waitSpeech(p);
      const stepBack = await p.evaluate(() => ({
        title: $('lb-title').textContent,
        badgeHidden: $('lb-badge') ? $('lb-badge').hidden : true,
        pos: $('lb-pos').textContent.trim(),
        live: $('live').textContent.trim(),
      }));
      t.equal(stepBack.title, 'Roaring Spa Town', 'stepping back returns to Roaring Spa Town');
      t.equal(stepBack.badgeHidden, false, 'Preview badge reappears on unearned era');
      t.expect(/preview/i.test(stepBack.pos) && /800/.test(stepBack.pos), 'preview label persists on step back');
      t.expect(/preview/i.test(stepBack.live) && /800/.test(stepBack.live), 'spoken step back re-announces Preview & 800');

      // Close and verify focus returns to #ov-hero without altering finish.
      if (mobile) await p.click('#lb-done'); else await p.keyboard.press('Escape');
      await p.waitForFunction(() => !$('sc-lightbox').classList.contains('on'));
      t.equal(await p.evaluate(() => document.activeElement?.id), 'ov-hero', 'closing lightbox returns focus to #ov-hero');

      // Inspect Fact cards album -> strictly 1 of 7 collected.
      await t.game('scene', 'cards');
      const albumBefore = await p.evaluate(() => ({
        sub: $('cards-era-sub').textContent,
        unlocked: document.querySelectorAll('#cards-era .card:not(.locked)').length,
        eraMax: SAVE.eraMax,
      }));
      t.expect(albumBefore.sub.startsWith('1 of 7 collected'), 'album still says 1 of 7 collected: ' + albumBefore.sub);
      t.equal(albumBefore.unlocked, 1, 'album shows only 1 unlocked postcard');
      t.equal(albumBefore.eraMax, 0, 'SAVE.eraMax stays 0');
      await t.shot('w2-b04-preview-album-1of7');

      // 2. Daily Soak 2026-11-25 (Roaring Spa Town, era 3) AND a second unearned Daily era different from era 3.
      const datesToCheck = await p.evaluate(() => {
        const eraFor = d => {
          const idx = (dateSeed(d) + 3) % ERAS.length;
          return { date: d, era: idx, name: ERAS[idx].name, at: ERAS[idx].at };
        };
        const out = ['2026-11-25'];
        for (let day = 1; day <= 30; day++) {
          const ds = '2026-11-' + String(day).padStart(2, '0');
          if (ds === '2026-11-25') continue;
          const g = newGame({ mode: 'daily', date: ds });
          if (g.era > 0 && g.era !== 3) { out.push(ds); break; }
        }
        return out;
      });
      t.expect(datesToCheck.length === 2, 'resolved Daily 2026-11-25 plus a second distinct unearned Daily era: ' + JSON.stringify(datesToCheck));

      for (const ds of datesToCheck) {
        await t.game('newGame', { mode: 'daily', date: ds });
        const info = await p.evaluate(d => ({ date: d, era: S.era, name: ERAS[S.era].name, at: ERAS[S.era].at }), ds);
        await t.game('setState', { board: doomedBoard(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 20, placed: 5, over: false, won: false });
        t.equal((await t.game('act', 'place', 0, 0, 1)).ok, true, `Daily ${info.date}: final placement ends game`);
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        await p.click('#ov-hero');
        await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
        await waitSpeech(p);
        const dLb = await p.evaluate(() => ({
          title: $('lb-title').textContent,
          badgeHidden: $('lb-badge').hidden,
          pos: $('lb-pos').textContent.trim(),
          live: $('live').textContent.trim(),
          eraMax: SAVE.eraMax,
        }));
        t.equal(dLb.title, info.name, `Daily ${info.date}: opens ${info.name}`);
        if (info.era > 0) {
          t.equal(dLb.badgeHidden, false, `Daily ${info.date}: shows Preview badge`);
          t.expect(/preview/i.test(dLb.pos) && dLb.pos.includes(info.at.toLocaleString('en-US')) && /1 of 7 unlocked/i.test(dLb.pos),
            `Daily ${info.date}: shows Preview + threshold + 1 of 7 unlocked: ${dLb.pos}`);
          t.expect(/preview/i.test(dLb.live) && dLb.live.includes(info.at.toLocaleString('en-US')),
            `Daily ${info.date}: announces Preview + threshold: ${dLb.live}`);
        }
        t.equal(dLb.eraMax, 0, `Daily ${info.date}: never raises SAVE.eraMax`);
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => !$('sc-lightbox').classList.contains('on'));
        t.equal(await p.evaluate(() => document.activeElement?.id), 'ov-hero', `Daily ${info.date}: Escape restores focus to #ov-hero`);
      }

      // 3. Reach 800 in Classic in the SAME save (crossing 799 -> 800 live) -> 4 paintings earned (0..3).
      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { board: doomedBoard(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 799, era: 2, placed: 30, groups: 6, over: false, won: false });
      t.equal((await t.game('act', 'place', 0, 0, 1)).ok, true, 'Classic crosses 800 and finishes cleanly');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });

      // Check album now shows 4 of 7 collected and lightbox shows 4 of 4 unlocked.
      await t.game('scene', 'cards');
      const albumAfter = await p.evaluate(() => ({
        sub: $('cards-era-sub').textContent,
        unlocked: document.querySelectorAll('#cards-era .card:not(.locked)').length,
        eraMax: SAVE.eraMax,
      }));
      t.expect(albumAfter.sub.startsWith('4 of 7 collected'), 'album updates to 4 of 7 collected after Classic 800');
      t.equal(albumAfter.unlocked, 4, '4 unlocked postcards in album');
      // W6-S1-01: while still reachable from reversible Game Over (undoLeft=1), SAVE.eraMax stays deferred at 0 until exit.
      t.equal(albumAfter.eraMax, 0, 'SAVE.eraMax stays deferred at 0 while reversible Game Over is still open');

      // Open Roaring Spa Town (4th postcard) from album.
      await p.evaluate(() => document.querySelectorAll('#cards-era button.pic-btn')[3].click());
      await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
      const earnedLb = await p.evaluate(() => ({
        title: $('lb-title').textContent,
        badgeHidden: $('lb-badge').hidden,
        pos: $('lb-pos').textContent.trim(),
        cap: $('lb-cap').textContent.trim(),
      }));
      t.equal(earnedLb.title, 'Roaring Spa Town', 'album opens Roaring Spa Town');
      t.equal(earnedLb.badgeHidden, true, 'Preview badge is hidden once earned');
      t.equal(earnedLb.pos, '4 of 4 unlocked', 'earned lightbox reads 4 of 4 unlocked');
      t.equal(earnedLb.cap, roaringCap, 'approved caption preserved after earning');
      await p.keyboard.press('ArrowRight');
      t.equal(await p.textContent('#lb-title'), 'Ancient Valley', 'ArrowRight wraps cleanly to Ancient Valley');
      t.equal(await p.textContent('#lb-pos'), '1 of 4 unlocked', 'wrapped earned page reads 1 of 4 unlocked');
      await p.keyboard.press('Escape');
      await p.waitForFunction(() => !$('sc-lightbox').classList.contains('on'));
      t.equal(await p.evaluate(() => document.activeElement?.classList?.contains('pic-btn')), true, 'focus returns to album postcard button');
      await t.game('scene', 'title');
      t.equal(await p.evaluate(() => SAVE.eraMax), 3, 'SAVE.eraMax commits to 3 on exiting Game Over');

      // Inspect Daily 2026-11-25 result now that era 3 is earned -> no longer a preview if era <= 3.
      await t.game('newGame', { mode: 'daily', date: '2026-11-25' });
      const dEra = await p.evaluate(() => S.era);
      await t.game('setState', { board: doomedBoard(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 25, placed: 5, over: false, won: false });
      await t.game('act', 'place', 0, 0, 1);
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      if (dEra <= 3) {
        const earnedHeroTag = await p.textContent('#ov-hero .ov-hero-tag');
        t.expect(/view postcard/i.test(earnedHeroTag), 'now-earned Daily era hero reads View postcard: ' + earnedHeroTag);
        await p.click('#ov-hero');
        await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
        t.equal(await p.$eval('#lb-badge', e => e.hidden), true, 'earned Daily era hides Preview badge');
        t.equal(await p.textContent('#lb-pos'), `${dEra + 1} of 4 unlocked`, 'earned Daily era agrees with 4 unlocked count');
        await t.shot('w2-b04-earned-lightbox');
        await p.keyboard.press('Escape');
      }
    },
  },
  {
    name: 'W1-S1-02 tb-w6s2-12-preview: Water card instructions name finished Classic, Daily Soak and Springs games (streak separate) and match actual stats.lines behavior across Trail vs Classic',
    async run(t) {
      const p = t.page;
      // Seed eraMax = 0 and stats.lines = 24 (1 group short of Water card #1 at 25).
      await p.evaluate(k => {
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        sv.stats.lines = 24;
        localStorage.setItem(k, JSON.stringify(sv));
      }, KEY);
      await t.reload();

      // Open Fact cards and verify accurate Water card copy.
      await t.game('scene', 'cards');
      const copy = await p.evaluate(() => ({
        placesSub: $('cards-sub').textContent,
        waterSub: $('cards-water-sub').textContent,
        firstCard: document.querySelectorAll('#cards-water .card')[0]?.textContent || '',
        streakCard: document.querySelectorAll('#cards-water .card')[6]?.textContent || '',
        open: [...document.querySelectorAll('#cards-water .card')].map(c => !c.classList.contains('locked')),
      }));
      t.equal(copy.open[0], false, 'Water card #1 starts locked at 24 groups');
      t.expect(!/in any mode/i.test(copy.placesSub) && !/in any mode/i.test(copy.waterSub) && !/in any mode/i.test(copy.firstCard),
        'no inaccurate "in any mode" wording remains');
      t.expect(/Classic.*Daily Soak.*Springs/i.test(copy.firstCard) && /finished/i.test(copy.firstCard),
        'Water card #1 names finished Classic, Daily Soak and Springs games: ' + copy.firstCard);
      t.expect(/Classic.*Daily Soak.*Springs/i.test(copy.waterSub),
        'Water section subtitle names Classic, Daily Soak and Springs: ' + copy.waterSub);
      t.expect(/Daily Soak 3 days in a row/i.test(copy.streakCard),
        'streak card stays separate and accurate: ' + copy.streakCard);

      // Finish Display Spring (clears 1 row to open the vent) -> stats.lines must NOT increment.
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      t.equal((await t.game('act', 'place', 0, 8, 3)).ok, true, 'Display Spring solved with 1 group clear');
      await p.waitForSelector('#sc-win.on', { timeout: 6000 });
      t.equal(await p.evaluate(() => SAVE.stats.lines), 24, 'Spring Trail clear does not move stats.lines');
      await t.game('scene', 'cards');
      t.equal(await p.evaluate(() => document.querySelectorAll('#cards-water .card')[0].classList.contains('locked')), true,
        'Water card #1 remains locked after Trail solve');

      // Finish Classic with 1 group clear -> stats.lines moves 24 -> 25 and unlocks Water card #1.
      await t.game('newGame', { mode: 'classic' });
      // Empty cells in rows 1..8 cover every row, col, and 3x3 box with zero orthogonally adjacent empties.
      // Placing o1 at (0,0) clears strictly row 0 (1 group), leaving no room for o4 (2x2) or o9 (3x3).
      const b2 = Array(81).fill(2);
      for (const [r, c] of [[0,0],[1,4],[2,0],[2,8],[3,1],[4,2],[4,7],[5,3],[6,5],[7,0],[7,6],[8,7]]) b2[r * 9 + c] = 0;
      await t.game('setState', { board: b2, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o9' }], score: 10, placed: 5, groups: 0, over: false, won: false });
      t.equal((await t.game('act', 'place', 0, 0, 0)).ok, true, 'Classic clears 1 row and finishes');
      await p.waitForSelector('#sc-over.on', { timeout: 6000 });
      // W6-P-N01: reversible Classic finish defers stats.lines while still undoable, previews Water card #1 from #sc-over, and commits to 25 on exit.
      t.equal(await p.evaluate(() => SAVE.stats.lines), 24, 'reversible Classic finish defers stats.lines at 24 while undoLeft=1');
      await t.game('scene', 'cards');
      t.equal(await p.evaluate(() => document.querySelectorAll('#cards-water .card')[0].classList.contains('locked')), false,
        'Water card #1 previews unlocked from Classic finish');
      await t.game('scene', 'title');
      t.equal(await p.evaluate(() => SAVE.stats.lines), 25, 'exiting Classic finish commits stats.lines to 25');
    },
  },
];
