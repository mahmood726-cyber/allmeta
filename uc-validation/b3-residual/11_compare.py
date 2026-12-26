# Joins the page-engine outputs (page_raw/*.json, 02_*.csv, 04_*) with the R outputs and writes 11_comparison.csv + summary.
import csv, json, math
rows = []
def add(group, claim, pkg, page, r, tol):
    ok = (page is not None and r is not None and abs(page - r) <= tol) if not (isinstance(r, float) and math.isnan(r)) else False
    rows.append(dict(group=group, claim=claim, R_source=pkg, page=page, R=r, abs_diff=None if page is None or r is None else abs(page - r), tol=tol, agree=ok))
rd = lambda f: list(csv.DictReader(open(f)))
fl = lambda x: None if x in (None, '', 'NA') else float(x)

# 1 Peters / Harbord
R = {(r['data'], r['method']): r for r in rd('01_peters_harbord_R.csv')}
for r in rd('02_peters_harbord_page.csv'):
    q = R[(r['data'], r['method'])]
    add('peters_harbord', f"{r['method']} t, {r['data']} (k {q['k']})", 'meta::metabias', fl(r['statistic']), fl(q['statistic']), 1e-6)
    add('peters_harbord', f"{r['method']} p, {r['data']}", 'meta::metabias', fl(r['p']), fl(q['p']), 1e-6)

# 2 Copas orthogonal line + grid
page = json.load(open('04_copas_page_results.json')); line = rd('03_copas_R_line.csv')
for i, (pl, rl) in enumerate(zip(page['orthogonal_line'], line)):
    for pk, rk, tol in (('te_adj', 'TE', 1e-6), ('se_adj', 'seTE', 1e-6), ('lo', 'lower', 1e-6), ('hi', 'upper', 1e-6), ('rho', 'rho', 1e-6), ('tau', 'tau', 1e-6), ('pval_rsb', 'pval.rsb', 1e-6), ('n_unpubl', 'N.unpubl', 1e-6)):
        add('copas_line', f"row {i+1} publprob {float(rl['publprob']):.3f}: {pk}", 'metasens::copas', pl[pk], fl(rl[rk]), tol)
pg = {(r['i'], r['j']): fl(r['TE']) for r in rd('04_copas_page_grid.csv')}
for r in rd('03_copas_R_grid.csv'):
    add('copas_grid', f"TE at gamma0[{r['i']}], gamma1[{r['j']}]", 'metasens::copas TE.contour', pg[(r['i'], r['j'])], fl(r['TE']), 1e-4)

# 3 registry
reg = json.load(open('page_raw/registry.json')); Rr = {(r['case'], r['quantity']): fl(r['R']) for r in rd('06_registry_R.csv')}
for c, o in reg.items():
    for side, key in (('pub', 'published'), ('complete', 'complete')):
        for q, pk in (('mu', 'mu'), ('se', 'se'), ('ciLo', 'ciLo'), ('ciHi', 'ciHi'), ('tau2', 'tau2'), ('piLo', 'piLo'), ('piHi', 'piHi')):
            add('registry_pubbias', f"{c} {side} {q}", 'metafor::rma PM (z); PI t_{k-1}', o[key][q], Rr[(c, f'{side}_{q}')], 1e-5)
        add('registry_pubbias', f"{c} {side} I2 (%)", 'metafor::rma PM', o[key]['i2'], Rr[(c, f'{side}_I2')], 1e-4)
    add('registry_pubbias', f"{c} measured shift", 'metafor', o['measuredShift'], Rr[(c, 'shift')], 1e-6)
    add('registry_pubbias', f"{c} Egger intercept", 'stats::lm', o['egger']['intercept'], Rr[(c, 'egger_intercept')], 1e-6)
    add('registry_pubbias', f"{c} Egger p", 'stats::lm', o['egger']['p'], Rr[(c, 'egger_p')], 1e-6)

# 4 p-curve
pc = json.load(open('page_raw/pcurve.json')); Rp = {(r['set'], r['quantity']): fl(r['R']) for r in rd('07_pcurve_R.csv')}
for s, o in pc.items():
    for i, v in enumerate(o['plot_observed']): add('pcurve_bins', f"{s} bin {i+1} (%)", 'independent R (cut, table)', v, Rp[(s, f'bin{i+1}')], 1e-9)
    for q in ('fisher_chisq', 'fisher_p', 'skew_full_z', 'skew_full_p', 'skew_half_z', 'skew_half_p', 'ncp33', 'flat_full_z', 'flat_full_p', 'flat_half_z', 'flat_half_p'):
        add('pcurve_tests', f"{s} {q}", 'published formulas in R (no package)', o[q], Rp[(s, q)], 1e-8)
    for q in ('pu_est', 'pu_ci_lb', 'pu_ci_ub', 'pu_L0', 'pu_pval0'):
        add('pcurve_puniform', f"{s} {q}", 'puniform 0.2.8', o[q], Rp[(s, q)], 5e-4)

# 5 LFK
lf = json.load(open('page_raw/lfk.json')); Rl = {(r['data'], r['k']): r for r in rd('08_lfk_R.csv')}
key = {'hackshaw': ('hackshaw1998', '37'), 'bcg_logrr': ('bcg_logrr', '13'), 'hackshaw_first12': ('hackshaw1998', '12')}
for n, o in lf.items():
    q = Rl[key[n]]; v = o['lfk']['lfk']
    add('lfk', f"{n} LFK vs metasens::lfkindex", 'metasens::lfkindex', v, fl(q['lfkindex_metasens']), 1e-6)
    add('lfk', f"{n} LFK vs independent R recipe", 'independent R implementation, not a package', v, fl(q['independent_R_recipe']), 1e-6)

# 6 PET-PEESE LOO
pl = json.load(open('page_raw/petpeese_loo.json')); Rq = {r['drop']: r for r in rd('09_petpeese_loo_R.csv')}
for k, o in pl.items():
    if k.startswith('_'): continue
    q = Rq['0' if k == 'full' else k]; tag = 'full' if k == 'full' else f'drop {k}'
    for name, pv, rk in (('FE', o['fe']['mean'], 'fe'), ('FE SE', o['fe']['se'], 'fe_se'), ('PET intercept', o['pet']['b0'], 'pet'), ('PET SE', o['pet']['seB0'], 'pet_se'), ('PEESE intercept', o['peese']['b0'], 'peese'), ('PEESE SE', o['peese']['seB0'], 'peese_se')):
        add('petpeese_loo', f"{tag} {name}", 'metafor FE / stats::lm weighted', pv, fl(q[rk]), 1e-8)

# 7 limit-ma LOO
ll = json.load(open('page_raw/limit_loo.json')); Rm = {r['drop']: r for r in rd('10_limit_loo_R.csv')}
m = ll['main']; q = Rm['0']
for name, pv, rk in (('limit est', m['limit_est'], 'limit_est'), ('limit SE', m['limit_se'], 'limit_se'), ('limit CI low', m['limit_ci_lo'], 'ci_low'), ('limit CI high', m['limit_ci_hi'], 'ci_high'), ('RE est', m['re_est'], 're_est'), ('tau2 DL', m['tau2_dl'], 'tau2')):
    add('limit_loo', f"full {name}", 'metasens::limitmeta beta0 (DL)', pv, fl(q[rk]), 1e-6)
for o in ll['loo']['rows']:
    q = Rm[str(o['dropped'])]
    for name, rk in (('limit_est', 'limit_est'), ('limit_se', 'limit_se'), ('ci_low', 'ci_low'), ('ci_high', 'ci_high'), ('re_est', 're_est'), ('tau2', 'tau2')):
        add('limit_loo', f"drop {o['dropped']} {name}", 'metasens::limitmeta beta0 (DL)', o[name], fl(q[rk]), 1e-6)

# 3b informational: same registry quantities against R at metafor's DEFAULT PM convergence (tol 1e-5): the size of the R-setting effect
Rd = {(r['case'], r['quantity']): fl(r['R']) for r in rd('06_registry_R_default_tol.csv')}
dd = []
for c, o in reg.items():
    for side, key in (('pub', 'published'), ('complete', 'complete')):
        for q in ('mu', 'se', 'ciLo', 'ciHi', 'tau2', 'piLo', 'piHi'): dd.append(abs(o[key][q] - Rd[(c, f'{side}_{q}')]))
print('registry vs R at metafor DEFAULT PM tol: max |diff| = %.3g (n=%d)' % (max(dd), len(dd)))
w = csv.DictWriter(open('11_comparison.csv', 'w', newline=''), fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
from collections import defaultdict
S = defaultdict(lambda: [0, 0, 0.0])
for r in rows:
    s = S[r['group']]; s[0] += 1; s[1] += bool(r['agree']); s[2] = max(s[2], r['abs_diff'] if r['abs_diff'] is not None else float('inf'))
print(f"{'group':18s} n  agree  max|diff|")
for g, (n, a, d) in S.items(): print(f"{g:18s} {n:4d} {a:4d}  {d:.3g}")
bad = [r for r in rows if not r['agree']]
print(len(bad), 'rows disagree'); [print(' ', r['group'], r['claim'], r['page'], r['R'], r['abs_diff']) for r in bad[:60]]
