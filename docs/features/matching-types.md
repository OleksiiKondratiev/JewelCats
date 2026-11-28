# FEAT-02 — Richer matching types (diagonal + T/L)

| Field | Value |
|---|---|
| ID | FEAT-02 |
| Item | #2 — richer matching types feeding #3 |
| Status | Planned |
| Component | `engine.js` `findMatches`, `specialFor` |
| Affected lines | `engine.js:29-35` (specialFor), `engine.js:42-82` (findMatches), `engine.js:1-22` (header) |
| Validation | `node tests/engine.test.js` (new assertions required) + `node docs/bugs/repro.js` (BUG-001/002/003/007/010 must stay green) |

## Symptom (what today does)

`findMatches` (engine.js:42-82) detects only horizontal and vertical straight runs of the same
type (len ≥ 3). A T/L shape is recorded as two straight runs sharing a cell and clears 5 cells;
it spawns nothing (BUG-007 territory). A diagonal line is not detected at all. A run of 4 spawns
a `line`; a run of 5 spawns a `bomb`; anything longer also spawns a `bomb`.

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

- `engine.js` — `specialFor`, `findMatches` (+ header comment), `resolveSpecials` (dedupe rule
  unchanged, doc only)
- `game.js` — nothing (the spawn types flow through the existing `placed` loop; placement for
  `cross`/`diagonal`/`rainbow` lands in FEAT-03)
- `tests/engine.test.js` — new assertions

## Validation gate

- `node tests/engine.test.js` — must stay green; **new assertions**:
  - Diagonal run of 4 spawns a `diagonal` special at the middle cell; cells cleared.
  - Diagonal run of 3 is not detected (invisible).
  - Diagonal run of ≥ 4 excludes its cells from straight detection (no line/bomb/rainbow from
    an overlapping straight run).
  - T/L of 6+ distinct cells spawns a `cross` at the intersection; diagonal-run exclusion.
  - T/L of 5 cells → two straight runs with no special (when the runs are 3 each) or their own
    spawns (4/5) — matches today.
  - Straight run of 6+ spawns a `rainbow` at the middle cell.
  - Pure straight run untouched (4 → line, 5 → bomb, 6+ → rainbow).
- `node docs/bugs/repro.js` — BUG-001/002/003/007/010 must stay PASS (the new shapes must not
  regress the existing special-gem rules).

## Risks

- Overlapping shapes (X) — handled by priority + atomic claim, but the exact behavior is a
  product decision; the doc pins it so a later reader can verify.
- Engine performance — the shape pass adds per-cell work; bounded by `size²` per pass, same as
  today. Flag if the 8×8 board shows measurable regression in the console.
- The `dir` value set grows (`d+`/`d-`) — any downstream consumer reading `dir` must be updated
  (FEAT-03 covers this).
