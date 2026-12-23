"""Collect the per-part claim tables into one JSON + CSV (page value, R value, tolerance, agree)."""
import csv, json, pathlib
out = pathlib.Path(__file__).parent / "out"
rows = []
for f in ["claims_ipdmeta_rmst.csv", "claims_registry_survival.csv", "claims_nma_survival.csv", "claims_surrogate.csv"]:
    with open(out / f, newline="", encoding="utf-8") as fh:
        for r in csv.DictReader(fh):
            r["source_file"] = f
            for k in ("page", "R", "absdiff", "tol"):
                r[k] = float(r[k]) if r[k] not in ("", "NA") else None
            r["agree"] = r["agree"] == "TRUE"
            rows.append(r)
summary = {}
for r in rows:
    s = summary.setdefault(r["part"].split(":")[0], {"claims": 0, "agree": 0, "disagree": 0})
    s["claims"] += 1; s["agree" if r["agree"] else "disagree"] += 1
(json.dumps(summary))
(out / "b5_residual_claims.json").write_text(json.dumps({"summary": summary, "claims": rows}, indent=1), encoding="utf-8")
with open(out / "b5_residual_claims.csv", "w", newline="", encoding="utf-8") as fh:
    w = csv.DictWriter(fh, fieldnames=list(rows[0].keys())); w.writeheader(); w.writerows(rows)
print(json.dumps(summary, indent=1), len(rows))
