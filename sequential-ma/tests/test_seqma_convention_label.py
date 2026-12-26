"""B7 M5: the sequential-ma page must state which spending convention it uses (engine offers two; the page exposes one)."""
from pathlib import Path

HTML = (Path(__file__).parent.parent / "index.html").read_text(encoding="utf-8")


def test_page_states_total_alpha_convention_and_that_per_side_is_not_exposed():
    assert "Spending convention" in HTML
    assert "total-α convention" in HTML
    assert "per-side convention" in HTML and "does not expose it" in HTML
