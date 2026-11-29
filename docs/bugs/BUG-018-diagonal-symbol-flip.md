# BUG-018 — Diagonal symbol slopes are flipped (says "/" but blasts "\"\)

| Field | Value |
|---|---|
| ID | BUG-018 |
| Severity | Medium |
| Type | UX |
| Status | Fixed (48fe7b6) |
| Component | `index.html` (`.d-plus`, `.d-minus`) |
| Affected lines | `index.html:380-420` (diagonal CSS) |
| Repro | manual — spawn a diagonal special and inspect the slope bar |

## Symptom

The diagonal special's slope bar is rotated the wrong way: the `.d-plus` gem (engine blast
direction NW→SE, slope +1) displays a bar that renders as "/" (bottom-left → top-right) and
`.d-minus` renders "\" (top-left → bottom-right). The symbol lies about the blast path.

## Reproduction steps

1. Force a diagonal special with slope +1 (via the engine / a staged cascade).
2. Look at the gem's slope bar: it shows a "/" orientation.
3. The engine blasts NW→SE — the opposite of what the symbol says.

## Expected behaviour

`.d-plus` (engine slope +1, NW→SE) renders the bar as "\" (top-left → bottom-right) and
`.d-minus` (slope −1, NE→SW) renders it as "/" (top-right → bottom-left).

## Actual behaviour

CSS today:

```css
.d-plus::before  { transform: translateX(-50%) rotate(45deg); }    /* renders "/" */
.d-minus::before { transform: translateX(-50%) rotate(-45deg); }   /* renders "\"" */
```

The two rotations are swapped relative to the engine's `dir` convention.

## Root cause

`.d-plus::before` gets `rotate(45deg)` (top end tips right → "/") while the engine's +1 dir
is NW→SE (top-left → bottom-right = "\"). `.d-minus::before` gets `rotate(-45deg)` (top end
tips left → "\") while the engine's −1 dir is NE→SW (top-right → bottom-left = "/"). Wrong
signs in both rules.

## Suggested fix

Swap the two rotation signs:

```css
.d-plus::before  { transform: translateX(-50%) rotate(-45deg); }   /* "\" */
.d-minus::before { transform: translateX(-50%) rotate(45deg); }    /* "/" */
```

Only the CSS slope sign changes — the engine blast direction (`dir`) is correct and is
unchanged.

## Acceptance criteria

- [ ] `.d-plus` renders "\" and `.d-minus` renders "/" — symbol matches engine blast.
- [ ] Browser pass spawns a diagonal special and confirms the slope bar matches the blast
      path.
- [ ] No engine change; `node tests/engine.test.js` stays green.

## Related

FEAT-03 (special gems), BUG-001 (special orientation matters).
