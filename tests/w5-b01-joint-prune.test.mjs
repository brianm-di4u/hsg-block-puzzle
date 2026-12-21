// WF-7 W5-B01 — W6-S3-06: jointlyPlaceable() prunes non-clearing branches on !allFit trays
// before decrementing its 1,500-node budget, returning exact false on sparse-blocker boards
// without budget false positives while matching an exhaustive zero-budget oracle.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadRules } from '../tools/rules-node.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(HERE, '..');
const R = loadRules(path.join(REPO_ROOT, 'index.html'));

function emptyBoard() { return new Array(81).fill(0); }

function maxGroupFill(b) {
  let m = 0;
  for (let i = 0; i < 9; i++) {
    let rc = 0, cc = 0, bc = 0;
    const br = Math.floor(i / 3) * 3, bc0 = (i % 3) * 3;
    for (let k = 0; k < 9; k++) {
      if (b[i * 9 + k]) rc++;
      if (b[k * 9 + i]) cc++;
      if (b[(br + Math.floor(k / 3)) * 9 + bc0 + (k % 3)]) bc++;
    }
    if (rc > m) m = rc;
    if (cc > m) m = cc;
    if (bc > m) m = bc;
  }
  return m;
}

// Exhaustive zero-budget reference oracle for 2- and 3-piece trays.
function oracleJointlyPlaceable(board, ids) {
  const go = (b, left) => {
    if (!left.length) return true;
    if (left.length === 1) return R.fitsAnywhere(b, left[0]);
    for (let i = 0; i < left.length; i++) {
      if (left.indexOf(left[i]) < i) continue;
      const p = R.PIECES[left[i]], rest = left.filter((_, j) => j !== i);
      for (let r = 0; r <= 9 - p.h; r++) for (let c = 0; c <= 9 - p.wd; c++) {
        if (!R.canPlace(b, p.id, r, c)) continue;
        const nb = b.slice();
        for (const [dr, dc] of p.cells) nb[(r + dr) * 9 + c + dc] = 1;
        for (const gr of R.findClears(nb)) for (const x of gr.cells) nb[x] = 0;
        if (go(nb, rest)) return true;
      }
    }
    return false;
  };
  return go(board, ids);
}

export const tests = [
  {
    name: 'W6-S3-06 (w6_s3_06_sparse_blocker_exact_false): jointlyPlaceable returns exact false on 65-empty-cell sparse-blocker trays without hitting budget cap',
    node: true,
    async run(t) {
      // 1. 65-empty-cell 16-blocker grid with no row/col/box >= 6 occupied cells (maxFill = 4)
      const grid16 = emptyBoard();
      for (const r of [1, 3, 5, 7]) for (const c of [1, 3, 5, 7]) grid16[r * 9 + c] = 1;
      t.equal(grid16.filter(v => !v).length, 65, 'grid16 has 65 empty cells');
      t.expect(maxGroupFill(grid16) < 6, 'grid16 has maxGroupFill < 6 (' + maxGroupFill(grid16) + ')');
      t.equal(R.fitsAnywhere(grid16, 'o9'), false, 'grid16 blocks all 3x3 o9 placements');
      t.equal(R.jointlyPlaceable(grid16, ['o9', 'i2h', 'o1']), false, 'grid16 [o9,i2h,o1] returns exact false');

      // 2. 65-empty-cell sparse-blocker board with 9 dots + 7 row-0 tiles (non-adjacent gaps at cols 3 & 6):
      //    o9 cannot fit; i2h + o1 cannot clear row 0 (gaps non-adjacent) or any col/box.
      //    Unfixed jointlyPlaceable burns its 1,500-node budget on non-clearing branches and falsely returns true.
      const row7Sparse = emptyBoard();
      for (const r of [1, 4, 7]) for (const c of [1, 4, 7]) row7Sparse[r * 9 + c] = 1;
      for (const c of [0, 1, 2, 4, 5, 7, 8]) row7Sparse[c] = 1;
      t.equal(row7Sparse.filter(v => !v).length, 65, 'row7Sparse has 65 empty cells');
      t.equal(R.findClears(row7Sparse).length, 0, 'row7Sparse has 0 pre-clears');
      t.equal(R.fitsAnywhere(row7Sparse, 'o9'), false, 'row7Sparse blocks o9');
      t.equal(oracleJointlyPlaceable(row7Sparse, ['o9', 'i2h', 'o1']), false, 'oracle confirms row7Sparse [o9,i2h,o1] is unsolvable');
      t.equal(R.jointlyPlaceable(row7Sparse, ['o9', 'i2h', 'o1']), false, 'jointlyPlaceable returns exact false on row7Sparse [o9,i2h,o1] without budget overflow');

      // 3. 65-empty-cell sparse-blocker board with 9 dots + 7 col-0 tiles (non-adjacent gaps at rows 1 & 4):
      //    i2h is horizontal and cannot clear col 0 with o1; unfixed jointlyPlaceable overflows budget and returns true.
      const col7Sparse = emptyBoard();
      for (const r of [1, 4, 7]) for (const c of [1, 4, 7]) col7Sparse[r * 9 + c] = 1;
      for (const r of [0, 2, 3, 5, 6, 7, 8]) col7Sparse[r * 9] = 1;
      t.equal(col7Sparse.filter(v => !v).length, 65, 'col7Sparse has 65 empty cells');
      t.equal(R.fitsAnywhere(col7Sparse, 'o9'), false, 'col7Sparse blocks o9');
      t.equal(oracleJointlyPlaceable(col7Sparse, ['o9', 'i2h', 'o1']), false, 'oracle confirms col7Sparse [o9,i2h,o1] is unsolvable');
      t.equal(R.jointlyPlaceable(col7Sparse, ['o9', 'i2h', 'o1']), false, 'jointlyPlaceable returns exact false on col7Sparse [o9,i2h,o1] without budget overflow');

      // 4. Positive controls: solvable !allFit boards where clearing opens room for o9 still return true.
      // 4a. 2-piece cooperative clear (i2h + o1 fill row 1 to open top-left 3x3 for o9)
      const coopRow = emptyBoard();
      for (const r of [1, 4, 7]) for (const c of [1, 4, 7]) coopRow[r * 9 + c] = 1;
      for (const c of [0, 4, 5, 6, 8]) coopRow[1 * 9 + c] = 1; // row 1 occupied at 0,1,4,5,6,7,8 -> gaps at (1,2),(1,3) [i2h] andWait: row 1 has 7 tiles -> gaps (1,2)&(1,3) cleared by i2h! Make 6 tiles: open (1,0),(1,2),(1,3)
      coopRow[1 * 9 + 0] = 0; // row 1 occupied at 1,4,5,6,7,8 (6 tiles); o1@(1,0) + i2h@(1,2) clear row 1 -> frees top-left 3x3 for o9!
      t.equal(R.fitsAnywhere(coopRow, 'o9'), false, 'coopRow starts with o9 blocked');
      t.equal(oracleJointlyPlaceable(coopRow, ['o9', 'i2h', 'o1']), true, 'oracle confirms coopRow is solvable');
      t.equal(R.jointlyPlaceable(coopRow, ['o9', 'i2h', 'o1']), true, 'jointlyPlaceable returns true when i2h + o1 cooperatively clear row 1 for o9');

      // 4b. Single-piece clear (o1 alone clears row 1 while i2h sits elsewhere, opening room for o9)
      const soloClear = emptyBoard();
      for (const r of [1, 4, 7]) for (const c of [1, 4, 7]) soloClear[r * 9 + c] = 1;
      for (let c = 0; c < 8; c++) soloClear[1 * 9 + c] = 1; // row 1 has 8 tiles, o1@(1,8) clears row 1 -> frees o9
      t.equal(R.fitsAnywhere(soloClear, 'o9'), false, 'soloClear starts with o9 blocked');
      t.equal(R.jointlyPlaceable(soloClear, ['o9', 'i2h', 'o1']), true, 'jointlyPlaceable returns true when o1 alone clears row 1 for o9');

      // 4c. Chained 2-blocked rescue: [o4 (blocked), i4h (blocked), o1 (fits)] where o1 clears row 0 freeing both o4 and i4h
      const chainSimple = emptyBoard();
      for (let i = 0; i < 81; i++) if ((Math.floor(i / 9) + (i % 9)) % 2 === 0) chainSimple[i] = 1;
      for (let c = 1; c < 9; c++) chainSimple[c] = 1;
      chainSimple[0] = 0; // row 0 cols 1..8 filled, (0,0)=0 -> 0 pre-clears, o1@(0,0) clears row 0
      chainSimple[1 * 9 + 1] = 0; // (1,0..2) empty (width 3 only, so i4h cannot fit; (0,1)=1 so o4 cannot fit)
      t.equal(R.findClears(chainSimple).length, 0, 'chainSimple has 0 pre-clears');
      t.equal(R.fitsAnywhere(chainSimple, 'o4'), false, 'chainSimple starts with o4 blocked');
      t.equal(R.fitsAnywhere(chainSimple, 'i4h'), false, 'chainSimple starts with i4h blocked');
      t.equal(R.jointlyPlaceable(chainSimple, ['o4', 'i4h', 'o1']), true, 'jointlyPlaceable finds single-piece clear freeing two blocked pieces');
    },
  },
];
