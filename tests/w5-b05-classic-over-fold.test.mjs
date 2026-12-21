// WF-7 Wave 5, Batch W5-B05 — W6-S1-06 (classic_over_shows_key_breakdown_above_fold):
// Classic Game Over preserves locked CD-WF2-14 order (cause -> metric -> recovery -> #ov-hero)
// and CD-WF6-10 overTip() numeric base-vs-heated tokens (72 base, 18 single-group base, 108 vs 23),
// strips the redundant cause preamble from overTip(), trims desktop #ov-hero height to ~84-88 px,
// prevents mid-sentence #ov-tip fold clipping, and surfaces primary #ov-stats rows (Groups cleared,
// Hottest water, Era reached) visibly above the 1280x800 desktop fold without scrolling.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B05_OUT || '';

function checkerBoard() {
  const b = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-06', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S1-06 classic_over_shows_key_breakdown_above_fold: concise unclipped #ov-tip with intact base-vs-heated tokens, trimmed desktop #ov-hero (~84-88px), and primary #ov-stats rows above the 1280x800 fold',
    async run(t) {
      const p = t.page;
      const isDesktop = t.viewport === 'desktop';

      const scenarios = isDesktop
        ? [
            { tag: 'gilded-481', score: 480, ptsPlace: 180, ptsClear: 300, ptsBonus: 0, groups: 12, bestG: 1, placed: 40, heat: 3, bestHeat: 7, undoLeft: 1, expEra: 'Gilded Spa' },
            { tag: 'roaring-901', score: 900, ptsPlace: 200, ptsClear: 700, ptsBonus: 0, groups: 14, bestG: 1, placed: 44, heat: 4, bestHeat: 8, undoLeft: 1, expEra: 'Roaring Spa Town' },
          ]
        : [
            { tag: 'gilded-481', score: 480, ptsPlace: 180, ptsClear: 300, ptsBonus: 0, groups: 12, bestG: 1, placed: 40, heat: 3, bestHeat: 7, undoLeft: 1, expEra: 'Gilded Spa' },
          ];

      for (const sc of scenarios) {
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
        });
        await t.game('newGame', { mode: 'classic', seed: 8 });
        await t.game('setState', {
          board: checkerBoard(),
          tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
          score: sc.score,
          ptsPlace: sc.ptsPlace,
          ptsClear: sc.ptsClear,
          ptsBonus: sc.ptsBonus,
          groups: sc.groups,
          bestG: sc.bestG,
          placed: sc.placed,
          heat: sc.heat,
          bestHeat: sc.bestHeat,
          undoLeft: sc.undoLeft,
        });

        const res = await t.game('act', 'place', 0, 0, 1);
        t.equal(res.ok, true, `${sc.tag}: final o1 placement succeeds`);
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        await t.waitFrames(2);

        const m = await p.evaluate(() => {
          const panel = document.querySelector('#sc-over .panel');
          const pb = document.querySelector('#sc-over .panel-body');
          const pbR = pb.getBoundingClientRect();
          const titleR = $('ov-title').getBoundingClientRect();
          const subR = $('ov-sub').getBoundingClientRect();
          const scoreR = $('ov-score-wrap').getBoundingClientRect();
          const recEl = $('ov-recovery');
          const recR = recEl.getBoundingClientRect();
          const heroEl = $('ov-hero');
          const heroR = heroEl.getBoundingClientRect();
          const eraR = $('ov-era').getBoundingClientRect();
          const tipEl = $('ov-tip');
          const tipR = tipEl.getBoundingClientRect();
          const rowMap = {};
          for (const dt of document.querySelectorAll('#ov-stats dt')) {
            const dd = dt.nextElementSibling;
            const dtr = dt.getBoundingClientRect();
            const ddr = dd ? dd.getBoundingClientRect() : dtr;
            rowMap[dt.textContent.trim()] = {
              value: dd ? dd.textContent.trim() : '',
              top: Math.min(dtr.top, ddr.top),
              bottom: Math.max(dtr.bottom, ddr.bottom),
            };
          }
          return {
            scrollTop: pb.scrollTop,
            pbTop: pbR.top,
            pbBottom: pbR.bottom,
            pbHeight: pbR.height,
            panelBottom: panel.getBoundingClientRect().bottom,
            vh: innerHeight,
            vw: innerWidth,
            sw: document.documentElement.scrollWidth,
            sub: $('ov-sub').textContent.trim(),
            era: $('ov-era').textContent.trim(),
            tip: tipEl.textContent.trim(),
            titleTop: titleR.top,
            subBottom: subR.bottom,
            metricBottom: scoreR.bottom,
            recBottom: recR.bottom,
            heroTop: heroR.top,
            heroHeight: heroR.height,
            heroBottom: heroR.bottom,
            eraBottom: eraR.bottom,
            tipTop: tipR.top,
            tipBottom: tipR.bottom,
            rowMap,
          };
        });

        await saveShot(t, `w5-b05-classic-over-${sc.tag}`);

        // 1. Locked CD-WF2-14 order: cause -> metric -> recovery -> #ov-hero -> #ov-era -> #ov-tip
        t.equal(m.scrollTop, 0, `${sc.tag}: starts at scrollTop 0`);
        t.expect(m.titleTop >= m.pbTop - 1 && m.metricBottom <= m.pbBottom + 1,
          `${sc.tag}: cause and score visible at initial scroll`);
        t.expect(m.heroTop >= m.metricBottom - 1 && m.heroTop >= m.recBottom - 1,
          `${sc.tag}: #ov-hero remains below metric and recovery (CD-WF2-14)`);
        t.expect(m.sw <= m.vw + 1 && m.panelBottom <= m.vh + 1,
          `${sc.tag}: zero horizontal/viewport overflow`);

        // 2. Concise #ov-tip: no redundant cause preamble (cause lives in #ov-sub), intact CD-WF6-10 numeric tokens!
        t.expect(/none of your 2 remaining pieces fit/i.test(m.sub),
          `${sc.tag}: #ov-sub carries the remaining-piece no-fit cause ("${m.sub}")`);
        t.expect(!/^None of your .*remaining pieces fits?\b/i.test(m.tip),
          `${sc.tag}: #ov-tip strips redundant cause preamble ("${m.tip}")`);
        t.expect(/72\s+base/i.test(m.tip) && /18\b[^.]*base/i.test(m.tip) && /4×/.test(m.tip) && /\b108\b/.test(m.tip) && /\b23\b/.test(m.tip) && /group/i.test(m.tip),
          `${sc.tag}: #ov-tip preserves all CD-WF6-10 base-vs-heated numeric tokens ("${m.tip}")`);
        t.expect(!/2 at once scores 72\b/i.test(m.tip),
          `${sc.tag}: #ov-tip never calls unheated base 72 the score`);

        // 3. #ov-tip reads completely above the fold with zero mid-sentence clipping (desktop & 390x844 mobile)!
        t.expect(m.tipTop >= m.pbTop - 1 && m.tipBottom <= m.pbBottom + 1,
          `${sc.tag}: #ov-tip fits completely above .panel-body fold without mid-sentence clipping (tipBottom=${Math.round(m.tipBottom)} <= pbBottom=${Math.round(m.pbBottom)})`);

        if (isDesktop) {
          // 4. Desktop #ov-hero trimmed from 118 px to ~84-88 px (visible & crisp).
          t.expect(m.heroHeight >= 76 && m.heroHeight <= 92,
            `${sc.tag}: desktop #ov-hero height trimmed into ~84-88px band (got ${m.heroHeight.toFixed(1)}px)`);

          // 5. Primary #ov-stats rows (Groups cleared, Hottest water, Era reached) sit visibly above the 1280x800 fold!
          for (const key of ['Groups cleared', 'Hottest water', 'Era reached']) {
            const row = m.rowMap[key];
            t.expect(!!row, `${sc.tag}: #ov-stats includes "${key}"`);
            t.expect(row && row.top >= m.pbTop - 1 && row.bottom <= m.pbBottom + 1,
              `${sc.tag}: desktop "${key}" sits visibly above 1280x800 fold without scrolling (bottom=${row ? Math.round(row.bottom) : 'n/a'} <= pbBottom=${Math.round(m.pbBottom)})`);
          }
          t.equal(m.rowMap['Era reached']?.value, sc.expEra, `${sc.tag}: Era reached matches ${sc.expEra}`);
        }
      }
    },
  },
];
