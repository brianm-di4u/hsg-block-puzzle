// WF-7 Wave 5, Batch W5-B08 — W6-S1-08:
// trail_ring2_row_cells_align_evenly:
// On 1280x800 desktop with Ring 2 unlocked, stop #13 solved, and stops #14-#15 unsolved,
// cards #13, #14, and #15 share aligned top and bottom edges within 2 px with zero empty
// vertical void under unsolved siblings, 'Read fact' is integrated flush into #13's card
// footer at >= 44 px height, preserves strictly 24 #levels buttons, passes Light/Dark WCAG
// contrast, and opens #sc-fact on click, Enter, and Space (restoring focus on close).
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B08_OUT || '';
const STORE_KEY = 'hs-thermal-blocks-v1';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-08', t.viewport);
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

async function seedTrailState(t, solvedRing2Count) {
  await t.page.evaluate(([sk, n2]) => {
    localStorage.clear();
    const sv = defaultSave();
    sv.settings.tipsSeen = true;
    sv.settings.motion = 'reduced';
    const r1 = LEVELS.slice(0, 12).map(l => l.id);
    const r2 = LEVELS.slice(12, 12 + n2).map(l => l.id);
    sv.trail.done = [...r1, ...r2];
    sv.trail.stars = Object.fromEntries(sv.trail.done.map(id => [id, 2]));
    for (const id of r2) sv.trail.stars[id] = 3;
    localStorage.setItem(sk, JSON.stringify(sv));
  }, [STORE_KEY, solvedRing2Count]);
  await t.reload();
}

export const tests = [
  {
    name: 'W6-S1-08 trail_ring2_row_cells_align_evenly: Ring 2 cards #13-#15 align top/bottom within 2px with integrated >=44px Read fact footer and click/Enter/Space activation',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';

      await seedTrailState(t, 1); // #13 valley-of-vapors solved; #14 & #15 unsolved
      await t.game('act', 'setting', 'theme', 'light');
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      await t.waitFrames(2);

      // Scroll Ring 2 heading into view so row #13-#15 is cleanly visible in viewport & screenshots.
      await p.evaluate(() => {
        const h = document.querySelector('#levels h3.ring');
        if (h) h.scrollIntoView({ block: 'start', behavior: 'auto' });
      });
      await t.waitFrames(2);

      const measure = async () => p.evaluate(() => {
        const b13 = document.querySelector('#levels button[data-level="valley-of-vapors"]');
        const c13 = b13?.closest('.lv-card') || b13;
        const f13 = document.querySelector('#levels [data-fact="valley-of-vapors"]');
        const b14 = document.querySelector('#levels button[data-level="boiling-springs"]');
        const c14 = b14?.closest('.lv-card') || b14;
        const f14 = document.querySelector('#levels [data-fact="boiling-springs"]');
        const b15 = document.querySelector('#levels button[data-level="four-principal-springs"]');
        const c15 = b15?.closest('.lv-card') || b15;
        const rect = el => {
          if (!el) return null;
          const r = el.getBoundingClientRect();
          return { left: +r.left.toFixed(2), right: +r.right.toFixed(2), top: +r.top.toFixed(2), bottom: +r.bottom.toFixed(2), w: +r.width.toFixed(2), h: +r.height.toFixed(2) };
        };
        const fcs = f13 ? getComputedStyle(f13) : null;
        const panelBg = getComputedStyle(document.querySelector('#sc-trail .panel')).backgroundColor;
        const pb = document.querySelector('#sc-trail .panel-body');
        return {
          levelBtnCount: document.querySelectorAll('#levels button').length,
          separate: !!(b13 && f13 && !b13.contains(f13) && !f13.contains(b13)),
          c13: rect(c13),
          b13: rect(b13),
          f13: rect(f13),
          c14: rect(c14),
          f14: rect(f14),
          c15: rect(c15),
          factColors: fcs ? { fg: fcs.color, bg: fcs.backgroundColor, border: fcs.borderBottomColor, panelBg } : null,
          pbOverflowX: pb ? pb.scrollWidth - pb.clientWidth : 0,
          docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      const mLight = await measure();
      t.equal(mLight.levelBtnCount, 24, '#levels button count remains strictly 24');
      t.equal(mLight.separate, true, 'Read fact stays separate from replay button');
      t.expect(mLight.f13 && mLight.f13.h >= 44 && mLight.f13.w >= 44,
        `Read fact target >= 44x44 (${mLight.f13?.w}x${mLight.f13?.h})`);
      t.expect(mLight.pbOverflowX <= 1 && mLight.docOverflowX <= 0,
        `no horizontal overflow (pb=${mLight.pbOverflowX}, doc=${mLight.docOverflowX})`);

      // Flush integrated footer inside #13 (zero detached vertical gap, matched left/right edges)
      const seamGap = +(mLight.f13.top - mLight.b13.bottom).toFixed(2);
      t.expect(seamGap <= 1 && seamGap >= -2,
        `Read fact integrates flush at bottom of #13 card (gap=${seamGap}px)`);
      t.expect(Math.abs(mLight.f13.left - mLight.b13.left) <= 1 && Math.abs(mLight.f13.right - mLight.b13.right) <= 1,
        `Read fact aligns horizontally with #13 card edges (btn=${mLight.b13.left}..${mLight.b13.right}, fact=${mLight.f13.left}..${mLight.f13.right})`);

      if (!mobile) {
        // Desktop 3-column row alignment: #13, #14, and #15 share top & bottom edges within <= 2 px!
        const topDiff14 = Math.abs(mLight.c13.top - mLight.c14.top);
        const topDiff15 = Math.abs(mLight.c13.top - mLight.c15.top);
        const botDiff14 = Math.abs(mLight.c13.bottom - mLight.c14.bottom);
        const botDiff15 = Math.abs(mLight.c13.bottom - mLight.c15.bottom);
        const botDiff1415 = Math.abs(mLight.c14.bottom - mLight.c15.bottom);
        t.expect(topDiff14 <= 2 && topDiff15 <= 2,
          `desktop cards #13-#15 align top edges within 2px (diffs: ${topDiff14.toFixed(2)}px, ${topDiff15.toFixed(2)}px)`);
        t.expect(botDiff14 <= 2 && botDiff15 <= 2 && botDiff1415 <= 2,
          `desktop cards #13-#15 align bottom edges within 2px with zero void under unsolved siblings (c13=${mLight.c13.bottom}, c14=${mLight.c14.bottom}, c15=${mLight.c15.bottom}, diffs=${botDiff14.toFixed(2)}/${botDiff15.toFixed(2)}px)`);
      }

      // Light-theme WCAG contrast check on Read fact
      const fgL = parseRgb(mLight.factColors.fg), bgL = parseRgb(mLight.factColors.bg), bdrL = parseRgb(mLight.factColors.border), panL = parseRgb(mLight.factColors.panelBg);
      t.expect(contrastRatio(fgL, bgL) >= 4.5, `Light Read fact text contrast >= 4.5:1 (got ${contrastRatio(fgL, bgL)})`);
      t.expect(contrastRatio(bdrL, panL) >= 3.0, `Light Read fact border contrast >= 3:1 (got ${contrastRatio(bdrL, panL)})`);
      await saveShot(t, 'ring2-1solved-light');

      // Dark-theme WCAG contrast + screenshot
      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      const mDark = await measure();
      const fgD = parseRgb(mDark.factColors.fg), bgD = parseRgb(mDark.factColors.bg), bdrD = parseRgb(mDark.factColors.border), panD = parseRgb(mDark.factColors.panelBg);
      t.expect(contrastRatio(fgD, bgD) >= 4.5, `Dark Read fact text contrast >= 4.5:1 (got ${contrastRatio(fgD, bgD)})`);
      t.expect(contrastRatio(bdrD, panD) >= 3.0, `Dark Read fact border contrast >= 3:1 (got ${contrastRatio(bdrD, panD)})`);
      await saveShot(t, 'ring2-1solved-dark');
      await t.game('act', 'setting', 'theme', 'light');
      await t.waitFrames(1);

      // Verify Read fact opens #sc-fact via click/tap, Enter, AND Space, restoring focus each time!
      const expectedFact = await p.evaluate(() => LEVELS[12].fact);
      for (const method of (mobile ? ['tap', 'Enter', 'Space'] : ['click', 'Enter', 'Space'])) {
        if (method === 'tap') {
          await p.locator('#levels [data-fact="valley-of-vapors"]').tap();
        } else if (method === 'click') {
          await p.locator('#levels [data-fact="valley-of-vapors"]').click();
        } else {
          await p.focus('#levels [data-fact="valley-of-vapors"]');
          await p.keyboard.press(method);
        }
        await p.waitForSelector('#sc-fact.on', { timeout: 4000 });
        const cardTxt = await p.textContent('#fact-card');
        t.expect(cardTxt.includes(expectedFact), `${method}: opens Valley of Vapors authored Spring fact`);
        await p.keyboard.press('Escape');
        await p.waitForFunction(() => !$('sc-fact').classList.contains('on'), null, { timeout: 4000 });
        const refocused = await p.evaluate(() => document.activeElement?.dataset?.fact || '');
        t.equal(refocused, 'valley-of-vapors', `${method}: closing fact modal restores focus to Read fact`);
      }

      // Desktop multi-solved row check: #13 & #14 solved, #15 unsolved -> all 3 cards AND both Read fact footers align!
      if (!mobile) {
        await seedTrailState(t, 2);
        await p.click('#sc-title [data-go="trail"]');
        await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
        await p.evaluate(() => {
          const h = document.querySelector('#levels h3.ring');
          if (h) h.scrollIntoView({ block: 'start', behavior: 'auto' });
        });
        await t.waitFrames(2);
        const m2 = await measure();
        t.expect(Math.abs(m2.c13.bottom - m2.c14.bottom) <= 2 && Math.abs(m2.c13.bottom - m2.c15.bottom) <= 2,
          `2-solved row aligns #13/#14/#15 bottoms within 2px (${m2.c13.bottom}, ${m2.c14.bottom}, ${m2.c15.bottom})`);
        t.expect(Math.abs(m2.f13.top - m2.f14.top) <= 2 && Math.abs(m2.f13.bottom - m2.f14.bottom) <= 2,
          `2-solved row aligns #13 and #14 Read fact footers (${m2.f13.top}..${m2.f13.bottom} vs ${m2.f14.top}..${m2.f14.bottom})`);
        await saveShot(t, 'ring2-2solved-light');
      }
    },
  },
];
