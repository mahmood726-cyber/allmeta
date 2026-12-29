"""Derive the development-only workflow; never edit the official workflow/gate.

Default: print counted substitutions and unified diff, then write UTF-8/LF YAML.
--check: require the generated workflow to be current (without writing).
--freeze: run the original gate with three narrowly named in-memory replacements.
--freeze-local: same source checks at the amended commit, before committing additions.
--check-manifest PATH: refuse any data other than the frozen development smoke set.
"""
import argparse
import difflib
import json
import os
from pathlib import Path
import subprocess


ROOT = Path(__file__).resolve().parents[2]
OFFICIAL = '.github/workflows/sparse-round2-benchmark.yml'
REHEARSAL = '.github/workflows/sparse-round2-rehearsal.yml'
GENERATOR = '.github/scripts/make_sparse_rehearsal.py'
GATE = '.github/scripts/sparse_round2_gate.py'
AMENDED = 'bbf376732940d3ea4170b1886ae8269ebd0ecc30'
ADDITIONS = {REHEARSAL, GENERATOR}


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def substitute(text, label, old, new, count):
    actual = text.count(old)
    require(actual == count, f'{label}: expected {count} matches, found {actual}')
    print(f'SUBSTITUTE [{count}] {label}\n  FROM {json.dumps(old)}\n  TO   {json.dumps(new)}', flush=True)
    return text.replace(old, new)


def generate(source):
    substitutions = [
        ('workflow title', 'name: Sparse round 2 benchmark (one shot)',
         'name: Sparse round 2 rehearsal (development smoke only)', 1),
        ('PR trigger: frozen-branch base, only the two rehearsal paths',
         "  workflow_dispatch:\n    inputs:\n      commit:\n"
         '        description: Full 40-character amended-freeze commit on the benchmark branch\n'
         '        required: true\n        type: string',
         "  pull_request:\n    branches: [claude/beyond-r-sparse-round2]\n    paths:\n"
         f"      - '{REHEARSAL}'\n      - '{GENERATOR}'", 1),
        ('PR head instead of dispatch input', '${{ inputs.commit }}',
         '${{ github.event.pull_request.head.sha }}', 14),
        ('separate rehearsal concurrency from the official run',
         'group: sparse-round2-official-one-shot',
         'group: sparse-round2-rehearsal-${{ github.event.pull_request.number }}', 1),
        ('smoke workload comment; no frozen grid or scorer changes',
         '# 192 settings * 1000 repetitions = 192000 datasets. Twelve round-robin slices\n'
         '# have 16 settings / 16000 datasets each. At 0.33 s/dataset measured on Windows,\n'
         '# with Ubuntu assumed 1.5x slower: 16000 * 0.33 * 1.5 = 7920 s = 2.2 h/slice.\n'
         '# This leaves headroom below four hours and uses 12 of the free-plan 20 slots.\n'
         '# No retries. A timeout/install/artifact/validation error is execution failure,\n'
         '# never a benchmark verdict. All 1000 repetitions are required.',
         '# DEVELOPMENT ONLY: 4 settings * 4 repetitions = 16 datasets, seedBase 20260101.\n'
         '# The same twelve round-robin slices include eight empty slices.\n'
         '# Installation, matrix, timeouts, fitting, merge and scoring remain unchanged.\n'
         '# A timeout/install/artifact/validation error is execution failure.\n'
         '# Smoke output can never be an official benchmark verdict.', 1),
        ('freeze adapter: retain original gate except the three printed official-only checks',
         'run: python3 .github/scripts/sparse_round2_gate.py freeze',
         'run: python3 .github/scripts/make_sparse_rehearsal.py --freeze', 1),
        ('generation step label', 'Generate official datasets once and hash every exported file',
         'Generate development smoke datasets once and hash every exported file', 1),
        ('development generator mode', '--benchmark', '--smoke', 1),
        ('guard generated manifest before upload',
         '          python3 .github/scripts/sparse_round2_gate.py hash round2-js',
         '          python3 .github/scripts/make_sparse_rehearsal.py --check-manifest round2-js/data/manifest.json\n'
         '          python3 .github/scripts/sparse_round2_gate.py hash round2-js', 1),
        ('guard downloaded manifest before R installation/fitting and before merge/scoring',
         '          python3 .github/scripts/sparse_round2_gate.py verify round2-r',
         '          python3 .github/scripts/sparse_round2_gate.py verify round2-r\n'
         '          python3 .github/scripts/make_sparse_rehearsal.py --check-manifest round2-r/data/manifest.json', 2),
        ('prefix artifact upload/download names', 'name: sparse-round2-', 'name: rehearsal-sparse-round2-', 8),
        ('prefix slice artifact download pattern', 'pattern: sparse-round2-slice-',
         'pattern: rehearsal-sparse-round2-slice-', 1),
        ('prefix exact slice artifact inventory names', "names = [f'sparse-round2-slice-",
         "names = [f'rehearsal-sparse-round2-slice-", 1),
    ]
    for label, old, new, count in substitutions:
        source = substitute(source, label, old, new, count)
    require('--benchmark' not in source, 'Official generation command survived')
    return source


def workflow(check=False):
    original = (ROOT / OFFICIAL).read_text(encoding='utf-8')
    result = generate(original)
    print(''.join(difflib.unified_diff(original.splitlines(True), result.splitlines(True),
                                     fromfile=OFFICIAL, tofile=REHEARSAL)), end='')
    if check:
        require((ROOT / REHEARSAL).read_bytes() == result.encode('utf-8'),
                'Rehearsal workflow is stale or is not UTF-8/LF; regenerate it')
    else:
        (ROOT / REHEARSAL).write_bytes(result.encode('utf-8'))


def check_manifest(path):
    manifest = json.loads(Path(path).read_text(encoding='utf-8'))
    require(manifest.get('seedBase') != 20261229, 'REFUSED: official seedBase 20261229')
    require(manifest.get('seedBase') == 20260101 and manifest.get('mode') == 'smoke',
            'Rehearsal requires mode smoke and seedBase 20260101')
    grid = json.loads((ROOT / 'benchmark/known-truth/sparse-round2/conditions.json').read_text(encoding='utf-8'))
    expected = [c for c in grid if c['id'] in [5001, 5002, 5201, 5202]]
    require(len(expected) == 4 and manifest.get('conditions') == expected,
            'Rehearsal requires the exact four frozen smoke settings')
    require(manifest.get('reps') == [1, 2, 501, 502], 'Rehearsal requires the four smoke repetitions')
    print('Development manifest verified: seedBase 20260101, 4 settings, reps [1, 2, 501, 502]')


def git(*args):
    return subprocess.check_output(['git', *args]).decode().strip()


def freeze(local=False):
    workflow(check=True)
    commit = os.environ['BENCHMARK_COMMIT']
    # A PR must add exactly these files after the immutable amended-freeze commit.
    # Local pre-commit execution cannot verify a future PR commit or its event payload.
    delta = git('diff', '--name-status', AMENDED, commit).splitlines()
    if local:
        require(commit == AMENDED, '--freeze-local is only valid at the amended-freeze commit')
        committed = set()
        print('LOCAL ONLY: PR addition commit/event payload unavailable; verifying amended commit and local generated files.')
    else:
        require(set(delta) == {'A\t' + p for p in ADDITIONS},
                'PR must add exactly the generator and rehearsal workflow after amended freeze')
        committed = ADDITIONS
        event = json.loads(Path(os.environ['GITHUB_EVENT_PATH']).read_text(encoding='utf-8'))
        require(event['pull_request']['head']['sha'] == commit, 'PR event head differs from checkout target')
        for file in sorted(ADDITIONS):
            require(subprocess.check_output(['git', 'show', commit + ':' + file]) == (ROOT / file).read_bytes(),
                    'Uncommitted rehearsal bytes: ' + file)
    source = (ROOT / GATE).read_text(encoding='utf-8')
    replacements = [
        ('SKIP Manual dispatch required: this workflow is restricted to pull_request; require that event instead',
         "require(os.environ['GITHUB_EVENT_NAME'] == 'workflow_dispatch', 'Manual dispatch required')",
         "require(os.environ['GITHUB_EVENT_NAME'] == 'pull_request', 'Pull request required')"),
        ('SKIP official branch-tip ancestry: the temporary PR branch descends from the pinned amended freeze instead',
         "(commit, 'refs/remotes/origin/' + BRANCH)", f"('{AMENDED}', commit)"),
        ('SKIP exact official amendment file scope: allow only the two verified rehearsal additions',
         "require(changes == CHANGED | {BASE + 'FREEZE.txt'}, 'Amendment file scope mismatch')",
         "require(changes == CHANGED | {BASE + 'FREEZE.txt'} | REHEARSAL_COMMITTED, 'Amendment file scope mismatch')"),
    ]
    for reason, old, new in replacements:
        source = substitute(source, reason, old, new, 1)
    namespace = {'__name__': 'rehearsal_gate', '__file__': str(ROOT / GATE),
                 'REHEARSAL_COMMITTED': committed}
    exec(compile(source, str(ROOT / GATE), 'exec'), namespace)
    namespace['freeze']()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--freeze', action='store_true')
    mode.add_argument('--freeze-local', action='store_true')
    mode.add_argument('--check-manifest', metavar='PATH')
    args = parser.parse_args()
    if args.freeze or args.freeze_local:
        freeze(local=args.freeze_local)
    elif args.check_manifest:
        check_manifest(args.check_manifest)
    else:
        workflow(check=args.check)


if __name__ == '__main__':
    main()
