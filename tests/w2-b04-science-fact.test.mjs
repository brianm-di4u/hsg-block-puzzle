// W1-P-N05 (+ W2-S5-01, W5-S1-09, W5-S2-18, W5-S5-11, W6-S1-07, W6-S2-07):
// Solved Ring 2 Spring Science stops expose a separate, focusable Read fact action
// beside each solved entry in fillTrail, reusing factEl and exact win text without
// starting a replay, altering saves/stars/album (27), or exposing unsolved facts.
// #trail-intro states the immediate next objective without internal formulas or
// rolling-window jargon, while locks keep exact remaining conditions.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const SOL = JSON.parse(fs.readFileSync(path.join(HERE, '..', 'tools', 'solutions.json'), 'utf8'));
const KEY = 'hs-thermal-blocks-v1';
const RUN = 'hs-thermal-blocks-v1-run';

async function solveLevel(t, id, undos = 0) {
  await t.game('newGame', { mode: 'trail', level: id });
  for (const [pid, r, c] of SOL[id].solution) {
    const s = await t.state();
    const k = s.tray.findIndex(x => x && x.id === pid);
    t.expect(k >= 0, `${id}: ${pid} in tray`);
    const res = await t.game('act', 'place', k, r, c);
    t.expect(res.ok, `${id}: ${pid}@${r},${c} legal`);
    if (undos > 0) {
      await t.game('act', 'undo');
      undos--;
      const s2 = await t.state();
      const k2 = s2.tray.findIndex(x => x && x.id === pid);
      const res2 = await t.game('act', 'place', k2, r, c);
      t.expect(res2.ok, `${id}: re-place after undo`);
    }
  }
  await t.page.waitForSelector('#sc-win.on', { timeout: 6000 });
}

export const tests = [
  {
    name: 'W1-P-N05 tbp-science-revisit, sight_science_reread, cohesion-read-again & tb-w6s2-07-fact: solve #13, save #14, reload, reread exact fact by keyboard & touch, preserve scroll/focus/save/27-card album, hide unsolved, replay separately',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });

      const allLevels = await p.evaluate(() => LEVELS.map(l => ({ id: l.id, name: l.name, ring: l.ring || 1, fact: l.fact || '', goal: l.goal })));
      const ring1Ids = allLevels.slice(0, 12).map(l => l.id);
      const vov = allLevels[12]; // #13 valley-of-vapors
      const boil = allLevels[13]; // #14 boiling-springs
      const fps = allLevels[14]; // #15 four-principal-springs

      // Seed completed Ring 1 with 24★ so #13..#15 are open.
      await p.evaluate(([k, r1]) => {
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        sv.trail.done = r1.slice();
        sv.trail.stars = Object.fromEntries(r1.map(id => [id, 2]));
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, ring1Ids]);
      await t.reload();
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });

      // 1. Solve #13 Valley of Vapors and capture its exact win card text.
      await solveLevel(t, vov.id, 0);
      const winCardText = await p.evaluate(() => $('win-card').textContent.replace(/\s+/g, ' ').trim());
      t.expect(winCardText.includes(vov.fact), 'win card renders Valley of Vapors fact');

      // 2. Leave win card, start #14 Boiling Springs, make one legal move, and save via Pause -> Save & Menu.
      await p.click('#b-trail2');
      await p.waitForSelector('#sc-trail.on');
      await p.click(`#levels button[data-level="${boil.id}"]`);
      await p.waitForFunction(id => S.scene === 'game' && S.level === id, boil.id);
      const mv = await p.evaluate(() => {
        const pc = S.tray[0];
        for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
          if (pc && canPlace(S.board, pc.id, r, c)) return { r, c };
        }
        return null;
      });
      t.expect(!!mv, 'Boiling Springs has a legal opening move');
      t.equal((await t.game('act', 'place', 0, mv.r, mv.c)).ok, true, 'Boiling Springs placement succeeds');
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on');
      await p.click('#b-quit');
      await p.waitForSelector('#sc-title.on');

      // 3. Reload and return to Spring Trail.
      await t.reload();
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      await t.waitFrames(1);

      const beforeStorage = await p.evaluate(([k, rk]) => ({
        save: localStorage.getItem(k),
        run: localStorage.getItem(rk),
        cards: totalCardsUnlocked(),
      }), [KEY, RUN]);

      // Verify ONLY solved Ring 2 (#13) has a Read fact control; unsolved #14 and #15 have NONE and their fact text is absent from DOM.
      const selAudit = await p.evaluate(([vovId, boilId, fpsId, boilFact, fpsFact]) => {
        const factBtns = [...document.querySelectorAll('#levels [data-fact]')];
        const vovBtn = document.querySelector(`#levels [data-fact="${vovId}"]`);
        const lvBtn = document.querySelector(`#levels button[data-level="${vovId}"]`);
        if (vovBtn) vovBtn.scrollIntoView({ block: 'center', behavior: 'auto' });
        const vr = vovBtn ? vovBtn.getBoundingClientRect() : null;
        const bodyText = document.body.innerText || '';
        return {
          levelBtnCount: document.querySelectorAll('#levels button').length,
          factIds: factBtns.map(e => e.dataset.fact),
          separateFromReplay: !!vovBtn && !!lvBtn && !lvBtn.contains(vovBtn) && !vovBtn.contains(lvBtn),
          btnRect: vr ? { w: vr.width, h: vr.height } : null,
          unsolvedHidden: !bodyText.includes(boilFact) && !bodyText.includes(fpsFact),
          scrollTopAfterScroll: document.querySelector('#sc-trail .panel-body').scrollTop,
        };
      }, [vov.id, boil.id, fps.id, boil.fact, fps.fact]);

      t.equal(selAudit.levelBtnCount, 24, '#levels button count remains strictly 24');
      t.equal(selAudit.factIds, [vov.id], 'only solved Ring 2 stop exposes Read fact control');
      t.equal(selAudit.separateFromReplay, true, 'Read fact control is separate from replay button');
      t.expect(selAudit.btnRect && selAudit.btnRect.w >= 44 && selAudit.btnRect.h >= 44,
        `Read fact target >= 44x44 (${selAudit.btnRect?.w?.toFixed(1)}x${selAudit.btnRect?.h?.toFixed(1)})`);
      t.equal(selAudit.unsolvedHidden, true, 'unsolved Ring 2 facts stay hidden from DOM');
      await t.shot('w2-b04-trail-science-selector');

      // 4. Open earned fact by keyboard (desktop) or touch (mobile), verify exact win text, goal, stars, inertness, focus & scroll return.
      const scrollBefore = await p.evaluate(() => document.querySelector('#sc-trail .panel-body').scrollTop);
      if (mobile) {
        await p.tap(`#levels [data-fact="${vov.id}"]`);
      } else {
        await p.focus(`#levels [data-fact="${vov.id}"]`);
        await p.keyboard.press('Enter');
      }
      await p.waitForSelector('#sc-fact.on', { timeout: 4000 });
      const factOpen = await p.evaluate(() => ({
        scene: S.scene,
        cardText: $('fact-card').textContent.replace(/\s+/g, ' ').trim(),
        metaText: $('fact-meta').textContent.replace(/\s+/g, ' ').trim(),
        trailInert: $('sc-trail').inert,
        activeId: document.activeElement?.id,
        backPrimary: $('fact-back').classList.contains('primary'),
        sw: document.documentElement.scrollWidth,
        vw: innerWidth,
      }));
      t.equal(factOpen.scene, 'trail', 'opening fact stays on Trail without starting a replay');
      t.equal(factOpen.cardText, winCardText, 'reread factEl matches solve card byte for byte');
      t.expect(/Clear tufa & vents/i.test(factOpen.metaText) && /★★★/.test(factOpen.metaText),
        'fact modal shows goal and earned stars: ' + factOpen.metaText);
      t.equal(factOpen.trailInert, true, 'underlying Trail modal is inert while fact modal is open');
      t.equal(factOpen.activeId, 'fact-close', 'initial focus lands on close control');
      t.equal(factOpen.backPrimary, false, 'passive Back dismissal is not .primary');
      t.expect(factOpen.sw <= factOpen.vw, 'no horizontal overflow in fact modal');
      await t.shot('w2-b04-trail-science-fact');

      // Dismiss with Escape (desktop) or Back button tap (mobile).
      if (mobile) await p.tap('#fact-back');
      else await p.keyboard.press('Escape');
      await p.waitForFunction(() => !$('sc-fact').classList.contains('on'));
      const afterClose = await p.evaluate(([k, rk]) => ({
        focusFact: document.activeElement?.dataset?.fact || '',
        scrollTop: document.querySelector('#sc-trail .panel-body').scrollTop,
        save: localStorage.getItem(k),
        run: localStorage.getItem(rk),
        cards: totalCardsUnlocked(),
      }), [KEY, RUN]);

      t.equal(afterClose.focusFact, vov.id, 'closing fact restores focus to the invoking Read fact control');
      t.expect(Math.abs(afterClose.scrollTop - scrollBefore) <= 2,
        `scroll position preserved (${afterClose.scrollTop} vs ${scrollBefore})`);
      t.equal(afterClose.save, beforeStorage.save, 'reading fact leaves SAVE unchanged');
      t.equal(afterClose.run, beforeStorage.run, 'reading fact leaves saved #14 run unchanged');
      t.equal(afterClose.cards.max, 27, 'Fact cards album stays at 27 cards');

      // Continue the saved #14 puzzle cleanly.
      await p.click('#b-trail-resume');
      const resumed = await t.state();
      t.equal([resumed.scene, resumed.mode, resumed.level, resumed.placed], ['game', 'trail', boil.id, 1],
        'saved #14 Boiling Springs resumes intact after reading #13 fact');

      // Return to Trail and verify #13 still replays separately (without altering #14 until saved).
      await p.click('#b-pause');
      await p.waitForSelector('#sc-pause.on');
      await p.click('#b-pause-trail');
      await p.waitForSelector('#sc-trail.on');
      await p.click(`#levels button[data-level="${vov.id}"]`);
      const replaying = await t.state();
      t.equal([replaying.scene, replaying.mode, replaying.level, replaying.placed], ['game', 'trail', vov.id, 0],
        '#13 Valley of Vapors replays cleanly via its separate level button');

      // 5. Legacy save with a solved Ring 2 stop (0 recorded stars) AND all 12 solved science stops.
      await p.evaluate(([k, r1, vovId]) => {
        localStorage.removeItem(k);
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        sv.trail.done = [...r1, vovId];
        sv.trail.stars = {}; // legacy 0-star save
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, ring1Ids, vov.id]);
      await t.reload();
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      await p.click(`#levels [data-fact="${vov.id}"]`);
      await p.waitForSelector('#sc-fact.on');
      t.expect((await p.textContent('#fact-card')).includes(vov.fact), 'legacy 0-star solved Ring 2 stop can still reread exact fact');
      await p.click('#fact-back');

      // All 12 science stops solved: verify every single one opens its exact authored fact.
      const allIds = allLevels.map(l => l.id);
      await p.evaluate(([k, ids]) => {
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        sv.trail.done = ids.slice();
        sv.trail.stars = Object.fromEntries(ids.map(id => [id, 3]));
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, allIds]);
      await t.reload();
      await p.click('#sc-title [data-go="trail"]');
      await p.waitForSelector('#sc-trail.on');
      const allFactIds = await p.$$eval('#levels [data-fact]', els => els.map(e => e.dataset.fact));
      t.equal(allFactIds, allIds.slice(12), 'all 12 solved Ring 2 stops expose Read fact controls');
      for (const lv of allLevels.slice(12)) {
        await p.evaluate(id => {
          const el = document.querySelector(`#levels [data-fact="${id}"]`);
          el.scrollIntoView({ block: 'center', behavior: 'auto' });
          el.click();
        }, lv.id);
        const txt = await p.textContent('#fact-card');
        t.expect(txt.includes(lv.fact) && txt.includes(lv.name), `${lv.id}: exact authored win fact opens`);
        await p.click('#fact-back');
      }
      // Verify openFactView refuses unsolved IDs even if called directly.
      await p.evaluate(([k, r1]) => {
        const sv = defaultSave();
        sv.trail.done = r1.slice();
        sv.trail.stars = Object.fromEntries(r1.map(id => [id, 2]));
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, ring1Ids]);
      await t.reload();
      await p.click('#sc-title [data-go="trail"]');
      await p.evaluate(id => openFactView(id), vov.id);
      t.equal(await p.$eval('#sc-fact', e => e.classList.contains('on')), false, 'openFactView refuses unsolved Ring 2 stop');

      if (mobile) await p.setViewportSize(origVp);
    },
  },
  {
    name: 'W1-P-N05 tbp-trail-next-step, tb_ui_science_read & solved-detail: intro names immediate objective without formulas/jargon across all checkpoints, locks show missing requirements, browsing mutates nothing',
    async run(t) {
      const p = t.page;
      const allIds = await p.evaluate(() => LEVELS.map(l => l.id));
      const ring1 = allIds.slice(0, 12);
      const jargon = /rolling|3 at a time|\(18 stars & Ring 1|Ring 1:\s*\d+\/12|Ring 2 open|#\d+\s*[–-]\s*#\d+/i;

      const checkGate = async (label, done, stars, expectedIntroRe, expectedOpenR2) => {
        await p.evaluate(([k, rk, d, st]) => {
          localStorage.removeItem(rk);
          const sv = defaultSave();
          sv.settings.tipsSeen = true;
          sv.settings.motion = 'reduced';
          sv.trail.done = d;
          sv.trail.stars = st;
          localStorage.setItem(k, JSON.stringify(sv));
        }, [KEY, RUN, done, stars]);
        await t.reload();
        const before = await p.evaluate(k => localStorage.getItem(k), KEY);
        await p.click('#sc-title [data-go="trail"]');
        await p.waitForSelector('#sc-trail.on');
        const info = await p.evaluate(() => {
          const btns = [...document.querySelectorAll('#levels button')];
          return {
            intro: $('trail-intro').textContent.trim(),
            openR2: btns.slice(12).filter(b => !b.disabled).map(b => b.dataset.level),
            r2Locks: btns.slice(12).filter(b => b.disabled).map(b => b.querySelector('.st').textContent.trim()),
          };
        });
        const after = await p.evaluate(k => localStorage.getItem(k), KEY);
        t.log('gate-' + label, JSON.stringify({ intro: info.intro, openR2: info.openR2, sampleLock: info.r2Locks[0] }));
        t.expect(/12 Bathhouse Row/.test(info.intro) && /12 Spring Science/.test(info.intro), `${label}: intro keeps 12+12 identity`);
        t.expect(!jargon.test(info.intro), `${label}: intro has no internal formula or rolling-window jargon ("${info.intro}")`);
        t.expect(expectedIntroRe.test(info.intro), `${label}: intro names immediate next objective ("${info.intro}")`);
        t.equal(info.openR2, expectedOpenR2, `${label}: Ring 2 unlocked set matches`);
        t.equal(after, before, `${label}: browsing Trail leaves storage untouched`);
        return info;
      };

      // 0 solves
      const g0 = await checkGate('0-solves', [], {}, /Display Spring/i, []);
      t.expect(g0.r2Locks.every(s => /Needs 18 stars \(0\)/.test(s) && /Finish Ring 1 \(0\/12\)/.test(s)), '0 solves: Ring 2 locks state both unmet gates');

      // 3 solves (#1..#3) -> Bathhouse Row Promenade open
      await checkGate('3-solves', ring1.slice(0, 3), Object.fromEntries(ring1.slice(0, 3).map(id => [id, 3])), /4 more Bathhouse Row/i, []);

      // 4 Row solves (7 solves, 21★ >= 18) -> Ring 1 incomplete, stars met
      const done7 = [...ring1.slice(0, 3), ring1[3], ring1[5], ring1[7], ring1[8]];
      const g7 = await checkGate('4-row-solves', done7, Object.fromEntries(done7.map(id => [id, 3])), /finish 5 more Bathhouse Row/i, []);
      t.expect(g7.r2Locks.every(s => /Finish Ring 1 \(7\/12\)/.test(s) && !/Needs 18 stars/.test(s)), '7 solves 21★: Ring 2 locks state only Finish Ring 1');

      // 12 Ring 1 solves with 17★ -> stars unmet
      const stars17 = Object.fromEntries(ring1.map((id, i) => [id, i < 5 ? 3 : i === 5 ? 2 : 0]));
      const g17 = await checkGate('12-17stars', ring1, stars17, /1 more star.*17 stars|17 stars.*1 more star/i, []);
      t.expect(g17.r2Locks.every(s => /Needs 18 stars \(17\)/.test(s) && !/Finish Ring 1/.test(s)), '12/17★: Ring 2 locks state only Needs 18 stars (17)');

      // 12 Ring 1 solves with 18★ -> 3 open Ring 2 stops (#13..#15)
      const stars18 = Object.fromEntries(ring1.map((id, i) => [id, i < 6 ? 3 : 0]));
      const g18 = await checkGate('12-18stars', ring1, stars18, /open Spring Science/i, allIds.slice(12, 15));
      t.expect(g18.r2Locks.every(s => /3 open at a time/i.test(s)), '12/18★: locked #16..#24 state 3-open limit');
      await t.shot('w2-b04-trail-intro-18stars');
    },
  },
];
