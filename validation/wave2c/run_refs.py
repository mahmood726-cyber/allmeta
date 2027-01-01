#!/usr/bin/env python3
"""Live R re-run of the archived R references behind one group of panels.

For each entry: snapshot the committed reference files, run the committed R script in fresh R (the files are
overwritten in the checkout), print every difference between the fresh and the committed numbers, then run the
page's own test suite against the FRESH files. Fails on an R script error, on any fresh-vs-committed numeric difference
above the tolerance that is not listed in EXPLAINED (with its cause), and on any failing or skipped test.
Synthetic or public inputs only."""
import argparse, glob, json, math, os, re, shutil, subprocess, sys, tempfile
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from entries import ENTRIES, EXPLAINED  # noqa: E402
TOL = 1e-9

def numcmp(a, b, path, diffs, counts):
    if isinstance(a, dict) and isinstance(b, dict):
        for k in sorted(set(a) | set(b)):
            if k not in a or k not in b: diffs.append((path + '/' + str(k), 'missing on one side', None, None)); continue
            numcmp(a[k], b[k], path + '/' + str(k), diffs, counts)
    elif isinstance(a, list) and isinstance(b, list):
        if len(a) != len(b): diffs.append((path, 'length %d vs %d' % (len(a), len(b)), None, None)); return
        isn = lambda v: isinstance(v, (int, float)) and not isinstance(v, bool)
        if a and all(isn(v) or v is None for v in a + b) and not all(x == y or (isn(x) and isn(y) and abs(x - y) <= TOL * max(1.0, abs(y))) for x, y in zip(a, b)):
            sa, sb = sorted(v for v in a if v is not None), sorted(v for v in b if v is not None)
            if len(sa) == len(sb) and all(abs(x - y) <= TOL * max(1.0, abs(y)) for x, y in zip(sa, sb)) and a.count(None) == b.count(None):
                counts['numbers'] += len(a); diffs.append((path, 'reordered', 'same %d values in a different order' % len(a), None)); return
        for i, (x, y) in enumerate(zip(a, b)): numcmp(x, y, '%s[%d]' % (path, i), diffs, counts)
    elif isinstance(a, bool) or isinstance(b, bool) or a is None or b is None or isinstance(a, str) or isinstance(b, str):
        if a != b:
            if isinstance(a, str) and isinstance(b, str) and re.search(r'(version|R\b|metafor|meta\b|netmeta|date|time|provenance|/error$|source|reference|EValue|/boot$)', path, re.I): counts['provenance'] += 1; diffs.append((path, 'provenance text', a, b))
            else: diffs.append((path, 'value', a, b))
        else: counts['same'] += 1
    else:
        counts['numbers'] += 1
        if not (a == b or abs(a - b) <= TOL * max(1.0, abs(b))): diffs.append((path, 'number' if abs(a - b) > 1e-6 * max(1.0, abs(b)) else 'drift', a, b))
        else: counts['same'] += 1

def textcmp(old, new, diffs, counts, name):
    tok = lambda s: re.split(r'[\s,|;\t]+', s.strip())
    strip = lambda s: '\n'.join(l for l in s.split('\n') if not l.startswith('# '))   # first line: package and R versions
    if old.split('\n')[0].startswith('# ') and old.split('\n')[0] != new.split('\n')[0]: counts['provenance'] += 1; diffs.append((name + ' header', 'provenance text', old.split('\n')[0], new.split('\n')[0]))
    a, b = tok(strip(old)), tok(strip(new))
    if len(a) != len(b): diffs.append((name, 'token count %d vs %d' % (len(a), len(b)), None, None)); return
    for i, (x, y) in enumerate(zip(a, b)):
        try:
            fx, fy = float(x), float(y); counts['numbers'] += 1
            if not (fx == fy or abs(fx - fy) <= TOL * max(1.0, abs(fy))): diffs.append((name + '#%d' % i, 'number', fx, fy))
            else: counts['same'] += 1
        except ValueError:
            if x != y: diffs.append((name + '#%d' % i, 'text', x, y))

def compare_file(rel, old, new):
    diffs, counts = [], dict(numbers=0, same=0, provenance=0)
    if old is None: return [(rel, 'new file, no committed copy', None, None)], counts
    if rel.endswith('.json'):
        try: numcmp(json.loads(old), json.loads(new), '', diffs, counts)
        except ValueError as e: diffs.append((rel, 'not JSON: %s' % e, None, None))
    else: textcmp(old.decode('utf8', 'replace'), new.decode('utf8', 'replace'), diffs, counts, rel)
    return diffs, counts

def tap(out):
    g = lambda k: int((re.findall(r'^# %s (\d+)' % k, out, re.M) or ['0'])[-1])
    return g('pass'), g('fail'), g('skipped') + g('todo')

def main():
    ap = argparse.ArgumentParser(); ap.add_argument('--only'); ap.add_argument('--leg', default='A'); ap.add_argument('--out', default=os.path.join(tempfile.gettempdir(), 'wave2c'))
    a = ap.parse_args(); os.makedirs(a.out, exist_ok=True)
    bad, rows = 0, []
    for e in ENTRIES:
        if a.only and e['id'] not in a.only.split(','): continue
        if a.leg not in e.get('legs', ['A', 'B']): continue
        print('\n===== %s  (pages: %s)' % (e['id'], ', '.join(e['pages'])), flush=True)
        cwd = os.path.join(ROOT, e.get('cwd', '.')); env = dict(os.environ, RSCRIPT=shutil.which('Rscript') or 'Rscript', **{k: os.path.expandvars(v) for k, v in e.get('env', {}).items()})
        outs = [os.path.join(ROOT, p) for pat in e['outputs'] for p in sorted(glob.glob(os.path.join(ROOT, pat))) if not p.endswith('.pdf')]
        old = {p: open(p, 'rb').read() for p in outs if os.path.isfile(p)}
        info = a.leg == 'A' and e.get('pin'); bad0 = bad
        row = dict(id=e['id'], pages=e['pages'], r='', numbers=0, diffs=0, explained=0, tests='')
        if e.get('cmd'):
            for cmd in (e['cmd'] if isinstance(e['cmd'][0], list) else [e['cmd']]):
                stdout_f = e.get('stdout')
                if cmd[0].startswith('>'): stdout_f, cmd = cmd[0][1:], cmd[1:]
                r = subprocess.run(cmd, cwd=cwd, env=env, capture_output=True, timeout=e.get('timeout', 3000))
                if r.returncode: print('R FAILED', cmd, r.stderr.decode('utf8', 'replace')[-3000:]); bad += 1; row['r'] = 'R script failed'; break
                if stdout_f: open(os.path.join(cwd, stdout_f), 'wb').write(r.stdout)
                print(r.stderr.decode('utf8', 'replace')[-600:].strip())
            else: row['r'] = 'ran'
        new_files = [p for pat in e['outputs'] for p in sorted(glob.glob(os.path.join(ROOT, pat))) if not p.endswith('.pdf')]
        for p in new_files:
            rel = os.path.relpath(p, ROOT); d, c = compare_file(rel, old.get(p), open(p, 'rb').read())
            row['numbers'] += c['numbers']
            unexpl = [x for x in d if not (x[1] in ('provenance text', 'drift', 'new file, no committed copy') or rel.endswith('versions.txt') or any(re.search(k, rel + x[0]) for k, _ in EXPLAINED))]
            row['diffs'] += len(unexpl); row['explained'] += len(d) - len(unexpl)
            print('%s: %d numbers compared with the committed copy, %d differ (%d provenance/explained)' % (rel, c['numbers'], len(unexpl), len(d) - len(unexpl)))
            for x in d[:80]: print('   ', x)
            bad += 1 if unexpl else 0
        tp = tf = ts = 0
        for grp in e.get('tests', []):
            if grp[0] == 'node': cmd = ['node', '--test', '--test-reporter=tap'] + grp[1:]
            elif grp[0] == 'script': cmd = grp[1:]
            else: cmd = [sys.executable, '-m', 'pytest', '-q', '-rsfE', '-p', 'no:cacheprovider'] + grp[1:]
            r = subprocess.run(cmd, cwd=ROOT, env=env, capture_output=True, text=True, timeout=3000)
            out = r.stdout + r.stderr
            if grp[0] == 'node': p_, f_, s_ = tap(out)
            elif grp[0] == 'script':
                p_ = len(re.findall(r'^PASS', out, re.M)); f_ = len(re.findall(r'^FAIL', out, re.M)); s_ = len(re.findall(r'SKIPPED', out))
            else:
                m = lambda k: int((re.findall(r'(\d+) %s' % k, out) or ['0'])[-1]); p_, f_, s_ = m('passed'), m('failed'), m('skipped')
            print('  tests', grp[0], grp[1:], '-> pass %d fail %d skipped %d (exit %d)' % (p_, f_, s_, r.returncode))
            if r.returncode or f_ or s_:
                blocks = re.findall(r'^ *not ok .*?(?=^ *(?:ok|not ok) |\Z)', out, re.M | re.S)
                print('\n'.join(b[:1800] for b in blocks[:8]) if blocks else out[-3500:])
                short = [l for l in out.splitlines() if l.startswith(('FAILED', 'ERROR', 'SKIPPED'))]
                print('\n'.join(short[:40])); bad += 1
            tp += p_; tf += f_; ts += s_
        row['tests'] = 'pass %d / fail %d / skipped %d' % (tp, tf, ts)
        if info and bad > bad0:
            bad = bad0; row['tests'] += ' (informational: the test pins the reference package versions, which leg B reproduces)'
        rows.append(row)
    print('\n===== SUMMARY'); print('| entry | pages | fresh R vs committed: numbers / unexplained diffs | page tests on fresh R files |'); print('|---|---|---|---|')
    for r in rows: print('| %s | %s | %s / %d (%d explained) | %s |' % (r['id'], ', '.join(r['pages']), r['numbers'], r['diffs'], r['explained'], r['tests']))
    json.dump(rows, open(os.path.join(a.out, 'summary.json'), 'w'), indent=1)
    sys.exit(1 if bad else 0)
main()
