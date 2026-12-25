"""Run RobotReviewer's released risk-of-bias model (BiasRobot, Marshall 2016) on labelled records.

This is NOT the packaged RobotReviewer application. It is the published weights
(bias_sent_level.npz, bias_doc_level.npz, repo commit 9a27819) with the arithmetic of
robotreviewer/robots/bias_robot.py and ml/vectorizer.py re-expressed for current Python.
Deviations from the original stack are listed in RESULTS.md. The port is checked against the
repository's own unit-test fixtures (--selftest) before it scores anything.

  python -I rr_run.py --selftest
  python -I rr_run.py --out rr_preds.json file1.json [file2.json ...]
Env: ROB_WORK = folder holding rr/ (weights + fixtures) and data/.
"""
import argparse, hashlib, io, json, os, pickle, time, zipfile
import numpy as np
from numpy.lib import format as npf
from scipy.sparse import csr_matrix
from sklearn.feature_extraction.text import HashingVectorizer

WORK = os.environ.get("ROB_WORK", ".")
DOMAINS = [("sequence", "Random sequence generation"), ("allocation", "Allocation concealment"),
           ("performance", "Blinding of participants and personnel"), ("detection", "Blinding of outcome assessment"),
           ("attrition", "Incomplete outcome data"), ("reporting", "Selective reporting")]
NF = 2 ** 26


class _Csr:  # inert stand-in for the pickled scipy csr_matrix
    def __setstate__(self, s): self.__dict__.update(s)


class _Safe(pickle.Unpickler):
    """The weight files hold a pickled object array; allow only numpy arrays and the csr stand-in."""
    def find_class(self, mod, name):
        if name == "csr_matrix": return _Csr
        if mod.startswith("numpy") and name in ("_reconstruct", "ndarray", "dtype", "scalar"):
            import numpy.core.multiarray as ma
            return {"_reconstruct": ma._reconstruct, "scalar": ma.scalar, "ndarray": np.ndarray, "dtype": np.dtype}[name]
        if mod == "_codecs" and name == "encode":
            import _codecs; return _codecs.encode
        raise pickle.UnpicklingError("blocked %s.%s" % (mod, name))


def _npy(buf):
    f = io.BytesIO(buf); v = npf.read_magic(f)
    shape, _, dt = (npf.read_array_header_1_0 if v == (1, 0) else npf.read_array_header_2_0)(f)
    if dt.hasobject: return _Safe(f, encoding="latin1").load()
    return np.frombuffer(f.read(), dtype=dt).reshape(shape)


class MiniClassifier:
    def __init__(self, path):
        with zipfile.ZipFile(path) as z:
            c = _npy(z.read("coef.npy")).item(); self.intercept = float(np.asarray(_npy(z.read("intercept.npy"))).item())
        o = np.argsort(c.indices); self.ix, self.w = np.asarray(c.indices)[o], np.asarray(c.data, float)[o]

    def decision_function(self, X):
        """X . coef + intercept, looking coefficients up by feature index instead of building a 2^26 dense vector."""
        j = np.minimum(np.searchsorted(self.ix, X.indices), len(self.ix) - 1)
        v = np.where(self.ix[j] == X.indices, self.w[j], 0.0) * X.data
        row = np.repeat(np.arange(X.shape[0]), np.diff(X.indptr))
        return np.bincount(row, weights=v, minlength=X.shape[0]) + self.intercept


class Vec:
    """InteractionHashingVectorizer + ModularVectorizer builder: binary uni/bigrams, optional token prefix."""
    def __init__(self):
        self.h = HashingVectorizer(norm=None, binary=True, ngram_range=(1, 2), n_features=NF)
        self.pre, self.tok, self.hasher = self.h.build_preprocessor(), self.h.build_tokenizer(), self.h._get_hasher()

    def grams(self, text): return self.h._word_ngrams(self.tok(self.pre(text)), None)

    def part(self, gramlists, prefix=""):
        X = self.hasher.transform([[prefix + g for g in gl] for gl in gramlists]) if prefix else self.hasher.transform(gramlists)
        X.data.fill(1); return X


def selftest():
    ex = lambda n: os.path.join(WORK, "rr", n)
    def load(n):
        l = np.load(ex(n)); return csr_matrix((l["data"], l["indices"], l["indptr"]), shape=l["shape"])
    clf = MiniClassifier(ex("bias_doc_level.npz")); d = clf.decision_function(load("X_data.npz"))
    assert np.allclose(d, 1.50563252), d
    si = json.load(open(ex("vector_si.json"))); v = Vec()
    X = v.part([v.grams(si["X_si0"])], si["X_si1"]); assert (X != load("vec_builder.npz")).nnz == 0
    print("selftest OK: doc-level decision %.8f (fixture 1.50563252); hashed feature vector identical, nnz=%d" % (d[0], X.nnz))


def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--selftest", action="store_true"); ap.add_argument("--out")
    ap.add_argument("--splitter", default="parser", choices=["parser", "rules"]); ap.add_argument("files", nargs="*"); a = ap.parse_args()
    selftest()
    if a.selftest: return
    import spacy
    if a.splitter == "parser": nlp = spacy.load("en_core_web_sm", exclude=["ner", "lemmatizer", "attribute_ruler", "tagger"])
    else: nlp = spacy.blank("en"); nlp.add_pipe("sentencizer")
    nlp.max_length = 5_000_000
    sent = MiniClassifier(os.path.join(WORK, "rr", "bias_sent_level.npz")); doc = MiniClassifier(os.path.join(WORK, "rr", "bias_doc_level.npz"))
    v = Vec(); out = json.load(open(a.out)) if os.path.exists(a.out) else {}
    texts = {}
    for f in a.files:
        d = json.load(open(f, encoding="utf-8")); d = d if isinstance(d, list) else list(d.values())
        for r in d: texts[hashlib.sha256(r["full_paper"].encode("utf-8")).hexdigest()] = r["full_paper"]
    t0 = time.time(); todo = [k for k in texts if k not in out]
    for n, k in enumerate(todo):
        text = texts[k]; sents = [s.text for s in nlp(text).sents]
        sg = [v.grams(s) for s in sents]; dg = v.grams(text); base = v.part(sg); dbase = v.part([dg]); res = {}
        for key, name in DOMAINS:
            p = sent.decision_function(base + v.part(sg, name)); top = np.argsort(p)[:-4:-1]
            tj = " ".join(sents[i] for i in top)
            s = doc.decision_function(dbase + v.part([dg], name) + v.part([v.grams(tj)], "-s-" + name))[0]
            res[key] = {"score": float(s), "low": bool(s > 0)}
        out[k] = res
        if n % 20 == 19 or n == len(todo) - 1:
            json.dump(out, open(a.out, "w")); print("%d/%d %.1fs/paper" % (n + 1, len(todo), (time.time() - t0) / (n + 1)), flush=True)


if __name__ == "__main__": main()
