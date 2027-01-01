"""Citation-dedup vs ASySD and synthesisr on seeded synthetic records with known duplicates.
Not a numeric R check: three tools are scored against the same planted truth. Synthetic data only."""
import argparse, csv, itertools, json, os, random, subprocess, sys

W = ("efficacy safety trial randomised placebo adults children cancer diabetes hypertension stroke asthma depression "
     "vitamin exercise surgery therapy screening vaccine antibiotic statin insulin cognitive pain infection heart renal "
     "liver lung breast prostate dose weekly daily versus combination long-term short-term outcomes mortality quality "
     "life elderly women infants pregnancy smoking obesity diet sleep anxiety schizophrenia arthritis asthma osteoporosis").split()
S = "Smith Jones Brown Taylor Wilson Davies Evans Thomas Johnson Roberts Walker Wright Thompson White Hughes Edwards".split()
J = ["Lancet", "BMJ", "JAMA", "Ann Intern Med", "PLoS One", "Trials", "BMC Med", "Cochrane Database Syst Rev"]

def make(n, rng):
    base = []
    for i in range(n):
        title = " ".join(rng.sample(W, rng.randint(7, 12))).capitalize() + ": a randomised controlled trial"
        base.append(dict(title=title, a=f"{rng.choice(S)} {rng.choice('ABCDEFGHJKLM')}{rng.choice('ABCDEFGHJKLM')}",
                         year=rng.randint(2000, 2025), journal=rng.choice(J), doi=f"10.{rng.randint(1000,9999)}/syn.{i}"))
    return base

def variant(b, rng):
    r = dict(b)
    for k in rng.sample(["case", "punct", "doi", "year", "author", "typo", "journal"], rng.randint(1, 3)):
        if k == "case": r["title"] = r["title"].lower()
        elif k == "punct": r["title"] = r["title"].replace(":", " -")
        elif k == "doi": r["doi"] = ""
        elif k == "year": r["year"] = r["year"] + rng.choice([-1, 1])
        elif k == "author": s, i = r["a"].split(" "); r["a"] = f"{s}, {'. '.join(i)}."
        elif k == "typo":
            t = list(r["title"]); p = rng.randrange(5, len(t) - 5); t[p], t[p + 1] = t[p + 1], t[p]; r["title"] = "".join(t)
        elif k == "journal": r["journal"] = ""
    return r

def build(n, seed):
    rng = random.Random(seed); base = make(n, rng); recs = []; truth = []
    for i, b in enumerate(base):
        recs.append(dict(b, work=i))
        if rng.random() < 0.35: recs.append(dict(variant(b, rng), work=i))
        if rng.random() < 0.05:  # a different report of a different trial, near-identical title: NOT a duplicate
            d = dict(b, title=b["title"].replace("randomised controlled trial", "randomised controlled trial, 12-month follow-up"),
                     doi=f"10.{rng.randint(1000,9999)}/syn.x{i}", year=b["year"] + 1, work=n + i)
            recs.append(d)
    rng.shuffle(recs)
    for k, r in enumerate(recs): r["id"] = str(k + 1)
    return recs

def pairs(groups):
    s = set()
    for g in groups:
        g = g if isinstance(g, list) else [g]  # jsonlite writes a one-element group as a bare number
        for a, b in itertools.combinations(sorted(set(g)), 2): s.add((a, b))
    return s

def score(pred, truth):
    tp = len(pred & truth); fp = len(pred - truth); fn = len(truth - pred)
    p = tp / (tp + fp) if tp + fp else 1.0; r = tp / (tp + fn) if tp + fn else 1.0
    return dict(tp=tp, fp=fp, fn=fn, precision=round(p, 4), recall=round(r, 4), f1=round(2 * p * r / (p + r), 4) if p + r else 0.0)

def main():
    ap = argparse.ArgumentParser(); ap.add_argument("--n", type=int, default=2000); ap.add_argument("--seed", type=int, default=20261230)
    ap.add_argument("--out", required=True); a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    here = os.path.dirname(os.path.abspath(__file__)); recs = build(a.n, a.seed)
    page_in = [dict(id=r["id"], title=r["title"], authors=r["a"], year=str(r["year"]), journal=r["journal"], doi=r["doi"]) for r in recs]
    json.dump(page_in, open(f"{a.out}/records.json", "w"))
    with open(f"{a.out}/records.csv", "w", newline="") as f:
        w = csv.writer(f); w.writerow(["id", "title", "authors", "year", "journal", "doi"])
        for r in page_in: w.writerow([r["id"], r["title"], r["authors"], r["year"], r["journal"], r["doi"]])
    by = {}
    for i, r in enumerate(recs): by.setdefault(r["work"], []).append(i)
    truth = pairs(by.values())
    subprocess.run(["node", f"{here}/dedup_page.cjs", f"{a.out}/records.json", f"{a.out}/page.json"], check=True)
    subprocess.run(["Rscript", f"{here}/dedup_r.R", f"{a.out}/records.csv", f"{a.out}/r.json"], check=True)
    page = json.load(open(f"{a.out}/page.json")); r = json.load(open(f"{a.out}/r.json"))
    res = {"records": len(recs), "true_duplicate_pairs": len(truth), "seed": a.seed, "versions": r["versions"],
           "citation-dedup (page)": score(pairs(page), truth), "ASySD": score(pairs(r["ASySD"]), truth),
           "synthesisr": score(pairs(r["synthesisr"]), truth)}
    json.dump(res, open(f"{a.out}/result.json", "w"), indent=1); print(json.dumps(res, indent=1))
    if not r["ASySD"] or not r["synthesisr"]: sys.exit("an R tool returned no groups: the comparison did not run")

main()
