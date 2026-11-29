# FEAT-10 — Options persist across games (timer toggle is not reset)

| Field | Value |
|---|---|
| ID | FEAT-10 |
| Item | #3 — timer toggle reset after new game; options persist until the app is reopened |
| Status | Done (d0468a3) |
| Component | `game.js` (`startGame`, toggle handlers, `updateHud`, boot) |
| Affected lines | `game.js` (`startGame` resets, toggle wiring, boot) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) |

## Symptom (what today does)

Every new game resets the timer toggle (`timerEnabled = true; timerToggle.checked = true;`)
and the music toggle and mute-all flag. The sound toggle already survives a new game, so
the set of persisted options is inconsistent. Options do not persist across games — they
reset with the run.

## Goal

Options (Timer, Sound effects, Background music, Mute all — and the max-moves slider,
FEAT-16) persist across games and are untouched by `startGame`. They reset only when the
application is (re)opened (page reload). The timer no longer restarts itself on a new game.

## Planned actions

1. Remove from `startGame`: the timer reset (`timerEnabled = true; timerToggle.checked = true;`),
   the music reset (`music.setEnabled(true); musicToggle.checked = true;`), and the mute reset
   (`muteAll = false; muteAllToggle.checked = false;` plus the muted branch of the music start).
2. Keep the sound toggle untouched (already session-scoped).
3. `startGame` starts the music loop only when the music toggle is on and mute-all is off.
4. `startTimer` arms the interval only when `timerEnabled` — already guarded; the timer is
   not force-enabled anymore.
5. No `localStorage` for options: they persist in-memory until the app is reopened
   (page reload). The high score remains the sole localStorage-persisted value.

## Validation gate

- Browser pass: turn the timer off mid-run → start a new game → timer still off (∞), the
  clock does not restart. Turn sound/music off → new game → still off. Mute-all on → new game →
  still muted.
- No engine change; `node tests/engine.test.js` stays green.

## Files touched

- `game.js` — `startGame`, toggle wiring
