# FEAT-06 — Timer on/off toggle (live)

| Field | Value |
|---|---|
| ID | FEAT-06 |
| Item | #6 — timer on/off toggle |
| Status | Implemented |
| Component | `game.js` (`startTimer`, `updateHud`, `startGame`), `index.html` (no markup changes — the toggle lives in Options, FEAT-07) |
| Affected lines | `game.js:217-225` (startTimer), `game.js:227-231` (updateHud), `game.js:144-159` (startGame) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — no automated coverage for DOM-bound features |

## Symptom (what today does)

The game always runs a 60-second clock. `startTimer` (game.js:217-225) ticks every second and
calls `endGame('⌛ Time's up!')` when `timeLeft <= 0`. `timeLeft` is only ever decreased by
the interval; there is no way to stop it. Losing moves or losing the clock are the two ways
the run ends (plus the stage win, FEAT-08, but not yet).

## Goal

Add a live toggle — in the Options menu (FEAT-07) — that stops the clock, shows `∞`, and
never ends the run on timeout. Moves-exhaustion and the dead-board shuffle still end the
run. The toggle resets to on at each new `startGame` (current run only — no persistence).

## Planned actions

1. **State**: `let timerEnabled = true;` in `game.js` (near the other state vars, around
   line 51). Default `true`.
2. **`startTimer`** (game.js:217-225):
   - If `timerEnabled` is false, do not start the interval (or arm it but return early on
     every tick — both are equivalent; pick the first: don't start it at all).
   - When `timerEnabled` is true, the existing tick (decrement `timeLeft`, `timerEl.textContent`,
     `endGame('⌛ Time's up!')` when `timeLeft <= 0`) is unchanged.
3. **`updateHud`** (game.js:227-231): `timerEl.textContent = timerEnabled ? timeLeft : '∞';`
4. **`startGame`** (game.js:144-159): reset `timerEnabled = true;` (the toggle is
   per-run, not persisted).
5. **Toggle wiring** (in the Options menu, FEAT-07): a checkbox "Timer" whose change handler
   sets `timerEnabled = checkbox.checked` and re-arms the clock:
   - If enabling mid-run: `startTimer()` (resume from the frozen `timeLeft`).
   - If disabling mid-run: `clearInterval(timerId)`; show `∞`.
   - `updateHud()` on either way.
6. **Game-over paths**: the only interval-driven `endGame` (the `timeLeft <= 0` branch) is
   unreachable while the toggle is off. The moves-exhaustion branch (`resolveBoard`,
   game.js:349-353) and the stage-win branch (FEAT-08) remain intact.

## Exact contract

- **No engine change.** The timer is a pure DOM/game-state concern. The engine never reads
  `timeLeft`; nothing in `engine.js` changes.
- **No persistence.** `timerEnabled` is not written to `localStorage` and is reset to `true`
  on each `startGame`.
- **Clock freeze, not zeroing**: `timeLeft` is left at its current value when the toggle
  flips off. Re-enabling resumes from that same value (not from 60).
- **HUD**: shows `∞` while disabled. The pause overlay shows the existing pause copy (unchanged).
- **No other paths change**: `resumeGame` still calls `startTimer()` (game.js:185) — that
  re-arms the clock when resuming from pause, so the toggle must be respected there too
  (check `timerEnabled` inside `startTimer`, which the plan already does).

## Files touched

- `game.js` — `timerEnabled` state var, `startTimer` guard, `updateHud` ∞-branch, `startGame` reset
- `index.html` — nothing (the toggle lives in the Options menu, FEAT-07)
- `game.js` Options handler (FEAT-07) — the timer checkbox's change handler

## Validation gate

- Automated browser pass (`node scripts/browser-pass.js`):
  - Toggle off mid-run: clock freezes, `∞` appears, no timeout endGame, `timeLeft` preserved.
  - Toggle on mid-run: clock resumes from the frozen value, no double-count.
  - Toggle off before the first Start (via Options): idle stays idle; clock does not tick.
  - New game: toggle resets to on; clock ticks.
  - The existing "Time's up!" path is reachable with the toggle on (regression check).
- `node tests/engine.test.js` must stay green (unchanged).

## Risks

- Pause/resume interaction: `resumeGame` calls `startTimer()` which (with the guard) does not
  start an interval when disabled. If a disabled-clock game is paused and resumed, the clock
  stays disabled — verify this in the browser.
- A stale `clearInterval` after `endGame`: `startTimer` must not re-arm after the run is over.
  The existing `if (state !== 'playing') return;` guard inside the tick continues to protect
  this — do not remove it.
- The `∞` display uses a non-ASCII character — confirm the font renders it (it does in the
  default system font stack at the current `font-family`; flag if the browser shows a tofu
  glyph and fall back to `--`).
