# FEAT-17 — Help menu with proper pictures

| Field | Value |
|---|---|
| ID | FEAT-17 |
| Item | #12 — update the Help menu with proper pictures |
| Status | Done (c32df46) |
| Component | `index.html` (Help panel markup), `game.js` (rendered special demos) |
| Affected lines | `index.html` (Help rules/pictures), `game.js` (demo cell rendering) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) |

## Symptom (what today does)

The Help menu is text-only: three `.help-rule` blocks of `<strong>` + `<ul>`, no visual
reference to the cats, the matched run, the specials or the ladder. The pictures the app
already ships (6 cat PNGs in `cats/`, per-special CSS classes) are never shown.

## Goal

Make the Help menu picture-led with what the game ships — no new assets:

- A "What you're playing" section: the six cat PNGs with their names (red, blue, yellow,
  green, purple, orange — the six jewel types).
- A "Specials" section: one live-rendered demo cell per special (line, bomb, diagonal ×
  two slopes, cross, rainbow) — reuse the game's own `.gem` classes so the symbols are
  pixel-identical to the board.
- "How to play" and "Scoring" text stay, now with a picture beside them.

## Planned actions

1. **index.html** — Help panel markup: rules + a pictures section. Each special demo is a
   `<span class="gem gem-red {line-h|line-v|bomb-special|diagonal-special d-plus|d-minus|cross-special|rainbow-special} demo-cell"></span>`
   inside a `.help-demo-grid` beside its name.
2. **game.js** — a small `renderHelpDemos()` helper that fills the demo grid with live `gem`
   spans (same classes the board uses) so the demos match the board's rendering. It can
   reuse the engine's `TYPES`/`CATS` constants from `window.JewelEngine` for the cat names.
3. `cats/` PNGs render via `<img src="cats/red.png" …>` (six small images with captions).

## Validation gate

- Browser pass: Help opens, shows the 6 cat pictures and 7 special demos; closes and
  resumes the run. No console errors.
- No engine change; `node tests/engine.test.js` stays green.

## Files touched

- `index.html` — Help panel markup + CSS (`.help-demo-grid`, `.help-demo-cell`, `.help-cat-grid`)
- `game.js` — `renderHelpDemos()` + boot call
