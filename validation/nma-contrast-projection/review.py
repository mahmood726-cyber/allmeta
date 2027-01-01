"""Independent adversarial oracle. Invented inputs, no production imports/network.

Run with python -I. Dense full-row Moore-Penrose projection and explicit Z;
the JS implementation instead factors reduced study covariance matrices.
"""
import argparse
import csv
import itertools
import json
from pathlib import Path
import subprocess
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent.parent
SCRATCH = ROOT / '.codex-scratch' / 'csp-independent-v2'
SEED = 260421994


def study(name, arms, effects, variances=None, covariance=None):
    """Generate every pair from independent invented arm means, or reduced C."""
    pairs = list(itertools.combinations(range(len(arms)), 2))
    D = np.zeros((len(pairs), len(arms)))
    for r, (a, b) in enumerate(pairs):
        D[r, a], D[r, b] = -1, 1
    C = D @ np.diag(variances) @ D.T if covariance is None else D[:, 1:] @ np.array(covariance) @ D[:, 1:].T
    y = D @ effects
    rows = [dict(study=name, t1=arms[a], t2=arms[b], est=float(y[i]), se=float(np.sqrt(C[i, i]))) for i, (a, b) in enumerate(pairs)]
    return rows, C.tolist()


def network(name, specs, tau=None):
    rows, cov = [], {}
    for spec in specs:
        rs, C = study(*spec)
        rows.extend(rs)
        cov[rs[0]['study']] = C
    opts = {'covariances': cov}
    if tau is not None:
        opts.update(model='re', tau2=tau)
    return dict(name=name, rows=rows, options=opts)


def fixtures():
    tri = ('tri', ['A', 'B', 'C'], [.2, -.4, 1.1], [.3, .8, 1.7])
    four = ('quad', ['A', 'B', 'C', 'D'], [0, 1.2, -.8, .5], [.7, .2, 1.3, .6])
    five = ('five', list('ABCDE'), [.1, .4, -.6, 1.7, .9], [.2, .4, .8, 1.6, 3.2])
    return [
        network('review_three', [tri, ('bc', list('BC'), [0, .8], [.4, .6]), ('ac', list('AC'), [0, -.3], [.2, .5])]),
        network('review_four', [four, ('ad', list('AD'), [0, 1.8], [.4, .7]), ('bd', list('BD'), [0, -.5], [.8, .2])]),
        network('review_five', [five, ('be', list('BE'), [0, .2], [.6, .3]), ('cd', list('CD'), [0, 1.1], [.8, .2])]),
        network('review_repeat_design', [four, ('quad2', list('ABCD'), [0, -.1, 1.4, .7], [.4, .9, .3, .8]), ('ac', list('AC'), [0, .2], [.5, .4])]),
        network('review_shared_pair', [tri, ('ab1', list('AB'), [0, 1.3], [.15, .25]), ('ab2', list('AB'), [0, -.7], [.5, .7])]),
        network('review_multiarm_star', [tri, ('ade', list('ADE'), [0, .3, -.8], [.6, 1.1, .4]), ('afgh', list('AFGH'), [0, 1.1, .2, -.9], [.7, .4, .5, .8])]),
        network('review_tree', [('ab', list('AB'), [0, .4], [.2, .6]), ('bc', list('BC'), [0, -.8], [.7, .3]), ('bd', list('BD'), [0, 1.7], [.4, .5]), ('de', list('DE'), [0, -.2], [.9, .2]), ('bc2', list('BC'), [0, .1], [.3, .8])]),
        network('review_inconsistent_loop', [('ab', list('AB'), [0, 1.1], [.2, .3]), ('bc', list('BC'), [0, 1.3], [.4, .2]), ('ac', list('AC'), [0, -2.2], [.3, .8]), ('ac2', list('AC'), [0, -1.8], [.2, .6])]),
        network('review_re_multiarm', [five, tri, ('de', list('DE'), [0, -1.2], [.3, .9])], tau=.63),
        network('review_two', [('xy1', ['__proto__', 'constructor'], [0, -.7], [.2, .1]), ('xy2', ['__proto__', 'constructor'], [0, 1.3], [.3, .6]), ('xy3', ['__proto__', 'constructor'], [0, .4], [.7, .8])]),
    ]


def oracle(f):
    rows, opts = f['rows'], f['options']
    labels = sorted({r[k] for r in rows for k in ('t1', 't2')})
    D = np.array([[int(r['t2'] == t) - int(r['t1'] == t) for t in labels] for r in rows], dtype=float)
    # An orthonormal sum-zero treatment basis, unrelated to the production reference basis.
    B = np.linalg.svd(np.ones((1, len(labels))), full_matrices=True)[2][1:].T
    X = D @ B
    y = np.array([r['est'] for r in rows])
    V = np.zeros((len(rows), len(rows)))
    designs, blocks = {}, []
    for sid, cv in opts['covariances'].items():
        ix = [i for i, r in enumerate(rows) if r['study'] == sid]
        arms = tuple(t for t in labels if any(D[i, labels.index(t)] != 0 for i in ix))
        designs.setdefault(arms, len(designs))
        V[np.ix_(ix, ix)] = cv
        if 'tau2' in opts:
            V[np.ix_(ix, ix)] += opts['tau2'] / 2 * (D[ix] @ D[ix].T)
        blocks.append((sid, ix, arms))
    Zparts = []
    for arms in designs:
        z = np.zeros((len(rows), len(arms)-1))
        for _, ix, blockarms in blocks:
            if blockarms == arms:
                z[ix] = D[np.ix_(ix, [labels.index(t) for t in arms[1:]])]
        Zparts.append(z)
    Z = np.hstack(Zparts)
    W = np.linalg.pinv(V, rcond=1e-13, hermitian=True)
    cov = np.linalg.inv(X.T @ W @ X)
    P = B @ cov @ X.T @ W
    theta = P @ y
    fit = D @ theta
    designfit = Z @ np.linalg.solve(Z.T @ W @ Z, Z.T @ W @ y)
    residuals = [y-fit, y-designfit, designfit-fit]
    q = [float(r @ W @ r) for r in residuals]
    rank = int(np.linalg.matrix_rank(V, tol=np.linalg.norm(V, 2)*1e-13))
    df = [rank-len(labels)+1, rank-Z.shape[1], Z.shape[1]-len(labels)+1]
    targets = []
    for a, b in itertools.combinations(labels, 2):
        d = np.array([int(t == b)-int(t == a) for t in labels])
        p = d @ P
        balances = [(sid, -D[ix].T @ p[ix]) for sid, ix, _ in blocks]
        wd = sum(min(max(0., bal[labels.index(a)]), max(0., -bal[labels.index(b)])) for _, bal in balances)
        targets.append(dict(a=a, b=b, est=float(p @ y), variance=float(d @ B @ cov @ B.T @ d), coefficients=p.tolist(), wDirect=float(wd), contributions=[float(p[ix] @ y[ix]) for _, ix, _ in blocks]))
    return dict(Q=q, df=df, rankV=rank, pD=Z.shape[1], targets=targets)


def random_network(rng, kind, index):
    labels = list('ABCDEF')
    specs = []
    for j in range(8):
        arms = list('ABC') if j == 0 else (['A', labels[j-2]] if 4 <= j <= 7 else sorted(rng.choice(labels, int(rng.integers(2, 6)), replace=False)))
        effects = rng.normal(size=len(arms)).tolist()
        variances = np.exp(rng.uniform(-1.8, 1.8, len(arms))).tolist()
        if kind in ('arm', 'published', 'rounded', 're', 'ties') or len(arms) == 2:
            if kind == 'ties':
                variances = [1.] * len(arms)
            specs.append((f's{j}', arms, effects, variances))
        else:
            # Correlated adjusted contrasts: coherent SPD but not independent arms.
            m = len(arms)-1
            G = rng.normal(size=(m, m))
            C = G @ G.T + .2 * np.eye(m)
            if kind == 'positive':
                G = np.abs(G)
                C = G @ G.T + .2 * np.eye(m)
            specs.append((f's{j}', arms, effects, None, C.tolist()))
    f = network(f'{kind}_{index}', specs, tau=.47 if kind == 're' else None)
    if kind in ('published', 'rounded'):
        if kind == 'rounded':
            for r in f['rows']:
                r['se'] = round(r['se'], 3)
        # Reconstruct covariance from all pair variances, not from arm variances.
        for sid, cv in list(f['options']['covariances'].items()):
            rs = [r for r in f['rows'] if r['study'] == sid]
            arms = sorted({r[k] for r in rs for k in ('t1','t2')})
            S = np.zeros((len(arms), len(arms)))
            for r in rs:
                a,b = arms.index(r['t1']),arms.index(r['t2'])
                S[a,b] = S[b,a] = r['se']**2
            C = (S[0,1:,None] + S[None,0,1:] - S[1:,1:])/2
            A = np.array([[int(r['t2']==t)-int(r['t1']==t) for t in arms[1:]] for r in rs])
            f['options']['covariances'][sid] = (A@C@A.T).tolist()
    return f


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--rscript')
    args = ap.parse_args()
    SCRATCH.mkdir(parents=True, exist_ok=True)
    fs = fixtures()
    data = {'seed':SEED, 'fixtures':[dict(**f, expected=oracle(f)) for f in fs]}
    (HERE/'review-reference.json').write_text(json.dumps(data, indent=2, allow_nan=False)+'\n', encoding='utf-8')
    rng = np.random.default_rng(SEED)
    sweep = [random_network(rng, kind, i) for kind in ('arm','published','re','positive','general','ties','rounded') for i in range(100)]
    (SCRATCH/'sweep.json').write_text(json.dumps(sweep, allow_nan=False), encoding='utf-8')
    # Installed netmeta is an independent comparator; do not run the old oracle.
    old = json.loads((HERE/'reference.json').read_text(encoding='utf-8'))['fixtures']
    definitions = {}
    for f in old:
        expected = oracle(dict(rows=f['rows'], options={'covariances':f['covariances']}))
        definitions[f['name']] = [{k:c[k] for k in ('a','b','wDirect','est','variance')} for c in expected['targets']]
    (HERE/'review-definitions.json').write_text(json.dumps(definitions, indent=2, allow_nan=False)+'\n', encoding='utf-8')
    with (SCRATCH/'netmeta-input.csv').open('w', newline='', encoding='utf-8') as out:
        writer = csv.DictWriter(out, fieldnames=['fixture','study','t1','t2','est','se','tau2'])
        writer.writeheader()
        for f in fs + [dict(name='old_'+f['name'], rows=f['rows']) for f in old]:
            for r in f['rows']:
                writer.writerow(dict(fixture=f['name'], **r, tau2=f.get('options',{}).get('tau2',0)))
    if args.rscript:
        subprocess.run([args.rscript, '--vanilla', str(HERE/'review.R'), str(SCRATCH)], check=True, timeout=300)
        for name in ('gamma.csv','netmeta-output.csv'):
            (HERE/('review-'+name)).write_bytes((SCRATCH/name).read_bytes())
    print(json.dumps({'fixtures':len(fs),'targets':sum(len(f['expected']['targets']) for f in data['fixtures']),'sweepNetworks':len(sweep)}))


if __name__ == '__main__':
    main()
