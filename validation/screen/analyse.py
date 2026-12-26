"""One metric implementation for every tool. Reads <workdir>/runs/<model>/<dataset>.json.

    python validation/screen/analyse.py <workdir> <page run> <competitor run>[,<competitor run>...] [--split tune|test|all] [--json out.json]

Page and competitor are compared only on the (dataset, prior set) pairs both have; the denominator is printed.
"""
import argparse
import json
import math
import os

import numpy as np
from asreview.metrics import loss as asreview_loss
from scipy.stats import wilcoxon

HERE = os.path.dirname(os.path.abspath(__file__))
KEYS = ["wss95", "loss", "atd", "r10", "r20", "r50", "tnr95", "prec95", "f1_95"]
LOWER = {"loss", "atd"}


def labels_of(order, y):
    """Label sequence without the two priors; everything after the last relevant record is irrelevant."""
    s = np.zeros(len(y) - 2, int)
    q = y[np.array(order[2:], int)]
    s[: len(q)] = q
    assert s.sum() == y.sum() - 1 and len(set(order)) == len(order)
    return s


def metrics(s):
    N, P = len(s), int(s.sum())
    cum, rank = np.cumsum(s), np.flatnonzero(s) + 1
    s95 = int(rank[math.ceil(0.95 * P - 1e-9) - 1])
    tp = int(cum[s95 - 1])
    prec, rec = tp / s95, tp / P
    at = lambda f: float(cum[math.ceil(f * N) - 1] / P)
    return {"wss95": 0.95 - s95 / N, "loss": asreview_loss(list(s)), "atd": float(rank.mean() / N), "r10": at(0.1), "r20": at(0.2),
            "r50": at(0.5), "tnr95": 1 - (s95 - tp) / (N - P), "prec95": prec, "f1_95": 2 * prec * rec / (prec + rec)}


def boot(d, n=10000):
    r = np.random.default_rng(1)
    m = d[r.integers(0, len(d), (n, len(d)))].mean(1)
    return [float(v) for v in np.percentile(m, [2.5, 97.5])]


def compare(a, b, key):
    d = np.array(a) - np.array(b)
    if key in LOWER:
        d = -d  # positive = page better, always
    tie = np.abs(d) < 0.0005
    p = float(wilcoxon(d).pvalue) if np.any(d != 0) else 1.0
    return {"diff_page_better": float(d.mean()), "ci95": boot(d), "p": p, "win": int(((d > 0) & ~tie).sum()), "tie": int(tie.sum()),
            "lose": int(((d < 0) & ~tie).sum()), "n": len(d)}


def load(work, run, name):
    f = os.path.join(work, "runs", run, name + ".json")
    for p in (f, f + ".part"):
        if os.path.exists(p):
            return json.load(open(p))["orders"]
    return []


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("work"); ap.add_argument("page"); ap.add_argument("comp")
    ap.add_argument("--split", default="all"); ap.add_argument("--json")
    a = ap.parse_args()
    ds = json.load(open(os.path.join(HERE, "datasets.json")))["datasets"]
    names = [n for n in ds if ds[n]["split"] == a.split or (a.split == "all" and ds[n]["split"] != "not_run")]
    report = {"page": a.page, "split": a.split, "expected_sets": len(names), "vs": {}}
    for comp in a.comp.split(","):
        rows, pm, cm = [], {k: [] for k in KEYS}, {k: [] for k in KEYS}
        for n in names:
            po, co = load(a.work, a.page, n), load(a.work, comp, n)
            k = min(len(po), len(co))
            if not k:
                continue
            y = np.array(json.load(open(os.path.join(a.work, "data", n + ".json"), encoding="utf-8"))["y"])
            pr = json.load(open(os.path.join(HERE, "priors.json")))["priors"][n]
            assert all(po[i][:2] == pr[i] == co[i][:2] for i in range(k)), "prior mismatch " + n
            mp = [metrics(labels_of(o, y)) for o in po[:k]]
            mc = [metrics(labels_of(o, y)) for o in co[:k]]
            row = {"dataset": n, "split": ds[n]["split"], "N": len(y), "relevant": int(y.sum()), "priors": k}
            for q in KEYS:
                row["page_" + q], row["comp_" + q] = float(np.mean([m[q] for m in mp])), float(np.mean([m[q] for m in mc]))
                pm[q].append(row["page_" + q]); cm[q].append(row["comp_" + q])
            rows.append(row)
        if not rows:
            print(f"{comp}: no overlapping runs"); continue
        res = {q: {"page": float(np.mean(pm[q])), "comp": float(np.mean(cm[q])), **compare(pm[q], cm[q], q)} for q in KEYS}
        report["vs"][comp] = {"covered_sets": len(rows), "rows": rows, "summary": res}
        print(f"\n== {a.page} vs {comp} | split {a.split} | sets {len(rows)}/{len(names)} | prior sets per dataset {min(r['priors'] for r in rows)}-{max(r['priors'] for r in rows)}")
        for r in rows:
            print(f"{r['dataset']:26s}{r['split']:5s} N={r['N']:5d} rel={r['relevant']:4d} k={r['priors']:2d}  WSS {r['page_wss95']:.3f} {r['comp_wss95']:.3f}  loss {r['page_loss']:.3f} {r['comp_loss']:.3f}")
        for q in KEYS:
            s = res[q]
            print(f"{q:7s} page {s['page']:.4f} comp {s['comp']:.4f} better-by {s['diff_page_better']:+.4f} [{s['ci95'][0]:+.4f},{s['ci95'][1]:+.4f}] W/T/L {s['win']}/{s['tie']}/{s['lose']} p={s['p']:.3f}")
    if a.json:
        json.dump(report, open(a.json, "w"), indent=1)
