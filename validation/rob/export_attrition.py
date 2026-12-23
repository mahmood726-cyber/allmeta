"""Fit the attrition model on the development papers and write it into shared/rob-core.js between the MODEL markers."""
import json, os, re, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import learn as L
HERE = os.path.dirname(os.path.abspath(__file__)); g = json.load(open(f"{HERE}/learn_dev.json"))["attrition"]; assert g["kind"] == "ngrams"
m = L.Model(g["kind"], g["C"]).fit([r for r in L.load("ctrain") + L.load("nc_dev") if r["dom"] == "attrition"])
names = m.cv.get_feature_names_out()[m.keep]; c = m.m.coef_[0]
w = "|".join("%s:%d" % (n, round(1000 * v)) for n, v in zip(names, c) if round(1000 * v)); assert re.fullmatch(r"[a-z0-9 :|\-]+", w)
js = '  var ATTRITION_MODEL = { intercept: %.4f, threshold: %.4f, weights1000: "%s" };\n' % (m.m.intercept_[0], g["thr"], w)
p = os.path.join(HERE, "..", "..", "shared", "rob-core.js"); s = open(p, encoding="utf-8", newline="").read(); nl = "\r\n" if "\r\n" in s else "\n"; s = s.replace("\r\n", "\n")
a = s.index("  // <MODEL>\n") + len("  // <MODEL>\n"); b = s.index("  // </MODEL>"); s = s[:a] + js + s[b:]
open(p, "w", encoding="utf-8", newline="").write(s.replace("\n", nl)); print("features", w.count("|") + 1, "bytes", len(js))
