"""Writes networks.json: synthetic arm-level networks (means m and sampling variances v per arm) for the robust
t-RE NMA check. Seeded and synthetic; regenerate with `python3 make_networks.py`."""
import json, random, itertools
def net(id_, seed, trts, designs, tau, outliers=(), nu=4, estimator='REML', hksj=True, ref=None, vrange=(0.02, 0.09), true=None):
    rnd = random.Random(seed)
    true = true or {t: round(rnd.uniform(-0.6, 0.6), 2) for t in trts}
    true[trts[0]] = 0.0
    studies = []
    for i, d in enumerate(designs):
        eta = rnd.gauss(0, 1) * tau  # study-level random effect per arm (tau2/2 per arm => contrast var tau2)
        arms = []
        for t in d:
            v = round(rnd.uniform(*vrange), 4)
            m = true[t] + rnd.gauss(0, tau / 2 ** 0.5) + rnd.gauss(0, v ** 0.5)
            arms.append({'t': t, 'm': m, 'v': v})
        if i in outliers:
            arms[0]['m'] += 1.6
        for a in arms:
            a['m'] = round(a['m'], 4)
        studies.append({'name': 'S%02d' % (i + 1), 'arms': arms})
    return {'id': id_, 'reference': ref or trts[0], 'nu': nu, 'estimator': estimator, 'hksj': hksj, 'studies': studies}
P = lambda *ts: list(ts)
nets = []
loop = [P('A','B'),P('A','C'),P('B','C'),P('A','B'),P('A','C'),P('B','C'),P('A','B'),P('A','C'),P('B','C'),P('A','D'),P('B','D'),P('C','D')]
nets.append(net('twoarm_outlier_reml', 11, list('ABCD'), loop, 0.35, outliers=(3,)))
nets.append(net('twoarm_outlier_reml_nohksj', 11, list('ABCD'), loop, 0.35, outliers=(3,), hksj=False))
nets.append(net('twoarm_nu3_dl', 12, list('ABCD'), loop, 0.30, outliers=(1, 8), nu=3, estimator='DL'))
nets.append(net('twoarm_nu10_pm', 13, list('ABCD'), loop, 0.30, outliers=(5,), nu=10, estimator='PM'))
nets.append(net('twoarm_ml', 14, list('ABCD'), loop, 0.30, outliers=(2,), estimator='ML'))
nets.append(net('twoarm_fe', 15, list('ABCD'), loop, 0.30, outliers=(2,), estimator='FE'))
multi = [P('A','B','C'),P('A','B'),P('A','C'),P('B','C'),P('A','B','D'),P('A','D'),P('C','D'),P('B','C','D'),P('A','B'),P('A','C','D'),P('B','D'),P('A','B','C','D')]
nets.append(net('multiarm_reml', 21, list('ABCD'), multi, 0.35, outliers=(1,)))
nets.append(net('multiarm_dl_nu3', 22, list('ABCD'), multi, 0.30, outliers=(4, 9), nu=3, estimator='DL'))
nets.append(net('multiarm_pm', 23, list('ABCD'), multi, 0.30, outliers=(7,), estimator='PM'))
nets.append(net('multiarm_ml_nohksj', 24, list('ABCD'), multi, 0.30, outliers=(6,), estimator='ML', hksj=False))
# boundary: tau2 = 0 in the data (tiny scatter), with and without an outlier
nets.append(net('boundary_homogeneous', 31, list('ABCD'), loop, 0.0, vrange=(0.02, 0.05)))
nets.append(net('boundary_outlier_homog', 32, list('ABCD'), loop, 0.0, outliers=(4,), vrange=(0.02, 0.05)))
nets.append(net('boundary_multiarm_homog', 33, list('ABCD'), multi, 0.0, outliers=(8,), vrange=(0.02, 0.05)))
# five treatments, reference not in every study, non-alphabetical reference
five = [P('A','B'),P('B','C'),P('C','D'),P('D','E'),P('A','E'),P('A','C','E'),P('B','D'),P('A','B','D'),P('C','E'),P('B','E'),P('A','D'),P('B','C','D','E'),P('A','C')]
nets.append(net('five_trt_ref_C', 41, list('ABCDE'), five, 0.4, outliers=(2, 10), ref='C', estimator='REML'))
nets.append(net('five_trt_ref_E_dl', 42, list('ABCDE'), five, 0.4, outliers=(6,), ref='E', estimator='DL', nu=5))
json.dump(nets, open('networks.json', 'w'), indent=1)
print(len(nets), 'networks')
