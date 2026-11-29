# FEAT-05 — Procedural background music (Web Audio)

| Field | Value |
|---|---|
| ID | FEAT-05 |
| Item | #5 — background music on game events |
| Status | Implemented |
| Component | `game.js` (new `music` module), `index.html` (no markup changes) |
| Affected lines | `game.js:144-159` (startGame), `game.js:163-175` (pauseGame), `game.js:180-198` (resumeGame), `game.js:233-246` (endGame) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — no automated coverage for DOM/audio-bound features |

## Symptom (what today does)

The game has no background music. The only feedback channel is the sound-effect calls in
FEAT-04 (once shipped); there is no looping ambient track.

## Goal

Add a procedurally-generated chiptune loop behind the game — no licensed audio, no asset
files, no dependencies. The loop starts on `startGame`, pauses with `pauseGame`, resumes with
`resumeGame`, and stops on `endGame`.

## Planned actions

1. **Lazy `music` module** in `game.js`:
   - A small generative step-sequencer built on the same lazy `AudioContext` (shared with
     FEAT-04's `sfx` module — one `AudioContext` for the whole game, not two).
   - A bassline (triangle osc, ~8th notes, 4 bars) + a square-wave melody (~16-step loop,
     sparse rhythm), built from a small note map. Zero samples — every note is an oscillator
     + gain envelope.
   - Looped via `setTimeout` (not `setInterval` — the loop is a chain of short notes, each
     scheduled ~180ms apart; each note plays independently and the loop advances on a queue).
   - The loop is started in `startGame` (after the context exists), paused in `pauseGame`,
     resumed in `resumeGame` and stopped in `endGame`.
2. **Toggle**: `music.enabled` (boolean, default true) read on every note; toggled from the
   Options menu (FEAT-07). Independent of the sound-effect toggle and the unified mute
   (FEAT-08).
3. **Gating**: identical to FEAT-04 — the `AudioContext` is created on the first Start click.
   `music.start()` is a no-op if the context has not been created yet. `music.pause()` is a
   no-op if the loop is not running. The next Start click (idle → playing) resumes/creates.

## Exact contract

- **No engine change.** Music is a pure side-effect layer.
- **No asset files.** No audio fetch, no sample loading; all notes are synthesized at runtime.
- **Autoplay gating**: the context is created in the first Start click (FEAT-04's gate). Music
  never starts before that.
- **Pause/resume semantics**:
  - `pauseGame` — cancel the scheduled loop (clear the pending `setTimeout`) and stop playing
    notes immediately (the current note may finish its envelope).
  - `resumeGame` — re-arm the loop from the current step (or from the beginning — pick one;
    the doc pins: from the current step, so the loop doesn't feel like a fresh track).
  - `endGame` — stop the loop entirely (cancel pending notes, clear the timer).
- **Volume**: fixed gain envelope per part; no user volume slider. The unified mute (FEAT-08)
  is the only global volume control.
- **No persistence.** The music toggle is not persisted (current run only). The toggle resets
  to default (enabled) on each new `startGame`.

## Files touched

- `game.js` — new `music` module (~120 lines, zero imports), calls in `startGame`,
  `pauseGame`, `resumeGame`, `endGame`
- `index.html` — nothing

## Validation gate

- Automated browser pass (`node scripts/browser-pass.js`):
  - Loop starts on the first Start click (no sound before).
  - Pause/resume: pausing the game silences the loop; resuming re-arms it from the current
    step.
  - Game over: loop stops on the game-over overlay.
  - Toggling Background music in Options (FEAT-07) silences and resumes the loop.
  - The loop and the sound effects (FEAT-04) coexist without cancellation (a blast sound
    does not stop the music).
- `node tests/engine.test.js` must stay green (unchanged).

## Risks

- Loop scheduling: `setTimeout` chains drift slightly as the game runs; the doc pins
  re-arming on `resumeGame` and not running the loop when `state !== 'playing'` (BUG-006
  semantics — the loop must not keep playing after `endGame`, and must not double-schedule
  on pause→resume).
- Oscillator lifecycle: each note is created + stopped after its envelope (no hanging
  oscillators). The pending-note timer is cancelled in `pauseGame` and `endGame`.
- `endGame` must also cancel any in-flight loop state — a `runId`-token guard (the same
  pattern `BUG-006` uses) is recommended so a pending note cannot fire after endGame.
