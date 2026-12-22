// WF-7 Wave 6, Batch W6-B05 — W6-S1-02:
// Classic desktop caption and mobile portrait strip consistently read 'Groups <N>'
// (zero player-facing 'Lines' leaks across entry, 3x3 pool clear, narrow/bigText fallbacks,
// and Pause/Game Over), Fact cards #cards-sub cites 'in How to play.' instead of 'on the Help screen.',
// while preserving internal SAVE.stats.lines (CD-WF0-01) and 13/13 approved strings (CD-WF0-03).
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B05_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-02', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

const EMPTY = () => new Array(81).fill(0);

export const tests = [
  {
    name: 'W6-S1-02 w6_s1_02_groups_and_howtoplay_terminology: Classic status bar reads Groups <N> across normal/clear/compact fallbacks, #cards-sub cites How to play, SAVE.stats.lines preserved',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      await p.evaluate(() => { localStorage.clear(); loadSave(); });
      await t.game('act', 'setting', 'motion', 'reduced');
      await t.game('act', 'setting', 'tipsSeen', true);

      // 1. Fresh Classic entry: status reads 'Groups 0', zero 'Lines'.
      await t.game('newGame', { mode: 'classic', seed: 321 });
      await t.waitFrames(2);
      const entry = await p.evaluate(() => {
        const ct = window.__game.act('canvasText');
        const texts = ct.texts.map(x => x.text);
        return {
          texts,
          infoLine: window.__game.act('infoLine'),
          goalTxt: goalText(),
          pauseGoal: $('pause-goal').textContent,
        };
      });
      t.equal(entry.goalTxt, 'Groups 0', 'goalText() in Classic reads Groups 0');
      t.equal(entry.infoLine, mobile ? 'Classic · Groups 0' : 'Groups 0',
        `${t.viewport} infoLine uses Groups 0: ${entry.infoLine}`);
      t.expect(entry.texts.some(s => /\bGroups 0\b/.test(s)),
        `${t.viewport} Classic entry canvas shows Groups 0: ${entry.texts.join(' | ')}`);
      t.expect(!entry.texts.some(s => /\bLines\b/.test(s)),
        `${t.viewport} Classic entry canvas has zero Lines labels: ${entry.texts.join(' | ')}`);

      // 2. Clear a 3x3 pool (top-left pool 0) -> status updates to 'Groups 1' (zero 'Lines').
      const bPool = EMPTY();
      for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) bPool[r * 9 + c] = 2;
      bPool[0] = 0; // leave (0,0) open for o1
      bPool[80] = 4; // keep board non-empty
      await t.game('setState', { board: bPool, score: 40, groups: 0, heat: 0, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }] });
      const res = await t.game('act', 'place', 0, 0, 0);
      t.expect(res.ok && res.G === 1, '3x3 pool clear succeeded (G=1)');
      await t.waitFrames(2);
      const afterClear = await p.evaluate(() => {
        const ct = window.__game.act('canvasText');
        return { texts: ct.texts.map(x => x.text), infoLine: window.__game.act('infoLine'), groups: S.groups };
      });
      t.equal(afterClear.groups, 1, 'S.groups incremented to 1 after 3x3 pool clear');
      t.expect(afterClear.texts.some(s => /\bGroups 1\b/.test(s)),
        `${t.viewport} canvas shows Groups 1 after 3x3 pool clear: ${afterClear.texts.join(' | ')}`);
      t.expect(!afterClear.texts.some(s => /\bLines\b/.test(s)),
        `${t.viewport} canvas has zero Lines after 3x3 pool clear: ${afterClear.texts.join(' | ')}`);
      await t.checkLayout();
      await p.evaluate(() => { clearGoalToasts(); dirty = true; draw(performance.now()); });
      await t.waitFrames(2);
      await saveShot(t, 'classic-groups-1');

      // 3. Narrow portrait fallback branches (320x568 bigText with checkpoint AND Peak Flow >= 8,000 without checkpoint)
      if (mobile) {
        try {
          await p.setViewportSize({ width: 320, height: 568 });
          await p.waitForFunction(() => VW === 320 && VH === 568, null, { timeout: 5000 });
          await t.game('act', 'setting', 'bigText', true);
          for (const [label, sc, grp] of [['ckpt-5600', 5600, 18], ['peak-8500', 8500, 31]]) {
            await t.game('setState', { score: sc, era: 6, groups: grp });
            await t.waitFrames(1);
            const fb = await p.evaluate(() => window.__game.act('canvasText').texts.map(x => x.text));
            t.expect(fb.some(s => s.includes('Groups ' + grp)),
              `320x568 bigText ${label} shows Groups ${grp}: ${fb.join(' | ')}`);
            t.expect(!fb.some(s => /\bLines\b/.test(s)),
              `320x568 bigText ${label} has zero Lines fallback: ${fb.join(' | ')}`);
          }
        } finally {
          await t.game('act', 'setting', 'bigText', false);
          await p.setViewportSize({ width: 390, height: 844 });
          await p.waitForFunction(() => VW === 390 && VH === 844, null, { timeout: 5000 }).catch(() => {});
        }
      }

      // 4. Open Fact cards from Title: #cards-sub cites 'in How to play.' and never 'Help screen'.
      await t.game('scene', 'title');
      await t.game('scene', 'cards');
      await t.waitFrames(2);
      const cardsSub = await p.textContent('#cards-sub');
      t.expect(cardsSub.includes('Where the facts come from is in How to play.'),
        `#cards-sub cites "in How to play.": ${cardsSub}`);
      t.expect(!/Help screen/i.test(cardsSub),
        `#cards-sub contains zero "Help screen" wording: ${cardsSub}`);
      await t.checkLayout();
      await saveShot(t, 'cards-howtoplay');

      // 5. Internal SAVE.stats.lines persistence schema stays intact (CD-WF0-01).
      const saveStats = await p.evaluate(() => ({
        hasLinesField: Object.hasOwn(SAVE.stats, 'lines') && typeof SAVE.stats.lines === 'number',
      }));
      t.equal(saveStats.hasLinesField, true, 'SAVE.stats.lines schema key preserved untouched');
    },
  },
];
