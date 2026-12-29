"""Fail-closed freeze and artifact checks; no network calls or data generation."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

BASE = 'benchmark/known-truth/sparse-round2/'
FROZEN = '27f2819a835758fcdf0e90d27bff896b25f3c0c1'
PROTOCOL = 'd74409b536187fa7e56b9d35ca1f3931629a2143'
PARENT = 'f5b3d3adf35e58e56ffee6fe1ccce08874536860'
BRANCH = 'claude/project-thread-p2bqz2-sparse-round2-workflow'
CANDIDATE = 'c39272fce2a33d4f837996071cbc1da633867862ee8f429d384b9cdfe8f7a515'
CHANGED = {
    BASE + 'r-run-round2.cjs', BASE + 'slicing.test.cjs', BASE + 'PROTOCOL-round2.md',
    BASE + 'README.md', '.github/workflows/sparse-round2-benchmark.yml',
    '.github/scripts/sparse_round2_gate.py',
}
PINS = dict(node='24.15.0', R='4.6.0', metafor='5.2-1', meta='8.5-0', jsonlite='2.0.0')


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def git(*args):
    return subprocess.check_output(['git', *args])


def digest(data):
    return hashlib.sha256(data).hexdigest()


def freeze():
    require(os.environ['GITHUB_EVENT_NAME'] == 'workflow_dispatch', 'Manual dispatch required')
    # Re-running failed jobs after a technical failure (runner shut down, power) is allowed; artifact names carry the run id and
    # upload-artifact v4 refuses an existing name, so a finished job's output can never be replaced.
    commit = os.environ['BENCHMARK_COMMIT']
    require(re.fullmatch('[0-9a-f]{40}', commit), 'commit must be a full lowercase 40-character SHA')
    require(git('rev-parse', 'HEAD').decode().strip() == commit, 'Checkout differs from input commit')
    for revision in [PROTOCOL, FROZEN, PARENT, commit]:
        require(git('cat-file', '-t', revision).strip() == b'commit', 'Missing commit: ' + revision)
    for a, b in [(PROTOCOL, FROZEN), (FROZEN, PARENT), (PARENT, commit),
                 (commit, 'refs/remotes/origin/' + BRANCH)]:
        subprocess.run(['git', 'merge-base', '--is-ancestor', a, b], check=True)
    changes = set(git('diff', '--name-only', PARENT, commit).decode().splitlines())
    require(changes == CHANGED | {BASE + 'FREEZE.txt'}, 'Amendment file scope mismatch')
    freeze_path = BASE + 'FREEZE.txt'
    original = git('show', PARENT + ':' + freeze_path)
    text_bytes = Path(freeze_path).read_bytes()
    require(text_bytes.startswith(original), 'Original freeze lines changed')
    require(git('show', commit + ':' + freeze_path) == text_bytes, 'Uncommitted freeze bytes')
    text = text_bytes.decode('utf-8')
    for pattern, expected in [
        (r'^Frozen candidate and harness: commit ([0-9a-f]{40})$', FROZEN),
        (r'^Protocol commit ([0-9a-f]{40})$', PROTOCOL),
        (r'^shared/mh-jackknife\.js sha256 ([0-9a-f]{64})$', CANDIDATE),
    ]:
        require(re.findall(pattern, text, re.M) == [expected], 'Original freeze anchor mismatch')
    require(text.count('\nAmended freeze\n') == 1, 'Missing/duplicate amended freeze')
    addition = text.split('\nAmended freeze\n')[1]
    for line in ['Date: 2026-12-29',
                 'No official data existed; seedBase 20261229 had never been run.',
                 'Changed files:']:
        require(line in addition.splitlines(), 'Missing amendment declaration: ' + line)
    require('6-hour' in addition and '17-18 hours' in addition, 'Missing runtime reason')
    pairs = re.findall(r'^sha256 ([0-9a-f]{64}) (.+)$', addition, re.M)
    require(len(pairs) == len(CHANGED) and {p for _, p in pairs} == CHANGED, 'Amendment hash inventory mismatch')
    hashes = {}
    for expected, file in pairs:
        data = Path(file).read_bytes()
        require(git('show', commit + ':' + file) == data, 'Uncommitted amendment bytes: ' + file)
        require(digest(data) == expected, 'Amendment SHA mismatch: ' + file)
        hashes[file] = expected
    # FREEZE cannot contain its own full-file hash. Bind its complete bytes to the
    # selected commit, then record its SHA in the external freeze artifact.
    hashes[freeze_path] = digest(text_bytes)
    files = git('ls-tree', '-r', '--name-only', FROZEN, '--', 'shared', BASE).decode().splitlines()
    locked = {f for f in files if
              (f.startswith('shared/') and f.endswith(('.js', '.cjs'))) or
              (f.startswith(BASE) and f.endswith(('.cjs', '.R', '.json')))}
    locked |= {'benchmark/known-truth/binary/sim.cjs', 'benchmark/known-truth/binary/methods.cjs',
               'benchmark/known-truth/PROTOCOL.md'}
    for file in sorted(locked - {BASE + 'r-run-round2.cjs'}):
        original_bytes = git('show', FROZEN + ':' + file)
        require(git('show', commit + ':' + file) == original_bytes, 'Frozen source changed: ' + file)
        require(Path(file).read_bytes() == original_bytes, 'Frozen checkout changed: ' + file)
        hashes[file] = digest(original_bytes)
    require(hashes['shared/mh-jackknife.js'] == CANDIDATE, 'Candidate hash mismatch')
    original_protocol = git('show', PROTOCOL + ':' + BASE + 'PROTOCOL-round2.md')
    require(git('show', FROZEN + ':' + BASE + 'PROTOCOL-round2.md') == original_protocol,
            'Protocol changed before candidate freeze')
    amended_protocol = Path(BASE + 'PROTOCOL-round2.md').read_bytes()
    require(amended_protocol.startswith(original_protocol), 'Protocol rules changed')
    require(amended_protocol[len(original_protocol):].startswith(b'\n### 2026-12-29'), 'Not a dated append-only addition')
    conditions = json.loads(Path(BASE + 'conditions.json').read_text())
    require(len(conditions) == 192 and len({c['id'] for c in conditions}) == 192, 'Grid invalid')
    output = Path('round2-freeze')
    output.mkdir(exist_ok=False)
    record = dict(commit=commit, run_id=os.environ['GITHUB_RUN_ID'], frozen_commit=FROZEN,
                  protocol_commit=PROTOCOL, amendment_parent=PARENT, file_sha256=hashes, pins=PINS)
    (output / 'freeze.json').write_text(json.dumps(record, indent=2) + '\n', encoding='utf-8')
    (output / 'FREEZE.txt').write_bytes(text_bytes)
    print('Amended freeze verified at ' + commit)


def inventory(folder):
    root = Path(folder)
    require(root.is_dir(), 'Missing artifact directory')
    files = sorted(root.rglob('*'))
    require(not any(p.is_symlink() for p in files), 'Artifact symlinks forbidden')
    return {p.relative_to(root).as_posix(): digest(p.read_bytes())
            for p in files if p.is_file() and p != root / 'SHA256SUMS.json'}


def artifact(mode, folder):
    root = Path(folder)
    current = inventory(root)
    target = root / 'SHA256SUMS.json'
    if mode == 'hash':
        require(current and not target.exists(), 'Empty artifact or existing checksum file')
        with target.open('x', encoding='utf-8', newline='\n') as stream:
            stream.write(json.dumps(current, indent=2) + '\n')
    else:
        expected = json.loads(target.read_text(encoding='utf-8'))
        require(expected and current == expected, 'Artifact file inventory/SHA-256 mismatch')
    print(mode + ': ' + str(len(current)) + ' files in ' + str(root))


if __name__ == '__main__':
    if sys.argv[1:] == ['freeze']:
        freeze()
    elif len(sys.argv) == 3 and sys.argv[1] in ['hash', 'verify']:
        artifact(sys.argv[1], sys.argv[2])
    else:
        raise SystemExit('Usage: sparse_round2_gate.py freeze | hash DIR | verify DIR')
