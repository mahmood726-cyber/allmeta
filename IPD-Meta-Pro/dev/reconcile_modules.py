"""Rewrite dev/modules from the shipped ipd-meta-pro.html so that `build.py build` reproduces it exactly.

The shipped page is the source of truth (it has been edited directly; see PR notes). This maps each
<script> block and each standalone HTML block of the page onto a module file, in page order, and
writes the manifest. Run `python dev/build.py verify` afterwards: it must print "in sync".

Mapping is by page order. Names of existing modules are kept; blocks that had no module get a new one.
"""
import json
import re
from pathlib import Path

ROOT = Path(__file__).parent.parent
HTML = ROOT / 'ipd-meta-pro.html'
MODS = ROOT / 'dev' / 'modules'

# script blocks in page order -> module file
SCRIPT_NAMES = [
    '02_00_upper-tail.js', '02_00_vendor_xlsx.js', '02_00_vendor_jspdf.js', '02_01_math-utils.js',
    '02_02_advanced-features.js', '02_03_collaboration.js', '02_04_undo-manager.js', '02_05_help-system.js',
    '02_06_stats.js', '02_07_confidence-utils.js', '02_08_meta-analysis.js', '02_09_survival-analysis.js',
    '02_10_seeded-rng.js', '02_11_bayesian-mcmc.js', '02_12_publication-bias.js', '02_13_plot-defaults.js',
    '02_14_plots.js', '02_15_data-paginator.js', '02_16_example-datasets.js', '02_17_run-analysis.js',
    '02_18_network-meta-analysis.js', '02_19_service-worker.js', '02_20_virtual-scroller.js',
    '02_21_benchmark-datasets.js', '02_21a_embedded-validation-manifest.js', '02_21b_webr-validation.js',
    '02_22_beyond-r40.js', '02_22a_method-confidence-ui.js', '02_22b_ipd-integrity-gate.js', '02_23_truthcert.js',
    '02_25_one-stage-glmm.js', '02_26_treatment-interactions.js', '02_27_frailty-survival.js',
    '02_28_joint-models.js', '02_29_dose-response-ipd.js', '02_30_bayesian-enhanced.js', '02_31_ipd-imputation.js',
    'export_schema_module.js', '02_24_runtime-ready.js',
    '02_32_ipd-diagnostic-rendering.js', '02_33_tested-clustering.js', '02_34_secondary-plot-adapters.js',
]
# standalone HTML blocks between scripts, in page order
HTML_NAMES = ['03_body_html.html', '03a_body_html.html', '03b_body_html.html']


def main():
    html = HTML.read_text(encoding='utf-8').replace('\r\n', '\n')
    parts = re.split(r'(<script(?:\s[^>]*)?>.*?</script>)', html, flags=re.S)
    order, attrs, files = [], {}, {}
    si = hi = 0
    for i, part in enumerate(parts):
        if part.startswith('<script'):
            mt = re.match(r'<script(\s[^>]*)?>(.*)</script>$', part, re.S)
            name = SCRIPT_NAMES[si]; si += 1
            if mt.group(1):
                attrs[name] = mt.group(1)
            files[name] = mt.group(2); order.append(name)
        elif i == 0:
            idx = html.index('<body>') + len('<body>')
            head, rest = parts[0][:idx], parts[0][idx:]
            assert rest.startswith('\n') and rest.endswith('\n'), 'body block must be newline-bounded'
            files['00_head.html'] = head; files['01_body_html.html'] = rest[1:-1]
            order += ['00_head.html', '01_body_html.html']
        elif i == len(parts) - 1:
            assert part.startswith('\n'); tail = part[1:]
        elif part == '\n':
            continue
        else:
            assert part.startswith('\n') and part.endswith('\n'), repr(part[:30])
            name = HTML_NAMES[hi]; hi += 1
            files[name] = part[1:-1]; order.append(name)
    assert si == len(SCRIPT_NAMES) and hi == len(HTML_NAMES), (si, hi)
    # page order interleaves html blocks with scripts exactly as found
    for f in MODS.iterdir():
        if f.name != 'manifest.json' and f.name not in files and f.suffix in ('.js', '.html'):
            print('orphan module (not in the page):', f.name)
    for name, content in files.items():
        (MODS / name).write_text(content, encoding='utf-8', newline='\n')
    manifest = {'order': order, 'tail': tail}
    if attrs:
        manifest['script_attrs'] = attrs
    (MODS / 'manifest.json').write_text(json.dumps(manifest, indent=2), encoding='utf-8', newline='\n')
    print(f'wrote {len(files)} modules, {len(attrs)} with script attributes')


if __name__ == '__main__':
    main()
