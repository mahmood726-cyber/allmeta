"""'From study data' panel (es-plus.js): escalc measures from one study's raw data (PARITY P20 batch 1).

Expected values: metafor 5.2-1 escalc defaults (vtype "LS"; add = 1/2, to = "only0") + summary.escalc Wald 95% limits,
computed in R from the metadat / seeded rows quoted beside each case (lane p20par ref/ref.R). Tolerance 1e-9 relative to
max(1, |R|), as in the P20 validation. Runs the real page in headless Chrome; skips (never passes) without a browser.
"""
import functools
import http.server
import socket
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
APP = "effect-size-converter"
sync_playwright = pytest.importorskip("playwright.sync_api").sync_playwright


def _free_port():
    for port in range(18200, 18300):
        with socket.socket() as s:
            try:
                s.bind(("127.0.0.1", port))
                return port
            except OSError:
                continue
    raise RuntimeError("no free port")


class _Quiet(http.server.SimpleHTTPRequestHandler):
    def log_message(self, *a):
        pass


@pytest.fixture(scope="module")
def page():
    port = _free_port()
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", port), functools.partial(_Quiet, directory=str(ROOT)))
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    with sync_playwright() as p:
        try:
            br = p.chromium.launch(channel="chrome", headless=True)
        except Exception:
            try:
                br = p.chromium.launch(headless=True)
            except Exception as e:  # no browser: skip, never pass
                pytest.skip(f"no Chromium available: {e}")
        pg = br.new_page()
        pg.set_default_timeout(8000)  # a missing control fails fast instead of waiting 30 s per test
        # Page load only (not a control or a result check): measured at 14.9 s under machine load on pc2.
        pg.goto(f"http://127.0.0.1:{port}/{APP}/", timeout=60000)
        pg.wait_for_selector("#results-body tr")
        yield pg
        br.close()
    srv.shutdown()


FIELDS = {
    "2x2": ["ai", "bi", "ci", "di"],
    "rate": ["x1i", "t1i", "x2i", "t2i"],
    "means": ["m1i", "sd1i", "n1i", "m2i", "sd2i", "n2i"],
    "cor": ["ri", "ni"],
}
FAMILY = {"OR": "2x2", "RR": "2x2", "RD": "2x2", "PETO": "2x2", "IRR": "rate", "IRD": "rate",
          "MD": "means", "ROM": "means", "COR": "cor", "ZCOR": "cor"}


def _run(page, measure, values):
    page.select_option("#esp-measure", measure)
    for name, v in zip(FIELDS[FAMILY[measure]], values):
        page.fill(f"#esp-{name}", "" if v is None else str(v))
    page.click("#btn-esp")
    return page.evaluate("""() => {
        const out = {};
        document.querySelectorAll('#esp-body [data-q]').forEach(td => { out[td.dataset.q] = Number(td.dataset.value); });
        const msg = document.getElementById('esp-msg');
        return { q: out, refused: !!(msg && msg.classList.contains('err') && msg.textContent.trim()), rows: document.querySelectorAll('#esp-body tr').length };
    }""")


def _close(page_v, r):
    return abs(page_v - r) <= 1e-9 * max(1.0, abs(r))


BCG1 = [4, 119, 11, 128]                 # dat.bcg row 1
NIEL11 = [0, 66, 7, 57]                  # dat.nielweise2007 row 11 (zero cell)
CURTIS4 = [5.91, 1.742, 5, 6.62, 1.631, 5]   # dat.curtis1998 row 4
MCD147 = [0.23, 31]                      # dat.mcdaniel1994 row 147
RATE47 = [322, 6592.27, 236, 5042.7]     # seeded synthetic rate row 47

CASES = [
    ("OR", BCG1, {"yi": -0.93869414087039216, "vi": 0.35712495225362872, "sei": 0.5975993241743407,
                  "ci.lb": -2.1099672934375762, "ci.ub": 0.23257901169679185,
                  "bt.yi": 0.39113827349121466, "bt.lb": 0.12124193177534495, "bt.ub": 1.261850143341243}),
    ("RR", BCG1, {"yi": -0.88931133392020545, "vi": 0.32558476500396133, "sei": 0.57060035489295069,
                  "ci.lb": -2.0076674790761619, "ci.ub": 0.22904481123575104,
                  "bt.yi": 0.41093865484109393, "bt.lb": 0.13430157083258851, "bt.ub": 1.2573983833227886}),
    ("RD", BCG1, {"yi": -0.046616365444229972, "vi": 0.00078006866485593796, "sei": 0.027929709358601246,
                  "ci.lb": -0.1013575898857597, "ci.ub": 0.0081248589972997554}),
    ("PETO", BCG1, {"yi": -0.86038334731641941, "vi": 0.28283618192835874, "sei": 0.53182344996094211,
                    "ci.lb": -1.9027381553737053, "ci.ub": 0.18197146074086656,
                    "bt.yi": 0.42299989535803595, "bt.lb": 0.14915963728774259, "bt.ub": 1.1995799582680609}),
    ("OR", NIEL11, {"yi": -2.853467200960714, "vi": 2.1657622316661218}),
    ("RD", NIEL11, {"yi": -0.10792192881745122, "vi": 0.001680875330290102}),
    ("PETO", NIEL11, {"yi": -1.8812358801525868, "vi": 0.5283470982556201}),
    ("IRR", RATE47, {"yi": 0.042763642937870827, "vi": 0.0073428781977050214, "bt.yi": 1.0436911819140613,
                     "bt.lb": 0.88233203357202727, "bt.ub": 1.234559374202125}),
    ("IRD", RATE47, {"yi": 0.0020447615229378102, "vi": 1.6690255708354323e-05, "ci.lb": -0.0059624183807797382}),
    ("MD", CURTIS4, {"yi": -0.70999999999999996, "vi": 1.1389450000000001, "ci.ub": 1.3817003409990329}),
    ("ROM", CURTIS4, {"yi": -0.1108315534308449, "vi": 0.029516152016652392, "bt.yi": 0.89508951098821143,
                      "bt.lb": 0.63918677909507504}),
    ("COR", MCD147, {"yi": 0.23, "vi": 0.029899947000000003, "ci.lb": -0.10890915470290388}),
    ("ZCOR", MCD147, {"yi": 0.2341894667593668, "vi": 0.035714285714285712, "bt.yi": 0.23,
                      "bt.lb": -0.13537275987578451, "bt.ub": 0.54030612809724099}),
]


@pytest.mark.parametrize("measure,values,expected", CASES, ids=[f"{c[0]}-{i}" for i, c in enumerate(CASES)])
def test_matches_metafor_escalc(page, measure, values, expected):
    res = _run(page, measure, values)
    assert not res["refused"], res
    for q, r in expected.items():
        assert q in res["q"], (q, res)
        assert _close(res["q"][q], r), (q, res["q"][q], r)


REFUSALS = [
    ("OR", [-1, 10, 3, 7]),            # escalc: counts are negative
    ("RR", [1, -2, 3, 7]),             # escalc: counts larger than group sizes
    ("OR", [None, 10, 3, 7]),          # blank cell: escalc NA
    ("OR", [0, 0, 3, 7]),              # declared: group 1 has no participants
    ("IRR", [2, 0, 3, 100]),           # escalc: person-time <= 0
    ("MD", [5, -1, 10, 4, 1, 10]),     # escalc: SD negative
    ("MD", [5, 1, 0, 4, 1, 10]),       # escalc: group size <= 0
    ("MD", [5, 0, 10, 4, 0, 10]),      # declared: zero variance
    ("ROM", [-1, 1, 10, 2, 1, 10]),    # escalc NA: means of opposite sign
    ("ROM", [0, 1, 10, 2, 1, 10]),     # escalc NA: zero mean
    ("COR", [1.2, 10]),                # escalc: correlation > 1
    ("COR", [1, 20]),                  # declared: zero variance
    ("COR", [0.3, 3]),                 # escalc NA: n <= 3
    ("ZCOR", [0.3, 3]),                # escalc NA: n <= 3
    ("ZCOR", [-1, 10]),                # escalc NA: infinite z
]


@pytest.mark.parametrize("measure,values", REFUSALS, ids=[f"{c[0]}-{i}" for i, c in enumerate(REFUSALS)])
def test_refuses_invalid_input(page, measure, values):
    res = _run(page, measure, values)
    assert res["refused"], res
    assert res["rows"] == 0 and not res["q"], res


def test_refusal_clears_previous_result(page):
    ok = _run(page, "OR", BCG1)
    assert ok["q"] and not ok["refused"]
    bad = _run(page, "OR", [-1, 10, 3, 7])
    assert bad["refused"] and not bad["q"]
    assert page.evaluate("window.__espResult === null")


def test_double_zero_study_matches_escalc_default(page):
    # escalc drop00 = FALSE: a 0/n vs 0/n study gets the 1/2 correction and a finite estimate.
    res = _run(page, "OR", [0, 10, 0, 10])
    assert not res["refused"]
    assert _close(res["q"]["yi"], 0.0) and _close(res["q"]["vi"], 4.1904761904761905)


def test_r_script_includes_escalc_check(page):
    _run(page, "OR", BCG1)
    script = page.evaluate("window.__escRScript()")
    assert 'metafor::escalc("OR", ai = 4, bi = 119, ci = 11, di = 128)' in script
    assert "study data: yi" in script


def test_existing_table_untouched_by_panel(page):
    before = page.evaluate("JSON.stringify(window.__almResultRows)")
    _run(page, "MD", CURTIS4)
    assert page.evaluate("JSON.stringify(window.__almResultRows)") == before


def test_editing_an_input_clears_the_shown_result(page):
    # Self-review P1: a result must never sit beside inputs it was not computed from.
    ok = _run(page, "OR", BCG1)
    assert ok["q"]
    page.fill("#esp-ai", "-1")
    state = page.evaluate("""() => ({ rows: document.querySelectorAll('#esp-body tr').length,
        result: window.__espResult, msg: document.getElementById('esp-msg').textContent })""")
    assert state["rows"] == 0 and state["result"] is None, state
    assert "Compute" in state["msg"], state


def test_editing_an_input_after_a_refusal_clears_the_refusal(page):
    # Review P2 (es-plus.js:188): after a refusal the early return left "Refused: ..." beside the edited inputs.
    bad = _run(page, "OR", [-1, 10, 3, 7])
    assert bad["refused"], bad
    page.fill("#esp-ai", "4")
    state = page.evaluate("""() => { const m = document.getElementById('esp-msg');
        return { cls: m.className, msg: m.textContent, rows: document.querySelectorAll('#esp-body tr').length,
                 result: window.__espResult }; }""")
    assert "Refused" not in state["msg"] and "err" not in state["cls"].split(), state
    assert "Compute" in state["msg"], state
    assert state["rows"] == 0 and state["result"] is None, state
