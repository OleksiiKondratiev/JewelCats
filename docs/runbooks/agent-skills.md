# Runbook — agent skills: inventory, provenance, verification

Audience: anyone (human or AI agent) touching `AGENTS.md`, `.agents/skills/` or `skills-lock.json`.
Founding context: BUG-013 (files untracked and not ignored), BUG-014 (lockfile not verifiable),
BUG-015 (`grill-me` was a no-op).

## The policy

| Path | Tracked? | Why |
|---|---|---|
| `AGENTS.md` | **yes** | Operating contract for every agent working in this repo; must be reviewable in history |
| `.agents/skills/**` | **yes** | Project tooling — packaged procedures that the contract refers to |
| `skills-lock.json` | **yes** | Provenance record for externally sourced skills (see the gap below) |
| `.vscode/` | **no** (ignored) | Machine-specific: model names, prompts, token limits, local editor prefs |

The `.gitignore` comment names both halves of the split so it does not drift back. If you add agent
config, decide which column it belongs to before you create the file.

## Inventory (2026-11-30)

| Skill | Owner | In `skills-lock.json` | Notes |
|---|---|---|---|
| `validate-change` | repo | yes | Validation gate |
| `security-review` | repo | yes | Security checklist |
| `work-item` | repo | yes | Defect lifecycle through `docs/bugs/` |
| `grill-me` | external (`mattpocock/skills`) | yes | Body rewritten locally — see below |
| `diagnosing-bugs` | external (`mattpocock/skills`) | yes | Body rewritten locally — see below |
| `pr` | external (`mattpocock/skills`) | yes | Body rewritten locally — see below |
| `retro` | external (`mattpocock/skills`) | yes | Body rewritten locally — see below |
| `game-dev-workflow` | repo | yes | Orchestrator — full game-developer lifecycle |
| `code-quality` | repo | yes | Highest-level code quality bar |
| `ui-ux` | repo | yes | UI/UX rules — HUD, menus, input, layout |
| `graphics` | repo | yes | Graphics rules — sprites, board, specials, effects |
| `sound-music` | repo | yes | Sound/music rules — sfx, themes, mute, pause |

`grill-me/agents/openai.yaml` is upstream bundle metadata (display name, `allow_implicit_invocation`)
and is not represented in the lockfile — it is not hashed or verified; the pin covers the `SKILL.md`
body only.

## Verification — the pin is real (BUG-014, resolved 2026-11-28)

`skills-lock.json` records the sha256 of each installed `SKILL.md`, and `scripts/skills-verify.js`
checks every entry against the file on disk:

```bash
node scripts/skills-verify.js    # exit 0 = all 12 skills match; exit 1 = at least one drift
```

It fails on three kinds of drift: missing file, hash mismatch, and frontmatter `name` that does not
match the skill key. Editing a skill body invalidates its pin — re-record the hash deliberately and
say what changed:

```bash
shasum -a 256 .agents/skills/<name>/SKILL.md    # copy into the lockfile, then re-verify
```


## Why these four skills deliberately do not match upstream

The upstream bodies assume things this repo does not have — `GLOSSARY.md`, ADRs, parallel sub-agent runs, a `show-me`/`writing-for-agents` style guide, GitHub issue-label triage. When a skill is installed here, its body is rewritten as a self-contained procedure for JewelCats, with frontmatter (`name`, `disable-model-invocation: true`) unchanged. The `## Provenance` section inside each skill records the divergence, so it survives a future refresh attempt.

- `grill-me` — upstream body was a single line forwarding to a `grilling` skill that is not installed here, which made it a no-op (BUG-015). Rewritten as self-contained.
- `diagnosing-bugs` — upstream body assumes `GLOSSARY.md`/ADRs and parallel sub-agents; the repo-specific loop (`repro.js` + `tests/engine.test.js` + `browser-pass.js`), deterministic grid helpers and the BUG-008 both-files rule are ours.
- `pr` — upstream body anchors on `GLOSSARY.md` and a `show-me` attribution; this repo keeps the template and merge-danger shape, but the evidence bar is this repo's gates and the "never merge" rule is ours.
- `retro` — upstream body delegates writing style to `writing-for-agents` (not installed) and assumes `CLAUDE.md`/`CODING_STANDARDS.md`/`GLOSSARY.md`; this repo is `AGENTS.md`-only. Finding categories, severity ranking and the no-silent-implementation rule are kept; the glossary/ADR/sub-agent references are dropped.

## Commands

```bash
# inventory + tracking state
find .agents -type f | sort
git ls-files .agents skills-lock.json AGENTS.md

# confirm the ignore policy (git prints the LAST matching pattern, not the only one)
git check-ignore -v .vscode/settings.json .DS_Store cats/.DS_Store cats/sub/.DS_Store

# the BUG-014 gate — exits non-zero on any drift
node scripts/skills-verify.js

# the BUG-013 hygiene gate — must print the fallback, not a file list
git status --porcelain -uall | grep '^??' || echo 'nothing untracked'
```

## Adding or updating a skill

1. `.agents/skills/<name>/SKILL.md`, with frontmatter `name` **matching the directory** and a body
   under 500 lines (current bodies: 37–100 lines).
2. Prefer extending an existing skill over adding a near-duplicate.
3. Every tracked skill is pinned in `skills-lock.json` — give it an entry (`path` + `computedHash`
   for repo-owned skills; `source` / `sourceType` / `skillPath` plus those for an externally sourced one),
   then run `node scripts/skills-verify.js`. If a skill body is edited locally, re-record the hash
   deliberately and record the divergence in the skill body.
4. If a new skill changes how work is validated or documented, update `AGENTS.md` in the same commit;
   it is the entry point agents actually read.

## Related

`AGENTS.md` ("Knowledge capture"), `docs/bugs/BUG-013-*.md`, `docs/bugs/BUG-014-*.md`,
`docs/bugs/BUG-015-*.md`.