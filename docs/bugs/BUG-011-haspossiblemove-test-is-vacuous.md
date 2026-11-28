# BUG-011 — The `hasPossibleMove` test is vacuous; special tests use hand-made inputs

| Field | Value |
|---|---|
| ID | BUG-011 |
| Severity | Low |
| Type | Test-quality defect |
| Status | Fixed (code review — no browser pass available) |
| Component | `tests/engine.test.js` |
| Affected lines | `tests/engine.test.js` (hasPossibleMove block, blast blocks, end-to-end cascade) |
| Repro | `node tests/engine.test.js` → 81 passed while 0 defects reproduce |

## Symptom

The suite reports **24 passed / 0 failed** while `node docs/bugs/repro.js` reproduces five real
defects (BUG-001, BUG-002, BUG-003, BUG-007, BUG-010). Several assertions cannot fail in a way
that matters.

## Details

**1. `hasPossibleMove` never asserts the answer** (`tests/engine.test.js:213-222`):

```js
const ok = E.hasPossibleMove(g, 8);
assert(typeof ok === 'boolean', 'hasPossibleMove returns a boolean');   // always true
```

`hasPossibleMove` returning `false` for a board that clearly has a move would not fail this test —
yet that false-negative would cause spurious shuffles mid-game (and, at game start, the dead board
of BUG-009).

**2. The special tests feed pre-fabricated special descriptors** (`tests/engine.test.js:173-191`):

```js
const specials = [{ r: 2, c: 3, type: 1, len: 4, dir: 'h' }];   // hand-written, not derived
const extra = E.collectSpecialClears(specials, new Set(), g, 8);
```

Because `specials` is written by hand and always placed at the cell the test expects, the tests
bypass exactly the two defects that exist in real play: the special must be *discovered* among the
matched cells (BUG-001) and its axis must come from the gem (BUG-002). They also pass `new Set()`
as `matched`, so the real call shape is never exercised.

**3. The "run of 3" assertion tolerates phantom entries** (`tests/engine.test.js:70`):

```js
eq(specials.filter(s => s.dir === 'h').length >= 1, true,
   'a horizontal special is recorded for a run>=3');
```

This pins the *wrong* behaviour — it asserts that a plain 3-match produces a `specials` entry,
which is BUG-010.

**4. No coverage of the multi-step loop.** Nothing exercises gravity → refill → next cascade, the
clear-set interaction with blast cells, or `shuffleBoard()`/`buildBoard()` behaviour — and nothing
can cover `game.js` at all (BUG-008).

## Suggested fix

- Assert values, not types: `assert(E.hasPossibleMove(g, 8) === true, ...)` plus a negative case
  (a checkerboard with no legal move must return `false`).
- Derive `specials` from `findMatches()` in the blast tests instead of writing them by hand, and
  pass the real `matched` set.
- Replace the `length >= 1` assertion at line 70 with an exact expectation for the run under test
  (`len: 3` → no spawn, per BUG-010).
- Add a small end-to-end engine test: build a grid, apply `popSet` + `collectSpecialClears` +
  `applyGravity`, assert the resulting board and that the cascade terminates.

## Acceptance criteria

- [x] Each new assertion fails on a broken engine and passes on a correct one (mutation-checked:
  `hasPossibleMove` forced to `false` breaks the positive case; `popSet` forced to an empty set
  breaks the cascade test).
- [x] `hasPossibleMove` has both a positive and a negative case.
- [x] `collectSpecialClears` tests derive their input from `findMatches()`.
- [x] The suite's pass count no longer contradicts `docs/bugs/repro.js` (81 passed; repro all PASS).

## Fix (2026-11-28)

The vacuous `hasPossibleMove` assertion was replaced with real value checks: a checkerboard
(verified by engine sweep) must return `true` — the positive case; a plain diagonal
(verified by engine sweep) must return `false` — the negative case; an empty board must return
`false` (no moves possible). The old "detects a swappable board" block — which created a
hand-written, non-obvious near-match and then only asserted `typeof === 'boolean'` — is gone.

The two blast tests that hand-wrote `matched` and used nondeterministic `Math.random()` grids
(line blaster, bomb) now build a deterministic grid with a real matched run, derive
`matched` from `findMatches()`, and assert end-to-end behaviour: the line blaster's blast
clears its whole row and nothing outside it; the bomb clears its full 3x3 block. The
`Math.random()` grids (which also made those tests unrepeatable) are gone.

A new end-to-end cascade test exercises the full loop the game uses — findMatches ->
collectSpecialClears -> popSet -> applyGravity, repeating until stable — with a bomb embedded in
the run to exercise blast + gravity. It asserts the cascade terminates within 10 steps, that
matched + blast cells are actually removed (>= 10), and that the board is fully refilled (0 null
cells). This closes the "nothing exercises the multi-step loop" gap.

The earlier `length >= 1` assertion at line 70 was already replaced with an exact expectation
(`specials.length === 0` for a plain 3-run) in the BUG-010 commit — re-checked here.

Validation: suite 81/0; mutation-checked — forcing `hasPossibleMove` to `false` fails the
positive case and the buildBoard/makeFallbackBoard tests; forcing `popSet` to return an empty
set fails the end-to-end cascade test. `node --check` clean; repro harness all PASS. Verified by
Node — no browser pass available (no Google Chrome on this machine).

## Related

BUG-001, BUG-002, BUG-008, BUG-009, BUG-010.
