"""Hand-off guard: "Load from shared bus" replaces the data, so the example's auto-measure and title must not survive.

The page starts on a built-in example whose measure is "OR" (an auto-measure that typing/pasting clears via the
input listener). onBusLoad assigned the textarea .value directly, which fires no input event: a generic effect/SE or
SMD set loaded from analyse-my-data kept measure = OR and the title "Example meta-analysis (logOR)", and "-> GRADE"
then exponentiated the pooled value and sent it as an OR (paper: "pooled OR 0.77" for a linear -0.26).
"""
import re
from pathlib import Path

SRC = (Path(__file__).resolve().parent.parent / "index.html").read_text(encoding="utf-8")


def _body():
    m = re.search(r"function onBusLoad\(\) \{(.*?)\n    \}\n", SRC, re.S)
    assert m, "onBusLoad not found"
    return m.group(1)


def test_bus_load_clears_the_examples_auto_measure():
    body = _body()
    assert "_measureFor !== null" in body and 'getElementById("f-measure").value = ""' in body, body


def test_bus_load_adopts_a_uniform_named_measure():
    body = _body()
    assert "KNOWN_MEASURES[s.measure]" in body and "setAutoMeasure(" in body, body


def test_bus_load_drops_the_example_title():
    assert "EXAMPLE_TITLE" in _body()
