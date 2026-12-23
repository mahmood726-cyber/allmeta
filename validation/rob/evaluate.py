"""Score every method on the same records and write results.json + results_tables.md.
  python -I evaluate.py   (needs *.page.json, rr_preds.json; learn_preds.json, llm_preds.json optional)"""
import json, os, sys, collections
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from metrics import *
W = os.environ["ROB_WORK"]; HERE = os.path.dirname(os.path.abspath(__file__))
opt = lambda p: json.load(open(p, encoding="utf-8")) if os.path.exists(p) else None
rr, learn, llm = opt(f"{W}/rr_preds.json") or {}, opt(f"{W}/learn_preds.json"), opt(f"{W}/llm_preds.json")
rrr = opt(f"{W}/rr_preds_rules.json"); res, md = {}, []
c1 = lambda t, k=1: "%.*f [%.*f, %.*f]" % (k, t[0], k, t[1], k, t[2])
def run(title, R, methods, doms, scale3=("low", "unclear", "high")):
    """methods: name -> (fn(record) -> bool low, fn(record) -> 3-level or None). First method is the page."""
    w = weights([r["paper"] for r in R]); y = np.array([r["label"] == "low" for r in R]); dm = np.array([r["dom"] for r in R]); y3 = [r["label"] for r in R]
    out = dict(records=len(R), papers=len({r["paper"] for r in R}), domains={}, comparisons={}); F = {}
    md.append(f"\n### {title}\n\n{out['records']} records, {out['papers']} papers.\n\n| Domain | n (low) | Method | Accuracy | Kappa | Sensitivity (low) | Specificity | Macro-F1 | 3-level accuracy | 3-level kappa |\n|---|--:|---|---|---|---|---|---|---|---|")
    P = {m: (np.array([f(r) for r in R]), [g(r) for r in R] if g else None) for m, (f, g) in methods.items()}
    mean = {m: collections.defaultdict(list) for m in methods}
    for d in list(doms) + ["MEAN"]:
        ix = np.flatnonzero(dm == d)
        for m in methods:
            if d == "MEAN": b = {k: np.mean(v, 0) for k, v in mean[m].items()}
            else:
                b = binary(y[ix], P[m][0][ix], w[:, ix])
                if P[m][1]: b |= three([y3[i] for i in ix], [P[m][1][i] for i in ix], w[:, ix], scale3)
                for k, v in b.items(): mean[m][k].append(v)
            F[d, m] = b["f1"]; s = {k: ci(v) for k, v in b.items()}; out["domains"].setdefault(d, {})[m] = s
            n = f"{len(ix)} ({int(y[ix].sum())})" if d != "MEAN" else ""
            md.append(f"| {d} | {n} | {m} | {c1(s['acc'])} | {c1(s['kappa'],2)} | {c1(s['sens'])} | {c1(s['spec'])} | {c1(s['f1'])} | {c1(s['acc3']) if 'acc3' in s else 'n/a'} | {c1(s['kappa3'],2) if 'kappa3' in s else 'n/a'} |")
    page = next(iter(methods)); md.append(f"\nPaired macro-F1 difference, {page} minus other (95% interval):\n\n| Domain | " + " | ".join(m for m in methods if m != page) + " |\n|---|" + "---|" * (len(methods) - 1))
    for d in list(doms) + ["MEAN"]:
        row = []
        for m in methods:
            if m == page: continue
            t = ci(F[d, page] - F[d, m]); v = verdict(t[1], t[2]); out["comparisons"].setdefault(m, {})[d] = [*t, v]; row.append(f"{c1(t)} **{v}**")
        md.append(f"| {d} | " + " | ".join(row) + " |")
    res[title] = out
J = lambda s: json.load(open(f"{W}/data/{s}.page.json", encoding="utf-8"))
page = lambda r: r["page"] == "low"; p3 = lambda r: r["page"]
v2 = lambda r: r["v2"] == "low"; v23 = lambda r: r["v2"]
def base(pred=rr, old=False):
    return ({} if old else {"page v2 (shipped)": (v2, v23)}) | {"page v1 (cue rules)": (page, p3), "RobotReviewer (as run)": (lambda r: pred[r["text"]][r["dom"]]["low"], None), "always low": (lambda r: True, lambda r: "low")}
if __name__ == "__main__":
    LM = {"learned candidate": (lambda r: learn[r["id"]], None)} if learn else {}
    run("nc_held: RoBBR Non-Cochrane, held-out half (primary)", J("nc_held"), base() | LM, DOMS)
    run("ctest: RoBBR Cochrane test (secondary)", J("ctest"), base() | LM, DOMS)
    run("rr99: RobotReviewer subset", J("rr99"), base() | ({"RobotReviewer (rule splitter)": base(rrr)["RobotReviewer (as run)"]} if rrr else {}), DOMS[:4])
    run("nc_all: RoBBR Non-Cochrane, both halves (unchanged page rules only)", J("nc_held") + J("nc_dev"), base(old=True), DOMS)
    M = {"D1": ("sequence", "allocation"), "D2": ("performance",), "D3": ("attrition",), "D4": ("detection",), "D5": ("reporting",)}
    run("rb2: ROBoto2 manual RoB 2 (external)", J("rb2"), {"page v2 (shipped)": (v2, v23), "page v1 (cue rules)": (page, p3), "RobotReviewer (RoB 1 domains mapped)": (lambda r: all(rr[r["text"]][d]["low"] for d in M[r["dom"]]), None), "always low": (lambda r: True, lambda r: "low")}, list(M), ("low", "some", "high"))
    if learn:
        for s in ("nc_held", "ctest"):
            A = [r for r in J(s) if r["dom"] == "attrition"]; print(s, "attrition: python fit vs shipped JS disagree on", sum(learn[r["id"]] != v2(r) for r in A), "of", len(A), "| v2 differs from v1 outside attrition:", sum(r["v2"] != r["page"] for r in J(s) if r["dom"] != "attrition"))
    if learn:  # shipping rule from PREREGISTRATION.md
        G = json.load(open(f"{HERE}/learn_dev.json")); nom = [d for d in DOMS if G[d]["nominated"]]; lev = 1 - .05 / max(1, len(nom)); ship = {}
        for d in nom:
            t = {}
            for s in ("nc_held", "ctest"):
                R = [r for r in J(s) if r["dom"] == d]; w = weights([r["paper"] for r in R]); y = np.array([r["label"] == "low" for r in R])
                t[s] = ci(binary(y, np.array([learn[r["id"]] for r in R]), w)["f1"] - binary(y, np.array([page(r) for r in R]), w)["f1"], lev)
            ship[d] = dict(level=lev, nc_held=t["nc_held"], ctest=t["ctest"], ship=bool(t["nc_held"][1] > 0 and t["ctest"][0] >= 0)); print("SHIP?", d, ship[d])
        res["shipping_decision"] = ship
    if llm:
        R = [r for r in J("nc_held") if r["id"] in llm]
        run("llm120: local LLM subsample of nc_held", R, {"page v2 (shipped)": (v2, v23), "page v1 (cue rules)": (page, p3), "local LLM (optional mode)": (lambda r: llm[r["id"]] == "low", lambda r: llm[r["id"]]), "RobotReviewer (as run)": base()["RobotReviewer (as run)"]}, DOMS)
    json.dump(res, open(f"{HERE}/results.json", "w"), indent=1); open(f"{HERE}/results_tables.md", "w", encoding="utf-8").write("\n".join(md) + "\n")
    print("\n".join(l for l in md if "MEAN" in l or "###" in l))
