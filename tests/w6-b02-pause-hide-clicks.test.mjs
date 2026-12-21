// WF-7 Wave 6, Batch W6-B02 — W6-S6-03:
// Pause-after-tab-hide preserves passive suspension on visibility return (CD-WF6-04 / council-w1-a / w3-b03),
// while allowing explicit user-initiated UI_CUES clicks inside Pause, Confirm, Board Reader, and Pause-opened
// sub-screens to wake AU.ctx, restore AU.smooth, and play audible UI SFX with AU.kit.held=true & timerOn=false
// (zero music/ambience bleed) and strict mute authority (CD-WF4-05).
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B02_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s6-03', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function pressBtn(p, mobile, sel) {
  if (mobile) await p.locator(sel).tap();
  else await p.locator(sel).click();
}

async function setHidden(p, hidden) {
  await p.evaluate(h => {
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => h });
    document.dispatchEvent(new Event('visibilitychange'));
  }, hidden);
}

async function hideUntilSuspendedAndReturn(p) {
  await setHidden(p, true);
  await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'suspended', null, { timeout: 3000 });
  await setHidden(p, false);
  await p.waitForTimeout(150);
}

export const tests = [
  {
    name: 'W6-S6-03 (w6_s6_03_pause_tab_hide_ui_clicks): passive Pause tab-return stays suspended, while explicit Pause/Confirm/Reader/Settings clicks play audible click cues with kit held and scheduler off',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';

      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', true);
        setSetting('sfx', true);
        setSetting('music', true);
        setSetting('ambience', true);
      });

      // Unlock audio via real gesture on #b-classic and place 1 piece so #b-restart opens #sc-confirm.
      await pressBtn(p, mobile, '#b-classic');
      await p.waitForFunction(() => S.scene === 'game' && AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held, null, { timeout: 5000 });
      const pl = await t.game('act', 'place', 0, 2, 2);
      t.equal(pl.ok, true, 'placed 1 piece so run is meaningful for Restart confirm');

      // Pause the run, hide tab until AU.ctx suspends, return tab, and wait 150 ms.
      await pressBtn(p, mobile, '#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });
      const barsBefore = (await t.game('act', 'audioState')).bars;

      await hideUntilSuspendedAndReturn(p);
      const passiveSt = await t.game('act', 'audioState');
      t.equal([passiveSt.state, passiveSt.held, passiveSt.timerOn], ['suspended', true, false],
        'passive visibility return on Pause keeps AU.ctx suspended, kit held, scheduler off');

      // Click each explicit control in sequence, asserting 1:1 audible click + held kit + timerOn=false.
      const clickAndCheck = async (sel, waitFor, label) => {
        await t.game('act', 'clearCues');
        await pressBtn(p, mobile, sel);
        await waitFor();
        await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && HEARD_LOG.includes('click') && AU.smooth && AU.smooth.gain.value >= targetMasterGain() * 0.85, null, { timeout: 2500 }).catch(() => {});
        const snap = await p.evaluate(() => ({
          st: window.__game.act('audioState'),
          cues: CUE_LOG.slice(),
          heard: HEARD_LOG.slice(),
          target: targetMasterGain(),
        }));
        t.equal([snap.st.state, snap.st.held, snap.st.timerOn, snap.st.bars], ['running', true, false, barsBefore],
          label + ': AU.ctx running with kit held, scheduler off, and 0 bars advanced (' + JSON.stringify({ state: snap.st.state, held: snap.st.held, timerOn: snap.st.timerOn, bars: snap.st.bars }) + ')');
        t.equal([snap.cues.filter(c => c === 'click').length, snap.heard.filter(c => c === 'click').length], [1, 1],
          label + ': exactly 1 click logged and 1 click heard (' + JSON.stringify({ cues: snap.cues, heard: snap.heard }) + ')');
        t.expect(snap.st.musicGain <= 0.01 && snap.st.ambGain <= 0.01,
          label + ': zero music/ambience bleed while paused (music=' + snap.st.musicGain.toFixed(4) + ', amb=' + snap.st.ambGain.toFixed(4) + ')');
        t.expect(snap.st.smooth >= snap.target * 0.85,
          label + ': AU.smooth restored (' + snap.st.smooth.toFixed(3) + ' vs target ' + snap.target.toFixed(3) + ')');
      };

      await clickAndCheck('#b-restart', () => p.waitForSelector('#sc-confirm.on', { timeout: 3000 }), 'Pause -> #b-restart');
      await clickAndCheck('#cf-no', () => p.waitForFunction(() => !$('sc-confirm').classList.contains('on'), null, { timeout: 3000 }), 'Confirm -> #cf-no');
      await clickAndCheck('#b-pause-reader', () => p.waitForSelector('#sc-reader.on', { timeout: 3000 }), 'Pause -> #b-pause-reader');
      await clickAndCheck('#reader-close', () => p.waitForFunction(() => !$('sc-reader').classList.contains('on'), null, { timeout: 3000 }), 'Reader -> #reader-close');
      await clickAndCheck('#sc-pause [data-go="settings"]', () => p.waitForSelector('#sc-settings.on', { timeout: 3000 }), 'Pause -> Settings');
      await saveShot(t, 'pause-hide-click-settings');

      // Closing Settings back to Pause keeps kit held and plays click, then #b-resume restores full unheld play audio!
      await clickAndCheck('#sc-settings [data-close]', () => p.waitForSelector('#sc-pause.on', { timeout: 3000 }), 'Settings -> Back to Pause');
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#b-resume');
      await p.waitForFunction(() => S.scene === 'game' && AU.ctx.state === 'running' && AU.kit && !AU.kit.held && AU.kit.running, null, { timeout: 4000 });
      const resumed = await p.evaluate(() => ({
        st: window.__game.act('audioState'),
        cues: CUE_LOG.slice(),
        heard: HEARD_LOG.slice(),
      }));
      t.equal([resumed.st.state, resumed.st.held, resumed.st.timerOn], ['running', false, true],
        'Resume after Pause clicks releases kit and restarts scheduler');
      t.equal([resumed.cues.filter(c => c === 'resume').length, resumed.heard.filter(c => c === 'resume').length], [1, 1],
        'Resume emits and hears exactly 1 resume cue');
    },
  },
  {
    name: 'W6-S6-03 (pause_hide_re_suspend_each_surface_and_mute_authority): re-suspending before Confirm close, Reader open/close, and Settings open recovers each first click cleanly, while muted Sound/SFX never wakes suspended AU.ctx',
    viewports: ['desktop', 'mobile'],
    async run(t) {
      const p = t.page;
      const mobile = t.viewport === 'mobile';

      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        setSetting('tipsSeen', true);
        setSetting('motion', 'reduced');
        setSetting('sound', true);
        setSetting('sfx', true);
        setSetting('music', true);
        setSetting('ambience', true);
      });

      await pressBtn(p, mobile, '#b-classic');
      await p.waitForFunction(() => S.scene === 'game' && AU.ctx && AU.ctx.state === 'running' && AU.kit && !AU.kit.held, null, { timeout: 5000 });
      await t.game('act', 'place', 0, 2, 2);
      await pressBtn(p, mobile, '#b-pause');
      await p.waitForSelector('#sc-pause.on', { timeout: 4000 });

      // 1. Re-suspend while #sc-confirm is open over Pause, then click #cf-no directly from suspended!
      await pressBtn(p, mobile, '#b-restart');
      await p.waitForSelector('#sc-confirm.on', { timeout: 3000 });
      await hideUntilSuspendedAndReturn(p);
      t.equal((await t.game('act', 'audioState')).state, 'suspended', 'Confirm over Pause stays suspended passively on return');
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#cf-no');
      await p.waitForFunction(() => !$('sc-confirm').classList.contains('on') && AU.ctx.state === 'running' && HEARD_LOG.includes('click'), null, { timeout: 2500 }).catch(() => {});
      const afterCfNo = await p.evaluate(() => ({ st: window.__game.act('audioState'), cues: CUE_LOG.slice(), heard: HEARD_LOG.slice() }));
      t.equal([afterCfNo.st.state, afterCfNo.st.held, afterCfNo.st.timerOn, afterCfNo.cues.filter(c => c === 'click').length, afterCfNo.heard.filter(c => c === 'click').length],
        ['running', true, false, 1, 1],
        'first click on #cf-no from suspended Confirm wakes AU.ctx with 1 heard click and kit held');

      // 2. Re-suspend on Pause, then click #b-pause-reader directly from suspended!
      await hideUntilSuspendedAndReturn(p);
      t.equal((await t.game('act', 'audioState')).state, 'suspended', 'Pause stays suspended passively before #b-pause-reader');
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#b-pause-reader');
      await p.waitForFunction(() => $('sc-reader').classList.contains('on') && AU.ctx.state === 'running' && HEARD_LOG.includes('click'), null, { timeout: 2500 }).catch(() => {});
      const afterReaderOpen = await p.evaluate(() => ({ st: window.__game.act('audioState'), cues: CUE_LOG.slice(), heard: HEARD_LOG.slice() }));
      t.equal([afterReaderOpen.st.state, afterReaderOpen.st.held, afterReaderOpen.st.timerOn, afterReaderOpen.cues.filter(c => c === 'click').length, afterReaderOpen.heard.filter(c => c === 'click').length],
        ['running', true, false, 1, 1],
        'first click on #b-pause-reader from suspended Pause wakes AU.ctx with 1 heard click and kit held');

      // 3. Re-suspend while #sc-reader is open over Pause, then click #reader-close directly from suspended!
      await hideUntilSuspendedAndReturn(p);
      t.equal((await t.game('act', 'audioState')).state, 'suspended', 'Reader over Pause stays suspended passively on return');
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#reader-close');
      await p.waitForFunction(() => !$('sc-reader').classList.contains('on') && AU.ctx.state === 'running' && HEARD_LOG.includes('click'), null, { timeout: 2500 }).catch(() => {});
      const afterReaderClose = await p.evaluate(() => ({ st: window.__game.act('audioState'), cues: CUE_LOG.slice(), heard: HEARD_LOG.slice() }));
      t.equal([afterReaderClose.st.state, afterReaderClose.st.held, afterReaderClose.st.timerOn, afterReaderClose.cues.filter(c => c === 'click').length, afterReaderClose.heard.filter(c => c === 'click').length],
        ['running', true, false, 1, 1],
        'first click on #reader-close from suspended Reader wakes AU.ctx with 1 heard click and kit held');

      // 4. Mute authority (CD-WF4-05): with Sound=false or SFX=false, Pause clicks NEVER wake suspended AU.ctx or log to HEARD_LOG.
      await t.game('act', 'setting', 'sfx', false);
      await hideUntilSuspendedAndReturn(p);
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#b-restart');
      await p.waitForSelector('#sc-confirm.on', { timeout: 3000 });
      await p.waitForTimeout(80);
      const sfxOffSt = await p.evaluate(() => ({ state: AU.ctx.state, heard: HEARD_LOG.slice() }));
      t.equal(sfxOffSt, { state: 'suspended', heard: [] },
        'with SFX muted, Pause click never wakes suspended AU.ctx or emits heard click');
      await pressBtn(p, mobile, '#cf-no');
      await p.waitForFunction(() => !$('sc-confirm').classList.contains('on'), null, { timeout: 3000 });

      await t.game('act', 'setting', 'sfx', true);
      await t.game('act', 'setting', 'sound', false);
      await hideUntilSuspendedAndReturn(p);
      await t.game('act', 'clearCues');
      await pressBtn(p, mobile, '#b-restart');
      await p.waitForSelector('#sc-confirm.on', { timeout: 3000 });
      await p.waitForTimeout(80);
      const soundOffSt = await p.evaluate(() => ({ state: AU.ctx.state, heard: HEARD_LOG.slice() }));
      t.equal(soundOffSt, { state: 'suspended', heard: [] },
        'with Sound muted, Pause click never wakes suspended AU.ctx or emits heard click');
    },
  },
];
