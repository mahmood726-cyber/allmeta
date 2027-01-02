#!/usr/bin/env bash
# Usage: scripts/redirect_old_pairwise.sh SITE_DIR
# Six older copies of the Pairwise Pro page stay in git, because tests read them, but they still give wrong numbers
# (Peters test on the BCG trials: p 0.014, R gives 0.200). In the deployed site each becomes a short page that
# sends people to the current one. pages.yml runs this on _site; the files in git are not changed.
set -euo pipefail
dir="$1/Pairwiseai"
now='TruthCert-PairwisePro-v1.0-bundle.html'
[ -s "$dir/$now" ] || { echo "missing: $dir/$now" >&2; exit 1; }
for old in TruthCert-PairwisePro-v1.0-{min,dist,fast,optimized}.html 'pairwise-pro-v2_2_evalue (5).html' test_advanced.html; do
  cat > "$dir/$old" <<EOF
<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<meta http-equiv="refresh" content="0; url=./$now">
<link rel="canonical" href="./$now">
<title>Pairwise Pro has moved</title>
</head>
<body>
<main>
<h1>Pairwise Pro has moved</h1>
<p>This older copy is no longer kept up to date. <a href="./$now">Open the current page</a>.</p>
</main>
</body>
</html>
EOF
done
