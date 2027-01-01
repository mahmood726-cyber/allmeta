#!/usr/bin/env bash
# Regenerate the median-to-mean R oracles with the installed metafor (no committed R output is read), then flatten.
set -euo pipefail
T=median-to-mean/tests/fixtures
( cd "$FRESH" && Rscript --vanilla "$OLDPWD/$T/fivenum-methods-oracle.R" >&2 )
Rscript --vanilla "$T/fivenum-oracle.R" > "$FRESH/fivenum-oracle.json"
Rscript --vanilla -e 'cat(sprintf("R %s metafor %s\n", getRversion(), packageVersion("metafor")))' >&2
node validation/r-hub-live/median-to-mean/flatten.cjs
