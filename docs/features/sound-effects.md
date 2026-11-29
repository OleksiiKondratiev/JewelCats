# FEAT-04 — Procedural sound effects (Web Audio)

| Field | Value |
|---|---|
| ID | FEAT-04 |
| Item | #4 — sound effects on key game events |
| Status | Implemented |
| Component | `game.js` (new `sfx` module), `index.html` (no markup changes — no new elements) |
| Affected lines | `game.js:313-339` (attemptSwap — invalid), `game.js:342-427` (resolveBoard — match/chain/blast), `game.js:233-246` (endGame) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — no automated coverage for DOM/audio-bound features |

## Symptom (what today does)

The game has no audio channel at all. No sound plays on a match, an invalid swap, a special
blast, a chain or the game-over screen.

## Goal

Add five procedurally-synthesized sounds (match pop, invalid swap, special blast, chain
chime, game over) via the Web Audio API — zero dependencies, zero external assets.

## Planned actions

1. **Lazy `sfx` module** in `game.js`: a single `AudioContext` (lazy `new AudioContext()`
   created on the first Start click — autoplay gating). All sounds are synthesized with
   oscillators + gain envelopes (no samples).
   - `sfx.match(chain)` — short blip (square/triangle osc, ~80ms), pitch rises slightly with
     chain depth (`base * (1 + chain * 0.08)`).
   - `sfx.invalid()` — low thud (sine osc, ~120ms, fast pitch-down envelope).
   - `sfx.blast(type)` — noise burst (buffer source of white noise) + downward sweep (sawtooth
     osc, ~200ms). Volume and envelope vary slightly by special type (bomb is loudest;
     cross/diagonal middle; line/rainbow softer).
   - `sfx.chain(n)` — bright arpeggio (triangle osc, 3–4 notes, ~150ms); played when chain ≥ 1
     (i.e., a chained cascade after the first move).
   - `sfx.gameOver()` — descending two-note phrase (sine osc, ~400ms).
2. **Gating**: the `AudioContext` is created/resumed inside the first user gesture
   (Start click — `startGame` or the start-btn handler). All sound calls are no-ops if the
   context has not been created yet (the context is null until the first Start click).
3. **Toggle**: `sfx.enabled` (boolean, default true) read on every call; toggled from the
   Options menu (FEAT-07). The toggle is independent of the background-music toggle and the
   unified mute (FEAT-08).
4. **Calls**:
   - `sfx.invalid()` — in `attemptSwap` when `matches.matched.size === 0` (game.js:322).
   - `sfx.match(chain)` — in `resolveBoard` after the `clearAll` set is computed (game.js:395),
     once per cascade.
   - `sfx.blast(type)` — in `resolveBoard` when a special gem is part of `matched` (game.js:366,
     the blast pass); one blast sound per special detonated.
   - `sfx.chain(n)` — in `resolveBoard` when `chain >= 1` (chained cascade after the first
     move).
   - `sfx.gameOver()` — in `endGame` (game.js:233).

## Exact contract

- **No engine change.** Sound is a pure side-effect layer on top of the game flow.
- **No asset files.** Every sound is synthesized at runtime from oscillators or a generated
  noise buffer; nothing is fetched or loaded.
- **Autoplay gating.** The first `Start` click (idle → playing) creates the context. If the
  user opens the Options menu before starting (or the game is over), no sound can fire — the
  module is inert. This matches the browser autoplay policy.
- **No volume slider.** Fixed envelope gains per event type. Volume is not user-configurable
  (the unified mute in FEAT-08 is the only volume control — off or full).
- **Chain chime** fires on chained cascades (chain ≥ 1) — i.e., the second cascade onwards,
  after the player's first swap. It does not double-fire on the very first matched cascade.

## Files touched

- `game.js` — new `sfx` module (~80 lines, zero imports), calls in `attemptSwap`, `resolveBoard`,
  `endGame`
- `index.html` — nothing (no markup changes, no new elements)

## Validation gate

- Automated browser pass (`node scripts/browser-pass.js`):
  - Match pop plays on every cascade (chain ≥ 1 plays the chime additionally).
  - Invalid swap thud on a no-match swap.
  - Blast sound (loud) on a bomb detonation; quieter sounds on line/cross/diagonal/rainbow.
  - Game-over phrase on the game-over overlay.
  - Toggling the Sound effects switch in Options (FEAT-07) silences all sounds; un-toggling
    resumes them.
  - No autoplay errors in the console on page load; no sound fires before the first Start.
- `node tests/engine.test.js` must stay green (unchanged).

## Risks

- AudioContext lifecycle: if the user pauses mid-blast, the blast sound may finish after the
  pause — acceptable (short tail). If the user hits a hard reload, the context is dropped, not
  reused.
- Chain-chime duplication: `sfx.match(chain)` and `sfx.chain(n)` both fire on chained cascades.
  Chime is intended to layer on top of the pop (a richer sound) — do not un-wire the pop for
  chained cascades.
- No `AudioContext` in non-browser contexts (e.g. Node smoke tests, if ever added): all calls
  must be null-safe (`if (!ctx) return;`).
