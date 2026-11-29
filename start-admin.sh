#!/usr/bin/env bash

if ! command -v node >/dev/null 2>&1; then
  echo 'Node.js 22 or newer must already be available on PATH.' >&2
  exit 1
fi

root="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")" && pwd)" || exit 1
exec node "$root/tools/start-admin.mjs"
