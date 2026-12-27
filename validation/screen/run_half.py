"""Run one half of the split on one machine, one command per part. Resumable: finished files are skipped.

    python validation/screen/run_half.py --machine NAME --half tune --configs c_stem,c_lsa05 [--procs 2]
    python validation/screen/run_half.py --machine NAME --half test --step baselines --sets A,B [--procs 2]
    python validation/screen/run_half.py --machine NAME --half test --step candidate --sets A,B [--procs 2]

`baselines` = ASReview elas_u5, elas_u4 and elas_u3 (ASReview's own code) and the current page (Naive Bayes). They do not depend on
tuning. `candidate` refuses to run until validation/screen/FINAL_CONFIG.json exists (written once, from tuning results only).
No metric of a test dataset is printed. Results are copied to results/<machine>/<run>/<dataset>.json.
"""
import argparse
import glob
import gzip
import hashlib
import json
import os
import platform
import shutil
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
ap = argparse.ArgumentParser()
ap.add_argument("--machine", required=True)
ap.add_argument("--half", choices=["tune", "test"], required=True)
ap.add_argument("--step", choices=["baselines", "candidate"])
ap.add_argument("--configs")
ap.add_argument("--sets")
ap.add_argument("--procs", default="2")
ap.add_argument("--priors", default="10")
ap.add_argument("--work", default=os.path.join(ROOT, "work"))
a = ap.parse_args()
split = json.load(open(os.path.join(HERE, "datasets.json")))["datasets"]
names = a.sets.split(",") if a.sets else [n for n in split if split[n]["split"] == a.half]
bad = [n for n in names if split.get(n, {}).get("split") != a.half]
if bad:
    sys.exit(f"refusing: not in the {a.half} half: {bad}")
os.makedirs(os.path.join(a.work, "data"), exist_ok=True)
for n in names:  # unpack data if the pack ships it compressed
    dst, src = os.path.join(a.work, "data", n + ".json"), os.path.join(ROOT, "data", n + ".json.gz")
    if not os.path.exists(dst):
        if not os.path.exists(src):
            sys.exit(f"no data for {n}: run make_data.py {a.work}")
        with gzip.open(src, "rb") as i, open(dst + ".tmp", "wb") as o:
            shutil.copyfileobj(i, o)
        os.replace(dst + ".tmp", dst)
os.environ.setdefault("SCREEN_CACHE", os.path.join(a.work, "cache"))
env = os.environ
js = lambda f, *x: ["node", os.path.join(HERE, f), a.work, *x]
runs, cmds, page = [], [], os.path.join(ROOT, "screen", "index.html")
if a.half == "tune":
    grid = {r["name"]: r for r in map(json.loads, open(os.path.join(HERE, "config_grid.jsonl")))}
    for c in a.configs.split(","):
        runs.append("tune_" + c)
        cmds.append(js("tune.mjs", c, json.dumps(grid[c]["cfg"]), "--priors", str(grid[c]["priors"]), "--procs", a.procs, "--sets", ",".join(names)))
elif a.step == "baselines":
    for m in ("elas_u5", "elas_u4", "elas_u3"):
        runs.append(m)
        cmds.append([sys.executable, os.path.join(HERE, "asreview_sim.py"), a.work, m, "--sets", ",".join(names), "--procs", a.procs, "--priors", a.priors])
    runs.append("page_nb")
    cmds.append(js("page_sim.mjs", "page_nb", "--html", page, "--model", "nb", "--sets", ",".join(names), "--procs", a.procs, "--priors", a.priors))
elif a.step == "candidate":
    final = os.path.join(HERE, "FINAL_CONFIG.json")
    if not os.path.exists(final):
        sys.exit("refusing: FINAL_CONFIG.json does not exist yet; the candidate has not been chosen on the tuning half")
    f = json.load(open(final))
    if hashlib.sha256(open(page, "rb").read().replace(b"\r\n", b"\n")).hexdigest() != f["page_sha256_lf"]:
        sys.exit("refusing: screen/index.html is not the frozen candidate page")
    runs.append(f["run"])
    cmds.append(js("page_sim.mjs", f["run"], "--html", page, "--sets", ",".join(names), "--procs", a.procs, "--priors", a.priors))
else:
    sys.exit("--half test needs --step")
failed = 0
for c in cmds:
    print("RUN", " ".join(c[1:]), flush=True)
    failed |= subprocess.run(c, env=env).returncode
out = os.path.join(ROOT, "results", a.machine)
done = {}
for r in runs:
    os.makedirs(os.path.join(out, r), exist_ok=True)
    for f in glob.glob(os.path.join(a.work, "runs", r, "*.json")):
        if os.path.basename(f)[:-5] in names:
            shutil.copy(f, os.path.join(out, r))
    done[r] = {"finished": sorted(n for n in names if os.path.exists(os.path.join(out, r, n + ".json"))), "expected": names}
    print(f"{r}: {len(done[r]['finished'])}/{len(names)} sets finished")
info = {"machine": a.machine, "half": a.half, "step": a.step, "node": subprocess.run(["node", "--version"], capture_output=True, text=True).stdout.strip(),
        "python": platform.python_version(), "coverage": done}
try:
    from importlib.metadata import version
    info["pip"] = {p: version(p) for p in ("asreview", "scikit-learn", "numpy", "scipy", "pandas")}
except Exception as e:
    info["pip"] = "not available: " + str(e)
json.dump(info, open(os.path.join(out, f"info_{a.half}_{a.step or 'grid'}_{names[0]}.json"), "w"), indent=1)
sys.exit(1 if failed or any(len(d["finished"]) < len(names) for d in done.values()) else 0)
