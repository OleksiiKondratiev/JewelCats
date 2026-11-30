# FEAT-18 — Richer melodic audio: themes, chord pad, effects chain + a Music theme picker

| Field | Value |
|---|---|
| ID | FEAT-18 |
| Item | #13 — richer background music (themes, chord pad, effects chain), richer sound effects, and a Music theme picker in Options |
| Status | Done (this pass) |
| Component | `game.js` (`audioBus`, `sfx`, `music`, options wiring, boot), `index.html` (Options panel select row + CSS) |
| Affected lines | `game.js` (audio modules, options section, boot); `index.html` (Options panel) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) |

## Symptom (what today did)

- **Music**: one fixed 3-voice loop (square melody + sparse triangle bassline + off-beat
  sparkle) on the raw AudioContext — no chord pad, no effects, one tempo, no way to pick a feel.
- **SFX**: every effect synthesized straight to `destination` — no reverb/echo/compression, no
  low body on the match pop, no bass layer on the stage fanfare.
- **Options**: no theme control — `musicToggle` was the only music switch.

## Goal

Keep the zero-dependency/zero-asset procedural Web Audio approach and upgrade the audio layer:

1. **Shared effects bus** (`audioBus`, created once per page load) — every synthesized note
   routes dry → compressor → destination, plus a wet send → reverb (generated stereo impulse)
   + echo (DelayNode) → compressor → destination. One chain shared by all sounds.
2. **Themed music loop** — 3 themes (`bouncy` / `dreamy` / `energetic`) on a shared 4-bar
   C-major progression (C → Am → F → G), differing in tempo, density, pad softness and feel.
   New **chord pad** voice (3-note triad on the bar boundary, per-theme type/gain/attack/tail)
   and **arpeggiated bass** (one note per step: root → fifth → octave → fifth).
3. **Richer SFX** (public API unchanged) — match pop gains a low sine body; blast gains a
   sub-thump; stage-complete gains a bass layer; game-over gains a slow pad tail.
4. **Music theme picker** in the Options menu — a `<select>` rebuilt from the engine's theme
   table, persisted in localStorage, applied live on change, synced on menu open.

## Implementation

- **`audioBus` module** — dry + wet + compressor chain; generated stereo impulse (2-channel
  buffer, 1.2s, exponential decay 2.2); reverb gain 0.18; echo 0.26s at 25% feedback, gain 0.10;
  compressor -18dB threshold / 4:1 ratio / 0.003s attack / 0.28s release. Created lazily on the
  first note, cached for the page lifetime.
- **`music` module** — `THEMES` data table (per-theme stepMs, 16-step melody/bass/sparkle maps,
  4-bar pad chords, padType/padGain/padAttack/padTail). `playPad()` plays a 3-note triad spanning
  one bar plus reverb tail; `scheduleStep()` reads the active theme (`theme()`), plays the pad on
  bar boundaries (`i % 4 === 0`), then the per-step bass/melody/sparkle, then advances the timer
  by the theme's stepMs. New public API: `setTheme(key)` (suspend → reset step → re-arm from the
  bar boundary; no-op for unknown/current key), `getTheme()`, `getThemes()`.
- **`sfx` module** — `tone()`/`noise()` now route through `audioBus` (dry + wet). Upgraded
  effects: match adds a low sine body (f*0.5, 0.14s decay); blast adds a sub-thump (95→38Hz
  sine, 0.24s, 0.34x loudness); stageComplete adds a 110Hz triangle bass layer (0.34s decay);
  gameOver adds a 220Hz pad tail (0.5s decay, slow attack). `sfx.unlock()` eagerly creates the bus.
- **Options panel** — new theme row after the music toggle:
  `<label class="option-row select-row" for="music-theme-select"><select id="music-theme-select"></select>...`
  Rebuilt from `music.getThemes()` on boot (single source of truth), persisted via
  `localStorage['jewelcats.musicTheme']` (null-safe, validated against the engine's theme table),
  applied live on `change` (`music.setTheme`), live-synced in `syncTimerToggle()`.
- No engine change, no unit-suite change, no public API change.

## Validation gate

- `node tests/engine.test.js` — 152 assertions, unchanged, green.
- `node scripts/browser-pass.js` — 49/49 checks: FEAT-18 select lists 3 themes, default Bouncy;
  switching to Dreamy applies live and persists to localStorage; switching back to Bouncy
  persists; no console exceptions; no failed loads. FEAT-12 option-row count updated (5 → 6).
- Headless pass writes screenshots to /tmp/jewelcats-pass-*.png (not committed).

## Files touched

- `game.js` — `audioBus` (new module), `sfx` (bus routing + upgraded effects), `music` (theme
  table, pad voice, arpeggiated bass, `setTheme`/`getTheme`/`getThemes`), options section
  (theme select, persistence, change handler, `syncTimerToggle`, `applyInitialTheme` boot)
- `index.html` — Options panel (`<select>` row), CSS (`.select-row`, `.select-row select`)
- `scripts/browser-pass.js` — FEAT-12 count 5→6; FEAT-18 checks (3 themes, default, live switch +
  persistence, switch-back)
- `docs/features/melodic-audio.md` — this file
- `docs/features/README.md` — board row

## Risks

- Pad volume vs melody clipping: pads are kept at 0.042–0.05 (low) and the shared compressor
  caps the mix; the loop re-arms from the bar boundary on theme change so a seam cannot fire.
- Bus nodes persist for the page lifetime (created once, cached) — by design; no per-game
  re-creation or node leak.
- Theme swap mid-play suspends and re-arms the loop from the bar boundary — the tail notes of
  the old theme may finish under the new one, which is acceptable (short ≤0.25s tails).
- localStorage-persisted theme may not exist in the next page load (first run) — validated
  against the engine's theme table with a null-safe fallback to the default.
