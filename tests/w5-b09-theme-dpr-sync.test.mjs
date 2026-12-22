// W5-B09 / W6-S6-04: syncThemeMeta('system') resolves inline PWA manifest colors against
// prefers-color-scheme (Light #F2EFE8 / Dark #131C1E), live OS color-scheme transitions resync
// manifest metadata, and live devicePixelRatio transitions at constant CSS viewport size
// rescale #cv via a self-rearming resolution/dppx watcher (plus active-frame DPR sync).
import fs from 'node:fs';
import path from 'node:path';

const SHOT_OUT = process.env.W5_B09_SHOT_DIR || '';

async function saveShot(t, name) {
  if (!SHOT_OUT) return;
  const dir = path.join(SHOT_OUT, 'w6-s6-04', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function saveCdpShot(cdp, viewport, name) {
  if (!SHOT_OUT) return;
  const dir = path.join(SHOT_OUT, 'w6-s6-04', viewport);
  fs.mkdirSync(dir, { recursive: true });
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png' });
  fs.writeFileSync(path.join(dir, name + '.png'), Buffer.from(data, 'base64'));
}

async function readManifestMeta(page) {
  return page.evaluate(() => {
    const metas = [...document.querySelectorAll('meta[name=theme-color]')].map(m => ({
      id: m.id,
      content: m.content,
      media: m.getAttribute('media'),
    }));
    const link = document.querySelector('link[rel=manifest]');
    const href = link ? link.getAttribute('href') : '';
    const prefix = 'data:application/manifest+json,';
    const man = href.startsWith(prefix) ? JSON.parse(decodeURIComponent(href.slice(prefix.length))) : null;
    return {
      themeSetting: SAVE.settings.theme,
      osDark: !!(window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches),
      rootBg: getComputedStyle(document.documentElement).getPropertyValue('--color-bg').trim(),
      metas,
      bg: man ? man.background_color : null,
      tc: man ? man.theme_color : null,
      raw: href,
    };
  });
}

async function readCanvasSnap(page) {
  return page.evaluate(() => {
    const c = document.getElementById('cv');
    const bg = document.getElementById('bg');
    const perf = window.__game.act('perf');
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      winDpr: window.devicePixelRatio,
      dpr: DPR,
      cw: c.width,
      ch: c.height,
      bgw: bg.width,
      bgh: bg.height,
      reallocs: perf.canvasReallocs,
      sprites: spriteCache.size,
      loopActive: perf.loopActive,
      scene: S.scene,
    };
  });
}

export const tests = [
  {
    name: 'W6-S6-04 system theme manifest resolves light #F2EFE8 / dark #131C1E and resyncs on live OS color-scheme switches',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const cdp = await p.context().newCDPSession(p);
      try {
        // Boot cleanly under prefers-color-scheme: light with default theme: 'system'.
        await p.emulateMedia({ colorScheme: 'light' });
        await p.evaluate(() => { localStorage.clear(); });
        await t.reload();
        await p.waitForFunction(() => !!window.__game && window.__game.isIdle(), null, { timeout: 8000 });

        const lightBoot = await readManifestMeta(p);
        t.equal(lightBoot.themeSetting, 'system', 'default theme setting is system');
        t.equal(lightBoot.osDark, false, 'OS color scheme is emulated light on boot');
        t.equal(lightBoot.metas.length, 2, 'system mode keeps both dark and light theme-color meta tags');
        t.equal(lightBoot.metas[0].content, '#131C1E', 'dark meta[name=theme-color] is #131C1E');
        t.equal(lightBoot.metas[0].media, '(prefers-color-scheme: dark)', 'dark meta keeps dark media query');
        t.equal(lightBoot.metas[1].content, '#F2EFE8', 'light meta[name=theme-color] is #F2EFE8');
        t.equal(lightBoot.metas[1].media, '(prefers-color-scheme: light)', 'light meta keeps light media query');
        t.equal(lightBoot.bg, '#F2EFE8', 'system theme on light OS sets inline manifest background_color to #F2EFE8');
        t.equal(lightBoot.tc, '#F2EFE8', 'system theme on light OS sets inline manifest theme_color to #F2EFE8');
        const parsedLight = await cdp.send('Page.getAppManifest');
        t.equal(parsedLight.errors.length, 0, 'Chromium parses light system manifest with 0 errors');
        await saveShot(t, 'system-light-title');

        // Live OS transition: light -> dark (no reload, no manual setting write).
        await p.emulateMedia({ colorScheme: 'dark' });
        await p.waitForFunction(() => {
          const href = document.querySelector('link[rel=manifest]')?.getAttribute('href') || '';
          return href.includes(encodeURIComponent('#131C1E'));
        }, null, { timeout: 2000 }).catch(() => {});
        const darkLive = await readManifestMeta(p);
        t.equal(darkLive.osDark, true, 'OS color scheme switched live to dark');
        t.equal(darkLive.bg, '#131C1E', 'live OS dark switch updates inline manifest background_color to #131C1E');
        t.equal(darkLive.tc, '#131C1E', 'live OS dark switch updates inline manifest theme_color to #131C1E');
        t.equal(darkLive.metas[0].media, '(prefers-color-scheme: dark)', 'dark meta query stays intact after live OS dark switch');
        t.equal(darkLive.metas[1].media, '(prefers-color-scheme: light)', 'light meta query stays intact after live OS dark switch');
        const parsedDark = await cdp.send('Page.getAppManifest');
        t.equal(parsedDark.errors.length, 0, 'Chromium parses dark system manifest with 0 errors');
        await saveShot(t, 'system-dark-title');

        // Live OS transition: dark -> light (no reload).
        await p.emulateMedia({ colorScheme: 'light' });
        await p.waitForFunction(() => {
          const href = document.querySelector('link[rel=manifest]')?.getAttribute('href') || '';
          return href.includes(encodeURIComponent('#F2EFE8'));
        }, null, { timeout: 2000 }).catch(() => {});
        const lightAgain = await readManifestMeta(p);
        t.equal(lightAgain.osDark, false, 'OS color scheme switched live back to light');
        t.equal(lightAgain.bg, '#F2EFE8', 'live OS light switch restores inline manifest background_color to #F2EFE8');
        t.equal(lightAgain.tc, '#F2EFE8', 'live OS light switch restores inline manifest theme_color to #F2EFE8');

        // Explicit theme overrides must NOT be clobbered by live OS scheme changes.
        await t.game('act', 'setting', 'theme', 'dark');
        await p.emulateMedia({ colorScheme: 'dark' });
        await p.emulateMedia({ colorScheme: 'light' });
        await t.waitFrames(2);
        const explicitDark = await readManifestMeta(p);
        t.equal([explicitDark.bg, explicitDark.tc], ['#131C1E', '#131C1E'], 'explicit dark theme ignores OS light switches');

        await t.game('act', 'setting', 'theme', 'light');
        await p.emulateMedia({ colorScheme: 'dark' });
        await t.waitFrames(2);
        const explicitLight = await readManifestMeta(p);
        t.equal([explicitLight.bg, explicitLight.tc], ['#F2EFE8', '#F2EFE8'], 'explicit light theme ignores OS dark switches');

        // Returning to 'system' while OS is dark resolves immediately to #131C1E, then follows back to light #F2EFE8.
        await t.game('act', 'setting', 'theme', 'system');
        const backSysDark = await readManifestMeta(p);
        t.equal([backSysDark.bg, backSysDark.tc], ['#131C1E', '#131C1E'], 'switching back to system under dark OS sets #131C1E');
        await p.emulateMedia({ colorScheme: 'light' });
        await p.waitForFunction(() => {
          const href = document.querySelector('link[rel=manifest]')?.getAttribute('href') || '';
          return href.includes(encodeURIComponent('#F2EFE8'));
        }, null, { timeout: 2000 }).catch(() => {});
        const backSysLight = await readManifestMeta(p);
        t.equal([backSysLight.bg, backSysLight.tc], ['#F2EFE8', '#F2EFE8'], 'live OS return to light resyncs system manifest back to #F2EFE8');
      } finally {
        await p.emulateMedia({ colorScheme: 'light' });
        await cdp.detach().catch(() => {});
      }
    },
  },
  {
    name: 'W6-S6-04 idle matchMedia resolution/dppx watcher wakes from 0-Hz idle on DPR 1->2->1.5 and active play resyncs 1->2->1.5->1->3->1',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const cdp = await p.context().newCDPSession(p);
      try {
        // Part A: Idle reduced-motion game (loopActive === false, 0-Hz idle).
        // Proves the self-rearming matchMedia('(resolution: Xdppx)') one-shot listener itself rescales #cv with zero window.resize events.
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('newGame', { mode: 'classic', seed: 7 });
        await t.game('act', 'hideToast');
        await p.waitForFunction(() => window.__game.isIdle() && !window.__game.act('perf').loopActive, null, { timeout: 8000 });

        await p.evaluate(() => {
          window.__w5b09ResizeEvents = 0;
          window.__w5b09ResizeFn = () => { window.__w5b09ResizeEvents++; };
          window.addEventListener('resize', window.__w5b09ResizeFn);
        });

        const idleBase = await readCanvasSnap(p);
        t.equal([idleBase.vw, idleBase.vh, idleBase.winDpr, idleBase.dpr, idleBase.loopActive], [1280, 800, 1, 1, false], 'starts idle at 1280x800 DPR=1 (0 Hz)');
        t.equal([idleBase.cw, idleBase.ch], [1280, 800], '#cv starts at 1x backing store (1280x800)');

        // Idle DPR 1 -> 2 at constant 1280x800 CSS viewport (CDP captureScreenshot commits compositor frame so HeadlessChrome evaluates MediaQueryList).
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: 1280, height: 800, deviceScaleFactor: 2, mobile: false,
        });
        await cdp.send('Page.captureScreenshot');
        await p.waitForFunction(() => {
          const c = document.getElementById('cv');
          return c.width === 2560 && c.height === 1600 && window.__game.isIdle();
        }, null, { timeout: 2500 }).catch(() => {});

        const idleAt2 = await readCanvasSnap(p);
        const resizesAfterIdle2 = await p.evaluate(() => window.__w5b09ResizeEvents);
        t.equal(resizesAfterIdle2, 0, 'constant CSS viewport emits 0 window resize events on DPR 1->2');
        t.equal([idleAt2.vw, idleAt2.vh, idleAt2.winDpr, idleAt2.dpr], [1280, 800, 2, 2], 'idle resolution watcher updates DPR 1->2 at constant 1280x800');
        t.equal([idleAt2.cw, idleAt2.ch], [2560, 1600], 'idle #cv backing dimensions rescale to 2x (2560x1600)');
        t.expect(idleAt2.reallocs > idleBase.reallocs, 'canvasReallocs incremented on idle DPR 1->2');
        t.expect(idleAt2.sprites >= 19 && idleAt2.sprites <= 22, 'tile sprites rewarm cleanly after idle DPR 1->2 (' + idleAt2.sprites + ')');
        await saveCdpShot(cdp, t.viewport, 'dpr-2x-idle');

        // Wait for 0-Hz idle again, then 2 -> 1.5 proves one-shot resolution watcher re-armed on (resolution: 2dppx).
        await p.waitForFunction(() => window.__game.isIdle() && !window.__game.act('perf').loopActive, null, { timeout: 8000 });
        await cdp.send('Emulation.setDeviceMetricsOverride', {
          width: 1280, height: 800, deviceScaleFactor: 1.5, mobile: false,
        });
        await cdp.send('Page.captureScreenshot');
        await p.waitForFunction(() => {
          const c = document.getElementById('cv');
          return c.width === 1920 && c.height === 1200 && window.__game.isIdle();
        }, null, { timeout: 2500 }).catch(() => {});
        const idleAt15 = await readCanvasSnap(p);
        t.equal([idleAt15.winDpr, idleAt15.dpr, idleAt15.cw, idleAt15.ch], [1.5, 1.5, 1920, 1200], 'rearmed idle resolution watcher rescales #cv on DPR 2->1.5 (1920x1200)');

        // Part B: Active full-motion play — live CDP DPR transitions without captureScreenshot (1.5 -> 1 -> 2 -> 3 -> 1).
        await t.game('act', 'setting', 'motion', 'full');
        await p.waitForFunction(() => window.__game.act('perf').loopActive, null, { timeout: 3000 });

        for (const [dsf, expDpr, expW, expH, label] of [
          [1, 1, 1280, 800, 'active DPR 1.5->1 returns to 1280x800'],
          [2, 2, 2560, 1600, 'active DPR 1->2 rescales to 2560x1600'],
          [3, 2, 2560, 1600, 'active DPR 2->3 honors desktop 2x cap (2560x1600)'],
          [1, 1, 1280, 800, 'active DPR 3->1 returns cleanly to 1280x800'],
        ]) {
          await cdp.send('Emulation.setDeviceMetricsOverride', {
            width: 1280, height: 800, deviceScaleFactor: dsf, mobile: false,
          });
          await p.waitForFunction(([w, h, d]) => {
            const c = document.getElementById('cv');
            return window.devicePixelRatio === d && c.width === w && c.height === h;
          }, [expW, expH, dsf], { timeout: 2500 }).catch(() => {});
          const st = await readCanvasSnap(p);
          t.equal([st.winDpr, st.dpr, st.cw, st.ch], [dsf, expDpr, expW, expH], label);
        }

        const totalResizes = await p.evaluate(() => {
          const n = window.__w5b09ResizeEvents;
          if (window.__w5b09ResizeFn) window.removeEventListener('resize', window.__w5b09ResizeFn);
          delete window.__w5b09ResizeFn;
          delete window.__w5b09ResizeEvents;
          return n;
        });
        t.equal(totalResizes, 0, 'all constant-viewport DPR transitions ran with 0 window resize events');
      } finally {
        await cdp.send('Emulation.clearDeviceMetricsOverride').catch(() => {});
        await cdp.detach().catch(() => {});
      }
    },
  },
];
