---
name: pr
description: Use when writing a PR body — smallest visual summary, before/after evidence, merge-danger call, linked issue.
disable-model-invocation: true
---

# PR body

Template: `## Summary` (smallest view that makes the point) / `## Evidence` (before + after) / `## Merge danger` (door + blast radius). No preambles, no praise, keep prose brief. Use the repo's domain language (BUG-0XX, gates, repro, skills pin), not re-stated jargon.

## Summary

Pick the smallest view that makes the key point clear — never narrate the diff.

- Docs / tooling change → a shallow file tree or a table of files touched (what + why).
- Engine / logic change → pseudocode or the diff that shows the new shape.
- New hook / CI step / skill → the steps, as a list or call tree.

Place each visual next to the short sentence it supports; keep only the files, calls and boundaries the reader needs.

## Evidence

Concrete, verifiable, before and after. In this repo the honest evidence is the gate output:

- unit: `Passed: N   Failed: 0`
- repro: all PASS lines (or the specific FAIL→PASS flip)
- skills-verify: N/N match
- security-scan: clean, no findings
- browser-pass: exit 0 (DOM layer touched) — otherwise skipped, and say so

State explicitly what is **not** proven (e.g. "CI is unproven until the PR runs"). A claimed gate that was not run is a fabricated PR — not allowed.

## Merge danger

- **Door** — one-way or two-way? In this repo every change is two-way: cheap to roll back, no data loss, no migration. Anything destructive or irreversible is a one-way door — say so in the body (door + blast radius). The agent never merges — the human merges.
- **Blast radius** — one word: gameplay / tooling / repo-hygiene, with the one-line reason.

## Rules

- Link the mirrored GitHub issue (`#N`) in the body; commit with `Closes #N` when the change closes it.
- The agent never merges — the human merges. No exceptions.
- Never claim a gate that wasn't run. Never drop the Evidence line because a gate could not run — say why.

## Provenance

Sourced from `mattpocock/skills` (`skills/engineering/pr/SKILL.md`, MIT), adapted locally: the template and merge-danger shape are kept; the upstream `GLOSSARY.md` anchor and the `show-me` attribution are dropped (no glossary here), the evidence bar is this repo's gates, and the "never merge" rule is ours. Pinned in `skills-lock.json`; see `docs/runbooks/agent-skills.md`.
