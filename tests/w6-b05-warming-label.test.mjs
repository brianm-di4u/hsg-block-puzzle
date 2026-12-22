// WF-7 Wave 6, Batch W6-B05 — W6-S1-01 (merged W6-S5-04):
// During first-run teachesHeat(), newly heated water below 90°F (S.heat 1..4, 67°F–88°F)
// displays 'Warming' instead of 'Cool' on both desktop thermometer capsule and portrait heat strip,
// reserves 'Cool' strictly for S.heat === 0, keeps infoBounds() / LAY.info width invariant across tiers,
// and leaves HEAT_WORDS thresholds, heatTier(), and heat scoring math untouched.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B05_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-01', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

const EMPTY = () => new Array(81).fill(0);

async function triggerFirstHeatClear(t, initialHeat = 0) {
  const p = t.page;
  await p.evaluate(() => { localStorage.clear(); loadSave(); });
  await t.game('act', 'setting', 'motion', 'reduced');
  await t.game('act', 'setting', 'tipsSeen', false);
  await t.game('newGame', { mode: 'classic', seed: 321 });
  const b = EMPTY();
  for (let c = 0; c < 8; c++) b[c] = 1;
  b[80] = 2; // prevent empty-board Clear Spring so heat advances purely by +1 (or +2 if multi)
  await t.game('setState', { board: b, heat: initialHeat, score: 40, groups: 0, placed: 2, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }] });
  const res = await t.game('act', 'place', 0, 0, 8);
  t.expect(res.ok && res.G === 1, 'first clearing placement succeeded with G=1');
  await p.waitForFunction(() => UI.tip && UI.tip.cur === 'heat' && $('tip').classList.contains('on'), null, { timeout: 3000 });
  await t.waitFrames(2);
}

export const tests = [
  {
    name: 'W6-S1-01 w6_s1_01_warming_label_on_first_clear: Warming on S.heat 1..4 during teachesHeat(), Cool only at S.heat=0, invariant infoBounds width across tiers',
    async run(t) {
      const p = t.page;
      await triggerFirstHeatClear(t, 0);

      // 1. After first clear from heat 0 -> heat 1 (67°F, x1.25): must read 'Warming' and never 'Cool'.
      const h1 = await p.evaluate(() => {
        const ct = window.__game.act('canvasText');
        const texts = ct.texts.map(x => x.text);
        return {
          heat: S.heat,
          temp: tempF(S.heat),
          teaches: teachesHeat(),
          tipCur: UI.tip?.cur,
          tipTxt: $('tip-text').textContent,
          texts,
          info: { ...LAY.info },
          board: { ...LAY.board },
          hw: HEAT_WORDS.map(pair => pair.slice()),
        };
      });
      t.equal([h1.heat, h1.teaches, h1.tipCur], [1, true, 'heat'], 'first clear reaches S.heat=1 with active heat lesson');
      t.expect(/heats the water/i.test(h1.tipTxt), 'heat lesson copy visible: ' + h1.tipTxt);
      t.expect(h1.texts.some(s => /\bWarming\b/.test(s)), `${t.viewport} S.heat=1 displays Warming: ${h1.texts.join(' | ')}`);
      t.expect(!h1.texts.some(s => /\bCool\b/.test(s)), `${t.viewport} S.heat=1 never displays Cool: ${h1.texts.join(' | ')}`);
      await saveShot(t, 'heat-1-warming');

      // 2. Sweep S.heat = 0, 1, 2, 3, 4, 5 (Warm), 12+boilHold (Boil-Hold) while teachesHeat() is active:
      //    0 -> Cool; 1..4 -> Warming; 5 -> Warm; 12+hold -> Boil-Hold; LAY.info width invariant across every tier!
      const sweep = await p.evaluate(() => {
        const cases = [
          { heat: 0, boilHold: 0, expect: 'Cool' },
          { heat: 1, boilHold: 0, expect: 'Warming' },
          { heat: 2, boilHold: 0, expect: 'Warming' },
          { heat: 3, boilHold: 0, expect: 'Warming' },
          { heat: 4, boilHold: 0, expect: 'Warming' },
          { heat: 5, boilHold: 0, expect: 'Warm' },
          { heat: 12, boilHold: 1, expect: LAY.land ? 'Boil-Hold' : 'Hold' },
        ];
        const out = [];
        for (const c of cases) {
          S.heat = c.heat;
          S.boilHold = c.boilHold;
          UI.dispHeat = c.heat;
          dirty = true;
          draw(performance.now());
          const ct = window.__game.act('canvasText');
          const texts = ct.texts.map(x => x.text);
          const ib = infoBounds(LAY.info.h, !!SAVE.settings.bigText, false);
          out.push({
            ...c,
            temp: tempF(c.heat),
            word: heatWord(c.heat),
            tierIdx: heatTier(c.heat),
            infoW: LAY.info.w,
            boundW: ib.w,
            boardSize: LAY.board.size,
            texts,
          });
        }
        // Check infoBounds explicitly accounts for 'Warming' (both normal and bigText)
        const wWarming = Math.ceil(measureW('700 13px ' + FONT_SANS, 'Warming') + 26);
        const wWarmingBig = Math.ceil(measureW('700 15px ' + FONT_SANS, 'Warming') + 26);
        const ibNorm = infoBounds(500, false, false).w;
        const ibBig = infoBounds(500, true, false).w;
        return { out, wWarming, wWarmingBig, ibNorm, ibBig };
      });

      const widths = new Set(sweep.out.map(x => x.infoW));
      t.equal(widths.size, 1, `${t.viewport}: LAY.info.w stays invariant across all tiers (${[...widths].join(', ')})`);
      const boardSizes = new Set(sweep.out.map(x => x.boardSize));
      t.equal(boardSizes.size, 1, `${t.viewport}: LAY.board.size stays invariant across all tiers`);
      t.expect(sweep.ibNorm >= sweep.wWarming && sweep.ibBig >= sweep.wWarmingBig,
        `infoBounds reserves at least Warming label width (norm ${sweep.ibNorm}>=${sweep.wWarming}, big ${sweep.ibBig}>=${sweep.wWarmingBig})`);

      for (const row of sweep.out) {
        t.expect(row.texts.some(s => s.includes(row.expect)),
          `${t.viewport} heat=${row.heat} (${row.temp}°F) shows "${row.expect}": ${row.texts.join(' | ')}`);
        if (row.heat > 0) {
          t.expect(!row.texts.some(s => /\bCool\b/.test(s)),
            `${t.viewport} heat=${row.heat} never shows Cool: ${row.texts.join(' | ')}`);
        }
        if (row.heat <= 4) {
          t.equal(row.word, '', `HEAT_WORDS keeps heatWord(${row.heat}) empty below 90°F`);
          t.equal(row.tierIdx, 0, `heatTier(${row.heat}) remains 0 below 90°F`);
        }
      }

      // Restore heat=4 (88°F x2.0) to capture decision-like screenshot & check layout
      await p.evaluate(() => { S.heat = 4; S.boilHold = 0; UI.dispHeat = 4; dirty = true; draw(performance.now()); });
      await t.waitFrames(2);
      await t.checkLayout();
      await saveShot(t, 'heat-4-warming-88f');
    },
  },
  {
    name: 'W6-S1-01 heat_lesson_tier_label_consistent: compact 320x568 mobile & 1280x800 desktop show Warming (never Cool) for S.heat 1..4 with 0 overflow',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      try {
        if (mobile) {
          await p.setViewportSize({ width: 320, height: 568 });
          await p.waitForFunction(() => VW === 320 && VH === 568, null, { timeout: 5000 });
        }
        await triggerFirstHeatClear(t, 3); // clears -> heat 4 (88°F, x2.0)

        const obs = await p.evaluate(() => {
          const ct = window.__game.act('canvasText');
          const info = ct.info;
          const infoTexts = ct.texts.filter(x => x.y >= info.y - 2 && x.y <= info.y + info.h + 2 && (!ct.land || (x.x >= info.x - 24 && x.x <= info.x + info.w + 24)));
          const outOfBounds = infoTexts.filter(x => {
            const left = x.align === 'center' ? x.x - x.width / 2 : x.align === 'right' ? x.x - x.width : x.x;
            const right = x.align === 'center' ? x.x + x.width / 2 : x.align === 'right' ? x.x : x.x + x.width;
            return left < info.x - 1 || right > info.x + info.w + 1;
          });
          // Verify exact label width reservation check directly via infoBounds source
          const src = infoBounds.toString();
          return {
            heat: S.heat,
            temp: tempF(S.heat),
            tipCur: UI.tip?.cur,
            texts: ct.texts.map(x => x.text),
            infoTexts: infoTexts.map(x => `${x.text}@${x.size}`),
            outOfBounds,
            reservesWarming: /Warming/.test(src),
          };
        });

        t.equal([obs.heat, obs.temp, obs.tipCur], [4, 88, 'heat'], 'clear reaches 88°F (heat=4) with heat tip active');
        t.equal(obs.reservesWarming, true, 'infoBounds() explicitly includes Warming in its label width reservation');
        t.expect(obs.texts.some(s => /\bWarming\b/.test(s)),
          `${mobile ? '320x568' : '1280x800'} shows Warming at 88°F: ${obs.infoTexts.join(' | ')}`);
        t.expect(!obs.texts.some(s => /\bCool\b/.test(s)),
          `${mobile ? '320x568' : '1280x800'} never shows Cool at 88°F: ${obs.infoTexts.join(' | ')}`);
        t.equal(obs.outOfBounds.length, 0,
          `${mobile ? '320x568' : '1280x800'} info-strip text stays within LAY.info (${JSON.stringify(obs.outOfBounds)})`);
        await t.checkLayout();
        await saveShot(t, mobile ? 'compact-320x568-warming-88f' : 'desktop-1280x800-warming-88f');
      } finally {
        if (mobile) {
          await p.setViewportSize({ width: 390, height: 844 });
          await p.waitForFunction(() => VW === 390 && VH === 844, null, { timeout: 5000 }).catch(() => {});
        }
      }
    },
  },
];
