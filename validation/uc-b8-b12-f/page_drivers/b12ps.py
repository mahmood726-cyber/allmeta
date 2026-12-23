from pw import *
import json
out={}
with sync_playwright() as p:
    b=launch(p); pg=b.new_page(accept_downloads=True); pg.goto("http://localhost:8765/prisma-screen/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#f-data")
    pg.click("#btn-example"); pg.wait_for_timeout(1500)
    out["text"]=pg.inner_text("body"); out["data"]=pg.input_value("#f-data")
    with pg.expect_download() as d: pg.click("#btn-json")
    out["json"]=open(d.value.path(),encoding="utf-8").read()
    b.close()
json.dump(out,open("b12ps.json","w"),indent=1)
print(out["data"][:1500]); t=out["text"]; i=t.find("kappa"); print(t[max(0,i-500):i+600]); print(out["json"][:1500])
