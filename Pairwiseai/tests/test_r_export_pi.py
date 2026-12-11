"""The exported R script gives the page's prediction interval: t with k - 1 df (Codex #808, #852).

metafor's predict() uses the normal quantile for a test = "z" fit, so the script's own interval contradicted the page.
"""
import math
import os
import re
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[1]
BUILDS = ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-dist.html', 'TruthCert-PairwisePro-v1.0-min.html',
          'TruthCert-PairwisePro-v1.0-optimized.html', 'pairwise-pro-v2_2_evalue (5).html']
RSCRIPT = os.environ.get('RSCRIPT') or shutil.which('Rscript')
REF = 4.302652729911275 / math.sqrt(3)      # qt(0.975, 2) / sqrt(3): yi = 0, 0, 0; vi = 1, 1, 1


def snippet(build):
    """The R lines from the fit's prediction to its first use, as the script has them."""
    s = (ROOT / build).read_text(encoding='utf-8').replace('\\n', '\n')
    assert s.count('pred <- predict(res)\n') == 1, build
    return re.search(r'pred <- predict\(res\)\n.*?(?=cat\()', s, re.S).group(0)


@pytest.mark.parametrize('build', BUILDS)
def test_export_sets_the_t_interval_before_using_it(build):
    s = snippet(build)
    assert 'qt(0.975, res$k - 1) * sqrt(res$tau2 + res$se^2)' in s and 'pred$pi.lb <-' in s and 'pred$pi.ub <-' in s


@pytest.mark.skipif(not RSCRIPT, reason='Rscript not found')
@pytest.mark.parametrize('test', ['z', 'knha'])
def test_export_matches_the_page_in_r(test, tmp_path):
    code = ('suppressPackageStartupMessages(library(metafor)); '
            f'res <- rma(yi = c(0, 0, 0), vi = c(1, 1, 1), method = "REML", test = "{test}")\n' + snippet('app.js') +
            '\ncat(sprintf("%.10f %.10f", pred$pi.lb, pred$pi.ub))')
    script = tmp_path / 'check.R'      # Rscript -e loses the quotes on Windows
    script.write_text(code, encoding='utf-8')
    r = subprocess.run([RSCRIPT, str(script)], capture_output=True, text=True, timeout=300)
    if 'there is no package called' in r.stderr:
        pytest.skip('metafor not installed')
    lo, hi = map(float, r.stdout.split()[-2:])
    half = REF if test == 'z' else 0.0      # three equal effects: the Hartung-Knapp SE is 0
    assert abs(hi - half) < 1e-8 and abs(lo + half) < 1e-8, (lo, hi)
