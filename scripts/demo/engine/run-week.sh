#!/usr/bin/env bash
# Local quotable-moment engine. See README.md. Does not post anywhere.
set -euo pipefail
cd "$(dirname "$0")/../../.."
exec node scripts/demo/engine/run-week.mjs "$@"
