# Feature plans

Plans for the requested improvements (items 1–13, plus the Options/Help menu layout
addition). Each file is an independent plan — one feature per doc — grounded in the current
engine/game code. FEAT-01 through FEAT-08 are implemented (2026-11-28); FEAT-09 through
FEAT-18 are done (2026-11-29/30); FEAT-19 is done (2026-12-02); FEAT-21 is done (2026-12-09).

## Board

| ID | Title | Item | Status | Component | Validation | GitHub |
|----|----|------|--------|-----------|------------|--------|
| [FEAT-01](visual-match-effects.md) | Visual / feedback effects on matches | #1 | **Implemented** | `game.js`, `index.html` | Automated browser pass (`node scripts/browser-pass.js`) | — |
| [FEAT-02](matching-types.md) | Richer matching types (diagonal + T/L) | #2 | **Implemented** | `engine.js`, `game.js` | Unit suite + `repro.js` | — |
| [FEAT-03](special-gems.md) | New special-gem mechanics (cross / diagonal / rainbow) | #3 | **Implemented** | `engine.js`, `game.js` | Unit suite + `repro.js` | — |
| [FEAT-04](sound-effects.md) | Procedural sound effects (Web Audio) | #4 | **Implemented** | `game.js`, `index.html` | Automated browser pass (`node scripts/browser-pass.js`) | — |
| [FEAT-05](background-music.md) | Procedural background music (Web Audio) | #5 | **Implemented** | `game.js`, `index.html` | Automated browser pass (`node scripts/browser-pass.js`) | — |
| [FEAT-06](timer-toggle.md) | Timer on/off toggle (live) | #6 | **Implemented** | `game.js`, `index.html` | Automated browser pass (`node scripts/browser-pass.js`) | — |
| [FEAT-07](options-help.md) | Separate Options & Help menus + screen layout | Menu addition | **Implemented** | `game.js`, `index.html` | Automated browser pass (`node scripts/browser-pass.js`) | — |
| [FEAT-08](other-improvements.md) | High score, unified mute, score-to-beat stages | #8 | **Implemented** | `game.js`, `index.html` | Automated browser pass (`node scripts/browser-pass.js`) | — |
| [FEAT-09](combined-start-button.md) | One combined Start/Pause/New-Game button (footer) | #2 | Done (f3af676) | `index.html`, `game.js` | Automated browser pass (`node scripts/browser-pass.js`) | [#32](https://github.com/OleksiiKondratiev/JewelCats/issues/32) |
| [FEAT-10](options-persistence.md) | Options persist across games; timer no longer reset on new game | #3 | **Done (d0468a3)** | `game.js` | Automated browser pass (`node scripts/browser-pass.js`) | [#24](https://github.com/OleksiiKondratiev/JewelCats/issues/24) |
| [FEAT-11](mute-all-sync.md) | Mute-all untoggles Sound + Music (both ways) | #4 | **Done (632a2e2)** | `game.js` | Automated browser pass (`node scripts/browser-pass.js`) | [#26](https://github.com/OleksiiKondratiev/JewelCats/issues/26) |
| [FEAT-12](options-descriptions.md) | Better Options descriptions, no () parentheticals | #5 | **Done (dca316b)** | `index.html` | Automated browser pass (`node scripts/browser-pass.js`) | [#33](https://github.com/OleksiiKondratiev/JewelCats/issues/33) |
| [FEAT-13](stages-are-new-game.md) | Stages start as the new game (HUD shows Stage 1) | #8 | **Done (e2541d3)** | `game.js`, `index.html` | Automated browser pass (`node scripts/browser-pass.js`) | [#25](https://github.com/OleksiiKondratiev/JewelCats/issues/25) |
| [FEAT-14](music-theme.md) | More fun background music (jewel blast / cats theme) | #9 | **Done (38146f7)** | `game.js` | Automated browser pass (`node scripts/browser-pass.js`) | [#28](https://github.com/OleksiiKondratiev/JewelCats/issues/28) |
| [FEAT-15](sfx-richer.md) | Richer sound effects (jewel blast / cats theme) | #10 | **Done (1467769)** | `game.js` | Automated browser pass (`node scripts/browser-pass.js`) | [#34](https://github.com/OleksiiKondratiev/JewelCats/issues/34) |
| [FEAT-16](max-moves-slider.md) | Max-moves slider in Options (10/20/40/off) | #11 | **Superseded by FEAT-21** (was Done 1825ff0) | `index.html`, `game.js` | Automated browser pass (`node scripts/browser-pass.js`) | [#35](https://github.com/OleksiiKondratiev/JewelCats/issues/35) |
| [FEAT-17](help-pictures.md) | Help menu with proper pictures | #12 | **Done (c32df46)** | `index.html`, `game.js` | Automated browser pass (`node scripts/browser-pass.js`) | [#27](https://github.com/OleksiiKondratiev/JewelCats/issues/27) |
| [FEAT-18](melodic-audio.md) | Premium melodic audio: 4 themes, reverb/echo bus, per-type SFX + Music theme picker | #13 | Done (rewrite pass) | `game.js`, `index.html` | Automated browser pass (`node scripts/browser-pass.js`) — 53/53 | [#37](https://github.com/OleksiiKondratiev/JewelCats/issues/37) |
| [FEAT-19](ten-stages.md) | Ten fresh-board stages with gates, obstacles and Time Attack | #40 | Done (2026-12-02) | `engine.js`, `game.js`, `index.html` | Unit suite + browser pass (`node scripts/browser-pass.js`) | [#40](https://github.com/OleksiiKondratiev/JewelCats/issues/40) |
| [FEAT-21](level-progression.md) | Level progression: congrats windows, goal HUD, per-stage move budgets, harder ladder | Level progression | Done (2026-12-09) | `game.js`, `index.html`, `scripts/browser-pass.js` | Automated browser pass (`node scripts/browser-pass.js`) | — (no gh CLI; mirrored in the PR) |

## How to use

- One file per feature: start from the linked doc, nothing to copy.
- Each doc states the goal, the exact contract (engine-level details with `engine.js` line
  references), the files to touch, the validation gate and the risks.
- Engine-touching features (FEAT-02, FEAT-03) must ship with new unit assertions in
  `tests/engine.test.js` and must keep `node docs/bugs/repro.js` green (BUG-001 / BUG-002 /
  BUG-003 / BUG-007 / BUG-010 are the invariants the new specials must not break).
- DOM/audio/UI features (FEAT-01 / 04 / 05 / 06 / 07 / 08) have no automated coverage — they are
  validated with an automated browser pass (`node scripts/browser-pass.js`) plus code review.
- Do not implement a feature before its doc is approved; do not implement one doc's changes by
  editing another doc's file set.

## Validation gates

```bash
node tests/engine.test.js     # unit suite — 152 assertions today; engine changes add assertions
node docs/bugs/repro.js       # engine-level bugs — exit 1 means a documented fix regressed
node scripts/skills-verify.js # skills pin — unrelated to features, run as a sanity check
```

Plus an automated browser pass (`node scripts/browser-pass.js`) for every DOM/audio/UI feature.
