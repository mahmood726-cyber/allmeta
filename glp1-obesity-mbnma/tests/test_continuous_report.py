"""continuous_report.html against the committed CSV/JSON it is built from (standard library only)."""
import csv, json, os, re

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))


def read(f):
    with open(os.path.join(ROOT, f), encoding='utf-8', newline='') as fh:
        return fh.read()


def contrasts():
    return list(csv.DictReader(read('contrasts_full.csv').splitlines()))


def curve_svg():
    return re.findall(r'<svg.*?</svg>', read('continuous_report.html'), re.S)[1]


def test_every_contrast_is_drawn_inside_the_chart():
    svg = curve_svg()
    w, h = (float(x) for x in re.search(r'width="([\d.]+)" height="([\d.]+)"', svg).groups())
    pts = [(float(x), float(y)) for x, y in re.findall(r'<circle cx="([-\d.]+)" cy="([-\d.]+)"', svg)]
    d = contrasts()
    assert len(pts) == len(d)
    outside = [p for p in pts if not (0 <= p[0] <= w and 0 <= p[1] <= h)]
    assert not outside, f'points outside the {w:g} x {h:g} chart: {outside}'


def test_a_negative_contrast_is_drawn_below_zero():
    svg = curve_svg()
    assert min(float(r['loss']) for r in contrasts()) < 0
    zero = float(re.search(r'<line x1="60" y1="([\d.]+)"', svg).group(1))
    assert max(float(y) for y in re.findall(r'<circle cx="[-\d.]+" cy="([-\d.]+)"', svg)) > zero + 5


def test_dose_axis_does_not_claim_weekly_equivalents():
    # daily drugs are plotted at their daily mg (dose_wk equals dose_mg), e.g. oral semaglutide 50 mg/day
    assert any(r['schedule'] == 'daily' and float(r['dose_wk']) == float(r['dose_mg']) for r in contrasts())
    assert 'weekly-equivalent' not in read('continuous_report.html')


def test_agreement_statement_follows_the_ranking_files():
    o = [json.loads(read(f))['order'][:4] for f in ('ranking.json', 'bayes_ranking.json', 'pymc_ranking.json')]
    s = read('continuous_report.html')
    if o[0] == o[1] == o[2]:
        assert 'same order' in s
    else:
        assert 'agree on the top-4 ordering' not in s
        assert all(', '.join(x) in s for x in o)
