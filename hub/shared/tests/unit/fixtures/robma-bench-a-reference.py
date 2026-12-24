#!/usr/bin/env python3
"""Independent reference for the robma-bench-a-* unit tests (lane A of the allmeta vs RoBMA 5.0.0 benchmark).

R/metafor could not be installed in the audit container, so every number is a direct calculation in numpy
(float64), written for this audit and sharing no code with the pages:
  * mixed-effects meta-regression by GLS on the design matrix exactly as given (NO centring or scaling):
      beta = (X'WX)^-1 X'Wy, W = diag(1/(v + tau2)), vb = (X'WX)^-1 (times RSS/(k-p) for knha, floored at 1 for adhoc)
  * tau2: DL = (y'Py - (k-p)) / tr(P) with P at tau2 = 0; PM = root of RSS(tau2) = k - p (bisection);
          REML / ML = maximum of the (restricted) log-likelihood over tau2 >= 0 (4000-point log grid, then
          golden-section search; agrees with metafor to about 1e-8, so tests compare REML/ML at 1e-6)
  * cell means of a factor = the same GLS on the no-intercept indicator design (one column per level)
  * WLS / OLS regressions (PET, PEESE, Egger, radial) by the normal equations with an explicit intercept column
Sanity check of this file: dat.bcg, mods = ~ ablat, REML gives tau2 0.07635, b = 0.25147, -0.02910 (metafor's values).
Data: simulated once with numpy default_rng(20261224) (see `simulate`), rounded, and stored in the JSON.
Run:  python3 robma-bench-a-reference.py > robma-bench-a-reference.json
"""
import json
from math import sqrt
import numpy as np

def r(a, n=4): return [round(float(x), n) for x in a]
def simulate():
    rng = np.random.default_rng(20261224); D = {}
    k = 12; x = rng.normal(5, 1, k); se = rng.uniform(0.08, 0.4, k); y = 0.2 + 0.3 * x + rng.normal(0, 0.15, k) + rng.normal(0, se)
    D['A'] = dict(y=r(y), se=r(se), x=r(x, 3))                      # moderator ~ 5 +/- 1, true intercept 0.2, slope 0.3
    k = 11; yr = rng.integers(1998, 2022, k).astype(float); se = rng.uniform(0.1, 0.35, k); y = -0.4 - 0.02 * (yr - 2010) + rng.normal(0, 0.1, k) + rng.normal(0, se)
    D['B'] = dict(y=r(y), se=r(se), x=[float(v) for v in yr])        # calendar year
    k = 11; x1 = rng.normal(5, 1, k); x2 = rng.uniform(1995, 2020, k).round(); g = ['ctl'] * 6 + ['low'] * 3 + ['high'] * 2
    ge = {'ctl': 0, 'low': 0.3, 'high': -0.5}; se = rng.uniform(0.1, 0.3, k)
    y = 0.1 + 0.2 * x1 - 0.01 * (x2 - 2000) + np.array([ge[a] for a in g]) + rng.normal(0, 0.12, k) + rng.normal(0, se)
    D['C'] = dict(y=r(y), se=r(se), x1=r(x1, 3), x2=[float(v) for v in x2], g=g)   # two moderators + unbalanced 3-level factor
    k = 9; se = rng.uniform(0.1, 0.3, k); g2 = ['A'] * 7 + ['B'] * 2; g3 = ['A'] * 5 + ['B'] * 3 + ['C']
    y = np.array([0.5] * 7 + [-0.2] * 2) + rng.normal(0, 0.2, k) + rng.normal(0, se)
    D['D'] = dict(y=r(y), se=r(se), g2=g2, g3=g3)                    # unbalanced 2-level factor; 3-level with a one-study level
    k = 4; x = np.array([4.1, 5.3, 5.9, 6.4]); se = np.array([0.2, 0.15, 0.3, 0.25]); y = 0.2 + 0.3 * x + rng.normal(0, se)
    D['E'] = dict(y=r(y), se=r(se), x=r(x, 3))                       # k just above the number of coefficients
    return D

def gls(y, v, X, t2):
    w = 1 / (v + t2); A = (X.T * w) @ X; Ai = np.linalg.inv(A); b = Ai @ ((X.T * w) @ y); e = y - X @ b
    return b, Ai, float((w * e * e).sum())
def Pmat(v, X):
    w = 1 / v; W = np.diag(w); return W - W @ X @ np.linalg.inv((X.T * w) @ X) @ X.T @ W
def tau2(y, v, X, method):
    k, p = X.shape
    if method == 'DL':
        P = Pmat(v, X); return max(0.0, (float(y @ P @ y) - (k - p)) / np.trace(P))
    if method == 'PM':
        f = lambda t: gls(y, v, X, t)[2] - (k - p)
        if f(0) <= 0: return 0.0
        lo, hi = 0.0, 1.0
        while f(hi) > 0: hi *= 2
        for _ in range(300):
            m = (lo + hi) / 2
            if f(m) > 0: lo = m
            else: hi = m
        return (lo + hi) / 2
    def ll(t):
        b, Ai, rss = gls(y, v, X, t); l = -0.5 * np.log(v + t).sum() - 0.5 * rss
        return l + (0.5 * np.linalg.slogdet(Ai)[1] if method == 'REML' else 0)
    grid = np.concatenate([[0.0], np.logspace(-10, np.log10(100 * (np.var(y) + v.max())), 4000)])
    i = int(np.array([ll(t) for t in grid]).argmax()); lo, hi = grid[max(i - 1, 0)], grid[min(i + 1, len(grid) - 1)]; g = (sqrt(5) - 1) / 2
    for _ in range(200):
        c = hi - g * (hi - lo); d = lo + g * (hi - lo)
        if ll(c) > ll(d): hi = d
        else: lo = c
    t = (lo + hi) / 2
    return 0.0 if ll(0) >= ll(t) else t
def fit(y, v, X, method, test='z'):
    y = np.asarray(y, float); v = np.asarray(v, float); X = np.asarray(X, float); k, p = X.shape
    t2 = tau2(y, v, X, method); b, Ai, rss = gls(y, v, X, t2); s2 = 1.0
    if test in ('knha', 'adhoc'): s2 = rss / (k - p)
    if test == 'adhoc': s2 = max(1.0, s2)
    return dict(tau2=t2, beta=b.tolist(), se=np.sqrt(np.diag(Ai) * s2).tolist(), vb=(Ai * s2), QE=gls(y, v, X, 0)[2])
def wls(X, y, w):
    Ai = np.linalg.inv((X.T * w) @ X); b = Ai @ ((X.T * w) @ y); e = y - X @ b; s2 = (w * e * e).sum() / (len(y) - X.shape[1])
    return b.tolist(), np.sqrt(np.diag(Ai) * s2).tolist(), Ai
def pub(o): return {k: v for k, v in o.items() if k != 'vb'}

D = simulate(); R = {}
one = lambda n: np.ones(n)
for id_ in 'ABE':
    d = D[id_]; y = np.array(d['y']); v = np.array(d['se']) ** 2; x = np.array(d['x']); X = np.column_stack([one(len(y)), x])
    for m, t in [('REML', 'z'), ('REML', 'knha'), ('ML', 'z'), ('DL', 'z'), ('PM', 'adhoc')]:
        f = fit(y, v, X, m, t); b = np.array(f['beta']); o = pub(f)
        o['pred'] = [dict(x=float(x0), pred=float(np.array([1, x0]) @ b), se=float(np.sqrt(np.array([1, x0]) @ f['vb'] @ np.array([1, x0])))) for x0 in (0.0, float(x.mean()), float(x[0]))]
        R[f'metareg|{id_}|{m}|{t}'] = o
C = D['C']; y = np.array(C['y']); v = np.array(C['se']) ** 2; k = len(y); g = np.array(C['g']); lev = ['ctl', 'high', 'low']
ind = lambda gg, L: [(gg == l).astype(float) for l in L]
x1 = np.array(C['x1']); x2 = np.array(C['x2'])
for m, t in [('REML', 'z'), ('DL', 'knha')]:
    R[f'full|C|{m}|{t}'] = pub(fit(y, v, np.column_stack([one(k), x1, x2] + ind(g, lev[1:])), m, t))     # intrcpt, x1, x2, ghigh, glow
    R[f'cell|C|{m}|{t}'] = pub(fit(y, v, np.column_stack(ind(g, lev)), m, t))                              # one mean per level
R['ml|C|x1+x2'] = pub(fit(y, v, np.column_stack([one(k), x1, x2]), 'ML'))
f = fit(y, v, np.column_stack([one(k), x1, x2, x1 * x2]), 'ML'); b = np.array(f['beta']); o = pub(f)
lo, hi, m2 = float(x1.min()), float(x1.max()), float(x2.mean())
o['plot'] = dict(x2_held=m2, at=[dict(x1=xx, pred=float(np.array([1, xx, m2, xx * m2]) @ b), se=float(np.sqrt(np.array([1, xx, m2, xx * m2]) @ f['vb'] @ np.array([1, xx, m2, xx * m2])))) for xx in (lo, hi)])
R['ml|C|x1*x2'] = o
Dd = D['D']; y = np.array(Dd['y']); v = np.array(Dd['se']) ** 2; k = len(y)
for gk in ('g2', 'g3'):
    g = np.array(Dd[gk]); L = sorted(set(Dd[gk]))
    for m, t in [('REML', 'z'), ('DL', 'z'), ('DL', 'knha'), ('PM', 'z')]:
        c = fit(y, v, np.column_stack(ind(g, L)), m, t); o = pub(c); o['levels'] = L
        i = fit(y, v, np.column_stack([one(k)] + ind(g, L[1:])), m, t); bi = np.array(i['beta'])
        o['QM'] = float(bi[1:] @ np.linalg.inv(i['vb'][1:, 1:]) @ bi[1:]) / ((len(L) - 1) if t == 'knha' else 1)   # test of coefficients 2..G (F for knha)
        o['treatment_beta'] = i['beta']
        R[f'cell|D{gk}|{m}|{t}'] = o
    sep = {}
    for m in ('DL', 'PM'):
        rows = []
        for l in L:
            yy = y[g == l]; vv = v[g == l]; t2 = tau2(yy, vv, np.ones((len(yy), 1)), m) if len(yy) > 1 else 0.0; w = 1 / (vv + t2)
            rows.append(dict(level=l, k=int(len(yy)), tau2=t2, est=float((w * yy).sum() / w.sum()), se=float(sqrt(1 / w.sum()))))
        e = np.array([q['est'] for q in rows]); s = np.array([q['se'] for q in rows]); w = 1 / s ** 2; M = (w * e).sum() / w.sum()
        sep[m] = dict(groups=rows, Q_between=float((w * (e - M) ** 2).sum()), df=len(L) - 1)
    R[f'separate|D{gk}'] = sep
for id_ in 'AB':
    d = D[id_]; y = np.array(d['y']); se = np.array(d['se']); v = se ** 2; k = len(y); w = 1 / v
    b, s, _ = wls(np.column_stack([one(k), se]), y, w); R[f'pet|{id_}'] = dict(b=b, se=s)
    b, s, _ = wls(np.column_stack([one(k), v]), y, w); R[f'peese|{id_}'] = dict(b=b, se=s)
    b, s, _ = wls(np.column_stack([one(k), 1 / se]), y / se, one(k)); R[f'egger|{id_}'] = dict(intercept=b[0], slope=b[1], se=s)   # OLS of y/se on 1/se
    R[f'regtest|{id_}|rma|sei|REML|z'] = pub(fit(y, v, np.column_stack([one(k), se]), 'REML'))
    R[f'regtest|{id_}|rma|vi|DL|knha'] = pub(fit(y, v, np.column_stack([one(k), v]), 'DL', 'knha'))
    t2 = tau2(y, v, np.ones((k, 1)), 'DL'); tau = sqrt(t2); st = np.sqrt(v + t2); X = np.column_stack([one(k), 1 / st])
    b, _, Ai = wls(X, y / st, one(k))                                 # radial regression at the DL tau2: alpha = b[0], beta = b[1]
    R[f'limit|{id_}'] = dict(tau2=t2, alpha=b[0], beta=b[1], beta0=b[1] + tau * b[0], se_beta0=float(sqrt(Ai[1, 1] + t2 * Ai[0, 0] + 2 * tau * Ai[0, 1])))
print(json.dumps(dict(_how='numpy GLS / WLS on the uncentred design; see robma-bench-a-reference.py', data=D, ref=R), indent=1))
