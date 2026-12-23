"""Build normalised record files and the paper-level dev/held-out split. Needs ROB_WORK/data and ROB_WORK/roboto2.

Sets: ctrain (RoBBR Cochrane train), ctest (RoBBR Cochrane test), rr99 (RobotReviewer subset),
nc_dev / nc_held (RoBBR Non-Cochrane test, split 50/50 by paper with sha256('b9r3|'+doi)), rb2 (ROBoto2 manual RoB 2).
Any nc_held or ctest paper (DOI or identical text) that also occurs in a dev set is removed from DEV, never from test.
"""
import csv, hashlib, json, os, collections
W = os.environ["ROB_WORK"]; csv.field_size_limit(10 ** 9)
def canon(b):  # python copy of RobCore.canonicalDomain (checked against the JS by run_page.mjs)
    b = b.lower()
    if "random sequence" in b or "sequence generation" in b: return "sequence"
    if "allocation concealment" in b: return "allocation"
    if "blinding of outcome" in b or "detection bias" in b: return "detection"
    if "blinding of participants" in b or ("performance bias" in b and "detection" not in b): return "performance"
    if any(s in b for s in ("incomplete outcome", "attrition", "missing data", "missing outcome")): return "attrition"
    if any(s in b for s in ("selective reporting", "reporting bias", "selective outcome")): return "reporting"
    return None
h = lambda t: hashlib.sha256(t.encode("utf-8")).hexdigest()
def load(n):
    d = json.load(open(f"{W}/data/{n}.json", encoding="utf-8")); return d if isinstance(d, list) else list(d.values())
def norm(n, s):
    out = []
    for i, r in enumerate(load(n)):
        out.append(dict(id=f"{s}:{i}", set=s, paper=r["paper_doi"].lower().strip(), bias=r["bias"], dom=canon(r["bias"]), label=r["label"], full_paper=r["full_paper"], text=h(r["full_paper"])))
    return out
S = {"ctrain": norm("Main_task_Cochrane_train", "ctrain"), "ctest": norm("Main_task_Cochrane_test", "ctest"), "rr99": norm("Main_task_Cochrane_test_RobotReviewer_subset", "rr99")}
nc = norm("Main_task_Non_Cochrane_test", "nc")
half = lambda p: int(h("b9r3|" + p)[:8], 16) % 2
S["nc_dev"] = [r for r in nc if half(r["paper"]) == 0]; S["nc_held"] = [r for r in nc if half(r["paper"]) == 1]
rb = []; nman = nopaper = 0; LAB = {"low": "low", "some concerns": "some", "high": "high"}
for row in csv.DictReader(open(f"{W}/roboto2/dataset/roboto2_dataset.csv", encoding="utf-8")):
    man = json.loads(row["manual_assessment"] or "[]")
    if not man: continue
    nman += 1; p = json.loads(row["paper_parse"]) if row["paper_parse"] else None
    if not p: nopaper += 1; continue
    body = p["pdf_parse"]; parts = [p.get("title") or "", p.get("abstract") or ""] + [(x.get("section") or "") + "\n" + x["text"] for x in body.get("body_text", [])] + [x["text"] for x in body.get("back_matter", [])]
    t = "\n".join(parts); lv = man[0]["domain_risk_levels"]
    for k, l in enumerate(lv): 
        l = LAB.get(str(l).strip().lower())
        rb.append(dict(id=f"rb2:{row['paper_id']}:D{k+1}", set="rb2", paper="rb2:" + row["paper_id"], bias=f"RoB2 D{k+1}", dom=f"D{k+1}", label=l, full_paper=t, text=h(t)))
S["rb2"] = [r for r in rb if r["label"]]
print("ROBoto2 manual assessments", nman, "without paper text", nopaper, "domain labels missing", sum(r["label"] is None for r in rb))
testp = {r["paper"] for s in ("ctest", "rr99", "nc_held") for r in S[s]} | {r["text"] for s in ("ctest", "rr99", "nc_held", "rb2") for r in S[s]}
for s in ("ctrain", "nc_dev"):
    a = len(S[s]); S[s] = [r for r in S[s] if r["paper"] not in testp and r["text"] not in testp]; print(s, "records", a, "-> after removing test overlap", len(S[s]))
cp = {r["paper"] for r in S["ctest"]}; print("nc_held papers also in ctest:", len({r["paper"] for r in S["nc_held"]} & cp))
for s, v in S.items():
    json.dump(v, open(f"{W}/data/{s}.json", "w", encoding="utf-8")); c = collections.Counter(r["dom"] for r in v)
    print(s, "records", len(v), "papers", len({r["paper"] for r in v}), dict(c), "labels", dict(collections.Counter(r["label"] for r in v if r["dom"])))
