# BUG-016 — Reset high-score button and sticky Close button overlap

| Field | Value |
|---|---|
| ID | BUG-016 |
| Severity | Medium |
| Type | UX |
| Status | Fixed (01b9441) |
| Component | `index.html` (`.option-note`, sticky `#options-close-btn`, panel padding) |
| Affected lines | `index.html:855-864` (`.option-note`), `index.html:888-897` (sticky close), `index.html:973-993` (options panel markup) |
| Repro | manual — open Options on a narrow viewport |

## Symptom

The "Reset high score" button and the sticky "✕ Close" button inside the Options panel can
overlap — the close button sits pinned to the bottom of the panel and slides over the last
content row, so the reset button can end up clipped behind it.

## Reproduction steps

1. Open the game, click **⚙ Options**.
2. Shrink the viewport height (or rotate the device) until the panel scrolls.
3. Observe the bottom of the panel: the sticky Close button overlaps the "Reset high score"
   button / the option note above it.

## Expected behaviour

The panel shows every row — toggles, reset button, note — and the sticky Close button stays
pinned to the bottom **without covering** any of them. Content never slides under the close
button.

## Actual behaviour

The sticky close button is rendered on top of the last rows (it has no reserved room under
the panel content): the last row is hidden behind it when the panel scrolls.

## Root cause

The sticky close button pins `bottom: 0` with `z-index: 1` inside the scrollable panel, but
the panel never reserves space under its own content (no bottom padding). The last rows
scroll underneath the button and are obscured.

## Suggested fix

Add reserved bottom padding to the options panel (`padding-bottom` on the panel wrapper) so
the final row always ends above the sticky close button, and keep the close button pinned
with a solid background. The reset button / note stay visible; the close button never
covers them.

## Acceptance criteria

- [ ] Options panel scrolls with the Close button never overlapping any row.
- [ ] Browser pass confirms the reset button is reachable and clickable at all sizes.
- [ ] No engine change; `node tests/engine.test.js` stays green.

## Related

FEAT-07 (menu layout), BUG-016 → FEAT-12 (option descriptions).
