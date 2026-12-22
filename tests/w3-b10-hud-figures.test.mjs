// WF-7 W3-B10 — W5-S3-04 (merged W5-S2-03; checks: erg-guarded-values, tb_ui_figures):
// Measure formatted HUD labels, Fraunces numerals (reserving widest digit '0' and 1.08x pop extent),
// and portrait/landscape drawInfo strings after guards, asymmetric safe areas, and font loading;
// reflow into reserved lines before shrinking primary digits while preserving display typography,
// full local scores above the 10M portal ceiling, exact mode goals, available era identity,
// >=44px HUD controls with uncollided focus rings, and unclipped result .big-score.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W3_B10_OUT_DIR || '';

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

async function snap(p, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames', 'w5-s3-04');
  await mkdir(dir, { recursive: true });
  await p.screenshot({ path: join(dir, name) });
}

function parseRgb(str) {
  const m = String(str || '').match(/rgba?\(\s*([\d.]+)\s*,\s*([\d.]+)\s*,\s*([\d.]+)(?:\s*,\s*([\d.]+))?/i);
  return m ? [+m[1], +m[2], +m[3], m[4] == null ? 1 : +m[4]] : null;
}

function lum([r, g, b]) {
  const f = c => { const s = c / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrast(fg, bg) {
  const l1 = lum(fg), l2 = lum(bg);
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

export const tests = [
  {
    name: 'W5-S3-04 (erg-guarded-values): 320-430px portrait sweep with Android guards, asymmetric safe areas, bigText, equal scores/bests (1,117 / 99,999 / 10,000,001), 46/47 Springs, Daily date, and mixed Trail goals keeps every glyph, Fraunces figure, focus ring, and era/goal strip clear and readable',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      const issues = [];
      const samples = [];

      try {
        await p.evaluate(() => {
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('tipsSeen', true);
        });

        const widths = [320, 360, 375, 390, 412, 430];
        for (const w of widths) {
          const h = w === 320 ? 568 : w === 360 ? 640 : w === 375 ? 667 : w === 390 ? 844 : w === 412 ? 915 : 932;
          await p.setViewportSize({ width: w, height: h });
          await p.waitForFunction(([ww, hh]) => VW === ww && VH === hh, [w, h]);

          const res = await p.evaluate(() => {
            const bad = [];
            const recs = [];
            const crosses = (a, b) => a[0] < b[2] - 0.5 && a[2] > b[0] + 0.5 && a[1] < b[3] - 0.5 && a[3] > b[1] + 0.5;
            const textRect = el => {
              const r = document.createRange();
              r.selectNodeContents(el);
              const b = r.getBoundingClientRect();
              return [b.left, b.top, b.right, b.bottom];
            };

            const insetCases = [
              ['none', '0px 0px 0px 0px'],
              ['asymL', '24px 5px 20px 17px'],
              ['asymR', '24px 17px 20px 5px'],
            ];

            for (const android of [true, false]) {
              for (const [insName, insPad] of insetCases) {
                $('inset').style.padding = insPad;
                window.__game.backGuard({ android });
                for (const big of [false, true]) {
                  setSetting('bigText', big);
                  const configs = [
                    { mode: 'classic', score: 1117, best: 1117, heat: 4, era: 0 },
                    { mode: 'classic', score: 99999, best: 99999, heat: 12, era: 6 },
                    { mode: 'classic', score: 10000001, best: 10000001, heat: 12, era: 6 },
                    { mode: 'springs', score: 10000001, best: 10000001, springs: 46, heat: 12 },
                    { mode: 'daily', score: 10000001, best: 10000001, heat: 12, date: '2026-12-14' },
                    { mode: 'trail', level: 'valley-of-vapors' },
                  ];
                  for (const cfg of configs) {
                    if (cfg.mode === 'trail') {
                      newGame({ mode: 'trail', level: cfg.level });
                    } else {
                      newGame({ mode: cfg.mode, seed: 321, date: cfg.date || '2026-12-14' });
                      if (cfg.mode === 'classic') SAVE.best.classic = cfg.best;
                      else if (cfg.mode === 'springs') SAVE.best.springs = cfg.best;
                      else if (cfg.mode === 'daily') SAVE.best.daily[cfg.date] = cfg.best;
                      window.__game.setState({
                        score: cfg.score,
                        springs: cfg.springs || 0,
                        heat: cfg.heat || 0,
                        boilHold: cfg.heat >= 12 ? 1 : 0,
                        era: cfg.era ?? S.era,
                      });
                    }
                    resize(true);
                    updateHud();

                    const hud = $('hud');
                    const hudR = hud.getBoundingClientRect();
                    const probs = [];
                    if (hud.scrollWidth > hud.clientWidth + 1) probs.push(`hudOverflow(${hud.scrollWidth}>${hud.clientWidth})`);

                    const btns = [...hud.querySelectorAll('button')].filter(b => b.getClientRects().length);
                    if (btns.length > 4) probs.push(`tooManyBtns(${btns.length})`);
                    const guard = android ? 32 : 0;
                    const btnBoxes = btns.map(b => {
                      const r = b.getBoundingClientRect();
                      if (r.width < 43.9 || r.height < 43.9) probs.push(`smallBtn:${b.id}(${r.width.toFixed(1)}x${r.height.toFixed(1)})`);
                      if (r.left < Math.max(guard, INS.l) - 0.5 || VW - r.right < Math.max(guard, INS.r) - 0.5) probs.push(`edgeBtn:${b.id}`);
                      // Focus ring box: 3px outline + 2px offset = 5px outward
                      return {
                        id: b.id,
                        box: [r.left, r.top, r.right, r.bottom],
                        ringBox: [r.left - 5, r.top - 5, r.right + 5, r.bottom + 5],
                      };
                    });

                    const glyphEls = [...hud.querySelectorAll('.stat:not([hidden]) .lbl, .stat:not([hidden]) .num, .mult:not([hidden]), .mode')].filter(el => {
                      if (!el.getClientRects().length) return false;
                      const cs = getComputedStyle(el);
                      return cs.display !== 'none' && cs.visibility !== 'hidden' && el.textContent.trim().length > 0;
                    });
                    const glyphBoxes = glyphEls.map(el => {
                      const cs = getComputedStyle(el);
                      const box = textRect(el);
                      const rec = { id: el.id || el.className, text: el.textContent, box, ff: cs.fontFamily, fs: parseFloat(cs.fontSize) };
                      if (el.id === 'h-score' || el.id === 'h-best' || (el.id === 'h-goal-num' && !hud.classList.contains('mixed'))) {
                        if (!/Fraunces/i.test(cs.fontFamily)) probs.push(`lostDisplayFont:${el.id}(${cs.fontFamily})`);
                      }
                      if (el.id === 'h-score') {
                        const [l, tp, rt, bt] = box, cx = (l + rt) / 2, cy = (tp + bt) / 2;
                        rec.popBox = [cx - (rt - l) * 0.54, cy - (bt - tp) * 0.54, cx + (rt - l) * 0.54, cy + (bt - tp) * 0.54];
                      }
                      return rec;
                    });

                    // Verify full expected strings present verbatim
                    if (cfg.mode !== 'trail') {
                      const want = cfg.score.toLocaleString('en-US');
                      if (!glyphBoxes.some(g => g.id === 'h-score' && g.text === want)) probs.push(`missingScore(${want})`);
                      if (cfg.mode === 'springs') {
                        if (!glyphBoxes.some(g => g.id === 'h-goal-num' && g.text === '46/47')) probs.push('missingSprings46/47');
                      } else {
                        if (!glyphBoxes.some(g => g.id === 'h-best' && g.text === want)) probs.push(`missingBest(${want})`);
                      }
                    } else {
                      if (!glyphBoxes.some(g => g.id === 'h-goal-lbl' && g.text === 'Tufa 5')) probs.push('missingTufa5');
                      if (!glyphBoxes.some(g => g.id === 'h-goal-num' && g.text === 'Vents 3')) probs.push('missingVents3');
                    }

                    // Check glyph bounds & pairwise collisions (including 1.08x pop & 5px button focus rings!)
                    for (let i = 0; i < glyphBoxes.length; i++) {
                      const a = glyphBoxes[i];
                      if (a.box[0] < INS.l - 0.5 || a.box[2] > VW - INS.r + 0.5) probs.push(`glyphOobX:${a.id}`);
                      if (a.box[1] < INS.t - 0.5 || a.box[3] > hudR.bottom + 1.0) probs.push(`glyphOobY:${a.id}(${a.box[1].toFixed(1)}..${a.box[3].toFixed(1)} vs ${INS.t}..${hudR.bottom.toFixed(1)})`);
                      for (let j = i + 1; j < glyphBoxes.length; j++) {
                        const b = glyphBoxes[j];
                        if (crosses(a.box, b.box)) probs.push(`glyphCross:${a.id}&${b.id}`);
                        else if (a.popBox && crosses(a.popBox, b.box)) probs.push(`popCross:${a.id}&${b.id}`);
                        else if (b.popBox && crosses(a.box, b.popBox)) probs.push(`popCross:${b.id}&${a.id}`);
                      }
                      for (const btn of btnBoxes) {
                        if (crosses(a.box, btn.box)) probs.push(`btnCross:${a.id}&${btn.id}`);
                        else if (crosses(a.box, btn.ringBox)) probs.push(`ringCross:${a.id}&${btn.id}`);
                        else if (a.popBox && crosses(a.popBox, btn.box)) probs.push(`popBtnCross:${a.id}&${btn.id}`);
                      }
                    }

                    // Check portrait drawInfo strip: bounds, no ambiguous ellipsis truncation, no top-row collision, clear era/date/goal
                    const c = window.__game.act('canvasText');
                    const info = LAY.info;
                    if (info.y < hudR.bottom - 0.5) probs.push(`infoHitsHud(${info.y}<${hudR.bottom.toFixed(1)})`);
                    const infoTexts = c.texts.filter(tx => tx.y >= info.y - 2 && tx.y <= info.y + info.h + 2);
                    for (const tx of infoTexts) {
                      const xl = tx.align === 'right' ? tx.x - tx.width : tx.align === 'center' ? tx.x - tx.width / 2 : tx.x;
                      const xr = xl + tx.width;
                      if (xl < info.x + 1 || xr > info.x + info.w - 1) probs.push(`infoOob:${tx.text}(${xl.toFixed(1)}..${xr.toFixed(1)} vs ${info.x}..${info.x + info.w})`);
                      if (/…|\.\.\./.test(tx.text)) probs.push(`ambiguousEllipsis:${tx.text}`);
                      if (tx.size < 12) probs.push(`tinyCanvas:${tx.text}(${tx.size})`);
                    }
                    // Group infoTexts by row (within 8px y) and check horizontal separation
                    const rows = [];
                    for (const tx of infoTexts) {
                      const xl = tx.align === 'right' ? tx.x - tx.width : tx.align === 'center' ? tx.x - tx.width / 2 : tx.x;
                      let row = rows.find(r => Math.abs(r.y - tx.y) < 8);
                      if (!row) { row = { y: tx.y, items: [] }; rows.push(row); }
                      row.items.push({ text: tx.text, l: xl, r: xl + tx.width });
                    }
                    for (const row of rows) {
                      row.items.sort((a, b) => a.l - b.l);
                      for (let k = 1; k < row.items.length; k++) {
                        if (row.items[k - 1].r > row.items[k].l + 0.5) {
                          probs.push(`infoRowCross:${row.items[k - 1].text}&${row.items[k].text}`);
                        }
                      }
                    }
                    // Era identity accessible immediately via aria-description for non-Trail modes
                    if (cfg.mode !== 'trail') {
                      const desc = cv.getAttribute('aria-description') || '';
                      if (cfg.mode === 'classic' && !desc.includes(ERAS[S.era].name)) probs.push(`missingEraDesc(${desc})`);
                      if (cfg.mode === 'daily') {
                        const allInfo = infoTexts.map(x => x.text).join(' | ');
                        if (!/Dec 14/.test(allInfo)) probs.push(`missingDailyDate(${allInfo})`);
                      }
                    }

                    if (probs.length) {
                      bad.push({ w: VW, android, insName, big, mode: cfg.mode, score: cfg.score, stack: hud.classList.contains('stack'), probs });
                    } else if (VW === 320 && android && insName === 'asymL' && cfg.score === 10000001 && cfg.mode === 'classic') {
                      recs.push({ w: VW, big, hudH: Math.round(hudR.height), stack: hud.classList.contains('stack'), scoreFs: glyphBoxes.find(g => g.id === 'h-score')?.fs, bestFs: glyphBoxes.find(g => g.id === 'h-best')?.fs });
                    }
                  }
                }
              }
            }
            return { bad, recs };
          });

          issues.push(...res.bad);
          samples.push(...res.recs);

          // Capture live frames at 320px for visual inspection!
          if (w === 320) {
            await p.evaluate(() => {
              $('inset').style.padding = '24px 5px 20px 17px';
              window.__game.backGuard({ android: true });
              setSetting('bigText', true);
              newGame({ mode: 'classic', seed: 321 });
              SAVE.best.classic = 10000001;
              window.__game.setState({ score: 10000001, heat: 12, boilHold: 1, era: 6 });
              resize(true); updateHud();
            });
            await snap(p, '320-android-big-classic-10000001.png');

            // Test instant full era name when abbreviated on 320px Android bigText!
            const abbrevTap = await p.evaluate(() => {
              const desc = cv.getAttribute('aria-description') || '';
              const info = LAY.info;
              const abbrev = !!UI.infoAbbrev;
              return { desc, abbrev, cx: Math.round(info.x + info.w * 0.78), cy: Math.round(info.y + 14) };
            });
            if (abbrevTap.abbrev) {
              await p.mouse.click(abbrevTap.cx, abbrevTap.cy);
              const toastText = await p.evaluate(() => $('toast').classList.contains('on') ? ($('toast').getAttribute('aria-label') || $('toast').textContent) : '');
              t.expect(toastText.includes('Modern Spa City'), `tapping abbreviated portrait info strip reveals full era name (${toastText})`);
              await p.evaluate(() => hideToast());
            }

            await p.evaluate(() => {
              newGame({ mode: 'springs', seed: 321 });
              SAVE.best.springs = 10000001;
              window.__game.setState({ score: 10000001, springs: 46, heat: 12, boilHold: 1 });
              resize(true); updateHud();
            });
            await snap(p, '320-android-big-springs-46-10000001.png');

            await p.evaluate(() => {
              newGame({ mode: 'trail', level: 'valley-of-vapors' });
              resize(true); updateHud();
            });
            await snap(p, '320-android-big-trail-mixed.png');
          }
        }

        // Verify local points above the 10,000,000 public ceiling remain playable (place a piece at 10,000,000 -> 10,000,001+)
        await p.setViewportSize({ width: 320, height: 568 });
        await p.waitForFunction(() => VW === 320 && VH === 568);
        const aboveCap = await p.evaluate(() => {
          $('inset').style.padding = '24px 5px 20px 17px';
          window.__game.backGuard({ android: true });
          setSetting('bigText', true);
          newGame({ mode: 'classic', seed: 321 });
          const b = new Array(81).fill(0);
          window.__game.setState({ board: b, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], score: 10000000, heat: 4 });
          SAVE.best.classic = 10000000;
          resize(true); updateHud();
          const before = $('h-score').textContent;
          const r = doPlace(0, 0, 0);
          const after = $('h-score').textContent;
          const bestAfter = $('h-best').textContent;
          return { ok: r.ok, before, after, bestAfter, score: S.score };
        });
        t.equal(aboveCap, { ok: true, before: '10,000,000', after: '10,000,001', bestAfter: '10,000,001', score: 10000001 },
          'local score above 10,000,000 public ceiling remains playable and renders exact figures');

        // Verify mid-drag HUD height change is deferred until drag ends (CD-WF4-02)
        const dragDefer = await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          newGame({ mode: 'classic', seed: 321 });
          SAVE.best.classic = 99999;
          window.__game.setState({ score: 99999, heat: 0 });
          resize(true); updateHud();
          const gyBefore = LAY.board.gy, hudBefore = LAY.hud, stackBefore = $('hud').classList.contains('stack');
          UI.drag = { slot: 0, x: 80, y: 400, sx: 80, sy: 400, moved: true, id: 77 };
          S.score = 10000001; SAVE.best.classic = 10000001;
          updateHud();
          const duringDrag = { gy: LAY.board.gy, hudH: $('hud').offsetHeight, stack: $('hud').classList.contains('stack'), pending: !!UI.pendingReflow };
          cancelDrag({ animate: false, release: false });
          const afterDrag = { gy: LAY.board.gy, hudH: $('hud').offsetHeight, stack: $('hud').classList.contains('stack'), pending: !!UI.pendingReflow, infoBelowHud: LAY.info.y >= $('hud').getBoundingClientRect().bottom - 0.5 };
          return { gyBefore, hudBefore, stackBefore, duringDrag, afterDrag };
        });
        t.expect(!dragDefer.stackBefore && dragDefer.duringDrag.gy === dragDefer.gyBefore && dragDefer.duringDrag.hudH === dragDefer.hudBefore && dragDefer.duringDrag.pending
          && dragDefer.afterDrag.stack && !dragDefer.afterDrag.pending && dragDefer.afterDrag.infoBelowHud,
          `mid-drag HUD reflow defers cleanly until pointer release (${JSON.stringify(dragDefer)})`);

        // Contrast verification on HUD text (>=4.5:1) and functional marks/borders (>=3:1) against dark HUD scrim (#08181C)
        const contrastAudit = await p.evaluate(() => {
          const dark = [8, 24, 28];
          const grab = sel => getComputedStyle(document.querySelector(sel));
          return {
            scoreCol: grab('#h-score').color,
            bestCol: grab('#h-best').color,
            lblCol: grab('#hud .lbl').color,
            goalCol: grab('#h-goal-num').color,
            btnBg: grab('#b-pause').backgroundColor,
            btnCol: grab('#b-pause').color,
            btnBorder: grab('#b-pause').borderTopColor,
          };
        });
        const darkBg = [8, 24, 28];
        const cScore = contrast(parseRgb(contrastAudit.scoreCol), darkBg);
        const cBest = contrast(parseRgb(contrastAudit.bestCol), darkBg);
        const cLbl = contrast(parseRgb(contrastAudit.lblCol), darkBg);
        const cGoal = contrast(parseRgb(contrastAudit.goalCol), darkBg);
        const cBtnBorder = contrast(parseRgb(contrastAudit.btnBorder), darkBg);
        t.expect(cScore >= 4.5 && cBest >= 4.5 && cLbl >= 4.5 && cGoal >= 4.5,
          `HUD text contrast >= 4.5:1 (score=${cScore.toFixed(2)}, best=${cBest.toFixed(2)}, lbl=${cLbl.toFixed(2)}, goal=${cGoal.toFixed(2)})`);
        t.expect(cBtnBorder >= 3.0, `HUD button functional border contrast >= 3:1 (${cBtnBorder.toFixed(2)})`);

        t.equal(issues.length, 0, `0 HUD/drawInfo issues across 320-430 portrait matrix (found ${issues.length}: ${JSON.stringify(issues.slice(0, 6))})`);
        await saveTrace('w5-s3-04-erg-guarded-values.json', { samples, contrast: { cScore, cBest, cLbl, cGoal, cBtnBorder }, aboveCap, issueCount: issues.length });
      } finally {
        await p.setViewportSize(origVp);
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('traySide', 'right');
          resize(true);
        });
      }
    },
  },
  {
    name: 'W5-S3-04 / W5-S2-03 (tb_ui_figures): 320px portrait & short Android landscape (568x320, 640x360, 863x256) with edge insets, both tray sides, normal/bigText, and mixed Trail cross 11,111 / 99,999 / 10,000,000 / 10,000,001 with pop, pause, and finish (.big-score) using loaded Fraunces advances',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      const issues = [];
      let fontAdvances = null;

      try {
        await p.evaluate(() => {
          setSetting('motion', 'full'); // allow real #h-score.pop CSS animation!
          setSetting('sound', false);
          setSetting('tipsSeen', true);
        });

        // Record actual loaded Fraunces advances ('0' vs '1') confirming Fraunces is loaded and measured
        fontAdvances = await p.evaluate(async () => {
          await document.fonts.ready;
          const f800 = '800 20px ' + FONT_DISPLAY;
          const f900 = '900 20px ' + FONT_DISPLAY;
          return {
            loaded: document.fonts.status,
            fraunces700: document.fonts.check('700 20px Fraunces'),
            fraunces900: document.fonts.check('900 20px Fraunces'),
            adv800_0: +measureW(f800, '0').toFixed(2),
            adv800_1: +measureW(f800, '1').toFixed(2),
            adv800_10M: +measureW(f800, '10,000,000').toFixed(2),
            adv800_10M1: +measureW(f800, '10,000,001').toFixed(2),
            adv900_0: +measureW(f900, '0').toFixed(2),
            adv900_1: +measureW(f900, '1').toFixed(2),
          };
        });
        t.expect(fontAdvances.fraunces700 && fontAdvances.fraunces900 && fontAdvances.adv900_0 > fontAdvances.adv900_1,
          `Fraunces 700/900 loaded with wider '0' advance than '1' (${JSON.stringify(fontAdvances)})`);

        const viewMatrix = [
          { tag: '320x568', w: 320, h: 568, inset: '24px 5px 20px 17px' },
          { tag: '568x320', w: 568, h: 320, inset: '0px 7px 0px 15px' },
          { tag: '640x360', w: 640, h: 360, inset: '0px 7px 0px 15px' },
          { tag: '863x256', w: 863, h: 256, inset: '0px 7px 21px 15px' },
        ];

        for (const vp of viewMatrix) {
          await p.setViewportSize({ width: vp.w, height: vp.h });
          await p.waitForFunction(([ww, hh]) => VW === ww && VH === hh, [vp.w, vp.h]);

          const vpIssues = await p.evaluate(({ inset, tag }) => {
            const bad = [];
            const crosses = (a, b) => a[0] < b[2] - 0.5 && a[2] > b[0] + 0.5 && a[1] < b[3] - 0.5 && a[3] > b[1] + 0.5;
            const textRect = el => {
              const r = document.createRange();
              r.selectNodeContents(el);
              const b = r.getBoundingClientRect();
              return [b.left, b.top, b.right, b.bottom];
            };

            $('inset').style.padding = inset;
            window.__game.backGuard({ android: true });

            for (const traySide of ['right', 'left']) {
              setSetting('traySide', traySide);
              for (const big of [false, true]) {
                setSetting('bigText', big);

                // 1. Cross 11,111, 99,999, 10,000,000, 10,000,001 with matching Best, PLUS Springs 46/47 + Daily + Mixed Trail
                const cases = [
                  { mode: 'classic', score: 11111, best: 11111, heat: 8 },
                  { mode: 'classic', score: 99999, best: 99999, heat: 12 },
                  { mode: 'classic', score: 10000000, best: 10000000, heat: 12 },
                  { mode: 'classic', score: 10000001, best: 10000001, heat: 12 },
                  { mode: 'springs', score: 10000001, best: 10000001, springs: 46, heat: 12 },
                  { mode: 'daily', score: 10000001, best: 10000001, heat: 12 },
                  { mode: 'trail', level: 'valley-of-vapors' },
                ];

                for (const cfg of cases) {
                  if (cfg.mode === 'trail') newGame({ mode: 'trail', level: cfg.level });
                  else {
                    newGame({ mode: cfg.mode, seed: 321, date: '2026-12-14' });
                    if (cfg.mode === 'classic') SAVE.best.classic = cfg.best;
                    else if (cfg.mode === 'springs') SAVE.best.springs = cfg.best;
                    else if (cfg.mode === 'daily') SAVE.best.daily['2026-12-14'] = cfg.best;
                    window.__game.setState({ score: cfg.score, springs: cfg.springs || 0, heat: cfg.heat || 0, boilHold: 1 });
                  }
                  resize(true);
                  updateHud();

                  const hud = $('hud'), hudR = hud.getBoundingClientRect();
                  const probs = [];
                  if (hud.scrollWidth > hud.clientWidth + 1) probs.push(`hudOverflow(${hud.scrollWidth}>${hud.clientWidth})`);

                  const btns = [...hud.querySelectorAll('button')].filter(b => b.getClientRects().length);
                  const bBoxes = btns.map(b => {
                    const r = b.getBoundingClientRect();
                    if (r.width < 43.9 || r.height < 43.9) probs.push(`smallBtn:${b.id}`);
                    if (r.left < Math.max(32, INS.l) - 0.5 || VW - r.right < Math.max(32, INS.r) - 0.5) probs.push(`edgeBtn:${b.id}`);
                    return { id: b.id, box: [r.left, r.top, r.right, r.bottom] };
                  });

                  const stats = [...hud.querySelectorAll('.stat:not([hidden]) .lbl, .stat:not([hidden]) .num, .mult:not([hidden]), .mode')].filter(el => {
                    if (!el.getClientRects().length) return false;
                    const cs = getComputedStyle(el);
                    return cs.display !== 'none' && cs.visibility !== 'hidden' && el.textContent.trim().length > 0;
                  }).map(el => {
                    const cs = getComputedStyle(el);
                    const box = textRect(el);
                    const rec = { id: el.id || el.className, text: el.textContent, box, ff: cs.fontFamily };
                    if (el.id === 'h-score' || el.id === 'h-best' || (el.id === 'h-goal-num' && !hud.classList.contains('mixed'))) {
                      if (!/Fraunces/i.test(cs.fontFamily)) probs.push(`lostFraunces:${el.id}`);
                    }
                    if (el.id === 'h-score') {
                      const [l, tp, rt, bt] = box, cx = (l + rt) / 2, cy = (tp + bt) / 2;
                      rec.popBox = [cx - (rt - l) * 0.54, cy - (bt - tp) * 0.54, cx + (rt - l) * 0.54, cy + (bt - tp) * 0.54];
                    }
                    return rec;
                  });

                  for (let i = 0; i < stats.length; i++) {
                    const a = stats[i];
                    if (a.box[0] < INS.l - 0.5 || a.box[2] > VW - INS.r + 0.5) probs.push(`oobX:${a.id}`);
                    if (a.box[1] < INS.t - 0.5 || a.box[3] > hudR.bottom + 1.0) probs.push(`oobY:${a.id}(${a.box[1].toFixed(1)}..${a.box[3].toFixed(1)} vs ${INS.t}..${hudR.bottom.toFixed(1)})`);
                    if (a.popBox && (a.popBox[1] < INS.t - 1.5 || a.popBox[3] > hudR.bottom + 1.5)) probs.push(`popOobY:${a.id}`);
                    for (let j = i + 1; j < stats.length; j++) {
                      const b = stats[j];
                      if (crosses(a.box, b.box)) probs.push(`cross:${a.id}&${b.id}`);
                      else if (a.popBox && crosses(a.popBox, b.box)) probs.push(`popCross:${a.id}&${b.id}`);
                      else if (b.popBox && crosses(a.box, b.popBox)) probs.push(`popCross:${b.id}&${a.id}`);
                    }
                    for (const btn of bBoxes) {
                      if (crosses(a.box, btn.box)) probs.push(`btnCross:${a.id}&${btn.id}`);
                      else if (a.popBox && crosses(a.popBox, btn.box)) probs.push(`popBtnCross:${a.id}&${btn.id}`);
                    }
                  }

                  if (probs.length) bad.push({ tag, traySide, big, mode: cfg.mode, score: cfg.score, probs });
                }

                // 2. Real pop (2-group clear crossing 9,999,999 -> >10,000,000), pause, and finish (#sc-over at 10,000,000 / 10,000,001 / 100,000,000)!
                newGame({ mode: 'classic', seed: 321 });
                const b2 = new Array(81).fill(0);
                for (let c = 1; c < 9; c++) b2[c] = 1;
                for (let r = 1; r < 9; r++) b2[r * 9] = 2;
                SAVE.best.classic = 9999999;
                window.__game.setState({ board: b2, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 9999999, heat: 3 });
                resize(true); updateHud();
                const clr = doPlace(0, 0, 0);
                const popped = $('h-score').classList.contains('pop');
                const exactLocal = S.score;
                if (!clr.ok || clr.G < 2 || !popped || exactLocal <= 10000000) {
                  bad.push({ tag, traySide, big, step: 'pop', clr, popped, exactLocal });
                }
                // Pause and verify score preserved & dialog clean
                pauseGame();
                const pauseOk = S.scene === 'pause' && S.score === exactLocal;
                if (!pauseOk) bad.push({ tag, traySide, big, step: 'pause', scene: S.scene, score: S.score });
                resumeGame();

                // Finish (#sc-over) at 10,000,000, 10,000,001, and 100,000,000: .big-score fits inside .panel-body with zero overflow and Fraunces 900!
                for (const finScore of [10000000, 10000001, 100000000]) {
                  S.score = finScore; S.over = true;
                  showScene('over');
                  const wantStr = finScore.toLocaleString('en-US');
                  cancelCountUp();
                  $('ov-count').textContent = wantStr;
                  const pb = $('sc-over').querySelector('.panel-body');
                  const pr = pb.getBoundingClientRect();
                  const cnt = $('ov-count');
                  const tr = textRect(cnt);
                  const cs = getComputedStyle($('ov-score-wrap'));
                  if (cnt.textContent !== wantStr || $('ov-score').textContent !== wantStr) {
                    bad.push({ tag, traySide, big, step: 'over-text', finScore, got: cnt.textContent });
                  }
                  if (!/Fraunces/i.test(cs.fontFamily)) {
                    bad.push({ tag, traySide, big, step: 'over-font', finScore, ff: cs.fontFamily });
                  }
                  if (tr[0] < pr.left - 1 || tr[2] > pr.right + 1 || pb.scrollWidth > pb.clientWidth + 1.5) {
                    bad.push({ tag, traySide, big, step: 'over-overflow', finScore, textW: +(tr[2] - tr[0]).toFixed(1), pbW: +(pr.right - pr.left).toFixed(1) });
                  }
                }
              }
            }
            return bad;
          }, { inset: vp.inset, tag: vp.tag });

          issues.push(...vpIssues);

          // Capture visual frames on 863x256 and 568x320 and 320x568 #sc-over 100,000,000!
          if (vp.tag === '863x256' || vp.tag === '568x320') {
            await p.evaluate(({ inset }) => {
              $('inset').style.padding = inset;
              window.__game.backGuard({ android: true });
              setSetting('traySide', 'right');
              setSetting('bigText', true);
              newGame({ mode: 'springs', seed: 321 });
              SAVE.best.springs = 10000001;
              window.__game.setState({ score: 10000001, springs: 46, heat: 12, boilHold: 1 });
              resize(true); updateHud();
            }, { inset: vp.inset });
            await snap(p, `${vp.tag}-android-big-springs-10000001.png`);
          }
          if (vp.tag === '320x568') {
            await p.evaluate(() => {
              $('inset').style.padding = '24px 5px 20px 17px';
              window.__game.backGuard({ android: true });
              setSetting('bigText', true);
              newGame({ mode: 'classic', seed: 321 });
              S.score = 100000000; S.over = true;
              showScene('over');
              cancelCountUp();
              $('ov-count').textContent = '100,000,000';
            });
            await snap(p, '320-over-big-100000000.png');
          }
        }

        t.equal(issues.length, 0, `0 figure/pop/over issues across 320 portrait & short Android landscape (found ${issues.length}: ${JSON.stringify(issues.slice(0, 6))})`);
        await saveTrace('w5-s3-04-tb-ui-figures.json', { fontAdvances, issueCount: issues.length });
      } finally {
        await p.setViewportSize(origVp);
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('traySide', 'right');
          setSetting('motion', 'reduced');
          resize(true);
        });
      }
    },
  },
];
