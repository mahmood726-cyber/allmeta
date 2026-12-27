# Drives tsa/index.html headlessly with the 14 magnesium trials (dat.egger2001[1:14,]); dumps full-precision page state.
import json, pathlib, os
from playwright.sync_api import sync_playwright
root = pathlib.Path(__file__).resolve().parents[2]
url = (root/"tsa"/"index.html").as_uri()
fx = json.load(open(root/"tsa"/"tests"/"fixtures"/"tsa-re-oracle.json"))
print(list(fx.keys())[:12])
studies = fx.get("studies") or fx["input"]["studies"]
txt = "\n".join("%s, %r, %r"%(s["label"],s["est"],s["se"]) for s in studies)
S = [("DL_all14","DL",14,"0.287682072451781","0.05","0.8"),
     ("FE_all14","FE",14,"0.287682072451781","0.05","0.8"),
     ("DL_first8","DL",8,"0.287682072451781","0.05","0.8"),
     ("DL_all14_a01_p90","DL",14,"0.2","0.01","0.9")]
out={}
with sync_playwright() as p:
    b=p.chromium.launch(channel="msedge")
    for id,model,n,delta,alpha,power in S:
        pg=b.new_page(); pg.goto(url)
        t="\n".join(txt.split("\n")[:n])
        pg.evaluate("""([t,model,delta,alpha,power])=>{function s(i,v){var e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}
          s('f-data',t);s('f-model',model);s('f-ris-mode','auto');s('f-delta',delta);s('f-alpha',alpha);s('f-power',power);}""",[t,model,delta,alpha,power])
        pg.wait_for_timeout(500)
        st=pg.evaluate("()=>JSON.parse(JSON.stringify(window.__almTsaRState()))")
        st["ob"]=pg.evaluate("""([n,model,delta,alpha,power])=>{var st=window.__almTsaRState();var S=st.studies.slice(0,n);
            var c=window.__almTsaCompute({studies:S,model:model,alpha:parseFloat(alpha),power:parseFloat(power),delta:parseFloat(delta),tGrid:[0.5]});
            var info=0,t=[];S.forEach(function(s){info+=1/(s.se*s.se);t.push(info/st.page.ris)});
            var r=window.__almTsaCompute({studies:S,model:model,alpha:parseFloat(alpha),power:parseFloat(power),delta:parseFloat(delta),tGrid:t});
            return {t:t,ob:JSON.parse(JSON.stringify(r.ob))}}""",[n,model,delta,alpha,power])
        st["inputs"]=dict(model=model,n=n,delta=delta,alpha=alpha,power=power)
        out[id]=st; pg.close()
    b.close()
open(pathlib.Path(__file__).with_name("tsa_page_output.json"),"w").write(json.dumps(out,indent=1).replace("-Infinity","null").replace("Infinity","null"))
for k,v in out.items(): print(k, v and v["page"])
