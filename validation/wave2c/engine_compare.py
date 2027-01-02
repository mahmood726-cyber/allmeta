#!/usr/bin/env python3
"""Compare engine_page.cjs with engine_r.R. Prints every difference; exit 1 on any unexplained one.
Tolerance 1e-6 absolute (relative for values above 1) for deterministic quantities; both sides use tight tau2 convergence.
Usage: engine_compare.py page.json r.json"""
import json, math, sys
TOL = 1e-6
P, R = json.load(open(sys.argv[1])), json.load(open(sys.argv[2]))
num = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool) and math.isfinite(v)
cnt = dict(compared=0, agree=0, differ=0, refusal_mismatch=0); diffs = []; per = {}
def cmp(panel, key, pv, rv):
    c = per.setdefault(panel, dict(compared=0, agree=0, differ=0)); c['compared'] += 1; cnt['compared'] += 1
    if pv == rv or (num(pv) and num(rv) and abs(pv - rv) <= TOL * max(1.0, abs(rv))): c['agree'] += 1; cnt['agree'] += 1
    else: c['differ'] += 1; cnt['differ'] += 1; diffs.append((panel, key, pv, rv))
for id_, pr in P.items():
    rr = R[id_]
    e, re_ = pr.get('egger'), rr.get('egger')
    if e is None or re_ is None: cnt['refusal_mismatch'] += (e is None) != (re_ is None)
    else:
        for f in ('intercept', 'se', 't', 'p', 'df'): cmp('egger (shared/egger.js vs lm)', '%s.%s' % (id_, f), e[f], re_[f])
        cmp('egger (shared/egger.js vs metafor::regtest)', id_ + '.t', abs(e['t']), abs(re_['regtest_t'])); cmp('egger (shared/egger.js vs metafor::regtest)', id_ + '.p', e['p'], re_['regtest_p'])
    for m, pt in pr['trimfill'].items():
        rt = rr['trimfill'].get(m)
        if pt is None or rt is None:
            if (pt is None) != (rt is None): cnt['refusal_mismatch'] += 1; diffs.append(('trimfill', '%s.%s' % (id_, m), pt, rt))
            continue
        for f in ('k0', 'mu', 'se', 'tau2'): cmp('trim-and-fill %s (shared/trimfill.js vs metafor::trimfill L0)' % m, '%s.%s.%s' % (id_, m, f), pt[f], rt[f])
        cmp('trim-and-fill %s (shared/trimfill.js vs metafor::trimfill L0)' % m, '%s.%s.side' % (id_, m), pt['side'], rt['side'])
    ps, rs = pr.get('specs'), rr.get('specs')
    if not ps or not rs: cnt['refusal_mismatch'] += 1; diffs.append(('specs', id_, pr.get('err'), None)); continue
    for i, (a, b) in enumerate(zip(ps, rs)):
        if b.get('failed'): continue
        for f in ('theta', 'se', 'k', 'ciLo', 'ciHi', 'piLo', 'piHi', 'tau2', 'Q'): cmp('specification grid (shared/spec-collapse.js vs rma)', '%s.spec%d.%s' % (id_, i, f), a[f], b[f])
    for blk in ('weighted', 'naive'):
        if blk in rr:
            for f in ('theta', 'var', 'ciLo', 'ciHi'): cmp('%s interval (spec-collapse vs independent R)' % blk, '%s.%s.%s' % (id_, blk, f), pr[blk][f], rr[blk][f])
            cmp('concordance (spec-collapse vs R)', id_, pr['concordance'], rr['concordance'])
for k, c in per.items(): print('%-75s compared %6d agree %6d differ %4d' % (k, c['compared'], c['agree'], c['differ']))
print(json.dumps(cnt))
for d in diffs[:150]: print('DIFF', d)
sys.exit(1 if cnt['differ'] or cnt['refusal_mismatch'] or not cnt['compared'] else 0)
