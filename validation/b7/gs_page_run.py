# Drives gsdesign/index.html headlessly (chromium) with fixed designs, dumps full-precision page output.
import json, sys, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]
url = (root/"gsdesign"/"index.html").as_uri()
D = [
 dict(id="obf4",        alpha="0.025",K="4",timing="",spend="obf",param="",sided="1",fut="none",power="0.9"),
 dict(id="pocock4",     alpha="0.025",K="4",timing="",spend="pocock",param="",sided="1",fut="none",power="0.9"),
 dict(id="obf4_twosided",alpha="0.05",K="4",timing="",spend="obf",param="",sided="2",fut="none",power="0.9"),
 dict(id="obf3_uneven", alpha="0.025",K="3",timing="0.3, 0.6, 1",spend="obf",param="",sided="1",fut="none",power="0.8"),
 dict(id="hsd_m4_k5",   alpha="0.025",K="5",timing="",spend="hsd",param="-4",sided="1",fut="none",power="0.9"),
 dict(id="power2_k3",   alpha="0.025",K="3",timing="",spend="landemets",param="2",sided="1",fut="none",power="0.9"),
 dict(id="obf4_futOBF_nonbind",alpha="0.025",K="4",timing="",spend="obf",param="",sided="1",fut="obf",fparam="",bind="0",power="0.9"),
 dict(id="obf3_futHSD_bind",alpha="0.025",K="3",timing="",spend="obf",param="",sided="1",fut="hsd",fparam="-2",bind="1",power="0.9"),
]
out={}
with sync_playwright() as p:
    import os; b=p.chromium.launch(channel=os.environ.get('CH','msedge')); 
    for d in D:
        pg=b.new_page(); pg.goto(url)
        def setv(i,v):
            pg.evaluate("([i,v])=>{var e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}",[i,v])
        for k in ["alpha","K","timing","spend","sided","power"]: setv(k,d[k])
        if d.get("param"): setv("param",d["param"])
        setv("fut",d["fut"])
        if d.get("fparam"): setv("fparam",d["fparam"])
        if d.get("bind"): setv("bind",d["bind"])
        pg.click("#run")
        r=pg.evaluate("""()=>{var L=window._almLastGSD; if(!L) return {error:document.getElementById('design-warning').textContent||document.getElementById('summary').textContent};
          var b=L.rows, dsg=b.design;
          return {rows:b.map(function(r){return {infoFrac:r.infoFrac,z_eff:r.z_eff,z_fut:r.z_fut,nomP:r.nomP_eff,cumAlpha:r.cumAlpha,pH1:r.probEffH1}}),
                  inflation:dsg.inflation,en:dsg.en,nFix:dsg.nFix,testType:dsg.testType,summary:document.getElementById('summary').textContent}}""")
        r["inputs"]=d; out[d["id"]]=r; pg.close()
    b.close()
txt=json.dumps(out,indent=1).replace("-Infinity","null").replace("Infinity","null")
open(pathlib.Path(__file__).with_name("gs_page_output.json"),"w").write(txt)
for k,v in out.items(): print(k, v.get("error") or (v["testType"], round(v["inflation"],6), [round(r["z_eff"],5) for r in v["rows"]]))
