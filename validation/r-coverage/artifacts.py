"""Lossless compact tables and explicit, byte-level raw artifact manifests."""
import argparse
import hashlib
import json
from pathlib import Path


def read_table(path):
    obj = json.loads(path.read_text(encoding='utf-8'))
    if isinstance(obj, list):
        return obj
    columns = obj['columns']
    if len(columns) != len(set(columns)) or any(len(r) != len(columns) for r in obj['rows']):
        raise ValueError('Invalid compact table: ' + str(path))
    return [dict(zip(columns, row)) for row in obj['rows']]


def write_table(path, records):
    columns = list(records[0])
    if any(set(row) != set(columns) for row in records):
        raise ValueError('Table columns differ')
    obj = {'columns': columns, 'rows': [[r[c] for c in columns] for r in records]}
    path.write_text(json.dumps(obj, ensure_ascii=False, separators=(',', ':'), allow_nan=False)+'\n', encoding='utf-8')


def raw_files(root):
    return sorted([root/'evidence.json'] + list((root/'runs').glob('*.json')) + list((root/'runs').glob('*.jsonl')))


def write_manifest(root, destination):
    entries = []
    for path in raw_files(root):
        data = path.read_bytes()
        entries.append({'path': path.relative_to(root).as_posix(), 'size_bytes': len(data),
                        'sha256': hashlib.sha256(data).hexdigest()})
    if len(entries) < 2:
        raise ValueError('No raw runs found')
    obj = {'schema_version': 1, 'algorithm': 'sha256',
           'scope': ['evidence.json', 'runs/*.json', 'runs/*.jsonl'], 'files': entries}
    destination.write_text(json.dumps(obj, indent=2)+'\n', encoding='utf-8')


if __name__ == '__main__':
    parser = argparse.ArgumentParser(__doc__)
    parser.add_argument('--raw-dir', type=Path, required=True)
    parser.add_argument('--manifest', type=Path, required=True)
    args = parser.parse_args()
    write_manifest(args.raw_dir, args.manifest)
