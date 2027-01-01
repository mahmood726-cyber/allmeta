#!/usr/bin/env python3
"""benford-screen engine (shared/benford-v1.js) against the R packages BenfordTests and benford.analysis on seeded synthetic data.
Steps: gen (writes inputs), page (node), R (Rscript benford_r.R), compare. Usage: benford_check.py WORKDIR"""
import json, math, os, random, subprocess, sys
D = sys.argv[1]; os.makedirs(D, exist_ok=True); here = os.path.dirname(os.path.abspath(__file__)); root = os.path.dirname(os.path.dirname(here))
rnd = random.Random(20270101); sets = []
for i in range(120):
    n = rnd.choice([30, 50, 100, 300, 1000, 3000]); kind = rnd.choice(['lognormal', 'lognormal_wide', 'uniform_int', 'bounded', 'small_decimals', 'mixed_scale'])
    if kind == 'lognormal': x = [math.exp(rnd.gauss(3, 1.5)) for _ in range(n)]
    elif kind == 'lognormal_wide': x = [math.exp(rnd.gauss(2, 3)) for _ in range(n)]
    elif kind == 'uniform_int': x = [float(rnd.randint(10, 999)) for _ in range(n)]
    elif kind == 'bounded': x = [round(rnd.uniform(0.01, 0.99), 3) for _ in range(n)]
    elif kind == 'small_decimals': x = [round(rnd.uniform(0.0001, 0.02), 4) for _ in range(n)]
    else: x = [10 ** rnd.uniform(-2, 4) for _ in range(n)]
    sets.append(dict(id=i, kind=kind, x=x))
json.dump(sets, open(D + '/in.json', 'w'))
page = subprocess.run(['node', '-e', "const B=require(process.argv[1]+'/shared/benford-v1.js');const s=JSON.parse(require('fs').readFileSync(process.argv[2]));"
  "console.log(JSON.stringify(s.map(d=>{const r=B.analyze(d.x);return {id:d.id,counts:r.counts,chi2:r.chi2,p:r.chi2p,mad:r.mad,n:r.n}})))", root, D + '/in.json'], capture_output=True, text=True, check=True)
P = json.loads(page.stdout)
subprocess.run(['Rscript', '--vanilla', os.path.join(here, 'benford_r.R'), D + '/in.json', D + '/r.json'], check=True)
R = {r['id']: r for r in json.load(open(D + '/r.json'))}
comp = dict(compared=0, agree=0, differ=0); diffs = []; per = {}
def cmp(panel, key, a, b, rel):
    c = per.setdefault(panel, [0, 0]); c[0] += 1; comp['compared'] += 1
    if a == b or (a is not None and b is not None and abs(a - b) <= rel * max(abs(b), 1e-300) + 1e-15): c[1] += 1; comp['agree'] += 1
    else: comp['differ'] += 1; diffs.append((panel, key, a, b))
for p in P:
    r = R[p['id']]
    for f, a in (('BenfordTests::chisq.benftest', 'chisq'),):
        cmp(f + ' statistic', p['id'], p['chi2'], r['bt_stat'], 1e-9); cmp(f + ' p-value', p['id'], p['p'], r['bt_p'], 1e-7)
    if r.get('ba_mad') is not None:
        cmp('benford.analysis MAD', p['id'], p['mad'], r['ba_mad'], 1e-9); cmp('benford.analysis chi-square', p['id'], p['chi2'], r['ba_chisq'], 1e-9)
        cmp('benford.analysis chi-square p', p['id'], p['p'], r['ba_p'], 1e-7)
    cmp('base R first-digit counts', p['id'], sum(1 for a, b in zip(p['counts'], r['counts']) if a != b), 0, 0)
for k, (c, a) in per.items(): print('%-45s compared %4d agree %4d differ %3d' % (k, c, a, c - a))
print(json.dumps(comp))
for d in diffs[:80]: print('DIFF', d)
sys.exit(1 if comp['differ'] or not comp['compared'] else 0)
