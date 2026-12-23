"""PR 1181 browser regressions; requests are fulfilled from this checkout offline."""
import json
import mimetypes
import os
from pathlib import Path
from urllib.parse import unquote, urlparse

import pytest

pytest.importorskip("playwright.sync_api")
from playwright.sync_api import expect, sync_playwright  # noqa: E402

expect.set_options(timeout=35000)  # Fits are asynchronous, with a 30-second deadline.

ROOT = Path(__file__).resolve().parents[1]
URL = "http://127.0.0.1:8000"
# Synthetic regression input, not research evidence.
FOUR_STUDIES = "study,TP,FN,FP,TN\nA,20,5,3,40\nB,7,2,3,21\nC,12,2,1,30\nD,8,5,4,20"


@pytest.fixture(scope="module")
def browser():
    with sync_playwright() as pw:
        instance = pw.chromium.launch(channel=os.environ.get("PW_CHANNEL") or None)
        try:
            yield instance
        finally:
            instance.close()


@pytest.fixture
def page(browser):
    context = browser.new_context()
    def serve(route):
        source = (ROOT / unquote(urlparse(route.request.url).path).lstrip("/")).resolve()
        if route.request.url.startswith(URL + "/") and source.is_relative_to(ROOT) and source.is_file():
            route.fulfill(body=source.read_bytes(), content_type=mimetypes.guess_type(source)[0] or "application/octet-stream")
        else:
            route.abort()
    context.route("**/*", serve)
    page = context.new_page()
    page.set_default_timeout(60000)
    page.goto(URL + "/dta-glmm/index.html")
    expect(page.locator("#tbl-main")).to_be_visible()
    expect(page.locator("#cop-run")).to_be_visible()
    yield page
    context.close()


@pytest.mark.parametrize("dispatch_input", [True, False], ids=["typed-edit", "programmatic-edit"])
def test_fit_refuses_stale_analysis_and_recovers_after_run(page, dispatch_input):
    if dispatch_input:
        page.locator("#f-data").fill(FOUR_STUDIES)
    else:
        page.locator("#f-data").evaluate("(el, text) => el.value = text", FOUR_STUDIES)
    page.locator("#cop-run").click()
    assert page.locator("#cop-table").count() == 0, "must not fit the cached 14-study data"
    expect(page.locator("#cop-result")).to_contain_text("Run the analysis")
    expect(page.locator("#cop-r")).to_be_disabled()
    assert page.evaluate("window.__almDtaCopula == null")
    page.locator("#btn-run").click()
    page.locator("#cop-run").click()
    expect(page.locator("#cop-table caption")).to_contain_text("4 studies")
    expect(page.locator("#cop-r")).to_be_enabled()


def test_example_change_invalidates_fit_and_download_then_refits_current_data(page):
    page.locator("#cop-run").click()
    expect(page.locator("#cop-table caption")).to_contain_text("14 studies")
    expect(page.locator("#cop-r")).to_be_enabled()
    page.locator("#f-example").select_option("skin_tests")
    assert page.evaluate("window.__almDtaGlmm.studies.length") == 10
    assert page.locator("#cop-r").is_disabled(), "old example must no longer be downloadable"
    assert page.locator("#cop-table").count() == 0
    assert page.evaluate("window.__almDtaCopula == null")
    expect(page.locator("#cop-result")).to_contain_text("changed")
    page.locator("#cop-run").click()
    expect(page.locator("#cop-table caption")).to_contain_text("10 studies")
    expect(page.locator("#cop-r")).to_be_enabled()
    assert page.evaluate("window.__almDtaCopula.data.TP") == page.evaluate("window.__almDtaGlmm.studies.map(s => s.tp)")


@pytest.mark.parametrize("margin,nll,se_tau", [
    ("beta", 51.322605108753, .509519761521),
    ("norm", 51.252070984067, .281453444735),
])
def test_frank_panel_matches_stable_base_r(page, margin, nll, se_tau):
    data = json.loads((ROOT / "dta-glmm/validate/copula-reference.json").read_text())["data"]["OGT"]
    csv = "study,TP,FN,FP,TN\n" + "\n".join(
        f"Study {i + 1}," + ",".join(str(data[key][i]) for key in ["TP", "FN", "FP", "TN"])
        for i in range(len(data["TP"]))
    )
    page.locator("#f-data").fill(csv)
    page.locator("#btn-run").click()
    page.locator("#cop-margin").select_option(margin)
    page.locator("#cop-family").select_option("frk")
    page.locator("#cop-run").click()
    expect(page.locator("#cop-table")).to_be_visible()
    fit = page.evaluate("window.__almDtaCopula.fit")
    assert abs(fit["negLogLik"] - nll) < 1e-6
    # The package's own 15-node rule has not converged on this data set (30 nodes move the log-likelihood by > 1e-3):
    # the page withholds the SE from the table and keeps the package-rule value for this comparison only.
    assert fit["se"] is None and fit["quadrature"]["converged"] is False
    assert abs(fit["seRule15"][4] - se_tau) < .001
    tau_row = page.locator("#cop-table tbody tr").filter(has=page.get_by_role("rowheader", name="Kendall tau", exact=True))
    assert tau_row.locator("td").nth(1).inner_text() == "n/a"


@pytest.mark.parametrize("margin", ["beta", "norm"])
def test_panel_rejects_dependence_without_paired_outcomes(page, margin):
    # Synthetic review input; each study reports only sensitivity or specificity.
    page.locator("#f-data").fill(
        "study,TP,FN,FP,TN\nA,90,10,0,0\nB,30,70,0,0\nC,70,30,0,0"
        "\nD,0,0,20,80\nE,0,0,60,40\nF,0,0,10,90"
    )
    page.locator("#btn-run").click()
    assert page.evaluate("window.__almDtaGlmm.studies.length") == 6
    page.locator("#cop-margin").select_option(margin)
    page.locator("#cop-run").click()
    expect(page.locator("#cop-result")).to_contain_text("dependence is not identifiable")
    assert page.locator("#cop-table").count() == 0
    assert page.locator("#cop-r").is_disabled()
    assert page.evaluate("window.__almDtaCopula == null")


def test_near_zero_variance_fit_runs_off_main_thread_and_fails_closed(page):
    page.locator("#f-data").fill(
        "study,TP,FN,FP,TN\nA,80,20,10,90\nB,81,19,11,89\nC,79,21,9,91\nD,80,20,10,90"
    )
    page.locator("#btn-run").click()
    # A worker loads its own engine; calling the window's engine is a regression.
    page.evaluate("() => { window.DtaCopula.fit = () => { throw new Error('MAIN THREAD FIT'); }; }")
    with page.expect_worker(timeout=3000):
        page.locator("#cop-run").click(timeout=3000)
    assert page.evaluate("1 + 1") == 2
    expect(page.locator("#cop-result")).to_contain_text("near-zero")
    expect(page.locator("#cop-run")).to_be_enabled()
    expect(page.locator("#cop-r")).to_be_disabled()
    assert page.evaluate("window.__almDtaCopula == null")


def test_high_specificity_beta_gaussian_fit_returns_estimates(page):
    # Synthetic review input, not research evidence.
    tp = [50, 57, 64, 71, 78, 85, 52, 59, 66, 73]
    tn = [100] * 9 + [70]
    csv = "study,TP,FN,FP,TN\n" + "\n".join(
        f"Study {i + 1},{a},{100 - a},{100 - b},{b}"
        for i, (a, b) in enumerate(zip(tp, tn))
    )
    page.locator("#f-data").fill(csv)
    page.locator("#btn-run").click()
    page.locator("#cop-margin").select_option("beta")
    page.locator("#cop-family").select_option("bvn")
    page.locator("#cop-run").click()
    expect(page.locator("#cop-run")).to_be_enabled()
    expect(page.locator("#cop-table caption")).to_contain_text("10 studies", timeout=1000)
    expect(page.locator("#cop-r")).to_be_enabled()
    assert page.evaluate("window.__almDtaCopula.fit.negLogLik") < 46.7990744116761


def test_specificity_only_rows_have_marginal_likelihood_and_honest_tau_uncertainty(page):
    # Synthetic review data; independent base R marginal likelihood/Hessian.
    page.locator("#f-data").fill(
        "study,TP,FN,FP,TN\nA,20,80,35,65\nB,35,65,20,80\nC,70,30,80,20"
        "\nD,80,20,10,90\nE,25,75,30,70\nF,50,50,70,30\nG,65,35,15,85"
        "\nH,90,10,50,50\nI,0,0,900,100\nJ,0,0,700,300\nK,0,0,300,700\nL,0,0,50,950"
    )
    page.locator("#btn-run").click()
    page.locator("#cop-margin").select_option("beta")
    page.locator("#cop-family").select_option("bvn")
    page.locator("#cop-run").click()
    expect(page.locator("#cop-table")).to_be_visible()
    fit = page.evaluate("window.__almDtaCopula.fit")
    assert abs(fit["negLogLik"] - 99.94835485766518) < 1e-6
    tau_row = page.locator("#cop-table tbody tr").filter(
        has=page.get_by_role("rowheader", name="Kendall tau", exact=True)
    )
    assert abs(float(tau_row.locator("td").nth(0).inner_text()) + .09075103620413949) < 1e-4
    assert abs(float(tau_row.locator("td").nth(1).inner_text()) - .18914914087851933) < .001


@pytest.mark.parametrize("action", ["cancel", "margin", "input", "analysis", "deadline", "error"])
def test_pending_fit_is_terminated_and_late_messages_are_ignored(page, action):
    # Deliberately stalled worker tests termination independently of machine speed.
    page.evaluate("""() => {
      window.Worker = class {
        constructor() { window.testWorker = this; }
        postMessage() {}
        terminate() { this.terminated = true; }
      };
    }""")
    if action == "deadline":
        page.clock.install()
    page.locator("#cop-run").click()
    expect(page.locator("#cop-cancel")).to_be_enabled()
    expect(page.locator("#cop-run")).to_be_disabled()
    expect(page.locator("#cop-r")).to_be_disabled()
    page.evaluate("() => { window.lateMessage = window.testWorker.onmessage; }")
    if action == "cancel":
        page.locator("#cop-cancel").click()
    elif action == "margin":
        page.locator("#cop-margin").select_option("norm")
    elif action == "input":
        page.locator("#f-data").fill(FOUR_STUDIES)
    elif action == "analysis":
        page.locator("#btn-run").click()
    elif action == "deadline":
        page.clock.fast_forward(30001)
    else:
        page.evaluate("window.testWorker.onerror({preventDefault() {}})")
    expect(page.locator("#cop-run")).to_be_enabled()
    expect(page.locator("#cop-cancel")).to_be_disabled()
    assert page.evaluate("window.testWorker.terminated")
    message = page.locator("#cop-result").inner_text()
    assert message
    if action == "deadline":
        assert "time limit" in message
    page.evaluate("window.lateMessage({data: {error: 'LATE RESULT'}})")
    assert page.locator("#cop-result").inner_text() == message
    assert page.evaluate("window.__almDtaCopula == null")
    expect(page.locator("#cop-r")).to_be_disabled()


def test_kearon_download_is_explicitly_a_different_comparator(page):
    page.locator('#f-example').select_option('kearon1998')
    page.locator('#cop-margin').select_option('beta')
    page.locator('#cop-family').select_option('bvn')
    page.locator('#cop-run').click()
    expect(page.locator('#cop-table')).to_be_visible()
    with page.expect_download() as event:
        page.locator('#cop-r').click()
    script = Path(event.value.path()).read_text(encoding='utf-8')
    assert 'as run on the allmeta page' not in script
    assert 'comparator' in script.lower()
    assert 'not a reproduction of the page' in script
    assert 'one-outcome marginal-integration correction' in script
    assert 'Frank conditional-quantile stabilization' in script
    assert 'even at identical parameters, before optimization' in script
    assert 'CopulaREMADA.beta(TP, FN, FP, TN' in script
    assert 'Download R comparator' == page.locator('#cop-r').inner_text()
    expect(page.locator('#cop-export-note')).to_contain_text('different likelihood')
