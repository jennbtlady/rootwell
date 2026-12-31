#!/bin/bash
# The whole browser suite in three parts side by side, against a dev server that is already
# running. Each part makes its own test organization. Same tests as `pnpm e2e`, sooner.
# Any new spec file lands in part c by itself, so nothing is skipped.
cd "$(dirname "$0")/.." || exit 1
curl -sf -m 20 -o /dev/null http://localhost:3000/api/v1/health || { echo "Start the dev server first."; exit 1; }
A="mobile-forms security-headers"
# The phase files build on each other (phase 1 sets the gift entry rules phase 6 checks), so
# they stay together, in order.
B="phase-"
paths() { for n in $1; do printf 'e2e/%s ' "$n"; done; }
C=""
for f in e2e/*.spec.ts; do
  n=${f#e2e/}; skip=
  for k in $A $B; do case "$n" in "$k"*) skip=1 ;; esac; done
  [ -z "$skip" ] && C="$C $f"
done
mkdir -p test-results
pids=()
run() { E2E_PART=$1 pnpm exec playwright test "${@:2}" > "test-results/part-$1.log" 2>&1; }
# shellcheck disable=SC2046,SC2086
{ run a $(paths "$A") & pids+=($!); run b $(paths "$B") & pids+=($!); run c $C & pids+=($!); }
code=0
for p in "${pids[@]}"; do wait "$p" || code=1; done
for x in a b c; do echo "part $x:"; grep -E "✘|^ +[0-9]+ (passed|failed|flaky|did not run|skipped)|Error:|> +[0-9]+ \|" "test-results/part-$x.log"; done
exit $code
