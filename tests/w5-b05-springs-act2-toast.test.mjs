// WF-7 Wave 5, Batch W5-B05 — W6-S1-05 (springs_act2_toast_accurate_no_duplicate_audio):
// Crossing Springs 19 -> 20 (Act I -> Act II) surfaces accurate Act II escalation wording
// (steady two vents every round + heavier shapes, never claiming "up to two" as newly introduced),
// stays distinct from Act III (35 -> 36) across desktop and compact mobile layouts, and fires
// ZERO duplicate Act arrival audio cues (CD-WF4-12 / CD-WF6-10).
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B05_OUT || '';
const EMPTY = () => new Array(81).fill(0);

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-05', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S1-05 springs_act2_toast_accurate_no_duplicate_audio: Act II toast describes steady two-vent every-round & heavier-shape escalation, stays distinct from Act III, and fires zero duplicate Act arrival audio cues',
    async run(t) {
      const p = t.page;
      const isDesktop = t.viewport === 'desktop';

      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        SAVE.settings.tipsSeen = true;
        SAVE.settings.sound = true;
        SAVE.settings.sfx = true;
        SAVE.settings.music = true;
        SAVE.settings.ambience = true;
        SAVE.settings.motion = 'full';
        SAVE.ach['first-soak'] = '2026-12-01';
        SAVE.ach['clear-spring'] = '2026-12-01';
        persist();
        applySettings();
        audioInit();
      });
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit, null, { timeout: 6000 });

      await p.evaluate(() => {
        if (!window.__origPlayCueB05) window.__origPlayCueB05 = playCue;
        window.__b05Cues = [];
        playCue = (name, o, at) => {
          window.__b05Cues.push({ name, at: +at.toFixed(4) });
          return window.__origPlayCueB05(name, o, at);
        };
      });

      try {
        const triggerActCrossing = async (startSprings) => {
          await t.game('newGame', { mode: 'springs', seed: 19 });
          const b = EMPTY();
          b[0] = 8;
          for (let c = 1; c < 8; c++) b[c] = 1;
          await t.game('setState', {
            board: b,
            tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }],
            springs: startSprings,
            heat: 3,
            bestHeat: 3,
            score: 0,
            groups: 0,
            placed: 0,
            undoLeft: 1,
          });
          await p.evaluate(() => {
            hideToast(true);
            window.__b05Cues = [];
            CUE_LOG.length = 0;
            HEARD_LOG.length = 0;
          });
          const res = await t.game('act', 'place', 0, 0, 8);
          t.equal([res.ok, res.G, res.vents], [true, 1, 1], `start=${startSprings}: row-0 + vent clears cleanly`);
          await t.waitFrames(2);
          return p.evaluate(() => {
            const el = $('toast');
            const r = el.getBoundingClientRect();
            const cues = (window.__b05Cues || []).map(c => c.name);
            const heard = window.__game.act('heardCues');
            return {
              springs: S.springs,
              act: springsAct(S.springs),
              on: el.classList.contains('on'),
              text: el.textContent.trim(),
              aria: el.getAttribute('aria-label') || '',
              fits: el.scrollWidth <= el.clientWidth + 1 && el.scrollHeight <= el.clientHeight + 1,
              rect: { top: r.top, bottom: r.bottom, left: r.left, right: r.right },
              infoBottom: LAY.info.y + LAY.info.h,
              land: LAY.land,
              cues,
              heard,
              ambHeat: AU.kit ? AU.kit.amb.param('heat') : null,
            };
          });
        };

        // 1. 19 -> 20 (Act I -> Act II)
        const act2 = await triggerActCrossing(19);
        await saveShot(t, 'w5-b05-springs-act2-toast');

        t.equal([act2.springs, act2.act, act2.on, act2.fits], [20, 2, true, true],
          '19 -> 20 enters Act II with fitted visible #toast');
        t.expect(/Rising Vapors/i.test(act2.aria) && /Act II/.test(act2.aria),
          'Act II toast names Rising Vapors · Act II: ' + act2.aria);
        t.expect(/two vents surface every round/i.test(act2.aria) && /heavier shapes/i.test(act2.aria),
          'Act II full copy states steady two vents every round & heavier shapes: ' + act2.aria);
        t.expect(!/up to two|can open at once/i.test(act2.aria) && !/up to two|can open at once/i.test(act2.text),
          'Act II toast no longer misstates "up to two" as newly introduced: ' + act2.aria);
        if (isDesktop) {
          t.expect(/two vents surface every round/i.test(act2.text) && /heavier shapes/i.test(act2.text),
            'desktop Act II visible toast carries full accurate copy: ' + act2.text);
        } else {
          t.expect(act2.rect.bottom <= act2.infoBottom + 1,
            `mobile portrait Act II toast stays inside info strip (${Math.round(act2.rect.bottom)} <= ${Math.round(act2.infoBottom)})`);
          t.expect(/27 left/.test(act2.text) && /Two vents\/round/i.test(act2.text),
            'mobile compact Act II toast shows steady cadence ("27 left · Two vents/round"): ' + act2.text);
        }
        // Locked CD-WF4-12 / CD-WF6-10: zero duplicate Act arrival audio cues!
        t.equal(act2.cues.filter(c => c === 'clear').length, 1, 'Act II: exactly 1 clear cue');
        t.equal(act2.cues.filter(c => c === 'vent').length, 1, 'Act II: exactly 1 vent cue');
        t.equal(act2.cues.filter(c => c === 'heat').length, 1, 'Act II: exactly 1 heat tier cue (no Act duplicate)');
        t.equal(act2.cues.filter(c => c === 'era').length, 0, 'Act II: zero era/Act arrival stinger duplicate');
        t.expect(act2.ambHeat >= 0.25, 'Act II updates ambient warmth floor >= 0.25 (got ' + act2.ambHeat + ')');

        // 2. 35 -> 36 (Act II -> Act III)
        const act3 = await triggerActCrossing(35);
        t.equal([act3.springs, act3.act, act3.on, act3.fits], [36, 3, true, true],
          '35 -> 36 enters Act III with fitted visible #toast');
        t.expect(/Full Surge/i.test(act3.aria) && /Act III/.test(act3.aria) && /harder shapes/i.test(act3.aria),
          'Act III toast retains distinct Full Surge / harder shapes copy: ' + act3.aria);
        t.expect(act3.text !== act2.text, 'Act III visible toast stays distinct from Act II');
        t.equal(act3.cues.filter(c => c === 'clear').length, 1, 'Act III: exactly 1 clear cue');
        t.equal(act3.cues.filter(c => c === 'vent').length, 1, 'Act III: exactly 1 vent cue');
        t.equal(act3.cues.filter(c => c === 'heat').length, 1, 'Act III: exactly 1 heat tier cue (no Act duplicate)');
        t.equal(act3.cues.filter(c => c === 'era').length, 0, 'Act III: zero era/Act arrival stinger duplicate');
        t.expect(act3.ambHeat >= 0.55, 'Act III updates ambient warmth floor >= 0.55 (got ' + act3.ambHeat + ')');
      } finally {
        await p.evaluate(() => {
          if (window.__origPlayCueB05) playCue = window.__origPlayCueB05;
        });
      }
    },
  },
];
