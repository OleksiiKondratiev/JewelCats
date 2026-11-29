# FEAT-02 — Richer matching types (diagonal + T/L)

| Field | Value |
|---|---|
| ID | FEAT-02 |
| Item | #2 — richer matching types feeding #3 |
| Status | Implemented (issue #23) |
| Component | `engine.js` `findMatches`, `specialFor`, `createsMatchAt`, `makeFallbackBoard` |
| Affected lines | `engine.js:52-60` (specialFor), `engine.js:65-181` (findMatches), `engine.js:1-37` (header), `engine.js:204-216` (createsMatchAt), `engine.js:390-414` (makeFallbackBoard) |
| Validation | `node tests/engine.test.js` (152 assertions, green) + `node docs/bugs/repro.js` (BUG-001/002/003/007/010 PASS) |

> **Implementation note (2026-11-28):** shipped. The `findMatches` shape pass now runs
> diagonals → T/L junctions → straight runs (see `engine.js:65-181`). Two supporting
> changes were required for the match-free contract to hold:
> - `createsMatchAt` (engine.js:204-216) also excludes diagonal completions (up-left and
>   up-right rays, 3 cells back) — without this the starting board would contain diagonal
>   runs of ≥ 4 that the shape pass detects.
> - `buildBoard` (engine.js:354-388) falls back to type 0 when no type is valid (empty
>   `allowed` set) — defensive; `makeFallbackBoard` replaces the old plain-diagonal
>   pattern with a deterministic first-fit construction that is match-free under the new
>   detection (straight + diagonal) and keeps the bottom-row trap (rows 0..2 of the last
>   columns = 2,2,(2+1)%gemTypes; row size−2 col 2 = 2).
> - BUG-007's two-runs-share-a-birth-cell scenario is superseded by the compound-shape
>   contract (one cross, len 8) — the old `(r + 2 * c) % 6` fixture produced a diagonal
>   false positive, so the tests/harness use `(c + 2 * r) % 6` (match-free) instead.

## Symptom (what today does — pre-implementation baseline, superseded)

`findMatches` (engine.js:42-82) detects only horizontal and vertical straight runs of the same
type (len ≥ 3). A T/L shape is recorded as two straight runs sharing a cell and clears 5 cells;
it spawns nothing (BUG-007 territory). A diagonal line is not detected at all. A run of 4 spawns
a `line`; a run of 5 spawns a `bomb`; anything longer also spawns a `bomb`.

> This is the baseline this feature replaced — see the implementation note above for the shipped
> state. Do not re-read the contract below as a description of current code without checking
> `engine.js`.

## Goal

Detect two more shape families — straight diagonals and T/L junctions — and spawn a new special
from each. Cells of a big shape are excluded from straight-run detection; small shapes clear
exactly as today (no special). Straight runs are untouched apart from the len → special rule.

## Exact contract

### Shape detection (new pass, before straight runs)

1. **Diagonals** (slope +1: cell `r+1, c+1`; slope −1: cell `r+1, c−1`): scan NW→SE diagonals
   top-left to bottom-right, then NE→SW diagonals. Walk each diagonal for maximal runs of the
   same type with **length ≥ 4**. Each run is claimed atomically: if any cell is already
   claimed by an earlier run, the whole run is skipped.
   - Diagonal-run entry: `{shape: 'diagonal', r: middleCell.row, c: middleCell.col, type, len, dir: 'd+'|'d-', spawn: 'diagonal'}`.
   - Middle cell = runStart + `Math.floor(len / 2)` along the run, same rule as straight runs
     (engine.js:55 / engine.js:72).
2. **T/L junctions**: scan cells top-to-bottom, left-to-right. For each cell `(r, c)`:
   - Let `H` = the longest horizontal same-type run through `(r, c)`, `V` = the longest
     vertical same-type run through `(r, c)`.
   - If `H ≥ 3`, `V ≥ 3`, `H + V − 1 ≥ 6` (distinct cells ≥ 6) and `(r, c)` is not already
     claimed: claim the shape. Cells = the union of the two runs.
   - T/L entry: `{shape: 'cross', r: intersection.row, c: intersection.col, type, len: H + V − 1, dir: null, spawn: 'cross'}`.
3. **Straight-run detection** runs unchanged (engine.js:47-61 / 63-78), except that cells
   already claimed by the shape pass are skipped; a straight run that includes a claimed cell is
   abandoned (not truncated).
4. `matched` = shape cells ∪ pure straight-run cells. `runs` = shape entries ∪ pure straight
   runs (shape entries carry `shape: 'diagonal'|'cross'`; pure straight runs carry `shape: null`).
   `specials` = runs whose `spawn` is set.

Small shapes clear as today:
- Diagonal runs of < 4 cells are not detected (unchanged — invisible).
- A T/L with < 6 distinct cells is not claimed by the shape pass; its cells are left for the
  straight detector, which records the two straight runs with their own `spawn` (4 → line,
  5 → bomb, 6+ → rainbow). A small T/L may still produce two straight runs that spawn
  `line`/`bomb` exactly as today.

### Straight len → special rule (changed)

`specialFor` (engine.js:31-35) becomes:

```js
function specialFor(len) {
  if (len >= 6) return 'rainbow';
  if (len === 5) return 'bomb';
  if (len === 4) return 'line';
  return null;
}
```

That is: 4 → line (unchanged), 5 → bomb (unchanged), **6+ → rainbow** (new).

### Birth cells

| Shape | Birth cell |
|---|---|
| Diagonal run | Run's middle cell |
| T/L shape | The intersection cell |
| Straight run | Run's middle cell (unchanged) |

No two spawn-bearing entries can share a birth cell after exclusion (a diagonal's middle cell
and a T/L's intersection are claimed; a pure straight run including them is abandoned) — the
`resolveSpecials` dedupe stays as the safety net.

### Out of scope (unchanged)

- X shapes (two diagonal runs through one cell): not detected; the first diagonal to claim is
  used, the second is skipped. No special spawns from diagonals below 4.
- Diagonal-only runs with a knight/other slope: not detected.

## Files touched

- `engine.js` — `specialFor` (rainbow), `findMatches` (shape pass: diagonals → T/L → straights,
  atomic claim, abandon-not-truncate), header comment, `createsMatchAt` (diagonal exclusion),
  `buildBoard` (empty-allowed fallback), `makeFallbackBoard` (deterministic first-fit),
  `resolveSpecials` (rank rule: bomb > rainbow > cross/diagonal > line, by spawn type)
- `game.js` — nothing in this feature (the spawn types flow through the existing `placed` loop;
  placement for `cross`/`diagonal`/`rainbow` lands in FEAT-03, landed 2026-11-29)
- `tests/engine.test.js` — new assertions (diagonal runs, T/L junctions, straight-run rainbows,
  BUG-007 contract, match-free fixtures)
- `docs/bugs/repro.js` — BUG-007 check rewritten to the compound-shape contract
- `docs/bugs/BUG-007-*.md` — rewritten to the compound-shape contract (superseded)

## Validation gate

- `node tests/engine.test.js` — green, 152 assertions. Assertions now in place:
  - Diagonal run of 4 spawns a `diagonal` special at the middle cell; cells cleared.
  - Diagonal run of 3 is not detected (invisible).
  - Diagonal run of ≥ 4 excludes its cells from straight detection (no line/bomb/rainbow from
    an overlapping straight run).
  - T/L of 6+ distinct cells spawns a `cross` at the intersection; diagonal-run exclusion.
  - T/L of 5 cells → two straight runs with no special (when the runs are 3 each) or their own
    spawns (4/5) — matches today.
  - Straight run of 6+ spawns a `rainbow` at the middle cell.
  - Pure straight run untouched (4 → line, 5 → bomb, 6+ → rainbow).
  - `resolveSpecials` rank rule: bomb (100) > rainbow (90) > cross/diagonal (80) > line (70);
    a same-rank tie keeps the first run in scan order.
- `node docs/bugs/repro.js` — BUG-001/002/003/007/010 PASS (green, incl. the rewritten BUG-007
  check).

## Risks

- Overlapping shapes (X) — handled by priority + atomic claim, but the exact behavior is a
  product decision; the doc pins it so a later reader can verify.
- Engine performance — the shape pass adds per-cell work; bounded by `size²` per pass, same as
  today. Flag if the 8×8 board shows measurable regression in the console.
- The `dir` value set grows (`d+`/`d-`) — any downstream consumer reading `dir` must be updated
  (FEAT-03 covers this).
