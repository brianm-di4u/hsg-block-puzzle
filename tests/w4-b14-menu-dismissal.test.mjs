// W4-S5-10 (thermal_audio_dismissal / G11-P03 / G05-P02):
// Centralized glazed-ceramic / antique-brass menu latch across all deliberate
// user-initiated menu & sub-overlay dismissals (Back, Close, Backdrop, Escape,
// Controller B, caught Android Back) from both Title and Pause, plus local score
// buttons (#b-records, hosted #b-rec-scores/#b-ov-share, direct #a-rec-scores)
// strictly on activation, while keeping Resume, Undo, mute, held pause bed,
// programmatic transitions, and canceled pointer gestures intact.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const CHANNEL = 'hsg-scores-v1';
const GAME = 'block-puzzle';

function writeTrace(name, data) {
  const dir = process.env.W4_B14_TRACE_DIR;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2));
}

async function installAudioSpy(target) {
  await target.evaluate(() => {
    if (window.__b14Spy) return;
    window.__b14Spy = true;
    window.__b14CurCue = null;
    window.__b14Sfx = [];
    window.__b14Oscs = [];

    const origCreateOsc = AudioContext.prototype.createOscillator;
    AudioContext.prototype.createOscillator = function (...args) {
      const osc = origCreateOsc.apply(this, args);
      const cue = window.__b14CurCue;
      if (cue) {
        const rec = { cue, fStart: null, fEnd: null, startAt: null, stopAt: null };
        const origSet = osc.frequency.setValueAtTime.bind(osc.frequency);
        const origExp = osc.frequency.exponentialRampToValueAtTime.bind(osc.frequency);
        const origStart = osc.start.bind(osc);
        const origStop = osc.stop.bind(osc);
        osc.frequency.setValueAtTime = (v, t) => { if (rec.fStart == null) rec.fStart = v; return origSet(v, t); };
        osc.frequency.exponentialRampToValueAtTime = (v, t) => { rec.fEnd = v; return origExp(v, t); };
        osc.start = (t) => { rec.startAt = t; return origStart(t); };
        osc.stop = (t) => { rec.stopAt = t; return origStop(t); };
        window.__b14Oscs.push(rec);
      }
      return osc;
    };

    const origSfx = sfx;
    sfx = function (name, o = {}) {
      window.__b14Sfx.push({
        name,
        dir: o?.dir ?? 0,
        soft: o?.soft ?? null,
        scene: S.scene,
        sound: SAVE.settings.sound,
        sfxOn: SAVE.settings.sfx,
        held: AU.kit ? AU.kit.held : null,
        master: AU.master ? AU.master.gain.value : null,
        ctxState: AU.ctx ? AU.ctx.state : null,
      });
      return origSfx(name, o);
    };

    const origPlayCue = playCue;
    playCue = function (name, o, start) {
      const prev = window.__b14CurCue;
      window.__b14CurCue = name;
      try { return origPlayCue(name, o, start); }
      finally { window.__b14CurCue = prev; }
    };
  });
}

async function resetSpy(target) {
  await target.evaluate(() => {
    CUE_LOG.length = 0;
    HEARD_LOG.length = 0;
    window.__b14Sfx.length = 0;
    window.__b14Oscs.length = 0;
  });
}

async function readSpy(target) {
  return target.evaluate(() => {
    const ae = document.activeElement;
    const st = window.__game.act('audioState');
    return {
      scene: S.scene,
      cues: CUE_LOG.slice(),
      heard: HEARD_LOG.slice(),
      sfxCalls: window.__b14Sfx.slice(),
      oscs: window.__b14Oscs.slice(),
      audio: st,
      masterGain: AU.master ? AU.master.gain.value : null,
      ctxState: AU.ctx ? AU.ctx.state : null,
      active: {
        id: ae?.id || '',
        dataGo: ae?.getAttribute?.('data-go') || '',
        text: (ae?.textContent || '').trim(),
        inTitle: !!($('sc-title')?.contains(ae)),
        inPause: !!($('sc-pause')?.contains(ae)),
      },
      caught: BG.caught,
      armed: BG.armed,
    };
  });
}

function assertSingleLatch(t, snap, dir, label) {
  const clickCues = snap.cues.filter(c => c === 'click').length;
  const clickHeard = snap.heard.filter(c => c === 'click').length;
  const clickCalls = snap.sfxCalls.filter(c => c.name === 'click');
  const clickOscs = snap.oscs.filter(o => o.cue === 'click');
  t.equal([clickCues, clickHeard, clickCalls.length, clickOscs.length], [1, 1, 1, 2],
    `${label}: exactly 1 click (CUE=${clickCues}, HEARD=${clickHeard}, sfx=${clickCalls.length}, oscs=${clickOscs.length})`);
  if (clickCalls.length === 1) {
    t.equal(clickCalls[0].dir, dir, `${label}: click dir=${dir}`);
  }
  if (clickOscs.length === 2) {
    const [fund, part] = clickOscs;
    const ratio = part.fStart / fund.fStart;
    if (dir < 0) {
      t.expect(fund.fStart >= 840 && fund.fStart <= 880 && fund.fEnd >= 720 && fund.fEnd <= 760 && fund.fStart > fund.fEnd,
        `${label}: descending 860->740 Hz latch (${fund.fStart?.toFixed(1)}->${fund.fEnd?.toFixed(1)})`);
    } else if (dir > 0) {
      t.expect(fund.fStart >= 1100 && fund.fStart <= 1145 && fund.fEnd >= 1255 && fund.fEnd <= 1305 && fund.fEnd > fund.fStart,
        `${label}: rising 1120->1280 Hz latch (${fund.fStart?.toFixed(1)}->${fund.fEnd?.toFixed(1)})`);
    }
    t.expect(Math.abs(ratio - 2.42) < 0.03, `${label}: 2.42x brass partial ratio (${ratio.toFixed(3)})`);
  }
}

function assertSilentClick(t, snap, label, expectZeroMaster = true) {
  const clickCues = snap.cues.filter(c => c === 'click').length;
  const clickHeard = snap.heard.filter(c => c === 'click').length;
  const clickCalls = snap.sfxCalls.filter(c => c.name === 'click').length;
  const clickOscs = snap.oscs.filter(o => o.cue === 'click').length;
  t.equal([clickCues, clickHeard, clickCalls, clickOscs], [0, 0, 0, 0],
    `${label}: zero click cues/oscs (CUE=${clickCues}, HEARD=${clickHeard}, sfx=${clickCalls}, oscs=${clickOscs})`);
  if (expectZeroMaster && snap.masterGain !== null) {
    t.equal(snap.masterGain, 0, `${label}: mute master gain is strictly 0`);
  }
}

async function clickOrTap(p, mobile, selector) {
  if (mobile) await p.tap(selector);
  else await p.click(selector);
}

async function dismissVia(p, mobile, route, opts = {}) {
  const backSel = opts.backSel || '#sc-help [data-back]';
  const closeSel = opts.closeSel || '#sc-help [data-close]';
  const scrimSel = opts.scrimSel || '#sc-help';
  if (route === 'backBtn') {
    await clickOrTap(p, mobile, backSel);
  } else if (route === 'closeBtn') {
    await clickOrTap(p, mobile, closeSel);
  } else if (route === 'backdrop') {
    const pt = await p.evaluate(sel => {
      const sc = document.querySelector(sel);
      const panel = sc.querySelector('.panel');
      const sr = sc.getBoundingClientRect();
      const pr = panel.getBoundingClientRect();
      if (pr.top - sr.top >= 8) return { x: Math.round(sr.left + 8), y: Math.round(sr.top + 4) };
      if (pr.left - sr.left >= 8) return { x: Math.round(sr.left + 4), y: Math.round(sr.top + sr.height / 2) };
      return null;
    }, scrimSel);
    if (pt) {
      if (mobile) await p.touchscreen.tap(pt.x, pt.y);
      else await p.mouse.click(pt.x, pt.y);
    } else {
      await p.evaluate(sel => document.querySelector(sel).click(), scrimSel);
    }
  } else if (route === 'escape') {
    await p.keyboard.press('Escape');
  } else if (route === 'padB') {
    await p.evaluate(() => {
      const prev = PAD.connected;
      PAD.connected = true;
      try { padButton('B'); }
      finally { PAD.connected = prev; }
    });
  } else if (route === 'androidBack') {
    const prevCaught = await p.evaluate(() => {
      window.__game.backGuard({ android: true, arm: true });
      return BG.caught;
    });
    await p.evaluate(() => history.back());
    await p.waitForFunction(c => BG.caught > c, prevCaught, { timeout: 3000 });
  }
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function mountHostedParent(page, childUrl, parentPath = '/play/block-puzzle/') {
  const origin = new URL(childUrl).origin;
  const hostUrl = new URL(parentPath, origin).href;
  await page.route(`**${parentPath}`, route => route.fulfill({
    contentType: 'text/html; charset=utf-8',
    body: '<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><style>*{border:0;margin:0;box-sizing:border-box}html,body,iframe{width:100%;height:100%;display:block}</style></head><body><iframe id="game-frame" title="Game"></iframe></body></html>',
  }));
  await page.goto(hostUrl);
  await page.evaluate(({ url, channel, game }) => {
    window.__msgs = [];
    const frame = document.getElementById('game-frame');
    window.addEventListener('message', e => {
      if (e.source === frame.contentWindow) window.__msgs.push({ origin: e.origin, data: e.data });
    });
    window.__send = (type) => frame.contentWindow.postMessage({ channel, game, type }, location.origin);
    frame.src = url;
  }, { url: childUrl, channel: CHANNEL, game: GAME });
  const frameHandle = await page.waitForSelector('#game-frame');
  const f = await frameHandle.contentFrame();
  await f.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
  await f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
  return {
    f,
    msgs: () => page.evaluate(() => window.__msgs.slice()),
    send: type => page.evaluate(tp => window.__send(tp), type),
    settle: () => f.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r)))),
  };
}

export const tests = [
  {
    name: 'W4-S5-10 thermal_audio_dismissal: Title & Pause Help returns (Back, Close, Backdrop, Escape, Controller B, caught Android Back) match enabled and muted',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const trace = { viewport: t.viewport, titleEnabled: {}, titleMuted: {}, pauseEnabled: {}, pauseMuted: {}, extraMenus: {} };

      // Warm audio via a real Title gesture and install spy.
      await clickOrTap(p, mobile, '#sc-title [data-go="help"]');
      await p.waitForSelector('#sc-help.on', { timeout: 4000 });
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 4000 });
      await installAudioSpy(p);
      // Return to Title cleanly first.
      await clickOrTap(p, mobile, '#sc-help [data-back]');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });

      // 1. Title -> Help -> return across Back, Close, Backdrop, Escape, Controller B (Sound ON).
      for (const route of ['backBtn', 'closeBtn', 'backdrop', 'escape', 'padB']) {
        await clickOrTap(p, mobile, '#sc-title [data-go="help"]');
        await p.waitForSelector('#sc-help.on', { timeout: 4000 });
        await resetSpy(p);
        await dismissVia(p, mobile, route);
        const snap = await readSpy(p);
        trace.titleEnabled[route] = snap;
        t.equal(snap.scene, 'title', `title->help ${route}: returned to title`);
        assertSingleLatch(t, snap, -1, `title->help ${route} enabled`);
        t.equal([snap.active.inTitle, snap.active.dataGo], [true, 'help'],
          `title->help ${route}: focus restored to Title How to play`);
      }

      // 2. Title -> Help -> return MUTED (sound: false) and separately SFX-off (sfx: false).
      await t.game('act', 'setting', 'sound', false);
      for (const route of ['backBtn', 'escape', 'padB']) {
        await clickOrTap(p, mobile, '#sc-title [data-go="help"]');
        await p.waitForSelector('#sc-help.on', { timeout: 4000 });
        await resetSpy(p);
        await dismissVia(p, mobile, route);
        const snap = await readSpy(p);
        trace.titleMuted[route] = snap;
        t.equal(snap.scene, 'title', `title->help ${route} muted: returned to title`);
        assertSilentClick(t, snap, `title->help ${route} muted`, true);
        t.equal([snap.active.inTitle, snap.active.dataGo], [true, 'help'],
          `title->help ${route} muted: focus restored to Title How to play`);
      }
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', false);
      await clickOrTap(p, mobile, '#sc-title [data-go="help"]');
      await p.waitForSelector('#sc-help.on', { timeout: 4000 });
      await resetSpy(p);
      await dismissVia(p, mobile, 'escape');
      const sfxOffSnap = await readSpy(p);
      assertSilentClick(t, sfxOffSnap, 'title->help escape sfx=false', false);
      await t.game('act', 'setting', 'sfx', true);

      // 3. Programmatic back(false) / showScene() emits 0 clicks.
      await clickOrTap(p, mobile, '#sc-title [data-go="help"]');
      await p.waitForSelector('#sc-help.on', { timeout: 4000 });
      await resetSpy(p);
      await p.evaluate(() => back(false));
      const progSnap = await readSpy(p);
      t.equal(progSnap.scene, 'title', 'programmatic back(false) switches scene');
      assertSilentClick(t, progSnap, 'programmatic back(false)', false);

      // 4. Live game -> Pause -> Help -> return across Back, Close, Backdrop, Escape, Controller B, caught Android Back (Sound ON).
      await t.game('act', 'setting', 'tipsSeen', true);
      await clickOrTap(p, mobile, '#b-classic');
      await p.waitForFunction(() => S.scene === 'game', null, { timeout: 4000 });
      await p.evaluate(() => window.__game.backGuard({ android: true, arm: true }));
      await clickOrTap(p, mobile, '#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });

      const pauseInit = await readSpy(p);
      t.equal(pauseInit.audio.held, true, 'pause starts with AU.kit.held=true');
      const heldBars = pauseInit.audio.bars;

      for (const route of ['backBtn', 'closeBtn', 'backdrop', 'escape', 'padB', 'androidBack']) {
        await clickOrTap(p, mobile, '#sc-pause [data-go="help"]');
        await p.waitForSelector('#sc-help.on', { timeout: 4000 });
        if (route === 'androidBack') {
          await p.evaluate(() => window.__game.backGuard({ android: true, arm: true }));
        }
        await resetSpy(p);
        await dismissVia(p, mobile, route);
        const snap = await readSpy(p);
        trace.pauseEnabled[route] = snap;
        t.equal(snap.scene, 'pause', `pause->help ${route}: returned to pause`);
        assertSingleLatch(t, snap, -1, `pause->help ${route} enabled`);
        t.equal([snap.active.inPause, snap.active.dataGo], [true, 'help'],
          `pause->help ${route}: focus restored to Pause How to play`);
        t.equal(snap.audio.held, true, `pause->help ${route}: paused bed remains held`);
        t.equal(snap.audio.bars, heldBars, `pause->help ${route}: held music bars do not advance`);
      }

      // 5. Live game -> Pause -> Help -> return MUTED across Back, Escape, Controller B, caught Android Back.
      await t.game('act', 'setting', 'sound', false);
      for (const route of ['backBtn', 'escape', 'padB', 'androidBack']) {
        await clickOrTap(p, mobile, '#sc-pause [data-go="help"]');
        await p.waitForSelector('#sc-help.on', { timeout: 4000 });
        if (route === 'androidBack') {
          await p.evaluate(() => window.__game.backGuard({ android: true, arm: true }));
        }
        await resetSpy(p);
        await dismissVia(p, mobile, route);
        const snap = await readSpy(p);
        trace.pauseMuted[route] = snap;
        t.equal(snap.scene, 'pause', `pause->help ${route} muted: returned to pause`);
        assertSilentClick(t, snap, `pause->help ${route} muted`, true);
        t.equal([snap.active.inPause, snap.active.dataGo], [true, 'help'],
          `pause->help ${route} muted: focus restored to Pause How to play`);
        t.equal(snap.audio.held, true, `pause->help ${route} muted: paused bed remains held`);
      }

      // 6. Verify Settings dismissal via Escape & Android Back from Pause as well.
      await t.game('act', 'setting', 'sound', true);
      for (const route of ['escape', 'androidBack']) {
        await clickOrTap(p, mobile, '#sc-pause [data-go="settings"]');
        await p.waitForSelector('#sc-settings.on', { timeout: 4000 });
        if (route === 'androidBack') await p.evaluate(() => window.__game.backGuard({ android: true, arm: true }));
        await resetSpy(p);
        await dismissVia(p, mobile, route, { backSel: '#sc-settings [data-back]', closeSel: '#sc-settings [data-close]', scrimSel: '#sc-settings' });
        const snap = await readSpy(p);
        trace.extraMenus['settings_' + route] = snap;
        t.equal(snap.scene, 'pause', `pause->settings ${route}: returned to pause`);
        assertSingleLatch(t, snap, -1, `pause->settings ${route}`);
        t.equal([snap.active.inPause, snap.active.dataGo], [true, 'settings'], `pause->settings ${route}: focus restored`);
        t.equal(snap.audio.held, true, `pause->settings ${route}: paused bed remains held`);
      }

      await p.evaluate(() => window.__game.backGuard({ android: false }));
      writeTrace(`w4-b14-help-dismissal-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W4-S5-10 sub-overlays (Confirm, Lightbox, BoardReader, Clue), dedicated Resume/Undo, and quiet canceled pointer gestures',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const trace = { viewport: t.viewport, subOverlays: {}, dedicated: {}, canceled: {} };

      await t.game('act', 'setting', 'tipsSeen', true);
      await clickOrTap(p, mobile, '#b-classic');
      await p.waitForFunction(() => S.scene === 'game' && AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });
      await installAudioSpy(p);

      // Make 1 placement so meaningfulRun is true (Restart opens #sc-confirm) and Undo is available.
      await p.evaluate(() => {
        S.board.fill(0);
        S.tray = [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }];
        S.undoLeft = 2;
        doPlace(0, 4, 4);
      });

      // 1. Sub-overlay: #sc-confirm via #cf-no, Escape, Controller B, and caught Android Back (enabled & muted).
      await clickOrTap(p, mobile, '#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
      for (const route of ['backBtn', 'escape', 'padB', 'androidBack']) {
        await clickOrTap(p, mobile, '#b-restart');
        await p.waitForSelector('#sc-confirm.on', { timeout: 4000 });
        if (route === 'androidBack') await p.evaluate(() => window.__game.backGuard({ android: true, arm: true }));
        await resetSpy(p);
        await dismissVia(p, mobile, route, { backSel: '#cf-no' });
        const snap = await readSpy(p);
        trace.subOverlays['confirm_' + route] = snap;
        t.equal(await p.isVisible('#sc-confirm'), false, `confirm ${route}: closed`);
        assertSingleLatch(t, snap, -1, `confirm ${route} enabled`);
        t.equal(snap.active.id, 'b-restart', `confirm ${route}: focus restored to #b-restart`);
        t.equal(snap.audio.held, true, `confirm ${route}: paused bed held`);
      }
      await t.game('act', 'setting', 'sound', false);
      await clickOrTap(p, mobile, '#b-restart');
      await p.waitForSelector('#sc-confirm.on', { timeout: 4000 });
      await resetSpy(p);
      await dismissVia(p, mobile, 'escape');
      assertSilentClick(t, await readSpy(p), 'confirm escape muted', true);
      await t.game('act', 'setting', 'sound', true);

      // 2. Dedicated Resume from Pause (#b-resume, Escape, Controller B, caught Android Back) -> 'resume', ZERO 'click'!
      for (const route of ['backBtn', 'escape', 'padB', 'androidBack']) {
        if (await p.evaluate(() => S.scene !== 'pause')) {
          await clickOrTap(p, mobile, '#b-pause');
          await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
        }
        if (route === 'androidBack') await p.evaluate(() => window.__game.backGuard({ android: true, arm: true }));
        await resetSpy(p);
        await dismissVia(p, mobile, route, { backSel: '#b-resume' });
        const snap = await readSpy(p);
        trace.dedicated['resume_' + route] = snap;
        t.equal(snap.scene, 'game', `resume ${route}: returned to game`);
        t.equal([snap.cues.filter(c => c === 'resume').length, snap.heard.filter(c => c === 'resume').length, snap.cues.filter(c => c === 'click').length],
          [1, 1, 0], `resume ${route}: dedicated resume cue only, zero click`);
      }

      // 3. Dedicated Undo (#b-undo & keyboard U) -> 'undo', ZERO 'click'!
      await resetSpy(p);
      await clickOrTap(p, mobile, '#b-undo');
      await p.evaluate(() => new Promise(r => requestAnimationFrame(r)));
      const undoSnap = await readSpy(p);
      trace.dedicated.undoBtn = undoSnap;
      t.equal([undoSnap.cues.filter(c => c === 'undo').length, undoSnap.heard.filter(c => c === 'undo').length, undoSnap.cues.filter(c => c === 'click').length],
        [1, 1, 0], 'Undo button fires dedicated undo cue only, zero click');

      // 4. Sub-overlay: BoardReader (#sc-reader) via Escape and caught Android Back.
      for (const route of ['escape', 'androidBack']) {
        await p.evaluate(() => openBoardReader(cv));
        await p.waitForSelector('#sc-reader.on', { timeout: 4000 });
        if (route === 'androidBack') await p.evaluate(() => window.__game.backGuard({ android: true, arm: true }));
        await resetSpy(p);
        await dismissVia(p, mobile, route);
        const snap = await readSpy(p);
        trace.subOverlays['reader_' + route] = snap;
        t.equal(await p.isVisible('#sc-reader'), false, `reader ${route}: closed`);
        assertSingleLatch(t, snap, -1, `reader ${route}`);
      }

      // 5. Sub-overlay: Era Lightbox (#sc-lightbox) via #lb-close, Escape, and caught Android Back.
      await p.evaluate(() => { window.__game.backGuard({ android: true, arm: true }); openLightbox(0, cv); });
      await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
      await resetSpy(p);
      await dismissVia(p, mobile, 'androidBack');
      const lbAndroid = await readSpy(p);
      trace.subOverlays.lightbox_androidBack = lbAndroid;
      t.equal(await p.isVisible('#sc-lightbox'), false, 'lightbox androidBack: closed');
      assertSingleLatch(t, lbAndroid, -1, 'lightbox androidBack');

      await p.evaluate(() => openLightbox(0, cv));
      await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
      await resetSpy(p);
      await clickOrTap(p, mobile, '#lb-close');
      await p.evaluate(() => new Promise(r => requestAnimationFrame(r)));
      assertSingleLatch(t, await readSpy(p), -1, 'lightbox #lb-close (no duplicate)');

      // 6. Sub-overlay: Trail Clue sheet (#clue-sheet) via #clue-close, Escape, Controller B, caught Android Back + silent programmatic closeClue().
      await t.game('newGame', { mode: 'trail', level: 'display-spring', seed: 321 });
      await p.evaluate(() => window.__game.backGuard({ android: true, arm: true }));
      for (const route of ['backBtn', 'escape', 'padB', 'androidBack']) {
        await p.evaluate(() => readClue());
        await p.waitForFunction(() => $('clue-sheet').open, null, { timeout: 3000 });
        if (route === 'androidBack') await p.evaluate(() => window.__game.backGuard({ android: true, arm: true }));
        await resetSpy(p);
        await dismissVia(p, mobile, route, { backSel: '#clue-close' });
        const snap = await readSpy(p);
        trace.subOverlays['clue_' + route] = snap;
        t.equal(await p.evaluate(() => $('clue-sheet').open), false, `clue ${route}: closed`);
        assertSingleLatch(t, snap, -1, `clue ${route}`);
      }
      await p.evaluate(() => readClue());
      await p.waitForFunction(() => $('clue-sheet').open, null, { timeout: 3000 });
      await resetSpy(p);
      await p.evaluate(() => closeClue());
      assertSilentClick(t, await readSpy(p), 'programmatic closeClue()', false);

      // 7. Canceled pointer gestures stay completely quiet (canvas pointercancel/lostpointercapture + overlay drag-off-button-to-scrim & pointercancel).
      for (const cancelEv of ['pointercancel', 'lostpointercapture']) {
        await resetSpy(p);
        await p.evaluate(evName => {
          const rect = cv.getBoundingClientRect();
          const sl = LAY.slots[0];
          const sx = rect.left + sl.x + sl.w / 2, sy = rect.top + sl.y + sl.h / 2;
          const bx = rect.left + LAY.board.gx + LAY.board.cell * 4.5, by = rect.top + LAY.board.gy + LAY.board.cell * 4.5;
          cv.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 91, pointerType: 'touch', isPrimary: true, button: 0, clientX: sx, clientY: sy, bubbles: true }));
          cv.dispatchEvent(new PointerEvent('pointermove', { pointerId: 91, pointerType: 'touch', isPrimary: true, clientX: bx, clientY: by, bubbles: true }));
          CUE_LOG.length = 0; HEARD_LOG.length = 0; window.__b14Sfx.length = 0; window.__b14Oscs.length = 0;
          cv.dispatchEvent(new PointerEvent(evName, { pointerId: 91, pointerType: 'touch', isPrimary: true, clientX: bx, clientY: by, bubbles: true }));
        }, cancelEv);
        const snap = await readSpy(p);
        trace.canceled['canvas_' + cancelEv] = snap;
        t.equal([snap.cues.length, snap.heard.length, snap.oscs.length], [0, 0, 0],
          `canvas ${cancelEv}: completely quiet (0 cues/oscs)`);
      }

      // Overlay button press dragged off onto scrim must NOT dismiss Help or fire a latch!
      await clickOrTap(p, mobile, '#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
      await clickOrTap(p, mobile, '#sc-pause [data-go="help"]');
      await p.waitForSelector('#sc-help.on', { timeout: 4000 });
      await resetSpy(p);
      const dragOff = await p.evaluate(() => {
        const sc = $('sc-help');
        const btn = sc.querySelector('[data-back]');
        btn.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 92, pointerType: 'mouse', isPrimary: true, button: 0, bubbles: true }));
        sc.dispatchEvent(new MouseEvent('click', { bubbles: true, detail: 1 }));
        btn.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 93, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true }));
        btn.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 93, pointerType: 'touch', isPrimary: true, bubbles: true }));
        return { scene: S.scene };
      });
      const dragOffSnap = await readSpy(p);
      trace.canceled.helpDragOffScrim = dragOffSnap;
      t.equal(dragOff.scene, 'help', 'pointerdown on Back dragged onto scrim does not dismiss Help');
      assertSilentClick(t, dragOffSnap, 'canceled button drag-off & pointercancel on Help', false);

      await p.evaluate(() => window.__game.backGuard({ android: false }));
      writeTrace(`w4-b14-suboverlays-canceled-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W4-S5-10 local score buttons (#b-records, hosted #b-rec-scores/#b-ov-share, direct #a-rec-scores) latch only on activation',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const baseUrl = p.url();
      const htmlBytes = fs.readFileSync(path.join(REPO_ROOT, 'index.html'), 'utf8');
      const trace = { viewport: t.viewport, standalone: {}, direct: {}, hosted: {} };

      // 1. Standalone #b-records (Title local score button): quiet on hover/focus/cancel, 1 rising latch on click, 0 muted.
      await clickOrTap(p, mobile, '#sc-title [data-go="help"]');
      await p.waitForSelector('#sc-help.on', { timeout: 4000 });
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 4000 });
      await installAudioSpy(p);
      await clickOrTap(p, mobile, '#sc-help [data-back]');
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });

      await resetSpy(p);
      await p.evaluate(() => {
        const b = $('b-records');
        b.focus();
        b.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 51, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true }));
        b.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 51, pointerType: 'touch', isPrimary: true, bubbles: true }));
      });
      assertSilentClick(t, await readSpy(p), 'standalone #b-records focus & canceled press', false);

      await resetSpy(p);
      await clickOrTap(p, mobile, '#b-records');
      await p.waitForSelector('#sc-records.on', { timeout: 4000 });
      const recOn = await readSpy(p);
      trace.standalone.recordsEnabled = recOn;
      assertSingleLatch(t, recOn, 1, 'standalone #b-records activation enabled');
      await dismissVia(p, mobile, 'escape');

      await t.game('act', 'setting', 'sound', false);
      await resetSpy(p);
      await clickOrTap(p, mobile, '#b-records');
      await p.waitForSelector('#sc-records.on', { timeout: 4000 });
      const recMuted = await readSpy(p);
      trace.standalone.recordsMuted = recMuted;
      assertSilentClick(t, recMuted, 'standalone #b-records activation muted', true);
      await dismissVia(p, mobile, 'escape');
      await t.game('act', 'setting', 'sound', true);

      // 2. Direct production https://www.hsargames.com/g/block-puzzle/ -> #a-rec-scores (mount silent, activation latches, muted & modified-click silent).
      const ctxProd = await p.context().browser().newContext({
        viewport: mobile ? { width: 320, height: 568 } : { width: 1280, height: 800 },
        hasTouch: mobile,
      });
      const pp = await ctxProd.newPage();
      await pp.route('**/*', route => {
        const u = new URL(route.request().url());
        if (u.hostname === 'www.hsargames.com' && (u.pathname === '/g/block-puzzle/' || u.pathname === '/g/block-puzzle')) {
          return route.fulfill({ contentType: 'text/html; charset=utf-8', body: htmlBytes });
        }
        return route.abort();
      });
      try {
        await pp.goto('https://www.hsargames.com/g/block-puzzle/', { waitUntil: 'domcontentloaded' });
        await pp.waitForFunction(() => !!window.__game, null, { timeout: 10000 });
        // Warm audio cleanly first via Title -> Help -> Back.
        await clickOrTap(pp, mobile, '#sc-title [data-go="help"]');
        await pp.waitForSelector('#sc-help.on', { timeout: 4000 });
        await pp.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 4000 });
        await installAudioSpy(pp);
        await clickOrTap(pp, mobile, '#sc-help [data-back]');
        await pp.waitForSelector('#sc-title.on', { timeout: 4000 });

        // Open Records and check mounting #a-rec-scores adds ZERO extra clicks.
        await resetSpy(pp);
        await pp.evaluate(() => showScene('records'));
        await pp.waitForSelector('#a-rec-scores', { state: 'visible', timeout: 4000 });
        const mountSnap = await readSpy(pp);
        trace.direct.mount = mountSnap;
        assertSilentClick(t, mountSnap, 'direct #a-rec-scores mount', false);

        // Prevent actual navigation so we can inspect click audio on the same page.
        await pp.evaluate(() => {
          document.addEventListener('click', e => {
            if (e.target && e.target.closest && e.target.closest('#a-rec-scores')) e.preventDefault();
          });
        });

        // Modified click (Ctrl+click) and pointercancel -> 0 clicks.
        await resetSpy(pp);
        await pp.evaluate(() => {
          const a = $('a-rec-scores');
          a.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true, button: 0, ctrlKey: true }));
          a.dispatchEvent(new PointerEvent('pointerdown', { pointerId: 52, pointerType: 'touch', isPrimary: true, button: 0, bubbles: true }));
          a.dispatchEvent(new PointerEvent('pointercancel', { pointerId: 52, pointerType: 'touch', isPrimary: true, bubbles: true }));
        });
        assertSilentClick(t, await readSpy(pp), 'direct #a-rec-scores ctrl-click & cancel', false);

        // Deliberate activation enabled -> 1 rising latch!
        await resetSpy(pp);
        await clickOrTap(pp, mobile, '#a-rec-scores');
        const directOn = await readSpy(pp);
        trace.direct.enabled = directOn;
        assertSingleLatch(t, directOn, 1, 'direct #a-rec-scores activation enabled');

        // Deliberate activation muted -> 0 clicks, masterGain === 0!
        await pp.evaluate(() => setSetting('sound', false));
        await resetSpy(pp);
        await clickOrTap(pp, mobile, '#a-rec-scores');
        const directMuted = await readSpy(pp);
        trace.direct.muted = directMuted;
        assertSilentClick(t, directMuted, 'direct #a-rec-scores activation muted', true);
      } finally {
        await ctxProd.close();
      }

      // 3. Hosted /play/block-puzzle/ -> #b-rec-scores: 0 on boot/ready/duplicate-ready/closed/reclick-while-open/muted; 1 rising latch ONLY on valid activation!
      try {
        const host = await mountHostedParent(p, baseUrl, '/play/block-puzzle/');
        const f = host.f;
        await clickOrTap(f, mobile, '#b-records');
        await f.waitForSelector('#sc-records.on', { timeout: 4000 });
        await f.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 4000 });
        await installAudioSpy(f);

        // Ready (sent twice) mounts #b-rec-scores with ZERO clicks!
        await resetSpy(f);
        await host.send('ready');
        await host.send('ready');
        await host.settle();
        await f.waitForSelector('#b-rec-scores', { state: 'visible', timeout: 4000 });
        const readySnap = await readSpy(f);
        trace.hosted.ready = readySnap;
        assertSilentClick(t, readySnap, 'hosted ready mount #b-rec-scores', false);

        // Valid activation -> 1 rising click scheduled, open message sent, portal open!
        await resetSpy(f);
        await clickOrTap(f, mobile, '#b-rec-scores');
        await host.settle();
        const openSnap = await readSpy(f);
        trace.hosted.openEnabled = openSnap;
        assertSingleLatch(t, openSnap, 1, 'hosted #b-rec-scores activation enabled');
        t.equal((await host.msgs()).filter(m => m.data.type === 'open').length, 1, 'hosted #b-rec-scores sends 1 open');

        // Repeat click while PORTAL.open is already true -> 0 clicks!
        await resetSpy(f);
        await f.evaluate(() => { $('b-rec-scores').click(); });
        const repeatWhileOpen = await readSpy(f);
        trace.hosted.repeatWhileOpen = repeatWhileOpen;
        assertSilentClick(t, repeatWhileOpen, 'hosted #b-rec-scores click while already open', false);

        // Valid closed -> 0 clicks on return, focus restored to #b-rec-scores!
        await resetSpy(f);
        await host.send('closed');
        await host.settle();
        await f.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 4000 });
        const closedSnap = await readSpy(f);
        trace.hosted.closedReturn = closedSnap;
        assertSilentClick(t, closedSnap, 'hosted closed return', false);
        t.equal(closedSnap.active.id, 'b-rec-scores', 'hosted closed restores focus to #b-rec-scores');

        // Muted activation -> 0 clicks, master === 0, open still works!
        await f.evaluate(() => setSetting('sound', false));
        await resetSpy(f);
        await clickOrTap(f, mobile, '#b-rec-scores');
        await host.settle();
        const openMuted = await readSpy(f);
        trace.hosted.openMuted = openMuted;
        assertSilentClick(t, openMuted, 'hosted #b-rec-scores activation muted', true);
        t.equal((await host.msgs()).filter(m => m.data.type === 'open').length, 2, 'muted hosted #b-rec-scores still sends open');
        await host.send('closed');
        await host.settle();
      } finally {
        await p.unroute('**/play/block-puzzle/').catch(() => {});
      }

      writeTrace(`w4-b14-score-buttons-${t.viewport}.json`, trace);
    },
  },
];
