from pw import *
import json,re
src="""yi,vi,published_date,rob_history
-0.30,0.010,2021-01-15,2021-01-15|low
-0.25,0.014,2021-06-01,2021-06-01|low;2024-03-10|some
-0.40,0.018,2022-02-20,2022-02-20|low
-0.20,0.012,2022-09-12,2022-09-12|some
-0.50,0.015,2023-03-05,2023-03-05|low
-0.35,0.012,2023-09-20,2023-09-20|low;2024-08-15|high
-0.60,0.020,2024-02-14,2024-02-14|low
-0.45,0.011,2024-09-01,2024-09-01|low
"""
out={}
def setv(pg,i,v):
    pg.evaluate("([i,v])=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}",[i,v])
with sync_playwright() as p:
    b=launch(p); pg=b.new_page(); pg.goto("http://localhost:8765/living-rob-pool/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#btn-run")
    setv(pg,"src",src); pg.click("#btn-run"); pg.wait_for_timeout(1500)
    out["default"]=pg.inner_text("body")
    setv(pg,"f-snaps","2024-03-01, 2024-03-15, 2024-08-01, 2024-08-31"); pg.click("#btn-run"); pg.wait_for_timeout(1500)
    out["custom"]=pg.inner_text("body")
    b.close()
json.dump(out,open("b11a.json","w"),indent=1)
t=out["default"]; i=t.find("DATE"); print(t[i:i+2600])
t=out["custom"]; i=t.find("DATE"); print(t[i:i+700])
