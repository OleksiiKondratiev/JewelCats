# FEAT-08 — High score, unified mute, score-to-beat stages

| Field | Value |
|---|---|
| ID | FEAT-08 |
| Item | #8 — other improvements |
| Status | Implemented |
| Component | `game.js` (state, `updateHud`, `endGame`), `index.html` (HUD + panel markup) |
| Affected lines | `game.js:45-56` (state), `game.js:227-231` (updateHud), `game.js:233-246` (endGame), `index.html:567-580` (HUD markup) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — no automated coverage for DOM-bound features |

## Symptom (what today does)

The panel shows Score / Moves / Time and nothing else. There is no high-score tracking, no
global mute and no stage ladder — reaching 1,000 points, 10,000 points or 20,000 points feels
roughly identical. The game ends on moves-exhaustion or a timeout with a generic "Great
game!" summary.

## Goal

Add: (a) a live high-score display persisted in `localStorage`, (b) a single unified mute
that silences both audio channels (sound + music) from the Options menu (FEAT-07), and (c) a
score-to-beat stage ladder with a bonus per stage and a "You won!" ending on the final stage.

## Planned actions

### (a) High score

- **State**: `let highScore = loadHighScore();` — a `localStorage` key
  (e.g. `jewelcats.highscore`) read on boot (before the first `startGame`).
- **Display**: a new HUD stat in the panel (`<div class="stat"><div class="label">High</div><div class="value" id="high-score">0</div></div>`).
- **Live update**: in the score-adding path (game.js:395-398, `score += gained; updateHud()`),
  if `score > highScore`: `highScore = score; updateHud()` (display updates live).
- **Persistence**: write `localStorage.setItem('jewelcats.highscore', String(highScore))` in
  `endGame` (game.js:233-246). Not persisted on pause/close (only at the end of the run).
- **Reset** (in the Options menu, FEAT-07): "Reset high score" button with `confirm()`; clears
  `localStorage` and sets `highScore = 0` (display updates immediately).
- **HUD stat ordering**: Score · Moves · Time · High · Stage (or High beside Score).

### (b) Unified mute

- **State**: `let muteAll = false;` — a boolean. When `true`, both the sound-effect module
  (FEAT-04) and the music module (FEAT-05) are silenced regardless of their individual
  toggles.
- **Behavior**:
  - Sound/music calls check `if (!muteAll && sfx.enabled) …` / `if (!muteAll && music.enabled) …`.
  - Toggling **Mute all** in Options sets `muteAll = checkbox.checked`; the individual
    toggles are untouched (a muted game still remembers them, so un-muting restores them).
- **No persistence** — the unified mute is not stored; it resets to `false` on each new
  `startGame` (consistent with FEAT-06 — per-run only).

### (c) Score-to-beat stages

- **Ladder** (tunable starting point — not feel-tested):

  | Stage | Threshold | Bonus |
  |---|---|---|
  | 1 | 3,000 | +500 |
  | 2 | 6,000 | +750 |
  | 3 | 10,000 | +1,000 |
  | 4 | 15,000 | +1,500 |

- **State**: `let stageIndex = 0;` (0 = not started; 1..4 = stages reached so far).
- **Detection** (in the score-adding path, game.js:395-398, or a `checkStages()` helper
  called there): walk the ladder from `stageIndex` up while `score >= ladder[i].threshold`:
  - Award: `score += ladder[i].bonus; stageIndex = i + 1;` (0-indexed; guard `i < ladder.length`).
  - Show popup: `stageIndex` just reached → `showPopup('✨ Stage N complete! +B')`.
  - If this was the FINAL stage (i = ladder.length - 1): call `endGame('🎉 You won!')`
    **after** the score/HUD update — the win must win over any other pending endGame
    (resolveBoard's moves-exhaustion branch, the interval's timeout branch). `endGame` is
    idempotent (first call wins, game.js:234) — the stage-win call must happen first in
    the same synchronous flow.
- **HUD**: a `<div class="stat"><div class="label">Stage</div><div class="value" id="stage">—</div></div>`
  shows the current stage (`1`/`2`/`3`/`4`) and how many remain; e.g. `Stage 2 / 4`.
- **"You won!" precedence**: the stage-win call is synchronous inside the score-adding path, so
  it wins over the cascade-ends branch (game.js:345-361 — same `resolveBoard` call, same
  synchronous flow) and over the interval timeout (no double-fire — the timer is stopped in
  `endGame`, game.js:237). The moves-exhaustion branch (game.js:349-353) is unreachable in
  the same synchronous flow because `endGame` flips `state` to `'over'` synchronously — the
  branch checks `state === 'playing'` inside the `setTimeout` guard (game.js:351) which now
  fails, so the scheduled callback is a no-op.
- **No persistence** — the stage ladder is reset on each new `startGame` (`stageIndex = 0`,
  displayed as `—`/`0`).

## Exact contract

- **No engine change.** High score, mute and stages are pure DOM/game-state concerns —
  `engine.js` never reads `highScore`, `muteAll` or `stageIndex`.
- **`localStorage` key**: `jewelcats.highscore` (single key). Read on boot; written in
  `endGame`. Reset clears it and sets `highScore = 0`.
- **Unified mute is a single boolean**: it overrides both audio channels but does not touch
  their individual toggles. When un-muting, the per-channel toggles are honored again
  (their previous state).
- **Stage ladder is a fixed const** in `game.js` at the top of the file (next to
  `MATCH_BASE`/`CHAIN_BONUS`), tunable in one place — not in `engine.js` (pure DOM/game-state
  concern, no rule that belongs in the engine).
- **Stage bonus counts toward the next stage**: a stage bonus may carry the score past the
  next threshold in the same cascade — the while-loop awards both stages. Each stage is
  awarded at most once (the `stageIndex` starts at `0` and only advances).
- **"You won!" vs "Out of moves!"**: stage-win wins. It fires before the moves-exhaustion
  branch (same synchronous flow in `resolveBoard`), and `endGame`'s idempotence (game.js:234)
  guarantees that a later "Out of moves!" call is a no-op.
- **"You won!" vs timer timeout**: the stage-win call happens inside the score-adding path,
  before the interval can fire (the tick is `setInterval`-driven; the stage-win call is
  synchronous on the next cascade iteration). The timer is cleared in `endGame`
  (game.js:237), so a queued `endGame('⌛ Time's up!')` is a no-op.

## Files touched

- `game.js` — `highScore` state + boot read + live update + `endGame` persistence + reset;
  `muteAll` state + check in the sound and music modules; `stageIndex` state + ladder const +
  detection in the score-adding path; `startGame` reset (`stageIndex = 0`, `muteAll = false`,
  `highScore` is NOT reset — it is a lifetime record)
- `index.html` — new HUD stat (`High` + `Stage`), CSS (stat already exists — reuse)
- `game.js` Options handler (FEAT-07) — "Reset high score" button (with `confirm()`) and
  "Mute all" checkbox

## Validation gate

- Automated browser pass (`node scripts/browser-pass.js`):
  - High score displays live as the score increases; persists across a reload (localStorage
    written on endGame); resets via Options → confirm → 0 displayed and persisted.
  - Mute all: silences sound and music; individual toggles still exist and are honored when
    mute-all is off.
  - Stage ladder: reaching 3,000 awards Stage 1 (+500) with a popup; reaching 15,000 awards
    Stage 4 (+1,500) and ends the run with "🎉 You won!"; stage indicator in the HUD updates.
  - Stage 1–3 bonuses show as popups and advance the stage indicator.
  - "You won!" wins over "Out of moves!" — reach the final stage while also having moves = 0
    (e.g. 1 move left at 14,500 → the bonus pushes past 15,000 and the win fires, not the
    moves-exhaustion).
  - No persistence of stage or mute across reloads (only the high score persists).
- `node tests/engine.test.js` must stay green (unchanged — no engine changes).

## Risks

- **High score inflation**: a large cascade awards the score in one step; the live update
  shows the new high mid-cascade — acceptable (it is the true score).
- **Stage-win race**: the stage-win path runs inside the score-adding synchronous flow; the
  moves-exhaustion `setTimeout` scheduled on the same cascade is guarded by
  `state === 'playing'` (game.js:351) which flips to false inside `endGame` — verify in
  the browser that no double-fire happens.
- **Reset high score while paused**: the Options menu can be opened mid-run; resetting the
  high score clears the stored value mid-run — acceptable (it only affects the next endGame);
  the user can still win the current run (the score itself is unchanged — only the
  persisted high score is reset).
- **localStorage availability**: private-browsing or disabled storage → `loadHighScore` /
  `saveHighScore` must be null-safe (wrap in try/catch; the game falls back to `0` and
  simply never persists).

