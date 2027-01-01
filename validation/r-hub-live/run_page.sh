#!/usr/bin/env bash
# usage: run_page.sh <page>   (from repo root). Writes $OUT/<page>-{page,ref}.json and prints every difference.
# Page dir holds page.cjs (prints the page's numbers as {case:{key:value}}) and either ref.R (prints the same shape from R)
# or ref.sh (runs R generators, writes fresh output under $FRESH, prints the flattened reference on stdout).
set -uo pipefail
P="$1"; D=validation/r-hub-live/$P; OUT="${OUT:-${RUNNER_TEMP:-/tmp}/r-hub-live}"; mkdir -p "$OUT"
export FRESH="$OUT/$P-fresh"; mkdir -p "$FRESH"
if [ -f "$D/run.sh" ]; then exec bash "$D/run.sh"; fi
if [ -f "$D/ref.sh" ]; then bash "$D/ref.sh" > "$OUT/$P-ref.json"; else Rscript --vanilla "$D/ref.R" > "$OUT/$P-ref.json"; fi \
  || { echo "R side failed"; exit 2; }
node "$D/page.cjs" > "$OUT/$P-page.json" || { echo "page side failed"; exit 2; }
ARGS=(); [ -f "$D/explained.json" ] && ARGS+=(--explained "$D/explained.json")
[ -f "$D/tols.json" ] && ARGS+=(--tols "$D/tols.json")
[ -f "$D/tol" ] && ARGS+=($(cat "$D/tol"))
python3 validation/r-hub-live/compare.py "$OUT/$P-page.json" "$OUT/$P-ref.json" --label "$P" "${ARGS[@]}"
