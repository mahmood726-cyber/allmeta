"""Re-run the committed R reference scripts of one hub page LIVE, then gate three things:

1. each regenerated reference JSON equals the committed one (numbers within 1e-6 absolute; strings/bools/structure exactly;
   keys that only record the R/package build are listed but not gated),
2. the committed page tests (which read those reference files) are re-run against the REGENERATED files and must pass,
3. every difference is printed.  Any difference is a finding: the job fails on it (no tolerance widening, no skips).

Synthetic/public inputs only (the R scripts carry their own synthetic datasets or metadat data).
"""
import argparse, json, math, os, shutil, subprocess, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
U = 'hub/shared/tests/unit/'
# (r_script, args, output_file, stdout_to_file)
PAGES = {
    'evalue': {
        'r': [('evalue/tests/parity-generate.R', [], 'evalue/tests/fixtures/parity-oracle.json', False),
              ('evalue/tests/b4-oracle.R', [], 'evalue/tests/fixtures/b4-oracle.json', False),
              ('evalue/tests/b5-oracle.R', [], 'evalue/tests/fixtures/b5-oracle.json', False),
              ('evalue/tests/b6-oracle.R', [], 'evalue/tests/fixtures/b6-oracle.json', False),
              ('evalue/tests/selection-oracle.R', [], 'evalue/tests/fixtures/selection-oracle.json', False),
              ('evalue/tests/selection-advantage.R', [], 'evalue/tests/fixtures/selection-advantage.json', False)] +
             [('evalue/tests/multi-oracle.R', [g], 'evalue/tests/fixtures/multi-%s.json' % g, False)
              for g in ['ci', 'confounding', 'general', 'hr', 'or', 'rr', 'selected', 'true']],
        'tests': [['node', '--test', '--test-name-pattern=advantage|optional UI runs|all oracle cases', 'evalue/tests/parity-b1.test.cjs']],  # the 4th test there compares markup with a git baseline, not R
    },
    'reverse-bayes': {
        'r': [('reverse-bayes/validate/replicationsuccess-source-check.R', [], 'reverse-bayes/validate/replicationsuccess-source-check.json', True)],
        'tests': [['node', '--test', U + 'reverse-bayes-replicationsuccess-source.test.mjs']],
    },
    'bma-tau-priors': {
        'r': [('bma-tau-priors/validate/bma-r-validation.R', [], 'bma-tau-priors/validate/bma-r-validation.json', True),
              ('bma-tau-priors/validate/mixture-followup.R', [], 'bma-tau-priors/validate/mixture-followup.json', False)],
        'tests': [['node', '--test', U + 'bma-tau-priors-r-validation.test.mjs', U + 'bma-tau-mixture-followup.test.mjs']],
    },
    'mapriors-light': {
        'r': [('mapriors/tests/cochran_q_p.R', [], 'mapriors/tests/cochran_q_p.json', True),
              ('mapriors/tests/strict_cells.R', [], 'mapriors/tests/strict_cells.json', False),
              (U + 'mapriors-tail-reference.R', [], U + 'mapriors-tail-reference.json', True)],
        'tests': [['node', '--test', 'mapriors/tests/cochran_q_p_edges.test.js', 'mapriors/tests/cochran_q_p_grid.test.js',
                   'mapriors/tests/strict_cells.test.js', U + 'mapriors-tail.test.mjs']],
    },
    'mapriors-rbest': {
        'pre': [['node', U + 'mapriors-r-validation-draws.mjs']],
        'r': [(U + 'mapriors-r-validation.R', [], U + 'mapriors-r-validation.json', True)],
        'tests': [['node', '--test', U + 'mapriors-r-validation.test.mjs']],
    },
}
# Keys that record only the R / package build; differences are printed, not gated.
BUILD_KEYS = {'r_version', 'version', 'reference', 'generated_by', 'R', 'r', 'rversion', 'packages', 'package_versions', 'sessionInfo', 'ReplicationSuccess'}  # ReplicationSuccess: how the package was loaded ('1.3.3 (R sources)' vs installed '1.3.3')


def walk(a, b, path, diffs, info):
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b:
                diffs.append('%s.%s: present in only one of committed/regenerated' % (path, k)); continue
            if k in BUILD_KEYS:
                if a[k] != b[k]:
                    info.append('%s.%s: committed %r regenerated %r' % (path, k, a[k], b[k]))
            else:
                walk(a[k], b[k], path + '.' + k, diffs, info)
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b):
            diffs.append('%s: length %d vs %d' % (path, len(a), len(b))); return
        for i, (x, y) in enumerate(zip(a, b)):
            walk(x, y, '%s[%d]' % (path, i), diffs, info)
    elif isinstance(a, (int, float)) and isinstance(b, (int, float)) and not isinstance(a, bool) and not isinstance(b, bool):
        if not (a == b or (math.isnan(a) and math.isnan(b)) or abs(a - b) <= 1e-6):
            diffs.append('%s: committed %r regenerated %r (|diff| %.3g)' % (path, a, b, abs(a - b)))
        else:
            walk.maxdiff = max(getattr(walk, 'maxdiff', 0.0), abs(a - b) if math.isfinite(a - b) else 0.0)
    elif a != b:
        diffs.append('%s: committed %r regenerated %r' % (path, a, b))


def run(cmd, **kw):
    print('$', ' '.join(str(c) for c in cmd), flush=True)
    return subprocess.run([str(c) for c in cmd], cwd=ROOT, text=True, **kw)


def main():
    ap = argparse.ArgumentParser(); ap.add_argument('page'); ap.add_argument('--out', type=Path, required=True)
    a = ap.parse_args(); cfg = PAGES[a.page]; a.out.mkdir(parents=True, exist_ok=True)
    if a.page == 'evalue':
        ev = sorted(str(p.relative_to(ROOT)) for pat in ['b4-*', 'b5-*', 'b6-*', 'multi-*', 'selection-*'] for p in (ROOT / 'evalue/tests').glob(pat + '.test.cjs'))
        cfg['tests'] = [cfg['tests'][0], ['node', '--test'] + ev]
    fails = []
    snap = {}
    for script, args, out, _ in cfg['r']:
        p = ROOT / out
        snap[out] = json.loads(p.read_text(encoding='utf-8')) if p.exists() else None
        if p.exists():
            shutil.copy(p, a.out / (out.replace('/', '__') + '.committed'))
    for cmd in cfg.get('pre', []):
        if run(cmd).returncode:
            fails.append('pre-step failed: %s' % cmd)
    for script, args, out, to_stdout in cfg['r']:
        print('\n== R: %s %s' % (script, ' '.join(args)), flush=True)
        if to_stdout:
            with open(ROOT / out, 'w', encoding='utf-8') as f:
                r = run(['Rscript', '--vanilla', script] + args, stdout=f)
        else:
            r = run(['Rscript', '--vanilla', script] + args)
        if r.returncode:
            fails.append('%s: R script exited %d' % (script, r.returncode)); continue
        new = json.loads((ROOT / out).read_text(encoding='utf-8'))
        shutil.copy(ROOT / out, a.out / (out.replace('/', '__') + '.regenerated'))
        diffs, info = [], []
        walk.maxdiff = 0.0
        if snap[out] is None:
            fails.append('%s: no committed reference to compare with' % out); continue
        walk(snap[out], new, out, diffs, info)
        print('   compared %s: %d difference(s) above 1e-6; largest numeric |diff| within tolerance %.3g; %d build-key note(s)'
              % (out, len(diffs), walk.maxdiff, len(info)))
        for i in info: print('   note (not gated):', i)
        for d in diffs[:60]: print('   DIFF', d)
        if len(diffs) > 60: print('   ... %d more' % (len(diffs) - 60))
        fails += ['%s: %d difference(s) vs committed' % (out, len(diffs))] if diffs else []
    print('\n== page tests against the regenerated references')
    for cmd in cfg['tests']:
        if run(cmd).returncode:
            fails.append('page tests failed: ' + ' '.join(cmd[:3]))
    print('\nRESULT:', 'FAIL' if fails else 'PASS')
    for f in fails: print('FAIL', f)
    sys.exit(1 if fails else 0)


main()
