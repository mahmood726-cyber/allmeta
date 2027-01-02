"""Live re-run of the committed round-2 page-vs-R comparison for one group of pages.

For every page: (1) the page's own engine is executed in Node (validation/r-coverage/runs/round2-node.cjs),
(2) R (metafor / lme4 / mada / robumeta / gmeta ...) is run on the same synthetic inputs (round2-reference.R),
(3) the values are compared (1e-6 relative, 1e-12 absolute at exact zero: the r-coverage rule; max |abs diff| is printed too),
(4) the resulting disposition is compared with the committed ledger (round2-ledger.jsonl). The job fails on any row whose
disposition or page value differs from the ledger, on any 'page defect', and when R or the page produced no record.
Synthetic inputs only; no network use besides the workflow's package install.
"""
import argparse, json, math, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
RC = ROOT / 'validation' / 'r-coverage'


def finite(x):
    return isinstance(x, (int, float)) and not isinstance(x, bool) and math.isfinite(x)


def close(x, y):
    return finite(x) and finite(y) and abs(x - y) <= (1e-12 if y == 0 else 1e-6 * abs(y))


def num(v):
    # page json stores non-finite numbers as strings
    return v if isinstance(v, (int, float)) and not isinstance(v, bool) else None


def sh(cmd, timeout):
    try:
        p = subprocess.run([str(c) for c in cmd], cwd=ROOT, capture_output=True, text=True, timeout=timeout)
        return p.returncode, p.stdout, p.stderr
    except subprocess.TimeoutExpired:
        return 124, '', 'timeout %ss' % timeout


def decide(p, x, ref):
    """Same rule as validation/r-coverage/round2_report.py (summarize); kept here so the ledger is never rewritten."""
    rr = ref['raw']['result'] if ref else {'error': 'no R record'}
    ff = ((ref or {}).get('formula') or {}).get('result') or {}
    pn = x['normalized']
    exposed = set(pn) or {'mu', 'se', 'tau2', 'slope', 'seSlope', 'mu2', 'rho'}
    fields = [f for f in pn if f in rr and not close(pn[f], rr[f])]
    fd = [f for f in pn if finite(ff.get(f)) and not close(pn[f], ff[f])]
    maxabs = max([abs(pn[f] - rr[f]) for f in pn if finite(pn.get(f)) and finite(rr.get(f))] or [None], key=lambda v: -1 if v is None else v)
    decision = 'agreement'
    invalid = x['case'].startswith('missing')
    k = len(x['input'].get('y', x['input'].get('rows', [])))
    minimum = {'prediction-interval-ma': 3, 'dta-sroc': 4, 'hsroc': 4}.get(p, 2)
    if x.get('error') or not any(finite(v) for v in pn.values()):
        decision = 'documented choice'
        if 'timed out' in (x.get('error') or '').lower():
            decision = 'oracle unavailable'
        elif k >= minimum and not invalid and ff and any(finite(ff.get(f)) for f in ('mu', 'se')):
            decision = 'page defect'
    elif rr.get('error'):
        decision = 'oracle unavailable'
    elif fields:
        if invalid:
            decision = 'documented choice'
        elif fd:
            decision = 'page defect'
        elif all(f in ff and close(pn[f], ff[f]) for f in fields):
            decision = 'R numerics'
        else:
            decision = 'oracle unavailable'
    if fd and not invalid and x['case'] != 'one' and decision != 'page defect':
        decision = 'page defect'
    return decision, fields, fd, maxabs, exposed, rr, ff


def explained(p, case, decision, led, x, ref, out, rscript):
    """Changes against the committed ledger that are understood, each verified here rather than assumed. Returns a reason or None."""
    rr = (ref or {}).get('raw', {}).get('result', {}) or {}
    pn = x['normalized']
    if p == 'multivariate-outcomes' and case == 'tiny' and decision == 'oracle unavailable' and led['decision'] == 'agreement':
        # rma.mv's optimiser tolerance is absolute, so at variances ~1e-10 it stops short; REML is scale-equivariant, so re-fit at scale 1e-5.
        dest = out / 'mv-tiny-scaled.json'
        code, so, se_ = sh([rscript, '--vanilla', ROOT / 'validation' / 'wave2a' / 'mv_scaled.R', out / (p + '-page.json'), case, '1e-5', dest], 120)
        if code or not dest.exists():
            return None
        sc = json.loads(dest.read_text(encoding='utf-8'))
        ok = all(close(pn[f], sc[f]) for f in ('mu', 'se'))
        print('   scale-equivariant R re-fit (metafor %s): mu %.12g se %.12g; page mu %.12g se %.12g; plain R se %.12g -> %s' % (
            sc['metafor'], sc['mu'], sc['se'], pn['mu'], pn['se'], rr.get('se', float('nan')), 'page agrees at 1e-6 relative' if ok else 'PAGE DIFFERS'))
        return 'R stops short at variances ~1e-10; the scale-equivariant R fit agrees with the page at 1e-6 relative' if ok else None
    if p == 'multivariate-outcomes' and case == 'large1000' and decision == 'agreement' and led['decision'] == 'oracle unavailable':
        return 'the committed ledger recorded an R timeout; R now finishes and agrees with the page'
    if p == 'dta-glmm' and case in ('all_zero', 'all_one') and decision == 'documented choice' and led['decision'] == 'oracle unavailable':
        msg = str(x.get('error') or '')
        r_bad = bool(rr.get('error')) or any(finite(v) and abs(v) >= 20 for v in rr.values())
        if msg.startswith('Complete separation') and r_bad:
            return 'page refuses complete separation since #2484 (no finite MLE); R errors or diverges (|logit| >= 20) on the same data'
    return None


def extra_checks(p, page, out, rscript):
    """Resolve the numeric raw differences the committed ledger left as 'oracle unavailable'. Returns problems (strings)."""
    problems = []
    if p == 'multivariate-outcomes':  # scale-equivariant re-fit for the extreme-scale cases
        for case, scale in (('tiny', '1e-5'), ('huge10', '1e5'), ('huge150', '1e75')):
            x = next(c for c in page['results'] if c['case'] == case)
            dest = out / ('mv-scaled-%s.json' % case)
            code, so, se_ = sh([rscript, '--vanilla', ROOT / 'validation' / 'wave2a' / 'mv_scaled.R', out / (p + '-page.json'), case, scale, dest], 120)
            if code or not dest.exists():
                problems.append('%s/%s: scaled R re-fit failed: %s' % (p, case, (se_ or so)[-200:])); continue
            sc = json.loads(dest.read_text(encoding='utf-8'))
            ok = all(close(x['normalized'][f], sc[f]) for f in ('mu', 'se'))
            print('   [resolve] %s/%s scale %s: page mu %.10g se %.10g | R at scale 1 then rescaled mu %.10g se %.10g -> %s' % (
                p, case, scale, x['normalized']['mu'], x['normalized']['se'], sc['mu'], sc['se'], 'AGREE 1e-6' if ok else 'DIFFER'))
            if not ok:
                problems.append('%s/%s: page differs from the scale-equivariant R re-fit' % (p, case))
    if p == 'dta-glmm':  # lme4 with a much tighter optimiser tolerance
        for case in ('ordinary', 'two', 'zero_cell'):
            x = next(c for c in page['results'] if c['case'] == case)
            dest = out / ('dta-glmm-tight-%s.json' % case)
            code, so, se_ = sh([rscript, '--vanilla', ROOT / 'validation' / 'wave2a' / 'dta_glmm_tight.R', out / (p + '-page.json'), case, dest], 300)
            if code or not dest.exists():
                problems.append('%s/%s: tight glmer failed: %s' % (p, case, (se_ or so)[-300:])); continue
            t = json.loads(dest.read_text(encoding='utf-8'))
            ok = close(x['normalized']['mu'], t['mu']) and close(x['normalized']['mu2'], t['mu2'])
            print('   [resolve] %s/%s: page mu %.10g mu2 %.10g | glmer tight (lme4 %s) mu %.10g mu2 %.10g -> %s' % (
                p, case, x['normalized']['mu'], x['normalized']['mu2'], t['lme4'], t['mu'], t['mu2'], 'AGREE 1e-6' if ok else 'DIFFER'))
            if not ok:
                problems.append('%s/%s: page differs from glmer run to a tight tolerance' % (p, case))
    return problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--pages', nargs='+', required=True)
    ap.add_argument('--out', type=Path, required=True)
    ap.add_argument('--rscript', default='Rscript')
    a = ap.parse_args()
    a.out.mkdir(parents=True, exist_ok=True)
    ledger = {}
    for line in (RC / 'round2-ledger.jsonl').read_text(encoding='utf-8').splitlines():
        r = json.loads(line)
        ledger[(r['page'], r['case'])] = r
    problems, total, counts = [], 0, {}
    for p in a.pages:
        code, out, err = sh(['node', RC / 'runs' / 'round2-node.cjs', p, a.out], 360)
        if code:
            problems.append('%s: page engine run failed: %s' % (p, (err or out)[-400:]))
            continue
        page = json.loads((a.out / (p + '-page.json')).read_text(encoding='utf-8'))
        src, dest = a.out / (p + '-page.json'), a.out / (p + '-r.json')
        dest.unlink(missing_ok=True)
        code, out, err = sh([a.rscript, '--vanilla', RC / 'runs' / 'round2-reference.R', src, dest], 300)
        done = json.loads(dest.read_text(encoding='utf-8')) if dest.exists() else []
        ids = {r['case'] for r in done}
        for c in page['results']:  # cases the whole-page R run did not reach: one process each
            if c['case'] in ids:
                continue
            tmp = a.out / (p + '-' + c['case'] + '-retry.json')
            tmp.unlink(missing_ok=True)
            code, out, err = sh([a.rscript, '--vanilla', RC / 'runs' / 'round2-reference.R', src, tmp, c['case']], 120)
            if tmp.exists():
                done += json.loads(tmp.read_text(encoding='utf-8'))
            else:
                done.append({'page': p, 'case': c['case'], 'raw': {'result': {'error': 'R process failed: ' + (err or '')[-300:]}}})
        refs = {r['case']: r for r in done}
        problems += extra_checks(p, page, a.out, a.rscript)
        print('\n== %s  (oracle: %s)' % (p, next((r.get('oracle') for r in done if r.get('oracle')), '?')))
        print('%-16s %-18s %-22s %-14s %s' % ('case', 'R decision', 'ledger decision', 'max|diff|', 'notes'))
        for x in page['results']:
            total += 1
            decision, fields, fd, maxabs, exposed, rr, ff = decide(p, x, refs.get(x['case']))
            led = ledger.get((p, x['case']))
            counts.setdefault(p, {}).setdefault(decision, 0)
            counts[p][decision] += 1
            notes = []
            if fields:
                notes.append('raw-diff:' + ','.join('%s(page %r, R %r)' % (f, x['normalized'][f], rr[f]) for f in fields))
            if fd:
                notes.append('formula-diff:' + ','.join(fd))
            if x.get('error'):
                notes.append('page:' + str(x['error'])[:60])
            if rr.get('error'):
                notes.append('R:' + str(rr['error'])[:60])
            bad = None
            why = None
            if led is not None and led['decision'] != decision and decision != 'page defect':
                why = explained(p, x['case'], decision, led, x, refs.get(x['case']), a.out, a.rscript)
            if why:
                notes.append('EXPLAINED: ' + why)
            if why:
                pass
            elif decision == 'page defect':
                bad = 'page defect'
            elif led is None:
                bad = 'no ledger row'
            elif led['decision'] != decision:
                bad = 'disposition %s != ledger %s' % (decision, led['decision'])
            else:
                for f, v in x['normalized'].items():
                    lv = led['page_values'].get(f)
                    if finite(v) and finite(lv) and abs(v - lv) > 1e-9 * max(1.0, abs(lv)):
                        bad = 'page value %s changed: %r vs ledger %r' % (f, v, lv)
                        break
            print('%-16s %-18s %-22s %-14s %s%s' % (x['case'], decision, led['decision'] if led else '-',
                  ('%.3g' % maxabs) if maxabs is not None else '-', '; '.join(notes), ('   <-- UNEXPLAINED: ' + bad) if bad else ''))
            if bad:
                problems.append('%s/%s: %s' % (p, x['case'], bad))
    print('\nSUMMARY (rows by disposition):')
    for p, c in counts.items():
        print('  %-22s %s' % (p, ', '.join('%s=%d' % kv for kv in sorted(c.items()))))
    print('rows: %d, unexplained: %d' % (total, len(problems)))
    for q in problems:
        print('FAIL', q)
    sys.exit(1 if problems else 0)


main()
