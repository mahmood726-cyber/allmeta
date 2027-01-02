from pw import *
import json
vals=dict(ai=12,bi=88,ci=20,di=80,x1i=15,t1i=1000,x2i=25,t2i=1100,m1i=5.2,sd1i=1.9,n1i=12,m2i=4.1,sd2i=2.3,n2i=15,ri=0.35,ni=40,xi=15,ti=1000,mi=5.2,sdi=1.9)
out={}
with sync_playwright() as p:
    b=launch(p); pg=b.new_page(); pg.goto("http://localhost:8765/effect-size-converter/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#esp-measure")
    opts=pg.eval_on_selector_all("#esp-measure option","o=>o.map(x=>x.value)")
    for m in opts:
        pg.select_option("#esp-measure",m); pg.wait_for_timeout(200)
        ids=pg.eval_on_selector_all("#esp-inputs input","e=>e.map(x=>x.id)")
        inp={}
        for i in ids:
            k=i.replace("esp-","")
            v=vals.get(k)
            if k=="ni" and m in("PR","PLN","PLO","PRZ","PAS","PFT"): v=60
            if k=="ni" and m in("MNLN","CVLN","SDLN"): v=25
            if k=="ti": v=1000
            if v is None: inp[k]=None; continue
            inp[k]=v; pg.fill("#"+i,str(v)); pg.dispatch_event("#"+i,"input")
        pg.click("#btn-esp"); pg.wait_for_timeout(300)
        rows=pg.eval_on_selector_all("#esp-body tr","tr=>tr.map(r=>Array.from(r.querySelectorAll('[data-q]')).map(c=>[c.dataset.q,c.dataset.value]))")
        out[m]=dict(inputs=inp,rows=rows,msg=pg.inner_text("#esp-msg"))
    b.close()
json.dump(out,open("esc3.json","w"),indent=1)
for m,v in out.items(): print(m,v["inputs"],v["rows"][:1])
