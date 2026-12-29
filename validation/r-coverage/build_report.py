"""Render reviewed historical prose and deterministic new-round evidence.

First-round second-check prose is versioned as report input. It must not be
reconstructed from the older generator, which lost D01/D05 and provenance edits.
No git HEAD or local line-ending state is substituted into historical evidence.
"""
from pathlib import Path

D = Path(__file__).resolve().parent


def main(report_dir=D):
    D = Path(report_dir)
    for name in ('COVERAGE', 'DIFFERENCES'):
        text = (D/(name.lower()+'-round1.md')).read_text(encoding='utf-8')
        (D/(name+'.md')).write_text(text, encoding='utf-8', newline='\n')
    if (D/'round2-summary.json').exists():
        from round2_report import render
        render(D)
    print('Rendered reviewed first-round reports' +
          (' + round two' if (D/'round2-summary.json').exists() else ''))


if __name__ == '__main__':
    main()
