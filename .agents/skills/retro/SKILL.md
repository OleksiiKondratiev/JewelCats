---
name: retro
description: End-of-session environment retrospective — most severe first: navigation, automated checks, coding standards, tool economy, information access. Use when the user asks for a retro, or when a session surfaced friction the environment can absorb.
disable-model-invocation: true
---

# Retrospective

Suggest improvements to the coding agent's **environment** — gates, hooks, docs, checks, tooling. Never game changes.

## Procedure

1. Recap the session in 2–3 sentences: what was asked, what was done, what hurt.
2. Check the repo's own guardrails first — `tests/engine.test.js`, `docs/bugs/repro.js`, `scripts/skills-verify.js`, `scripts/security-scan.js`, `scripts/browser-pass.js`, `.githooks/`, `.github/workflows/ci.yml`, `scripts/setup-hooks.sh`. A check that exists but sits unwired or broken is the finding, not a reinvention.
3. Sweep the session for findings in these categories — only ones with evidence, ranked most severe first:
   - **Navigation** — would a pointer (doc line, skill name, AGENTS.md line) make the next session faster? Evidence: a file found late or by guessing.
   - **Automated checks** — could a hook / CI job / test catch a mistake the agent made? Mechanical rule → deterministic check (hook, CI step, test); judgment call → a rule in `AGENTS.md`. Checked against what already exists.
   - **Coding standards** — is a rule in `AGENTS.md` misfiring? Mechanical violation → a check; judgment call → clarify or remove the rule.
   - **Tool economy** — expensive tool calls that could be streamlined (e.g. re-reading what a prior gate already proved).
   - **Information access** — a crucial piece of information missing from the session (served endpoint, log, env var) that would have helped?
   - **No-ops** — steering-file instructions that never change behaviour; remove or consolidate.
4. Present candidates in your report, ranked, each with its evidence (file / line / command + output) — and work the ship-worthy ones autonomously; record what shipped and why. No stop-and-ask.

## Rules

- One finding per line, one action per finding, evidence attached.
- Never invent a category to fill the list — if the session was clean, say so and stop.
- Findings that are game changes belong in `game-dev-workflow`, not here.
- Never game changes — findings land in environment / gates / docs; game changes belong in `game-dev-workflow`, not here.

## Provenance

Sourced from `mattpocock/skills` (`skills/engineering/retro/SKILL.md`, MIT), adapted locally: the upstream body delegates writing style to the `writing-for-agents` skill (not installed here) and assumes `CLAUDE.md` / `CODING_STANDARDS.md` / `GLOSSARY.md` — this repo is `AGENTS.md`-only with no glossary and no ADRs. The finding categories, severity ranking and no-silent-implementation rule are kept; the sub-agent and glossary references are dropped. Pinned in `skills-lock.json`; see `docs/runbooks/agent-skills.md`.
