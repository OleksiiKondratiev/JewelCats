---
name: graphics
description: Graphics rules for JewelCats — sprites, board visuals, specials, effects, responsive sizing. Use when changing any visual — assets, board, gems, specials, particles, CSS visuals.
disable-model-invocation: true
---

# Graphics

Judgment for how the game looks. Casual game: the visual language must be instantly readable
— a gem looks like a gem, a special looks special, a hit looks like a hit.

## Rules

- **Sprites match the board** — `cats/62px/*.png` are the gem assets; `renderGem` maps gem
  type → sprite; keep the mapping in one place (`CAT_IMAGES`).
- **Specials are visually distinct** — `.cross-special`, `.diagonal-special`,
  `.rainbow-special` get an unmistakable overlay (see `index.html:369–416`). A player must
  tell the special before it fires.
- **Effects are cheap and meaningful** — particle bursts, glow, and animations must never
  block input or the loop; they are feedback, not decoration.
- **No emoji-as-asset** — real PNG assets, not text glyphs, for the gems. (Emoji/text is fine
  for titles/HUD labels — but gems are sprites.)
- **Responsive** — sprites scale via `board-fit.js`; never hardcode pixel sizes in CSS or JS.
- **No art without source** — every asset is a real file in `cats/`; no hotlinked images.

## Casual-game specifics

- Visual hierarchy: board > HUD > menus. One focal point at a time.
- Feedback beats decoration: a visible swap, a visible match, a visible special firing.
- Calm palette: casual games should not be harsh; soft colors, restrained effects.

## Verification

- Browser pass confirms: board renders, specials render, resize keeps the board fitted.
- Screenshots land in `/tmp/jewelcats-pass-*.png` — inspect them when a visual change is made.

## Related

`index.html` (markup, CSS), `game.js` (`renderGem`, `burstParticles`, special classes),
`board-fit.js` (sizing), `ui-ux` (layout), `sound-music` (audio feedback).
