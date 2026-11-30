# FEAT-15 — Richer sound effects (jewel blast / cats theme)

| Field | Value |
|---|---|
| ID | FEAT-15 |
| Item | #10 — make the sound effects more elaborate |
| Status | Done (1467769) |
| Component | `game.js` (`sfx` module) |
| Affected lines | `game.js` (sfx module) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — visual/console check |

## Symptom (what today does)

`sfx` is one-to-two tones per effect: a single blip for move/invalid, a two-tone blip for
match, a short sweep for blast, a three-note arpeggio for chain, a descending phrase for the
game over. Thin — it sounds like a demo, not a game.

## Goal

Make every sound effect richer — layered, brighter and more thematic — without assets:

- **Move**: a soft swish with a tiny sparkle.
- **Match**: a bright blip layered with a harmonic sparkle.
- **Blast**: a noise burst + down-sweep + sparkle layer (per-type character).
- **Chain**: the existing arpeggio + a sparkle on top.
- **Invalid**: a low thud + dissonant blip.
- **Game over**: a descending phrase with a soft echo.
- **Stage complete**: a small fanfare (new, used by the stage path).

Keep `sfx.setEnabled()` semantics, the audio-context lifecycle and all call sites.

## Planned actions

1. Rework the `sfx` module inside `game.js` (same public API, plus a `stageComplete()` call).
2. Wire `sfx.stageComplete()` into the stage-complete path (`showPopup` for stage bonus).
3. No engine change.

## Validation gate

- Browser pass: every effect fires without errors; toggles and mute-all still work;
  no console exceptions.
- No engine change; `node tests/engine.test.js` stays green.

## Files touched

- `game.js` — sfx module, stage path call site
