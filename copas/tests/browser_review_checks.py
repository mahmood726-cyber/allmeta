"""Page-behaviour checks for the copas parity panel, through a real browser.

    python copas/tests/browser_review_checks.py [path/to/chrome]

Not collected by pytest (needs a browser). Loads the page from a file:// URL with
every http(s) request blocked. Each check pins a finding of the review of P21
parity batch 1 (P2c, P2d, P2e) as the requirement it broke. Exit 1 on any failure.
"""
import json
import sys
from pathlib import Path

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[2]
CHROME = sys.argv[1] if len(sys.argv) > 1 else "C:/Program Files/Google/Chrome/Application/chrome.exe"
TERM = "([s]) => ['fitted','refused'].includes(document.querySelector('#par-panel').getAttribute('data-state')) && s"


def settle(page):
    for _ in range(2):
        page.wait_for_function("() => ['fitted','refused'].includes(document.querySelector('#par-panel').dataset.state)",
                               timeout=180000)
        page.wait_for_timeout(700)


results = {}
with sync_playwright() as p:
    browser = p.chromium.launch(executable_path=CHROME, headless=True)
    page = browser.new_page()
    page.route("http://**/*", lambda r: r.abort())
    page.route("https://**/*", lambda r: r.abort())
    errors = []
    page.on("pageerror", lambda e: errors.append(str(e)))
    page.goto((ROOT / "copas" / "index.html").as_uri())
    settle(page)
    page.select_option("#opt-ngrid", "10")
    page.select_option("#opt-tau", "DL")
    settle(page)
    page.click("#par-more summary")

    # P2c: while a refit is pending the parity export of the PREVIOUS fit must not be downloadable.
    pending = page.evaluate("""() => { document.getElementById('btn-run').click();
        return { state: document.getElementById('par-panel').dataset.state, exp: window.__almCopasParity() }; }""")
    results["P2c export withdrawn while fitting"] = pending["state"] == "fitting" and pending["exp"] is None
    settle(page)

    # P2d: after the conversion's fit has finished, the message must not still say it is fitting.
    page.select_option("#conv-mode", "binary")
    page.select_option("#conv-sm", "OR")
    page.fill("#conv-src", "5,50,10,50,A\n8,60,12,61,B\n3,40,9,42,C\n12,90,20,88,D")
    page.click("#btn-convert")
    settle(page)
    msg = page.text_content("#conv-msg")
    results["P2d message updated after the fit"] = (not msg.rstrip().endswith("fitting.")) and "fitted" in msg
    exp = page.evaluate("() => window.__almCopasParity()")
    results["P2e precondition: conversion recorded"] = bool(exp and exp.get("conversion"))

    # P2e: a refused conversion must not leave the previous conversion's record in the export.
    page.fill("#conv-src", "5,50,10")
    page.click("#btn-convert")
    page.wait_for_timeout(300)
    state = page.get_attribute("#conv-msg", "data-state")
    exp2 = page.evaluate("() => window.__almCopasParity()")
    results["P2e refused conversion clears the record"] = state == "refused" and (exp2 is None or exp2.get("conversion") is None)
    results["no page errors"] = not errors
    browser.close()

print(json.dumps(results, indent=1))
sys.exit(0 if all(results.values()) else 1)
