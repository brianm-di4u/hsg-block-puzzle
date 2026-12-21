// W5-B09 / W6-S6-03 (absorbs W6-S1-07): GitHub Actions CI gates npm run check:file,
// and canonical repository docs (README.md, PRD.md, MECHANICS.md, REPORT.md) match
// live index.html and package.json runtime facts with zero contradictions.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function readRepo(rel) {
  return fs.readFileSync(path.join(REPO_ROOT, rel), 'utf8');
}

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
];
