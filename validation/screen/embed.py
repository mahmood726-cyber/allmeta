"""mxbai embeddings for ELAS-h5, made with asreview-dory's own extractor class, one file per dataset (resumable).

    python validation/screen/embed.py <workdir> --sets A,B [--threads 2]      needs: asreview-dory==1.3.0
"""
import argparse
import os
import time

import numpy as np

p = argparse.ArgumentParser()
p.add_argument("work"); p.add_argument("--sets", required=True); p.add_argument("--threads", type=int, default=2)
a = p.parse_args()
import torch
from asreviewcontrib.dory.feature_extractors.hybrid import _MXBAIFloat32

from asreview_sim import load

torch.set_num_threads(a.threads)  # dory's import sets all cores but one
fe = _MXBAIFloat32(verbose=False)
os.makedirs(os.path.join(a.work, "emb"), exist_ok=True)
for name in a.sets.split(","):
    out = os.path.join(a.work, "emb", f"mxbai__{name}.npy")
    if os.path.exists(out):
        continue
    t = time.time()
    df, _ = load(a.work, name)
    X = np.asarray(fe.fit_transform(df))
    assert X.shape[0] == len(df) and X.dtype == np.float32 and np.isfinite(X).all()
    np.save(out + ".tmp.npy", X)
    os.replace(out + ".tmp.npy", out)
    print(f"{name} {X.shape} {time.time() - t:.0f}s {(time.time() - t) / len(df):.2f}s/record", flush=True)
