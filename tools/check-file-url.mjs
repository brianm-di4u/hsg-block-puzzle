#!/usr/bin/env node
// Opens the game from file:// (no server) in the harness's Chromium at both viewports and checks that the painted
// and rendered art decodes, the live water starts, a clear plays, and nothing errors or reaches the network.
//   node tools/check-file-url.mjs
// The test harness cannot do this itself: it blocks every URL that is not its own server.
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.resolve(HERE, '../shared/test-harness/package.json'));
const { chromium } = require('playwright');
const url = pathToFileURL(path.resolve(HERE, '..', 'index.html')).href;
const browser = await chromium.launch();
let failed = 0;
for (const [name, opts] of [['desktop', { viewport: { width: 1280, height: 800 } }], ['mobile', { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true }]]) {
  const ctx = await browser.newContext(opts), page = await ctx.newPage();
  const problems = [];
  page.on('pageerror', e => problems.push('page error: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') problems.push('console error: ' + m.text()); });
  page.on('request', r => { if (!r.url().startsWith('file:') && !r.url().startsWith('data:')) problems.push('network request: ' + r.url()); });
  await page.goto(url);
  await page.waitForFunction(() => !!window.__game);
  await page.evaluate(() => { const G = window.__game; G.newGame({ mode: 'classic' }); G.act('hideToast'); G.act('loadAllArt'); });
  await page.waitForFunction(() => window.__game.isIdle(), null, { timeout: 20000 });
  const art = await page.evaluate(() => window.__game.act('art'));
  const res = await page.evaluate(() => {
    const G = window.__game, b = new Array(81).fill(0);
    for (const r of [4, 5]) for (let c = 0; c < 8; c++) b[r * 9 + c] = 1 + (c % 6);
    G.setState({ board: b, tray: [{ id: 'i2v' }, { id: 'o1' }, { id: 'o4' }] });
    return G.act('place', 0, 4, 8);
  });
  await page.waitForTimeout(1500);
  if (art.failed.length) problems.push('failed art: ' + art.failed.join(', '));
  if (art.loaded.length !== art.files.length) problems.push('decoded ' + art.loaded.length + ' of ' + art.files.length + ' images');
  if (res.G !== 2) problems.push('clear did not play');
  // W3-S4-05 offline file:// gallery, lightbox, and #ov-hero bounded full-size art check (zero canvas taint errors, <=2 distinct full-size sources)
  await page.evaluate(() => {
    SAVE.best.classic = 5000;
    SAVE.eraMax = 6;
    persist();
    showScene('title');
  });
  await page.click('#b-cards');
  await page.waitForSelector('#sc-cards.on', { timeout: 5000 });
  const offOpen = await page.evaluate(() => window.__game.act('art'));
  if (offOpen.domSources.length !== 0) problems.push('file:// gallery bound eager DOM full-size imgs: ' + offOpen.domSources.join(','));
  if (offOpen.distinctFullSizeCount > 2) problems.push('file:// gallery open exceeded 2 full-size sources: ' + offOpen.distinctFullSizeCount);
  await page.evaluate(() => {
    const btn = document.querySelector('#card-era-modern button.pic-btn');
    if (btn) btn.scrollIntoView({ block: 'center', behavior: 'auto' });
  });
  await page.waitForFunction(() => {
    const cvEl = document.querySelector('#card-era-modern canvas.pic-img');
    return !!cvEl && cvEl.dataset.thumbState === 'ready' && !ART.thumbDecode;
  }, null, { timeout: 10000 });
  await page.click('#card-era-modern button.pic-btn');
  await page.waitForSelector('#sc-lightbox.on', { timeout: 5000 });
  await page.waitForFunction(() => { const im = document.getElementById('lb-img'); return im && im.complete && im.naturalWidth === 1600; }, null, { timeout: 10000 });
  const offLb = await page.evaluate(() => window.__game.act('art'));
  if (offLb.distinctFullSizeCount > 2) problems.push('file:// lightbox exceeded 2 full-size sources: ' + offLb.distinctFullSizeCount);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => !document.getElementById('sc-lightbox').classList.contains('on'), null, { timeout: 5000 });
  const offClosed = await page.evaluate(() => window.__game.act('art'));
  if (offClosed.domSources.length !== 0) problems.push('file:// lightbox close retained #lb-img: ' + offClosed.domSources.join(','));
  if (offClosed.distinctFullSizeCount > 2) problems.push('file:// post-close exceeded 2 full-size sources: ' + offClosed.distinctFullSizeCount);
  console.log(`${problems.length ? 'FAIL' : 'PASS'}  [${name}] file:// · ${art.loaded.length}/${art.files.length} images · WebGL ${art.gl} · live water ${art.water} · gallery/lb <=2 (${offOpen.distinctFullSizeCount}/${offLb.distinctFullSizeCount}/${offClosed.distinctFullSizeCount})`);
  for (const p of problems) console.log('      ✗ ' + p);
  failed += problems.length ? 1 : 0;
  await ctx.close();
}
await browser.close();
process.exit(failed ? 1 : 0);
