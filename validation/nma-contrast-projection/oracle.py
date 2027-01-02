"""Invented fixtures and an independent dense NumPy Moore-Penrose GLS oracle.

Run with python -I; no JS imports, network, or external datasets.
Refresh: python -I validation/nma-contrast-projection/oracle.py --rscript <Rscript>
The R oracle consumes only the fixture CSVs, never NumPy or JS answers.
"""
import argparse
import csv
import json
from pathlib import Path
import subprocess
import numpy as np

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[1]
SCRATCH = ROOT / '.codex-scratch' / 'csp'


def fixtures():
    def study(id_, labels, effects, arm_variances):
        return dict(id=id_, labels=labels, effects=effects, arm_variances=arm_variances)

    def two(id_, a, b, y, v):
        return study(id_, [a, b], [0, y], [v / 2, v / 2])

    cases = [
        ('two_treatment', [two('s1', 'A', 'B', 1, 1), two('s2', 'A', 'B', 2, 2), two('s3', 'A', 'B', -1, 3)]),
        ('star', [two('s1', 'A', 'B', .2, 1), two('s2', 'A', 'C', 1, 2), two('s3', 'A', 'D', -.7, 1.5)]),
        ('loop', [two('s1', 'A', 'B', .3, .8), two('s2', 'A', 'C', .7, 1.2), two('s3', 'B', 'C', .1, .6)]),
        ('paper', [study('s1', ['A', 'B', 'C'], [0, 1, 2], [1, 1, 1]), two('s2', 'A', 'B', 2, 2), two('s3', 'A', 'C', 1, 2)]),
        ('multiarm34', [study('s1', ['A', 'B', 'C'], [0, .4, -.2], [.4, .7, .3]), study('s2', ['B', 'C', 'D', 'E'], [0, .8, -.1, .5], [.3, .6, .2, .8]), two('s3', 'A', 'E', .9, .7), two('s4', 'B', 'D', -.5, 1.3)]),
        ('repeated', [two('s1', 'A', 'B', .2, .4), two('s2', 'A', 'B', .6, .8), two('s3', 'B', 'C', -.4, 1), two('s4', 'B', 'C', .1, .5), two('s5', 'A', 'C', .9, 1.2)]),
    ]
    # Fixed seed, explicit integer LCG; invented data, not research findings.
    state = 1729
    def random():
        nonlocal state
        state = (1664525 * state + 1013904223) % 2**32
        return state / 2**32
    labels = [f'T{i:02}' for i in range(15)]
    sts = [two(f's{i:02}', labels[int(random() * i)], labels[i], random() * 2 - 1, .5 + random()) for i in range(1, 15)]
    # Six additional edges keep both netcontrib constructions independently
    # reproducible within the bounded R validation run; scale is tested in JS.
    for i in range(14, 20):
        a = int(random() * 15)
        b = (a + 1 + int(random() * 14)) % 15
        sts.append(two(f's{i+1:02}', labels[a], labels[b], random() * 2 - 1, .5 + random()))
    cases += [
        ('random15', sts),
        ('large_inconsistency', [two('s1', 'A', 'B', 1, .1), two('s2', 'B', 'C', 1, .2), two('s3', 'A', 'C', -4, .1), two('s4', 'A', 'B', 1.5, .15)]),
        ('near_singular', [study('s1', ['A', 'B', 'C'], [0, .1, .10001], [1, .00001, .00001]), two('s2', 'A', 'B', .2, 1), two('s3', 'A', 'C', .3, 1)])
    ]
    output = []
    for name, studies in cases:
        rows, covariance, block_data = [], {}, []
        for s in studies:
            k = len(s['labels'])
            D, indices = [], []
            for i in range(k):
                for j in range(i + 1, k):
                    r = np.zeros(k); r[i] = -1; r[j] = 1
                    D.append(r); indices.append(len(rows))
                    rows.append(dict(study=s['id'], t1=s['labels'][i], t2=s['labels'][j], est=s['effects'][j] - s['effects'][i], se=float(np.sqrt(s['arm_variances'][i] + s['arm_variances'][j]))))
            D = np.array(D)
            covariance[s['id']] = (D @ np.diag(s['arm_variances']) @ D.T).tolist()
            block_data.append(dict(id=s['id'], indices=indices))
        output.append(dict(name=name, rows=rows, covariances=covariance, blocks=block_data, tolerance=1e-8 if name == 'near_singular' else 1e-10))
    return output


def calculate(f):
    rows = f['rows']; labels = sorted({r[t] for r in rows for t in ('t1', 't2')})
    n = len(rows); T = len(labels)
    X = np.zeros((n, T - 1)); V = np.zeros((n, n)); y = np.array([r['est'] for r in rows])
    designs = {}; offset = 0
    for b in f['blocks']:
        arms = tuple(sorted({rows[i][t] for i in b['indices'] for t in ('t1', 't2')}))
        if arms not in designs:
            designs[arms] = offset; offset += len(arms) - 1
    Z = np.zeros((n, offset))
    for b in f['blocks']:
        ix = b['indices']; V[np.ix_(ix, ix)] = f['covariances'][b['id']]
        arms = tuple(sorted({rows[i][t] for i in ix for t in ('t1', 't2')}))
        for i in ix:
            r = rows[i]
            for t, sign in ((r['t1'], -1), (r['t2'], 1)):
                if labels.index(t): X[i, labels.index(t) - 1] = sign
                if arms.index(t): Z[i, designs[arms] + arms.index(t) - 1] = sign
    W = np.linalg.pinv(V, rcond=1e-12, hermitian=True)
    cov = np.linalg.inv(X.T @ W @ X)
    P = cov @ X.T @ W
    beta = P @ y; yc = X @ beta
    yd = Z @ np.linalg.solve(Z.T @ W @ Z, Z.T @ W @ y)
    Q = [float(v @ W @ v) for v in (y-yc, y-yd, yd-yc)]
    rank = int(np.linalg.matrix_rank(V, tol=np.max(np.abs(np.linalg.eigvalsh(V))) * 1e-12))
    dfs = [rank-T+1, rank-offset, offset-T+1]
    contrasts = []
    for i in range(T):
        for j in range(i + 1, T):
            d = np.zeros(T-1)
            if i: d[i-1] = -1
            d[j-1] = 1
            p = d @ P
            contrasts.append(dict(a=labels[i], b=labels[j], est=float(p @ y), variance=float(d @ cov @ d), coefficients=p.tolist(), studyContributions=[float(p[b['indices']] @ y[b['indices']]) for b in f['blocks']]))
    return dict(treatments=labels, contrasts=contrasts, Q=Q, df=dfs)


def write_csvs(fs):
    SCRATCH.mkdir(parents=True, exist_ok=True)
    with (SCRATCH / 'rows.csv').open('w', newline='', encoding='utf-8') as h:
        w = csv.writer(h); w.writerow(['fixture', 'row', 'study', 't1', 't2', 'est', 'se'])
        for f in fs:
            for i, r in enumerate(f['rows']): w.writerow([f['name'], i+1, r['study'], r['t1'], r['t2'], r['est'], r['se']])
    with (SCRATCH / 'cov.csv').open('w', newline='', encoding='utf-8') as h:
        w = csv.writer(h); w.writerow(['fixture', 'study', 'i', 'j', 'v'])
        for f in fs:
            for id_, v in f['covariances'].items():
                for i, r in enumerate(v):
                    for j, value in enumerate(r): w.writerow([f['name'], id_, i+1, j+1, value])


def main():
    parser = argparse.ArgumentParser(); parser.add_argument('--rscript'); parser.add_argument('--check', action='store_true')
    args = parser.parse_args(); fs = fixtures()
    if args.check:
        saved = json.loads((HERE / 'reference.json').read_text(encoding='utf-8'))
        assert fs == saved['fixtures'], 'Fixture definition drift'
        for f in fs:
            actual = calculate(f); old = saved['numpy'][f['name']]
            for key in ('Q', 'df'): np.testing.assert_allclose(actual[key], old[key], rtol=0, atol=f['tolerance'])
            for a, b in zip(actual['contrasts'], old['contrasts']):
                for key in ('est', 'variance', 'coefficients', 'studyContributions'): np.testing.assert_allclose(a[key], b[key], rtol=0, atol=f['tolerance'])
        print(f'NumPy replay PASS: {len(fs)} fixtures, {sum(len(calculate(f)["contrasts"]) for f in fs)} targets')
        return
    write_csvs(fs)
    output = dict(provenance=dict(numpy=np.__version__, data='Invented deterministic test fixtures; no empirical data'), fixtures=fs, numpy={f['name']: calculate(f) for f in fs})
    if args.rscript:
        subprocess.run([args.rscript, '--vanilla', str(HERE / 'oracle.R'), str(SCRATCH)], check=True, cwd=ROOT)
        output.update(json.loads((SCRATCH / 'r-results.json').read_text(encoding='utf-8')))
    else:
        raise SystemExit('Supply --rscript to refresh both independent references together')
    (HERE / 'reference.json').write_text(json.dumps(output, indent=2, allow_nan=False) + '\n', encoding='utf-8')
    print(f'Wrote {len(fs)} invented fixtures and independent NumPy/R/netmeta results')


if __name__ == '__main__':
    main()
