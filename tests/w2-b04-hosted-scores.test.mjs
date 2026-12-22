// W1-S2-06 (+ 17 merged findings, 52 checks):
// Same-origin HTTP(S) /play/block-puzzle/ hsg-scores-v1 child adapter:
// - Single listener & single hello targeting location.origin; strict validation of
//   source, origin, channel, game, and type; idempotent ready; single-restore closed.
// - Secondary High Scores in Records (open) and Share Score on eligible results (share).
// - Mounted, paused, and inert while parent dialog is open; held keys/pad inert on close;
//   restores exact invoking element and panel scrollTop once on valid closed.
// - Exact four-board inventory with string dimensions, integer points 1..10,000,000
//   (uncapping local play), solved Trail 1..3 current-solve stars, opaque per-finish
//   runId surviving retaps & Cards detours, retired on Undo/restart/newGame.
// - Standalone/file/unready/wrong-parent stay strictly local; direct production
//   www.hsargames.com/g/block-puzzle/ exposes ONLY a user-activated /scores/?game=block-puzzle link.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const DEFAULT_INVENTORY = [
  { id: 'classic', label: 'Classic', metric: 'points', min: 1, max: 10000000, dimensions: { difficulty: ['relaxed', 'standard', 'master'] } },
  { id: 'springs', label: 'Springs', metric: 'points', min: 1, max: 10000000, dimensions: { difficulty: ['relaxed', 'standard', 'master'] } },
  { id: 'daily', label: 'Daily Soak', metric: 'points', min: 1, max: 10000000, dimensions: { date: 'date' } },
  {
    id: 'trail', label: 'Spring Trail', metric: 'stars', min: 1, max: 3,
    dimensions: {
      level: [
        'display-spring', 'hale-bathhouse', 'maurice-spring-fountain', 'buckstaff-bathhouse',
        'fordyce-bathhouse', 'superior-bathhouse', 'quapaw-bathhouse', 'ozark-bathhouse',
        'lamar-bathhouse', 'grand-promenade', 'tufa-terrace-trail', 'thermal-water-cascade',
        'valley-of-vapors', 'boiling-springs', 'four-principal-springs', 'hot-springs-creek',
        'noble-fountain', 'thrust-faults', 'bigfork-chert', 'bicarbonate-water',
        'tufa-stone', 'boltwoods-waters', 'gallons-a-day', 'forty-seven-springs',
      ],
    },
  },
];
const INVENTORY_PATH = process.env.HSG_WORKSPACE
  ? path.join(process.env.HSG_WORKSPACE, '_game_pipeline', 'runs', '_portfolio-2026-12-12', 'boards', 'block-puzzle.json')
  : '';
const INVENTORY = INVENTORY_PATH && fs.existsSync(INVENTORY_PATH)
  ? JSON.parse(fs.readFileSync(INVENTORY_PATH, 'utf8'))
  : DEFAULT_INVENTORY;
const KEY = 'hs-thermal-blocks-v1';
const CHANNEL = 'hsg-scores-v1';
const GAME = 'block-puzzle';
const SHARE_KEYS = ['board', 'channel', 'dimensions', 'game', 'runId', 'type', 'value'];

function doomedBoard() {
  return Array.from({ length: 81 }, (_, k) => (k % 2 ? 0 : (k % 6) + 1));
}
function springs47WinBoard() {
  const b = new Array(81).fill(0);
  for (let c = 1; c < 9; c++) b[c] = 1;
  b[4] = 8;
  b[80] = 2;
  return b;
}

const contrastOf = async (frame, sel) => frame.evaluate(s => {
  const el = document.querySelector(s);
  if (!el) return { present: false, contrast: 0, text: '', hidden: true };
  const cs = getComputedStyle(el);
  const bgEl = el.closest('.panel') || document.body;
  const bgCs = getComputedStyle(bgEl);
  const parse = str => (str.match(/\d+/g) || [0, 0, 0]).slice(0, 3).map(Number);
  const lum = str => parse(str).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4).reduce((a, n, i) => a + n * [0.2126, 0.7152, 0.0722][i], 0.05);
  const ratio = (a, b) => Math.max(lum(a) / lum(b), lum(b) / lum(a));
  const r = el.getBoundingClientRect();
  const pb = el.closest('.panel-body');
  const pr = pb ? pb.getBoundingClientRect() : null;
  return {
    present: true,
    hidden: el.hidden || cs.display === 'none' || r.height === 0,
    text: el.textContent.trim(),
    contrast: ratio(cs.color, bgCs.backgroundColor),
    fitsWidth: !pr || (r.left >= pr.left - 1 && r.right <= pr.right + 1),
  };
}, sel);

async function mountHostedParent(page, childUrl, parentPath = '/play/block-puzzle/') {
  const origin = new URL(childUrl).origin;
  const hostUrl = new URL(parentPath, origin).href;
  await page.route(`**${parentPath}`, route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{border:0;margin:0;box-sizing:border-box}html,body,iframe{width:100%;height:100%;display:block}</style></head><body><iframe id="game-frame" title="Game"></iframe><iframe id="sibling-frame" title="Sibling" src="about:blank"></iframe></body></html>`,
  }));
  await page.goto(hostUrl);
  await page.evaluate(({ url, channel, game }) => {
    window.__msgs = [];
    window.__origPost = window.postMessage.bind(window);
    const frame = document.getElementById('game-frame');
    window.addEventListener('message', e => {
      if (e.source === frame.contentWindow) {
        window.__msgs.push({ origin: e.origin, data: e.data });
      }
    });
    window.__send = (type, overrides = {}) => {
      frame.contentWindow.postMessage({ channel, game, type, ...overrides }, location.origin);
    };
    frame.src = url;
  }, { url: childUrl, channel: CHANNEL, game: GAME });
  const frameHandle = await page.waitForSelector('#game-frame');
  const f = await frameHandle.contentFrame();
  await f.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
  await f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return {
    f,
    msgs: () => page.evaluate(() => window.__msgs.slice()),
    send: (type, overrides) => page.evaluate(([tp, ov]) => window.__send(tp, ov), [type, overrides || {}]),
    settle: () => f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))),
  };
}

export const tests = [
  {
    name: 'W1-S2-06 handshake, validation, mounted/paused/inert dialog, held input guard, focus & scroll restore, wrong-parent isolation & multi-viewport geometry/contrast',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const baseUrl = p.url();
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      const externalReqs = [];
      const reqListener = req => {
        const u = req.url();
        if (!u.startsWith('http://127.0.0.1') && !u.startsWith('data:') && !u.startsWith('about:') && !u.startsWith('blob:')) {
          externalReqs.push(u);
        }
      };
      p.on('request', reqListener);

      try {
        if (mobile) await p.setViewportSize({ width: 320, height: 568 });
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        const f = host.f;

        // 1. Exactly one hello on boot, targeting location.origin, zero controls before ready.
        const bootMsgs = await host.msgs();
        t.equal(bootMsgs.length, 1, 'exactly 1 hello sent on hosted boot');
        t.equal(bootMsgs[0]?.data, { channel: CHANNEL, game: GAME, type: 'hello' }, 'hello envelope matches contract');
        t.equal(bootMsgs[0]?.origin, new URL(baseUrl).origin, 'hello origin matches location.origin');

        await f.click('#b-records');
        await host.settle();
        t.equal(await f.isVisible('#b-rec-scores'), false, 'High Scores hidden before ready');
        t.equal(await f.isVisible('#a-rec-scores'), false, 'direct scores link hidden in hosted frame');

        // 2. Inject forged ready events (wrong origin, self source, sibling source, wrong game, wrong channel, unknown type).
        await p.evaluate(({ channel, game }) => {
          const gf = document.getElementById('game-frame').contentWindow;
          const sf = document.getElementById('sibling-frame').contentWindow;
          const okData = { channel, game, type: 'ready' };
          gf.dispatchEvent(new MessageEvent('message', { data: okData, origin: 'https://wrong.invalid', source: window }));
          gf.dispatchEvent(new MessageEvent('message', { data: okData, origin: location.origin, source: gf }));
          gf.dispatchEvent(new MessageEvent('message', { data: okData, origin: location.origin, source: sf }));
          gf.dispatchEvent(new MessageEvent('message', { data: { ...okData, game: 'other' }, origin: location.origin, source: window }));
          gf.dispatchEvent(new MessageEvent('message', { data: { ...okData, channel: 'other' }, origin: location.origin, source: window }));
          gf.dispatchEvent(new MessageEvent('message', { data: { ...okData, type: 'unknown' }, origin: location.origin, source: window }));
        }, { channel: CHANNEL, game: GAME });
        await host.settle();
        t.equal(await f.isVisible('#b-rec-scores'), false, 'forged ready events never expose High Scores');

        // 3. Valid ready sent TWICE -> idempotent single control, does NOT steal focus!
        const focusBeforeReady = await f.evaluate(() => document.activeElement?.id || '');
        await host.send('ready');
        await host.send('ready');
        await host.settle();
        const readyAudit = await f.evaluate(() => {
          const btns = [...document.querySelectorAll('#sc-records button, #sc-records a')].filter(e => /High Scores/i.test(e.textContent) && !e.hidden);
          const btn = $('b-rec-scores');
          const r = btn.getBoundingClientRect();
          return {
            count: btns.length,
            visible: !btn.hidden && r.width >= 44 && r.height >= 44,
            w: r.width, h: r.height,
            focusAfter: document.activeElement?.id || '',
          };
        });
        t.equal(readyAudit.count, 1, 'duplicate valid ready exposes exactly 1 High Scores control');
        t.equal(readyAudit.visible, true, `High Scores >= 44x44 (${readyAudit.w?.toFixed(1)}x${readyAudit.h?.toFixed(1)})`);
        t.equal(readyAudit.focusAfter, focusBeforeReady, 'ready does not move focus');
        await t.shot('w2-b04-hosted-records');

        // Scroll Records .panel-body slightly to verify scroll restoration, then open High Scores.
        await f.evaluate(() => {
          const pb = $('sc-records').querySelector('.panel-body');
          pb.scrollTop = Math.min(48, Math.max(0, pb.scrollHeight - pb.clientHeight));
        });
        const scrollBefore = await f.evaluate(() => $('sc-records').querySelector('.panel-body').scrollTop);

        if (mobile) await f.tap('#b-rec-scores');
        else { await f.focus('#b-rec-scores'); await p.keyboard.press('Enter'); }
        await host.settle();

        const openMsgs = await host.msgs();
        t.equal(openMsgs.length, 2, '1 activation sends exactly 1 open message');
        t.equal(openMsgs[1].data, { channel: CHANNEL, game: GAME, type: 'open' }, 'open envelope matches contract');

        // 4. While parent dialog is open: mounted, paused, inert; keys & pad & forged closed do nothing!
        const whileOpen = await f.evaluate(() => ({
          scene: S.scene,
          recInert: $('sc-records').inert,
          cvInert: cv.inert,
          hudInert: $('hud').inert,
          portalOpen: PORTAL.open,
        }));
        t.equal([whileOpen.scene, whileOpen.recInert, whileOpen.cvInert, whileOpen.hudInert, whileOpen.portalOpen],
          ['records', true, true, true, true], 'game stays mounted, paused, and inert while parent dialog is open');

        // Attempt keyboard Escape/Tab/Enter while open -> must stay on records & send zero extra messages.
        await f.evaluate(() => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true, cancelable: true }));
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true }));
        });
        t.equal(await f.evaluate(() => S.scene), 'records', 'Escape while parent open does not close Records');
        t.equal((await host.msgs()).length, 2, 'Enter while parent open does not re-send open');

        // Send forged closed messages -> must NOT clear inertness or move focus.
        await p.evaluate(({ channel, game }) => {
          const gf = document.getElementById('game-frame').contentWindow;
          const sf = document.getElementById('sibling-frame').contentWindow;
          const cl = { channel, game, type: 'closed' };
          gf.dispatchEvent(new MessageEvent('message', { data: cl, origin: 'https://wrong.invalid', source: window }));
          gf.dispatchEvent(new MessageEvent('message', { data: cl, origin: location.origin, source: sf }));
          gf.dispatchEvent(new MessageEvent('message', { data: { ...cl, game: 'other' }, origin: location.origin, source: window }));
          gf.dispatchEvent(new MessageEvent('message', { data: { ...cl, channel: 'other' }, origin: location.origin, source: window }));
        }, { channel: CHANNEL, game: GAME });
        await host.settle();
        t.equal(await f.evaluate(() => PORTAL.open && $('sc-records').inert), true, 'forged closed messages ignored');

        // Mock held gamepad button A across close -> must stay inert until neutral!
        await f.evaluate(() => {
          PAD.connected = true;
          let pressed = true;
          navigator.getGamepads = () => [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 0 && pressed })) }];
          pollPad(performance.now());
          window.__releasePad = () => { pressed = false; };
        });

        // Send valid closed TWICE -> first restores exact opener & scrollTop; second moves nothing!
        await host.send('closed');
        await host.settle();
        const afterClose1 = await f.evaluate(() => {
          pollPad(performance.now() + 50); // still held -> must NOT re-click #b-rec-scores
          return {
            portalOpen: PORTAL.open,
            recInert: $('sc-records').inert,
            activeId: document.activeElement?.id || '',
            scrollTop: $('sc-records').querySelector('.panel-body').scrollTop,
          };
        });
        t.equal([afterClose1.portalOpen, afterClose1.recInert, afterClose1.activeId],
          [false, false, 'b-rec-scores'], 'first valid closed restores #b-rec-scores focus and clears inertness');
        t.expect(Math.abs(afterClose1.scrollTop - scrollBefore) <= 2,
          `scrollTop restored (${afterClose1.scrollTop} vs ${scrollBefore})`);
        t.equal((await host.msgs()).length, 2, 'held gamepad A on close does NOT re-trigger open');

        // Move focus away, then send duplicate closed -> must NOT steal focus back!
        await f.evaluate(() => { $('sc-records').querySelector('[data-back]').focus(); });
        await host.send('closed');
        await host.settle();
        t.equal(await f.evaluate(() => document.activeElement?.hasAttribute('data-back')), true,
          'duplicate closed does not move focus');

        // Release pad to neutral, then press focused pad A on #b-rec-scores -> opens cleanly once!
        await f.evaluate(() => {
          window.__releasePad();
          pollPad(performance.now() + 100);
          $('b-rec-scores').focus();
          navigator.getGamepads = () => [{ connected: true, axes: [0, 0], buttons: Array.from({ length: 16 }, (_, i) => ({ pressed: i === 0 })) }];
          pollPad(performance.now() + 150);
        });
        await host.settle();
        t.equal((await host.msgs()).length, 3, 'fresh pad A after neutral opens High Scores cleanly');
        await host.send('closed');
        await host.settle();
        await f.evaluate(() => { PAD.connected = false; navigator.getGamepads = () => []; });

        // Desktop Space activation also opens High Scores cleanly once and restores focus on closed.
        if (!mobile) {
          await f.focus('#b-rec-scores');
          await p.keyboard.press('Space');
          await host.settle();
          t.equal((await host.msgs()).length, 4, 'Space key opens High Scores cleanly once');
          await host.send('closed');
          await host.settle();
          t.equal(await f.evaluate(() => document.activeElement?.id), 'b-rec-scores', 'Space open restores focus on closed');
        }

        // 5. Multi-viewport, theme, bigText, contrast & unclipped focus ring audit (ux-host-score-controls).
        const checks = mobile
          ? [[320, 480, 'light', false], [320, 568, 'dark', true], [863, 256, 'light', false]]
          : [[1280, 800, 'light', false], [1280, 800, 'dark', true]];
        for (const [w, h, theme, big] of checks) {
          await p.setViewportSize({ width: w, height: h });
          await f.evaluate(([th, bg]) => {
            setSetting('theme', th);
            setSetting('bigText', bg);
            setSetting('motion', 'reduced');
            setSetting('sound', false);
            $('b-rec-scores').scrollIntoView({ block: 'center', behavior: 'auto' });
            $('b-rec-scores').focus();
          }, [theme, big]);
          await host.settle();
          const geom = await f.evaluate(() => {
            const btn = $('b-rec-scores'), pb = $('sc-records').querySelector('.panel-body');
            const br = btn.getBoundingClientRect(), pr = pb.getBoundingClientRect();
            const color = s => s.match(/\d+/g).map(Number);
            const lum = s => color(s).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4).reduce((a, n, i) => a + n * [0.2126, 0.7152, 0.0722][i], 0.05);
            const ratio = (a, b) => Math.max(lum(a) / lum(b), lum(b) / lum(a));
            const cs = getComputedStyle(btn);
            return {
              w: br.width, h: br.height,
              ringClear: br.left >= pr.left + 4 && br.right <= pr.right - 4,
              contrast: ratio(cs.color, cs.backgroundColor),
            };
          });
          t.expect(geom.w >= 44 && geom.h >= 44, `${w}x${h} ${theme} big=${big}: >=44x44`);
          t.expect(geom.ringClear, `${w}x${h} ${theme} big=${big}: focus ring unclipped inside panel-body`);
          t.expect(geom.contrast >= 4.5, `${w}x${h} ${theme} big=${big}: contrast >= 4.5 (${geom.contrast.toFixed(2)})`);
        }

        // 6. Wrong parent path (/wrong/route/) -> zero hello, zero hosted controls!
        if (mobile) await p.setViewportSize({ width: 320, height: 568 });
        else await p.setViewportSize({ width: 1280, height: 800 });
        const wrongHost = await mountHostedParent(p, baseUrl, '/wrong/route/');
        t.equal((await wrongHost.msgs()).length, 0, 'wrong parent path receives zero hello');
        await wrongHost.send('ready');
        await wrongHost.settle();
        await wrongHost.f.click('#b-records');
        await wrongHost.settle();
        t.equal(await wrongHost.f.isVisible('#b-rec-scores'), false, 'wrong parent path never exposes High Scores');

        t.equal(externalReqs, [], 'zero external network requests during hosted flow');
      } finally {
        p.off('request', reqListener);
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.unroute('**/wrong/route/').catch(() => {});
        await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W1-S2-06 all 4 boards, inventory parity (24 Trail slugs), actual run difficulty after preference change, Daily across midnight, lower-star Trail replay, Trail loss & point boundaries 0/1/10M/10M+1/fraction',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const baseUrl = p.url();
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });
      let f = null;

      try {
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        f = host.f;
        await f.evaluate(() => { setSetting('tipsSeen', true); setSetting('motion', 'reduced'); });
        await host.send('ready');
        await host.settle();

        const shareAndInspect = async (btnSel) => {
          const before = (await host.msgs()).length;
          await f.locator(btnSel).scrollIntoViewIfNeeded();
          if (mobile) await f.tap(btnSel);
          else await f.click(btnSel);
          await host.settle();
          const all = await host.msgs();
          t.equal(all.length, before + 1, `${btnSel}: sends 1 share message`);
          await host.send('closed');
          await host.settle();
          const payload = all[all.length - 1].data;
          t.equal(Object.keys(payload).sort(), SHARE_KEYS, 'share payload keys match strict allowlist');
          t.equal([payload.channel, payload.game, payload.type], [CHANNEL, GAME, 'share'], 'share envelope header exact');
          t.expect(typeof payload.runId === 'string' && /^[a-zA-Z0-9_-]{8,96}$/.test(payload.runId), 'valid opaque runId');
          for (const v of Object.values(payload.dimensions)) t.equal(typeof v, 'string', 'dimension value is string');
          return payload;
        };

        // 1. Classic (any finished run) & Springs (47/47 victory ONLY; 46/47 loss gated!) across ALL 3 difficulties after changing menu preference mid-run!
        for (const diff of ['relaxed', 'standard', 'master']) {
          const altPref = diff === 'master' ? 'relaxed' : 'master';
          await f.evaluate(([d, ap, b]) => {
            setSetting('difficulty', d);
            newGame({ mode: 'classic', seed: 700 });
            setSetting('difficulty', ap); // change preference AFTER starting run!
            window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 250, ptsPlace: 250, placed: 12, undoLeft: 1, over: false, won: false });
            window.__game.act('place', 0, 0, 1);
          }, [diff, altPref, doomedBoard()]);
          await f.waitForSelector('#sc-over.on', { timeout: 6000 });
          const msg = await shareAndInspect('#b-ov-share');
          t.equal(msg.board, 'classic', `classic/${diff}: board exact`);
          t.equal(msg.dimensions, { difficulty: diff }, `classic/${diff}: uses actual run difficulty (not changed menu pref ${altPref})`);
          t.equal(msg.value, 251, `classic/${diff}: exact integer points`);
          if (diff === 'master') await t.shot('w2-b04-hosted-over-share');
        }

        // Springs 46/47 loss (won: false) MUST expose zero share control & state all 47 vents must be opened; 47/47 victory (won: true) shares cleanly!
        for (const diff of ['relaxed', 'standard', 'master']) {
          const altPref = diff === 'master' ? 'relaxed' : 'master';
          await f.evaluate(([d, ap, b]) => {
            setSetting('difficulty', d);
            newGame({ mode: 'springs', seed: 700 });
            setSetting('difficulty', ap);
            window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], springs: 46, round: 35, score: 2500, ptsPlace: 2500, placed: 60, undoLeft: 0, over: false, won: false });
            window.__game.act('place', 0, 0, 1);
          }, [diff, altPref, doomedBoard()]);
          await f.waitForSelector('#sc-over.on', { timeout: 6000 });
          const spLoss = await f.evaluate(() => ({
            won: S.won,
            hasSnap: !!UI.shareSnapshot,
            hasBtn: !!$('b-ov-share'),
            rowHidden: $('ov-share-row').hidden,
            note: $('ov-share-note')?.textContent.trim() || '',
          }));
          t.equal([spLoss.won, spLoss.hasSnap, spLoss.hasBtn, spLoss.rowHidden], [false, false, false, false],
            `springs/${diff} 46/47 loss: hides Share Score and shows 47-vent requirement note`);
          t.expect(/47 vents/i.test(spLoss.note) && /High Scores/i.test(spLoss.note),
            `springs/${diff} 46/47 loss: #ov-share-note explains 47-vent gate (${spLoss.note})`);
          const beforeLossAttempt = (await host.msgs()).length;
          t.equal([await f.evaluate(() => portalShareResult()), (await host.msgs()).length], [false, beforeLossAttempt],
            `springs/${diff} 46/47 loss: direct portalShareResult() refuses and sends 0 messages`);

          await f.evaluate(([d, ap, b]) => {
            setSetting('difficulty', d);
            newGame({ mode: 'springs', seed: 700 });
            setSetting('difficulty', ap); // change preference AFTER starting run!
            window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], springs: 46, round: 35, score: 4000, ptsPlace: 800, ptsClear: 3200, ptsBonus: 0, heat: 4, placed: 90, undoLeft: 1, over: false, won: false });
            window.__game.act('place', 0, 0, 0);
          }, [diff, altPref, springs47WinBoard()]);
          await f.waitForSelector('#sc-over.on', { timeout: 6000 });
          const winScore = await f.evaluate(() => S.score);
          const spMsg = await shareAndInspect('#b-ov-share');
          t.equal(spMsg.board, 'springs', `springs/${diff} 47/47 win: board exact`);
          t.equal(spMsg.dimensions, { difficulty: diff }, `springs/${diff} 47/47 win: uses actual run difficulty (not changed menu pref ${altPref})`);
          t.equal(spMsg.value, winScore, `springs/${diff} 47/47 win: exact integer points including winBonus`);
        }

        // 2. Daily across local midnight -> retains original challenge YYYY-MM-DD!
        await f.evaluate(b => {
          newGame({ mode: 'daily', date: '2026-12-12', seed: 701 });
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 340, ptsPlace: 340, placed: 15, undoLeft: 1, over: false, won: false });
          // Simulate local clock crossing midnight to 2026-12-13 before finishing.
          const OrigDate = Date;
          window.__OrigDate = OrigDate;
          window.Date = class extends OrigDate {
            constructor(...a) { super(...(a.length ? a : [2026, 11, 13, 0, 5, 0])); }
            static now() { return new OrigDate(2026, 11, 13, 0, 5, 0).getTime(); }
          };
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        const dailyMsg = await shareAndInspect('#b-ov-share');
        t.equal(dailyMsg.board, 'daily', 'Daily board exact');
        t.equal(dailyMsg.dimensions, { date: '2026-12-12' }, 'Daily keeps original local YYYY-MM-DD across midnight');
        t.equal(dailyMsg.value, 341, 'Daily exact integer points');
        await f.evaluate(() => { if (window.__OrigDate) { window.Date = window.__OrigDate; delete window.__OrigDate; } });

        // 3. Trail solves (0, 1, 2, 3 undos -> 3, 2, 2, 1 stars), lower-star replay after 3★ best, Trail loss ineligible, & all 24 inventory slugs!
        const invTrail = INVENTORY.find(b => b.id === 'trail').dimensions.level;
        const levelSlugs = await f.evaluate(() => LEVELS.map(l => l.id));
        t.equal(levelSlugs, invTrail, 'all 24 Trail level IDs match boards/block-puzzle.json inventory verbatim');

        for (const [undos, wantStars] of [[0, 3], [1, 2], [2, 2], [3, 1]]) {
          await f.evaluate(u => {
            newGame({ mode: 'trail', level: 'display-spring' });
            for (let i = 0; i < u; i++) {
              window.__game.act('place', 1, 0, 0);
              window.__game.act('undo');
            }
            window.__game.act('place', 0, 8, 3);
          }, undos);
          await f.waitForSelector('#sc-win.on', { timeout: 6000 });
          const trailMsg = await shareAndInspect('#b-win-share');
          t.equal(trailMsg.board, 'trail', `Trail ${undos} undos: board trail`);
          t.equal(trailMsg.dimensions, { level: 'display-spring' }, `Trail ${undos} undos: level slug`);
          t.equal(trailMsg.value, wantStars, `Trail ${undos} undos: sends THIS solve's ${wantStars}★ (saved best is 3★)`);
          if (undos === 0) await t.shot('w2-b04-hosted-win-share');
        }
        // Verify saved best stayed 3★ even after 1★ replay!
        t.equal(await f.evaluate(() => SAVE.trail.stars['display-spring']), 3, 'saved 3★ best preserved after lower-star replay');

        // Verify Trail loss has NO Share Score button.
        await f.evaluate(() => {
          newGame({ mode: 'trail', level: 'display-spring' });
          window.__game.act('place', 0, 0, 0);
          window.__game.act('place', 1, 2, 0);
          window.__game.act('place', 2, 4, 0);
        });
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        t.equal(await f.isVisible('#b-ov-share'), false, 'Trail loss has NO Share Score button');

        // 4. Points boundaries: 0 (ineligible), 1 (eligible), 10000000 (eligible), 10000001 (ineligible, local uncapped!), 123.5 (ineligible).
        for (const [sc, eligible] of [[0, false], [1, true], [10000000, true], [10000001, false], [123.5, false]]) {
          await f.evaluate(v => {
            newGame({ mode: 'classic' });
            window.__game.setState({ scene: 'over', score: v, placed: 5, over: true, won: false });
          }, sc);
          await host.settle();
          const vis = await f.isVisible('#b-ov-share');
          t.equal(vis, eligible, `points=${sc}: Share Score visibility is ${eligible}`);
          if (sc === 10000001) {
            t.equal(await f.textContent('#ov-score'), '10,000,001', 'points > 10,000,000 stays uncapped locally');
          }
          if (eligible) {
            const m = await shareAndInspect('#b-ov-share');
            t.equal(m.value, sc, `boundary score ${sc} shared verbatim`);
          }
        }
      } finally {
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W1-S2-06 runId lifetime across retaps & Cards detour, Undo retirement & re-finish/replay fresh IDs, plus two-tab Daily stronger-record survival across midnight',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const baseUrl = p.url();
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });
      let f = null;

      try {
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        f = host.f;
        await f.evaluate(k => {
          localStorage.clear();
          const sv = defaultSave();
          sv.settings.tipsSeen = true;
          sv.settings.motion = 'reduced';
          localStorage.setItem(k, JSON.stringify(sv));
        }, KEY);
        await f.evaluate(() => loadSave());
        await host.send('ready');
        await host.settle();

        const tapShare = async () => {
          const before = (await host.msgs()).length;
          await f.locator('#b-ov-share').scrollIntoViewIfNeeded();
          if (mobile) await f.tap('#b-ov-share'); else await f.click('#b-ov-share');
          await host.settle();
          const all = await host.msgs();
          t.equal(all.length, before + 1, 'Share Score sent 1 message');
          await host.send('closed');
          await host.settle();
          return all[all.length - 1].data;
        };

        // Finish an eligible Classic loss with Undo left (score 480 before placing o1 -> 481; 40 placed -> 41) & trigger a stat-link card!
        await f.evaluate(b => {
          newGame({ mode: 'classic', seed: 723 });
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 480, ptsPlace: 480, heat: 3, placed: 40, undoLeft: 1, over: false, won: false });
          UI.newEras = ['Roaring Spa Town'];
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });

        // Tap twice -> same runId!
        const m1 = await tapShare();
        const m2 = await tapShare();
        t.equal(m2.runId, m1.runId, 'repeated Share Score taps reuse exact same runId');
        const ledgerId = await f.evaluate(() => S.ledger?.id || '');
        t.expect(m1.runId !== ledgerId, 'public runId is distinct from private local ledger id');

        // Visit Fact cards via stat-link and return to Over -> tap Share Score -> STILL same runId!
        await f.click('#ov-stats button.stat-link');
        await f.waitForSelector('#sc-cards.on');
        await f.click('#sc-cards [data-back]');
        await f.waitForSelector('#sc-over.on');
        const m3 = await tapShare();
        t.equal(m3.runId, m1.runId, 'runId persists across Fact cards detour back to same finish');

        // Post-Loss Undo -> restores 480 & 40 placements, retires sharing, and keeps games count 1 on re-finish!
        await f.click('#b-ovundo');
        await host.settle();
        const afterUndo = await f.evaluate(() => ({
          scene: S.scene, score: S.score, placed: S.placed, over: S.over,
          snap: UI.shareSnapshot, shareVis: !$('ov-share-row').hidden,
        }));
        t.equal([afterUndo.scene, afterUndo.score, afterUndo.placed, afterUndo.over, afterUndo.snap, afterUndo.shareVis],
          ['game', 480, 40, false, null, false], 'Undo restores 480/40 and retires shareSnapshot');

        // Re-finish same run -> fresh runId, local games count stays 1!
        await f.evaluate(() => window.__game.act('place', 0, 0, 1));
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        const m4 = await tapShare();
        t.expect(m4.runId !== m1.runId, 're-finish after Undo gets a fresh runId');
        t.equal(await f.evaluate(() => SAVE.stats.games), 1, 'local games count remains 1 across Undo + re-finish');

        // Play again & finish fresh run -> third distinct runId!
        await f.click('#b-again');
        await host.settle();
        await f.evaluate(b => {
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 120, ptsPlace: 120, placed: 5, undoLeft: 0, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        const m5 = await tapShare();
        t.expect(m5.runId !== m1.runId && m5.runId !== m4.runId, 'replay finish gets a distinct third runId');

        // Two-tab competing Daily over midnight: stronger peer record (900) survives lower stale finish (300) & Undo!
        await f.evaluate(([k, b]) => {
          // Tab 1 starts Daily 2026-12-12.
          newGame({ mode: 'daily', date: '2026-12-12', seed: 801 });
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 299, ptsPlace: 299, placed: 12, undoLeft: 1, over: false, won: false });
          // Meanwhile Tab 2 finishes 2026-12-12 with 900 and saves to localStorage!
          const stored = JSON.parse(localStorage.getItem(k));
          stored.best.daily['2026-12-12'] = 900;
          stored.daily.played = Array.from(new Set([...(stored.daily.played || []), '2026-12-12']));
          localStorage.setItem(k, JSON.stringify(stored));
          // Clock advances past local midnight to 2026-12-13.
          const OrigDate = Date;
          window.__OrigDate = OrigDate;
          window.Date = class extends OrigDate {
            constructor(...a) { super(...(a.length ? a : [2026, 11, 13, 0, 10, 0])); }
            static now() { return new OrigDate(2026, 11, 13, 0, 10, 0).getTime(); }
          };
          window.__game.act('place', 0, 0, 1);
        }, [KEY, doomedBoard()]);
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        const dm1 = await tapShare();
        t.equal([dm1.board, dm1.dimensions.date, dm1.value], ['daily', '2026-12-12', 300], 'stale tab shares its actual 2026-12-12 attempt (300)');
        await f.click('#b-ovundo');
        await host.settle();
        await f.evaluate(() => window.__game.act('place', 0, 0, 1));
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        const dm2 = await tapShare();
        t.expect(dm2.runId !== dm1.runId, 're-finished stale Daily gets fresh runId');
        const dailyStore = await f.evaluate(k => {
          const sv = JSON.parse(localStorage.getItem(k));
          return { best: sv.best.daily['2026-12-12'], playedCount: sv.daily.played.filter(d => d === '2026-12-12').length };
        }, KEY);
        t.equal(dailyStore, { best: 900, playedCount: 1 }, 'stronger peer Daily best (900) and single played-date credit survive');
        await f.evaluate(() => { if (window.__OrigDate) { window.Date = window.__OrigDate; delete window.__OrigDate; } });
      } finally {
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W1-S2-06 standalone HTTP, file:// URL & direct https://www.hsargames.com/g/block-puzzle/ user-activated /scores/?game=block-puzzle link',
    async run(t) {
      const p = t.page;
      const htmlBytes = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');

      // 1. Ordinary standalone HTTP (127.0.0.1) -> zero hosted controls in DOM/focus/a11y, zero postMessage!
      await p.evaluate(() => {
        window.__posted = 0;
        const orig = window.postMessage.bind(window);
        window.postMessage = (...a) => { window.__posted++; return orig(...a); };
      });
      await p.click('#b-records');
      await p.waitForSelector('#sc-records.on');
      const standRec = await p.evaluate(() => ({
        btnAbsent: !$('b-rec-scores'),
        linkAbsent: !$('a-rec-scores'),
        focusables: screenControls($('sc-records')).map(e => e.id || e.textContent.trim()),
        posted: window.__posted,
      }));
      t.equal([standRec.btnAbsent, standRec.linkAbsent, standRec.posted], [true, true, 0],
        'ordinary standalone HTTP mounts no hosted button or production link and sends zero postMessage');
      t.expect(!standRec.focusables.some(x => /High Scores|rec-scores/i.test(x)), 'no hidden score focus stop in standalone');

      await t.game('newGame', { mode: 'classic' });
      await t.game('setState', { scene: 'over', score: 250, placed: 10, over: true, won: false });
      t.equal(await p.isVisible('#b-ov-share'), false, 'ordinary standalone Over hides Share Score');

      // 2. file:// URL -> zero hosted controls, playable locally!
      const ctxFile = await p.context().browser().newContext();
      const fp = await ctxFile.newPage();
      try {
        await fp.goto(pathToFileURL(path.join(REPO_ROOT, 'index.html')).href);
        await fp.waitForFunction(() => !!window.__game);
        await fp.click('#b-records');
        await fp.waitForSelector('#sc-records.on');
        const fileCheck = await fp.evaluate(() => ({
          btnAbsent: !$('b-rec-scores'),
          linkAbsent: !$('a-rec-scores'),
          portalActive: PORTAL.active,
        }));
        t.equal(fileCheck, { btnAbsent: true, linkAbsent: true, portalActive: false }, 'file:// stays strictly local');
      } finally {
        await ctxFile.close();
      }

      // 3. Direct https://www.hsargames.com/g/block-puzzle/ (intercepted locally, zero real network!)
      const ctxProd = await p.context().browser().newContext({ viewport: t.viewport === 'mobile' ? { width: 320, height: 568 } : { width: 1280, height: 800 } });
      const pp = await ctxProd.newPage();
      let navigatedTo = null;
      await pp.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.hostname === 'www.hsargames.com' && (u.pathname === '/g/block-puzzle/' || u.pathname === '/g/block-puzzle')) {
          return route.fulfill({ contentType: 'text/html; charset=utf-8', body: htmlBytes });
        }
        if (u.hostname === 'www.hsargames.com' && u.pathname === '/scores/' && u.search === '?game=block-puzzle') {
          navigatedTo = u.pathname + u.search;
          return route.fulfill({ contentType: 'text/html; charset=utf-8', body: '<!doctype html><title>Scores</title><h1>Scores</h1>' });
        }
        return route.abort();
      });
      try {
        await pp.goto('https://www.hsargames.com/g/block-puzzle/', { waitUntil: 'domcontentloaded' });
        await pp.waitForFunction(() => !!window.__game);
        t.equal(navigatedTo, null, 'direct production route never auto-navigates');

        // Result screen has NO Share Score button outside the hosted player.
        await pp.evaluate(() => {
          window.__game.newGame({ mode: 'classic' });
          window.__game.setState({ scene: 'over', score: 300, placed: 8, over: true, won: false });
        });
        t.equal(await pp.isVisible('#b-ov-share'), false, 'direct production route hides Share Score');

        // Records exposes ONLY the native user-activated link to /scores/?game=block-puzzle!
        await pp.evaluate(() => window.__game.scene('records'));
        await pp.waitForSelector('#sc-records.on');
        const prodRec = await pp.evaluate(() => {
          const a = $('a-rec-scores'), b = $('b-rec-scores');
          const r = a.getBoundingClientRect();
          return {
            btnAbsent: !b,
            linkHidden: a.hidden,
            href: a.getAttribute('href'),
            text: a.textContent.trim(),
            w: r.width, h: r.height,
          };
        });
        t.equal([prodRec.btnAbsent, prodRec.linkHidden, prodRec.href, prodRec.text],
          [true, false, '/scores/?game=block-puzzle', 'High Scores'],
          'direct production route shows native High Scores link to /scores/?game=block-puzzle');
        t.expect(prodRec.w >= 44 && prodRec.h >= 44, 'direct production High Scores link >= 44x44');

        // User-activated click navigates to /scores/?game=block-puzzle!
        await Promise.all([pp.waitForNavigation({ waitUntil: 'domcontentloaded' }), pp.click('#a-rec-scores')]);
        t.equal(navigatedTo, '/scores/?game=block-puzzle', 'activating direct link navigates to /scores/?game=block-puzzle');
      } finally {
        await ctxProd.close();
      }
    },
  },
  {
    name: 'W6-S6-01 hosted PORTAL.open keeps WebAudio suspended across stray input, storage sync, mood & SFX, then resumes <= 150 ms on close',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const baseUrl = p.url();
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });
      let f = null;

      try {
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        f = host.f;
        await f.evaluate(() => {
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', true);
          setSetting('sfx', true);
          setSetting('music', true);
          setSetting('ambience', true);
          setSetting('volume', 0.7);
          setSetting('musicVol', 0.5);
          setSetting('ambVol', 0.5);
        });
        await host.send('ready');
        await host.settle();

        // Unlock live WebAudio via real gesture opening Records.
        if (mobile) await f.tap('#b-records');
        else await f.click('#b-records');
        await f.waitForSelector('#sc-records.on', { timeout: 5000 });
        await f.waitForSelector('#b-rec-scores', { state: 'visible', timeout: 5000 });
        await f.waitForFunction(() => !!(AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held), null, { timeout: 5000 });

        // Install spies inside iframe for createOscillator, createBufferSource, ctx.resume, statechange, and close latency.
        await f.evaluate(() => {
          const spy = window.__w6AudioSpy = {
            armed: false,
            sources: 0,
            resumes: 0,
            runningSeen: 0,
            closedAt: 0,
            resumedAt: 0,
          };
          const origOsc = AU.ctx.createOscillator.bind(AU.ctx);
          const origBuf = AU.ctx.createBufferSource.bind(AU.ctx);
          const origRes = AU.ctx.resume.bind(AU.ctx);
          AU.ctx.createOscillator = function (...a) {
            if (spy.armed && PORTAL.open) spy.sources++;
            return origOsc(...a);
          };
          AU.ctx.createBufferSource = function (...a) {
            if (spy.armed && PORTAL.open) spy.sources++;
            return origBuf(...a);
          };
          AU.ctx.resume = function (...a) {
            if (spy.armed && PORTAL.open) spy.resumes++;
            return origRes(...a);
          };
          AU.ctx.addEventListener('statechange', () => {
            if (spy.armed && PORTAL.open && AU.ctx.state === 'running') spy.runningSeen++;
            if (spy.closedAt && !spy.resumedAt && !PORTAL.open && AU.ctx.state === 'running') {
              spy.resumedAt = performance.now();
            }
          });
        });

        const verifyPortalAudioIsolation = async (label, openTrigger, nextVol, nextMusicVol) => {
          await f.locator(openTrigger).scrollIntoViewIfNeeded();
          if (mobile) await f.tap(openTrigger);
          else await f.click(openTrigger);
          await f.waitForFunction(() => PORTAL.open === true && AU.ctx && AU.ctx.state === 'suspended', null, { timeout: 4000 });

          // Arm spies & check immediate silence right after PORTAL.open suspends audio.
          const rightAfterOpen = await f.evaluate(() => {
            const spy = window.__w6AudioSpy;
            spy.armed = true;
            spy.sources = 0;
            spy.resumes = 0;
            spy.runningSeen = 0;
            spy.closedAt = 0;
            spy.resumedAt = 0;
            HEARD_LOG.length = 0;
            return {
              state: AU.ctx.state,
              held: AU.kit.held,
              timerOn: AU.kit.running,
              smooth: AU.smooth ? AU.smooth.gain.value : -1,
            };
          });
          t.equal(rightAfterOpen.state, 'suspended', `${label}: AU.ctx suspended on PORTAL.open`);
          t.equal(rightAfterOpen.held, true, `${label}: AU.kit.held true on PORTAL.open`);
          t.equal(rightAfterOpen.timerOn, false, `${label}: kit scheduler stopped on PORTAL.open`);
          t.expect(rightAfterOpen.smooth <= 0.001, `${label}: AU.smooth.gain.value <= 0.001 on open (${rightAfterOpen.smooth})`);

          // Hammer capture-phase input, cross-tab storage audio settings, audioMood, sfx, menuLatch, and syncRunningAudio while PORTAL.open === true.
          await f.evaluate(([k, vol, mvol]) => {
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
            window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
            window.dispatchEvent(new PointerEvent('pointerdown', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse' }));
            window.dispatchEvent(new PointerEvent('pointerup', { bubbles: true, cancelable: true, pointerId: 1, pointerType: 'mouse' }));
            const raw = localStorage.getItem(k);
            const sv = raw ? JSON.parse(raw) : defaultSave();
            sv.settings = { ...sv.settings, volume: vol, musicVol: mvol };
            const nextRaw = JSON.stringify(sv);
            localStorage.setItem(k, nextRaw);
            window.dispatchEvent(new StorageEvent('storage', { key: k, oldValue: raw, newValue: nextRaw }));
            audioMood();
            sfx('click');
            menuLatch(1);
            syncRunningAudio();
          }, [KEY, nextVol, nextMusicVol]);

          // Give any accidental async resume/ramp a window to surface.
          await p.waitForTimeout(120);

          const duringOpen = await f.evaluate(() => ({
            portalOpen: PORTAL.open,
            state: AU.ctx.state,
            held: AU.kit.held,
            timerOn: AU.kit.running,
            smooth: AU.smooth ? AU.smooth.gain.value : -1,
            sources: window.__w6AudioSpy.sources,
            resumes: window.__w6AudioSpy.resumes,
            runningSeen: window.__w6AudioSpy.runningSeen,
            heard: HEARD_LOG.slice(),
          }));
          t.equal(duringOpen.portalOpen, true, `${label}: portal still open`);
          t.equal(duringOpen.state, 'suspended', `${label}: AU.ctx stays suspended after stray input & storage`);
          t.equal(duringOpen.runningSeen, 0, `${label}: AU.ctx never entered running while PORTAL.open`);
          t.equal(duringOpen.resumes, 0, `${label}: zero AU.ctx.resume() calls while PORTAL.open`);
          t.equal(duringOpen.held, true, `${label}: AU.kit.held stays true while PORTAL.open`);
          t.equal(duringOpen.timerOn, false, `${label}: kit scheduler stays stopped while PORTAL.open`);
          t.expect(duringOpen.smooth <= 0.001, `${label}: AU.smooth.gain.value stays <= 0.001 (${duringOpen.smooth})`);
          t.equal(duringOpen.sources, 0, `${label}: zero new audio sources started while PORTAL.open`);
          t.equal(duringOpen.heard, [], `${label}: zero heard SFX cues while PORTAL.open`);

          // Valid parent 'closed' -> audio cleanly resumes within 150 ms with updated cross-tab settings.
          await f.evaluate(() => { window.__w6AudioSpy.closedAt = performance.now(); window.__w6AudioSpy.resumedAt = 0; });
          await host.send('closed');
          await f.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held && AU.smooth && AU.smooth.gain.value >= targetMasterGain() * 0.8, null, { timeout: 3000 });
          const afterClose = await f.evaluate(() => {
            const spy = window.__w6AudioSpy;
            spy.armed = false;
            return {
              portalOpen: PORTAL.open,
              state: AU.ctx.state,
              held: AU.kit.held,
              timerOn: AU.kit.running,
              resumeMs: spy.resumedAt && spy.closedAt ? Math.round(spy.resumedAt - spy.closedAt) : -1,
              smooth: AU.smooth ? AU.smooth.gain.value : -1,
              targetMaster: targetMasterGain(),
              vol: SAVE.settings.volume,
              musicVol: SAVE.settings.musicVol,
            };
          });
          t.equal([afterClose.portalOpen, afterClose.state, afterClose.held, afterClose.timerOn],
            [false, 'running', false, true], `${label}: audio cleanly resumes after valid closed`);
          t.expect(afterClose.resumeMs >= 0 && afterClose.resumeMs <= 150,
            `${label}: AU.ctx resumed within 150 ms (${afterClose.resumeMs} ms)`);
          t.equal([afterClose.vol, afterClose.musicVol], [nextVol, nextMusicVol],
            `${label}: cross-tab volume/musicVol synced cleanly`);
          t.expect(afterClose.smooth >= afterClose.targetMaster * 0.8,
            `${label}: AU.smooth ramped back toward updated target (${afterClose.smooth.toFixed(3)} vs ${afterClose.targetMaster.toFixed(3)})`);
        };

        // 1. Test on #sc-records via #b-rec-scores.
        await verifyPortalAudioIsolation('records', '#b-rec-scores', 0.85, 0.75);

        // 2. Test on #sc-over via #b-ov-share.
        await f.evaluate(b => {
          newGame({ mode: 'classic', seed: 740 });
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 250, ptsPlace: 250, placed: 12, undoLeft: 1, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        await f.waitForSelector('#b-ov-share', { state: 'visible', timeout: 5000 });
        await f.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held, null, { timeout: 4000 });
        await verifyPortalAudioIsolation('over', '#b-ov-share', 0.65, 0.45);
      } finally {
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W6-S6-02 hosted PORTAL.open & #clue-sheet pause notices across visibility toggles and resume/clear .above notices on close or postMessage error',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const baseUrl = p.url();
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });
      let f = null;

      try {
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        f = host.f;
        await f.evaluate(() => {
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
        });
        await host.send('ready');
        await host.settle();

        const setHidden = h => f.evaluate(hidden => {
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden });
          document.dispatchEvent(new Event('visibilitychange'));
        }, h);

        // 1. #sc-records with active .above toast (2,500 ms TTL) -> open High Scores -> hide/show -> wait 1,200 ms -> valid 'closed' -> resumes & clears, unblocking Channel 1!
        await f.click('#b-records');
        await f.waitForSelector('#sc-records.on', { timeout: 5000 });
        await f.waitForSelector('#b-rec-scores', { state: 'visible', timeout: 5000 });

        await f.evaluate(() => { toast('Saved notice', 'Paused while hosted dialog is open.', 1200, { above: true }); });
        await p.waitForTimeout(150);
        if (mobile) await f.tap('#b-rec-scores');
        else await f.click('#b-rec-scores');
        await f.waitForFunction(() => PORTAL.open === true, null, { timeout: 4000 });

        // Hide/show visibility cycle while PORTAL.open === true must NOT resume the .above timer!
        await setHidden(true);
        await setHidden(false);
        await p.waitForTimeout(1200);

        const duringOpen = await f.evaluate(() => ({
          portalOpen: PORTAL.open,
          on: $('toast').classList.contains('on'),
          above: $('toast').classList.contains('above'),
          timer: toastTimer,
          rem: pausedAboveRem,
        }));
        t.equal([duringOpen.portalOpen, duringOpen.on, duringOpen.above, duringOpen.timer],
          [true, true, true, 0], 'records: .above toast stays visible and paused across visibility toggle while PORTAL.open');
        t.expect(duringOpen.rem >= 400, `records: remaining TTL preserved in pausedAboveRem (${duringOpen.rem})`);

        // Queue a normal Channel 1 toast while .above is blocking it.
        await f.evaluate(() => { toast('Queued channel 1', 'Displays once above clears.', 900); });
        t.equal(await f.evaluate(() => chan1ToastQueue.length > 0), true, 'records: Channel 1 toast queued while .above active');

        // Send valid 'closed' -> .above countdown resumes immediately and clears automatically!
        await host.send('closed');
        await f.waitForFunction(() => !PORTAL.open, null, { timeout: 4000 });
        const rightAfterClose = await f.evaluate(() => ({
          portalOpen: PORTAL.open,
          timer: toastTimer,
          rem: pausedAboveRem,
          on: $('toast').classList.contains('on'),
          above: $('toast').classList.contains('above'),
        }));
        t.equal(rightAfterClose.portalOpen, false, 'records: portal closed');
        t.expect(rightAfterClose.timer !== 0 || !rightAfterClose.above,
          `records: .above timer resumed on closed (timer=${rightAfterClose.timer}, rem=${rightAfterClose.rem}, above=${rightAfterClose.above})`);
        t.equal(rightAfterClose.rem, 0, 'records: pausedAboveRem consumed on resume');

        // Wait for resumed TTL to expire and remove .on/.above automatically.
        await f.waitForFunction(() => !$('toast').classList.contains('on') && !$('toast').classList.contains('above'), null, { timeout: 3000 });
        // Confirm Channel 1 is unblocked: a normal Channel 1 toast displays cleanly now.
        const ch1Check = await f.evaluate(() => {
          toast('Channel 1 ready', 'Unblocked after above cleared.', 800);
          return {
            on: $('toast').classList.contains('on'),
            above: $('toast').classList.contains('above'),
            txt: $('toast').textContent,
          };
        });
        t.equal([ch1Check.on, ch1Check.above], [true, false], 'records: Channel 1 displays cleanly once .above clears');
        await f.evaluate(() => hideToast(true));

        // 2. #sc-over with active .above toast -> postMessage throws (catch rollback) -> .above resumes & clears!
        await f.evaluate(b => {
          newGame({ mode: 'classic', seed: 741 });
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 260, ptsPlace: 260, placed: 12, undoLeft: 1, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        await f.waitForSelector('#b-ov-share', { state: 'visible', timeout: 5000 });

        await f.evaluate(() => {
          toast('Error rollback notice', 'Should clear after postMessage catch.', 800, { above: true });
          const origPM = window.parent.postMessage;
          window.parent.postMessage = () => {
            window.parent.postMessage = origPM;
            throw new Error('simulated postMessage failure');
          };
          portalShareResult($('b-ov-share'));
        });
        const afterCatch = await f.evaluate(() => ({
          portalOpen: PORTAL.open,
          timer: toastTimer,
          rem: pausedAboveRem,
          above: $('toast').classList.contains('above'),
        }));
        t.equal(afterCatch.portalOpen, false, 'over catch: PORTAL.open reset to false');
        t.expect(afterCatch.timer !== 0 && afterCatch.rem === 0,
          `over catch: .above timer resumed on postMessage error (timer=${afterCatch.timer}, rem=${afterCatch.rem})`);
        await f.waitForFunction(() => !$('toast').classList.contains('on') && !$('toast').classList.contains('above'), null, { timeout: 2500 });

        // 3. Spring Trail #clue-sheet open -> visibilitychange hide/show must NOT resume suspended notices behind #clue-sheet!
        await f.evaluate(() => {
          newGame({ mode: 'trail', level: 'display-spring' });
          hideToast(true);
          clearGoalToasts();
          goalQueue.push(GOALS[0]);
          showGoalToast(900);
          readClue();
        });
        await f.waitForFunction(() => $('clue-sheet').open === true, null, { timeout: 3000 });
        await setHidden(true);
        await setHidden(false);
        await p.waitForTimeout(200);
        const duringClue = await f.evaluate(() => ({
          clueOpen: $('clue-sheet').open,
          achOn: $('achtoast').classList.contains('on'),
          hasPausedGoal: !!pausedGoal,
          goalTimer,
        }));
        t.equal([duringClue.clueOpen, duringClue.achOn, duringClue.hasPausedGoal, duringClue.goalTimer],
          [true, false, true, 0], 'clue-sheet: suspended notice stays paused across visibility toggle while clue dialog is open');

        // Closing #clue-sheet resumes the suspended goal notice cleanly.
        await f.evaluate(() => closeClue(true));
        await f.waitForFunction(() => !$('clue-sheet').open && $('achtoast').classList.contains('on'), null, { timeout: 2500 });
        await f.waitForFunction(() => !$('achtoast').classList.contains('on'), null, { timeout: 3000 });
      } finally {
        if (f) await f.evaluate(() => {
          try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); } catch (_) {}
        }).catch(() => {});
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W6-P-N02 hosted PORTAL.heldKeys clears on open, close, error, blur & hide so first fresh Escape/Enter works while carried repeats stay blocked',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const baseUrl = p.url();
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      if (mobile) await p.setViewportSize({ width: 320, height: 568 });
      let f = null;

      try {
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        f = host.f;
        await f.evaluate(() => {
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
        });
        await host.send('ready');
        await host.settle();

        // 1. #sc-records: open High Scores, dispatch Escape & Enter keydowns without keyup, close, verify heldKeys empty, repeat blocked, and FIRST fresh Escape returns to Title!
        await f.click('#b-records');
        await f.waitForSelector('#sc-records.on', { timeout: 5000 });
        await f.waitForSelector('#b-rec-scores', { state: 'visible', timeout: 5000 });
        if (mobile) await f.tap('#b-rec-scores');
        else await f.click('#b-rec-scores');
        await f.waitForFunction(() => PORTAL.open === true, null, { timeout: 4000 });

        await f.evaluate(() => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
        });
        t.equal(await f.evaluate(() => PORTAL.heldKeys.size), 2, 'records: keys dispatched while PORTAL.open recorded in heldKeys');

        await host.send('closed');
        await f.waitForFunction(() => !PORTAL.open, null, { timeout: 4000 });
        const afterRecClose = await f.evaluate(() => {
          const size = PORTAL.heldKeys.size;
          // Carried-over repeat inside 350 ms window must still be suppressed.
          const repEv = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', repeat: true, bubbles: true, cancelable: true });
          window.dispatchEvent(repEv);
          const sceneAfterRep = S.scene;
          // Fresh non-repeat Enter must NOT be swallowed by heldKeys.
          const enterEv = new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', repeat: false, bubbles: true, cancelable: true });
          window.dispatchEvent(enterEv);
          // Single fresh non-repeat Escape must close #sc-records back to #sc-title on the VERY FIRST press!
          const freshEsc = new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', repeat: false, bubbles: true, cancelable: true });
          window.dispatchEvent(freshEsc);
          return {
            size,
            repPrevented: repEv.defaultPrevented,
            sceneAfterRep,
            enterSwallowed: enterEv.defaultPrevented,
            sceneAfterFreshEsc: S.scene,
          };
        });
        t.equal(afterRecClose.size, 0, 'records: PORTAL.heldKeys cleared on valid closed');
        t.equal([afterRecClose.repPrevented, afterRecClose.sceneAfterRep], [true, 'records'],
          'records: carried-over repeat Escape within guard window stays blocked');
        t.equal(afterRecClose.enterSwallowed, false, 'records: fresh non-repeat Enter is not swallowed after closed');
        t.equal(afterRecClose.sceneAfterFreshEsc, 'title', 'records: first fresh Escape immediately returns to #sc-title');

        // 2. #sc-over: open Share Score, dispatch Escape & Enter keydowns without keyup, close, verify heldKeys empty and FIRST fresh Escape returns to #sc-title!
        await f.evaluate(b => {
          newGame({ mode: 'classic', seed: 742 });
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 260, ptsPlace: 260, placed: 12, undoLeft: 1, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        await f.waitForSelector('#b-ov-share', { state: 'visible', timeout: 5000 });
        if (mobile) await f.tap('#b-ov-share');
        else await f.click('#b-ov-share');
        await f.waitForFunction(() => PORTAL.open === true, null, { timeout: 4000 });

        await f.evaluate(() => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
        });
        await host.send('closed');
        await f.waitForFunction(() => !PORTAL.open, null, { timeout: 4000 });
        const afterOvClose = await f.evaluate(() => {
          const size = PORTAL.heldKeys.size;
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', repeat: false, bubbles: true, cancelable: true }));
          return { size, scene: S.scene };
        });
        t.equal([afterOvClose.size, afterOvClose.scene], [0, 'title'],
          'over: PORTAL.heldKeys empty on close and first fresh Escape immediately closes #sc-over to #sc-title');

        // 3. window.blur, visibilitychange hidden, open & postMessage error all clear PORTAL.heldKeys!
        await f.click('#b-records');
        await f.waitForSelector('#sc-records.on', { timeout: 5000 });
        await f.waitForSelector('#b-rec-scores', { state: 'visible', timeout: 5000 });
        if (mobile) await f.tap('#b-rec-scores');
        else await f.click('#b-rec-scores');
        await f.waitForFunction(() => PORTAL.open === true, null, { timeout: 4000 });

        const lifecycleClears = await f.evaluate(() => {
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', bubbles: true, cancelable: true }));
          const beforeBlur = PORTAL.heldKeys.size;
          window.dispatchEvent(new Event('blur'));
          const afterBlur = PORTAL.heldKeys.size;

          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', code: 'Enter', bubbles: true, cancelable: true }));
          const beforeHide = PORTAL.heldKeys.size;
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
          document.dispatchEvent(new Event('visibilitychange'));
          const afterHide = PORTAL.heldKeys.size;
          Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
          document.dispatchEvent(new Event('visibilitychange'));
          return { beforeBlur, afterBlur, beforeHide, afterHide };
        });
        t.equal(lifecycleClears, { beforeBlur: 1, afterBlur: 0, beforeHide: 1, afterHide: 0 },
          'window.blur and visibilitychange(hidden) both clear PORTAL.heldKeys');
        await host.send('closed');
        await f.waitForFunction(() => !PORTAL.open, null, { timeout: 4000 });

        // postMessage error catch clears stale heldKeys and keeps fresh Escape working.
        const afterErr = await f.evaluate(() => {
          PORTAL.heldKeys.add('Escape');
          const origPM = window.parent.postMessage;
          window.parent.postMessage = () => {
            window.parent.postMessage = origPM;
            throw new Error('simulated postMessage failure');
          };
          portalOpenScores($('b-rec-scores'));
          const size = PORTAL.heldKeys.size;
          window.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', code: 'Escape', repeat: false, bubbles: true, cancelable: true }));
          return { portalOpen: PORTAL.open, size, scene: S.scene };
        });
        t.equal(afterErr, { portalOpen: false, size: 0, scene: 'title' },
          'postMessage error clears PORTAL.heldKeys and leaves first fresh Escape working');
      } finally {
        if (f) await f.evaluate(() => {
          try { Object.defineProperty(document, 'hidden', { configurable: true, get: () => false }); } catch (_) {}
        }).catch(() => {});
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W6-S3-07 offline solo Undo=3 comfort preserved, Master caps Undo at 1 per round, and >1-undo runs cannot mix into hosted comparison boards',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const baseUrl = p.url();
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };

      const contrastOf = async (frame, sel) => frame.evaluate(s => {
        const el = document.querySelector(s);
        if (!el) return { present: false, contrast: 0, text: '', hidden: true };
        const cs = getComputedStyle(el);
        const bgEl = el.closest('.panel') || document.body;
        const bgCs = getComputedStyle(bgEl);
        const parse = str => (str.match(/\d+/g) || [0, 0, 0]).slice(0, 3).map(Number);
        const lum = str => parse(str).map(n => n / 255).map(n => n <= 0.04045 ? n / 12.92 : ((n + 0.055) / 1.055) ** 2.4).reduce((a, n, i) => a + n * [0.2126, 0.7152, 0.0722][i], 0.05);
        const ratio = (a, b) => Math.max(lum(a) / lum(b), lum(b) / lum(a));
        const r = el.getBoundingClientRect();
        const pb = el.closest('.panel-body');
        const pr = pb ? pb.getBoundingClientRect() : null;
        return {
          present: true,
          hidden: el.hidden || cs.display === 'none' || r.height === 0,
          text: el.textContent.trim(),
          contrast: ratio(cs.color, bgCs.backgroundColor),
          fitsWidth: !pr || (r.left >= pr.left - 1 && r.right <= pr.right + 1),
        };
      }, sel);

      const firstLegalIn = frame => frame.evaluate(() => {
        for (let k = 0; k < 3; k++) {
          if (!S.tray[k]) continue;
          for (let r = 0; r < 9; r++) for (let c = 0; c < 9; c++) {
            if (canPlace(S.board, S.tray[k].id, r, c)) {
              const res = doPlace(k, r, c);
              if (res.ok) return { k, r, c, round: S.round, undoLeft: S.undoLeft };
            }
          }
        }
        throw new Error('No legal placement found');
      });

      try {
        // 1. Settings upfront disclosure & #sc-help copy across Light/Dark & narrow bigText.
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('theme', 'light');
          setSetting('bigText', false);
          setSetting('difficulty', 'standard');
          setSetting('undo', 3);
        });
        await p.click('[data-go="settings"]');
        await p.waitForSelector('#sc-settings.on', { timeout: 5000 });

        const undoOpts = await p.evaluate(() => [...$('s-undo').options].map(o => o.value));
        t.equal(undoOpts, ['0', '1', '3'], 'Settings retains offline solo Undo=3 option (CD-WF6-14)');

        const noteStdLight = await contrastOf(p, '#s-undo-note');
        t.equal([noteStdLight.present, noteStdLight.hidden, noteStdLight.fitsWidth], [true, false, true],
          'Settings displays #s-undo-note cleanly for Standard Undo=3');
        t.expect(/solo/i.test(noteStdLight.text) && /high scores/i.test(noteStdLight.text) && /master/i.test(noteStdLight.text),
          `Settings Undo=3 Standard disclosure explains solo-only High Scores & Master 1-undo rule (${noteStdLight.text})`);
        t.expect(noteStdLight.contrast >= 4.5, `Light #s-undo-note contrast >= 4.5 (${noteStdLight.contrast.toFixed(2)})`);
        const undoPill = await p.evaluate(() => {
          const s = $('s-undo'), r = s.getBoundingClientRect();
          return { w: r.width, sw: s.scrollWidth, cw: s.clientWidth };
        });
        t.expect(undoPill.w >= 56 && undoPill.sw <= undoPill.cw + 1,
          `#s-undo select pill stays unshrunk & unclipped (w=${undoPill.w.toFixed(1)}, sw=${undoPill.sw}, cw=${undoPill.cw})`);
        await t.shot('w5-b03-settings-undo3-std');

        await p.selectOption('#s-difficulty', 'master');
        const noteMasterLight = await contrastOf(p, '#s-undo-note');
        t.equal([noteMasterLight.present, noteMasterLight.hidden], [true, false],
          'Settings displays #s-undo-note for Master Undo=3');
        t.expect(/master/i.test(noteMasterLight.text) && /1/.test(noteMasterLight.text),
          `Settings Master disclosure explains 1-undo cap (${noteMasterLight.text})`);

        // Check narrow mobile Dark + bigText visual integrity on Settings.
        if (mobile) {
          await p.setViewportSize({ width: 320, height: 568 });
          await p.evaluate(() => { setSetting('theme', 'dark'); setSetting('bigText', true); });
          await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
          const noteMasterDark = await contrastOf(p, '#s-undo-note');
          t.expect(noteMasterDark.contrast >= 4.5 && noteMasterDark.fitsWidth,
            `320x568 Dark bigText #s-undo-note contrast=${noteMasterDark.contrast.toFixed(2)} fitsWidth=${noteMasterDark.fitsWidth}`);
          await t.shot('w5-b03-settings-undo3-master-320-dark-big');
          await p.setViewportSize(origVp);
          await p.evaluate(() => { setSetting('theme', 'light'); setSetting('bigText', false); });
        } else {
          await t.shot('w5-b03-settings-undo3-master');
        }

        const helpText = await p.textContent('#sc-help');
        t.expect(/master/i.test(helpText) && /1 per round|1 undo/i.test(helpText) && /3-undo|high scores/i.test(helpText),
          '#sc-help documents Master 1-undo cap and 3-undo solo rule');

        // 2. Offline solo round-refill undoLeft across all 6 (classic|springs) x (relaxed|standard|master) with undo=3, plus Master undo=0!
        for (const mode of ['classic', 'springs']) {
          for (const diff of ['relaxed', 'standard', 'master']) {
            const expCap = diff === 'master' ? 1 : 3;
            await p.evaluate(([m, d]) => {
              setSetting('undo', 3);
              setSetting('difficulty', d);
              newGame({ mode: m, seed: 750 });
            }, [mode, diff]);
            const init = await p.evaluate(() => ({ diff: S.diff, undoLeft: S.undoLeft, undoPeak: S.undoPeak, round: S.round, max: undoMax() }));
            t.equal([init.diff, init.undoLeft, init.undoPeak, init.max], [diff, expCap, expCap, expCap],
              `${mode}/${diff} (undo=3): initial undoLeft/undoPeak/undoMax === ${expCap}`);

            // Place 1 piece, Undo once, then place 3 pieces to cross into Round 2 refill.
            await firstLegalIn(p);
            t.equal((await t.game('act', 'undo')).ok, true, `${mode}/${diff}: undo works`);
            t.equal(await p.evaluate(() => S.undoLeft), expCap - 1, `${mode}/${diff}: undoLeft debited to ${expCap - 1}`);
            for (let step = 0; step < 3; step++) await firstLegalIn(p);
            const afterRefill = await p.evaluate(() => ({ round: S.round, undoLeft: S.undoLeft, undoPeak: S.undoPeak }));
            t.equal([afterRefill.round, afterRefill.undoLeft, afterRefill.undoPeak], [2, expCap, expCap],
              `${mode}/${diff} (undo=3): Round 2 refill sets undoLeft === ${expCap}`);
          }
        }

        // Master with undo=0 stays 0 on start and refill.
        await p.evaluate(() => { setSetting('undo', 0); setSetting('difficulty', 'master'); newGame({ mode: 'classic', seed: 751 }); });
        t.equal(await p.evaluate(() => [S.undoLeft, undoMax()]), [0, 0], 'classic/master (undo=0): starts at 0');
        for (let step = 0; step < 3; step++) await firstLegalIn(p);
        t.equal(await p.evaluate(() => S.undoLeft), 0, 'classic/master (undo=0): Round 2 refill stays 0');

        // Standalone offline Classic Standard Undo=3 still persists local SAVE.best and hides #ov-share-row completely!
        await p.evaluate(b => {
          setSetting('undo', 3);
          setSetting('difficulty', 'standard');
          newGame({ mode: 'classic', seed: 752 });
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 420, ptsPlace: 420, placed: 12, undoLeft: 0, undoPeak: 3, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await p.waitForSelector('#sc-over.on', { timeout: 6000 });
        const standaloneCheck = await p.evaluate(() => ({
          best: SAVE.best.classic,
          shareHidden: $('ov-share-row').hidden,
          shareBtn: !$('b-ov-share'),
          shareNote: !$('ov-share-note'),
        }));
        t.equal(standaloneCheck, { best: 421, shareHidden: true, shareBtn: true, shareNote: true },
          'offline standalone Classic Standard Undo=3 saves local best and mounts zero hosted controls/notes');

        // 3. Hosted /play/block-puzzle/: Undo=3 gates Relaxed/Standard Classic & Springs, permits Master (capped at 1), Daily, Trail, and blocks mid-run toggle bypass!
        if (mobile) await p.setViewportSize({ width: 320, height: 568 });
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        const f = host.f;
        await f.evaluate(() => {
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('undo', 3);
        });
        await host.send('ready');
        await host.settle();

        for (const mode of ['classic', 'springs']) {
          for (const diff of ['relaxed', 'standard', 'master']) {
            const isSp = mode === 'springs';
            await f.evaluate(([m, d, b, sp]) => {
              setSetting('undo', 3);
              setSetting('difficulty', d);
              newGame({ mode: m, seed: 760 });
              if (sp) {
                window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], springs: 46, round: 35, score: 310, ptsPlace: 310, heat: 0, placed: 12, undoLeft: 1, over: false, won: false });
                window.__game.act('place', 0, 0, 0);
              } else {
                window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 310, ptsPlace: 310, placed: 12, undoLeft: 1, over: false, won: false });
                window.__game.act('place', 0, 0, 1);
              }
            }, [mode, diff, isSp ? springs47WinBoard() : doomedBoard(), isSp]);
            await f.waitForSelector('#sc-over.on', { timeout: 6000 });
            const hostedRes = await f.evaluate(() => ({
              diff: S.diff,
              score: S.score,
              undoPeak: S.undoPeak,
              hasSnap: !!UI.shareSnapshot,
              hasBtn: !!$('b-ov-share'),
              rowHidden: $('ov-share-row').hidden,
              noteText: $('ov-share-note')?.textContent.trim() || '',
            }));
            if (diff === 'master') {
              t.equal([hostedRes.undoPeak, hostedRes.hasSnap, hostedRes.hasBtn, hostedRes.rowHidden],
                [1, true, true, false], `hosted ${mode}/master (undo=3 setting): capped at 1 undo and eligible to Share Score`);
              const before = (await host.msgs()).length;
              await f.locator('#b-ov-share').scrollIntoViewIfNeeded();
              if (mobile) await f.tap('#b-ov-share');
              else await f.click('#b-ov-share');
              await host.settle();
              const all = await host.msgs();
              t.equal(all.length, before + 1, `hosted ${mode}/master: Share Score sends 1 message`);
              t.equal([all.at(-1).data.board, all.at(-1).data.dimensions.difficulty, all.at(-1).data.value],
                [mode, 'master', hostedRes.score], `hosted ${mode}/master: exact share payload`);
              await host.send('closed');
              await host.settle();
            } else {
              t.equal([hostedRes.undoPeak, hostedRes.hasSnap, hostedRes.hasBtn, hostedRes.rowHidden],
                [3, false, false, false], `hosted ${mode}/${diff} (undo=3): gated from Share Score with visible disclosure`);
              t.expect(/3-undo/i.test(hostedRes.noteText) && /0 or 1 undo/i.test(hostedRes.noteText),
                `hosted ${mode}/${diff}: #ov-share-note explains 0-1 undo High Scores rule (${hostedRes.noteText})`);
              const noteAudit = await contrastOf(f, '#ov-share-note');
              t.expect(noteAudit.contrast >= 4.5 && noteAudit.fitsWidth,
                `hosted ${mode}/${diff}: #ov-share-note contrast=${noteAudit.contrast.toFixed(2)} fitsWidth=${noteAudit.fitsWidth}`);
              const before = (await host.msgs()).length;
              const attempted = await f.evaluate(() => portalShareResult());
              t.equal([attempted, (await host.msgs()).length], [false, before],
                `hosted ${mode}/${diff}: direct portalShareResult() refuses and sends 0 messages`);
              if (mode === 'classic' && diff === 'standard') await t.shot('w5-b03-hosted-over-undo3-gated');
            }
          }
        }

        // Anti-bypass A: Start Classic Standard with undo=3, place 1 piece, lower setting to 1 mid-run -> STILL gated!
        await f.evaluate(b => {
          setSetting('undo', 3);
          setSetting('difficulty', 'standard');
          newGame({ mode: 'classic', seed: 761 });
          doPlace(0, 0, 0);
          setSetting('undo', 1);
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 280, ptsPlace: 280, placed: 12, undoLeft: 1, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        t.equal(await f.evaluate(() => [!UI.shareSnapshot, !$('b-ov-share'), S.undoPeak]), [true, true, 3],
          'anti-bypass A: lowering Undo setting 3->1 mid-run does not unlock hosted Share Score');

        // W6-S3-03: Start Classic Standard with undo=1, raise setting to 3 mid-run & refill Round 2 -> active run stays locked at 1/round and Share Score eligible!
        await f.evaluate(() => {
          setSetting('undo', 1);
          setSetting('difficulty', 'standard');
          newGame({ mode: 'classic', seed: 762 });
        });
        await firstLegalIn(f);
        await f.evaluate(() => setSetting('undo', 3));
        await firstLegalIn(f);
        await firstLegalIn(f); // triggers Round 2 refill -> stays locked at S.undoCap === 1
        t.equal(await f.evaluate(() => [S.round, S.undoCap, S.undoLeft, S.undoPeak, undoMax()]), [2, 1, 1, 1, 1],
          'W6-S3-03: raising Undo 1->3 mid-run keeps active run locked at 1/round across Round 2 refill');
        await f.evaluate(b => {
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 290, ptsPlace: 290, placed: 12, undoLeft: 1, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        t.equal(await f.evaluate(() => [!!UI.shareSnapshot, !!$('b-ov-share'), S.undoPeak]), [true, true, 1],
          'W6-S3-03: raising Undo 1->3 mid-run preserves active 1-undo run Share Score eligibility');

        // Clean switch BEFORE placing any piece (S.placed === 0): 3 -> 1 restores eligibility cleanly!
        await f.evaluate(b => {
          setSetting('undo', 3);
          setSetting('difficulty', 'standard');
          newGame({ mode: 'classic', seed: 763 });
          setSetting('undo', 1);
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 295, ptsPlace: 295, placed: 12, undoLeft: 1, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        t.equal(await f.evaluate(() => [!!UI.shareSnapshot, !!$('b-ov-share'), S.undoPeak]), [true, true, 1],
          'lowering Undo 3->1 before first move cleanly keeps Share Score eligible');

        // Daily Soak & Spring Trail remain Share Score eligible even while SAVE.settings.undo === 3!
        await f.evaluate(b => {
          setSetting('undo', 3);
          newGame({ mode: 'daily', date: '2026-12-12', seed: 764 });
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 330, ptsPlace: 330, placed: 12, undoLeft: 1, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f.waitForSelector('#sc-over.on', { timeout: 6000 });
        t.equal(await f.evaluate(() => [!!UI.shareSnapshot, !!$('b-ov-share'), S.undoPeak]), [true, true, 1],
          'Daily Soak remains fixed at 1 undo and Share Score eligible while Settings undo=3');

        await f.evaluate(() => {
          newGame({ mode: 'trail', level: 'display-spring' });
          window.__game.act('place', 0, 8, 3);
        });
        await f.waitForSelector('#sc-win.on', { timeout: 6000 });
        t.equal(await f.evaluate(() => [!!UI.shareSnapshot, !!$('b-win-share')]), [true, true],
          'Spring Trail win remains Share Score eligible while Settings undo=3');
      } finally {
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.setViewportSize(origVp);
      }
    },
  },
  {
    name: 'W6-S3-03 mid-run undo setting change preserves active run cap, unlock flush, resume & hosted eligibility',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const baseUrl = p.url();
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      try {
        if (mobile) await p.setViewportSize({ width: 320, height: 568 });
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        const f = host.f;
        await f.evaluate(() => {
          setSetting('tipsSeen', true);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('undo', 1);
          setSetting('difficulty', 'standard');
          SAVE.eraMax = 0;
          SAVE.best.classic = 0;
          persist();
          newGame({ mode: 'classic', seed: 803 });
          window.__game.setState({
            scene: 'game',
            board: new Array(81).fill(0),
            tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }],
            round: 1, refilledRound: 1,
            score: 199, ptsPlace: 199, era: 0, placed: 0,
            undoCap: 1, undoLeft: 1, undoPeak: 1, undoSpent: false, undoStack: [],
          });
        });
        await host.send('ready');
        await host.settle();

        // Move 1 crosses Era 1 (200 pts): staged while within 1-undo reach.
        t.equal(await f.evaluate(() => window.__game.act('place', 0, 0, 0).ok), true, 'Move 1 places cleanly');
        t.equal(await f.evaluate(() => [S.placed, S.era, SAVE.eraMax, S.undoCap, S.undoLeft, S.undoPeak]),
          [1, 1, 0, 1, 1, 1], 'Move 1 stages Era 1 within 1-undo reach');

        // Open Pause -> Settings and raise Undos per round from 1 -> 3 mid-run.
        await f.evaluate(() => pauseGame());
        await f.waitForSelector('#sc-pause.on', { timeout: 4000 });
        if (mobile) await f.tap('#sc-pause [data-go="settings"]'); else await f.click('#sc-pause [data-go="settings"]');
        await f.waitForSelector('#sc-settings.on', { timeout: 4000 });
        await f.selectOption('#s-undo', '3');
        const noteState = await f.evaluate(() => ({
          hidden: $('s-undo-note').hidden,
          text: $('s-undo-note').textContent.trim(),
          hasWhy: $('s-undo-note').classList.contains('set-why'),
          setting: SAVE.settings.undo,
        }));
        t.equal([noteState.hidden, noteState.hasWhy, noteState.setting], [false, false, 3],
          'mid-run 1->3 change updates SAVE.settings.undo and highlights #s-undo-note');
        t.expect(/Applies to your next game/i.test(noteState.text) && /1\/round/i.test(noteState.text),
          `#s-undo-note discloses next-game lock (${noteState.text})`);
        const noteAudit = await contrastOf(f, '#s-undo-note');
        t.expect(noteAudit.contrast >= 4.5 && noteAudit.fitsWidth,
          `#s-undo-note contrast=${noteAudit.contrast.toFixed(2)} >= 4.5 fitsWidth=${noteAudit.fitsWidth}`);
        await t.shot('w6-s3-03-settings-undo-next-game');
        if (process.env.W6_B01_OUT) {
          const outDir = path.join(process.env.W6_B01_OUT, 'frames', 'w6-s3-03', t.viewport);
          fs.mkdirSync(outDir, { recursive: true });
          await p.screenshot({ path: path.join(outDir, 'settings-undo-next-game.png') });
        }

        // Close Settings -> Resume play.
        if (mobile) await f.tap('#sc-settings [data-close]'); else await f.click('#sc-settings [data-close]');
        await f.waitForSelector('#sc-pause.on', { timeout: 4000 });
        if (mobile) await f.tap('#b-resume'); else await f.click('#b-resume');
        await f.waitForSelector('#sc-pause.on', { state: 'detached', timeout: 4000 });

        // Active run must preserve undoMax() === 1 and snapCanBeUndone() must use locked cap 1 (not setting 3!).
        t.equal(await f.evaluate(() => [undoMax(), S.undoCap, S.undoLeft, S.undoPeak]), [1, 1, 1, 1],
          'after mid-run 1->3 change, active run keeps undoMax/undoCap/undoLeft/undoPeak === 1');

        // Move 2 pushes Move 1 past 1-undo reach (d=2, remTray=1 -> d+remTray=3 > locked cap 1).
        t.equal(await f.evaluate(() => window.__game.act('place', 1, 0, 2).ok), true, 'Move 2 places cleanly');
        t.equal(await f.evaluate(() => [snapCanBeUndone(0, S), SAVE.eraMax, S.undoCap, undoMax()]),
          [false, 1, 1, 1], 'snapCanBeUndone(0) uses locked cap 1 (not setting 3) and flushes Era 1 monotonically');

        // Move 3 finishes Round 1 tray -> Round 2 refills to locked cap 1 (NOT 3!).
        t.equal(await f.evaluate(() => window.__game.act('place', 2, 0, 4).ok), true, 'Move 3 triggers Round 2 refill');
        t.equal(await f.evaluate(() => [S.round, S.undoCap, S.undoLeft, S.undoPeak, undoMax()]),
          [2, 1, 1, 1, 1], 'Round 2 refill preserves locked cap 1 and undoPeak 1');

        // Persist + reload + resume while SAVE.settings.undo === 3 -> Round 3 refill still uses locked cap 1!
        await f.evaluate(() => saveResume());
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        const host2 = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        const f2 = host2.f;
        await host2.send('ready');
        await host2.settle();
        await f2.evaluate(() => resumeSaved('classic'));
        t.equal(await f2.evaluate(() => [SAVE.settings.undo, S.undoCap, S.undoLeft, S.undoPeak, undoMax()]),
          [3, 1, 1, 1, 1], 'resumed Classic run keeps locked undoCap=1 even while SAVE.settings.undo===3');
        await f2.evaluate(() => {
          window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], round: 2, refilledRound: 2, undoLeft: 0 });
          window.__game.act('place', 0, 0, 0);
          window.__game.act('place', 1, 0, 2);
          window.__game.act('place', 2, 0, 4);
        });
        t.equal(await f2.evaluate(() => [S.round, S.undoCap, S.undoLeft, S.undoPeak, undoMax()]),
          [3, 1, 1, 1, 1], 'resumed Classic Round 3 refill still uses locked undoCap=1');

        // Finishing the resumed 1-undo run keeps hosted Share Score eligible and sends a valid message!
        await f2.evaluate(b => {
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 345, ptsPlace: 345, placed: 12, undoLeft: 1, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f2.waitForSelector('#sc-over.on', { timeout: 6000 });
        t.equal(await f2.evaluate(() => [!!UI.shareSnapshot, !!$('b-ov-share'), S.undoCap, S.undoPeak, S.undosUsed]),
          [true, true, 1, 1, 0], 'active run stays Share Score eligible after mid-run 1->3 setting change');
        const beforeShare = (await host2.msgs()).length;
        await f2.locator('#b-ov-share').scrollIntoViewIfNeeded();
        if (mobile) await f2.tap('#b-ov-share'); else await f2.click('#b-ov-share');
        await host2.settle();
        const msgs = await host2.msgs();
        t.equal(msgs.length, beforeShare + 1, 'hosted Share Score sends 1 message for preserved 1-undo run');
        t.equal([msgs.at(-1).data.board, msgs.at(-1).data.dimensions.difficulty, msgs.at(-1).data.value],
          ['classic', 'standard', 346], 'hosted Share Score payload matches finished Classic Standard score');
        await host2.send('closed');
        await host2.settle();

        // Also check Springs mid-run lock + save/resume in RUN_KEY while SAVE.settings.undo === 3.
        await f2.evaluate(() => {
          setSetting('undo', 1);
          setSetting('difficulty', 'standard');
          newGame({ mode: 'springs', seed: 804 });
          window.__game.setState({ board: new Array(81).fill(0), tray: [{ id: 'o1' }, { id: 'o1' }, { id: 'o1' }], round: 1, refilledRound: 1, undoCap: 1, undoLeft: 1, undoPeak: 1 });
          window.__game.act('place', 0, 0, 0);
          setSetting('undo', 3);
          saveResume();
        });
        await f2.evaluate(() => resumeSaved('springs'));
        await f2.evaluate(() => {
          window.__game.act('place', 1, 0, 2);
          window.__game.act('place', 2, 0, 4);
        });
        t.equal(await f2.evaluate(() => [S.mode, S.round, S.undoCap, S.undoLeft, S.undoPeak, undoMax()]),
          ['springs', 2, 1, 1, 1, 1], 'Springs mid-run 1->3 change + RUN_KEY resume preserves locked undoCap=1 across refill');

        // Starting a subsequent NEW Classic Standard game applies saved undo=3 and keeps it gated off hosted High Scores!
        await f2.evaluate(b => {
          newGame({ mode: 'classic', seed: 805 });
          window.__nextGameInit = [S.undoCap, S.undoLeft, S.undoPeak, undoMax()];
          window.__game.setState({ scene: 'game', board: b, tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }], score: 350, ptsPlace: 350, placed: 12, undoLeft: 3, over: false, won: false });
          window.__game.act('place', 0, 0, 1);
        }, doomedBoard());
        await f2.waitForSelector('#sc-over.on', { timeout: 6000 });
        t.equal(await f2.evaluate(() => [...window.__nextGameInit, !UI.shareSnapshot, !$('b-ov-share'), S.undoPeak]),
          [3, 3, 3, 3, true, true, 3], 'subsequent new Classic Standard run receives undo=3 and stays gated off hosted High Scores');
      } finally {
        await p.unroute('**/play/block-puzzle/').catch(() => {});
        await p.setViewportSize(origVp);
      }
    },
  },
];
