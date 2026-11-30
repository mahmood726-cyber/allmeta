"""Follow-ups from APP_BUGS_RECHECK27 (29 Nov 2026), lane p30take.

bayesian-mcmc: the footer promised "R-hat≈1 and healthy ESS" unconditionally while the default run can be labelled
"Not converged" (known L4). Requirement: convergence is stated as a condition, and the footer says a short/default run
may not have converged.
"""
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def test_mcmc_footer_does_not_promise_convergence():
    html = (ROOT / "bayesian-mcmc" / "index.html").read_text(encoding="utf-8")
    footer = html[html.index("<footer>"):html.index("</footer>")]
    assert "with R-hat≈1 and healthy ESS" not in footer
    assert "when the run has converged" in footer
    assert "Not converged" in footer
