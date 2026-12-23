"""Drive mapriors page headlessly on RBesT::AS (r,n below) with page defaults; save metrics + exported R."""
import functools, http.server, socketserver, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[1]; OUT = HERE / "out"
R = [23,12,19,9,39,6,9,10]; N = [107,44,51,39,139,20,78,35]
h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT)); h.log_message = lambda *a, **k: None
socketserver.ThreadingTCPServer.allow_reuse_address = True
s = socketserver.ThreadingTCPServer(("127.0.0.1", 18766), h); threading.Thread(target=s.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="C:/Program Files/Google/Chrome/Application/chrome.exe", headless=True)
    p = b.new_context(accept_downloads=True).new_page(); p.on("pageerror", lambda e: print("PAGEERROR", e))
    p.goto("http://127.0.0.1:18766/mapriors/", wait_until="load"); p.wait_for_timeout(2500)
    p.evaluate("clearAll()")
    for i,(r,n) in enumerate(zip(R,N)): p.evaluate(f"addRow({{trial:'AS{i+1}',events:{r},n:{n}}})")
    p.wait_for_timeout(500); p.evaluate("document.getElementById('engineMode').value='model'")
    p.click("#runBtn"); p.wait_for_function("document.getElementById('results').style.display==='block' && document.getElementById('metricsGrid').innerText.length>50", timeout=300000); p.wait_for_timeout(3000)
    (OUT/"page_mapriors_AS.txt").write_text(p.inner_text("#metricsGrid") + "\n---ESS---\n" + p.inner_text("#essContent"), encoding="utf-8")
    with p.expect_download(timeout=60000) as d: p.evaluate("exportRCode()")
    (OUT/"mapriors_exported.R").write_text(Path(d.value.path()).read_text(encoding="utf-8"), encoding="utf-8")
    b.close()
s.shutdown(); print("done")
