// WF-7 W4-B05 — W3-S4-07 (check: short_portrait_era_identity):
// Short portrait information strip measures safe width independently of board size,
// prioritizes heat and numeric progression without cutting era names ("Ancien…", "Roari…"),
// renders either the complete place name or an explicit Era N/7 index at >=12px clear of row 0,
// preserves unchanged era names in Channel-1 notices and across before/after transitions, and
// keeps the complete original era name immediately reachable via strip tap, Pause, Board Reader,
// summary key R, and canvas aria-description.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W4_B05_OUT_DIR || '';

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

async function snap(p, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames');
  await mkdir(dir, { recursive: true });
  await p.screenshot({ path: join(dir, name) });
}

async function setVp(p, width, height) {
  await p.setViewportSize({ width, height });
  await p.waitForFunction(([w, h]) => VW === w && VH === h, [width, height], { timeout: 6000 });
}

export const tests = [
  {
    name: 'W3-S4-07 (short_portrait_era_identity): all 7 Classic eras at 320x568 and shorter safe-area phones (tips active, ordinary & large text, boiling & High Flow) show complete name or explicit Era N/7 index with legible heat, progression, and row-0 clearance',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      const issues = [];
      const traceRows = [];

      try {
        await p.evaluate(async () => {
          await document.fonts.ready;
          setSetting('motion', 'reduced');
          setSetting('sound', false);
        });

        // 1. Capture desktop 1280x800 wide captions for all 7 eras as reference control.
        await setVp(p, 1280, 800);
        const wideRef = await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('difficulty', 'standard');
          const out = [];
          for (let era = 0; era < ERAS.length; era++) {
            SAVE.settings.tipsSeen = true;
            newGame({ mode: 'classic', seed: 321 });
            window.__game.setState({ score: ERAS[era].at, era, groups: 12, heat: 4, placed: 40 });
            resize(true); updateHud();
            const texts = window.__game.act('canvasText').texts;
            const capY = LAY.cap.y;
            const capTxt = texts.find(x => Math.abs(x.y - (capY + LAY.cap.h / 2)) < 10)?.text || '';
            out.push({ era, id: ERAS[era].id, name: ERAS[era].name, years: ERAS[era].years, capTxt, fullCap: ERAS[era].cap });
          }
          const helpText = $('sc-help').textContent || '';
          const creditOk = helpText.includes('Art: 3D block-outs painted with AI image tools for this game.') && !/finished by hand/i.test(helpText);
          return { out, creditOk };
        });
        await snap(p, '1280x800-wide-era6-modern.png');
        t.equal(wideRef.creditOk, true, 'plain AI-art credit untouched (CD-WF0-02)');
        for (const row of wideRef.out) {
          t.expect(row.capTxt.includes(row.name) && row.capTxt.includes(row.years),
            `desktop wide caption for era ${row.era} contains "${row.name}" & "${row.years}" (got "${row.capTxt}")`);
        }

        // 2. Sweep 320x568 & shorter safe-area phones across all 7 eras, tips active, ordinary & large text, heat 0/4/12/Boil-Hold, and Relaxed/Master High Flow.
        const viewports = [
          { tag: '320x568-std', w: 320, h: 568, ins: '0px 0px 0px 0px', android: false },
          { tag: '320x480-b20', w: 320, h: 480, ins: '0px 0px 20px 0px', android: false },
          { tag: '320x480-and-asym', w: 320, h: 480, ins: '24px 5px 20px 17px', android: true },
          { tag: '320x568-and-asym', w: 320, h: 568, ins: '24px 5px 20px 17px', android: true },
        ];

        for (const vp of viewports) {
          await setVp(p, vp.w, vp.h);
          const vpRes = await p.evaluate((vp) => {
            $('inset').style.padding = vp.ins;
            window.__game.backGuard({ android: vp.android });
            const bad = [];
            const recs = [];
            const states = [
              { lbl: 'tip-goal-h0', tip: 'goal', heat: 0, hold: 0, diff: 'standard', scoreOverride: null, groups: 12 },
              { lbl: 'tip-heat-h4', tip: 'heat', heat: 4, hold: 0, diff: 'standard', scoreOverride: null, groups: 12 },
              { lbl: 'boil-h12', tip: 'goal', heat: 12, hold: 0, diff: 'standard', scoreOverride: null, groups: 12 },
              { lbl: 'boil-hold', tip: 'goal', heat: 12, hold: 1, diff: 'standard', scoreOverride: null, groups: 12 },
              { lbl: 'highflow-relaxed', tip: 'goal', heat: 12, hold: 1, diff: 'relaxed', scoreOverride: 6000, groups: 120 },
              { lbl: 'highflow-master', tip: 'goal', heat: 12, hold: 1, diff: 'master', scoreOverride: 6000, groups: 120 },
            ];

            for (const big of [false, true]) {
              setSetting('bigText', big);
              for (const st of states) {
                setSetting('difficulty', st.diff);
                const erasToVisit = st.scoreOverride != null ? [6] : [0, 1, 2, 3, 4, 5, 6];
                for (const era of erasToVisit) {
                  const score = st.scoreOverride ?? ERAS[era].at;
                  SAVE.settings.tipsSeen = false;
                  newGame({ mode: 'classic', seed: 321 });
                  window.__game.setState({ score, era, groups: st.groups, heat: st.heat, boilHold: st.hold, placed: 40 });
                  tipShow(st.tip);
                  resize(true);
                  updateHud();
                  const ct = window.__game.act('canvasText');
                  const info = LAY.info;
                  const b = LAY.board;
                  const hudR = $('hud').getBoundingClientRect();
                  const tipR = $('tip').getBoundingClientRect();
                  const infoTexts = ct.texts
                    .filter(tx => tx.y >= info.y - 2 && tx.y <= info.y + info.h + 2)
                    .map(tx => {
                      const xl = tx.align === 'right' ? tx.x - tx.width : tx.align === 'center' ? tx.x - tx.width / 2 : tx.x;
                      return { text: tx.text, size: tx.size, align: tx.align, l: +xl.toFixed(1), r: +(xl + tx.width).toFixed(1), y: +tx.y.toFixed(1) };
                    });
                  const topRow = infoTexts.filter(tx => tx.y < info.y + info.h * 0.45).sort((a, b2) => a.l - b2.l);
                  const botRow = infoTexts.filter(tx => tx.y >= info.y + info.h * 0.45).sort((a, b2) => a.l - b2.l);
                  const probs = [];

                  // Strip width must exceed narrow board width on short portraits with tips active
                  if (info.w <= b.size) probs.push(`infoNotWiderThanBoard(${info.w}<=${b.size})`);
                  // Strip must clear HUD above and Row 0 / board bezel below
                  if (info.y < hudR.bottom - 0.5) probs.push(`infoHitsHud(${info.y}<${hudR.bottom.toFixed(1)})`);
                  if (info.y + info.h > b.y + 0.5 || info.y + info.h >= b.gy) probs.push(`infoHitsBoard(${info.y + info.h} vs y=${b.y}, gy=${b.gy})`);
                  // Tip stays on Channel 2 below tray without overlapping strip or board
                  if (tipR.height > 0 && tipR.top < Math.max(...LAY.slots.map(s => s.y + s.h)) - 1) probs.push(`tipHitsTray(${tipR.top})`);

                  for (const row of [topRow, botRow]) {
                    for (const tx of row) {
                      if (tx.l < info.x + 1 || tx.r > info.x + info.w - 1) probs.push(`oob:${tx.text}(${tx.l}..${tx.r} vs ${info.x}..${info.x + info.w})`);
                      if (/…|\.\.\./.test(tx.text)) probs.push(`cutEllipsis:${tx.text}`);
                      if (tx.size < 12) probs.push(`tinyFont:${tx.text}@${tx.size}`);
                    }
                    for (let k = 1; k < row.length; k++) {
                      if (row[k - 1].r > row[k].l + 0.5) probs.push(`rowOverlap:${row[k - 1].text}&${row[k].text}`);
                    }
                  }

                  // Top row must keep Heat, multiplier, and complete era name OR explicit Era N/7 index
                  const heatTx = topRow[0];
                  const multTx = topRow[1];
                  const rightTx = topRow.find(tx => tx.align === 'right');
                  if (!heatTx || !heatTx.text.startsWith('Heat ')) probs.push(`missingHeat(${topRow.map(x => x.text).join('|')})`);
                  if (!multTx || !multTx.text.startsWith('×')) probs.push(`missingMult(${topRow.map(x => x.text).join('|')})`);
                  const eraName = ERAS[era].name;
                  const explicitIdx = 'Era ' + (era + 1) + '/' + ERAS.length;
                  if (!rightTx || (!rightTx.text.includes(eraName) && !rightTx.text.includes(explicitIdx))) {
                    probs.push(`missingEraOrExplicitIndex(got="${rightTx ? rightTx.text : ''}", want="${eraName}" or "${explicitIdx}")`);
                  }
                  // When abbreviated on standard 320px wide strip (w>=300) during boil-hold with bigText, fallback must stay legible (>=14px, not stuck at 12px)
                  if (vp.w === 320 && !vp.android && big && st.lbl === 'boil-hold' && rightTx && !rightTx.text.includes(eraName) && rightTx.size < 14) {
                    probs.push(`squashedFallbackFont(${rightTx.text}@${rightTx.size})`);
                  }
                  // Full unchanged name always in accessible description
                  if (cv.getAttribute('aria-description') !== eraName) probs.push(`ariaDescMismatch(${cv.getAttribute('aria-description')})`);

                  // Row 2 must keep numeric goal ("Groups N") AND numeric progression checkpoint ("Next: ...", "High Flow: 5,500", "Peak Flow: 8,000" / compact)
                  const botLeft = botRow.find(tx => tx.align === 'left');
                  const botRight = botRow.find(tx => tx.align === 'right');
                  if (!botLeft || !botLeft.text.includes('Groups ' + st.groups)) probs.push(`missingGroups(${botLeft ? botLeft.text : ''})`);
                  if (!botRight || !/\d/.test(botRight.text)) probs.push(`missingProgressionCkpt(bot=${botRow.map(x => x.text).join('|')})`);

                  if (probs.length) {
                    bad.push({ tag: vp.tag, big, state: st.lbl, era, eraName, infoW: info.w, boardSize: b.size, top: topRow.map(x => `${x.text}@${x.size}`), bot: botRow.map(x => `${x.text}@${x.size}`), probs });
                  } else if (st.lbl === 'tip-goal-h0' || st.lbl === 'boil-hold' || st.lbl === 'highflow-relaxed') {
                    recs.push({ tag: vp.tag, big, state: st.lbl, era, infoW: info.w, boardSize: b.size, infoBottom: info.y + info.h, row0Y: b.gy, top: topRow.map(x => `${x.text}@${x.size}`), bot: botRow.map(x => `${x.text}@${x.size}`), ariaDesc: cv.getAttribute('aria-description') });
                  }
                }
              }
            }
            return { bad, recs };
          }, vp);

          issues.push(...vpRes.bad);
          traceRows.push(...vpRes.recs);

          // Visual captures for inspection
          if (vp.tag === '320x568-std') {
            await p.evaluate(() => {
              setSetting('bigText', false); setSetting('difficulty', 'standard'); SAVE.settings.tipsSeen = false;
              newGame({ mode: 'classic', seed: 321 });
              window.__game.setState({ score: 0, era: 0, groups: 0, heat: 0, placed: 0 });
              tipShow('goal'); resize(true); updateHud();
            });
            await snap(p, '320x568-opening-ancient-tips.png');

            await p.evaluate(() => {
              setSetting('bigText', true); setSetting('difficulty', 'standard'); SAVE.settings.tipsSeen = false;
              newGame({ mode: 'classic', seed: 321 });
              window.__game.setState({ score: 820, era: 3, groups: 12, heat: 12, boilHold: 1, placed: 40 });
              tipShow('goal'); resize(true); updateHud();
            });
            await snap(p, '320x568-big-roaring-boilhold.png');
          }
          if (vp.tag === '320x480-and-asym') {
            await p.evaluate(() => {
              setSetting('bigText', true); setSetting('difficulty', 'relaxed'); SAVE.settings.tipsSeen = false;
              newGame({ mode: 'classic', seed: 321 });
              window.__game.setState({ score: 6000, era: 6, groups: 120, heat: 12, boilHold: 1, placed: 80 });
              tipShow('goal'); resize(true); updateHud();
            });
            await snap(p, '320x480-and-big-highflow-relaxed.png');
          }
        }

        await saveTrace('w4-b05-strip-matrix.json', { wideRef: wideRef.out, samples: traceRows, issueCount: issues.length, sampleIssues: issues.slice(0, 8) });
        t.equal(issues.length, 0, `0 short-portrait strip issues across 7 eras & safe-area phones (found ${issues.length}: ${JSON.stringify(issues.slice(0, 4))})`);
      } finally {
        await setVp(p, origVp.width, origVp.height);
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('difficulty', 'standard');
          resize(true);
        });
      }
    },
  },
  {
    name: 'W3-S4-07 (short_portrait_era_identity): live strip before and after Channel-1 notices stays clear of row 0, preserves unchanged era names under tight safe-area bigText without "New goal" fallback, and deduplicates heat-lesson taps',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      const issues = [];
      const trace = [];

      try {
        await p.evaluate(async () => {
          await document.fonts.ready;
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('difficulty', 'standard');
        });

        // Exercise standard 320x568, tight safe-area 320x480 (32px -> w=256px), and extreme 48px inset (w=224px) with bigText.
        const cases = [
          { tag: '320x568-std-big', w: 320, h: 568, ins: '0px 0px 0px 0px', android: false, big: true, extreme: false },
          { tag: '320x480-tight32-big', w: 320, h: 480, ins: '24px 32px 20px 32px', android: false, big: true, extreme: false },
          { tag: '320x480-tight48-big', w: 320, h: 480, ins: '24px 48px 20px 48px', android: false, big: true, extreme: true },
        ];

        for (const cfg of cases) {
          await setVp(p, cfg.w, cfg.h);
          await p.evaluate((cfg) => {
            $('inset').style.padding = cfg.ins;
            window.__game.backGuard({ android: cfg.android });
            setSetting('bigText', cfg.big);
            SAVE.settings.tipsSeen = false;
            newGame({ mode: 'classic', seed: 321 });
            tipShow('goal');
            resize(true); updateHud();
          }, cfg);

          for (let era = 1; era < 7; era++) {
            const res = await p.evaluate((era) => {
              hideToast(true); clearGoalToasts(); chan1ToastQueue.length = 0;
              window.__game.setState({ score: ERAS[era].at, era, groups: 12, heat: 12, boilHold: 1, placed: 40 });
              tipShow('goal');
              resize(true); updateHud();

              const readStrip = () => {
                const info = LAY.info;
                const texts = window.__game.act('canvasText').texts
                  .filter(tx => tx.y >= info.y - 2 && tx.y <= info.y + info.h + 2)
                  .map(tx => tx.text);
                return { info: { ...info }, texts, row0Y: LAY.board.gy };
              };
              const before = readStrip();

              // Trigger Era arrival notice
              const e = ERAS[era];
              toast(e.name + ' · ' + e.years, e.cap + ' Postcard added to Fact cards.');
              const el = $('toast');
              const tr = el.getBoundingClientRect();
              const cs = getComputedStyle(el);
              const tipR = $('tip').getBoundingClientRect();
              const b = LAY.board;
              const row0Clear = Array.from({ length: 9 }, (_, c) =>
                document.elementFromPoint(b.gx + (c + 0.5) * b.cell, b.gy + 0.5 * b.cell) === cv
              ).every(Boolean);
              const during = {
                on: el.classList.contains('on'),
                head: el.children[0]?.textContent || '',
                line: el.children[1]?.textContent || '',
                aria: el.getAttribute('aria-label') || '',
                rect: { l: +tr.left.toFixed(1), t: +tr.top.toFixed(1), r: +tr.right.toFixed(1), b: +tr.bottom.toFixed(1) },
                bg: cs.backgroundColor,
                radius: cs.borderRadius,
                overflowX: el.scrollWidth - el.clientWidth,
                overflowY: el.scrollHeight - el.clientHeight,
                row0Clear,
                clearsTip: tipR.height === 0 || tr.bottom <= tipR.top + 0.5,
              };
              return { era, eraName: e.name, eraCap: e.cap, before, during };
            }, era);

            if (cfg.tag === '320x480-tight32-big' && era === 4) {
              await snap(p, '320x480-tight32-big-era4-notice.png');
            }

            // Dismiss notice with a real tap/click and inspect strip AFTER notice
            await p.click('#toast');
            const after = await p.evaluate(() => {
              const info = LAY.info;
              const texts = window.__game.act('canvasText').texts
                .filter(tx => tx.y >= info.y - 2 && tx.y <= info.y + info.h + 2)
                .map(tx => tx.text);
              return { toastOn: $('toast').classList.contains('on'), texts, info: { ...info }, row0Y: LAY.board.gy };
            });

            const probs = [];
            const idxStr = 'Era ' + (era + 1) + '/7';
            const idxShort = 'Era ' + (era + 1);
            const checkStrip = (lbl, s) => {
              const ok = s.texts.some(x => x.includes(res.eraName) || x.includes(idxStr) || (cfg.extreme && x.includes(idxShort)));
              if (!ok) probs.push(`${lbl}:missingEra(${s.texts.join('|')})`);
              if (s.texts.some(x => /…|\.\.\./.test(x))) probs.push(`${lbl}:ellipsis(${s.texts.join('|')})`);
              if (s.info.y + s.info.h >= s.row0Y) probs.push(`${lbl}:hitsRow0`);
            };
            checkStrip('before', res.before);
            checkStrip('after', after);
            if (!res.during.on) probs.push('noticeNotShown');
            if (!res.during.head.includes(res.eraName)) probs.push(`noticeMangledHead("${res.during.head}" !includes "${res.eraName}")`);
            if (!res.during.aria.includes(res.eraCap)) probs.push('noticeAriaMissingVerbatimCap');
            if (res.during.overflowX > 1 || res.during.overflowY > 1) probs.push(`noticeOverflow(${res.during.overflowX},${res.during.overflowY})`);
            if (!res.during.row0Clear) probs.push('noticeCoversRow0');
            if (!res.during.clearsTip) probs.push('noticeHitsTip');
            if (res.during.bg !== 'rgb(8, 24, 28)' || res.during.radius !== '14px') probs.push(`noticeStyle(${res.during.bg},${res.during.radius})`);
            if (after.toastOn) probs.push('noticeDidNotDismiss');
            if (probs.length) issues.push({ tag: cfg.tag, era, probs, during: res.during });
            trace.push({ tag: cfg.tag, era, before: res.before.texts, duringHead: res.during.head, after: after.texts, row0Clear: res.during.row0Clear });
          }

          // Heat-lesson protection + deduplicated tap on abbreviated strip during teachesHeat()
          await p.evaluate(() => {
            hideToast(true); clearGoalToasts(); chan1ToastQueue.length = 0;
            window.__game.setState({ score: 1520, era: 4, groups: 12, heat: 4, boilHold: 0, placed: 40 });
            tipShow('heat');
            resize(true); updateHud();
            window.__game.act('canvasText');
            $('live').textContent = '';
          });
          const stripPt = await p.evaluate(() => ({
            abbrev: !!UI.infoAbbrev,
            x: Math.round(LAY.info.x + LAY.info.w * 0.78),
            y: Math.round(LAY.info.y + 14),
          }));
          t.equal(stripPt.abbrev, true, `${cfg.tag}: Midcentury Vapors abbreviated during heat lesson bigText`);
          await p.mouse.click(stripPt.x, stripPt.y);
          await p.mouse.click(stripPt.x, stripPt.y);
          await p.waitForFunction(() => !liveTimer, null, { timeout: 2000 });
          const heatTap = await p.evaluate(() => ({
            toastOn: $('toast').classList.contains('on'),
            queued: chan1ToastQueue.length,
            live: $('live').textContent,
          }));
          t.equal(heatTap.toastOn, false, `${cfg.tag}: tapping strip during teachesHeat() keeps Channel 1 clear for heat gauge (CD-WF2-06)`);
          t.equal(heatTap.queued, 1, `${cfg.tag}: repeated taps during teachesHeat() deduplicate queued era toast (got ${heatTap.queued})`);
          t.expect(heatTap.live.includes('Midcentury Vapors'), `${cfg.tag}: tapping abbreviated strip during teachesHeat() announces full era name immediately (got "${heatTap.live}")`);
        }

        await saveTrace('w4-b05-notices.json', { trace, issues });
        t.equal(issues.length, 0, `0 notice/strip issues (found ${issues.length}: ${JSON.stringify(issues.slice(0, 4))})`);
      } finally {
        await setVp(p, origVp.width, origVp.height);
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          hideToast(true); clearGoalToasts(); chan1ToastQueue.length = 0;
          resize(true);
        });
      }
    },
  },
  {
    name: 'W3-S4-07 (short_portrait_era_identity): full unchanged era name is reachable on narrow abbreviated displays via strip tap, Pause, Board Reader, summary key R, and canvas aria-description',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      const issues = [];
      const trace = [];

      try {
        await p.evaluate(async () => {
          await document.fonts.ready;
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('difficulty', 'standard');
        });

        await setVp(p, 320, 480);
        await p.evaluate(() => {
          $('inset').style.padding = '24px 5px 20px 17px';
          window.__game.backGuard({ android: true });
          setSetting('bigText', true);
        });

        for (let era = 0; era < 7; era++) {
          const setup = await p.evaluate((era) => {
            SAVE.settings.tipsSeen = false;
            newGame({ mode: 'classic', seed: 321 });
            window.__game.setState({ score: ERAS[era].at, era, groups: 12, heat: 12, boilHold: 1, placed: 40 });
            tipShow('goal');
            hideToast(true); clearGoalToasts(); chan1ToastQueue.length = 0;
            resize(true); updateHud();
            const info = LAY.info;
            const texts = window.__game.act('canvasText').texts
              .filter(tx => tx.y >= info.y - 2 && tx.y <= info.y + info.h + 2)
              .map(tx => tx.text);
            return {
              era,
              name: ERAS[era].name,
              years: ERAS[era].years,
              abbrev: !!UI.infoAbbrev,
              texts,
              ariaDesc: cv.getAttribute('aria-description') || '',
              tapX: Math.round(info.x + info.w * 0.78),
              tapY: Math.round(info.y + 14),
            };
          }, era);

          const probs = [];
          const explicitIdx = 'Era ' + (era + 1) + '/7';
          if (!setup.texts.some(x => x.includes(setup.name) || x.includes(explicitIdx))) {
            probs.push(`stripMissingIdx(${setup.texts.join('|')})`);
          }
          // 1. Canvas aria-description
          if (setup.ariaDesc !== setup.name) probs.push(`ariaDesc(${setup.ariaDesc})`);

          // 2. Tap abbreviated strip -> full era name + years in Channel-1 toast clear of Row 0
          let tapHead = '', tapLine = '';
          if (setup.abbrev) {
            await p.mouse.click(setup.tapX, setup.tapY);
            const tapRes = await p.evaluate(() => {
              const el = $('toast'), b = LAY.board;
              const row0Clear = Array.from({ length: 9 }, (_, c) =>
                document.elementFromPoint(b.gx + (c + 0.5) * b.cell, b.gy + 0.5 * b.cell) === cv
              ).every(Boolean);
              return {
                on: el.classList.contains('on'),
                head: el.children[0]?.textContent || '',
                line: el.children[1]?.textContent || '',
                overflowX: el.scrollWidth - el.clientWidth,
                row0Clear,
              };
            });
            tapHead = tapRes.head; tapLine = tapRes.line;
            if (!tapRes.on || tapRes.head !== setup.name || !tapRes.line.includes(setup.years) || tapRes.overflowX > 1 || !tapRes.row0Clear) {
              probs.push(`stripTap(${JSON.stringify(tapRes)})`);
            }
            if (era === 3) await snap(p, '320x480-and-big-era3-tap-reveal.png');
            await p.click('#toast');
          }

          // 3. Pause screen (#pause-goal) names current era & years while keeping goal text
          await p.click('#b-pause');
          const pauseTxt = await p.textContent('#pause-goal');
          if (era === 3) await snap(p, '320x480-and-big-era3-pause.png');
          if (!pauseTxt.includes(setup.name) || !pauseTxt.includes(setup.years) || !/Goal: fill a row, column or 3×3 pool/.test(pauseTxt)) {
            probs.push(`pauseGoal("${pauseTxt}")`);
          }
          await p.click('#b-resume');

          // 4. Summary key R announces full era name
          await p.evaluate(() => { $('live').textContent = ''; cv.focus(); });
          await p.keyboard.press('r');
          await p.waitForFunction(() => !liveTimer && $('live').textContent.length > 0, null, { timeout: 2000 });
          const liveR = await p.evaluate(() => $('live').textContent);
          if (!liveR.includes(setup.name)) probs.push(`summaryR("${liveR}")`);

          // 5. Board Reader (I) shows full era name and returns cleanly to cv
          await p.keyboard.press('i');
          const rdStatus = await p.textContent('#rd-status');
          if (!rdStatus.includes(setup.name)) probs.push(`boardReader("${rdStatus}")`);
          await p.keyboard.press('Escape');

          if (probs.length) issues.push({ era, name: setup.name, probs });
          trace.push({ era, name: setup.name, strip: setup.texts, abbrev: setup.abbrev, tapHead, tapLine, pauseTxt, rdStatus });
        }

        await saveTrace('w4-b05-reachability.json', { trace, issues });
        t.equal(issues.length, 0, `0 full-name reachability issues across all 7 eras (found ${issues.length}: ${JSON.stringify(issues.slice(0, 4))})`);
      } finally {
        await setVp(p, origVp.width, origVp.height);
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          hideToast(true); clearGoalToasts(); chan1ToastQueue.length = 0;
          resize(true);
        });
      }
    },
  },
];
