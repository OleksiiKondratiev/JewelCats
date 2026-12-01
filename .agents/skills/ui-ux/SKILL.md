---
name: ui-ux
description: UI/UX rules for JewelCats — HUD, options, help, menus, input, responsive layout. Use when changing any game UI, CSS, menu, HUD, or input handling.
disable-model-invocation: true
---

# UI/UX

Judgment for the game's interface. Casual game: every element should be instantly readable,
self-explanatory and forgiving — a player who wants to stop must be able to stop without
frustration.

## Rules

- **Clarity over decoration** — HUD values (Score / Moves / Time / High / Stage) are legible,
  large, and impossible to confuse. One value per stat cell.
- **Menus stay unmistakable** — Options / Help open a modal over a dimmed board, close with a
  clear control, and never trap the player (menu overlay must hide cleanly; see BUG-016/017/018).
- **Input feedback is immediate** — tap/select visibly highlights; a rejected swap visibly
  rejects; no silent no-ops.
- **State is honest** — Resume keeps state (BUG-005), pausing stops resolution (BUG-006),
  game over stops the timer and the loop (BUG-006). The UI must never lie.
- **Responsive** — board fits the viewport via `board-fit.js`; never hardcode pixel sizes.
  Minimum usable size, resize keeps the board fitted.
- **No clutter** — every control on screen must pull its weight. Prefer fewer, bigger targets
  over dense toolbars.

## Casual-game specifics

- Onboarding must be short: title + one-line subtitle + Start. Help is an overlay, not the
  front door.
- Casual players need confidence: score and progress must read at a glance.
- Input must never be ambiguous: select a cell → tap adjacent → swap. If a swap is illegal,
  feedback says so.

## Verification

- Browser pass confirms: menus open/close, HUD updates, resize fits, input works.
- `node scripts/browser-pass.js` is the gate — do not call a UI change done without it.

## Related

`game.js` (input, HUD, menus), `index.html` (markup, styles), `board-fit.js` (sizing),
`graphics` (visuals), `code-quality` (clean code).
