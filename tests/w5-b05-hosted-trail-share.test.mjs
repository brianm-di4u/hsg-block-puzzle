// WF-7 Wave 5, Batch W5-B05 — W6-S1-02 (hosted_trail_win_button_uses_star_label):
// In the hosted same-origin /play/block-puzzle/ iframe player, Spring Trail victories (#sc-win)
// label #b-win-share as "Share Stars" (never "Share Score"), preserve the exact hsg-scores-v1
// wire payload ({ board: 'trail', dimensions: { level: 'display-spring' }, value: 3, runId }),
// restore focus cleanly on parent 'closed', and keep Classic #b-ov-share labeled "Share Score".
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B05_OUT || '';
const CHANNEL = 'hsg-scores-v1';
const GAME = 'block-puzzle';
const SHARE_KEYS = ['board', 'channel', 'dimensions', 'game', 'runId', 'type', 'value'];

function checkerBoard() {
  const b = new Array(81).fill(0);
  for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) b[i] = 1 + (i % 6);
  return b;
}

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-02', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

export const tests = [
  {
    name: 'W6-S1-02 hosted_trail_win_button_uses_star_label: #b-win-share reads Share Stars (never Share Score), posts exact trail/3 payload with focus return, while scored Classic keeps Share Score',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const baseUrl = p.url();
      const origin = new URL(baseUrl).origin;
      const hostUrl = new URL('/play/block-puzzle/', origin).href;

      await p.route('**/play/block-puzzle/', route => route.fulfill({
        contentType: 'text/html; charset=utf-8',
        body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{border:0;margin:0;box-sizing:border-box}html,body,iframe{width:100%;height:100%;display:block}</style></head><body><iframe id="game-frame" title="Thermal Blocks"></iframe></body></html>',
      }));

      try {
        await p.goto(hostUrl);
        await p.evaluate(({ url, channel, game }) => {
          window.__msgs = [];
          const frame = document.getElementById('game-frame');
          window.addEventListener('message', e => {
            if (e.source === frame.contentWindow) window.__msgs.push(e.data);
          });
          window.__sendReady = () => frame.contentWindow.postMessage({ channel, game, type: 'ready' }, location.origin);
          window.__sendClosed = () => frame.contentWindow.postMessage({ channel, game, type: 'closed' }, location.origin);
          frame.src = url;
        }, { url: baseUrl, channel: CHANNEL, game: GAME });

        const fh = await p.waitForSelector('#game-frame');
        const f = await fh.contentFrame();
        await f.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
        await p.evaluate(() => window.__sendReady());
        await f.waitForFunction(() => PORTAL.ready === true, null, { timeout: 4000 });

        // 1. Solve Spring Trail 'display-spring' with 0 undos -> #sc-win opens with #b-win-share.
        await f.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          newGame({ mode: 'trail', level: 'display-spring' });
          window.__game.act('place', 0, 8, 3);
        });
        await f.waitForSelector('#sc-win.on', { timeout: 6000 });
        await f.waitForSelector('#b-win-share', { timeout: 4000 });
        await f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

        const winBtn = await f.evaluate(() => {
          const btn = $('b-win-share');
          const r = btn.getBoundingClientRect();
          return {
            text: btn.textContent.trim(),
            w: r.width,
            h: r.height,
            vis: !$('win-share-row').hidden && getComputedStyle(btn).display !== 'none',
            winText: $('sc-win').innerText,
          };
        });
        t.equal(winBtn.vis, true, 'hosted Spring Trail win renders #b-win-share');
        t.equal(winBtn.text, 'Share Stars', 'hosted Spring Trail win CTA reads "Share Stars" (not "Share Score")');
        t.expect(!/\bShare Score\b/.test(winBtn.winText), 'zero "Share Score" copy anywhere on Spring Trail #sc-win');
        t.expect(winBtn.w >= 44 && winBtn.h >= 44, `hosted #b-win-share >= 44x44 (${winBtn.w.toFixed(1)}x${winBtn.h.toFixed(1)})`);

        await saveShot(t, 'w5-b05-hosted-trail-win-share-stars');

        // Click/tap #b-win-share -> verify exact hsg-scores-v1 wire payload & focus return on 'closed'.
        const beforeCount = await p.evaluate(() => window.__msgs.length);
        await f.locator('#b-win-share').scrollIntoViewIfNeeded();
        if (mobile) await f.tap('#b-win-share');
        else await f.click('#b-win-share');
        await p.waitForFunction(n => window.__msgs.length > n, beforeCount, { timeout: 4000 });

        const payload = await p.evaluate(() => window.__msgs[window.__msgs.length - 1]);
        t.equal(Object.keys(payload).sort(), SHARE_KEYS, 'share payload keys match strict hsg-scores-v1 allowlist');
        t.equal([payload.channel, payload.game, payload.type, payload.board, payload.value],
          [CHANNEL, GAME, 'share', 'trail', 3],
          'Spring Trail share posts exact board="trail" and value=3 stars');
        t.equal(payload.dimensions, { level: 'display-spring' }, 'Spring Trail share posts exact level dimension');
        t.expect(typeof payload.runId === 'string' && payload.runId.length >= 8, 'opaque runId present');

        await p.evaluate(() => window.__sendClosed());
        await f.waitForFunction(() => PORTAL.open === false, null, { timeout: 4000 });
        const focusAfterClose = await f.evaluate(() => document.activeElement?.id || '');
        t.equal(focusAfterClose, 'b-win-share', 'parent closed restores focus directly to #b-win-share');

        // 2. Scored Classic loss still labels #b-ov-share as "Share Score" (no regression to scored modes).
        await f.evaluate(b => {
          newGame({ mode: 'classic', seed: 8 });
          window.__game.setState({ board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, ptsPlace: 180, ptsClear: 300, placed: 40, groups: 12, undoLeft: 1 });
          window.__game.act('place', 0, 0, 1);
        }, checkerBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        await f.waitForSelector('#b-ov-share', { timeout: 4000 });
        t.equal((await f.textContent('#b-ov-share')).trim(), 'Share Score', 'scored Classic Game Over retains "Share Score" label');
      } finally {
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.goto(baseUrl);
        await p.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
      }
    },
  },
];
