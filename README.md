# Thermal Blocks

9×9 block-placement puzzle. Part of **Hot Springs Games**, an open-source (MIT) collection of browser games set in
Hot Springs, Arkansas. The game ships as a self-contained `index.html`: art is drawn in code or painted into
`assets/`, sound is synthesized with WebAudio, and nothing loads from the network.

All games in the collection are original designs. Real places, schools and businesses appear as setting and
history only; no logos are reproduced and nothing implies endorsement. School rosters are fictional.

## Play

Open `index.html` in a browser, or serve the folder (`python -m http.server 8765`) and open http://127.0.0.1:8765/.

## Develop

The game is maintained directly in the single self-contained `index.html` (there is no `src/` directory or build step).

```bash
npm run setup      # installs Playwright and Chromium for the test harness
npm run preflight  # fast contract & parity checks (trail, tile-spec, manifest, fonts, WCAG)
npm run test:save  # Node unit tests for save merge, history, return loop, and progress flags
npm run check:file # verifies direct file:// boot, 16/16 WebP decode, and <=2 LRU backdrops
npm test           # runs preflight + test:save + tests/*.test.mjs; screenshots land in screenshots/
npm run test:parallel # runs non-timing browser tests across bounded --workers 6 (perf/timing stay serial)
npm run art:verify # verifies assets/manifest.json disk bytes, WebP dims, and tile-spec registration
npm run solve:trail # DFS-verifies all 24 Spring Trail levels and regenerates tools/solutions.json
npm run sim:diff   # runs Classic, Daily, and Springs difficulty/balance simulations in Node
```

## Art pipeline

- **Tile recipe:** `art-src/tile-spec.json` is the single source of truth for orthographic camera framing (`tile_size: 0.9`, `ortho_scale: 1.19`, `cam_y: -0.035`, `body`, `cy`), heights (`glaze_h: 0.26`, `tufa_h: 0.3`), and the six fixed glaze hexes. `art-src/blender/tiles.py` reads it to render 256×256 transparent RGBA PNGs into `art-src/` (saving git-ignored `tiles.blend`):
  ```bash
  blender -b -P art-src/blender/tiles.py -- art-src
  ```
- **Filtered pack & atomic publish:** `shared/test-harness/art-pack.mjs` validates every requested `--only` name, `--group` value, duplicate output key, `tile-spec.json` registration, source file, and preserved asset before launching Chromium, then stages outputs, `assets/manifest.json`, and `art-src/sheet.png` atomically with automatic rollback on failure:
  ```bash
  node shared/test-harness/art-pack.mjs . --group tiles           # repack all 8 tiles only
  node shared/test-harness/art-pack.mjs . --only tile-1,tile-2    # repack a specific tile subset
  node shared/test-harness/art-pack.mjs . --verify --group tiles  # verify tile subset parity
  npm run art:verify                                              # verify all 16 shipped assets
  ```
- **Prebuilt paintings:** All eight 1600×1000 era/title WebP panoramas in `art-src/art.json` carry `"prebuilt": true` in group `"backdrops"` so filtered tile packs preserve their bytes untouched without recompression. Generated PNGs, `.blend` files, and `art-src/sheet.png` stay out of `assets/`.

Design docs: `PRD.md`, `MECHANICS.md`, `DEV-PLAN.md`, `REPORT.md`, `VISUAL-PLAN.md`, `VISUAL-REPORT.md`.

## Vendored from the collection

This repo was split out of the original Hot Springs Games monorepo (kept offline), which holds the full research
corpus, `LESSONS.md` and the session brief. Copies kept here so the game builds and tests on its own:

- `shared/test-harness/`: the Playwright screenshot test runner (`run.mjs`, `art-pack.mjs`, `sheets.mjs`, `gallery.mjs`).
- `shared/tools/inline.mjs`: vendored collection bundler utility (unused in this repo, which edits the single-file `index.html` directly with no `src/` directory).

Older docs in this repo refer to monorepo paths such as `games/block-puzzle/` and `shared/...`; here the game
folder is the repo root.

## License

MIT (see `LICENSE`). Third-party code in `vendor/` keeps its own license.
