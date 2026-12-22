// WF-7 Wave 4, Batch W4-B07 — W4-S4-07 (sonic-open-source-position):
// Non-regression guardrail for per-material stereo panning (already implemented in Wave 3 f01fe52 / W4-S1-05):
// Verifies Springs 811111110 & mirror 011111118, Display Spring, Stone 711111110 & mirror 011111117,
// multi-material mean column grouping, separate ventSpawn voice, live StereoPannerNode.pan.value automation,
// OfflineAudioContext L/R channel energy sign flip, centered mono collapse when createStereoPanner is absent,
// and muted + reduced-motion static material mark & goal parity.
import fs from 'node:fs';
import path from 'node:path';

const BOTH = ['desktop', 'mobile'];
const EMPTY = () => new Array(81).fill(0);

function writeTrace(name, data) {
  const dir = process.env.W4_B07_OUT;
  if (!dir) return;
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name + '.json'), JSON.stringify(data, null, 2));
}

function rowBoard(rowStr, rowIdx = 0) {
  const b = EMPTY();
  for (let c = 0; c < 9; c++) b[rowIdx * 9 + c] = Number(rowStr[c]);
  return b;
}

export const tests = [
  {
    name: 'W4-S4-07 (sonic-open-source-position): Springs & Stone opposite-edge mirrors, Display Spring, StereoPannerNode automation, rendered L/R energy, mono collapse & muted static marks',
    viewports: BOTH,
    async run(t) {
      const p = t.page;
      const trace = { viewport: t.viewport };

      await t.game('act', 'setting', 'tipsSeen', true);
      await t.game('act', 'setting', 'sound', true);
      await t.game('act', 'setting', 'sfx', true);
      await t.game('act', 'setting', 'motion', 'full');
      await t.game('act', 'audio', 'click');
      await p.waitForFunction(() => AU.ctx && AU.ctx.state === 'running', null, { timeout: 5000 });

      // Helper: runs a placement while recording BOTH sfx() options AND actual StereoPannerNode.pan.value values.
      const runPannedCase = async ({ mode, level, board, tray, move, extraState = {}, mono = false, sound = true, motion = 'full' }) => {
        await t.game('act', 'setting', 'sound', sound);
        await t.game('act', 'setting', 'motion', motion);
        if (level) await t.game('newGame', { mode, level });
        else await t.game('newGame', { mode, seed: 33 });
        if (board) {
          await t.game('setState', {
            board,
            tray,
            score: 100,
            heat: 0,
            groups: 0,
            placed: 5,
            springs: 0,
            round: 1,
            ...extraState,
          });
        }
        return p.evaluate(({ mv, forceMono }) => {
          window.__game.act('clearCues');
          const sfxCalls = [];
          const panners = [];
          const origSfx = sfx;
          const origCreatePanner = AU.ctx && AU.ctx.createStereoPanner ? AU.ctx.createStereoPanner.bind(AU.ctx) : null;
          let activeCue = '';
          if (AU.ctx) {
            if (forceMono) {
              Object.defineProperty(AU.ctx, 'createStereoPanner', { configurable: true, writable: true, value: undefined });
            } else if (origCreatePanner) {
              Object.defineProperty(AU.ctx, 'createStereoPanner', {
                configurable: true,
                writable: true,
                value: () => {
                  const node = origCreatePanner();
                  const rec = { cue: activeCue, pan: 0 };
                  panners.push(rec);
                  const origDesc = Object.getOwnPropertyDescriptor(AudioParam.prototype, 'value');
                  Object.defineProperty(node.pan, 'value', {
                    configurable: true,
                    get() { return origDesc.get.call(this); },
                    set(v) { rec.pan = +Number(v).toFixed(4); return origDesc.set.call(this, v); },
                  });
                  return node;
                },
              });
            }
          }
          sfx = (name, opt) => {
            const prev = activeCue;
            activeCue = name;
            sfxCalls.push({ name, pan: opt && Number.isFinite(opt.pan) ? +opt.pan.toFixed(4) : 0, at: opt?.at || 0 });
            try { return origSfx(name, opt); } finally { activeCue = prev; }
          };
          let res;
          try {
            res = doPlace(mv[0], mv[1], mv[2]);
          } finally {
            sfx = origSfx;
            if (AU.ctx && origCreatePanner) {
              Object.defineProperty(AU.ctx, 'createStereoPanner', { configurable: true, writable: true, value: origCreatePanner });
            }
          }
          const clearFx = FX.filter(f => f.type === 'flash').map(f => ({
            staticOnly: !!f.staticOnly,
            cells: (f.cells || []).map(x => ({ i: x.i, code: x.code })),
          }));
          return {
            ok: !!res.ok,
            G: res.G || 0,
            vents: res.vents || 0,
            stones: res.stones || 0,
            springs: S.springs || 0,
            groups: S.groups || 0,
            score: S.score,
            won: !!S.won,
            cleared: (res.cleared || []).map(x => ({ i: x.i, col: x.i % 9, code: x.code })),
            ventsSpawned: (res.ventsSpawned || []).map(vi => ({ i: vi, col: vi % 9 })),
            sfxCalls,
            panners,
            heard: window.__game.act('heardCues').slice(),
            clearFx,
          };
        }, { mv: move, forceMono: mono });
      };

      const wantEdge = +(4 / 4.5 * 0.6).toFixed(4); // 0.5333

      // 1. Springs row 811111110 (vent at col 0, single at col 8) & mirror 011111118 (vent at col 8, single at col 0).
      const spLeft = await runPannedCase({
        mode: 'springs',
        board: rowBoard('811111110', 0),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        move: [0, 0, 8],
      });
      const spRight = await runPannedCase({
        mode: 'springs',
        board: rowBoard('011111118', 0),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        move: [0, 0, 0],
      });
      trace.springsLeft = spLeft;
      trace.springsRight = spRight;

      const findCall = (r, name) => r.sfxCalls.filter(x => x.name === name);
      const findPan = (r, name) => r.panners.filter(x => x.cue === name);
      t.equal(findCall(spLeft, 'vent').length, 1, '811111110 emits exactly 1 grouped vent voice');
      t.expect(Math.abs(findCall(spLeft, 'place')[0].pan - wantEdge) < 0.002,
        `811111110 place tracks single at col 8 (+${wantEdge}): got ${findCall(spLeft, 'place')[0].pan}`);
      t.expect(Math.abs(findCall(spLeft, 'vent')[0].pan - (-wantEdge)) < 0.002,
        `811111110 vent follows col 0 (-${wantEdge}): got ${findCall(spLeft, 'vent')[0].pan}`);
      t.expect(findPan(spLeft, 'place').length === 1 && Math.abs(findPan(spLeft, 'place')[0].pan - wantEdge) < 0.002,
        `811111110 StereoPannerNode place pan=${findPan(spLeft, 'place')[0]?.pan}`);
      t.expect(findPan(spLeft, 'vent').length === 1 && Math.abs(findPan(spLeft, 'vent')[0].pan - (-wantEdge)) < 0.002,
        `811111110 StereoPannerNode vent pan=${findPan(spLeft, 'vent')[0]?.pan}`);

      t.equal(findCall(spRight, 'vent').length, 1, '011111118 emits exactly 1 grouped vent voice');
      t.expect(Math.abs(findCall(spRight, 'place')[0].pan - (-wantEdge)) < 0.002,
        `011111118 mirror place flips to -${wantEdge}: got ${findCall(spRight, 'place')[0].pan}`);
      t.expect(Math.abs(findCall(spRight, 'vent')[0].pan - wantEdge) < 0.002,
        `011111118 mirror vent flips to +${wantEdge}: got ${findCall(spRight, 'vent')[0].pan}`);
      t.expect(Math.abs(findCall(spLeft, 'vent')[0].pan + findCall(spRight, 'vent')[0].pan) < 0.001,
        'mirror vent pans have opposite signs and equal magnitude');
      t.expect(Math.abs(findCall(spLeft, 'vent')[0].pan) <= 0.7 && Math.abs(findCall(spRight, 'vent')[0].pan) <= 0.7,
        'vent pans stay strictly within ±0.7');

      // 2. Display Spring (v12...456, i3h centered at col 3..5): place pan = 0, vent pan = -0.5333 (col 0, NOT centered).
      const disp = await runPannedCase({
        mode: 'trail',
        level: 'display-spring',
        move: [0, 8, 3],
      });
      trace.displaySpring = disp;
      t.equal(disp.won, true, 'Display Spring solves cleanly');
      t.equal(findCall(disp, 'place')[0].pan, 0, 'Display Spring i3h contact stays centered at 0');
      t.expect(Math.abs(findCall(disp, 'vent')[0].pan - (-wantEdge)) < 0.002,
        `Display Spring vent bubble pans to col 0 (-${wantEdge}), not center: got ${findCall(disp, 'vent')[0].pan}`);

      // 3. Multi-vent row 881111110 -> single grouped voice at mean col (0.5+1.5)/2 = 1.0 -> -0.4667, plus separate ventSpawn on tray refill.
      const spMultiAndSpawn = await runPannedCase({
        mode: 'springs',
        board: (() => { const b = rowBoard('881111110', 0); b[80] = 1; return b; })(),
        tray: [{ id: 'o1' }, null, null], // spending slot 0 empties tray -> spawns new vent(s)
        move: [0, 0, 8],
      });
      trace.springsMultiAndSpawn = spMultiAndSpawn;
      const wantMean01 = +((1.0 - 4.5) / 4.5 * 0.6).toFixed(4); // -0.4667
      t.equal(findCall(spMultiAndSpawn, 'vent').length, 1, 'two cleared vents share 1 bounded grouped vent voice');
      t.expect(Math.abs(findCall(spMultiAndSpawn, 'vent')[0].pan - wantMean01) < 0.002,
        `two-vent mean column pan (${wantMean01}): got ${findCall(spMultiAndSpawn, 'vent')[0].pan}`);
      t.expect(spMultiAndSpawn.ventsSpawned.length >= 1, 'refill spawns separate vent(s)');
      const spawnCalls = findCall(spMultiAndSpawn, 'ventSpawn');
      t.equal(spawnCalls.length, spMultiAndSpawn.ventsSpawned.length, 'each spawned vent gets its own ventSpawn voice');
      for (let i = 0; i < spawnCalls.length; i++) {
        const expSpawnPan = +((spMultiAndSpawn.ventsSpawned[i].col - 4) / 4.5 * 0.6).toFixed(4);
        t.expect(Math.abs(spawnCalls[i].pan - expSpawnPan) < 0.002 && Math.abs(spawnCalls[i].pan) <= 0.7,
          `ventSpawn[${i}] tracks spawned col ${spMultiAndSpawn.ventsSpawned[i].col} (${expSpawnPan}): got ${spawnCalls[i].pan}`);
      }

      // 4. Stone puzzle opposite-edge mirrors: 711111110 (tufa at col 0, single at col 8) & 011111117 (tufa at col 8, single at col 0).
      const stLeft = await runPannedCase({
        mode: 'daily',
        board: rowBoard('711111110', 0),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        move: [0, 0, 8],
      });
      const stRight = await runPannedCase({
        mode: 'daily',
        board: rowBoard('011111117', 0),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        move: [0, 0, 0],
      });
      trace.stoneLeft = stLeft;
      trace.stoneRight = stRight;
      t.equal(findCall(stLeft, 'tufa').length, 1, '711111110 emits 1 grouped tufa voice');
      t.expect(Math.abs(findCall(stLeft, 'place')[0].pan - wantEdge) < 0.002,
        `711111110 place tracks single (+${wantEdge}): got ${findCall(stLeft, 'place')[0].pan}`);
      t.expect(Math.abs(findCall(stLeft, 'tufa')[0].pan - (-wantEdge)) < 0.002,
        `711111110 tufa follows col 0 (-${wantEdge}): got ${findCall(stLeft, 'tufa')[0].pan}`);
      t.expect(Math.abs(findCall(stRight, 'place')[0].pan - (-wantEdge)) < 0.002,
        `011111117 mirror place flips to -${wantEdge}: got ${findCall(stRight, 'place')[0].pan}`);
      t.expect(Math.abs(findCall(stRight, 'tufa')[0].pan - wantEdge) < 0.002,
        `011111117 mirror tufa flips to +${wantEdge}: got ${findCall(stRight, 'tufa')[0].pan}`);
      t.expect(Math.abs(findCall(stLeft, 'tufa')[0].pan + findCall(stRight, 'tufa')[0].pan) < 0.001,
        'mirror tufa pans have opposite signs and equal magnitude');

      // 5. Rendered stereo L/R RMS energy & offline mono collapse (createStereoPanner absent).
      const stereoEnergy = await p.evaluate(async (edgePan) => {
        const renderLR = async (cueName, panVal, mono) => {
          const rate = 22050, secs = 1.0;
          const OC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
          const oc = new OC(2, Math.ceil(rate * secs), rate);
          if (mono) Object.defineProperty(oc, 'createStereoPanner', { configurable: true, writable: true, value: undefined });
          const m = oc.createGain(); m.gain.value = 0.7 * MASTER_SCALE;
          const lim = makeLimiter(oc); m.connect(lim.input); lim.output.connect(oc.destination);
          const rev = makeBathhouseReverb(oc, m, 0.12);
          const keep = { ...AU }, keepJ = JIT;
          Object.assign(AU, {
            ctx: oc, master: m, sum: m, noise: makeNoiseBuffer(oc), kit: null,
            reverb: rev ? rev.conv : null, reverbSend: rev ? rev.send : null, reverbHP: rev ? rev.hp : null,
          });
          try {
            cueAt(cueName, { pan: panVal }, 0.05, { f: 1, g: 1, o: 0.25, pan: panVal });
          } finally {
            Object.assign(AU, keep); JIT = keepJ;
          }
          const buf = await oc.startRendering();
          const L = buf.getChannelData(0), R = buf.getChannelData(1);
          let eL = 0, eR = 0;
          for (let i = 0; i < L.length; i++) { eL += L[i] * L[i]; eR += R[i] * R[i]; }
          const rmsL = +Math.sqrt(eL / L.length).toFixed(5);
          const rmsR = +Math.sqrt(eR / R.length).toFixed(5);
          return { rmsL, rmsR, diff: +(rmsL - rmsR).toFixed(5) };
        };
        return {
          ventLeft: await renderLR('vent', -edgePan, false),
          ventRight: await renderLR('vent', edgePan, false),
          ventMono: await renderLR('vent', -edgePan, true),
          tufaLeft: await renderLR('tufa', -edgePan, false),
          tufaRight: await renderLR('tufa', edgePan, false),
          tufaMono: await renderLR('tufa', -edgePan, true),
        };
      }, wantEdge);
      trace.stereoEnergy = stereoEnergy;
      t.expect(stereoEnergy.ventLeft.rmsL > stereoEnergy.ventLeft.rmsR * 1.25,
        `vent at -0.5333 biases left channel: L=${stereoEnergy.ventLeft.rmsL} > R=${stereoEnergy.ventLeft.rmsR}`);
      t.expect(stereoEnergy.ventRight.rmsR > stereoEnergy.ventRight.rmsL * 1.25,
        `vent at +0.5333 biases right channel: R=${stereoEnergy.ventRight.rmsR} > L=${stereoEnergy.ventRight.rmsL}`);
      t.expect(stereoEnergy.ventMono.rmsL > 0.005 && Math.abs(stereoEnergy.ventMono.diff) < 0.002,
        `vent mono collapse centers L/R cleanly: ${JSON.stringify(stereoEnergy.ventMono)}`);
      t.expect(stereoEnergy.tufaLeft.rmsL > stereoEnergy.tufaLeft.rmsR * 1.25,
        `tufa at -0.5333 biases left channel: L=${stereoEnergy.tufaLeft.rmsL} > R=${stereoEnergy.tufaLeft.rmsR}`);
      t.expect(stereoEnergy.tufaRight.rmsR > stereoEnergy.tufaRight.rmsL * 1.25,
        `tufa at +0.5333 biases right channel: R=${stereoEnergy.tufaRight.rmsR} > L=${stereoEnergy.tufaRight.rmsL}`);
      t.expect(stereoEnergy.tufaMono.rmsL > 0.001 && Math.abs(stereoEnergy.tufaMono.diff) < 0.002,
        `tufa mono collapse centers L/R cleanly: ${JSON.stringify(stereoEnergy.tufaMono)}`);

      // 6. Live mono collapse AND muted + reduced-motion static material marks preserve identical goal results.
      const spMono = await runPannedCase({
        mode: 'springs',
        board: rowBoard('811111110', 0),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        move: [0, 0, 8],
        mono: true,
      });
      const spMutedRed = await runPannedCase({
        mode: 'springs',
        board: rowBoard('811111110', 0),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        move: [0, 0, 8],
        sound: false,
        motion: 'reduced',
      });
      const stMutedRed = await runPannedCase({
        mode: 'daily',
        board: rowBoard('711111110', 0),
        tray: [{ id: 'o1' }, { id: 'o4' }, { id: 'i2h' }],
        move: [0, 0, 8],
        sound: false,
        motion: 'reduced',
      });
      trace.monoAndMuted = { spMono, spMutedRed, stMutedRed };

      t.equal([spMono.ok, spMono.vents, spMono.springs, spMono.groups, spMono.score, spMono.panners.length],
        [true, 1, 1, 1, spLeft.score, 0],
        'live Springs mono fallback skips StereoPannerNode and preserves exact goal/score');
      t.expect(spMono.heard.includes('place') && spMono.heard.includes('vent'), 'live Springs mono fallback still plays place and vent');
      t.equal([spMutedRed.ok, spMutedRed.vents, spMutedRed.springs, spMutedRed.groups, spMutedRed.score, spMutedRed.heard.length],
        [true, 1, 1, 1, spLeft.score, 0],
        'muted reduced-motion Springs keeps exact goal/score with zero scheduled audio');
      t.expect(spMutedRed.clearFx.length === 1 && spMutedRed.clearFx[0].staticOnly === true
        && spMutedRed.clearFx[0].cells.some(x => x.i === 0 && x.code === 8),
        'muted reduced-motion Springs emits static material mark for cleared vent at index 0');
      t.equal([stMutedRed.ok, stMutedRed.stones, stMutedRed.groups, stMutedRed.score, stMutedRed.heard.length],
        [true, 1, 1, stLeft.score, 0],
        'muted reduced-motion Daily stone keeps exact goal/score with zero scheduled audio');
      t.expect(stMutedRed.clearFx.length === 1 && stMutedRed.clearFx[0].staticOnly === true
        && stMutedRed.clearFx[0].cells.some(x => x.i === 0 && x.code === 7),
        'muted reduced-motion Daily stone emits static material mark for cleared tufa at index 0');

      await t.game('act', 'setting', 'motion', 'system');
      await t.game('act', 'setting', 'sound', true);
      writeTrace(`w4-s4-07-material-pan-${t.viewport}`, trace);
    },
  },
];
