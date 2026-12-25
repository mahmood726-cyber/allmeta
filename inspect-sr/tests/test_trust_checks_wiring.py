"""Smoke test: the INSPECT-SR page loads the B9 trust-check modules and exposes the labelled panel."""
from pathlib import Path

INDEX = Path(__file__).parent.parent / "index.html"
HTML = INDEX.read_text(encoding="utf-8")


def test_modules_loaded_in_dependency_order():
    order = [HTML.index(f"../shared/{m}.js") for m in ("ma-core", "benford-v1", "data-checks", "trust-checks")]
    assert order == sorted(order)


def test_panel_controls_are_labelled():
    for field in ("tc-outcome", "tc-baseline", "tc-lo", "tc-hi", "tc-adj"):
        assert f'id="{field}"' in HTML and f'for="{field}"' in HTML
    assert 'id="tc-out" role="status"' in HTML


def test_no_fixed_width_on_panel():
    css = HTML[HTML.index(".tc textarea"):][:200]
    assert "max-width: 100%" in css
