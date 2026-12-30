"""Replays the P36 gate counts from the public archive mahmood726-cyber/mapriors-reproducible (PIN.txt).
usage: python replay_gate.py <archive_dir> [--fresh-engine]
Gates the archived page outputs (original, fixed_20261031, fixed) against the ARCHIVED R reference (RBesT 1.12-0 MCMC is NOT re-run:
RBesT 1.12.2 is what is installed here, and validate.R refuses other versions). --fresh-engine also re-runs the pinned page's engine
(harness/run_engine.js, slow) and gates its fresh output. Exits 1 if a count differs from EXPECTED or a planted defect goes undetected."""
import json, os, re, shutil, subprocess, sys, tempfile
EXPECTED = {"original": "1770/28874", "fixed_20261031": "27098/28874", "fixed": "27126/28874"}
arch = os.path.abspath(sys.argv[1]); node = os.environ.get("NODE", "node")
def gate(tag, outdir, work):
    r = subprocess.run([node, "--max-old-space-size=256", os.path.join(arch, "gate/compare.js"), tag, arch, os.path.join(arch, "reference"), outdir, work],
                       capture_output=True, text=True)
    m = re.search(r"total (\d+/\d+) checks pass", r.stdout)
    if not m: raise SystemExit("no count parsed for %s:\n%s%s" % (tag, r.stdout, r.stderr))
    return m.group(1)
ok = True
v = subprocess.run([sys.executable, "-B", os.path.join(arch, "analysis/verify_archive.py")], capture_output=True, text=True, cwd=arch)
print(v.stdout.strip().splitlines()[-1] if v.stdout.strip() else v.stderr.strip()); ok &= v.returncode == 0
tmp = tempfile.mkdtemp()
for tag, exp in EXPECTED.items():
    got = gate(tag, os.path.join(arch, "app_out", tag), os.path.join(tmp, "g_" + tag)); good = got == exp; ok &= good
    print("%-15s %s of %s  (expected %s)  %s" % (tag, got.split("/")[0], got.split("/")[1], exp.replace("/", " of "), "OK" if good else "MISMATCH"))
# planted defects on a copy of app_out/fixed
base = EXPECTED["fixed"]
def planted(name, edit):
    d = os.path.join(tmp, "p_" + name); shutil.copytree(os.path.join(arch, "app_out/fixed"), d); edit(d)
    got = gate("fixed", d, os.path.join(tmp, "gp_" + name)); det = got != base
    print("PLANT %-22s -> %s  %s" % (name, got.replace("/", " of "), "DETECTED" if det else "NOT DETECTED")); return det
def rm_cfg(d): os.remove(os.path.join(d, "bin_k3_p0.20_s0.3.json"))
def shift_density(d):
    p = os.path.join(d, "AS.json"); j = json.load(open(p)); dens = j["A2"]["MAP"]["density"]; i = max(range(len(dens)), key=lambda k: dens[k]); dens[i] *= 1 + 1e-6; json.dump(j, open(p, "w"))
ok &= planted("config_removed", rm_cfg); ok &= planted("density_peak_x(1+1e-6)", shift_density)
if "--fresh-engine" in sys.argv:
    work = os.path.join(tmp, "fresh"); os.makedirs(os.path.join(work, "corpus")); shutil.copy(os.path.join(arch, "corpus/manifest.json"), os.path.join(work, "corpus"))
    shutil.copytree(os.path.join(arch, "reference"), os.path.join(work, "reference"))
    subprocess.run([node, "--max-old-space-size=256", os.path.join(arch, "harness/run_engine.js"), os.path.join(arch, "app/fixed/index.html"), "fixed"], cwd=work, check=True)
    got = gate("fixed", os.path.join(work, "app_out/fixed"), os.path.join(tmp, "g_fresh")); good = got == base; ok &= good
    print("fresh engine run of pinned page: %s of %s  %s" % (got.split("/")[0], got.split("/")[1], "OK" if good else "MISMATCH"))
sys.exit(0 if ok else 1)
