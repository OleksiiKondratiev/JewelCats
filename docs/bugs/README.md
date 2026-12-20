# Bug / Work-item tracker

Work items for defects found in the JewelCats codebase (audit of `main` at `5106312` plus the
uncommitted working-tree changes of 2026-11-17). BUG-013, BUG-014 and BUG-015 were found on
2026-11-20 while staging that work; they concern repository hygiene and agent tooling, not game
logic, and are verified with `git`/`shasum` instead of `repro.js`.

## How to use

- One file per work item: `BUG-0XX-<slug>.md` (copy [`_TEMPLATE.md`](_TEMPLATE.md)).
- Verify an engine-level bug with the reproduction harness:

  ```bash
  node docs/bugs/repro.js     # exit 1 = at least one documented bug is still present
  node tests/engine.test.js   # the existing unit suite
  ```

- When you fix an item: set `Status` to `Fixed`, link the commit, close the mirrored GitHub issue,
  and make sure `docs/bugs/repro.js` flips that check to `PASS` (for engine items) or that a new
  unit test covers it (for `game.js` items). Commit messages may use `Closes #N` to auto-close.

## Board

Every item is also mirrored as a GitHub issue (links in the last column). The markdown file stays
the source of truth for the full write-up; the issue carries the same content plus discussion.

| ID | Title | Severity | Type | Status | Verified by | GitHub |
|----|-------|----------|------|--------|-------------|--------|
| [BUG-001](BUG-001-pre-existing-special-off-center-never-fires.md) | A pre-existing special gem only fires if it sits on the matched run's **center** cell | High | Gameplay | Fixed | `repro.js` (PASS) | [#1](https://github.com/OleksiiKondratiev/JewelCats/issues/1) |
| [BUG-002](BUG-002-line-gem-blast-direction-comes-from-triggering-run.md) | Line blaster's blast direction comes from the triggering run, not from the gem | High | Gameplay | Fixed | `repro.js` (PASS) | [#2](https://github.com/OleksiiKondratiev/JewelCats/issues/2) |
| [BUG-003](BUG-003-newly-created-special-detonates-in-its-own-step.md) | A freshly created special detonates in the same step that created it | High | Gameplay | Fixed | `repro.js` (PASS) | [#3](https://github.com/OleksiiKondratiev/JewelCats/issues/3) |
| [BUG-004](BUG-004-shuffleboard-destroys-special-gems.md) | `shuffleBoard()` silently destroys all special gems on the board | Medium | Gameplay | Fixed | Code review (browser pass not run) | [#5](https://github.com/OleksiiKondratiev/JewelCats/issues/5) |
| [BUG-005](BUG-005-pause-then-resume-restarts-the-game.md) | "Paused / ▶ Resume" actually restarts the game and wipes progress | High | UX / state | Fixed | Code review (browser pass not run) | [#4](https://github.com/OleksiiKondratiev/JewelCats/issues/4) |
| [BUG-006](BUG-006-cascade-keeps-resolving-after-game-over.md) | Cascades keep running after `endGame()`: score, HUD and board mutate after game over | Medium | State machine | Fixed | Code review (browser pass not run) | [#6](https://github.com/OleksiiKondratiev/JewelCats/issues/6) |
| [BUG-007](BUG-007-overlapping-runs-give-order-dependent-special.md) | Two runs sharing one birth cell: the shorter run can overwrite the longer one's special — superseded by FEAT-02 compound-shape detection (one cross) | Medium | Gameplay | Fixed | `repro.js` (PASS) | [#7](https://github.com/OleksiiKondratiev/JewelCats/issues/7) |
| [BUG-008](BUG-008-shipped-game-duplicates-engine-and-is-untested.md) | `game.js` duplicates `engine.js`; the shipped code path is never loaded or tested | High | Architecture | Fixed | Node smoke test (browser pass not run) | [#8](https://github.com/OleksiiKondratiev/JewelCats/issues/8) |
| [BUG-009](BUG-009-starting-board-can-have-no-legal-move.md) | `buildBoard()` can hand out a board with no legal move (retry loop has no fallback) | Low | Robustness | Fixed | `repro.js` (PASS) + test suite (500-seed stress) | [#9](https://github.com/OleksiiKondratiev/JewelCats/issues/9) |
| [BUG-010](BUG-010-specials-array-contains-phantom-len-3-entries.md) | `specials[]` carries entries for plain 3-runs that spawn nothing | Low | API design | Fixed | `repro.js` (PASS) + test suite | [#10](https://github.com/OleksiiKondratiev/JewelCats/issues/10) |
| [BUG-011](BUG-011-haspossiblemove-test-is-vacuous.md) | The `hasPossibleMove` test only asserts the return is a boolean | Low | Test quality | Fixed | Test suite (97/0) + mutation checks | [#11](https://github.com/OleksiiKondratiev/JewelCats/issues/11) |
| [BUG-012](BUG-012-blast-cleared-gems-award-no-score.md) | Gems removed by a special's blast award no points and do not feed the chain bonus | Low | Scoring design | Fixed | Test suite (97/0) + mutation checks | [#12](https://github.com/OleksiiKondratiev/JewelCats/issues/12) |
| [BUG-013](BUG-013-agent-config-untracked-and-not-gitignored.md) | `.agents/` and `skills-lock.json` are untracked and not ignored | Low | Repo hygiene | Fixed | `git status --porcelain -uall` | [#13](https://github.com/OleksiiKondratiev/JewelCats/issues/13) |
| [BUG-014](BUG-014-skills-lock-not-verifiable.md) | `skills-lock.json` records a `computedHash` that matches nothing and pins one skill of four | Low | Repo hygiene | Fixed | `node scripts/skills-verify.js` (exit 0) | [#14](https://github.com/OleksiiKondratiev/JewelCats/issues/14) |
| [BUG-015](BUG-015-grill-me-delegates-to-missing-skill.md) | `grill-me` delegates to a `grilling` skill that does not exist — the skill is a no-op | Low | Agent tooling | Fixed | file content + skill registry | [#15](https://github.com/OleksiiKondratiev/JewelCats/issues/15) |
| [BUG-016](BUG-016-menu-close-overlap.md) | Reset high-score button and sticky Close button overlap in the Options panel | Medium | UX | Fixed (01b9441) | manual + browser pass | [#29](https://github.com/OleksiiKondratiev/JewelCats/issues/29) |
| [BUG-017](BUG-017-remove-option-note.md) | Remove the "High score persists…" option note | Low | UX | Fixed (714324c) | manual | [#30](https://github.com/OleksiiKondratiev/JewelCats/issues/30) |
| [BUG-018](BUG-018-diagonal-symbol-flip.md) | Diagonal symbol slopes flipped — `.d-plus` says "/" but blasts "\"" | Medium | UX | Fixed (48fe7b6) | manual + browser pass | [#31](https://github.com/OleksiiKondratiev/JewelCats/issues/31) |
| [BUG-019](BUG-019-mute-all-crashes-the-music-loop.md) | Mute all crashes the music loop — `pause` is not defined in the music module | Medium | UX | Fixed (7c571da) | manual + browser pass | [#36](https://github.com/OleksiiKondratiev/JewelCats/issues/36) |
| [BUG-020](BUG-020-advance-stage-stays-over.md) | Continue after a cleared stage builds an unplayable board — `advanceStage()` leaves `state = 'over'`, so stage 2 rejects all input | High | State machine | Fixed (local, uncommitted) | headless-browser input probe (fails before / passes after) + browser pass | — (no `gh` CLI on this machine; open the mirrored issue with the PR) |


## Suggested fix order

1. ~~BUG-008~~ — done (2026-11-28): `game.js` now binds `window.JewelEngine` and the rules live
   in `engine.js` alone.
2. ~~The special-gem cluster: BUG-001 → BUG-002 → BUG-003 → BUG-007~~ — done previously.
3. ~~The state-machine items: BUG-005, BUG-006, BUG-004~~ — done previously.
4. Cleanup: **done**. (BUG-009, BUG-010, BUG-011, BUG-012 and BUG-014 done 2026-11-28; BUG-013 and BUG-015 closed 2026-11-20.)

## Already fixed

- Plain 3-matches (including both arms of an L/T shape) used to leave a surviving gem in the
  run's center cell; `popSet()` and `game.js` now keep only `len >= 4` birth cells. Covered by
  the assertion in `tests/engine.test.js` ("L-shape of two 3-runs clears all 5 L cells").
  Committed before the BUG-009 fix.
