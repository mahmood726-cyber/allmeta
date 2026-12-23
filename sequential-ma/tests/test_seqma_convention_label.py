"""B7 M5: the sequential-ma page must state which spending convention it uses; the "α convention" selector now exposes both (default total)."""
from pathlib import Path

HTML = (Path(__file__).parent.parent / "index.html").read_text(encoding="utf-8")


def test_page_states_total_alpha_default_and_that_per_side_is_selectable():
    assert "Spending convention" in HTML
    assert "total-α convention" in HTML
    assert "per-side convention" in HTML and "does not expose it" not in HTML
    assert 'id="f-convention"' in HTML and 'value="per-side"' in HTML
