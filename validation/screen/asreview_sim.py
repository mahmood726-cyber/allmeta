"""ASReview 2.2 simulations on the shared priors. Uses ASReview's own estimators and its shipped ELAS configurations.

    python validation/screen/asreview_sim.py <workdir> <elas_u4|elas_u3|elas_h3|elas_l2> [--sets a,b] [--procs 2] [--check]

The loop is ActiveLearningCycle.fit/rank with features computed once. --check also runs asreview.Simulate itself
on prior set 0 and compares the screening order.
Output: <workdir>/runs/<model>/<dataset>.json = {"model","dataset","N","orders":[[index,...] x 10]} (priors first).
"""
import argparse
import json
import os
import time

os.environ.setdefault("OMP_NUM_THREADS", "1")
os.environ.setdefault("OPENBLAS_NUM_THREADS", "1")
from multiprocessing import Pool

import numpy as np
import pandas as pd
from asreview.learner import ActiveLearningCycle
from asreview.models.models import get_ai_config

HERE = os.path.dirname(os.path.abspath(__file__))


def load(work, name):
    d = json.load(open(os.path.join(work, "data", name + ".json"), encoding="utf-8"))
    return pd.DataFrame({"title": d["title"], "abstract": d["abstract"]}), np.array(d["y"])


def simulate(X, y, prior, meta):
    cyc = ActiveLearningCycle.from_meta(meta, skip_feature_extraction=True)
    n, order = len(y), list(prior)
    pool = np.ones(n, bool)
    pool[order] = False
    left = int(y.sum() - y[order].sum())
    while left:
        lab = np.array(order)
        cyc.fit(X[lab], y[lab])
        rest = np.flatnonzero(pool)
        j = int(rest[cyc.rank(X[rest])[0]])
        order.append(j)
        pool[j] = False
        left -= int(y[j])
    return order


def job(a):
    work, model, name, check, nprior = a
    out = os.path.join(work, "runs", model, name + ".json")
    if os.path.exists(out) and not check:
        return name, 0.0, "exists"
    t = time.time()
    df, y = load(work, name)
    meta = get_ai_config(model)["value"]
    cache = os.path.join(work, "emb", f"{model}__{name}.npy")
    if model in ("elas_h3", "elas_l2") and os.path.exists(cache):
        X = np.load(cache)
    else:
        X = ActiveLearningCycle.from_meta(meta).feature_extractor.fit_transform(df)
        X = X.tocsr() if hasattr(X, "tocsr") else X
    priors = json.load(open(os.path.join(HERE, "priors.json")))["priors"][name][:nprior]
    if check:
        from asreview import Simulate

        sim = Simulate(X, pd.Series(y), [ActiveLearningCycle.from_meta(meta, skip_feature_extraction=True)],
                       skip_transform=True, print_progress=False)
        sim.label(priors[0])
        sim.review()
        theirs = [int(i) for i in sim._results["record_id"]]
        ours = simulate(X, y, priors[0], meta)
        return name, time.time() - t, f"parity with asreview.Simulate: {theirs == ours} ({len(ours)} records)"
    orders = [simulate(X, y, p, meta) for p in priors]
    os.makedirs(os.path.dirname(out), exist_ok=True)
    json.dump({"model": model, "dataset": name, "N": len(y), "orders": orders}, open(out, "w"))
    return name, time.time() - t, f"mean labelled {np.mean([len(o) for o in orders]):.0f}"


if __name__ == "__main__":
    p = argparse.ArgumentParser()
    p.add_argument("work")
    p.add_argument("model")
    p.add_argument("--sets")
    p.add_argument("--procs", type=int, default=2)
    p.add_argument("--check", action="store_true")
    p.add_argument("--priors", type=int, default=10)
    a = p.parse_args()
    ds = json.load(open(os.path.join(HERE, "datasets.json")))["datasets"]
    names = a.sets.split(",") if a.sets else [n for n in ds if ds[n]["split"] != "not_run"]
    names.sort(key=lambda n: ds.get(n, {"N": 0})["N"])
    with Pool(a.procs) as pool:
        for r in pool.imap_unordered(job, [(a.work, a.model, n, a.check, a.priors) for n in names]):
            print(f"{a.model} {r[0]:26s} {r[1]:7.0f}s {r[2]}", flush=True)
