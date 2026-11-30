# JewelCats
Jewel Cats game as web app

Vanilla-JS HTML5 match-3 game — no build step, no dependencies. Open `index.html` in a browser, or
serve the repository root with any static server. VS Code Live Server works out of the box; set
`liveServer.settings.port` in your own editor settings if you want port 5500 — `.vscode/` is
personal, machine-specific config and is git-ignored, so a fresh clone has none.

## Layout

| Path | What it is |
|---|---|
| `index.html` | UI, styles, game markup |
| `game.js` | Game loop: input, cascades, specials, HUD, timer |
| `engine.js` | DOM-free rules used by the Node tests (see BUG-008: the page does not load it) |
| `board-fit.js` | Responsive board sizing |
| `cats/62px/` | Gem sprites |
| `tests/` | Zero-dependency Node test suite |
| `docs/bugs/` | Bug / work-item tracker + repro harness |
| `docs/runbooks/` | Operational procedures (agent skill provenance, refresh, hygiene gate, game-developer workflow) |
| `AGENTS.md` | Instructions for AI coding agents — commands, conventions, validation gate |
| `.agents/skills/` | Agent skills: 8 repo-owned + 4 externally sourced (`grill-me`, `diagnosing-bugs`, `pr`, `retro`), pinned in `skills-lock.json` |
| `.githooks/` | Tracked git hooks: `pre-commit` (fast gate) + `pre-push` (full local gate) — see `scripts/setup-hooks.sh` |
| `.github/workflows/ci.yml` | CI pipeline: `gate` (unit, repro, skills-verify, security scan) + `browser-pass` (only when game files changed) |

## Commands

```bash
node tests/engine.test.js      # unit suite
node docs/bugs/repro.js        # reproduces the documented engine defects (exit 1 = still broken)
node scripts/skills-verify.js  # skills pin (exit 1 = a tracked skill drifted)
node scripts/security-scan.js  # static security scan (exit 1 = a finding; review, never silent)
node scripts/browser-pass.js   # headless-browser pass over the served game
```

Hooks (optional but recommended, one-time install via `scripts/setup-hooks.sh`):
`pre-commit` runs unit + skills-verify; `pre-push` adds repro harness + security scan. The
browser pass runs in CI, not in a local hook.

## Contributing / agent instructions

[`AGENTS.md`](AGENTS.md) is the operating contract for both humans and AI agents: the commands
above, code conventions, the validation gate and where documentation belongs. Repeated procedures
are packaged as skills under `.agents/skills/` (`SKILL.md` per skill); externally sourced skills
are pinned in `skills-lock.json` — a verifiable pin checked by `node scripts/skills-verify.js`, see
[`docs/runbooks/agent-skills.md`](docs/runbooks/agent-skills.md). The full game-developer workflow
(plan → grill → document + issue → develop → gate → PR) is documented in
[`docs/runbooks/agent-workflow.md`](docs/runbooks/agent-workflow.md) and mirrored as a
[GitHub issue](https://github.com/OleksiiKondratiev/JewelCats/issues/38).

## Known issues

The work-item board is [docs/bugs/README.md](docs/bugs/README.md) — 15 items with severity,
reproduction steps, root cause, suggested fix and acceptance criteria. Each item is mirrored as a
[GitHub issue](https://github.com/OleksiiKondratiev/JewelCats/issues) (`#1`–`#15`); the markdown
file in `docs/bugs/` holds the full write-up.

