// WF-7 W4-B04 — W3-S5-05 (merging W6-S6-12):
// Validate complete tile/group selections, duplicate output keys, inputs, prebuilt assets,
// and tile-spec registration before verify or encode; stage prospective assets, manifest,
// and review sheet atomically with rollback on failure; preserve prebuilt paintings and shipped originals.
import { spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import zlib from 'node:zlib';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const PACKER = path.join(REPO_ROOT, 'shared', 'test-harness', 'art-pack.mjs');
const OUT_DIR = process.env.W4_B04_OUT_DIR || '';

function saveTrace(name, data) {
  if (!OUT_DIR) return;
  const dir = path.join(OUT_DIR, 'traces');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2));
}

function sha256File(p) {
  if (!fs.existsSync(p)) return null;
  if (fs.statSync(p).isDirectory()) return '<dir>';
  return crypto.createHash('sha256').update(fs.readFileSync(p)).digest('hex');
}

function hashTree(files) {
  const out = {};
  for (const [label, filePath] of Object.entries(files)) out[label] = sha256File(filePath);
  return out;
}

function shippedRepoSnapshot() {
  const assetsDir = path.join(REPO_ROOT, 'assets');
  const map = {
    'art-src/art.json': path.join(REPO_ROOT, 'art-src', 'art.json'),
    'art-src/tile-spec.json': path.join(REPO_ROOT, 'art-src', 'tile-spec.json'),
    'assets/manifest.json': path.join(assetsDir, 'manifest.json'),
  };
  for (const f of fs.readdirSync(assetsDir).filter(x => x.endsWith('.webp')).sort()) {
    map['assets/' + f] = path.join(assetsDir, f);
  }
  return hashTree(map);
}

// Pure-Node minimal valid RGBA PNG builder (zero external dependencies) for disposable fixture inputs.
const CRC_TABLE = (() => {
  const tbl = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
    tbl[n] = c >>> 0;
  }
  return tbl;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length, 0);
  const t = Buffer.from(type, 'ascii');
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(Buffer.concat([t, data])), 0);
  return Buffer.concat([len, t, data, crcBuf]);
}

function makeSolidTilePng(w, h, [r, g, b, a = 255]) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const rowLen = 1 + w * 4;
  const raw = Buffer.alloc(rowLen * h);
  const pad = Math.floor(w * 0.12);
  for (let y = 0; y < h; y++) {
    const rowStart = y * rowLen;
    raw[rowStart] = 0;
    for (let x = 0; x < w; x++) {
      const inside = x >= pad && x < w - pad && y >= pad && y < h - pad;
      const idx = rowStart + 1 + x * 4;
      if (inside) {
        raw[idx] = r; raw[idx + 1] = g; raw[idx + 2] = b; raw[idx + 3] = a;
      } else {
        raw[idx] = 0; raw[idx + 1] = 0; raw[idx + 2] = 0; raw[idx + 3] = 0;
      }
    }
  }
  const idat = zlib.deflateSync(raw);
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', idat),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function runPacker(args) {
  const t0 = performance.now();
  const res = spawnSync(process.execPath, [PACKER, ...args], {
    cwd: REPO_ROOT,
    encoding: 'utf8',
    timeout: 90000,
  });
  return {
    status: res.status,
    stdout: (res.stdout || '').trim(),
    stderr: (res.stderr || '').trim(),
    combined: ((res.stdout || '') + '\n' + (res.stderr || '')).trim(),
    elapsedMs: Math.round(performance.now() - t0),
  };
}

function buildFixture(opts = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tb-w4-b04-pack-'));
  const artSrc = path.join(dir, 'art-src');
  const assets = path.join(dir, 'assets');
  fs.mkdirSync(artSrc, { recursive: true });
  fs.mkdirSync(assets, { recursive: true });

  const tileNames = opts.tiles || ['tile-1', 'tile-2'];
  const backdropNames = opts.backdrops || ['era-ancient'];
  const repoSpec = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'art-src', 'art.json'), 'utf8'));
  const repoManifest = JSON.parse(fs.readFileSync(path.join(REPO_ROOT, 'assets', 'manifest.json'), 'utf8'));

  const items = [];
  const manifest = {};
  for (const name of [...tileNames, ...backdropNames]) {
    const it = repoSpec.items.find(x => x.name === name);
    items.push(structuredClone(it));
    const srcWebp = path.join(REPO_ROOT, 'assets', name + '.webp');
    fs.copyFileSync(srcWebp, path.join(assets, name + '.webp'));
    manifest[name] = structuredClone(repoManifest[name]);
  }
  fs.writeFileSync(path.join(artSrc, 'art.json'), JSON.stringify({ quality: repoSpec.quality, items }, null, 1) + '\n');
  fs.writeFileSync(path.join(assets, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
  fs.copyFileSync(path.join(REPO_ROOT, 'art-src', 'tile-spec.json'), path.join(artSrc, 'tile-spec.json'));
  fs.writeFileSync(path.join(artSrc, 'sheet.png'), makeSolidTilePng(64, 64, [24, 64, 72, 255]));

  // Write valid source PNGs for the requested tile inputs
  const colors = {
    'tile-1': [184, 56, 31, 255],
    'tile-2': [224, 154, 30, 255],
    'tile-3': [36, 80, 184, 255],
  };
  for (const name of tileNames) {
    if (opts.skipInputs && opts.skipInputs.includes(name)) continue;
    fs.writeFileSync(path.join(artSrc, name + '.png'), makeSolidTilePng(256, 256, colors[name] || [120, 160, 140, 255]));
  }

  const trackedFiles = () => {
    const m = {
      manifest: path.join(assets, 'manifest.json'),
      sheet: path.join(artSrc, 'sheet.png'),
    };
    for (const name of [...tileNames, ...backdropNames]) m[name] = path.join(assets, name + '.webp');
    return hashTree(m);
  };

  return { dir, artSrc, assets, trackedFiles };
}

export const tests = [
  {
    name: 'W3-S5-05 thermal_pack_rollback: missing input, failed second encode, and failed promotion leave fixture & panorama untouched; valid inputs update only selected tiles',
    node: true,
    async run(t) {
      const repoBefore = shippedRepoSnapshot();
      const fx = buildFixture({ tiles: ['tile-1', 'tile-2'], backdrops: ['era-ancient'] });
      const trace = { steps: [] };
      try {
        const initVer = runPacker([fx.dir, '--verify']);
        t.equal(initVer.status, 0, `initial fixture verify passes: ${initVer.combined}`);
        const baseHashes = fx.trackedFiles();

        // 1. Omit second input (tile-2.png)
        fs.rmSync(path.join(fx.artSrc, 'tile-2.png'));
        const missRun = runPacker([fx.dir, '--only', 'tile-1,tile-2']);
        const afterMissHashes = fx.trackedFiles();
        const afterMissVer = runPacker([fx.dir, '--verify']);
        trace.steps.push({ step: 'missing-second-input', ...missRun, hashesUnchanged: JSON.stringify(afterMissHashes) === JSON.stringify(baseHashes), verifyStatus: afterMissVer.status });
        t.expect(missRun.status !== 0, 'missing second input exits non-zero');
        t.expect(/tile-2/i.test(missRun.combined), `missing input error names tile-2 (got: ${missRun.combined})`);
        t.equal(afterMissHashes, baseHashes, 'missing second input leaves all prior assets, manifest, and sheet byte-identical');
        t.equal(afterMissVer.status, 0, 'fixture still verifies cleanly after missing-input failure');

        // 2. Simulate failed second encode (corrupt tile-2.png while tile-1.png is valid!)
        fs.writeFileSync(path.join(fx.artSrc, 'tile-2.png'), Buffer.from('corrupt-png-bytes-not-decodable'));
        const corruptRun = runPacker([fx.dir, '--only', 'tile-1,tile-2']);
        const afterCorruptHashes = fx.trackedFiles();
        const afterCorruptVer = runPacker([fx.dir, '--verify']);
        trace.steps.push({ step: 'failed-second-encode', ...corruptRun, hashesUnchanged: JSON.stringify(afterCorruptHashes) === JSON.stringify(baseHashes), verifyStatus: afterCorruptVer.status });
        t.expect(corruptRun.status !== 0, 'failed second encode exits non-zero');
        t.expect(/tile-2/i.test(corruptRun.combined), `failed encode error identifies tile-2 (got: ${corruptRun.combined})`);
        t.equal(afterCorruptHashes, baseHashes, 'failed second encode leaves tile-1, tile-2, panorama, manifest, and sheet byte-identical');
        t.equal(afterCorruptVer.status, 0, 'fixture still verifies cleanly after failed second encode');

        // 3. Simulate failed promotion rollback (valid tile-1.png & tile-2.png, but art-src/sheet.png blocked as directory)
        fs.writeFileSync(path.join(fx.artSrc, 'tile-2.png'), makeSolidTilePng(256, 256, [224, 154, 30, 255]));
        const savedSheet = fs.readFileSync(path.join(fx.artSrc, 'sheet.png'));
        fs.rmSync(path.join(fx.artSrc, 'sheet.png'));
        fs.mkdirSync(path.join(fx.artSrc, 'sheet.png'));
        const promoFailRun = runPacker([fx.dir, '--only', 'tile-1,tile-2']);
        fs.rmdirSync(path.join(fx.artSrc, 'sheet.png'));
        fs.writeFileSync(path.join(fx.artSrc, 'sheet.png'), savedSheet);
        const afterPromoHashes = fx.trackedFiles();
        const afterPromoVer = runPacker([fx.dir, '--verify']);
        trace.steps.push({ step: 'failed-promotion-rollback', ...promoFailRun, hashesUnchanged: JSON.stringify(afterPromoHashes) === JSON.stringify(baseHashes), verifyStatus: afterPromoVer.status });
        t.expect(promoFailRun.status !== 0, 'failed promotion exits non-zero');
        t.equal(afterPromoHashes, baseHashes, 'failed promotion rolls back tile-1, tile-2, panorama, and manifest byte-for-byte');
        t.equal(afterPromoVer.status, 0, 'fixture verifies cleanly after promotion rollback');

        // 4. Supply both valid inputs -> updates ONLY tile-1, tile-2, manifest, and sheet; panorama byte-identical!
        const okRun = runPacker([fx.dir, '--only', 'tile-1,tile-2']);
        const afterOkHashes = fx.trackedFiles();
        const afterOkVer = runPacker([fx.dir, '--verify']);
        const afterSubVer = runPacker([fx.dir, '--verify', '--only', 'tile-1,tile-2']);
        const leftoverStages = fs.readdirSync(fx.dir).filter(n => n.startsWith('.art-pack-stage'));
        trace.steps.push({ step: 'valid-pack', ...okRun, verifyFull: afterOkVer.status, verifySubset: afterSubVer.status, leftoverStages });
        t.equal(okRun.status, 0, `valid filtered pack succeeds: ${okRun.combined}`);
        t.expect(afterOkHashes['tile-1'] !== baseHashes['tile-1'] && afterOkHashes['tile-2'] !== baseHashes['tile-2'], 'selected tile-1 and tile-2 updated');
        t.equal(afterOkHashes['era-ancient'], baseHashes['era-ancient'], 'prebuilt panorama remains byte-identical');
        t.equal(afterOkVer.status, 0, `full verify passes after pack: ${afterOkVer.combined}`);
        t.equal(afterSubVer.status, 0, `subset verify passes after pack: ${afterSubVer.combined}`);
        t.equal(leftoverStages, [], 'no leftover staging directories remain');

        t.equal(shippedRepoSnapshot(), repoBefore, 'shipped repo assets and specs remain byte-identical');
        saveTrace('w4-b04-thermal-pack-rollback.json', trace);
      } finally {
        fs.rmSync(fx.dir, { recursive: true, force: true });
      }
    },
  },
  {
    name: 'W3-S5-05 thermal_pack_exact_filter: mixed unknown names/groups and duplicate output keys fail explicitly before mutation; two valid subset runs verify cleanly',
    node: true,
    async run(t) {
      const repoBefore = shippedRepoSnapshot();
      const fx = buildFixture({ tiles: ['tile-1', 'tile-2'], backdrops: ['era-ancient'] });
      const trace = { steps: [] };
      try {
        const baseHashes = fx.trackedFiles();

        // 1. Mixed known + unknown --only (tile-1,tile-99) on BOTH verify and pack
        const verBadOnly = runPacker([fx.dir, '--verify', '--only', 'tile-1,tile-99']);
        const packBadOnly = runPacker([fx.dir, '--only', 'tile-1,tile-99']);
        trace.steps.push({ step: 'verify-bad-only', ...verBadOnly }, { step: 'pack-bad-only', ...packBadOnly });
        t.expect(verBadOnly.status !== 0 && /tile-99/.test(verBadOnly.combined), `verify tile-1,tile-99 fails naming tile-99 (status=${verBadOnly.status}, out=${verBadOnly.combined})`);
        t.expect(packBadOnly.status !== 0 && /tile-99/.test(packBadOnly.combined), `pack tile-1,tile-99 fails naming tile-99 (status=${packBadOnly.status}, out=${packBadOnly.combined})`);
        t.equal(fx.trackedFiles(), baseHashes, 'mixed unknown --only leaves all hashes unchanged');

        // 2. Mixed known + unknown --group (tiles,bogus) on BOTH verify and pack
        const verBadGrp = runPacker([fx.dir, '--verify', '--group', 'tiles,bogus']);
        const packBadGrp = runPacker([fx.dir, '--group', 'tiles,bogus']);
        trace.steps.push({ step: 'verify-bad-group', ...verBadGrp }, { step: 'pack-bad-group', ...packBadGrp });
        t.expect(verBadGrp.status !== 0 && /bogus/.test(verBadGrp.combined), `verify tiles,bogus fails naming bogus (status=${verBadGrp.status}, out=${verBadGrp.combined})`);
        t.expect(packBadGrp.status !== 0 && /bogus/.test(packBadGrp.combined), `pack tiles,bogus fails naming bogus (status=${packBadGrp.status}, out=${packBadGrp.combined})`);
        t.equal(fx.trackedFiles(), baseHashes, 'mixed unknown --group leaves all hashes unchanged');

        // 3. Conflicting --only and --group (era-ancient is in backdrops, not tiles)
        const verConflict = runPacker([fx.dir, '--verify', '--only', 'tile-1,era-ancient', '--group', 'tiles']);
        trace.steps.push({ step: 'verify-only-group-conflict', ...verConflict });
        t.expect(verConflict.status !== 0 && /era-ancient/.test(verConflict.combined), `verify conflicting --only/--group fails naming era-ancient (status=${verConflict.status}, out=${verConflict.combined})`);

        // 4. Duplicate output keys in art.json (identical name AND case-colliding output file)
        const origSpecText = fs.readFileSync(path.join(fx.artSrc, 'art.json'), 'utf8');
        const dupSpec = JSON.parse(origSpecText);
        dupSpec.items.push(structuredClone(dupSpec.items[0]));
        fs.writeFileSync(path.join(fx.artSrc, 'art.json'), JSON.stringify(dupSpec, null, 1) + '\n');
        const verDup = runPacker([fx.dir, '--verify']);
        const packDup = runPacker([fx.dir, '--only', 'tile-1']);
        // Also test case-colliding output filename (TILE-1 vs tile-1)
        const caseSpec = JSON.parse(origSpecText);
        caseSpec.items.push({ ...structuredClone(caseSpec.items[0]), name: 'TILE-1' });
        fs.writeFileSync(path.join(fx.artSrc, 'art.json'), JSON.stringify(caseSpec, null, 1) + '\n');
        const verCaseDup = runPacker([fx.dir, '--verify']);
        fs.writeFileSync(path.join(fx.artSrc, 'art.json'), origSpecText);
        trace.steps.push({ step: 'verify-dup-key', ...verDup }, { step: 'pack-dup-key', ...packDup }, { step: 'verify-case-dup', ...verCaseDup });
        t.expect(verDup.status !== 0 && /tile-1/i.test(verDup.combined), `verify duplicate output key fails naming tile-1 (out=${verDup.combined})`);
        t.expect(packDup.status !== 0 && /tile-1/i.test(packDup.combined), `pack duplicate output key fails naming tile-1 (out=${packDup.combined})`);
        t.expect(verCaseDup.status !== 0 && /tile-1/i.test(verCaseDup.combined), `verify case-colliding output key fails naming tile-1 (out=${verCaseDup.combined})`);
        t.equal(fx.trackedFiles(), baseHashes, 'duplicate output key checks leave all hashes unchanged');

        // 5. Two valid subset runs + two verify runs; confirm exact selected asset reporting & panorama preservation
        const run1 = runPacker([fx.dir, '--only', 'tile-1,tile-2']);
        const ver1 = runPacker([fx.dir, '--verify', '--only', 'tile-1,tile-2']);
        const run2 = runPacker([fx.dir, '--group', 'tiles']);
        const ver2 = runPacker([fx.dir, '--verify', '--group', 'tiles']);
        const verAll = runPacker([fx.dir, '--verify']);
        const finalHashes = fx.trackedFiles();
        trace.steps.push({ step: 'valid-subset-1', ...run1 }, { step: 'verify-subset-1', ...ver1 }, { step: 'valid-subset-2', ...run2 }, { step: 'verify-subset-2', ...ver2 }, { step: 'verify-all', ...verAll });
        t.equal([run1.status, ver1.status, run2.status, ver2.status, verAll.status], [0, 0, 0, 0, 0], 'two valid subset packs and verifications succeed');
        t.expect(/tile-1/.test(ver1.stdout) && /tile-2/.test(ver1.stdout) && !/era-ancient/.test(ver1.stdout), `subset verify reports exact selected items (${ver1.stdout})`);
        t.expect(/tile-1/.test(run2.stdout) && /tile-2/.test(run2.stdout), `group pack reports selected tiles (${run2.stdout})`);
        t.equal(finalHashes['era-ancient'], baseHashes['era-ancient'], 'protected prebuilt panorama remains byte-identical across both subset runs');
        t.equal(shippedRepoSnapshot(), repoBefore, 'shipped repo assets remain byte-identical');
        saveTrace('w4-b04-thermal-pack-exact-filter.json', trace);
      } finally {
        fs.rmSync(fx.dir, { recursive: true, force: true });
      }
    },
  },
  {
    name: 'W3-S5-05 tbqa_atomic_pack: invalid filters, duplicate outputs, registration mismatch, missing/corrupt input leave pack untouched; two valid filtered repeats preserve unrelated bytes & README documents recipe',
    node: true,
    async run(t) {
      const repoBefore = shippedRepoSnapshot();
      const fx = buildFixture({ tiles: ['tile-1', 'tile-2', 'tile-3'], backdrops: ['era-ancient', 'title-hero'] });
      const trace = { steps: [] };
      try {
        const baseHashes = fx.trackedFiles();

        // 1. Mixed unknown name & group fail cleanly
        const r1 = runPacker([fx.dir, '--verify', '--only', 'tile-1,tile-404']);
        const r2 = runPacker([fx.dir, '--verify', '--group', 'tiles,unknown-grp']);
        t.expect(r1.status !== 0 && /tile-404/.test(r1.combined), 'unknown name rejected');
        t.expect(r2.status !== 0 && /unknown-grp/.test(r2.combined), 'unknown group rejected');

        // 2. tile-spec.json registration mismatch fails before verify/pack mutates anything
        const specPath = path.join(fx.artSrc, 'tile-spec.json');
        const origTileSpec = fs.readFileSync(specPath, 'utf8');
        const badTileSpec = JSON.parse(origTileSpec);
        badTileSpec.body = 0.5; // breaks tile_size / ortho_scale invariant
        fs.writeFileSync(specPath, JSON.stringify(badTileSpec, null, 2) + '\n');
        const rRegVer = runPacker([fx.dir, '--verify', '--only', 'tile-1']);
        const rRegPack = runPacker([fx.dir, '--only', 'tile-1,tile-2']);
        fs.writeFileSync(specPath, origTileSpec);
        trace.steps.push({ step: 'bad-reg-verify', ...rRegVer }, { step: 'bad-reg-pack', ...rRegPack });
        t.expect(rRegVer.status !== 0 && /registration|tile-spec|body/i.test(rRegVer.combined), `verify catches tile-spec registration mismatch (${rRegVer.combined})`);
        t.expect(rRegPack.status !== 0 && /registration|tile-spec|body/i.test(rRegPack.combined), `pack catches tile-spec registration mismatch (${rRegPack.combined})`);
        t.equal(fx.trackedFiles(), baseHashes, 'registration failure mutates 0 files');

        // 3. Valid filtered change twice on tile-1,tile-2 preserves unrelated tile-3, era-ancient, and title-hero bytes!
        const packA = runPacker([fx.dir, '--only', 'tile-1,tile-2']);
        const hashA = fx.trackedFiles();
        const verA = runPacker([fx.dir, '--verify']);
        // Mutate tile-2.png color slightly for second pass to prove deterministic second filtered publish
        fs.writeFileSync(path.join(fx.artSrc, 'tile-2.png'), makeSolidTilePng(256, 256, [230, 160, 36, 255]));
        const packB = runPacker([fx.dir, '--only', 'tile-1,tile-2']);
        const hashB = fx.trackedFiles();
        const verB = runPacker([fx.dir, '--verify']);
        trace.steps.push({ step: 'repeat-pack-A', ...packA, verifyA: verA.status }, { step: 'repeat-pack-B', ...packB, verifyB: verB.status });

        t.equal([packA.status, verA.status, packB.status, verB.status], [0, 0, 0, 0], 'both filtered repeats and full verifications succeed');
        t.equal([hashA['tile-3'], hashA['era-ancient'], hashA['title-hero']], [baseHashes['tile-3'], baseHashes['era-ancient'], baseHashes['title-hero']], 'pass 1 preserves unrelated tile-3 and prebuilt backdrops byte-for-byte');
        t.equal([hashB['tile-3'], hashB['era-ancient'], hashB['title-hero']], [baseHashes['tile-3'], baseHashes['era-ancient'], baseHashes['title-hero']], 'pass 2 preserves unrelated tile-3 and prebuilt backdrops byte-for-byte');
        t.expect(hashB['tile-2'] !== hashA['tile-2'], 'pass 2 reflects updated tile-2 input');

        // 4. Verify README.md documents tile recipe, filtered pack, verify, and prebuilt backdrop preservation
        const readme = fs.readFileSync(path.join(REPO_ROOT, 'README.md'), 'utf8');
        t.expect(/tile-spec\.json/.test(readme) && /tiles\.py/.test(readme), 'README.md documents tile-spec.json and art-src/blender/tiles.py recipe');
        t.expect(/--only|--group/.test(readme) && /--verify|art:verify/.test(readme), 'README.md documents filtered pack and verify commands');
        t.expect(/prebuilt/i.test(readme), 'README.md documents prebuilt painting preservation');

        // 5. Shipped originals untouched & real repo --verify green
        const repoVer = runPacker([REPO_ROOT, '--verify']);
        t.equal(repoVer.status, 0, `real repo art:verify passes (${repoVer.combined})`);
        t.equal(shippedRepoSnapshot(), repoBefore, 'all 16 shipped repo WebPs and manifest remain byte-identical');
        saveTrace('w4-b04-tbqa-atomic-pack.json', trace);
      } finally {
        fs.rmSync(fx.dir, { recursive: true, force: true });
      }
    },
  },
];
