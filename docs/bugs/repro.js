/* =========================================================
   Reproduction harness for the engine bugs listed in
   docs/bugs/README.md.

   Run with:  node docs/bugs/repro.js

   Each check asserts the CORRECT (expected) behaviour.
   Exit code 1  => at least one bug is still present.
   Exit code 0  => every documented bug below is fixed.
   ========================================================= */

const path = require('path');
const E = require(path.join(__dirname, '..', '..', 'engine.js'));

// Base fill with no accidental matches:
// horizontal neighbours differ by 1 (mod 6), vertical neighbours alternate.
const base = (r, c) => E.gem((c + r * 3) % 6);

let failing = 0;
function check(bugId, label, cond, detail) {
  const ok = !!cond;
  console.log(`${ok ? 'PASS' : 'FAIL'}  [${bugId}] ${label}`);
  if (detail) console.log(`        ${detail}`);
  if (!ok) failing++;
}

// Mirror of game.js resolveBoard() (special placement + clear set).
// The blast pass reads the board BEFORE the placement mutates it, so a
// special created in this step cannot detonate in the same step.
function simulateResolve(grid, specials, matched) {
  const extra = E.collectSpecialClears(matched, grid, 8);
  // Resolve overlapping/hand-built specials sharing a birth cell: the strongest
  // special wins (bomb > rainbow > cross/diagonal > line, by spawn type); ties
  // fall back to the first run in scan order. Engine-backed via resolveSpecials
  // (safety net — real boards no longer reach it).
  const placed = E.resolveSpecials(specials);
  for (const sp of placed) {
    if (sp.spawn === 'bomb') grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'bomb', dir: null };
    else if (sp.spawn === 'line') grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'line', dir: sp.dir };
    else if (sp.spawn === 'cross') grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'cross', dir: null };
    else if (sp.spawn === 'diagonal') grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'diagonal', dir: sp.dir };
    else if (sp.spawn === 'rainbow') grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'rainbow', dir: null };
  }
  const clearAll = new Set([...matched, ...extra]);
  for (const sp of placed) clearAll.delete(E.key(sp.r, sp.c));
  return { extra, clearAll };
}

// ---- BUG-001: a pre-existing special that is part of a match must fire ----
{
  const g = E.makeGrid(8, base);
  g[0][0] = E.gem(1, 'line'); g[0][1] = E.gem(1); g[0][2] = E.gem(1); // run of 3, special at col 0
  const { matched, specials } = E.findMatches(g, 8);
  const extra = E.collectSpecialClears(matched, g, 8);
  const rowCleared = [0, 1, 2, 3, 4, 5, 6, 7].every((c) => extra.has('0-' + c));
  check('BUG-001', 'line gem at the END of a matched run clears its row', rowCleared,
    `matched=${JSON.stringify(Array.from(matched).sort())} specials=${JSON.stringify(specials)} extraClear.size=${extra.size} (expected all 8 cells of row 0)`);
}

// ---- BUG-002: a line gem must blast along ITS OWN orientation ----
{
  const g = E.makeGrid(8, base);
  // Vertical run of 3 in col 4; the 'line' gem was created horizontally earlier, so
  // it records its own orientation ('h') on the gem — it must blast its ROW, not its
  // column, even when the triggering run is vertical.
  g[0][4] = E.gem(2); g[1][4] = E.gem(2, 'line', 'h'); g[2][4] = E.gem(2);
  const { matched, specials } = E.findMatches(g, 8);
  const extra = E.collectSpecialClears(matched, g, 8);
  const rowCleared = [0, 1, 2, 3, 4, 5, 6, 7].every((c) => extra.has('1-' + c));
  const colCleared = [0, 1, 2, 3, 4, 5, 6, 7].every((r) => extra.has(r + '-4'));
  check('BUG-002', 'horizontal line gem cleared its ROW (not its column)', rowCleared && !colCleared,
    `specials=${JSON.stringify(specials)} rowCleared=${rowCleared} colCleared=${colCleared} -> the gem records its own orientation, so the blast follows the gem's dir (row only)`);
}

// ---- BUG-003: a special created in this step must NOT detonate in this step ----
{
  const g = E.makeGrid(8, base);
  for (let c = 1; c <= 4; c++) g[3][c] = E.gem(5); // plain run of 4 -> line gem at (3,3)
  const { matched, specials } = E.findMatches(g, 8);
  const { extra, clearAll } = simulateResolve(g, specials, matched);
  check('BUG-003', 'freshly created line gem does not blast the row it created', extra.size === 0,
    `extraClear=${extra.size} cells, total cleared=${clearAll.size} (run of 4 = 4 cells expected)`);
}

// ---- BUG-007: two runs sharing a birth cell must resolve as ONE compound shape ----
{
  // FEAT-02 contract: a 5+4 T/L junction is detected as a single shape in
  // findMatches() and spawns ONE cross gem at the intersection (len 8) — no
  // two-run split, no order-dependent winner. (A base pattern that produces
  // a diagonal false positive must NOT be used here.)
  const g = E.makeGrid(8, (r, c) => E.gem((c + 2 * r) % 6));
  for (let c = 1; c <= 5; c++) g[3][c] = E.gem(4); // horizontal len 5, center (3,3)
  for (let r = 1; r <= 4; r++) g[r][3] = E.gem(4); // vertical   len 4, center (3,3)
  const { matched, specials } = E.findMatches(g, 8);
  const cross = specials.find((sp) => sp.r === 3 && sp.c === 3);
  check('BUG-007', 'the 5+4 junction spawns ONE cross (len 8) at the intersection, not a two-run split',
    specials.length === 1 && cross && cross.shape === 'cross' && cross.spawn === 'cross' && cross.len === 8,
    `specials=${JSON.stringify(specials)} matched=${matched.size}`);
}

// ---- BUG-010: specials[] must only describe runs that actually spawn a gem ----
{
  const g = E.makeGrid(8, base);
  g[0][0] = E.gem(1); g[0][1] = E.gem(1); g[0][2] = E.gem(1); // plain 3-match
  const { specials } = E.findMatches(g, 8);
  check('BUG-010', 'a plain 3-match contributes no special entry', specials.length === 0,
    `specials=${JSON.stringify(specials)}`);
}

// ---- BUG-009: the starting board must be match-free and playable ----
{
  // Deterministic seeded LCG so the check is stable across runs.
  function lcg(seed) {
    let s = seed >>> 0;
    return () => {
      s = (s * 1664525 + 1013904223) >>> 0;
      return s / 0x100000000;
    };
  }
  let immediateMatches = 0;
  let deadBoards = 0;
  for (let seed = 1; seed <= 500; seed++) {
    const g = E.buildBoard(8, 6, lcg(seed));
    if (E.findMatches(g, 8).matched.size > 0) immediateMatches++;
    if (!E.hasPossibleMove(g, 8)) deadBoards++;
  }
  check('BUG-009', 'engine buildBoard is match-free and playable across 500 seeds',
    immediateMatches === 0 && deadBoards === 0,
    `immediateMatches=${immediateMatches} deadBoards=${deadBoards} across 500 seeds`);
}

console.log('\n----------------------------------------');
console.log(failing === 0
  ? 'All documented engine reproductions now pass ✅'
  : `${failing} reproduction(s) still fail — the documented bug(s) are present ❌`);
process.exit(failing === 0 ? 0 : 1);
