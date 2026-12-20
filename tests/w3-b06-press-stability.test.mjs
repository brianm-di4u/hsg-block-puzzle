// WF-7 W3-B06 — W5-S4-11 (ui4_press_stable_targets):
// Keep live hit and focus boxes fixed (>=44x44) through press across center and all
// four cardinal edges on #b-pause, #b-sound, #b-hint (plus #b-clue and paper/primary
// buttons); animate only inner icon/face/bevel over 90ms --dur-tap in Full motion;
// enforce zero travel, zero fade, and >=3:1 high-contrast inset/stroke in Reduced
// motion (both setting and OS prefers-reduced-motion: reduce) across Light & Dark
// and compact Android portrait/landscape; preserve focus halo, disabled state, and
// muted Sound slash.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W3_B06_OUT_DIR || '';

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

async function saveFrame(t, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames', 'w5-s4-11', t.viewport);
  await mkdir(dir, { recursive: true });
  await t.page.screenshot({ path: join(dir, name + '.png') });
}

function parseRgb(str) {
  const m = String(str || '').match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] == null ? 1 : parts[3] };
}

function blendOver(fg, bg) {
  const a = fg.a == null ? 1 : fg.a;
  return {
    r: Math.round(fg.r * a + bg.r * (1 - a)),
    g: Math.round(fg.g * a + bg.g * (1 - a)),
    b: Math.round(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

function relLum({ r, g, b }) {
  const f = v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(fg, bg) {
  if (!fg || !bg) return 0;
  const l1 = relLum(fg), l2 = relLum(bg);
  return +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2);
}

async function grayscaleDiff(page, idlePng, pressedPng, rect) {
  return page.evaluate(async ({ a, b, r }) => {
    const load = async png => {
      const im = new Image();
      im.src = 'data:image/png;base64,' + png;
      await im.decode();
      const cv = document.createElement('canvas');
      cv.width = im.width; cv.height = im.height;
      const ctx = cv.getContext('2d');
      ctx.drawImage(im, 0, 0);
      return { cv, ctx };
    };
    const [ia, ib] = await Promise.all([load(a), load(b)]);
    const s = ia.cv.width / innerWidth;
    const x0 = Math.max(0, Math.floor(r.x * s)), y0 = Math.max(0, Math.floor(r.y * s));
    const x1 = Math.min(ia.cv.width - 1, Math.ceil((r.x + r.width) * s));
    const y1 = Math.min(ia.cv.height - 1, Math.ceil((r.y + r.height) * s));
    const w = Math.max(1, x1 - x0), h = Math.max(1, y1 - y0);
    const da = ia.ctx.getImageData(x0, y0, w, h).data;
    const db = ib.ctx.getImageData(x0, y0, w, h).data;
    let changed = 0, total = w * h, maxDelta = 0, sumDelta = 0;
    let minL = 1, maxL = 0;
    const f = v => { const n = v / 255; return n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4; };
    for (let i = 0; i < da.length; i += 4) {
      const ga = 0.2126 * da[i] + 0.7152 * da[i + 1] + 0.0722 * da[i + 2];
      const gb = 0.2126 * db[i] + 0.7152 * db[i + 1] + 0.0722 * db[i + 2];
      const d = Math.abs(gb - ga);
      if (d >= 12) changed++;
      if (d > maxDelta) maxDelta = d;
      sumDelta += d;
      const lb = 0.2126 * f(db[i]) + 0.7152 * f(db[i + 1]) + 0.0722 * f(db[i + 2]);
      if (lb < minL) minL = lb;
      if (lb > maxL) maxL = lb;
    }
    return {
      changedPixels: changed,
      totalPixels: total,
      changedPct: +((changed / total) * 100).toFixed(2),
      maxGrayDelta: +maxDelta.toFixed(1),
      meanGrayDelta: +(sumDelta / total).toFixed(2),
      pressedSpanRatio: +((maxL + 0.05) / (minL + 0.05)).toFixed(2),
    };
  }, { a: idlePng.toString('base64'), b: pressedPng.toString('base64'), r: rect });
}

function sameRect(a, b) {
  return Math.abs(a.x - b.x) < 0.2 && Math.abs(a.y - b.y) < 0.2 &&
    Math.abs(a.width - b.width) < 0.2 && Math.abs(a.height - b.height) < 0.2;
}

export const tests = [
  {
    name: 'W5-S4-11 (ui4_press_stable_targets): 44px HUD Pause/Sound/Hint stay fixed through center+cardinal press, animate inner icon in 90ms Full, zero travel/fade with >=3:1 grayscale cue in Reduced (Light & Dark), keyboard activation/cancel, muted slash & disabled state',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      const trace = { viewport: t.viewport, configs: {}, keyboard: {}, compactAndroid: {}, paperButtons: {} };

      const configs = [
        { name: 'light-full', theme: 'light', motion: 'full', osReduced: 'no-preference', reduced: false },
        { name: 'light-reduced-setting', theme: 'light', motion: 'reduced', osReduced: 'no-preference', reduced: true },
        { name: 'light-reduced-os', theme: 'light', motion: 'system', osReduced: 'reduce', reduced: true },
        { name: 'dark-full', theme: 'dark', motion: 'full', osReduced: 'no-preference', reduced: false },
        { name: 'dark-reduced-setting', theme: 'dark', motion: 'reduced', osReduced: 'no-preference', reduced: true },
      ];

      for (const cfg of configs) {
        await p.emulateMedia({ reducedMotion: cfg.osReduced, colorScheme: cfg.theme });
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'theme', cfg.theme);
        await t.game('act', 'setting', 'motion', cfg.motion);
        await t.game('act', 'setting', 'sound', true);
        await t.game('newGame', { mode: 'classic', seed: 41 });
        await t.waitFrames(2);

        const cfgRes = { buttons: {} };

        // Check Pause, Sound, and Hint across center + all 4 cardinal edges (just inside rim)
        for (const id of ['b-pause', 'b-sound', 'b-hint']) {
          // Ensure clean game scene before each button
          if ((await t.state()).scene !== 'game') {
            await t.game('scene', 'game');
            await t.waitFrames(1);
          }
          if (id === 'b-hint') {
            await t.game('newGame', { mode: 'classic', seed: 41 });
            await t.waitFrames(1);
          }

          const idle = await p.evaluate(bid => {
            const b = $(bid), svg = b.querySelector('svg');
            const cs = getComputedStyle(b), scs = getComputedStyle(svg);
            return {
              rect: b.getBoundingClientRect().toJSON(),
              btnTx: cs.transform,
              btnDur: cs.transitionDuration,
              svgTx: scs.transform,
              svgDur: scs.transitionDuration,
              border: cs.borderTopColor,
              bg: cs.backgroundColor,
              shadow: cs.boxShadow,
            };
          }, id);

          t.expect(idle.rect.width >= 44 - 0.1 && idle.rect.height >= 44 - 0.1,
            `${cfg.name} #${id}: resting target >=44x44 (${idle.rect.width.toFixed(1)}x${idle.rect.height.toFixed(1)})`);
          if (cfg.reduced) {
            t.equal(idle.btnDur, '0s', `${cfg.name} #${id}: Reduced has 0s button transitionDuration`);
            t.equal(idle.svgDur, '0s', `${cfg.name} #${id}: Reduced has 0s inner svg transitionDuration`);
          } else {
            t.expect(idle.svgDur === '0.09s', `${cfg.name} #${id}: Full inner svg uses 90ms --dur-tap (got ${idle.svgDur})`);
          }

          const pts = [
            { name: 'center', x: idle.rect.x + idle.rect.width / 2, y: idle.rect.y + idle.rect.height / 2 },
            { name: 'top', x: idle.rect.x + idle.rect.width / 2, y: idle.rect.y + 1.5 },
            { name: 'bottom', x: idle.rect.x + idle.rect.width / 2, y: idle.rect.y + idle.rect.height - 1.5 },
            { name: 'left', x: idle.rect.x + 1.5, y: idle.rect.y + idle.rect.height / 2 },
            { name: 'right', x: idle.rect.x + idle.rect.width - 1.5, y: idle.rect.y + idle.rect.height / 2 },
          ];

          // Capture idle PNG once for grayscale diff on #b-pause in light/dark full/reduced
          const needGray = (id === 'b-pause') && (cfg.name === 'light-full' || cfg.name === 'light-reduced-setting' || cfg.name === 'dark-reduced-setting');
          const idlePng = needGray ? await p.screenshot() : null;
          if (needGray) await saveFrame(t, `${cfg.name}-${id}-idle`);

          const ptResults = [];
          for (const pt of pts) {
            // Attach browser-side click spy & pointerdown -> first-paint timer on this button
            await p.evaluate(([bid, px, py]) => {
              const b = $(bid);
              b.__w3b06Clicks = 0;
              b.__w3b06Spy = () => { b.__w3b06Clicks++; };
              b.addEventListener('click', b.__w3b06Spy);
              b.__w3b06Paint = new Promise(resolve => {
                const onDown = () => {
                  const t0 = performance.now();
                  requestAnimationFrame(() => {
                    const svg = b.querySelector('svg');
                    const cs = getComputedStyle(b), scs = getComputedStyle(svg);
                    const hit = document.elementFromPoint(px, py);
                    resolve({
                      dtMs: +(performance.now() - t0).toFixed(1),
                      active: b.matches(':active'),
                      hitInside: !!(hit && (hit === b || b.contains(hit))),
                      rect: b.getBoundingClientRect().toJSON(),
                      btnTx: cs.transform,
                      btnDur: cs.transitionDuration,
                      svgTx: scs.transform,
                      svgDur: scs.transitionDuration,
                      border: cs.borderTopColor,
                      bg: cs.backgroundColor,
                      shadow: cs.boxShadow,
                    });
                  });
                };
                b.addEventListener('pointerdown', onDown, { once: true });
              });
            }, [id, pt.x, pt.y]);

            await p.mouse.move(pt.x, pt.y);
            await p.mouse.down();

            // Sample first paint (< 50ms inside browser), mid (~45ms), and after 90ms (~100ms)
            const s0 = await p.evaluate(bid => $(bid).__w3b06Paint, id);

            await p.waitForTimeout(45);
            const sMid = await p.evaluate(([bid, px, py]) => {
              const b = $(bid), svg = b.querySelector('svg');
              const hit = document.elementFromPoint(px, py);
              return {
                hitInside: !!(hit && (hit === b || b.contains(hit))),
                rect: b.getBoundingClientRect().toJSON(),
                btnTx: getComputedStyle(b).transform,
                svgTx: getComputedStyle(svg).transform,
              };
            }, [id, pt.x, pt.y]);

            await p.waitForTimeout(55);
            const s95 = await p.evaluate(([bid, px, py]) => {
              const b = $(bid), svg = b.querySelector('svg');
              const cs = getComputedStyle(b), scs = getComputedStyle(svg);
              const hit = document.elementFromPoint(px, py);
              return {
                active: b.matches(':active'),
                hitInside: !!(hit && (hit === b || b.contains(hit))),
                rect: b.getBoundingClientRect().toJSON(),
                btnTx: cs.transform,
                svgTx: scs.transform,
                border: cs.borderTopColor,
                bg: cs.backgroundColor,
                shadow: cs.boxShadow,
              };
            }, [id, pt.x, pt.y]);

            if (needGray && pt.name === 'center') {
              const pressedPng = await p.screenshot();
              await saveFrame(t, `${cfg.name}-${id}-pressed`);
              const gDiff = await grayscaleDiff(p, idlePng, pressedPng, idle.rect);
              cfgRes.grayDiff = gDiff;
              t.expect(gDiff.changedPixels >= 40 && gDiff.maxGrayDelta >= 30,
                `${cfg.name} #${id}: distinct grayscale idle-vs-pressed delta (${JSON.stringify(gDiff)})`);
              t.expect(gDiff.pressedSpanRatio >= 3.0,
                `${cfg.name} #${id}: grayscale pressed contrast span >= 3.0 (${gDiff.pressedSpanRatio})`);
            }

            // First 4 points (center, top, bottom, left) -> intended release (1 click); right -> cancel drag-off (0 clicks)
            const isCancel = pt.name === 'right';
            if (isCancel) {
              await p.mouse.move(idle.rect.x + idle.rect.width + 40, idle.rect.y + idle.rect.height + 40);
            }
            await p.mouse.up();
            await t.waitFrames(1);

            const clicks = await p.evaluate(bid => {
              const b = $(bid);
              const n = b.__w3b06Clicks || 0;
              b.removeEventListener('click', b.__w3b06Spy);
              return n;
            }, id);

            // Assertions for every point
            t.equal(s0.active, true, `${cfg.name} #${id} (${pt.name}): :active engaged on down`);
            t.expect(s0.dtMs < 50, `${cfg.name} #${id} (${pt.name}): first visible response under 50ms (${s0.dtMs}ms)`);
            t.expect(s0.shadow.includes('inset') && s0.bg !== idle.bg,
              `${cfg.name} #${id} (${pt.name}): first paint visibly changes fill & inset ring`);
            t.expect(sameRect(idle.rect, s0.rect) && sameRect(idle.rect, sMid.rect) && sameRect(idle.rect, s95.rect),
              `${cfg.name} #${id} (${pt.name}): outer hit box stays fixed through 90ms press`);
            t.expect(s0.rect.width >= 44 - 0.1 && s0.rect.height >= 44 - 0.1 && s95.rect.width >= 44 - 0.1 && s95.rect.height >= 44 - 0.1,
              `${cfg.name} #${id} (${pt.name}): live box stays >=44x44 through press`);
            t.equal([s0.hitInside, sMid.hitInside, s95.hitInside], [true, true, true],
              `${cfg.name} #${id} (${pt.name}): hit test stays inside button through 90ms`);
            t.equal([s0.btnTx, sMid.btnTx, s95.btnTx], ['none', 'none', 'none'],
              `${cfg.name} #${id} (${pt.name}): outer button has zero CSS transform`);

            if (cfg.reduced) {
              t.equal([s0.svgTx, sMid.svgTx, s95.svgTx], ['none', 'none', 'none'],
                `${cfg.name} #${id} (${pt.name}): Reduced has zero inner icon travel`);
              t.equal([s0.btnDur, s0.svgDur], ['0s', '0s'],
                `${cfg.name} #${id} (${pt.name}): Reduced has zero fading transition`);
              const bdr = parseRgb(s95.border);
              const bg = blendOver(parseRgb(s95.bg), { r: 8, g: 24, b: 28, a: 1 });
              const cr = contrastRatio(bdr, bg);
              t.expect(cr >= 3.0, `${cfg.name} #${id} (${pt.name}): Reduced border contrast ${cr} >= 3:1 (not dark teal #144A52)`);
              t.expect(s95.border !== 'rgb(20, 74, 82)', `${cfg.name} #${id}: never substitutes light-theme #144A52 on dark HUD`);
            } else {
              t.expect(s95.svgTx !== 'none', `${cfg.name} #${id} (${pt.name}): Full animates inner svg (${s95.svgTx})`);
            }

            t.equal(clicks, isCancel ? 0 : 1,
              `${cfg.name} #${id} (${pt.name}): ${isCancel ? 'cancel fires 0 activations' : 'intended release fires 1 activation'}`);

            // Restore game state cleanly if Pause opened or Hint spent
            if ((await t.state()).scene === 'pause') {
              await p.click('#b-resume');
              await p.waitForFunction(() => S.scene === 'game');
            }
            if (id === 'b-hint' && !isCancel) {
              // On first intended press of Hint, verify disabled state rejects subsequent press!
              if (pt.name === 'center') {
                const disCheck = await p.evaluate(() => {
                  const b = $('b-hint');
                  return { disabled: b.disabled, borderStyle: getComputedStyle(b).borderTopStyle };
                });
                t.equal(disCheck.disabled, true, `${cfg.name} #b-hint: disabled after 1 tray hint`);
                t.equal(disCheck.borderStyle, 'dashed', `${cfg.name} #b-hint: disabled keeps dashed rim`);
                const disBox = await p.locator('#b-hint').boundingBox();
                await p.mouse.move(disBox.x + disBox.width / 2, disBox.y + disBox.height / 2);
                await p.mouse.down();
                await p.waitForTimeout(30);
                const disPressed = await p.evaluate(() => ({
                  svgTx: getComputedStyle($('b-hint').querySelector('svg')).transform,
                  shadow: getComputedStyle($('b-hint')).boxShadow,
                }));
                await p.mouse.up();
                t.equal(disPressed.svgTx, 'none', `${cfg.name} #b-hint:disabled: zero inner travel on disabled press`);
                t.expect(!disPressed.shadow.includes('inset'), `${cfg.name} #b-hint:disabled: no active inset ring`);
              }
              await t.game('newGame', { mode: 'classic', seed: 41 });
              await t.waitFrames(1);
            }

            ptResults.push({ pt: pt.name, dtMs: s0.dtMs, clicks, svgTx95: s95.svgTx, border: s95.border, bg: s95.bg });
          }

          // Muted Sound check: slash + dashed rim stay visible while pressed!
          if (id === 'b-sound') {
            await t.game('act', 'setting', 'sound', false);
            await t.waitFrames(1);
            await p.mouse.move(idle.rect.x + idle.rect.width / 2, idle.rect.y + idle.rect.height / 2);
            await p.mouse.down();
            await p.waitForTimeout(40);
            const mutedPress = await p.evaluate(() => {
              const b = $('b-sound');
              const cs = getComputedStyle(b);
              return {
                pressedAttr: b.getAttribute('aria-pressed'),
                slashDisp: getComputedStyle($('snd-slash')).display,
                borderStyle: cs.borderTopStyle,
                border: cs.borderTopColor,
                shadow: cs.boxShadow,
              };
            });
            await p.mouse.move(0, 0);
            await p.mouse.up();
            t.equal(mutedPress.pressedAttr, 'false', `${cfg.name} #b-sound muted: aria-pressed="false"`);
            t.expect(mutedPress.slashDisp !== 'none', `${cfg.name} #b-sound muted: slash remains visible while pressed`);
            t.equal(mutedPress.borderStyle, 'dashed', `${cfg.name} #b-sound muted: dashed rim remains dashed while pressed`);
            t.expect(mutedPress.shadow.includes('inset'), `${cfg.name} #b-sound muted: press inset shows cleanly`);
            cfgRes.mutedSoundPress = mutedPress;
            await t.game('act', 'setting', 'sound', true);
          }

          cfgRes.buttons[id] = ptResults;
        }

        // Keyboard Space activation & cancellation + :focus-visible:active halo preservation
        await t.game('newGame', { mode: 'classic', seed: 41 });
        await t.waitFrames(1);
        await p.keyboard.press('Tab');
        await p.focus('#b-sound');
        const kbdIdleRect = await p.$eval('#b-sound', b => b.getBoundingClientRect().toJSON());
        const soundBeforeKbd = await p.evaluate(() => SAVE.settings.sound);
        await p.keyboard.down('Space');
        await p.waitForTimeout(35);
        const kbdActive = await p.evaluate(() => {
          const b = $('b-sound');
          const cs = getComputedStyle(b);
          return {
            active: b.matches(':active'),
            focusVis: b.matches(':focus-visible'),
            rect: b.getBoundingClientRect().toJSON(),
            outlineWidth: cs.outlineWidth,
            outlineColor: cs.outlineColor,
            boxShadow: cs.boxShadow,
            btnTx: cs.transform,
          };
        });
        await p.keyboard.up('Space');
        await t.waitFrames(1);
        const soundAfterSpace = await p.evaluate(() => SAVE.settings.sound);

        // Keyboard Space cancellation (hold Space -> Tab away before keyup -> 0 activations)
        await p.focus('#b-sound');
        await p.keyboard.down('Space');
        await p.waitForTimeout(25);
        await p.keyboard.press('Tab');
        await p.keyboard.up('Space');
        await t.waitFrames(1);
        const soundAfterCancel = await p.evaluate(() => SAVE.settings.sound);

        t.equal(kbdActive.active && kbdActive.focusVis, true, `${cfg.name} keyboard Space: :active + :focus-visible simultaneous`);
        t.equal(sameRect(kbdIdleRect, kbdActive.rect), true, `${cfg.name} keyboard Space: focus & hit box stay fixed`);
        t.equal(kbdActive.outlineWidth, '3px', `${cfg.name} keyboard Space: 3px focus ring preserved while pressed`);
        t.expect(kbdActive.boxShadow.includes('rgb(8, 24, 28)') && kbdActive.boxShadow.includes('inset'),
          `${cfg.name} keyboard Space: preserves BOTH dark backing halo and press inset (${kbdActive.boxShadow})`);
        t.equal(soundAfterSpace, !soundBeforeKbd, `${cfg.name} keyboard Space: toggles Sound once on release`);
        t.equal(soundAfterCancel, soundAfterSpace, `${cfg.name} keyboard Space cancel (Tab before release): 0 activations`);

        trace.configs[cfg.name] = cfgRes;
        trace.keyboard[cfg.name] = { kbdActive, soundBeforeKbd, soundAfterSpace, soundAfterCancel };
      }

      // Reset media & test compact Android portrait (412x915, 320x568) and landscape (915x412, 863x256, 568x320)
      await p.emulateMedia({ reducedMotion: 'no-preference', colorScheme: 'light' });
      await t.game('act', 'setting', 'theme', 'light');
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('backGuard', { android: true });

      for (const [w, h, tag] of [[412, 915, 'android-portrait-412'], [320, 568, 'android-portrait-320'], [915, 412, 'android-land-915'], [863, 256, 'android-land-863'], [568, 320, 'android-land-568']]) {
        await p.setViewportSize({ width: w, height: h });
        await t.game('newGame', { mode: 'classic', seed: 41 });
        await t.game('backGuard', { android: true });
        await t.waitFrames(2);
        const rowCheck = {};
        for (const id of ['b-pause', 'b-hint', 'b-sound']) {
          const r0 = await p.$eval('#' + id, b => b.getBoundingClientRect().toJSON());
          await p.mouse.move(r0.x + r0.width / 2, r0.y + 1.5);
          await p.mouse.down();
          await p.waitForTimeout(40);
          const r1 = await p.evaluate(([bid, px, py]) => {
            const b = $(bid), hit = document.elementFromPoint(px, py);
            return {
              rect: b.getBoundingClientRect().toJSON(),
              hitInside: !!(hit && (hit === b || b.contains(hit))),
              svgTx: getComputedStyle(b.querySelector('svg')).transform,
              btnTx: getComputedStyle(b).transform,
            };
          }, [id, r0.x + r0.width / 2, r0.y + 1.5]);
          await p.mouse.move(0, 0);
          await p.mouse.up();
          t.expect(r0.width >= 44 - 0.1 && r0.height >= 44 - 0.1 && sameRect(r0, r1.rect),
            `${tag} #${id}: >=44x44 fixed hit box during top-edge press (${r0.width.toFixed(1)}x${r0.height.toFixed(1)})`);
          t.equal(r1.hitInside, true, `${tag} #${id}: top-edge hit stays inside button`);
          t.equal(r1.btnTx, 'none', `${tag} #${id}: outer button never transforms`);
          t.expect(r1.svgTx !== 'none', `${tag} #${id}: inner svg animates`);
          rowCheck[id] = { w: +r0.width.toFixed(1), h: +r0.height.toFixed(1), svgTx: r1.svgTx };
        }
        trace.compactAndroid[tag] = rowCheck;
      }

      // Check #b-clue in Trail too (inner svg + span animate in Full, fixed in Reduced)
      await p.setViewportSize(origVp);
      await t.game('backGuard', { android: false });
      await t.game('newGame', { mode: 'trail', level: 'display-spring' });
      await t.waitFrames(2);
      const clueR0 = await p.$eval('#b-clue', b => b.getBoundingClientRect().toJSON());
      await p.mouse.move(clueR0.x + clueR0.width / 2, clueR0.y + 1.5);
      await p.mouse.down();
      await p.waitForTimeout(45);
      const clueFull = await p.evaluate(() => {
        const b = $('b-clue');
        return { rect: b.getBoundingClientRect().toJSON(), btnTx: getComputedStyle(b).transform, svgTx: getComputedStyle(b.querySelector('svg')).transform };
      });
      await p.mouse.move(0, 0);
      await p.mouse.up();
      t.expect(clueR0.width >= 44 - 0.1 && clueR0.height >= 44 - 0.1 && sameRect(clueR0, clueFull.rect),
        `Trail #b-clue: >=44x44 fixed box on press`);
      t.equal(clueFull.btnTx, 'none', 'Trail #b-clue: outer button transform none');
      t.expect(clueFull.svgTx !== 'none', 'Trail #b-clue: inner svg animates in Full');

      // Check paper & primary buttons keep outer hit box fixed on top-edge press (no translateY shift!)
      await p.evaluate(() => { SAVE.resume = null; persist(); showScene('title'); });
      await p.waitForTimeout(240); // let 180ms titleIn panel entrance settle before sampling button geometry
      for (const [sel, label] of [['#b-classic', 'Play Classic (.play)'], ['[data-go="help"]', 'How to play (paper button)']]) {
        const r0 = await p.$eval(sel, b => b.getBoundingClientRect().toJSON());
        await p.mouse.move(r0.x + r0.width / 2, r0.y + 1);
        await p.mouse.down();
        await p.waitForTimeout(45);
        const r1 = await p.evaluate(([s, px, py]) => {
          const b = document.querySelector(s), hit = document.elementFromPoint(px, py);
          return {
            rect: b.getBoundingClientRect().toJSON(),
            hitInside: !!(hit && (hit === b || b.contains(hit))),
            btnTx: getComputedStyle(b).transform,
          };
        }, [sel, r0.x + r0.width / 2, r0.y + 1]);
        await p.mouse.move(0, 0);
        await p.mouse.up();
        t.equal(sameRect(r0, r1.rect), true, `${label}: outer box stays fixed (0px shift) on top-edge press`);
        t.equal(r1.hitInside, true, `${label}: 1px-inside top-edge hit stays inside button`);
        t.equal(r1.btnTx, 'none', `${label}: outer button has transform: none`);
        trace.paperButtons[label] = { r0, r1 };
      }

      await saveTrace(`w5-s4-11-press-stability-${t.viewport}.json`, trace);
    },
  },
];
