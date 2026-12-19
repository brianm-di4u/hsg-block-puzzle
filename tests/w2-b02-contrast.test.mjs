// W2-S1-08 (+ W2-S2-05, W5-S2-02, W5-S5-19):
// Separate functional brass ink (--brass-ink) from decorative #C9A23F trim,
// add non-color status marks & accessible names, preserve muted Settings control
// contrast without aria-disabled, and fix dark HUD active/focus contrast under reduced motion.
import fs from 'node:fs';
import path from 'node:path';

function parseRgb(str) {
  if (!str) return null;
  const m = str.match(/[\d.]+/g);
  if (!m || m.length < 3) return null;
  return [Number(m[0]), Number(m[1]), Number(m[2]), m.length >= 4 ? Number(m[3]) : 1];
}
function blendOver(fg, bg) {
  const a = fg[3] == null ? 1 : fg[3];
  return [
    Math.round(fg[0] * a + bg[0] * (1 - a)),
    Math.round(fg[1] * a + bg[1] * (1 - a)),
    Math.round(fg[2] * a + bg[2] * (1 - a)),
  ];
}
function lum(rgb) {
  const f = v => {
    const n = v / 255;
    return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
}
function ratio(a, b) {
  const la = lum(a), lb = lum(b);
  return +((Math.max(la, lb) + 0.05) / (Math.min(la, lb) + 0.05)).toFixed(2);
}

// Sample real composited pixels inside a bounding box from a PNG screenshot (verifies rendered output).
async function sampleBoxColors(page, buf, rect) {
  return page.evaluate(async ({ png, r }) => {
    const img = new Image();
    img.src = 'data:image/png;base64,' + png;
    await img.decode();
    const cv = document.createElement('canvas');
    cv.width = img.width; cv.height = img.height;
    const ctx = cv.getContext('2d');
    ctx.drawImage(img, 0, 0);
    const s = img.width / innerWidth;
    const x0 = Math.max(0, Math.floor(r.x * s)), y0 = Math.max(0, Math.floor(r.y * s));
    const x1 = Math.min(img.width - 1, Math.ceil((r.x + r.width) * s));
    const y1 = Math.min(img.height - 1, Math.ceil((r.y + r.height) * s));
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
    const data = ctx.getImageData(x0, y0, w, h).data;
    const f = v => { const n = v / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; };
    let minL = 1, maxL = 0, minRgb = [0, 0, 0], maxRgb = [255, 255, 255];
    for (let i = 0; i < data.length; i += 4) {
      const rgb = [data[i], data[i + 1], data[i + 2]];
      const L = 0.2126 * f(rgb[0]) + 0.7152 * f(rgb[1]) + 0.0722 * f(rgb[2]);
      if (L < minL) { minL = L; minRgb = rgb; }
      if (L > maxL) { maxL = L; maxRgb = rgb; }
    }
    return {
      minRgb, maxRgb,
      spanRatio: +((maxL + 0.05) / (minL + 0.05)).toFixed(2),
    };
  }, { png: buf.toString('base64'), r: rect });
}

export const tests = [
  {
    name: 'W2-S1-08 brass_status_contrast & tb_concept_earned_crest: Light/Dark functional marks, solved Hale crest tick, select rim, and decorative brass preserved',
    async run(t) {
      const p = t.page;
      await t.seed(11);
      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'motion', 'reduced');

      // Seed unplayed Daily, unread Fact cards + Records, returning Classic run, solved #1 Display Spring & #2 Hale (#3 open, #4-#8 locked).
      await p.evaluate(() => {
        newGame({ mode: 'classic', seed: 11 });
        S.score = 320;
        S.placed = 5;
        saveResume();
        SAVE.trail.done = ['display-spring', 'hale-bathhouse'];
        SAVE.trail.stars = { 'display-spring': 3, 'hale-bathhouse': 3 };
        SAVE.ach['first-soak'] = '2026-12-10';
        UI.seenCards = 0;
        UI.seenGoals = 0;
        UI.freshCards.add('place:hale-bathhouse');
        persist();
        showScene('title');
      });

      const themes = [
        { name: 'light', setting: 'light', scheme: 'light', paper: [242, 239, 232] },
        { name: 'dark-explicit', setting: 'dark', scheme: 'light', paper: [19, 28, 30] },
        { name: 'dark-system', setting: 'system', scheme: 'dark', paper: [19, 28, 30] },
      ];

      for (const th of themes) {
        await p.emulateMedia({ colorScheme: th.scheme });
        await t.game('act', 'setting', 'theme', th.setting);
        await p.evaluate(() => {
          UI.seenCards = 0; UI.seenGoals = 0;
          UI.freshCards.add('place:hale-bathhouse');
          showScene('title');
        });
        await t.waitFrames(2);

        const titleMetrics = await p.evaluate(() => {
          const panel = document.querySelector('#sc-title .panel');
          const daily = document.querySelector('#sc-title [data-mode="daily"]');
          const cards = $('b-cards');
          const recs = $('b-records');
          const newBtn = $('b-classic');
          const rootStyle = getComputedStyle(document.documentElement);
          const cs = (el, pseudo) => getComputedStyle(el, pseudo);
          return {
            paperBg: cs(document.body).backgroundColor,
            panelBg: cs(panel).backgroundColor,
            panelBorder: cs(panel).borderTopColor,
            panelBgImg: cs(panel).backgroundImage,
            colorBorder: rootStyle.getPropertyValue('--color-border').trim(),
            brassInk: rootStyle.getPropertyValue('--brass-ink').trim(),
            daily: {
              unplayed: daily.classList.contains('unplayed'),
              bg: cs(daily).backgroundColor,
              border: cs(daily).borderTopColor,
              aria: daily.getAttribute('aria-label') || '',
              afterContent: cs(daily, '::after').content,
              afterBg: cs(daily, '::after').backgroundColor,
              afterColor: cs(daily, '::after').color,
            },
            cards: {
              unread: cards.classList.contains('unread'),
              bg: cs(cards).backgroundColor,
              border: cs(cards).borderTopColor,
              aria: cards.getAttribute('aria-label') || '',
              afterContent: cs(cards, '::after').content,
              afterBg: cs(cards, '::after').backgroundColor,
              afterColor: cs(cards, '::after').color,
            },
            recs: {
              unread: recs.classList.contains('unread'),
              bg: cs(recs).backgroundColor,
              border: cs(recs).borderTopColor,
              aria: recs.getAttribute('aria-label') || '',
              afterContent: cs(recs, '::after').content,
              afterBg: cs(recs, '::after').backgroundColor,
              afterColor: cs(recs, '::after').color,
            },
            returningNew: {
              bg: cs(newBtn).backgroundColor,
              border: cs(newBtn).borderTopColor,
              color: cs(newBtn).color,
            },
          };
        });

        // Decorative brass & palette preserved (CD-WF5-02)
        t.equal(titleMetrics.panelBorder, 'rgb(201, 162, 63)', `${th.name}: .panel decorative brass #C9A23F kept`);
        t.expect(titleMetrics.panelBgImg.includes('svg'), `${th.name}: 4 corner diamonds preserved`);
        if (th.name === 'light') {
          t.equal(titleMetrics.paperBg, 'rgb(242, 239, 232)', 'light paper #F2EFE8 kept');
          t.equal(titleMetrics.colorBorder.toUpperCase(), '#CDBF9F', 'light --color-border #CDBF9F kept');
        } else {
          t.equal(titleMetrics.paperBg, 'rgb(19, 28, 30)', `${th.name}: dark travertine #131C1E kept`);
          t.equal(titleMetrics.colorBorder.toUpperCase(), '#38494C', `${th.name}: dark --color-border #38494C kept`);
        }

        // Unplayed Daily & Unread links: non-color wording ("New"), aria-label, >=3:1 badge/border, >=4.5:1 badge text
        for (const [k, item] of [['daily', titleMetrics.daily], ['cards', titleMetrics.cards], ['recs', titleMetrics.recs]]) {
          t.expect(/New/i.test(item.afterContent), `${th.name} ${k}: non-color "New" wording in ::after (got ${item.afterContent})`);
          t.expect(/new/i.test(item.aria), `${th.name} ${k}: accessible label announces new/unplayed (got "${item.aria}")`);
          const bg = parseRgb(item.bg), abg = parseRgb(item.afterBg), afg = parseRgb(item.afterColor), bdr = parseRgb(item.border);
          t.expect(ratio(abg, bg) >= 3.0, `${th.name} ${k}: badge fill vs button >= 3:1 (got ${ratio(abg, bg)})`);
          t.expect(ratio(afg, abg) >= 4.5, `${th.name} ${k}: badge text vs badge fill >= 4.5:1 (got ${ratio(afg, abg)})`);
          t.expect(ratio(bdr, bg) >= 3.0, `${th.name} ${k}: status border vs button >= 3:1 (got ${ratio(bdr, bg)})`);
        }
        // Returning Title New button border & text
        const nbBg = parseRgb(titleMetrics.returningNew.bg);
        const nbPanel = parseRgb(titleMetrics.panelBg);
        const nbBdr = parseRgb(titleMetrics.returningNew.border);
        const nbFg = parseRgb(titleMetrics.returningNew.color);
        t.expect(ratio(nbBdr, nbPanel) >= 3.0 && ratio(nbBdr, nbBg) >= 3.0,
          `${th.name}: returning New border >= 3:1 vs panel (${ratio(nbBdr, nbPanel)}) & fill (${ratio(nbBdr, nbBg)})`);
        t.expect(ratio(nbFg, nbBg) >= 4.5, `${th.name}: returning New text >= 4.5:1 (got ${ratio(nbFg, nbBg)})`);

        if (th.name !== 'dark-system') {
          await t.shot(`w2-b02-title-${th.name === 'light' ? 'light' : 'dark'}`);
        }

        // Open Fact cards -> unread state clears; return to Title and verify clear
        if (th.name === 'light') {
          await p.click('#b-cards');
          await p.waitForSelector('#sc-cards.on');
          await p.click('#sc-cards [data-back]');
          await p.waitForSelector('#sc-title.on');
          const afterCards = await p.evaluate(() => ({
            unread: $('b-cards').classList.contains('unread'),
            aria: $('b-cards').getAttribute('aria-label'),
            recsStillUnread: $('b-records').classList.contains('unread'),
          }));
          t.equal(afterCards.unread, false, 'Fact cards unread badge clears after visiting album');
          t.equal(afterCards.aria, null, 'Fact cards aria-label resets after seen');
          t.equal(afterCards.recsStillUnread, true, 'Records unread badge stays until Records visited');
          await p.click('#b-records');
          await p.waitForSelector('#sc-records.on');
          const recBorder = await p.evaluate(() => ({
            aqBdr: getComputedStyle($('rec-aquifer')).borderTopColor,
            aqBg: getComputedStyle($('rec-aquifer')).backgroundColor,
            gotBdr: getComputedStyle(document.querySelector('#rec-goals li.got')).borderTopColor,
            panelBg: getComputedStyle(document.querySelector('#sc-records .panel')).backgroundColor,
          }));
          t.expect(ratio(parseRgb(recBorder.aqBdr), parseRgb(recBorder.aqBg)) >= 3.0, 'Records aquifer border >= 3:1');
          t.expect(ratio(parseRgb(recBorder.gotBdr), parseRgb(recBorder.panelBg)) >= 3.0, 'Earned goal border >= 3:1');
          await p.click('#sc-records [data-back]');
          await p.waitForSelector('#sc-title.on');
          t.equal(await p.$eval('#b-records', e => e.classList.contains('unread')), false, 'Records unread clears after visit');
        }

        // Trail selector: check Hale BEFORE solving vs AFTER solving (tb_concept_earned_crest)
        await p.evaluate(() => {
          SAVE.trail.done = ['display-spring'];
          SAVE.trail.stars = { 'display-spring': 3 };
          showScene('trail');
        });
        const haleBefore = await p.evaluate(() => {
          const b = document.querySelectorAll('#row-strip button')[1];
          return {
            done: b.classList.contains('done'),
            beforeContent: getComputedStyle(b, '::before').content,
            aria: b.getAttribute('aria-label'),
            svgColor: getComputedStyle(b.querySelector('.row-svg')).color,
          };
        });
        t.equal(haleBefore.done, false, `${th.name}: Hale unsolved before solve`);
        t.expect(!haleBefore.beforeContent.includes('\u2713'), `${th.name}: unsolved Hale has no checkmark`);

        // Now solve Hale (#1 & #2 done -> #3 Maurice open, #4..#8 locked)
        await p.evaluate(() => {
          SAVE.trail.done = ['display-spring', 'hale-bathhouse'];
          SAVE.trail.stars = { 'display-spring': 3, 'hale-bathhouse': 3 };
          showScene('trail');
        });
        await t.waitFrames(2);
        const stripAudit = await p.evaluate(() => {
          const btns = [...document.querySelectorAll('#row-strip button')];
          const hale = btns[1], maurice = btns[2], superior = btns[0];
          const cs = (el, ps) => getComputedStyle(el, ps);
          return {
            names: btns.map(b => b.textContent),
            hale: {
              done: hale.classList.contains('done'),
              aria: hale.getAttribute('aria-label'),
              beforeContent: cs(hale, '::before').content,
              beforeColor: cs(hale, '::before').color,
              bg: cs(hale).backgroundColor,
              border: cs(hale).borderTopColor,
              color: cs(hale).color,
              svgColor: cs(hale.querySelector('.row-svg')).color,
              rect: hale.getBoundingClientRect().toJSON(),
            },
            maurice: {
              done: maurice.classList.contains('done'),
              disabled: maurice.disabled,
              beforeContent: cs(maurice, '::before').content,
              borderStyle: cs(maurice).borderTopStyle,
            },
            superior: {
              disabled: superior.disabled,
              borderStyle: cs(superior).borderTopStyle,
            },
          };
        });

        // Geographic order, pure labels, accessible solved announcement preserved
        t.equal(stripAudit.names, ['Superior', 'Hale', 'Maurice Spring Fountain', 'Fordyce', 'Quapaw', 'Ozark', 'Buckstaff', 'Lamar'],
          `${th.name}: Bathhouse Row street order N->S unchanged`);
        t.equal(stripAudit.hale.aria, 'Hale Bathhouse, solved', `${th.name}: Hale solved aria-label unchanged`);
        // Persistent non-color shape distinguishing solved from open from locked
        t.expect(stripAudit.hale.beforeContent.includes('\u2713'), `${th.name}: solved Hale shows persistent checkmark beside #2 (got ${stripAudit.hale.beforeContent})`);
        t.expect(!stripAudit.maurice.beforeContent.includes('\u2713') && !stripAudit.maurice.disabled && stripAudit.maurice.borderStyle === 'solid',
          `${th.name}: open Maurice has solid rim and no checkmark`);
        t.expect(stripAudit.superior.disabled && stripAudit.superior.borderStyle === 'dashed',
          `${th.name}: locked Superior has dashed rim`);
        // Solved crest graphic & rim >= 3:1, label & tick >= 4.5:1
        const hBg = parseRgb(stripAudit.hale.bg);
        t.expect(ratio(parseRgb(stripAudit.hale.svgColor), hBg) >= 3.0,
          `${th.name}: solved Hale SVG crest >= 3:1 (got ${ratio(parseRgb(stripAudit.hale.svgColor), hBg)})`);
        t.expect(ratio(parseRgb(stripAudit.hale.border), hBg) >= 3.0,
          `${th.name}: solved Hale rim >= 3:1 (got ${ratio(parseRgb(stripAudit.hale.border), hBg)})`);
        t.expect(ratio(parseRgb(stripAudit.hale.color), hBg) >= 4.5,
          `${th.name}: solved Hale label >= 4.5:1 (got ${ratio(parseRgb(stripAudit.hale.color), hBg)})`);
        t.expect(ratio(parseRgb(stripAudit.hale.beforeColor), hBg) >= 4.5,
          `${th.name}: solved Hale #2 ✓ mark >= 4.5:1 (got ${ratio(parseRgb(stripAudit.hale.beforeColor), hBg)})`);

        if (th.name !== 'dark-system') {
          const shotName = `w2-b02-trail-strip-${th.name === 'light' ? 'light' : 'dark'}`;
          const shotInfo = await t.shot(shotName);
          const buf = fs.readFileSync(path.join(t.shotDir, shotInfo.file.split('/').pop()));
          const sampled = await sampleBoxColors(p, buf, stripAudit.hale.rect);
          t.log(shotName, 'hale sampled pixels:', JSON.stringify(sampled));
          t.expect(sampled.spanRatio >= 3.0, `${shotName}: rendered Hale crest pixels clear >= 3:1 (got ${sampled.spanRatio})`);
        }

        // Settings selector rim contrast (.set select)
        await p.evaluate(() => showScene('settings'));
        await t.waitFrames(1);
        const selMetrics = await p.evaluate(() => {
          const sel = $('s-difficulty');
          const panel = document.querySelector('#sc-settings .panel');
          const cs = getComputedStyle(sel);
          return {
            border: cs.borderTopColor,
            bg: cs.backgroundColor,
            fg: cs.color,
            panelBg: getComputedStyle(panel).backgroundColor,
          };
        });
        t.expect(ratio(parseRgb(selMetrics.border), parseRgb(selMetrics.panelBg)) >= 3.0,
          `${th.name}: .set select rim vs panel >= 3:1 (got ${ratio(parseRgb(selMetrics.border), parseRgb(selMetrics.panelBg))})`);
        t.expect(ratio(parseRgb(selMetrics.border), parseRgb(selMetrics.bg)) >= 3.0,
          `${th.name}: .set select rim vs fill >= 3:1 (got ${ratio(parseRgb(selMetrics.border), parseRgb(selMetrics.bg))})`);
        t.expect(ratio(parseRgb(selMetrics.fg), parseRgb(selMetrics.bg)) >= 4.5,
          `${th.name}: .set select text >= 4.5:1 (got ${ratio(parseRgb(selMetrics.fg), parseRgb(selMetrics.bg))})`);
      }

      await p.emulateMedia({ colorScheme: 'light' });
      await t.game('act', 'setting', 'theme', 'light');
    },
  },
  {
    name: 'W2-S1-08 tb_ui_local_ink & functional-ink: muted Settings controls, reduced-motion pressed/focused dark HUD, High Contrast & Forced Colors, 320px large text',
    async run(t) {
      const p = t.page;
      await t.seed(12);
      await t.game('act', 'setting', 'tipsSeen', true);

      // 1. Muted Settings controls in Light & Dark (ordinary, focused, large text) — NO opacity:.52, NO aria-disabled="true"
      for (const theme of ['light', 'dark']) {
        await t.game('act', 'setting', 'theme', theme);
        await t.game('act', 'setting', 'sound', false);
        await t.game('act', 'setting', 'bigText', true);
        await p.evaluate(() => showScene('settings'));
        await t.waitFrames(2);

        const mutedAudit = await p.evaluate(() => {
          const ids = ['s-volume', 's-sfx', 's-music', 's-musicvol', 's-ambience', 's-ambvol'];
          const panelBg = getComputedStyle(document.querySelector('#sc-settings .panel')).backgroundColor;
          const items = ids.map(id => {
            const el = $(id);
            const cs = getComputedStyle(el);
            return {
              id,
              dim: el.classList.contains('dim'),
              opacity: cs.opacity,
              ariaDisabled: el.getAttribute('aria-disabled'),
              disabled: el.disabled,
              borderStyle: cs.borderTopStyle,
              borderColor: cs.borderTopColor,
              bg: cs.backgroundColor,
              ariaValuetext: el.getAttribute('aria-valuetext'),
              ariaDesc: el.getAttribute('aria-description') || el.getAttribute('title') || '',
            };
          });
          return {
            panelBg,
            items,
            volOut: $('s-volume-val').textContent,
            musOut: $('s-musicvol-val').textContent,
            ambOut: $('s-ambvol-val').textContent,
          };
        });

        for (const it of mutedAudit.items) {
          t.equal(it.dim, true, `${theme} ${it.id}: carries .dim visual class`);
          t.equal(it.opacity, '1', `${theme} ${it.id}: opacity remains 1 (never dimmed via opacity:.52)`);
          t.equal(it.ariaDisabled, null, `${theme} ${it.id}: no aria-disabled="true" on mutable control (CD-WF5-06)`);
          t.equal(it.disabled, false, `${theme} ${it.id}: stays live and mutable`);
          if (it.id === 's-sfx' || it.id === 's-music' || it.id === 's-ambience') {
            t.equal(it.borderStyle, 'dashed', `${theme} ${it.id}: muted switch uses dashed border shape`);
            t.expect(ratio(parseRgb(it.borderColor), parseRgb(mutedAudit.panelBg)) >= 3.0,
              `${theme} ${it.id}: muted switch border >= 3:1 (got ${ratio(parseRgb(it.borderColor), parseRgb(mutedAudit.panelBg))})`);
            t.expect(/muted|off/i.test(it.ariaDesc), `${theme} ${it.id}: muted switch explains muted parent state`);
          } else {
            t.expect(/muted/i.test(it.ariaValuetext || ''), `${theme} ${it.id}: aria-valuetext says muted (got ${it.ariaValuetext})`);
          }
        }
        t.expect(/\(Off\)/.test(mutedAudit.volOut) && /\(Off\)/.test(mutedAudit.musOut) && /\(Off\)/.test(mutedAudit.ambOut),
          `${theme}: muted slider outputs state (Off): ${mutedAudit.volOut}, ${mutedAudit.musOut}, ${mutedAudit.ambOut}`);

        // Verify focus ring contrast on muted slider & mutability while muted
        await p.focus('#s-volume');
        await p.keyboard.press('ArrowRight');
        const focusAndMutate = await p.evaluate(() => {
          const el = $('s-volume');
          el.value = '80';
          el.dispatchEvent(new Event('input', { bubbles: true }));
          return {
            vol: SAVE.settings.volume,
            out: $('s-volume-val').textContent,
            outlineColor: getComputedStyle(el).outlineColor,
            panelBg: getComputedStyle(document.querySelector('#sc-settings .panel')).backgroundColor,
          };
        });
        t.equal(focusAndMutate.vol, 0.8, `${theme}: muted volume slider stays live and updates SAVE.settings.volume`);
        t.expect(focusAndMutate.out === '80% (Off)', `${theme}: muted volume output updates live (${focusAndMutate.out})`);
        t.expect(ratio(parseRgb(focusAndMutate.outlineColor), parseRgb(focusAndMutate.panelBg)) >= 3.0,
          `${theme}: muted slider focus outline >= 3:1`);

        await t.shot(`w2-b02-settings-muted-${theme}`);
      }

      // Reset sound on & bigText false, verify unmuted output drops (Off)
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'volume', 0.7);
      await t.game('act', 'setting', 'bigText', false);
      await t.game('act', 'setting', 'theme', 'light');
      t.equal(await p.textContent('#s-volume-val'), '70%', 'unmuted volume output returns to clean 70%');

      // 2. Active/pressed & focused dark HUD button in Light + Reduced Motion (CD-WF5-07, CD-WF5-13, W5-S2-02, W5-S5-19)
      await p.emulateMedia({ reducedMotion: 'reduce', colorScheme: 'light' });
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('newGame', { mode: 'classic', seed: 7 });
      await t.waitFrames(2);

      // Compact phone check too on mobile viewport
      if (t.viewport === 'mobile') {
        await p.setViewportSize({ width: 320, height: 568 });
        await t.game('act', 'setting', 'bigText', true);
        await t.waitFrames(2);
      }

      // Mute HUD sound button to verify muted HUD contrast & non-color slash + dashed border
      await p.click('#b-sound');
      await t.waitFrames(1);
      const hudMuted = await p.evaluate(() => {
        const b = $('b-sound');
        const cs = getComputedStyle(b);
        return {
          pressed: b.getAttribute('aria-pressed'),
          slashVisible: getComputedStyle($('snd-slash')).display !== 'none',
          borderStyle: cs.borderTopStyle,
          borderColor: cs.borderTopColor,
          color: cs.color,
          bg: cs.backgroundColor,
        };
      });
      t.equal(hudMuted.pressed, 'false', 'HUD sound button toggled to muted');
      t.equal(hudMuted.slashVisible, true, 'HUD muted sound button shows slash mark in grayscale');
      t.equal(hudMuted.borderStyle, 'dashed', 'HUD muted sound button shows dashed rim in grayscale');
      // Worst-case daylight sky composite (#D8D4C8)
      const sky = [216, 212, 200];
      const mutedBgComp = blendOver(parseRgb(hudMuted.bg), sky);
      const mutedBdrComp = blendOver(parseRgb(hudMuted.borderColor), sky);
      t.expect(ratio(parseRgb(hudMuted.color), mutedBgComp) >= 4.5,
        `HUD muted sound icon vs daylight-composited bg >= 4.5:1 (got ${ratio(parseRgb(hudMuted.color), mutedBgComp)})`);
      t.expect(ratio(mutedBdrComp, mutedBgComp) >= 3.0,
        `HUD muted sound rim vs daylight-composited bg >= 3:1 (got ${ratio(mutedBdrComp, mutedBgComp)})`);

      // Press #b-pause in Light Reduced Motion: must NOT use #144A52 (1.44:1), must keep fixed hit box (transform: none)
      const pauseRectBefore = await p.$eval('#b-pause', el => el.getBoundingClientRect().toJSON());
      await p.mouse.move(pauseRectBefore.x + pauseRectBefore.width / 2, pauseRectBefore.y + pauseRectBefore.height / 2);
      await p.mouse.down();
      await p.waitForTimeout(160);
      const pressedHud = await p.evaluate(() => {
        const b = $('b-pause');
        const cs = getComputedStyle(b);
        return {
          active: b.matches(':active'),
          rootClass: document.documentElement.className,
          transitionDuration: cs.transitionDuration,
          borderColor: cs.borderTopColor,
          bg: cs.backgroundColor,
          color: cs.color,
          transform: cs.transform,
          boxShadow: cs.boxShadow,
          rect: b.getBoundingClientRect().toJSON(),
        };
      });
      t.log('pressedHud', JSON.stringify(pressedHud));
      await t.shot('w2-b02-hud-pressed-reduced-light');
      await p.mouse.move(0, 0);
      await p.mouse.up();

      t.equal(pressedHud.active, true, 'HUD pause button is actively pressed (:active)');
      t.equal(pressedHud.transitionDuration, '0s', 'Reduced motion suppresses HUD button CSS transition');
      const pBdr = parseRgb(pressedHud.borderColor);
      const pBg = blendOver(parseRgb(pressedHud.bg), [8, 24, 28]);
      t.expect(ratio(pBdr, pBg) >= 3.0,
        `Reduced-motion Light active HUD border vs dark HUD bg >= 3:1 (got ${ratio(pBdr, pBg)}, border=${pressedHud.borderColor}, bg=${pressedHud.bg})`);
      t.expect(pressedHud.transform === 'none', `Reduced-motion active HUD keeps fixed hit box (transform=${pressedHud.transform})`);
      t.expect(Math.abs(pressedHud.rect.y - pauseRectBefore.y) < 0.5, 'Active HUD button does not shift vertically');
      t.expect(pressedHud.boxShadow.includes('inset'), 'Active HUD button adds inset ring for grayscale press state');

      // Keyboard focus on #b-pause: verify #7ADCC9 outline + dark backing halo
      await p.keyboard.press('Tab');
      await p.focus('#b-pause');
      // Simulate keyboard focus-visible check via computed styles & CSS rule inspection
      const hudFocusAudit = await p.evaluate(() => {
        const sheets = [...document.styleSheets].flatMap(s => [...s.cssRules].map(r => r.cssText)).join('\n');
        return {
          hasHudFocusHalo: /#hud button:focus-visible[^}]*box-shadow[^}]*(#08181c|rgb\(8,\s*24,\s*28\))/i.test(sheets),
          hasHighContrastMedia: /prefers-contrast:\s*more/i.test(sheets),
          hasForcedColorsFocus: /forced-colors:\s*active[\s\S]*Highlight/i.test(sheets),
        };
      });
      t.equal(hudFocusAudit.hasHudFocusHalo, true, 'HUD :focus-visible carries dark backing halo behind #7ADCC9 ring');
      t.equal(hudFocusAudit.hasHighContrastMedia, true, 'Stylesheet defines prefers-contrast: more high-contrast ink tokens');
      t.equal(hudFocusAudit.hasForcedColorsFocus, true, 'Stylesheet preserves badges, solved crests & focus in forced-colors: active');

      // High Contrast & Forced Colors live check (emulateMedia)
      await p.emulateMedia({ contrast: 'more', colorScheme: 'light' });
      await p.evaluate(() => showScene('title'));
      await t.waitFrames(1);
      const hcInk = await p.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--brass-ink').trim());
      t.expect(ratio(parseRgb(await p.evaluate(() => getComputedStyle(document.querySelector('#sc-title [data-mode="daily"]'), '::after').backgroundColor)),
        [242, 239, 232]) >= 4.5, `High Contrast light --brass-ink (${hcInk}) clears >= 4.5:1`);

      await p.emulateMedia({ contrast: 'no-preference', forcedColors: 'active', reducedMotion: 'no-preference' });
      await p.evaluate(() => showScene('settings'));
      await t.waitFrames(1);
      const fcSelect = await p.evaluate(() => getComputedStyle($('s-difficulty')).appearance);
      t.expect(fcSelect === 'auto' || fcSelect === 'menulist', `Forced colors restores native select appearance (got ${fcSelect})`);
      await p.emulateMedia({ forcedColors: 'none' });
      await t.game('act', 'setting', 'bigText', false);
    },
  },
];
