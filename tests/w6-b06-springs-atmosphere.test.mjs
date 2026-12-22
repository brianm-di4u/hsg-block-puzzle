// WF-7 Wave 6, Batch W6-B06 — W6-S1-05 (w6_s1_05_springs_act_atmosphere_crescendo):
// Deepens Springs Act II-III Valley of Vapors visual staging strictly via idleSleep- and
// reducedMotion()-gated background valley steam plumes behind the board bezel (CD-WF4-02)
// and richer bronze-ember patina in ERA_FRAME['springs-2'/'springs-3'], while preserving
// eraId === 'ancient' (CD-WF1-02), empty basin L <= 0.11 (CD-WF3-03), zero tufa (CD-WF6-01),
// SCORES.ancient RMS in -34..-31 dBFS (CD-WF4-07 / CD-WF6-19), zero duplicate arrival audio
// stingers (CD-WF6-10), and zero offscreen surface/sprite leaks (CD-WF3-02).
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W6_B06_OUT || '';
const EMPTY = () => new Array(81).fill(0);

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s1-05', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

const RAF_PROBE_INIT = () => {
  const origRaf = window.requestAnimationFrame.bind(window);
  const origCancel = window.cancelAnimationFrame.bind(window);
  const activeGameIds = new Set();
  const stats = { gameScheduled: 0, gameExecuted: 0, gameCancelled: 0 };
  window.__rafProbeW6B06 = {
    snap() { return { ...stats, active: activeGameIds.size }; },
  };
  window.requestAnimationFrame = function instrumentedRaf(cb) {
    if (!cb || cb.name !== 'loop') return origRaf(cb);
    stats.gameScheduled++;
    let id = 0;
    const wrapped = (ts) => {
      activeGameIds.delete(id);
      stats.gameExecuted++;
      return cb(ts);
    };
    id = origRaf(wrapped);
    activeGameIds.add(id);
    return id;
  };
  window.cancelAnimationFrame = function instrumentedCancel(id) {
    if (activeGameIds.delete(id)) stats.gameCancelled++;
    return origCancel(id);
  };
};

async function measureQuietWindow(page, ms = 260) {
  await page.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(() => requestAnimationFrame(r)))));
  const before = await page.evaluate(() => ({
    raf: window.__rafProbeW6B06.snap(),
    perf: window.__game.act('perf'),
    needs: needsAnim(),
  }));
  await page.waitForTimeout(ms);
  const after = await page.evaluate(() => ({
    raf: window.__rafProbeW6B06.snap(),
    perf: window.__game.act('perf'),
    needs: needsAnim(),
  }));
  return {
    gameScheduledDelta: after.raf.gameScheduled - before.raf.gameScheduled,
    callbacksDelta: after.perf.callbacks - before.perf.callbacks,
    drawsDelta: after.perf.draws - before.perf.draws,
    waterDrawsDelta: after.perf.waterDraws - before.perf.waterDraws,
    valleySteamDrawsDelta: (after.perf.valleySteamDraws ?? 0) - (before.perf.valleySteamDraws ?? 0),
    needsBefore: before.needs,
    needsAfter: after.needs,
  };
}

export const tests = [
  {
    name: 'W6-S1-05 (w6_s1_05_springs_act_atmosphere_crescendo): Springs Acts I->II->III escalate valley steam behind bezel and bronze-ember patina while preserving ancient eraId, L<=0.11 basin, zero tufa, and zero surface leaks',
    url: 'index.html?gl=force',
    async run(t) {
      const p = t.page;
      await t.seed(605);
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        SAVE.settings.tipsSeen = true;
        SAVE.settings.sound = false;
        SAVE.settings.effects = 'full';
        SAVE.settings.motion = 'full';
        persist();
        applySettings();
      });

      await t.game('newGame', { mode: 'springs', seed: 605 });
      await t.game('act', 'hideToast');
      await p.waitForFunction(() => window.__game.isIdle() && ART.paintedBackdrop === 'era-ancient', null, { timeout: 10000 });

      const basePerf = await t.game('act', 'perf');
      const baseBoard = EMPTY();
      baseBoard[2 * 9 + 4] = 8;
      baseBoard[4 * 9 + 2] = 8;
      baseBoard[4 * 9 + 6] = 8;
      baseBoard[6 * 9 + 4] = 8;

      const sampleActState = async (springsCount, motionMode, shotTag) => {
        await t.game('act', 'setting', 'motion', motionMode);
        await t.game('act', 'setting', 'effects', 'full');
        await t.game('setState', {
          board: baseBoard.slice(),
          tray: [{ id: 'i4h' }, { id: 'l4a' }, { id: 'o4' }],
          springs: springsCount,
          heat: 0,
          bestHeat: 0,
          score: springsCount * 85,
          groups: springsCount,
          placed: springsCount + 4,
          round: Math.max(1, Math.floor(springsCount / 2)),
          undoLeft: 1,
        });
        await t.game('act', 'hideToast');
        await t.game('act', 'cosmeticSeed', { seed: 605, waterPhase: 1.5 });
        await t.waitFrames(2);

        const data = await p.evaluate(() => {
          const b = LAY.board, c = b.cell;
          const relLum = (r, g, bl) => {
            const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
            return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
          };
          const sampleCvRect = (x, y, w, h) => {
            const sx = Math.max(0, Math.round(x * DPR));
            const sy = Math.max(0, Math.round(y * DPR));
            const sw = Math.max(1, Math.min(cv.width - sx, Math.round(w * DPR)));
            const sh = Math.max(1, Math.min(cv.height - sy, Math.round(h * DPR)));
            const d = ctx.getImageData(sx, sy, sw, sh).data;
            let r = 0, g = 0, bl = 0, a = 0, n = d.length / 4;
            for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; a += d[i + 3]; }
            return { r: r / n, g: g / n, b: bl / n, a: a / n };
          };
          const sampleWaterCenter = () => {
            const gl = WATER.gl, sz = WATER.size;
            const bw = 24, bh = 24, px = new Uint8Array(bw * bh * 4);
            WATER.draw(performance.now());
            gl.readPixels(Math.floor(sz / 2 - bw / 2), Math.floor(sz / 2 - bh / 2), bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, px);
            let r = 0, g = 0, bl = 0, n = bw * bh;
            for (let i = 0; i < px.length; i += 4) { r += px[i]; g += px[i + 1]; bl += px[i + 2]; }
            return [r / n, g / n, bl / n];
          };

          const vs0 = PERF.valleySteamDraws || 0;
          dirty = true;
          draw(performance.now());
          const vs1 = PERF.valleySteamDraws || 0;

          // Sample valley region strictly OUTSIDE board bezel, HUD, thermometer/info, and tray wells.
          const valleySamples = LAY.land
            ? [
              sampleCvRect(Math.max(4, b.x * 0.14), VH * 0.56, Math.max(24, b.x * 0.42), VH * 0.34),
              sampleCvRect(Math.max(4, b.x * 0.56), VH * 0.64, Math.max(20, b.x * 0.28), VH * 0.28),
            ]
            : [
              sampleCvRect(VW * 0.12, b.y + b.size + 4, VW * 0.76, Math.max(10, (LAY.slots[0].y - (b.y + b.size)) - 6)),
              sampleCvRect(VW * 0.08, VH - 48, VW * 0.84, 40),
            ];
          const valleyMeanAlpha = valleySamples.reduce((s, x) => s + x.a, 0) / valleySamples.length;

          // Sample empty center cell (4,4) on #cv and composite over #water (L <= 0.11 check).
          const emptyCell = sampleCvRect(b.gx + 4.25 * c, b.gy + 4.25 * c, c * 0.5, c * 0.5);
          const wRgb = WATER.on ? sampleWaterCenter() : [0, 0, 0];
          const compGl = WATER.on
            ? [0, 1, 2].map(i => emptyCell[['r', 'g', 'b'][i]] * (emptyCell.a / 255) + wRgb[i] * (1 - emptyCell.a / 255))
            : [emptyCell.r, emptyCell.g, emptyCell.b];
          const emptyLumGl = relLum(compGl[0], compGl[1], compGl[2]);

          // Sample boardCache glazed band & bronze moulding patina.
          const fCtx = boardCache.getContext('2d');
          const bandX = Math.round((BOARD_PAD + b.frame * 0.48) * DPR);
          const bandY = Math.round((BOARD_PAD + b.size * 0.25) * DPR);
          const bd = fCtx.getImageData(bandX, bandY, 6, 6).data;
          let br = 0, bg = 0, bb = 0, bn = bd.length / 4;
          for (let i = 0; i < bd.length; i += 4) { br += bd[i]; bg += bd[i + 1]; bb += bd[i + 2]; }

          const mouldX = Math.round((BOARD_PAD + Math.max(2, b.frame * 0.12)) * DPR);
          const mouldY = Math.round((BOARD_PAD + b.size * 0.35) * DPR);
          const md = fCtx.getImageData(mouldX, mouldY, 4, 4).data;
          let mr = 0, mg = 0, mb = 0, mn = md.length / 4;
          for (let i = 0; i < md.length; i += 4) { mr += md[i]; mg += md[i + 1]; mb += md[i + 2]; }

          return {
            springs: S.springs,
            act: springsAct(S.springs),
            eraId: eraId(),
            paintedBackdrop: ART.paintedBackdrop,
            tufaCount: count(S.board, 7),
            valleyActive: typeof springsValleySteamActive === 'function' ? springsValleySteamActive() : -1,
            valleySteamDrawsDelta: vs1 - vs0,
            valleyMeanAlpha,
            emptyCellAlpha: emptyCell.a,
            emptyLumGl,
            bandRgb: [br / bn, bg / bn, bb / bn],
            mouldRgb: [mr / mn, mg / mn, mb / mn],
            perf: window.__game.act('perf'),
          };
        });

        await saveShot(t, shotTag);
        return data;
      };

      const act1 = await sampleActState(2, 'full', 'springs-act1-02-full');
      const act2 = await sampleActState(20, 'full', 'springs-act2-20-full');
      const act3 = await sampleActState(36, 'full', 'springs-act3-36-full');

      // Also verify Boiling (heat=12) Act III empty basin luminance L <= 0.11 in both WebGL and 2D still fallback.
      const boilAct3 = await p.evaluate(() => {
        const b = LAY.board, c = b.cell;
        const relLum = (r, g, bl) => {
          const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
          return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(bl);
        };
        const sampleCvRect = (x, y, w, h) => {
          const d = ctx.getImageData(Math.round(x * DPR), Math.round(y * DPR), Math.max(1, Math.round(w * DPR)), Math.max(1, Math.round(h * DPR))).data;
          let r = 0, g = 0, bl = 0, a = 0, n = d.length / 4;
          for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; a += d[i + 3]; }
          return [r / n, g / n, bl / n, a / (n * 255)];
        };
        const sampleWaterCenter = () => {
          const gl = WATER.gl, sz = WATER.size;
          const bw = 24, bh = 24, px = new Uint8Array(bw * bh * 4);
          WATER.draw(performance.now());
          gl.readPixels(Math.floor(sz / 2 - bw / 2), Math.floor(sz / 2 - bh / 2), bw, bh, gl.RGBA, gl.UNSIGNED_BYTE, px);
          let r = 0, g = 0, bl = 0, n = bw * bh;
          for (let i = 0; i < px.length; i += 4) { r += px[i]; g += px[i + 1]; bl += px[i + 2]; }
          return [r / n, g / n, bl / n];
        };
        S.heat = 12; S.springs = 36; dirty = true;
        draw(performance.now());
        const wRgb = sampleWaterCenter();
        const cvGl = sampleCvRect(b.gx + 4.25 * c, b.gy + 4.25 * c, c * 0.5, c * 0.5);
        const compGl = [0, 1, 2].map(i => cvGl[i] * cvGl[3] + wRgb[i] * (1 - cvGl[3]));
        const lumGl = relLum(compGl[0], compGl[1], compGl[2]);

        SAVE.settings.effects = 'lite'; WATER.refresh(); boardKey = ''; dirty = true;
        draw(performance.now());
        const cv2d = sampleCvRect(b.gx + 4.25 * c, b.gy + 4.25 * c, c * 0.5, c * 0.5);
        const lum2d = relLum(cv2d[0], cv2d[1], cv2d[2]);
        SAVE.settings.effects = 'full'; WATER.refresh(); boardKey = '';
        return { lumGl, lum2d };
      });

      const act1Red = await sampleActState(2, 'reduced', 'springs-act1-02-reduced');
      const act3Red = await sampleActState(36, 'reduced', 'springs-act3-36-reduced');
      await t.game('act', 'cosmeticSeed', { reset: true });

      const rgbDiff = (a, b) => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
      const bandDiff12 = rgbDiff(act1.bandRgb, act2.bandRgb);
      const bandDiff13 = rgbDiff(act1.bandRgb, act3.bandRgb);
      const bandDiff13Red = rgbDiff(act1Red.bandRgb, act3Red.bandRgb);
      const mouldDiff13 = rgbDiff(act1.mouldRgb, act3.mouldRgb);

      // 1. CD-WF1-02 & CD-WF6-01: Ancient Valley backdrop pinned, zero tufa across all Acts
      for (const [lbl, st] of [['Act I', act1], ['Act II', act2], ['Act III', act3], ['Act III reduced', act3Red]]) {
        t.equal(st.eraId, 'ancient', `${lbl}: eraId remains 'ancient'`);
        t.equal(st.paintedBackdrop, 'era-ancient', `${lbl}: painted backdrop remains 'era-ancient'`);
        t.equal(st.tufaCount, 0, `${lbl}: zero tufa stones on Springs board`);
      }

      // 2. Valley steam plumes activate in Act II and escalate cleanly in Act III strictly outside bezel
      t.equal([act1.valleyActive, act1.valleySteamDrawsDelta], [0, 0], 'Act I (2/47): valley steam inactive');
      t.equal([act2.valleyActive, act2.valleySteamDrawsDelta], [2, 1], 'Act II (20/47): valley steam activates');
      t.equal([act3.valleyActive, act3.valleySteamDrawsDelta], [3, 1], 'Act III (36/47): valley steam escalates');
      t.expect(act2.valleyMeanAlpha > act1.valleyMeanAlpha + 8,
        `Act II valley region shows visibly richer steam than Act I (${act2.valleyMeanAlpha.toFixed(1)} vs ${act1.valleyMeanAlpha.toFixed(1)})`);
      t.expect(act3.valleyMeanAlpha > act2.valleyMeanAlpha + 10,
        `Act III valley region escalates visibly richer steam than Act II (${act3.valleyMeanAlpha.toFixed(1)} vs ${act2.valleyMeanAlpha.toFixed(1)})`);

      // 3. CD-WF3-03: Zero valley steam bleed inside empty basin; WebGL & 2D luminance stay L <= 0.11
      t.expect(Math.abs(act3.emptyCellAlpha - act1.emptyCellAlpha) <= 1.0,
        `Act III valley steam stays strictly behind bezel with zero basin bleed (${act3.emptyCellAlpha.toFixed(2)} vs ${act1.emptyCellAlpha.toFixed(2)})`);
      t.expect(act3.emptyLumGl <= 0.11 && boilAct3.lumGl <= 0.11 && boilAct3.lum2d <= 0.11,
        `Act III empty basin luminance stays L <= 0.11 (coolGl=${act3.emptyLumGl.toFixed(4)}, boilGl=${boilAct3.lumGl.toFixed(4)}, boil2d=${boilAct3.lum2d.toFixed(4)})`);

      // 4. Richer Act II -> Act III bronze-ember patina on boardCache (holds in Full & Reduced Motion)
      t.expect(bandDiff12 >= 14 && bandDiff13 >= 60 && bandDiff13 > bandDiff12,
        `boardCache travertine band deepens Act I -> II -> III (d12=${bandDiff12.toFixed(1)}, d13=${bandDiff13.toFixed(1)})`);
      t.expect(mouldDiff13 >= 35 && act3.mouldRgb[0] > act1.mouldRgb[0] && act3.mouldRgb[2] < act1.mouldRgb[2],
        `Act III outer bronze moulding shifts warmer copper-ember (d=${mouldDiff13.toFixed(1)}, R:${act1.mouldRgb[0].toFixed(0)}->${act3.mouldRgb[0].toFixed(0)}, B:${act1.mouldRgb[2].toFixed(0)}->${act3.mouldRgb[2].toFixed(0)})`);
      t.expect(bandDiff13Red >= 60,
        `Reduced Motion preserves deeper Act III bronze-ember patina (d13Red=${bandDiff13Red.toFixed(1)})`);
      t.equal([act3Red.valleyActive, act3Red.valleySteamDrawsDelta], [0, 0],
        'Reduced Motion halts Act III valley steam plumes cleanly');
      t.expect(Math.abs(act3Red.valleyMeanAlpha - act1Red.valleyMeanAlpha) <= 1.0,
        `Reduced Motion paints zero extra valley steam over Act I (${act3Red.valleyMeanAlpha.toFixed(1)} vs ${act1Red.valleyMeanAlpha.toFixed(1)})`);

      // 5. CD-WF3-02: Zero offscreen surface or sprite leaks across Act transitions
      t.expect(act3.perf.spriteCount <= 22, `spriteCache <= 22 (${act3.perf.spriteCount})`);
      t.equal(act3.perf.spriteAllocs - basePerf.spriteAllocs, 0, '0 mid-play sprite allocations across Acts I-III');
      t.equal(act3.perf.surface2d.boundCount, basePerf.surface2d.boundCount,
        `0 extra SURFACE_2D bindings across Acts I-III (${act3.perf.surface2d.boundCount})`);
    },
  },
  {
    name: 'W6-S1-05 (w6_s1_05_springs_act_idle_reduced_audio_gates): Act III valley steam halts under 30s idleSleep, reducedMotion(), liteFx(), and Pause while SCORES.ancient RMS stays in -34..-31 dBFS and Act crossings emit zero duplicate arrival stingers',
    url: 'index.html?gl=force',
    initScript: RAF_PROBE_INIT,
    async run(t) {
      const p = t.page;
      await t.seed(606);
      await p.evaluate(() => {
        localStorage.clear();
        loadSave();
        SAVE.settings.tipsSeen = true;
        SAVE.settings.sound = true;
        SAVE.settings.sfx = true;
        SAVE.settings.music = true;
        SAVE.settings.ambience = true;
        SAVE.settings.effects = 'full';
        SAVE.settings.motion = 'full';
        SAVE.ach['first-soak'] = '2026-12-01';
        SAVE.ach['clear-spring'] = '2026-12-01';
        persist();
        applySettings();
        navigator.getGamepads = () => [];
        PAD.connected = false;
        audioInit();
      });
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running' && AU.kit, null, { timeout: 6000 });

      // 1. Awake Springs Act III runs valley steam plumes actively (prevents vacuous pass on unpatched code)
      await t.game('newGame', { mode: 'springs', seed: 606 });
      const bAct3 = EMPTY();
      bAct3[40] = 8;
      await t.game('setState', { board: bAct3, springs: 36, heat: 0, tray: [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }] });
      await t.game('act', 'hideToast');
      await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });
      await p.evaluate(() => { UI.lastInput = performance.now(); wakeLoop(true); });
      const awake0 = await t.game('act', 'perf');
      await p.waitForTimeout(160);
      const awake1 = await t.game('act', 'perf');
      const awakeState = await p.evaluate(() => ({
        needs: needsAnim(),
        active: typeof springsValleySteamActive === 'function' ? springsValleySteamActive() : -1,
      }));
      t.equal([awakeState.needs, awakeState.active], [true, 3], 'awake Act III reports needsAnim=true and valleySteamActive=3');
      t.expect((awake1.valleySteamDraws ?? 0) - (awake0.valleySteamDraws ?? 0) >= 2,
        `awake Act III actively draws valley steam (${(awake1.valleySteamDraws ?? 0) - (awake0.valleySteamDraws ?? 0)} draws in 160ms)`);

      // 2. 30 s idleSleep halts loop callbacks, draws, WebGL water, and valley steam completely (CD-WF4-02)
      await p.evaluate(() => { UI.lastInput = performance.now() - 31000; });
      const idleQuiet = await measureQuietWindow(p, 260);
      t.equal(idleQuiet.needsAfter, false, 'Act III >30s idle sets needsAnim() === false');
      t.equal(idleQuiet.gameScheduledDelta, 0, 'Act III >30s idle schedules 0 game rAF callbacks');
      t.equal(idleQuiet.callbacksDelta, 0, 'Act III >30s idle executes 0 loop callbacks');
      t.equal(idleQuiet.drawsDelta, 0, 'Act III >30s idle executes 0 2D draws');
      t.equal(idleQuiet.waterDrawsDelta, 0, 'Act III >30s idle executes 0 WebGL water draws');
      t.equal(idleQuiet.valleySteamDrawsDelta, 0, 'Act III >30s idle executes 0 valley steam draws');
      const forcedIdleSteam = await p.evaluate(() => {
        const before = PERF.valleySteamDraws || 0;
        draw(performance.now());
        return { delta: (PERF.valleySteamDraws || 0) - before, active: springsValleySteamActive() };
      });
      t.equal([forcedIdleSteam.active, forcedIdleSteam.delta], [0, 0],
        'forced draw() during 30s idleSleep emits 0 valley steam draws');

      // Waking via fresh input resumes Act III valley steam cleanly
      const wakeDelta = await p.evaluate(() => {
        UI.lastInput = performance.now();
        const before = PERF.valleySteamDraws || 0;
        draw(performance.now());
        return { delta: (PERF.valleySteamDraws || 0) - before, active: springsValleySteamActive() };
      });
      t.equal([wakeDelta.active, wakeDelta.delta], [3, 1], 'fresh input wakes Act III valley steam immediately');

      // 3. Pause modal behind awake Act III executes 0 loop callbacks/draws/valley steam
      await t.game('act', 'pause');
      const pauseQuiet = await measureQuietWindow(p, 260);
      t.equal([pauseQuiet.gameScheduledDelta, pauseQuiet.callbacksDelta, pauseQuiet.drawsDelta, pauseQuiet.valleySteamDrawsDelta],
        [0, 0, 0, 0], 'Pause over awake Act III executes 0 callbacks, 0 draws, 0 valley steam draws');
      await t.game('act', 'resume');

      // 4. reducedMotion() halts Act III valley steam and sleeps at 0 draws
      await t.game('act', 'setting', 'motion', 'reduced');
      const redQuiet = await measureQuietWindow(p, 260);
      t.equal([redQuiet.needsAfter, redQuiet.gameScheduledDelta, redQuiet.callbacksDelta, redQuiet.drawsDelta, redQuiet.valleySteamDrawsDelta],
        [false, 0, 0, 0, 0], 'reducedMotion() Act III sleeps with 0 callbacks/draws/valley steam');
      const forcedRedSteam = await p.evaluate(() => {
        const before = PERF.valleySteamDraws || 0;
        draw(performance.now());
        return { delta: (PERF.valleySteamDraws || 0) - before, active: springsValleySteamActive() };
      });
      t.equal([forcedRedSteam.active, forcedRedSteam.delta], [0, 0],
        'forced draw() under reducedMotion() emits 0 valley steam draws');

      // 5. liteFx() halts Act III valley steam cleanly
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'setting', 'effects', 'lite');
      const liteCheck = await p.evaluate(() => {
        UI.lastInput = performance.now();
        const before = PERF.valleySteamDraws || 0;
        draw(performance.now());
        return { delta: (PERF.valleySteamDraws || 0) - before, active: springsValleySteamActive() };
      });
      t.equal([liteCheck.active, liteCheck.delta], [0, 0], 'liteFx() emits 0 valley steam draws');
      await t.game('act', 'setting', 'effects', 'full');

      // 6. CD-WF4-07 / CD-WF6-19: SCORES.ancient untouched (-34.0..-31.0 dBFS RMS, peak in 0.06..0.145)
      if (t.viewport === 'desktop') {
        const anc = await p.evaluate(() => window.__game.audioRender('ancient', 60, false));
        t.expect(anc.rmsDb >= -34.0 && anc.rmsDb <= -31.0,
          `SCORES.ancient RMS stays within -34.0..-31.0 dBFS (got ${anc.rmsDb} dBFS)`);
        t.expect(anc.peak >= 0.06 && anc.peak <= 0.145,
          `SCORES.ancient peak stays within 0.06..0.145 (got ${anc.peak})`);
      }

      // 7. CD-WF6-10: Live 19->20 and 35->36 Act crossings activate Act II/III steam with ZERO duplicate arrival audio stingers
      await p.evaluate(() => {
        if (!window.__origPlayCueW6B06) window.__origPlayCueW6B06 = playCue;
        window.__w6b06Cues = [];
        playCue = (name, o, at) => {
          window.__w6b06Cues.push({ name, at: +at.toFixed(4) });
          return window.__origPlayCueW6B06(name, o, at);
        };
      });
      try {
        for (const [startSp, wantAct] of [[19, 2], [35, 3]]) {
          await t.game('newGame', { mode: 'springs', seed: 606 });
          const b = EMPTY();
          b[0] = 8;
          for (let c = 1; c < 8; c++) b[c] = 1;
          await t.game('setState', {
            board: b,
            tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'o4' }],
            springs: startSp,
            heat: 3,
            bestHeat: 3,
            score: 0,
            groups: 0,
            placed: 0,
            undoLeft: 1,
          });
          await p.evaluate(() => {
            hideToast(true);
            window.__w6b06Cues = [];
            CUE_LOG.length = 0;
            HEARD_LOG.length = 0;
          });
          const res = await t.game('act', 'place', 0, 0, 8);
          await t.waitFrames(2);
          const snap = await p.evaluate(() => ({
            springs: S.springs,
            act: springsAct(S.springs),
            eraId: eraId(),
            tufa: count(S.board, 7),
            valleyActive: springsValleySteamActive(),
            cues: (window.__w6b06Cues || []).map(x => x.name),
          }));
          t.equal([res.ok, snap.springs, snap.act, snap.eraId, snap.tufa, snap.valleyActive],
            [true, startSp + 1, wantAct, 'ancient', 0, wantAct],
            `${startSp}->${startSp + 1}: enters Act ${wantAct} on ancient with 0 tufa and active valley steam`);
          t.equal(snap.cues.filter(c => c === 'era').length, 0,
            `${startSp}->${startSp + 1}: zero duplicate era/Act arrival audio stingers`);
          t.equal(snap.cues.filter(c => c === 'clear').length, 1,
            `${startSp}->${startSp + 1}: exactly 1 clear cue`);
          t.equal(snap.cues.filter(c => c === 'vent').length, 1,
            `${startSp}->${startSp + 1}: exactly 1 vent cue`);
        }
      } finally {
        await p.evaluate(() => {
          if (window.__origPlayCueW6B06) playCue = window.__origPlayCueW6B06;
        });
      }
    },
  },
];
