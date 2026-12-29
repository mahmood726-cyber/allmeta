#!/usr/bin/env python3
"""Sliced R comparison runner. Synthetic inputs only (seeded). Usage:
  python validation/sweep/run_slice.py --slice smoke|engine --n 200 --seed 20261230 --out DIR
Writes DIR/inputs.json, DIR/page.json, DIR/r.json, DIR/report.json and exits 1 if any finite result differs
beyond the tolerance. Refusals (page or R gives no answer) are counted, not hidden."""
import argparse, json, math, os, random, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
METHODS = ['DL', 'REML', 'PM', 'ML', 'HE', 'HS', 'SJ', 'EB']
FIELDS = ['tau2', 'mu', 'se', 'ciLo', 'ciHi', 'Q']
SLICES = {'smoke': dict(n=10, methods=['DL', 'REML']), 'engine': dict(n=200, methods=METHODS), 'plots': dict(n=60, methods=['DL', 'REML', 'PM'], kind='plots')}
PFIELDS = ['weight', 'lo', 'hi', 'est', 'dens']

def make(n, seed):
    rnd = random.Random(seed); out = []
    for i in range(n):
        k = rnd.choice([2, 3, 4, 6, 10, 25])
        mu, tau = rnd.uniform(-1, 1), rnd.choice([0, 0.1, 0.4, 1.0])
        vi = [rnd.uniform(0.01, 0.5) for _ in range(k)]
        yi = [rnd.gauss(mu, math.sqrt(v + tau * tau)) for v in vi]
        out.append(dict(id=i, yi=yi, vi=vi))
    return out

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--slice', required=True, choices=sorted(SLICES))
    ap.add_argument('--n', type=int); ap.add_argument('--seed', type=int, default=20261230)
    ap.add_argument('--out', required=True); ap.add_argument('--tol', type=float, default=1e-6)
    ap.add_argument('--rscript', default='Rscript'); ap.add_argument('--skip-r', action='store_true')
    a = ap.parse_args(); cfg = SLICES[a.slice]; n = a.n or cfg['n']
    os.makedirs(a.out, exist_ok=True)
    data = dict(methods=cfg['methods'], datasets=make(n, a.seed))
    p = lambda f: os.path.join(a.out, f)
    json.dump(data, open(p('inputs.json'), 'w'))
    kind = cfg.get('kind', 'engine'); FIELDS_ = PFIELDS if kind == 'plots' else FIELDS
    pe = 'plots_page.cjs' if kind == 'plots' else 'page_engine.cjs'; re_ = 'plots_r.R' if kind == 'plots' else 'r_engine.R'
    subprocess.run(['node', os.path.join(ROOT, 'validation/sweep/' + pe), p('inputs.json'), p('page.json')], check=True)
    if a.skip_r: print('R skipped'); return
    subprocess.run([a.rscript, '--vanilla', os.path.join(ROOT, 'validation/sweep/' + re_), p('inputs.json'), p('r.json')], check=True)
    page, r = json.load(open(p('page.json'))), json.load(open(p('r.json')))
    cnt = dict(compared=0, agree=0, differ=0, both_refused=0, page_refused_R_answered=0, R_refused_page_answered=0)
    diffs = []
    for key, pv in page.items():
        rv = r.get(key)
        if pv is None and rv is None: cnt['both_refused'] += 1; continue
        if pv is None: cnt['page_refused_R_answered'] += 1; diffs.append((key, 'page refused')); continue
        if rv is None: cnt['R_refused_page_answered'] += 1; continue
        cnt['compared'] += 1
        bad = [f for f in FIELDS_ if not (abs(pv[f] - rv[f]) <= a.tol * max(1.0, abs(rv[f])))]
        if bad: cnt['differ'] += 1; diffs.append((key, bad))
        else: cnt['agree'] += 1
    rep = dict(slice=a.slice, seed=a.seed, n=n, tol=a.tol, counts=cnt, differences=diffs[:200])
    json.dump(rep, open(p('report.json'), 'w'), indent=1); print(json.dumps(rep['counts']))
    for key, what in diffs[:60]:
        pv, rv = page.get(key), r.get(key)
        print(key, what, {f: (pv[f], rv[f]) for f in (what if isinstance(what, list) else []) if pv and rv})
    sys.exit(1 if cnt['differ'] else 0)
main()
