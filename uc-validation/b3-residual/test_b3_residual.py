"""Gate on 11_comparison.csv (page engine vs R). Run: python -m pytest uc-validation/b3-residual -q
Fails if any row other than the documented Copas pval.rsb row disagrees, or if a group lost rows (denominator check)."""
import csv, pathlib
HERE = pathlib.Path(__file__).parent
ROWS = list(csv.DictReader(open(HERE / '11_comparison.csv')))
EXPECTED_N = {'peters_harbord': 12, 'copas_line': 56, 'copas_grid': 400, 'registry_pubbias': 57, 'pcurve_bins': 15,
              'pcurve_tests': 33, 'pcurve_puniform': 15, 'lfk': 6, 'petpeese_loo': 228, 'limit_loo': 228}
KNOWN = {'row 2 publprob 0.930: pval_rsb'}

def test_denominators():
    got = {g: sum(r['group'] == g for r in ROWS) for g in EXPECTED_N}
    assert got == EXPECTED_N

def test_only_known_disagreement():
    bad = [r['claim'] for r in ROWS if r['agree'] != 'True']
    assert bad == [c for c in bad if c in KNOWN] and len(bad) == 1, bad

def test_gate_can_fail():
    # the gate must reject a disagreement: a row whose |diff| > tol is not agree
    assert any(r['agree'] != 'True' and float(r['abs_diff']) > float(r['tol']) for r in ROWS)
