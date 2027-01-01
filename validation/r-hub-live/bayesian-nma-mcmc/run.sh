#!/usr/bin/env bash
set -uo pipefail
D=validation/r-hub-live/bayesian-nma-mcmc
Rscript --vanilla $D/dump-data.R || { echo "data dump failed"; exit 2; }
node $D/page.cjs > "$OUT/bayesian-nma-mcmc-page.json" || { echo "page side failed"; exit 2; }
Rscript --vanilla $D/ref.R >&2 && cp "$FRESH/ref.json" "$OUT/bayesian-nma-mcmc-ref.json" || { echo "R side failed"; exit 2; }
python3 validation/r-hub-live/compare.py "$OUT/bayesian-nma-mcmc-page.json" "$OUT/bayesian-nma-mcmc-ref.json" --label bayesian-nma-mcmc
