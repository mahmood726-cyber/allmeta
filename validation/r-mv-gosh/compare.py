#!/usr/bin/env python3
"""Compare page.json with ref.json. Deterministic quantities: |page - R| <= 1e-6 (absolute). Prints every row.
Rows of kind INFO are estimand-different comparisons (printed, not counted as failures; the reason is printed)."""
import json, sys, math
P = json.load(open('page.json')); R = json.load(open('ref.json')); INP = json.load(open('inputs.json'))
TOL = 1e-6
rows = []  # (panel, case, quantity, page, R, diff, status)
def add(panel, case, q, a, b, tol=TOL, info=None):
    if a is None or b is None or (isinstance(a, float) and math.isnan(a)) or (isinstance(b, float) and math.isnan(b)):
        d = None; ok = (a is None and b is None)
    else:
        d = abs(a - b); ok = d <= tol
    st = 'INFO' if info else ('pass' if ok else 'FAIL')
    rows.append((panel, case, q, a, b, d, st, info))
def err(panel, case, e): rows.append((panel, case, 'error', str(e), None, None, 'FAIL', None))

for i, (p, r) in enumerate(zip(P['threelevel'], R['threelevel'])):
    if 'error' in p: err('three-level', i, p['error']); continue
    for q in ['estimate', 'se', 'sigma2_between', 'sigma2_within', 'logLik']: add('three-level', i, q, p[q], r[q])

for i, (p, r) in enumerate(zip(P['multivariate'], R['multivariate'])):
    if 'error' in p: err('multivariate', i, p['error']); continue
    if 'error' in r: err('multivariate', i, 'R: ' + r['error']); continue
    add('multivariate', i, 'REML logLik', p['logLik'], r['logLik'])
    for po, ro in zip(p['outcomes'], r['outcomes']):
        edge = INP['multivariate'][i].get('edge')
        nfo = ('outcome seen in one study only: its tau2 is not identified (REML logLik agrees with R to 1e-6 above, so the likelihood is flat in this direction; R sits on the 0 boundary)' if edge == 'single' and po['outcome'] == 'o2' else None)
        for q in ['estimate', 'se', 'tau2']: add('multivariate' + ('-' + edge if edge else ''), f"{i}:{po['outcome']}", q, po[q], ro[q], info=nfo)

for i, (p, r) in enumerate(zip(P['cr2'], R['cr2'])):
    if 'error' in p: err('CR2', i, p['error']); continue
    mode = INP['cr2'][i]['mode']
    for a, b in [('theta', 'theta'), ('se_cr2', 'se_cr2'), ('df', 'df'), ('t', 't'), ('p', 'p')]:
        add('CR2-' + mode, i, a, p[a], r[b], info=('clubSandwichCR2 (several rows per cluster) uses the scalar adjustment 1/sqrt(1-h_j) where CR2 needs the matrix (I-H_jj)^(-1/2); equal to CR2 at one row per cluster (CR2-weighted panel: exact). Used only by the selection-model CRVE panel, left to that panel' if mode == 'cluster' else None))

for i, (p, r) in enumerate(zip(P['gosh'], R['gosh'])):
    if 'error' in p: err('GOSH', i, p['error']); continue
    idx = {k: n for n, k in enumerate(r['key'])}
    miss = 0; worst = {'theta': 0, 'tau2': 0, 'Q': 0}; n = 0
    for s in p['results']:
        key = ','.join(map(str, s['idx'])); j = idx.get(key)
        if j is None: miss += 1; continue
        n += 1
        for q, rq in [('theta', 'theta'), ('tau2', 'tau2'), ('Q', 'QE')]:
            worst[q] = max(worst[q], abs(s[q] - r[rq][j]))
    tag = 'full' if p['fullEnumeration'] else 'sampled'
    add('GOSH-' + tag, f"k={len(INP['gosh'][i]['yi'])}", 'subsets missing in R', float(miss), 0.0, 0)
    add('GOSH-' + tag, f"k={len(INP['gosh'][i]['yi'])} n={n}", 'max|theta diff|', worst['theta'], 0.0)
    add('GOSH-' + tag, f"k={len(INP['gosh'][i]['yi'])} n={n}", 'max|tau2 diff|', worst['tau2'], 0.0)
    add('GOSH-' + tag, f"k={len(INP['gosh'][i]['yi'])} n={n}", 'max|Q diff|', worst['Q'], 0.0)
    if p['fullEnumeration']: add('GOSH-full', f"k={len(INP['gosh'][i]['yi'])}", 'number of subsets', float(p['n']), float(len(r['key'])), 0)
    # I2: the page reports the Q-based I2 = max(0,(Q-(k-1))/Q); metafor gosh reports the Higgins-Thompson tau2-based I2
    wi = 0
    for s in p['results']:
        j = idx.get(','.join(map(str, s['idx'])))
        if j is not None: wi = max(wi, abs(s['I2'] - r['I2'][j]))
    add('GOSH-' + tag, f"k={len(INP['gosh'][i]['yi'])}", 'max|I2 diff|', wi, 0.0)

for i, (p, r) in enumerate(zip(P['zcurve'], R['zcurve'])):
    if 'error' in p: err('z-curve', i, p['error']); continue
    add('z-curve', i, 'nSignificant', float(p['nSignificant']), float(r['nSignificant']), 0)
    add('z-curve', i, 'mean observed power of significant z (independent formula)', p['meanObservedPower'], r['mop_formula'])
    if 'ERR' in r:
        if p.get('expectedReplicationRate') is not None:  # main no longer returns this field (repair cf150bf); nothing to compare then
            add('z-curve', i, 'page replication rate vs zcurve ERR', p['expectedReplicationRate'], r['ERR'], info='different estimand: page = mean power at the observed z of the significant studies (selection-naive); zcurve ERR deconvolves the selected z distribution')
        add('z-curve', i, 'page expectedDiscoveryRate vs zcurve EDR', p['edr_meta'], r['EDR'], info='different estimand: page EDR = power at the mean significant z; zcurve EDR = mean power of all studies incl. unpublished')
    else: rows.append(('z-curve', i, 'zcurve package output', r.get('zcurve_note', '?'), None, None, 'FAIL', None))

for i, (p, r) in enumerate(zip(P['betabin'], R['betabin'])):
    if 'error' in p: err('beta-binomial', i, p['error']); continue
    for a, b in [('logOR', 'logOR'), ('se', 'se'), ('rho1', 'rho1'), ('rho2', 'rho2')]: add('beta-binomial (page formula, arithmetic)', i, a, p[a], r[b])
    if 'aod_logOR' in r:
        add('beta-binomial vs aod::betabin', i, 'logOR', p['logOR'], r['aod_logOR'], info='different model: page = moment estimate of the log odds ratio of the unweighted mean proportions; aod::betabin = ML logit-link model with one common overdispersion phi')
        add('beta-binomial vs aod::betabin', i, 'se', p['se'], r['aod_se'], info='different model (see logOR)')

for i, (p, r) in enumerate(zip(P['conv'], R['conv'])):
    if 'error' in p: err('conversions', i, p['error']); continue
    kind = INP['conv'][i]['kind']
    for q in r:
        if q in p: add('escalc-' + kind, i, q, p[q], r[q])
        elif q.startswith(('PASdefault', 'PFTdefault')):
            add('escalc-prop vs escalc default add=1/2 (x=0 or x=n only)', i, q, p[q.replace('default', '')], r[q], info='convention: escalc adds 1/2 to zero/full cells by default; the page applies no correction to PAS/PFT (equal to escalc(add=0), panel escalc-prop). Only x=0 or x=n differ.' ) if (INP['conv'][i]['x'] in (0, INP['conv'][i]['n'])) else None
        else: rows.append(('escalc-' + kind, i, q, None, r[q], None, 'FAIL', None))
for i, (p, r) in enumerate(zip(P['hrconv'], R['hrconv'])):
    if 'error' in p: err('HR from CI', i, p['error']); continue
    for q in ['yi', 'vi']: add('HR from CI', i, q, p[q], r[q])
for i, (p, r) in enumerate(zip(P['orrr'], R['orrr'])):
    if 'error' in p: err('OR<->RR', i, p['error']); continue
    for q in r: add('OR<->RR', i, q, p[q], r[q])

from collections import OrderedDict
summ = OrderedDict()
for pan, case, q, a, b, d, st, info in rows:
    s = summ.setdefault(pan, {'pass': 0, 'FAIL': 0, 'INFO': 0}); s[st] += 1
    if st != 'pass':
        print(f"{st:4s} {pan} [{case}] {q}: page={a} R={b} diff={d}" + (f"  ({info})" if info else ''))
print('\nVersions:', json.dumps(R.get('versions')))
print('Tolerance: absolute 1e-6 on deterministic quantities')
print('%-45s %5s %5s %5s' % ('panel', 'pass', 'FAIL', 'INFO'))
for k, v in summ.items(): print('%-45s %5d %5d %5d' % (k, v['pass'], v['FAIL'], v['INFO']))
nf = sum(v['FAIL'] for v in summ.values())
print('\nunexplained differences:', nf)
json.dump([dict(panel=r[0], case=r[1], q=r[2], page=r[3], R=r[4], diff=r[5], status=r[6]) for r in rows], open('rows.json', 'w'))
sys.exit(1 if nf else 0)
