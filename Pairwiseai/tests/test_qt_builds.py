"""Every live Pairwise Pro build's own Student-t qt and pt agree with R 4.6.0 (QT_FIX_PROTOCOL.md).

tests/qt_harness.cjs extracts qt, pt and the functions they call from each build (app.js, app.min.js and the five HTML
builds) and runs them on the grid of tests/qt_r460.json (written by tests/qt_reference.R): df 1..30, 50, 100;
qt at p = 0.9, 0.95, 0.975, 0.995 and pt at 12 x values; 512 checks per build, tolerance 1e-6.
-optimized and pairwise-pro-v2_2_evalue (5) returned qt(0.975, 9) = 2.4906 (R 2.262157) before the fix.
"""
import json
import math
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
TOL = 1e-6
R = json.loads((HERE / 'qt_r460.json').read_text(encoding='utf-8'))
BUILDS = ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html',
          'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-optimized.html',
          'pairwise-pro-v2_2_evalue (5).html']


def run_harness(env_extra=None):
    import os
    env = dict(os.environ, **(env_extra or {}))
    return json.loads(subprocess.run(['node', str(HERE / 'qt_harness.cjs')], capture_output=True, text=True,
                                     timeout=180, encoding='utf-8', check=True, env=env).stdout)


def mismatches(res):
    """(n_bad, n_checks, worst) of a build's harness output against the R fixture."""
    bad, n, worst = 0, 0, None
    for fn, axis in (('qt', 'p'), ('pt', 'x')):
        for i, d in enumerate(R['df']):
            for j, a in enumerate(R[axis]):
                n += 1
                got, ref = res[fn][i][j], R[fn][i][j]
                if got is None or not math.isfinite(got) or abs(got - ref) > TOL:
                    bad += 1
                    if worst is None:
                        worst = (fn, a, d, got, ref)
    return bad, n, worst


OUT = run_harness()


def test_grid_size():
    assert len(R['df']) == 32 and len(R['p']) == 4 and len(R['x']) == 12
    assert 'R version 4.6.0' in R['R']


def test_all_live_builds_checked():
    assert sorted(OUT) == sorted(BUILDS)


@pytest.mark.parametrize('build', BUILDS)
def test_qt_pt_match_r(build):
    res = OUT[build]
    assert 'error' not in res, res
    bad, n, worst = mismatches(res)
    assert n == 512
    assert bad == 0, f'{build}: {bad}/{n} outside {TOL}; first: {worst}'


@pytest.mark.parametrize('build', BUILDS)
def test_reported_values(build):
    """The two values in the defect report, by name: qt(.975, 9) = 2.262157, qt(.975, 1) = 12.7062."""
    qt = OUT[build]['qt']
    assert abs(qt[8][2] - 2.2621571627982049) < TOL
    assert abs(qt[0][2] - 12.706204736174694) < TOL
