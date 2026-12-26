"""Planted defects P1-P4 of QT_FIX_PROTOCOL.md: the qt/pt comparison must detect each one.

Each mutation is applied in memory (tests/qt_harness.cjs, PLANT=...) to the extracted t-distribution source of a fixed
build; nothing on disk changes. A mutation that does not apply is a failure, never a silent pass.
P1 restores the pre-fix betainc + pt (tests/qt_prefix_source.js.txt, the original defect); P2 makes qt return the
normal quantile; P3 starts the Lentz continued fraction at f = 1 (the root cause); P4 shifts qt's df by one.
"""
import sys
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent))
from test_qt_builds import mismatches, run_harness  # noqa: E402

FIXED = ['TruthCert-PairwisePro-v1.0-optimized.html', 'pairwise-pro-v2_2_evalue (5).html']


@pytest.mark.parametrize('build', FIXED)
def test_unplanted_control_passes(build):
    res = run_harness({'ONLY': build})[build]
    assert 'error' not in res, res
    assert mismatches(res)[0] == 0


@pytest.mark.parametrize('plant', ['P1', 'P2', 'P3', 'P4'])
@pytest.mark.parametrize('build', FIXED)
def test_planted_defect_detected(build, plant):
    res = run_harness({'ONLY': build, 'PLANT': plant, 'PLANT_BUILD': build})[build]
    assert 'error' not in res, res
    assert res['plant_applied'] is True, f'{plant} did not apply to {build}'
    bad, n, worst = mismatches(res)
    assert n == 512
    assert bad > 0, f'{plant} on {build} not detected'
