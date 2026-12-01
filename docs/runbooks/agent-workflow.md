# Runbook — game-developer agent workflow

Audience: anyone (human or AI agent) working in this repository.

This is the operational lifecycle every change in JewelCats follows. It exists so the agent
works as a game developer — designing, building, testing and shipping the game at the highest
level of quality, keeping everything simple, predictable and clear.

## The lifecycle

1. **Plan** — understand the ask, the surface it touches (engine / UI / graphics / audio /
   tooling) and the gates that apply.
2. **Grill** — invoke the `grill-me` skill and resolve every material decision before writing
   code. Ask everything in one planning round; resolve everything else autonomously.
3. **Document + issue** — write the related MD file (runbook or feature doc), then open a
   mirrored GitHub issue.
4. **Develop** — make the smallest change that fully solves the problem, matching existing
   patterns. Route the domain skills by touched surface (table below).
5. **Gate** — unit suite → repro → skills-verify → security scan → browser pass. All green.
6. **PR** — open a PR against `main` with before/after evidence. Never merge; the human merges.

## Routing table — touched surface → skill to invoke

| Surface touched | Skill to invoke |
|---|---|
| game loop, rules, `engine.js` | `code-quality` (and `validate-change` at the gate) |
| HUD, options, help, menus, input, CSS, board-fit | `ui-ux` |
| sprites, assets, board visuals, effects, glow | `graphics` |
| sfx, music, audio bus, themes, mute/pause | `sound-music` |
| bug diagnosis (tight loop → fix) | `diagnosing-bugs` |
| PR body (evidence, merge danger) | `pr` |
| end-of-session environment improvement | `retro` |
| anything shippable | `code-quality` |

Skills are explicit-invocation (`disable-model-invocation: true`) — the agent invokes the
routed skill on purpose, not on a timer. This keeps token spend minimal.

## Quality bar

- Highest code quality: clean, simple, predictable, clear.
- Casual game: fast for a player to understand, no cleverness, no over-engineering, no new
  dependencies, no speculative abstraction.
- Smallest change that fully solves the problem; match existing patterns; 2-space indent,
  semicolons, `const`/`let`, camelCase, template literals, no classes.
- Comments only where the code needs them; no filler.
- Every change must be verifiable: a gate or a check, not a gut feeling.

## Token economics

- Minimal context: read only what the task needs; reuse findings; never re-verify what a gate
  already proved.
- No reasoning dumps, no over-thinking: answer directly, do the work, stop when the gate is green.
- Explicit-invocation: every tracked skill is `disable-model-invocation: true` — nothing auto-fires
  during a coding session.
- One planning round, then autonomous development. Never stop during execution for a decision,
  approval or sign-off that has a repo-native default; record what shipped in the report/PR.

## Security

- `security-review` is the pre-PR gate; `scripts/security-scan.js` (grep-style: innerHTML/eval/
  secrets/machine paths) must pass in CI.
- See `docs/runbooks/agent-skills.md` for the skills inventory and `AGENTS.md` for the rules.

## Hooks (tracked in `.githooks/`)

- `pre-commit`: unit suite + skills-verify (fast, seconds)
- `pre-push`: + repro harness + security scan

Hooks stay fast and local. The browser pass lives in CI, never in a local hook (it needs a
served game).

## CI (`.github/workflows/ci.yml`)

Two jobs: `gate` (unit suite, repro harness, skills-verify, security scan — always) and
`browser-pass` (served locally with `python3 -m http.server`, headless Chromium — only when the
game surface changed: `index.html`, `game.js`, `engine.js`, `board-fit.js`, `cats/`). A
`changes` job detects game-file changes vs `origin/main` (`git diff --name-only
origin/main...HEAD`); skills/docs/infra/agent changes skip the browser pass.

## Verification commands

```bash
node tests/engine.test.js        # expect "Passed: N   Failed: 0"
node docs/bugs/repro.js          # expect all PASS
node scripts/skills-verify.js    # expect all tracked skills ok
node scripts/security-scan.js    # expect no findings
node scripts/browser-pass.js     # expect exit 0
```

## Known risks

- Browser-pass job in CI is heavier and can be flaky — the first green run confirms it — and now
  runs only when game files changed (skills/docs/infra/agent changes skip it).
- `security-scan.js` is grep-based: any match is a finding to review, never a silent pass.
- `.vscode/settings.json` is machine-local and git-ignored — token-discipline settings live
  here; the tracked policy lives in `AGENTS.md`.

## Related

`AGENTS.md` (game-developer workflow section), `.agents/skills/game-dev-workflow/SKILL.md`,
`.agents/skills/code-quality/SKILL.md`, `.agents/skills/ui-ux/SKILL.md`,
`.agents/skills/graphics/SKILL.md`, `.agents/skills/sound-music/SKILL.md`,
`docs/runbooks/agent-skills.md`, `.github/workflows/ci.yml`.
