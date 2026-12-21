// WF-7 W4-B13 (W6-S3-06 / thermal-known-star-keys):
// Derive Spring Trail progress, star totals, HUD/win solved counts, titles, and Ring 2 access
// strictly from known solved LEVELS entries while retaining legacy solved stops, best stars,
// and leaving future-version saves byte-for-byte untouched.

import fs from 'node:fs';
import path from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const HTML_PATH = path.resolve(HERE, '..', 'index.html');
const SOL_PATH = path.resolve(HERE, '..', 'tools', 'solutions.json');
const SOL = JSON.parse(fs.readFileSync(SOL_PATH, 'utf8'));
const R = loadRules(HTML_PATH);

const STORE_KEY = 'hs-thermal-blocks-v1';
const RING1 = R.LEVELS.slice(0, 12).map(l => l.id);
const RING2 = R.LEVELS.slice(12).map(l => l.id);

async function writeTrace(t, name, data) {
  const dir = t.shotDir || path.resolve(HERE, '..', 'screenshots', t.milestone || 'latest', 'node');
  await mkdir(dir, { recursive: true });
  await writeFile(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

async function solveTrailStop(t, id, undos = 0, checkHudSolved = null) {
  const sol = SOL[id].solution;
  await t.game('newGame', { mode: 'trail', level: id });
  if (checkHudSolved !== null) {
    const hudCheck = await t.page.evaluate(() => ({
      hBest: $('h-best').textContent,
      hBestLbl: $('h-best-lbl').textContent,
      doneCount: trailDoneCount(),
    }));
    t.equal(hudCheck.hBest, checkHudSolved + '/24', id + ': active HUD Solved count uses known solved stops');
    t.equal(hudCheck.hBestLbl, 'Solved', id + ': HUD label is Solved in Trail');
  }
  for (let u = 0; u < undos; u++) {
    const st = await t.state();
    const [pid, r, c] = sol[0];
    const k = st.tray.findIndex(x => x && x.id === pid);
    t.expect(k >= 0 && (await t.game('act', 'place', k, r, c)).ok, id + ': setup undo move ' + (u + 1));
    t.expect((await t.game('act', 'undo')).ok, id + ': undo ' + (u + 1));
  }
  for (const [pid, r, c] of sol) {
    const st = await t.state();
    const k = st.tray.findIndex(x => x && x.id === pid);
    t.expect(k >= 0 && (await t.game('act', 'place', k, r, c)).ok, id + ': place ' + pid + '@' + r + ',' + c);
  }
  await t.page.waitForFunction(() => window.__game.getState().scene === 'win', null, { timeout: 5000 });
  return t.page.evaluate(() => ({
    winSub: $('win-sub').textContent,
    winStars: $('win-stars')?.textContent || '',
    total: trailStarTotal(),
    doneCount: trailDoneCount(),
    title: trailTitle(),
  }));
}

async function inspectSurfaces(t) {
  return t.page.evaluate((sk) => {
    showScene('title');
    const titleSub = $('trail-sub').textContent;
    const titleTag = $('trail-mtag').textContent;
    showScene('records');
    const recRows = {};
    const dts = [...document.querySelectorAll('#rec-stats dt')];
    const dds = [...document.querySelectorAll('#rec-stats dd')];
    dts.forEach((dt, i) => { recRows[dt.textContent] = dds[i]?.textContent || ''; });
    showScene('trail');
    const intro = $('trail-intro').textContent;
    const leadText = $('b-trail-lead')?.hidden ? '' : $('b-trail-lead').textContent;
    const ringHead = document.querySelector('#levels h3.ring')?.textContent || '';
    const stopBtns = [...document.querySelectorAll('#levels button[data-level]')].map(b => ({
      id: b.dataset.level,
      disabled: b.disabled,
      focusable: !b.disabled && b.tabIndex >= 0 && getComputedStyle(b).display !== 'none',
      text: b.textContent,
    }));
    const factBtns = [...document.querySelectorAll('#levels .lv-fact-btn')].map(b => ({
      level: b.dataset.factLevel || b.closest('.lv-card')?.querySelector('button[data-level]')?.dataset.level || '',
      disabled: b.disabled,
      text: b.textContent,
    }));
    const stored = JSON.parse(localStorage.getItem(sk) || 'null');
    return {
      total: trailStarTotal(),
      doneCount: trailDoneCount(),
      title: trailTitle(),
      titleSub,
      titleTag,
      recSpringTrail: recRows['Spring Trail'] || '',
      recTrailStars: recRows['Trail stars'] || '',
      intro,
      leadText,
      ringHead,
      focusableIds: stopBtns.filter(b => b.focusable).map(b => b.id),
      focusableRing2: stopBtns.slice(12).filter(b => b.focusable).map(b => b.id),
      lockedRing2Count: stopBtns.slice(12).filter(b => b.disabled).length,
      factBtns,
      storedDone: stored?.trail?.done || [],
      storedStars: stored?.trail?.stars || {},
    };
  }, STORE_KEY);
}

export const tests = [
  {
    name: 'W6-S3-06 SAVE MERGE CORE (Node): unsolved orphan star replaced on first real solve without breaking multi-tab best or external clear',
    node: true,
    async run(t) {
      const html = fs.readFileSync(HTML_PATH, 'utf8');
      const core = html.split('// SAVE MERGE CORE (portable regression extracts this same function)')[1]?.split('// END SAVE MERGE CORE')[0];
      t.expect(!!core, 'SAVE MERGE CORE block present in index.html');
      const createSaveStore = new Function(core + '\nreturn createSaveStore;')();
      const defaults = () => ({
        v: 1,
        settings: { sound: true, volume: 0.7, motion: 'system', patterns: 'relief', undo: 1, bigText: false, theme: 'system', effects: 'full', tapPlace: false },
        best: { classic: 0, springs: 0, daily: {} },
        trail: { done: [], stars: {} },
        stats: { games: 0, lines: 0, bestHeat: 0, springs: 0 },
        resume: null,
      });
      function rig(initial) {
        let raw = initial === null ? null : JSON.stringify(initial), c = 0;
        const storage = {
          getItem() { return raw; },
          setItem(v) { raw = v; },
        };
        return {
          get raw() { return raw; },
          set raw(v) { raw = v; },
          get saved() { return raw === null ? null : JSON.parse(raw); },
          tab() { const s = createSaveStore(storage, defaults, () => 'rev-' + (++c)); s.load(); return s; },
        };
      }

      // 1. Single tab: orphan unsolved star ('valley-of-vapors': 3) replaced by actual first 1-star solve
      const r1 = rig({
        v: 1,
        trail: {
          done: ['display-spring'],
          stars: { 'display-spring': 1, 'valley-of-vapors': 3, 'unknown-a': 3 },
        },
      });
      const tab1 = r1.tab();
      tab1.value.trail.done.push('valley-of-vapors');
      tab1.value.trail.stars['valley-of-vapors'] = 1;
      tab1.persist();
      t.equal(r1.saved.trail.stars['valley-of-vapors'], 1, 'first real 1-star solve replaces pre-existing unsolved orphan 3-star key');
      const afterOrphanReplace = r1.saved.trail.stars['valley-of-vapors'];
      t.equal(tab1.value.trail.stars['valley-of-vapors'], 1, 'in-memory save reflects real 1-star solve after persist');
      t.equal(r1.saved.trail.stars['unknown-a'], 3, 'unrelated unknown key preserved untouched in storage');

      // Replay improvement (1 -> 2) still upgrades; weaker replay (2 -> 1) never downgrades
      tab1.value.trail.stars['valley-of-vapors'] = 2;
      tab1.persist();
      t.equal(r1.saved.trail.stars['valley-of-vapors'], 2, 'replay improvement 1 -> 2 persists');

      // 2. Two tabs: Tab B legitimately solved 'valley-of-vapors' with 3 stars before Tab A solves with 1 star -> 3 stars kept
      const r2 = rig({ v: 1, trail: { done: ['display-spring'], stars: { 'display-spring': 1 } } });
      const a2 = r2.tab(), b2 = r2.tab();
      b2.value.trail.done.push('valley-of-vapors');
      b2.value.trail.stars['valley-of-vapors'] = 3;
      b2.persist();
      a2.value.trail.done.push('valley-of-vapors');
      a2.value.trail.stars['valley-of-vapors'] = 1;
      a2.persist();
      t.equal(r2.saved.trail.stars['valley-of-vapors'], 3, 'concurrent tab legitimate 3-star solve survives 1-star solve from stale tab');

      // 3. Two tabs with orphan 3 in base: Tab B legitimately solves with 1 star, then Tab A solves with 2 stars -> 2 stars wins
      const r3 = rig({ v: 1, trail: { done: ['display-spring'], stars: { 'display-spring': 1, 'valley-of-vapors': 3 } } });
      const a3 = r3.tab(), b3 = r3.tab();
      b3.value.trail.done.push('valley-of-vapors');
      b3.value.trail.stars['valley-of-vapors'] = 1;
      b3.persist();
      t.equal(r3.saved.trail.stars['valley-of-vapors'], 1, 'Tab B replaces orphan 3 with legitimate 1');
      a3.value.trail.done.push('valley-of-vapors');
      a3.value.trail.stars['valley-of-vapors'] = 2;
      a3.persist();
      t.equal(r3.saved.trail.stars['valley-of-vapors'], 2, 'Tab A legitimate 2-star solve upgrades Tab B 1-star solve despite stale base orphan');

      // 4. External storage clear does not resurrect unchanged orphan star key
      const r4 = rig({ v: 1, trail: { done: ['display-spring'], stars: { 'display-spring': 1, 'unknown-a': 3 } } });
      const a4 = r4.tab();
      r4.raw = null;
      a4.value.settings.sound = false;
      a4.persist();
      t.equal(r4.saved.trail.stars['unknown-a'], undefined, 'external clear does not resurrect unchanged orphan unknown star');

      await writeTrace(t, 'w4-b13-known-stars-node', {
        singleTabOrphanReplaced: afterOrphanReplace,
        replayUpgraded: r1.saved.trail.stars['valley-of-vapors'],
        concurrentLegit3Kept: r2.saved.trail.stars['valley-of-vapors'],
        concurrentOrphanUpgrade: r3.saved.trail.stars['valley-of-vapors'],
        externalClearResurrected: Object.hasOwn(r4.saved.trail.stars, 'unknown-a'),
      });
    },
  },
  {
    name: 'W6-S3-06 thermal-known-star-keys (Browser E2E): 12+2x3★ fixture shortfall to 18★, HUD/Win counts, orphan solve, legacy science control & future lock',
    async run(t) {
      const trace = { viewport: t.viewport };

      // 1. Fixture 1: 12 solved Ring 1 stops (1★ each) + 2 unknown 3★ keys + unknown done id + unsolved known Ring 2 3★ key
      const stars12 = {};
      RING1.forEach(id => { stars12[id] = 1; });
      stars12['unknown-stop-a'] = 3;
      stars12['unknown-stop-b'] = 3;
      stars12[RING2[0]] = 3; // unsolved known Ring 2 stop -> must be ignored before solve and replaced on first solve

      await t.page.evaluate(([sk, done, stars]) => {
        showScene('title');
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.trail.done = [...done, 'unknown-stop-a'];
        sv.trail.stars = stars;
        localStorage.setItem(sk, JSON.stringify(sv));
      }, [STORE_KEY, RING1, stars12]);
      await t.reload();

      const before12 = await inspectSurfaces(t);
      t.equal(before12.total, 12, 'Fixture 1 reports 12 earned stars (ignores two unknown 3★ and unsolved Ring 2 3★)');
      t.equal(before12.doneCount, 12, 'Fixture 1 reports 12 known solved stops (ignores unknown-stop-a)');
      t.equal(before12.title, 'Row Walker', 'Fixture 1 holds Row Walker title');
      t.equal(before12.recSpringTrail, '12 / 24 · Row Walker', 'Records Spring Trail shows 12 / 24 · Row Walker');
      t.equal(before12.recTrailStars, '12 / 72', 'Records Trail stars shows 12 / 72');
      t.equal(before12.focusableIds, RING1, 'Only the 12 Ring 1 stops are focusable at 12 real stars');
      t.equal(before12.focusableRing2, [], 'Zero Ring 2 stops open at 12 real stars');
      t.equal(before12.lockedRing2Count, 12, 'All 12 Ring 2 stops locked');
      t.expect(/12\/18★/.test(before12.ringHead), 'Ring 2 header shows 12/18★: ' + before12.ringHead);
      t.expect(/Earn 6 more stars/.test(before12.leadText), 'Lead CTA shows 6-star shortfall: ' + before12.leadText);
      await t.shot('w4-b13-stars-12-locked');

      // Earn the full 6-star real shortfall across 3 replays (12 -> 14 -> 16 -> 18) with 0 undos each.
      const win14 = await solveTrailStop(t, RING1[0], 0, 12); // display-spring: 1 -> 3 (+2 => 14)
      t.equal([win14.doneCount, win14.total], [12, 14], 'after 1st replay: 12 solved, 14 real stars');
      t.expect(/12 of 24 solved, 14 stars\./.test(win14.winSub), 'Win summary at 14★ uses known solved count: ' + win14.winSub);
      const mid14 = await inspectSurfaces(t);
      t.equal(mid14.focusableRing2, [], 'Ring 2 stays locked at 14 real stars');

      const win16 = await solveTrailStop(t, RING1[1], 0, 12); // hale-bathhouse: 1 -> 3 (+2 => 16)
      t.equal([win16.doneCount, win16.total], [12, 16], 'after 2nd replay: 12 solved, 16 real stars');
      t.expect(/12 of 24 solved, 16 stars\./.test(win16.winSub), 'Win summary at 16★ uses known solved count: ' + win16.winSub);
      const mid16 = await inspectSurfaces(t);
      t.equal(mid16.focusableRing2, [], 'Ring 2 stays locked at 16 real stars');

      const win18 = await solveTrailStop(t, RING1[2], 0, 12); // maurice-spring-fountain: 1 -> 3 (+2 => 18)
      t.equal([win18.doneCount, win18.total], [12, 18], 'after 3rd replay: 12 solved, 18 real stars');
      t.expect(/12 of 24 solved, 18 stars\./.test(win18.winSub), 'Win summary at 18★ uses known solved count: ' + win18.winSub);
      t.expect(/Spring Science is open/.test(win18.winSub), 'Win summary announces Spring Science opening at 18 real stars: ' + win18.winSub);

      const at18 = await inspectSurfaces(t);
      t.equal(at18.total, 18, 'Selector reports 18 real stars');
      t.equal(at18.recTrailStars, '18 / 72', 'Records reports 18 / 72 stars');
      t.equal(at18.recSpringTrail, '12 / 24 · Row Walker', 'Records still reports 12 / 24 · Row Walker');
      t.equal(at18.focusableRing2, RING2.slice(0, 3), 'Exactly stops 13-15 open at 18 real stars');
      t.equal(at18.lockedRing2Count, 9, 'Stops 16-24 remain locked');
      await t.shot('w4-b13-stars-18-open');

      // Reload persistence at 18 real stars
      await t.reload();
      const afterReload18 = await inspectSurfaces(t);
      t.equal(afterReload18.total, 18, '18 real stars persist after reload');
      t.equal(afterReload18.doneCount, 12, '12 known solved stops persist after reload');
      t.equal(afterReload18.title, 'Row Walker', 'Row Walker title persists after reload');
      t.equal(afterReload18.recSpringTrail, '12 / 24 · Row Walker', 'Records solved/title persist after reload');
      t.equal(afterReload18.recTrailStars, '18 / 72', 'Records 18 / 72 persists after reload');
      t.equal(afterReload18.focusableRing2, RING2.slice(0, 3), 'Exact 3 science stops stay focusable after reload');

      // Solve valley-of-vapors (which held unsolved orphan 3★) with 3 undos (1 real star) -> must earn 1★ (total 19, not 21!)
      const winOrphan = await solveTrailStop(t, RING2[0], 3, 12);
      t.equal([winOrphan.doneCount, winOrphan.total], [13, 19], 'first solve of orphan-3★ Ring 2 stop with 3 undos earns 1 real star (total 19)');
      t.expect(/13 of 24 solved, 19 stars\./.test(winOrphan.winSub), 'Win summary shows 13 of 24 solved, 19 stars: ' + winOrphan.winSub);
      await t.reload();
      const afterOrphanReload = await inspectSurfaces(t);
      t.equal(afterOrphanReload.storedStars[RING2[0]], 1, 'persisted star for newly solved valley-of-vapors is real 1★ (not stale orphan 3★)');
      t.equal(afterOrphanReload.total, 19, 'real star total stays 19 after reload');
      t.equal(afterOrphanReload.focusableRing2, RING2.slice(0, 4), 'solved stop 13 + next 3 unsolved stops (14-16) focusable');

      // 2. Fixture 2 (Legacy control): 12 Ring 1 (1★ each) + valid legacy solved science stop valley-of-vapors (2★) + 2 unknown 3★ keys
      const legacyStars = {};
      RING1.forEach(id => { legacyStars[id] = 1; });
      legacyStars[RING2[0]] = 2;
      legacyStars['unknown-stop-a'] = 3;
      legacyStars['unknown-stop-b'] = 3;
      await t.page.evaluate(([sk, done, stars]) => {
        showScene('title');
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.trail.done = done;
        sv.trail.stars = stars;
        localStorage.setItem(sk, JSON.stringify(sv));
      }, [STORE_KEY, [...RING1, RING2[0]], legacyStars]);
      await t.reload();

      const legacyBefore = await inspectSurfaces(t);
      t.equal(legacyBefore.total, 14, 'Legacy control reports 14 real stars (12 + 2, unknown 3★ keys ignored)');
      t.equal(legacyBefore.doneCount, 13, 'Legacy control reports 13 solved stops');
      t.equal(legacyBefore.title, 'Row Walker', 'Legacy control reports Row Walker title');
      t.equal(legacyBefore.recSpringTrail, '13 / 24 · Row Walker', 'Legacy Records shows 13 / 24 · Row Walker');
      t.equal(legacyBefore.recTrailStars, '14 / 72', 'Legacy Records shows 14 / 72 stars');
      t.equal(legacyBefore.focusableRing2, [RING2[0]], 'Legacy solved science stop stays unlocked and focusable while stops 14-24 wait for 18★');
      t.equal(legacyBefore.factBtns.length, 1, 'Legacy solved science stop retains its accessible Read fact button');
      await t.shot('w4-b13-stars-legacy');

      // Earn the 4-star shortfall on legacy control (14 -> 16 -> 18) and reload
      await solveTrailStop(t, RING1[0], 0, 13);
      await solveTrailStop(t, RING1[1], 0, 13);
      await t.reload();
      const legacyAfter18 = await inspectSurfaces(t);
      t.equal(legacyAfter18.total, 18, 'Legacy control reaches 18 real stars and persists across reload');
      t.equal(legacyAfter18.storedStars[RING2[0]], 2, 'Legacy solved science stop best 2★ preserved');
      t.equal(legacyAfter18.focusableRing2, RING2.slice(0, 4), 'Legacy solved stop 13 + 3 newly unlocked science choices (14-16) open at 18★');

      // 3. Incomplete Ring 1 (11 known + 2 unknown done) must NOT earn Row Walker title or inflate HUD
      await t.page.evaluate(([sk, done11]) => {
        showScene('title');
        localStorage.clear();
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.trail.done = [...done11, 'unknown-stop-a', 'unknown-stop-b'];
        sv.trail.stars = Object.fromEntries(done11.map(id => [id, 2]));
        sv.trail.stars['unknown-stop-a'] = 3;
        localStorage.setItem(sk, JSON.stringify(sv));
      }, [STORE_KEY, RING1.slice(0, 11)]);
      await t.reload();
      const partial11 = await inspectSurfaces(t);
      t.equal([partial11.doneCount, partial11.total, partial11.title], [11, 22, ''], '11 known + 2 unknown done gives 11/24, 22★, empty title (no Row Walker)');
      t.equal(partial11.focusableRing2, [], 'Ring 2 stays locked when Ring 1 is incomplete even at 22★');

      // 4. Future-version save (v: 2) with unknown stars stays byte-for-byte untouched
      const futureObj = {
        v: 2,
        settings: { tipsSeen: true },
        trail: { done: [...RING1, 'future-stop-25'], stars: { ...stars12, 'future-stop-25': 3 } },
      };
      const futureRaw = JSON.stringify(futureObj);
      await t.page.evaluate(([sk, raw]) => {
        showScene('title');
        localStorage.clear();
        localStorage.setItem(sk, raw);
      }, [STORE_KEY, futureRaw]);
      await t.reload();
      const futureCheck = await t.page.evaluate((sk) => {
        showScene('records');
        showScene('trail');
        return { locked: savesLocked(), rawAfter: localStorage.getItem(sk), doneCount: trailDoneCount(), total: trailStarTotal() };
      }, STORE_KEY);
      t.equal(futureCheck.locked, true, 'v:2 save engages future-version read-only lock');
      t.equal(futureCheck.rawAfter, futureRaw, 'v:2 save stays byte-for-byte untouched in localStorage');
      t.equal([futureCheck.doneCount, futureCheck.total], [0, 0], 'v:2 visit plays from clean memory defaults');

      trace.before12 = { total: before12.total, doneCount: before12.doneCount, title: before12.title, recSpringTrail: before12.recSpringTrail, recTrailStars: before12.recTrailStars, focusableRing2: before12.focusableRing2 };
      trace.afterReload18 = { total: afterReload18.total, doneCount: afterReload18.doneCount, title: afterReload18.title, recSpringTrail: afterReload18.recSpringTrail, recTrailStars: afterReload18.recTrailStars, focusableRing2: afterReload18.focusableRing2 };
      trace.afterOrphanSolve = { valleyStars: afterOrphanReload.storedStars[RING2[0]], total: afterOrphanReload.total, focusableRing2: afterOrphanReload.focusableRing2 };
      trace.legacyBefore = { total: legacyBefore.total, doneCount: legacyBefore.doneCount, focusableRing2: legacyBefore.focusableRing2, factBtns: legacyBefore.factBtns.length };
      trace.legacyAfter18 = { total: legacyAfter18.total, valleyStars: legacyAfter18.storedStars[RING2[0]], focusableRing2: legacyAfter18.focusableRing2 };
      trace.partial11 = { doneCount: partial11.doneCount, total: partial11.total, title: partial11.title };
      trace.futureUntouched = futureCheck.rawAfter === futureRaw && futureCheck.locked;
      await writeTrace(t, 'w4-b13-known-stars-' + t.viewport, trace);
    },
  },
];
