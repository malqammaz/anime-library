#!/usr/bin/env bash
set -euo pipefail

node tools/export-catalog.mjs
if git diff --quiet -- library.json; then
  exit 0
fi

git -c user.name='github-actions[bot]' \
  -c user.email='41898282+github-actions[bot]@users.noreply.github.com' \
  commit -m 'Update catalog snapshot from Supabase' -- library.json
git push origin HEAD:refs/heads/main
