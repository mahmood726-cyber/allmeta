"""What is re-run in R, per page. outputs: globs (repo-relative) of the files the R script writes; the committed copies are
compared with the fresh ones. tests: the page's own tests, run after the files were replaced by the fresh ones.
A difference listed in EXPLAINED (regex on file path + field path) is counted as explained; add nothing here without the cause."""
U = 'hub/shared/tests/unit'
RS = ['Rscript', '--vanilla']
def unit(id_, pages, script, tests, env=None, stdout=True, args=None, timeout=3000, pin=False):
    d = dict(id=id_, pin=pin, pages=pages, cwd=U, cmd=RS + [script + '.R'] + (args or []), outputs=[U + '/' + script + '.json'], tests=tests, timeout=timeout)
    if stdout: d['stdout'] = script + '.json'
    if env: d['env'] = env
    return d
ENTRIES = [
    unit('benford-screen', ['benford-screen'], 'benford-screen-r-validation', [['node', U + '/benford-screen-r-validation.test.mjs']]),
    unit('inspect-sr', ['inspect-sr'], 'inspect-sr-r-validation', [['node', U + '/inspect-sr-r-validation.test.mjs']]),
    unit('living-meta', ['living-meta'], 'living-meta-r-validation', [['node', U + '/living-meta-r-validation.test.mjs']], pin=True),
    unit('living-meta-corpus', ['living-meta'], 'living-meta-real-corpus-r-validation', [['node', U + '/living-meta-real-corpus.test.mjs']], pin=True),
    unit('registry-pubbias', ['registry-pubbias'], 'registry-pubbias-r-validation', [['node', U + '/registry-pubbias-r-validation.test.mjs']]),
    unit('grade-sof', ['grade-sof'], 'grade-sof-r-validation', [['node', U + '/grade-sof-r-validation.test.mjs']]),
    unit('umbrella-overlap', ['umbrella-overlap'], 'umbrella-overlap-r-validation',
         [['node', U + '/umbrella-overlap-r-validation.test.mjs', 'umbrella-overlap/tests/r-full-matrix-and-top-order.test.cjs'], ['py', 'umbrella-overlap/tests/test_umbrella_r.py']]),
    unit('benefit-risk-smaa', ['benefit-risk'], 'benefit-risk-smaa-r-validation',
         [['node', U + '/benefit-risk-smaa-r-validation.test.mjs'], ['py', 'benefit-risk/tests/test_r_verify.py']]),
    unit('truthcert1-engine', ['Truthcert1'], 'truthcert1-r-validation', [['node', U + '/truthcert1-r-validation.test.mjs']], pin=True),
    unit('truthcert1-panels', ['Truthcert1'], 'truthcert1-panels-r-validation', [['node', U + '/truthcert1-panels-r-validation.test.mjs']]),
    unit('truthcert1-bootstrap', ['Truthcert1'], 'truthcert1-bootstrap-r-validation', [], pin=True),
    unit('analyse-my-data', ['analyse-my-data', 'review-dashboard'], 'analyse-my-data-r-validation', [['node', U + '/analyse-my-data-r-validation.test.mjs']], pin=True),
    unit('analyse-moderators', ['analyse-my-data'], 'analyse-moderators-r-validation', [], stdout=False, args=['analyse-moderators-r-validation.json'], pin=True),
    dict(id='voe-unit', pages=['vibration-of-effects'], cwd='.', cmd=RS + [U + '/vibration-of-effects-r-validation.R'], stdout=U + '/vibration-of-effects-r-validation.json',
         outputs=[U + '/vibration-of-effects-r-validation.json'], tests=[['node', U + '/vibration-of-effects-r-validation.test.mjs']], timeout=5400),
    dict(id='voe-oracle', pages=['vibration-of-effects'], cwd='vibration-of-effects/tests', cmd=RS + ['oracle.R', 'fixtures/oracle.json'],
         outputs=['vibration-of-effects/tests/fixtures/oracle.json'], legs=['A'], tests=[['node', 'vibration-of-effects/tests/parity.test.cjs', 'vibration-of-effects/tests/beats-r-k1-refusal.test.cjs',
         'vibration-of-effects/tests/beats-r-rp-definitions.test.cjs', 'vibration-of-effects/tests/beats-r-tau2-convergence.test.cjs', 'vibration-of-effects/tests/codex-r2-blockers.test.cjs']], timeout=5400),
    dict(id='spec-collapse-oracle', pages=['spec-collapse'], legs=['A'], cwd='spec-collapse/tests',
         cmd=[RS + ['parity-oracle.R', 'fixtures/parity'], RS + ['parity-b2-oracle.R', 'fixtures/parity-b2'], RS + ['parity-b3-oracle.R', 'fixtures/parity-b3']],
         outputs=['spec-collapse/tests/fixtures/parity/*', 'spec-collapse/tests/fixtures/parity-b2/*', 'spec-collapse/tests/fixtures/parity-b3/*'],
         tests=[['node', 'spec-collapse/tests/parity-b2-hksj.test.cjs', 'spec-collapse/tests/parity-b2-level.test.cjs', 'spec-collapse/tests/parity-b2-subset.test.cjs',
                 'spec-collapse/tests/parity-b2-tau.test.cjs', 'spec-collapse/tests/parity-b2-variance.test.cjs', 'spec-collapse/tests/parity-b3.test.cjs',
                 'spec-collapse/tests/forest.test.cjs', 'spec-collapse/tests/funnel.test.cjs', 'spec-collapse/tests/leave-one-out.test.cjs', 'spec-collapse/tests/cumulative.test.cjs',
                 'spec-collapse/tests/R1.test.cjs', 'spec-collapse/tests/L21.test.cjs'], ['py', 'spec-collapse/tests/test_r_verify.py']]),
    dict(id='cinema', pages=['cinema'], legs=['A'], cwd='cinema/validate', cmd=RS + ['cinema-reference.R'], outputs=['cinema/validate/cinema-reference.tsv', 'cinema/validate/cinema-input.tsv'],
         tests=[['node', U + '/b10-cinema-data-r.test.mjs']]),
    dict(id='personalised-te', pages=['personalised-te'], legs=['A'], cwd='.', cmd=RS + ['personalised-te/tests/fixtures/b2_pi_reference.R'],
         outputs=['personalised-te/tests/fixtures/b2_pi_reference.json'], tests=[['node', U + '/b2-personalised-te.test.mjs', U + '/b2-personalised-te-inputs.test.mjs']]),
    dict(id='truthcert1-tests', pages=['Truthcert1'], cwd='Truthcert1/tests', cmd=[RS + ['--no-environ', 'engine_reference.R'], RS + ['--no-environ', 'i2ci_reference.R'], RS + ['--no-environ', 'quantile_reference.R']],
         outputs=['Truthcert1/tests/engine_r460.json', 'Truthcert1/tests/i2ci_r460.json', 'Truthcert1/tests/quantile_r460.json'], tests=[['py', 'Truthcert1/tests/test_quantiles.py', 'Truthcert1/tests/test_upper_tail.py']]),
    dict(id='paper-b1', pages=['paper-interactive/b1-rosiglitazone'], cwd='paper-interactive/b1-rosiglitazone/validate', cmd=RS + ['rcheck.R'], stdout='r-reference-output.txt',
         outputs=['paper-interactive/b1-rosiglitazone/validate/r-reference-output.txt'], tests=[['script', 'python3', '-I', 'paper-interactive/b1-rosiglitazone/validate/compare.py']]),
    dict(id='ipd-p60', pages=['IPD-Meta-Pro'], cwd='.', cmd=None, outputs=[], tests=[['script', 'node', 'IPD-Meta-Pro/dev/tests/p60_webr_reference_scenarios.test.cjs']]),
    dict(id='ipd-fxc', pages=['IPD-Meta-Pro'], cwd='.', cmd=RS + [U + '/fxc-ipd-reference.R'], outputs=[U + '/fxc-ipd-reference.json'], tests=[['node', U + '/fxc-ipd-regressions.test.mjs']]),
]
ENTRIES += [
    dict(id='dosehtml', pages=['dosehtml'], cwd='dosehtml/tests',
         cmd=[['>pi_in.json', 'node', 'pi_harness.cjs'], RS + ['--no-environ', 'pi_reference.R', 'pi_in.json', 'pi_r460.json'],
              ['>hk_in.json', 'node', 'hksj_harness.cjs'], RS + ['--no-environ', 'hksj_reference.R', 'hk_in.json', 'hksj_r460.json'],
              ['>q_in.json', 'node', 'q_standard_harness.cjs'], RS + ['--no-environ', 'q_standard_reference.R', 'q_in.json', 'q_standard_r460.json'],
              RS + ['--no-environ', 'upper_tail_reference.R']],
         outputs=['dosehtml/tests/pi_r460.json', 'dosehtml/tests/hksj_r460.json', 'dosehtml/tests/q_standard_r460.json', 'dosehtml/tests/upper_tail_r460.json'],
         tests=[['py', 'dosehtml/tests/test_hksj.py', 'dosehtml/tests/test_prediction_interval.py', 'dosehtml/tests/test_q_standard.py', 'dosehtml/tests/test_upper_tail.py', 'dosehtml/tests/test_dosefix.py']]),
    dict(id='evidenceos', pages=['evidenceos'], cwd='.', cmd=RS + ['evidenceos/tests/r-validation.R'], stdout='evidenceos/tests/r-validation.json',
         outputs=['evidenceos/tests/r-validation.json'], tests=[['py', 'evidenceos/tests/test_r_validation.py']]),
]
# (regex on 'file path + field path', cause). A difference matching one is counted as explained; nothing is listed without a cause.
EXPLAINED = [
    (r'living-meta-r-validation\.json/cases\[(22|91|114|137)\]/(egger|trimfill)',
     'the four data sets whose effects are all identical (one distinct yi): zero residual, so the Egger t and p and the trim-and-fill result are rounding noise in R, '
     'and differ between platforms; the page returns no test / k0 = 0 for them and its test does not compare them'),
    (r'living-meta-real-corpus-r-validation\.json/cases\[19\]/(y|v)$',
     'dat.spooner2002 of the metadat package comes in a different row order than in the committed run (same 16 values, checked as a permutation); the pooled results do not depend on row order'),
    (r'living-meta-r-validation\.json/cases\[163\]/(y|v)$',
     'case 163 is one of the published metadat data sets of the reference (ids 160 and up); same values in a different row order; the pooled results do not depend on row order'),
    (r'truthcert1-r-validation\.json/cases\[5\]/RR/mr/R2',
     'R2 = 100 * (tau2_0 - tau2_1) / tau2_0 with tau2_1 about 3% of tau2_0: a 4e-5 relative change follows from the 1e-5 tau2 convergence threshold of rma()'),
    (r'truthcert1-bootstrap-r-validation\.json/cases\[3\]/(bca|z0)',
     'the committed file was written with boot 1.3-32, the runner has boot 1.3-31 (the version is printed in the file); BCa limits change by 6e-4 of their value'),
]
