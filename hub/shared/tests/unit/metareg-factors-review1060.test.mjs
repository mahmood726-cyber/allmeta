import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const root = new URL('../../../../', import.meta.url);
const read = path => readFileSync(new URL(path, root), 'utf8');
const E = require('../../../../meta-regression/estimator-panel.js');
const F = require('../../../../meta-regression/factor-panel.js');
const yi = [.1, .1, .5, .5, .9, .9];
const columns = (groups, name = 'group') => F.parseColumns(name + '\n' + groups.join('\n'), groups.length);
const crossed = ['a', 'b', 'c', 'a', 'b', 'c'];
const separated = ['a', 'a', 'b', 'b', 'c', 'c'];
const input = (groups = crossed) => ({ yi, vi: yi.map(() => .2 ** 2), x: null,
  columns: columns(groups), method: 'DL', test: 'knha', hypText: '', perm: null });

// Native metafor reproduction: 90 refits, six undefined QM values, 72 exceedances.
test('exact permutation omnibus p excludes undefined refit statistics', () => {
  const r = F.analyse({ ...input(), perm: { exact: true } });
  assert.equal(r.perm.iterations, 90);
  assert.equal(r.perm.failed, 0);
  assert.equal(r.perm.QMp, 72 / 84);
});

test('undefined observed statistics produce unavailable permutation p-values', () => {
  const r = F.analyse({ ...input(separated), perm: { exact: true } });
  assert.ok(Number.isNaN(r.fit.QM));
  assert.ok(Number.isNaN(r.perm.QMp));
  // A zero coefficient with a zero KH standard error has an undefined statistic.
  const zero = F.analyse({ ...input(), yi: Array(6).fill(0), columns: [], perm: { exact: true } });
  assert.ok(Number.isNaN(zero.perm.zval[0]));
  assert.ok(Number.isNaN(zero.perm.pval[0]));
});

// Execute the actual panel initialization and click handler; stub only DOM plumbing.
function panel(groups) {
  const elements = new Map();
  const get = id => {
    if (!elements.has(id)) elements.set(id, { dataset: {}, value: '', checked: false,
      innerHTML: '', textContent: '', disabled: true, listeners: {},
      classList: { add() {}, remove() {} },
      addEventListener(type, fn) { this.listeners[type] = fn; } });
    return elements.get(id);
  };
  const context = vm.createContext({ AlmMetaRegEstimators: E,
    AlmTail: require('../../../../shared/upper-tail.js'),
    document: { readyState: 'complete', getElementById: get, addEventListener() {} },
    _almLastStudies: () => yi.map((est, i) => ({ est, se: .2, v: .2 ** 2, x: i + 1 })) });
  context.window = context;
  vm.runInContext(read('meta-regression/factor-panel.js'), context);
  get('f-data').value = yi.map((y, i) => `S${i + 1},${y},0.2,${i + 1}`).join('\n');
  get('mrfac-cols').value = 'group\n' + groups.join('\n');
  get('mrfac-method').value = 'DL'; get('mrfac-test').value = 'knha';
  return { get, click: () => get('mrfac-run').listeners.click() };
}

test('zero residual KH fit renders coefficients and an unavailable categorical test', () => {
  const p = panel(separated);
  p.click();
  assert.match(p.get('mrfac-out').innerHTML, /id="mrfac-coef"/);
  assert.match(p.get('mrfac-out').innerHTML, /All coefficients \(2:3\) together: Unavailable/);
  assert.match(p.get('mrfac-status').textContent, /^Fitted:/);
  assert.equal(p.get('mrfac-csv').disabled, false);
});

test('zero residual KH fit remains exportable when categorical test df is null', () => {
  const r = F.analyse(input(separated));
  assert.equal(r.terms[0].QMdf, null);
  assert.match(F.toCSV(r), /moderator_test,group,NA,,NA,NA,NA,NA/);
});

test('documented level means scope matches single-factor-only implementation', () => {
  const r = F.analyse({ ...input(), x: [1, 2, 3, 4, 5, 6], test: 'z' });
  assert.equal(r.fit.coef.length, 4);
  assert.equal(r.means, null);
  assert.match(read('meta-regression/README.md'), /level means only for a single categorical moderator without covariates/);
  assert.doesNotMatch(read('meta-regression/README.md'), /adjusted level means/);
});

test('accepted moderator names survive execution of the exported R script', t => {
  const R = process.env.RSCRIPT || 'Rscript';
  const probe = spawnSync(R, ['--version'], { encoding: 'utf8' });
  if (probe.error?.code === 'ENOENT') { t.skip('Set RSCRIPT to a local Rscript executable'); return; }
  assert.equal(probe.status, 0, probe.stderr);
  for (const name of ['row.names', 'check.names', 'stringsAsFactors']) {
    const a = { ...input(separated), test: 'z', columns: columns(separated, name) };
    const r = F.analyse(a);
    const script = F.rScript({ ...a, sei: yi.map(() => .2), terms: r.designTerms,
      control: 'threshold = 1e-12' });
    const result = spawnSync(R, ['--vanilla', '-'], { encoding: 'utf8', input: script +
      `\nstopifnot(is.factor(dat[["${name}"]]), nrow(dat) == 6, max(abs(coef(res) - c(${r.fit.beta.join(',')}))) < 1e-8)\n` });
    assert.equal(result.status, 0, name + ': ' + result.stderr);
  }
});

test('mixed-case ordering is described as explicit levels, not locale-dependent R defaults', () => {
  const c = columns(['A', 'A', 'a', 'a']);
  const r = F.analyse({ ...input(), yi: [.1, .2, .5, .6], vi: Array(4).fill(.2 ** 2), columns: c, test: 'z' });
  assert.deepEqual(c[0].levels, ['A', 'a']);
  assert.ok(Math.abs(r.fit.beta[0] - .15) < 1e-12);
  assert.ok(Math.abs(r.fit.beta[1] - .4) < 1e-12);
  assert.match(read('meta-regression/README.md'), /R.*locale/);
  assert.match(read('meta-regression/README.md'), /explicit levels/);
  const p = panel(crossed);
  assert.match(p.get('alm-facpanel').innerHTML, /R.*locale/);
  assert.doesNotMatch(p.get('alm-facpanel').innerHTML, /as R's <code>factor\(\)<\/code> does/);
});
