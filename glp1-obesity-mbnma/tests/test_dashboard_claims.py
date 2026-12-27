"""The claims printed on the guideline dashboard, recomputed here from the committed CSV files (standard library
only): Egger's test, which trials count as MACE, and the direct tirzepatide-vs-semaglutide trial."""
import csv, html, json, math, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def rows(f):
    with open(os.path.join(ROOT, f), encoding='utf-8', newline='') as fh:
        return list(csv.DictReader(fh))


def load(f):
    with open(os.path.join(ROOT, f), encoding='utf-8') as fh:
        return json.load(fh)


def page(f):
    with open(os.path.join(ROOT, f), encoding='utf-8') as fh:
        return html.unescape(re.sub(r'<[^>]+>', ' ', fh.read()))


def t_two_sided(t, df, n=20000):
    """two-sided p of Student's t, Simpson's rule on the density"""
    c = math.exp(math.lgamma((df + 1) / 2) - math.lgamma(df / 2)) / math.sqrt(df * math.pi)
    f = lambda x: c * (1 + x * x / df) ** (-(df + 1) / 2)
    h = abs(t) / n
    s = f(0) + f(abs(t)) + sum((4 if i % 2 else 2) * f(i * h) for i in range(1, n))
    return 1 - 2 * s * h / 3


def test_egger_p_is_the_intercept_test():
    d = [r for r in rows('contrasts_full.csv') if r['agent'] == 'semaglutide-sc-weekly'
         and abs(float(r['dose_mg']) - 2.4) < 1e-9 and r['nct'] != 'NCT06041217']
    x = [1 / math.sqrt(float(r['var'])) for r in d]
    y = [float(r['loss']) * w for r, w in zip(d, x)]
    n = len(d); mx, my = sum(x) / n, sum(y) / n
    sxx = sum((a - mx) ** 2 for a in x)
    b = sum((a - mx) * (c - my) for a, c in zip(x, y)) / sxx
    a0 = my - b * mx
    s2 = sum((c - a0 - b * a) ** 2 for a, c in zip(x, y)) / (n - 2)
    p = t_two_sided(a0 / math.sqrt(s2 * (1 / n + mx * mx / sxx)), n - 2)
    assert abs(p - 0.7676) < 1e-3          # R 4.5: metafor regtest(yi, vi, model="lm") on the same 13 trials
    pb = load('registry_pubbias.json')
    assert abs(pb['egger_p'] - p) < 1e-3
    assert pb['egger_detects_asymmetry'] is False
    s = page('dashboard.html')
    assert 'Egger flags asymmetry' not in s and 'SPURIOUS' not in s
    assert 'Egger finds no funnel asymmetry' in s and 'p = 0.77' in s


def test_only_mace_hazard_ratios_are_called_mace():
    title = {(r['nct_id'], float(r['hr'])): r['title'] for r in rows('survival_hrs.csv')}
    assert 'Heart Failure' in title[('NCT04847557', 0.62)]
    ag = {r['agent']: r for r in load('survival_nma.json')['survival_nma_by_agent']}
    assert ag['tirzepatide']['is_mace'] is False
    # semaglutide: the four trials with a posted 3-point MACE HR, inverse-variance pooled
    m = [(0.79, 0.57, 1.11), (0.74, 0.58, 0.95), (0.80, 0.72, 0.89), (0.86, 0.77, 0.96)]
    w = [(2 * 1.959964 / math.log(u / l)) ** 2 for _, l, u in m]
    lhr = sum(a * math.log(h) for a, (h, _, _) in zip(w, m)) / sum(w)
    assert ag['semaglutide']['k'] == 4 and ag['semaglutide']['pooled_hr'] == round(math.exp(lhr), 2) == 0.82
    ts = load('trial_sequential.json')
    assert ts['k'] == 4 and ts['cumulative_z'] == round(lhr * math.sqrt(sum(w)), 2) == -5.5
    assert not {'NCT04847557', 'NCT03819153'} & {p['nct'] for p in load('extend_surrogate.json')['pairs']}
    for f in ('dashboard.html', 'grade_export.html'):
        s = page(f)
        assert 'Both reduce MACE' not in s and 'tirz 0.62' not in s, f
        assert 'tirz: no MACE HR posted' in s, f
    # the HTA results still use the heart-failure HR: the page has to say so
    assert page('dashboard.html').count('heart-failure composite HR (0.62), not MACE') == 2


def test_direct_trial_in_the_data_is_reported():
    a = {r['agent']: r for r in rows('arms_full.csv') if r['nct'] == 'NCT05822830'}
    t, s = a['tirzepatide'], a['semaglutide']
    d = float(s['mean_pct']) - float(t['mean_pct'])
    se = math.sqrt(float(s['var_of_mean']) + float(t['var_of_mean']))
    want = f'{d:.1f} pp more loss with tirzepatide (95% CI {d - 1.96 * se:.1f} to {d + 1.96 * se:.1f})'
    assert want == '6.5 pp more loss with tirzepatide (95% CI 4.9 to 8.1)'
    for f in ('dashboard.html', 'grade_export.html'):
        assert want in page(f), f
        assert 'no head-to-head); imprecision' not in page(f), f


def test_the_estimate_names_its_semaglutide_dose_and_is_not_set_against_another_dose():
    # the arms nma_contrast.py fits: week 36 or later (or no week given), with a variance, in a trial with a placebo arm
    arms = rows('arms_full.csv')
    weeks = {id(r): max([int(x) for x in re.findall(r'week\s*(\d+)', r['timepoint'].lower())] or [-1])
             for r in arms}
    fit = [r for r in arms if (weeks[id(r)] >= 36 or weeks[id(r)] < 0) and r['var_of_mean'] not in ('', 'nan')]
    placebo = {r['nct'] for r in fit if r['agent'] == 'placebo'}
    top = max(float(r['dose_wk']) for r in fit
              if r['agent'] == 'semaglutide' and r['schedule'] == 'weekly' and r['nct'] in placebo)
    assert top == 7.2 and load('grade_inputs.json')['estimate_dose_mg']['semaglutide'] == top
    for f in ('dashboard.html', 'grade_export.html'):
        assert 'with semaglutide 7.2 mg' in page(f), f
    note = load('cinema_confidence.json')['domains']['Incoherence']['note']
    assert 'z=' not in note and 'semaglutide 7.2 mg' in note


def test_participants_and_interval_match_the_estimate():
    two = {r['nct'] for r in rows('contrasts_full.csv') if r['agent'] in ('tirzepatide', 'semaglutide-sc-weekly')}
    n = sum(float(r['n']) for r in rows('arms_full.csv') if r['nct'] in two)
    lo, hi = load('nma_contrast.json')['target']['cri']
    for f in ('dashboard.html', 'grade_export.html'):
        s = page(f)
        assert f'{int(n):,} ({len(two)} RCTs, indirect)' in s, f
        assert f'95% CrI {lo:.1f} to {hi:.1f}' in s, f
