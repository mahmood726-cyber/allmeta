"""Post-hoc checks on the one candidate that met the pre-registered rule (attrition). NOT pre-registered; could only block shipping. The candidate was NOT shipped.
1 effect on the RoB 2 ratings the page displays (ROBoto2 D2, D3); 2 what the score tracks; 3 behaviour on short pasted text."""
import json, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np, learn as L
from metrics import *
W, HERE = L.W, os.path.dirname(os.path.abspath(__file__)); g = json.load(open(f"{HERE}/learn_dev.json"))["attrition"]; out = {}
m = L.Model(g["kind"], g["C"]).fit([r for r in L.load("ctrain") + L.load("nc_dev") if r["dom"] == "attrition"])
low = lambda ev: m.score([dict(ev=e, votes={}, page="") for e in ev]) >= g["thr"]
A = json.load(open(f"{W}/rb2_attrition.json", encoding="utf-8")); ml = dict(zip(A, low([a["ev"] for a in A.values()])))
new = lambda t: "low" if ml[t] else "high" if A[t]["page"] == "high" else "unclear"
for d in ("D2", "D3"):
    R = [r for r in L.load("rb2") if r["dom"] == d]; w = weights([r["paper"] for r in R]); y = np.array([r["label"] == "low" for r in R]); y3 = [r["label"] for r in R]
    P = {"rules": [A[r["text"]]["J"][A[r["text"]]["page"]][d] for r in R], "attrition model": [A[r["text"]]["J"][new(r["text"])][d] for r in R]}
    assert P["rules"] == [r["page"] for r in R]
    f = {k: binary(y, np.array(p) == "low", w)["f1"] for k, p in P.items()}; a = {k: three(y3, p, w, ("low", "some", "high")) for k, p in P.items()}
    out[d] = {k: dict(f1=ci(f[k]), acc3=ci(a[k]["acc3"]), kappa3=ci(a[k]["kappa3"])) for k in P} | {"model minus rules": dict(f1=ci(f["attrition model"] - f["rules"]), kappa3=ci(a["attrition model"]["kappa3"] - a["rules"]["kappa3"]))}
for s in ("nc_held", "ctest"):  # is the macro-F1 gain also a gain in chance-corrected agreement?
    R = [r for r in L.load(s) if r["dom"] == "attrition"]; w = weights([r["paper"] for r in R]); y = np.array([r["label"] == "low" for r in R])
    q = [binary(y, p, w) for p in (m.score(R) >= g["thr"], np.array([r["page"] == "low" for r in R]))]; out[f"{s} attrition model minus shipped rules"] = {k: ci(q[0][k] - q[1][k]) for k in ("f1", "kappa", "acc", "sens", "spec")}
T = [r for s in ("nc_held", "ctest") for r in L.load(s) if r["dom"] == "attrition"]; z = m.score(T); n = np.array([len(r["ev"]) for r in T]); y = np.array([r["label"] == "low" for r in T])
from scipy.stats import spearmanr
out["score vs number of evidence sentences (Spearman)"] = float(spearmanr(z, n)[0]); out["no evidence sentence"] = dict(n=int((n == 0).sum()), called_low=int((z[n == 0] >= g["thr"]).sum()))
S = {"All 120 randomised participants completed the study and were included in the intention-to-treat analysis.": "low",
     "There were no losses to follow-up and no withdrawals.": "low", "No participants withdrew; outcome data were complete for all randomised patients.": "low",
     "Attrition was high: 45% of the intervention group and 12% of the control group dropped out and were excluded from the analysis.": "not low",
     "Half of the participants were lost to follow-up and only completers were analysed.": "not low", "Dropout differed markedly between groups (38% v 9%) and no imputation was performed.": "not low"}
out["constructed one-sentence texts"] = {s: dict(expected=e, model="low" if p else "not low") for (s, e), p in zip(S.items(), low([[s] for s in S]))}
print(json.dumps(out, indent=1)); json.dump(out, open(f"{HERE}/attrition_check.json", "w"), indent=1)
