# FEAT-01 — Visual / feedback effects on matches

| Field | Value |
|---|---|
| ID | FEAT-01 |
| Item | #1 — visual / feedback effects |
| Status | Implemented |
| Component | `game.js`, `index.html` (CSS) |
| Affected lines | `game.js:420-451` (burstParticles), `game.js:800-854` (birth flash / glow / shake / particles), `index.html:448-525` (`.particle`, `.matched-glow`, `.shake`, `.birth-flash`) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — no automated coverage for DOM-bound features |

## Symptom (what today does)

The shipped game has one feedback channel: a gem gets `.pop` (game.js:401-406) on a matched
cell and a `.popup` element (floating score, game.js:479-487) appears on score. There is no
particle burst, no glow flash on the matched run, no screen shake on blasts and no
special-birth flash. The pop animation is a class swap with no motion beyond that.

## Goal

Add four purely-DOM/CSS feedback effects — particle burst on cell clear, glow flash on the
matched run, screen shake on blasts, and a special-birth flash — with zero engine changes and
zero new dependencies (no particles library, no image assets).

## Planned actions

1. **Particle burst on cell clear** (game.js + index.html):
   - New DOM helper `burstParticles(r, c, gemType)` spawns 3–4 small `<span class="particle">`
     elements absolutely positioned at the cell's `.cell` position inside `#board`'s parent.
   - Each particle nudges outward (random angle, random distance, random duration) via inline
     CSS custom properties, then is removed after ~400ms.
   - Spawned in the same `clearAll.forEach` pass that adds `.pop` (game.js:401-406).
2. **Glow flash on matched runs** (game.js + index.html):
   - In `resolveBoard`, before the pop pass, add `.matched-glow` to every matched cell
     (from the `matched` Set, game.js:344).
   - `.matched-glow` is a short CSS animation (brightness + hue glow, ~150ms), removed by the
     existing re-render (renderBoard) that follows the pop pass.
3. **Screen shake on blasts** (game.js + index.html):
   - In `resolveBoard`, if any matched cell is a special (bomb / line / cross / diagonal /
     rainbow), add `.shake` to `.board-wrap` for ~180ms, removed on the same timer that
     removes the pop/glow.
   - `.shake` is a `@keyframes` on `.board-wrap` (small translate/rotate, ~4 keyframes,
     ~180ms, single burst).
4. **Special-birth flash** (game.js + index.html):
   - In the placement loop (game.js:378-384), add `.birth-flash` to the newly-placed special
     gem's cell for ~300ms (bright ring + scale pulse, removed by renderBoard).

## Exact contract

- **No engine change.** The effects consume the same `matched` Set and the same `clearAll`
  set the existing code already uses. No new `engine.js` code, no new unit assertions.
- **Timing.** All four effects complete within the existing 240ms pop pass (240ms between
  clear-set computation and gem removal). Birth flash may extend to ~300ms (removed by the
  same re-render). Do not add a new timer or chain a new animation queue.
- **Performance.** Particle count is bounded (3–4 per cell, same cell × burst only on clear).
  Particle elements are removed after use — no leak. The `.shake` class is re-armed per blast
  (not accumulate).
- **CSS.** All new classes (`.particle`, `.matched-glow`, `.shake`, `.birth-flash`) live in
  `index.html`'s `<style>` block, next to the existing `.pop` / `.popup` rules, in the same
  4-space style. No new files.

## Files touched

- `game.js` — new `burstParticles` helper, `.matched-glow` pass, `.shake` pass, `.birth-flash`
  pass on placement
- `index.html` — 4 new CSS rules (`.particle`, `.matched-glow`, `.shake`, `.birth-flash`)

## Validation gate

- Automated browser pass (`node scripts/browser-pass.js`):
  - Particle burst on every cell cleared in a cascade (including chain cells).
  - Matched-run glow visible briefly on the matched run.
  - Screen shake on a bomb / line / cross / diagonal / rainbow blast (chain with a special).
  - Birth flash on a newly-placed special (bomb / line / cross / diagonal / rainbow).
  - No visual regression on plain 3-matches; no layout shift; particles removed after use.
- No unit assertions to add (DOM-bound). `node tests/engine.test.js` must stay green
  (unchanged).

## Risks

- DOM churn per match: bounded by cell count (~8–12 particles per typical clear). Flag if the
  8×8 board shows frame drops in the console.
- The `.matched-glow` class addition happens before the pop pass — the cell re-renders in the
  same pass as pop removal, so removal is automatic (no explicit clear needed). Do not
  double-schedule a removal timer that outlives the run's `runId` token (BUG-006 semantics).
- Shake on a blast must not be visible on a normal 3-match (no special involved).
