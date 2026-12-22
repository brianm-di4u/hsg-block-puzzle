// WF-7 Wave 5, Batch W5-B06 — W6-S4-02 (absorbs W6-S2-06):
// 1) title_320_daily_badge_clears_icon & daily_new_badge_clears_icon_320px:
//    At 320x568 (Normal & Large Text, Light & Dark) and 390x844, Daily Soak's
//    ::after "New" pill has 0px intersection with its calendar SVG and 0px
//    intersection with #b-classic / #cta-row above it, with 0 overflow.
// 2) title_844x390_big_clears_diamonds_and_badge:
//    At 844x390 compact landscape with Large Text (Light & Dark), active saved
//    Classic run, and unread Fact cards, all 4 corner emerald-and-brass diamonds
//    have 0px overlap with Continue Classic, New, Fact cards, and Settings button
//    borders; the Fact cards "New" pill has 0px overlap with "Fact cards" text and
//    the mode row above it; and scrollWidth/scrollHeight produce 0 overflow.
import fs from 'node:fs';
import path from 'node:path';

const OUT_DIR = process.env.W5_B06_OUT || '';

async function saveShot(t, name) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'frames', 'w6-s4-02', t.viewport);
  fs.mkdirSync(dir, { recursive: true });
  await t.page.screenshot({ path: path.join(dir, name + '.png') });
}

function rectIntersects(a, b, pad = 0) {
  return !(a.right <= b.left - pad || a.left >= b.right + pad || a.bottom <= b.top - pad || a.top >= b.bottom + pad);
}

function overlapArea(a, b) {
  const x = Math.max(0, Math.min(a.right, b.right) - Math.max(a.left, b.left));
  const y = Math.max(0, Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top));
  return +(x * y).toFixed(2);
}

async function setSize(p, w, h) {
  await p.setViewportSize({ width: w, height: h });
  await p.waitForFunction(([vw, vh]) => innerWidth === vw && innerHeight === vh && VW === vw && VH === vh, [w, h], { timeout: 5000 });
  await p.evaluate(() => new Promise(r => requestAnimationFrame(() => requestAnimationFrame(r))));
}

export const tests = [
  {
    name: 'W6-S4-02 title_320_daily_badge_clears_icon & daily_new_badge_clears_icon_320px: Daily Soak New pill clears calendar SVG and #b-classic with 0 overflow at 320x568 and 390x844',
    async run(t) {
      const p = t.page;
      const orig = await p.evaluate(() => ({ w: innerWidth, h: innerHeight }));
      try {
        const configs = [
          { w: 320, h: 568, big: false, theme: 'light', shot: '320x568-std-light' },
          { w: 320, h: 568, big: false, theme: 'dark', shot: '320x568-std-dark' },
          { w: 320, h: 568, big: true, theme: 'light', shot: '320x568-big-light' },
          { w: 320, h: 568, big: true, theme: 'dark', shot: '320x568-big-dark' },
          { w: 390, h: 844, big: false, theme: 'light', shot: '390x844-std-light' },
          { w: 390, h: 844, big: true, theme: 'light', shot: null },
        ];

        for (const cfg of configs) {
          await setSize(p, cfg.w, cfg.h);
          await p.evaluate(({ big, theme }) => {
            localStorage.clear();
            loadSave();
            setSetting('motion', 'reduced');
            setSetting('sound', false);
            setSetting('bigText', big);
            setSetting('theme', theme);
            showScene('title');
            fillTitle();
            resize(true);
          }, cfg);
          await t.waitFrames(2);

          const m = await p.evaluate(() => {
            const toBox = r => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
            const btn = document.querySelector('#sc-title .modes [data-mode="daily"]');
            const svg = btn.querySelector('svg');
            const ctaRow = document.getElementById('cta-row');
            const classicBtn = document.getElementById('b-classic');
            const btnR = btn.getBoundingClientRect();
            const btnCs = getComputedStyle(btn);
            const af = getComputedStyle(btn, '::after');
            const padLeft = btnR.left + parseFloat(btnCs.borderLeftWidth);
            const padTop = btnR.top + parseFloat(btnCs.borderTopWidth);
            const padRight = btnR.right - parseFloat(btnCs.borderRightWidth);
            const isBorderBox = af.boxSizing === 'border-box';
            const afW = parseFloat(af.width) + (isBorderBox ? 0 : parseFloat(af.paddingLeft) + parseFloat(af.paddingRight) + parseFloat(af.borderLeftWidth) + parseFloat(af.borderRightWidth));
            const afH = parseFloat(af.height) + (isBorderBox ? 0 : parseFloat(af.paddingTop) + parseFloat(af.paddingBottom) + parseFloat(af.borderTopWidth) + parseFloat(af.borderBottomWidth));
            const afTop = padTop + parseFloat(af.top);
            const afRight = padRight - parseFloat(af.right);
            const badge = { left: afRight - afW, top: afTop, right: afRight, bottom: afTop + afH, width: afW, height: afH };
            const panel = document.querySelector('#sc-title .panel');
            return {
              unplayed: btn.classList.contains('unplayed'),
              content: af.content,
              badge,
              svg: toBox(svg.getBoundingClientRect()),
              ctaRow: toBox(ctaRow.getBoundingClientRect()),
              classic: toBox(classicBtn.getBoundingClientRect()),
              vw: innerWidth,
              vh: innerHeight,
              sw: document.documentElement.scrollWidth,
              sh: document.documentElement.scrollHeight,
              panelOverX: panel.scrollWidth - panel.clientWidth,
            };
          });

          const tag = `${cfg.w}x${cfg.h}-${cfg.big ? 'big' : 'std'}-${cfg.theme}`;
          t.equal(m.unplayed, true, `${tag}: fresh Daily Soak has .unplayed class`);
          t.equal(m.content, '"New"', `${tag}: Daily Soak ::after content is "New"`);
          t.expect(m.badge.width >= 20 && m.badge.height >= 10, `${tag}: New pill has readable dimensions (${m.badge.width.toFixed(1)}x${m.badge.height.toFixed(1)})`);
          t.expect(m.badge.left >= 0 && m.badge.right <= m.vw && m.badge.top >= 0 && m.badge.bottom <= m.vh,
            `${tag}: New pill stays inside viewport (${JSON.stringify(m.badge)})`);
          t.equal(overlapArea(m.badge, m.svg), 0,
            `${tag}: Daily New pill has 0px overlap with calendar SVG (badge=${JSON.stringify(m.badge)}, svg=${JSON.stringify(m.svg)})`);
          t.equal(overlapArea(m.badge, m.classic), 0,
            `${tag}: Daily New pill has 0px overlap with #b-classic above it (badgeTop=${m.badge.top.toFixed(1)}, classicBot=${m.classic.bottom.toFixed(1)})`);
          t.equal(overlapArea(m.badge, m.ctaRow), 0,
            `${tag}: Daily New pill has 0px overlap with #cta-row above it (badgeTop=${m.badge.top.toFixed(1)}, ctaBot=${m.ctaRow.bottom.toFixed(1)})`);
          t.expect(m.sw <= m.vw && m.sh <= m.vh && m.panelOverX <= 1,
            `${tag}: zero overflow (sw=${m.sw}/${m.vw}, sh=${m.sh}/${m.vh}, panelOverX=${m.panelOverX})`);

          if (cfg.shot && t.viewport === 'mobile') await saveShot(t, `w5-b06-title-${cfg.shot}`);
        }
      } finally {
        await setSize(p, orig.w, orig.h);
        await p.evaluate(() => { setSetting('bigText', false); setSetting('theme', 'system'); resize(true); });
      }
    },
  },
  {
    name: 'W6-S4-02 title_844x390_big_clears_diamonds_and_badge: 844x390 compact landscape Large Text clears all 4 corner diamonds, Fact cards label, Daily icon, with 0 overflow',
    async run(t) {
      const p = t.page;
      const orig = await p.evaluate(() => ({ w: innerWidth, h: innerHeight }));
      try {
        await setSize(p, 844, 390);
        for (const theme of ['light', 'dark']) {
          for (const big of [true, false]) {
            await p.evaluate(({ big, theme }) => {
              localStorage.clear();
              loadSave();
              setSetting('motion', 'reduced');
              setSetting('sound', false);
              setSetting('bigText', big);
              setSetting('theme', theme);
              // Seed an active saved Classic run + unread Fact cards
              newGame({ mode: 'classic', seed: 7 });
              const b = new Array(81).fill(0);
              b[0] = 1; b[1] = 2; b[2] = 3;
              window.__game.setState({ board: b, score: 320, placed: 12, round: 4 });
              saveResume();
              SAVE.stats.lines = 30;
              UI.freshCards.add('water:w250');
              showScene('title');
              fillTitle();
              resize(true);
            }, { big, theme });
            await t.waitFrames(2);

            const m = await p.evaluate(() => {
              const toBox = r => ({ left: r.left, top: r.top, right: r.right, bottom: r.bottom, width: r.width, height: r.height });
              const panel = document.querySelector('#sc-title .panel');
              const pR = panel.getBoundingClientRect();
              const pCs = getComputedStyle(panel);
              const bL = parseFloat(pCs.borderLeftWidth), bT = parseFloat(pCs.borderTopWidth);
              const bR = parseFloat(pCs.borderRightWidth), bB = parseFloat(pCs.borderBottomWidth);
              const padBox = { left: pR.left + bL, top: pR.top + bT, right: pR.right - bR, bottom: pR.bottom - bB };
              const bgCount = (pCs.backgroundImage.match(/data:image\/svg\+xml/g) || []).length;
              // Parse backgroundSize (e.g. "7px 7px" or "10px") and 4 backgroundPosition pairs
              const szParts = pCs.backgroundSize.split(',')[0].trim().split(/\s+/).map(parseFloat);
              const dw = szParts[0] || 10, dh = szParts[1] || dw;
              const posTokens = pCs.backgroundPosition.split(',').map(s => s.trim());
              const padW = padBox.right - padBox.left, padH = padBox.bottom - padBox.top;
              const parseCoord = (tok, span, size) => {
                if (tok.startsWith('calc(')) {
                  const m = tok.match(/100%\s*-\s*([0-9.]+)px/);
                  if (m) {
                    const offset = parseFloat(m[1]);
                    // In CSS background-position: calc(100% - X) places point at (span - size) * 1 - X?
                    // Exact CSS spec: percentage P maps to (span - size) * P, length L adds L -> (span - size) - X.
                    return (span - size) - offset;
                  }
                }
                if (tok.endsWith('%')) return (span - size) * (parseFloat(tok) / 100);
                return parseFloat(tok) || 0;
              };
              const diamonds = posTokens.map(pair => {
                const [px, py] = pair.split(/\s+(?![^()]*\))/);
                const x = padBox.left + parseCoord(px, padW, dw);
                const y = padBox.top + parseCoord(py, padH, dh);
                return { left: x, top: y, right: x + dw, bottom: y + dh, width: dw, height: dh };
              });

              const measureAfter = el => {
                const r = el.getBoundingClientRect();
                const cs = getComputedStyle(el);
                const af = getComputedStyle(el, '::after');
                const pl = r.left + parseFloat(cs.borderLeftWidth);
                const pt = r.top + parseFloat(cs.borderTopWidth);
                const pr = r.right - parseFloat(cs.borderRightWidth);
                const isBB = af.boxSizing === 'border-box';
                const w = parseFloat(af.width) + (isBB ? 0 : parseFloat(af.paddingLeft) + parseFloat(af.paddingRight) + parseFloat(af.borderLeftWidth) + parseFloat(af.borderRightWidth));
                const h = parseFloat(af.height) + (isBB ? 0 : parseFloat(af.paddingTop) + parseFloat(af.paddingBottom) + parseFloat(af.borderTopWidth) + parseFloat(af.borderBottomWidth));
                const top = pt + parseFloat(af.top);
                const right = pr - parseFloat(af.right);
                return { content: af.content, left: right - w, top, right, bottom: top + h, width: w, height: h };
              };

              const cont = document.getElementById('b-continue');
              const cls = document.getElementById('b-classic');
              const cards = document.getElementById('b-cards');
              const settings = document.querySelector('#sc-title .links [data-go="settings"]');
              const daily = document.querySelector('#sc-title .modes [data-mode="daily"]');
              const modesBox = document.querySelector('#sc-title .modes');

              // Measure text node bounding box of "Fact cards" inside #b-cards
              const textNode = [...cards.childNodes].find(n => n.nodeType === 3 && n.textContent.trim().length > 0);
              const range = document.createRange();
              range.selectNodeContents(textNode);
              const cardsTextRect = toBox(range.getBoundingClientRect());

              return {
                bgCount,
                dw,
                dh,
                diamonds,
                buttons: {
                  continue: toBox(cont.getBoundingClientRect()),
                  classic: toBox(cls.getBoundingClientRect()),
                  cards: toBox(cards.getBoundingClientRect()),
                  settings: toBox(settings.getBoundingClientRect()),
                },
                cardsUnread: cards.classList.contains('unread'),
                cardsBadge: measureAfter(cards),
                cardsText: cardsTextRect,
                modes: toBox(modesBox.getBoundingClientRect()),
                dailyBadge: measureAfter(daily),
                dailySvg: toBox(daily.querySelector('svg').getBoundingClientRect()),
                ctaRow: toBox(document.getElementById('cta-row').getBoundingClientRect()),
                panelRect: toBox(pR),
                panelOverY: panel.scrollHeight - panel.clientHeight,
                vw: innerWidth,
                vh: innerHeight,
                sw: document.documentElement.scrollWidth,
                sh: document.documentElement.scrollHeight,
              };
            });

            const tag = `844x390-${big ? 'big' : 'std'}-${theme}`;
            t.equal(m.bgCount, 4, `${tag}: all 4 corner diamonds remain present`);
            t.equal(m.diamonds.length, 4, `${tag}: parsed 4 corner diamond positions`);
            for (const [bName, bRect] of Object.entries(m.buttons)) {
              for (let di = 0; di < m.diamonds.length; di++) {
                t.equal(overlapArea(m.diamonds[di], bRect), 0,
                  `${tag}: corner diamond #${di} has 0px overlap with ${bName} button (diamond=${JSON.stringify(m.diamonds[di])}, btn=${JSON.stringify(bRect)})`);
              }
            }
            t.equal(m.cardsUnread, true, `${tag}: Fact cards carries .unread class`);
            t.equal(m.cardsBadge.content, '"New"', `${tag}: Fact cards ::after displays "New"`);
            t.equal(overlapArea(m.cardsBadge, m.cardsText), 0,
              `${tag}: Fact cards New pill does not touch "Fact cards" text (badge=${JSON.stringify(m.cardsBadge)}, text=${JSON.stringify(m.cardsText)})`);
            t.expect(m.cardsBadge.top < m.buttons.cards.top && (m.cardsText.top - m.cardsBadge.bottom) >= 4,
              `${tag}: Fact cards New pill straddles top border cleanly clear of "Fact cards" text (badgeTop=${m.cardsBadge.top.toFixed(1)}, btnTop=${m.buttons.cards.top.toFixed(1)}, textGap=${(m.cardsText.top - m.cardsBadge.bottom).toFixed(1)}px)`);
            t.equal(overlapArea(m.cardsBadge, m.modes), 0,
              `${tag}: Fact cards New pill clears .modes row above it (badgeTop=${m.cardsBadge.top.toFixed(1)}, modesBot=${m.modes.bottom.toFixed(1)})`);
            t.equal(overlapArea(m.dailyBadge, m.dailySvg), 0,
              `${tag}: Daily New pill clears calendar SVG at 844x390`);
            t.equal(overlapArea(m.dailyBadge, m.ctaRow), 0,
              `${tag}: Daily New pill clears #cta-row above it at 844x390`);
            t.expect(m.sw <= m.vw && m.sh <= m.vh && m.panelRect.bottom <= m.vh + 1 && m.panelOverY <= 1,
              `${tag}: zero page or panel overflow (sw=${m.sw}/${m.vw}, sh=${m.sh}/${m.vh}, panelBot=${m.panelRect.bottom.toFixed(1)}, panelOverY=${m.panelOverY})`);

            if (big && t.viewport === 'desktop') await saveShot(t, `w5-b06-title-${tag}`);
          }
        }
      } finally {
        await setSize(p, orig.w, orig.h);
        await p.evaluate(() => {
          localStorage.clear();
          loadSave();
          UI.freshCards.clear();
          setSetting('bigText', false);
          setSetting('theme', 'system');
          showScene('title');
          fillTitle();
          resize(true);
        });
      }
    },
  },
];
