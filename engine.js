/* =========================================================
   Jewel Blast — pure game engine (DOM-free, testable)
   All logic here operates on a plain 2D array `grid` of gem
   objects { type, special, dir } and is independent of the browser.
   The `dir` field records the orientation a `line` gem was created with
   ('h' = clears its row, 'v' = clears its column) and follows the gem,
   not the triggering run — see BUG-002. `diagonal` records its slope
   ('d+' = slope +1, 'd-' = slope -1) and follows the gem the same way.
   Special placement (BUG-007): compound shapes (T/L junctions, built
   from a horizontal run and a vertical run sharing an intersection
   cell) are detected as ONE shape in findMatches() — the shape owns
   the intersection cell and spawns a single `cross` gem — so the
   order-dependent two-runs-share-a-birth-cell case can no longer reach
   resolveSpecials() from a real board. resolveSpecials() stays as the
   dedupe safety net (see BUG-007): two spawn-bearing entries sharing a
   birth cell dedupe by rank — the strongest special wins (bomb > rainbow >
   cross/diagonal > line, by spawn type); ties fall back to the first run in
   scan order.
   The len → special rule for straight runs lives in exactly one place:
   specialFor() below. Shape families spawn a fixed type instead:
   diagonals spawn `diagonal`, T/L junctions spawn `cross` — the shape
   length does not change the spawn type.
   Match report (BUG-010): findMatches returns { matched, runs, specials } —
   `runs` is every straight run of length >= 3 plus the shape entries
   (diagonals, then T/L junctions); pure straight runs carry
   `spawn` = specialFor(len) (4 → line, 5 → bomb, 6+ → rainbow); shape
   entries carry `shape: 'diagonal'|'cross'` with `spawn` = `diagonal`|`cross`.
   `specials` is only the runs that actually spawn a gem (spawn set).
   Consumers place/keep/clear via `specials`; `runs` is for "which gems were hit".
   Shape detection (FEAT-02): diagonals (slope +1 NW→SE, then slope −1
   NE→SW) are walked for maximal same-type runs of length >= 4; each run is
   claimed atomically (a run touching any already-claimed cell is skipped
   whole). Then cells are scanned top-to-bottom, left-to-right for T/L
   junctions (H >= 3, V >= 3, H + V − 1 >= 6, intersection unclaimed) —
   cells = the union of the two runs. Both shape families carry
   `shape: 'diagonal'|'cross'`; pure straight runs carry `shape: null`.
   Straight-run detection runs unchanged apart from claimed-cell exclusion:
   a straight run that includes a claimed cell is abandoned (not truncated).
   Loaded in the browser via <script src="engine.js"> (before game.js) which
   Blast geometry (collectSpecialClears): `bomb` -> its 3x3 block; `line` -> along
   the gem's own `dir` ('h' = whole row, 'v' = whole column); `cross` -> full row
   AND full column through the birth cell; `diagonal` -> the full diagonal along
   the gem's own `dir` slope ('d+' = slope +1, 'd-' = slope -1), both directions;
   `rainbow` -> every cell containing a gem of the SAME TYPE as the birth cell.
   attaches to window.JewelEngine — this is the SINGLE source of truth for
   every match-3 rule; game.js binds to it instead of re-implementing any
   of it (BUG-008). Also usable from Node tests.
   ========================================================= */

(function (root) {
  'use strict';

  const key = (r, c) => `${r}-${c}`;
  const EMPTY_SET = new Set();

  // The single len → special rule (BUG-010): a run of length >= 6 awards a
  // rainbow, length === 5 awards a bomb, length === 4 awards a line, anything
  // shorter creates nothing.
  function specialFor(len) {
    if (len >= 6) return 'rainbow';
    if (len === 5) return 'bomb';
    if (len === 4) return 'line';
    return null;
  }

  // ---- Match detection ----
  // Returns { matched: Set of "r-c" keys, runs: [{shape, r, c, type, len, dir, spawn}],
  //          specials: runs that actually spawn a gem (spawn set) }.
  // `matched` = shape cells ∪ pure straight-run cells; `runs` = shape entries
  // (diagonals first, then T/L junctions) ∪ pure straight runs; `specials` is
  // exactly the subset whose spawn is set (len >= 4 → line/bomb/rainbow, else null).
  function findMatches(grid, size) {
    const matched = new Set();
    const claimed = new Set();   // cells claimed by the shape pass
    const runs = [];

    // ---- Shape pass: diagonals (slope +1 NW→SE, then slope -1 NE→SW) ----
    for (const dir of ['d+', 'd-']) {
      const lo = dir === 'd+' ? -(size - 1) : 0;
      const hi = dir === 'd+' ? size - 1 : 2 * (size - 1);
      for (let k = lo; k <= hi; k++) {
        // Enumerate the cells on this diagonal (k = r - c for 'd+', r + c for 'd-').
        const cells = [];
        if (dir === 'd+') {
          for (let r = Math.max(0, k); r <= Math.min(size - 1, k + size - 1); r++) {
            cells.push([r, r - k]);
          }
        } else {
          for (let r = Math.max(0, k - (size - 1)); r <= Math.min(size - 1, k); r++) {
            cells.push([r, k - r]);
          }
        }
        if (cells.length < 4) continue;
        // Walk the diagonal for maximal same-type runs.
        let runStart = 0;
        for (let i = 1; i <= cells.length; i++) {
          const same = i < cells.length
            && grid[cells[i][0]]?.[cells[i][1]]
            && grid[cells[i - 1][0]]?.[cells[i - 1][1]]
            && grid[cells[i][0]][cells[i][1]].type === grid[cells[i - 1][0]][cells[i - 1][1]].type;
          if (!same) {
            const len = i - runStart;
            if (len >= 4) {
              const runCells = cells.slice(runStart, i);
              // Atomic claim: if any cell is already claimed, skip the whole run.
              if (!runCells.some(([r, c]) => claimed.has(key(r, c)))) {
                for (const [r, c] of runCells) {
                  matched.add(key(r, c));
                  claimed.add(key(r, c));
                }
                const mid = runCells[Math.floor(len / 2)];
                runs.push({ shape: 'diagonal', r: mid[0], c: mid[1], type: grid[mid[0]][mid[1]]?.type, len, dir, spawn: 'diagonal' });
              }
            }
            runStart = i;
          }
        }
      }
    }

    // ---- Shape pass: T/L junctions (top-to-bottom, left-to-right) ----
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (claimed.has(key(r, c))) continue;
        const gem = grid[r][c];
        if (!gem) continue;
        const type = gem.type;
        // H: the longest horizontal same-type run through (r, c).
        let hStart = c;
        while (hStart > 0 && grid[r][hStart - 1]?.type === type) hStart--;
        let hEnd = c;
        while (hEnd < size - 1 && grid[r][hEnd + 1]?.type === type) hEnd++;
        const H = hEnd - hStart + 1;
        // V: the longest vertical same-type run through (r, c).
        let vStart = r;
        while (vStart > 0 && grid[vStart - 1][c]?.type === type) vStart--;
        let vEnd = r;
        while (vEnd < size - 1 && grid[vEnd + 1][c]?.type === type) vEnd++;
        const V = vEnd - vStart + 1;
        if (H >= 3 && V >= 3 && H + V - 1 >= 6) {
          for (let cc = hStart; cc <= hEnd; cc++) { matched.add(key(r, cc)); claimed.add(key(r, cc)); }
          for (let rr = vStart; rr <= vEnd; rr++) { matched.add(key(rr, c)); claimed.add(key(rr, c)); }
          runs.push({ shape: 'cross', r, c, type, len: H + V - 1, dir: null, spawn: 'cross' });
        }
      }
    }

    // ---- Pure straight runs (unchanged, apart from claimed-cell exclusion) ----
    // A straight run that includes a claimed cell is abandoned (not truncated).
    // horizontal
    for (let r = 0; r < size; r++) {
      let runStart = 0;
      for (let c = 1; c <= size; c++) {
        const same = c < size && grid[r][c] && grid[r][c - 1] && grid[r][c].type === grid[r][c - 1].type;
        if (!same) {
          const len = c - runStart;
          if (len >= 3 && grid[r][runStart] && !runHasClaimed(claimed, r, runStart, c - 1, true)) {
            addRun(matched, r, r, runStart, c - 1);
            const sr = r, sc = runStart + Math.floor(len / 2);
            runs.push({ shape: null, r: sr, c: sc, type: grid[r][sc]?.type, len, dir: 'h', spawn: specialFor(len) });
          }
          runStart = c;
        }
      }
    }

    // vertical
    for (let c = 0; c < size; c++) {
      let runStart = 0;
      for (let r = 1; r <= size; r++) {
        const same = r < size && grid[r][c] && grid[r - 1][c] && grid[r][c].type === grid[r - 1][c].type;
        if (!same) {
          const len = r - runStart;
          if (len >= 3 && grid[runStart][c] && !runHasClaimed(claimed, c, runStart, r - 1, false)) {
            addRun(matched, runStart, r - 1, c, c);
            const sr = runStart + Math.floor(len / 2), sc = c;
            runs.push({ shape: null, r: sr, c: sc, type: grid[sr][sc]?.type, len, dir: 'v', spawn: specialFor(len) });
          }
          runStart = r;
        }
      }
    }

    // `specials` is exactly the runs that actually spawn a gem (spawn set).
    return { matched, runs, specials: runs.filter((run) => run.spawn) };
  }

  // True if any cell in a pure straight run is already claimed by the shape pass.
  // `fixed` is the row (horizontal) or column index (vertical), `start..end`
  // the run's extent along the free axis.
  function runHasClaimed(claimed, fixed, start, end, horizontal) {
    for (let i = start; i <= end; i++) {
      const k = horizontal ? key(fixed, i) : key(i, fixed);
      if (claimed.has(k)) return true;
    }
    return false;
  }

  // Add every cell in the rectangle [rStart..rEnd] x [cStart..cEnd].
  function addRun(set, rStart, rEnd, cStart, cEnd) {
    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) set.add(key(r, c));
    }
  }

  // ---- Rock placement ----
  // Deterministic scatter seeded from `seed` — the caller derives the seed from
  // (runSeed, stageIndex) so the same run always re-creates the same rocks.
  // Never places in the bottom-left trap corner (rows size-2..size-1 × cols 0..2):
  // the planted fallback-board move lives there, so rocks must stay clear of it.
  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function placeRocks(size, count, seed) {
    if (!Number.isInteger(size) || size < 2) {
      throw new Error(`placeRocks: size must be an integer >= 2 (got ${size})`);
    }
    const blocked = new Set();
    if (!Number.isInteger(count) || count <= 0) return blocked;
    const rng = mulberry32(seed);
    const candidates = [];
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        // Trap corner (rows size-2..size-1 × cols 0..2) — the planted move lives here.
        if (r >= size - 2 && c <= 2) continue;
        candidates.push([r, c]);
      }
    }
    // Partial Fisher-Yates so the same seed always selects the same cells.
    for (let i = 0; i < candidates.length; i++) {
      const j = i + Math.floor(rng() * (candidates.length - i));
      const tmp = candidates[i]; candidates[i] = candidates[j]; candidates[j] = tmp;
    }
    for (let i = 0; i < Math.min(count, candidates.length); i++) {
      blocked.add(key(candidates[i][0], candidates[i][1]));
    }
    return blocked;
  }

  // ---- Board building helpers ----
  // A cell may not be placed with a type that would immediately complete a run:
  // a 3-in-a-row horizontally or vertically, or a diagonal run of 4 (three cells
  // immediately up-left / up-right). One function covers both the constructor
  // guarantee and the fallback board's match-free invariant.
  function createsMatchAt(grid, r, c, type) {
    if (c >= 2 && grid[r][c - 1]?.type === type && grid[r][c - 2]?.type === type) return true;
    if (r >= 2 && grid[r - 1]?.[c]?.type === type && grid[r - 2]?.[c]?.type === type) return true;
    if (r >= 3 && c >= 3 && grid[r - 1]?.[c - 1]?.type === type && grid[r - 2]?.[c - 2]?.type === type && grid[r - 3]?.[c - 3]?.type === type) return true;
    if (r >= 3 && grid[r - 1]?.[c + 1]?.type === type && grid[r - 2]?.[c + 2]?.type === type && grid[r - 3]?.[c + 3]?.type === type) return true;
    return false;
  }

  function inBounds(r, c, size) {
    return r >= 0 && r < size && c >= 0 && c < size;
  }

  // ---- Swap ----
  function swap(grid, r1, c1, r2, c2) {
    const tmp = grid[r1][c1];
    grid[r1][c1] = grid[r2][c2];
    grid[r2][c2] = tmp;
  }

  // ---- Gravity + refill ----
  // With an optional `blocked` set, gravity flows within each contiguous
  // run of non-blocked cells in a column — a rock splits the column into
  // segments and gems never cross the rock. Blocked cells stay null (never
  // move into, never get a gem).
  function applyGravity(grid, size, makeGem, blockedSet) {
    const blocked = blockedSet || EMPTY_SET;
    const isBlocked = (r, c) => blocked.has(key(r, c));
    for (let c = 0; c < size; c++) {
      let segmentEnd = size - 1;
      while (segmentEnd >= 0) {
        // Skip rock cells at the bottom of the column.
        while (segmentEnd >= 0 && isBlocked(segmentEnd, c)) segmentEnd--;
        if (segmentEnd < 0) break;
        // Find the start of the segment: walk up while the cell above is live.
        let segmentStart = segmentEnd;
        while (segmentStart > 0 && !isBlocked(segmentStart - 1, c)) segmentStart--;
        // Segment = [segmentStart, segmentEnd]. Pack gems down within it.
        let writeRow = segmentEnd;
        for (let r = segmentEnd; r >= segmentStart; r--) {
          if (grid[r][c]) {
            if (writeRow !== r) {
              grid[writeRow][c] = grid[r][c];
              grid[r][c] = null;
            }
            writeRow--;
          }
        }
        // Fill the remaining (top) rows of the segment with new gems.
        for (let r = writeRow; r >= segmentStart; r--) {
          grid[r][c] = makeGem();
        }
        segmentEnd = segmentStart - 1; // continue above the rock
      }
    }
  }

  // ---- Possible move detection ----
  // An optional `blocked` set excludes rocks: swaps touching a blocked cell
  // are skipped entirely (a swap that lands on a rock is impossible).
  function hasPossibleMove(grid, size, blockedSet) {
    const blocked = blockedSet || EMPTY_SET;
    const isLive = (r, c) => inBounds(r, c, size) && !blocked.has(key(r, c));
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (!isLive(r, c)) continue;
        if (c + 1 < size && isLive(r, c + 1)) {
          swap(grid, r, c, r, c + 1);
          const ok = findMatches(grid, size).matched.size > 0;
          swap(grid, r, c, r, c + 1);
          if (ok) return true;
        }
        if (r + 1 < size && isLive(r + 1, c)) {
          swap(grid, r, c, r + 1, c);
          const ok = findMatches(grid, size).matched.size > 0;
          swap(grid, r, c, r + 1, c);
          if (ok) return true;
        }
      }
    }
    return false;
  }

  // ---- Special gem area clears ----
  // A special gem detonates when it is PART of a match, so the source of truth is
  // the `matched` cell set — never the run metadata from findMatches(), which only
  // describes where a NEW special would be born (that is a different question,
  // see BUG-001). Blast geometry: `bomb` -> its 3x3 block; `line` -> along the
  // gem's own `dir` ('h' = whole row, 'v' = whole column). A line gem with no
  // recorded orientation clears row AND column — recording the orientation on the
  // gem is BUG-002.
  // `cross` -> full row AND full column through the birth cell (dir: null).
  // `diagonal` -> the full diagonal along the gem's own slope ('d+' = slope +1,
  //   'd-' = slope -1), both directions, through the birth cell.
  // `rainbow` -> every cell containing a gem of the SAME TYPE as the birth cell
  //   anywhere on the board (dir: null).
  function collectSpecialClears(matched, grid, size, blockedSet) {
    const extra = new Set();
    if (!matched || !grid) return extra;
    const blocked = blockedSet || EMPTY_SET;
    for (const k of matched) {
      const [r, c] = k.split('-').map(Number);
      const gem = grid[r]?.[c];
      if (!gem || !gem.special) continue;
      if (gem.special === 'bomb') {
        for (let dr = -1; dr <= 1; dr++) {
          for (let dc = -1; dc <= 1; dc++) {
            const nr = r + dr, nc = c + dc;
            if (inBounds(nr, nc, size)) extra.add(key(nr, nc));
          }
        }
      } else if (gem.special === 'line') {
        const dirs = gem.dir === 'h' ? ['h'] : gem.dir === 'v' ? ['v'] : ['h', 'v'];
        for (const d of dirs) {
          if (d === 'h') {
            for (let c2 = 0; c2 < size; c2++) extra.add(key(r, c2));
          } else {
            for (let r2 = 0; r2 < size; r2++) extra.add(key(r2, c));
          }
        }
      } else if (gem.special === 'cross') {
        for (let c2 = 0; c2 < size; c2++) extra.add(key(r, c2));
        for (let r2 = 0; r2 < size; r2++) extra.add(key(r2, c));
      } else if (gem.special === 'diagonal') {
        if (gem.dir === 'd+') {
          // slope +1 (NW -> SE): cells where r - c = r0 - c0
          const k2 = r - c;
          for (let r2 = Math.max(0, k2); r2 <= Math.min(size - 1, k2 + size - 1); r2++) {
            extra.add(key(r2, r2 - k2));
          }
        } else if (gem.dir === 'd-') {
          // slope -1 (NE -> SW): cells where r + c = r0 + c0
          const k2 = r + c;
          for (let r2 = Math.max(0, k2 - (size - 1)); r2 <= Math.min(size - 1, k2); r2++) {
            extra.add(key(r2, k2 - r2));
          }
        } else {
          // No recorded slope — treat it as a d+ diagonal (defensive fallback).
          const k2 = r - c;
          for (let r2 = Math.max(0, k2); r2 <= Math.min(size - 1, k2 + size - 1); r2++) {
            extra.add(key(r2, r2 - k2));
          }
        }
      } else if (gem.special === 'rainbow') {
        const type = grid[r][c].type;
        for (let r2 = 0; r2 < size; r2++) {
          for (let c2 = 0; c2 < size; c2++) {
            if (grid[r2]?.[c2]?.type === type) extra.add(key(r2, c2));
          }
        }
      }
    }
    // Rocks are never cleared by a blast — drop any blast cells that land on one.
    if (blocked.size) {
      for (const k of [...extra]) {
        if (blocked.has(k)) extra.delete(k);
      }
    }
    return extra;
  }
  // ---- Clear-set builder ----
  // Returns the set of cells to actually clear: every matched cell EXCEPT
  // the birth cell of each newly-created special. This keeps a just-made
  // special gem on the board instead of popping it in the same cascade.
  // The optional `extra` set adds blast cells (from pre-existing specials)
  // to the clear set — with the same keep rule — so the shipped game and the
  // Node tests share one implementation.
  // All entries in `specials` actually spawn a gem (len >= 4) — see findMatches.
  function popSet(matched, specials, extra) {
    const keep = new Set();
    for (const sp of specials || []) keep.add(key(sp.r, sp.c));
    const out = new Set();
    for (const k of matched) if (!keep.has(k)) out.add(k);
    if (extra) for (const k of extra) if (!keep.has(k)) out.add(k);
    return out;
  }

  // ---- Special resolution (BUG-007) ----
  // Two runs can share one birth cell (a plus / T shape). The strongest special
  // wins deterministically: bomb > rainbow > cross/diagonal > line (by spawn
  // type, the rule FEAT-03 owns). Ties fall back to the first run in scan order
  // (the horizontal one). Returns one winning special per birth cell.
  function resolveSpecials(specials) {
    // Rank derives from the spawn type (not the length): bomb 100, rainbow 90,
    // cross 80, diagonal 80, line 70, anything else 10. Ties fall back to the
    // first run in scan order (strict > keeps the original entry).
    const rank = (sp) => {
      if (sp.spawn === 'bomb') return 100;
      if (sp.spawn === 'rainbow') return 90;
      if (sp.spawn === 'cross') return 80;
      if (sp.spawn === 'diagonal') return 80;
      if (sp.spawn === 'line') return 70;
      return 10;
    };
    const best = new Map();
    for (const sp of specials) {
      const k = key(sp.r, sp.c);
      const prev = best.get(k);
      if (!prev || rank(sp) > rank(prev)) best.set(k, sp);
    }
    return Array.from(best.values());
  }

  // ---- Scoring (single rule) ----
  // points = clearedCells × matchBase × chainMultiplier, where
  //   chainMultiplier = 1 + chain × chainBonus / 100
  // `clearedCells` is the size of the set actually removed (clearAll — the
  // birth cell of a newly-created special is excluded by popSet). Blast cells
  // are counted at the current chain level; a blast does NOT itself start a
  // new chain — the resulting cascade does. `chain` is the cascade depth
  // (0 = the player's swap).
  function scoreFor(clearedCells, chain, matchBase, chainBonus) {
    const mult = 1 + chain * chainBonus / 100;
    return Math.round(clearedCells * matchBase * mult);
  }

  // ---- Starting-board construction ----
  // Match-free by construction: at each cell, exclude every type that would
  // immediately complete a run of 3 (two cells to the left, two above). At
  // most 2 of gemTypes types are excluded at a given cell, so at least
  // gemTypes - 2 remain valid — no attempt cap, always terminates. If the
  // result has no legal move (rare — a dead board is possible even with
  // no immediate matches), fall back to a deterministic, verified board
  // (see makeFallbackBoard). Requires gemTypes >= 3, size >= 2.
  function buildBoard(size, gemTypes, randomFn, blockedSet) {
    if (!Number.isInteger(size) || size < 2) {
      throw new Error(`buildBoard: size must be an integer >= 2 (got ${size})`);
    }
    if (!Number.isInteger(gemTypes) || gemTypes < 3) {
      throw new Error(`buildBoard: gemTypes must be an integer >= 3 (got ${gemTypes})`);
    }
    const blocked = blockedSet || EMPTY_SET;
    const grid = [];
    for (let r = 0; r < size; r++) {
      const row = [];
      grid.push(row); // push first so createsMatchAt can read this row while filling it
      for (let c = 0; c < size; c++) {
        if (blocked.has(key(r, c))) {
          // Rock cells never contain gems — leave null.
          row.push(null);
          continue;
        }
        const allowed = [];
        for (let t = 0; t < gemTypes; t++) {
          if (!createsMatchAt(grid, r, c, t)) allowed.push(t);
        }
        // allowed is empty only in dense regions with gemTypes <= 4 (at most four
        // types are excluded per cell: horizontal, vertical, two diagonal slopes).
        // Never pick an undefined type — fall back to the lowest-index type then.
        const idx = Math.floor(randomFn() * allowed.length);
        row.push(gem(allowed.length ? allowed[Math.min(idx, allowed.length - 1)] : 0));
      }
    }
    if (hasPossibleMove(grid, size, blocked)) return grid;
    return makeFallbackBoard(size, gemTypes, blocked);
  }

  // ---- Fallback board ----
  // Deterministic, match-free with one planted legal move — first-fit
  // construction under the same exclusion rule as buildBoard (no straight
  // 3-runs, no diagonal 4-runs), plus a controlled trap in the bottom-left corner:
  // bottom row cols 0..2 = 2, 2, (2+1) % gemTypes, cell below (row size-2, col 2) = 2.
  // Swapping (size-1, 2) <-> (size-2, 2) then makes bottom row cols 0..2 = 2, 2, 2.
  // NOTE: plain repeating patterns are all dead boards (no legal move) — do NOT
  // use one as the fallback; and a pattern that is constant along a diagonal
  // would trip the new diagonal-run detection.
  function makeFallbackBoard(size, gemTypes, blockedSet) {
    const blocked = blockedSet || EMPTY_SET;
    const grid = [];
    for (let r = 0; r < size; r++) {
      const row = [];
      grid.push(row); // push first so createsMatchAt can read this row while filling it
      for (let c = 0; c < size; c++) {
        if (blocked.has(key(r, c))) {
          row.push(null); // rocks never contain gems
          continue;
        }
        const allowed = [];
        for (let t = 0; t < gemTypes; t++) {
          if (!createsMatchAt(grid, r, c, t)) allowed.push(t);
        }
        // First-fit keeps the board deterministic. Degenerate cells (dense
        // region, gemTypes <= 4) fall back to the lowest-index type.
        row.push(gem(allowed.length ? allowed[0] : 0));
      }
    }
    if (size >= 3 && gemTypes >= 3) {
      const bottom = size - 1;
      // Trap cells are never rocks (placeRocks keeps the trap corner clear),
      // but skip defensively if a future caller blocks them.
      if (!blocked.has(key(bottom, 0))) grid[bottom][0] = gem(2);
      if (!blocked.has(key(bottom, 1))) grid[bottom][1] = gem(2);
      if (!blocked.has(key(bottom, 2))) grid[bottom][2] = gem((2 + 1) % gemTypes);
      if (!blocked.has(key(size - 2, 2))) grid[size - 2][2] = gem(2);
    }
    return grid;
  }

  // ---- Test helpers ----
  function makeGrid(size, fill) {
    const g = [];
    for (let r = 0; r < size; r++) {
      g[r] = [];
      for (let c = 0; c < size; c++) {
        g[r][c] = typeof fill === 'function' ? fill(r, c) : fill;
      }
    }
    return g;
  }

  function gem(type, special = null, dir = null) {
    return { type, special, dir };
  }

  const api = {
    key, findMatches, scoreFor, addRun, popSet, createsMatchAt, inBounds, swap, applyGravity, hasPossibleMove, collectSpecialClears, resolveSpecials, specialFor, makeGrid, gem, buildBoard, makeFallbackBoard, placeRocks,
  };

  root.JewelEngine = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(this);
