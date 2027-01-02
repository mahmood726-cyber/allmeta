"""RoBMA: no private normal / gamma approximations, and no second copy of the model-fitting code (lane pwbias; TSA/BIC fix).

History: the worker source (a string handed to new Blob in runRoBMA) defined pnorm by Abramowitz-Stegun 7.1.26
(relative error 5e-5), an Acklam qnorm and a Lanczos lgamma, and nothing in it called them. The live R comparison then
showed the worker was a second, simplified copy of the seven-model comparison (selection model = 0.7 x RE estimate with a
fixed likelihood penalty, REML tau2 in an ML BIC, PET/PEESE centred on unweighted means), so its numbers disagreed with
robustBayesianMA. runRoBMA now calls robustBayesianMA on the main thread; this test keeps the original guarantee (no private
pnorm/qnorm/lgamma, no A-S constant) for the whole function and pins that no worker copy comes back.
"""
import re
from pathlib import Path

BUNDLE = Path(__file__).resolve().parent.parent / 'TruthCert-PairwisePro-v1.0-bundle.html'
APP = Path(__file__).resolve().parent.parent / 'app.js'


def run_robma_source(text):
    a = text.index('function runRoBMA()')
    b = text.index('function runSimplifiedMA()', a)
    return text[a:b]


def test_robma_has_no_private_approximations_and_no_worker_copy():
    for path in (BUNDLE, APP):
        src = run_robma_source(path.read_text(encoding='utf-8'))
        assert 'robustBayesianMA(' in src, path.name
        for name in ('pnorm', 'qnorm', 'lgamma'):
            assert not re.search(r'function\s+' + name + r'\s*\(', src), name + ' defined in runRoBMA'
            assert not re.search(r'\b' + name + r'\s*\(', src), name + ' called in runRoBMA'
        assert '0.3275911' not in src  # the A-S 7.1.26 constant
        assert 'new Blob' not in src and 'new Worker' not in src and 'robustBayesianMAWorker' not in src, path.name
    html = BUNDLE.read_text(encoding='utf-8')
    assert 'robustBayesianMAWorker' not in html
