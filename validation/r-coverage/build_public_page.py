"""Project the five committed coverage files into the offline public page.

No execution of statistical engines, network, git, clock, or raw run artifacts.
build_payload is pure; the CLI only reads sources and replaces the JSON island.
"""
from __future__ import annotations

import argparse
from collections import Counter
import csv
import io
import json
from pathlib import Path
import re

SOURCES = ('inventory.json', 'coverage.csv', 'round2-ledger.jsonl',
           'DIFFERENCES.md', 'summary.json')
ISLAND = re.compile(r'(<script id="coverage-data" type="application/json">).*?(</script>)', re.S)


def require(condition, message):
    if not condition:
        raise ValueError(message)


# Folders that pages.yml leaves out of the public site. The records keep them; the page does not list them.
UNPUBLISHED = re.compile(r'(^|/)(tests|docs|scripts|node_modules|_archive|archive|dev|Submission|e156-submission|backup_[^/]*)(/|$)')
# Helpers that appear in R reference files but are not what a tool is compared with.
R_HELPERS = ('base', 'tools', 'utils', 'jsonlite', 'remotes', 'digest', 'dplyr', 'stats', 'metadat')


def r_references(text):
    """R packages and functions named in the inventoried reference files, without helpers and placeholders."""
    names = []
    for item in text.split('; '):
        name = item.replace(' (function: inspect source)', '').strip()
        if name and name.split('::')[0] not in R_HELPERS and name not in names:
            names.append(name)
    return [n for n in names if '::' in n or not any(m.startswith(n + '::') for m in names)]


def candidate_sections(markdown):
    matches = list(re.finditer(r'^#{2,3} (D\d{2}) [—-] ([\w-]+)[^\n]*\n', markdown, re.M))
    result = {}
    for match in matches:
        tail = markdown[match.end():]
        body = re.split(r'^#{2,3} ', tail, maxsplit=1, flags=re.M)[0].strip()
        result[match[2]] = (match[1], body)
    return result


def first_round_evidence(identifier, body):
    """Extract verbatim input/output passages, never re-evaluate recorded maths."""
    paragraphs = body.split('\n\n')
    if identifier == 'D01':
        values = paragraphs[1].split(' The independently evaluated stable formula gives ')
        return {'input': paragraphs[0], 'page_value': values[0],
                'r_value': 'Raw R values not recorded in this section.',
                'formula_value': values[1]}
    if identifier == 'D02':
        return {'input': re.search(r'```csv\n(.*?)\n```', body, re.S)[1],
                'page_value': re.search(r'Page: (.*?) Stable R/formula:', body)[1],
                'r_value': re.search(r'Stable R/formula: ([^\n]+)', body)[1],
                'note': 'The source labels these as stable R/formula, not default R.'}
    if identifier == 'D03':
        return {'input': paragraphs[0],
                'page_value': re.search(r'The page throws `([^`]+)`', body)[1],
                'r_value': re.search(r'Independent R evaluation gives ([^\n]+?)\. The current', body)[1],
                'note': 'R values are interval bounds; the page refused before returning the pool.'}
    if identifier in ('D04', 'D05'):
        table = '\n'.join(line for line in body.splitlines() if line.startswith('|'))
        if identifier == 'D04':
            exact = paragraphs[0].split('Two studies: ', 1)[1]
        else:
            exact = next(p for p in paragraphs if p.startswith('With one large study'))
        return {'input': exact, 'value_table': table,
                'note': ('Default R and the independent calculation are kept separate.' if identifier == 'D04'
                         else paragraphs[0])}
    raise ValueError(f'Unknown first-round candidate {identifier}')


def build_payload(sources):
    inventory = json.loads(sources['inventory.json'])
    summary = json.loads(sources['summary.json'])
    rows = list(csv.DictReader(io.StringIO(sources['coverage.csv'])))
    ledger = [json.loads(line) for line in sources['round2-ledger.jsonl'].splitlines() if line.strip()]
    sections = candidate_sections(sources['DIFFERENCES.md'])
    inventory_pages = [dict(zip(inventory['columns'], row))['page'] for row in inventory['rows']]
    pages = [row['page'] for row in rows]
    require(len(set(pages)) == len(pages) == summary['pages_mapped'], 'Duplicate or missing coverage pages')
    require(set(pages) == set(inventory_pages), 'Inventory/coverage page mismatch')
    require(all(r['page'] in pages for r in ledger), 'Unknown ledger page')
    require(len(ledger) == summary['round2']['records'], 'Ledger configuration count drift')
    require(dict(Counter(r['decision'] for r in ledger)) == summary['round2']['decisions'], 'Ledger disposition drift')
    require(sum(int(r['fresh_records']) for r in rows) == summary['all_generic_comparison_records'], 'Configuration total drift')
    require(set(sections) == set(summary['candidate_pages']), 'Candidate page drift')
    require(len(sections) == summary['candidate_defects'], 'Candidate total drift')
    require(sum(summary['comparison_statuses'].values()) == summary['generic_comparison_records'], 'Round-one count drift')
    require(summary['generic_comparison_records'] + len(ledger) == summary['all_generic_comparison_records'], 'Round totals drift')
    for cls in summary['classes']:
        require(sum(row[cls + '_after'] != 'not established' for row in rows) == summary['after_by_class'][cls], 'Class total drift: ' + cls)
    require(sum(summary['after_by_class'].values()) == summary['after_total'], 'Page/class total drift')

    tools = []
    for row in sorted(rows, key=lambda x: x['page'].casefold()):
        page = row['page']
        records = [r for r in ledger if r['page'] == page]
        configurations = int(row['fresh_records'])
        historical = int(row['input_records'])
        require(not records or len(records) == configurations, 'Per-page ledger count drift: ' + page)
        no_oracle = row['oracles'] in ('none located', 'not identified; inspect evidence', '')
        references = [] if no_oracle else r_references(row['oracles'])
        reference_files = int(row['reference_files'] or 0)
        compared = bool(configurations or historical)
        decisions = dict(sorted(Counter(r['decision'] for r in records).items()))
        agreements = decisions.get('agreement', 0) if records else (None if compared else 0)
        tolerances = sorted({r['note'] for r in records if r['decision'] == 'agreement'})
        classes = [c for c in summary['classes'] if row[c + '_after'] != 'not established']
        attempted = [c for c in summary['classes'] if row[c + '_fresh'].startswith('recorded')
                     or row[c + '_round2'] != 'not run']
        defects = []
        if page in sections:
            identifier, body = sections[page]
            fixed = re.search(r'(?:Repaired|Fixed)[^\n]*?#(\d+)', body, re.I)
            defect = {'id': identifier, 'status': 'fixed in PR #' + fixed[1] if fixed else 'open'}
            if identifier in ('D01', 'D02', 'D03', 'D04', 'D05'):
                defect.update(first_round_evidence(identifier, body))
            else:
                vectors = re.search(r'y=\[[^\]]+\], v=\[[^\]]+\]', body)
                defect['input'] = vectors[0] if vectors else None
                defect['cases'] = [{k: r[k] for k in ('case', 'method', 'classes', 'input_sha256',
                                    'page_values', 'R_values', 'formula', 'page_error', 'R_error', 'note')}
                                   for r in records if r['decision'] == 'page defect']
            defects.append(defect)
        # "Not run" is about these two rounds only. Many tools have their own R checks in the repository, which this
        # audit did not rerun; saying that they were never checked would be false.
        state = ('candidate differences' if defects else 'agreement recorded' if agreements
                 else 'other recorded outcomes' if records else 'agreement count not recorded' if compared
                 else 'not run here; has R reference files' if reference_files or references
                 else 'no R comparison found')
        tools.append({'page': page, 'entry': row['entry'], 'status': state,
                      'published': not UNPUBLISHED.search(page),
                      'compared_with': sorted({r['oracle'] for r in records}),
                      'references': references, 'reference_files': reference_files,
                      'configurations': configurations, 'historical_inputs': historical,
                      'agreements': agreements, 'agreement_scope': 'round 2' if records else None,
                      'tolerances': tolerances, 'decisions': decisions,
                      'classes': classes, 'attempted_classes': attempted,
                      'not_covered_classes': [c for c in summary['classes'] if c not in classes],
                      'scope': row['fresh_engine_scope'], 'historical_scope': row['historical_inputs'],
                      'limits': row['historical_limits'], 'defects': defects})
    # Only an explicit regeneration field is a date: package release dates and
    # dates embedded in evidence filenames are not audit/regeneration dates.
    date = summary.get('last_regenerated') or summary.get('generated_at')
    if date is not None:
        require(bool(re.fullmatch(r'\d{4}-\d{2}-\d{2}(?:T[^\s]+)?', date)), 'Invalid regeneration date')
    return {'sources': list(SOURCES), 'last_regenerated': date,
            'audited_commits': [summary['head'], summary['round2']['audited_commit']],
            'totals': {k: summary[k] for k in ('pages_mapped', 'before_total', 'after_total',
                       'new_page_class_cells', 'fresh_attempted_total', 'fresh_numeric_total',
                       'generic_comparison_records', 'joint_call_records', 'all_generic_comparison_records',
                       'candidate_defects', 'comparison_statuses')},
            'round2': {k: summary['round2'][k] for k in ('page_count', 'records', 'decisions')},
            'tools': tools}


def serialize(payload):
    return json.dumps(payload, ensure_ascii=False, separators=(',', ':'), allow_nan=False).replace('<', '\\u003c')


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--source-dir', type=Path, default=Path(__file__).resolve().parent)
    parser.add_argument('--page', type=Path, default=Path(__file__).resolve().parents[2] / 'checked-against-r/index.html')
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument('--check', action='store_true')
    mode.add_argument('--json', action='store_true')
    args = parser.parse_args()
    blob = serialize(build_payload({name: (args.source_dir / name).read_text(encoding='utf-8') for name in SOURCES}))
    if args.json:
        print(blob)
        return
    html = args.page.read_text(encoding='utf-8')
    require(len(ISLAND.findall(html)) == 1, 'Expected exactly one coverage JSON island')
    updated = ISLAND.sub(lambda m: m[1] + blob + m[2], html)
    if args.check:
        require(updated == html, 'Public blob is stale: run validation/r-coverage/build_public_page.py')
        print('Public coverage blob is up to date.')
    else:
        args.page.write_text(updated, encoding='utf-8', newline='\n')


if __name__ == '__main__':
    import sys
    sys.stdout.reconfigure(encoding='utf-8')
    main()
