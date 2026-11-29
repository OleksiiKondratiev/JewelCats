# FEAT-09 — One combined Start/Pause/New-Game button

| Field | Value |
|---|---|
| ID | FEAT-09 |
| Item | #2 — combine `start-pause-btn` and `new-game-btn` into one button |
| Status | Done (f3af676) |
| Component | `index.html` (footer markup), `game.js` (button state machine, `updateButtons`) |
| Affected lines | `index.html:947-950` (footer), `game.js` (`updateButtons`, footer wiring) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) |

## Symptom (what today does)

The footer shows four buttons: `start-pause-btn` (Start/Pause/Resume/Play Again),
`new-game-btn` (↻ New Game — a fresh run from any state), Options and Help. The two game
controls are redundant: both can start a fresh run but one does it on demand and the other
on click. Two buttons that start a game confuse the player.

## Goal

One footer button — call it "Start / Pause / Resume / Play Again" — that replaces both
`start-pause-btn` and `new-game-btn`. The New Game control is removed; restarting a run
happens through the same button (idle/over → fresh run).

## Planned actions

1. **index.html** — remove `#new-game-btn` from the footer; keep `#start-pause-btn`.
2. **game.js** — delete the `new-game-btn` listener and its label line in `updateButtons`.
3. **State machine** (unchanged): `idle/over` → `startGame()` (fresh run); `playing` →
   `pauseGame()`; `paused` → `resumeGame()`.
4. The overlay `#start-btn` stays as the big CTA (same semantics as today).

## Note

Mid-run restart is intentionally dropped: the combined button never abandons an in-flight
run. A player who wants a fresh game mid-run pauses the run and finishes it (or closes the
game) — restarting remains available at the end of the run (Play Again).

## Validation gate

- Browser pass: footer shows three buttons (Start/Pause · Options · Help); Start → Pause →
  Resume → Play Again all work; no console errors.
- No engine change; `node tests/engine.test.js` stays green.

## Files touched

- `index.html` — footer markup
- `game.js` — wiring, `updateButtons`
