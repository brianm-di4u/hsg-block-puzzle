// WF-7 W2-B13 — W3-S3-01 (merged W6-S4-13):
// Portrait era landmarks & stable safe-margin framing across all 7 Classic eras (390x844, 430x932, 320x568,
// desktop 1280x800, mirrored landscape 568x320 & 863x256) with zero panning during aim or tip dismissal,
// invariant 6 glazes / 9x9 grid / tray hit geometry, unambiguous era captions & accessible names, and
// complete uncropped earned Era Postcard lightbox on compact portrait, short safe-area bigText, and compact landscape.
import fs from 'node:fs';
import path from 'node:path';

const EMPTY = () => new Array(81).fill(0);
const SHOTS_DIR = process.env.W2_B13_SHOTS_DIR || '';

// Same canonical board state across all 7 eras: all 6 ceramic glazes + 1 tufa + 1 vent in clean, non-clearing cells.
const SIX_GLAZE_CELLS = [
  [1, 1, 1], [1, 2, 2], [1, 3, 3],
  [2, 2, 4], [3, 3, 5], [3, 4, 6],
];
function canonicalEraBoard() {
  const b = EMPTY();
  for (const [r, c, code] of SIX_GLAZE_CELLS) b[r * 9 + c] = code;
  b[7 * 9 + 4] = 7; // tufa stone
  b[2 * 9 + 6] = 8; // spring vent
  return b;
}

// Named painted anchors in original 1600x1000 era paintings.
const PORTRAIT_ANCHORS = {
  ancient:    { name: 'Hot Springs Creek & boulders', pt: [1240, 935], zone: 'lower' },
  frontier:   { name: 'Split-rail timber fence & wagon road', pt: [1045, 945], secondary: [1185, 930], zone: 'lower' },
  'gilded-spa': { name: 'Horse-drawn freight wagon & street rail', pt: [1350, 880], secondary: [1500, 865], zone: 'lower' },
  roaring:    { name: '1924 Arlington Hotel & Central Ave streetlamp', pt: [790, 940], skyPt: [662, 165], zone: 'both' },
  midcentury: { name: '1933 Hospital spire & strolling 1950s couple', pt: [1120, 878], spirePt: [997, 28], zone: 'spire+lower' },
  revival:    { name: '1933 Hospital spire & Central Ave streetlamp', pt: [1115, 880], spirePt: [997, 28], zone: 'spire+lower' },
  modern:     { name: '1933 Hospital spire & golden-hour promenade', pt: [1120, 865], spirePt: [997, 28], zone: 'spire+lower' },
};

const DESKTOP_CONTROLS = {
  frontier: { name: 'Steaming wooden flume', pt: [174, 588] },
  modern:   { name: '1933 Hospital stepped spire', pt: [997, 28] },
};

async function saveShot(t, name) {
  if (!SHOTS_DIR) return;
  const dir = path.join(SHOTS_DIR, t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

async function setVp(p, width, height) {
  await p.setViewportSize({ width, height });
  await p.waitForFunction(([w, h]) => VW === w && VH === h, [width, height], { timeout: 6000 });
}

// Measure the ACTUAL rendered source-to-screen drawImage transform emitted by ensureBg() for an era.
async function measureRenderedEra(p, eraIdx, opts = {}) {
  return p.evaluate(({ eraIdx, opts, boardArr, glazeCells }) => {
    const scores = [20, 170, 420, 820, 1520, 2520, 4020];
    const heats = [0, 2, 4, 6, 8, 10, 12];
    const score = opts.score ?? scores[eraIdx];
    const heat = opts.heat ?? heats[eraIdx];
    S.mode = 'classic';
    S.board = boardArr.slice();
    S.tray = [{ id: 't4b' }, { id: 'o1' }, { id: 'l4b' }];
    S.score = score;
    S.era = eraIdx;
    S.heat = heat;
    S.boilHold = heat >= 12 ? 1 : 0;
    S.groups = 12;
    S.placed = opts.teaches ? 3 : 40;
    S.over = false;
    S.won = false;
    if (S.scene !== 'game') showScene('game');
    SAVE.stats.games = opts.teaches ? 0 : 5;
    if (opts.tip) {
      SAVE.settings.tipsSeen = false;
      tipStart();
      tipShow('heat');
    } else {
      tipEnd(false);
      UI.lastTipRoom = false;
    }
    updateHud();
    resize(true);

    // Intercept the actual bgCache.getContext('2d').drawImage call inside ensureBg().
    const bgCtx = bgCache.getContext('2d');
    const origDraw = bgCtx.drawImage.bind(bgCtx);
    let captured = null;
    bgCtx.drawImage = function (im, x, y, dw, dh, ...rest) {
      if (im && im.naturalWidth >= 1000) {
        captured = {
          src: im.src || '',
          nw: im.naturalWidth,
          nh: im.naturalHeight,
          x, y, dw, dh,
          sx: dw / im.naturalWidth,
          sy: dh / im.naturalHeight,
        };
      }
      return origDraw(im, x, y, dw, dh, ...rest);
    };
    bgKey = '';
    try {
      ensureBg(ERAS[eraIdx].id);
      dirty = true;
      draw(performance.now());
    } finally {
      bgCtx.drawImage = origDraw;
    }

    const rJson = sel => {
      const el = document.querySelector(sel);
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height };
    };

    // Sample opaque 4x4 patch in the lower-middle of each of the 6 glazes (avoiding center motif & top bevel).
    const b = LAY.board, c = b.cell;
    const glazes = glazeCells.map(([gr, gc, code]) => {
      const px = Math.round((b.gx + (gc + 0.25) * c) * DPR);
      const py = Math.round((b.gy + (gr + 0.72) * c) * DPR);
      const d = ctx.getImageData(px, py, 3, 3).data;
      let r = 0, g = 0, bl = 0, n = d.length / 4;
      for (let i = 0; i < d.length; i += 4) { r += d[i]; g += d[i + 1]; bl += d[i + 2]; }
      return { code, rgb: [r / n, g / n, bl / n] };
    });

    const ct = window.__game.act('canvasText');
    return {
      eraId: ERAS[eraIdx].id,
      eraName: ERAS[eraIdx].name,
      vw: VW, vh: VH, land: !!LAY.land,
      transform: captured,
      pause: rJson('#b-pause'),
      scoreRect: rJson('#hud .stat.score'),
      bestRect: rJson('#hud .stat.best'),
      hint: rJson('#b-hint'),
      undo: rJson('#b-undo'),
      sound: rJson('#b-sound'),
      tipOn: $('tip').classList.contains('on'),
      tipRect: rJson('#tip'),
      info: { ...LAY.info },
      board: { x: b.x, y: b.y, size: b.size, gx: b.gx, gy: b.gy, cell: b.cell },
      slots: LAY.slots.map(s => ({ x: s.x, y: s.y, w: s.w, h: s.h, right: s.x + s.w, bottom: s.y + s.h })),
      cap: LAY.cap ? { ...LAY.cap } : null,
      glazes,
      ariaDesc: $('cv').getAttribute('aria-description') || '',
      summary: boardSummary(),
      texts: ct.texts.map(x => ({ text: x.text, x: x.x, y: x.y, width: x.width, size: x.size })),
    };
  }, { eraIdx, opts, boardArr: canonicalEraBoard(), glazeCells: SIX_GLAZE_CELLS });
}

function mapPt(tr, pt) {
  return { x: tr.x + pt[0] * tr.sx, y: tr.y + pt[1] * tr.sy };
}

function rectsOverlap(a, b, pad = 0) {
  return a.left - pad < b.right && a.right + pad > b.left && a.top - pad < b.bottom && a.bottom + pad > b.top;
}

export const tests = [
  {
    name: 'W3-S3-01 (portrait_era_landmarks): all 7 Classic eras expose identifiable painted anchors outside wells/controls at 390x844 & 430x932 (tip & settled), late spires clear Pause & viewport edge, zero aim pan, invariant 6 glazes & grid, plus desktop controls',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      try {
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('bigText', false);
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('patterns', 'relief');
          setSetting('traySide', 'right');
          newGame({ mode: 'classic', seed: 321 });
        });
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });

        for (const [vpW, vpH] of [[390, 844], [430, 932]]) {
          await setVp(p, vpW, vpH);
          const tag = `${vpW}x${vpH}`;
          let baseBoard = null, baseSlots = null, baseGlazes = null;
          let lowerStreetReadableCount = 0;

          for (let eraIdx = 0; eraIdx < 7; eraIdx++) {
            const eraId = ['ancient', 'frontier', 'gilded-spa', 'roaring', 'midcentury', 'revival', 'modern'][eraIdx];
            // Load era art first so drawPainted draws the exact requested era painting.
            await p.evaluate(id => { loadArt('era-' + id); }, eraId);
            await p.waitForFunction(id => artReady('era-' + id), eraId, { timeout: 10000 });

            // 1. With tip active, then settled. Verify background crop does NOT pan when tip settles.
            const withTip = await measureRenderedEra(p, eraIdx, { tip: true });
            await t.waitFrames(2);
            if (vpW === 390 && (eraId === 'frontier' || eraId === 'modern')) {
              await saveShot(t, `b13-port-${tag}-${eraIdx}-${eraId}-tip`);
            }

            const settled = await measureRenderedEra(p, eraIdx, { tip: false });
            await t.waitFrames(2);
            await saveShot(t, `b13-port-${tag}-${eraIdx}-${eraId}-settled`);

            t.expect(!!settled.transform && settled.transform.nw === 1600 && settled.transform.nh === 1000,
              `${tag} ${eraId}: rendered 1600x1000 era painting`);
            t.expect(Math.abs(settled.transform.sx - settled.transform.sy) < 1e-5,
              `${tag} ${eraId}: proportional scale (sx=${settled.transform.sx.toFixed(4)}, sy=${settled.transform.sy.toFixed(4)})`);
            t.expect(withTip.tipOn && withTip.tipRect && withTip.tipRect.height >= 40,
              `${tag} ${eraId}: tutorial tip is visibly active before settling (tipOn=${withTip.tipOn}, h=${withTip.tipRect ? withTip.tipRect.height.toFixed(0) : 0})`);
            t.expect(settled.tipOn === false,
              `${tag} ${eraId}: settled state has no active tutorial tip`);
            // Background must not pan between tip active and settled state.
            t.expect(
              Math.abs(withTip.transform.x - settled.transform.x) < 0.5 &&
              Math.abs(withTip.transform.y - settled.transform.y) < 0.5 &&
              Math.abs(withTip.transform.dw - settled.transform.dw) < 0.5,
              `${tag} ${eraId}: stable crop across tip -> settled (zero jump)`
            );

            // Board, slots, and 6 glaze face colors stay strictly invariant across all 7 eras.
            if (!baseBoard) {
              baseBoard = settled.board;
              baseSlots = settled.slots;
              baseGlazes = settled.glazes;
            } else {
              t.equal(settled.board, baseBoard, `${tag} ${eraId}: 9x9 grid coordinates invariant vs era 0`);
              t.equal(settled.slots, baseSlots, `${tag} ${eraId}: tray hit boxes invariant vs era 0`);
              let maxDelta = 0;
              for (let g = 0; g < baseGlazes.length; g++) {
                for (let ch = 0; ch < 3; ch++) {
                  maxDelta = Math.max(maxDelta, Math.abs(settled.glazes[g].rgb[ch] - baseGlazes[g].rgb[ch]));
                }
              }
              t.expect(maxDelta <= 2.0, `${tag} ${eraId}: all 6 glaze colors invariant vs era 0 (maxDelta=${maxDelta.toFixed(2)})`);
            }

            // Check named anchor(s) against actual HUD, info, board, and tray wells.
            const anchor = PORTRAIT_ANCHORS[eraId];
            const slotBottom = Math.max(...settled.slots.map(s => s.bottom));
            const lowerPt = mapPt(settled.transform, anchor.pt);
            const inLowerMargin = lowerPt.x >= 12 && lowerPt.x <= vpW - 12 && lowerPt.y >= slotBottom && lowerPt.y <= vpH - 4;
            t.expect(inLowerMargin,
              `${tag} ${eraId}: "${anchor.name}" (${lowerPt.x.toFixed(1)},${lowerPt.y.toFixed(1)}) sits in unobstructed lower margin [12..${vpW - 12}, ${slotBottom.toFixed(0)}..${vpH - 4}]`);
            if (inLowerMargin && eraIdx >= 1) lowerStreetReadableCount++;

            if (anchor.secondary) {
              const secPt = mapPt(settled.transform, anchor.secondary);
              t.expect(secPt.x >= 12 && secPt.x <= vpW - 12 && secPt.y >= slotBottom && secPt.y <= vpH - 4,
                `${tag} ${eraId}: secondary street anchor (${secPt.x.toFixed(1)},${secPt.y.toFixed(1)}) clears wells in lower margin`);
            }

            if (anchor.skyPt) {
              const sky = mapPt(settled.transform, anchor.skyPt);
              t.expect(sky.x > settled.pause.right + 16 && sky.x < settled.hint.left - 8 && sky.y >= 10 && sky.y <= settled.info.y,
                `${tag} ${eraId}: Arlington Hotel (${sky.x.toFixed(1)},${sky.y.toFixed(1)}) clears Pause (${settled.pause.right.toFixed(0)}) and sits above info strip (${settled.info.y})`);
            }

            if (anchor.spirePt) {
              const sp = mapPt(settled.transform, anchor.spirePt);
              const tipBox = { left: sp.x - 4, right: sp.x + 4, top: sp.y - 4, bottom: sp.y + 4 };
              t.expect(sp.x > settled.pause.right + 80,
                `${tag} ${eraId}: stepped Hospital spire tip x=${sp.x.toFixed(1)} clears Pause right=${settled.pause.right.toFixed(1)} by >80px`);
              t.expect(sp.y >= 16 && sp.y < settled.info.y - 12,
                `${tag} ${eraId}: stepped Hospital spire tip y=${sp.y.toFixed(1)} clears top viewport edge (>=16) and info strip (${settled.info.y})`);
              t.expect(!rectsOverlap(tipBox, settled.pause, 6),
                `${tag} ${eraId}: spire tip does not collide with Pause`);
              t.expect(!rectsOverlap(tipBox, settled.hint, 2),
                `${tag} ${eraId}: spire tip (${sp.x.toFixed(1)},${sp.y.toFixed(1)}) clears Hint (${settled.hint.left.toFixed(1)})`);
              t.expect(sp.x >= settled.bestRect.right + 2 && sp.x <= settled.hint.left - 2,
                `${tag} ${eraId}: spire tip x=${sp.x.toFixed(1)} sits inside open sky gap (${settled.bestRect.right.toFixed(1)}..${settled.hint.left.toFixed(1)})`);
            }
          }

          t.expect(lowerStreetReadableCount >= 6, `${tag}: rail/wagon/streetlamp/couple/sidewalk readable outside wells across sequence (${lowerStreetReadableCount}/6)`);

          // Verify ZERO background panning during an active aim (select + cursor move + ghost preview; CD-WF3-07).
          const aimPan = await p.evaluate(() => {
            S.era = 6;
            const bgCtx = bgCache.getContext('2d');
            const origDraw = bgCtx.drawImage.bind(bgCtx);
            const cap = () => {
              let rec = null;
              bgCtx.drawImage = function (im, x, y, dw, dh, ...rest) {
                if (im && im.naturalWidth >= 1000) rec = { x, y, dw, dh };
                return origDraw(im, x, y, dw, dh, ...rest);
              };
              bgKey = '';
              try { ensureBg('modern'); } finally { bgCtx.drawImage = origDraw; }
              return rec;
            };
            const before = cap();
            selectSlot(1);
            moveCursor(2, 3);
            const duringAim = cap();
            UI.sel = -1; UI.ghost = null; dirty = true;
            return { before, duringAim };
          });
          t.equal(aimPan.duringAim, aimPan.before, `${tag}: background never pans during active aim (CD-WF3-07)`);
        }

        // Desktop 1280x800 control check: Frontier flume & Modern spire both stay unobstructed.
        await setVp(p, 1280, 800);
        await p.evaluate(() => { loadArt('era-frontier'); loadArt('era-modern'); });
        await p.waitForFunction(() => artReady('era-frontier') && artReady('era-modern'), null, { timeout: 10000 });
        const deskFrontier = await measureRenderedEra(p, 1, { tip: false });
        await t.waitFrames(2);
        await saveShot(t, 'b13-desk-1280-1-frontier');
        const flumeDesk = mapPt(deskFrontier.transform, DESKTOP_CONTROLS.frontier.pt);
        t.expect(flumeDesk.x >= 8 && flumeDesk.x < deskFrontier.info.x - 4 && flumeDesk.y >= deskFrontier.board.y && flumeDesk.y <= 790,
          `desktop 1280x800 frontier flume (${flumeDesk.x.toFixed(1)},${flumeDesk.y.toFixed(1)}) stays visible left of thermometer (${deskFrontier.info.x})`);

        const deskModern = await measureRenderedEra(p, 6, { tip: false });
        await t.waitFrames(2);
        await saveShot(t, 'b13-desk-1280-6-modern');
        const spireDesk = mapPt(deskModern.transform, DESKTOP_CONTROLS.modern.pt);
        t.expect(spireDesk.x > deskModern.bestRect.right + 16 && spireDesk.x < deskModern.hint.left - 16 && spireDesk.y >= 8 && spireDesk.y < deskModern.board.y,
          `desktop 1280x800 modern spire (${spireDesk.x.toFixed(1)},${spireDesk.y.toFixed(1)}) clears HUD & board rim`);
      } finally {
        await setVp(p, 1280, 800);
        await p.evaluate(() => { $('inset').style.padding = '0'; setSetting('bigText', false); });
      }
    },
  },

  {
    name: 'W3-S3-01 (compact_earned_view): earned Frontier & Modern postcards display uncropped paintings and unmodified captions on 320x568, 320x480+inset bigText, 568x320, and 863x256+inset, restoring opener focus and saved Classic run for real next move',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      try {
        const compactConfigs = [
          { tag: '320x568-std', w: 320, h: 568, big: false, insetB: 0 },
          { tag: '320x480-inset-big', w: 320, h: 480, big: true, insetB: 20 },
          { tag: '568x320-land', w: 568, h: 320, big: false, insetB: 0 },
          { tag: '863x256-inset-big', w: 863, h: 256, big: true, insetB: 21 },
        ];

        for (const cfg of compactConfigs) {
          await setVp(p, cfg.w, cfg.h);

          // Set up an earned Frontier + Modern profile AND an active saved Classic game with known state.
          const savedBefore = await p.evaluate(cfg => {
            const ins = $('inset');
            ins.style.padding = '0';
            if (cfg.insetB) ins.style.paddingBottom = cfg.insetB + 'px';
            window.__game.backGuard({ android: false });
            setSetting('bigText', cfg.big);
            setSetting('motion', 'reduced');
            setSetting('sound', false);
            setSetting('tipsSeen', true);
            SAVE.best.classic = 4500;
            SAVE.eraMax = 6;
            persist();
            newGame({ mode: 'classic', seed: 321 });
            S.board = new Array(81).fill(0);
            S.board[0] = 1; S.board[1] = 2; S.board[10] = 3;
            S.tray = [{ id: 'o1' }, { id: 'i2h' }, { id: 'o4' }];
            S.score = 180; S.placed = 3; S.era = 1; S.heat = 2; S.groups = 1;
            saveResume();
            resize(true);
            const preLay = { board: { ...LAY.board }, slots: LAY.slots.map(s => ({ ...s })) };
            showScene('title');
            showScene('cards');
            return {
              preLay,
              frontierCap: ERAS[1].cap,
              modernCap: ERAS[6].cap,
              board: S.board.slice(),
              score: S.score,
              placed: S.placed,
              tray: S.tray.map(x => x ? x.id : null),
            };
          }, cfg);

          // Open earned Frontier (era:1) and Modern (era:6) postcards from #sc-cards.
          for (const [eraIdx, eraId, expectedCap] of [
            [1, 'frontier', savedBefore.frontierCap],
            [6, 'modern', savedBefore.modernCap],
          ]) {
            const openerSel = `#cards-era article[data-card-id="era:${eraId}"] button.pic-btn`;
            await p.evaluate(sel => {
              const btn = document.querySelector(sel);
              if (btn) { btn.scrollIntoView({ block: 'center', behavior: 'auto' }); btn.focus(); }
            }, openerSel);
            await p.click(openerSel);
            await p.waitForSelector('#sc-lightbox.on', { timeout: 4000 });
            await p.waitForFunction(() => {
              const im = $('lb-img');
              return im && im.complete && im.naturalWidth === 1600 && im.naturalHeight === 1000;
            }, null, { timeout: 10000 });
            await t.waitFrames(2);

            if ((cfg.tag === '320x568-std' || cfg.tag === '320x480-inset-big' || cfg.tag === '863x256-inset-big') && (eraId === 'frontier' || eraId === 'modern')) {
              await saveShot(t, `b13-lb-${cfg.tag}-${eraId}`);
            }

            const lbCheck = await p.evaluate(() => {
              const sc = $('sc-lightbox');
              const panel = sc.querySelector('.panel').getBoundingClientRect();
              const body = sc.querySelector('.panel-body');
              const br = body.getBoundingClientRect();
              const fr = sc.querySelector('.lb-frame').getBoundingClientRect();
              const im = $('lb-img');
              const ir = im.getBoundingClientRect();
              const capEl = $('lb-cap');
              const foot = sc.querySelector('.panel-foot').getBoundingClientRect();
              const closeRect = $('lb-close').getBoundingClientRect();
              const prevRect = $('lb-prev').getBoundingClientRect();
              const nextRect = $('lb-next').getBoundingClientRect();
              const doneRect = $('lb-done').getBoundingClientRect();
              const footSingleRow = Math.abs(prevRect.top - doneRect.top) < 6 && Math.abs(nextRect.top - doneRect.top) < 6;
              // Verify no footer button breaks a single word across lines (scrollWidth <= clientWidth).
              const prevClip = $('lb-prev').scrollWidth - $('lb-prev').clientWidth;
              const nextClip = $('lb-next').scrollWidth - $('lb-next').clientWidth;
              const doneClip = $('lb-done').scrollWidth - $('lb-done').clientWidth;

              // Verify caption can be scrolled completely into view inside .panel-body.
              const prevScroll = body.scrollTop;
              body.scrollTop = body.scrollHeight;
              const capAfterScroll = capEl.getBoundingClientRect();
              const capReachable = capAfterScroll.top >= br.top - 2 && capAfterScroll.bottom <= br.bottom + 2;
              body.scrollTop = prevScroll;

              return {
                title: $('lb-title').textContent.trim(),
                cap: capEl.textContent.trim(),
                previewHidden: $('lb-badge').hidden,
                fit: getComputedStyle(im).objectFit,
                natW: im.naturalWidth, natH: im.naturalHeight,
                imgW: ir.width, imgH: ir.height,
                imgRatio: ir.width / Math.max(1, ir.height),
                imgTop: ir.top, imgBottom: ir.bottom,
                bodyTop: br.top, bodyBottom: br.bottom,
                frameTop: fr.top, frameBottom: fr.bottom,
                panelBottom: panel.bottom,
                footBottom: foot.bottom,
                closeMin: Math.min(closeRect.width, closeRect.height),
                prevMin: Math.min(prevRect.width, prevRect.height),
                nextMin: Math.min(nextRect.width, nextRect.height),
                doneMin: Math.min(doneRect.width, doneRect.height),
                footSingleRow,
                footBtnClip: Math.max(prevClip, nextClip, doneClip),
                capReachable,
                horizOverflow: body.scrollWidth - body.clientWidth,
              };
            });

            t.equal(lbCheck.previewHidden, true, `${cfg.tag} ${eraId}: earned postcard is not marked Preview`);
            t.equal(lbCheck.cap, expectedCap, `${cfg.tag} ${eraId}: caption text is verbatim unmodified`);
            t.equal(lbCheck.fit, 'contain', `${cfg.tag} ${eraId}: lightbox painting uses object-fit:contain (zero crop)`);
            t.expect(Math.abs(lbCheck.imgRatio - 1.6) <= 0.04,
              `${cfg.tag} ${eraId}: full 16:10 painting uncropped (ratio=${lbCheck.imgRatio.toFixed(3)}, ${lbCheck.imgW.toFixed(0)}x${lbCheck.imgH.toFixed(0)})`);
            t.expect(lbCheck.imgTop >= lbCheck.bodyTop - 1 && lbCheck.imgBottom <= lbCheck.bodyBottom + 1,
              `${cfg.tag} ${eraId}: entire painting fits inside visible lightbox body without vertical clipping (img ${lbCheck.imgTop.toFixed(0)}..${lbCheck.imgBottom.toFixed(0)} vs body ${lbCheck.bodyTop.toFixed(0)}..${lbCheck.bodyBottom.toFixed(0)})`);
            t.expect(lbCheck.capReachable, `${cfg.tag} ${eraId}: unmodified caption is fully reachable`);
            t.expect(lbCheck.horizOverflow <= 1, `${cfg.tag} ${eraId}: zero horizontal overflow (${lbCheck.horizOverflow}px)`);
            t.expect(lbCheck.closeMin >= 44 && lbCheck.prevMin >= 44 && lbCheck.nextMin >= 44 && lbCheck.doneMin >= 44,
              `${cfg.tag} ${eraId}: all lightbox controls >= 44px`);
            t.expect(lbCheck.footSingleRow && lbCheck.footBtnClip <= 1,
              `${cfg.tag} ${eraId}: lightbox footer stays single-row with intact word wrapping (singleRow=${lbCheck.footSingleRow}, clip=${lbCheck.footBtnClip}px)`);

            // Close lightbox via Escape and verify opener regains focus.
            await p.keyboard.press('Escape');
            await p.waitForFunction(() => !$('sc-lightbox').classList.contains('on'), null, { timeout: 4000 });
            const restoredFocus = await p.evaluate(() => {
              const a = document.activeElement;
              const card = a && a.closest ? a.closest('[data-card-id]') : null;
              return { isPicBtn: !!(a && a.classList.contains('pic-btn')), cardId: card ? card.getAttribute('data-card-id') : null };
            });
            t.equal(restoredFocus, { isPicBtn: true, cardId: `era:${eraId}` },
              `${cfg.tag} ${eraId}: closing lightbox restores focus to exact triggering postcard button`);
          }

          // Return to Title, resume saved Classic run, confirm exact state & geometry, and make a real next placement!
          await p.keyboard.press('Escape');
          await p.waitForFunction(() => S.scene === 'title', null, { timeout: 4000 });
          await p.click('#b-continue');
          await p.waitForFunction(() => S.scene === 'game', null, { timeout: 4000 });
          await t.waitFrames(2);

          const resumed = await p.evaluate(() => ({
            board: S.board.slice(),
            score: S.score,
            placed: S.placed,
            tray: S.tray.map(x => x ? x.id : null),
            layBoard: { ...LAY.board },
            laySlots: LAY.slots.map(s => ({ ...s })),
          }));
          t.equal(resumed.board, savedBefore.board, `${cfg.tag}: resumed Classic board matches saved run`);
          t.equal(resumed.score, savedBefore.score, `${cfg.tag}: resumed Classic score matches saved run`);
          t.equal(resumed.placed, savedBefore.placed, `${cfg.tag}: resumed Classic placed count matches saved run`);
          t.equal(resumed.tray, savedBefore.tray, `${cfg.tag}: resumed Classic tray matches saved run`);
          t.equal(resumed.layBoard, savedBefore.preLay.board, `${cfg.tag}: aiming grid geometry undisturbed after postcard visit`);
          t.equal(resumed.laySlots, savedBefore.preLay.slots, `${cfg.tag}: tray slot geometry undisturbed after postcard visit`);

          // Perform real next placement (slot 0 o1 -> (4, 4)) via keyboard/act and verify footprint.
          const placedRes = await t.game('act', 'place', 0, 4, 4);
          const afterMove = await t.state();
          t.equal(placedRes.ok, true, `${cfg.tag}: real next move places cleanly after resuming`);
          t.equal(afterMove.board[4 * 9 + 4], 1, `${cfg.tag}: placed single tile occupies exact target cell (4,4)`);
          t.equal(afterMove.score, savedBefore.score + 1, `${cfg.tag}: score advances by +1 on placement`);
          t.equal(afterMove.tray[0], null, `${cfg.tag}: slot 0 consumed`);
        }
      } finally {
        await setVp(p, 1280, 800);
        await p.evaluate(() => { $('inset').style.padding = '0'; setSetting('bigText', false); });
      }
    },
  },

  {
    name: 'W3-S3-01 / W6-S4-13 (era-anchor): all 7 eras across desktop, narrowest 320x568, tall phone, and mirrored landscape (normal & bigText) keep proportional landmarks, unambiguous era captions & full accessible names, invariant board/glazes, and verbatim facts & art credit',
    viewports: ['desktop'],
    async run(t) {
      const p = t.page;
      try {
        await p.evaluate(() => {
          $('inset').style.padding = '0';
          window.__game.backGuard({ android: false });
          setSetting('motion', 'reduced');
          setSetting('sound', false);
          setSetting('patterns', 'relief');
        });
        await t.game('act', 'loadAllArt');
        await p.waitForFunction(() => window.__game.isIdle(), null, { timeout: 10000 });

        const matrix = [
          { tag: 'desk-1280-right-std', w: 1280, h: 800, big: false, side: 'right', teaches: false },
          { tag: 'desk-1280-left-big',  w: 1280, h: 800, big: true,  side: 'left',  teaches: false },
          { tag: 'phone-320-std',       w: 320,  h: 568, big: false, side: 'right', teaches: false },
          { tag: 'phone-320-big',       w: 320,  h: 568, big: true,  side: 'right', teaches: false },
          { tag: 'phone-320-teaches-big', w: 320, h: 568, big: true, side: 'right', teaches: true  },
          { tag: 'phone-390-big',       w: 390,  h: 844, big: true,  side: 'right', teaches: false },
          { tag: 'land-568-left-std',   w: 568,  h: 320, big: false, side: 'left',  teaches: false },
          { tag: 'land-863-left-big',   w: 863,  h: 256, big: true,  side: 'left',  teaches: false },
        ];

        for (const cfg of matrix) {
          await setVp(p, cfg.w, cfg.h);
          await p.evaluate(cfg => {
            setSetting('bigText', cfg.big);
            setSetting('traySide', cfg.side);
          }, cfg);

          let baseBoard = null, baseGlazes = null;
          for (let eraIdx = 0; eraIdx < 7; eraIdx++) {
            const eraId = ['ancient', 'frontier', 'gilded-spa', 'roaring', 'midcentury', 'revival', 'modern'][eraIdx];
            await p.evaluate(id => { loadArt('era-' + id); }, eraId);
            await p.waitForFunction(id => artReady('era-' + id), eraId, { timeout: 10000 });

            const m = await measureRenderedEra(p, eraIdx, { tip: false, teaches: cfg.teaches });
            if (cfg.tag === 'phone-320-big' && eraIdx === 6) {
              await t.waitFrames(2);
              await saveShot(t, 'b13-320-big-modern');
            }
            if (cfg.tag === 'land-568-left-std' && eraIdx === 6) {
              await t.waitFrames(2);
              await saveShot(t, 'b13-568-left-modern');
            }

            // 1. Proportional architecture (exact uniform scale, full 1600x1000 source).
            t.expect(m.transform && m.transform.nw === 1600 && m.transform.nh === 1000,
              `${cfg.tag} ${eraId}: full 1600x1000 painting drawn`);
            t.expect(Math.abs(m.transform.sx - m.transform.sy) < 1e-5,
              `${cfg.tag} ${eraId}: architecture remains proportional`);

            // 2. Late skyline clears Pause & top rim even on narrowest phone and mirrored landscape.
            if (eraIdx >= 4) {
              const sp = mapPt(m.transform, [997, 28]);
              t.expect(sp.x > m.pause.right + 40 && sp.x < m.vw - 12,
                `${cfg.tag} ${eraId}: spire x=${sp.x.toFixed(1)} clears Pause (${m.pause.right.toFixed(0)}) and right rim`);
              t.expect(sp.y >= 4 && sp.y < m.board.y,
                `${cfg.tag} ${eraId}: spire y=${sp.y.toFixed(1)} clears top rim and board (${m.board.y})`);
            }

            // 3. Caption unambiguously identifies the era (full title OR "Era N") & fits inside strip/capsule,
            //    and accessible name carries the full era title.
            const eraNumRe = new RegExp('\\bEra ' + (eraIdx + 1) + '\\b');
            const eraLabelText = m.texts.find(x => x.text.includes(m.eraName) || eraNumRe.test(x.text));
            t.expect(!!eraLabelText,
              `${cfg.tag} ${eraId}: canvas caption identifies era ("${m.eraName}" or "Era ${eraIdx + 1}"); got: ${m.texts.map(x => x.text).join(' | ')}`);
            if (eraLabelText) {
              t.expect(eraLabelText.size >= 12, `${cfg.tag} ${eraId}: caption font >= 12px (${eraLabelText.size})`);
              if (m.land && m.cap) {
                const maxCapW = m.cap.side ? m.cap.w : (m.cap.maxX - m.cap.minX);
                t.expect(eraLabelText.width + 16 <= maxCapW + 1,
                  `${cfg.tag} ${eraId}: landscape caption fits inside capsule (${eraLabelText.width.toFixed(1)} vs ${maxCapW.toFixed(1)})`);
              } else {
                t.expect(eraLabelText.width <= m.info.w - 28 + 1,
                  `${cfg.tag} ${eraId}: portrait era label fits inside strip (${eraLabelText.width.toFixed(1)} vs ${m.info.w - 28})`);
              }
            }
            t.equal(m.ariaDesc, m.eraName, `${cfg.tag} ${eraId}: canvas aria-description retains full era title`);
            t.expect(m.summary.includes(m.eraName), `${cfg.tag} ${eraId}: boardSummary() names full era title`);

            // 4. Invariant 9x9 board and 6 glaze face colors across all 7 eras.
            if (!baseBoard) {
              baseBoard = m.board;
              baseGlazes = m.glazes;
            } else {
              t.equal(m.board, baseBoard, `${cfg.tag} ${eraId}: board geometry invariant across eras`);
              let maxDelta = 0;
              for (let g = 0; g < baseGlazes.length; g++) {
                for (let ch = 0; ch < 3; ch++) maxDelta = Math.max(maxDelta, Math.abs(m.glazes[g].rgb[ch] - baseGlazes[g].rgb[ch]));
              }
              t.expect(maxDelta <= 2.0, `${cfg.tag} ${eraId}: 6 glaze face colors invariant across eras (maxDelta=${maxDelta.toFixed(2)})`);
            }
          }
        }

        // 5. Retain full paintings, lettering, verbatim facts, and plain AI-art credit (CD-WF0-02, CD-WF0-03).
        const integrity = await p.evaluate(() => {
          const helpText = $('sc-help').textContent || '';
          const creditOk = helpText.includes('Art: 3D block-outs painted with AI image tools for this game.') && !/finished by hand/i.test(helpText);
          const fontLoaded = [...document.fonts].some(f => /Fraunces/i.test(f.family) && f.status === 'loaded');
          const eraCaps = ERAS.map(e => ({ id: e.id, cap: e.cap }));
          return { creditOk, fontLoaded, eraCount: ERAS.length, eraCaps };
        });
        t.equal(integrity.creditOk, true, 'plain AI-art credit line intact without forbidden suffix (CD-WF0-02)');
        t.equal(integrity.fontLoaded, true, 'Fraunces display lettering loaded');
        t.equal(integrity.eraCount, 7, 'all 7 eras intact');
      } finally {
        await setVp(p, 1280, 800);
        await p.evaluate(() => { $('inset').style.padding = '0'; setSetting('bigText', false); setSetting('traySide', 'right'); });
      }
    },
  },
];
