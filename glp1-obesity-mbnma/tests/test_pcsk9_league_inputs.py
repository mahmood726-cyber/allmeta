"""The PCSK9 league against the per-trial differences and standard errors it should pool (standard library only)."""
import html, json, math, os, re

DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.abspath(__file__))), 'class2_pcsk9')


def load(f):
    with open(os.path.join(DIR, f), encoding='utf-8') as fh:
        return json.load(fh)


def paule_mandel(y, se):
    lo, hi = 0.0, 1e5
    def q(t2):
        w = [1 / (s * s + t2) for s in se]; m = sum(a * b for a, b in zip(w, y)) / sum(w)
        return sum(a * (b - m) ** 2 for a, b in zip(w, y)), m, 1 / math.sqrt(sum(w))
    if q(0)[0] > len(y) - 1:
        for _ in range(200):
            mid = (lo + hi) / 2
            lo, hi = (mid, hi) if q(mid)[0] > len(y) - 1 else (lo, mid)
    return q(lo)[1:]


# metafor 4.8: rma(md, sei = se, method = "PM") per agent on pcsk9_trials.json
METAFOR = {'evolocumab': (-59.50, 6.05, 18), 'bococizumab': (-57.61, 2.62, 4),
           'alirocumab': (-57.20, 3.34, 21), 'inclisiran': (-48.18, 5.15, 9)}


def test_league_pools_the_per_trial_differences():
    trials, nma = load('pcsk9_trials.json')['trials'], load('pcsk9_results.json')['ldl_nma']
    for agent, (est, se, k) in METAFOR.items():
        g = [t for t in trials if t['_agent'] == agent]
        m, s = paule_mandel([t['_md'] for t in g], [t['_se'] for t in g])
        assert abs(m - est) < 0.006 and abs(s - se) < 0.006 and len(g) == k
        assert abs(nma[agent]['ldl'] - m) < 0.05 and abs(nma[agent]['se'] - s) < 0.05 and nma[agent]['k'] == k, agent


def test_page_does_not_declare_a_winner_when_every_interval_crosses_zero():
    lg = load('pcsk9_league.json')
    assert all(c['ci'][0] < 0 < c['ci'][1] and c['certainty'] == 'Low' for c in lg['comparisons'])
    with open(os.path.join(DIR, 'pcsk9_dashboard.html'), encoding='utf-8') as fh:
        s = html.unescape(re.sub(r'<[^>]+>', '', fh.read()))
    assert 'leads and its contrasts clear the null' not in s
    assert 'No agent can be told apart from another' in s and '-59.5%' in s and '-76.6%' not in s
    tr = {r['agent']: r for r in load('pcsk9_transport.json')['transported']}
    base = load('pcsk9_transport.json')['target']['baseline_ldl_mg_dl']
    for a, (est, _, _) in METAFOR.items():
        assert abs(tr[a]['abs_mg_dl'] + est / 100 * base) < 0.1
