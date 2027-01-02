from pw import *
import json,re
out={}
csvtxt=open("F:/claude-temp/wt/uc-b8-b12-f/benchmark/data/nagtegaal_2019.csv",encoding="utf-8").read()
with sync_playwright() as p:
    b=launch(p)
    pg=b.new_page(accept_downloads=True); pg.goto("http://localhost:8765/benford-screen/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#btn-run")
    for nm,btn in (("benford_example","#btn-example"),("benford_anom","#btn-example-anom")):
        pg.click(btn); pg.wait_for_timeout(300); pg.click("#btn-run"); pg.wait_for_timeout(500)
        out[nm]=dict(data=pg.input_value("#f-data"), text=pg.inner_text("body")[:3000])
    pg.close()
    pg=b.new_page(accept_downloads=True); pg.goto("http://localhost:8765/citation-dedup/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#btn-run")
    pg.evaluate("t=>{const e=document.getElementById('input');e.value=t;e.dispatchEvent(new Event('input',{bubbles:true}));}",csvtxt); pg.click("#btn-run"); pg.wait_for_timeout(20000)
    out["dedup_text"]=pg.inner_text("body")[:3000]
    with pg.expect_download() as d: pg.click("#btn-export-groups")
    out["dedup_groups"]=open(d.value.path(),encoding="utf-8").read()
    b.close()
json.dump(out,open("b9pages.json","w"),indent=1)
print(out["benford_example"]["text"][:1200]); print(out["dedup_text"][:1200]); print(out["dedup_groups"][:600])
