# BUG-020 — Continue after a cleared stage builds an unplayable board (state stuck on `over`)

| Field | Value |
|---|---|
| ID | BUG-020 |
| Severity | High |
| Type | State machine |
| Status | Fixed (local, uncommitted — pending PR) |
| Component | `game.js` `advanceStage()` |
| Affected lines | `game.js:1313-1322` (before fix) |
| Repro | headless-browser input probe (clear stage 1 → Continue → tap a gem on stage 2): selection never happened, moves stayed 34 |

## Symptom

Clear any stage (1–9), click the congrats window's **Continue →**, and the next
stage renders a fresh board with the right HUD (stage 2 / 10, 34 moves) — but the
player cannot play it. Taps select nothing and swaps never consume a move. The
game is bricked until the footer **Play Again** button restarts the whole run.

## Reproduction steps

1. Start a fresh game and clear stage 1 (the automated browser pass does this
   with engine-picked swaps).
2. Click **Continue →** on the congrats window.
3. Tap any gem on the stage-2 board.

Expected: the gem gets the `.selected` class. Actual (before the fix):
`selected=0` and a valid swap leaves `moves=34 -> 34` — the input handlers
return early.

## Expected behaviour

Entering a fresh stage must leave the state machine in `state === 'playing'`
with `busy === false` and the overlay hidden, exactly as `startGame()` and
`retryStage()` already guarantee for their entries.

## Actual behaviour

`advanceStage()` was the only stage entry that skipped the reset:

```js
stageIndex++;
runId++;
startStage();          // resets busy, but never touches `state`
updateButtons();
```

`showStageCleared()` (and `failStage()` / `winStage()`) had set `state = 'over'`
and `busy = true`. `startStage()` resets `busy` but not `state`, so the board
was built while `state` was still `'over'` — and every board input handler
(`click`, `pointerdown`, `pointerup`, `attemptSwap`) guards on
`state !== 'playing'` and silently drops the event.

## Root cause

`advanceStage()` omitted the `state = 'playing'` reset its sibling entry
points (`startGame` line 1215, `retryStage` line 1300) both perform. The
browser pass masked it: after Continue it only asserted HUD *text*
(`Stage 2 / 10`, `moves=34`) and the hint line, never that stage 2 accepted
input — so the bricked board looked green.

## Suggested fix

Mirror the sibling entry points inside `advanceStage()`:

```js
state = 'playing';
lastResult = 'idle';
selected = null;
hideMenu();
startStage();
overlay.classList.add('hidden');
```

(`startStage()` already resets `busy`; the explicit `hideMenu()` /
`overlay` hide matches `retryStage()`.)

## Acceptance criteria

- [ ] A stage-2 input probe (clear stage 1 → Continue → tap + valid swap)
      selects the gem and consumes a move. **Verified: fails before, passes after.**
- [ ] `node tests/engine.test.js` stays green (engine untouched).
- [ ] `node scripts/browser-pass.js` stays green, and now asserts stage-2 input
      acceptance directly after Continue (regression guard for this bug).

## Related

BUG-005 (pause/resume state), BUG-006 (cascade after game over), BUG-008
(game.js / engine boundary). Discovered by the 2026-12-20 bug audit; the
documented board (BUG-001–019) was already fully fixed.
