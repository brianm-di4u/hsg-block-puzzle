# Thermal Blocks: build report

**Game:** Thermal Blocks (`hsg-block-puzzle`), an original 9×9 block-placement puzzle on a Hot Springs
bathhouse tile floor. Initial Wave 1 v1 build: 2026-10-28; reconciled below with the current shipped monolith
and cleanly separated from the archived October 2026 v1 baseline snapshot.

## Current shipped summary

| Area | Current shipped state |
|---|---|
| Format | Current shipped `index.html`: ~1,033 KB, ~17,509 lines, maintained directly as one self-contained single-file monolith (no `src/` build step), zero network requests, 16 painted WebP backdrops & Blender-rendered glazed tiles in `assets/` (2.30 MB), WebGL 1.0 thermal water + `SURFACE_2D` 2D `contextlost`/`contextrestored` recovery, procedural WebAudio synthesis, embedded Fraunces + system fonts. *(Original October 2026 v1 baseline: 106 KB, 1,804 lines.)* |
| Core rules | 9×9 board, three-piece trays, 40 original pieces (each orientation is a separate piece, no rotation), row/column/3×3 pool clears, multi-clear `18 × G²` scoring, post-heat multiplier up to ×4 (60°F → 143°F "Boiling" with 1-placement Boil-Hold grace), +300 × heat clear-spring bonus, deterministic mercy deal + Daily isolated 0-fit rescue, and game over when no piece fits |
| Modes | **Classic** (endless, Relaxed/Standard/Master, decoupled 7-era Bathhouse Row climb `0..4,000` & Era Postcards); **Daily Soak** (date-seeded Era of the Day, 8 porous tufa stones, Bronze/Silver/Gold pars, Pure Soak badge); **Springs** (3-Act Valley of Vapors geothermal surge, 47 vents to win with round-sensitive flow bonus, zero tufa); **Spring Trail** (24 hand-designed DFS-solver-verified puzzles across Ring 1 Bathhouse Row & Ring 2 Spring Science, 3-stage Accordion funnel, 3-star Undo mastery, Up Next queue) |
| Hot Springs content | 7 Bathhouse Row eras from `research/timeline.json`, 14 distinct sourced ticker facts, 27 Fact Cards (12 Bathhouse Row Place Cards, 7 Era Postcards with 0-KB Lightbox, 8 Water Cards), 143°F heat scale, 47-springs goal (hedged with 43 / "about four dozen"), 4,400-year groundwater aquifer counter, 13/13 owner-approved verbatim local strings |
| Audio | 28 procedural audio cues + 10 generative scores + 7 bathhouse ambiences routed through a shared procedural `ConvolverNode` hall reverb, compressor, and 0.89 soft ceiling (0 clipping at 100% all sliders, including `boil` and `ventSpawn` climax mix coverage) |
| Input & accessibility | Pointer drag with snapped ghost & bezel-aware touch lift, opt-in Tap-to-Place, full keyboard & optional gamepad navigation, 81-cell accessible Board Reader (`#sc-reader`), `aria-modal` inert isolation, embossed colorblind tile reliefs (on by default), Reduced Motion support, Large text (`SAVE.settings.bigText`) scaling both DOM and canvas typography, Light/Dark themes (≥ 4.5:1 WCAG text contrast), Android 32 px edge insets & Back guard |
| Persistence & portal | `localStorage['hs-thermal-blocks-v1']` (`STORE_KEY`) monotonic multi-tab `SAVE MERGE CORE` + non-colliding `localStorage['hs-thermal-blocks-v1-run']` (`RUN_KEY`) sub-slots (try/catch; runs with storage blocked); optional opt-in same-origin `hsg-scores-v1` hosted portal bridge (`Share Score` / `Share Stars` & High Scores) keeping offline solo complete |
| Test suite | 166 test files / 1,032 Playwright+Node harness tests (`tests/*.test.mjs`, including CI-active hardware-invariant CDP `threadTicks` guard and bounded `--workers N` parallel runner via `npm run test:parallel`), plus 4 `tests-node/*.test.mjs` files (51 save/merge/ledger unit tests), `npm run preflight` (8/8 checks), `npm run check:file` (`file://` offline parity), and `npm run art:verify` (16/16 WebPs) |

### Current performance snapshot

| Metric | Budget | Measured (current shipped) |
|---|---|---|
| `index.html` size | ≤ 2 MB | ~1,033 KB (~17,509 lines; 1,057,965 B; v1 baseline: 106 KB) |
| Shipped WebP art assets | ≤ 2.6 MB | 2.30 MB (16 WebPs: 8 backdrops + 8 Blender glazed tiles) |
| Time to interactive (hooks ready) | ≤ 2 s | 121–126 ms (`http://`), 116 ms (`file://`) |
| Frame rate & main-thread cost (clears) | ≥ 55 fps / < 10 ms at 4× CPU | 59.6–61.3 fps; unthrottled GPU `taskMs` 1.5–3.4 ms (`scriptMs` 0.8–1.1 ms); 4× CPU < 10 ms; `0` mid-clear/drag sprite allocations (`<= 22` sprites, `<= 2` LRU backdrops, `MAX_FX = 180`) |
| JS heap | ≤ 40 MB | ~9.5–10.7 MB |
| Idle / modal cost | 0 draws | `0` rAF callbacks, `0` 2D draws, and `0` WebGL `#water` draws behind Pause/modals/hidden tab, under Reduced Motion, or after 30 s idle sleep |

## Fix: Android Back gesture could leave the game (2026-12-10, branch `fix/android-edge-back`)

**Cause.** Android's gesture navigation reads a touch that starts in the outer ~24 dp of the left or right screen edge and moves
inward as **Back** (a CSS px is a dp in Android Chrome). When the game is the tab's first page, Back closes the tab, which looks
like the browser quitting. A scan in Chromium emulating Android at 412x915, 915x412 and 863x256 (the site player's landscape frame)
found Pause and Sound 10 px from the side edges at all three sizes, and in portrait the board and the tray slots under it 6 px from
both edges, with the outer pieces about 22 px in. Pieces are dragged from the tray, so a drag from the first or third slot could
start inside the strip. The game had no Back guard. iPhone Chrome has no side-edge Back gesture, so only Android is affected.

**Fixes (all in `index.html`).**
- **Android flag.** `IS_ANDROID` from the user agent; at startup `html.android` is set. The CSS and layout changes below apply
  only under it, so iOS and desktop layouts and the screenshot baselines do not move.
- **Edge insets (Android only).** `--edge-guard: 32px`. The HUD pads its sides to `max(--edge-guard, safe-area)` (Pause and Sound:
  10 → 32 px from the edges). The first-game tip's Skip button keeps 32 px too (portrait tip narrower; the landscape tip/toast rail
  starts at 32 px, and `--rail-w` shrinks by the same amount so it still clears the thermometer). In `computeLayout()` the
  portrait board and tray keep 24 px from each edge (board 400 → 364 px at 412 wide; frame 6 → 24 px, board cells 22 → 39 px,
  tray slots 6 → 24 px, so every tray piece is ≥ 35 px in). In landscape the tray slots and the thermometer/Trail queue keep
  ≥ 32 px from the edges (915x412: tray slots 22 → 32 px from the right edge, or 21 → 33 px from the left with the tray on the left).
- **Back guard (Android only, while a game is live).** A press (`pointerup`/`click`/`keydown`) in a live game pushes one history
  entry. A Back then lands on it: a drag or a selected piece is dropped; an open confirm, postcard, pause card or a card opened
  from the pause card closes, as Escape does; otherwise the game saves and a toast says "Go back again to leave the game." Play is
  turn-based (the heat only changes when a piece is placed), so nothing needs pausing. The entry is never put back on its own, so
  the next Back leaves. A Back within 700 ms of a card closing is ignored (on Android the swipe's first touch reaches the page and
  can already have closed the card from its backdrop). The title screen, the end of a game (results card, Trail win) and
  "Quit to menu" step off an armed entry, so no dead entry is left behind. New hook `backGuard(opts)` (MECHANICS §10).
- **Canvas context loss (resolved post-Wave 4):** The WebGL water handles `webglcontextlost`/`webglcontextrestored`. The 2026-12-10 Android fix left 2D caches unchanged; subsequent Wave 4 work added the `SURFACE_2D` registry (`bind2dSurface` / `unbind2dSurface`) binding `contextlost`/`contextrestored` across all ~28 live 2D canvas surfaces (`#cv`, `#bg`, `boardCache`, tile sprites, scratch canvas, steam/glow/beadGlow, hero/lightbox/card thumbnails & fallbacks), verified by `tests/w4-b04-surface-restore.test.mjs`.

**Tests.** `tests/android-edge.test.mjs` (android-01..04): with `html.android` on, every visible button at the three sizes on
the title screen, during the first-game tips and in play (tray on the right and on the left) keeps 32 px from both side edges
(controls wider than 60% of the viewport 12 px), the board cells ≥ 32 px and the board frame and tray slots ≥ 24 px, the HUD does
not overflow or overlap and the board and tray fit; without Android nothing is clipped and the 412 px portrait board keeps its
full width; the guard catches one Back (game untouched, toast shown), Back closes the pause card without a toast, and the next
Back leaves to the page before; the guard never arms on the title screen and is stepped off on Quit to menu and at game over.

## Visual v2 & repainted backdrops (2026-10-29 / 2026-11-02)

The visual enhancement pass replaced the procedural art with painted era backdrops of the real Bathhouse Row view,
Blender-rendered glazed tiles, live WebGL thermal water, a new HUD and tray layout, steam-led clear effects with
escalating combo banners, an embedded display font and a new title screen. Rules, modes, saves and content stayed
backward-compatible; v1 saves load as-is. Full visual campaign account: **`VISUAL-REPORT.md`**; plan: `VISUAL-PLAN.md`.
On 2026-11-02 the title painting and all seven era backdrops were repainted looking down on downtown from the hills above
Central Avenue and Bathhouse Row (source PNGs kept in workspace `reference/backgrounds/`).

## Known gaps & human sign-off items

- **Audio not heard by a person.** WebAudio graphs, RMS loudness, 250 Hz phone-speaker floors, and 100%-volume climax mixes are verified automatically; human ear-check on speakers and headphones remains required before release sign-off.
- **Screen reader not tested on assistive hardware.** ARIA live regions, modal traps, and the 81-cell `#sc-reader` Board Reader are verified in Chromium; real NVDA and iOS VoiceOver walkthroughs remain required.
- **Physical phone touch-glass & haptics pass.** Displacement-coupled drag lift, last-row cancel zone, Android edge insets, and vibration feel need hands-on iOS Safari and Android Chrome confirmation.
- **Large text (resolved):** `SAVE.settings.bigText` scales both DOM UI text (125%) and canvas HUD, info-strip, thermometer, tray, gain, popup, and banner typography.
- **Hosted scores & sharing (resolved via optional portal bridge):** The standalone game remains 100% offline with zero network requests; when embedded in the same-origin `/play/block-puzzle/` portal frame, an optional opt-in `hsg-scores-v1` `postMessage` bridge provides High Scores viewing and per-finish Share Score / Share Stars (keeping offline solo and 3-undo Relaxed/Standard runs independent).

---

## Archived October 2026 v1 baseline snapshot (historical — superseded above)

The sections below preserve the original 2026-10-28 v1 build log verbatim for historical reference; every current shipped count and performance measurement lives in **Current shipped summary** above.

**Archived v1 result (2026-10-28):** `node shared/test-harness/run.mjs games/block-puzzle --milestone final` ran
**50 of 50 tests passing** across desktop 1280×800 and mobile 390×844, producing **75 screenshots** (38 desktop, 37 mobile).

### Archived v1 feature inventory (2026-10-28)

| Area | Delivered in v1 (2026-10-28) |
|---|---|
| Format | 106 KB, 1,804 lines, zero external requests, vector art, system fonts |
| Modes | Classic (7 eras), Daily Soak (8 tufa), Springs (47 taps), Spring Trail (12 hand-designed puzzles) |
| Hot Springs content | 7 eras, 11 sourced ticker facts, 12 sourced fact cards, 143°F heat scale, 47-springs goal, 4,400-year aquifer line |
| Audio | 11 procedural WebAudio SFX cues (no generative music/ambience yet) |
| Tests | 8 test files (`boot`, `rules`, `input`, `gameover`, `modes`, `trail`, `polish`, `perf`), 50/50 tests; updated to 65/65 on 2026-11-02 |

### Archived v1 acceptance criteria (AC1–AC32, 2026-10-28)

| # | Criterion | Status | Evidence |
|---|---|---|---|
| AC1 | Title screen, 4 modes, ticker, no errors | Met | boot → `01-title` |
| AC2 | Board drawn, all cells visible | Met | boot → `02-board-empty` |
| AC3 | Seeded deals reproducible | Met | rules → seeded deal |
| AC4 | Placement fills cells, +cells score | Met | rules → `10-placed` |
| AC5 | Invalid placement rejected, state unchanged | Met | rules → place and reject |
| AC6 | Row/column clear scores 18 × mult | Met | rules → clears |
| AC7 | 3×3 pool clear | Met | rules → clears |
| AC8 | Multi-clear `18 × 4 × mult`, shared cell once | Met | rules → `12-after-multi-clear` |
| AC9 | Heat rises, cools, caps at 143°F | Met | rules → `13-heat-boiling` |
| AC10 | Refill after third piece | Met | rules → refill |
| AC11 | Game over and summary | Met | gameover → `21-game-over` |
| AC12 | No-moves cue | Met | gameover → `20-no-moves-dim` |
| AC13 | Undo restores state; budget enforced; 0 disables | Met | gameover → undo budget; trail → loss undo |
| AC14 | Real pointer drag with snapped ghost | Met | input → `30-drag-ghost` |
| AC15 | Touch tap-select / tap-place, plus a real touch drag | Met | input → `31-tap-ghost` |
| AC16 | Full keyboard turn; Esc pauses | Met | input → `32-keyboard-cursor`, `33-pause` |
| AC17 | Bests persist; runs without storage | Met | gameover → storage blocked |
| AC18 | Daily identical per date, differs across dates | Met | modes → `40-daily` |
| AC19 | Springs vents, respawn, 47 wins | Met | modes → `41-springs`, `42-springs-win` |
| AC20 | 12 solvable trail levels (v1); win unlocks card and next level | Met | trail → all 12 replayed and won; `43`–`45` |
| AC21 | Album shows unlocked cards with sources; locked hidden | Met | trail → `46-cards` |
| AC22 | Eras switch background and caption | Met | modes → `50`–`56` |
| AC23 | Clear effects; reduced-motion variant | Met | polish → `60-clear-fx`, `61-clear-reduced` |
| AC24 | WebAudio sounds, mute, volume, no errors | **Partial** | Audio graph, gain, mute and volume verified automatically for all 11 v1 sounds; awaiting human listening pass |
| AC25 | Distinct pattern per color; toggle | Met | polish → `62-patterns`, `63-patterns-off` |
| AC26 | Settings persist and apply | Met | polish → `64-settings` |
| AC27 | Help explains rules, scoring, controls, modes | Met | polish → `65-help` |
| AC28 | No overflow; targets ≥ 44 px on mobile | Met | `checkLayout` in most tests; polish → touch targets on 7 screens |
| AC29 | Dark scheme legible | Met | polish → `66`–`68` |
| AC30 | Resume after reload | Met | modes → `47-continue` |
| AC31 | ≥ 55 fps during clears; ≤ 2 MB; ≤ 2 s load | Met | perf → 60.3–62.1 fps, 106 KB, 60–84 ms to hooks (v1) |
| AC32 | Records with water's-age line | Met | modes → `48-records` |

### Archived v1 test & performance log (2026-10-28)

```
50/50 passed · screenshots in games\block-puzzle\screenshots\final
performance (v1): index.html 105.7 KB; load 60 ms (desktop) / 84 ms (mobile)
performance (v1): fps title 60.5, during clears 61.1 / 60.5 / 60.4, heap 9.5 MB (desktop)
performance (v1): fps title 60.6, during clears 62.1 / 60.5 / 60.7, heap 9.5 MB (mobile)
soak (greedy bot, v1):
  classic 140 moves → 1,753 (Gilded Spa) · springs 62 moves, 17 taps → 1,953 · daily 242 moves → 3,484 (Roaring)
```

Milestone runs (v1): m1 12/12, m2 20/20, m3 33/33, m4 49/49, final 50/50; post-visual-v2 repaint (2026-11-02): 65/65 passed.

### Archived v1 harness requests & notes (2026-10-28)

1. Expose the screenshot directory on `t` / `waitStable: false` option (implemented in `shared/test-harness/run.mjs` as `{ wait: false }`).
2. Contact-sheet tool (implemented as `shared/test-harness/sheets.mjs`).
3. Node-side rule tests (implemented as `node: true` tests in `run.mjs` and `tests-node/*.test.mjs`).
4. Commit `tools/solutions.json` whenever Spring Trail levels change (`npm run solve:trail`).
