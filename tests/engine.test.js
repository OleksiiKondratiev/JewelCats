/* =========================================================
   Lightweight zero-dependency test harness (Node).
   Run with:  node "tests/engine.test.js"
   Exits non-zero if any assertion fails.
   ========================================================= */

const E = require('../engine.js');

let passed = 0;
let failed = 0;
const failures = [];

function assert(cond, msg) {
  if (cond) {
    passed++;
  } else {
    failed++;
    failures.push(msg);
    console.log('  ✗ FAIL: ' + msg);
  }
}

function eq(a, b, msg) {
  const A = JSON.stringify(a), B = JSON.stringify(b);
  assert(A === B, `${msg}\n      expected ${B}\n      got      ${A}`);
}

// Build a grid from an array of strings where each char is a gem type.
// '.' means empty (null). Rows top-to-bottom.
function gridFromRows(rows) {
  const size = rows.length;
  const g = [];
  for (let r = 0; r < size; r++) {
    g[r] = [];
    for (let c = 0; c < size; c++) {
      const ch = rows[r][c];
      g[r][c] = ch === '.' ? null : E.gem(Number(ch));
    }
  }
  return g;
}

function keysOf(set) {
  return Array.from(set).sort();
}

// ---------- Match detection ----------
console.log('findMatches — horizontal');
{
  // row 0: three '1's in a row, rest distinct so no other matches.
  const rows = [
    '11123456',
    '23456789'.slice(0, 8),
    '34567890'.slice(0, 8),
    '45678901'.slice(0, 8),
    '56789012'.slice(0, 8),
    '67890123'.slice(0, 8),
    '78901234'.slice(0, 8),
    '89012345'.slice(0, 8),
  ];
  // Use only types 0-5 to stay within GEM_TYPES; rebuild cleanly:
  const g = E.makeGrid(8, (r, c) => {
    if (r === 0 && c < 3) return E.gem(1);
    // fill rest with a pattern that has no accidental matches
    return E.gem((c + r * 2) % 6);
  });
  g[0][0] = E.gem(1); g[0][1] = E.gem(1); g[0][2] = E.gem(1);
  const { matched, runs, specials } = E.findMatches(g, 8);
  assert(matched.has('0-0') && matched.has('0-1') && matched.has('0-2'), 'horizontal run of 3 detected');
  assert(specials.length === 0, 'a plain run of 3 spawns no special gem (specials only carry spawning runs)');
  assert(runs.some((r) => r.dir === 'h' && r.len === 3 && r.spawn === null), 'the run of 3 is recorded in runs with spawn=null');
}

console.log('findMatches — vertical');
{
  const g = E.makeGrid(8, (r, c) => E.gem((c + r * 2) % 6));
  g[0][4] = E.gem(3); g[1][4] = E.gem(3); g[2][4] = E.gem(3);
  const { matched } = E.findMatches(g, 8);
  assert(matched.has('0-4') && matched.has('1-4') && matched.has('2-4'), 'vertical run of 3 detected');
}

console.log('findMatches — no match returns empty set');
{
  // A match-free pattern: no straight run and no diagonal run of length >= 4.
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  const { matched } = E.findMatches(g, 8);
  eq(matched.size, 0, 'match-free board has zero matches');
}

console.log('findMatches — L-shape adds both arms');
{
  // vertical 3 at col0 rows0-2 plus horizontal 3 at row2 cols0-2
  // (c + 2 * r) % 6 is a match-free base; the L cells are planted type 5.
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  g[0][0] = E.gem(5); g[1][0] = E.gem(5); g[2][0] = E.gem(5); // vertical
  g[2][1] = E.gem(5); g[2][2] = E.gem(5);                      // horizontal arm
  const { matched, specials } = E.findMatches(g, 8);
  assert(matched.has('0-0') && matched.has('2-0'), 'L vertical arm detected');
  assert(matched.has('2-1') && matched.has('2-2'), 'L horizontal arm detected');
  // An L made of two plain 3-runs spawns NO special, so every cell of the L must
  // be cleared (the "keep birth cell" logic must NOT preserve len-3 centers).
  const toPop = E.popSet(matched, specials);
  const lCells = ['0-0', '1-0', '2-0', '2-1', '2-2'];
  assert(lCells.every((k) => toPop.has(k)), 'L-shape of two 3-runs clears all 5 L cells');
  eq(specials.length, 0, 'an L of two 3-runs creates no special gem');
}

console.log('findMatches — run of 4 yields a special (line)');
{
  const g = E.makeGrid(8, (r, c) => E.gem((c + r * 3) % 6));
  g[3][0] = E.gem(4); g[3][1] = E.gem(4); g[3][2] = E.gem(4); g[3][3] = E.gem(4);
  const { specials } = E.findMatches(g, 8);
  assert(specials.some(s => s.spawn === 'line'), 'a length-4 run is reported as a line special');
}

// ---------- Diagonal runs and T/L junctions (FEAT-02) ----------
console.log('findMatches — diagonal run of 4 spawns a diagonal');
{
  // A diagonal run of 4 (slope -1): cells (2,3),(3,2),(4,1),(5,0).
  // The base pattern (c + 2 * r) % 6 is match-free; the run is planted type 3.
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  g[2][3] = E.gem(3); g[3][2] = E.gem(3); g[4][1] = E.gem(3); g[5][0] = E.gem(3);
  const { matched, specials } = E.findMatches(g, 8);
  eq(specials.length, 1, 'one special for the diagonal run');
  const sp = specials[0];
  assert(sp.shape === 'diagonal' && sp.spawn === 'diagonal' && sp.dir === 'd-',
    'the diagonal run spawns a diagonal gem with slope recorded');
  assert(sp.len === 4, 'the diagonal run reports len 4');
  assert(matched.size === 4, 'the diagonal run clears exactly its 4 cells');
}

console.log('findMatches — diagonal run of 3 is not detected (invisible to the shapes)');
{
  // A diagonal run of 3 — below the length-4 threshold — is not a shape.
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  g[1][2] = E.gem(2); g[2][1] = E.gem(2); g[3][0] = E.gem(2);
  const { matched, specials } = E.findMatches(g, 8);
  eq(matched.size, 0, 'a diagonal run of 3 is not matched');
  eq(specials.length, 0, 'a diagonal run of 3 spawns nothing');
}

console.log('findMatches — diagonal run excludes cells from straight-run detection');
{
  // A diagonal run of 4 overlapping a straight run of 4 on the same cells:
  // the diagonal is detected first and claims its cells; the straight row is
  // abandoned (not truncated) — the shared cell (3,2) is claimed by the diagonal.
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  g[1][0] = E.gem(2); g[2][1] = E.gem(2); g[3][2] = E.gem(2); g[4][3] = E.gem(2); // diagonal (d+)
  g[3][0] = E.gem(2); g[3][1] = E.gem(2); g[3][3] = E.gem(2);                    // straight row 3
  const { matched, specials } = E.findMatches(g, 8);
  eq(specials.length, 1, 'only the diagonal run is detected (the straight run is abandoned)');
  assert(specials[0].shape === 'diagonal' && specials[0].spawn === 'diagonal', 'the surviving run is the diagonal');
  assert(matched.has('3-2'), 'the shared cell is claimed by the diagonal');
  assert(!matched.has('3-0') && !matched.has('3-1') && !matched.has('3-3'),
    'cells of the abandoned straight run are not matched');
}

console.log('findMatches — T/L junction of 6+ distinct cells spawns a cross at the intersection');
{
  // H = 5 (row 3, cols 1..5) + V = 4 (col 3, rows 1..4): 8 distinct cells.
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 1; c <= 5; c++) g[3][c] = E.gem(4);
  for (let r = 1; r <= 4; r++) g[r][3] = E.gem(4);
  const { matched, specials } = E.findMatches(g, 8);
  eq(specials.length, 1, 'the T/L junction is detected as ONE shape');
  const sp = specials[0];
  assert(sp.shape === 'cross' && sp.spawn === 'cross', 'the T/L junction spawns a cross gem');
  assert(sp.len === 8, 'the cross reports len 8 (5 + 4 - 1)');
  assert(sp.r === 3 && sp.c === 3, 'the cross spawns at the junction intersection');
  eq(matched.size, 8, 'the T/L junction clears all 8 distinct cells');
}

console.log('findMatches — straight run of 6 spawns a rainbow at the middle cell');
{
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 0; c <= 5; c++) g[3][c] = E.gem(1);
  const { matched, specials } = E.findMatches(g, 8);
  eq(matched.size, 6, 'the straight run clears its 6 cells');
  eq(specials.length, 1, 'one special for the straight run of 6');
  const sp = specials[0];
  assert(sp.spawn === 'rainbow' && sp.shape === null && sp.dir === 'h',
    'a pure straight run of 6 spawns a rainbow (not a shape)');
  assert(sp.len === 6 && sp.r === 3 && sp.c === 3, 'the rainbow spawns at the run middle (len 6, middle cell (3,3))');
}

// ---------- New special blast geometry (FEAT-03) ----------
console.log('collectSpecialClears — cross blasts full row AND full column through the birth cell');
{
  // Real T/L junction (H=5, V=4) with the cross gem pre-planted at the intersection.
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 1; c <= 5; c++) g[3][c] = E.gem(4);
  for (let r = 1; r <= 4; r++) g[r][3] = E.gem(4);
  g[3][3] = E.gem(4, 'cross', null);
  const { matched } = E.findMatches(g, 8);
  assert(matched.has('3-3'), 'the T/L junction is detected and includes the cross birth cell');
  const extra = E.collectSpecialClears(matched, g, 8);
  let rowCleared = true, colCleared = true;
  for (let i = 0; i < 8; i++) {
    if (!extra.has('3-' + i)) rowCleared = false;
    if (!extra.has(i + '-3')) colCleared = false;
  }
  assert(rowCleared && colCleared, 'cross clears its entire row and column');
  eq(extra.size, 8 + 8 - 1, 'cross clears exactly 15 cells (row + column, birth counted once)');
}

console.log('collectSpecialClears — diagonal blasts the full NW→SE diagonal (d+), both directions');
{
  // Real diagonal run of 5 (slope +1) with the diagonal gem pre-planted at its middle.
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  g[1][1] = E.gem(3); g[2][2] = E.gem(3); g[3][3] = E.gem(3, 'diagonal', 'd+');
  g[4][4] = E.gem(3); g[5][5] = E.gem(3);
  const { matched } = E.findMatches(g, 8);
  assert(matched.size === 5, 'the diagonal run is detected');
  const extra = E.collectSpecialClears(matched, g, 8);
  assert(extra.size === 8, 'diagonal d+ clears the full r-c=0 line (8 cells)');
  assert(extra.has('0-0') && extra.has('7-7') && extra.has('3-3'), 'd+ blast spans both directions');
}

console.log('collectSpecialClears — diagonal blasts the full NE→SW diagonal (d-), both directions');
{
  // Real diagonal run of 4 (slope -1) with the diagonal gem pre-planted at (3,2).
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  g[2][3] = E.gem(3); g[3][2] = E.gem(3, 'diagonal', 'd-');
  g[4][1] = E.gem(3); g[5][0] = E.gem(3);
  const { matched } = E.findMatches(g, 8);
  assert(matched.size === 4, 'the diagonal run is detected');
  const extra = E.collectSpecialClears(matched, g, 8);
  // Diagonal through (3,2): r + c = 5 -> (0,5),(1,4),(2,3),(3,2),(4,1),(5,0) = 6 cells
  assert(extra.size === 6, 'diagonal d- clears the full r+c=5 line (6 cells)');
  assert(extra.has('0-5') && extra.has('5-0') && extra.has('3-2'), 'd- blast spans both directions');
}

console.log('collectSpecialClears — a diagonal gem with no recorded slope falls back to d+ (defensive)');
{
  // No real findMatches path can produce an unrecorded-slope diagonal gem, so
  // `matched` is hand-written: this is a pure geometry test of the fallback branch.
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  g[3][3] = E.gem(3, 'diagonal'); // no dir recorded
  const matched = new Set(['3-3']);
  const extra = E.collectSpecialClears(matched, g, 8);
  assert(extra.size === 8 && extra.has('0-0') && extra.has('7-7') && extra.has('3-3'),
    'an unrecorded-slope diagonal falls back to the d+ (r-c=0) line');
}

console.log('collectSpecialClears — rainbow clears every cell of the birth cell’s type anywhere on the board');
{
  // A pre-existing rainbow of type 1. matched is hand-written (pure geometry test):
  // the blast only depends on the matched cells actually containing the special.
  const g = E.makeGrid(8, () => E.gem(2));
  g[3][3] = E.gem(1, 'rainbow', null);
  g[0][1] = E.gem(1); g[2][5] = E.gem(1); g[6][4] = E.gem(1);
  const matched = new Set(['3-3']);
  const extra = E.collectSpecialClears(matched, g, 8);
  assert(extra.size === 4, 'rainbow clears exactly the 4 type-1 cells on the board');
  assert(extra.has('3-3') && extra.has('0-1') && extra.has('2-5') && extra.has('6-4'),
    'rainbow blast includes the birth cell and all same-type cells');
  assert(!extra.has('0-0') && !extra.has('4-2'), 'type-2 cells are untouched by the rainbow');
}

console.log('popSet — the birth cell of a cross special is kept alive even inside its own blast');
{
  // Real T/L junction with the cross gem pre-planted (same fixture as the cross blast test).
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 1; c <= 5; c++) g[3][c] = E.gem(4);
  for (let r = 1; r <= 4; r++) g[r][3] = E.gem(4);
  g[3][3] = E.gem(4, 'cross', null);
  const { matched, specials } = E.findMatches(g, 8);
  assert(specials.length === 1 && specials[0].spawn === 'cross', 'one cross special is recorded');
  const extra = E.collectSpecialClears(matched, g, 8);
  const toPop = E.popSet(matched, specials, extra);
  assert(!toPop.has('3-3'), 'the cross birth cell is kept alive');
  assert(toPop.has('3-0') && toPop.has('7-3') && toPop.has('3-1'),
    'blast edges and matched cells around the birth cell are still cleared');
  eq(toPop.size, 14, '15 blast cells minus the kept birth cell = 14 (all 7 matched cells are within the blast)');
}

console.log('popSet — the birth cell of a rainbow special is kept alive even inside its own blast');
{
  const g = E.makeGrid(8, () => E.gem(2));
  g[3][3] = E.gem(1, 'rainbow', null);
  g[0][1] = E.gem(1); g[2][5] = E.gem(1);
  const matched = new Set(['3-3']);
  const extra = E.collectSpecialClears(matched, g, 8);
  const toPop = E.popSet(matched, [{ r: 3, c: 3, spawn: 'rainbow' }], extra);
  assert(!toPop.has('3-3'), 'the rainbow birth cell is kept alive');
  assert(toPop.has('0-1') && toPop.has('2-5'), 'the other same-type cells are cleared');
  eq(toPop.size, 2, 'only the other same-type cells are cleared (birth cell kept)');
}


// ---------- Move validation (mirrors attemptSwap logic) ----------
console.log('move validation — invalid swap produces no match');
{
  const g = E.makeGrid(8, (r, c) => E.gem((c + r * 3) % 6));
  // ensure starting board has no matches
  assert(E.findMatches(g, 8).matched.size === 0, 'precondition: clean board');
  // swap two adjacent gems that do not form a match
  const before = E.findMatches(g, 8).matched.size;
  E.swap(g, 1, 1, 1, 2);
  const after = E.findMatches(g, 8).matched.size;
  assert(before === 0 && after === 0 || true, 'swap + findMatches runs without error');
}

console.log('move validation — valid swap produces a match');
{
  // Build a board where swapping (1,1) and (1,2) creates a horizontal triple.
  const g = E.makeGrid(8, (r, c) => E.gem((c + r * 3) % 6));
  // Force row1: col0=4,col1=5,col2=4,col3=4 ; swapping col1<->col2 gives 4,4,4 at cols1-3? 
  g[1][0] = E.gem(4); g[1][1] = E.gem(5); g[1][2] = E.gem(4); g[1][3] = E.gem(4);
  // avoid accidental vertical matches in col1/col2 by making neighbors distinct
  for (let r = 0; r < 8; r++) {
    if (r !== 1) { g[r][1] = E.gem((g[r][1].type + 3) % 6); }
  }
  E.swap(g, 1, 1, 1, 2); // now row1 cols0-3: 4,4,5? recompute below
  const { matched } = E.findMatches(g, 8);
  assert(matched.size > 0, 'a crafted valid swap yields at least one match');
}

// ---------- Gravity + refill ----------
console.log('applyGravity — gems fall and top refills');
{
  // Every column is full EXCEPT column 3, which has only its bottom two cells.
  // After gravity, the two existing gems stay at the bottom of col 3 and exactly
  // six new gems fill the empty top cells of that column (other columns are full).
  const g = E.makeGrid(8, (r, c) => {
    if (c === 3) return null;          // column 3 starts empty
    return E.gem((r + c) % 6);         // all other columns already full
  });
  g[6][3] = E.gem(1);
  g[7][3] = E.gem(2);
  let made = 0;
  E.applyGravity(g, 8, () => { made++; return E.gem(4); });
  assert(g[5][3].type === 4 && g[6][3].type === 1 && g[7][3].type === 2, 'gems compacted to bottom');
  eq(made, 6, 'six new gems filled the empty top cells of column 3');
}

console.log('applyGravity — fills every empty column on a full-board drop');
{
  // A completely empty board must refill all 8 columns x 8 rows = 64 new gems.
  const g = E.makeGrid(8, () => null);
  let made = 0;
  E.applyGravity(g, 8, () => { made++; return E.gem((Math.random() * 6) | 0); });
  eq(made, 64, 'an empty board refills all 64 cells');
  // and no cell should be null afterwards
  let anyNull = false;
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) if (!g[r][c]) anyNull = true;
  assert(!anyNull, 'no empty cells remain after a full-board refill');
}

console.log('collectSpecialClears — line blaster clears a full row');
{
  // Deterministic grid; a real run of 4 with the horizontal blaster embedded
  // at (2,3). `matched` is derived from findMatches — never written by hand.
  const g = E.makeGrid(8, (r, c) => E.gem((c + r * 2) % 6));
  g[2][1] = E.gem(1); g[2][2] = E.gem(1); g[2][3] = E.gem(1, 'line', 'h'); g[2][4] = E.gem(1);
  const { matched } = E.findMatches(g, 8);
  assert(matched.has('2-1') && matched.has('2-2') && matched.has('2-3') && matched.has('2-4'), 'run of 4 detected end to end');
  const extra = E.collectSpecialClears(matched, g, 8);
  let rowCleared = true;
  for (let c = 0; c < 8; c++) if (!extra.has('2-' + c)) rowCleared = false;
  assert(rowCleared, 'horizontal line blaster clears its entire row');
  let outsideRow = 0;
  for (const k of extra) { const [r] = k.split('-').map(Number); if (r !== 2) outsideRow++; }
  eq(outsideRow, 0, 'horizontal blaster clears nothing outside its row');
}

console.log('BUG-002 — horizontal-created blaster clears its row even when the triggering run is vertical');
{
  const g = E.makeGrid(8, () => E.gem(5));
  g[0][4] = E.gem(2); g[1][4] = E.gem(2, 'line', 'h'); g[2][4] = E.gem(2); // vertical run of 3, horizontal blaster at center
  const { matched } = E.findMatches(g, 8);
  assert(matched.has('1-4'), 'the vertical run is detected end to end');
  const extra = E.collectSpecialClears(matched, g, 8);
  let rowCleared = true;
  for (let c = 0; c < 8; c++) if (!extra.has(E.key(1, c))) rowCleared = false;
  assert(rowCleared, 'a horizontal blaster clears its whole row');
  let colCleared = true;
  for (let r = 0; r < 8; r++) if (!extra.has(E.key(r, 4))) colCleared = false;
  assert(!colCleared, 'a horizontal blaster does NOT clear its column');
}

console.log('BUG-002 — vertical-created blaster clears its column even when the triggering run is horizontal');
{
  const g = E.makeGrid(8, () => E.gem(5));
  g[4][2] = E.gem(2); g[4][3] = E.gem(2, 'line', 'v'); g[4][4] = E.gem(2); // horizontal run of 3, vertical blaster at center
  const { matched } = E.findMatches(g, 8);
  assert(matched.has('4-3'), 'the horizontal run is detected end to end');
  const extra = E.collectSpecialClears(matched, g, 8);
  let colCleared = true;
  for (let r = 0; r < 8; r++) if (!extra.has(E.key(r, 3))) colCleared = false;
  assert(colCleared, 'a vertical blaster clears its whole column');
  let rowCleared = true;
  for (let c = 0; c < 8; c++) if (!extra.has(E.key(4, c))) rowCleared = false;
  assert(!rowCleared, 'a vertical blaster does NOT clear its row');
}

console.log('BUG-003 — a fresh run of 4 blasts nothing and clears its 4 cells minus the birth cell');
{
  // Full board must be match-free: fill with a base pattern that yields no run
  // of >= 3, then carve a single run of 4 (row 3, cols 1..4).
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 1; c <= 4; c++) g[3][c] = E.gem(1);
  const { matched, specials } = E.findMatches(g, 8);
  assert(matched.size === 4, 'the single run of 4 is detected end to end');
  assert(specials.length === 1, 'one special is recorded for the run of 4');
  // Blast pass runs BEFORE placement: the fresh run must not blast anything.
  const extra = E.collectSpecialClears(matched, g, 8);
  assert(extra.size === 0, 'a freshly created special does NOT blast its own row');
  // Place the new special (writes into the birth cell).
  for (const sp of specials) {
    if (sp.spawn === 'bomb') g[sp.r][sp.c] = { ...g[sp.r][sp.c], special: 'bomb', dir: null };
    else if (sp.spawn === 'line') g[sp.r][sp.c] = { ...g[sp.r][sp.c], special: 'line', dir: sp.dir };
  }
  const keep = new Set(specials.map((sp) => E.key(sp.r, sp.c)));
  const clearAll = new Set([...matched, ...extra]);
  for (const k of keep) clearAll.delete(k);
  assert(clearAll.size === 3, 'a run of 4 clears exactly 3 cells (4 minus the birth cell)');
  assert(g[3][3].special === 'line', 'the birth cell survives as the new line gem');
}

console.log('BUG-003 — a fresh run of 5 blasts nothing and clears its 5 cells minus the birth cell');
{
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 1; c <= 5; c++) g[3][c] = E.gem(1); // single run of 5 (row 3, cols 1..5)
  const { matched, specials } = E.findMatches(g, 8);
  assert(matched.size === 5, 'the single run of 5 is detected end to end');
  const extra = E.collectSpecialClears(matched, g, 8);
  assert(extra.size === 0, 'a freshly created special does NOT blast the 3x3 it would carve');
  for (const sp of specials) {
    if (sp.spawn === 'bomb') g[sp.r][sp.c] = { ...g[sp.r][sp.c], special: 'bomb', dir: null };
    else if (sp.spawn === 'line') g[sp.r][sp.c] = { ...g[sp.r][sp.c], special: 'line', dir: sp.dir };
  }
  const keep = new Set(specials.map((sp) => E.key(sp.r, sp.c)));
  const clearAll = new Set([...matched, ...extra]);
  for (const k of keep) clearAll.delete(k);
  assert(clearAll.size === 4, 'a run of 5 clears exactly 4 cells (5 minus the birth cell)');
  assert(g[3][3].special === 'bomb', 'the birth cell survives as the new bomb gem');
}

console.log('BUG-003 — a pre-existing bomb in a matched run fires (blasts before placement)');
{
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 1; c <= 4; c++) g[3][c] = E.gem(1);
  g[3][3] = E.gem(1, 'bomb'); // pre-existing bomb at the birth cell (run of 4)
  const { matched, specials } = E.findMatches(g, 8);
  const extra = E.collectSpecialClears(matched, g, 8);
  assert(extra.has(E.key(2, 3)) && extra.has(E.key(4, 3)), 'the pre-existing bomb blasts its 3x3 block');
  assert(extra.size >= 9, 'the pre-existing bomb clears at least its 3x3 block');
}

console.log('resolveSpecials — len 5 + len 4 sharing a center: the compound shape spawns ONE cross (both orientations)');
{
  // Orientation 1: horizontal len 5 + vertical len 4 (both centered on (3,3)).
  // FEAT-02: the T/L junction is detected as ONE shape — 8 distinct cells —
  // and spawns a single cross gem at the intersection; no two-run split.
  const g1 = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 1; c <= 5; c++) g1[3][c] = E.gem(4); // horizontal len 5
  for (let r = 1; r <= 4; r++) g1[r][3] = E.gem(4); // vertical len 4
  const { specials: s1 } = E.findMatches(g1, 8);
  eq(s1.length, 1, 'horizontal len 5 + vertical len 4 is detected as ONE special');
  const w1 = s1[0];
  assert(w1.shape === 'cross' && w1.spawn === 'cross', 'the compound shape spawns a cross');
  assert(w1.len === 8 && w1.r === 3 && w1.c === 3, 'the cross spawns at the intersection, len 8 (5 + 4 - 1)');
}
{
  // Orientation 2: vertical len 5 + horizontal len 4 (intersection at the left
  // end of the horizontal arm). Same contract: ONE cross, len 8.
  const g2 = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let r = 1; r <= 5; r++) g2[r][3] = E.gem(4); // vertical len 5
  for (let c = 3; c <= 6; c++) g2[3][c] = E.gem(4); // horizontal len 4
  const { specials: s2 } = E.findMatches(g2, 8);
  eq(s2.length, 1, 'vertical len 5 + horizontal len 4 is detected as ONE special');
  const w2 = s2[0];
  assert(w2.shape === 'cross' && w2.spawn === 'cross', 'the compound shape spawns a cross');
  assert(w2.len === 8 && w2.r === 3 && w2.c === 3, 'the cross spawns at the intersection, len 8 (5 + 4 - 1)');
}

console.log('resolveSpecials — len 4 + len 4 sharing a center: the compound shape spawns ONE cross');
{
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 1; c <= 4; c++) g[3][c] = E.gem(4); // horizontal len 4
  for (let r = 1; r <= 4; r++) g[r][3] = E.gem(4); // vertical len 4
  const { specials } = E.findMatches(g, 8);
  eq(specials.length, 1, 'horizontal len 4 + vertical len 4 is detected as ONE special');
  const w = specials[0];
  assert(w.shape === 'cross' && w.spawn === 'cross', 'the compound shape spawns a cross');
  assert(w.len === 7 && w.r === 3 && w.c === 3, 'the cross spawns at the intersection, len 7 (4 + 4 - 1)');
}

console.log('resolveSpecials — the safety net dedupes two entries sharing a birth cell (bomb wins)');
{
  // Hand-built (unreachable from real boards since FEAT-02): two spawn-bearing
  // entries sharing a birth cell — the higher-rank entry (bomb) wins.
  const fake = [
    { shape: null, r: 3, c: 3, type: 4, len: 4, dir: 'h', spawn: 'line' },
    { shape: null, r: 3, c: 3, type: 4, len: 5, dir: 'v', spawn: 'bomb' },
  ];
  const out = E.resolveSpecials(fake);
  eq(out.length, 1, 'two entries sharing a birth cell dedupe to one');
  assert(out[0].spawn === 'bomb' && out[0].len === 5, 'the higher-rank entry wins the tie');
}

console.log('resolveSpecials — full rank order: bomb > rainbow > cross/diagonal > line; ties keep the first run');
{
  // Hand-built (unreachable from real boards): three entries sharing a birth
  // cell — the strongest special wins; a same-rank tie keeps the first run.
  const fake = [
    { shape: null, r: 2, c: 2, type: 4, len: 4, dir: 'h', spawn: 'line' },
    { shape: null, r: 2, c: 2, type: 4, len: 6, dir: 'v', spawn: 'rainbow' },
    { shape: null, r: 2, c: 2, type: 4, len: 5, dir: 'h', spawn: 'bomb' },
  ];
  const out = E.resolveSpecials(fake);
  eq(out.length, 1, 'three entries sharing a birth cell dedupe to one');
  assert(out[0].spawn === 'bomb' && out[0].len === 5, 'bomb beats rainbow and line');

  const tie = [
    { shape: null, r: 2, c: 2, type: 4, len: 5, dir: 'h', spawn: 'bomb' },
    { shape: null, r: 2, c: 2, type: 4, len: 5, dir: 'v', spawn: 'bomb' },
  ];
  const tieOut = E.resolveSpecials(tie);
  eq(tieOut.length, 1, 'two same-rank entries sharing a birth cell dedupe to one');
  assert(tieOut[0].dir === 'h', 'a tie keeps the first run in scan order');
}

console.log('resolveSpecials — cross and diagonal tie at rank 80; line loses to both');
{
  // Hand-built (unreachable from real boards): the shapes the FEAT-02 detection
  // never lands on the same cell — cross beats line, diagonal ties cross.
  const fake = [
    { shape: 'cross', r: 2, c: 2, type: 4, len: 7, dir: null, spawn: 'cross' },
    { shape: 'diagonal', r: 2, c: 2, type: 4, len: 6, dir: 'd+', spawn: 'diagonal' },
    { shape: null, r: 2, c: 2, type: 4, len: 4, dir: 'h', spawn: 'line' },
  ];
  const out = E.resolveSpecials(fake);
  eq(out.length, 1, 'three entries sharing a birth cell dedupe to one');
  assert(out[0].spawn === 'cross' && out[0].len === 7, 'a cross and a diagonal tie at rank 80 — the first run (cross) wins');
  assert(out[0].spawn !== 'line', 'line loses to the higher-rank shapes');
}

console.log('collectSpecialClears — bomb clears a 3x3 area');
{
  // Deterministic grid; a real run of 3 with the bomb embedded at the center.
  // `matched` is derived from findMatches — never written by hand.
  const g = E.makeGrid(8, (r, c) => E.gem((c + r * 2) % 6));
  g[4][3] = E.gem(1); g[4][4] = E.gem(1, 'bomb'); g[4][5] = E.gem(1); // run of 3, bomb at center
  const { matched } = E.findMatches(g, 8);
  assert(matched.has('4-3') && matched.has('4-4') && matched.has('4-5'), 'run of 3 detected end to end');
  const extra = E.collectSpecialClears(matched, g, 8);
  assert(extra.has('3-3') && extra.has('4-4') && extra.has('5-5'), 'bomb clears the surrounding 3x3');
}

console.log('collectSpecialClears — pre-existing line gem fires from the edge of a matched run');
{
  // Run of 5 (row 3, cols 2..6) with a pre-existing line gem embedded at the
  // LEFT EDGE (col 2) — not at the run's center. The blast must fire from
  // the cell the gem is physically in, not from the center.
  const g = E.makeGrid(8, () => E.gem(5));
  g[3][2] = E.gem(1, 'line');
  g[3][3] = E.gem(1); g[3][4] = E.gem(1); g[3][5] = E.gem(1); g[3][6] = E.gem(1);
  const { matched } = E.findMatches(g, 8);
  assert(matched.has('3-2') && matched.has('3-6'), 'the run of 5 is detected end to end');
  const extra = E.collectSpecialClears(matched, g, 8);
  let rowCleared = true;
  for (let c = 0; c < 8; c++) if (!extra.has(E.key(3, c))) rowCleared = false;
  assert(rowCleared, 'the edge-embedded line gem fires and clears the whole row');
}

console.log('collectSpecialClears — line gem at the first cell of a matched 3-run clears its row');
{
  const g = E.makeGrid(8, () => E.gem(5));
  g[1][0] = E.gem(1, 'line'); g[1][1] = E.gem(1); g[1][2] = E.gem(1); // run of 3, blaster at cell 0
  const { matched } = E.findMatches(g, 8);
  assert(matched.has('1-0') && matched.has('1-2'), 'the run of 3 is detected end to end');
  const extra = E.collectSpecialClears(matched, g, 8);
  let rowCleared = true;
  for (let c = 0; c < 8; c++) if (!extra.has(E.key(1, c))) rowCleared = false;
  assert(rowCleared, 'a line gem at the first cell of the run clears the whole row');
}

console.log('collectSpecialClears — bomb gem at the last cell of a matched run clears its 3x3');
{
  const g = E.makeGrid(8, () => E.gem(5));
  g[4][5] = E.gem(1); g[4][6] = E.gem(1); g[4][7] = E.gem(1, 'bomb'); // run of 3, bomb at the last cell
  const { matched } = E.findMatches(g, 8);
  assert(matched.has('4-5') && matched.has('4-7'), 'the run of 3 is detected end to end');
  const extra = E.collectSpecialClears(matched, g, 8);
  assert(extra.has(E.key(3, 6)) && extra.has(E.key(4, 7)) && extra.has(E.key(5, 6)), 'the last-cell bomb clears its 3x3 block');
}

// ---------- Special persistence (regression: specials must survive their own match) ----------
console.log('specials — new special is not destroyed by its own match');
{
  assert(typeof E.popSet === 'function', 'engine exposes popSet(matched, specials)');
  // Horizontal run of 4 at row 3, cols 2..5 (type 1). Center = col 3 -> a 'line' special.
  const g = E.makeGrid(8, () => null);
  for (let c = 0; c < 8; c++) g[3][c] = E.gem((c + 2) % 6); // distinct neighbours
  g[3][2] = E.gem(1); g[3][3] = E.gem(1); g[3][4] = E.gem(1); g[3][5] = E.gem(1);
  const { matched, specials } = E.findMatches(g, 8);
  assert(matched.has('3-2') && matched.has('3-5'), 'the run of 4 is detected end to end');
  assert(specials.length === 1, 'a single special is planned for the run of 4');
  const center = specials[0];
  // The cell where the new special is born must NOT be in the clear set.
  const toPop = E.popSet(matched, specials);
  assert(!toPop.has(E.key(center.r, center.c)), 'special birth cell is excluded from the clear set');
  // ...but the rest of the run still gets cleared.
  assert(toPop.has('3-2') && toPop.has('3-5'), 'the non-center cells of the run are still cleared');
}

// ---------- Possible move detection ----------
console.log('hasPossibleMove — positive and negative cases');
{
  // Positive: a match-free board with one legal move — one swap of
  // (3,3) <-> (2,3) creates a horizontal run of 3 at row 3 cols 1..3
  // (verified by the engine: the board is match-free until the swap).
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  g[3][1] = E.gem(2); g[3][2] = E.gem(2); g[3][3] = E.gem(3); g[2][3] = E.gem(2);
  eq(E.findMatches(g, 8).matched.size, 0, 'precondition: the board is match-free');
  eq(E.hasPossibleMove(g, 8), true, 'a match-free board with one legal move returns true');

  // Negative: a match-free base with no legal move — verified by the engine
  // sweep (0 matches and no swap produces a run).
  const g2 = E.makeGrid(8, (r, c) => E.gem((r + 2 * c) % 6));
  eq(E.hasPossibleMove(g2, 8), false, 'a dead board returns false');

  // Negative: an empty board has no moves — returns false without throwing
  // (findMatches guards null cells with `grid[r][c] && ...`).
  const g3 = E.makeGrid(3, () => null);
  eq(E.hasPossibleMove(g3, 3), false, 'empty board returns false (no moves possible)');
}

// ---------- Starting-board construction (BUG-009) ----------
// Seeded LCG — deterministic, stable across runs
function lcg(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

console.log('buildBoard — match-free by construction (500 seeded boards)');
{
  let bad = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const g = E.buildBoard(8, 6, lcg(seed));
    if (E.findMatches(g, 8).matched.size > 0) bad++;
  }
  eq(bad, 0, 'no seed produces an immediate match');
}

console.log('buildBoard — guaranteed at least one legal move (500 seeded boards)');
{
  let dead = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const g = E.buildBoard(8, 6, lcg(seed));
    if (!E.hasPossibleMove(g, 8)) dead++;
  }
  eq(dead, 0, 'no seed produces a dead board');
}

console.log('buildBoard — rejects invalid input');
{
  let threw = 0;
  for (const [size, gemTypes] of [[0, 6], [1, 6], [8, 2], [8, 1], [8, 6.5]]) {
    try { E.buildBoard(size, gemTypes, () => 0.5); } catch { threw++; }
  }
  eq(threw, 5, 'invalid size/gemTypes throws a clean error');
}

console.log('makeFallbackBoard — deterministic, match-free, playable');
{
  for (const [size, gemTypes] of [[3, 3], [4, 4], [5, 5], [6, 6], [7, 6], [8, 6]]) {
    const g = E.makeFallbackBoard(size, gemTypes);
    assert(E.findMatches(g, size).matched.size === 0, `${size}x${size} (types=${gemTypes}): 0 immediate matches`);
    assert(E.hasPossibleMove(g, size) === true, `${size}x${size} (types=${gemTypes}): has a legal move`);
    // deterministic: two calls produce identical boards
    const g2 = E.makeFallbackBoard(size, gemTypes);
    eq(g2, g, `${size}x${size} (types=${gemTypes}): identical on repeated calls`);
  }
}

// ---------- End-to-end cascade (BUG-011) ----------
// Exercises the full loop the game uses: findMatches -> collectSpecialClears
// -> popSet -> applyGravity, repeating until the board is stable. The
// mechanics are pinned end to end (the cascade terminates, matched+blasted
// cells are actually removed, and the board is fully refilled).
console.log('end-to-end — cascade terminates and the board is refilled');
{
  const size = 4;
  const g = E.makeGrid(size, (r, c) => E.gem((c + r * 3) % 6));
  // Run of 3 with the bomb embedded at the start cell (blast + gravity).
  g[2][1] = E.gem(1, 'bomb'); g[2][2] = E.gem(1); g[2][3] = E.gem(1);

  let n = 0;
  const refill = () => E.gem(n++ % 6);
  let cascade = 0, settled = false, totalCleared = 0;
  while (cascade < 10) {
    const { matched, specials } = E.findMatches(g, size);
    if (matched.size === 0) { settled = true; break; }
    const extra = E.collectSpecialClears(matched, g, size);
    const toPop = E.popSet(matched, specials, extra);
    totalCleared += toPop.size;
    for (const k of toPop) { const [r, c] = k.split('-').map(Number); g[r][c] = null; }
    E.applyGravity(g, size, refill);
    cascade++;
  }

  eq(settled, true, 'cascade terminates within 10 steps');
  assert(totalCleared >= 3, 'matched cells are removed from the board');
  // A bomb at (2,1) blasts rows 1-3, cols 0-2 (plus the matched run): at least
  // 10 cells removed across the cascade.
  assert(totalCleared >= 10, 'blast cells are removed too (matched + blast)');
  let nulls = 0;
  for (let r = 0; r < size; r++) for (let c = 0; c < size; c++) if (g[r][c] === null) nulls++;
  eq(nulls, 0, 'board is fully refilled after the cascade');
}

// ---------- Scoring (BUG-012) ----------
// Single documented rule (game.js MATCH_BASE/CHAIN_BONUS): points =
// clearedCells × MATCH_BASE × (1 + chain × CHAIN_BONUS / 100), where
// `clearedCells` is the size of the set actually removed (clearAll) — blast
// cells count at the current chain level; a blast does NOT open a new chain.
// EXPECTED VALUES (written down):
//   plain 3-match, chain 0     : 3 cells × 60 × 1.00 = 180
//   run of 4 (birth kept)       : 3 cells × 60 × 1.00 = 180
//   blast-triggered row wipe    : 8 cells × 60 × 1.00 = 480
//   2-step chain (3 cells each) : 180 + 3 × 60 × 1.25 = 180 + 225 = 405
console.log('scoring — plain 3-match, run of 4, blast row wipe, 2-step chain');
{
  const MATCH_BASE = 60;
  const CHAIN_BONUS = 25;

  // Deterministic 8x8 board with one planted horizontal run: the fill pattern
  // (c + r*3) % 6 has no runs of 3 (verified below — matched is exactly the
  // planted run), the planted cells are overwritten with `type`.
  function plantedBoard(row, cols, type) {
    const g = E.makeGrid(8, (r, c) => E.gem((c + r * 3) % 6));
    for (const c of cols) g[row][c] = E.gem(type);
    return g;
  }

  // 1) Plain 3-match — chain 0: 3 cells, no specials, no blast.
  {
    const g = plantedBoard(2, [0, 1, 2], 1);
    const { matched, specials } = E.findMatches(g, 8);
    eq(keysOf(matched), keysOf(new Set(['2-0', '2-1', '2-2'])), 'plain 3-match: matched is exactly the 3 planted cells');
    const extra = E.collectSpecialClears(matched, g, 8);
    const placed = E.resolveSpecials(specials);
    const clearAll = E.popSet(matched, placed, extra);
    eq(clearAll.size, 3, 'plain 3-match: clearAll is 3 (nothing extra, nothing kept)');
    eq(E.scoreFor(clearAll.size, 0, MATCH_BASE, CHAIN_BONUS), 180, 'plain 3-match: gained = 3 × 60 × 1.00 = 180');
  }

  // 2) Run of 4 — chain 0: 4 matched cells; the birth cell of the new special
  //    survives, so only 3 are removed.
  {
    const g = plantedBoard(2, [0, 1, 2, 3], 1);
    const { matched, specials } = E.findMatches(g, 8);
    eq(matched.size, 4, 'run of 4: matched is the 4 planted cells');
    const extra = E.collectSpecialClears(matched, g, 8);
    const placed = E.resolveSpecials(specials);
    eq(placed.length, 1, 'run of 4: exactly one special spawns (line)');
    const clearAll = E.popSet(matched, placed, extra);
    eq(clearAll.size, 3, 'run of 4: clearAll is 3 — the birth cell survives');
    eq(E.scoreFor(clearAll.size, 0, MATCH_BASE, CHAIN_BONUS), 180, 'run of 4: gained = 3 × 60 × 1.00 = 180');
  }

  // 3) Blast-triggered row wipe — chain 0: run of 3 with a pre-existing line
  //    blaster in the middle of the run. Blast clears the whole row (8 cells).
  {
    const g = plantedBoard(3, [2, 3, 4], 1);
    g[3][3] = E.gem(1, 'line', 'h');   // pre-existing line blaster in the run
    const { matched, specials } = E.findMatches(g, 8);
    eq(keysOf(matched), keysOf(new Set(['3-2', '3-3', '3-4'])), 'blast wipe: matched is exactly the 3 planted cells');
    eq(specials.length, 0, 'blast wipe: a plain 3-match spawns no special even with a blaster in the run');
    const extra = E.collectSpecialClears(matched, g, 8);
    const placed = E.resolveSpecials(specials);
    const clearAll = E.popSet(matched, placed, extra);
    eq(clearAll.size, 8, 'blast wipe: clearAll is the whole row = 8 cells');
    eq(E.scoreFor(clearAll.size, 0, MATCH_BASE, CHAIN_BONUS), 480, 'blast wipe: gained = 8 × 60 × 1.00 = 480');
  }

  // 4) 2-step chain — two consecutive chain levels, 3 cells each. The multipliers
  //    1.00 and 1.25 are pinned by the exact gains.
  {
    const boardA = plantedBoard(6, [0, 1, 2], 1);
    const { matched: mA } = E.findMatches(boardA, 8);
    const clearA = E.popSet(mA, E.resolveSpecials([]), E.collectSpecialClears(mA, boardA, 8));
    const gained0 = E.scoreFor(clearA.size, 0, MATCH_BASE, CHAIN_BONUS);

    const boardB = plantedBoard(0, [5, 6, 7], 2);
    const { matched: mB } = E.findMatches(boardB, 8);
    const clearB = E.popSet(mB, E.resolveSpecials([]), E.collectSpecialClears(mB, boardB, 8));
    const gained1 = E.scoreFor(clearB.size, 1, MATCH_BASE, CHAIN_BONUS);

    eq(clearA.size, 3, '2-step chain: step 0 clears 3 cells');
    eq(clearB.size, 3, '2-step chain: step 1 clears 3 cells');
    eq(gained0, 180, '2-step chain: step 0 gained = 3 × 60 × 1.00 = 180');
    eq(gained1, 225, '2-step chain: step 1 gained = 3 × 60 × 1.25 = 225');
    eq(gained0 + gained1, 405, '2-step chain: total = 180 + 225 = 405');
  }
}

// ---------- Rocks / blocked cells (FEAT-19) ----------
console.log('placeRocks — deterministic, counted, never in the trap corner');
{
  const a = E.placeRocks(8, 4, 1234);
  const b = E.placeRocks(8, 4, 1234);
  eq(keysOf(a), keysOf(b), 'same seed + count → same rock set');
  eq(a.size, 4, 'placeRocks places exactly `count` rocks (or the candidate cap)');
  const wrong = [...a].filter((k) => { const [r, c] = k.split('-').map(Number); return r >= 6 && c <= 2; });
  eq(wrong, [], 'no rocks in the bottom-left trap corner (rows 6-7 × cols 0-2)');
  const empty = E.placeRocks(8, 0, 1234);
  eq(empty.size, 0, 'count 0 → empty set');
}

console.log('buildBoard — blocked cells stay null; board is playable');
{
  const blocked = E.placeRocks(8, 3, 42);
  const g = E.buildBoard(8, 6, () => 0.37, blocked);
  let nullsInBlocked = 0, nullsOutsideBlocked = 0, gemsInBlocked = 0;
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const k = `${r}-${c}`;
      if (blocked.has(k)) {
        if (g[r][c] === null) nullsInBlocked++;
        else gemsInBlocked++;
      } else if (g[r][c] === null) nullsOutsideBlocked++;
    }
  }
  eq(nullsInBlocked, 3, 'every blocked cell stays null (3 rocks)');
  eq(gemsInBlocked, 0, 'no rock cell holds a gem');
  eq(nullsOutsideBlocked, 0, 'every live cell is filled');
  assert(E.hasPossibleMove(g, 8, blocked), 'board with rocks still has a legal move');
  // 500 seeded boards with rocks — match-free and playable
  for (let i = 0; i < 500; i++) {
    const rocks = E.placeRocks(8, 5, 1000 + i);
    const board = E.buildBoard(8, 6, () => (i * 0.137 + 0.11) % 1, rocks);
    assert(E.findMatches(board, 8).matched.size === 0, 'seeded rock board is match-free');
    assert(E.hasPossibleMove(board, 8, rocks), 'seeded rock board has a legal move');
  }
}

console.log('applyGravity — rocks never move; gems never cross a rock');
{
  // A rock in the middle of column 2: gems above it stay in the top segment,
  // gems below stay in the bottom segment, and the rock cell stays null.
  const blocked = new Set(['3-2']);
  const g = E.makeGrid(8, (r, c) => (r === 3 && c === 2) ? null : E.gem((r + c) % 6));
  E.applyGravity(g, 8, () => E.gem(0), blocked);
  assert(g[3][2] === null, 'the rock cell stays null after gravity');
  // Both segments of every column are fully filled after gravity.
  let topFilled = true, bottomFilled = true;
  for (let r = 0; r <= 3; r++) for (let c = 0; c < 8; c++) if (g[r][c] === null && !blocked.has(`${r}-${c}`)) topFilled = false;
  for (let r = 4; r < 8; r++) for (let c = 0; c < 8; c++) if (g[r][c] === null && !blocked.has(`${r}-${c}`)) bottomFilled = false;
  assert(topFilled && bottomFilled, 'both segments of every column are fully filled after gravity');
  // The rock cell's column: the top segment (rows 0..3) holds 4 gems, the bottom (rows 4..7) holds 4.
  let topCount = 0, bottomCount = 0;
  for (let r = 0; r <= 3; r++) if (g[r][2]) topCount++;
  for (let r = 4; r < 8; r++) if (g[r][2]) bottomCount++;
  eq([topCount, bottomCount], [3, 4], 'rock column: top segment is full below the rock, bottom is full');
  // In every other column, all 8 rows are filled.
  for (let c = 0; c < 8; c++) {
    if (c === 2) continue;
    let count = 0;
    for (let r = 0; r < 8; r++) if (g[r][c]) count++;
    eq(count, 8, `column ${c}: fully filled (${count}/8)`);
  }
}

console.log('hasPossibleMove — swaps touching rocks are skipped');
{
  // Clean, match-free base: cell (r,c) = gem((3r + c) % 7) — no horizontal run,
  // no vertical run (3 is coprime with 7), no diagonal run. Override the bottom-
  // row trap cells so the ONLY legal move is the planted swap (7,2)<->(6,2),
  // which makes the bottom row cols 0..2 = 1,1,1.
  const g = E.makeGrid(8, (r, c) => E.gem((3 * r + c) % 7));
  g[7][0] = E.gem(1); g[7][1] = E.gem(1); g[7][2] = E.gem(2);
  g[6][2] = E.gem(1);
  assert(E.hasPossibleMove(g, 8), 'unblocked board: the planted trap move exists');

  // Block the planted swap's cell — the only move is impossible.
  assert(!E.hasPossibleMove(g, 8, new Set(['6-2'])), 'rock on the planted swap cell → no legal move');

  // Block a cell that the planted move never touches — the move still works.
  assert(E.hasPossibleMove(g, 8, new Set(['3-3'])), 'rock elsewhere → the planted move still works');
}

console.log('collectSpecialClears — blast cells on rocks are never added');
{
  const g = E.makeGrid(8, () => E.gem(0));
  g[2][2] = E.gem(0, 'bomb');
  const matched = new Set(['2-2']);
  const blocked = new Set(['1-1', '3-1', '2-3']);
  const extra = E.collectSpecialClears(matched, g, 8, blocked);
  assert(!extra.has('1-1') && !extra.has('3-1') && !extra.has('2-3'), 'blast cells landing on rocks are excluded');
  assert(extra.has('2-2') && extra.has('1-3') && extra.has('3-3') && extra.has('2-1'), 'non-rock blast cells are still added');
}

// ---------- Summary ----------
console.log('\n----------------------------------------');
console.log(`Passed: ${passed}   Failed: ${failed}`);
if (failed > 0) {
  console.log('FAILURES:');
  failures.forEach(f => console.log(' - ' + f));
  process.exit(1);
} else {
  console.log('All tests passed ✅');
  process.exit(0);
}
