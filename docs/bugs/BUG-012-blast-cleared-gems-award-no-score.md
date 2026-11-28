# BUG-012 — Gems removed by a special's blast award no points; the birth cell is scored but not popped

| Field | Value |
|---|---|
| ID | BUG-012 |
| Severity | Low (scoring-design defect) |
| Type | Gameplay / scoring |
| Status | Fixed |
| Component | `game.js` `resolveBoard()` |
| Affected lines | `game.js:14-26` (scoring rule), `game.js` resolveBoard scoring section, `engine.js` `scoreFor()`, `tests/engine.test.js` scoring section |

## Symptom

Two inconsistencies in the score model:

1. A line blaster that wipes 8 extra gems awards **0 points** for them, and those gems also do not
   feed the chain multiplier — the whole blast is free.
2. `MATCH_BASE` is documented as "points per jewel in a 3-match" (`game.js:11`), but a run of 4 or
   5 scores every cell of the run even though the birth cell is *not* popped (it becomes the new
   special), so the player is paid for a jewel that is still on the board.

## Reproduction steps

1. Create a line blaster (match 4), then trigger it. Watch the score: the row wipe adds nothing
   (or, with BUG-003 fixed, nothing until the cascade ends).
2. Compare `+N` popups (`game.js:373`) with the number of gems that actually disappear — for a
   run of 4 the popup is `+240` (4 × 60) while only 3 gems are removed.

## Expected behaviour

A single documented rule, e.g. `score = clearedCells × MATCH_BASE × chainMultiplier`, where
`clearedCells` is the size of the set actually removed (`clearAll` minus the preserved birth
cells). Whether blast cells count and whether they extend the chain must be stated explicitly.

## Actual behaviour

```js
// game.js:357-361 — scored BEFORE the blast set is even computed, and only from `matched`
const chainMult = 1 + chain * CHAIN_BONUS / 100;
const gained = Math.round(matched.size * MATCH_BASE * chainMult);
score += gained;
```

`extraClear` (`game.js:376`) and the `keep` adjustment (`game.js:382-384`) never influence the
score, and the chain counter (`chain + 1` at `game.js:406`) only advances on refill cascades.

## Acceptance criteria

- [x] A unit/integration test asserts the exact score for: a plain 3-match, a run of 4, a
      blast-triggered row wipe, and a 2-step chain (expected values written down) —
      `tests/engine.test.js` scoring section: plain 3-match = 180; run of 4 = 180 (birth cell kept);
      blast row wipe = 480 (8 cells); 2-step chain = 180 + 225 = 405.
- [x] The popup value equals the value added to `score` — the floating popup is rendered from the
      same `gained` that is added to `score` (game.js resolveBoard, after the clear set is known).
- [x] The rule is documented next to `MATCH_BASE` / `CHAIN_BONUS` (`game.js` config) — single rule:
      points = clearedCells × MATCH_BASE × (1 + chain × CHAIN_BONUS / 100); blast cells count at the
      current chain level; a blast does NOT itself open a new chain (the cascade does).

## Fix (2026-11-28)

The score was computed from `matched.size` before the blast set was even known, so blast-cleared
gems — and the birth cell of a newly-created special, which is never popped — both leaked into the
score. It is now computed from the final clear set actually removed (`clearAll`), via a new
engine-level `scoreFor()` (single implementation of the documented rule), after popSet has resolved
blast cells and birth-cell keep:

```js
const gained = E.scoreFor(clearAll.size, chain, MATCH_BASE, CHAIN_BONUS);
score += gained;
showPopup(`+${gained}${chain > 0 ? `  x${chain + 1}` : ''}`);
```

The floating popup now renders the exact value added to `score` — never a different number.
`MATCH_BASE` is now documented as "points per cell removed" (it was documented as "points per
jewel in a 3-match" but applied to any run length).

Blast cells are counted at the current chain level — a blast does NOT itself open a new chain; the
cascade it causes advances the chain (chain + 1 per cascade, unchanged). This is documented next to
`MATCH_BASE` / `CHAIN_BONUS` in game.js.

Validation: suite 97/0 (16 new assertions); mutation-checked — removing the chain multiplier from
`scoreFor` fails the 2-step chain test (225/405 expectations), and removing the birth-cell keep in
`popSet` fails the run-of-4 test (clearAll 3 → 4, gained 180 → 240). `node --check` clean; repro
harness all PASS. Verified by Node — no browser pass available (no Google Chrome on this machine).

## Related

BUG-003 (the current self-detonation makes this nearly invisible), BUG-008.
