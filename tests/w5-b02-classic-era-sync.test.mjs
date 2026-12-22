// WF-7 Wave 5, Batch W5-B02 — W6-S5-04:
// Classic S.era sync invariant across resumeSaved(), window.__game.setState(), drawInfo(), and fillOver().
// Checks: no_negative_next_era_delta & setstate_derives_classic_era_when_score_changes.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B02_OUT || '';
const KEY = 'hs-thermal-blocks-v1';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s5-04', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function checkerBoard() {
  return Array.from({ length: 81 }, (_, i) => (i % 2 === 0 ? 1 + (i % 6) : 0));
}

export const tests = [
  {
    name: 'W6-S5-04 (no_negative_next_era_delta): Classic resumeSaved() reconciles stale S.era=3 at score 6,400 to eraFor(6400)=6 and neither drawInfo() nor #ov-stats ever prints a negative or already-passed threshold',
    async run(t) {
      const p = t.page;
      // Seed a valid Classic save with score 6,400 (Modern Spa City = era 6) but stale era index 3.
      await p.evaluate(([k, board]) => {
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        sv.settings.sound = false;
        const r = freshGame('classic');
        r.board = board.slice();
        r.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
        r.score = 6400;
        r.ptsPlace = 1400;
        r.ptsClear = 5000;
        r.era = 3; // Stale era index (Roaring Spa Town, threshold 800; next era 1,500)
        r.heat = 4;
        r.bestHeat = 10;
        r.groups = 42;
        r.placed = 120;
        r.round = 41;
        r.undoLeft = 0;
        r.over = false;
        r.won = false;
        sv.resume = r;
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, checkerBoard()]);
      await t.reload();

      await t.game('act', 'resumeSaved', 'classic');
      await t.waitFrames(2);

      const resumed = await p.evaluate(() => ({
        scene: S.scene,
        mode: S.mode,
        score: S.score,
        era: S.era,
        expectedEra: eraFor(S.score),
        eraName: ERAS[S.era]?.name,
      }));
      t.equal([resumed.scene, resumed.score, resumed.era], ['game', 6400, resumed.expectedEra],
        'resumeSaved() reconciles Classic S.era to eraFor(6400) === 6 (got ' + JSON.stringify(resumed) + ')');

      const ct = await t.game('act', 'canvasText');
      const hudText = ct.texts.map(x => x.text).join(' | ');
      t.expect(!/Next:\s*(?:150|400|800|1,500|2,500|4,000)\b/i.test(hudText) && !/next era at/i.test(hudText),
        'drawInfo() at 6,400 never prints an already-passed era threshold: ' + hudText);
      t.expect(/Modern Spa City|Era 7/i.test(hudText) && /High Flow|Peak Flow/i.test(hudText),
        'drawInfo() reflects Modern Spa City and High Flow at 6,400: ' + hudText);
      await saveShot(t, 'resume-6400-hud');

      // Trigger Game Over by placing o1 at (0,1) -> 6,401
      const pl = await t.game('act', 'place', 0, 0, 1);
      t.equal(pl.ok, true, 'final move placed cleanly');
      await p.waitForSelector('#sc-over.on', { timeout: 5000 });
      await t.waitFrames(2);

      const ov = await p.evaluate(() => ({
        era: S.era,
        ovEra: $('ov-era').textContent.trim(),
        rows: [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]),
        statsText: $('ov-stats').textContent.trim(),
      }));
      t.equal(ov.era, 6, 'Game Over preserves reconciled era 6');
      t.expect(ov.ovEra.includes('Modern Spa City'), 'Game Over epitaph names Modern Spa City: ' + ov.ovEra);
      t.expect(!ov.rows.some(([k]) => /^To /.test(k)), 'no To <Next Era> row at final era 6: ' + JSON.stringify(ov.rows));
      t.expect(!/-\d/.test(ov.statsText), 'no negative point count anywhere in #ov-stats: ' + ov.statsText);
      await saveShot(t, 'resume-6400-over');

      // Even if a caller explicitly forces a stale S.era with a higher score, drawInfo() and fillOver()
      // must STILL derive next-era display thresholds from eraFor(S.score) with a >= 0 floor.
      await t.game('newGame', { mode: 'classic', seed: 11 });
      await t.game('setState', { board: checkerBoard(), tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 99999, era: 0, placed: 90, undoLeft: 0 });
      const forcedCt = await t.game('act', 'canvasText');
      const forcedHud = forcedCt.texts.map(x => x.text).join(' | ');
      t.expect(!/Next:\s*150\b/i.test(forcedHud) && !/next era at 150/i.test(forcedHud),
        'explicit stale era=0 at score 99,999 still suppresses already-passed Next: 150 in drawInfo(): ' + forcedHud);
      await t.game('setState', { score: 6400, era: 3 });
      await t.game('scene', 'over');
      await t.waitFrames(2);
      const forcedStats = await p.textContent('#ov-stats');
      t.expect(!/-\d/.test(forcedStats) && !/To Mid-Century|To Modern Spa City/i.test(forcedStats),
        'explicit stale era=3 at score 6,400 never prints negative To <Era> delta in #ov-stats: ' + forcedStats);
    },
  },
  {
    name: 'W6-S5-04 (setstate_derives_classic_era_when_score_changes): setState({score: 6400}) without explicit era derives S.era=eraFor(6400), and mid-climb score 600 shows positive remaining delta',
    async run(t) {
      const p = t.page;
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', false);
      });

      // 1. Score 6,400 (era 6) without explicit era
      await t.game('newGame', { mode: 'classic', seed: 12 });
      t.equal((await t.state()).era, 0, 'fresh Classic starts at era 0');
      await t.game('setState', { score: 6400 });
      const st6400 = await t.state();
      t.equal(st6400.era, 6, 'setState({score: 6400}) automatically derives S.era === 6');

      const ct6400 = await t.game('act', 'canvasText');
      const hud6400 = ct6400.texts.map(x => x.text).join(' | ');
      t.expect(/Modern Spa City|Era 7/i.test(hud6400) && !/Next:\s*150\b/i.test(hud6400),
        'drawInfo() at setState({score: 6400}) displays Modern Spa City with no stale Next: 150: ' + hud6400);

      // 2. Mid-climb score 600 (era 2 Gilded Spa, next era 3 Roaring Spa Town at 800 -> +200 remaining)
      await t.game('setState', { score: 600 });
      const st600 = await t.state();
      t.equal(st600.era, 2, 'setState({score: 600}) automatically derives S.era === 2 (Gilded Spa)');
      const ct600 = await t.game('act', 'canvasText');
      const hud600 = ct600.texts.map(x => x.text).join(' | ');
      t.expect(/800/.test(hud600) && !/150/.test(hud600),
        'drawInfo() at setState({score: 600}) shows next threshold 800 (not 150): ' + hud600);

      await t.game('scene', 'over');
      await t.waitFrames(2);
      const ov600 = await p.evaluate(() => ({
        ovEra: $('ov-era').textContent.trim(),
        rows: [...document.querySelectorAll('#ov-stats dt')].map(dt => [dt.textContent.trim(), dt.nextElementSibling.textContent.trim()]),
      }));
      t.expect(ov600.ovEra.includes('Gilded Spa'), 'Game Over at 600 names Gilded Spa: ' + ov600.ovEra);
      t.equal(ov600.rows.find(([k]) => k === 'To Roaring Spa Town'), ['To Roaring Spa Town', '200 points'],
        'Game Over at 600 displays positive remaining 200 points to Roaring Spa Town');
      await saveShot(t, 'setstate-600-over');

      // 3. Explicit era override is still respected (for legacy tests such as council-w3-c.test.mjs:26)
      await t.game('setState', { score: 500, era: 0 });
      t.equal((await t.state()).era, 0, 'explicit era: 0 override in setState() is still respected');

      // 4. Non-Classic mode (Daily Soak) keeps its date-seeded Era of the Day when score changes via setState
      await t.game('newGame', { mode: 'daily', date: '2026-11-25' });
      const dailyEraBefore = (await t.state()).era;
      await t.game('setState', { score: 6400 });
      t.equal((await t.state()).era, dailyEraBefore, 'Daily Soak setState({score: 6400}) preserves date-seeded Era of the Day');
    },
  },
];
