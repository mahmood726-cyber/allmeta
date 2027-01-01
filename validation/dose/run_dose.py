#!/usr/bin/env python3
"""Page (nma-dose-response-app) vs R: joint dose-response network fits, rank probabilities / SUCRA, MBNMAdose.
usage: python validation/dose/run_dose.py --out DIR [--boot 2000] [--skip-bayes]"""
import argparse, os, subprocess, sys
ap = argparse.ArgumentParser(); ap.add_argument('--out', required=True); ap.add_argument('--boot', type=int, default=2000)
ap.add_argument('--mode', choices=['det', 'bayes'], default='det'); a = ap.parse_args()
here = os.path.dirname(os.path.abspath(__file__)); os.makedirs(a.out, exist_ok=True)
def run(cmd, allow_fail=False):
    print('$', ' '.join(cmd), flush=True); r = subprocess.run(cmd)
    if r.returncode and not allow_fail: sys.exit(r.returncode)
    return r.returncode
run(['node', f'{here}/run_page.cjs', f'{a.out}/cases.json', str(a.boot)])
if a.mode == 'det':
    run(['Rscript', f'{here}/r_det.R', f'{a.out}/cases.json', f'{a.out}/det.json'])
    run(['Rscript', f'{here}/r_boot.R', f'{a.out}/cases.json', f'{a.out}/boot.json', str(a.boot), '20270102'])
else:
    run(['Rscript', f'{here}/r_bayes.R', f'{a.out}/cases.json', f'{a.out}/bayes.json'])
sys.exit(subprocess.run([sys.executable, f'{here}/compare.py', a.out, a.mode]).returncode)
