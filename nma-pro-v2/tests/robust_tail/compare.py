"""Compares page_robust.cjs output with irls_reference.R output at 1e-6 absolute; prints every difference and fails
on any above tolerance. usage: compare.py page.json r.json"""
import json, sys
TOL = 1e-6
page = json.load(open(sys.argv[1])); r = json.load(open(sys.argv[2]))
bad = n = 0; worst = 0.0
print('%-28s %-8s %-10s %14s %14s %10s' % ('network', 'feature', 'estimand', 'page', 'R', 'abs diff'))
for nid, rv in r.items():
    pv = page[nid]
    rows = [('tau2', '', pv['tau2'], rv['tau2'])]
    for e in rv['effects']:
        t = e['t']; rows += [('estimate', t, pv['effects'][t]['estimate'], e['estimate']), ('se', t, pv['effects'][t]['se'], e['se'])]
    for feat, t, a, b in rows:
        d = abs(a - b); n += 1; worst = max(worst, d); ok = d <= TOL; bad += (not ok)
        print('%-28s %-8s %-10s %14.9f %14.9f %10.2e %s' % (nid, feat, t, a, b, d, '' if ok else 'FAIL'))
print('\n%d comparisons, %d above %.0e, worst abs diff %.3e' % (n, bad, TOL, worst))
sys.exit(1 if bad else 0)
