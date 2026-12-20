// WF-7 W3-B04 — W5-S5-07 (merged W5-S2-16):
// Keep muted audio controls enabled and readable (>=4.5:1 contrast in Light & Dark), expose
// visible and programmatic Off reasons tied to Sound / Music / Ambience plus saved percentage
// in aria-valuetext, allow silent keyboard/touch preadjustment without auto-enabling parents,
// preserve reversible M, and honor each saved child level as parents re-enable one at a time.
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

const OUT_DIR = process.env.W3_B04_OUT_DIR || '';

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
  const l1 = relLum(fg), l2 = relLum(bg);
  return +((Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05)).toFixed(2);
}

async function inspectAudioRows(page) {
  return page.evaluate(() => {
    const panelBg = getComputedStyle(document.querySelector('#sc-settings .panel')).backgroundColor;
    const ids = ['s-volume', 's-sfx', 's-music', 's-musicvol', 's-ambience', 's-ambvol'];
    return {
      panelBg,
      settings: { ...SAVE.settings },
      rows: ids.map(id => {
        const el = $(id);
        const row = el.closest('.set');
        const lbl = row ? row.querySelector('span') : null;
        const note = $(id + '-note');
        const out = $(id + '-val');
        const csEl = getComputedStyle(el);
        const csLbl = lbl ? getComputedStyle(lbl) : null;
        const csNote = note ? getComputedStyle(note) : null;
        const csOut = out ? getComputedStyle(out) : null;
        const descIds = (el.getAttribute('aria-describedby') || '').trim().split(/\s+/).filter(Boolean);
        const describedText = descIds.map(did => $(did)?.textContent || '').join(' ').trim();
        return {
          id,
          value: el.value,
          checked: el.type === 'checkbox' ? el.checked : null,
          disabled: el.disabled,
          ariaDisabled: el.getAttribute('aria-disabled'),
          opacity: csEl.opacity,
          rowOpacity: row ? getComputedStyle(row).opacity : '1',
          ariaValuetext: el.getAttribute('aria-valuetext'),
          ariaDescription: el.getAttribute('aria-description'),
          ariaDescribedby: el.getAttribute('aria-describedby'),
          describedText,
          noteVisible: !!(note && !note.hidden && note.getClientRects().length > 0),
          noteText: note ? note.textContent.trim() : '',
          outText: out ? out.textContent.trim() : null,
          lblColor: csLbl ? csLbl.color : null,
          noteColor: csNote ? csNote.color : null,
          outColor: csOut ? csOut.color : null,
        };
      }),
    };
  });
}

export const tests = [
  {
    name: 'W5-S5-07 (silent-levels): Sound off, Music off, and Ambience off expose enabled controls, visible & programmatic Off causes, >=4.5:1 contrast in Light & Dark, reload persistence, zero muted audio, and parent-by-parent restoration',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, themes: {} };

      for (const theme of ['light', 'dark']) {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'theme', theme);
        await t.game('act', 'setting', 'sound', true);
        await t.game('act', 'setting', 'sfx', true);
        await t.game('act', 'setting', 'music', true);
        await t.game('act', 'setting', 'ambience', true);
        await t.game('act', 'setting', 'volume', 0.7);
        await t.game('act', 'setting', 'musicVol', 0.5);
        await t.game('act', 'setting', 'ambVol', 0.5);
        await t.game('scene', 'settings');
        await t.waitFrames(2);

        // 1. Mute Sound via M while both layers are enabled.
        await p.keyboard.press('m');
        await t.waitFrames(1);
        const stateSoundOff = await inspectAudioRows(p);
        const bgRgb = parseRgb(stateSoundOff.panelBg);

        // Scroll Audio section into view & capture visual frame for human/agent inspection.
        await p.evaluate(() => { $('s-sound').scrollIntoView({ block: 'start', behavior: 'auto' }); });
        await t.waitFrames(1);
        await saveFrame(t, `w5-s5-07-sound-off-${theme}`);

        for (const r of stateSoundOff.rows) {
          t.equal([r.disabled, r.ariaDisabled, r.opacity, r.rowOpacity], [false, null, '1', '1'],
            `${theme} sound-off ${r.id}: enabled, no aria-disabled, full opacity`);
          t.expect(r.noteVisible && /sound is off/i.test(r.noteText),
            `${theme} sound-off ${r.id}: visible Off cause tied to Sound (got "${r.noteText}", vis=${r.noteVisible})`);
          t.expect(/sound is off/i.test(r.describedText),
            `${theme} sound-off ${r.id}: programmatic aria-describedby tied to Sound (got "${r.describedText}")`);
          const lblCr = contrastRatio(parseRgb(r.lblColor), bgRgb);
          const noteCr = r.noteColor ? contrastRatio(parseRgb(r.noteColor), bgRgb) : 0;
          t.expect(lblCr >= 4.5, `${theme} sound-off ${r.id}: label contrast ${lblCr} >= 4.5`);
          t.expect(noteCr >= 4.5, `${theme} sound-off ${r.id}: note contrast ${noteCr} >= 4.5`);
          if (r.outText !== null) {
            const outCr = contrastRatio(parseRgb(r.outColor), bgRgb);
            t.expect(outCr >= 4.5, `${theme} sound-off ${r.id}: output contrast ${outCr} >= 4.5`);
            t.expect(/\(Off\)/.test(r.outText), `${theme} sound-off ${r.id}: output shows (Off) (${r.outText})`);
            t.expect(/\d+%/.test(r.ariaValuetext || '') && /sound is off/i.test(r.ariaValuetext || ''),
              `${theme} sound-off ${r.id}: aria-valuetext has saved % + Sound off (${r.ariaValuetext})`);
          }
        }

        // 2. Tab to sliders and adjust all three levels while muted (and switch off Music while Sound is off!).
        await t.game('act', 'clearCues');
        await p.focus('#s-volume');
        await p.keyboard.press('ArrowRight'); // 70 -> 75
        await p.focus('#s-music');
        await p.keyboard.press('Space');      // Music -> false while Sound still off!
        await p.focus('#s-musicvol');
        await p.keyboard.press('ArrowLeft');  // 50 -> 45
        await p.keyboard.press('ArrowLeft');  // 45 -> 40
        await p.focus('#s-ambvol');
        await p.keyboard.press('ArrowRight'); // 50 -> 55
        await p.keyboard.press('ArrowRight'); // 55 -> 60
        await t.waitFrames(1);

        const afterMutedEdits = await p.evaluate(() => ({
          settings: { ...SAVE.settings },
          heard: window.__game.act('heardCues'),
          cues: window.__game.act('cues'),
        }));
        t.equal([afterMutedEdits.settings.sound, afterMutedEdits.settings.music, afterMutedEdits.settings.ambience],
          [false, false, true], `${theme}: adjusting muted sliders never auto-enables Sound or Music`);
        t.equal([afterMutedEdits.settings.volume, afterMutedEdits.settings.musicVol, afterMutedEdits.settings.ambVol],
          [0.75, 0.4, 0.6], `${theme}: muted slider edits save immediately`);
        t.equal(afterMutedEdits.heard, [], `${theme}: zero audible output while Sound is off`);

        // Inspect dual-off reason on s-musicvol (both Sound and Music are off!).
        const dualOff = await inspectAudioRows(p);
        const mvDual = dualOff.rows.find(r => r.id === 's-musicvol');
        t.expect(/sound is off/i.test(mvDual.noteText) && /music is off/i.test(mvDual.noteText),
          `${theme}: Music volume names both Sound and Music off when both disabled ("${mvDual.noteText}")`);

        // 3. Reload and verify every saved child setting & accurate Off cause survived!
        await t.reload();
        await t.game('scene', 'settings');
        await t.waitFrames(2);
        const afterReload = await inspectAudioRows(p);
        t.equal([afterReload.settings.sound, afterReload.settings.music, afterReload.settings.ambience,
          afterReload.settings.volume, afterReload.settings.musicVol, afterReload.settings.ambVol],
          [false, false, true, 0.75, 0.4, 0.6], `${theme}: saved levels & switches survive reload`);

        // 4. Re-enable Sound first (one parent at a time!): Music stays off with Music-specific Off cause!
        await p.keyboard.press('m'); // reversible M turns Sound back on!
        await t.waitFrames(2);
        const afterSoundOn = await inspectAudioRows(p);
        const volRow = afterSoundOn.rows.find(r => r.id === 's-volume');
        const mvRow = afterSoundOn.rows.find(r => r.id === 's-musicvol');
        const avRow = afterSoundOn.rows.find(r => r.id === 's-ambvol');
        t.equal([afterSoundOn.settings.sound, afterSoundOn.settings.music, afterSoundOn.settings.ambience],
          [true, false, true], `${theme}: re-enabling Sound respects saved Music=false and Ambience=true`);
        t.equal([volRow.noteVisible, volRow.outText, volRow.ariaValuetext], [false, '75%', '75%'],
          `${theme}: Volume clears Off note and restores 75%`);
        t.equal([avRow.noteVisible, avRow.outText, avRow.ariaValuetext], [false, '60%', '60%'],
          `${theme}: Ambience volume clears Off note and restores 60%`);
        t.expect(mvRow.noteVisible && /music is off/i.test(mvRow.noteText) && !/sound is off/i.test(mvRow.noteText),
          `${theme}: Music volume now explains specifically Music is off ("${mvRow.noteText}")`);
        t.expect(/40%/.test(mvRow.ariaValuetext || '') && /music is off/i.test(mvRow.ariaValuetext || ''),
          `${theme}: Music volume aria-valuetext has 40% + Music off ("${mvRow.ariaValuetext}")`);

        // Adjust Music volume while ONLY Music is off -> zero audible preview!
        await t.game('act', 'clearCues');
        await p.focus('#s-musicvol');
        await p.keyboard.press('ArrowLeft'); // 40 -> 35
        await p.evaluate(() => { $('s-musicvol').dispatchEvent(new Event('change', { bubbles: true })); });
        const musicOnlyEdit = await p.evaluate(() => ({
          music: SAVE.settings.music, musicVol: SAVE.settings.musicVol, heard: window.__game.act('heardCues'),
        }));
        t.equal([musicOnlyEdit.music, musicOnlyEdit.musicVol, musicOnlyEdit.heard], [false, 0.35, []],
          `${theme}: editing Music volume while Music is off saves 35% silently with zero audible preview`);

        // 5. Switch off ONLY Ambience and verify Ambience-specific Off cause + silent edit!
        await p.evaluate(() => { $('s-music').click(); $('s-ambience').click(); }); // Music -> on, Ambience -> off
        await t.waitFrames(1);
        const afterAmbOff = await inspectAudioRows(p);
        const mvNowOn = afterAmbOff.rows.find(r => r.id === 's-musicvol');
        const avNowOff = afterAmbOff.rows.find(r => r.id === 's-ambvol');
        t.equal([mvNowOn.noteVisible, mvNowOn.outText, mvNowOn.ariaValuetext], [false, '35%', '35%'],
          `${theme}: re-enabling Music restores saved 35% and clears Off note`);
        t.expect(avNowOff.noteVisible && /ambience is off/i.test(avNowOff.noteText) && !/sound is off/i.test(avNowOff.noteText),
          `${theme}: Ambience volume explains specifically Ambience is off ("${avNowOff.noteText}")`);
        t.expect(/60%/.test(avNowOff.ariaValuetext || '') && /ambience is off/i.test(avNowOff.ariaValuetext || ''),
          `${theme}: Ambience volume aria-valuetext has 60% + Ambience off ("${avNowOff.ariaValuetext}")`);

        await t.game('act', 'clearCues');
        await p.focus('#s-ambvol');
        await p.keyboard.press('ArrowLeft'); // 60 -> 55
        await p.evaluate(() => { $('s-ambvol').dispatchEvent(new Event('change', { bubbles: true })); });
        const ambOnlyEdit = await p.evaluate(() => ({
          ambience: SAVE.settings.ambience, ambVol: SAVE.settings.ambVol, heard: window.__game.act('heardCues'),
        }));
        t.equal([ambOnlyEdit.ambience, ambOnlyEdit.ambVol, ambOnlyEdit.heard], [false, 0.55, []],
          `${theme}: editing Ambience volume while Ambience is off saves 55% silently with zero audible preview`);

        // Re-enable Ambience -> verify audio kit honors all restored levels!
        await p.evaluate(() => { $('s-ambience').click(); });
        await t.waitFrames(2);
        const audioSt = await t.game('act', 'audioState');
        t.expect(!audioSt.kit || (Math.abs(audioSt.musicLevel - 0.35) < 0.01 && Math.abs(audioSt.ambLevel - 0.55) < 0.01),
          `${theme}: restored audio kit levels match saved 35% music & 55% ambience (${JSON.stringify(audioSt)})`);

        trace.themes[theme] = { stateSoundOff, afterMutedEdits, dualOff, afterReload, afterSoundOn, afterAmbOff, audioSt };
      }

      // Restore clean defaults
      await t.game('act', 'setting', 'theme', 'light');
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'volume', 0.7);
      await t.game('act', 'setting', 'musicVol', 0.5);
      await t.game('act', 'setting', 'ambVol', 0.5);
      await saveTrace(`w5-s5-07-silent-levels-${t.viewport}.json`, trace);
    },
  },
  {
    name: 'W5-S5-07 (tb_ui_muted_mixer): Accessibility snapshot + arrow/touch muted edits in Light & Dark persist across reopen without audible preview and apply on unmute',
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport, themes: {} };

      for (const theme of ['light', 'dark']) {
        await t.game('act', 'setting', 'tipsSeen', true);
        await t.game('act', 'setting', 'motion', 'reduced');
        await t.game('act', 'setting', 'theme', theme);
        await t.game('act', 'setting', 'sound', false);
        await t.game('act', 'setting', 'sfx', true);
        await t.game('act', 'setting', 'music', true);
        await t.game('act', 'setting', 'ambience', true);
        await t.game('act', 'setting', 'volume', 0.7);
        await t.game('act', 'setting', 'musicVol', 0.5);
        await t.game('act', 'setting', 'ambVol', 0.5);
        await t.game('scene', 'settings');
        await t.waitFrames(2);
        await t.game('act', 'clearCues');

        // Inspect ARIA / AX semantics via CDP Accessibility.getFullAXTree + DOM aria-valuetext!
        const cdp = await p.context().newCDPSession(p);
        let axSliders = [];
        try {
          const { nodes } = await cdp.send('Accessibility.getFullAXTree');
          axSliders = nodes
            .filter(n => n.role?.value === 'slider')
            .map(n => ({
              name: n.name?.value || '',
              description: n.description?.value || '',
              value: n.value?.value ?? '',
              disabled: !!n.properties?.find(pr => pr.name === 'disabled' && pr.value?.value === true),
              valuetext: n.properties?.find(pr => pr.name === 'valuetext')?.value?.value
                ?? (typeof n.value?.value === 'string' ? n.value.value : ''),
              props: (n.properties || []).map(pr => pr.name + '=' + JSON.stringify(pr.value?.value)),
            }));
        } finally {
          await cdp.detach();
        }
        const domSliders = await p.evaluate(() => ['s-volume', 's-musicvol', 's-ambvol'].map(id => {
          const el = $(id);
          const note = $(id + '-note');
          return {
            id,
            disabled: el.disabled,
            ariaDisabled: el.getAttribute('aria-disabled'),
            ariaValuetext: el.getAttribute('aria-valuetext') || '',
            ariaDescribedby: el.getAttribute('aria-describedby') || '',
            noteVisible: !!(note && !note.hidden),
            noteText: note ? note.textContent.trim() : '',
          };
        }));
        t.equal(axSliders.length, 3, `${theme}: AXTree exposes all 3 audio sliders`);
        for (let i = 0; i < axSliders.length; i++) {
          const sl = axSliders[i], dm = domSliders[i];
          t.equal(sl.disabled, false, `${theme} AX slider "${sl.name}": reports enabled (disabled=false)`);
          t.expect(/sound is off/i.test(sl.description) && /saved/i.test(sl.description),
            `${theme} AX slider "${sl.name}": exposes saved + Off cause in AX description (${JSON.stringify(sl)})`);
          t.expect(/\d+%/.test(dm.ariaValuetext) && /sound is off/i.test(dm.ariaValuetext),
            `${theme} DOM slider ${dm.id}: exposes saved % + Off cause in aria-valuetext (${dm.ariaValuetext})`);
          t.expect(dm.noteVisible && /sound is off/i.test(dm.noteText),
            `${theme} DOM slider ${dm.id}: exposes visible Off cause (${dm.noteText})`);
          t.expect(String(sl.valuetext || sl.value).includes('%') || /\d+/.test(String(sl.value)),
            `${theme} AX slider "${sl.name}": exposes current numeric/text value (${JSON.stringify(sl)})`);
        }

        // Edit Volume by arrows, Music volume by touch/pointer tap on slider track, Ambience volume by arrows.
        await p.focus('#s-volume');
        await p.keyboard.press('ArrowLeft');  // 70 -> 65
        await p.keyboard.press('ArrowLeft');  // 65 -> 60
        await p.evaluate(() => { $('s-musicvol').scrollIntoView({ block: 'center', behavior: 'auto' }); });
        const mBox = await p.locator('#s-musicvol').boundingBox();
        if (t.viewport === 'mobile') {
          await p.touchscreen.tap(mBox.x + mBox.width * 0.25, mBox.y + mBox.height / 2);
        } else {
          await p.mouse.click(mBox.x + mBox.width * 0.25, mBox.y + mBox.height / 2);
        }
        await p.focus('#s-ambvol');
        await p.keyboard.press('ArrowRight'); // 50 -> 55
        await p.keyboard.press('ArrowRight'); // 55 -> 60
        await t.waitFrames(1);

        const edited = await p.evaluate(() => ({
          sound: SAVE.settings.sound,
          vol: SAVE.settings.volume,
          mus: SAVE.settings.musicVol,
          amb: SAVE.settings.ambVol,
          heard: window.__game.act('heardCues'),
          outs: [$('s-volume-val').textContent, $('s-musicvol-val').textContent, $('s-ambvol-val').textContent],
        }));
        t.equal(edited.sound, false, `${theme}: slider edits keep Sound off`);
        t.equal([edited.vol, edited.amb], [0.6, 0.6], `${theme}: arrow edits save 60% vol and 60% amb`);
        t.expect(edited.mus < 0.5 && edited.mus >= 0.1, `${theme}: pointer/touch slider edit updated musicVol (${edited.mus})`);
        t.equal(edited.heard, [], `${theme}: zero audible preview while muted`);

        // Close Settings & reopen -> verify persisted values & thumb positions retained!
        await p.click('#sc-settings [data-back]');
        await p.waitForSelector('#sc-title.on', { timeout: 4000 });
        await p.click('[data-go="settings"]');
        await p.waitForSelector('#sc-settings.on', { timeout: 4000 });
        await t.waitFrames(1);
        const reopened = await p.evaluate(() => ({
          vals: [$('s-volume').value, $('s-musicvol').value, $('s-ambvol').value],
          outs: [$('s-volume-val').textContent, $('s-musicvol-val').textContent, $('s-ambvol-val').textContent],
          sound: SAVE.settings.sound,
        }));
        t.equal(reopened.sound, false, `${theme}: Sound stays off on reopen`);
        t.equal(reopened.vals, ['60', String(Math.round(edited.mus * 100)), '60'], `${theme}: thumb values retained on reopen`);

        // Unmute Sound -> saved values apply immediately!
        await p.click('#s-sound');
        await t.waitFrames(2);
        const unmuted = await p.evaluate(() => ({
          sound: SAVE.settings.sound,
          outs: [$('s-volume-val').textContent, $('s-musicvol-val').textContent, $('s-ambvol-val').textContent],
          audio: window.__game.act('audioState'),
        }));
        t.equal(unmuted.sound, true, `${theme}: unmuting Sound succeeds`);
        t.equal(unmuted.outs, ['60%', Math.round(edited.mus * 100) + '%', '60%'], `${theme}: unmuted outputs drop (Off)`);
        t.expect(!unmuted.audio.kit || (Math.abs(unmuted.audio.musicLevel - edited.mus) < 0.01 && Math.abs(unmuted.audio.ambLevel - 0.6) < 0.01),
          `${theme}: saved levels apply cleanly on unmute (${JSON.stringify(unmuted.audio)})`);

        trace.themes[theme] = { axSliders, edited, reopened, unmuted };
      }

      await t.game('act', 'setting', 'theme', 'light');
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'volume', 0.7);
      await t.game('act', 'setting', 'musicVol', 0.5);
      await t.game('act', 'setting', 'ambVol', 0.5);
      await saveTrace(`w5-s5-07-muted-mixer-${t.viewport}.json`, trace);
    },
  },
];
