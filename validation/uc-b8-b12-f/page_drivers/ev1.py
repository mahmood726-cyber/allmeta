from pw import *
import json,os
D="F:/claude-temp/wt/uc-b8-b12-f/validation/uc-b8-b12-f/evalue_scripts"; os.makedirs(D,exist_ok=True)
cases=[
 ("RR_paper",dict(measure="RR",point=2,lo=1.5,hi=2.7)),
 ("RR_protective",dict(measure="RR",point=0.6,lo=0.4,hi=0.9)),
 ("RR_ciincl1",dict(measure="RR",point=1.3,lo=0.8,hi=2.1)),
 ("OR_rare",dict(measure="OR",point=1.8,lo=1.2,hi=2.6,rare=True)),
 ("OR_common",dict(measure="OR",point=1.8,lo=1.2,hi=2.6,rare=False)),
 ("HR_rare",dict(measure="HR",point=0.7,lo=0.55,hi=0.9,rare=True)),
 ("HR_common",dict(measure="HR",point=0.7,lo=0.55,hi=0.9,rare=False)),
 ("RR_pointonly",dict(measure="RR",point=2)),
]
out={}
with sync_playwright() as p:
    b=launch(p); pg=b.new_page(accept_downloads=True); pg.goto("http://localhost:8765/evalue/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#measure")
    for name,c in cases:
        pg.select_option("#measure",c["measure"]); pg.wait_for_timeout(150)
        for f in("point","lo","hi"):
            pg.fill("#"+f,str(c[f]) if f in c else ""); pg.dispatch_event("#"+f,"input")
        if "rare" in c: pg.set_checked("#rare",c["rare"])
        pg.click("#btn-run"); pg.wait_for_timeout(500)
        with pg.expect_download() as d: pg.click("#btn-download-r")
        s=open(d.value.path(),encoding="utf-8").read(); open(f"{D}/{name}.R","w",encoding="utf-8").write(s)
        out[name]=pg.inner_text("#result") if pg.query_selector("#result") else pg.inner_text("body")[:600]
    b.close()
json.dump(out,open("ev1.json","w"),indent=1)
