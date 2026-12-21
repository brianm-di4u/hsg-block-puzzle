// WF-7 W3-B07 — W6-S2-11 (tb-w6s2-11-pair):
// Crossing multiple Classic era thresholds in a single placement (RNG 1141: 2 -> 5 -> 407, era 0 -> 2)
// marks every newly crossed postcard in chronological order (Frontier Springs, Gilded Spa),
// excludes previously owned eras, presents one compact combined notice and one backdrop transition,
// lists all newly earned postcards at finish, retains both New labels through inspection,
// and keeps the album at 3 of 7 collected with original thresholds and fixed glazes intact.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W3_B07_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s2-11', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function writeTrace(t, name, payload) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'traces');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, `${name}-${t.viewport}.json`), JSON.stringify(payload, null, 2));
}

async function playSeed1141To407(t, p) {
  await t.game('newGame', { mode: 'classic', seed: 1141 });
  const init = await p.evaluate(() => ({
    tray: S.tray.map(x => x && x.id),
    era: S.era,
    score: S.score,
    eraMax: SAVE.eraMax,
    eraReached: eraReached(),
  }));
  t.equal(init.tray, ['i2h', 'i3h', 'i4h'], 'RNG 1141 regular dealer deals [i2h, i3h, i4h]');

  // Instrument loadArt and sfx counts across the 3 placements to verify single transition & single era cue.
  await p.evaluate(() => {
    window.__w3b07EraLoads = [];
    window.__w3b07EraSfx = [];
    if (!window.__origLoadArt) {
      window.__origLoadArt = loadArt;
      loadArt = function (name, ...rest) {
        if (String(name).startsWith('era-') && name !== 'era-ancient') window.__w3b07EraLoads.push(name);
        return window.__origLoadArt.call(this, name, ...rest);
      };
    }
    if (!window.__origSfx) {
      window.__origSfx = sfx;
      sfx = function (name, opts) {
        if (name === 'era') window.__w3b07EraSfx.push(opts || {});
        return window.__origSfx.call(this, name, opts);
      };
    }
  });

  const r0 = await t.game('act', 'place', 0, 0, 0);
  const s0 = await t.state();
  const r1 = await t.game('act', 'place', 1, 0, 2);
  const s1 = await t.state();
  const r2 = await t.game('act', 'place', 2, 0, 5);
  const s2 = await t.state();

  t.equal([r0.ok, s0.score, r1.ok, s1.score, r2.ok, s2.score], [true, 2, true, 5, true, 407],
    'RNG 1141 placements at (0,0), (0,2), (0,5) progress 2 -> 5 -> 407');

  const afterPlace = await p.evaluate(() => ({
    score: S.score,
    era: S.era,
    eraForScore: eraFor(S.score),
    eraMax: SAVE.eraMax,
    eraReached: eraReached(),
    effectiveEraReached: effectiveEraReached(),
    newEras: [...UI.newEras],
    freshCards: [...UI.freshCards],
    eraLoads: [...new Set(window.__w3b07EraLoads)],
    eraSfxCount: window.__w3b07EraSfx.length,
    thresholds: ERAS.map(e => e.at),
    glazes: [...TILE_HEX],
    savedEraMax: JSON.parse(localStorage.getItem(STORE_KEY) || '{}').eraMax,
  }));

  return { init, afterPlace };
}

async function drainToEraToast(t, p) {
  const seenGoals = [];
  for (let i = 0; i < 6; i++) {
    const cur = await p.evaluate(() => {
      const a = $('achtoast'), to = $('toast');
      if (a.classList.contains('on')) return { kind: 'goal', text: a.textContent.trim(), aria: a.getAttribute('aria-label') || '' };
      if (to.classList.contains('on')) {
        const lines = [...to.children].filter(x => x.offsetHeight).map(x => {
          const r = x.getBoundingClientRect();
          const lh = parseFloat(getComputedStyle(x).lineHeight) || 16;
          return { text: x.textContent.trim(), lines: Math.round(r.height / lh) };
        });
        const br = to.getBoundingClientRect();
        const b = LAY.board;
        const overlapsBoard = br.left < b.x + b.size && br.right > b.x && br.top < b.y + b.size && br.bottom > b.y;
        return {
          kind: 'toast',
          text: to.textContent.trim(),
          aria: to.getAttribute('aria-label') || '',
          lines,
          totalLines: lines.reduce((s, x) => s + x.lines, 0),
          sw: to.scrollWidth,
          cw: to.clientWidth,
          sh: to.scrollHeight,
          ch: to.clientHeight,
          overlapsBoard,
          land: LAY.land,
        };
      }
      return null;
    });
    if (!cur) break;
    if (cur.kind === 'toast') return { seenGoals, toast: cur };
    seenGoals.push(cur.text);
    if (t.viewport === 'mobile') await p.tap('#achtoast');
    else await p.click('#achtoast');
    await t.waitFrames(2);
  }
  return { seenGoals, toast: null };
}

async function finishAtCurrentScore(p) {
  await p.evaluate(() => {
    S.board = new Array(81).fill(1);
    S.tray = [{ id: 'o9' }, { id: 'o9' }, null];
    S.over = true;
    S.won = false;
    endGame(null);
    showEnd();
  });
  await p.waitForSelector('#sc-over.on', { timeout: 6000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

export const tests = [
  {
    name: 'W6-S2-11 tb-w6s2-11-pair: RNG 1141 jump 2->5->407 earns Frontier Springs & Gilded Spa in order on fresh profile and only Gilded Spa when Frontier is already owned, with combined notice, finish list, and retained New labels',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };
      const origVp = t.viewport === 'mobile' ? { width: 390, height: 844 } : { width: 1280, height: 800 };

      try {
        // ============================================================
        // PROFILE 1: Fresh profile (no unlocks beyond era 0: Ancient Valley)
        // ============================================================
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
        });

        const prof1 = await playSeed1141To407(t, p);
        const ap1 = prof1.afterPlace;
        // W6-S1-01: round-1 move 3 refills undoLeft=1, so eraMax stays deferred at 0 while undoable and commits to 2 on irreversible exit.
        t.equal([ap1.era, ap1.eraForScore, ap1.effectiveEraReached, ap1.eraMax, ap1.savedEraMax], [2, 2, 2, 0, 0],
          'Profile 1: threshold index & effective era advance to 2 while saved eraMax stays deferred during undo reach');
        t.equal(ap1.newEras, ['Frontier Springs', 'Gilded Spa'],
          'Profile 1: UI.newEras records both newly crossed eras in chronological order');
        t.equal(ap1.freshCards.filter(id => id.startsWith('era:')), ['era:frontier', 'era:gilded-spa'],
          'Profile 1: UI.freshCards marks both era:frontier and era:gilded-spa in order');
        t.equal(ap1.eraLoads, ['era-gilded-spa'],
          'Profile 1: preserves a single background transition (era-gilded-spa only)');
        t.equal(ap1.eraSfxCount, 1,
          'Profile 1: preserves a single era fanfare cue');
        t.equal(ap1.thresholds, [0, 150, 400, 800, 1500, 2500, 4000],
          'Profile 1: original Classic era thresholds preserved');

        // Drain goals to inspect the single combined era toast!
        const drained1 = await drainToEraToast(t, p);
        t.expect(!!drained1.toast, 'Profile 1: combined era toast appears');
        t.expect(drained1.toast.aria.includes('Gilded Spa · 1875–1920') &&
          drained1.toast.aria.includes('Postcards added to Fact cards: Frontier Springs and Gilded Spa.'),
          'Profile 1: combined era toast aria-label names both newly earned postcards in order: ' + drained1.toast.aria);
        if (t.viewport === 'desktop') {
          t.expect(drained1.toast.text.includes('Frontier Springs') && drained1.toast.text.includes('Gilded Spa'),
            'Profile 1 desktop: visible combined notice names both Frontier Springs and Gilded Spa: ' + drained1.toast.text);
        } else {
          t.expect(drained1.toast.totalLines <= 2 &&
            drained1.toast.sw <= drained1.toast.cw + 1 &&
            drained1.toast.sh <= drained1.toast.ch + 1 &&
            !drained1.toast.overlapsBoard &&
            /2 postcards in Fact cards/i.test(drained1.toast.text),
            'Profile 1 mobile: compact combined notice fits <=2 lines inside strip with zero overflow/board overlap: ' + JSON.stringify(drained1.toast));
        }
        await saveShot(t, 'profile1-combined-toast');

        // Dismiss the combined toast and verify NO second era toast appears!
        if (t.viewport === 'mobile') await p.tap('#toast');
        else await p.click('#toast');
        await t.waitFrames(2);
        t.equal(await p.$eval('#toast', el => el.classList.contains('on')), false,
          'Profile 1: dismissing combined era toast leaves zero duplicate era notices');

        // Also verify 320x568 bigText mobile compact fit on the combined notice!
        if (t.viewport === 'mobile') {
          await p.setViewportSize({ width: 320, height: 568 });
          await p.evaluate(() => {
            setSetting('bigText', true);
            window.__game.backGuard({ android: true });
            resize(true);
            toast('Gilded Spa · 1875–1920', ERAS[2].cue + ' Postcards added to Fact cards: Frontier Springs and Gilded Spa.', 5500);
          });
          await t.waitFrames(2);
          const compact320 = await p.evaluate(() => {
            const to = $('toast');
            const lines = [...to.children].filter(x => x.offsetHeight).map(x => {
              const r = x.getBoundingClientRect();
              return Math.round(r.height / (parseFloat(getComputedStyle(x).lineHeight) || 16));
            });
            return {
              text: to.textContent.trim(),
              totalLines: lines.reduce((a, b) => a + b, 0),
              sw: to.scrollWidth, cw: to.clientWidth,
              sh: to.scrollHeight, ch: to.clientHeight,
            };
          });
          t.expect(compact320.totalLines <= 2 && compact320.sw <= compact320.cw + 1 && compact320.sh <= compact320.ch + 1,
            'Profile 1 320x568 bigText Android: combined notice fits cleanly with zero clip: ' + JSON.stringify(compact320));
          await p.evaluate(() => {
            hideToast(true);
            setSetting('bigText', false);
            window.__game.backGuard({ android: false });
          });
          await p.setViewportSize(origVp);
          await p.evaluate(() => resize(true));
        }

        // Finish at score 407 and inspect #sc-over!
        await finishAtCurrentScore(p);
        const over1 = await p.evaluate(() => {
          const rows = [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]);
          const eraLink = document.querySelector('#ov-stats button.stat-link[data-link-key="award:era"]');
          return {
            score: $('ov-score').textContent.trim(),
            rows,
            eraLinkText: eraLink ? eraLink.textContent.trim() : '',
            eraLinkCardId: eraLink ? eraLink.dataset.cardId : '',
            eraLinkTerm: eraLink ? eraLink.closest('dd').previousElementSibling.textContent.trim() : '',
          };
        });
        t.equal(over1.score, '407', 'Profile 1: finish card shows exact score 407');
        t.equal([over1.eraLinkTerm, over1.eraLinkText, over1.eraLinkCardId],
          ['Era postcards collected', 'Frontier Springs, Gilded Spa', 'era:frontier'],
          'Profile 1: finish card lists both Frontier Springs and Gilded Spa in order');
        await saveShot(t, 'profile1-over-407');
        await p.evaluate(() => {
          const el = document.querySelector('#ov-stats button.stat-link[data-link-key="award:era"]');
          if (el) el.scrollIntoView({ block: 'center', behavior: 'auto' });
        });
        await t.waitFrames(2);
        await saveShot(t, 'profile1-over-407-stats');

        // Click finish reward link -> inspect album (#sc-cards)!
        if (t.viewport === 'mobile') await p.tap('#ov-stats button.stat-link[data-link-key="award:era"]');
        else await p.click('#ov-stats button.stat-link[data-link-key="award:era"]');
        await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
        await t.waitFrames(2);

        const inspectAlbum = () => p.evaluate(() => ({
          sub: $('cards-era-sub').textContent.trim(),
          tab: $('ctab-eras').textContent.trim(),
          cards: [...document.querySelectorAll('#cards-era .card')].map(el => ({
            id: el.dataset.cardId,
            name: el.querySelector('h4')?.textContent.trim(),
            locked: el.classList.contains('locked'),
            isNew: !!el.querySelector('.card-new'),
            isTarget: el.classList.contains('card-target'),
          })),
          freshSet: [...UI.freshCards],
        }));

        const album1First = await inspectAlbum();
        t.expect(album1First.sub.startsWith('3 of 7 collected'), 'Profile 1: album reads 3 of 7 collected: ' + album1First.sub);
        t.equal(album1First.tab, 'Era Postcards (3/7)', 'Profile 1: Era Postcards tab reads 3/7');
        t.equal(album1First.cards.map(c => !c.locked), [true, true, true, false, false, false, false],
          'Profile 1: first 3 eras unlocked in album');
        t.equal(album1First.cards.filter(c => c.isNew).map(c => c.id), ['era:frontier', 'era:gilded-spa'],
          'Profile 1: both Frontier Springs and Gilded Spa carry New badges in order');
        await saveShot(t, 'profile1-album-both-new');

        // Inspect Frontier Springs in Lightbox -> step to Gilded Spa -> close Lightbox -> BOTH New labels STILL retained!
        await p.click('#card-era-frontier button.pic-btn');
        await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
        t.equal([await p.textContent('#lb-title'), await p.textContent('#lb-pos')], ['Frontier Springs', '2 of 3 unlocked'],
          'Profile 1: Lightbox opens Frontier Springs at 2 of 3 unlocked');
        await p.click('#lb-next');
        t.equal([await p.textContent('#lb-title'), await p.textContent('#lb-pos')], ['Gilded Spa', '3 of 3 unlocked'],
          'Profile 1: Lightbox steps to Gilded Spa at 3 of 3 unlocked');
        await p.click('#lb-close');
        await p.waitForFunction(() => !$('sc-lightbox').classList.contains('on'));

        const album1AfterLb = await inspectAlbum();
        t.equal(album1AfterLb.cards.filter(c => c.isNew).map(c => c.id), ['era:frontier', 'era:gilded-spa'],
          'Profile 1: both New badges remain visible after Lightbox inspection');

        // Return to #sc-over -> both labels STILL listed -> re-open Fact cards -> BOTH New badges STILL retained!
        await p.click('#sc-cards [data-back]');
        await p.waitForSelector('#sc-over.on', { timeout: 4000 });
        t.equal(await p.textContent('#ov-stats button.stat-link[data-link-key="award:era"]'), 'Frontier Springs, Gilded Spa',
          'Profile 1: finish card still lists both labels after returning from Fact cards');

        await p.click('#ov-stats button.stat-link[data-link-key="award:era"]');
        await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
        const album1Reopen = await inspectAlbum();
        t.equal(album1Reopen.cards.filter(c => c.isNew).map(c => c.id), ['era:frontier', 'era:gilded-spa'],
          'Profile 1: reopening Fact cards from the same finish retains both New labels');

        // Leave to Menu -> inspected fresh badges clear so Title has no stale unread pip!
        await p.click('#sc-cards [data-back]');
        await p.waitForSelector('#sc-over.on', { timeout: 4000 });
        await p.click('#b-menu1');
        await p.waitForSelector('#sc-title.on', { timeout: 4000 });
        const title1 = await p.evaluate(() => ({
          unread: $('b-cards').classList.contains('unread'),
          freshSize: UI.freshCards.size,
        }));
        t.equal(title1, { unread: false, freshSize: 0 },
          'Profile 1: leaving finish to Title after inspecting clears unread pip and UI.freshCards');
        t.equal(await p.evaluate(() => [SAVE.eraMax, JSON.parse(localStorage.getItem(STORE_KEY) || '{}').eraMax]), [2, 2],
          'Profile 1: leaving finish to Title commits saved eraMax to 2');

        trace.profile1 = { afterPlace: ap1, toast: drained1.toast, over: over1, album1First, album1Reopen, title1 };

        // ============================================================
        // PROFILE 2: Frontier Springs ALREADY owned (eraMax === 1)
        // ============================================================
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          SAVE.eraMax = 1;
          SAVE.best.classic = 180;
          persist();
        });

        const prof2 = await playSeed1141To407(t, p);
        const ap2 = prof2.afterPlace;
        t.equal([ap2.era, ap2.eraForScore, ap2.effectiveEraReached, ap2.eraMax, ap2.savedEraMax], [2, 2, 2, 1, 1],
          'Profile 2: threshold index & effective era advance 1 -> 2 while saved eraMax stays deferred during undo reach');
        t.equal(ap2.newEras, ['Gilded Spa'],
          'Profile 2: UI.newEras records ONLY Gilded Spa (excludes already-owned Frontier Springs)');
        t.equal(ap2.freshCards.filter(id => id.startsWith('era:')), ['era:gilded-spa'],
          'Profile 2: UI.freshCards marks ONLY era:gilded-spa');
        t.equal(ap2.eraLoads, ['era-gilded-spa'],
          'Profile 2: single background transition (era-gilded-spa)');
        t.equal(ap2.eraSfxCount, 1,
          'Profile 2: single era fanfare cue');

        const drained2 = await drainToEraToast(t, p);
        t.expect(!!drained2.toast && drained2.toast.aria.includes('Postcard added to Fact cards.') && !drained2.toast.aria.includes('Frontier Springs'),
          'Profile 2: single-card notice names only Gilded Spa (excludes Frontier Springs): ' + drained2.toast?.aria);

        await finishAtCurrentScore(p);
        const over2 = await p.evaluate(() => {
          const eraLink = document.querySelector('#ov-stats button.stat-link[data-link-key="award:era"]');
          return {
            score: $('ov-score').textContent.trim(),
            eraLinkTerm: eraLink ? eraLink.closest('dd').previousElementSibling.textContent.trim() : '',
            eraLinkText: eraLink ? eraLink.textContent.trim() : '',
            eraLinkCardId: eraLink ? eraLink.dataset.cardId : '',
          };
        });
        t.equal(over2, { score: '407', eraLinkTerm: 'Era postcard collected', eraLinkText: 'Gilded Spa', eraLinkCardId: 'era:gilded-spa' },
          'Profile 2: finish card shows singular Era postcard collected with only Gilded Spa');
        await saveShot(t, 'profile2-over-407');

        await p.click('#ov-stats button.stat-link[data-link-key="award:era"]');
        await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
        await t.waitFrames(2);
        const album2 = await inspectAlbum();
        t.expect(album2.sub.startsWith('3 of 7 collected'), 'Profile 2: album still reads 3 of 7 collected: ' + album2.sub);
        t.equal(album2.tab, 'Era Postcards (3/7)', 'Profile 2: Era Postcards tab reads 3/7');
        t.equal(album2.cards.map(c => !c.locked), [true, true, true, false, false, false, false],
          'Profile 2: first 3 eras unlocked in album');
        t.equal(album2.cards.filter(c => c.isNew).map(c => c.id), ['era:gilded-spa'],
          'Profile 2: ONLY Gilded Spa carries the New badge (Frontier Springs stays unmarked)');
        await saveShot(t, 'profile2-album-gilded-only');

        // ============================================================
        // PROFILE 3: Legacy save with Frontier owned via best.classic=200 (eraMax=0) + direct Title unread pip lifecycle
        // ============================================================
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          SAVE.eraMax = 0;
          SAVE.best.classic = 200; // eraFor(200) === 1 -> Frontier already owned via legacy Classic best
          persist();
        });
        const prof3 = await playSeed1141To407(t, p);
        t.equal(prof3.afterPlace.newEras, ['Gilded Spa'],
          'Profile 3 (legacy best.classic=200): excludes already-owned Frontier Springs and awards only Gilded Spa');
        t.equal(prof3.afterPlace.freshCards.filter(id => id.startsWith('era:')), ['era:gilded-spa'],
          'Profile 3: marks only era:gilded-spa fresh');

        // Finish without viewing Cards, then go straight to Title -> commits eraMax=2 -> unread pip visible -> open Cards -> return to Title -> unread pip clears!
        await finishAtCurrentScore(p);
        await t.game('scene', 'title');
        t.equal(await p.evaluate(() => SAVE.eraMax), 2, 'Profile 3: exiting finish to Title commits SAVE.eraMax === 2');
        t.equal(await p.$eval('#b-cards', el => el.classList.contains('unread')), true,
          'Profile 3: Title Fact cards shows unread pip before visiting album');
        await p.click('#b-cards');
        await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
        t.equal((await inspectAlbum()).cards.filter(c => c.isNew).map(c => c.id), ['era:gilded-spa'],
          'Profile 3: album shows Gilded Spa New badge on Title entry');
        await p.click('#sc-cards [data-back]');
        await p.waitForSelector('#sc-title.on', { timeout: 4000 });
        t.equal(await p.$eval('#b-cards', el => el.classList.contains('unread')), false,
          'Profile 3: Title unread pip clears after visiting album and returning to Title');

        trace.profile2 = { afterPlace: ap2, toast: drained2.toast, over: over2, album2 };
        trace.profile3 = { afterPlace: prof3.afterPlace };
        await writeTrace(t, 'w6-s2-11-tb-w6s2-11-pair', trace);
      } finally {
        await p.evaluate(() => {
          if (window.__origLoadArt) { loadArt = window.__origLoadArt; delete window.__origLoadArt; }
          if (window.__origSfx) { sfx = window.__origSfx; delete window.__origSfx; }
        });
        await p.setViewportSize(origVp);
      }
    },
  },
];
