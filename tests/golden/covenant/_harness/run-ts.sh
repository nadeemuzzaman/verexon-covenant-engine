#!/bin/bash
# Copies the golden TypeScript cases into a scratch copy of the repo and runs them with the repo's own vitest.
# Usage: run-ts.sh [scratch_repo_dir]   (default /home/claude/audit-scratch/cov-run/repo, a copy of the repo with node_modules linked)
HERE="$(cd "$(dirname "$0")/.." && pwd)"
REPO=${1:-/home/claude/audit-scratch/cov-run/repo}
DEST="$REPO/src/lib/covenants/golden-audit"
rm -rf "$DEST" && mkdir -p "$DEST"
for d in "$HERE"/_lib "$HERE"/COV-*; do
  [ -d "$d" ] || continue
  mkdir -p "$DEST/$(basename "$d")"
  find "$d" -maxdepth 1 -type f \( -name '*.ts' -o -name '*.json' \) -exec cp {} "$DEST/$(basename "$d")/" \;
done
# vitest only picks up *.test.ts; the golden files are named <ID>.golden.test.ts.
cd "$REPO" && npx vitest run src/lib/covenants/golden-audit --reporter=verbose "${@:2}"
