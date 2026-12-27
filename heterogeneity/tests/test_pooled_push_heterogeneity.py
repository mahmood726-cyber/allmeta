"""Hand-off guard: the pooled result pushed to ma-pooled-v1 carries the tau2 behind its HKSJ interval and the
model-based I2 (the figure forest-plot shows), so Paper Studio does not re-estimate them with REML."""
import re
from pathlib import Path

SRC = (Path(__file__).resolve().parent.parent / "index.html").read_text(encoding="utf-8")


def test_push_sends_tau2_and_model_based_i2():
    m = re.search(r"function onPushPooledToGrade\(\) \{(.*?)\n    \}\n", SRC, re.S)
    assert m, "onPushPooledToGrade not found"
    body = m.group(1)
    assert re.search(r"tau2:\s*sum\.tau2", body), body
    assert re.search(r"i2:\s*sum\.I2Model", body), body
