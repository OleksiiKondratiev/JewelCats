# FEAT-21 — Level progression: congrats windows, goal HUD and a harder ladder

| Field | Value |
|---|---|
| ID | FEAT-21 |
| Item | Level progression — separated levels with congrats windows, visible rules/progress, per-stage move budgets and a 45–60 minute difficulty curve |
| Status | Done (2026-12-09) |
| Component | `game.js` (STAGES table, congrats flow, HUD goal label, fail/win overlays), `index.html` (congrats score block, slider removal), `scripts/browser-pass.js` (stages section, FEAT-16 retirement) |
| Validation | Automated browser pass (`node scripts/browser-pass.js`) — the DOM layer has no unit coverage |

## Symptom (what today did)

The 10 FEAT-19 stages were not really separated: clearing a stage auto-advanced after a ~1.2s
beat with no window, no per-stage feedback and no way to see what the stage required beyond a
static "Goal: N matches" hint. The gates were tiny (6–25 matches, 0–800 pts) against a single
global 20-move cap (FEAT-16 slider), so a full run lasted ~4–5 minutes and barely challenged
anyone past stage 2.

## Goal

- **Separated levels**: every cleared stage ends in a congrats window — fanfare, the stage's
  score, the total score across all stages, the next stage's rules, and a **Continue** button.
  The final stage keeps the existing win overlay (extended with the same score block).
- **Visible rules and progress**: the HUD hint line is a live rules readout —
  `Goal: 12/18 matches · 3400/4500 pts` — updated after every settle. The fail overlay restates
  the full stage goal vs. what was achieved.
- **Per-stage move budgets**: each stage carries its own `moves` budget; the FEAT-16 global
  Options slider is removed (a single global cap cannot express a difficulty curve).
- **Progressive difficulty**: a full 10-stage run takes ~45–60 minutes. Match gates grow
  superlinearly while move budgets grow slower — the matches-per-move a player needs rises from
  0.6 (stage 1) to ~1.6 (stage 10), forcing chains, big matches and special detonations.

## The ladder

| Stage | Matches | Points | Rocks | Moves | Time Attack |
|---|---|---|---|---|---|
| 1 | 18 | 0 | 0 | 30 | 200s |
| 2 | 26 | 4 500 | 0 | 34 | 225s |
| 3 | 34 | 6 000 | 2 | 38 | 250s |
| 4 | 44 | 8 500 | 3 | 44 | 290s |
| 5 | 55 | 11 000 | 4 | 50 | 330s |
| 6 | 67 | 14 500 | 5 | 56 | 370s |
| 7 | 81 | 18 500 | 6 | 62 | 410s |
| 8 | 98 | 23 000 | 8 | 70 | 460s |
| 9 | 117 | 29 000 | 10 | 78 | 510s |
| 10 | 141 | 36 000 | 12 | 88 | 580s |

~550 moves total ≈ 45–60 minutes of play. A plain 3-swap scores ~180 pts and counts as 1 match
(`floor(clearedCells / 3)`), so the point gates track ~160–260 pts per required match — only
reachable with chains, 4+/5-matches and special detonations.

## Contract details

- `showStageCleared()` calls `saveRun()` **before** flipping `state` to `'over'` — `saveRun()`
  only persists in-progress stages, so the cleared stage survives a tab close and Continue
  re-shows the congrats window instead of replaying the board (`continueRun()` re-checks
  `stageGateMet()`).
- The congrats window freezes the board (`busy = true`), stops the Time Attack clock and plays
  `sfx.stageComplete()`. Continue dispatches through `lastResult === 'cleared'` → `advanceStage()`.
- `game.js` gains no rules — gates, scoring and match counting stay engine-backed (BUG-008);
  the stage table is presentation/pacing data, like FEAT-19's.
- All overlay text is set via `textContent` (no `innerHTML` — security scan).

## Supersedes

- **FEAT-16** (max-moves slider): the global Options move cap is removed — markup, CSS, wiring
  and its browser-pass checks. Reason: per-stage budgets replace it; a single cap cannot make a
  progressive ladder. The FEAT-16 doc is kept for history with a superseded note.

## Validation

- `node scripts/browser-pass.js` — fresh game shows 30 moves; clearing stage 1 shows the
  congrats window (score block + Continue); Continue advances to Stage 2 with a 34-move budget;
  the HUD hint shows goal progress; FEAT-12 option count drops to 5 rows.
- `node tests/engine.test.js`, `node docs/bugs/repro.js`, `node scripts/skills-verify.js`,
  `node scripts/security-scan.js` — unchanged engine, all green.