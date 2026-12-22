// WF-7 Wave 6 Batch W6-B07 — W6-S6-02:
// (1) audioRender('mix:<era>') includes live foreground boil (+0.34 s) and ventSpawn (+0.14 s)
//     alongside the existing climax burst with peak < 0.89 and 0 clipped samples at 100% sliders,
//     while legacy audioList().cues stays locked at 20 and allCues at 28 (CD-WF4-05 / CD-WF6-19).
// (2) shared/test-harness/run.mjs supports bounded parallel workers (--workers N) while isolating
//     perf/timing tests serially, and tests/perf.test.mjs provides a CI-active CDP threadTicks guard
//     not skipped by tests/ci-skip.json.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export const tests = [
  {
    name: 'W6-S6-02 (w6_s6_02_mix_climax_includes_boil_and_ventspawn): all 7 era climax mixes dispatch boil (+0.34s) & ventSpawn (+0.14s) at <0.89 peak and 0 clips while preserving 20 legacy / 28 total cues',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const list = await t.game('audioList');
      t.equal(list.cues.length, 20, 'legacy audioList().cues remains locked at 20 entries (CD-WF4-05 / CD-WF6-19)');
      t.equal(list.allCues.length, 28, 'audioList().allCues remains at 28 active branches');
      t.equal(list.cueInventory.length, 28, 'audioList().cueInventory remains at 28 entries');
      t.equal(list.mix.length, 7, 'all 7 eras exposed in audioList().mix');

      const results = await p.evaluate(async (eras) => {
        const origCueAt = cueAt;
        const out = {};
        for (const id of eras) {
          const calls = [];
          cueAt = function (name, o, at, jit) {
            calls.push({ name, at: +Number(at).toFixed(4) });
            return origCueAt.call(this, name, o, at, jit);
          };
          try {
            const r = await window.__game.audioRender('mix:' + id, 12, false, { volume: 1, musicVol: 1, ambVol: 1 });
            // Burst anchors start at t = 2, 5, 8 for seconds = 12 (t < seconds - 2, step 3)
            const burstTs = [2, 5, 8];
            const hasOffset = (cueName, off) =>
              burstTs.every(bt => calls.some(c => c.name === cueName && Math.abs(c.at - (bt + off)) < 0.002));
            out[id] = {
              peak: r.peak,
              rmsDb: r.rmsDb,
              clipped: r.clipped,
              hasBoil: hasOffset('boil', 0.34),
              hasVentSpawn: hasOffset('ventSpawn', 0.14),
              hasPlace: hasOffset('place', 0),
              hasClear: hasOffset('clear', 0.04),
              hasVent: hasOffset('vent', 0.14),
              hasTufa: hasOffset('tufa', 0.14),
              hasHeat: hasOffset('heat', 0.28),
              hasBonus: hasOffset('bonus', 0.28),
              hasEra: hasOffset('era', 0.48),
              hasAch: hasOffset('ach', 0.48),
              boilTimes: calls.filter(c => c.name === 'boil').map(c => c.at),
              ventSpawnTimes: calls.filter(c => c.name === 'ventSpawn').map(c => c.at),
              climaxCues: r.built && Array.isArray(r.built.climaxCues) ? r.built.climaxCues : null,
            };
          } finally {
            cueAt = origCueAt;
          }
        }
        return out;
      }, list.mix);

      for (const id of list.mix) {
        const r = results[id];
        t.expect(r.hasBoil, `mix:${id} dispatches boil at +0.34 s in every climax burst (got ${JSON.stringify(r.boilTimes)})`);
        t.expect(r.hasVentSpawn, `mix:${id} dispatches ventSpawn at +0.14 s in every climax burst (got ${JSON.stringify(r.ventSpawnTimes)})`);
        t.expect(r.hasPlace && r.hasClear && r.hasVent && r.hasTufa && r.hasHeat && r.hasBonus && r.hasEra && r.hasAch,
          `mix:${id} retains all 8 existing climax burst cues alongside boil & ventSpawn`);
        t.expect(Array.isArray(r.climaxCues) && r.climaxCues.some(c => c.name === 'boil' && c.offset === 0.34) &&
          r.climaxCues.some(c => c.name === 'ventSpawn' && c.offset === 0.14),
          `mix:${id} built.climaxCues metadata records boil (+0.34s) and ventSpawn (+0.14s)`);
        t.expect(r.peak > 0 && r.peak < 0.89, `mix:${id} full-volume 100% peak ${r.peak} < 0.89`);
        t.equal(r.clipped, 0, `mix:${id} has 0 clipped samples at 100% all sliders`);
      }
      t.log('mix 100% peaks: ' + list.mix.map(id => `${id}=${results[id].peak}`).join(', '));
    },
  },
  {
    name: 'W6-S6-02 (w6_s6_02_parallel_suite_and_ci_threadticks): harness exports bounded --workers serial isolation and CI keeps CDP threadTicks guard active beside ci-skip.json',
    node: true,
    async run(t) {
      const runPath = path.join(REPO_ROOT, 'shared', 'test-harness', 'run.mjs');
      const runSrc = fs.readFileSync(runPath, 'utf8');
      const perfSrc = fs.readFileSync(path.join(REPO_ROOT, 'tests', 'perf.test.mjs'), 'utf8');
      const ciSkip = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'tests', 'ci-skip.json'), 'utf8'));
      const pkg = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'package.json'), 'utf8'));

      // Inspect run.mjs exports in a clean child Node process (avoids circular top-level-await deadlock when run via run.mjs).
      const probeScript = `
        import * as mod from ${JSON.stringify(pathToFileURL(runPath).href)};
        const out = {
          hasIsSerialTest: typeof mod.isSerialTest === 'function',
          maxWorkers: mod.MAX_WORKERS ?? null,
          checks: typeof mod.isSerialTest === 'function' ? {
            perf: mod.isSerialTest({ file: 'perf.test.mjs', name: 'performance' }),
            boot: mod.isSerialTest({ file: 'boot.test.mjs', name: 'title screen' }),
            idle: mod.isSerialTest({ file: 'w4-b04-idle-wake.test.mjs', name: 'idle wake' }),
            turnCancel: mod.isSerialTest({ file: 'w3-b08-turn-cancel.test.mjs', name: 'turn cancel' }),
            heat: mod.isSerialTest({ file: 'w1-b07-heat.test.mjs', name: 'heat' }),
            artPack: mod.isSerialTest({ file: 'w4-b04-art-pack.test.mjs', name: 'art pack' }),
            fracturePacing: mod.isSerialTest({ file: 'w3-b11-fracture-origin.test.mjs', name: '4x CPU drag/clear <10ms, ordinary frame pacing >=55fps' }),
            eraHarmony: mod.isSerialTest({ file: 'w3-b03-era-harmony.test.mjs', name: 'quantization boundary' }),
            terminalMusic: mod.isSerialTest({ file: 'w3-b03-terminal-music.test.mjs', name: 'terminal music' }),
            explicitSerial: mod.isSerialTest({ file: 'any.test.mjs', name: 'custom', serial: true }),
            rules: mod.isSerialTest({ file: 'rules.test.mjs', name: 'clears and scoring' }),
            modes: mod.isSerialTest({ file: 'modes.test.mjs', name: 'daily determinism' }),
            setstate: mod.isSerialTest({ file: 'w6-b07-setstate-awards.test.mjs', name: 'W6-S1-07' }),
          } : null,
        };
        console.log(JSON.stringify(out));
      `;
      const probe = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', probeScript], { encoding: 'utf8' }).trim());

      t.equal(probe.hasIsSerialTest, true, 'shared/test-harness/run.mjs exports isSerialTest()');
      t.expect(Number.isInteger(probe.maxWorkers) && probe.maxWorkers >= 2 && probe.maxWorkers <= 8,
        `shared/test-harness/run.mjs exports bounded MAX_WORKERS in [2, 8] (got ${probe.maxWorkers})`);
      t.expect(/--workers/.test(runSrc) && /HSG_WORKERS/.test(runSrc),
        'shared/test-harness/run.mjs parses --workers CLI option and HSG_WORKERS env');
      t.expect(typeof pkg.scripts['test:parallel'] === 'string' && /--workers/.test(pkg.scripts['test:parallel']),
        'package.json provides test:parallel script using --workers');

      if (probe.checks) {
        // Perf, timing, idle, and explicit serial tests stay strictly serial.
        t.equal(probe.checks.perf, true, 'perf.test.mjs isolated serially');
        t.equal(probe.checks.boot, true, 'boot.test.mjs (loadMs) isolated serially');
        t.equal(probe.checks.idle, true, 'idle-wake isolated serially');
        t.equal(probe.checks.turnCancel, true, 'turn-cancel isolated serially');
        t.equal(probe.checks.heat, true, 'w1-b07-heat isolated serially');
        t.equal(probe.checks.artPack, true, 'art-pack isolated serially');
        t.equal(probe.checks.fracturePacing, true, '4x CPU / 55fps / frame pacing isolated serially');
        t.equal(probe.checks.eraHarmony, true, 'era-harmony quantization boundary isolated serially');
        t.equal(probe.checks.terminalMusic, true, 'terminal-music audio clock isolated serially');
        t.equal(probe.checks.explicitSerial, true, 'explicit serial:true isolated serially');
        // Standard functional browser tests are eligible for parallel workers.
        t.equal(probe.checks.rules, false, 'rules.test.mjs runs in parallel');
        t.equal(probe.checks.modes, false, 'modes.test.mjs runs in parallel');
        t.equal(probe.checks.setstate, false, 'w6-b07-setstate-awards runs in parallel');
      }

      // CI skip & active CDP threadTicks guard parity
      const ciGuardNameMatch = perfSrc.match(/name:\s*['"](W6-S6-02[^'"]*CDP threadTicks[^'"]*)['"]/);
      t.expect(!!ciGuardNameMatch, 'tests/perf.test.mjs defines CI-active W6-S6-02 CDP threadTicks guard');
      if (ciGuardNameMatch) {
        const guardName = ciGuardNameMatch[1];
        const skippedByCi = ciSkip.some(entry => guardName.includes(entry.test));
        t.equal(skippedByCi, false, `CI-active guard "${guardName}" is NOT skipped by tests/ci-skip.json`);
      }
      t.expect(ciSkip.some(entry => entry.test === 'W6-S6-01 4x-CPU mobile frame budget'),
        'tests/ci-skip.json retains existing 4x-CPU runner-sensitive skip entry');
    },
  },
];
