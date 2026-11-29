# FEAT-13 — Stages start as the new game (HUD shows Stage 1, not —)

| Field | Value |
|---|---|
| ID | FEAT-13 |
| Item | #8 — stages start as new game |
| Status | Done (e2541d3) |
| Component | `game.js` (`startGame`, `updateHud`, `checkStages`), `index.html` (HUD stage cell) |
| Affected lines | `game.js` (stage reset + display), `index.html` (`#stage`) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) |

## Symptom (what today does)

The stage ladder resets on a new game (`stageIndex = 0`) — good — but the HUD stage cell
shows "—" until the first stage is reached, so a fresh run reads as "no stage" rather than
"stage 1 in progress".

## Goal

Stages start as the new game: the ladder resets on every fresh start (as today) and the HUD
shows the in-progress stage from the very first move — `Stage 1 / 4` instead of "—". The 4
stages remain one continuous session (no stage-gating, no new-game-per-stage).

## Planned actions

1. `updateHud()`: `stageEl.textContent = stageIndex === 0 ? 'Stage 1 / 4' : "Stage ${Math.min(stageIndex + 1, 4)} / 4"` —
   the in-progress stage, capped at the last one.
2. Keep `stageIndex = 0` in `startGame` (reset as today) and keep the HUD showing the current
   stage across the run.
3. Keep the stage-complete popup and the "You won!" ending unchanged.

(Decision: Option A — clear reset on new game + clear display; stages stay one continuous
session, no per-stage gating.)

## Validation gate

- Browser pass: fresh game starts showing `Stage 1 / 4`; reaching stage 1 advances the cell to
  `Stage 2 / 4`; the final stage still ends the run with the popup and win.
- No engine change; `node tests/engine.test.js` stays green.

## Files touched

- `game.js` — `updateHud`, stage reset (unchanged)
