#!/usr/bin/env python3
"""Sliced R comparison runner. Synthetic inputs only (seeded). Usage:
  python validation/sweep/run_slice.py --slice smoke|engine --n 200 --seed 20261230 --out DIR
Writes DIR/inputs.json, DIR/page.json, DIR/r.json, DIR/report.json and exits 1 if any finite result differs
beyond the tolerance, the page refuses data R answers, or nothing was compared. R refusals are counted, not hidden.
The ML and REML likelihood of tau2 can have two peaks. Where page and R stop at different ones and the page's likelihood
is the higher, the page is not at fault: counted as page_higher_likelihood and listed, not failed."""
import argparse, json, math, os, random, subprocess, sys
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
METHODS = ['DL', 'REML', 'PM', 'ML', 'HE', 'HS', 'SJ', 'EB']
FIELDS = ['tau2', 'mu', 'se', 'ciLo', 'ciHi', 'Q']
SLICES = {'smoke': dict(n=10, methods=['DL', 'REML']), 'engine': dict(n=200, methods=METHODS), 'edge': dict(n=0, methods=['DL', 'REML', 'PM', 'HE', 'SJ', 'EB'], edge=True), 'plots': dict(n=60, methods=['DL', 'REML', 'PM'], kind='plots')}
PFIELDS = ['weight', 'lo', 'hi', 'est', 'dens']

def make_edge():
    # The coverage runs' input classes, as synthetic data (one study, two studies, tiny and huge variances, identical
    # studies, mixed signs, one dominant weight, large k, all equal effects, zero effects).
    c = lambda yi, vi: dict(yi=yi, vi=vi)
    cases = [c([0.3], [0.04]), c([0.3, 0.5], [0.04, 0.09]), c([0.1, 0.4, 0.2], [1e-10, 2e-10, 1.5e-10]),
             c([0.1, 0.4, 0.2], [1e8, 2e8, 1.5e8]), c([0.25] * 5, [0.04] * 5), c([0.25] * 5, [0.01, 0.02, 0.03, 0.04, 0.05]),
             c([-1.2, 0.9, -0.4, 1.1], [0.05, 0.04, 0.06, 0.05]), c([0.2, 0.3, 0.25, 0.28], [1e-6, 1.0, 1.0, 1.0]),
             c([0.0, 0.0, 0.0], [0.1, 0.2, 0.3]), c([1e-9, -1e-9, 2e-9], [0.01, 0.02, 0.03]),
             c([0.1 * (i % 7) - 0.3 for i in range(200)], [0.02 + 0.001 * (i % 11) for i in range(200)]),
             c([5.0, 5.1, 4.9, 5.05], [0.001, 0.001, 0.001, 0.001]), c([0.3, 0.3000001], [0.04, 0.04])]
    for i, d in enumerate(cases): d['id'] = i
    return cases

def make(n, seed):
    rnd = random.Random(seed); out = []
    for i in range(n):
        k = rnd.choice([2, 3, 4, 6, 10, 25])
        mu, tau = rnd.uniform(-1, 1), rnd.choice([0, 0.1, 0.4, 1.0])
        vi = [rnd.uniform(0.01, 0.5) for _ in range(k)]
        yi = [rnd.gauss(mu, math.sqrt(v + tau * tau)) for v in vi]
        out.append(dict(id=i, yi=yi, vi=vi))
    return out

def loglik(d, tau2, reml):
    s = [v + tau2 for v in d['vi']]; w = [1 / x for x in s]; W = sum(w)
    mu = sum(a * y for a, y in zip(w, d['yi'])) / W
    ll = -0.5 * sum(math.log(x) for x in s) - 0.5 * sum(a * (y - mu) ** 2 for a, y in zip(w, d['yi']))
    return (ll - 0.5 * math.log(W) if reml else ll), mu

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--slice', required=True, choices=sorted(SLICES))
    ap.add_argument('--n', type=int); ap.add_argument('--seed', type=int, default=20261230)
    ap.add_argument('--out', required=True); ap.add_argument('--tol', type=float, default=1e-6)
    ap.add_argument('--rscript', default='Rscript'); ap.add_argument('--skip-r', action='store_true')
    a = ap.parse_args(); cfg = SLICES[a.slice]; n = a.n or cfg['n']
    os.makedirs(a.out, exist_ok=True)
    data = dict(methods=cfg['methods'], datasets=make_edge() if cfg.get('edge') else make(n, a.seed))
    p = lambda f: os.path.join(a.out, f)
    json.dump(data, open(p('inputs.json'), 'w'))
    kind = cfg.get('kind', 'engine'); FIELDS_ = PFIELDS if kind == 'plots' else FIELDS
    pe = 'plots_page.cjs' if kind == 'plots' else 'page_engine.cjs'; re_ = 'plots_r.R' if kind == 'plots' else 'r_engine.R'
    subprocess.run(['node', os.path.join(ROOT, 'validation/sweep/' + pe), p('inputs.json'), p('page.json')], check=True)
    if a.skip_r: print('R skipped'); return
    subprocess.run([a.rscript, '--vanilla', os.path.join(ROOT, 'validation/sweep/' + re_), p('inputs.json'), p('r.json')], check=True)
    page, r = json.load(open(p('page.json'))), json.load(open(p('r.json')))
    cnt = dict(compared=0, agree=0, differ=0, both_refused=0, page_refused_R_answered=0, R_refused_page_answered=0, page_higher_likelihood=0)
    diffs, higher = [], []; byid = {str(d["id"]): d for d in data["datasets"]}
    num = lambda v: isinstance(v, (int, float)) and math.isfinite(v)
    for key, pv in page.items():
        rv = r.get(key)
        if pv is None and rv is None: cnt['both_refused'] += 1; continue
        if pv is None: cnt['page_refused_R_answered'] += 1; diffs.append((key, 'page refused')); continue
        if rv is None: cnt['R_refused_page_answered'] += 1; continue
        cnt['compared'] += 1
        bad = [f for f in FIELDS_ if not (num(pv[f]) and num(rv[f]) and abs(pv[f] - rv[f]) <= a.tol * max(1.0, abs(rv[f])))]
        i, m, _ = key.split('|')
        if 'tau2' in bad and 'Q' not in bad and m in ('ML', 'REML') and all(num(pv[f]) for f in FIELDS) and num(rv['tau2']) and pv['tau2'] >= 0:
            (lp, mu), (lr, _) = loglik(byid[i], pv['tau2'], m == 'REML'), loglik(byid[i], rv['tau2'], m == 'REML')
            if lp > lr + 1e-6 and abs(pv['mu'] - mu) <= a.tol: cnt['page_higher_likelihood'] += 1; higher.append(dict(key=key, page_tau2=pv['tau2'], r_tau2=rv['tau2'], page_loglik=lp, r_loglik=lr)); continue
        if bad: cnt['differ'] += 1; diffs.append((key, bad))
        else: cnt['agree'] += 1
    rep = dict(slice=a.slice, seed=a.seed, n=n, tol=a.tol, counts=cnt, differences=diffs[:200], page_higher_likelihood=higher)
    json.dump(rep, open(p('report.json'), 'w'), indent=1); print(json.dumps(rep['counts']))
    for key, what in diffs[:60]:
        pv, rv = page.get(key), r.get(key)
        print(key, what, {f: (pv[f], rv[f]) for f in (what if isinstance(what, list) else []) if pv and rv})
    sys.exit(1 if cnt['differ'] or cnt['page_refused_R_answered'] or not cnt['compared'] else 0)
main()
