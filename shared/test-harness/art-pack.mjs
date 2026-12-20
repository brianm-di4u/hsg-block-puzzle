#!/usr/bin/env node
// Packs generated art into compact WebP game assets, using the harness's own Chromium (no image libs).
//
//   node shared/test-harness/art-pack.mjs <gameDir|.> [--only name1,name2] [--group name1,name2] [--verify]
//
// Reads <gameDir>/art-src/art.json:
//   { "quality": 0.82, "items": [ { "name": "tile-1", "group": "tiles", "src": "tile-1.png",
//       "w": 160, "h": 160, "fit": "cover"|"contain", "crop": [x, y, w, h] (0..1, optional),
//       "keyWhite": 0..60 (optional), "quality": 0.85 (optional),
//       "prebuilt": true (optional: preserve existing assets/<name>.webp without recompression) } ] }
// Validates every requested name, group, unique output key, registration spec, input, and preserved file
// before encoding or verifying; stages outputs, manifest, and review contact sheet atomically and rolls
// back prior files on any failure.
// Writes <gameDir>/assets/<name>.webp, <gameDir>/assets/manifest.json and a review contact
// sheet at <gameDir>/art-src/sheet.png (open it with the Read tool).
// --verify checks assets/manifest.json against disk WebP bytes & dimensions without launching Chromium.
// keyWhite turns near-white background connected to the image edge into transparency (for motifs
// generated on flat white); the value is the per-channel tolerance below 255.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const T0 = performance.now();
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '..', '..');
const USAGE = 'usage: node shared/test-harness/art-pack.mjs <gameDir|.> [--only a,b] [--group g1,g2] [--verify]';
const VALUE_FLAGS = new Set(['--only', '--group']);
const KNOWN_FLAGS = new Set(['--only', '--group', '--verify']);
const PNG_MAGIC = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const args = process.argv.slice(2);
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a.startsWith('--')) {
    if (!KNOWN_FLAGS.has(a)) {
      console.error(`art-pack: unknown flag "${a}"\n${USAGE}`);
      process.exit(2);
    }
    if (VALUE_FLAGS.has(a)) i++;
  }
}

const target = args.find((a, i) => !a.startsWith('--') && !VALUE_FLAGS.has(args[i - 1]));
function parseListFlag(flag) {
  const i = args.indexOf(flag);
  if (i < 0) return null;
  const val = args[i + 1];
  if (!val || val.startsWith('--')) {
    console.error(`${flag} requires a comma-separated value\n${USAGE}`);
    process.exit(2);
  }
  const rawParts = val.split(',').map((s) => s.trim());
  if (rawParts.some((s) => !s)) {
    console.error(`${flag} contains an empty entry: "${val}"\n${USAGE}`);
    process.exit(2);
  }
  return [...new Set(rawParts)];
}
const only = parseListFlag('--only');
const groups = parseListFlag('--group');
const verify = args.includes('--verify');
if (!target) { console.error(USAGE); process.exit(2); }

function resolveGameDir(t) {
  const fromCwd = path.resolve(process.cwd(), t);
  if (fs.existsSync(path.join(fromCwd, 'art-src', 'art.json'))) return fromCwd;
  const fromRoot = path.resolve(ROOT, t);
  if (fs.existsSync(path.join(fromRoot, 'art-src', 'art.json'))) return fromRoot;
  console.error(`art-pack: art-src/art.json not found in "${fromCwd}"`);
  process.exit(1);
}

function webpDimensions(buf) {
  if (!buf || buf.length < 30 || buf.toString('ascii', 0, 4) !== 'RIFF' || buf.toString('ascii', 8, 12) !== 'WEBP') return null;
  const chunk = buf.toString('ascii', 12, 16);
  if (chunk === 'VP8X') {
    const w = 1 + (buf[24] | (buf[25] << 8) | (buf[26] << 16));
    const h = 1 + (buf[27] | (buf[28] << 8) | (buf[29] << 16));
    return { w, h };
  }
  if (chunk === 'VP8L' && buf[20] === 0x2f) {
    const bits = buf.readUInt32LE(21);
    return { w: (bits & 0x3fff) + 1, h: ((bits >> 14) & 0x3fff) + 1 };
  }
  if (chunk === 'VP8 ' && buf[23] === 0x9d && buf[24] === 0x01 && buf[25] === 0x2a) {
    return { w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
  }
  return null;
}

function failPreflight(issues) {
  for (const msg of issues) console.error(`  error    ${msg}`);
  console.error(`art-pack: preflight FAILED with ${issues.length} issue(s) (0 files modified)`);
  process.exit(1);
}

const gameDir = resolveGameDir(target);
const srcDir = path.join(gameDir, 'art-src');
const outDir = path.join(gameDir, 'assets');
const specPath = path.join(srcDir, 'art.json');
const manPath = path.join(outDir, 'manifest.json');
const sheetPath = path.join(srcDir, 'sheet.png');

let spec;
try {
  spec = JSON.parse(fs.readFileSync(specPath, 'utf8'));
} catch (err) {
  failPreflight([`failed to parse art-src/art.json: ${err.message}`]);
}

let manifest = {};
if (fs.existsSync(manPath)) {
  try {
    manifest = JSON.parse(fs.readFileSync(manPath, 'utf8'));
  } catch (err) {
    failPreflight([`failed to parse assets/manifest.json: ${err.message}`]);
  }
}

// 1. Preflight spec items, unique output keys, requested filters, and tile registration before any I/O or Chromium launch.
const preflightIssues = [];
if (!spec || !Array.isArray(spec.items) || spec.items.length === 0) {
  preflightIssues.push('art.json must contain a non-empty "items" array');
}

const byName = new Map();
const byOutKey = new Map();
const knownGroups = new Set();
for (let idx = 0; idx < (spec?.items?.length || 0); idx++) {
  const it = spec.items[idx];
  if (!it || typeof it !== 'object') {
    preflightIssues.push(`art.json items[${idx}] must be an object`);
    continue;
  }
  if (typeof it.name !== 'string' || !it.name.trim() || /[\\/]|\.\./.test(it.name)) {
    preflightIssues.push(`art.json items[${idx}] has invalid name "${it.name}"`);
    continue;
  }
  if (!Number.isInteger(it.w) || it.w <= 0 || !Number.isInteger(it.h) || it.h <= 0) {
    preflightIssues.push(`${it.name}: invalid target dimensions ${it.w}x${it.h}`);
  }
  const outFile = it.name + '.webp';
  const outKey = outFile.toLowerCase();
  if (byName.has(it.name)) {
    preflightIssues.push(`duplicate output key "${it.name}" (${outFile}) in art.json`);
  } else if (byOutKey.has(outKey)) {
    preflightIssues.push(`duplicate output key "${it.name}" conflicts with "${byOutKey.get(outKey)}" (${outFile}) in art.json`);
  } else {
    byName.set(it.name, it);
    byOutKey.set(outKey, it.name);
  }
  if (it.group) knownGroups.add(it.group);
}

if (only) {
  const unknownNames = only.filter((n) => !byName.has(n));
  if (unknownNames.length) {
    const groupHint = unknownNames.some((v) => knownGroups.has(v))
      ? ` (did you mean --group ${unknownNames.join(',')}?)`
      : '';
    preflightIssues.push(`unknown --only item(s): ${unknownNames.join(', ')}${groupHint}`);
  }
}

if (groups) {
  const unknownGroups = groups.filter((g) => !knownGroups.has(g));
  if (unknownGroups.length) {
    const avail = [...knownGroups].sort();
    preflightIssues.push(`unknown --group value(s): ${unknownGroups.join(', ')}${avail.length ? ` (available groups: ${avail.join(', ')})` : ''}`);
  }
}

if (only && groups) {
  for (const name of only) {
    const it = byName.get(name);
    if (it && !groups.includes(it.group)) {
      preflightIssues.push(`filter conflict: --only item "${name}" belongs to group "${it.group || 'none'}", excluded by --group ${groups.join(',')}`);
    }
  }
}

const selected = (spec?.items || []).filter((it) => {
  if (!it || typeof it.name !== 'string') return false;
  if (only && !only.includes(it.name)) return false;
  if (groups && !groups.includes(it.group)) return false;
  return true;
});

if ((only || groups) && selected.length === 0 && preflightIssues.length === 0) {
  preflightIssues.push('0 items matched filter');
}

// Validate tile-spec.json registration math whenever tiles are selected and art-src/tile-spec.json is present.
const tileSpecPath = path.join(srcDir, 'tile-spec.json');
if (fs.existsSync(tileSpecPath) && selected.some((it) => it.group === 'tiles' || /^tile-/.test(it.name))) {
  try {
    const ts = JSON.parse(fs.readFileSync(tileSpecPath, 'utf8'));
    const expBody = ts.tile_size / ts.ortho_scale;
    const expCy = 0.5 + ts.cam_y / ts.ortho_scale;
    if (!Number.isFinite(ts.body) || Math.abs(ts.body - expBody) > 1e-9) {
      preflightIssues.push(`tile-spec.json registration mismatch: body=${ts.body} != tile_size/ortho_scale (${expBody})`);
    }
    if (!Number.isFinite(ts.cy) || Math.abs(ts.cy - expCy) > 1e-9) {
      preflightIssues.push(`tile-spec.json registration mismatch: cy=${ts.cy} != 0.5+cam_y/ortho_scale (${expCy})`);
    }
  } catch (err) {
    preflightIssues.push(`failed to parse art-src/tile-spec.json: ${err.message}`);
  }
}

if (preflightIssues.length) failPreflight(preflightIssues);

function verifyEntryAgainstDisk(it, entry, dirPath, expectedBuf = null) {
  const errs = [];
  if (!entry) return [`missing manifest entry for ${it.name}`];
  const expectedFile = it.name + '.webp';
  if (entry.file !== expectedFile) errs.push(`mismatch ${it.name}: manifest file "${entry.file}" != "${expectedFile}"`);
  if (entry.w !== it.w || entry.h !== it.h) errs.push(`mismatch ${it.name}: manifest ${entry.w}x${entry.h} != art.json ${it.w}x${it.h}`);
  let buf = expectedBuf;
  if (!buf) {
    const diskPath = path.join(dirPath, entry.file);
    if (!fs.existsSync(diskPath)) return [...errs, `missing disk file ${entry.file}`];
    buf = fs.readFileSync(diskPath);
  }
  if (buf.length !== entry.bytes) errs.push(`mismatch ${it.name}: disk ${buf.length} B != manifest ${entry.bytes} B`);
  const dim = webpDimensions(buf);
  if (!dim) errs.push(`invalid ${it.name}: unreadable WebP header`);
  else if (dim.w !== it.w || dim.h !== it.h) errs.push(`mismatch ${it.name}: WebP ${dim.w}x${dim.h} != expected ${it.w}x${it.h}`);
  return errs;
}

if (verify) {
  let errors = 0;
  if (!fs.existsSync(manPath)) {
    console.error(`  missing  manifest.json (${manPath})`);
    process.exit(1);
  }
  let totalBytes = 0;
  for (const it of selected) {
    const errs = verifyEntryAgainstDisk(it, manifest[it.name], outDir);
    if (errs.length) {
      for (const e of errs) console.error(`  ${e}`);
      errors += errs.length;
      continue;
    }
    totalBytes += manifest[it.name].bytes;
  }
  if (!only && !groups) {
    const specNames = new Set(spec.items.map((i) => i.name));
    for (const k of Object.keys(manifest)) {
      if (!specNames.has(k)) { console.error(`  orphan   manifest entry "${k}" not in art.json`); errors++; }
    }
    const diskWebps = fs.readdirSync(outDir).filter((f) => f.endsWith('.webp')).sort();
    const expectedWebps = spec.items.map((i) => i.name + '.webp').sort();
    for (const f of diskWebps) {
      if (!expectedWebps.includes(f)) { console.error(`  orphan   disk file "${f}" not in art.json`); errors++; }
    }
  }
  if (errors) {
    console.error(`art-pack --verify: FAILED with ${errors} issue(s)`);
    process.exit(1);
  }
  const namesList = selected.map((i) => i.name).join(', ');
  const elapsed = (performance.now() - T0).toFixed(0);
  console.log(`  verified ${selected.length} assets [${namesList}], ${(totalBytes / 1024 / 1024).toFixed(2)} MB (exact disk-byte & WebP dimension parity, ${elapsed} ms)`);
  process.exit(0);
}

// 2. Pack preflight: verify every selected input, prebuilt asset, and preserved unselected asset BEFORE touching disk or launching Chromium.
const selectedSet = new Set(selected.map((it) => it.name));
const inputIssues = [];
for (const it of selected) {
  if (it.prebuilt) {
    const destPath = path.join(outDir, it.name + '.webp');
    if (!fs.existsSync(destPath) || !fs.statSync(destPath).isFile()) {
      inputIssues.push(`missing prebuilt asset for ${it.name} (assets/${it.name}.webp not found)`);
      continue;
    }
    const buf = fs.readFileSync(destPath);
    const dim = webpDimensions(buf);
    if (!dim) inputIssues.push(`invalid prebuilt WebP for ${it.name} (assets/${it.name}.webp)`);
    else if (dim.w !== it.w || dim.h !== it.h) inputIssues.push(`prebuilt ${it.name}: WebP ${dim.w}x${dim.h} != art.json ${it.w}x${it.h}`);
  } else {
    if (!it.src) {
      inputIssues.push(`missing src field for ${it.name} in art.json`);
      continue;
    }
    const srcFile = path.join(srcDir, it.src);
    if (!fs.existsSync(srcFile) || !fs.statSync(srcFile).isFile()) {
      inputIssues.push(`missing input for ${it.name} (${it.src})`);
      continue;
    }
    if (fs.statSync(srcFile).size === 0) {
      inputIssues.push(`empty input file for ${it.name} (${it.src})`);
    }
  }
}

for (const it of spec.items) {
  if (selectedSet.has(it.name)) continue;
  const entry = manifest[it.name];
  if (!entry) continue;
  const errs = verifyEntryAgainstDisk(it, entry, outDir);
  for (const e of errs) inputIssues.push(`preserved ${e}`);
}

if (inputIssues.length) failPreflight(inputIssues);

// 3. Stage selected outputs, manifest, and review sheet in a disposable directory inside gameDir.
const MIME = { '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp' };
const stageDir = fs.mkdtempSync(path.join(gameDir, '.art-pack-stage-'));
const stageAssetsDir = path.join(stageDir, 'assets');
const stageBackupDir = path.join(stageDir, 'backup');
fs.mkdirSync(stageAssetsDir, { recursive: true });
fs.mkdirSync(stageBackupDir, { recursive: true });

let browser = null;
const backups = [];
const promotedPaths = [];

function rollbackPromotion() {
  for (let i = backups.length - 1; i >= 0; i--) {
    const b = backups[i];
    try {
      if (b.existed) fs.copyFileSync(b.backupPath, b.destPath);
      else if (fs.existsSync(b.destPath) && fs.statSync(b.destPath).isFile()) fs.rmSync(b.destPath, { force: true });
    } catch (rbErr) {
      console.error(`  rollback-error ${b.label}: ${rbErr.message}`);
    }
  }
}

try {
  const { chromium } = await import('playwright');
  browser = await chromium.launch();
  const page = await browser.newPage();
  await page.setContent('<!doctype html><body></body>');

  const nextManifest = structuredClone(manifest);
  const stagedBuffers = new Map();
  const stagedOutputs = [];
  let changed = 0;

  for (const it of selected) {
    const destPath = path.join(outDir, it.name + '.webp');
    if (it.prebuilt) {
      const buf = fs.readFileSync(destPath);
      const dim = webpDimensions(buf);
      if (!dim || dim.w !== it.w || dim.h !== it.h) {
        throw new Error(`prebuilt ${it.name}: invalid WebP dimensions ${dim ? `${dim.w}x${dim.h}` : 'unreadable'} (expected ${it.w}x${it.h})`);
      }
      nextManifest[it.name] = { file: it.name + '.webp', w: dim.w, h: dim.h, bytes: buf.length };
      changed++;
      console.log(`  prebuilt ${it.name.padEnd(22)} ${dim.w}x${dim.h}  ${(buf.length / 1024).toFixed(1)} KB (preserved)`);
      continue;
    }
    const file = path.join(srcDir, it.src);
    if (!fs.existsSync(file)) throw new Error(`missing input for ${it.name} (${it.src})`);
    const url = `data:${MIME[path.extname(file).toLowerCase()] || 'image/png'};base64,` + fs.readFileSync(file).toString('base64');
    let dataUrl;
    try {
      dataUrl = await page.evaluate(async ({ url, it, q }) => {
        const img = new Image(); img.src = url; await img.decode();
        if (!img.naturalWidth || !img.naturalHeight) throw new Error('decoded image has zero dimensions');
        const [cx, cy, cw, chh] = it.crop || [0, 0, 1, 1];
        const sx = cx * img.naturalWidth, sy = cy * img.naturalHeight, sw = cw * img.naturalWidth, sh = chh * img.naturalHeight;
        let src = document.createElement('canvas'); src.width = Math.max(1, Math.round(sw)); src.height = Math.max(1, Math.round(sh));
        src.getContext('2d').drawImage(img, sx, sy, sw, sh, 0, 0, src.width, src.height);
        if (it.keyWhite) {
          const g = src.getContext('2d'), W = src.width, H = src.height, d = g.getImageData(0, 0, W, H), p = d.data;
          const lim = 255 - it.keyWhite, seen = new Uint8Array(W * H), stack = [];
          const white = (i) => p[i * 4] >= lim && p[i * 4 + 1] >= lim && p[i * 4 + 2] >= lim;
          for (let x = 0; x < W; x++) stack.push(x, (H - 1) * W + x);
          for (let y = 0; y < H; y++) stack.push(y * W, y * W + W - 1);
          while (stack.length) {
            const i = stack.pop(); if (seen[i] || !white(i)) continue; seen[i] = 1;
            const x = i % W, y = (i / W) | 0;
            if (x > 0) stack.push(i - 1); if (x < W - 1) stack.push(i + 1);
            if (y > 0) stack.push(i - W); if (y < H - 1) stack.push(i + W);
          }
          for (let i = 0; i < W * H; i++) {
            if (seen[i]) { p[i * 4 + 3] = 0; continue; }
            const x = i % W, y = (i / W) | 0;
            const edge = (x > 0 && seen[i - 1]) || (x < W - 1 && seen[i + 1]) || (y > 0 && seen[i - W]) || (y < H - 1 && seen[i + W]);
            if (edge) { const m = Math.min(p[i * 4], p[i * 4 + 1], p[i * 4 + 2]); p[i * 4 + 3] = Math.min(255, Math.round((255 - m) * 255 / (255 - lim + 1))); }
          }
          g.putImageData(d, 0, 0);
        }
        if (it.trim) {
          const g = src.getContext('2d'), W = src.width, H = src.height, p = g.getImageData(0, 0, W, H).data;
          let x0 = W, y0 = H, x1 = -1, y1 = -1;
          for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (p[(y * W + x) * 4 + 3] > 8) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
          if (x1 > x0 && y1 > y0) {
            const c = document.createElement('canvas'); c.width = x1 - x0 + 1; c.height = y1 - y0 + 1;
            c.getContext('2d').drawImage(src, -x0, -y0); src = c;
          }
        }
        const W = it.w, H = it.h, fit = it.fit || 'cover';
        const s = fit === 'cover' ? Math.max(W / src.width, H / src.height) : Math.min(W / src.width, H / src.height);
        const targetW = src.width * s;
        while (src.width / 2 >= targetW) {
          const c = document.createElement('canvas'); c.width = Math.ceil(src.width / 2); c.height = Math.ceil(src.height / 2);
          const g = c.getContext('2d'); g.imageSmoothingQuality = 'high'; g.drawImage(src, 0, 0, c.width, c.height); src = c;
        }
        const out = document.createElement('canvas'); out.width = W; out.height = H;
        const g = out.getContext('2d'); g.imageSmoothingQuality = 'high';
        const k = fit === 'cover' ? Math.max(W / src.width, H / src.height) : Math.min(W / src.width, H / src.height);
        const dw = src.width * k, dh = src.height * k;
        g.drawImage(src, (W - dw) / 2, (H - dh) / 2, dw, dh);
        return out.toDataURL('image/webp', q);
      }, { url, it, q: it.quality || spec.quality || 0.82 });
    } catch (encErr) {
      throw new Error(`encode failed for ${it.name} (${it.src}): ${encErr && encErr.message ? encErr.message : encErr}`);
    }
    if (typeof dataUrl !== 'string' || !dataUrl.startsWith('data:image/webp;base64,')) {
      throw new Error(`encode failed for ${it.name} (${it.src}): browser did not return image/webp data`);
    }
    const buf = Buffer.from(dataUrl.slice('data:image/webp;base64,'.length), 'base64');
    const dim = webpDimensions(buf);
    if (!buf.length || !dim || dim.w !== it.w || dim.h !== it.h) {
      throw new Error(`encode failed for ${it.name} (${it.src}): staged WebP invalid (${dim ? `${dim.w}x${dim.h}` : 'unreadable'}, ${buf.length} B)`);
    }
    const stagePath = path.join(stageAssetsDir, it.name + '.webp');
    fs.writeFileSync(stagePath, buf);
    stagedBuffers.set(it.name, buf);
    stagedOutputs.push({ name: it.name, file: it.name + '.webp', stagePath, destPath });
    nextManifest[it.name] = { file: it.name + '.webp', w: it.w, h: it.h, bytes: buf.length };
    changed++;
    console.log(`  staged   ${it.name.padEnd(22)} ${it.w}x${it.h}  ${(buf.length / 1024).toFixed(1)} KB`);
  }

  if (changed === 0) throw new Error('no assets were staged');

  // Drop entries whose items were removed from art.json.
  for (const k of Object.keys(nextManifest)) {
    if (!byName.has(k)) delete nextManifest[k];
  }

  // 4. Validate the complete prospective batch (staged + preserved) BEFORE promoting a single byte.
  const batchErrors = [];
  for (const [name, entry] of Object.entries(nextManifest)) {
    const it = byName.get(name);
    if (!it) { batchErrors.push(`orphan prospective manifest entry "${name}"`); continue; }
    const buf = stagedBuffers.get(name) || null;
    const errs = verifyEntryAgainstDisk(it, entry, outDir, buf);
    for (const e of errs) batchErrors.push(e);
  }
  for (const it of selected) {
    if (!nextManifest[it.name]) batchErrors.push(`selected item "${it.name}" missing from prospective manifest`);
  }
  if (batchErrors.length) throw new Error(`prospective batch validation failed: ${batchErrors.join('; ')}`);

  // Build review contact sheet in staging from the complete prospective asset buffers.
  const sheetNames = Object.keys(nextManifest).sort().filter((n) => stagedBuffers.has(n) || fs.existsSync(path.join(outDir, nextManifest[n].file)));
  let stageSheetPath = null;
  if (sheetNames.length) {
    const cells = sheetNames.map((n) => {
      const buf = stagedBuffers.get(n) || fs.readFileSync(path.join(outDir, nextManifest[n].file));
      return { n, url: 'data:image/webp;base64,' + buf.toString('base64') };
    });
    const sheetB64 = await page.evaluate(async (cells) => {
      const cw = 200, chh = 230, cols = Math.min(6, Math.max(1, cells.length)), rows = Math.ceil(cells.length / cols);
      const c = document.createElement('canvas'); c.width = cols * cw; c.height = Math.max(1, rows) * chh;
      const g = c.getContext('2d');
      for (let y = 0; y < c.height; y += 10) for (let x = 0; x < c.width; x += 10) { g.fillStyle = ((x + y) / 10) % 2 ? '#d8d8d8' : '#f2f2f2'; g.fillRect(x, y, 10, 10); }
      for (let i = 0; i < cells.length; i++) {
        const img = new Image(); img.src = cells[i].url; await img.decode();
        const x = (i % cols) * cw, y = Math.floor(i / cols) * chh, k = Math.min(190 / img.width, 200 / img.height);
        g.drawImage(img, x + (cw - img.width * k) / 2, y + 5 + (200 - img.height * k) / 2, img.width * k, img.height * k);
        g.fillStyle = '#111'; g.font = '13px system-ui'; g.fillText(cells[i].n, x + 6, y + 222);
      }
      return c.toDataURL('image/png').split(',')[1];
    }, cells);
    const sheetBuf = Buffer.from(sheetB64, 'base64');
    if (sheetBuf.length < 32 || !sheetBuf.subarray(0, 8).equals(PNG_MAGIC)) {
      throw new Error('staged contact sheet is not a valid PNG');
    }
    stageSheetPath = path.join(stageDir, 'sheet.png');
    fs.writeFileSync(stageSheetPath, sheetBuf);
  }

  const stageManPath = path.join(stageDir, 'manifest.json');
  fs.writeFileSync(stageManPath, JSON.stringify(nextManifest, null, 1) + '\n');

  await browser.close();
  browser = null;

  // 5. Transactional promotion with backup & automatic rollback on any write or post-check failure.
  fs.mkdirSync(outDir, { recursive: true });
  const plan = [
    ...stagedOutputs.map((o) => ({ stagePath: o.stagePath, destPath: o.destPath, label: 'assets/' + o.file })),
    { stagePath: stageManPath, destPath: manPath, label: 'assets/manifest.json' },
  ];
  if (stageSheetPath) plan.push({ stagePath: stageSheetPath, destPath: sheetPath, label: 'art-src/sheet.png' });

  for (let i = 0; i < plan.length; i++) {
    const step = plan[i];
    const existed = fs.existsSync(step.destPath) && fs.statSync(step.destPath).isFile();
    const backupPath = path.join(stageBackupDir, `${i}-${path.basename(step.destPath)}`);
    if (existed) fs.copyFileSync(step.destPath, backupPath);
    backups.push({ destPath: step.destPath, existed, backupPath, label: step.label });
  }

  try {
    for (const step of plan) {
      fs.copyFileSync(step.stagePath, step.destPath);
      promotedPaths.push(step.label);
    }
    // Final post-promotion disk parity check across the complete manifest
    const diskManifest = JSON.parse(fs.readFileSync(manPath, 'utf8'));
    for (const [name, entry] of Object.entries(diskManifest)) {
      const it = byName.get(name);
      if (!it) throw new Error(`post-promotion orphan entry "${name}"`);
      const errs = verifyEntryAgainstDisk(it, entry, outDir);
      if (errs.length) throw new Error(`post-promotion verify failed: ${errs.join('; ')}`);
    }
  } catch (promoErr) {
    rollbackPromotion();
    throw new Error(`promotion failed and rolled back (${promotedPaths.length} file(s) restored): ${promoErr.message}`);
  }

  const total = Object.values(nextManifest).reduce((a, m) => a + m.bytes, 0);
  const selectedNames = selected.map((i) => i.name).join(', ');
  const elapsed = (performance.now() - T0).toFixed(0);
  console.log(`  packed   ${stagedOutputs.length} updated, ${selected.length - stagedOutputs.length} preserved [${selectedNames}]`);
  console.log(`  total    ${Object.keys(nextManifest).length} assets, ${(total / 1024 / 1024).toFixed(2)} MB (${elapsed} ms)`);
} catch (err) {
  console.error(`art-pack: FAILED — ${err && err.message ? err.message : err}`);
  process.exitCode = 1;
} finally {
  if (browser) { try { await browser.close(); } catch {} }
  try { fs.rmSync(stageDir, { recursive: true, force: true }); } catch {}
}
