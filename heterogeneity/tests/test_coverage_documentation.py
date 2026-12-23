"""Keep the documented export coverage tied to the browser checks actually present."""
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]


def test_readme_lists_actual_export_pixel_checks_and_limitations():
    suite = (ROOT / 'hub/shared/tests/heterogeneity-e2e.spec.mjs').read_text(encoding='utf-8')
    readme = (ROOT / 'heterogeneity/README.md').read_text(encoding='utf-8')
    checks = re.findall(
        r"assertPlotContent\(page, \w+, '(\w+)', Math.round\((\d+) / 25.4 \* (\d+)\)",
        suite,
    )
    assert checks, 'Expected export pixel comparisons in the browser suite'
    for fmt, width, dpi in checks:
        assert f'| {fmt.upper()} | {width} | {dpi} |' in readme
    assert 'not the full format × width × resolution matrix' in readme


def test_readme_discloses_shared_infrastructure_in_reviewed_pr():
    readme = (ROOT / 'heterogeneity/README.md').read_text(encoding='utf-8')
    for name in [
        'hub/shared/tests/plot-export-reader.mjs',
        'hub/shared/tests/plot-export-pillow.py',
        'hub/shared/tests/requirements-plot-content.txt',
        '.github/workflows/b3-three-browsers.yml',
        '.github/workflows/heterogeneity-integrity.yml',
        '.github/workflows/unwired-tests.yml',
    ]:
        assert (ROOT / name).is_file()
        assert name in readme
