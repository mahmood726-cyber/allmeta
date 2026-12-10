"""The P21 parity additions to the copas page (lane p21par2): study labels, the
title/complab/outclab fields, the summary.copas block, the unadjusted
random-effects CI and p-value, and the 2x2 / two-arm continuous / effect+CI
input forms. Hermetic structural checks; the numbers are checked against R in
copas/tests/copas-input.test.mjs and, through the page, by the lane's
pre-registered browser comparison.
"""
import re
from pathlib import Path

INDEX = Path(__file__).parent.parent / "index.html"
MODULE = Path(__file__).resolve().parents[2] / "shared" / "copas-input.js"


def _html() -> str:
    return INDEX.read_text(encoding="utf-8")


def test_module_exists_and_is_loaded_after_the_core():
    assert MODULE.is_file(), "shared/copas-input.js is missing"
    html = _html()
    core = html.index('src="../shared/copas-core.js"')
    inp = html.index('src="../shared/copas-input.js"')
    assert inp > core, "copas-input.js must load after copas-core.js (it uses its pnorm/qnorm)"


def test_new_controls_and_tables_exist_with_labels():
    html = _html()
    for i in ["opt-title", "opt-complab", "opt-outclab", "conv-mode", "conv-sm", "conv-level",
              "conv-ratio", "conv-src", "btn-convert", "conv-msg", "conv-out", "par-panel",
              "par-err", "par-unadj", "par-summary", "par-labels", "par-export-mount"]:
        assert f'id="{i}"' in html, f"#{i} missing"
    for i in ["opt-title", "opt-complab", "opt-outclab", "conv-mode", "conv-sm", "conv-level", "conv-src"]:
        assert re.search(r'<label[^>]*>(?:(?!</label>).)*id="' + i + '"', html, re.S) or f'for="{i}"' in html, \
            f"#{i} has no label"


def test_user_text_is_never_written_as_html():
    """Labels, titles and conversion labels come from the user; they must reach
    the page through textContent only (a label "<b>x</b>" is shown as typed)."""
    html = _html()
    start = html.index("// ==== P21 parity panel")
    end = html.index("// ==== end P21 parity panel")
    block = html[start:end]
    assert "innerHTML" not in block, "the parity panel must not build markup from strings"


def test_parity_export_hook_and_state_attribute():
    html = _html()
    assert "window.__almCopasParity" in html
    assert "data-state" in html
    assert "copas-parity-v1" in html


def test_existing_parse_contract_unchanged():
    """parse() must still accept exactly the rows it accepted before (te, se
    from the first two whole tokens, se > 0): labels are additive."""
    html = _html()
    assert "var toks = l.trim().split(/[\\s,]+/)" in html
    assert "if (!Number.isFinite(te) || !Number.isFinite(se) || se <= 0) return null;" in html
