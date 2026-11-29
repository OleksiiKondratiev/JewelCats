# FEAT-11 — Mute-all untoggles Sound + Background music (both ways)

| Field | Value |
|---|---|
| ID | FEAT-11 |
| Item | #4 — mute-all button should untoggle the Sound effects and Background music buttons |
| Status | Done (632a2e2) |
| Component | `game.js` (mute-all toggle handler) |
| Affected lines | `game.js` (mute handler) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) |

## Symptom (what today does)

Checking "Mute all" silences both audio channels but leaves the Sound and Music checkboxes
exactly as they were (both still on). The toggle and the channels disagree, and turning mute
off does not restore the checkboxes either.

## Goal

Mute-all and the individual Sound/Music toggles stay in agreement:

- **Mute on** → save the prior state of Sound and Music, uncheck both.
- **Mute off** → restore the saved prior state of both.
- **A user re-checks Sound or Music while mute-all is on** → mute-all unchecks (audio intent
  wins over the silence).

## Planned actions

1. In the mute-all change handler:
   - On check: `prev = { sound: soundToggle.checked, music: musicToggle.checked }`; apply
     `sfx.setEnabled(false)` / `music.setEnabled(false)`; uncheck both; sync the music loop
     (stop if muted, start when unmuted — and only if the music toggle is on).
   - On uncheck: restore `soundToggle.checked` / `musicToggle.checked` from `prev`; apply
     `sfx.setEnabled(...)` / `music.setEnabled(...)`; restart the music loop if the music
     toggle is on and mute is off.
2. In the Sound/Music toggle handlers: if the user checks either one while mute-all is on,
   uncheck mute-all (audio intent wins).

## Validation gate

- Browser pass: mute on → sound + music checkboxes uncheck and are silent; mute off →
  restored to their pre-mute state. Re-checking sound while muted unchecks mute-all.
- No engine change; `node tests/engine.test.js` stays green.

## Files touched

- `game.js` — mute-all and individual toggle handlers
