"""Offline XML/coordinate checks and Chromium text measurements; no requests."""
import argparse
import os
import json
import math
from pathlib import Path
from lxml import etree
from playwright.sync_api import sync_playwright

parser = argparse.ArgumentParser()
parser.add_argument('--artifacts', type=Path, default=Path('.codex-scratch/hammock-adversarial'))
parser.add_argument('--browser-executable', type=Path)
args = parser.parse_args()
ROOT = args.artifacts.resolve()
NS = {'s': 'http://www.w3.org/2000/svg'}
stats = dict(svgs=0, polygons=0, bars=0, ports=0, highlighted=0)
palette = ['#0072B2', '#D55E00', '#009E73', '#CC79A7', '#E69F00', '#56B4E9', '#F0E442', '#000000']
for path in ROOT.glob('*.svg'):
    svg = path.read_text(encoding='utf-8')
    assert not any(v in svg for v in ('NaN', 'undefined', 'null', 'Infinity')), path
    root = etree.fromstring(svg.encode())
    assert root.tag == '{http://www.w3.org/2000/svg}svg'
    assert not root.xpath('.//s:script', namespaces=NS)
    meta = json.loads(path.with_suffix('.json').read_text(encoding='utf-8'))
    a, variant = meta['analysis'], meta['variant']
    height = float(root.get('data-plot-height'))
    selected = []
    if meta['highlight'] == 'frequency':
        selected = [(f'H{i + 1}', h) for i, h in enumerate(a['hierarchyFreq'][:a['topHierarchies']])]
    elif meta['highlight'] == 'metrics':
        selected = [(h['label'], h) for h in a['metricHierarchies'] if h['hierarchy'] and h['count']]
    highlights = {}
    groups = {}
    for p in root.xpath('.//s:polygon', namespaces=NS):
        pts = [tuple(map(float, pair.split(','))) for pair in p.get('points').split()]
        (x0, y0), (x1, y1), (x2, y2), (x3, y3) = pts
        # Distance from the lower-left vertex to the opposite long edge.
        width = abs((x1-x0)*(y3-y0) - (y1-y0)*(x3-x0)) / math.hypot(x1-x0, y1-y0)
        ax, fr, to = (int(p.get(k)) for k in ('data-axis', 'data-from', 'data-to'))
        prob = float(p.get('data-probability'))
        assert math.isclose(width, prob * height, abs_tol=1e-9), (path, width, prob)
        groups[ax, fr, to] = groups.get((ax, fr, to), 0) + prob
        if 'highlighted' in p.get('class'):
            stats['highlighted'] += 1
            label = p.get('data-label')
            index, hierarchy = next((i, h) for i, (name, h) in enumerate(selected) if name == label)
            expected = hierarchy['count'] / a['sampleCount']
            assert math.isclose(width, expected * height, abs_tol=1e-9)
            assert p.get('fill') == palette[index]
            sequence = hierarchy.get('categoryIds') or [a['treatments'].index(name) for name in hierarchy['hierarchy']]
            if variant == 'rank':
                assert (fr, to) == (sequence[ax], sequence[ax + 1])
            else:
                assert (fr, to) == (sequence.index(ax), sequence.index(ax + 1))
            highlights[label] = highlights.get(label, 0) + 1
            title = p.find('s:title', NS).text
            assert '%' in title
        stats['polygons'] += 1
    joint = a['jointRank' if variant == 'rank' else 'jointTreat']
    for ax, mat in enumerate(joint):
        for fr, row in enumerate(mat):
            for to, prob in enumerate(row):
                assert math.isclose(groups.get((ax, fr, to), 0), prob, abs_tol=1e-12)
    port_intervals = {}
    for rect in root.xpath('.//s:rect', namespaces=NS):
        cls = rect.get('class')
        assert math.isclose(float(rect.get('height')), float(rect.get('data-probability')) * height, abs_tol=1e-9)
        if cls == 'bar':
            ax, c = int(rect.getparent().get('data-axis')), int(rect.get('data-category'))
            prob = a['marginals'][c][ax] if variant == 'rank' else a['marginals'][ax][c]
            assert math.isclose(float(rect.get('height')), prob * height, abs_tol=1e-9)
            stats['bars'] += 1
        else:
            key = (int(rect.get('data-axis')), rect.get('data-side'), int(rect.get('data-category')))
            port_intervals.setdefault(key, []).append((float(rect.get('y')), float(rect.get('height'))))
            stats['ports'] += 1
    for intervals in port_intervals.values():
        intervals.sort()
        for (y, h), (ny, _) in zip(intervals, intervals[1:]):
            assert math.isclose(y + h, ny, abs_tol=1e-9)
    for rect in root.xpath('.//s:rect[@class="bar"]', namespaces=NS):
        ax, c = int(rect.getparent().get('data-axis')), int(rect.get('data-category'))
        for side in ['in', 'out']:
            if side == 'in' and ax == 0 or side == 'out' and ax == a['axisCount'] - 1:
                continue
            intervals = port_intervals[ax, side, c]
            assert math.isclose(intervals[0][0], float(rect.get('y')), abs_tol=1e-9)
            assert math.isclose(sum(h for _, h in intervals), float(rect.get('height')), abs_tol=1e-9)
    assert all(highlights[name] == a['axisCount'] - 1 for name, _ in selected)
    path_labels = root.xpath('.//s:text[@class="path-label"]', namespaces=NS)
    assert len(path_labels) == sum(highlights.values())
    assert all('%' in label.text for label in path_labels)
    assert len(root.xpath('.//s:text[@class="hierarchy-label"]', namespaces=NS)) == len(selected)
    assert root.xpath('.//s:text[@class="geometry-note"]', namespaces=NS)
    assert 'right angles' in root.find('s:desc', NS).text
    stats['svgs'] += 1

report = {'geometry': stats, 'browser': []}
with sync_playwright() as p:
    candidates = [args.browser_executable] if args.browser_executable else [
        Path(os.environ.get('PROGRAMFILES', ''))/'Google/Chrome/Application/chrome.exe',
        Path(os.environ.get('PROGRAMFILES(X86)', ''))/'Microsoft/Edge/Application/msedge.exe',
        Path(p.chromium.executable_path)]
    executable = next((candidate for candidate in candidates if candidate and candidate.is_file()), None)
    if executable is None:
        raise SystemExit('SKIP: no installed Chromium browser; no download attempted')
    browser = p.chromium.launch(executable_path=str(executable), headless=True,
                               args=['--disable-background-networking', '--disable-component-update', '--no-first-run'])
    context = browser.new_context(offline=True, viewport={'width': 1600, 'height': 1100}, device_scale_factor=1)
    requests = []
    context.route('**/*', lambda route: (requests.append(route.request.url), route.abort()))
    page = context.new_page()
    report['browserVersion'] = browser.version
    for path in sorted(ROOT.glob('*.svg')):
        svg = path.read_text(encoding='utf-8')
        page.set_content('<!doctype html><meta charset="utf-8"><style>body{margin:0;background:white}svg{width:max-content;max-width:none}</style>' + svg)
        result = page.evaluate('''() => {
          const svg = document.querySelector('svg'), v = svg.viewBox.baseVal;
          svg.style.width = v.width + 'px'; svg.style.height = v.height + 'px';
          const invalidXML = new DOMParser().parseFromString(svg.outerHTML, 'image/svg+xml').querySelector('parsererror');
          const texts = [...svg.querySelectorAll('text')].map(e => {const b=e.getBBox();return {text:e.textContent,cls:e.getAttribute('class')||'axis-or-note',x:b.x,y:b.y,w:b.width,h:b.height};});
          const clipped = texts.filter(b => b.x < v.x - .1 || b.y < v.y - .1 || b.x+b.w > v.x+v.width+.1 || b.y+b.h > v.y+v.height+.1);
          const collisions = [];
          for(let i=0;i<texts.length;i++) for(let j=i+1;j<texts.length;j++) {
            const a=texts[i],b=texts[j];
            if(a.x < b.x+b.w && a.x+a.w > b.x && a.y < b.y+b.h && a.y+a.h > b.y) collisions.push([a,b]);
          }
          return {invalidXML:!!invalidXML, clipped, collisions, textCount:texts.length, width:v.width,height:v.height, desc:svg.querySelector('desc').textContent};
        }''')
        assert not result['invalidXML'], path
        result['file'] = path.name
        report['browser'].append(result)
        if path.stem in ['twelve-lower-rank-frequency', 'twelve-lower-treatment-metrics', 'two-one-tied-rank-frequency']:
            page.screenshot(path=str(path.with_suffix('.png')), full_page=True)
            if path.stem.startswith('twelve-'):
                # A native-resolution first-axis view as well as the wide overview.
                page.screenshot(path=str(path.with_name(path.stem + '-detail.png')))
    report['requests'] = requests
    browser.close()
assert not requests
(ROOT / 'browser-report.json').write_text(json.dumps(report, indent=2), encoding='utf-8')
print(json.dumps({'geometry':stats, 'browserCases':len(report['browser']), 'clippedCases':sum(bool(r['clipped']) for r in report['browser']), 'collisionCases':sum(bool(r['collisions']) for r in report['browser']), 'requests':len(requests)}))
for r in report['browser']:
    if r['clipped'] or r['collisions']:
        print(r['file'], 'clipped',len(r['clipped']), 'collisions',len(r['collisions']))

assert report['browser'], 'No rendered fixtures found'
assert not any(r['clipped'] or r['collisions'] for r in report['browser']), 'SVG text clipping/overlap; inspect browser-report.json'
