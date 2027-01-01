"""Seeded synthetic datasets (no real or Cochrane data). Usage: gen_data.py out.json [seed]"""
import json, random, sys
seed = int(sys.argv[2]) if len(sys.argv) > 2 else 20261231
rng = random.Random(seed)

def make(k, mu, tau, se_lo, se_hi, bias=0.0):
    yi, vi = [], []
    while len(yi) < k:
        se = rng.uniform(se_lo, se_hi)
        y = rng.gauss(mu, (se * se + tau * tau) ** 0.5)
        if bias and abs(y / se) < 1.96 and rng.random() < bias:   # small-study / significance filter
            continue
        yi.append(round(y, 4)); vi.append(round(se * se, 6))
    return yi, vi

specs = [
  ('k05_mild',      make(5, 0.30, 0.10, 0.10, 0.35)),
  ('k08_moderate',  make(8, 0.40, 0.20, 0.08, 0.40)),
  ('k12_homog',     make(12, 0.25, 0.00, 0.10, 0.30)),
  ('k20_biased',    make(20, 0.10, 0.10, 0.05, 0.45, bias=0.8)),
  ('k30_hetero',    make(30, 0.20, 0.30, 0.05, 0.40)),
  ('k40_large',     make(40, 0.35, 0.15, 0.04, 0.30)),
  ('k05_strong',    make(5, 1.20, 0.02, 0.04, 0.08)),                 # boundary: every p < 0.025
  ('k06_null',      make(6, 0.00, 0.00, 0.20, 0.60)),                 # boundary: effects near 0, most p > 0.5
  ('k06_tau0_exact',([0.31, 0.29, 0.33, 0.30, 0.32, 0.28], [0.01, 0.02, 0.015, 0.03, 0.012, 0.025])),  # boundary: Q small, tau2 = 0
]
ds = []
for name, (yi, vi) in specs:
    k = len(yi)
    ds.append({'id': name, 'yi': yi, 'vi': vi,
               'clusters': {'single': list(range(k)), 'pairs': [i // 2 for i in range(k)], 'triples': [i // 3 for i in range(k)], 'uneven': [int((2 * i) ** 0.5) for i in range(k)]}})
json.dump({'seed': seed, 'datasets': ds}, open(sys.argv[1], 'w'))
print(len(ds), 'datasets, k =', [len(d['yi']) for d in ds])
