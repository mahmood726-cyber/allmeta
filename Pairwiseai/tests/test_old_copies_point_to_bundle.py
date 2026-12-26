"""The older Pairwise Pro copies are short pages that link to the current app and carry no analysis code.

They had fallen behind the bundle (the page the hub opens), so the same data could give other results there.
"""
import re
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent
CURRENT = 'TruthCert-PairwisePro-v1.0-bundle.html'
OLD = ['TruthCert-Fast.html'] + [f'TruthCert-PairwisePro-v1.0-{v}.html' for v in ('dist', 'fast', 'min', 'optimized')]


@pytest.mark.parametrize('name', OLD)
def test_old_copy_only_points_to_the_current_app(name):
    html = (ROOT / name).read_text(encoding='utf-8')
    assert '<script' not in html
    assert re.findall(r'<a href="([^"]+)"', html) == ['./' + CURRENT]


def test_current_app_is_still_the_full_page_and_the_hub_opens_it():
    assert 'function runAnalysis' in (ROOT / CURRENT).read_text(encoding='utf-8')
    assert f'url=./{CURRENT}' in (ROOT / 'main-screen.html').read_text(encoding='utf-8')
