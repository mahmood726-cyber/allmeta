# Drives gsdesign/index.html (Edge via Playwright), presses Simulate with many trials, dumps the page's own simulation table
# plus the design (bounds) the simulation used. SSR-off scenarios are checked against exact probabilities in gs_sim_check.R.
import json, os, pathlib
from playwright.sync_api import sync_playwright
root = pathlib.Path(os.environ.get("ALLMETA_ROOT", pathlib.Path(__file__).resolve().parents[2]))
url = (root/"gsdesign"/"index.html").as_uri()
ITER = os.environ.get("ITER","500000")
DESIGNS = {
 "obf4":            dict(alpha="0.025",K="4",timing="",spend="obf",param="",sided="1",fut="none",power="0.9"),
 "obf4_futOBF_nb":  dict(alpha="0.025",K="4",timing="",spend="obf",param="",sided="1",fut="obf",fparam="",bind="0",power="0.9"),
 "obf3_uneven_futHSD": dict(alpha="0.025",K="3",timing="0.3, 0.6, 1",spend="obf",param="",sided="1",fut="hsd",fparam="-2",bind="0",power="0.8"),
}
# (id, design, simulation inputs)
SIMS = [
 ("A_obf4_inv",       "obf4", dict(sd="5",nmax="60",alts="0, 1, 2, 3, 4",comb="inverseNormal",ssr="0",seed="20261021")),
 ("B_obf4_inv_seed2", "obf4", dict(sd="5",nmax="60",alts="0, 1, 2, 3, 4",comb="inverseNormal",ssr="0",seed="12345")),
 ("C_obf4_gs",        "obf4", dict(sd="5",nmax="60",alts="0, 1, 2, 3, 4",comb="groupSequential",ssr="0",seed="777")),
 ("D_obf4_fut_inv",   "obf4_futOBF_nb", dict(sd="5",nmax="60",alts="0, 1, 2, 3, 4",comb="inverseNormal",ssr="0",seed="20261021")),
 ("E_obf3_futHSD_inv","obf3_uneven_futHSD", dict(sd="3",nmax="120",alts="0, 0.5, 1, 1.5",comb="inverseNormal",ssr="0",seed="4242")),
 # sample-size re-estimation on: compared with rpact::getSimulationMeans (Monte Carlo vs Monte Carlo)
 ("F_obf4_ssr_inv",   "obf4", dict(sd="5",nmax="60",alts="0, 1, 2, 3, 4",comb="inverseNormal",ssr="1",cp="0.8",smin="20",smax="80",th1="",seed="20261021")),
 ("G_obf4_ssr_th1",   "obf4", dict(sd="5",nmax="60",alts="0, 1, 2, 3, 4",comb="inverseNormal",ssr="1",cp="0.8",smin="20",smax="80",th1="2",seed="99")),
]
out={}
with sync_playwright() as p:
    b=p.chromium.launch(channel=os.environ.get('CH','msedge'))
    for sid,did,s in SIMS:
        d=DESIGNS[did]; pg=b.new_page(); pg.goto(url)
        def setv(i,v):
            pg.evaluate("([i,v])=>{var e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}",[i,v])
        for k in ["alpha","K","timing","spend","sided","power"]: setv(k,d[k])
        if d.get("param"): setv("param",d["param"])
        setv("fut",d["fut"])
        if d.get("fparam"): setv("fparam",d["fparam"])
        if d.get("bind"): setv("bind",d["bind"])
        pg.click("#run")
        for k,v in s.items(): setv(k,v)
        setv("iter",ITER)
        pg.click("#simrun")
        pg.wait_for_function("()=>window._almGSDExport && window._almGSDExport.results && window._almGSDExport.results.simulation",timeout=600000)
        r=pg.evaluate("()=>JSON.parse(JSON.stringify(window._almGSDExport.results.simulation))")
        r["design_inputs"]=d; r["sim_inputs"]=s; out[sid]=r; pg.close()
        print(sid,"done",flush=True)
    b.close()
txt=json.dumps(out,indent=1).replace("NaN","null").replace("-Infinity","null").replace("Infinity","null")
open(pathlib.Path(__file__).with_name("gs_sim_page_output.json"),"w").write(txt)
