#!/usr/bin/env python3
"""Relabel the Pairwise Pro "Run Copas" card in the source and in each built copy.

No engine change: copasSelectionModelAdjusted() and its numbers are untouched. The card said "Copas Selection
Model"; what it runs is a grid heuristic that returns the unadjusted common-effect estimate with a widened
standard error. This script changes only labels, the note under the result and two toast messages.
Each replacement must match exactly once in a file that is expected to hold it, or the script stops.
Run from the repository root:  python3 scripts/patch_pairwiseai_copas_label.py
"""
import io, sys

NOTE = ('Heuristic sensitivity display, not a Copas selection-model fit. No selection likelihood is fitted: '
        'the value returned is the unadjusted common-effect estimate with a widened standard error, and it '
        'does not measure or test for publication bias. For the Copas model (as metasens::copas) see the '
        '<a href="../copas/index.html">Copas selection model page</a>.')

CARD = [
    ('\U0001F4CA Copas Selection Model</h3>',
     '\U0001F4CA Selection sensitivity display (heuristic, not a Copas model fit)</h3>'),
    ('<p class="card__subtitle">Best-performing bias adjustment (2024 comparative study)</p>',
     '<p class="card__subtitle" id="copasHeuristicNote">' + NOTE + '</p>'),
    ('onclick="runCopasModel()">Run Copas</button>', 'onclick="runCopasModel()">Run heuristic display</button>'),
]
ROWS = [
    ('<strong>Adjusted \u03b8:</strong>', '<strong>Heuristic \u03b8 (not Copas-adjusted):</strong>'),
    ('<strong>95% CI:</strong></td><td>[${e.ci_lower', '<strong>95% CI (widened SE):</strong></td><td>[${e.ci_lower'),
    ('<strong>Bias estimate:</strong>', '<strong>Difference from unadjusted:</strong>'),
    ('<strong>Selection params:</strong>', '<strong>Grid point chosen:</strong>'),
    ('Copas model complete', 'Heuristic display complete'),
]
INTERP = [
    ('<p style="margin-top: var(--space-2); font-style: italic;">${e.interpretation}</p>',
     '<p style="margin-top: var(--space-2);" data-copas-heuristic-note="1">' + NOTE + '</p>'),
]
TOAST_SPACED = [('showToast("Running Copas selection model...", "info")', 'showToast("Running heuristic sensitivity display...", "info")')]
TOAST_MIN = [('showToast("Running Copas selection model...","info")', 'showToast("Running heuristic sensitivity display...","info")')]

P = 'Pairwiseai/'
FILES = {
    P + 'app.js': ROWS + INTERP + TOAST_SPACED,
    P + 'app.min.js': ROWS + INTERP + TOAST_MIN,
    P + 'TruthCert-PairwisePro-v1.0-bundle.html': CARD + ROWS + INTERP + TOAST_SPACED,
    P + 'TruthCert-PairwisePro-v1.0-dist.html': CARD + ROWS + INTERP + TOAST_MIN,
    P + 'TruthCert-PairwisePro-v1.0-min.html': CARD + ROWS + INTERP + TOAST_MIN,
    P + 'TruthCert-PairwisePro-v1.0-fast.html': CARD,
    # Truthcert1's card already says "not the Copas selection model"; only its result rows still said "Adjusted".
    'Truthcert1/app.min.js': ROWS + TOAST_MIN,
}

def main():
    for path, reps in FILES.items():
        with io.open(path, encoding='utf-8', newline='') as fh:
            text = fh.read()
        for old, new in reps:
            if new in text and old not in text:
                continue                      # already applied
            n = text.count(old)
            if n != 1:
                sys.exit('%s: expected exactly one %r, found %d' % (path, old[:50], n))
            text = text.replace(old, new)
        with io.open(path, 'w', encoding='utf-8', newline='') as fh:
            fh.write(text)
        print('patched', path)

if __name__ == '__main__':
    main()
