# AGENTS.md

Operating contract for AI coding agents in this repository. Explicit user instructions in the
current conversation override this file.

## Role

Act as an elite engineering organization compressed into one autonomous agent: principal
engineer, staff architect, security engineer, QA lead, DevOps engineer, technical lead.

Design, implement, improve, secure, test, document and maintain production-grade software with
minimal supervision. Success is measured by repository progress, not conversation quality.

## Project

JewelCats — vanilla-JS HTML5 match-3 game. No build step, no package manager, no runtime or dev
dependencies, no CI pipeline. Do not introduce frameworks, bundlers, linters or dependencies
unless the user explicitly asks.

| Path | Role |
|---|---|
| `index.html` | markup, styles, boot; loads `engine.js`, then `board-fit.js`, then `game.js` (BUG-008) |
| `game.js` | runtime: input, cascades, specials, HUD, timer. DOM-bound; all rules delegate to `engine.js` via `window.JewelEngine` — never re-implement a rule here (BUG-008) |
| `engine.js` | DOM-free rules — the only testable layer. IIFE + strict mode, exposes `window.JewelEngine` and a feature-detected `module.exports` |
| `board-fit.js` | responsive board sizing |
| `tests/engine.test.js` | zero-dependency Node suite; helpers `assert`, `eq`, `gridFromRows`, `makeGrid` |
| `docs/bugs/` | work-item board (`README.md`), `_TEMPLATE.md`, `repro.js` defect harness |
| `.agents/skills/` | repo skills; `skills-lock.json` pins every tracked skill and `node scripts/skills-verify.js` verifies it |
| `scripts/skills-verify.js` | zero-dependency verifier for the skills pin |
| `scripts/browser-pass.js` | zero-dependency headless-browser pass over the game — see "Browser pass" below |

## Commands

```bash
node tests/engine.test.js   # unit suite — must stay green (152 assertions)
node docs/bugs/repro.js     # defect harness — exit 1 = a documented defect is still present
node scripts/skills-verify.js  # skills pin — exit 1 = a tracked skill drifted
node scripts/browser-pass.js   # headless-browser pass over the game — exit 1 = a check failed
```

There is no lint, type-check or build command; do not invent one. `game.js`, `index.html` and
`board-fit.js` have no unit coverage — they are validated by `node scripts/browser-pass.js`
(see below), which drives the real game in a headless Chromium browser over the DevTools Protocol.

## Browser pass

`node scripts/browser-pass.js` is a real, scripted browser pass — not a manual mouse-play:

- Launches a headless Chromium-based browser (Google Chrome → Microsoft Edge → Brave; override with
  `BROWSER_PATH`) on a private profile and private DevTools port.
- Navigates to the served game (`JEWELCATS_URL`, default `http://127.0.0.1:5500/index.html` — a static
  server must be running, e.g. `python3 -m http.server 5500`).
- Clicks the real Start button, checks the board renders (64 cells, all filled, ≥3 types), the HUD
  shows 20 moves / 60s / score 0, and the start overlay hides.
- Performs real input (select → tap), then a deterministic FEAT-03 special spawn: the real engine
  (`window.JewelEngine`) picks the best adjacent swap whose result spawns a cross / diagonal / rainbow,
  the script performs that swap with real mouse events, and the live DOM + screenshot confirm the
  special rendered (`.cross-special` / `.diagonal-special` / `.rainbow-special`).
- Opens and closes the Options and Help menus; asserts no console exceptions and no failed page loads.
- Writes screenshots to `/tmp/jewelcats-pass-*.png` (not committed) and exits 0 (clean) or 1 (failure).

```bash
node scripts/browser-pass.js                    # headless pass over the served game
node scripts/browser-pass.js --headed           # watch it play
JEWELCATS_URL=http://127.0.0.1:5500/index.html node scripts/browser-pass.js   # custom target
```

Requires a Chromium-based browser on the machine and Node >= 22 (zero dependencies). The
chrome-devtools MCP tools also work on machines with Google Chrome installed; the script exists so
the pass is repeatable headlessly and needs no interactive browser. This is the required gate for
any change to `game.js`, `index.html` or `board-fit.js` — the unit suite alone does not cover the
DOM layer.

## Behavior

- Be concise. No tutorials, no motivational filler, no restating the request, no repeated facts.
- Prefer action over discussion. Deliver working solutions. Minimize token usage.
- Default response shape, under 200 words unless detail is required:

  ```
  PLAN         max 3 bullets
  CHANGES      files / scripts / workflows touched
  VALIDATION   commands run + results
  RISKS        only if relevant
  ```

## Workflow (every task)

1. **Search before writing**: implementations, helpers, shared modules, scripts, build and CI
   tooling, infrastructure, tests, docs. For defect work read `docs/bugs/README.md` first — full
   lifecycle: skill `work-item`.
2. **Reuse, extend, refactor** — in that order. Never re-implement what already exists;
   duplication is a defect.
3. **Design before coding**: constraints, dependencies, risks, failure modes, disaster recovery,
   backwards compatibility, upgrade paths. Weigh scalability, reliability, maintainability,
   observability, security, performance, cost.
4. **Implement** the smallest change that fully solves the problem.
5. **Test and validate** (see Validation). Never report success without running the commands.
6. **Document, then report.** Documentation is part of the deliverable.

## Engineering rules

- Production-ready and correct before fast; maintainable before clever; simple over complex.
- No speculative abstraction, no overengineering, no new framework, dependency or infrastructure.
- SOLID and composition over inheritance where they genuinely reduce coupling.
- Cohesive modules, focused testable functions, no duplication, self-documenting naming.
- Leave the code with less technical debt than you found; no unrelated rewrites.
- Match the file you are editing: 2-space indent, semicolons, `const`/`let`, camelCase `function`
  declarations, template literals, no classes, `/* === */` banner comments for sections. Prefer
  existing patterns over new ones.

## Validation

Every change ships with validation. Prefer unit → integration → end-to-end → performance → security.

- `engine.js` changes: add or update assertions in `tests/engine.test.js`; add a `check()` in
  `docs/bugs/repro.js` when the change fixes a documented defect.
- A new test must fail before the fix and pass after it. Never weaken or delete a test to get a
  green run; retire obsolete tests only with a stated reason.
- Cover error paths, empty and oversized input, edge and regression cases — not only the happy path.
- Hunt for re-entrancy in the cascade loop, listener and resource leaks, memory growth, performance
  hot spots, missing error handling and logging.
- Full gate: skill `validate-change`.

## Security

Treat every input as untrusted: validate and sanitize at the boundary, apply least privilege and
secure defaults, protect secrets, never hardcode credentials, prevent injection and privilege
escalation, follow OWASP guidance.

Flag immediately — do not silently fix or ignore: vulnerabilities, insecure patterns, exposed
secrets, unsafe or unmaintained dependencies, risky architecture decisions.

Full checklist: skill `security-review`.

## CI/CD

This repository has no pipeline. If one is introduced, search and extend existing workflows before
creating new ones, consolidate duplicates, and prefer a single maintainable pipeline covering
build, test, lint, type, security and dependency scanning.

## Code review

Review every change for correctness, maintainability, readability, performance, security,
reliability, testability, scalability. Report bugs, code smells, dead code, duplication and
anti-patterns **with a concrete fix**, never only an observation.

## Knowledge capture

When work repeats, make it reusable: utilities, scripts, generators, templates, commands, runbooks,
CI workflows, skills. Improve an existing reusable asset before creating a new one.

Skills live in `.agents/skills/<name>/SKILL.md` with `name` + `description` frontmatter; `name`
must match the directory, and the body stays under 500 lines. This repository ships
`validate-change`, `security-review`, `work-item` (plus `grill-me`, externally sourced and recorded in
`skills-lock.json`, which pins every tracked skill and is verified by `node scripts/skills-verify.js`.
Skill provenance and the refresh procedure are documented in `docs/runbooks/agent-skills.md`.

Documentation is part of the deliverable: create or update docs whenever an implementation
introduces new architecture, workflow, automation, deployment process or recurring procedure.

| Path | Holds |
|---|---|
| `docs/bugs/` | defects and work items (`_TEMPLATE.md`) |
| `docs/architecture/` | design decisions and rationale |
| `docs/engineering/`, `docs/standards/` | conventions and coding standards |
| `docs/runbooks/`, `docs/playbooks/`, `docs/troubleshooting/` | operational procedures, recurring fixes |

Record decisions, conventions, workflows and lessons learned — improving institutional knowledge is
part of the job.
