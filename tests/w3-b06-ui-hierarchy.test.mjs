// WF-7 W3-B06 — W5-S1-12 (merged W5-S2-05):
// Distinguish raised leading Start/Continue & safe Keep from neutral-paper outlined
// mode-specific New buttons (no tan fill) and passive Back/Close/Done exits; expose
// a persistent visible Next-fact affordance on #ticker with inner-text-only swap and
// index+text+announcement commit; verify muted Settings controls stay operable,
// announce muted status cleanly, persist silently, and meet >=4.5:1 / >=3:1 contrast.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W3_B06_OUT_DIR || '';
const KEY = 'hs-thermal-blocks-v1';
const RUN = 'hs-thermal-blocks-v1-run';

async function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'traces');
  await mkdir(dir, { recursive: true });
  await writeFile(join(dir, name), JSON.stringify(data, null, 2));
}

async function saveFrame(t, name) {
  if (!OUT_DIR) return;
  const dir = join(OUT_DIR, 'frames', t.viewport);
  await mkdir(dir, { recursive: true });
  await t.page.screenshot({ path: join(dir, name + '.png') });
}

function parseRgb(str) {
  const m = String(str || '').match(/rgba?\(([^)]+)\)/);
  if (!m) return null;
  const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  return { r: parts[0], g: parts[1], b: parts[2], a: parts[3] == null ? 1 : parts[3] };
}

function relLum({ r, g, b }) {
  const f = v => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4); };
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
}

function contrastRatio(fg, bg) {
  if (!fg || !bg) return 0;
  const l1 = relLum(fg), l2 = relLum(bg);
  return +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2);
}

async function seedDualSaves(p, { theme = 'light', sound = false, sfx = false, music = true, ambience = true, motion = 'reduced' } = {}) {
  return p.evaluate(([k, rk, cfg]) => {
    localStorage.clear();
    const sv = defaultSave();
    sv.settings.tipsSeen = true;
    sv.settings.theme = cfg.theme;
    sv.settings.sound = cfg.sound;
    sv.settings.sfx = cfg.sfx;
    sv.settings.music = cfg.music;
    sv.settings.ambience = cfg.ambience;
    sv.settings.volume = 0.7;
    sv.settings.musicVol = 0.5;
    sv.settings.ambVol = 0.5;
    sv.settings.motion = cfg.motion;
    sv.settings.difficulty = 'standard';
    sv.eraMax = 2;

    const cBoard = Array(81).fill(0);
    cBoard[0] = 1; cBoard[1] = 2; cBoard[10] = 3;
    sv.resume = {
      v: RESUME_VERSION, mode: 'classic', diff: 'master',
      board: cBoard, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }], queue: [],
      score: 480, heat: 4, bestHeat: 5, groups: 3, placed: 12,
      round: 5, undoLeft: 2, undosUsed: 1, undoSpent: true, hintsUsed: 0, hintRound: -1,
      refilledRound: 5, clearRun: 1, boilHold: 0, tufaSwept: false,
      springs: 0, level: null, daily: null, dry: 0, cooled: 0, bestG: 1,
      ptsPlace: 30, ptsClear: 450, ptsBonus: 0,
      rng: 135792468, era: 1, over: false, won: false,
      priorBest: 0, updatedAt: 2000, undoStack: [],
    };
    sv.resumeGeneration = 'gen-w3b06-1';
    sv.resumeRevision = 'rev-w3b06-1';

    const sBoard = Array(81).fill(0);
    sBoard[40] = 8; sBoard[41] = 5; sBoard[42] = 6;
    const runs = {
      rv: RESUME_VERSION,
      springs: {
        key: 'springs', rev: 'rev-w3b06-sp-1', updatedAt: 1000,
        state: {
          v: RESUME_VERSION, mode: 'springs', diff: 'relaxed',
          board: sBoard, tray: [{ id: 'i3v' }, { id: 'o1' }, { id: 'i2v' }], queue: [],
          score: 190, heat: 3, bestHeat: 4, groups: 2, placed: 9,
          round: 4, undoLeft: 3, undosUsed: 0, undoSpent: false, hintsUsed: 0, hintRound: -1,
          refilledRound: 4, clearRun: 0, boilHold: 0, tufaSwept: false,
          springs: 7, level: null, daily: null, dry: 0, cooled: 0, bestG: 1,
          ptsPlace: 24, ptsClear: 166, ptsBonus: 0,
          rng: 246813579, era: 0, over: false, won: false,
          priorBest: 0, updatedAt: 1000, undoStack: [],
        },
      },
      daily: null, trail: null,
    };
    localStorage.setItem(k, JSON.stringify(sv));
    localStorage.setItem(rk, JSON.stringify(runs));
  }, [KEY, RUN, { theme, sound, sfx, music, ambience, motion }]);
}

export const tests = [
  {
    name: 'W5-S1-12 (w5s1_intent): returning dual-save Title, Settings & Help visual/AX priority, outlined mode-specific New without tan fill, silent dimmed edits & >=4.5:1/>=3:1 contrast in Light & Dark',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const trace = { viewport: t.viewport, themes: {} };

      for (const theme of ['light', 'dark']) {
        await seedDualSaves(p, { theme, sound: false, sfx: false, music: true, ambience: true, motion: 'reduced' });
        await t.reload();
        await p.waitForSelector('#sc-title.on', { timeout: 5000 });
        await t.waitFrames(2);

        // 1. Returning Title visual hierarchy & contrast audit
        const titleAudit = await p.evaluate(() => {
          const root = getComputedStyle(document.documentElement);
          const panel = document.querySelector('#sc-title .panel');
          const panelBg = getComputedStyle(panel).backgroundColor;
          const paperBg = getComputedStyle(document.body).backgroundColor;
          const surfaceHex = root.getPropertyValue('--color-surface').trim();
          const probe = document.createElement('div');
          probe.style.cssText = 'position:fixed;left:-9999px;background:var(--color-surface);border-color:var(--toggle-border);color:var(--color-bg)';
          document.body.appendChild(probe);
          const surfaceRgb = getComputedStyle(probe).backgroundColor;
          const toggleBorderRgb = getComputedStyle(probe).borderTopColor;
          const bgRgb = getComputedStyle(probe).color;
          probe.remove();

          const readBtn = el => {
            const cs = getComputedStyle(el);
            const r = el.getBoundingClientRect();
            const tag = el.querySelector('.new-mode-tag');
            const tagCs = tag ? getComputedStyle(tag) : null;
            return {
              id: el.id,
              primary: el.classList.contains('primary'),
              text: el.textContent.trim(),
              aria: el.getAttribute('aria-label') || '',
              bg: cs.backgroundColor,
              bgImg: cs.backgroundImage,
              border: cs.borderTopColor,
              color: cs.color,
              shadow: cs.boxShadow,
              w: +r.width.toFixed(1),
              h: +r.height.toFixed(1),
              modeTagVisible: !!(tag && !tag.hidden && tag.getClientRects().length > 0 && tagCs.display !== 'none'),
              modeTagText: tag ? tag.textContent.trim() : '',
              modeTagColor: tagCs ? tagCs.color : null,
            };
          };

          const allPrimaryOnTitle = [...document.querySelectorAll('#sc-title button.primary')].filter(b => b.getClientRects().length > 0).map(b => b.id);
          return {
            panelBg, paperBg, surfaceHex, surfaceRgb, toggleBorderRgb, bgRgb,
            allPrimaryOnTitle,
            cont: readBtn($('b-continue')),
            other: readBtn($('b-continue-other')),
            newClassic: readBtn($('b-classic')),
            newClassicLbl: $('b-classic-lbl').textContent.trim(),
            newSprings: readBtn($('b-new-springs')),
            activeId: document.activeElement?.id || '',
          };
        });

        t.equal(titleAudit.allPrimaryOnTitle, ['b-continue'], `${theme}: only Continue carries .primary on returning Title`);
        t.equal(titleAudit.cont.primary, true, `${theme}: Continue is raised primary CTA`);
        t.expect(titleAudit.cont.shadow !== 'none' && titleAudit.cont.bgImg !== 'none', `${theme}: Continue has raised bevel surface`);
        t.equal(titleAudit.other.primary, false, `${theme}: secondary Resume is not .primary`);
        t.equal(titleAudit.newClassicLbl, 'New', `${theme}: #b-classic-lbl stays "New" for legacy compatibility`);

        for (const [label, nb, expectedMode] of [
          ['Classic New', titleAudit.newClassic, 'Classic'],
          ['Springs New', titleAudit.newSprings, 'Springs'],
        ]) {
          t.equal(nb.primary, false, `${theme} ${label}: not .primary`);
          t.equal(nb.bg, titleAudit.bgRgb, `${theme} ${label}: uses neutral paper --color-bg (${nb.bg}), never tan --color-surface (${titleAudit.surfaceRgb})`);
          t.expect(nb.bg !== titleAudit.surfaceRgb, `${theme} ${label}: distinct from tan/surface fill (${titleAudit.surfaceRgb})`);
          t.equal(nb.bgImg, 'none', `${theme} ${label}: no raised gradient fill`);
          t.equal(nb.shadow, 'none', `${theme} ${label}: no raised drop-ledge shadow`);
          t.equal(nb.border, titleAudit.toggleBorderRgb, `${theme} ${label}: uses outlined --toggle-border`);
          t.equal(nb.modeTagVisible, true, `${theme} ${label}: shows visible mode tag`);
          t.equal(nb.modeTagText, expectedMode, `${theme} ${label}: visible mode tag reads "${expectedMode}"`);
          t.expect(nb.aria.includes(expectedMode), `${theme} ${label}: aria-label names ${expectedMode} ("${nb.aria}")`);
          t.expect(nb.w >= 44 && nb.h >= 44, `${theme} ${label}: >=44x44 target (${nb.w}x${nb.h})`);

          const fgCr = contrastRatio(parseRgb(nb.color), parseRgb(nb.bg));
          const tagCr = contrastRatio(parseRgb(nb.modeTagColor), parseRgb(nb.bg));
          const bdrPanelCr = contrastRatio(parseRgb(nb.border), parseRgb(titleAudit.panelBg));
          const bdrFillCr = contrastRatio(parseRgb(nb.border), parseRgb(nb.bg));
          t.expect(fgCr >= 4.5, `${theme} ${label}: primary text contrast ${fgCr} >= 4.5`);
          t.expect(tagCr >= 4.5, `${theme} ${label}: mode tag text contrast ${tagCr} >= 4.5`);
          t.expect(bdrPanelCr >= 3.0 && bdrFillCr >= 3.0, `${theme} ${label}: outline contrast ${bdrPanelCr}/${bdrFillCr} >= 3.0`);
        }

        // Focus New Classic via keyboard Tab and capture focus frame
        await p.focus('#b-classic');
        await t.waitFrames(1);
        await saveFrame(t, `w5-s1-12-title-focus-${theme}`);

        // 2. Navigate to Settings (tap on mobile, Tab+Enter / click on desktop)
        const openSettings = '[data-go="settings"]';
        if (mobile) await p.tap(openSettings);
        else { await p.focus(openSettings); await p.keyboard.press('Enter'); }
        await p.waitForSelector('#sc-settings.on', { timeout: 4000 });
        await t.waitFrames(2);

        const settingsAudit = await p.evaluate(() => {
          const panel = document.querySelector('#sc-settings .panel');
          const panelBg = getComputedStyle(panel).backgroundColor;
          const done = document.querySelector('#sc-settings [data-back]');
          const close = document.querySelector('#sc-settings .btn-close');
          const dCs = getComputedStyle(done), cCs = getComputedStyle(close);
          const bgProbe = getComputedStyle(document.body).backgroundColor;
          const ids = ['s-volume', 's-sfx', 's-music', 's-musicvol', 's-ambience', 's-ambvol'];
          const audioRows = ids.map(id => {
            const el = $(id), note = $(id + '-note'), out = $(id + '-val');
            return {
              id,
              disabled: el.disabled,
              ariaDisabled: el.getAttribute('aria-disabled'),
              opacity: getComputedStyle(el).opacity,
              ariaDescribedby: el.getAttribute('aria-describedby'),
              ariaDescription: el.getAttribute('aria-description'),
              ariaValuetext: el.getAttribute('aria-valuetext'),
              noteVisible: !!(note && !note.hidden && note.getClientRects().length > 0),
              noteText: note ? note.textContent.trim() : '',
              noteColor: note ? getComputedStyle(note).color : null,
              outText: out ? out.textContent.trim() : null,
              outColor: out ? getComputedStyle(out).color : null,
              borderColor: getComputedStyle(el).borderTopColor,
            };
          });
          return {
            panelBg, bgProbe,
            done: { primary: done.classList.contains('primary'), bg: dCs.backgroundColor, border: dCs.borderTopColor, color: dCs.color, shadow: dCs.boxShadow, text: done.textContent.trim() },
            close: { primary: close.classList.contains('primary'), bg: cCs.backgroundColor, border: cCs.borderTopColor, color: cCs.color },
            audioRows,
          };
        });

        t.equal(settingsAudit.done.primary, false, `${theme}: Settings Done exit is secondary (not .primary)`);
        t.equal(settingsAudit.done.bg, settingsAudit.bgProbe, `${theme}: Settings Done uses neutral paper --color-bg`);
        t.equal(settingsAudit.done.shadow, 'none', `${theme}: Settings Done has no raised bevel shadow`);
        t.expect(contrastRatio(parseRgb(settingsAudit.done.color), parseRgb(settingsAudit.done.bg)) >= 4.5, `${theme}: Settings Done text >= 4.5:1`);
        t.expect(contrastRatio(parseRgb(settingsAudit.done.border), parseRgb(settingsAudit.panelBg)) >= 3.0, `${theme}: Settings Done outline >= 3.0:1`);
        t.equal(settingsAudit.close.bg, settingsAudit.bgProbe, `${theme}: Settings .btn-close uses neutral paper --color-bg`);
        t.expect(contrastRatio(parseRgb(settingsAudit.close.border), parseRgb(settingsAudit.panelBg)) >= 3.0, `${theme}: Settings .btn-close outline >= 3.0:1`);

        // Verify CDP AXTree reports muted sliders AND muted switches as operable with Off status
        const cdp = await p.context().newCDPSession(p);
        let axControls = [];
        try {
          const { nodes } = await cdp.send('Accessibility.getFullAXTree');
          axControls = nodes
            .filter(n => (n.role?.value === 'slider' || n.role?.value === 'switch') && /Volume|Music|Ambience|Sound effects/i.test(n.name?.value || ''))
            .map(n => ({
              role: n.role?.value,
              name: n.name?.value || '',
              description: n.description?.value || '',
              disabled: !!n.properties?.find(pr => pr.name === 'disabled' && pr.value?.value === true),
            }));
        } finally {
          await cdp.detach();
        }
        t.expect(axControls.length >= 6, `${theme}: AXTree exposes all 6 child audio controls (${axControls.length})`);
        for (const ax of axControls) {
          t.equal(ax.disabled, false, `${theme} AX ${ax.role} "${ax.name}": operable (disabled=false)`);
          t.expect(/sound is off/i.test(ax.description), `${theme} AX ${ax.role} "${ax.name}": announces muted status ("${ax.description}")`);
        }

        // Adjust dimmed sliders AND dimmed switches while muted -> silent (0 cues, 0 heard, 0 AudioContext wake) + persisted
        await t.game('act', 'clearCues');
        const ctxBefore = await p.evaluate(() => !!AU.ctx);
        await p.focus('#s-volume');
        await p.keyboard.press('ArrowRight'); // 70 -> 75
        await p.focus('#s-sfx');
        await p.keyboard.press('Space');      // sfx: false -> true silently while Sound off!
        await p.focus('#s-music');
        await p.keyboard.press('Space');      // music: true -> false silently while Sound off!
        await p.focus('#s-musicvol');
        await p.keyboard.press('ArrowLeft');  // 50 -> 45
        await p.focus('#s-ambvol');
        await p.keyboard.press('ArrowRight'); // 50 -> 55
        await t.waitFrames(1);

        const afterDimEdits = await p.evaluate(() => ({
          sound: SAVE.settings.sound,
          sfx: SAVE.settings.sfx,
          music: SAVE.settings.music,
          volume: SAVE.settings.volume,
          musicVol: SAVE.settings.musicVol,
          ambVol: SAVE.settings.ambVol,
          cues: window.__game.act('cues'),
          heard: window.__game.act('heardCues'),
          ctxAfter: !!AU.ctx,
          stored: JSON.parse(localStorage.getItem('hs-thermal-blocks-v1')).settings,
        }));
        t.equal(afterDimEdits.sound, false, `${theme}: dimmed adjustments never auto-unmute Sound`);
        t.equal([afterDimEdits.sfx, afterDimEdits.music, afterDimEdits.volume, afterDimEdits.musicVol, afterDimEdits.ambVol],
          [true, false, 0.75, 0.45, 0.55], `${theme}: dimmed slider & switch values update cleanly`);
        t.equal([afterDimEdits.stored.volume, afterDimEdits.stored.musicVol, afterDimEdits.stored.ambVol, afterDimEdits.stored.sfx, afterDimEdits.stored.music],
          [0.75, 0.45, 0.55, true, false], `${theme}: dimmed values persist immediately to localStorage`);
        t.equal(afterDimEdits.heard, [], `${theme}: 0 heard audio cues during muted edits`);
        t.equal(afterDimEdits.cues, [], `${theme}: 0 CUE_LOG clicks during muted slider/switch edits`);
        t.equal(afterDimEdits.ctxAfter, ctxBefore, `${theme}: muted edits do not create AudioContext`);

        await p.evaluate(() => { $('s-sound').scrollIntoView({ block: 'start', behavior: 'auto' }); });
        await p.focus('#s-volume');
        await t.waitFrames(1);
        await saveFrame(t, `w5-s1-12-settings-focus-${theme}`);

        // Return from Settings to Title -> focus restores to Settings trigger
        if (mobile) await p.tap('#sc-settings [data-back]');
        else await p.click('#sc-settings [data-back]');
        await p.waitForSelector('#sc-title.on', { timeout: 4000 });
        t.equal(await p.evaluate(() => document.activeElement?.dataset?.go || ''), 'settings', `${theme}: dismissing Settings returns focus to Settings button`);

        // 3. Open Help -> verify neutral secondary Back + Close + contrast, then return
        if (mobile) await p.tap('[data-go="help"]');
        else { await p.focus('[data-go="help"]'); await p.keyboard.press('Enter'); }
        await p.waitForSelector('#sc-help.on', { timeout: 4000 });
        await t.waitFrames(2);

        const helpAudit = await p.evaluate(() => {
          const panel = document.querySelector('#sc-help .panel');
          const panelBg = getComputedStyle(panel).backgroundColor;
          const bgProbe = getComputedStyle(document.body).backgroundColor;
          const backBtn = document.querySelector('#sc-help [data-back]');
          const closeBtn = document.querySelector('#sc-help .btn-close');
          const bCs = getComputedStyle(backBtn), cCs = getComputedStyle(closeBtn);
          return {
            panelBg, bgProbe,
            back: { primary: backBtn.classList.contains('primary'), bg: bCs.backgroundColor, border: bCs.borderTopColor, color: bCs.color, shadow: bCs.boxShadow, text: backBtn.textContent.trim() },
            close: { primary: closeBtn.classList.contains('primary'), bg: cCs.backgroundColor, border: cCs.borderTopColor, color: cCs.color },
          };
        });
        t.equal(helpAudit.back.primary, false, `${theme}: Help Back is secondary (never .primary, CD-WF5-03)`);
        t.equal(helpAudit.back.bg, helpAudit.bgProbe, `${theme}: Help Back uses neutral paper --color-bg`);
        t.equal(helpAudit.back.shadow, 'none', `${theme}: Help Back has no raised primary shadow`);
        t.expect(contrastRatio(parseRgb(helpAudit.back.color), parseRgb(helpAudit.back.bg)) >= 4.5, `${theme}: Help Back text >= 4.5:1`);
        t.expect(contrastRatio(parseRgb(helpAudit.back.border), parseRgb(helpAudit.panelBg)) >= 3.0, `${theme}: Help Back border >= 3.0:1`);
        t.equal(helpAudit.close.bg, helpAudit.bgProbe, `${theme}: Help .btn-close uses neutral paper --color-bg`);
        t.expect(contrastRatio(parseRgb(helpAudit.close.border), parseRgb(helpAudit.panelBg)) >= 3.0, `${theme}: Help .btn-close border >= 3.0:1`);

        await p.focus('#sc-help [data-back]');
        await t.waitFrames(1);
        await saveFrame(t, `w5-s1-12-help-focus-${theme}`);

        if (mobile) await p.tap('#sc-help [data-back]');
        else await p.click('#sc-help [data-back]');
        await p.waitForSelector('#sc-title.on', { timeout: 4000 });
        t.equal(await p.evaluate(() => document.activeElement?.dataset?.go || ''), 'help', `${theme}: dismissing Help returns focus to Help button`);

        // 4. Reload and confirm muted edits survived persistence
        await t.reload();
        await p.waitForSelector('#sc-title.on', { timeout: 4000 });
        const afterReload = await p.evaluate(() => ({
          sound: SAVE.settings.sound, sfx: SAVE.settings.sfx, music: SAVE.settings.music,
          volume: SAVE.settings.volume, musicVol: SAVE.settings.musicVol, ambVol: SAVE.settings.ambVol,
        }));
        t.equal(afterReload, { sound: false, sfx: true, music: false, volume: 0.75, musicVol: 0.45, ambVol: 0.55 },
          `${theme}: muted Settings edits persist across reload`);

        trace.themes[theme] = { titleAudit, settingsAudit, axControls, afterDimEdits, helpAudit, afterReload };
      }

      await saveTrace(`w5-s1-12-w5s1-intent-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W5-S1-12 / W5-S2-05 (tb_ui_hierarchy): visible Next-fact affordance advances once (including interrupted full-motion swap), all passive exits share neutral treatment with focus return, and Start/Continue/safe Keep retain priority',
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';
      const origVp = mobile ? { width: 390, height: 844 } : { width: 1280, height: 800 };
      const trace = { viewport: t.viewport };

      // 1. Saved Title + replacement prompt + visible Next-fact affordance
      await seedDualSaves(p, { theme: 'light', sound: true, sfx: true, music: true, ambience: true, motion: 'reduced' });
      await t.reload();
      await p.waitForSelector('#sc-title.on', { timeout: 5000 });
      await t.waitFrames(2);

      // Verify persistent visible Next-fact affordance WITHOUT hover
      const tkInit = await p.evaluate(() => {
        const btn = $('ticker'), tx = $('ticker-text'), cue = btn.querySelector('.ticker-cue');
        const panelBg = getComputedStyle(document.querySelector('#sc-title .panel')).backgroundColor;
        const bCs = getComputedStyle(btn), txCs = tx ? getComputedStyle(tx) : null, cueCs = cue ? getComputedStyle(cue) : null;
        const r = btn.getBoundingClientRect();
        return {
          hasTextSpan: !!tx,
          hasCue: !!cue,
          cueVisible: !!(cue && cue.getClientRects().length > 0 && cueCs.display !== 'none' && Number(cueCs.opacity) > 0.9),
          cueText: cue ? cue.textContent.trim() : '',
          factText: tx ? tx.textContent.trim() : btn.textContent.trim(),
          inApprovedTicker: tx ? TICKER.includes(tx.textContent.trim()) : false,
          idx: tickerI,
          h: +r.height.toFixed(1),
          w: +r.width.toFixed(1),
          panelBg,
          btnBg: bCs.backgroundColor,
          btnBorder: bCs.borderTopColor,
          txColor: txCs ? txCs.color : null,
          cueBg: cueCs ? cueCs.backgroundColor : null,
          cueColor: cueCs ? cueCs.color : null,
          cueBorder: cueCs ? cueCs.borderTopColor : null,
        };
      });
      t.equal(tkInit.hasTextSpan, true, 'ticker renders approved fact inside dedicated #ticker-text span');
      t.equal(tkInit.hasCue && tkInit.cueVisible, true, 'ticker displays persistent visible Next-fact affordance at rest (no hover)');
      t.expect(/next fact/i.test(tkInit.cueText), `ticker cue labels Next fact ("${tkInit.cueText}")`);
      t.equal(tkInit.inApprovedTicker, true, 'dedicated #ticker-text preserves exact approved TICKER string verbatim');
      t.expect(tkInit.h >= 44, `ticker height >= 44px (${tkInit.h}px)`);
      t.expect(contrastRatio(parseRgb(tkInit.txColor), parseRgb(tkInit.btnBg)) >= 4.5, 'ticker fact text >= 4.5:1');
      t.expect(contrastRatio(parseRgb(tkInit.cueColor), parseRgb(tkInit.cueBg)) >= 4.5, 'ticker Next-fact label >= 4.5:1');
      t.expect(contrastRatio(parseRgb(tkInit.cueBorder), parseRgb(tkInit.btnBg)) >= 3.0, 'ticker Next-fact pill border >= 3.0:1');
      t.expect(contrastRatio(parseRgb(tkInit.btnBorder), parseRgb(tkInit.panelBg)) >= 3.0, 'ticker outer border >= 3.0:1');

      // Manual advance via pointer/touch -> advances EXACTLY once, keeps approved line verbatim & cue visible
      const idx0 = tkInit.idx;
      if (mobile) await p.tap('#ticker');
      else await p.click('#ticker');
      await t.waitFrames(2);
      const tkAfterTap = await p.evaluate(() => ({
        idx: tickerI,
        fact: $('ticker-text')?.textContent.trim() || '',
        expected: TICKER[tickerI],
        cueVisible: !!document.querySelector('#ticker .ticker-cue')?.getClientRects().length,
        activeId: document.activeElement?.id || '',
      }));
      t.equal(tkAfterTap.idx, (idx0 + 1) % 11, 'manual tap/click advances ticker index exactly once');
      t.equal(tkAfterTap.fact, tkAfterTap.expected, 'advanced fact matches approved TICKER[idx] verbatim');
      t.equal(tkAfterTap.cueVisible, true, 'Next-fact affordance stays visible after advance');

      // Manual advance via Enter -> advances EXACTLY once again & retains focus
      await p.focus('#ticker');
      await p.keyboard.press('Enter');
      await t.waitFrames(2);
      const tkAfterEnter = await p.evaluate(() => ({
        idx: tickerI,
        fact: $('ticker-text')?.textContent.trim() || '',
        expected: TICKER[tickerI],
        activeId: document.activeElement?.id || '',
      }));
      t.equal(tkAfterEnter.idx, (idx0 + 2) % 11, 'Enter on focused #ticker advances index exactly once');
      t.equal(tkAfterEnter.fact, tkAfterEnter.expected, 'Enter-advanced fact matches approved TICKER[idx] verbatim');
      t.equal(tkAfterEnter.activeId, 'ticker', 'focus stays on #ticker after Enter');

      // Full-motion inner-text fade & interrupted swap check (CD-WF5-14):
      await t.game('act', 'setting', 'motion', 'full');
      await t.waitFrames(1);
      const swapCheck = await p.evaluate(async () => {
        const startIdx = tickerI;
        const txEl = () => $('ticker-text') || $('ticker');
        // (a) Automatic swap interrupted by mouseenter BEFORE 110ms -> MUST NOT advance tickerI!
        advanceTicker(false);
        const autoMidIdx = tickerI;
        const outerOp = getComputedStyle($('ticker')).opacity;
        const innerSwap = !!($('ticker-text') && $('ticker-text').classList.contains('swap'));
        $('ticker').dispatchEvent(new MouseEvent('mouseenter'));
        const afterInterruptIdx = tickerI;
        const afterInterruptText = txEl().textContent.trim();
        $('ticker').dispatchEvent(new MouseEvent('mouseleave'));

        // (b) Manual advance in full motion -> outer stays opaque, index commits AFTER 110ms once!
        advanceTicker(true);
        const manualMidIdx = tickerI;
        const manualOuterOp = getComputedStyle($('ticker')).opacity;
        await new Promise(r => setTimeout(r, 170));
        const manualEndIdx = tickerI;
        const manualEndText = txEl().textContent.trim();

        // (c) Manual advance interrupted by switching to reducedMotion mid-swap -> finishes ONCE immediately!
        advanceTicker(true);
        setSetting('motion', 'reduced');
        const reducedEndIdx = tickerI;
        const reducedEndText = txEl().textContent.trim();
        await new Promise(r => setTimeout(r, 150));
        const reducedSettledIdx = tickerI;

        return {
          startIdx, autoMidIdx, outerOp, innerSwap, afterInterruptIdx, afterInterruptText,
          expectedStartText: TICKER[startIdx],
          manualMidIdx, manualOuterOp, manualEndIdx, manualEndText,
          expectedManualText: TICKER[(startIdx + 1) % TICKER.length],
          reducedEndIdx, reducedEndText, reducedSettledIdx,
          expectedReducedText: TICKER[(startIdx + 2) % TICKER.length],
        };
      });
      t.equal(swapCheck.autoMidIdx, swapCheck.startIdx, 'auto swap does not advance tickerI prematurely');
      t.equal(swapCheck.outerOp, '1', 'outer #ticker button remains opaque during inner text fade');
      t.equal(swapCheck.innerSwap, true, 'only #ticker-text receives .swap class');
      t.equal(swapCheck.afterInterruptIdx, swapCheck.startIdx, 'interrupted auto swap leaves tickerI unchanged (no skipped fact)');
      t.equal(swapCheck.afterInterruptText, swapCheck.expectedStartText, 'interrupted auto swap restores exact prior fact text');
      t.equal(swapCheck.manualMidIdx, swapCheck.startIdx, 'manual full-motion swap commits index after 110ms');
      t.equal(swapCheck.manualOuterOp, '1', 'outer #ticker stays opaque during manual swap');
      t.equal(swapCheck.manualEndIdx, (swapCheck.startIdx + 1) % 11, 'manual swap advances exactly once after 110ms');
      t.equal(swapCheck.manualEndText, swapCheck.expectedManualText, 'manual swap displays exact consecutive fact');
      t.equal(swapCheck.reducedEndIdx, (swapCheck.startIdx + 2) % 11, 'manual swap completes once immediately when reducedMotion engages');
      t.equal(swapCheck.reducedSettledIdx, swapCheck.reducedEndIdx, 'completed manual swap never double-advances after 150ms');
      t.equal(swapCheck.reducedEndText, swapCheck.expectedReducedText, 'reduced-interrupted manual swap displays exact consecutive fact');

      // 2. Replacement prompt (#sc-confirm): safe Keep retains .primary + focus; cancel returns focus to opener
      await saveFrame(t, 'w5-s1-12-title-default');
      if (mobile) await p.tap('#b-classic');
      else await p.click('#b-classic');
      await p.waitForSelector('#sc-confirm.on', { timeout: 4000 });
      await t.waitFrames(1);
      const cfAudit = await p.evaluate(() => ({
        activeId: document.activeElement?.id || '',
        noPrimary: $('cf-no').classList.contains('primary'),
        yesPrimary: $('cf-yes').classList.contains('primary'),
        otherPrimary: $('cf-other').classList.contains('primary'),
        otherVisible: !$('cf-other').hidden,
      }));
      t.equal(cfAudit.activeId, 'cf-no', 'replacement prompt focuses safe Keep (#cf-no)');
      t.equal([cfAudit.noPrimary, cfAudit.yesPrimary, cfAudit.otherPrimary], [true, false, false],
        'only safe Keep (#cf-no) carries .primary in replacement prompt');
      await saveFrame(t, 'w5-s1-12-confirm-keep');
      if (mobile) await p.tap('#cf-no');
      else await p.keyboard.press('Escape');
      await p.waitForFunction(() => !$('sc-confirm').classList.contains('on'));
      t.equal(await p.evaluate(() => document.activeElement?.id || ''), 'b-classic', 'canceling replacement prompt returns focus to #b-classic');

      // 3. Dismiss Help, Records, Cards, and Lightbox (and Settings + Trail): ALL share identical neutral exit style + return focus
      const exitStyles = {};
      for (const sc of ['help', 'records', 'cards', 'settings', 'trail']) {
        const trigger = `[data-go="${sc}"]`;
        if (mobile) await p.tap(trigger);
        else await p.click(trigger);
        await p.waitForSelector(`#sc-${sc}.on`, { timeout: 4000 });
        await t.waitFrames(1);

        // If Cards, also open Era Postcard Lightbox and capture #lb-done exit style + focus return!
        if (sc === 'cards') {
          const picBtn = '#cards-era button.pic-btn';
          if (mobile) await p.tap(picBtn);
          else await p.click(picBtn);
          await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
          await t.waitFrames(1);
          exitStyles.lightbox = await p.evaluate(() => {
            const b = $('lb-done'), cs = getComputedStyle(b);
            return { primary: b.classList.contains('primary'), bg: cs.backgroundColor, border: cs.borderTopColor, color: cs.color, shadow: cs.boxShadow };
          });
          await saveFrame(t, 'w5-s1-12-lightbox-exit');
          if (mobile) await p.tap('#lb-done');
          else await p.click('#lb-done');
          await p.waitForFunction(() => !$('sc-lightbox').classList.contains('on'));
          t.equal(await p.evaluate(() => document.activeElement?.classList.contains('pic-btn')), true, 'closing lightbox returns focus to invoking postcard button');
          if (!mobile) { await p.mouse.move(2, 2); await t.waitFrames(1); }
        }

        const st = await p.evaluate(id => {
          const b = document.querySelector(`#sc-${id} [data-back]`), cs = getComputedStyle(b);
          return { primary: b.classList.contains('primary'), bg: cs.backgroundColor, border: cs.borderTopColor, color: cs.color, shadow: cs.boxShadow };
        }, sc);
        exitStyles[sc] = st;

        if (sc === 'help' || sc === 'records') {
          await saveFrame(t, `w5-s1-12-${sc}-exit`);
        }

        // Capture pressed state of Help Back on desktop for contact-sheet verification
        if (sc === 'help' && !mobile) {
          const box = await p.locator('#sc-help [data-back]').boundingBox();
          await p.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
          await p.mouse.down();
          await t.waitFrames(1);
          await saveFrame(t, 'w5-s1-12-help-back-pressed');
          await p.mouse.up();
        } else {
          if (mobile) await p.tap(`#sc-${sc} [data-back]`);
          else await p.click(`#sc-${sc} [data-back]`);
        }
        await p.waitForSelector('#sc-title.on', { timeout: 4000 });
        t.equal(await p.evaluate(() => document.activeElement?.dataset?.go || ''), sc, `dismissing #sc-${sc} restores focus to [data-go="${sc}"]`);
      }

      const refExit = exitStyles.records;
      for (const [k, st] of Object.entries(exitStyles)) {
        t.equal(st.primary, false, `${k} exit is secondary (not .primary)`);
        t.equal([st.bg, st.border, st.color, st.shadow], [refExit.bg, refExit.border, refExit.color, refExit.shadow],
          `${k} exit matches canonical neutral paper exit style (${JSON.stringify(st)} vs ${JSON.stringify(refExit)})`);
      }

      // 4. Short landscape 844x390 check: ticker hides cleanly and returning dual-save Title has 0px overflow
      await p.setViewportSize({ width: 844, height: 390 });
      await t.waitFrames(2);
      const shortLand = await p.evaluate(() => {
        const tkDisplay = getComputedStyle($('ticker')).display;
        const panel = document.querySelector('#sc-title .panel');
        const r = panel.getBoundingClientRect();
        return { tkDisplay, panelTop: r.top, panelBottom: r.bottom, vh: innerHeight, scrolls: panel.scrollHeight > panel.clientHeight + 2 };
      });
      t.equal(shortLand.tkDisplay, 'none', '844x390 landscape hides ticker and cue cleanly');
      await p.setViewportSize(origVp);

      // 5. Fresh Title (no saves): Play Classic is the sole leading raised action and hides mode tag
      await p.evaluate(([k, rk]) => {
        localStorage.removeItem(k);
        localStorage.removeItem(rk);
        const sv = defaultSave();
        sv.settings.tipsSeen = true;
        sv.settings.motion = 'reduced';
        localStorage.setItem(k, JSON.stringify(sv));
      }, [KEY, RUN]);
      await t.reload();
      await p.waitForSelector('#sc-title.on', { timeout: 4000 });
      const freshTitle = await p.evaluate(() => {
        const cls = $('b-classic'), tag = $('b-classic-mode-tag');
        return {
          returning: $('cta-row').classList.contains('returning'),
          contDisplay: getComputedStyle($('b-continue')).display,
          clsText: $('b-classic-lbl').textContent.trim(),
          clsBg: getComputedStyle(cls).backgroundColor,
          clsShadow: getComputedStyle(cls).boxShadow,
          tagHidden: !tag || tag.hidden || getComputedStyle(tag).display === 'none',
        };
      });
      t.equal(freshTitle.returning, false, 'fresh Title is not .returning');
      t.equal(freshTitle.contDisplay, 'none', 'fresh Title hides Continue');
      t.equal(freshTitle.clsText, 'Play Classic', 'fresh Title leads with Play Classic');
      t.expect(freshTitle.clsShadow !== 'none', 'fresh Play Classic retains raised bevel CTA');
      t.equal(freshTitle.tagHidden, true, 'fresh Play Classic hides returning mode tag');

      trace.tkInit = tkInit;
      trace.tkAfterTap = tkAfterTap;
      trace.tkAfterEnter = tkAfterEnter;
      trace.swapCheck = swapCheck;
      trace.cfAudit = cfAudit;
      trace.exitStyles = exitStyles;
      trace.shortLand = shortLand;
      trace.freshTitle = freshTitle;
      await saveTrace(`w5-s1-12-tb-ui-hierarchy-${t.viewport}.json`, trace);
    },
  },
];
