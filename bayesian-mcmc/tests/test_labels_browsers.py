"""[B6] bayesian-mcmc settings labels in real browsers: the page served over HTTP in Google Chrome and Microsoft Edge
(Playwright channels) and Playwright WebKit (PW_WEBKIT=<path to Playwright.exe>).

Requirement (KNOWN_BUGS D9): asking the browser's accessibility layer for the field named "Iterations", "Burn-in",
"τ prior scale" or "Chains" finds exactly that field (#iter, #burn, #tau-prior, #chains). Skipped when Playwright
or a browser is missing.
"""
import contextlib
import functools
import http.server
import os
import threading
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parent.parent.parent
BROWSERS = {"chrome": ("chromium", {"channel": "chrome"}), "msedge": ("chromium", {"channel": "msedge"}),
            "webkit": ("webkit", {"executable_path": os.environ["PW_WEBKIT"]} if os.environ.get("PW_WEBKIT") else {})}
WANT = {"Iterations": "iter", "Burn-in": "burn", "τ prior scale": "tau-prior", "Chains": "chains"}


@pytest.fixture(scope="module")
def served_root():
    handler = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT))
    handler.log_message = lambda *a, **k: None
    srv = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=srv.serve_forever, daemon=True).start()
    yield "http://127.0.0.1:%d" % srv.server_address[1]
    srv.shutdown()


@pytest.mark.parametrize("name", list(BROWSERS))
def test_labels_in_browser(name, served_root):
    # Skip here, not at import: a module-level importorskip would hide the whole file at collection.
    pw = pytest.importorskip("playwright.sync_api")
    kind, kw = BROWSERS[name]
    with pw.sync_playwright() as p:
        try:
            browser = getattr(p, kind).launch(**kw)
        except Exception as e:
            pytest.skip("%s not available: %s" % (name, str(e).splitlines()[0]))
        with contextlib.closing(browser):
            page = browser.new_page()
            page.goto(served_root + "/bayesian-mcmc/index.html")
            bad = []
            for label, want_id in WANT.items():
                loc = page.get_by_label(label, exact=True)
                ids = [loc.nth(i).get_attribute("id") for i in range(loc.count())]
                if ids != [want_id]:
                    bad.append("%r -> %r (want [%r])" % (label, ids, want_id))
            assert not bad, "%s: %s" % (name, "; ".join(bad))
