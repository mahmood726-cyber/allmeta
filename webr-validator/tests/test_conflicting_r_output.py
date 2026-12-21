"""Malformed duplicate assignments must participate in Parse & compare (PR #1171)."""
import json
import subprocess
from pathlib import Path

import pytest

HARNESS = Path(__file__).with_name('incomplete_r_harness.cjs')
CASES = [
    {'name': f'{field}_{value}', 'append': f'{field}={value}\n'}
    for field in ['estimate', 'se', 'ci.lb', 'ci.ub', 'tau2', 'I2', 'QE', 'pi.lb', 'pi.ub']
    for value in ['0,9', '']
] + [
    {'name': f'{field}_{value}', 'append': f'{field}={value}\n'}
    for field in ['pi.lb', 'pi.ub']
    for value in ['NA', 'NaN', 'Inf', '-Inf']
]


@pytest.fixture(scope='module')
def results():
    # The existing harness generates matching values from the actual browser fit;
    # these are parser fixtures, not independent R parity evidence.
    cases = [{'name': 'full'}, {'name': 'repeated', 'append': 'QE=%QE%\n'}] + CASES
    run = subprocess.run(['node', str(HARNESS), json.dumps(cases)],
                         capture_output=True, text=True, timeout=60)
    assert run.returncode == 0, run.stderr
    return json.loads(run.stdout)


@pytest.mark.parametrize('case', [c['name'] for c in CASES])
def test_malformed_duplicate_cannot_match(results, case):
    assert results[case]['status'] == 'Mismatch', results[case]


@pytest.mark.parametrize('case', ['full', 'repeated'])
def test_complete_and_identically_repeated_values_match(results, case):
    assert results[case]['status'] == 'Match', results[case]
