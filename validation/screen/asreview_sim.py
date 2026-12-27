"""ASReview simulations on the shared priors. Uses ASReview 2.2's own estimators and its shipped ELAS configurations.

elas_u5 is the default of ASReview 3.3 (released 2026-12-21). Its configuration is copied from asreview 3.3 models/models.py;
the estimator, balancer and TF-IDF classes are the same in 2.2 and 3.3. 3.3 sorts ties stably, so u5 runs do too.

    python validation/screen/asreview_sim.py <workdir> <elas_u5|elas_h5|elas_u4|elas_u3|elas_h3|elas_l2> [--sets a,b] [--procs 2] [--check]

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
import scipy.sparse as sp
from asreview.learner import ActiveLearningCycle, ActiveLearningCycleData
from asreview.models.models import get_ai_config

HERE = os.path.dirname(os.path.abspath(__file__))
ELAS_U5 = ActiveLearningCycleData(
    querier="max", classifier="svm", classifier_param={"loss": "squared_hinge", "C": 0.0240, "max_iter": 5000},
    balancer="balanced", balancer_param={"ratio": 9.242},
    feature_extractor="tfidf", feature_extractor_param={"ngram_range": (1, 2), "sublinear_tf": True, "min_df": 1, "max_df": 1.0})
# ELAS-h5 (heavy model of ASReview 3.3): TF-IDF next to mxbai embeddings x 0.747; embeddings come from embed.py.
ELAS_H5 = ActiveLearningCycleData(
    querier="max", classifier="svm", classifier_param={"loss": "squared_hinge", "C": 0.0129, "max_iter": 5000},
    balancer="balanced", balancer_param={"ratio": 4.578},
    feature_extractor="tfidf", feature_extractor_param={"ngram_range": (1, 2), "sublinear_tf": True, "min_df": 1, "max_df": 0.962, "dtype": np.float32})
V33 = {"elas_u5": ELAS_U5, "elas_h5": ELAS_H5}


def config(model):
    return V33[model] if model in V33 else get_ai_config(model)["value"]


def load(work, name):
    d = json.load(open(os.path.join(work, "data", name + ".json"), encoding="utf-8"))
    return pd.DataFrame({"title": d["title"], "abstract": d["abstract"]}), np.array(d["y"])


def simulate(X, y, prior, meta, stable=False):
    """Same as ActiveLearningCycle.fit + rank, but scores the full matrix instead of slicing out the pool each step."""
    cyc = ActiveLearningCycle.from_meta(meta, skip_feature_extraction=True)
    order = list(prior)
    done = np.zeros(len(y), bool)
    done[order] = True
    left = int(y.sum() - y[order].sum())
    proba = hasattr(cyc.classifier, "predict_proba")
    while left:
        lab = np.array(order)
        cyc.fit(X[lab], y[lab])
        s = cyc.classifier.predict_proba(X)[:, 1] if proba else cyc.classifier.decision_function(X)
        rest = np.flatnonzero(~done)
        # 2.2: ASReview's own querier, whose unstable argsort decides ties. 3.3 (stable): the first highest score.
        j = int(rest[np.argmax(s[rest]) if stable else cyc.querier.query(s[rest])[0]])
        order.append(j)
        done[j] = True
        left -= int(y[j])
    return order


def job(a):
    work, model, name, check, nprior = a
    out = os.path.join(work, "runs", model, name + ".json")
    old = [json.load(open(f))["orders"] for f in (out, out + ".part") if os.path.exists(f)]
    orders = max(old, key=len, default=[])  # resume; a file made with fewer prior sets is extended, not accepted
    if len(orders) >= nprior and not check:
        return name, 0.0, f"already has {len(orders)} prior sets"
    t = time.time()
    df, y = load(work, name)
    meta = config(model)
    cache = os.path.join(work, "emb", f"{model}__{name}.npy")
    if model in ("elas_h3", "elas_l2") and os.path.exists(cache):
        X = np.load(cache)
    else:
        X = ActiveLearningCycle.from_meta(meta).feature_extractor.fit_transform(df)
        if model == "elas_h5":  # as dory's FeatureUnion: [TF-IDF | 0.747 * embedding]
            X = sp.hstack([X, sp.csr_matrix(0.747 * np.load(os.path.join(work, "emb", f"mxbai__{name}.npy")))])
        X = X.tocsr() if hasattr(X, "tocsr") else X
    priors = json.load(open(os.path.join(HERE, "priors.json")))["priors"][name][:nprior]
    if check:
        from asreview import Simulate

        sim = Simulate(X, pd.Series(y), [ActiveLearningCycle.from_meta(meta, skip_feature_extraction=True)],
                       skip_transform=True, print_progress=False)
        np.random.seed(0)  # LinearSVC has no fixed random_state in ASReview, so unseeded runs can differ from themselves
        sim.label(priors[0])
        sim.review()
        theirs = [int(i) for i in sim._results["record_id"]]
        np.random.seed(0)
        ours = simulate(X, y, priors[0], meta)
        return name, time.time() - t, f"parity with asreview.Simulate: {theirs == ours} ({len(ours)} records)"
    os.makedirs(os.path.dirname(out), exist_ok=True)
    part = out + ".part"
    for k in range(len(orders), len(priors)):  # checkpoint after every prior set, so a stopped run resumes
        np.random.seed(k)
        orders.append(simulate(X, y, priors[k], meta, stable=model in V33))
        json.dump({"model": model, "dataset": name, "N": len(y), "orders": orders}, open(part, "w"))
    os.replace(part, out)
    return name, time.time() - t, f"{len(orders)} prior sets"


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
