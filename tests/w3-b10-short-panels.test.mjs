// WF-7 W3-B10 — W5-S2-10 (tb_ui_short_panels):
// At short landscape heights (863x256 with 21px bottom + side insets, 568x320, Android edge guards,
// large text, both tray sides, and portrait rotation), compact the heading, let filters and secondary
// footer actions scroll in one surface with content while keeping an obvious exit, expose at least one
// full content control with >=44px targets, preserve complete unclipped focus outlines (gutter or inset
// at clipping edges), and reveal focused controls cleanly on swipe/Tab without jumps.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W3_B10_OUT_DIR || '';

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

async function snap(p, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames', 'w5-s2-10');
  await mkdir(dir, { recursive: true });
  await p.screenshot({ path: join(dir, name) });
}

async function setEnv(p, w, h, { big = true, android = true, inset = '0px 15px 21px 15px', traySide = 'right', theme = 'light' } = {}) {
  await p.setViewportSize({ width: w, height: h });
  await p.waitForFunction(([ww, hh]) => VW === ww && VH === hh, [w, h]);
  await p.evaluate(({ big, android, inset, traySide, theme }) => {
    $('inset').style.padding = inset;
    setSetting('motion', 'reduced');
    setSetting('sound', false);
    setSetting('tipsSeen', true);
    setSetting('bigText', big);
    setSetting('traySide', traySide);
    setSetting('theme', theme);
    window.__game.backGuard({ android });
    resize(true);
  }, { big, android, inset, traySide, theme });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

async function auditFocusRing(p, elHandle, label) {
  return p.evaluate(({ el, label }) => {
    const r = el.getBoundingClientRect();
    const cs = getComputedStyle(el);
    const ow = parseFloat(cs.outlineWidth) || 0;
    const os = cs.outlineStyle;
    const oo = parseFloat(cs.outlineOffset);
    const off = Number.isFinite(oo) ? oo : 0;
    // Outer ring extent beyond border box: positive when outline sits outside element, 0 when inset inside border box.
    const outerPad = Math.max(0, off + ow);
    const ring = {
      l: r.left - outerPad,
      r: r.right + outerPad,
      t: r.top - outerPad,
      b: r.bottom + outerPad,
    };
    const clips = [];
    // Check visual viewport (respecting INS)
    if (ring.l < -0.5) clips.push(`vpL(${(-ring.l).toFixed(1)})`);
    if (ring.r > innerWidth + 0.5) clips.push(`vpR(${(ring.r - innerWidth).toFixed(1)})`);
    if (ring.t < INS.t - 0.5) clips.push(`vpT(${(INS.t - ring.t).toFixed(1)})`);
    if (ring.b > innerHeight - INS.b + 0.5) clips.push(`vpB(${(ring.b - (innerHeight - INS.b)).toFixed(1)})`);

    // Check every clipping ancestor with overflow != visible
    let anc = el.parentElement;
    while (anc && anc !== document.documentElement) {
      const acs = getComputedStyle(anc);
      const clipX = acs.overflowX !== 'visible';
      const clipY = acs.overflowY !== 'visible';
      if (clipX || clipY) {
        const ar = anc.getBoundingClientRect();
        const bl = parseFloat(acs.borderLeftWidth) || 0;
        const br = parseFloat(acs.borderRightWidth) || 0;
        const bt = parseFloat(acs.borderTopWidth) || 0;
        const bb = parseFloat(acs.borderBottomWidth) || 0;
        const cl = ar.left + bl, cr = ar.right - br, ct = ar.top + bt, cb = ar.bottom - bb;
        const aName = anc.id || anc.className || anc.tagName;
        if (clipX && ring.l < cl - 0.8) clips.push(`${aName}:L(${(cl - ring.l).toFixed(1)})`);
        if (clipX && ring.r > cr + 0.8) clips.push(`${aName}:R(${(ring.r - cr).toFixed(1)})`);
        if (clipY && ring.t < ct - 0.8) clips.push(`${aName}:T(${(ct - ring.t).toFixed(1)})`);
        if (clipY && ring.b > cb + 0.8) clips.push(`${aName}:B(${(ring.b - cb).toFixed(1)})`);
      }
      anc = anc.parentElement;
    }

    // Check target size (checkbox switches live inside >=52px <label class="set"> hit targets)
    const isSwitch = el.tagName === 'INPUT' && el.type === 'checkbox';
    const hitEl = isSwitch && el.closest('label.set') ? el.closest('label.set') : el;
    const hr = hitEl.getBoundingClientRect();
    const targetOk = hr.width >= 43.9 && hr.height >= 43.9;

    // Android side edge guard (32px for small controls, 12px for wide >60% vw)
    const wide = r.width > 0.6 * innerWidth;
    const needEdge = BG.android ? (wide ? 12 : 32) : 0;
    const edgeOk = r.left >= Math.max(needEdge, INS.l) - 0.5 && (innerWidth - r.right) >= Math.max(needEdge, INS.r) - 0.5;

    return {
      label,
      id: el.id || '',
      tag: el.tagName,
      cls: String(el.className || '').slice(0, 32),
      rect: { l: +r.left.toFixed(1), t: +r.top.toFixed(1), r: +r.right.toFixed(1), b: +r.bottom.toFixed(1), w: +r.width.toFixed(1), h: +r.height.toFixed(1) },
      hit: { w: +hr.width.toFixed(1), h: +hr.height.toFixed(1) },
      outline: { style: os, width: ow, offset: off },
      visibleOutline: os !== 'none' && ow >= 3,
      targetOk,
      edgeOk,
      clips,
    };
  }, { el: elHandle, label });
}

async function auditScreenAtShortHeight(t, p, screenId, { checkControls = [], snapTag = '' } = {}) {
  const sc = p.locator('#' + screenId);
  await sc.waitFor({ state: 'visible', timeout: 4000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));

  const shell = await p.evaluate(id => {
    const root = $(id);
    const pan = root.querySelector('.panel');
    const head = root.querySelector('.panel-head') || root.querySelector('h2');
    const pb = root.querySelector('.panel-body');
    const foot = root.querySelector('.panel-foot');
    const closeBtn = root.querySelector('.panel-head .btn-close');
    const panR = pan.getBoundingClientRect();
    const headR = head ? head.getBoundingClientRect() : null;
    const pbR = pb ? pb.getBoundingClientRect() : null;
    const footR = foot ? foot.getBoundingClientRect() : null;
    const closeR = closeBtn ? closeBtn.getBoundingClientRect() : null;
    const footInBody = !!(foot && pb && pb.contains(foot));
    const safeBot = innerHeight - INS.b;
    const bodyControls = pb ? [...pb.querySelectorAll('button, select, input, a')].filter(el => {
      if (el.disabled || el.hidden || el.closest('[hidden]')) return false;
      if (foot && foot.contains(el)) return false;
      const cs = getComputedStyle(el);
      if (cs.display === 'none' || cs.visibility === 'hidden') return false;
      const r = el.getBoundingClientRect();
      return r.width > 0 && r.height > 0;
    }) : [];
    const tallestFirstFew = bodyControls.slice(0, 6).reduce((m, el) => Math.max(m, el.getBoundingClientRect().height), 0);
    const anyFullCtrlFits = bodyControls.length === 0
      ? (pbR ? pbR.height >= 80 : false)
      : bodyControls.some(el => el.getBoundingClientRect().height + 10 <= pbR.height + 0.5);
    const allTallCtrlFit = bodyControls.length === 0
      ? true
      : (tallestFirstFew <= pbR.height - 8);
    // Obvious exit check: either sticky .btn-close in .panel-head, or visible footer/body exit button
    const hasObviousExit = !!(
      (closeR && closeR.width >= 44 && closeR.height >= 44 && closeR.bottom <= safeBot + 1 && closeR.top >= INS.t - 1) ||
      (footR && !footInBody && footR.bottom <= safeBot + 1 && footR.height >= 44) ||
      (id === 'sc-pause' || id === 'sc-confirm')
    );
    return {
      id,
      scrollTopOnOpen: pb ? Math.round(pb.scrollTop) : 0,
      panH: +panR.height.toFixed(1),
      panTop: +panR.top.toFixed(1),
      panBot: +panR.bottom.toFixed(1),
      safeBot: +safeBot.toFixed(1),
      headH: headR ? +headR.height.toFixed(1) : 0,
      pbH: pbR ? +pbR.height.toFixed(1) : 0,
      pbScrollH: pb ? pb.scrollHeight : 0,
      footH: footR ? +footR.height.toFixed(1) : 0,
      footInBody,
      hasObviousExit,
      anyFullCtrlFits,
      allTallCtrlFit,
      tallestFirstFew: +tallestFirstFew.toFixed(1),
      horizOverflow: document.documentElement.scrollWidth > innerWidth + 1 || (pb ? pb.scrollWidth > pb.clientWidth + 1.5 : false),
    };
  }, screenId);

  t.equal(shell.scrollTopOnOpen, 0, `${screenId}: opens at scrollTop=0 with no jump`);
  t.expect(shell.panTop >= 0 && shell.panBot <= shell.safeBot + 1.5,
    `${screenId}: panel inside safe visual viewport (${shell.panTop}..${shell.panBot} <= ${shell.safeBot})`);
  t.equal(shell.horizOverflow, false, `${screenId}: zero horizontal overflow`);
  t.equal(shell.hasObviousExit, true, `${screenId}: obvious >=44px exit stays operable`);
  t.expect(shell.pbH >= 96 && shell.anyFullCtrlFits,
    `${screenId}: reading area exposes at least one full content control (pbH=${shell.pbH}, sampleH=${shell.tallestFirstFew})`);

  // Tab through controls via real keyboard Tab to verify first, named sample controls, and last item + exit!
  const focusChecks = [];
  // 1. Check initial focused element via keyboard focus-visible (Shift+Tab then Tab, or Tab from first)
  await p.keyboard.press('Tab');
  await p.evaluate(() => new Promise(r => requestAnimationFrame(r)));
  let aeHandle = await p.evaluateHandle(() => document.activeElement);
  focusChecks.push(await auditFocusRing(p, aeHandle, 'after-first-tab'));
  await aeHandle.dispose();

  if (snapTag) await snap(p, `${snapTag}-first.png`);

  // 2. Check specific controls requested for this screen (Tab/focus via keyboard modality!)
  for (const sel of checkControls) {
    const exists = await p.locator(sel).count();
    if (!exists) continue;
    // Focus via Tab walk (or programmatic focus after keyboard modality + reveal)
    const found = await p.evaluate(selector => {
      const el = document.querySelector(selector);
      if (!el || el.disabled || el.hidden) return false;
      el.focus({ preventScroll: false });
      return document.activeElement === el;
    }, sel);
    if (!found) continue;
    await p.evaluate(() => new Promise(r => requestAnimationFrame(r)));
    const h = await p.evaluateHandle(selector => document.querySelector(selector), sel);
    focusChecks.push(await auditFocusRing(p, h, sel));
    await h.dispose();
  }

  // 3. Test Shift+Tab wrap from first control -> lands on LAST control inside dialog & reveals it with complete focus ring!
  await p.evaluate(id => {
    const list = padControls();
    if (list.length) list[0].focus({ preventScroll: true });
  }, screenId);
  await p.keyboard.press('Shift+Tab');
  await p.evaluate(() => new Promise(r => requestAnimationFrame(r)));
  const lastHandle = await p.evaluateHandle(() => document.activeElement);
  const lastAudit = await auditFocusRing(p, lastHandle, 'last-action-via-shift-tab');
  focusChecks.push(lastAudit);
  await lastHandle.dispose();

  if (snapTag) await snap(p, `${snapTag}-last.png`);

  // 4. Swipe/scroll body to bottom and confirm final item and exit do not obscure each other
  const swipeEnd = await p.evaluate(id => {
    const root = $(id), pb = root.querySelector('.panel-body'), head = root.querySelector('.panel-head');
    const foot = root.querySelector('.panel-foot');
    if (pb) {
      pb.scrollTop = pb.scrollHeight;
      pb.dispatchEvent(new Event('scroll'));
    }
    const pbR = pb.getBoundingClientRect();
    const exitEl = (foot && foot.querySelector('button')) || (head && head.querySelector('.btn-close')) || root.querySelector('#b-quit, #cf-no');
    const exitR = exitEl ? exitEl.getBoundingClientRect() : null;
    const headR = head ? head.getBoundingClientRect() : null;
    const exitNotObscured = !!(exitR && exitR.width >= 44 && exitR.height >= 44 && exitR.bottom <= innerHeight - INS.b + 1.5 && (!headR || head.contains(exitEl) || exitR.top >= headR.bottom - 1));
    // Also verify elementFromPoint at center of exitEl hits exitEl
    const hitCenter = exitR ? document.elementFromPoint((exitR.left + exitR.right) / 2, (exitR.top + exitR.bottom) / 2) : null;
    const exitClickable = !!(exitEl && hitCenter && (hitCenter === exitEl || exitEl.contains(hitCenter)));
    return { scrollTop: Math.round(pb.scrollTop), pbBot: +pbR.bottom.toFixed(1), exitNotObscured, exitClickable };
  }, screenId);

  t.equal([swipeEnd.exitNotObscured, swipeEnd.exitClickable], [true, true],
    `${screenId}: after scrolling to bottom, exit is unobstructed and operable (${JSON.stringify(swipeEnd)})`);

  for (const fc of focusChecks) {
    t.equal(fc.targetOk, true, `${screenId} [${fc.label}]: hit target >= 44x44 (${JSON.stringify(fc.hit)})`);
    t.equal(fc.edgeOk, true, `${screenId} [${fc.label}]: clears Android side guards (${JSON.stringify(fc.rect)})`);
    t.equal(fc.clips, [], `${screenId} [${fc.label}]: complete unclipped focus outline (${JSON.stringify(fc.outline)} clips=${JSON.stringify(fc.clips)})`);
  }

  return { shell, focusChecks, swipeEnd };
}

export const tests = [
  {
    name: 'W5-S2-10 (tb_ui_short_panels): 863x256 Android + 21px bottom & side insets + bigText + both tray sides + portrait rotation keeps usable reading area, >=44px targets, complete focus outlines, and operable last item & exit across Pause, Settings, Help, Cards, Records, Trail, Confirm, and Long Result',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      const origVp = { width: 1280, height: 800 };
      const trace = { trayRight: {}, trayLeft: {}, rotation: {} };

      try {
        await p.evaluate(() => {
          SAVE.best.classic = 5000;
          SAVE.eras = ERAS.map(e => e.id);
          SAVE.cards = Object.keys(CARDS);
          SAVE.trail.done = ['display-spring', 'hale-bathhouse', 'maurice-spring-fountain', 'buckstaff-bathhouse'];
          SAVE.trail.stars = { 'display-spring': 3, 'hale-bathhouse': 3, 'maurice-spring-fountain': 3, 'buckstaff-bathhouse': 2 };
          persist();
        });

        await setEnv(p, 863, 256, { big: true, android: true, inset: '0px 15px 21px 15px', traySide: 'right' });

        // Start a real live Classic run and make 1 placement so Pause -> Restart opens Confirm.
        await p.evaluate(() => { newGame({ mode: 'classic', seed: 321 }); doPlace(0, 0, 0); });

        // 1. Pause
        await p.click('#b-pause');
        trace.trayRight.pause = await auditScreenAtShortHeight(t, p, 'sc-pause', {
          checkControls: ['#b-resume', '#b-quit'],
          snapTag: 'pause-863x256',
        });

        // 2. From Pause -> Settings -> Tab to final action -> return to Pause
        await p.click('#sc-pause [data-go="settings"]');
        trace.trayRight.settings = await auditScreenAtShortHeight(t, p, 'sc-settings', {
          checkControls: ['#s-difficulty', '#s-effects', '#sc-settings .panel-foot button'],
          snapTag: 'settings-863x256',
        });
        await p.click('#sc-settings .panel-foot button');
        t.equal((await t.state()).scene, 'pause', 'Settings Back returns to Pause');

        // 3. From Pause -> Help -> return to Pause
        await p.click('#sc-pause [data-go="help"]');
        trace.trayRight.help = await auditScreenAtShortHeight(t, p, 'sc-help', {
          checkControls: ['#b-tips-help', '#sc-help .panel-foot button'],
          snapTag: 'help-863x256',
        });
        await p.click('#sc-help .btn-close');
        t.equal((await t.state()).scene, 'pause', 'Help Close returns to Pause');

        // 4. Confirm (Restart from Pause) -> cancel -> back to Pause
        await p.click('#b-restart');
        trace.trayRight.confirm = await auditScreenAtShortHeight(t, p, 'sc-confirm', {
          checkControls: ['#cf-no', '#cf-yes'],
          snapTag: 'confirm-863x256',
        });
        await p.click('#cf-no');
        t.equal(await p.evaluate(() => $('sc-confirm').classList.contains('on')), false, 'Confirm cancel returns cleanly to Pause');

        // 5. Cards (with filter tabs & era postcard pic-btn!) + Lightbox
        await p.evaluate(() => showScene('cards'));
        trace.trayRight.cards = await auditScreenAtShortHeight(t, p, 'sc-cards', {
          checkControls: ['#ctab-all', '#ctab-water', '#cards-era button.pic-btn', '#sc-cards .panel-foot button'],
          snapTag: 'cards-863x256',
        });
        await p.click('#cards-era button.pic-btn');
        trace.trayRight.lightbox = await auditScreenAtShortHeight(t, p, 'sc-lightbox', {
          checkControls: ['#lb-close', '#lb-prev', '#lb-done'],
          snapTag: 'lightbox-863x256',
        });
        await p.click('#lb-done');
        t.equal(await p.evaluate(() => $('sc-lightbox').classList.contains('on')), false, 'Lightbox Done returns cleanly to Cards');

        // 6. Records (with calendar .cal buttons!)
        await p.evaluate(() => showScene('records'));
        trace.trayRight.records = await auditScreenAtShortHeight(t, p, 'sc-records', {
          checkControls: ['#rec-cal button:first-child', '#rec-cal button:last-child', '#sc-records .panel-foot button'],
          snapTag: 'records-863x256',
        });

        // 7. Trail (with .rowstrip & tall .levels cards!)
        await p.evaluate(() => showScene('trail'));
        trace.trayRight.trail = await auditScreenAtShortHeight(t, p, 'sc-trail', {
          checkControls: ['#row-strip button:not(:disabled)', '#levels button:not(:disabled)', '#sc-trail .panel-foot button'],
          snapTag: 'trail-863x256',
        });

        // 8. Long result (#sc-over Springs 47/47 win with awards) + Trail #sc-win (5 footer actions!)
        await p.evaluate(() => {
          newGame({ mode: 'springs', seed: 47 });
          S.springs = 47; S.score = 10000001; S.over = true; S.won = true; S.undoLeft = 1;
          UI.earned = ['Every Spring Flowing', 'Boiling Point'];
          UI.newCards = ['Water’s age: 4,400 years'];
          UI.newEras = ['Ancient Valley', 'Frontier Springs'];
          showScene('over');
        });
        trace.trayRight.over = await auditScreenAtShortHeight(t, p, 'sc-over', {
          checkControls: ['#ov-hero', '#ov-stats .stat-link', '#b-again', '#b-menu1'],
          snapTag: 'over-863x256',
        });

        await p.evaluate(() => {
          newGame({ mode: 'trail', level: 'superior-bathhouse' });
          S.over = true; S.won = true; S.undosUsed = 1;
          UI.trailWin = { stars: 2, prev: 0, undos: 1, first: true };
          showWinTrail();
        });
        trace.trayRight.win = await auditScreenAtShortHeight(t, p, 'sc-win', {
          checkControls: ['#b-next', '#b-menu2'],
          snapTag: 'win-863x256',
        });

        // 9. Switch to tray-left + asymmetric side insets (15L/7R) at 863x256 and re-check Cards, Trail, Over
        await setEnv(p, 863, 256, { big: true, android: true, inset: '0px 7px 21px 15px', traySide: 'left' });
        for (const [sc, ctrls] of [
          ['cards', ['#ctab-all', '#cards-era button.pic-btn']],
          ['trail', ['#levels button:not(:disabled)', '#sc-trail .panel-foot button']],
          ['settings', ['#s-difficulty', '#sc-settings .panel-foot button']],
        ]) {
          await p.evaluate(name => showScene(name), sc);
          trace.trayLeft[sc] = await auditScreenAtShortHeight(t, p, 'sc-' + sc, { checkControls: ctrls });
        }

        // 10. Rotate to portrait (390x844 Android + bigText + insets) and back to 863x256:
        // verify footer cleanly returns outside .panel-body in portrait and re-inlines in short landscape!
        await p.evaluate(() => showScene('cards'));
        const shortState = await p.evaluate(() => {
          const pb = $('sc-cards').querySelector('.panel-body'), ft = $('sc-cards').querySelector('.panel-foot');
          return { footInBody: pb.contains(ft), pbH: Math.round(pb.getBoundingClientRect().height) };
        });
        await setEnv(p, 390, 844, { big: true, android: true, inset: '24px 5px 20px 17px', traySide: 'left' });
        const portState = await p.evaluate(() => {
          const pan = $('sc-cards').querySelector('.panel'), pb = $('sc-cards').querySelector('.panel-body'), ft = $('sc-cards').querySelector('.panel-foot');
          const r = ft.getBoundingClientRect();
          return { footInBody: pb.contains(ft), footDirectChild: ft.parentElement === pan, footBot: Math.round(r.bottom), safeBot: innerHeight - 20, pbH: Math.round(pb.getBoundingClientRect().height) };
        });
        await setEnv(p, 863, 256, { big: true, android: true, inset: '0px 15px 21px 15px', traySide: 'right' });
        const backShort = await p.evaluate(() => {
          const pb = $('sc-cards').querySelector('.panel-body'), ft = $('sc-cards').querySelector('.panel-foot');
          return { footInBody: pb.contains(ft), pbH: Math.round(pb.getBoundingClientRect().height) };
        });
        trace.rotation = { shortState, portState, backShort };
        t.equal(shortState.footInBody, true, '863x256 inlines secondary footer into single scroll surface');
        t.equal([portState.footInBody, portState.footDirectChild], [false, true], 'portrait rotation restores sticky footer outside .panel-body');
        t.expect(portState.footBot <= portState.safeBot + 1.5 && portState.pbH >= 300, 'portrait rotation keeps full reading area & safe footer');
        t.equal(backShort.footInBody, true, 'rotating back to 863x256 re-inlines secondary footer cleanly');
      } finally {
        await setEnv(p, origVp.width, origVp.height, { big: false, android: false, inset: '0px', traySide: 'right', theme: 'light' });
      }

      await saveTrace('w5-s2-10-short-panels.json', trace);
    },
  },
];
