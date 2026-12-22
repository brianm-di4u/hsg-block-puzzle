// Wave 3 (S3-07): recent scores, biggest clear and longest game ride in save version 1 with defaults merged on load.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
const html = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const core = html.split('// SAVE MERGE CORE (portable regression extracts this same function)')[1]?.split('// END SAVE MERGE CORE')[0];
const def = /function defaultSave\(\) \{[\s\S]*?\n\}\n/.exec(html)[0];
const { createSaveStore, defaultSave } = new Function(def + core + '\nreturn { createSaveStore, defaultSave };')();
const copy = value => JSON.parse(JSON.stringify(value));
function rig(initial = null) {
  let raw = initial === null ? null : JSON.stringify(initial), c = 0;
  const storage = { getItem: () => raw, setItem: v => { raw = v; } };
  return { get saved() { return JSON.parse(raw); }, tab: () => createSaveStore(storage, defaultSave, () => 'r' + (++c)) };
}

test('an older save without the new stats loads with every old stat intact and empty history', () => {
  const old = copy(defaultSave()); old.stats = { games: 20, lines: 100, bestHeat: 9, springs: 12 };
  const store = rig(old).tab(); store.load();
  assert.equal(store.value.stats.games, 20); assert.equal(store.value.stats.bestHeat, 9);
  assert.equal(store.value.stats.longest, 0); assert.equal(store.value.stats.bestCombo, 0);
  assert.deepEqual(store.value.stats.recent, { classic: [], springs: [], daily: [] });
});

test('run-owned results survive late rivals, withdrawal and eviction without matching by value', () => {
  const op = (id, score) => ({ id, mode:'classic', diff:'standard', score, finish:'attempt-'+id+'-'+score,
    lines:3, springs:0, boiled:0, ledger:{ games:0, lines:0, springs:0, boiled:0 } });
  const credit = (client, result) => { client.stageResult(result); assert.ok(client.persist().ok); };
  for (const score of [800,900,1000]) for (const late of [false,true]) {
    const save = defaultSave(); save.best.classic = 100;
    const store = rig(save), a = store.tab(), b = store.tab();
    a.load(); if (!late) b.load();
    const first = op('run-a',900);
    credit(a,first);
    if (late) b.load();
    credit(b,op('run-b',score));
    credit(a,{ ...first, withdraw:true });
    assert.equal(store.saved.best.classic, score);
    credit(a,op('run-a',600));
    assert.equal(store.saved.best.classic, score);
    assert.deepEqual(store.saved.stats.recent.classic, [600,score]);
    assert.equal(store.saved.stats.games, 2);
    assert.equal(store.saved.stats.lines, 6);
    for (let i=101;i<=110;i++) credit(b,op('other-'+i,i));
    credit(a,{...op('run-a',600),withdraw:true});
    credit(a,op('run-a',610));
    assert.deepEqual(store.saved.stats.recent.classic, [101,102,103,104,105,106,107,108,109,110]);
    assert.equal(store.saved.stats.games,12);
    assert.equal(store.saved.best.classic,score);
  }
});
test('a resumed 900 ending at 845 owns only its original Daily or Master row, including offline', () => {
  for (const mode of ['daily','springs']) for (const offline of [false,true]) for (const aged of [false,true]) {
    const store = rig(defaultSave()), a = store.tab(), b = offline ? a : store.tab();
    a.load(); b.load();
    const diff = mode === 'daily' ? 'standard' : 'master';
    const finish = (client,id,score,withdraw=false) => {
      client.stageResult({id,mode,diff,daily:'2026-12-12',score,finish:id+'-'+score,withdraw,
        lines:0,springs:0,boiled:0,ledger:{games:id==='a' && score===845 ? 1 : 0}});
      if (!offline) assert.ok(client.persist().ok);
    };
    finish(a,'a',900);
    finish(a,'a',900,true);
    const rivals = aged ? Array.from({length:10},(_,i)=>901+i) : [901,900];
    rivals.forEach((score,i)=>finish(b,'b'+i,score));
    const list = s => mode==='daily' ? s.stats.recent.daily : s.stats.recentDiff.master.springs;
    const before = offline ? a.value : store.saved;
    const owners = [...before.recentOwners[mode+':'+diff]];
    assert.deepEqual(list(before),[900,...rivals].slice(-10));
    finish(a,'a',845);
    const after = offline ? a.value : store.tab().load();
    assert.deepEqual(list(after),aged ? rivals : [845,901,900]);
    assert.deepEqual(after.recentOwners[mode+':'+diff],owners);
    assert.equal(after.stats.games,1+rivals.length);
  }
});

test('damaged history falls back to empty and keeps at most the last ten numbers', () => {
  const bad = copy(defaultSave());
  bad.stats.recent = { classic: [1, 2, 'x', null, 3, -4, 5, 6, 7, 8, 9, 10, 11, 12, 13], springs: 'no', daily: { a: 1 }, extra: [1] };
  bad.stats.longest = 'many'; bad.stats.bestCombo = -2;
  const store = rig(bad).tab(); store.load();
  assert.deepEqual(store.value.stats.recent.classic, [3, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  assert.deepEqual(store.value.stats.recent.springs, []); assert.deepEqual(store.value.stats.recent.daily, []);
  assert.equal(Object.hasOwn(store.value.stats.recent, 'extra'), false);
  assert.equal(store.value.stats.longest, 0); assert.equal(store.value.stats.bestCombo, 0);
});
test('two tabs each finishing a game keep both scores, and the biggest clear and longest game are the maxima', () => {
  const r = rig(), a = r.tab(), b = r.tab(); a.load(); b.load();
  a.value.stats.recent.classic.push(100); a.value.stats.bestCombo = 3; a.value.stats.longest = 40; a.persist();
  b.value.stats.recent.classic.push(250); b.value.stats.bestCombo = 2; b.value.stats.longest = 55; b.persist();
  assert.deepEqual(r.saved.stats.recent.classic, [100, 250]);
  assert.equal(r.saved.stats.bestCombo, 3); assert.equal(r.saved.stats.longest, 55);
});
test('a tab that rereads does not add the same score twice, and the list stays at ten', () => {
  const r = rig(), a = r.tab(); a.load();
  for (let i = 1; i <= 12; i++) { a.value.stats.recent.daily = [...a.value.stats.recent.daily, i * 10].slice(-10); a.persist(); a.persist(); }
  assert.deepEqual(r.saved.stats.recent.daily, [30, 40, 50, 60, 70, 80, 90, 100, 110, 120]);
});

// Wave 3 (S3-04): a best per difficulty beside the old Standard slots.
test('an older save without difficulty bests loads with them at zero and the old bests untouched', () => {
  const old = copy(defaultSave()); old.best = { classic: 1234, springs: 55, daily: { '2026-11-01': 300 } }; delete old.settings.difficulty;
  const store = rig(old).tab(); store.load();
  assert.equal(store.value.best.classic, 1234); assert.equal(store.value.best.springs, 55);
  assert.deepEqual(store.value.best.diff, { relaxed: { classic: 0, springs: 0 }, master: { classic: 0, springs: 0 } });
  assert.equal(store.value.settings.difficulty, 'standard');
});
test('damaged difficulty bests fall back to zero one by one', () => {
  const bad = copy(defaultSave());
  bad.best.diff = { relaxed: { classic: 'x', springs: 90 }, master: 'no', extra: { classic: 5 } };
  const store = rig(bad).tab(); store.load();
  assert.deepEqual(store.value.best.diff, { relaxed: { classic: 0, springs: 90 }, master: { classic: 0, springs: 0 } });
});
test('two tabs each setting a Master best keep the higher, and a lower score never lowers it', () => {
  const r = rig(), a = r.tab(), b = r.tab(); a.load(); b.load();
  a.value.best.diff.master.classic = 500; a.persist();
  b.value.best.diff.master.classic = 300; b.value.best.diff.relaxed.springs = 80; b.persist();
  assert.equal(r.saved.best.diff.master.classic, 500); assert.equal(r.saved.best.diff.relaxed.springs, 80);
});

// Wave 4 (W6-S3-08 / W6-S4-07): per-difficulty recent history and legacy boolean patterns migration.
test('recentDiff normalizes damaged entries, keeps Relaxed/Master separate from Standard, and merges across tabs', () => {
  const bad = copy(defaultSave());
  bad.stats.recentDiff = { relaxed: { classic: [100, 'x', -5, 200], springs: 'bad' }, master: null, extra: { classic: [9] } };
  const s = rig(bad).tab(); s.load();
  assert.deepEqual(s.value.stats.recentDiff, { relaxed: { classic: [100, 200], springs: [] }, master: { classic: [], springs: [] } });
  const r = rig(), a = r.tab(), b = r.tab(); a.load(); b.load();
  a.value.stats.recent.classic.push(300); a.value.stats.recentDiff.relaxed.classic.push(900); a.persist();
  b.value.stats.recentDiff.relaxed.classic.push(950); b.value.stats.recentDiff.master.classic.push(150); b.persist();
  assert.deepEqual(r.saved.stats.recent.classic, [300]);
  assert.deepEqual(r.saved.stats.recentDiff.relaxed.classic, [900, 950]);
  assert.deepEqual(r.saved.stats.recentDiff.master.classic, [150]);
});

test('legacy boolean settings.patterns migrates cleanly to 3-state relief/high/off', () => {
  const oldOn = copy(defaultSave()); oldOn.settings.patterns = true;
  const oldOff = copy(defaultSave()); oldOff.settings.patterns = false;
  const hi = copy(defaultSave()); hi.settings.patterns = 'high';
  const bad = copy(defaultSave()); bad.settings.patterns = 'invalid';
  assert.equal(rig(oldOn).tab().load().settings.patterns, 'relief');
  assert.equal(rig(oldOff).tab().load().settings.patterns, 'off');
  assert.equal(rig(hi).tab().load().settings.patterns, 'high');
  assert.equal(rig(bad).tab().load().settings.patterns, 'relief');
});

// Wave 3 (W6-P-N01): duplicated resumed run across two tabs credits once, keeps stronger score across Undo, and credits extra progress & distinct runs once.
test('duplicated resumed run credits once across tabs, preserves stronger finish across Undo, and credits additional lines and separate runs once', () => {
  for (const mode of ['daily', 'classic']) {
    const init = defaultSave();
    init.stats.lines = 20;
    const store = rig(init), a = store.tab(), b = store.tab();
    a.load(); b.load();
    const mkOp = (id, finish, score, lines, withdraw = false) => ({
      id, finish, mode, diff: 'standard', daily: mode === 'daily' ? '2026-12-12' : null,
      score, lines, springs: 0, boiled: 0, withdraw,
      ledger: { games: 0, lines: 0, springs: 0, boiled: 0 },
    });
    const bestOf = s => mode === 'daily' ? (s.best.daily['2026-12-12'] || 0) : s.best.classic;
    // Tab A finishes resumed run-1 with 7 lines, score 620.
    const opA = mkOp('run-1', 'fin-a1', 620, 7);
    a.stageResult(opA);
    const resA = a.persist();
    assert.equal(resA.ok, true);
    assert.deepEqual([resA.delta.before.lines, resA.delta.after.lines], [20, 27]);
    assert.equal(store.saved.stats.games, 1);
    assert.equal(bestOf(store.saved), 620);

    // Stale Tab B finishes same resumed run-1 lower (6 lines, score 480) -> no duplicate count, 620 survives, delta lines = 27->27.
    const opB = mkOp('run-1', 'fin-b1', 480, 6);
    b.stageResult(opB);
    const resB = b.persist();
    assert.equal(resB.ok, true);
    assert.deepEqual([resB.delta.before.lines, resB.delta.after.lines], [27, 27]);
    assert.equal(store.saved.stats.games, 1);
    assert.equal(store.saved.stats.lines, 27);
    assert.equal(bestOf(store.saved), 620);
    assert.deepEqual(store.saved.stats.recent[mode], [620]);

    // Tab B withdraws fin-b1 -> Tab A's unretracted 620 survives.
    b.stageResult({ ...opB, withdraw: true });
    assert.equal(b.persist().ok, true);
    assert.equal(bestOf(store.saved), 620);
    assert.deepEqual(store.saved.stats.recent[mode], [620]);

    // Tab B plays further (+3 legitimate lines => 10 total, score 750) -> only +3 lines added, games still 1, best -> 750.
    const opB2 = mkOp('run-1', 'fin-b2', 750, 10);
    b.stageResult(opB2);
    const resB2 = b.persist();
    assert.deepEqual([resB2.delta.before.lines, resB2.delta.after.lines], [27, 30]);
    assert.equal(store.saved.stats.games, 1);
    assert.equal(bestOf(store.saved), 750);
    assert.deepEqual(store.saved.stats.recent[mode], [750]);

    // Tab B withdraws fin-b2 -> reverts to Tab A's still-active 620 (not 0).
    b.stageResult({ ...opB2, withdraw: true });
    assert.equal(b.persist().ok, true);
    assert.equal(bestOf(store.saved), 620);
    assert.deepEqual(store.saved.stats.recent[mode], [620]);

    // Distinct new run-2 (4 lines, score 500) -> +1 game (2), +4 lines (34), best stays 620, recent [620, 500].
    a.stageResult(mkOp('run-2', 'fin-a2', 500, 4));
    const resSep = a.persist();
    assert.deepEqual([resSep.delta.before.lines, resSep.delta.after.lines], [30, 34]);
    assert.equal(store.saved.stats.games, 2);
    assert.equal(store.saved.stats.lines, 34);
    assert.equal(bestOf(store.saved), 620);
    assert.deepEqual(store.saved.stats.recent[mode], [620, 500]);
  }
});

// Wave 5 (W6-S3-04): v1-compatible monotonic SAVE.daily.pure defaults, validation, 120-day cap, and cross-tab union merge.
test('SAVE.daily.pure defaults to [] on older v1 saves, validates calendar ISO dates, caps at 120, and merges via set union across tabs', () => {
  const old = copy(defaultSave());
  delete old.daily.pure;
  const loadedOld = rig(old).tab().load();
  assert.deepEqual(loadedOld.daily.pure, []);

  const bad = copy(defaultSave());
  bad.daily.pure = ['2026-12-10', '2026-02-31', 'invalid', 42, '2026-12-10', '2026-12-08'];
  const loadedBad = rig(bad).tab().load();
  assert.deepEqual(loadedBad.daily.pure, ['2026-12-08', '2026-12-10']);

  const r = rig(), a = r.tab(), b = r.tab();
  a.load(); b.load();
  a.value.daily.played.push('2026-12-10'); a.value.daily.pure.push('2026-12-10'); a.persist();
  b.value.daily.played.push('2026-12-11'); b.value.daily.pure.push('2026-12-11'); b.persist();
  assert.deepEqual(r.saved.daily.pure, ['2026-12-10', '2026-12-11']);

  // Cap at latest 120 valid calendar ISO dates.
  const rCap = rig(), tabCap = rCap.tab();
  tabCap.load();
  const many = [];
  for (let i = 0; i < 150; i++) {
    const dt = new Date(Date.UTC(2026, 0, 1 + i));
    many.push(dt.toISOString().slice(0, 10));
  }
  tabCap.value.daily.pure = many;
  tabCap.persist();
  assert.equal(rCap.saved.daily.pure.length, 120);
  assert.equal(rCap.saved.daily.pure[0], many[30]);
  assert.equal(rCap.saved.daily.pure.at(-1), many.at(-1));
});

// Wave 6 (W6-S3-01): SAVE.best.springsWin distinguishes 47/47 Springs victories from incomplete runs without altering legacy SAVE.best.springs.
test('SAVE.best.springsWin defaults cleanly on older saves, updates only on won:true Springs finishes, and merges monotonically across tabs', () => {
  const old = copy(defaultSave());
  delete old.best.springsWin;
  old.best.springs = 4200;
  const loadedOld = rig(old).tab().load();
  assert.equal(loadedOld.best.springs, 4200);
  assert.deepEqual(loadedOld.best.springsWin, { relaxed: 0, standard: 0, master: 0 });

  const bad = copy(defaultSave());
  bad.best.springsWin = { relaxed: -5, standard: 'oops', master: 9100, extra: 123 };
  const loadedBad = rig(bad).tab().load();
  assert.deepEqual(loadedBad.best.springsWin, { relaxed: 0, standard: 0, master: 9100 });

  const r = rig(), a = r.tab(), b = r.tab();
  a.load(); b.load();
  // Incomplete 46/47 Springs loss updates SAVE.best.springs but leaves SAVE.best.springsWin at 0.
  a.stageResult({ id: 'sp-loss', finish: 'f-loss', mode: 'springs', diff: 'standard', daily: null, score: 8200, won: false, lines: 20, springs: 46, boiled: 1, ledger: { games: 0, lines: 0, springs: 0, boiled: 0 } });
  a.persist();
  assert.equal(r.saved.best.springs, 8200);
  assert.equal(r.saved.best.springsWin.standard, 0);

  // 47/47 Springs victories in two tabs merge monotonically per difficulty.
  a.stageResult({ id: 'sp-win-std', finish: 'f-win-1', mode: 'springs', diff: 'standard', daily: null, score: 11200, won: true, lines: 30, springs: 47, boiled: 1, ledger: { games: 0, lines: 0, springs: 0, boiled: 0 } });
  a.persist();
  b.stageResult({ id: 'sp-win-mas', finish: 'f-win-2', mode: 'springs', diff: 'master', daily: null, score: 12400, won: true, lines: 32, springs: 47, boiled: 1, ledger: { games: 0, lines: 0, springs: 0, boiled: 0 } });
  b.persist();
  assert.equal(r.saved.best.springs, 11200);
  assert.equal(r.saved.best.springsWin.standard, 11200);
  assert.equal(r.saved.best.springsWin.master, 12400);
  assert.equal(r.saved.best.springsWin.relaxed, 0);
});
