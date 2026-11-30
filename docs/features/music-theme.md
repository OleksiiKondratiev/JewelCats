# FEAT-14 — More fun background music (jewel blast / cats theme)

| Field | Value |
|---|---|
| ID | FEAT-14 |
| Item | #9 — make the background music more fun for the theme |
| Status | Done (38146f7) |
| Component | `game.js` (`music` module) |
| Affected lines | `game.js` (music module) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — visual/console check |

## Symptom (what today does)

The music module is a generative chiptune loop (triangle bassline + square melody, ~16 steps,
~150bpm). It is pleasant but flat: one rhythm, one melody, no sparkle.

## Goal

Make the loop more fun and thematic — bright and bouncy, clearly jewel/cat-themed — while
staying procedural (zero audio assets, zero runtime dependencies):

- A brisker tempo (more steps per second).
- A third sparkle voice on off-beats (high triangle blips).
- A bouncy melody arc with a playful “mew”-like riff (a short descending/ascending run).
- A warmer bass pattern (root → fifth → octave).

Volume stays moderate; the loop never clips. Keep `music.start()`/`stop()` semantics and the
toggle/mute behavior exactly as they are.

## Planned actions

1. Rework the `music` module inside `game.js` (same public API: `music.start()`, `music.stop()`,
   `music.setEnabled()`).
2. Keep the audio-context lifecycle (suspend/resume on visibility/interaction).
3. No engine change.

## Validation gate

- Browser pass: music starts with a new game, stops on pause/game-over, respects the toggle
  and mute-all. No console errors.
- No engine change; `node tests/engine.test.js` stays green.

## Files touched

- `game.js` — music module
