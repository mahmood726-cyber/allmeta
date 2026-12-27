"""Export SYNERGY 1.0 and write the frozen priors + tuning/test split.

    python validation/screen/make_data.py <workdir>

Writes <workdir>/data/<dataset>.json ({title[],abstract[],y[]}, record order = labels.csv order)
and validation/screen/{priors.json,datasets.json}. Both tools read exactly these files.
"""
import json, os, sys
import numpy as np
from synergy_dataset import iter_datasets

HERE = os.path.dirname(os.path.abspath(__file__))
WORK = sys.argv[1]
SEED = 20261223
N_PRIORS = 10
# Too large for per-record retraining on the CPU used here (38,114 and 48,375 records).
TOO_LARGE = ["Brouwer_2019", "Walker_2018"]
# Used in earlier rounds to tune the shipped page's Naive Bayes: may never be test data.
SEEN_BEFORE = ["Appenzeller-Herzog_2019", "Bos_2018", "Wolters_2018"]

os.makedirs(os.path.join(WORK, "data"), exist_ok=True)
meta, priors = {}, {}
for di, d in enumerate(iter_datasets()):
    recs = d.to_dict(["title", "abstract"])
    missing = sum(r is None for r in recs.values())
    rows = [r for r in recs.values() if r is not None]
    y = [int(r["label_included"]) for r in rows]
    out = {"title": [r["title"] or "" for r in rows], "abstract": [r["abstract"] or "" for r in rows], "y": y}
    json.dump(out, open(os.path.join(WORK, "data", d.name + ".json"), "w", encoding="utf-8"))
    pos, neg = np.flatnonzero(np.array(y) == 1), np.flatnonzero(np.array(y) == 0)
    rng = np.random.default_rng([SEED, di])
    priors[d.name] = [[int(rng.choice(pos)), int(rng.choice(neg))] for _ in range(N_PRIORS)]
    meta[d.name] = {"N": len(y), "relevant": sum(y), "labels_without_work_record": missing,
                    "no_abstract": sum(not a for a in out["abstract"]), "no_title": sum(not t for t in out["title"])}
free = [n for n in sorted(meta) if n not in TOO_LARGE + SEEN_BEFORE]
perm = np.random.default_rng(SEED).permutation(len(free))
tune = sorted(SEEN_BEFORE + [free[i] for i in perm[:9]])
test = sorted(free[i] for i in perm[9:])
for n in meta:
    meta[n]["split"] = "tune" if n in tune else "test" if n in test else "not_run"
json.dump({"seed": SEED, "synergy_version": "1.0", "datasets": meta}, open(os.path.join(HERE, "datasets.json"), "w"), indent=1)
json.dump({"seed": SEED, "format": "dataset -> 10 x [relevant index, irrelevant index]", "priors": priors},
          open(os.path.join(HERE, "priors.json"), "w"))
for n, m in meta.items():
    print(f"{n:26s} {m}")
print("tune", len(tune), sum(meta[n]["N"] for n in tune), "test", len(test), sum(meta[n]["N"] for n in test))
