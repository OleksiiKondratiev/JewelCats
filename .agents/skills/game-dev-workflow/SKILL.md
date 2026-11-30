---
name: game-dev-workflow
description: Orchestrates the full game-developer lifecycle for any change in JewelCats — plan, grill, document + issue, develop with routed domain skills, gate, PR. Use before starting any change that touches the game.
disable-model-invocation: true
---

# Game development workflow

The lifecycle every change in JewelCats follows. The agent is a game developer: design, build,
test, ship — at the highest level of code quality, keeping everything simple, predictable and
clear.

## The lifecycle

1. **Plan** — understand the ask, the surface it touches and the gates that apply. Read only
   what the task needs.
2. **Grill** — invoke the `grill-me` skill and resolve every material decision *before*
   writing code. Ask everything in one planning round; resolve everything else autonomously.
   Never start implementing while questions remain open.
3. **Document + issue** — write the related MD file (`docs/runbooks/` or `docs/features/`),
   then open a mirrored GitHub issue.
4. **Develop** — smallest change that fully solves the problem; match existing patterns.
   Route the domain skills by touched surface (table below).
5. **Gate** — run the gates below, all green. Report any check that cannot run.
6. **PR** — open a PR against `main` with before/after evidence. Never merge; the human merges.

## Routing table — touched surface → skill to invoke

| Surface touched | Skill to invoke |
|---|---|
| game loop, rules, `engine.js`, `game.js` logic | `code-quality` (+ `validate-change` at the gate) |
| HUD, options, help, menus, input, CSS, board-fit | `ui-ux` |
| sprites, assets, board visuals, effects, glow | `graphics` |
| sfx, music, audio bus, themes, mute/pause | `sound-music` |
| bug diagnosis (tight loop → fix) | `diagnosing-bugs` |
| PR body (evidence, merge danger) | `pr` |
| end-of-session environment improvement | `retro` |
| anything shippable | `code-quality` |

Skills are explicit-invocation (`disable-model-invocation: true`) — invoke on purpose, not
on a timer. This keeps token spend minimal.

## Gates

```bash
node tests/engine.test.js        # unit suite — expect Failed: 0
node docs/bugs/repro.js          # repro harness — expect all PASS
node scripts/skills-verify.js    # expect all tracked skills ok
node scripts/security-scan.js    # expect no findings
node scripts/browser-pass.js     # expect exit 0 (needs the game served, see AGENTS.md)
```

Plus `security-review` as the pre-PR gate.

## Token economics

- Minimal context: read only what the task needs; reuse findings; never re-verify what a gate
  already proved.
- No reasoning dumps, no over-thinking: answer directly, do the work, stop when the gate is green.
- One planning round, then autonomous development — never interrupt the human for a decision
  that has a clear repo-native default.

## Rules

- Never merge; the human merges.
- Never start implementing while grilling is open.
- Every change ships with its gate green and documented — no gut-feel "done".
- Work autonomously during execution: no stop-and-ask for approval, confirmation or sign-off — resolve with repo-native defaults and record what shipped.
- Do not add dependencies, frameworks or tooling — the repo is zero-dep. New tooling is a deliberate, recorded decision, never a silent default.

## Related

`docs/runbooks/agent-workflow.md` (source of truth), `AGENTS.md`, `grill-me`,
`validate-change`, `security-review`, `code-quality`, `ui-ux`, `graphics`, `sound-music`.
