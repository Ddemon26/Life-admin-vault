#!/usr/bin/env bash
set -eu

node --import tsx src/server/db/migrate.ts

node node_modules/next/dist/bin/next start -H 0.0.0.0 &
web_pid=$!
node --import tsx worker.ts &
worker_pid=$!

stop() {
  kill "$web_pid" "$worker_pid" 2>/dev/null || true
  wait "$web_pid" "$worker_pid" 2>/dev/null || true
}
trap 'stop; exit 143' TERM
trap 'stop; exit 130' INT

status=0
wait -n "$web_pid" "$worker_pid" || status=$?
stop
# When either service exits unexpectedly, let Docker restart the pair together.
exit "$((status == 0 ? 1 : status))"
