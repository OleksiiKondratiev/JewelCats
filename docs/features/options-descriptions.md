# FEAT-12 — Better Options descriptions, no () parentheticals

| Field | Value |
|---|---|
| ID | FEAT-12 |
| Item | #5 — improve the descriptions of the Options features; remove () descriptions |
| Status | Done (dca316b) |
| Component | `index.html` (`.option-row span` / `small` markup) |
| Affected lines | `index.html:972-991` (options panel rows) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) |

## Symptom (what today does)

Each option row carries a parenthetical `(...)` description, e.g.
`<span>⏱ Timer <small>(on/off — stops the clock, shows ∞)</small></span>`. The parentheses
are noise; the wording is terse and describes the toggle rather than what it does for the
player.

## Goal

Rewrite each option's description as plain, player-friendly text — no parentheses — and
drop the static "Settings arrive with their own items:" subtitle in the Options header.

## Planned actions

- Timer → `Stops the clock — the run runs forever and the display shows ∞`
- Sound effects → `Plays move, match, blast, chain and game-over sounds`
- Background music → `Chiptune loop while you play — off silences the whole run`
- Mute all → `Silences sound and music at once — a master switch`
- Max moves (FEAT-16) → `Caps the number of moves per run — off runs forever`
- High score (FEAT-12 note removed — BUG-017) — no description text (the reset button carries it)

Remove the `<p>Settings arrive with their own items:</p>` subtitle from the Options header
and the `<small>(…)</small>` parentheticals.

## Validation gate

- Browser pass: Options renders cleanly; every row shows a sentence, not a parenthetical;
  no `<small>(` patterns remain.
- No engine change; `node tests/engine.test.js` stays green.

## Files touched

- `index.html` — Options panel markup
