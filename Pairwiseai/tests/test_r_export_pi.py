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


def snippet(build):
    """The R lines of the script's section 2.2 (prediction interval), up to their first use."""
    s = (ROOT / build).read_text(encoding='utf-8').replace('\\n', '\n')
    assert s.count('# --- 2.2 Prediction interval ---\n') == 1, build
    return re.search(r'# --- 2\.2 Prediction interval ---\n(.*?)(?=cat\()', s, re.S).group(1)


# Two forms give the page's interval: predict(res) with its limits reset to t_{k-1} (main), or the limits computed
# from a test = "z" refit, which has the unadjusted SE (the form every build writes since #906 made all builds'
# exports the bundle's; tests/test_bias_metafor.py). Either way the limits use qt(0.975, k - 1), never predict()'s own.
@pytest.mark.parametrize('build', BUILDS)
def test_export_sets_the_t_interval_before_using_it(build):
    s = snippet(build)
    main_form = 'qt(0.975, res$k - 1) * sqrt(res$tau2 + 1 / sum(1 / (res$vi + res$tau2)))' in s and 'pred$pi.lb <-' in s and 'pred$pi.ub <-' in s
    refit_form = ('res_z <- update(res, test = "z")' in s and 'pi_crit <- qt(0.975, df = res$k - 1)' in s
                  and 'pi_crit * sqrt(res_z$tau2 + res_z$se^2)' in s and 'pred <- predict(res)' not in s)
    assert main_form or refit_form, s


# The page's PI is mu +/- t_{k-1} * sqrt(tau2 + SE^2) with the UNADJUSTED random-effects SE, also when
# Hartung-Knapp is on (predictionInterval_Standard is given the pooled SE, not the HKSJ one). Codex round on
# #852 @5076cf75: the export used res$se, the Knapp-Hartung SE under test = "knha", so its PI was too narrow.
# Unequal effects make the two SEs differ: yi 0.1, 0.2, 0.3, vi 0.04 each; REML tau2 = 0 (Q = 0.5 < 2), so the
# page's PI is 0.2 +/- qt(0.975, 2) * sqrt(0.04 / 3) = [-0.296827542350, 0.696827542350] for both tests.
PAGE_HALF = 4.302652729911275 * math.sqrt(0.04 / 3)


@pytest.mark.skipif(not RSCRIPT, reason='Rscript not found')
@pytest.mark.parametrize('build', BUILDS)
@pytest.mark.parametrize('test', ['z', 'knha'])
def test_export_matches_the_page_in_r(test, build, tmp_path):
    code = ('suppressPackageStartupMessages(library(metafor)); '
            f'res <- rma(yi = c(0.1, 0.2, 0.3), vi = c(0.04, 0.04, 0.04), method = "REML", test = "{test}")\n' +
            snippet(build) + '\ncat(sprintf("%.12f %.12f", pred$pi.lb, pred$pi.ub))')
    script = tmp_path / 'check.R'      # Rscript -e loses the quotes on Windows
    script.write_text(code, encoding='utf-8')
    r = subprocess.run([RSCRIPT, str(script)], capture_output=True, text=True, timeout=300)
    if 'there is no package called' in r.stderr:
        pytest.skip('metafor not installed')
    lo, hi = map(float, r.stdout.split()[-2:])
    assert abs(lo - (0.2 - PAGE_HALF)) < 1e-9 and abs(hi - (0.2 + PAGE_HALF)) < 1e-9, (test, lo, hi)
