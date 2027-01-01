#!/usr/bin/env python3
"""Compare page.json with ref.json (both {case: {key: value}}), print EVERY difference, fail on any unexplained one.

Numbers are compared by absolute difference against --tol (default 1e-6). A null/NA on one side only is a difference.
Strings/booleans must be equal. `explained.json` (optional, next to the page script) lists differences that have a
documented cause: {"case::key": "reason"}; they are printed as EXPLAINED and do not fail the job. Nothing is skipped."""
import argparse, json, math, sys

ap = argparse.ArgumentParser()
ap.add_argument('page'); ap.add_argument('ref')
ap.add_argument('--tol', type=float, default=1e-6)
ap.add_argument('--explained', default=None)
ap.add_argument('--label', default='')
ap.add_argument('--tols', default=None, help='JSON {key-regex: [abs, rel]}: per-key tolerances for iterative quantities (first match wins); the reason must be in the PR body')
ap.add_argument('--rel', type=float, default=0.0, help='also accept |d| <= rel*max(1,|ref|) (only when R itself is coarser; state why in the PR)')
a = ap.parse_args()
page, ref = json.load(open(a.page)), json.load(open(a.ref))
expl = json.load(open(a.explained)) if a.explained else {}
import re
tols = json.load(open(a.tols)) if a.tols else {}
n_ok = n_diff = n_expl = 0
maxd = 0.0
def num(x): return isinstance(x, (int, float)) and not isinstance(x, bool)
for case in sorted(set(page) | set(ref)):
    p, r = page.get(case), ref.get(case)
    if p is None or r is None:
        print(f'DIFF  {case}: present only in {"page" if r is None else "R"}'); n_diff += 1; continue
    for k in sorted(set(p) | set(r)):
        if k.endswith('__tol'): continue   # a tolerance R supplies for key k (e.g. 3 x spectral Monte Carlo SE)
        pv, rv = p.get(k), r.get(k)
        tag = f'{case}::{k}'
        if num(pv) and num(rv):
            t_abs, t_rel = a.tol, a.rel
            for pat, (ta, tr) in tols.items():
                if re.search(pat, k) or re.search(pat, tag): t_abs, t_rel = ta, tr; break
            if (k + '__tol') in r: t_abs, t_rel = r[k + '__tol'], 0.0
            d = abs(pv - rv); ok = d <= t_abs or d <= t_rel * max(1.0, abs(rv))
            if ok: maxd = max(maxd, d)
            same = ok
            msg = f'page={pv!r} R={rv!r} |d|={d:.3g}'
        else:
            same = (pv == rv) or (pv is None and rv is None)
            msg = f'page={pv!r} R={rv!r}'
        if same: n_ok += 1
        elif tag in expl: n_expl += 1; print(f'EXPLAINED {tag}: {msg} -- {expl[tag]}')
        else: n_diff += 1; print(f'DIFF  {tag}: {msg}')
print(f'{a.label} compared {n_ok + n_diff + n_expl} values: pass {n_ok}, explained {n_expl}, unexplained {n_diff}; '
      f'largest accepted |d| = {maxd:.3g}; tol = {a.tol} abs' + (f' or {a.rel} rel' if a.rel else ''))
sys.exit(1 if n_diff else 0)
