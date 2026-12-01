---
name: code-quality
description: Highest-level code quality bar for casual-game code in JewelCats — clean, simple, predictable, clear. Use when writing or reviewing any code, or when a change feels hard to reason about.
disable-model-invocation: true
---

# Code quality

The quality bar for every line of JewelCats. Casual game: a player should understand the game
in seconds, not a commit message. Code must be just as legible.

## Rules

- **Clean** — no clever tricks, no opaque one-liners, no unused variables, no dead code.
- **Simple** — the simplest correct solution; never abstract what has one call site; never
  generalize what is one game.
- **Predictable** — behavior matches the pattern: same input shape in `engine.js` → same
  shape out; no hidden state, no hidden ordering effects.
- **Clear** — names say what the thing is (`burstParticles`, `refreshGem`, `renderGem`), not
  what the line does. Comments only where the code needs them.
- **Smallest change** — do not refactor beyond the task. Duplication is a defect; so is the
  unrelated rewrite.
- **Match existing patterns** — 2-space indent, semicolons, `const`/`let`, `camelCase`
  function declarations, template literals, no classes, `/* === */` section banners.

## Casual-game specifics

- No new dependencies for anything the platform already does (Web Audio, Canvas, DOM, CSS).
- Visuals and audio changes must stay readable as rules: a gem looks like a gem, a hit feels
  like a hit — don't obscure that behind over-complex code.
- Board/loop code must not grow: if a change adds logic to `game.js`, it belongs in `engine.js`
  (the DOM-free, testable layer) whenever it can be — see BUG-008.

## Reuse before writing

- Look for the existing helper first (`window.JewelEngine`, `cellAt`, `renderGem`, `burstParticles`).
- If a rule lives in engine.js, never re-implement it in game.js.
- Every change ships green: unit suite → repro → skills-verify → security → browser pass.

## What "done" means

- The gate is green and the change is documented.
- A reviewer can trace the behavior in one pass, no explanation needed.

## Related

`AGENTS.md` (code conventions), `validate-change` (the gate), `security-review` (pre-PR),
`game-dev-workflow` (orchestrates the lifecycle).
