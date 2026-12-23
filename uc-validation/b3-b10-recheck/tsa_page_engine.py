"""Drives the tsa page (headless chromium via playwright) on dat.egger2001 and prints the page's own state.
Usage: python tsa_page_engine.py <repo_root>   (serves repo_root over http on a free port)"""
import sys, os, json, math, threading, http.server, socketserver, functools, io
sys.stdout = io.TextIOWrapper(sys.stdout.buffer, encoding="utf-8", errors="replace")
from playwright.sync_api import sync_playwright
root = os.path.abspath(sys.argv[1]); here = os.path.dirname(os.path.abspath(__file__))
H = functools.partial(http.server.SimpleHTTPRequestHandler, directory=root)
H.log_message = lambda *a, **k: None
srv = socketserver.TCPServer(("127.0.0.1", 0), H); port = srv.server_address[1]
threading.Thread(target=srv.serve_forever, daemon=True).start()
rows = [l.strip() for l in open(os.path.join(here, "egger2001_logOR.csv"), encoding="utf-8") if l.strip()]
def run(page, label, n, delta, model):
    page.goto(f"http://127.0.0.1:{port}/tsa/index.html"); page.wait_for_function("typeof window.__almTsaRState==='function'")
    page.evaluate("""([d, m, dl, mo]) => { const set=(id,v)=>{const e=document.getElementById(id); e.value=v; e.dispatchEvent(new Event('input',{bubbles:true})); e.dispatchEvent(new Event('change',{bubbles:true}));};
      set('f-ris-mode','auto'); set('f-delta',dl); set('f-alpha','0.05'); set('f-power','0.8'); set('f-model',mo); set('f-data', d); }""", ["\n".join(rows[:n]), None, str(delta), model])
    st = page.evaluate("window.__almTsaRState()")
    p = st["page"]
    print(f"[{label}] k={p['k']} model={model} delta={delta}")
    for k in ("ris","tau2","D2","info","pct","z","mu","lo","hi","bnd","crossed","tlo","thi"):
        if k in p: print(f"   page {k} = {p[k]}")
    return p
with sync_playwright() as pw:
    b = pw.chromium.launch(executable_path=os.environ.get("CHROMIUM_EXE") or None); pg = b.new_page()
    out = {}
    out["B7-DL"] = run(pg, "B7-DL", 14, 0.287682072451781, "DL")
    out["B7-FE"] = run(pg, "B7-FE", 14, 0.287682072451781, "FE")
    out["RC-DL-exact"] = run(pg, "RC-DL exact log(0.8)", 16, math.log(1/0.8), "DL")
    out["RC-DL-typed"] = run(pg, "RC-DL typed 0.2231", 16, 0.2231, "DL")
    out["RC-FE-exact"] = run(pg, "RC-FE exact log(0.8)", 16, math.log(1/0.8), "FE")
    b.close()
json.dump(out, open(os.path.join(here, "tsa_page_values.json"), "w"), indent=1)
