// WF-7 Wave 6, Batch W6-B03 — W6-S4-05 (nested_lightbox_no_parent_bleed):
// Nested overlays (#sc-lightbox over #sc-cards, #sc-fact over #sc-trail, #sc-reader, #sc-confirm)
// render their .panel at opacity 1 from Frame 0 using transform-only nestedPanelIn (never opacity 0->1
// panelIn) with instant nested scrim opacity 1, eliminating the 180ms Light-mode parent-chrome
// double-exposure flash on both painted WebP and ?art=0 fallback while preserving reduced-motion
// animationName === 'none', instant 0ms exit dismissal (CD-WF5-05), and top-level #sc-pause scrimIn.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B03_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s4-05', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png'), animations: 'allow' });
}

async function sampleNestedEntrance(p, screenId) {
  return p.evaluate((id) => new Promise(resolve => {
    const read = () => {
      const sc = $(id);
      const panel = sc.querySelector('.panel');
      const pCs = getComputedStyle(panel);
      const bCs = getComputedStyle(sc, '::before');
      const pAnims = panel.getAnimations().map(a => ({
        name: a.animationName || '',
        playState: a.playState,
        keyframes: a.effect?.getKeyframes ? a.effect.getKeyframes().map(k => ({ opacity: k.opacity, transform: k.transform })) : [],
      }));
      const bAnims = sc.getAnimations({ pseudoElement: '::before' }).map(a => ({
        name: a.animationName || '',
        playState: a.playState,
      }));
      return {
        panelOpacity: parseFloat(pCs.opacity),
        panelAnim: pCs.animationName,
        beforeOpacity: parseFloat(bCs.opacity),
        beforeAnim: bCs.animationName,
        pAnims,
        bAnims,
      };
    };
    const f0 = read();
    requestAnimationFrame(() => {
      const f1 = read();
      requestAnimationFrame(() => {
        const f2 = read();
        resolve({ f0, f1, f2 });
      });
    });
  }), screenId);
}

export const tests = [
  {
    name: 'W6-S4-05 (nested_lightbox_no_parent_bleed): #sc-lightbox over #sc-cards stays opacity 1 from frame 0 on painted WebP & ?art=0 fallback with zero parent-chrome bleed, plus #sc-fact, reduced-motion, and instant dismissal',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const baseUrl = p.url().split('#')[0];

      // 1. Light mode, Full motion: #sc-cards (All 27) -> openLightbox(0) painted WebP
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('theme', 'light');
        setSetting('motion', 'full');
        setSetting('sound', false);
        showScene('cards');
      });
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await t.waitFrames(2);

      // Open Lightbox and sample frames 0, 1, 2 synchronously inside the entrance window!
      await p.evaluate(() => openLightbox(0));
      const lbSample = await sampleNestedEntrance(p, 'sc-lightbox');
      await p.waitForFunction(() => {
        const im = $('lb-img');
        return im && im.complete && im.naturalWidth > 0;
      }, null, { timeout: 10000 });
      await saveShot(t, 'lb-painted-light-2f');

      t.equal([lbSample.f0.panelOpacity, lbSample.f1.panelOpacity, lbSample.f2.panelOpacity], [1, 1, 1],
        `${t.viewport} painted Lightbox .panel stays opacity 1 across frames 0..2 (${JSON.stringify([lbSample.f0.panelOpacity, lbSample.f1.panelOpacity, lbSample.f2.panelOpacity])})`);
      t.equal([lbSample.f0.beforeOpacity, lbSample.f1.beforeOpacity, lbSample.f2.beforeOpacity], [1, 1, 1],
        `${t.viewport} painted Lightbox ::before scrim stays opacity 1 across frames 0..2`);
      t.equal(lbSample.f0.panelAnim, 'nestedPanelIn', `${t.viewport} Lightbox uses transform-only nestedPanelIn`);
      t.equal(lbSample.f0.beforeAnim, 'none', `${t.viewport} nested Lightbox scrim has zero fade-in flash`);
      const hasOpaqueBreak = lbSample.f0.pAnims.some(a => a.keyframes.some(k => k.opacity != null && parseFloat(k.opacity) < 1));
      t.equal(hasOpaqueBreak, false, `${t.viewport} Lightbox entrance keyframes contain zero opacity < 1 steps`);

      // Instant zero-delay exit dismissal (CD-WF5-05)
      await p.evaluate(() => closeLightbox(true));
      const closedNow = await p.evaluate(() => ({
        on: $('sc-lightbox').classList.contains('on'),
        display: getComputedStyle($('sc-lightbox')).display,
      }));
      t.equal(closedNow, { on: false, display: 'none' }, `${t.viewport} Lightbox closes immediately with 0ms exit delay`);

      // 2. Reduced motion disables nestedPanelIn cleanly (specificities match)
      await p.evaluate(() => {
        setSetting('motion', 'reduced');
        openLightbox(0);
      });
      const lbRed = await sampleNestedEntrance(p, 'sc-lightbox');
      t.equal([lbRed.f0.panelOpacity, lbRed.f0.panelAnim], [1, 'none'],
        `${t.viewport} Reduced motion keeps Lightbox opacity 1 with animationName === none`);
      await p.evaluate(() => closeLightbox(true));

      // 3. Nested #sc-fact over #sc-trail also stays opacity 1 from frame 0 in Full motion
      await p.evaluate(() => {
        setSetting('motion', 'full');
        const r1 = LEVELS.slice(0, 12).map(l => l.id);
        SAVE.trail.done = [...r1, LEVELS[12].id];
        SAVE.trail.stars = Object.fromEntries(SAVE.trail.done.map(id => [id, 3]));
        showScene('trail');
      });
      await p.waitForSelector('#sc-trail.on', { timeout: 4000 });
      await t.waitFrames(2);
      await p.evaluate(() => openFactView(LEVELS[12].id));
      const factSample = await sampleNestedEntrance(p, 'sc-fact');
      await saveShot(t, 'fact-trail-light-2f');
      t.equal([factSample.f0.panelOpacity, factSample.f1.panelOpacity, factSample.f2.panelOpacity], [1, 1, 1],
        `${t.viewport} nested #sc-fact .panel stays opacity 1 across frames 0..2`);
      t.equal([factSample.f0.beforeOpacity, factSample.f0.panelAnim], [1, 'nestedPanelIn'],
        `${t.viewport} nested #sc-fact uses opaque scrim + transform-only nestedPanelIn`);
      await p.evaluate(() => closeFactView(true));

      // 4. Top-level #sc-pause keeps panelIn + scrimIn untouched
      await t.game('newGame', { mode: 'classic', seed: 9 });
      await t.game('act', 'pause');
      const pauseAnim = await p.evaluate(() => ({
        panelAnim: getComputedStyle(document.querySelector('#sc-pause .panel')).animationName,
        beforeAnim: getComputedStyle($('sc-pause'), '::before').animationName,
      }));
      t.equal(pauseAnim, { panelAnim: 'panelIn', beforeAnim: 'scrimIn' },
        `${t.viewport} top-level #sc-pause preserves panelIn and scrimIn`);

      // 5. Procedural fallback (?art=0) in Light mode, Full motion: 2-frame capture & opacity 1 check!
      const artOffUrl = baseUrl + (baseUrl.includes('?') ? '&' : '?') + 'art=0';
      await p.goto(artOffUrl, { waitUntil: 'load' });
      await p.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
      await p.evaluate(() => {
        setSetting('tipsSeen', true);
        setSetting('theme', 'light');
        setSetting('motion', 'full');
        setSetting('sound', false);
        showScene('cards');
      });
      await p.waitForSelector('#sc-cards.on', { timeout: 4000 });
      await t.waitFrames(2);
      await p.evaluate(() => openLightbox(0));
      const fbSample = await sampleNestedEntrance(p, 'sc-lightbox');
      await saveShot(t, 'lb-fallback-light-2f');
      t.equal([fbSample.f0.panelOpacity, fbSample.f1.panelOpacity, fbSample.f2.panelOpacity], [1, 1, 1],
        `${t.viewport} ?art=0 Lightbox .panel stays opacity 1 across frames 0..2`);
      t.equal(fbSample.f0.panelAnim, 'nestedPanelIn', `${t.viewport} ?art=0 Lightbox uses nestedPanelIn`);

      // Restore base URL cleanly
      await p.goto(baseUrl, { waitUntil: 'load' });
      await p.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
    },
  },
];
