#!/usr/bin/env python3
"""Compare flat page/R result maps. Keys are "group|field"; values number, string, bool or null (refused / NA).
usage: compare.py PANEL page.json r.json [--tol 1e-6] [--tols tols.json] [--expected expected.json] [--ll-field logLik]
Every difference is printed. Exit 1 on any unexplained difference, any page refusal where R answered, or nothing compared.
Likelihood adjudication: where a group has ll-field on both sides and the page's is higher than R's by more than 1e-8
(absolute), the other differing fields of that group are listed as page_higher_likelihood (R stopped at a worse optimum), not failed.
Where R's is higher, the page is at fault and the group fails. expected.json: [{"key": regex, "reason": text}] for differences with a known cause."""
import argparse, json, math, re, sys
ap = argparse.ArgumentParser()
ap.add_argument('panel'); ap.add_argument('page'); ap.add_argument('r')
ap.add_argument('--tol', type=float, default=1e-6); ap.add_argument('--tols'); ap.add_argument('--expected'); ap.add_argument('--ll-field', default='logLik')
ap.add_argument('--ll-tol', type=float, default=1e-8); ap.add_argument('--allow-missing', action='store_true')
a = ap.parse_args()
page, r = json.load(open(a.page)), json.load(open(a.r))
tols = json.load(open(a.tols)) if a.tols else {}
expected = json.load(open(a.expected)) if a.expected else []
num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
def tol_for(key):
    for pat, t in tols.items():
        if re.search(pat, key): return t
    return a.tol
cnt = dict(compared=0, agree=0, differ=0, explained=0, page_higher_likelihood=0, both_refused=0, page_refused_R_answered=0, R_refused_page_answered=0, missing_in_R=0)
diffs, explained, higher, rrefused, notes = [], [], [], [], []; maxd = {}
groups = {}
for k in page: groups.setdefault(k.rsplit('|', 1)[0], []).append(k)
ll_verdict = {}
for g in groups:
    kp, kr = g + '|' + a.ll_field, g + '|' + a.ll_field
    lp, lr = page.get(kp), r.get(kr)
    if num(lp) and num(lr):
        ll_verdict[g] = 'page_higher' if lp > lr + a.ll_tol else ('R_higher' if lr > lp + a.ll_tol else 'same')
for key, pv in page.items():
    g, field = key.rsplit('|', 1)
    if field == 'refusal': notes.append('PAGE_REFUSAL_TEXT ' + key + ' = ' + str(pv)); continue
    if key not in r:
        cnt['missing_in_R'] += 1
        if not a.allow_missing: diffs.append((key, 'no R value'))
        continue
    rv = r[key]
    if pv is None and rv is None: cnt['both_refused'] += 1; continue
    if pv is None:
        cnt['page_refused_R_answered'] += 1
        ex = next((e for e in expected if re.search(e['key'], key)), None)
        (explained if ex else diffs).append((key, 'page refused, R = %r' % (rv,) + (' [%s]' % ex['reason'] if ex else ''))); continue
    if rv is None: cnt['R_refused_page_answered'] += 1; rrefused.append(key); continue
    cnt['compared'] += 1
    if num(pv) and num(rv):
        d = abs(pv - rv); ok = d <= tol_for(key) * max(1.0, abs(rv))
        if not ok: maxd[field] = max(maxd.get(field, 0), d)
        else: maxd.setdefault(field, 0); maxd[field] = max(maxd[field], d)
    else: ok = pv == rv
    if ok: cnt['agree'] += 1; continue
    v = ll_verdict.get(g)
    if v == 'page_higher' and field != a.ll_field:
        cnt['page_higher_likelihood'] += 1; higher.append((key, pv, rv)); continue
    ex = next((e for e in expected if re.search(e['key'], key)), None)
    if ex: cnt['explained'] += 1; explained.append((key, pv, rv, ex['reason'])); continue
    cnt['differ'] += 1; diffs.append((key, pv, rv, 'R has the higher likelihood' if v == 'R_higher' else ''))
print(a.panel, json.dumps(cnt))
print('max |page-R| per field among compared numbers:', {k: float('%.3g' % v) for k, v in sorted(maxd.items())})
for t in explained[:100]: print('EXPLAINED', *t)
for t in higher[:100]: print('PAGE_HIGHER_LIKELIHOOD', *t)
for k in rrefused[:40]: print('R_REFUSED', k, 'page =', page[k])
for t in notes[:40]: print(t)
for t in diffs[:300]: print('DIFF', *t)
json.dump(dict(panel=a.panel, counts=cnt, diffs=[list(map(str, t)) for t in diffs[:500]], explained=[list(map(str, t)) for t in explained[:500]], page_higher=[list(map(str, t)) for t in higher[:500]], maxdiff=maxd), open(a.page.replace('page', 'report'), 'w'), indent=1)
sys.exit(1 if diffs or not cnt['compared'] else 0)
