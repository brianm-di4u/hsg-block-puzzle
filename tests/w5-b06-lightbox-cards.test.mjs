// WF-7 W5-B06 — W6-S4-05:
// 1) desktop_lightbox_no_pillarbox_strips: On 1280x800 desktop (both painted WebP
//    and ?art=0 procedural fallback), .lb-frame hugs its child artwork with <= 2px
//    horizontal difference (eliminating the 41px dark pillarbox strips) and stays
//    flush without horizontal overflow on mobile and short-landscape viewports.
// 2) fact_cards_all_shows_bathhouse_row_heading: On desktop and mobile, Fact Cards
//    opens on default All (27) with a visible #sec-places > h3 "Bathhouse Row"
//    directly above #cards-sub ("X of 12 collected"), matching #sec-eras & #sec-water.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W5_B06_OUT || '';

async function saveShot(t, name) {
  await t.shot(name, { wait: false });
  if (OUT_DIR) {
    const dir = join(OUT_DIR, 'frames', 'w6-s4-05', t.viewport);
    await mkdir(dir, { recursive: true });
    await t.page.screenshot({ path: join(dir, `${name}.png`), animations: 'allow' });
  }
}

async function measureLightboxFrame(page, mode) {
  return page.evaluate((m) => {
    const sc = document.getElementById('sc-lightbox');
    const body = sc.querySelector('.panel-body');
    const frame = sc.querySelector('.lb-frame');
    const fcs = getComputedStyle(frame);
    const fr = frame.getBoundingClientRect();
    const borderL = parseFloat(fcs.borderLeftWidth) || 0;
    const borderR = parseFloat(fcs.borderRightWidth) || 0;
    const padL = parseFloat(fcs.paddingLeft) || 0;
    const padR = parseFloat(fcs.paddingRight) || 0;
    const frameInnerW = fr.width - borderL - borderR - padL - padR;
    const img = document.getElementById('lb-img');
    const fb = document.getElementById('lb-fallback');
    const media = m === 'fallback' ? fb : img;
    const mr = media.getBoundingClientRect();
    const innerLeft = fr.left + borderL + padL;
    const innerRight = fr.right - borderR - padR;
    return {
      mode: m,
      vw: window.innerWidth,
      vh: window.innerHeight,
      frameW: +fr.width.toFixed(2),
      frameInnerW: +frameInnerW.toFixed(2),
      mediaW: +mr.width.toFixed(2),
      mediaH: +mr.height.toFixed(2),
      ratio: +(mr.width / Math.max(1, mr.height)).toFixed(3),
      widthDiff: +Math.abs(frameInnerW - mr.width).toFixed(2),
      leftGap: +(mr.left - innerLeft).toFixed(2),
      rightGap: +(innerRight - mr.right).toFixed(2),
      imgVisible: getComputedStyle(img).display !== 'none',
      fbHidden: !!fb.hidden,
      horizOverflow: body.scrollWidth - body.clientWidth,
      docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
    };
  }, mode);
}

export const tests = [
  {
    name: 'W6-S4-05 (desktop_lightbox_no_pillarbox_strips): brass .lb-frame hugs painted WebP and ?art=0 fallback within <=2px on desktop & responsive viewports',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      // Open Fact Cards and open Era Postcard Lightbox for Ancient Valley (era 0, always unlocked).
      await p.click('#b-cards');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await p.evaluate(() => openLightbox(0));
      await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
      await p.waitForFunction(() => {
        const im = document.getElementById('lb-img');
        return im && im.complete && im.naturalWidth > 0 && im.naturalHeight > 0;
      }, null, { timeout: 10000 });
      await t.waitFrames(2);

      // 1. Desktop 1280x800 painted WebP (Light)
      const painted = await measureLightboxFrame(p, 'painted');
      t.expect(painted.imgVisible && painted.fbHidden, 'painted mode shows #lb-img and hides #lb-fallback');
      t.expect(painted.widthDiff <= 2,
        `desktop painted .lb-frame innerW (${painted.frameInnerW}) must match imgW (${painted.mediaW}) within <=2px (diff=${painted.widthDiff}, leftGap=${painted.leftGap}, rightGap=${painted.rightGap})`);
      t.expect(painted.leftGap <= 1.5 && painted.rightGap <= 1.5,
        `desktop painted has no pillarbox strips (leftGap=${painted.leftGap}, rightGap=${painted.rightGap})`);
      t.expect(Math.abs(painted.ratio - 1.6) <= 0.03, `painted aspect ratio stays 16:10 (got ${painted.ratio})`);
      t.expect(painted.horizOverflow <= 1 && painted.docOverflowX <= 0,
        `desktop painted no horizontal overflow (body=${painted.horizOverflow}, doc=${painted.docOverflowX})`);
      await saveShot(t, 'w6-s4-05-lb-painted-light');

      // Dark theme painted check
      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      const paintedDark = await measureLightboxFrame(p, 'painted');
      t.expect(paintedDark.widthDiff <= 2, `desktop painted dark diff <=2px (diff=${paintedDark.widthDiff})`);
      await saveShot(t, 'w6-s4-05-lb-painted-dark');
      await t.game('act', 'setting', 'theme', 'light');

      // 2. Desktop 1280x800 procedural fallback (?art=0)
      const baseUrl = p.url().split('#')[0];
      const artOffUrl = baseUrl + (baseUrl.includes('?') ? '&' : '?') + 'art=0';
      await p.goto(artOffUrl, { waitUntil: 'load' });
      await p.waitForFunction(() => !!window.__game);
      await p.click('#b-cards');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await p.evaluate(() => openLightbox(0));
      await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
      await t.waitFrames(2);

      const fallback = await measureLightboxFrame(p, 'fallback');
      t.expect(!fallback.imgVisible && !fallback.fbHidden, '?art=0 mode hides #lb-img and shows #lb-fallback');
      t.expect(fallback.mediaW >= 600, `desktop ?art=0 fallback fills desktop showcase width (mediaW=${fallback.mediaW})`);
      t.expect(fallback.widthDiff <= 2,
        `desktop ?art=0 .lb-frame innerW (${fallback.frameInnerW}) must match fallbackW (${fallback.mediaW}) within <=2px (diff=${fallback.widthDiff}, leftGap=${fallback.leftGap}, rightGap=${fallback.rightGap})`);
      t.expect(Math.abs(fallback.ratio - 1.6) <= 0.03, `desktop ?art=0 fallback keeps 16:10 ratio (got ${fallback.ratio})`);
      t.expect(fallback.horizOverflow <= 1 && fallback.docOverflowX <= 0,
        `desktop ?art=0 fallback no horizontal overflow (body=${fallback.horizOverflow}, doc=${fallback.docOverflowX})`);
      await saveShot(t, 'w6-s4-05-lb-fallback-light');

      // 3. Responsive sanity on mobile portrait (390x844) & ultra-short landscape (640x320) with fallback
      const origVp = p.viewportSize();
      for (const vp of [{ width: 390, height: 844 }, { width: 640, height: 320 }]) {
        await p.setViewportSize(vp);
        await t.waitFrames(2);
        const m = await measureLightboxFrame(p, 'fallback');
        t.expect(m.widthDiff <= 2, `${vp.width}x${vp.height} fallback diff <=2px (diff=${m.widthDiff}, frameInnerW=${m.frameInnerW}, mediaW=${m.mediaW})`);
        t.expect(m.horizOverflow <= 1 && m.docOverflowX <= 0, `${vp.width}x${vp.height} fallback no overflow`);
      }
      if (origVp) await p.setViewportSize(origVp);
    },
  },
  {
    name: 'W6-S4-05 (fact_cards_all_shows_bathhouse_row_heading): default All (27) view renders visible Bathhouse Row h3 above cards-sub matching Eras and Water',
    async run(t) {
      const p = t.page;
      await p.click('#b-cards');
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await t.waitFrames(2);

      const info = await p.evaluate(() => {
        const allTab = document.getElementById('ctab-all');
        const tabs = document.getElementById('cards-tabs');
        const secPlaces = document.getElementById('sec-places');
        const secEras = document.getElementById('sec-eras');
        const secWater = document.getElementById('sec-water');
        const hPlaces = secPlaces?.querySelector('h3');
        const hEras = secEras?.querySelector('h3');
        const hWater = secWater?.querySelector('h3');
        const sub = document.getElementById('cards-sub');
        const styleOf = el => {
          if (!el) return null;
          const cs = getComputedStyle(el);
          const r = el.getBoundingClientRect();
          return {
            text: el.textContent.trim(),
            display: cs.display,
            fontFamily: cs.fontFamily,
            fontSize: cs.fontSize,
            fontWeight: cs.fontWeight,
            color: cs.color,
            top: +r.top.toFixed(1),
            bottom: +r.bottom.toFixed(1),
            width: +r.width.toFixed(1),
            height: +r.height.toFixed(1),
          };
        };
        const subR = sub.getBoundingClientRect();
        const tabsR = tabs.getBoundingClientRect();
        return {
          allPressed: allTab?.getAttribute('aria-pressed'),
          allText: allTab?.textContent.trim(),
          placesHidden: !!secPlaces?.hidden,
          erasHidden: !!secEras?.hidden,
          waterHidden: !!secWater?.hidden,
          hPlaces: styleOf(hPlaces),
          hEras: styleOf(hEras),
          hWater: styleOf(hWater),
          subText: sub?.textContent.trim() || '',
          subTop: +subR.top.toFixed(1),
          tabsBottom: +tabsR.bottom.toFixed(1),
          isImmediatePrev: !!(hPlaces && hPlaces.nextElementSibling === sub),
          docOverflowX: document.documentElement.scrollWidth - window.innerWidth,
        };
      });

      t.equal(info.allPressed, 'true', 'All (27) tab is active by default');
      t.expect(/All \(27\)/.test(info.allText), `All tab label intact: "${info.allText}"`);
      t.equal([info.placesHidden, info.erasHidden, info.waterHidden], [false, false, false],
        'All (27) shows Places, Eras, and Water sections');
      t.expect(!!info.hPlaces, '#sec-places must render an <h3> heading');
      if (info.hPlaces) {
        t.equal(info.hPlaces.text, 'Bathhouse Row', '#sec-places h3 text must be "Bathhouse Row"');
        t.expect(info.hPlaces.display !== 'none' && info.hPlaces.width > 0 && info.hPlaces.height > 0,
          `#sec-places h3 must be visible: ${JSON.stringify(info.hPlaces)}`);
        t.expect(info.isImmediatePrev, '#sec-places h3 sits directly before #cards-sub in DOM');
        t.expect(info.hPlaces.top >= info.tabsBottom - 1,
          `Bathhouse Row h3 (${info.hPlaces.top}) renders cleanly below filter tabs (${info.tabsBottom})`);
        t.expect(info.hPlaces.bottom <= info.subTop + 2 && (info.subTop - info.hPlaces.bottom) <= 20,
          `Bathhouse Row h3 (${info.hPlaces.bottom}) sits directly above #cards-sub (${info.subTop})`);
        t.equal(info.hPlaces.fontSize, info.hEras.fontSize, 'Bathhouse Row h3 fontSize matches Era postcards h3');
        t.equal(info.hPlaces.fontWeight, info.hEras.fontWeight, 'Bathhouse Row h3 fontWeight matches Era postcards h3');
        t.equal(info.hPlaces.fontFamily, info.hWater.fontFamily, 'Bathhouse Row h3 fontFamily matches Water cards h3');
        t.equal(info.hPlaces.color, info.hEras.color, 'Bathhouse Row h3 color matches Era postcards h3');
      }
      t.expect(/\d+ of 12 collected/.test(info.subText), `#cards-sub displays "X of 12 collected": "${info.subText}"`);
      t.expect(info.docOverflowX <= 0, `no horizontal overflow on Fact Cards (overflowX=${info.docOverflowX})`);
      await saveShot(t, 'w6-s4-05-cards-all-light');

      // Dark theme check
      await t.game('act', 'setting', 'theme', 'dark');
      await t.waitFrames(2);
      await saveShot(t, 'w6-s4-05-cards-all-dark');
      await t.game('act', 'setting', 'theme', 'light');

      // Tab filtering still toggles #sec-places cleanly
      await p.click('#ctab-eras');
      t.equal(await p.$eval('#sec-places', e => e.hidden), true, 'Era Postcards tab hides #sec-places');
      await p.click('#ctab-places');
      t.equal(await p.$eval('#sec-places', e => e.hidden), false, 'Bathhouse Row tab shows #sec-places');
      await p.click('#ctab-all');
      t.equal(await p.$eval('#sec-places', e => e.hidden), false, 'All (27) tab shows #sec-places');
    },
  },
];
