"""Compare page engine (page_engine.cjs JSON) with R (r_engine.R JSON). Usage: compare.py in.json page.json r.json [hub.json]
Rows: SAME = same estimand, must agree within TOL; FORMULA = page vs an independent R re-implementation of the page's own
formula (proves whether a page/R gap is the method); ESTIMAND = page vs the R package where the page computes a different
quantity; reported, never hidden, and fail only through the SAME/FORMULA rows and the explicit expected-gap check below."""
import json, sys, math
TOL = 1e-6
TOL_SEL = 1e-5     # selmodel: R's nlminb stops on rel.tol and the SE is a numDeriv Hessian, both coarser than 1e-6
TOL_COPAS = 1e-4   # metasens::copas: optim(L-BFGS-B) stops on factr = 1e7 (about 2e-9 in the objective); see copas/tests PREREG
TOL_COPAS_SE = 1e-3
TOL_HUBSEL = 5e-4  # shared/selmodel.js states mu within 3e-4 of metafor (Nelder-Mead); tau2 1e-5 relative
inp = {d['id']: d for d in json.load(open(sys.argv[1]))['datasets']}
def unwrap(x):
    if isinstance(x, list): return x[0] if len(x) == 1 and not isinstance(x[0], (dict, list)) else [unwrap(i) for i in x]
    if isinstance(x, dict): return {k: unwrap(v) for k, v in x.items()}
    return x
pg, rr = json.load(open(sys.argv[2])), unwrap(json.load(open(sys.argv[3])))
rows = []
def add(kind, ds, what, a, b, tol=TOL, lik=None):
    if isinstance(a, dict) or isinstance(b, dict): rows.append((kind, ds, what, a, b, None, 'ERROR')); return
    if a is None or b is None: rows.append((kind, ds, what, a, b, None, 'n/a(R fit failed)' if kind == 'ESTIMAND' else 'MISSING')); return
    diff = abs(a - b); ok = diff <= tol * max(1.0, abs(b))
    res = 'info' if kind == 'ESTIMAND' else ('pass' if ok else 'FAIL')
    if res == 'FAIL' and lik and lik.get('atR') is not None:
        # R's nlminb can stop short of the optimum on a flat likelihood. Explained only if (1) the page objective at R's solution
        # equals R's own logLik (same function) and (2) the page's optimum is at least as good as R's (R not better by > 1e-9).
        gap = lik['atR'] - lik['page']; same_fn = lik.get('llR') is not None and abs(-lik['atR'] - lik['llR']) <= 1e-6 * max(1, abs(lik['llR']))
        if same_fn and gap >= -1e-9: res = 'R-stopped-short(dLL=%.1e)' % gap
        else: what += '  [nll at R solution - nll at page optimum = %.3e; objective equal to R logLik: %s]' % (gap, same_fn)
    rows.append((kind, ds, what, a, b, diff, res))
for ds, P in pg.items():
    R = rr[ds]
    add('SAME', ds, 'REML tau2', P['tau2'], R['tau2'])
    for f in ('theta', 'se', 'ci_lower', 'ci_upper'): add('SAME', ds, 'REML ' + f, P['step']['unadj'][f], R['unadj'][f])
    add('SAME', ds, 'step fixed-weight theta vs selmodel(stepfun, delta fixed)', P['step']['theta'], R['step_selmodel'].get('theta') if isinstance(R['step_selmodel'], dict) else None, TOL_SEL, P.get('stepLik'))
    add('SAME', ds, 'step fixed-weight se vs selmodel', P['step']['se'], R['step_selmodel'].get('se'), TOL_SEL, P.get('stepLik'))
    add('SAME', ds, 'beta (one-step 0.5) theta vs selmodel(stepfun .05, delta .5)', P['beta']['theta'], R['beta_selmodel'].get('theta'), TOL_SEL, P.get('betaLik'))
    add('SAME', ds, 'beta (one-step 0.5) se vs selmodel', P['beta']['se'], R['beta_selmodel'].get('se'), TOL_SEL, P.get('betaLik'))
    for nm_, key_ in (('step', 'stepLik'), ('beta', 'betaLik')):
        L_ = P.get(key_)
        if isinstance(L_, dict) and L_.get('llR') is not None: add('SAME', ds, 'selection model %s: page log-likelihood at the R solution vs R logLik' % nm_, -L_['atR'], L_['llR'])
    # copas grid
    pc, rc = P['copasBounds']['contour'], R['copas_bounds']
    if not isinstance(rc, list): rc = [rc]
    add('FORMULA', ds, 'copas grid: number of admissible (gamma0,gamma1)', len(pc), len(rc), 0)
    for a_, b_ in zip(pc, rc):
        add('FORMULA', ds, 'copas grid theta g0=%g g1=%g' % (b_['gamma0'], b_['gamma1']), a_['theta'], b_['theta'])
        add('FORMULA', ds, 'copas grid meanSelProb g0=%g g1=%g' % (b_['gamma0'], b_['gamma1']), a_['meanSelProb'], b_['meanSelProb'])
    ms = R['metasens']; ca = P['copasAdj']
    add('SAME', ds, 'Copas unadjusted (page REML fit passed to the core) vs metafor REML', ca.get('theta_unadj'), R['unadj']['theta'])
    if isinstance(ms, dict) and 'TE_adjust' in ms:
        add('SAME', ds, 'Copas adjusted estimate vs metasens::copas TE.adjust', ca.get('theta_adj'), ms['TE_adjust'], TOL_COPAS)
        add('SAME', ds, 'Copas adjusted SE vs metasens::copas seTE.adjust', ca.get('se_adj'), ms['seTE_adjust'], TOL_COPAS_SE)
    else:
        rows.append(('SAME', ds, 'metasens::copas did not run: %s' % (ms.get('error') if isinstance(ms, dict) else ms), None, None, None, 'R-REFUSED'))
    for nm in inp[ds]['clusters']:
        C = P['crve'][nm]; F = R['crve_formula'][nm]
        if 'error' in C: rows.append(('FORMULA', ds, 'crve ' + nm, C, None, None, 'ERROR')); continue
        add('FORMULA', ds, 'selection-CRVE adjusted theta (page iteration, %s)' % nm, C['thetaAdjusted'], F['thetaAdjusted'])
        add('ESTIMAND', ds, 'selection-CRVE theta (bin-frequency weights) vs selmodel ML, steps .025 .05 .5 1 (%s)' % nm, C['thetaAdjusted'], R['crve_selmodel'].get('theta') if isinstance(R['crve_selmodel'], dict) else None, 1e99)
        cs = R['crve_cs'][nm]
        if isinstance(cs, dict) and 'se' in cs:
            add('SAME', ds, 'selection-CRVE CR2 SE vs clubSandwich, weights 1/(l v) (%s)' % nm, C['seRobust'], cs['se'])
            add('SAME', ds, 'selection-CRVE CR2 df vs clubSandwich (%s)' % nm, C['df'], cs['df'])
        c2, r2 = P['cr2'][nm], R['cr2'][nm]
        if isinstance(r2, dict) and 'se' in r2:
            for f in ('theta', 'se', 'df', 'p'): add('SAME', ds, 'CR2 %s vs clubSandwich (%s)' % (f, nm), c2.get(f) if isinstance(c2, dict) else None, r2[f])
        else: rows.append(('SAME', ds, 'clubSandwich failed (%s): %s' % (nm, r2), None, None, None, 'R-REFUSED'))
        c3, r3 = P['cr2w'][nm], R['cr2w'][nm]
        if isinstance(r3, dict) and 'se' in r3:
            for f in ('theta', 'se', 'df', 'p'): add('SAME', ds, 'CR2 weights != 1/v, %s vs clubSandwich (%s)' % (f, nm), c3.get(f) if isinstance(c3, dict) else None, r3[f])
        else: rows.append(('SAME', ds, 'clubSandwich (weighted) failed (%s): %s' % (nm, r3), None, None, None, 'R-REFUSED'))
ok_res = lambda x: x in ('pass', 'info', 'both-refused') or x.startswith('R-stopped') or x.startswith('n/a')
if len(sys.argv) > 4:
    hub = json.load(open(sys.argv[4]))
    for ds, H in hub.items():
        R = rr[ds]; hc = R['hub_copas_dl']
        if isinstance(hc, dict) and 'TE_adjust' in hc and 'TE_adjust' in H['copas']:
            add('HUB', ds, 'copas/ page engine (DL start) TE.adjust vs metasens::copas(metagen DL)', H['copas']['TE_adjust'], hc['TE_adjust'], TOL_COPAS)
            add('HUB', ds, 'copas/ page engine (DL start) seTE.adjust vs metasens', H['copas']['seTE_adjust'], hc['seTE_adjust'], TOL_COPAS_SE)
        else: rows.append(('HUB', ds, 'copas/ page engine vs metasens: %s | %s' % (H['copas'].get('error'), hc.get('error') if isinstance(hc, dict) else hc), None, None, None, 'both-refused' if 'error' in H['copas'] and isinstance(hc, dict) and 'error' in hc else 'MISSING'))
        hs = R['hub_sel']
        if isinstance(hs, dict) and 'mu' in hs and 'mu' in H['selmodel']:
            add('HUB', ds, 'pubbias-tests selection panel mu vs selmodel(stepfun .025, ML)', H['selmodel']['mu'], hs['mu'], TOL_HUBSEL)
            add('HUB', ds, 'pubbias-tests selection panel tau2 vs selmodel', H['selmodel']['tau2'], hs['tau2'], TOL_HUBSEL)
        else: rows.append(('HUB', ds, 'selection panel vs selmodel: %s | %s' % (H['selmodel'].get('error'), hs.get('error') if isinstance(hs, dict) else hs), None, None, None, 'both-refused' if 'error' in H['selmodel'] and isinstance(hs, dict) and 'error' in hs else 'MISSING'))
bad = [r for r in rows if not ok_res(r[6])]
print('%-8s %-16s %-78s %16s %16s %10s %s' % ('kind', 'dataset', 'quantity', 'page', 'R', 'diff', 'result'))
for r in rows:
    f = lambda x: ('%.10g' % x) if isinstance(x, (int, float)) else str(x)[:16]
    print('%-8s %-16s %-78s %16s %16s %10s %s' % (r[0], r[1], r[2][:78], f(r[3]), f(r[4]), '' if r[5] is None else '%.2e' % r[5], r[6]))
print('\nNOT PASSING (full text):')
for r in bad: print(' ', r[0], r[1], r[2], 'page', r[3], 'R', r[4], 'diff', r[5], r[6])
from collections import Counter
print('\nSUMMARY (tolerance %g, relative to max(1,|R|); ML/REML tau2 solved to 1e-12 on the R side)' % TOL)
groups = Counter()
for r in rows: groups[(r[0], r[6] if not ok_res(r[6]) else ('explained(R stopped short)' if r[6].startswith('R-stopped') else r[6]))] += 1
for k in sorted(groups): print(k[0], k[1], groups[k])
print('total rows', len(rows), 'not passing', len(bad))
json.dump([list(r) for r in rows], open('compare_rows.json', 'w'))
sys.exit(1 if bad else 0)
