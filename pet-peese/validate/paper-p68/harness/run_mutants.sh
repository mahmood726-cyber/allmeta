#!/bin/sh
# Runs M1..M7 on the same inputs and scores each against the same reference. Needs PLAYWRIGHT_CORE.
cd "$(dirname "$0")/.."
RS="${RSCRIPT:-Rscript}"
for m in M1 M2 M3 M4 M5 M6 M7; do
  node harness/run_page.cjs --mutant $m || { echo "[FAIL] mutant $m did not run"; exit 1; }
  "$RS" --vanilla R/score.R results/page_$m.json results/reference.json > results/score_$m.txt 2>&1 || { echo "[FAIL] scoring $m"; exit 1; }
  echo "$m: $(grep -E '^BLOCK (A|B)' results/score_$m.txt | tr '\n' ' ')"
done
