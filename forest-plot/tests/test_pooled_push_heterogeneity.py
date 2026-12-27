"""Hand-off guard (flagship path forest-plot / heterogeneity -> ma-pooled-v1 -> Paper Studio).

The pooled bus carried only estimate + CI, so Paper Studio re-estimated tau2 and I2 with REML over the study bus
while the CI it printed had been built from this page's Paule-Mandel tau2. On a 6-study OR set the page showed
tau2 3.53 / I2 95.1% and the write-up said tau2 0.147 / I2 44.8% under the same CI (0.05 to 3.88).
The push must send the heterogeneity it displayed.
"""
import re
from pathlib import Path

SRC = (Path(__file__).resolve().parent.parent / "index.html").read_text(encoding="utf-8")


def _push_body():
    m = re.search(r"function onPushPooledToGrade\(\) \{(.*?)\n    \}\n", SRC, re.S)
    assert m, "onPushPooledToGrade not found"
    return m.group(1)


def test_push_sends_displayed_tau2_and_i2():
    body = _push_body()
    assert "result.tau2 = _lastRE.tau2" in body, body
    assert "result.i2 = _lastRE.I2" in body, body


def test_heterogeneity_comes_from_the_random_effects_pool_only():
    # a fixed-effect-only push (k = 1) has no tau2/I2 to report
    assert re.search(r"if \(_lastRE && Number\.isFinite\(_lastRE\.tau2\) && Number\.isFinite\(_lastRE\.I2\)\)", _push_body())
