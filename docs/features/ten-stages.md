# FEAT-19 — Ten fresh-board stages with gates, obstacles and Time Attack

| Field | Value |
|---|---|
| ID | FEAT-19 |
| Item | #40 — ten stages with gates, obstacles and Time Attack |
| Status | Done (2026-12-02) |
| Component | `engine.js` (blocked-set support), `game.js` (stage ladder, gates, obstacles, fail/win flows, Time Attack, HUD, persistence), `index.html` (rock CSS, overlay buttons, credits block, Time Attack toggle) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) + unit suite (`node tests/engine.test.js`) |

## Symptom (what today does)

One continuous 4-stage score-to-beat ladder: a single `stageIndex` and `STAGE_LADDER` of
thresholds, no per-stage state reset, no obstacles, no stage gate (a reached stage only awards
a bonus and ends the run on the last threshold), no Continue across a failed stage, no time
push/pull.

## Goal

Rework the ladder into **10 fresh-board stages**, each with its own board, state reset, gate
and (from stage 5) obstacles. A stage ends in exactly one of three ways:

- **Clear** — every gate condition met when the board settles → auto-advance after a ~1.2s
  celebration to the next stage (fresh board, per-stage reset).
- **Fail** — the player runs out of moves, Time Attack elapses, or the board settles with no
  swap remaining (the run cannot continue) → fail overlay with **Retry** (same stage) /
  **Continue** (restore a saved run) / **New game**. A stage short of the gate does NOT fail
  while moves and board remain — the player keeps clearing until the gate is met or a terminal
  condition fires.
- **Win** — stage 10 clears → win celebration overlay with credits, a fresh music track and a
  **New game**-only CTA.

## Stage ladder (10 stages)

| # | Gate | Obstacles | Time Attack budget (off by default) |
|---|------|-----------|-------------------------------------|
| 1 | 6 matches | — | 2:00 |
| 2 | 8 matches | — | 2:00 |
| 3 | 10 matches | — | 2:00 |
| 4 | 12 matches | — | 2:30 |
| 5 | 14 matches + 300 pts | 3 rocks | 3:00 |
| 6 | 16 matches + 400 pts | 4 rocks | 3:00 |
| 7 | 18 matches + 500 pts | 6 rocks | 4:00 |
| 8 | 20 matches + 600 pts | 7 rocks | 5:00 |
| 9 | 22 matches + 700 pts | 8 rocks | 6:00 |
| 10 | 25 matches + 800 pts | 10 rocks | 6:00 |

**Gate rule:** every condition listed must be met when the board settles (cascade-done). A
stage clears only when ALL gates are met; short of the gate the player keeps playing (moves,
board and Time Attack permitting).

**Match rule:** 1 match = `floor(cells cleared ÷ 3)` per stage, accumulated across the whole
stage. Resets per stage.

**Stage points:** score earned in the stage, resets per stage. The gate's point condition is
checked against the per-stage score (not the run total).

**Obstacles:** permanent rocks. Stages 1–4 have none; stage 5 has 3; 6–10 have 4–10 (per the
table). Rocks are never placed in the bottom-left trap corner (rows 6–7 × cols 0–2) so the
planted-move invariant is intact.

## Time Attack (optional, off by default)

- Options-menu toggle **"Time Attack!"** — persisted in localStorage
  (`jewelcats.timeAttack`). Default unchecked.
- Toggling mid-stage does NOT restart the clock — it applies from the next stage.
- Per-stage budget (table above); the clock resets fresh on every stage entry.
- Time-out ALWAYS fails the level (wins over gate/moves) — checked at settle and when idle.
- HUD Time shows the live countdown when Time Attack is on, `∞` when off.

## Persistence (Continue)

- Single localStorage key `jewelcats.run`: `{ stageIndex, runSeed, board, stageScore,
  stageMatches, moves, timeLeft, runTotal }`.
- Written on advance / settle / pause / `pagehide`.
- **Continue** restores it — the default idle CTA when a saved run exists (New game otherwise,
  which starts at stage 0).
- Cleared on win; kept on fail (so Continue can restore the failed stage).

## Implementation (as shipped)

1. **engine.js** — `blocked` Set param (optional) on `buildBoard`, `applyGravity`,
   `hasPossibleMove`, `collectSpecialClears` (skip blast cells on blocked cells), plus per-column
   segment gravity (gravity flows within each contiguous run of non-blocked cells, never across
   a rock). Builder fills only live cells (skips blocked ones) and skips `hasPossibleMove`
   swaps that touch or cross a rock. Rocks are derived seeded from `(runSeed, stageIndex)`.
2. **game.js** — 10-stage config (gates, obstacle counts, Time Attack budgets), per-stage
   state reset (board / stage score / stage matches / moves / time / runTotal), gate check at
   cascade-settle (all conditions must pass), fail/win flows (overlay buttons, credits block,
   fresh music per win), Time Attack wiring, rock rendering, dynamic overlay buttons, HUD
   `Stage N / 10` + live goal line (`#hint-msg`), persist/restore, Continue default CTA.
3. **index.html** — rock CSS, overlay buttons row (Retry / Continue / New game) + hidden credits
   block, Time Attack checkbox (repurpose the existing timer checkbox, default unchecked).
4. **tests/engine.test.js** — blocked-set support assertions (~152 to ~185).
5. **scripts/browser-pass.js** — HUD / goal-line / rock checks.
6. **docs/features/ten-stages.md** (this) + README note.

## Validation gate

- Unit suite green.
- `node docs/bugs/repro.js` green.
- `node scripts/skills-verify.js` and `node scripts/security-scan.js` green.
- `node scripts/browser-pass.js` (served): fresh stage 1 shows `Stage 1 / 10` + a goal line;
  stage advance on clear (auto-advance, new board, reset); fail overlay with Retry / Continue /
  New game; Continue restores a saved run; Time Attack on/off (clock + `∞`); rock cells rendered;
  win overlay with credits + New-game-only CTA; persisted run restored on boot.

## Files touched

- `engine.js` — blocked-set support, per-segment gravity.
- `game.js` — 10-stage ladder, gates, per-stage reset, fail/win flows, Time Attack, obstacles,
  rock rendering, HUD (Stage N / 10 + goal line), persistence (`jewelcats.run`), overlay
  buttons, credits block.
- `index.html` — rock CSS, overlay button row + hidden credits block, Time Attack checkbox.
- `tests/engine.test.js` — blocked-set support assertions.
- `scripts/browser-pass.js` — HUD / goal-line / rock checks.
- `docs/features/ten-stages.md` (this), README note.


## Validation (as shipped)

- `node tests/engine.test.js` — green (blocked-set support assertions added).
- `node docs/bugs/repro.js` — green.
- `node scripts/skills-verify.js` — all 12 tracked skills ok.
- `node scripts/security-scan.js` — clean.
- `node scripts/browser-pass.js` — green: fresh game shows Stage 1 / 10 + goal line; stage advance on clear; fail overlay with Retry / Continue / New game; Continue restores a saved run; Time Attack on/off (clock + `∞`); rock cells rendered; win overlay with credits + New-game-only CTA; persisted run restored on boot.
