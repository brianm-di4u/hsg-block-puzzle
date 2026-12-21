// WF-7 Wave 4, Batch W4-B11 — W5-S2-14 (tb_ui_best_stamp):
// Differentiate the passive New best! seal from raised pressable buttons across Light & Dark themes
// and Full & Reduced motion: inert recessed stamped capsule (100% inset shadows, zero drop shadow,
// distinct silhouette & dark-bronze foil polarity in Dark mode), clipped GPU-only transform/opacity
// glint on ::after, immediate static final state under Reduced motion (explicit & OS), and preserved
// 1-, 2-, and 3-star Trail 120 ms visual/audio staggering plus Springs New-Best audio synchronization.
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const QUANTUM = 128 / 44100 + 0.0008;
const EMPTY = () => new Array(81).fill(0);
const checker = () => {
  const b = EMPTY();
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
};

function writeTrace(name, data) {
  const dir = process.env.W4_B11_OUT;
  if (!dir) return;
  const sub = path.join(dir, 'traces');
  fs.mkdirSync(sub, { recursive: true });
  fs.writeFileSync(path.join(sub, name + '.json'), JSON.stringify(data, null, 2));
}

async function saveShot(t, name) {
  const dir = process.env.W4_B11_OUT;
  if (!dir) return;
  const sub = path.join(dir, 'frames', t.viewport);
  fs.mkdirSync(sub, { recursive: true });
  await t.page.screenshot({ path: path.join(sub, name + '.png') });
}

function splitBoxShadows(raw) {
  if (!raw || raw === 'none') return [];
  const parts = [];
  let depth = 0, cur = '';
  for (const ch of raw) {
    if (ch === '(') depth++;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    if (ch === ',' && depth === 0) {
      if (cur.trim()) parts.push(cur.trim());
      cur = '';
    } else {
      cur += ch;
    }
  }
  if (cur.trim()) parts.push(cur.trim());
  return parts.map(s => {
    const isInset = /\binset\b/i.test(s);
    const noColor = s.replace(/rgba?\([^)]*\)/gi, '').replace(/\binset\b/gi, '').trim();
    const nums = (noColor.match(/-?\d+(?:\.\d+)?px/g) || []).map(v => parseFloat(v));
    return { raw: s, inset: isInset, x: nums[0] || 0, y: nums[1] || 0, blur: nums[2] || 0, spread: nums[3] || 0 };
  });
}

function parseRgb(str) {
  const m = String(str || '').match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)/i);
  return m ? [+m[1], +m[2], +m[3]] : null;
}

function parseGradientStops(bgImage) {
  const out = [];
  const re = /rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?\s*\)/gi;
  let m;
  while ((m = re.exec(String(bgImage || ''))) !== null) {
    out.push([+m[1], +m[2], +m[3]]);
  }
  return out;
}

function relLum([r, g, b]) {
  const f = c => {
    const n = c / 255;
    return n <= 0.03928 ? n / 12.92 : Math.pow((n + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(a, b) {
  const l1 = relLum(a), l2 = relLum(b);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

async function unlockAudio(t) {
  await t.game('act', 'setting', 'tipsSeen', true);
  await t.game('act', 'setting', 'sound', true);
  await t.game('act', 'setting', 'sfx', true);
  await t.game('act', 'setting', 'music', true);
  await t.game('act', 'setting', 'ambience', true);
  await t.game('act', 'setting', 'volume', 0.7);
  await t.game('act', 'setting', 'musicVol', 0.5);
  await t.game('act', 'setting', 'ambVol', 0.5);
  await t.game('act', 'setting', 'motion', 'full');
  await t.game('act', 'audio', 'click');
  await t.page.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held && AU.ctx.currentTime > 0.15, null, { timeout: 6000 });
}

async function installAudioSpy(t) {
  await t.page.evaluate(() => {
    if (!window.__origPlayCueB11) window.__origPlayCueB11 = playCue;
    window.__b11Cues = [];
    playCue = (name, o, at) => {
      window.__b11Cues.push({
        name,
        star: o && o.star != null ? o.star : null,
        at: +at.toFixed(4),
        now: +(AU.ctx ? AU.ctx.currentTime : 0).toFixed(4),
        scene: S.scene,
        over: S.over,
        won: S.won,
        resultId: UI.resultId,
      });
      return window.__origPlayCueB11(name, o, at);
    };
  });
}

async function resetAudioSpy(t) {
  await t.page.evaluate(() => {
    window.__b11Cues = [];
    CUE_LOG.length = 0;
    HEARD_LOG.length = 0;
  });
}

async function removeAudioSpy(t) {
  await t.page.evaluate(() => {
    if (window.__origPlayCueB11) playCue = window.__origPlayCueB11;
  });
}

async function inspectBestSeal(t) {
  return t.page.evaluate(() => {
    const el = $('ov-new');
    const btn = $('b-again');
    const panel = $('sc-over').querySelector('.panel');
    const cs = getComputedStyle(el);
    const afterCs = getComputedStyle(el, '::after');
    const btnCs = getComputedStyle(btn);
    const panCs = getComputedStyle(panel);
    const r = el.getBoundingClientRect();
    const anims = el.getAnimations({ subtree: true }).map(a => {
      const kfs = a.effect && a.effect.getKeyframes ? a.effect.getKeyframes() : [];
      const props = [...new Set(kfs.flatMap(k => Object.keys(k)))].filter(
        k => !['offset', 'computedOffset', 'easing', 'composite'].includes(k)
      );
      return {
        name: a.animationName || 'anon',
        playState: a.playState,
        pseudo: a.effect && a.effect.pseudoElement ? a.effect.pseudoElement : null,
        props,
      };
    });
    const shineCss = [...document.styleSheets]
      .flatMap(s => { try { return [...s.cssRules]; } catch { return []; } })
      .filter(rule => rule.type === CSSRule.KEYFRAMES_RULE && rule.name === 'shine')
      .map(rule => rule.cssText)
      .join(' ');
    return {
      tag: el.tagName,
      role: el.getAttribute('role'),
      tabIndex: el.tabIndex,
      text: el.textContent.trim(),
      hit: el.classList.contains('hit'),
      settled: el.classList.contains('settled'),
      shineDelayVar: el.style.getPropertyValue('--shine-delay').trim(),
      descIds: ($('sc-over').getAttribute('aria-describedby') || '').trim().split(/\s+/).filter(Boolean),
      cursor: cs.cursor,
      overflow: cs.overflow,
      borderRadius: cs.borderRadius,
      borderTopColor: cs.borderTopColor,
      borderTopWidth: cs.borderTopWidth,
      color: cs.color,
      backgroundColor: cs.backgroundColor,
      backgroundImage: cs.backgroundImage,
      boxShadow: cs.boxShadow,
      rect: { x: +r.x.toFixed(1), y: +r.y.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
      afterAnim: afterCs.animationName,
      afterOpacity: afterCs.opacity,
      afterPointerEvents: afterCs.pointerEvents,
      btnRadius: btnCs.borderRadius,
      btnBoxShadow: btnCs.boxShadow,
      btnBgColor: btnCs.backgroundColor,
      btnColor: btnCs.color,
      panelBg: panCs.backgroundColor,
      anims,
      shineCss,
    };
  });
}

async function tabLoopInModal(page, maxSteps = 20) {
  const visited = [];
  const seen = new Set();
  for (let i = 0; i < maxSteps; i++) {
    const cur = await page.evaluate(() => {
      const a = document.activeElement;
      return { id: a ? (a.id || a.tagName) : null, cls: a ? a.className : '' };
    });
    visited.push(cur.id);
    if (seen.has(cur.id) && visited.length > 2) break;
    seen.add(cur.id);
    await page.keyboard.press('Tab');
  }
  return visited;
}

function assertInsetStampedSeal(t, snap, { theme, reduced, tag }) {
  t.equal(snap.tag, 'DIV', `${tag}: #ov-new remains a passive DIV`);
  t.equal(snap.role, null, `${tag}: #ov-new carries no interactive button role`);
  t.expect(snap.tabIndex < 0, `${tag}: #ov-new is non-focusable (tabIndex=${snap.tabIndex})`);
  t.equal(snap.cursor, 'default', `${tag}: #ov-new uses default cursor, not pointer`);
  t.equal(snap.text, 'New best!', `${tag}: exact New best! text preserved`);
  t.equal(snap.hit, true, `${tag}: .hit class active`);
  t.expect(snap.descIds.includes('ov-new'), `${tag}: aria-describedby retains ov-new`);
  t.equal(snap.overflow, 'hidden', `${tag}: glint strictly clipped via overflow:hidden`);
  t.equal(snap.afterPointerEvents, 'none', `${tag}: ::after glint ignores pointer events`);
  t.expect(!/background-position/i.test(snap.shineCss), `${tag}: @keyframes shine never animates background-position`);

  // Raised primary button contrast check: #b-again MUST have a raised positive-Y drop shadow and 6px radius
  const btnShadows = splitBoxShadows(snap.btnBoxShadow);
  const btnRaised = btnShadows.filter(s => !s.inset && s.y >= 2);
  t.expect(btnRaised.length >= 1, `${tag}: raised control #b-again retains positive-Y drop shadow (${snap.btnBoxShadow})`);
  t.equal(parseFloat(snap.btnRadius), 6, `${tag}: #b-again keeps 6px button radius`);

  // Stamped seal check: 100% inset shadows (ZERO raised drop shadow / ZERO outward glow), distinct capsule silhouette
  const sealShadows = splitBoxShadows(snap.boxShadow);
  const nonInset = sealShadows.filter(s => !s.inset);
  const insetOnly = sealShadows.filter(s => s.inset);
  t.equal(nonInset.length, 0, `${tag}: stamped seal has ZERO non-inset/drop shadows (got ${snap.boxShadow})`);
  t.expect(insetOnly.length >= 2, `${tag}: stamped seal uses inset recess + inner engraved rim (got ${snap.boxShadow})`);
  t.expect(parseFloat(snap.borderRadius) >= 99, `${tag}: stamped seal uses pill/medallion radius (${snap.borderRadius}) distinct from 6px button`);

  // Concave inset fill check (darker top -> lighter bottom) & WCAG contrast checks
  const stops = parseGradientStops(snap.backgroundImage);
  t.expect(stops.length >= 2, `${tag}: stamped seal has concave vertical gradient (${snap.backgroundImage})`);
  const topLum = relLum(stops[0]);
  const botLum = relLum(stops[stops.length - 1]);
  t.expect(topLum < botLum, `${tag}: concave inset gradient darkens top (${topLum.toFixed(3)}) relative to bottom (${botLum.toFixed(3)})`);

  const ink = parseRgb(snap.color);
  const border = parseRgb(snap.borderTopColor);
  const panelBg = parseRgb(snap.panelBg);
  const btnBg = parseRgb(snap.btnBgColor);
  t.expect(ink && border && panelBg && btnBg, `${tag}: parsed RGB colors`);
  const minTextRatio = Math.min(contrastRatio(ink, stops[0]), contrastRatio(ink, stops[stops.length - 1]));
  const borderRatio = contrastRatio(border, panelBg);
  t.expect(minTextRatio >= 7.0, `${tag}: seal ink WCAG contrast ${minTextRatio.toFixed(2)}:1 >= 7.0:1`);
  t.expect(borderRatio >= 4.5, `${tag}: seal border vs panel WCAG contrast ${borderRatio.toFixed(2)}:1 >= 4.5:1`);

  if (theme === 'dark') {
    // Dark theme primary button is bright gold; seal must use recessed dark-bronze fill with bright gold-foil ink
    t.expect(relLum(btnBg) > 0.35, `${tag}: Dark #b-again is bright gold (lum=${relLum(btnBg).toFixed(3)})`);
    t.expect(botLum < 0.08 && relLum(ink) > 0.55,
      `${tag}: Dark stamped seal uses recessed dark bronze (lum=${botLum.toFixed(3)}) + gold-foil ink (lum=${relLum(ink).toFixed(3)})`);
  }

  // Animation properties: GPU-only transform + opacity in Full; immediate static final state in Reduced
  if (reduced) {
    t.equal(snap.settled, true, `${tag}: reduced motion marks seal settled immediately`);
    t.equal(snap.afterAnim, 'none', `${tag}: reduced motion disables ::after glint animation`);
    t.equal(parseFloat(snap.afterOpacity), 0, `${tag}: reduced motion hides glint highlight (opacity=0)`);
    const running = snap.anims.filter(a => a.playState === 'running');
    t.equal(running.length, 0, `${tag}: zero running animations on #ov-new in reduced motion`);
  } else {
    t.equal(snap.afterAnim, 'shine', `${tag}: full motion runs clipped shine animation on ::after`);
    const shineAnim = snap.anims.find(a => a.name === 'shine');
    t.expect(!!shineAnim && shineAnim.pseudo === '::after', `${tag}: live shine animation bound strictly to ::after (${JSON.stringify(snap.anims)})`);
    const allowed = new Set(['transform', 'opacity']);
    const badProps = (shineAnim ? shineAnim.props : []).filter(p => !allowed.has(p));
    t.equal(badProps, [], `${tag}: shine animates ONLY transform & opacity (props=${JSON.stringify(shineAnim?.props)})`);
  }
}

export const tests = [
  {
    name: 'W5-S2-14 (tb_ui_best_stamp): inset stamped New best seal is inert, flat/recessed vs raised primary button in Light & Dark, clips GPU-only transform/opacity glint, settles immediately in Reduced',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport, cases: {}, tabOrder: null, inertClick: null, nonBest: null };
      await unlockAudio(t);
      await installAudioSpy(t);

      const triggerClassicNewBest = async ({ theme, motion, osReduce = false, osDark = false, score = 640 }) => {
        await t.page.emulateMedia({
          reducedMotion: osReduce ? 'reduce' : 'no-preference',
          colorScheme: osDark ? 'dark' : 'light',
        });
        await t.page.evaluate(({ theme, motion }) => {
          localStorage.clear();
          loadSave();
          SAVE.settings.tipsSeen = true;
          SAVE.settings.sound = true;
          SAVE.settings.sfx = true;
          SAVE.settings.music = true;
          SAVE.settings.ambience = true;
          SAVE.settings.volume = 0.7;
          SAVE.settings.theme = theme;
          SAVE.settings.motion = motion;
          SAVE.best.classic = 120;
          persist();
          applySettings();
        }, { theme, motion });
        await t.game('newGame', { mode: 'classic', seed: 9 });
        await t.game('setState', {
          board: checker(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score,
          era: 2,
          heat: 3,
          bestHeat: 3,
          groups: 12,
          placed: 40,
          undoLeft: 1,
        });
        await t.game('scene', 'game');
        await resetAudioSpy(t);
        await t.page.evaluate(() => { doPlace(0, 0, 1); });
        await t.page.waitForSelector('#sc-over.on', { timeout: 5000 });
      };

      try {
        // 1. Light + Full motion: verify clipped transform/opacity glint, inset seal, inert click, Tab stops, and audio sync
        await triggerClassicNewBest({ theme: 'light', motion: 'full', score: 640 });
        const lightFull = await inspectBestSeal(t);
        assertInsetStampedSeal(t, lightFull, { theme: 'light', reduced: false, tag: 'light-full' });
        t.expect(/^\d+ms$/.test(lightFull.shineDelayVar), `light-full: --shine-delay synced to countUp (${lightFull.shineDelayVar})`);
        await t.page.waitForFunction(() => window.__b11Cues.some(c => c.name === 'best'), null, { timeout: 4000 });
        await t.page.waitForFunction(() => !UI.countRaf, null, { timeout: 3000 });
        const bestAudioLight = await t.page.evaluate(() => window.__b11Cues.filter(c => c.name === 'best'));
        t.equal(bestAudioLight.length, 1, 'light-full: sfx("best") fires exactly once on reveal');
        t.equal(bestAudioLight[0].scene, 'over', 'light-full: sfx("best") fires on #sc-over');
        await saveShot(t, 'w4-b11-classic-light-full');

        // Keyboard Tab traversal MUST skip #ov-new and visit real controls (#b-again, #b-ovundo, #b-menu1, etc.)
        const tabStops = await tabLoopInModal(t.page, 18);
        trace.tabOrder = tabStops;
        t.expect(!tabStops.includes('ov-new'), `light-full: Tab navigation never focuses inert #ov-new (${JSON.stringify(tabStops)})`);
        t.expect(tabStops.includes('b-again') && tabStops.includes('b-menu1'),
          `light-full: Tab reaches real result actions (${JSON.stringify(tabStops)})`);

        // Clicking/tapping #ov-new MUST stay completely inert (no scene change, no cues, no focus hijack)
        const beforeClick = await t.page.evaluate(() => ({
          scene: S.scene,
          score: S.score,
          activeId: document.activeElement?.id || null,
          cueCount: window.__b11Cues.length,
        }));
        await t.page.click('#ov-new');
        const afterClick = await t.page.evaluate(() => ({
          scene: S.scene,
          score: S.score,
          activeId: document.activeElement?.id || null,
          cueCount: window.__b11Cues.length,
        }));
        trace.inertClick = { beforeClick, afterClick };
        t.equal([afterClick.scene, afterClick.score, afterClick.cueCount], [beforeClick.scene, beforeClick.score, beforeClick.cueCount],
          'light-full: clicking #ov-new triggers zero state change or audio cue');
        t.expect(afterClick.activeId !== 'ov-new', 'light-full: clicking #ov-new never focuses it');
        trace.cases.lightFull = { snap: lightFull, bestAudioLight };

        // 2. Light + Reduced motion (explicit): immediate final static state on frame 1
        await triggerClassicNewBest({ theme: 'light', motion: 'reduced', score: 640 });
        const lightReduced = await inspectBestSeal(t);
        const immediateCount = await t.page.textContent('#ov-count');
        assertInsetStampedSeal(t, lightReduced, { theme: 'light', reduced: true, tag: 'light-reduced' });
        t.equal(immediateCount.trim(), '641', 'light-reduced: final score renders immediately on frame 1');
        await t.page.waitForFunction(() => window.__b11Cues.some(c => c.name === 'best'), null, { timeout: 4000 });
        await saveShot(t, 'w4-b11-classic-light-reduced');
        trace.cases.lightReduced = { snap: lightReduced, immediateCount };

        // 3. Dark + Full motion (explicit theme-dark): deep dark-bronze recessed seal vs bright gold #b-again
        await triggerClassicNewBest({ theme: 'dark', motion: 'full', score: 640 });
        const darkFull = await inspectBestSeal(t);
        assertInsetStampedSeal(t, darkFull, { theme: 'dark', reduced: false, tag: 'dark-full' });
        await t.page.waitForFunction(() => !UI.countRaf, null, { timeout: 3000 });
        await saveShot(t, 'w4-b11-classic-dark-full');
        trace.cases.darkFull = { snap: darkFull };

        // 4. Dark + Reduced motion via OS media queries (theme: system + prefers-color-scheme: dark + prefers-reduced-motion: reduce)
        await triggerClassicNewBest({ theme: 'system', motion: 'system', osReduce: true, osDark: true, score: 640 });
        const darkOsReduced = await inspectBestSeal(t);
        assertInsetStampedSeal(t, darkOsReduced, { theme: 'dark', reduced: true, tag: 'dark-os-reduced' });
        await saveShot(t, 'w4-b11-classic-dark-reduced');
        trace.cases.darkOsReduced = { snap: darkOsReduced };

        // 5. Compact height (320x568 mobile / 568x320 landscape check on mobile) preserves seal without clipping or overflow
        if (t.viewport === 'mobile') {
          await t.page.setViewportSize({ width: 320, height: 568 });
          await t.page.waitForFunction(() => VW === 320 && VH === 568);
          await triggerClassicNewBest({ theme: 'light', motion: 'reduced', score: 640 });
          const compact320 = await inspectBestSeal(t);
          assertInsetStampedSeal(t, compact320, { theme: 'light', reduced: true, tag: 'mobile-320-reduced' });
          const overflow320 = await t.page.evaluate(() => {
            const el = $('ov-new'), pb = $('sc-over').querySelector('.panel-body');
            return {
              sealFits: el.scrollWidth <= el.clientWidth + 1 && el.getBoundingClientRect().right <= pb.getBoundingClientRect().right + 1,
              sealRect: el.getBoundingClientRect().toJSON(),
            };
          });
          t.equal(overflow320.sealFits, true, 'mobile-320: stamped seal fits cleanly inside panel without clipping');
          await saveShot(t, 'w4-b11-classic-320-light-reduced');
          trace.cases.compact320 = { snap: compact320, overflow320 };
          await t.page.setViewportSize({ width: 390, height: 844 });
          await t.page.waitForFunction(() => VW === 390 && VH === 844);
        }

        // 6. Non-best comparison (below existing best) stays plain muted text without .hit
        await t.page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
        await t.page.evaluate(() => {
          SAVE.settings.theme = 'light';
          SAVE.settings.motion = 'full';
          SAVE.best.classic = 9000;
          persist();
          applySettings();
        });
        await t.game('newGame', { mode: 'classic', seed: 9 });
        await t.game('setState', {
          board: checker(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: 480,
          era: 2,
          heat: 3,
          bestHeat: 3,
          groups: 12,
          placed: 40,
          undoLeft: 1,
        });
        await t.game('scene', 'game');
        await t.page.evaluate(() => { doPlace(0, 0, 1); UI.skipEnd = true; });
        await t.page.waitForSelector('#sc-over.on', { timeout: 4000 });
        const nonBest = await inspectBestSeal(t);
        t.equal([nonBest.hit, nonBest.text, nonBest.boxShadow], [false, 'Best: 9,000', 'none'],
          'non-best result keeps plain muted Best text without seal styling');
        trace.nonBest = nonBest;
      } finally {
        await t.page.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
        await removeAudioSpy(t);
      }
      writeTrace('w4-b11-best-seal-' + t.viewport, trace);
    },
  },
  {
    name: 'W5-S2-14 (tb_ui_best_stamp): 1-, 2-, and 3-star Trail solves keep 120 ms visual & audio staggering in Full, immediate static stars with 120 ms audio in Reduced, inert stars & clean Tab order, plus Springs New-Best inset seal',
    viewports: BOTH,
    async run(t) {
      const trace = { viewport: t.viewport, trail: {}, springsWin: {} };
      await unlockAudio(t);
      await installAudioSpy(t);

      try {
        // 1. 1-, 2-, and 3-star Trail solves across Full & Reduced motion
        for (const motion of ['full', 'reduced']) {
          for (const [undos, wantStars] of [[3, 1], [1, 2], [0, 3]]) {
            const tag = `trail-${wantStars}star-${motion}`;
            await t.page.evaluate(({ motion }) => {
              localStorage.clear();
              loadSave();
              SAVE.settings.tipsSeen = true;
              SAVE.settings.sound = true;
              SAVE.settings.sfx = true;
              SAVE.settings.music = true;
              SAVE.settings.ambience = true;
              SAVE.settings.volume = 0.7;
              SAVE.settings.theme = 'light';
              SAVE.settings.motion = motion;
              persist();
              applySettings();
            }, { motion });
            await t.game('newGame', { mode: 'trail', level: 'display-spring' });
            for (let u = 0; u < undos; u++) {
              await t.game('act', 'place', 0, 0, 0);
              await t.game('act', 'undo');
            }
            await resetAudioSpy(t);
            await t.page.evaluate(() => { doPlace(0, 8, 3); });
            await t.page.waitForSelector('#sc-win.on', { timeout: 5000 });

            const snap = await t.page.evaluate(() => {
              const sb = $('win-stars');
              const starsEl = sb.querySelector('.stars');
              const items = [...sb.querySelectorAll('.star')].map(el => {
                const cs = getComputedStyle(el);
                return {
                  text: el.textContent,
                  lit: el.classList.contains('lit'),
                  tabIndex: el.tabIndex,
                  animName: cs.animationName,
                  animDelay: cs.animationDelay,
                  opacity: cs.opacity,
                  transform: cs.transform,
                };
              });
              const running = sb.getAnimations({ subtree: true }).filter(a => a.playState === 'running').length;
              const starpopCss = [...document.styleSheets]
                .flatMap(s => { try { return [...s.cssRules]; } catch { return []; } })
                .filter(r => r.type === CSSRule.KEYFRAMES_RULE && r.name === 'starpop')
                .map(r => r.cssText)
                .join(' ');
              const cues = window.__b11Cues.filter(c => c.name === 'trailStar').map(c => ({ star: c.star, at: c.at, scene: c.scene }));
              return {
                settled: sb.classList.contains('settled'),
                ariaLabel: starsEl ? starsEl.getAttribute('aria-label') : '',
                role: starsEl ? starsEl.getAttribute('role') : '',
                items,
                running,
                starpopCss,
                cues,
              };
            });

            t.equal(snap.ariaLabel, `${wantStars} of 3 stars`, `${tag}: exact star aria-label`);
            t.equal(snap.role, 'img', `${tag}: stars exposed as passive img`);
            const lit = snap.items.filter(s => s.lit);
            const hollow = snap.items.filter(s => !s.lit);
            t.equal(lit.length, wantStars, `${tag}: ${wantStars} lit stars`);
            t.equal(hollow.length, 3 - wantStars, `${tag}: ${3 - wantStars} hollow stars`);
            t.expect(lit.every(s => s.text === '★') && hollow.every(s => s.text === '☆'), `${tag}: distinct ★ / ☆ glyphs`);
            t.expect(snap.items.every(s => s.tabIndex < 0), `${tag}: stars stay inert / non-focusable`);
            t.expect(!/background-position/i.test(snap.starpopCss), `${tag}: starpop uses GPU transform/opacity only`);

            // Audio trailStar schedule MUST preserve 120 ms spacing in BOTH Full & Reduced!
            t.equal(snap.cues.length, wantStars, `${tag}: schedules exactly ${wantStars} trailStar voice(s)`);
            for (let i = 0; i < snap.cues.length; i++) {
              t.equal(snap.cues[i].star, i, `${tag}: cue ${i} matches star index ${i}`);
              if (i > 0) {
                const gap = snap.cues[i].at - snap.cues[i - 1].at;
                t.expect(Math.abs(gap - 0.12) <= QUANTUM, `${tag}: audio star spacing ~120 ms (got ${(gap * 1000).toFixed(2)} ms)`);
              }
            }

            if (motion === 'full') {
              t.equal(snap.settled, false, `${tag}: full motion animates star reveal`);
              const expectedDelays = Array.from({ length: wantStars }, (_, i) => +(i * 0.12).toFixed(2));
              const gotDelays = lit.map(s => +parseFloat(s.animDelay).toFixed(2));
              t.equal(gotDelays, expectedDelays, `${tag}: visual star animationDelay retains exact 120 ms staggering (${JSON.stringify(gotDelays)})`);
              t.expect(lit.every(s => s.animName === 'starpop'), `${tag}: full motion uses starpop animation`);
            } else {
              t.equal(snap.settled, true, `${tag}: reduced motion marks #win-stars settled immediately`);
              t.equal(snap.running, 0, `${tag}: reduced motion has 0 running animations on #win-stars`);
              t.expect(lit.every(s => s.animName === 'none' && s.opacity === '1' && s.transform === 'none'),
                `${tag}: reduced motion renders final lit stars immediately (${JSON.stringify(lit)})`);
            }

            // Tab stops on #sc-win MUST skip #win-stars and reach actual footer actions
            const tabStops = await tabLoopInModal(t.page, 14);
            t.expect(!tabStops.includes('win-stars'), `${tag}: Tab skips passive #win-stars`);
            t.expect(tabStops.includes('b-next') && tabStops.includes('b-menu2'),
              `${tag}: Tab visits real Trail win actions (${JSON.stringify(tabStops)})`);
            if (wantStars < 3) {
              t.expect(tabStops.includes('b-replay3'), `${tag}: Tab visits Replay for 3★ when < 3 stars`);
            }

            if (wantStars === 2 || (wantStars === 3 && motion === 'reduced')) {
              if (motion === 'full') {
                await t.page.waitForFunction(() => $('win-stars').getAnimations({ subtree: true }).every(a => a.playState !== 'running'), null, { timeout: 3000 });
              }
              await saveShot(t, `w4-b11-${tag}`);
            }
            trace.trail[tag] = { snap, tabStops };
          }
        }

        // 2. Springs 47-vent victory with New Best (Full & Reduced): verify inset stamped seal + audio sync
        for (const motion of ['full', 'reduced']) {
          const tag = `springs-win-${motion}`;
          await t.page.evaluate(({ motion }) => {
            localStorage.clear();
            loadSave();
            SAVE.settings.tipsSeen = true;
            SAVE.settings.sound = true;
            SAVE.settings.sfx = true;
            SAVE.settings.music = true;
            SAVE.settings.ambience = true;
            SAVE.settings.volume = 0.7;
            SAVE.settings.theme = 'light';
            SAVE.settings.motion = motion;
            SAVE.best.springs = 200;
            persist();
            applySettings();
          }, { motion });
          await t.game('newGame', { mode: 'springs', seed: 11 });
          const bWin = EMPTY();
          for (let c = 0; c < 8; c++) bWin[c] = 1;
          bWin[4] = 8;
          bWin[80] = 2;
          await t.game('setState', {
            board: bWin,
            tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }],
            score: 480,
            era: 2,
            heat: 3,
            bestHeat: 3,
            groups: 12,
            placed: 40,
            springs: 46,
            undoLeft: 1,
          });
          await t.game('scene', 'game');
          await resetAudioSpy(t);
          await t.page.evaluate(() => { doPlace(0, 0, 8); UI.skipEnd = true; });
          await t.page.waitForSelector('#sc-over.on', { timeout: 5000 });

          const sealSnap = await inspectBestSeal(t);
          assertInsetStampedSeal(t, sealSnap, { theme: 'light', reduced: motion === 'reduced', tag });
          await t.page.waitForFunction(() => window.__b11Cues.some(c => c.name === 'best'), null, { timeout: 4000 });
          const cues = await t.page.evaluate(() => window.__b11Cues.filter(c => c.name === 'win' || c.name === 'best'));
          t.equal(cues.filter(c => c.name === 'win').length, 1, `${tag}: exactly 1 win audio tag`);
          t.equal(cues.filter(c => c.name === 'best').length, 1, `${tag}: exactly 1 reveal-bound best cue`);
          t.equal(cues.find(c => c.name === 'best').scene, 'over', `${tag}: best cue fires on #sc-over reveal`);
          if (motion === 'full') {
            await t.page.waitForFunction(() => !UI.countRaf, null, { timeout: 3000 });
            await saveShot(t, 'w4-b11-springs-win-light-full');
          }
          trace.springsWin[tag] = { sealSnap, cues };
        }
      } finally {
        await removeAudioSpy(t);
      }
      writeTrace('w4-b11-stars-and-springs-' + t.viewport, trace);
    },
  },
];
