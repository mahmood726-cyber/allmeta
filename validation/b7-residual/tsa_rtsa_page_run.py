# Feeds the TSA page (tsa/index.html, Edge via Playwright) RTSA's own information definitions and spending convention, via the page's
# __almTsaCompute hook (tGrid = information fractions, spendingConvention = "total" | "per-side"), and records the boundaries.
import json, pathlib, os
from playwright.sync_api import sync_playwright
here = pathlib.Path(__file__).resolve().parent
root = here.parents[1]
url = (root/"tsa"/"index.html").as_uri()
fx = json.load(open(root/"tsa"/"tests"/"fixtures"/"tsa-re-oracle.json"))
studies = fx.get("studies") or fx["input"]["studies"]
txt = "\n".join("%s, %r, %r"%(s["label"],s["est"],s["se"]) for s in studies)
R = json.load(open(here/"rtsa_reference.json"))
rt = [t for t in R["timing"]]
ub = R["upper"]
# looks RTSA actually places a boundary at (non-missing upper), plus the final planned look
idx_all = list(range(len(rt)))
idx_b = [i for i,u in enumerate(ub) if u is not None]
cumN = R["cumN"]; HARIS = R["HARIS"]
frac_indep = [n/HARIS for n in cumN]           # patients / heterogeneity-adjusted required patients (RTSA's definition, rebuilt from the data)
with sync_playwright() as p:
    b = p.chromium.launch(channel=os.environ.get("CH","msedge")); pg = b.new_page(); pg.goto(url)
    pg.evaluate("""([t])=>{function s(i,v){var e=document.getElementById(i);e.value=v;e.dispatchEvent(new Event('input',{bubbles:true}));e.dispatchEvent(new Event('change',{bubbles:true}));}
      s('f-data',t);s('f-model','DL');s('f-ris-mode','auto');s('f-delta','0.287682072451781');s('f-alpha','0.05');s('f-power','0.8');}""",[txt])
    pg.wait_for_timeout(500)
    st = pg.evaluate("()=>JSON.parse(JSON.stringify(window.__almTsaRState()))")
    S = pg.evaluate("()=>JSON.parse(JSON.stringify(window.__almTsaRState().studies))")
    def comp(tg, conv):
        return pg.evaluate("""([S,tg,conv])=>{var r=window.__almTsaCompute({studies:S,model:'DL',alpha:0.05,power:0.8,delta:0.287682072451781,tGrid:tg,spendingConvention:conv});
            return {ob:r.ob, ris:r.ris, D2:r.D2, final:r.cumulative[r.cumulative.length-1]}}""",[S,tg,conv])
    info=0; page_frac=[]
    ris = comp([0.5],"total")["ris"]
    for s in S: info += 1/(s["se"]**2); page_frac.append(info/ris)
    out = {"page_state": st["page"], "page_ris": ris, "page_fractions": page_frac, "rtsa_fractions_all15": rt, "rtsa_fractions_bounded": [rt[i] for i in idx_b], "idx_bounded": idx_b,
           "fractions_from_patients": frac_indep, "rtsa_upper": ub, "scenarios": {}}
    SC = {
      "1_page_default__page_fractions__total_spending": (page_frac, "total"),
      "2_page_fractions__per_side_spending": (page_frac, "per-side"),
      "3_rtsa_fractions_bounded_looks__total_spending": ([rt[i] for i in idx_b], "total"),
      "4_rtsa_fractions_bounded_looks__per_side_spending": ([rt[i] for i in idx_b], "per-side"),
      "5_rtsa_fractions_all15_looks__per_side_spending": (rt, "per-side"),
      "6_patient_fractions_cumN_over_HARIS_14looks__per_side": (frac_indep, "per-side"),
      "7_patient_fractions_14looks_plus_final__per_side": (frac_indep+[1.0], "per-side"),
    }
    for k,(tg,conv) in SC.items():
        r = comp(tg, conv); out["scenarios"][k] = {"t": tg, "convention": conv, "ob": r["ob"]}
    out["final_cum"] = comp([0.5],"total")["final"]
    b.close()
open(here/"tsa_rtsa_page_output.json","w").write(json.dumps(out,indent=1).replace("-Infinity","null").replace("Infinity","null"))
for k,v in out["scenarios"].items(): print(k, [round(x,6) if x is not None else None for x in v["ob"]][-4:])
