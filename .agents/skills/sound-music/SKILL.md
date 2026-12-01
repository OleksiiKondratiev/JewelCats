---
name: sound-music
description: Sound/music rules for JewelCats — procedural Web Audio, sfx, theme-driven music loop, mute/pause. Use when changing any audio — sfx, music, audio bus, themes, mute, or pause.
disable-model-invocation: true
---

# Sound & music

Judgment for how JewelCats sounds. Casual game: audio is feedback, not noise — a hit feels
like a hit, a special feels special, music is a pleasant backdrop, never a gimmick.

## Rules

- **Procedural, zero assets** — every sound is synthesized (`sfx`) or sequenced (`music`) via
  the shared AudioContext and dry+wet audio bus. No audio files, no external libraries.
- **One shared bus** — sfx and music go through `audioBus.ensure()`; do not create parallel
  contexts. (`game.js:144–180`)
- **Respect mute/pause** — `mute-all` silences both channels (FEAT-11) and restores prior
  state on unmute; music suspends on pause/tab-blur (BUG-019: the music loop must never
  crash because of a missing `pause` in the music module).
- **First gesture unlocks** — `unlock()` is called from the Start click; never start audio
  before that gesture.
- **Theme-driven music** — themes live in the `THEMES` table (label, stepMs, melody, bass,
  sparkle, pad); a new theme is a new table entry, not a new sequence.
- **Volume discipline** — pads are quiet (≈0.045), sparkles brighter, melody dominant —
  music never drowns the sfx.

## Casual-game specifics

- Casual games need **short, satisfying feedback** — a match pops, a special rings out,
  not a wall of notes.
- Music is a pleasant backdrop: steady tempo, no aggressive dynamics, easy to ignore.
- The player must always be able to mute — mute-all is one control, full stop.

## Verification

- Browser pass + manual: Start → sfx on swap/match; music loops under a theme; mute-all
  silences everything; resume restores prior state (no crash on pause/resume — BUG-005/019).

## Related

`game.js` (audioCtx, audioBus, sfx, music, THEMES), `index.html` (mute/music controls),
`ui-ux` (controls), `graphics` (visual feedback pairs with sound).
