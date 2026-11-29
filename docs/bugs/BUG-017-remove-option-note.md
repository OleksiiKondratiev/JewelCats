# BUG-017 — Remove the "High score persists…" option note

| Field | Value |
|---|---|
| ID | BUG-017 |
| Severity | Low |
| Type | UX |
| Status | Fixed (714324c) |
| Component | `index.html` (`.option-note`, `#options-panel`) |
| Affected lines | `index.html:855-863` (`.option-note` CSS), `index.html:990-992` (note markup) |
| Repro | manual — open Options |

## Symptom

The Options panel shows a "High score persists across games in localStorage; Stage tracks
score-to-beat bonuses." note. The requested behavior is to remove it — the panel is settings,
not documentation.

## Reproduction steps

1. Open the game, click **⚙ Options**.
2. Observe the dashed-border note at the bottom of the panel.

## Expected behaviour

No documentation-style note in the Options panel. The toggles, reset button and Close button
are the only content.

## Actual behaviour

A static `.option-note` div renders below the reset button, duplicating information that is
either obvious from the HUD or stated in the Help menu.

## Root cause

`#options-panel` includes a hard-coded `<div class="option-note">` with static text and a
`.option-note` CSS rule exists only for it.

## Suggested fix

Delete the `.option-note` div, its CSS rule, and any stray margins referencing it. Keep the
reset button and Close button.

## Acceptance criteria

- [ ] No `.option-note` element or CSS rule remains.
- [ ] Browser pass: Options opens cleanly, no visual regression.
- [ ] No engine change; `node tests/engine.test.js` stays green.

## Related

FEAT-07 (menu layout), FEAT-12 (options descriptions).
