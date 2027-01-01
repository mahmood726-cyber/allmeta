"""B12: the page loads its weighted module and exposes editable thresholds and accessible tables."""
from pathlib import Path

HTML = (Path(__file__).parent.parent / "index.html").read_text(encoding="utf-8")


def test_loads_shared_modules_before_inline_script():
    assert HTML.index("../shared/ma-core.js") < HTML.index("rob-weighted.js") < HTML.index('"use strict";')


def test_effects_input_and_thresholds_present():
    for el in ("f-effects", "f-method", "f-t-serious", "f-t-very", "f-t-diff", "f-t-alpha", "f-t-ref", "f-t-some", "rw-host"):
        assert f'id="{el}"' in HTML, el


def test_suggestion_is_advisory_and_tables_scroll_accessibly():
    assert "not a GRADE judgement" in HTML
    assert 'class="tbl-wrap" tabindex="0" role="region"' in HTML
    assert "<caption>" in HTML or "<caption>" in HTML.replace("'", "")


def test_bar_label_distinguishes_weighted_from_count():
    assert "SUMMARY (SHARE OF STUDIES, UNWEIGHTED)" in HTML and "WEIGHTED SUMMARY (share of random-effects weight)" in HTML


def test_suggestion_is_labelled_prompt_with_limitations_not_rating():
    assert "prompt for the GRADE risk-of-bias judgement" in HTML
    assert "not a rating" in HTML and "absence of a flag is weak evidence" in HTML
    assert "f-t-esc" not in HTML  # the conclusion-change escalation was removed (did not track bias)
