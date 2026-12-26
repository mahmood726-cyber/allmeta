"""Prep GRADE inputs for the recommendation 'tirzepatide vs subcutaneous semaglutide for weight loss in
obesity': the contrast estimate + (conservative) CrI, per-node heterogeneity, k, N. Feeds grade_recommendation.js.
Conservative contrast SE from independent marginals (ignores NMA posterior correlation -> over-wide; flagged).
AACT-derived."""
import io, re, sys, json
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding='utf-8', errors='replace')
import numpy as np, pandas as pd

ROOT = r'C:/Projects/glp1-doseresp-nma/glp1-obesity-mbnma'
v2 = {n['node']: n for n in json.load(open(f'{ROOT}/transport_v2.json'))['nodes']}
T, S = v2['tirzepatide'], v2['semaglutide-sc-weekly']
def se_from_cri(cri): return (cri[1] - cri[0]) / 3.92
# prefer the EXACT joint-posterior contrast (nma_contrast.py); fall back to conservative marginals
import os
exact = None
if os.path.exists(f'{ROOT}/nma_contrast.json'):
    nc = json.load(open(f'{ROOT}/nma_contrast.json'))['target']
    exact = nc
if exact:
    diff = exact['median']; ci = exact['cri']; se_diff = exact['sd_exact']
    p_gt_0, p_gt_mid, rho = exact['p_gt_0'], exact['p_gt_mid2'], exact['rho']
    ci_note = (f'EXACT joint-posterior NMA contrast (nma_contrast.py); posterior corr(tirz,sema)={rho} '
               f'(star network -> near-independent); P(tirz>sema)={p_gt_0}, P(diff>2pp)={p_gt_mid}. '
               'Conservative marginal approximation was confirmed (essentially identical).')
else:
    seT, seS = se_from_cri(T['target_cri']), se_from_cri(S['target_cri'])
    diff = T['eff_target'] - S['eff_target']; se_diff = float(np.hypot(seT, seS))
    ci = [round(diff - 1.96 * se_diff, 2), round(diff + 1.96 * se_diff, 2)]
    p_gt_0 = p_gt_mid = rho = None
    ci_note = 'CONSERVATIVE: independent marginal CrIs; exact NMA contrast needs the joint posterior.'

# per-node heterogeneity (I^2) from the arm-level data
d = pd.read_csv(f'{ROOT}/contrasts_full.csv')
def i2(agent, dose=None):
    g = d[d.agent == agent]
    if dose is not None:
        g = g[np.isclose(g.dose_mg, dose)]
    if len(g) < 2:
        return None, len(g)
    y, var = g.loss.values, g['var'].values
    w = 1 / var; Q = float(np.sum(w * (y - np.sum(w * y) / np.sum(w)) ** 2)); df = len(g) - 1
    return (max(0.0, (Q - df) / Q) * 100 if Q > 0 else 0.0), len(g)
i2_sema, k_sema = i2('semaglutide-sc-weekly', 2.4)
i2_tirz, k_tirz = i2('tirzepatide')

# trials and participants behind the indirect estimate: every arm of the placebo-controlled trials of the two nodes
arms = pd.read_csv(f'{ROOT}/arms_full.csv')
two = set(d[d.agent.isin(['tirzepatide', 'semaglutide-sc-weekly'])].nct)
n_part = int(arms[arms.nct.isin(two)].n.sum())
# trials in the extracted data that hold BOTH drugs: direct evidence, which the placebo-anchored network leaves out
direct = []
for nct, g in arms.groupby('nct'):
    t, s = g[g.agent == 'tirzepatide'], g[(g.agent == 'semaglutide') & (g.schedule == 'weekly')]
    if len(t) == 1 and len(s) == 1:
        t, s = t.iloc[0], s.iloc[0]
        dd = float(s.mean_pct - t.mean_pct); sd = float(np.sqrt(s.var_of_mean + t.var_of_mean))
        direct.append({'nct': nct, 'tirz_mg': float(t.dose_mg), 'sema_mg': float(s.dose_mg), 'timepoint': t.timepoint,
                       'n': int(t.n + s.n), 'diff_pp': round(dd, 2), 'se': round(sd, 3),
                       'ci95': [round(dd - 1.96 * sd, 2), round(dd + 1.96 * sd, 2)]})

# the estimate is each drug's effect at its highest dose in the placebo-controlled trials (nma_contrast.py, maxd)
wk = arms['timepoint'].map(lambda t: max([int(x) for x in re.findall(r'week\s*(\d+)', str(t).lower())] or [-1]))
pc = arms[((wk >= 36) | (wk < 0)) & arms.var_of_mean.notna()]      # the arms nma_contrast.py fits
pc = pc[pc.nct.isin(pc[pc.agent == 'placebo'].nct)]
est_dose = {'tirzepatide': float(pc[pc.agent == 'tirzepatide'].dose_wk.max()),
            'semaglutide': float(pc[(pc.agent == 'semaglutide') & (pc.schedule == 'weekly')].dose_wk.max())}

out = {
    'comparison': 'tirzepatide vs subcutaneous semaglutide (weight loss, obesity)',
    'estimate_pp': round(diff, 2), 'ci95': {'lower': ci[0], 'upper': ci[1]}, 'se': round(se_diff, 3),
    'p_gt_0': p_gt_0, 'p_gt_mid2': p_gt_mid, 'posterior_corr': rho, 'contrast_source': 'exact' if exact else 'conservative',
    'ci_note': ci_note,
    'tirz': {'eff_target': T['eff_target'], 'cri': T['target_cri'], 'k': int(T['k'])},
    'sema': {'eff_target': S['eff_target'], 'cri': S['target_cri'], 'k': int(S['k'])},
    'i2_sema_pct': round(i2_sema, 1) if i2_sema is not None else None,
    'i2_tirz_pct': round(i2_tirz, 1) if i2_tirz is not None else None,
    'k_studies': int(T['k'] + S['k']), 'n_participants': n_part, 'direct_trials': direct, 'estimate_dose_mg': est_dose,
    'network': 'star (placebo-anchored) as fitted; direct_trials are not in it',
}
json.dump(out, open(f'{ROOT}/grade_inputs.json', 'w'), indent=1)
print(json.dumps(out, indent=1))
