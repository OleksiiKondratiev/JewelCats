# BUG-007 — Two runs sharing one birth cell: order-dependent special (superseded by FEAT-02)

| Field | Value |
|---|---|
| ID | BUG-007 |
| Severity | Medium |
| Type | Gameplay defect (order-dependent behaviour) |
| Status | Fixed (repro PASS) — superseded by FEAT-02 compound-shape detection |
| Component | `engine.js` `findMatches()` (shape pass), `resolveSpecials()` (dedupe safety net) |
| Affected lines | `engine.js` `findMatches()` shape pass, `resolveSpecials()` |
| Repro | `node docs/bugs/repro.js` → `PASS [BUG-007]` |

## Symptom

For a plus / T shape whose horizontal and vertical runs share the same center cell, the special
that ends up on the board depended on the **order in which `findMatches()` happened to scan**
(horizontal rows before vertical columns), not on which run was longer. A 5-run that should
have awarded a bomb silently downgraded to a line blaster because a 4-run crossing the same
cell was processed afterwards.

## Reproduction steps (original defect)

```js
const g = E.makeGrid(8, (r, c) => E.gem((r + 2 * c) % 6));
for (let c = 1; c <= 5; c++) g[3][c] = E.gem(4); // horizontal run of 5, center (3,3)
for (let r = 1; r <= 4; r++) g[r][3] = E.gem(4); // vertical   run of 4, center (3,3)
const { specials } = E.findMatches(g, 8);
// then apply game.js' placement loop:
for (const sp of specials)
  if (sp.len >= 5) g[sp.r][sp.c] = { ...g[sp.r][sp.c], special: 'bomb' };
  else if (sp.len === 4) g[sp.r][sp.c] = { ...g[sp.r][sp.c], special: 'line' };
```

Observed (pre-FEAT-02): `specials` carried two entries sharing (3,3) — the vertical 4-run was
processed last, so the cell ended up a plain `line` despite the 5-run.

## Expected behaviour (as fixed, and superseded by FEAT-02)

The best reward for the shape must win deterministically. FEAT-02 goes one step further: a
compound junction is no longer two runs at all — it is **one shape** detected atomically in
`findMatches()`, spawning a single `cross` gem at the intersection cell. The two-run
order-dependent split can no longer reach `resolveSpecials()` from a real board.

## Actual behaviour (current, FEAT-02)

`findMatches()` detects a T/L junction (H >= 3, V >= 3, H + V - 1 >= 6) as ONE shape:

- the shape owns the intersection cell;
- the shape spawns a single `cross` gem (`spawn: 'cross'`) at the intersection;
- `len` = H + V - 1 (distinct cells, intersection counted once);
- the shape is claimed atomically — a shape whose intersection is already claimed is skipped;
- detection order is diagonals, then T/L junctions, then straight runs; cells already claimed
  by a shape are skipped in the straight pass.

`resolveSpecials()` stays as the dedupe safety net for hand-built specials (two spawn-bearing
entries sharing a birth cell): the strongest special wins (bomb > rainbow > cross/diagonal >
line, by spawn type); ties fall back to the first run in scan order. Under FEAT-02 this path is
not reachable from a real board.

## Acceptance criteria

- [x] `docs/bugs/repro.js` reports `PASS [BUG-007]` — the 5+4 junction spawns ONE cross (len 8).
- [x] Unit tests assert the compound-shape contract for len 5 + len 4 and len 4 + len 4
      (both orientations) → ONE `cross` at the intersection.
- [x] The contract is written down in `engine.js`'s header comment.

## Related

FEAT-02 (`docs/features/matching-types.md`), FEAT-03 (cross/diagonal/rainbow placement),
BUG-002 (orientation of the winning special), BUG-010 (phantom entries polluting the list),
BUG-008.
