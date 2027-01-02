#!/usr/bin/env python3
"""Seeded synthetic datasets for engine_page.cjs / engine_r.R (no real data)."""
import json, math, random, sys
def make(n, seed):
    rnd = random.Random(seed); out = []
    for i in range(n):
        k = rnd.choice([4, 5, 6, 8, 10, 15, 25])
        mu, tau = rnd.uniform(-1, 1), rnd.choice([0, 0.15, 0.4, 0.9])
        small = rnd.choice([0, 0, 0.6, -0.6])  # small-study effect: shifts effects of the imprecise studies
        se = [round(rnd.uniform(0.05, 0.6), 4) for _ in range(k)]
        yi = [rnd.gauss(mu + small * s, math.sqrt(s * s + tau * tau)) for s in se]
        out.append(dict(id=i, yi=yi, sei=se))
    return out
if __name__ == '__main__':
    json.dump(dict(datasets=make(int(sys.argv[1]), int(sys.argv[2]))), open(sys.argv[3], 'w'))
