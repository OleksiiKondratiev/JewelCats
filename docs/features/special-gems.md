# FEAT-03 — New special-gem mechanics (cross / diagonal / rainbow)

| Field | Value |
|---|---|
| ID | FEAT-03 |
| Item | #3 — new special-gem mechanics |
| Status | Implemented (2026-11-29) |
| Component | `engine.js` `collectSpecialClears`, `resolveSpecials`, `specialFor`, `popSet`; `game.js` placement, rendering |
| Affected lines | `engine.js:277-328` (collectSpecialClears) |
| Validation | `node tests/engine.test.js` (152 assertions, green) + `node docs/bugs/repro.js` (BUG-001/002/003/007/009/010 PASS) |

Depends on FEAT-02 (the shapes and the len → special rule). The spawn types this doc owns are
`cross`, `diagonal` and `rainbow`; `line` and `bomb` stay exactly as today.

## Symptom (what today's engine does)

Only `bomb` and `line` exist. Blast geometry (engine.js:164-180): a `bomb` clears a 3×3 block; a
`line` clears its whole row (`dir: 'h'`) or whole column (`dir: 'v'`); a `line` with no `dir`
clears both (BUG-002). The birth cell of a newly-created special is kept alive (engine.js:192-199)
so it survives its own match. Freshly-created specials never detonate in their own step
(game.js:363-366 — blast pass runs first, then placement).

## Goal

Give the new specials from FEAT-02 their own blast geometry, birth cells and lifecycle, without
breaking the existing `bomb`/`line` rules or the BUG-003/BUG-007 invariants.

## Exact contract

### New special types and blast geometry

Blast geometry lives in `collectSpecialClears` (engine.js:157-183). Extend the `special`
dispatch:

| Special | Spawned by (FEAT-02) | Birth cell | Blast geometry |
|---|---|---|---|
| `cross` | T/L shape (≥ 6 distinct cells) | Intersection cell | Full row **and** full column through the birth cell |
| `diagonal` | Diagonal run (≥ 4 cells) | Run's middle cell | Full diagonal along the run's slope (`dir: 'd+'` or `'d-'`), both directions, through the birth cell |
| `rainbow` | Straight run ≥ 6 | Run's middle cell | Every cell containing a gem of the **same type** as the birth cell anywhere on the board |

- `cross` carries no orientation — `dir: null`. Blast = union of full row + full column through
  the birth cell.
- `diagonal` carries `dir: 'd+'` (slope +1) or `dir: 'd-'` (slope −1), set at placement time from
  the shape entry. Blast = all cells on the diagonal line through the birth cell with the same
  slope, both directions (walk to the board edges).
- `rainbow` carries `dir: null`. Blast = all cells whose gem's `type` equals the birth cell's
  gem type. (The gem's *own* type — not a fixed color — so a rainbow spawned from a red run
  clears every red gem on the board.)
- Birth cells keep the existing `popSet` keep rule (engine.js:192-199): the birth cell of a
  newly-created special is not cleared in its own step. The new specials inherit this for free.
- `collectSpecialClears` reads `grid[r]?.[c]` for the special gem's own `special` and `dir`, so
  the new types work as long as placement sets `special` and `dir` on the gem
  (game.js:378-384).

### Placement (game.js:378-384)

Extend the `placed` loop:

```js
for (const sp of placed) {
  if (sp.spawn === 'bomb') {
    grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'bomb', dir: null };
  } else if (sp.spawn === 'line') {
    grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'line', dir: sp.dir };
  } else if (sp.spawn === 'cross') {
    grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'cross', dir: null };
  } else if (sp.spawn === 'diagonal') {
    grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'diagonal', dir: sp.dir };
  } else if (sp.spawn === 'rainbow') {
    grid[sp.r][sp.c] = { ...grid[sp.r][sp.c], special: 'rainbow', dir: null };
  }
}
```

### Dedupe (resolveSpecials, engine.js:206-217)

No change to the algorithm. The `rank` derivation (engine.js:209) must read the *spawn type*,
not the length — a diagonal run of 4 spawns `diagonal`, which the current `rank()` (derived
from `specialFor`) would treat as length-4 → line → rank 1:

```js
const rank = (sp) => {
  if (sp.spawn === 'bomb') return 100;
  if (sp.spawn === 'rainbow') return 90;
  if (sp.spawn === 'cross') return 80;
  if (sp.spawn === 'diagonal') return 80;
  if (sp.spawn === 'line') return 70;
  return 10;
};
```

Ties fall back to scan order (unchanged). Birth-cell dedupe is unchanged.

### Rendering (game.js:112-131)

Extend `renderGem` so the new specials are visible (a per-type ring on the existing `special`
class):

- `cross` → `.special cross-special`
- `diagonal` → `.special diagonal-special` + slope bar (`.d-plus` / `.d-minus`)
- `rainbow` → `.special rainbow-special` (rainbow-gradient ring)


### Lifecycle invariants (do not regress)

- **BUG-001**: a special fires only if it is *part of a match*. The blast pass runs over
  `matched` cells; the new types inherit this — a newly-placed special never detonates in its
  own step (blast pass first, placement after, on the same read).
- **BUG-002**: the `dir` field records the gem's orientation and travels with the gem.
  `diagonal` stores its slope in `dir`; `cross` and `rainbow` carry `dir: null`.
- **BUG-003**: freshly-created specials stay inert in their own step — blast pass before
  placement (game.js:363-366).
- **BUG-004**: `shuffleBoard` (game.js:440-476) must not destroy new specials — the gem objects
  travel untouched (same object reused). New types are not special-cased in the shuffle, so
  they survive automatically; verify with the test suite.
- **BUG-007**: two runs sharing a birth cell — `resolveSpecials` dedupes; covered in §Dedupe.

### `dir` field — what `dir` means for each special

| Special | `dir` value | Meaning |
|---|---|---|
| `line` | `'h'` / `'v'` | Row / column blast |
| `bomb` | `null` | 3×3 block (no orientation) |
| `cross` | `null` | Row + column blast |
| `diagonal` | `'d+'` / `'d-'` | Diagonal along that slope |
| `rainbow` | `null` | All gems of the same color on the board |

## Files touched

- `engine.js` — `collectSpecialClears` (blast geometry for `cross` / `diagonal` / `rainbow`;
  `diagonal` with no recorded `dir` falls back to `d+`), header comment (blast geometry for the
  new specials)
- `game.js` — placement loop (`cross` / `diagonal` / `rainbow` branches), `renderGem`
  (`cross-special`, `diagonal-special` + `.d-plus` / `.d-minus` slope bar, `rainbow-special`
  rainbow-gradient ring), gem-type comment (new specials + new `dir` vocabulary)
- `index.html` — CSS for the three new specials (`.cross-special`, `.diagonal-special` + slope
  bar, `.rainbow-special`)
- `tests/engine.test.js` — new assertions (cross blast, diagonal d+/d- blast + defensive
  fallback, rainbow blast, popSet birth-cell-kept for cross and rainbow)
- `docs/bugs/repro.js` — `simulateResolve` placement branches for the three new specials
- `docs/features/matching-types.md`, `docs/features/README.md`, `AGENTS.md` — assertion counts

## Validation gate

- `node tests/engine.test.js` — green, 152 assertions (was 132; +20 new: cross blast, diagonal
  blast both slopes + defensive fallback, rainbow blast, popSet birth-cell-kept for cross and
  rainbow). Existing bomb/line blasts unchanged.
- `node docs/bugs/repro.js` — BUG-001/002/003/007/009/010 stay PASS.

## Risks

- `rainbow` blast can clear up to `size²` cells (a whole board of one color — rare but legal).
  This is intended (a true rainbow) but the score multiplier must not be bypassed — blast cells
  are counted at the current chain level, same as today.
- The `dir` vocabulary grows (`d+`/`d-`) — the only readers are `collectSpecialClears` and
  `renderGem`; both must be updated together.
- `rainbow` blast reads the birth cell's type, which is a gem that survived its own match
  (kept alive by popSet). The blast pass must still read `grid` *before* the placement mutates
  it (engine.js:157-183 already does this — do not refactor the read order).

