"""Ratio measures (OR, RR, HR) are displayed on the natural scale by every live Pairwise Pro build (V22_SCALE_NOTE.md).

tests/scale_harness.cjs runs each build's LIVE formatEffect (last top-level declaration, as the page hoists it) on the
log-scale values of tests/v22_scale_r.json (written by tests/v22_scale_oracle.R, R 4.6.0 + metafor) and the displayed
string, parsed as a number, must equal R's natural-scale value (predict(..., transf = exp); PI with qt(.975, k-1))
within 1e-3. Datasets: demo 1 of the builds (SGLT2i CV death in HFpEF, OR, k = 2) and metafor's dat.bcg (RR, k = 13);
tau2 by REML, DL and PM; each shown as its own measure and as HR. Quantities: pooled estimate, 95% CI, 95% PI,
per-study estimate and 95% CI.

Before the fix, pairwise-pro-v2_2_evalue (5).html declared formatEffect twice; the second (a report helper with no
callers, `return value.toFixed(2)`) replaced the first for every caller, so every ratio quantity rendered through
formatEffect showed the log value (demo 1 PI "-0.98 - 0.73" instead of "0.374 - 2.079").

Planted defects (S1 remove the back-transform, S2 re-append the shadowing helper, S3 sign-flip the back-transform) are
applied in memory by the harness and each must be detected.
"""
import json
import math
import os
import subprocess
from pathlib import Path

import pytest

HERE = Path(__file__).resolve().parent
TOL = 1e-3
R = json.loads((HERE / 'v22_scale_r.json').read_text(encoding='utf-8'))
BUILDS = ['app.js', 'app.min.js', 'TruthCert-PairwisePro-v1.0-bundle.html', 'TruthCert-PairwisePro-v1.0-dist.html',
          'TruthCert-PairwisePro-v1.0-min.html', 'TruthCert-PairwisePro-v1.0-optimized.html',
          'pairwise-pro-v2_2_evalue (5).html']
V22 = 'pairwise-pro-v2_2_evalue (5).html'


def run_harness(env_extra=None):
    env = dict(os.environ, **(env_extra or {}))
    return json.loads(subprocess.run(['node', str(HERE / 'scale_harness.cjs')], capture_output=True, text=True,
                                     timeout=180, encoding='utf-8', check=True, env=env).stdout)


def num(s):
    try:
        return float(str(s).replace('−', '-'))
    except ValueError:
        return float('nan')


def mismatches(res):
    """(n_bad, n_checks, first_bad) of one build's harness output against R's natural-scale values."""
    bad, n, first = 0, 0, None
    for f, got in zip(R['fits'], res['fits']):
        assert got['dataset'] == f['dataset'] and got['method'] == f['method']
        for shown in got['shown']:
            pairs = [(shown['est'], f['est']), (shown['ci'][0], f['ci_lb']), (shown['ci'][1], f['ci_ub']),
                     (shown['pi'][0], f['pi_lb']), (shown['pi'][1], f['pi_ub'])]
            pairs += list(zip(shown['study_est'], f['study_est']))
            pairs += list(zip(shown['study_ci_lb'], f['study_ci_lb']))
            pairs += list(zip(shown['study_ci_ub'], f['study_ci_ub']))
            for s, ref in pairs:
                n += 1
                v = num(s)
                if not math.isfinite(v) or abs(v - ref) > TOL:
                    bad += 1
                    if first is None:
                        first = f"{f['dataset']} {f['method']} {shown['measure']}: shown {s!r}, R {ref:.6f}"
    return bad, n, first


# 6 fits x 2 measures x (5 + 3 x n_studies): demo1 k=2 -> 11, dat.bcg k=13 -> 44; 3 x 2 x (11 + 44) = 330
N_CHECKS = 330


@pytest.fixture(scope='module')
def harness():
    return run_harness()


@pytest.mark.parametrize('build', BUILDS)
def test_ratio_measures_displayed_on_natural_scale(harness, build):
    res = harness[build]
    assert 'error' not in res, res
    bad, n, first = mismatches(res)
    assert n == N_CHECKS
    assert bad == 0, f'{build}: {bad}/{n} displayed ratio values differ from R by > {TOL}; first: {first}'


@pytest.mark.parametrize('build', BUILDS)
def test_single_live_formatEffect(harness, build):
    assert harness[build]['n_decls'] == 1, f'{build} declares formatEffect {harness[build]["n_decls"]} times'


@pytest.mark.parametrize('plant', ['S1', 'S2', 'S3'])
@pytest.mark.parametrize('build', ['TruthCert-PairwisePro-v1.0-optimized.html', V22])
def test_planted_defect_detected(build, plant):
    res = run_harness({'ONLY': build, 'PLANT': plant, 'PLANT_BUILD': build})[build]
    assert 'error' not in res, res
    assert res['plant_applied'] is True, f'{plant} did not apply to {build}'
    bad, n, _ = mismatches(res)
    assert n == N_CHECKS
    assert bad > 0, f'{plant} on {build} not detected'
