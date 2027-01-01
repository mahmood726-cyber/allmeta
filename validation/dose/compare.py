#!/usr/bin/env python3
"""Compare the page's own results (cases.json) with R (det.json, boot.json, bayes.json). Prints every check; exits 1 on any
unexplained difference. Deterministic tolerance 1e-6 absolute; Bayesian / simulation 3 x Monte Carlo SE."""
import json, math, sys, collections

DET_TOL = 1e-6
# Differences that were investigated and are not page faults: check id -> reason (printed, counted separately, never silent).
EXPLAINED = {}
out = sys.argv[1]
MODE = sys.argv[2] if len(sys.argv) > 2 else 'det'  # det: deterministic + bootstrap rows; bayes: MBNMAdose rows
cases = json.load(open(f'{out}/cases.json'))
det = json.load(open(f'{out}/det.json')) if MODE == 'det' else {}
boot = json.load(open(f'{out}/boot.json')) if MODE == 'det' else None
bayes = json.load(open(f'{out}/bayes.json')) if MODE == 'bayes' else {}

rows = []  # (panel, id, status, text)
def undefined(v): return v is None or (isinstance(v, str) and v.strip().lower() in ('nan', 'na', 'inf', 'infinity', '-infinity', 'undefined', '')) or (isinstance(v, float) and not math.isfinite(v))
def num(v): return None if undefined(v) else float(v)
def rec(panel, cid, ok, text):
    status = 'PASS' if ok else ('EXPLAINED' if cid in EXPLAINED else 'DIFF')
    rows.append((panel, cid, status, text + (f'  [{EXPLAINED[cid]}]' if status == 'EXPLAINED' else '')))
def cmp_abs(panel, cid, page, r, tol=DET_TOL):
    pu, ru = undefined(page), undefined(r)
    if pu or ru:
        rec(panel, cid, pu and ru, f'page={page} R={r} ({"both undefined" if pu and ru else "UNDEFINED on one side only"})'); return
    d = abs(float(page) - float(r)); rec(panel, cid, d <= tol, f'page={float(page):.10g} R={float(r):.10g} |diff|={d:.3g} tol={tol:g}')

for c in (cases['cases'] if MODE == 'det' else []):
    nm = c['name']; R = det.get(nm, {})
    if 'error' in c or 'error' in R:
        rec(nm, 'run', False, f'page error={str(c.get("error"))[:200]} R error={R.get("error")}'); continue
    pg = c['page']
    cmp_abs(nm, f'{nm}/rss', pg['rss'], R['rss_fe'])
    rec(nm, f'{nm}/df', undefined(pg['df']) and undefined(R['df_fe']) or (not undefined(pg['df']) and int(pg['df']) == int(R['df_fe'])), f'page df={pg["df"]} R df={R["df_fe"]}')
    if c['name'] == 'exact_fit':
        rec(nm, f'{nm}/exact', abs(R['rss_fe']) < 1e-12 and int(R['df_fe']) == 0, f'R rss={R["rss_fe"]:.3g} df={R["df_fe"]}: zero residual, zero df')
        ta = undefined(pg['tau2']) or float(pg['tau2']) == 0
        rec(nm, f'{nm}/tau2-I2-undefined', undefined(R['tau2']) and undefined(pg['i2']), f'tau2 R={R["tau2"]} (metafor cannot fit k<=p); page I2={pg["i2"]}: undefined on both sides')
        s = pg['stats'].get('A', {})
        nA = sum(1 for ln in c['csv'].splitlines()[1:] if ln.split(',')[1] == 'A'); pA = 2
        r_aicc_undefined = (nA - pA - 1) <= 0  # AICc = -2logL + 2p + 2p(p+1)/(n-p-1): no value unless n > p + 1
        rec(nm, f'{nm}/aicc-undefined', undefined(s.get('aicc')) == r_aicc_undefined, f'page conditional AICc={s.get("aicc")}, R: n={nA} rows, p={pA} -> {"undefined" if r_aicc_undefined else "defined"}; page residual df={s.get("df")}')
    if c['randomEffects'] or c['name'].startswith(('loglin_fe', 'rcs_fe', 'emax_fe', 'fp_fe', 'hill_fe')) or True:
        if c['name'] != 'exact_fit': cmp_abs(nm, f'{nm}/tau2', pg['tau2'], R['tau2'])
    dt = R.get('tau2_detail')
    if dt and c['name'] != 'exact_fit' and not undefined(dt.get('metafor_default')) and not undefined(pg['tau2']):
        d1 = abs(float(pg['tau2']) - float(dt['metafor_default'])); cid = f'{nm}/tau2-metafor-default-call'
        txt = f'page={float(pg["tau2"]):.10g} metafor(default control)={float(dt["metafor_default"]):.10g} |diff|={d1:.3g}; metafor(control tol=1e-13)={dt.get("metafor_tight")}; textbook PM (uniroot)={dt.get("textbook_PM")}'
        if d1 <= DET_TOL: rec(nm, cid, True, txt)
        elif not undefined(dt.get('metafor_tight')) and abs(float(pg['tau2']) - float(dt['metafor_tight'])) <= DET_TOL:
            rows.append((nm, cid, 'EXPLAINED', txt + '  [R side: metafor solves the Paule-Mandel root with a coarse default uniroot tolerance; at tol=1e-13 it equals the page]'))
        else: rec(nm, cid, False, txt)
    if c.get('dosresmeta'):
        dr = R.get('dosresmeta', {})
        if 'error' in dr or 'coef' not in dr: rec(nm, f'{nm}/dosresmeta', False, f'dosresmeta did not run: {dr.get("error", dr)}')
        else:
            pu = pg['fits']['A']['slope']; cid = f'{nm}/dosresmeta-slope'; dd = abs(pu - dr['coef'])
            txt = f'page slope={pu:.10g} dosresmeta={dr["coef"]:.10g} |diff|={dd:.3g} tol={DET_TOL:g}; GLS with the covariance matrices dosresmeta built={dr["slope_from_dosresmeta_covariance"]:.10g}'
            if dd <= DET_TOL: rec(nm, cid, True, txt)
            elif abs(dr['coef'] - dr['slope_from_dosresmeta_covariance']) <= DET_TOL:
                rows.append((nm, cid, 'EXPLAINED', txt + '  [R side: covariance="md" builds its within-study matrix from a pooled study variance, not the arms own SEs (printed in the log); its slope is exactly the GLS with that matrix, and with equal SEs inside studies it equals the page (see the _equalse case)]'))
            else: rec(nm, cid, False, txt)
            print(f'  dosresmeta {dr["version"]}: {dr["call"]}; slope={dr["coef"]}')
    if c['covariate']: cmp_abs(nm, f'{nm}/covariateBeta', pg['covariateBeta'], R['covariateBeta'])
    doses = pg['doses']
    for t, cur in pg['curves'].items():
        rc = R['curves'].get(t)
        if rc is None: rec(nm, f'{nm}/curve/{t}', False, 'treatment missing in R'); continue
        worst = max(abs(a - b) for a, b in zip(cur, rc))
        rec(nm, f'{nm}/curve/{t}', worst <= DET_TOL, f'max |f(d)-f(0)| diff over {len(doses)} doses = {worst:.3g} tol={DET_TOL:g}')
    if not c['freeBaseline'] and 'target' in R:
        for t in pg['stats']:
            if t == c['reference']: continue
            cmp_abs(nm, f'{nm}/target/{t}', pg['stats'][t]['target'], R['target'][t])
            cmp_abs(nm, f'{nm}/auc/{t}', pg['stats'][t]['auc'], R['auc'][t])
    if c['model'] in ('emax', 'hill'):
        for t, f in pg['fits'].items():
            if t in R['par'] and R['par'][t]:
                print(f'  info {nm} {t}: page ED50={f.get("ed50")} hill={f.get("hill")}  R par={R["par"][t]}')

# page vs MBNMAdose
for nm, b in bayes.items():
    if 'error' in b: rec('bayes/' + nm, f'bayes/{nm}/run', False, f'MBNMAdose run failed: {b["error"]}'); continue
    for r in b['rows']:
        cid = f'bayes/{nm}/{r["agent"]}@{r["dose"]:g}'
        if r['rhat_max'] > 1.05 or r['n_eff_min'] < 400: rec('bayes/' + nm, cid + '/convergence', False, f'chains not converged: Rhat={r["rhat_max"]:.3f} nEff={r["n_eff_min"]:.0f} (no comparison is made on unconverged chains)'); continue
        diag = f'Rhat<={r["rhat_max"]:.3f} nEff>={r["n_eff_min"]:.0f} chains={b["chains"]} iter={b["iter"]} seed={b["seed"]}'
        if 'is_mean' not in r:   # conjugate model (flat priors, normal likelihood): the posterior mean IS the page's weighted-least-squares estimate
            tol = 3 * r['mcse']; d = abs(r['post_mean'] - r['page'])
            rec('bayes/' + nm, cid, d <= tol, f'page LS estimate={r["page"]:.6g} posterior mean={r["post_mean"]:.6g} sd={r["post_sd"]:.3g} MCSE={r["mcse"]:.3g} |diff|={d:.3g} 3xMCSE={tol:.3g} {diag}')
            continue
        # nonlinear curve: (1) MBNMAdose's posterior mean must equal the posterior mean under the page's likelihood, computed independently
        # by importance sampling (same model and priors); (2) the page's MLE is the joint posterior MODE under flat priors, not the mean.
        tol = 3 * math.hypot(r['mcse'], r['is_mcse']); d = abs(r['post_mean'] - r['is_mean'])
        rec('bayes/' + nm, cid + '/jags-vs-exact-posterior-mean', d <= tol, f'MBNMAdose posterior mean={r["post_mean"]:.6g} (MCSE {r["mcse"]:.3g}) exact-likelihood posterior mean={r["is_mean"]:.6g} (IS MCSE {r["is_mcse"]:.3g}) |diff|={d:.3g} 3xMCSE={tol:.3g} {diag}')
        d2 = abs(r['page'] - r['post_mean']); tol2 = 3 * r['mcse']; txt = f'page MLE={r["page"]:.6g} posterior mean={r["post_mean"]:.6g} sd={r["post_sd"]:.3g} |diff|={d2:.3g} = {d2 / r["post_sd"]:.2f} posterior sd, 3xMCSE={tol2:.3g}'
        if d2 <= tol2: rec('bayes/' + nm, cid + '/mle-vs-posterior-mean', True, txt)
        elif d <= tol: rows.append(('bayes/' + nm, cid + '/mle-vs-posterior-mean', 'EXPLAINED', txt + '  [estimand: MLE = posterior mode, MBNMAdose reports the mean; the mean equals the exact posterior mean under the page likelihood, so the models agree]'))
        else: rec('bayes/' + nm, cid + '/mle-vs-posterior-mean', False, txt)
    print(f'  {nm}: MBNMAdose {b["package"]} posterior SUCRA at target dose (information only): {b["sucra"]}')

# rank / SUCRA: page study-bootstrap vs independent R study-bootstrap
if boot:
    pb = cases['rank']['bootstrap']; N1 = pb['validRank']; N2 = boot['valid']
    print(f'  page bootstrap: iterations={pb["iterations"]} seed={pb["seed"]} valid ranks={N1} | R bootstrap: B={boot["B"]} seed={boot["seed"]} valid={N2} ({boot["generator"]})')
    for t in boot['pBest']:
        p1, p2 = pb['pBest'][t], boot['pBest'][t]
        se = math.sqrt(p1 * (1 - p1) / N1 + p2 * (1 - p2) / N2); d = abs(p1 - p2)
        rec('rank', f'rank/pbest/{t}', d <= 3 * se if se > 0 else d == 0, f'page P(best)={p1:.4f} R={p2:.4f} |diff|={d:.4f} 3xMCSE={3*se:.4f}')
        s1, s2 = pb['sucra'][t], boot['sucra'][t]; sd = boot['sucraSd'][t]
        se = sd * math.sqrt(1 / N1 + 1 / N2); d = abs(s1 - s2)
        rec('rank', f'rank/sucra/{t}', d <= 3 * se if se > 0 else d == 0, f'page SUCRA={s1:.4f} R={s2:.4f} |diff|={d:.4f} 3xMCSE={3*se:.4f} (per-replicate sd={sd:.3f})')
    for t, p in pb['point'].items():
        if t in boot['point']: cmp_abs('rank', f'rank/point/{t}', p, boot['point'][t])
    # SUCRA from rank probabilities is exact arithmetic: check R's own numbers
    K = len(boot['pBest'])
    for t, rp in boot['rankProb'].items():
        s = sum((K - (i + 1)) * p for i, p in enumerate(rp)) / (K - 1)
        cmp_abs('rank', f'rank/sucra-formula/{t}', s, boot['sucra'][t], 1e-12)

by = collections.OrderedDict()
for panel, cid, status, text in rows:
    print(f'{status:9s} {panel:28s} {cid:42s} {text}')
    by.setdefault(panel, collections.Counter())[status] += 1
print('\n== per panel: PASS / EXPLAINED / DIFF ==')
for p, c in by.items(): print(f'{p:28s} {c["PASS"]:4d} {c["EXPLAINED"]:4d} {c["DIFF"]:4d}')
tot = collections.Counter(s for _, _, s, _ in rows); print('TOTAL', dict(tot))
sys.exit(1 if tot['DIFF'] else 0)
