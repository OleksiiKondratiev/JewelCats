---
name: diagnosing-bugs
description: Diagnosis loop for hard bugs in this repo — build a tight red loop, minimise it, hypothesise, instrument, fix with a regression test, clean up. Use when the user says "diagnose"/"debug this" or reports something broken, failing or slow.
disable-model-invocation: true
---

# Diagnosing bugs

A discipline for hard bugs: build a tight feedback loop that goes red on the bug **first**. Everything after is mechanical. Skip phases only when explicitly justified.

## Repo context

- `engine.js` — DOM-free rules. Prove a bug here with `docs/bugs/repro.js` (a `check('BUG-0XX', ...)`) and/or `tests/engine.test.js`.
- `game.js` / `index.html` / `board-fit.js` — DOM layer. Prove a bug here with `scripts/browser-pass.js` (DOM assertions, screenshots).
- `docs/bugs/README.md` — the board; one markdown file per item is the source of truth.

## Redact

Never paste credentials, tokens or absolute machine paths into output, artifacts or commits — write `<REDACTED>` where one appears. This repo is zero-dependency and secret-free; this is a guardrail, not a workload.

## Phase 1 — build a tight red loop

Spend disproportionate effort here. Be aggressive, be creative, refuse to give up.

1. Engine bug: add/run a `check(...)` in `docs/bugs/repro.js` with deterministic grids (`E.makeGrid(n, base)`, `E.gem(type, special)`) asserting the exact symptom, or a failing assertion in `tests/engine.test.js`. It must go **red on this bug**.
2. UI bug: extend `scripts/browser-pass.js` with a step asserting the exact symptom (DOM state, console errors, screenshot). It must go **red on this bug**.
3. Tighten it before believing it: faster, sharper (assert the specific symptom, not "didn't crash"), deterministic (seeded RNG, isolated filesystem, pinned time).
4. Non-deterministic: loop the trigger 100×, add stress, narrow timing windows, until it reproduces at a rate you can debug against. 50% flake is debuggable; 1% is not.
5. Cannot build a loop: stop and say so explicitly — list what you tried, ask the user for the environment / captured artifact / permission. **Do not proceed to hypothesise without a loop.**

## Phase 2 — minimise

Shrink the repro to the smallest scenario that still goes red. Cut inputs, callers, config, data and steps **one at a time**, re-running the loop after each cut; keep only what is load-bearing. Done when removing any remaining element makes the loop green.

## Phase 3 — hypothesise

Generate 3–5 ranked, falsifiable hypotheses before testing any. Format: "If <X> is the cause, then <changing Y> will make the bug disappear / <changing Z> will make it worse." If you cannot state the prediction, the hypothesis is a vibe — discard it. Show the ranked list to the user; proceed with your ranking if they are AFK.

## Phase 4 — instrument

Each probe maps to a Phase 3 prediction; change one variable at a time.

- Targeted logs at the boundaries that distinguish hypotheses — never "log everything and grep".
- Tag every debug line with a unique prefix (e.g. `[DEBUG-a4f2]`); cleanup is a single grep.
- Perf regressions: baseline measurement first (`performance.now()`, timing harness), then bisect. Logs are usually wrong here.

## Phase 5 — fix + regression test

Write the regression test **before the fix**, at a correct seam — the test must exercise the real bug pattern at the call site, not a shallow single-caller stand-in. If no correct seam exists, that is the finding: note it, flag it — do not pass off a shallow test as proof.

1. Turn the minimised repro into a failing test.
2. Watch it fail; if you forced red by mutating code or a fixture, `diff` against a pristine copy before trusting it.
3. Apply the fix in the smallest correct place. If the same rule lives in both `engine.js` and `game.js` (BUG-008), patch both in the same commit and say so.
4. Watch it pass. Re-run the Phase 1 loop against the original (un-minimised) scenario.

## Phase 6 — cleanup

Required before declaring done:

- [ ] Original repro no longer reproduces (re-run the Phase 1 loop)
- [ ] Regression test passes (or the absence of a correct seam is documented)
- [ ] All `[DEBUG-...]` instrumentation removed (`grep` the prefix)
- [ ] The hypothesis that turned out correct is stated in the commit / PR message

## Provenance

Sourced from `mattpocock/skills` (`skills/engineering/diagnosing-bugs/SKILL.md`, MIT), rewritten locally: the upstream body assumes `GLOSSARY.md`, ADRs and parallel sub-agent runs that do not exist here. The repo-specific loop (repro harness + unit suite + browser pass), the deterministic grid helpers and the BUG-008 both-files rule are ours. Pinned in `skills-lock.json`; see `docs/runbooks/agent-skills.md`.
