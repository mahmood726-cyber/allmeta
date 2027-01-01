"""Read the pages' actual CSS cascade offline; called by the Node regression."""
import json
import os
from pathlib import Path
import tempfile

from playwright.sync_api import sync_playwright

ROOT = Path(__file__).resolve().parents[4]
rows = []
with tempfile.TemporaryDirectory(prefix="contrast-browser-", dir=ROOT) as scratch:
    os.environ["TEMP"] = os.environ["TMP"] = scratch
    with sync_playwright() as p:
        try:
            browser = p.chromium.launch()
            engine = "chromium"
        except Exception:
            browser = p.chromium.launch(channel="msedge")
            engine = "msedge"
        try:
            for scheme in ("light", "dark"):
                context = browser.new_context(color_scheme=scheme, service_workers="block")
                # No network requests, including requests initiated by page scripts.
                context.route("**/*", lambda route: route.continue_()
                              if route.request.url.startswith("file:") else route.abort())
                page = context.new_page()
                for relative, selector, label in (
                    ("index.html", "#project-grid a.project-link-primary", "Open App"),
                    ("amstar-2/index.html", "span.critical", "CRITICAL"),
                ):
                    page.goto((ROOT / relative).as_uri(), wait_until="load")
                    page.locator("details.group-section").evaluate_all("els => els.forEach(el => el.open = true)")
                    page.locator(selector).first.wait_for(state="visible")
                    pairs = page.locator(selector).evaluate_all("""elements => elements.map(el => {
                        const s = getComputedStyle(el);
                        return {foreground: s.color, background: s.backgroundColor,
                            image: s.backgroundImage, opacity: s.opacity,
                            text: el.textContent, ariaLabel: el.getAttribute('aria-label')};
                    })""")
                    rows.append(dict(page=relative, scheme=scheme, label=label, pairs=pairs))
                context.close()
        finally:
            browser.close()
print(json.dumps(dict(engine=engine, rows=rows)))
