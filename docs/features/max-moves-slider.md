# FEAT-16 — Max-moves slider in Options (10 / 20 / 40 / off)

> **Superseded by [FEAT-21](level-progression.md) (2026-12-09).** The global Options move cap
> cannot express a progressively harder ladder, so every stage now carries its own move budget
> in the `STAGES` table. The slider markup, CSS, wiring and browser-pass checks were removed;
> this doc is kept for history.

| Field | Value |
|---|---|
| ID | FEAT-16 |
| Item | #11 — add a max-moves slider to Options: 10 / 20 / 40 → off (indefinite) |
| Status | Done (1825ff0) |
| Component | `index.html` (Options panel), `game.js` (`moves` state, `startGame`, HUD) |
| Affected lines | `index.html` (Options panel), `game.js` (`moves`, `START_MOVES`, HUD moves cell) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) |

## Symptom (what today does)

`START_MOVES = 20` is a hard-coded constant: every fresh run starts with exactly 20 moves and
runs out. There is no way to play a longer run, a short run, or a run that never ends on
moves.

## Goal

Add a slider in the Options panel with four stops — **10 / 20 / 40 / ∞ (off)** — and wire it
through the run:

- `10` → 10 moves, `20` → 20 (default), `40` → 40, `∞` → no move limit (the HUD shows ∞).
- Default = 20. The choice persists across games (FEAT-10) and resets on page reload.
- The HUD moves cell shows the remaining count (or ∞) and the timer/moves end the run only
  when a limit is set.

## Planned actions

1. **index.html** — replace the fixed `20` HUD value with the live `#moves` cell (already
   live) and add to the Options panel:
   ```html
   <label class="option-row slider-row" for="max-moves-slider">
     <span>Moves <small>Caps moves per run — off runs forever</small></span>
     <input type="range" id="max-moves-slider" min="0" max="3" step="1" value="1" />
     <span class="slider-value" id="max-moves-value">20</span>
   </label>
   <div class="slider-ticks" aria-hidden="true"><span>10</span><span>20</span><span>40</span><span>∞</span></div>
   ```
2. **game.js** — `let maxMoves = 20;` — a module-level state var; `startGame` sets
   `moves = maxMoves ?? Infinity`; HUD shows `moves === Infinity ? '∞' : moves`; the
   moves-exhaustion path only fires when `maxMoves !== null`; slider `input` handler updates
   `maxMoves` (`[10, 20, 40, null][slider.value]`) and the `#max-moves-value` label.
3. Persistence follows FEAT-10 (in-memory, session-scoped; resets on page reload).
4. No engine change.

## Validation gate

- Browser pass: slider moves 10 → 20 → 40 → ∞ and back; fresh game starts with the chosen
  move count (or ∞); moves-exhaustion fires only when a limit is set.
- No engine change; `node tests/engine.test.js` stays green.

## Files touched

- `index.html` — Options panel (slider + ticks), CSS (`.slider-row`, `.slider-ticks`,
  `.slider-value`)
- `game.js` — `maxMoves` state, `startGame`, HUD, moves-exhaustion path
