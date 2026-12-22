// WF-7 Wave 6, Batch W6-B03 — W6-S2-05 (CD-WF6-16, CD-WF5-01, CD-WF1-07):
// trail_ring2_jump_and_return_from_cards:
// Verify that opening Spring Trail from Fact Cards (#b-cards-trail) opens at scrollTop === 0,
// exposes an explicit Ring 2 jump control (#b-trail-sci-jump) whenever Ring 2 is unlocked
// that scrolls directly to #13 Valley of Vapors without ping-ponging back to Fact Cards,
// allows reading & closing a Ring 2 fact (#sc-fact), and returns cleanly via Back to #sc-cards
// with focus & scroll restored (and then Back to #sc-title with zero back-loop), while keeping
// #sc-cards at 27 cards / 3 grids, #levels at 24 buttons, and Light/Dark WCAG contrast compliant.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B03_OUT || '';
const STORE_KEY = 'hs-thermal-blocks-v1';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s2-05', t.viewport);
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

async function seedTrailProgress(t, ring1Count, ring2Count) {
  await t.page.evaluate(([sk, n1, n2]) => {
    localStorage.clear();
    const sv = defaultSave();
    sv.settings.tipsSeen = true;
    sv.settings.motion = 'reduced';
    sv.settings.theme = 'light';
    const r1 = LEVELS.slice(0, n1).map(l => l.id);
    const r2 = LEVELS.slice(12, 12 + n2).map(l => l.id);
    sv.trail.done = [...r1, ...r2];
    sv.trail.stars = Object.fromEntries(sv.trail.done.map(id => [id, 3]));
    localStorage.setItem(sk, JSON.stringify(sv));
  }, [STORE_KEY, ring1Count, ring2Count]);
  await t.reload();
}

export const tests = [
  {
    name: 'W6-S2-05 (trail_ring2_jump_and_return_from_cards): Fact Cards -> Spring Trail opens at scrollTop 0 with Ring 2 jump to #13 Valley of Vapors, #sc-fact roundtrip, and loop-free Back return to #sc-cards with focus restored',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const press = async sel => { if (mobile) await p.tap(sel); else await p.click(sel); };

      // 1. All 24 solved: Fact Cards (#sc-cards) -> #b-cards-trail -> #sc-trail
      await seedTrailProgress(t, 12, 12);
      await press('#b-cards');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await t.waitFrames(2);

      // Lean 27-card / 3-grid album invariant (CD-WF6-16 / CD-WF1-07)
      const cardsLayout = await p.evaluate(() => ({
        gridCount: document.querySelectorAll('#sc-cards .cards').length,
        articleCount: document.querySelectorAll('#sc-cards article.card').length,
        allTab: $('ctab-all')?.textContent.trim(),
        sciSub: $('cards-sci-sub')?.textContent.trim(),
      }));
      t.equal([cardsLayout.gridCount, cardsLayout.articleCount, cardsLayout.allTab], [3, 27, 'All (27)'],
        'CD-WF6-16 / CD-WF1-07: #sc-cards stays strictly 3 grids / 27 cards');
      t.expect(/12 of 12/i.test(cardsLayout.sciSub), `cards sci callout shows 12 of 12 ("${cardsLayout.sciSub}")`);

      await p.evaluate(() => $('b-cards-trail').scrollIntoView({ block: 'center', behavior: 'auto' }));
      await t.waitFrames(1);
      await press('#b-cards-trail');
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      await t.waitFrames(2);

      const inspectTrailTop = async () => p.evaluate(() => {
        const pb = document.querySelector('#sc-trail .panel-body');
        const pr = pb.getBoundingClientRect();
        const lead = $('b-trail-lead');
        const jump = $('b-trail-sci-jump');
        const strip = $('row-strip');
        const panel = document.querySelector('#sc-trail .panel');
        const rect = el => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { top: +r.top.toFixed(2), bottom: +r.bottom.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2) };
        };
        const jcs = jump ? getComputedStyle(jump) : null;
        return {
          scene: S.scene,
          returnTo: UI.returnTo,
          scrollTop: Math.round(pb.scrollTop),
          pbRect: rect(pb),
          leadRect: rect(lead),
          jumpHidden: jump ? jump.hidden : true,
          jumpText: jump ? jump.textContent.trim() : '',
          jumpPrimary: jump ? jump.classList.contains('primary') : false,
          jumpRect: rect(jump),
          stripRect: rect(strip),
          levelBtnCount: document.querySelectorAll('#levels button').length,
          pbOverflowX: pb.scrollWidth - pb.clientWidth,
          docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
          colors: jcs ? {
            fg: jcs.color,
            bg: jcs.backgroundColor,
            border: jcs.borderTopColor,
            panelBg: getComputedStyle(panel).backgroundColor,
          } : null,
        };
      });

      const topLight = await inspectTrailTop();
      t.equal(topLight.scrollTop, 0, 'CD-WF5-01: #sc-trail opens at scrollTop === 0');
      t.equal(topLight.returnTo, 'cards', 'W6-S2-05: navigating from #b-cards-trail records UI.returnTo === "cards"');
      t.equal(topLight.jumpHidden, false, 'W6-S2-05: #b-trail-sci-jump is visible when Ring 2 is unlocked');
      t.equal(topLight.jumpPrimary, false, 'W6-S2-05: #b-trail-sci-jump stays secondary (non-.primary)');
      t.equal(topLight.jumpText, 'Jump to Spring Science (12/12 facts)', 'W6-S2-05: #b-trail-sci-jump reports 12/12 facts');
      t.equal(topLight.levelBtnCount, 24, '#levels button count remains strictly 24');
      t.expect(topLight.jumpRect && topLight.jumpRect.h >= 45 && topLight.jumpRect.w >= 44,
        `#b-trail-sci-jump target >= 45px tall (${topLight.jumpRect?.w}x${topLight.jumpRect?.h})`);
      t.expect(topLight.jumpRect && topLight.jumpRect.top >= topLight.pbRect.top - 1 && topLight.jumpRect.bottom <= topLight.pbRect.bottom + 1,
        `#b-trail-sci-jump fits inside initial #sc-trail fold (${topLight.jumpRect?.top}..${topLight.jumpRect?.bottom} in ${topLight.pbRect.top}..${topLight.pbRect.bottom})`);
      t.expect(topLight.jumpRect && topLight.stripRect && topLight.jumpRect.bottom <= topLight.stripRect.top + 1,
        '#b-trail-sci-jump sits above #row-strip');
      t.expect(topLight.pbOverflowX <= 1 && topLight.docOverflowX <= 0,
        `zero horizontal overflow on Light #sc-trail (pb=${topLight.pbOverflowX}, doc=${topLight.docOverflowX})`);

      const cL = topLight.colors;
      t.expect(contrastRatio(parseRgb(cL.fg), parseRgb(cL.bg)) >= 4.5,
        `Light #b-trail-sci-jump text contrast >= 4.5:1 (got ${contrastRatio(parseRgb(cL.fg), parseRgb(cL.bg))})`);
      t.expect(contrastRatio(parseRgb(cL.border), parseRgb(cL.panelBg)) >= 3.0,
        `Light #b-trail-sci-jump border contrast >= 3.0:1 (got ${contrastRatio(parseRgb(cL.border), parseRgb(cL.panelBg))})`);
      await saveShot(t, 'trail-ring2-jump-24of24-light');

      // Dark mode WCAG contrast + capture
      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      const topDark = await inspectTrailTop();
      const cD = topDark.colors;
      t.expect(contrastRatio(parseRgb(cD.fg), parseRgb(cD.bg)) >= 4.5,
        `Dark #b-trail-sci-jump text contrast >= 4.5:1 (got ${contrastRatio(parseRgb(cD.fg), parseRgb(cD.bg))})`);
      t.expect(contrastRatio(parseRgb(cD.border), parseRgb(cD.panelBg)) >= 3.0,
        `Dark #b-trail-sci-jump border contrast >= 3.0:1 (got ${contrastRatio(parseRgb(cD.border), parseRgb(cD.panelBg))})`);
      await saveShot(t, 'trail-ring2-jump-24of24-dark');
      await t.game('act', 'setting', 'theme', 'light');
      await t.waitFrames(1);

      // Click explicit Ring 2 jump -> stays in #sc-trail, scrolls to #13 Valley of Vapors, focuses it
      await press('#b-trail-sci-jump');
      await t.waitFrames(2);
      const afterJump = await p.evaluate(() => {
        const pb = document.querySelector('#sc-trail .panel-body');
        const pr = pb.getBoundingClientRect();
        const b13 = document.querySelector('#levels button[data-level="valley-of-vapors"]');
        const f13 = document.querySelector('#levels [data-fact="valley-of-vapors"]');
        const r13 = b13?.getBoundingClientRect();
        const rf13 = f13?.getBoundingClientRect();
        return {
          scene: S.scene,
          scrollTop: Math.round(pb.scrollTop),
          focusedLevel: document.activeElement?.dataset?.level || '',
          b13Visible: !!r13 && r13.top >= pr.top - 2 && r13.bottom <= pr.bottom + 2,
          f13Visible: !!rf13 && rf13.top >= pr.top - 2 && rf13.bottom <= pr.bottom + 2,
        };
      });
      t.equal(afterJump.scene, 'trail', 'clicking #b-trail-sci-jump stays on #sc-trail (no ping-pong)');
      t.expect(afterJump.scrollTop > 0, `clicking #b-trail-sci-jump scrolled down to Ring 2 (scrollTop=${afterJump.scrollTop})`);
      t.equal(afterJump.focusedLevel, 'valley-of-vapors', 'clicking #b-trail-sci-jump focuses #13 Valley of Vapors');
      t.equal([afterJump.b13Visible, afterJump.f13Visible], [true, true],
        '#13 Valley of Vapors and its Read fact control are visible inside #sc-trail .panel-body');
      await saveShot(t, 'trail-ring2-landed-vov-light');

      // Open #13 Read fact -> verify #sc-fact -> close -> focus restores to Read fact
      await press('#levels [data-fact="valley-of-vapors"]');
      await p.waitForSelector('#sc-fact.on', { timeout: 4000 });
      const factTitle = await p.textContent('#fact-title');
      t.expect(/Valley of Vapors/i.test(factTitle), `#sc-fact displays Valley of Vapors ("${factTitle}")`);
      await press('#fact-back');
      await p.waitForFunction(() => !$('sc-fact').classList.contains('on'), { timeout: 4000 });
      t.equal(await p.evaluate(() => document.activeElement?.dataset?.fact || ''), 'valley-of-vapors',
        'closing #sc-fact restores focus to #13 Read fact');

      // Press Back on #sc-trail -> returns cleanly to #sc-cards with focus restored to #b-cards-trail!
      await press('#sc-trail [data-back]');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await t.waitFrames(2);
      const backToCards = await p.evaluate(() => {
        const pb = document.querySelector('#sc-cards .panel-body');
        const pr = pb.getBoundingClientRect();
        const btn = $('b-cards-trail');
        const br = btn.getBoundingClientRect();
        return {
          scene: S.scene,
          returnTo: UI.returnTo,
          activeId: document.activeElement?.id || '',
          btnVisibleInBody: br.top >= pr.top - 2 && br.bottom <= pr.bottom + 2,
          scrollTop: Math.round(pb.scrollTop),
        };
      });
      t.equal([backToCards.scene, backToCards.returnTo, backToCards.activeId, backToCards.btnVisibleInBody],
        ['cards', 'title', 'b-cards-trail', true],
        'Back on #sc-trail returns cleanly to #sc-cards with focus & scroll restored to #b-cards-trail');

      // Press Back on #sc-cards -> returns cleanly to #sc-title (ZERO back-loop!)
      await press('#sc-cards [data-back]');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });
      t.equal(await p.evaluate(() => S.scene), 'title', 'Back on #sc-cards returns cleanly to #sc-title with zero back-loop');

      // 2. Clicking #b-trail-lead when #sc-trail was opened from #sc-cards also stays loop-free
      await press('#b-cards');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await p.evaluate(() => $('b-cards-trail').scrollIntoView({ block: 'center', behavior: 'auto' }));
      await press('#b-cards-trail');
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      await press('#b-trail-lead');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await press('#sc-cards [data-back]');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });
      t.equal(await p.evaluate(() => S.scene), 'title', 'Cards -> Trail -> #b-trail-lead -> Cards -> Back returns cleanly to Title');

      // 3. Reverse path: Title -> Trail -> #b-trail-lead -> Cards -> Back -> Trail -> Back -> Title (no loop)
      await press('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      await press('#b-trail-lead');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await press('#sc-cards [data-back]');
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      await press('#sc-trail [data-back]');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });
      t.equal(await p.evaluate(() => S.scene), 'title', 'Title -> Trail -> Cards -> Back -> Trail -> Back returns cleanly to Title');

      // 4. Compact 320x568 bigText fit check on mobile with all 24 solved
      if (mobile) {
        const origVp = p.viewportSize();
        await p.setViewportSize({ width: 320, height: 568 });
        await t.game('act', 'setting', 'bigText', true);
        await press('#b-cards');
        await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
        await p.evaluate(() => $('b-cards-trail').scrollIntoView({ block: 'center', behavior: 'auto' }));
        await press('#b-cards-trail');
        await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
        await t.waitFrames(2);
        const m320 = await inspectTrailTop();
        t.equal(m320.scrollTop, 0, '320x568 bigText: #sc-trail opens at scrollTop 0');
        t.expect(!m320.jumpHidden && m320.jumpRect.h >= 45 && m320.pbOverflowX <= 1 && m320.docOverflowX <= 0,
          `320x568 bigText: #b-trail-sci-jump >= 45px tall with zero overflow (${JSON.stringify(m320.jumpRect)}, pb=${m320.pbOverflowX}, doc=${m320.docOverflowX})`);
        await saveShot(t, 'trail-ring2-jump-320-bigtext');
        await t.game('act', 'setting', 'bigText', false);
        if (origVp) await p.setViewportSize(origVp);
      }

      // 5. Partial Ring 2 (1/12 solved: #13 solved, #14..#15 unsolved) -> #b-trail-sci-jump jumps to #13 (where solved fact is)
      await seedTrailProgress(t, 12, 1);
      await press('#b-cards');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await p.evaluate(() => $('b-cards-trail').scrollIntoView({ block: 'center', behavior: 'auto' }));
      await press('#b-cards-trail');
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      await t.waitFrames(2);
      const top1 = await inspectTrailTop();
      t.equal([top1.scrollTop, top1.jumpHidden, top1.jumpText], [0, false, 'Jump to Spring Science (1/12 facts)'],
        '1/12 Ring 2: #b-trail-sci-jump shows 1/12 facts at scrollTop 0');
      await press('#b-trail-sci-jump');
      await t.waitFrames(2);
      t.equal(await p.evaluate(() => document.activeElement?.dataset?.level || ''), 'valley-of-vapors',
        '1/12 Ring 2: #b-trail-sci-jump focuses #13 Valley of Vapors (first Ring 2 stop)');
      await press('#sc-trail [data-back]');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      t.equal(await p.evaluate(() => document.activeElement?.id || ''), 'b-cards-trail',
        '1/12 Ring 2: Back returns to #sc-cards with focus on #b-cards-trail');

      // 6. Ring 2 locked (0 solves) -> #b-trail-sci-jump stays hidden
      await seedTrailProgress(t, 0, 0);
      await press('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      t.equal(await p.$eval('#b-trail-sci-jump', el => el.hidden), true,
        'Ring 2 locked: #b-trail-sci-jump stays hidden');
    },
  },
];
