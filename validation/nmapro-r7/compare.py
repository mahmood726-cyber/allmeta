#!/usr/bin/env python3
"""Compare page.json (NMA Pro v8.0 engines) with r.json (R). Prints every row; exits 1 on any difference beyond the stated
tolerance or any panel that could not be compared.
  deterministic quantities: |page - R| <= 1e-6 (absolute)
  Bayesian quantities:      |page - R| <= 3 * sqrt(mcse_page^2 + mcse_R^2)   (MCSE = spectral / initial-positive-sequence)
usage: compare.py DIR"""
import json, math, sys
d = sys.argv[1]
P = json.load(open(f'{d}/page.json')); R = json.load(open(f'{d}/r.json')); I = json.load(open(f'{d}/inputs.json'))
rows, fails, counts = [], [], {}
def rec(panel, name, page, ref, tol, note=''):
    ok = isinstance(page, (int, float)) and isinstance(ref, (int, float)) and abs(page - ref) <= tol
    c = counts.setdefault(panel, [0, 0]); c[0 if ok else 1] += 1
    rows.append((panel, name, page, ref, tol, ok, note))
    if not ok: fails.append(rows[-1])
def num(x):
    return float(x) if isinstance(x, (int, float, str)) and str(x).replace('.', '', 1).replace('-', '', 1).replace('e', '', 1).replace('+', '').replace('E', '').isdigit() else x
DET = 1e-6
# ---------------------------------------------------------------- Bayesian
print('Bayesian settings (page):', json.dumps(I['bayes']))
for ds in ('senn2', 'smoking', 'surv'):
    pg = P['bayes'][ds]; print(f'page {ds}: chains={pg["settings"]["nChains"]} iter={pg["settings"]["nIter"]} burnin={pg["settings"]["burnin"]} thin={pg["settings"]["thin"]} seed={pg["settings"]["seed"]} rhat={pg["diagnostics"]["rhat"]}')
    for tool in ('exact', 'gemtc', 'gemtc_binomial'):
        if tool not in R['bayes'][ds]: continue
        rr = R['bayes'][ds][tool]
        if 'error' in rr:
            panel = f'Bayes {ds} vs {tool}'; counts.setdefault(panel, [0, 0])[1] += 1
            fails.append((panel, 'R run', None, None, None, False, rr['error'])); rows.append(fails[-1]); continue
        if tool == 'gemtc' or tool == 'gemtc_binomial':
            print(f'R {ds} {tool}:', json.dumps(rr.get('settings', {})))
        panel = f'Bayes {ds} vs {tool}'
        quants = [(f'd[{t}]', pg['effects'][t], rr['effects'][t]) for t in pg['effects']] + [(q, pg[q], rr[q]) for q in ('tau2', 'tau') if q in rr]
        for q, a, b in quants:
            for k in ('mean', 'sd'):
                tol = 3 * math.hypot(a['mcse_' + k], b['mcse_' + k])
                if tool == 'gemtc_binomial':   # different likelihood: printed, not gated
                    rows.append((panel, f'{q} {k}', a[k], b[k], tol, None, 'info: binomial likelihood vs normal approximation of the log ORs')); continue
                rec(panel, f'{q} {k}', a[k], b[k], tol, f'mcse page {a["mcse_"+k]:.2e} R {b["mcse_"+k]:.2e}')
# ---------------------------------------------------------------- survival / HR network
panel = 'Survival: hrToLog'
for i, (x, lr, sr) in enumerate(zip(P['surv']['hrToLog'], R['surv']['hrToLog']['logHR'], R['surv']['hrToLog']['se'])):
    rec(panel, f'logHR[{i}]', x['logHR'], lr, DET); rec(panel, f'se[{i}]', x['se'], sr, DET)
for key, pf in P['surv']['fits'].items():
    panel = f'Survival HR network {key}'; rf = R['surv']['fits'][key]
    if 'error' in rf: fails.append((panel, 'R', None, None, None, False, rf['error'])); rows.append(fails[-1]); continue
    rec(panel, 'tau2', pf['tau2'], rf['tau2'], DET); rec(panel, 'Q', pf['Q'], rf['Q'], DET); rec(panel, 'df', pf['df'], rf['df'], DET)
    for t, e in pf['effects'].items():
        for k in ('TE', 'seTE', 'lo', 'hi'): rec(panel, f'{t} {k}', e[k], rf['effects'][t][k], DET)
panel = 'Survival curves'
for fam in ('weibull', 'gompertz', 'lognormal', 'loglogistic'):
    for k in ('S', 'h'):
        for t, a, b in zip(R['surv']['curves']['t'], P['surv']['curves'][fam][k], R['surv']['curves'][fam][k]):
            rec(panel, f'{fam} {k}(t={t})', a, b, DET)
panel = 'Survival RMST'
for fam in ('weibull', 'gompertz', 'lognormal', 'loglogistic'):
    r = R['surv']['rmst'][fam]
    rec(panel + ' (R trapezoid, same 200 points)', fam, P['surv']['rmst'][fam], r['trapezoid200'], 1e-9)
    rec(panel + ' (page at 200000 points vs R integrate())', fam, P['surv']['rmst'][fam + '_200000'], r['exact'], DET)
    e = P['surv']['rmst'][fam] - r['exact']   # the page's default 200-point trapezoid error, reported not gated
    rows.append((panel + ' (page default 200 points minus exact integral)', fam, P['surv']['rmst'][fam], r['exact'], None, None, f'info: discretisation error {e:.2e}'))
rec(panel + ' (R trapezoid, 2000 points)', 'weibull', P['surv']['rmst']['weibull_2000'], R['surv']['rmst']['weibull_2000']['trapezoid2000'], 1e-9)
# ---------------------------------------------------------------- threshold
for key, pt in P['threshold'].items():
    panel = 'Threshold/robustness'; rt = R['threshold'][key]
    if isinstance(rt, dict): rt = [rt]
    rmap = {c['treatment']: c for c in rt}
    for c in pt['comparisons']:
        r = rmap[c['treatment']]; n = f'{key} {c["treatment"]}'
        rec(panel, n + ' estimate', c['estimate'], r['estimate'], DET); rec(panel, n + ' se', c['se'], r['se'], DET)
        rec(panel, n + ' bias threshold (SE units, page shows 2 dp)', c['biasThresholdSE'], r['bias'], 0.005 + 1e-9)
        rec(panel, n + ' CI lower (page shows 4 dp)', c['ci'][0], r['ci'][0], 0.5e-4 + 1e-9); rec(panel, n + ' CI upper (page shows 4 dp)', c['ci'][1], r['ci'][1], 0.5e-4 + 1e-9)
        rec(panel, n + ' crosses threshold', float(c['crosses']), float(r['crosses']), 0)
        rec(panel, n + ' robustness label', 0.0 if c['robustness'] == r['robustness'] else 1.0, 0.0, 0, f'{c["robustness"]} vs {r["robustness"]}')
# ---------------------------------------------------------------- ML-NMR
# The page fits a common-effect treatment x covariate model (GLS with weights 1/vi; effects, SEs and slopes) and reports tau2 = the
# DL moment estimate of the residual heterogeneity of that model. R counterparts: the same GLS written out in R, and
# metafor::rma(method = "FE", mods = ..., intercept = FALSE) for coefficients and SEs. metafor's own DL tau2 / QE are shown as info.
for key, pm in P['mlnmr'].items():
    rm = R['mlnmr'][key]
    if 'error' in pm: fails.append(('ML-NMR', key, None, None, None, False, pm['error'])); rows.append(fails[-1]); continue
    print(f'ML-NMR {key}: metafor DL rma QE={rm["Q"]:.8g} tau2={rm["tau2"]:.8g}; metafor FE QE={rm["Q_metafor_FE"]:.8g}; weighted lm Q={rm["Q_lm"]:.8g}; '
          f'sum(metafor residuals^2 / vi)={rm["diagnostics"]["Q_from_metafor_residuals"]:.8g}; page Q={pm["Q"]:.8g}')
    for pn, ref_ in (('ML-NMR vs GLS + DL written in R', rm['hand']), ('ML-NMR vs metafor::rma(FE, mods) coefficients', rm['metafor_fe'])):
        if 'hand' in pn or 'GLS' in pn:
            rec(pn, key + ' tau2', pm['tau2'], ref_['tau2'], DET); rec(pn, key + ' Q', pm['Q'], ref_['Q'], DET); rec(pn, key + ' df', pm['df'], ref_['df'], DET)
        for t, e in pm['effects'].items():
            rec(pn, f'{key} effect {t}', e['est'], ref_['effects'][t]['est'], DET); rec(pn, f'{key} se {t}', e['se'], ref_['effects'][t]['se'], DET)
        for a, b in zip(pm['interactions'], ref_['interactions']):
            rec(pn, f'{key} slope {a["treatment"]}', a['slope'], b['slope'], DET); rec(pn, f'{key} slope se {a["treatment"]}', a['se'], b['se'], DET)
    rows.append(('ML-NMR vs metafor::rma(DL) (info)', key + ' tau2', pm['tau2'], rm['tau2'], None, None, 'info: metafor QE differs from its own residual Q on this design'))
    rows.append(('ML-NMR vs metafor::rma(DL) (info)', key + ' Q', pm['Q'], rm['Q'], None, None, 'info'))
# ---------------------------------------------------------------- report
print(f'{"panel":58s} {"quantity":44s} {"page":>14s} {"R":>14s} {"tol":>10s} {"diff":>10s} ok')
for panel, name, a, b, tol, ok, note in rows:
    diff = abs(a - b) if isinstance(a, (int, float)) and isinstance(b, (int, float)) else float('nan')
    f = lambda x, spec: format(x, spec) if isinstance(x, (int, float)) and not isinstance(x, bool) else str(x)
    print(f'{panel[:58]:58s} {name[:44]:44s} {f(a, ".6g"):>14} {f(b, ".6g"):>14} {f(tol, ".2e"):>10} {diff:10.2e} {"-" if ok is None else ("ok" if ok else "FAIL")} {note}')
print('\nCOUNTS (pass, fail):'); [print(f'  {k}: {v[0]} pass, {v[1]} fail') for k, v in counts.items()]
print('Versions (R):', R['versions'])
if fails:
    print(f'\n{len(fails)} UNEXPLAINED DIFFERENCE(S)'); [print('  ', f) for f in fails]; sys.exit(1)
print('\nall compared rows within tolerance')
