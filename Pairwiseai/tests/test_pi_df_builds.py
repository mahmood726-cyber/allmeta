"""predictionInterval_Standard uses t with k-1 df by default in every live Pairwise Pro build (docs/pi-audit).

The PI audit (PR #802) found app.js defaulting to df = max(1, k - 2) (IntHout 2016, superseded by the Cochrane
Handbook v6.5's k - 1) while the bundle had already been corrected. tests/pi_df_harness.cjs extracts the function from
app.js, app.min.js and each HTML build (including -optimized and pairwise-pro-v2_2_evalue (5), which the audit harness
could not load) and runs it with that build's own qt, against R's qt(0.975, k-1). Archived copies (_archive/) and the e156-submission/ record are not live builds.
"""
import json
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
OUT = json.loads(subprocess.run(['node', str(HERE / 'pi_df_harness.cjs')], capture_output=True, text=True,
                                timeout=180, encoding='utf-8', check=True).stdout)


@pytest.mark.parametrize('build', sorted(OUT))
def test_default_df_is_k_minus_1(build):
    runs = OUT[build]
    assert 'error' not in runs, runs
    for k in ('2', '3', '10', '13'):
        r = runs[k]
        assert r['df'] == int(k) - 1, (k, r)
        # The build's own qt, compared with R's qt(0.975, k-1) (Codex/agy review of #808: the harness used to
        # inject shared/ma-core.js's qt, which hid qt(.975, 9) = 2.4906 in -optimized and v2_2_evalue (5)).
        assert abs(r['q'] - r['q_page']) < 1e-12, (k, r)
        assert abs(r['q'] - r['q_ref']) <= 1e-9 * r['q_ref'], (k, r)


@pytest.mark.parametrize('build', sorted(OUT))
def test_no_interval_for_one_study(build):
    assert OUT[build]['1']['finite'] is False, OUT[build]['1']


def test_all_live_builds_checked():
    assert len(OUT) == 7
