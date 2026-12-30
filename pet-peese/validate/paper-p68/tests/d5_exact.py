# Exact rational WLS slope for boundary input D5 (python -I tests/d5_exact.py), to judge which side of a D5 miss is inexact.
import fractions, json, sys, os
F = fractions.Fraction
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
ys, ss = [], []
for l in open(os.path.join(root, 'inputs', 'D5.txt')):
    a, b = l.split(','); ys.append(F(float(a))); ss.append(F(float(b)))
def fit(xs):
    w = [1 / (s * s) for s in ss]; sw = sum(w)
    xb = sum(wi * x for wi, x in zip(w, xs)) / sw; yb = sum(wi * y for wi, y in zip(w, ys)) / sw
    sxx = sum(wi * (x - xb) ** 2 for wi, x in zip(w, xs)); sxy = sum(wi * (x - xb) * (y - yb) for wi, x, y in zip(w, xs, ys))
    b1 = sxy / sxx; return float(yb - b1 * xb), float(b1)
page = json.load(open(os.path.join(root, 'results', 'page.json')))['configs']['D5']
ref = json.load(open(os.path.join(root, 'results', 'reference.json')))['configs']['D5']
out = {}
for name, xs, pk, rk in (('pet', ss, 'pet', 'pet'), ('peese', [s * s for s in ss], 'peese', 'peese')):
    b0, b1 = fit(xs)
    for c, ex in (('b0', b0), ('b1', b1)):
        pv = float(page[pk][c]); rv = float(ref[rk][c])
        out[f'{name}.{c}'] = {'exact': ex, 'page_relerr': abs(pv - ex) / abs(ex), 'R_relerr': abs(rv - ex) / abs(ex)}
print(json.dumps(out, indent=1))
