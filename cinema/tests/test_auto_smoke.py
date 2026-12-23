"""Static smoke tests for the optional 'compute the statistical domains' action (B10)."""
from pathlib import Path

ROOT = Path(__file__).parent.parent
HTML = (ROOT / "index.html").read_text(encoding="utf-8")


def test_auto_panel_present_and_labelled():
    assert 'id="auto-panel"' in HTML and 'aria-labelledby="auto-h"' in HTML
    assert 'for="auto-src"' in HTML
    assert 'id="auto-status"' in HTML and 'role="status"' in HTML


def test_auto_scripts_loaded_before_page_script():
    a = HTML.index("../shared/cinema-nma-engine.js")
    b = HTML.index("../shared/cinema-auto.js")
    c = HTML.index("const DOMAINS")
    assert a < b < c


def test_unverified_disclosure_on_page():
    assert "no concordance with the CINeMA web app output has been tested" in HTML
    assert "not been checked against the CINeMA manual" not in HTML


def test_modules_exist():
    assert (ROOT.parent / "shared" / "cinema-auto.js").is_file()
    assert (ROOT.parent / "shared" / "cinema-nma-engine.js").is_file()
