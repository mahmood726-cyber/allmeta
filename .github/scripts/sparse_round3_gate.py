"""Fail-closed freeze and artifact checks for sparse round 3; no network calls or data generation."""
import hashlib
import json
import os
from pathlib import Path
import re
import subprocess
import sys

BASE = 'benchmark/known-truth/sparse-round3/'
FROZEN = '42b9dd12e94eebce645f7f191da47bd9a315d1fb'   # protocol + candidate + grid, written before any run
FREEZE_RECORD = '83db181124679a7d8f90852d18d6aa83e20b929f'   # first FREEZE.txt (its lines must remain)
CANDIDATE = '74e9d8f31f9bf657c99add2561a5767898f1617ccb5b22264c4958e696af3c39'
GRID = 'dcf432c9e24f4f8cb1054c073d128da41b8866f85f8036ef619e3037b6aa4227'   # sha256 of the committed (LF) bytes; FREEZE.txt first recorded 0a710dcb..., the CRLF working copy
RULES_FROM, RULES_TO = '## The candidate (one, fixed): PCL-RE', '## Division of labour'
PINS = dict(node='24.15.0', R='4.6.0', metafor='5.2-1', meta='8.5-0', jsonlite='2.0.0')


def require(ok, message):
    if not ok:
        raise SystemExit(message)


def git(*args):
    return subprocess.check_output(['git', *args])


def digest(data):
    return hashlib.sha256(data).hexdigest()


def rules(text):
    a, b = text.index(RULES_FROM), text.index(RULES_TO)
    return text[a:b]


def freeze():
    require(os.environ['GITHUB_EVENT_NAME'] == 'workflow_dispatch', 'Manual dispatch required')
    commit = os.environ['BENCHMARK_COMMIT']
    require(re.fullmatch('[0-9a-f]{40}', commit), 'commit must be a full lowercase 40-character SHA')
    require(git('rev-parse', 'HEAD').decode().strip() == commit, 'Checkout differs from input commit')
    require(git('cat-file', '-t', FROZEN).strip() == b'commit', 'Missing frozen commit')
    subprocess.run(['git', 'merge-base', '--is-ancestor', FROZEN, commit], check=True)
    hashes = {}
    # The candidate and the grid are byte-identical to the frozen commit and to the recorded hashes.
    for file, expected in [('shared/pcl-re.js', CANDIDATE), (BASE + 'conditions.json', GRID)]:
        data = Path(file).read_bytes()
        require(git('show', FROZEN + ':' + file) == data, 'Frozen file changed after the freeze: ' + file)
        require(digest(data) == expected, 'Frozen hash mismatch: ' + file)
        hashes[file] = expected
    # The rule text of the protocol (candidate, truth, grid, R arms, measures, bar, not-decided) is unchanged since the freeze.
    frozen_protocol = git('show', FROZEN + ':' + BASE + 'PROTOCOL-round3.md').decode('utf-8')
    current_protocol = Path(BASE + 'PROTOCOL-round3.md').read_bytes()
    require(rules(frozen_protocol) == rules(current_protocol.decode('utf-8')), 'Protocol rules changed after the freeze')
    hashes[BASE + 'PROTOCOL-round3.md'] = digest(current_protocol)
    # Harness files: FREEZE.txt keeps its original lines and lists each harness file with its sha256, all committed here.
    freeze_path = BASE + 'FREEZE.txt'
    original = git('show', FREEZE_RECORD + ':' + freeze_path)
    text_bytes = Path(freeze_path).read_bytes()
    require(text_bytes.startswith(original), 'Original freeze lines changed')
    require(git('show', commit + ':' + freeze_path) == text_bytes, 'Uncommitted freeze bytes')
    text = text_bytes.decode('utf-8')
    require(text.count('\nHarness (added 30 Dec 2026, before any run with seedBase 20261230)\n') == 1, 'Missing/duplicate harness block')
    require('No run with seedBase 20261230 existed at this commit.' in text, 'Missing no-run declaration')
    block = text.split('\nHarness (added 30 Dec 2026, before any run with seedBase 20261230)\n')[1]
    pairs = re.findall(r'^sha256 ([0-9a-f]{64}) (.+)$', block, re.M)
    require(len(pairs) >= 9 and len({p for _, p in pairs}) == len(pairs), 'Harness inventory too small or duplicated')
    for expected, file in pairs:
        data = Path(file).read_bytes()
        require(git('show', commit + ':' + file) == data, 'Uncommitted harness bytes: ' + file)
        require(digest(data) == expected, 'Harness SHA mismatch: ' + file)
        hashes[file] = expected
    conditions = json.loads(Path(BASE + 'conditions.json').read_text())
    require(len(conditions) == 192 and len({c['id'] for c in conditions}) == 192, 'Grid invalid')
    require(all(c['alloc'] in (4, 0.25) for c in conditions), 'A setting without 1:4 allocation')
    output = Path('round3-freeze')
    output.mkdir(exist_ok=False)
    record = dict(commit=commit, run_id=os.environ['GITHUB_RUN_ID'], frozen_commit=FROZEN, file_sha256=hashes, pins=PINS)
    (output / 'freeze.json').write_text(json.dumps(record, indent=2) + '\n', encoding='utf-8')
    (output / 'FREEZE.txt').write_bytes(text_bytes)
    print('Round 3 freeze verified at ' + commit)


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
        raise SystemExit('Usage: sparse_round3_gate.py freeze | hash DIR | verify DIR')
