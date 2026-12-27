"""Learned candidate. `dev`: grid + nomination on development data only -> learn_dev.json.
`apply`: refit nominated grid points on all development data, write predictions for the named sets."""
import json, os, re, sys
import numpy as np, scipy.sparse as sp
from sklearn.feature_extraction.text import CountVectorizer
from sklearn.feature_selection import chi2
from sklearn.linear_model import LogisticRegression
from sklearn.model_selection import GroupKFold
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from metrics import *
W = os.environ["ROB_WORK"]; load = lambda s: json.load(open(f"{W}/data/{s}.page.json", encoding="utf-8"))
KINDS = ["votes", "ngrams", "ngrams+votes"]; CS = [.03, .1, .3, 1]; K = 1000
low = lambda R: np.array([r["label"] == "low" for r in R])
class Model:
    def __init__(s, kind, C): s.kind, s.C = kind, C
    def X(s, R):
        P = []
        if "ngrams" in s.kind: P.append(s.cv.transform([" . ".join(r["ev"]) for r in R])[:, s.keep])
        if "votes" in s.kind:
            P.append(sp.csr_matrix([[r["votes"].get(k, 0) for k in s.vk] + [r["page"] == "low", r["page"] == "high"] for r in R], dtype=float))
        return sp.hstack(P).tocsr()
    def fit(s, R):
        y = low(R)
        if "ngrams" in s.kind:
            s.cv = CountVectorizer(ngram_range=(1, 2), binary=True, min_df=5, token_pattern=r"[a-z0-9]+"); A = s.cv.fit_transform([" . ".join(r["ev"]) for r in R])
            c = np.nan_to_num(chi2(A, y)[0]); s.keep = np.sort(np.argsort(-c, kind="stable")[:K])
        s.vk = sorted({k for r in R for k in r["votes"]})
        s.m = LogisticRegression(C=s.C, class_weight="balanced", max_iter=2000).fit(s.X(R), y); return s
    def score(s, R): return s.m.decision_function(s.X(R))
def thr(y, z):
    t = np.unique(np.quantile(z, np.linspace(.05, .95, 37))); one = np.ones((1, len(y))); return float(t[np.argmax([binary(y, z >= u, one)["f1"][0] for u in t])])
def dev():
    R = load("ctrain") + load("nc_dev"); res = {}
    for d in DOMS:
        D = [r for r in R if r["dom"] == d]; y = low(D); g = np.array([r["paper"] for r in D]); folds = list(GroupKFold(5).split(y, y, g)); W1 = np.ones((1, len(y))); best = None
        for k in KINDS:
            for C in CS:
                z = np.zeros(len(y))
                for a, b in folds: z[b] = Model(k, C).fit([D[i] for i in a]).score([D[i] for i in b])
                p = np.zeros(len(y), bool)
                for a, b in folds: p[b] = z[b] >= thr(y[a], z[a])
                f = binary(y, p, W1)["f1"][0]
                if best is None or f > best[0]: best = (f, k, C, thr(y, z), p)
        f, k, C, t, p = best; w = weights(g); r = np.array([x["page"] == "low" for x in D]); fr = binary(y, r, w)["f1"]; df = ci(binary(y, p, w)["f1"] - fr)
        res[d] = dict(n=len(y), rules_f1=fr[0], cv_f1=f, kind=k, C=C, thr=t, diff=df, nominated=df[1] > 0)
        print("%-11s n=%d rules %.1f cv %.1f (%s C=%s) diff %.1f [%.1f, %.1f] nominated=%s" % (d, len(y), fr[0], f, k, C, *df, df[1] > 0), flush=True)
    json.dump(res, open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "learn_dev.json"), "w"), indent=1, default=lambda x: x.item())
def apply(sets):
    G = json.load(open(os.path.join(os.path.dirname(os.path.abspath(__file__)), "learn_dev.json"))); R = load("ctrain") + load("nc_dev"); out = {}
    for d, g in G.items():
        m = Model(g["kind"], g["C"]).fit([r for r in R if r["dom"] == d])
        for s in sets:
            T = [r for r in load(s) if r["dom"] == d]
            if T:
                for r, z in zip(T, m.score(T)): out[r["id"]] = bool(z >= g["thr"])
    json.dump(out, open(f"{W}/learn_preds.json", "w")); print("wrote", len(out))
if __name__ == "__main__": dev() if sys.argv[1] == "dev" else apply(sys.argv[2:])
