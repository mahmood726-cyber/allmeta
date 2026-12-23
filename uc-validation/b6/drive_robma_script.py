import functools, http.server, socketserver, threading
from pathlib import Path
from playwright.sync_api import sync_playwright
import importlib.util, sys
HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[1]; OUT = HERE / "out"
SMD_SE = [("St1",-0.355169640940107,0.11430081163985539),("St2",-0.347940022739099,0.25390721946974387),("St3",-2.31756916016373,0.21403763753177335),("St4",-1.88798225293685,0.40077142604753274),("St5",-0.383964141169701,0.4532474802932985),("St6",0.172148669069591,0.19212123776501625),("St7",0.272052073852932,0.2454936370589525),("St8",-0.424596271894261,0.12191406161445324),("St9",0.289556230080755,0.19045139578919998)]
h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT)); h.log_message = lambda *a, **k: None
s = socketserver.ThreadingTCPServer(("127.0.0.1", 18767), h); threading.Thread(target=s.serve_forever, daemon=True).start()
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path="C:/Program Files/Google/Chrome/Application/chrome.exe", headless=True)
    p = b.new_context(accept_downloads=True).new_page(); p.goto("http://127.0.0.1:18767/robma/", wait_until="load"); p.wait_for_timeout(1500)
    p.fill("#f-data", "\n".join(", ".join(map(str, r)) for r in SMD_SE)); p.wait_for_timeout(2000)
    yi=[r[1] for r in SMD_SE]; se=[r[2] for r in SMD_SE]
    code = p.evaluate("([y,s]) => window.RobmaFullR.build(y, s, 'SMD')", [yi, se])   # the page's own generator (same function the button calls)
    (OUT / "robma_exported.R").write_text(code, encoding="utf-8"); print("saved", len(code))
    b.close()
