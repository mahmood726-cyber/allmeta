from pw import *
import json
D=json.load(open("F:/claude-temp/wt/uc-b8-b12-f/hub/shared/tests/unit/umbrella-overlap-r-validation.json",encoding="utf-8"))
cases=[(c["name"],"\n".join(f'{r["label"]}: '+", ".join(r["study_ids"]) for r in c["reviews"])) for c in D["cases"]]
cases+= [("page_example",None),("space_sep","A: 101 102 103 104 105\nB: 103 104 105 106 107\nC: 104 105 106 108")]
out={}
with sync_playwright() as p:
    b=launch(p); pg=b.new_page(accept_downloads=True); pg.goto("http://localhost:8765/umbrella-overlap/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#f-data")
    for name,txt in cases:
        if txt is None: pg.click("#btn-example"); pg.wait_for_timeout(200); txt=pg.input_value("#f-data")
        else: pg.fill("#f-data",txt); 
        pg.click("#btn-run"); pg.wait_for_timeout(250)
        with pg.expect_download() as d: pg.click("#btn-export")
        j=json.load(open(d.value.path(),encoding="utf-8")); out[name]=dict(input=txt,result=j)
    b.close()
json.dump(out,open("umb.json","w"),indent=1)
k=list(out)[0]; print(json.dumps(out[k]["result"])[:1500]); print(len(out))
