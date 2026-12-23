import json,sys
from pw import *
URL="http://localhost:8765/median-to-mean/index.html"
cases={"arm1":dict(n=60,q1=3,m=5,q3=8),"arm2":dict(n=18,q1=2.5,m=4.8,q3=7.2)}
out={}
with sync_playwright() as p:
    b=launch(p); 
    for k,c in cases.items():
        pg=b.new_page(accept_downloads=True); pg.goto(URL); pg.wait_for_timeout(800)
        pg.select_option("#scenario","C3")
        for f,v in c.items():
            pg.fill("#"+f,str(v))
            pg.dispatch_event("#"+f,"input")
        pg.click("#btn-run"); pg.wait_for_timeout(1500)
        with pg.expect_download() as d: pg.click("#export-json")
        path=d.value.path(); out[k]=json.load(open(path,encoding="utf-8"))
        out[k+"_text"]=pg.inner_text("body")[:4000]
        pg.close()
    b.close()
json.dump(out,open("m2m_page.json","w"),indent=1)
print(json.dumps(out["arm1"],indent=1)[:3500])
