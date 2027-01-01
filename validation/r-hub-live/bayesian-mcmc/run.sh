#!/usr/bin/env bash
set -uo pipefail
D=validation/r-hub-live/bayesian-mcmc
node $D/page.cjs > "$OUT/bayesian-mcmc-page.json" || { echo "page side failed"; exit 2; }
Rscript --vanilla $D/ref.R > "$OUT/bayesian-mcmc-ref.json" || { echo "R side failed"; exit 2; }
python3 validation/r-hub-live/compare.py "$OUT/bayesian-mcmc-page.json" "$OUT/bayesian-mcmc-ref.json" --label bayesian-mcmc
