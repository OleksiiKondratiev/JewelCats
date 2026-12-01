#!/bin/sh
# setup-hooks.sh — one-time install so git uses the tracked .githooks/ instead of .git/hooks/
# Usage: sh scripts/setup-hooks.sh   (from the repo root)

set -e

if [ ! -d .githooks ]; then
  echo "error: .githooks/ not found — run this from the repo root" >&2
  exit 1
fi

git config core.hooksPath .githooks

# Make the hooks executable (git hooks need the executable bit).
chmod +x .githooks/pre-commit .githooks/pre-push

echo "core.hooksPath set to .githooks"
echo "pre-commit -> unit suite + skills pin"
echo "pre-push   -> unit + skills pin + repro harness + security scan"
echo "(browser pass runs in CI, not in a local hook)"
