"""Shared metrics: binary low vs not-low, 3-level, and paper-level bootstrap (vectorised with resample weights)."""
import numpy as np
DOMS = ["sequence", "allocation", "performance", "detection", "attrition", "reporting"]; SEED = 20261223; B = 2000
def weights(papers, b=B, seed=SEED):
    """b x n matrix: how often each record's paper was drawn; row 0 is the observed sample (all ones)."""
    u, ix = np.unique(papers, return_inverse=True); rng = np.random.default_rng(seed)
    c = rng.multinomial(len(u), np.full(len(u), 1 / len(u)), size=b); return np.vstack([np.ones(len(ix)), c[:, ix]])
def binary(y, p, W):
    """y, p boolean arrays (True = low). Returns dict of arrays, one value per row of W."""
    y, p = np.asarray(y, bool), np.asarray(p, bool)
    tp, fp, fn, tn = (W @ m.astype(float) for m in (y & p, ~y & p, y & ~p, ~y & ~p)); n = tp + fp + fn + tn
    d = lambda a, b: np.divide(a, b, out=np.zeros_like(a), where=b > 0)
    f = (d(2 * tp, 2 * tp + fp + fn) + d(2 * tn, 2 * tn + fp + fn)) / 2; acc = d(tp + tn, n)
    pe = d((tp + fn) * (tp + fp) + (tn + fp) * (tn + fn), n * n)
    return dict(acc=100 * acc, kappa=d(acc - pe, 1 - pe), sens=100 * d(tp, tp + fn), spec=100 * d(tn, tn + fp), f1=100 * f)
def three(y, p, W, cls=("low", "unclear", "high")):
    y, p = np.asarray(y), np.asarray(p); n = W.sum(1); acc = W @ (y == p).astype(float) / n
    pe = sum((W @ (y == c).astype(float)) * (W @ (p == c).astype(float)) for c in cls) / n ** 2
    return dict(acc3=100 * acc, kappa3=np.divide(acc - pe, 1 - pe, out=np.zeros_like(acc), where=pe < 1))
def ci(a, level=.95):
    q = 50 * (1 - level); return float(a[0]), *(float(x) for x in np.percentile(a[1:], [q, 100 - q]))
def verdict(lo, hi): return "win" if lo > 0 else "lose" if hi < 0 else "tie"
