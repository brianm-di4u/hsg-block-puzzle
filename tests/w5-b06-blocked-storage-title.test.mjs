// WF-7 W5-B06 — W6-S2-05: Blocked localStorage emits an upfront Title warning
// within 1,000 ms with zero console errors, and Title .above toasts clear
// #sc-title .logo/.brand and .panel across desktop, portrait, and compact landscape.
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W5_B06_OUT || '';

async function saveShot(t, name) {
  await t.shot(name, { wait: false });
  if (OUT_DIR) {
    const dir = join(OUT_DIR, 'frames', 'w6-s2-05', t.viewport);
    await mkdir(dir, { recursive: true });
    await t.page.screenshot({ path: join(dir, `${name}.png`), animations: 'allow' });
  }
}

async function measureTitleToast(page) {
  return page.evaluate(() => {
    const rect = el => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };
    const overlap = (a, b) => {
      if (!a || !b) return 0;
      const w = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
      const h = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
      return +(w * h).toFixed(2);
    };
    const toast = document.getElementById('toast');
    const logo = document.querySelector('#sc-title .logo');
    const brand = document.querySelector('#sc-title .brand');
    const panel = document.querySelector('#sc-title .panel');
    const cta = document.querySelector('#sc-title .cta-row');
    const modes = document.querySelector('#sc-title .modes');
    const links = document.querySelector('#sc-title .links');
    const cs = toast ? getComputedStyle(toast) : null;
    const tr = rect(toast);
    const lr = rect(logo);
    const br = rect(brand);
    const pr = rect(panel);
    const cr = rect(cta);
    const mr = rect(modes);
    const lkr = rect(links);
    return {
      vw: window.innerWidth,
      vh: window.innerHeight,
      overflowX: document.documentElement.scrollWidth - window.innerWidth,
      on: !!toast?.classList.contains('on'),
      above: !!toast?.classList.contains('above'),
      zIndex: cs ? cs.zIndex : '',
      opacity: cs ? parseFloat(cs.opacity) : 0,
      display: cs ? cs.display : '',
      text: (toast?.textContent || '').trim(),
      bodyMentionsSaving: /cannot be saved|storage|private|progress/i.test(document.body.innerText || ''),
      toastRect: tr,
      logoRect: lr,
      brandRect: br,
      panelRect: pr,
      overlapLogo: overlap(tr, lr),
      overlapBrand: overlap(tr, br),
      overlapPanel: overlap(tr, pr),
      overlapControls: +(overlap(tr, cr) + overlap(tr, mr) + overlap(tr, lkr)).toFixed(2),
      inViewport: !!(tr && tr.left >= -0.5 && tr.top >= -0.5 && tr.right <= window.innerWidth + 0.5 && tr.bottom <= window.innerHeight + 0.5),
    };
  });
}

export const tests = [
  {
    name: 'W6-S2-05 (blocked_storage_title_notice_and_logo_clearance): upfront Title notice on blocked Storage methods clears logo and panel across viewports without repeating',
    initScript: () => {
      const deny = () => { throw new DOMException('Storage blocked', 'SecurityError'); };
      Storage.prototype.getItem = deny;
      Storage.prototype.setItem = deny;
      Storage.prototype.removeItem = deny;
    },
    async run(t) {
      const consoleErrors = [];
      const pageErrors = [];
      const onConsole = msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); };
      const onPageError = err => pageErrors.push(String(err));
      t.page.on('console', onConsole);
      t.page.on('pageerror', onPageError);
      try {
        await t.page.reload({ waitUntil: 'load' });
        await t.page.waitForFunction(() => !!window.__game);
        // Wait 1,000 ms without clicking any button per acceptance check.
        await t.page.waitForTimeout(1000);

        const m = await measureTitleToast(t.page);
        t.equal(consoleErrors, [], 'zero console errors with blocked localStorage');
        t.equal(pageErrors, [], 'zero uncaught page errors with blocked localStorage');
        t.expect(m.on && m.above && m.zIndex === '40' && m.display !== 'none' && m.opacity > 0.9,
          `upfront Title blocked-storage toast must be visible within 1,000 ms: ${JSON.stringify({ on: m.on, above: m.above, zIndex: m.zIndex, display: m.display, opacity: m.opacity, text: m.text })}`);
        t.expect(/progress cannot be saved/i.test(m.text) && /browser/i.test(m.text),
          `notice text must warn player that progress cannot be saved: "${m.text}"`);
        t.expect(m.bodyMentionsSaving, 'document.body.innerText must expose saving notice');
        t.equal(m.overlapLogo, 0,
          `notice must have 0px overlap with #sc-title .logo (${JSON.stringify({ toast: m.toastRect, logo: m.logoRect })})`);
        t.equal(m.overlapBrand, 0,
          `notice must have 0px overlap with #sc-title .brand (${JSON.stringify({ toast: m.toastRect, brand: m.brandRect })})`);
        t.equal(m.overlapPanel, 0,
          `notice must have 0px overlap with #sc-title .panel (${JSON.stringify({ toast: m.toastRect, panel: m.panelRect })})`);
        t.expect(m.inViewport, `notice must remain inside viewport: ${JSON.stringify(m.toastRect)}`);
        t.expect(m.overflowX <= 0, `no horizontal overflow on Title (overflowX=${m.overflowX})`);
        await saveShot(t, 'w6-s2-05-title-blocked');

        // Also verify secondary tight viewport while toast is still visible:
        // mobile -> 320x568 small portrait; desktop -> 844x390 compact landscape.
        const origVp = t.page.viewportSize();
        const alt = t.viewport === 'mobile' ? { width: 320, height: 568 } : { width: 844, height: 390 };
        await t.page.setViewportSize(alt);
        await t.page.waitForTimeout(120);
        const mAlt = await measureTitleToast(t.page);
        t.expect(mAlt.on && mAlt.above, `${alt.width}x${alt.height}: toast remains visible after resize`);
        t.equal(mAlt.overlapLogo, 0,
          `${alt.width}x${alt.height}: 0px overlap with #sc-title .logo (${JSON.stringify({ toast: mAlt.toastRect, logo: mAlt.logoRect })})`);
        t.equal(mAlt.overlapBrand, 0,
          `${alt.width}x${alt.height}: 0px overlap with #sc-title .brand (${JSON.stringify({ toast: mAlt.toastRect, brand: mAlt.brandRect })})`);
        if (t.viewport === 'mobile') {
          t.equal(mAlt.overlapControls, 0,
            `${alt.width}x${alt.height}: 0px overlap with primary Play/Modes/Links controls (${JSON.stringify({ toast: mAlt.toastRect, panel: mAlt.panelRect })})`);
        } else {
          t.equal(mAlt.overlapPanel, 0,
            `${alt.width}x${alt.height}: 0px overlap with #sc-title .panel (${JSON.stringify({ toast: mAlt.toastRect, panel: mAlt.panelRect })})`);
        }
        t.expect(mAlt.inViewport, `${alt.width}x${alt.height}: notice inside viewport (${JSON.stringify(mAlt.toastRect)})`);
        await saveShot(t, `w6-s2-05-title-blocked-${alt.width}x${alt.height}`);

        // Restore original viewport, dismiss toast, trigger a write, and verify it does not repeat.
        if (origVp) await t.page.setViewportSize(origVp);
        await t.game('act', 'hideToast');
        await t.game('act', 'setting', 'sound', false);
        await t.page.waitForTimeout(900);
        const after = await measureTitleToast(t.page);
        t.expect(!after.on, `blocked-storage notice must not repeat after later writes (text="${after.text}")`);
      } finally {
        t.page.off('console', onConsole);
        t.page.off('pageerror', onPageError);
      }
    },
  },
  {
    name: 'W6-S2-05 (blocked_storage_getter_throw): throwing window.localStorage getter emits upfront Title warning without errors',
    viewports: ['desktop'],
    initScript: () => {
      Object.defineProperty(window, 'localStorage', {
        configurable: true,
        get() { throw new DOMException('Access denied', 'SecurityError'); },
      });
    },
    async run(t) {
      const consoleErrors = [];
      const pageErrors = [];
      const onConsole = msg => { if (msg.type() === 'error') consoleErrors.push(msg.text()); };
      const onPageError = err => pageErrors.push(String(err));
      t.page.on('console', onConsole);
      t.page.on('pageerror', onPageError);
      try {
        await t.page.reload({ waitUntil: 'load' });
        await t.page.waitForFunction(() => !!window.__game);
        await t.page.waitForTimeout(1000);
        const m = await measureTitleToast(t.page);
        t.equal(consoleErrors, [], 'zero console errors when localStorage getter throws');
        t.equal(pageErrors, [], 'zero uncaught page errors when localStorage getter throws');
        t.expect(m.on && m.above && /progress cannot be saved/i.test(m.text),
          `upfront Title notice expected when window.localStorage getter throws: ${JSON.stringify({ on: m.on, above: m.above, text: m.text })}`);
        t.equal(m.overlapLogo, 0, 'getter-throw notice clears #sc-title .logo');
        t.equal(m.overlapPanel, 0, 'getter-throw notice clears #sc-title .panel');
      } finally {
        t.page.off('console', onConsole);
        t.page.off('pageerror', onPageError);
      }
    },
  },
];
