"""A11 in real browsers: the robma page, served over HTTP, in three browsers: Google Chrome and Microsoft Edge (system
installs, Playwright channels) and Playwright WebKit. Override the WebKit build with PW_WEBKIT=<path to Playwright.exe>.

Requirement (KNOWN_BUGS A11): for every case of robma/tests/A11-oracle.json the engine running inside the page gives
log marginal likelihoods, inclusion log Bayes factors and model-averaged effects within 1e-9 of max(1, |R|) of the R
oracle; and the page's own form, given the A11 studies (yi = 1, 1; se = 2^-30), shows a result, with the H1RE log
marginal it holds within 1e-9 of R, with no page error. Skipped when Playwright or a browser build is not installed.
"""
import contextlib
import os
import functools
import http.server
import json
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
ORACLE = json.loads((Path(__file__).parent / "A11-oracle.json").read_text(encoding="utf-8"))
INPUT = {"a11": [[1, 1], ["2 ** -30", "2 ** -30"]], "tiny_1e9": [[0.4, 0.5], [1e-9, 2e-9]],
         "tiny_diff": [[0.1, 0.9], [1e-8, 1e-8]], "mixed": [[0.2, 0.25, 0.6], [1e-7, 0.1, 0.3]],
         "tiny_1e6": [[1, 1, 1], [1e-6, 1e-6, 1e-6]], "ordinary": [[0.2, 0.5, -0.1, 0.35], [0.1, 0.2, 0.15, 0.12]],
         "k1": [[0.3], [0.2]], "wide": [[0.5, -0.4], [2, 3]], "null_tight": [[0, 0], [1e-5, 1e-5]],
         "raw_scale": [[-120, 150, 80, -90, 200, -140, 110, 30], [5, 5, 5, 5, 5, 5, 5, 5]],
         "far": [[-1000, 1000], [1, 1]]}
TOL = 1e-9
pw = pytest.importorskip("playwright.sync_api")


@pytest.fixture(scope="module")
def served_root():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield "http://127.0.0.1:%d" % srv.server_address[1]
    srv.shutdown()


def _scaled(app, ref):
    return abs(app - ref) / max(1.0, abs(ref))


BROWSERS = {"chrome": ("chromium", {"channel": "chrome"}), "msedge": ("chromium", {"channel": "msedge"}),
            "webkit": ("webkit", {"executable_path": os.environ["PW_WEBKIT"]} if os.environ.get("PW_WEBKIT") else {})}


@pytest.mark.parametrize("engine", list(BROWSERS))
def test_a11_in_browser(engine, served_root):
    with pw.sync_playwright() as p:
        kind, kw = BROWSERS[engine]
        try:
            browser = getattr(p, kind).launch(**kw)
        except Exception as e:  # skip only when the browser is genuinely not installed; any other launch error fails
            msg = str(e)
            if "Executable doesn't exist" in msg or "is not found at" in msg or "distribution" in msg and "not found" in msg:
                pytest.skip("%s not installed: %s" % (engine, msg.splitlines()[0]))
            raise
        with contextlib.closing(browser):
            page = browser.new_page()
            errors = []
            page.on("pageerror", lambda e: errors.append(str(e)))
            page.goto(served_root + "/robma/index.html")
            page.wait_for_function("window.AlmRoBMA && window._almLastRoBMA")
            # 1. the engine inside the page, every oracle case
            js_cases = ",".join('%s: [%s, [%s]]' % (k, json.dumps(v[0]), ",".join(str(x) for x in v[1])) for k, v in INPUT.items())
            got = page.evaluate("() => { const C = {%s}, o = {}; for (const k in C) { const t0 = performance.now(); "
                                "const r = AlmRoBMA.analysis(C[k][0], C[k][1]); o[k] = { r: r, ms: performance.now() - t0 }; } return o; }" % js_cases)
            bad = []
            for k, ref in ORACLE.items():
                r = got[k]["r"]
                pairs = [("log marginal " + m, r["logMarginal"][m], ref["logMarginal"][m]) for m in ("H0FE", "H1FE", "H0RE", "H1RE")]
                pairs += [("logBfEffect", r["logBfEffect"], ref["logBfEffect"]), ("logBfHetero", r["logBfHetero"], ref["logBfHetero"]),
                          ("muH1RE", r["muH1RE"], ref["muH1RE"]), ("muMA", r["muMA"], ref["muMA"])]
                bad += ["%s %s: page %r R %r (%.2e)" % (k, w, a, b, _scaled(a, b)) for w, a, b in pairs if not _scaled(a, b) <= TOL]
                assert got[k]["ms"] < 5000, "%s %s took %.0f ms" % (engine, k, got[k]["ms"])
            assert not bad, "\n".join([engine] + bad)
            # 2. the user's path: the A11 studies typed into the page's form
            page.fill("#f-data", "A, 1, 9.313225746154785e-10\nB, 1, 9.313225746154785e-10")
            page.wait_for_function("window._almLastRoBMA() && window._almLastRoBMA().k === 2", timeout=10000)
            last = page.evaluate("() => window._almLastRoBMA()")
            assert _scaled(last["logMarginal"]["H1RE"], ORACLE["a11"]["logMarginal"]["H1RE"]) <= TOL, (engine, last["logMarginal"])
            assert "BF" in page.inner_text("#headline"), engine
            assert not errors, (engine, errors)
