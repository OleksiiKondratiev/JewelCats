/* =========================================================
   Jewel Blast — pure game engine (DOM-free, testable)
   All logic here operates on a plain 2D array `grid` of gem
   objects { type, special, dir } and is independent of the browser.
   The `dir` field records the orientation a `line` gem was created with
   ('h' = clears its row, 'v' = clears its column) and follows the gem,
   not the triggering run — see BUG-002.
   Special placement (BUG-007): when two runs share one birth cell (a
   plus / T shape), the longest run wins — a run of length >= 5 awards a
   bomb, length === 4 awards a line. Ties fall back to the first run in
   scan order (the horizontal one, since findMatches scans rows first).
   The len → special rule lives in exactly one place: specialFor() below.
   Match report (BUG-010): findMatches returns { matched, runs, specials } —
   `runs` is every run of length >= 3, each carrying `spawn` = specialFor(len)
   (len >= 5 → bomb, len === 4 → line, else null); `specials` is only the runs
   that actually spawn a gem (spawn set). Consumers place/keep/clear via
   `specials`; `runs` is for "which gems were hit".
   Loaded in the browser via <script src="engine.js"> (before game.js) which
   attaches to window.JewelEngine — this is the SINGLE source of truth for
   every match-3 rule; game.js binds to it instead of re-implementing any
   of it (BUG-008). Also usable from Node tests.
   ========================================================= */

(function (root) {
  'use strict';

  const key = (r, c) => `${r}-${c}`;

  // The single len → special rule (BUG-010): a run of length >= 5 awards a
  // bomb, length === 4 awards a line, anything shorter creates nothing.
  function specialFor(len) {
    if (len >= 5) return 'bomb';
    if (len === 4) return 'line';
    return null;
  }

  // ---- Match detection ----
  // Returns { matched: Set of "r-c" keys, runs: [{r,c,type,len,dir,spawn}],
  //          specials: runs that actually spawn a gem (spawn set) }.
  // Every run of length >= 3 is recorded in `runs`; `specials` is exactly the
  // subset whose len >= 4 (spawn = 'line' or 'bomb').
  function findMatches(grid, size) {
    const matched = new Set();
    const runs = [];

    // horizontal
    for (let r = 0; r < size; r++) {
      let runStart = 0;
      for (let c = 1; c <= size; c++) {
        const same = c < size && grid[r][c] && grid[r][c - 1] && grid[r][c].type === grid[r][c - 1].type;
        if (!same) {
          const len = c - runStart;
          if (len >= 3 && grid[r][runStart]) {
            addRun(matched, r, r, runStart, c - 1);
            const sr = r, sc = runStart + Math.floor(len / 2);
            runs.push({ r: sr, c: sc, type: grid[r][sc]?.type, len, dir: 'h', spawn: specialFor(len) });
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
          if (len >= 3 && grid[runStart][c]) {
            addRun(matched, runStart, r - 1, c, c);
            const sr = runStart + Math.floor(len / 2), sc = c;
            runs.push({ r: sr, c: sc, type: grid[sr][sc]?.type, len, dir: 'v', spawn: specialFor(len) });
          }
          runStart = r;
        }
      }
    }

    // `specials` is exactly the runs that actually spawn a gem (spawn set).
    return { matched, runs, specials: runs.filter((run) => run.spawn) };
  }

  // Add every cell in the rectangle [rStart..rEnd] x [cStart..cEnd].
  function addRun(set, rStart, rEnd, cStart, cEnd) {
    for (let r = rStart; r <= rEnd; r++) {
      for (let c = cStart; c <= cEnd; c++) set.add(key(r, c));
    }
  }

  // ---- Board building helpers ----
  function createsMatchAt(grid, r, c, type) {
    if (c >= 2 && grid[r][c - 1]?.type === type && grid[r][c - 2]?.type === type) return true;
    if (r >= 2 && grid[r - 1]?.[c]?.type === type && grid[r - 2]?.[c]?.type === type) return true;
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
  function applyGravity(grid, size, makeGem) {
    for (let c = 0; c < size; c++) {
      let writeRow = size - 1;
      for (let r = size - 1; r >= 0; r--) {
        if (grid[r][c]) {
          if (writeRow !== r) {
            grid[writeRow][c] = grid[r][c];
            grid[r][c] = null;
          }
          writeRow--;
        }
      }
      for (let r = writeRow; r >= 0; r--) {
        grid[r][c] = makeGem();
      }
    }
  }

  // ---- Possible move detection ----
  function hasPossibleMove(grid, size) {
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        if (c + 1 < size) {
          swap(grid, r, c, r, c + 1);
          const ok = findMatches(grid, size).matched.size > 0;
          swap(grid, r, c, r, c + 1);
          if (ok) return true;
        }
        if (r + 1 < size) {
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
  function collectSpecialClears(matched, grid, size) {
    const extra = new Set();
    if (!matched || !grid) return extra;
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
  // Two runs can share one birth cell (a plus / T shape). The longest run
  // wins deterministically: a run of length >= 5 awards a bomb, length === 4
  // awards a line. Ties fall back to the first run in scan order (the
  // horizontal one). Returns one winning special per birth cell.
  function resolveSpecials(specials) {
    // Rank derives from the single len → special rule (specialFor): a bomb
    // (len >= 5) beats a line (len === 4); the tie rule is scan order.
    const rank = (sp) => (specialFor(sp.len) === 'bomb' ? 2 : 1);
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
  function buildBoard(size, gemTypes, randomFn) {
    if (!Number.isInteger(size) || size < 2) {
      throw new Error(`buildBoard: size must be an integer >= 2 (got ${size})`);
    }
    if (!Number.isInteger(gemTypes) || gemTypes < 3) {
      throw new Error(`buildBoard: gemTypes must be an integer >= 3 (got ${gemTypes})`);
    }
    const grid = [];
    for (let r = 0; r < size; r++) {
      const row = [];
      grid.push(row); // push first so createsMatchAt can read this row while filling it
      for (let c = 0; c < size; c++) {
        const allowed = [];
        for (let t = 0; t < gemTypes; t++) {
          if (!createsMatchAt(grid, r, c, t)) allowed.push(t);
        }
        // allowed is never empty (at most 2 types are excluded per cell), but
        // clamp defensively rather than picking an undefined type.
        const idx = Math.floor(randomFn() * allowed.length);
        row.push(gem(allowed[Math.min(idx, allowed.length - 1)]));
      }
    }
    if (hasPossibleMove(grid, size)) return grid;
    return makeFallbackBoard(size, gemTypes);
  }

  // ---- Fallback board ----
  // Deterministic, match-free with one planted legal move — the plain diagonal
  // pattern plus a controlled trap in the bottom-left corner (verified in the
  // test suite: 0 matches and hasPossibleMove === true, every size >= 3):
  // bottom row cols 0..2 = 2, 2, (2+1) % gemTypes, cell below (row size-2, col 2) = 2.
  // Swapping (size-1, 2) <-> (size-2, 2) then makes bottom row cols 0..2 = 2, 2, 2.
  // NOTE: plain repeating patterns are all dead boards (no legal move) — do NOT
  // use one as the fallback.
  function makeFallbackBoard(size, gemTypes) {
    const grid = makeGrid(size, (r, c) => gem((r + c) % gemTypes));
    if (size >= 3 && gemTypes >= 3) {
      const bottom = size - 1;
      grid[bottom][0] = gem(2);
      grid[bottom][1] = gem(2);
      grid[bottom][2] = gem((2 + 1) % gemTypes);
      grid[size - 2][2] = gem(2);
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
    key, findMatches, scoreFor, addRun, popSet, createsMatchAt, inBounds, swap, applyGravity, hasPossibleMove, collectSpecialClears, resolveSpecials, specialFor, makeGrid, gem, buildBoard, makeFallbackBoard,
  };

  root.JewelEngine = api;
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
})(this);
