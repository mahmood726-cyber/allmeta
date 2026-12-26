"""Compare the page's numbers (page-output.json) with R (r-reference-output.txt) for each scenario.
Peto and inverse variance: metafor rma.peto and rma(method = "EE") on escalc(add, to = "only0").
Beta-binomial: the independent base-R likelihood maximiser of beta-binomial-ma/tests/oracle.R (IND), Wald interval (Hessian in b0, b1, log rho).
Run: python3 -I compare.py"""
import json, os
here = os.path.dirname(os.path.abspath(__file__))
js = {s["name"]: s for s in json.load(open(os.path.join(here, "page-output.json")))}
worst = {"peto": 0, "iv": 0, "bb": 0}
for line in open(os.path.join(here, "r-reference-output.txt")):
    p = line.strip().split("|")
    name = p[0]
    for key, col in (("peto", 1), ("iv", 2), ("bb", 3)):
        r = [float(x) for x in p[col].split()]
        j = js[name][key]
        rel = max(abs(a - b) / abs(b) for a, b in zip(j, r))
        worst[key] = max(worst[key], rel)
        if [f"{a:.2f}" for a in j] != [f"{a:.2f}" for a in r]:
            print("differs at 2 decimals:", name, key, j, r, p[4])
print("scenarios:", len(js), "largest relative difference:", {k: f"{v:.1e}" for k, v in worst.items()})
