from pw import *
import json
src="""study,time,outcome,yi,vi,rob
S1,2020,primary,-0.30,0.010,low
S1,2020,secondary,-0.20,0.012,low
S2,2020,primary,-0.25,0.011,low
S2,2020,secondary,-0.18,0.012,low
S3,2021,primary,-0.40,0.014,some
S3,2021,secondary,-0.30,0.015,some
S4,2022,primary,-0.20,0.011,low
S4,2022,secondary,-0.15,0.013,low
S5,2023,primary,-0.55,0.013,high
S5,2023,secondary,-0.45,0.014,high
S6,2024,primary,-0.42,0.012,low
S6,2024,secondary,-0.32,0.013,low
"""
def setv(pg,i,v):
    pg.evaluate("([i,v])=>{const e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}",[i,v])
out={}
with sync_playwright() as p:
    b=launch(p)
    pg=b.new_page(); pg.goto("http://localhost:8765/everything-model/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#btn-run")
    setv(pg,"src",src); pg.click("#btn-run"); pg.wait_for_timeout(5000); out["everything"]=pg.inner_text("body"); out["everything_html_numbers"]=pg.evaluate("()=>Object.keys(window).filter(k=>/res|fit|result|last/i.test(k)).slice(0,30)")
    pg.close()
    pg=b.new_page(); pg.goto("http://localhost:8765/cross-design/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#btn-run")
    print(pg.eval_on_selector("#src","e=>e.placeholder"))
    print(pg.eval_on_selector_all("select","s=>s.map(x=>x.id+':'+Array.from(x.options).map(o=>o.value).join('/'))"))
    b.close()
json.dump(out,open("b11b.json","w"),indent=1)
t=out["everything"]; i=t.find("PER-OUTCOME"); print(t[max(0,i-400):i+800]); print(out["everything_html_numbers"])
