// W5-B09 / W6-S6-03 (absorbs W6-S1-07): GitHub Actions CI gates npm run check:file,
// and canonical repository docs (README.md, PRD.md, MECHANICS.md, REPORT.md) match
// live index.html and package.json runtime facts with zero contradictions.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readRepo(rel) {
  return fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
}

function listTrackedTextFiles() {
  const extRe = /\.(md|html|mjs|js|py|json|yml|yaml|txt)$/i;
  if (fs.existsSync(path.join(REPO_ROOT, '.git'))) {
    const out = execFileSync('git', ['ls-files'], { cwd: REPO_ROOT, encoding: 'utf8' });
    return out.split(/\r?\n/).map(s => s.trim()).filter(s => s && extRe.test(s) && fs.existsSync(path.join(REPO_ROOT, s)));
  }
  const found = [];
  const walk = (relDir) => {
    const abs = relDir ? path.join(REPO_ROOT, relDir) : REPO_ROOT;
    for (const ent of fs.readdirSync(abs, { withFileTypes: true })) {
      if (ent.name === 'node_modules' || ent.name === '.git' || ent.name === 'screenshots') continue;
      const rel = relDir ? `${relDir}/${ent.name}` : ent.name;
      if (ent.isDirectory()) walk(rel);
      else if (extRe.test(ent.name)) found.push(rel);
    }
  };
  walk('');
  return found.sort();
}

// Encoded patterns so this audit test itself contains zero prohibited third-party product/studio strings verbatim.
const BANNED_NAME_RES = [
  'XGJCbG9ja3Vkb2t1XGI=',
  'XGJXb29kb2t1XGI=',
  'XGJCbG9ja1xzK0JsYXN0IT8=',
  'XGIxMDEwIQ==',
  'XGJUZXRyaXMoPzpccytFZmZlY3QpP1xi',
  'XChTdGVhbVwp',
  'XGJTdXBlcmdpYW50XGI=',
  'XGJOaW50ZW5kb1xi',
  'XGJFYXN5YnJhaW5cYg==',
  'XGJUcmlwbGVkb3RcYg==',
  'XGJIdW5ncnlccytTdHVkaW9cYg==',
  'XGJHcmFtXHMrR2FtZXNcYg==',
  'XGJQbGF5cml4XGI=',
  'XGJaeW5nYVxi',
  'XGJSb3Zpb1xi',
  'XGJQb3BDYXBcYg==',
  'XGJNb251bWVudFxzK1ZhbGxleVxi',
  'XGJDYW5keVxzK0NydXNoXGI=',
  'XGJUd29ccytEb3RzXGI=',
  'XGJCZWpld2VsZWRcYg==',
  'XGJMdW1pbmVzXGI=',
  'XGJEcm9wN1xi',
  'XGJUaHJlZXMh',
  'XGJXb3JkbGVcYg==',
  'XGJQdXlvXHMrUHV5b1xi',
  'XGJEclwuXHMrTWFyaW9cYg==',
  'XGJaZWxkYVxi',
  'XGJIYWRlc1xi',
].map(b64 => new RegExp(Buffer.from(b64, 'base64').toString('utf8'), 'i'));

export const tests = [
  {
    name: 'W6-S6-03 GitHub Actions CI gates npm run check:file inside the required suite job and canonical docs drop obsolete strings',
    node: true,
    async run(t) {
      const workflow = readRepo('.github/workflows/test.yml');
      const pkg = JSON.parse(readRepo('package.json'));

      t.equal(pkg.scripts['check:file'], 'node tools/check-file-url.mjs', 'package.json defines check:file script');
      t.expect(fs.existsSync(path.join(REPO_ROOT, 'tools', 'check-file-url.mjs')), 'tools/check-file-url.mjs exists');

      // Workflow triggers & required gate structure
      t.expect(/^\s*pull_request:/m.test(workflow) && /branches:\s*\[main\]/.test(workflow), 'CI runs on pull_request and push to main');
      t.expect(/needs:\s*suite/.test(workflow) && /needs\.suite\.result.*success/.test(workflow), 'required test job gates on suite job success');

      // npm run check:file runs inside the suite job after Playwright Chromium installation
      const installIdx = workflow.indexOf('playwright install');
      const checkFileIdx = workflow.search(/run:\s*npm run check:file/);
      const gateJobIdx = workflow.search(/^\s{2}test:\s*$/m);
      t.expect(installIdx > 0, 'suite job installs Playwright Chromium');
      t.expect(checkFileIdx > installIdx, 'suite job runs npm run check:file after Playwright Chromium installation');
      t.expect(gateJobIdx < 0 || checkFileIdx < gateJobIdx, 'npm run check:file runs inside suite before the final gate job');

      // No obsolete strings across canonical docs
      const docs = {
        'PRD.md': readRepo('PRD.md'),
        'MECHANICS.md': readRepo('MECHANICS.md'),
        'REPORT.md': readRepo('REPORT.md'),
        'README.md': readRepo('README.md'),
      };
      for (const [name, text] of Object.entries(docs)) {
        t.expect(!/hs-thermal-blocks-run-v1/.test(text), `${name} must not contain stale key hs-thermal-blocks-run-v1`);
        t.expect(!/no context-loss handling/i.test(text), `${name} must not claim 2D caches have no context-loss handling`);
        t.expect(!/bundles `src\/`|bundles src\//i.test(text), `${name} must not claim inline.mjs bundles src/`);
        t.expect(!/ignores the setting/i.test(text), `${name} must not claim canvas text ignores Large Text`);
        t.expect(!/out of scope:\s*no network/i.test(text), `${name} must not claim hosted sharing is out of scope due to no network`);
        t.expect(!/^Online leaderboards or sharing;/im.test(text), `${name} must not flatly declare online leaderboards/sharing out of scope`);
      }
    },
  },
  {
    name: 'W6-S6-03 canonical repo docs match live index.html and package.json runtime facts',
    node: true,
    async run(t) {
      const html = readRepo('index.html');
      const htmlBytes = fs.statSync(path.join(REPO_ROOT, 'index.html')).size;
      const htmlLines = html.split(/\r?\n/).length;
      const pkg = JSON.parse(readRepo('package.json'));

      const storeKey = html.match(/const\s+STORE_KEY\s*=\s*['"]([^'"]+)['"]/)?.[1];
      const runKey = html.match(/const\s+RUN_KEY\s*=\s*['"]([^'"]+)['"]/)?.[1];
      const scoreChannel = html.match(/const\s+SCORE_CHANNEL\s*=\s*['"]([^'"]+)['"]/)?.[1];
      const surfaceBindSites = [...html.matchAll(/bind2dSurface\([^,]+,\s*'([^']+)'/g)].map(m => m[1]);
      const canvasBigTextUses = [...html.matchAll(/SAVE\.settings\.bigText/g)].length;

      t.equal(storeKey, 'hs-thermal-blocks-v1', 'live STORE_KEY extracted from index.html');
      t.equal(runKey, 'hs-thermal-blocks-v1-run', 'live RUN_KEY extracted from index.html');
      t.equal(scoreChannel, 'hsg-scores-v1', 'live SCORE_CHANNEL extracted from index.html');
      t.expect(surfaceBindSites.length >= 10, `live index.html binds SURFACE_2D across ${surfaceBindSites.length} surface kinds`);
      t.expect(canvasBigTextUses >= 10, `live index.html reads SAVE.settings.bigText across ${canvasBigTextUses} canvas/layout sites`);
      t.equal(fs.existsSync(path.join(REPO_ROOT, 'src')), false, 'repo has no src/ folder (single-file hand-edited index.html)');
      t.equal('build' in pkg.scripts, false, 'package.json has no src/ build script');

      const readme = readRepo('README.md');
      const prd = readRepo('PRD.md');
      const mech = readRepo('MECHANICS.md');
      const report = readRepo('REPORT.md');

      // 1. Storage keys parity
      t.expect(prd.includes(storeKey) && prd.includes(runKey), `PRD.md documents live ${storeKey} and ${runKey}`);
      t.expect(mech.includes(storeKey) && mech.includes(runKey), `MECHANICS.md documents live ${storeKey} and ${runKey}`);

      // 2. 2D context-loss recovery parity
      t.expect(/SURFACE_2D/.test(report) && /contextlost/.test(report) && /contextrestored/.test(report),
        'REPORT.md documents SURFACE_2D 2D contextlost/contextrestored recovery');
      t.expect(/SURFACE_2D/.test(mech), 'MECHANICS.md documents SURFACE_2D 2D context-loss recovery');

      // 3. Optional hosted portal bridge parity
      t.expect(prd.includes(scoreChannel) && /opt-in|optional/i.test(prd),
        'PRD.md documents optional opt-in hsg-scores-v1 hosted portal bridge');
      t.expect(mech.includes(scoreChannel),
        'MECHANICS.md documents optional hsg-scores-v1 hosted portal bridge');
      t.expect(report.includes(scoreChannel),
        'REPORT.md documents optional hsg-scores-v1 hosted portal bridge');

      // 4. Canvas bigText scaling parity
      t.expect(/Large[- ]text[\s\S]{0,160}bigText[\s\S]{0,160}canvas/i.test(prd),
        'PRD.md documents Large Text (bigText) scaling both DOM and canvas typography');
      t.expect(/Large text[\s\S]{0,120}bigText[\s\S]{0,160}canvas/i.test(report),
        'REPORT.md documents canvas bigText scaling');

      // 5. Monolith workflow, inline.mjs status, package.json commands, and current index.html size/line count
      t.expect(/no `src\/`|no src\/|edited directly|maintained directly/i.test(readme),
        'README.md clarifies index.html is edited directly without a src/ build step');
      t.expect(/inline\.mjs/.test(readme) && /unused|not used/i.test(readme),
        'README.md accurately describes shared/tools/inline.mjs as an unused vendored collection utility');
      t.expect(/npm run check:file/.test(readme) && /npm run test:save/.test(readme),
        'README.md documents npm run check:file and npm run test:save');

      // REPORT.md reflects current index.html size/line scale (within +/- 50 KB / 1,000 lines of live file)
      const kbLive = Math.round(htmlBytes / 1024);
      const reportKbMatch = report.match(/Current shipped `index\.html`[^\n]*?~?([\d,]+)\s*KB[^\n]*?~?([\d,]+)\s*lines/i);
      t.expect(!!reportKbMatch, 'REPORT.md includes reconciled Current shipped index.html size and line count');
      if (reportKbMatch) {
        const docKb = parseInt(reportKbMatch[1].replace(/,/g, ''), 10);
        const docLines = parseInt(reportKbMatch[2].replace(/,/g, ''), 10);
        t.expect(Math.abs(docKb - kbLive) <= 50, `REPORT.md current KB (${docKb}) matches live index.html (${kbLive} KB) within 50 KB`);
        t.expect(Math.abs(docLines - htmlLines) <= 1000, `REPORT.md current lines (${docLines}) matches live index.html (${htmlLines}) within 1,000 lines`);
      }

      // 6. Tufa variants consistency across docs
      t.expect(!/3 un-rotated Tufa variants/i.test(mech), 'MECHANICS.md does not contradict 4 un-rotated Tufa variants');
    },
  },
  {
    name: 'W6-S6-05 (w6_s6_05_doc_parity_and_naming_audit): zero commercial game or studio names appear in tracked repository docs, code, comments, or tests',
    node: true,
    async run(t) {
      const files = listTrackedTextFiles();
      t.expect(files.length >= 20, `scanned ${files.length} tracked repository text files`);
      const hits = [];
      for (const rel of files) {
        const text = readRepo(rel);
        const lines = text.split(/\r?\n/);
        for (let i = 0; i < lines.length; i++) {
          const line = lines[i];
          for (const re of BANNED_NAME_RES) {
            const m = line.match(re);
            if (m) hits.push(`${rel}:${i + 1} (${m[0]})`);
          }
        }
      }
      t.equal(hits, [], `tracked repo docs/code/tests contain zero commercial product/studio names (found ${hits.length})`);
    },
  },
  {
    name: 'W6-S6-05 (w6_s6_05_doc_parity_and_naming_audit): REPORT.md current shipped counts match live index.html and tests/ with archived v1 snapshots clearly separated',
    node: true,
    async run(t) {
      const htmlPath = path.join(REPO_ROOT, 'index.html');
      const html = readRepo('index.html');
      const report = readRepo('REPORT.md');
      const R = loadRules(htmlPath);

      const erasCount = [...html.match(/const ERAS = \[[\s\S]*?\];/)[0].matchAll(/\{\s*id\s*:\s*'[^']+'/g)].length;
      const placeCardsCount = [...html.match(/const CARDS = \{[\s\S]*?\n\};/)[0].matchAll(/^\s*'[^']+'\s*:\s*\{/gm)].length;
      const waterCardsCount = [...html.match(/const WATER_CARDS = \[[\s\S]*?\n\];/)[0].matchAll(/\{\s*id\s*:\s*'[^']+'/g)].length;
      const totalCards = placeCardsCount + erasCount + waterCardsCount;
      const tickerCount = [...html.match(/const TICKER = \[[\s\S]*?\n\];/)[0].matchAll(/^\s*'[^']+'/gm)].length;
      const cueCount = [...html.match(/const CUE_INVENTORY = \[[\s\S]*?\n\];/)[0].matchAll(/\{\s*name\s*:\s*'[^']+'/g)].length;
      const scoresCount = [...html.match(/const SCORES = \{[\s\S]*?\n\};/)[0].matchAll(/^\s*(?:'[^']+'|[a-zA-Z_]\w*)\s*:\s*\{\s*bpm:/gm)].length;
      const scenesCount = [...html.match(/const SCENES = \{[\s\S]*?\n\};/)[0].matchAll(/^\s*'bath-[^']+'\s*:\s*\{/gm)].length;

      t.equal(R.LEVELS.length, 24, 'live index.html defines 24 Spring Trail levels');
      t.equal(totalCards, 27, 'live index.html defines 27 Fact Cards (12 Place + 7 Era + 8 Water)');
      t.equal(tickerCount, 14, 'live index.html defines 14 ticker facts');
      t.equal(cueCount, 28, 'live index.html defines 28 audio cues');
      t.equal(scoresCount, 10, 'live index.html defines 10 generative scores');
      t.equal(scenesCount, 7, 'live index.html defines 7 bathhouse ambiences');

      const testFiles = fs.readdirSync(path.join(REPO_ROOT, 'tests')).filter(f => f.endsWith('.test.mjs')).sort();
      let liveTests = 0;
      for (const f of testFiles) {
        const mod = await import(pathToFileURL(path.join(REPO_ROOT, 'tests', f)).href);
        for (const item of mod.tests || []) {
          if (item.slow) continue;
          liveTests += item.node ? 1 : (item.viewports || ['desktop', 'mobile']).length;
        }
      }

      // REPORT.md must cleanly separate Current shipped state from Archived October 2026 v1 snapshots.
      const archiveIdx = report.search(/^##\s+Archived October 2026 v1/im);
      t.expect(archiveIdx > 0, 'REPORT.md cleanly separates an explicit "Archived October 2026 v1..." section');
      const currentSection = archiveIdx > 0 ? report.slice(0, archiveIdx) : report;

      // Exact live feature/content/audio count parity in the current shipped section.
      const trailM = currentSection.match(/\b(\d+)\s+hand-designed\b|\b(\d+)\s+Spring Trail puzzles\b|\b(\d+)\s+Trail puzzles\b/i);
      const docTrail = trailM ? Number(trailM[1] || trailM[2] || trailM[3]) : null;
      t.equal(docTrail, R.LEVELS.length, `REPORT.md current Trail puzzle count (${docTrail}) matches live LEVELS.length (${R.LEVELS.length})`);

      const cardsM = currentSection.match(/\b(\d+)\s+(?:sourced\s+)?[Ff]act [Cc]ards\b/);
      const docCards = cardsM ? Number(cardsM[1]) : null;
      t.equal(docCards, totalCards, `REPORT.md current Fact Cards count (${docCards}) matches live totalCards (${totalCards})`);

      const tickerM = currentSection.match(/\b(\d+)\s+(?:distinct\s+)?(?:sourced\s+)?ticker facts\b/i);
      const docTicker = tickerM ? Number(tickerM[1]) : null;
      t.equal(docTicker, tickerCount, `REPORT.md current ticker count (${docTicker}) matches live TICKER.length (${tickerCount})`);

      const audioM = currentSection.match(/\b(\d+)\s+(?:procedural\s+)?(?:audio\s+)?cues\s*\+\s*(\d+)\s+(?:generative\s+)?scores\s*\+\s*(\d+)\s+(?:bathhouse\s+)?ambiences\b/i);
      t.expect(!!audioM, 'REPORT.md current section states exact cues + scores + ambiences counts');
      if (audioM) {
        t.equal([Number(audioM[1]), Number(audioM[2]), Number(audioM[3])], [cueCount, scoresCount, scenesCount],
          'REPORT.md current audio counts match live index.html (28 cues + 10 scores + 7 ambiences)');
      }

      const suiteM = currentSection.match(/\b(\d+)\s+test files\s*\/\s*([\d,]+)\s+(?:Playwright\+Node\s+harness\s+)?tests\b/i);
      t.expect(!!suiteM, 'REPORT.md current section states current test file count / total tests');
      if (suiteM) {
        const docFiles = Number(suiteM[1]);
        const docTests = Number(suiteM[2].replace(/,/g, ''));
        t.expect(docFiles >= 149 && Math.abs(docFiles - testFiles.length) <= 5,
          `REPORT.md current test files (${docFiles}) tracks live tests/*.test.mjs (${testFiles.length})`);
        t.expect(docTests >= 972 && Math.abs(docTests - liveTests) <= 25,
          `REPORT.md current harness tests (${docTests}) tracks live test count (${liveTests})`);
      }

      // Obsolete v1 counts must NOT appear inside the current shipped section (only inside Archived v1).
      t.expect(!/\b50 of 50 tests\b|\b50\/50 passed\b|\b65\/65 passed\b|\ball 11 sounds\b|\b8 test files\b/i.test(currentSection),
        'REPORT.md current section does not mix obsolete v1 50/50, 65/65, 8-file, or 11-sound counts into current shipped rows');
    },
  },
];
