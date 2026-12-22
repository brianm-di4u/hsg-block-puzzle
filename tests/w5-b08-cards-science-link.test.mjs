// WF-7 Wave 5, Batch W5-B08 — W6-S2-04:
// cards_ring2_spring_science_pointer:
// #sc-cards preserves its 27-card Bathhouse Row / Era / Water tally intact (All (27),
// 3 .cards grids, 27 article.card elements, Bathhouse Row h3 directly above #cards-sub),
// displays a compact Ring 2 Spring Science cross-reference with the exact known solved
// count (0/12, 1/12 ignoring orphan keys, 12/12), passes Light/Dark WCAG contrast with
// >=44x44 touch target and zero overflow (including 320x568 bigText), leaks no unsolved
// facts or Sources prose, and navigates directly to #sc-trail when activated via pointer
// or keyboard.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B08_OUT || '';
const STORE_KEY = 'hs-thermal-blocks-v1';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s2-04', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function parseRgb(str) {
  const m = (str || '').match(/[\d.]+/g);
  return m && m.length >= 3 ? [Number(m[0]), Number(m[1]), Number(m[2])] : null;
}
function lum(rgb) {
  const f = v => { const n = v / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
function contrastRatio(a, b) {
  const la = lum(a), lb = lum(b);
  return +((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)).toFixed(2);
}

async function seedRing2(t, count, extras = []) {
  await t.page.evaluate(([sk, n2, ex]) => {
    localStorage.clear();
    const sv = defaultSave();
    sv.settings.tipsSeen = true;
    sv.settings.motion = 'reduced';
    const r1 = LEVELS.slice(0, 12).map(l => l.id);
    const r2 = LEVELS.slice(12, 12 + n2).map(l => l.id);
    sv.trail.done = [...r1, ...r2, ...ex];
    sv.trail.stars = Object.fromEntries([...r1, ...r2].map(id => [id, 2]));
    for (const id of r2) sv.trail.stars[id] = 3;
    localStorage.setItem(sk, JSON.stringify(sv));
  }, [STORE_KEY, count, extras]);
  await t.reload();
}

export const tests = [
  {
    name: 'W6-S2-04 cards_ring2_spring_science_pointer: Fact Cards keeps 27-card tally intact, shows solved Ring 2 count, and navigates directly to #sc-trail',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const press = sel => (mobile ? p.locator(sel).tap() : p.locator(sel).click());

      // 1. Save with Ring 1 solved + 1 Ring 2 stop solved (#13 valley-of-vapors) + 1 unknown orphan id (must be ignored in count!)
      await seedRing2(t, 1, ['unknown-science-stop']);
      await t.game('act', 'setting', 'theme', 'light');
      await press('#b-cards');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await t.waitFrames(2);

      // Scroll cross-reference footer into view and inspect DOM invariants, count, contrast, and target geometry.
      const inspect = async () => p.evaluate(() => {
        const ref = $('cards-sci-ref');
        const title = $('cards-sci-title');
        const sub = $('cards-sci-sub');
        const btn = $('b-cards-trail');
        if (ref) ref.scrollIntoView({ block: 'end', behavior: 'auto' });
        const br = btn ? btn.getBoundingClientRect() : null;
        const rcs = ref ? getComputedStyle(ref) : null;
        const tcs = title ? getComputedStyle(title) : null;
        const scs = sub ? getComputedStyle(sub) : null;
        const bcs = btn ? getComputedStyle(btn) : null;
        const pb = document.querySelector('#sc-cards .panel-body');
        const fullText = $('sc-cards').textContent || '';
        const unsolvedFact = LEVELS[13]?.fact || '';
        return {
          allTab: $('ctab-all')?.textContent.trim() || '',
          placesTab: $('ctab-places')?.textContent.trim() || '',
          cardsSub: $('cards-sub')?.textContent.trim() || '',
          cardsGridCount: document.querySelectorAll('#sc-cards .cards').length,
          articleCardCount: document.querySelectorAll('#sc-cards article.card').length,
          totalMax: totalCardsUnlocked().max,
          hasRef: !!ref && !ref.hidden,
          refText: ref ? ref.textContent.replace(/\s+/g, ' ').trim() : '',
          subText: sub ? sub.textContent.trim() : '',
          btnText: btn ? btn.textContent.trim() : '',
          btnPrimary: btn ? btn.classList.contains('primary') : false,
          btnRect: br ? { w: +br.width.toFixed(1), h: +br.height.toFixed(1) } : null,
          colors: (ref && btn && title && sub) ? {
            refBg: rcs.backgroundColor,
            titleFg: tcs.color,
            subFg: scs.color,
            btnFg: bcs.color,
            btnBg: bcs.backgroundColor,
            btnBorder: bcs.borderTopColor,
          } : null,
          leaksUnsolved: unsolvedFact ? fullText.includes(unsolvedFact) : false,
          citesSources: /Source:|research corpus|Wikipedia|Encyclopedia/.test(fullText),
          pbOverflowX: pb ? pb.scrollWidth - pb.clientWidth : 0,
          docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      const obs1 = await inspect();
      t.equal(obs1.allTab, 'All (27)', 'All tab keeps 27-card tally intact');
      t.equal(obs1.placesTab, 'Bathhouse Row (12/12)', 'Bathhouse Row tab keeps 12/12 tally intact');
      t.equal([obs1.cardsGridCount, obs1.articleCardCount, obs1.totalMax], [3, 27, 27],
        '#sc-cards keeps 3 .cards grids, 27 article.card elements, and totalCardsUnlocked().max === 27');
      t.expect(/12 of 12 collected/.test(obs1.cardsSub), `#cards-sub preserves 12 of 12 collected: "${obs1.cardsSub}"`);
      t.equal(obs1.hasRef, true, '#cards-sci-ref cross-reference footer is visible in #sc-cards');
      t.expect(/1 of 12.*Spring Science/i.test(obs1.subText), `cross-reference displays exact known solved Ring 2 count 1 of 12: "${obs1.subText}"`);
      t.equal(obs1.btnPrimary, false, 'Spring Trail cross-reference link is not styled .primary');
      t.expect(obs1.btnRect && obs1.btnRect.w >= 44 && obs1.btnRect.h >= 44,
        `#b-cards-trail meets >=44x44 (${obs1.btnRect?.w}x${obs1.btnRect?.h})`);
      t.equal([obs1.leaksUnsolved, obs1.citesSources], [false, false], 'cross-reference leaks no unsolved fact text or Sources citations');
      t.expect(obs1.pbOverflowX <= 1 && obs1.docOverflowX <= 0, `no horizontal overflow (pb=${obs1.pbOverflowX}, doc=${obs1.docOverflowX})`);

      // WCAG contrast checks in Light theme
      const cL = obs1.colors;
      t.expect(contrastRatio(parseRgb(cL.titleFg), parseRgb(cL.refBg)) >= 4.5,
        `Light title contrast >= 4.5:1 (got ${contrastRatio(parseRgb(cL.titleFg), parseRgb(cL.refBg))})`);
      t.expect(contrastRatio(parseRgb(cL.subFg), parseRgb(cL.refBg)) >= 4.5,
        `Light copy contrast >= 4.5:1 (got ${contrastRatio(parseRgb(cL.subFg), parseRgb(cL.refBg))})`);
      t.expect(contrastRatio(parseRgb(cL.btnFg), parseRgb(cL.btnBg)) >= 4.5,
        `Light button text contrast >= 4.5:1 (got ${contrastRatio(parseRgb(cL.btnFg), parseRgb(cL.btnBg))})`);
      t.expect(contrastRatio(parseRgb(cL.btnBorder), parseRgb(cL.refBg)) >= 3.0,
        `Light button border contrast >= 3:1 (got ${contrastRatio(parseRgb(cL.btnBorder), parseRgb(cL.refBg))})`);
      await saveShot(t, 'cards-sci-ref-1of12-light');

      // Dark theme contrast + screenshot
      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      const obsDark = await inspect();
      const cD = obsDark.colors;
      t.expect(contrastRatio(parseRgb(cD.titleFg), parseRgb(cD.refBg)) >= 4.5,
        `Dark title contrast >= 4.5:1 (got ${contrastRatio(parseRgb(cD.titleFg), parseRgb(cD.refBg))})`);
      t.expect(contrastRatio(parseRgb(cD.subFg), parseRgb(cD.refBg)) >= 4.5,
        `Dark copy contrast >= 4.5:1 (got ${contrastRatio(parseRgb(cD.subFg), parseRgb(cD.refBg))})`);
      t.expect(contrastRatio(parseRgb(cD.btnFg), parseRgb(cD.btnBg)) >= 4.5,
        `Dark button text contrast >= 4.5:1 (got ${contrastRatio(parseRgb(cD.btnFg), parseRgb(cD.btnBg))})`);
      t.expect(contrastRatio(parseRgb(cD.btnBorder), parseRgb(cD.refBg)) >= 3.0,
        `Dark button border contrast >= 3:1 (got ${contrastRatio(parseRgb(cD.btnBorder), parseRgb(cD.refBg))})`);
      await saveShot(t, 'cards-sci-ref-1of12-dark');
      await t.game('act', 'setting', 'theme', 'light');
      await t.waitFrames(1);

      // Filter tabs: visible on All and Bathhouse Row, hidden on Era Postcards & Water Cards
      await press('#ctab-eras');
      t.equal(await p.$eval('#cards-sci-ref', el => el.hidden), true, 'Era Postcards filter hides #cards-sci-ref');
      await press('#ctab-water');
      t.equal(await p.$eval('#cards-sci-ref', el => el.hidden), true, 'Water Cards filter hides #cards-sci-ref');
      await press('#ctab-places');
      t.equal(await p.$eval('#cards-sci-ref', el => el.hidden), false, 'Bathhouse Row filter shows #cards-sci-ref');
      await press('#ctab-all');
      t.equal(await p.$eval('#cards-sci-ref', el => el.hidden), false, 'All (27) filter shows #cards-sci-ref');

      // Activate #b-cards-trail via pointer/tap -> navigates directly to #sc-trail where #13 Read fact is reachable!
      await p.evaluate(() => $('b-cards-trail').scrollIntoView({ block: 'center', behavior: 'auto' }));
      await press('#b-cards-trail');
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      const trailDest = await p.evaluate(() => ({
        scene: S.scene,
        cardsOn: $('sc-cards').classList.contains('on'),
        trailOn: $('sc-trail').classList.contains('on'),
        vovFactExists: !!document.querySelector('#levels [data-fact="valley-of-vapors"]'),
      }));
      t.equal(trailDest, { scene: 'trail', cardsOn: false, trailOn: true, vovFactExists: true },
        'activating #b-cards-trail navigates directly to #sc-trail with solved Ring 2 Read fact reachable');

      // Back from #sc-trail returns cleanly to #sc-cards with focus restored (W6-S2-05 / CD-WF6-16),
      // and Back from #sc-cards returns cleanly to Title (no back-loop into #sc-trail).
      await press('#sc-trail [data-back]');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      t.equal(await p.evaluate(() => document.activeElement?.id), 'b-cards-trail',
        'Back from #sc-trail restores focus to #b-cards-trail inside #sc-cards');
      await press('#sc-cards [data-back]');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });

      // Keyboard Enter activation from #sc-cards -> #sc-trail
      await press('#b-cards');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await p.focus('#b-cards-trail');
      await p.keyboard.press('Enter');
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      t.equal(await p.evaluate(() => S.scene), 'trail', 'Enter on #b-cards-trail navigates directly to #sc-trail');

      // 2. Check 0 of 12 and 12 of 12 counts (and 320x568 bigText zero overflow on mobile)
      await seedRing2(t, 0);
      await press('#b-cards');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      const txt0 = await p.textContent('#cards-sci-sub');
      t.expect(/0 of 12.*Spring Science/i.test(txt0), `0 Ring 2 solves shows 0 of 12: "${txt0}"`);

      await seedRing2(t, 12);
      if (mobile) {
        const origVp = p.viewportSize();
        await p.setViewportSize({ width: 320, height: 568 });
        await t.game('act', 'setting', 'bigText', true);
        await press('#b-cards');
        await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
        await t.waitFrames(2);
        const obs12 = await inspect();
        t.equal(obs12.allTab, 'All (27)', '12/12 Ring 2 still keeps All (27) tally intact');
        t.expect(/12 of 12.*Spring Science/i.test(obs12.subText), `12 Ring 2 solves shows 12 of 12: "${obs12.subText}"`);
        t.expect(obs12.btnRect && obs12.btnRect.w >= 44 && obs12.btnRect.h >= 44 && obs12.pbOverflowX <= 1 && obs12.docOverflowX <= 0,
          `320x568 bigText keeps >=44px button and zero overflow (${JSON.stringify(obs12.btnRect)}, pb=${obs12.pbOverflowX}, doc=${obs12.docOverflowX})`);
        await t.game('act', 'setting', 'bigText', false);
        if (origVp) await p.setViewportSize(origVp);
      } else {
        await press('#b-cards');
        await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
        const obs12 = await inspect();
        t.equal(obs12.allTab, 'All (27)', '12/12 Ring 2 still keeps All (27) tally intact');
        t.expect(/12 of 12.*Spring Science/i.test(obs12.subText), `12 Ring 2 solves shows 12 of 12: "${obs12.subText}"`);
      }
    },
  },
];
