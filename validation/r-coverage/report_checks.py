"""Checks derivable from the committed report bundle, without raw runs."""
import collections
import csv
import hashlib
import json
import re
import shutil
import tempfile
from pathlib import Path

from artifacts import read_table


def validate_manifest(manifest, check):
    check('raw manifest schema and scope', manifest.get('schema_version') == 1
          and manifest.get('algorithm') == 'sha256'
          and manifest.get('scope') == ['evidence.json', 'runs/*.json', 'runs/*.jsonl'])
    files = manifest['files']
    check('raw manifest is nonempty with unique paths', bool(files)
          and len({f['path'] for f in files}) == len(files))
    check('raw manifest paths, sizes and SHA256 are well formed', all(
        set(f) == {'path', 'size_bytes', 'sha256'}
        and (f['path'] == 'evidence.json' or re.fullmatch(r'runs/[A-Za-z0-9_.-]+\.jsonl?', f['path']))
        and type(f['size_bytes']) is int and f['size_bytes'] > 0
        and re.fullmatch(r'[0-9a-f]{64}', f['sha256']) for f in files))
    check('raw manifest includes evidence and core execution outputs',
          {'evidence.json', 'runs/inputs.json', 'runs/comparisons.json', 'runs/all-differences.json'} <= {f['path'] for f in files})


def verify_reports(d, summary, rows, check, load):
    s = load(d/'round2-summary.json')
    base = load(d/'round1-baseline.json')
    ledger = [json.loads(line) for line in (d/'round2-ledger.jsonl').read_text(encoding='utf-8').splitlines()]
    check('summary embeds the exact round-two summary', summary['round2'] == s)
    check('ledger disposition counts agree with summary', dict(collections.Counter(r['decision'] for r in ledger)) == s['decisions'])
    check('every ledger difference has a classification and explanation', all(
        r['note'].strip() and (r['decision'] != 'agreement' or not (
            r['raw_fields'] or r['formula_fields'] or r['page_error'] or r['R_error'])) for r in ledger))
    check('ledger candidate pages agree with summary', sorted({r['page'] for r in ledger if r['decision'] == 'page defect'}) == s['candidate_pages'])
    check('ledger input hashes and classes are well formed', all(
        re.fullmatch(r'[0-9a-f]{64}', r['input_sha256']) and r['classes']
        and len(r['classes']) == len(set(r['classes']))
        and set(r['classes']) <= set(summary['classes']) and type(r['numeric']) is bool for r in ledger))
    check('round-two before counts equal preserved first-round after counts', s['before_by_class'] == base['summary']['after_by_class'])
    check('combined counts and candidate totals',
          summary['new_page_class_cells'] == summary['after_total'] - summary['before_total']
          and summary['all_generic_comparison_records'] == summary['generic_comparison_records'] + len(ledger)
          and summary['candidate_defects'] == summary['first_round_candidate_defects'] + len(s['candidate_pages'])
          and summary['candidate_pages'] == summary['first_round_candidate_pages'] + s['candidate_pages'])
    bypage = collections.defaultdict(list)
    for row in ledger:
        bypage[row['page']].append(row)
    for c in summary['classes']:
        expected_after = s['before_by_class'][c] + sum(
            base['states'][p][c+'_after'] == 'not established'
            and any(c in r['classes'] for r in bypage[p]) for p in s['selected_pages'])
        check(c+' coverage increment derived from ledger', s['after_by_class'][c] == expected_after == summary['after_by_class'][c])
        check(c+' CSV round-two states derived from ledger', all(
            r[c+'_round2'] == ('numeric comparison' if any(x['numeric'] for x in bypage[r['page']] if c in x['classes'])
            else 'attempt / refusal / oracle unavailable' if any(c in x['classes'] for x in bypage[r['page']]) else 'not run') for r in rows))
        for dest, src in [('fresh_attempted_by_class', 'attempted_by_class'), ('fresh_numeric_by_class', 'numeric_by_class')]:
            check(c+' combined '+dest, summary[dest][c] == base['summary'][dest][c] + s[src][c])
    for total, field in [('attempted_total', 'attempted_by_class'), ('numeric_total', 'numeric_by_class'), ('after_total', 'after_by_class')]:
        check('round-two '+total+' sum', s[total] == sum(s[field].values()))
    for total, field in [('fresh_attempted_total', 'fresh_attempted_by_class'), ('fresh_numeric_total', 'fresh_numeric_by_class')]:
        check('combined '+total+' sum', summary[total] == sum(summary[field].values()))
    check('CSV per-page record counts agree with ledger', all(int(r['fresh_records']) == len(bypage[r['page']]) for r in rows if r['page'] in s['selected_pages']))
    coverage = (d/'COVERAGE.md').read_text(encoding='utf-8')
    differences = (d/'DIFFERENCES.md').read_text(encoding='utf-8')
    for c in summary['classes']:
        expected = '| '+c+' | '+' | '.join(str(s[k][c]) for k in ['before_by_class', 'after_by_class', 'attempted_by_class', 'numeric_by_class'])+' |'
        check(c+' COVERAGE table matches summary', expected in coverage)
    check('COVERAGE headline matches ledger and summary',
          f"**{s['page_count']} pages; {len(ledger)} deterministic engine/R configurations." in coverage
          and f"Fresh attempts: {s['attempted_total']} cells; finite paired comparisons: {s['numeric_total']}." in coverage)
    check('DIFFERENCES headline matches ledger', f"{len(ledger)} configurations across {s['page_count']} pages. Dispositions: "+', '.join(f'{k}: {v}' for k,v in s['decisions'].items())+'.' in differences)
    inventory = read_table(d/'inventory.json')
    catalog = read_table(d/'source-catalog.json')
    check('inventory page set matches CSV', len(inventory) == len(rows) and {r['page'] for r in inventory} == {r['page'] for r in rows})
    check('source catalogue unique paths and valid sizes', len({r['path'] for r in catalog}) == len(catalog)
          and all(type(r['size_bytes']) is int and r['size_bytes'] >= 0 for r in catalog))
    check('all small audit files below 300 KB', all(p.stat().st_size < 300000 for p in d.rglob('*')
          if p.is_file() and '__pycache__' not in p.parts and p.name not in ['coverage.csv', 'source-catalog.json']
          and not (p.parent == d/'runs' and p.suffix in ['.json', '.jsonl']) and p.name != 'evidence.json'))


def check_render(d, check):
    # The builder is a pure function of these committed inputs. Never rewrite the
    # user's checkout while verifying, and never read or mutate an external raw root.
    from build_report import main
    names = ['COVERAGE.md', 'DIFFERENCES.md', 'coverage.csv', 'summary.json']
    inputs = names + ['coverage-round1.md', 'differences-round1.md', 'round1-baseline.json', 'round2-summary.json', 'round2-ledger.jsonl']
    # Git may check the reports out with Windows line endings; only the content is compared.
    lf = lambda path: path.read_bytes().replace(b'\r\n', b'\n')
    before = {name: lf(d/name) for name in names}
    with tempfile.TemporaryDirectory(prefix='r-coverage-reports-') as tmp:
        output = Path(tmp)
        for name in inputs:
            shutil.copyfile(d/name, output/name)
        for _ in range(2):
            main(output)
            check('report builder is byte-identical to committed reports', all(lf(output/name) == data for name, data in before.items()))
