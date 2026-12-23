"""Drive the four B6 pages headlessly (playwright chromium, local static server) with the use-case inputs.
Writes page DOM text and each page's own exported R script to ./out. Python: python -I not needed (our own script)."""
import functools, http.server, socketserver, threading, json, sys, io
from pathlib import Path
from playwright.sync_api import sync_playwright
HERE = Path(__file__).resolve().parent; ROOT = HERE.parents[1]; OUT = HERE / "out"; OUT.mkdir(exist_ok=True)
SMD = [("St1",-0.355169640940107,0.0130646755415297),("St2",-0.347940022739099,0.0644688760988567),("St3",-2.31756916016373,0.0458121102801828),
("St4",-1.88798225293685,0.160617735936173),("St5",-0.383964141169701,0.205433278392224),("St6",0.172148669069591,0.0369105700003619),
("St7",0.272052073852932,0.0602671258364327),("St8",-0.424596271894261,0.0148630384193327),("St9",0.289556230080755,0.0362717341580545)]
MD = [("St1",-20,6.364591358416977),("St2",-2,1.442444162278153),("St3",-55,3.9621211182734615),("St4",-71,12.256517540566824),("St5",-4,4.160251471689218),
("St6",1,1.0804357595430305),("St7",11,9.725694142821622),("St8",-10,2.512146350165487),("St9",7,4.454470528840402)]
SE = [(l,y,v**0.5) for l,y,v in SMD]
fmt = lambda rows: "\n".join(", ".join(str(x) for x in r) for r in rows)
def serve():
    h = functools.partial(http.server.SimpleHTTPRequestHandler, directory=str(ROOT)); h.log_message = lambda *a, **k: None
    s = socketserver.ThreadingTCPServer(("127.0.0.1", 18765), h); threading.Thread(target=s.serve_forever, daemon=True).start(); return s
def save(name, txt): (OUT / name).write_text(txt, encoding="utf-8")
def download(p, sel, name):
    with p.expect_download(timeout=60000) as d: p.click(sel)
    path = d.value.path(); save(name, Path(path).read_text(encoding="utf-8"))
with sync_playwright() as pw:
    serve(); b = pw.chromium.launch(executable_path="C:/Program Files/Google/Chrome/Application/chrome.exe", headless=True); B = "http://127.0.0.1:18765/"
    def page(url):
        p = b.new_context(accept_downloads=True).new_page(); p.on("pageerror", lambda e: print("PAGEERROR", url, e)); p.goto(B + url, wait_until="load"); p.wait_for_timeout(1500); return p
    # 1 bma-tau-priors (label, yi, vi)
    p = page("bma-tau-priors/"); p.wait_for_function("window.__almRCheckInputs && window.__almRCheckInputs()")
    p.fill("#src", fmt(SMD)); p.click("#btn-run"); p.wait_for_timeout(3000)
    save("page_bma_tau_priors.txt", p.inner_text("#summary-card") + "\n---\n" + p.inner_text("#per-model")); download(p, "#btn-r-script", "bma_tau_priors_exported.R")
    # 2 bayesian-ma SMD conjugate (PM, prior N(0,1)) + full Bayesian halfnormal 1 flat
    p = page("bayesian-ma/"); p.fill("#f-data", fmt(SE)); p.select_option("#f-tau-method", "PM"); p.fill("#f-mu0", "0"); p.fill("#f-tau0", "1"); p.wait_for_timeout(800)
    save("page_bayesian_ma_smd_conjugate.txt", p.inner_text("#stats-wrap")); download(p, "#btn-r-script", "bayesian_ma_smd_exported.R")
    p.evaluate("document.querySelector('#bf-panel details').open = true"); p.select_option("#bf-prior", "halfnormal"); p.fill("#bf-scale", "1"); p.check("#bf-flat"); p.click("#bf-run"); p.wait_for_timeout(3000)
    save("page_bayesian_ma_smd_full.txt", p.inner_text("#bf-result"))
    # 3 same page, MD scale: conjugate N(0,40^2) PM; full halfnormal 10 flat
    p = page("bayesian-ma/"); p.fill("#f-data", fmt(MD)); p.select_option("#f-tau-method", "PM"); p.fill("#f-mu0", "0"); p.fill("#f-tau0", "40"); p.wait_for_timeout(800)
    save("page_bayesian_ma_md_conjugate.txt", p.inner_text("#stats-wrap")); download(p, "#btn-r-script", "bayesian_ma_md_exported.R")
    p.evaluate("document.querySelector('#bf-panel details').open = true"); p.select_option("#bf-prior", "halfnormal"); p.fill("#bf-scale", "10"); p.check("#bf-flat"); p.click("#bf-run"); p.wait_for_timeout(3000)
    save("page_bayesian_ma_md_full.txt", p.inner_text("#bf-result"))
    # 4 sampler: estimate, SE, label ; 4 runs
    for i in range(4):
        p = page("bayesian-mcmc/"); p.wait_for_function("window.__almRCheckInputs && window.__almRCheckInputs()")
        p.fill("#src", "\n".join(f"{y}, {s}, {l}" for l, y, s in SE)); p.fill("#iter", "10000"); p.fill("#burn", "2000"); p.fill("#chains", "2"); p.select_option("#tau-prior-type", "halfnormal"); p.fill("#tau-prior", "1")
        p.click("#btn-run"); p.wait_for_function("document.querySelectorAll('#body tr').length>0 && /Done|done|R-hat/.test(document.body.innerText)", timeout=120000); p.wait_for_timeout(1500)
        save(f"page_mcmc_run{i+1}.txt", p.inner_text("#body")); download(p, "#btn-r-script", f"mcmc_run{i+1}_exported.R")
    # 5 robma
    p = page("robma/"); p.fill("#f-data", fmt(SE)); p.wait_for_timeout(2000)
    save("page_robma.txt", p.inner_text("#headline") + "\n---\n" + p.inner_text("#model-body")); download(p, "#btn-r", "robma_exported.R")
    b.close()
print("done")
