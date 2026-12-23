from pw import *
import json
out={}
with sync_playwright() as p:
    b=launch(p); pg=b.new_page(); pg.goto("http://localhost:8765/cross-design/index.html", wait_until="domcontentloaded"); pg.wait_for_selector("#btn-run")
    sel=pg.eval_on_selector("select","s=>s.id||s.className")
    pg.select_option("select","ppv23_ipd"); pg.wait_for_timeout(500)
    out["src"]=pg.input_value("#src"); pg.click("#btn-run"); pg.wait_for_timeout(2500)
    out["text"]=pg.inner_text("body")
    # alpha sweep
    sw={}
    for a in ("0","0.25","1","0.5"):
        pg.evaluate("a=>{const e=document.getElementById('f-alpha');e.value=a;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}",a)
        pg.click("#btn-run"); pg.wait_for_timeout(1200); sw[a]=pg.inner_text("body")
    out["sweep"]=sw
    b.close()
json.dump(out,open("b11c.json","w"),indent=1)
print(out["src"][:900]); t=out["text"]; i=t.find("METHOD"); print(t[i:i+900])
