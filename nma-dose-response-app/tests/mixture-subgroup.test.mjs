// Lane mpl (metaplus 1.0-10 audit, 24 Dec 2026): the mixture engines of nma-dose-response-app share the fault class
// found in metaplus's mixture start values (an EM step that does not update, fixed start values in absolute units).
//   window.MixtureModelSubgroup.identifySubgroups: the BIC that chooses the number of components is computed from
//     responsibilities that sum to 1 for every study, so it is nParams * log(n) for any data and 1 component always
//     wins; tau is fixed at 0.1 and the component means start at (i + 0.5) / k, in the units of the effects, so
//     effects x 100 or + 50 give NaN and then "Cannot read properties of null".
//   window.LatentClassMetaAnalysis.fit: the same fixed start (class means inside 0..1, tau 0.1): effects + 50 give
//     NaN means and class -1 for every study.
//   The "Detect Classes" button (index.html id runLatentClassMA) has no handler: app.js looks for id runLatentClass.
// Ported from draft #1777; these five regressions failed before the repair.
// Both UI controls remain refused. Additional checks use synthetic base-R references.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';

const root = new URL('../../', import.meta.url);
const src = readFileSync(new URL('nma-dose-response-app/app.js', root), 'utf8');
function classSource(name, source = src) {
  const i = source.indexOf(`class ${name} {`); assert.ok(i >= 0, `${name} not found`);
  let d = 0, j = source.indexOf('{', i);
  for (; j < source.length; j++) { if (source[j] === '{') d++; else if (source[j] === '}' && --d === 0) break; }
  return source.slice(i, j + 1);
}
const ctx = vm.createContext({});
vm.runInContext(`${classSource('MixtureModelSubgroup')}; this.M = MixtureModelSubgroup; ${classSource('LatentClassMetaAnalysis')}; this.L = LatentClassMetaAnalysis;`, ctx);

// two groups of five studies, 0.8 apart, each study SE 0.02
const two = [0.1, 0.12, 0.08, 0.11, 0.09, 0.9, 0.92, 0.88, 0.91, 0.89], one = [0.1, 0.12, 0.08, 0.11, 0.09, 0.1, 0.12, 0.08, 0.11, 0.09];
const v = two.map(() => 0.0004);

test('MixtureModelSubgroup: the criterion that picks the number of components depends on the data', () => {
  const a = new ctx.M().identifySubgroups(two, v), b = new ctx.M().identifySubgroups(one, v);
  assert.notEqual(a.bic, b.bic, `BIC is ${a.bic} for two separated groups and for one group (= 2 log(10))`);
});

test('MixtureModelSubgroup: two groups 40 standard errors apart are not reported as one component', () => {
  const a = new ctx.M().identifySubgroups(two, v);
  assert.ok(a.nComponents >= 2, `nComponents ${a.nComponents}, means ${Array.from(a.componentMeans)}`);
});

test('MixtureModelSubgroup: the same data in other units or shifted by a constant still give a result', () => {
  for (const [tag, e, vv] of [['x 100', two.map(x => x * 100), v.map(x => x * 1e4)], ['+ 50', two.map(x => x + 50), v]]) {
    let r = null, msg = '';
    try { r = new ctx.M().identifySubgroups(e, vv); } catch (err) { msg = err.message; }
    assert.ok(r && Array.from(r.componentMeans).every(Number.isFinite), `${tag}: ${msg || 'means not finite'}`);
  }
});

test('LatentClassMetaAnalysis: effects shifted by a constant keep their classes', () => {
  const base = new ctx.L({ nClasses: 2, nIter: 200 }).fit(two, v), moved = new ctx.L({ nClasses: 2, nIter: 200 }).fit(two.map(x => x + 50), v);
  assert.equal(Array.from(base.classAssignments).join(''), '0000011111');
  assert.equal(Array.from(moved.classAssignments).join(''), '0000011111', `class means ${Array.from(moved.classMeans)}`);
});

test('nma-dose-response-app: the "Detect Classes" button has a click handler', () => {
  const html = readFileSync(new URL('nma-dose-response-app/index.html', root), 'utf8');
  const id = /<button[^>]*id="(runLatentClass\w*)"[^>]*>Detect Classes<\/button>/.exec(html);
  assert.ok(id, 'button found');
  assert.ok(src.includes(`document.getElementById("${id[1]}")`), `index.html has id ${id[1]}; app.js binds document.getElementById("runLatentClass")`);
});

const near = (a, b, tol = 1e-6) => assert.ok(Math.abs(a - b) <= tol, `${a} vs ${b}`);

test('component selection, labels and parameters are invariant to units', () => {
  const base = new ctx.M().identifySubgroups(two, v);
  assert.equal(base.nComponents, 2);
  assert.equal(new ctx.M().identifySubgroups(one, v).nComponents, 1);
  for (const scale of [1e-8, 100, 1e8]) {
    const fit = new ctx.M().identifySubgroups(two.map(x => x * scale), v.map(x => x * scale * scale));
    assert.equal(fit.nComponents, base.nComponents);
    assert.deepEqual(Array.from(fit.subgroupAssignments), Array.from(base.subgroupAssignments));
    fit.componentMeans.forEach((mu, j) => near(mu / scale, base.componentMeans[j]));
    near(fit.componentTau / scale, base.componentTau);
    near(fit.bic - base.bic, 2 * two.length * Math.log(scale));
    const latent = new ctx.L().fit(two.map(x => x * scale), v.map(x => x * scale * scale));
    assert.equal(Array.from(latent.classAssignments).join(''), '0000011111');
  }
});

test('shared tau, precision-weighted means and likelihood agree with base R', () => {
  const rows = readFileSync(new URL('./mixture-reference.csv', import.meta.url), 'utf8').trim().split(/\r?\n/).slice(1);
  const inputs = [[two, v, 2], [[-.8, -.3, .1, .5, 1.2, 1.8], [.02, .08, .03, .2, .04, .12], 1]];
  rows.forEach((row, i) => {
    const [, m1, m2, w1, tau, ll, bic] = row.split(',');
    const [y, vi, k] = inputs[i];
    const fit = new ctx.M()._fitMixtureModel(y, vi, k);
    near(fit.means[0], +m1);
    if (k === 2) near(fit.means[1], +m2);
    near(fit.weights[0], +w1);
    near(fit.tau, +tau);
    near(fit.logLik, +ll);
    near(-2 * fit.logLik + 2 * k * Math.log(y.length), +bic);
    const latent = new ctx.L({ nClasses: k }).fit(y, vi);
    near(latent.classTau, +tau);
    near(latent.classMeans[0], +m1);
    for (const [scale, shift] of [[1e-8, 0], [100, 50], [1, 50]]) {
      const transformed = new ctx.M()._fitMixtureModel(y.map(x => x * scale + shift), vi.map(x => x * scale * scale), k);
      near(transformed.tau / scale, +tau);
      near((transformed.means[0] - shift) / scale, +m1);
      near(transformed.logLik + y.length * Math.log(scale), +ll);
    }
    // Responsibilities and assignments must describe the returned parameters.
    fit.responsibilities.forEach((r, j) => {
      near(r.reduce((a, b) => a + b, 0), 1);
      assert.equal(fit.assignments[j], r.indexOf(Math.max(...r)));
    });
  });
});

test('invalid inputs fail explicitly and constant data stay finite', () => {
  for (const [y, vi] of [[[], []], [[1], []], [[NaN], [1]], [[1], [0]], [[1], [-1]]]) {
    assert.throws(() => new ctx.M().identifySubgroups(y, vi));
    assert.throws(() => new ctx.L().fit(y, vi));
  }
  assert.throws(() => new ctx.M({ nIter: 0 }));
  assert.throws(() => new ctx.L({ nClasses: 3 }).fit([1, 2], [1, 1]));
  const fit = new ctx.M().identifySubgroups([50, 50, 50], [.01, .02, .03]);
  assert.equal(fit.nComponents, 1);
  near(fit.componentMeans[0], 50);
  near(fit.componentTau, 0);
  assert.ok(Number.isFinite(fit.bic));
});

test('page and production build keep controls refused and export the repaired engines', async () => {
  const { createRequire } = await import('node:module');
  const { loadPage } = createRequire(import.meta.url)('./p61_page.cjs');
  const { document, ctx: page } = await loadPage(fileURLToPath(new URL('../', import.meta.url)));
  const button = document.getElementById('runLatentClassMA');
  assert.equal(button.disabled, true);
  assert.match(button.title, /dependent contrasts/);
  assert.match(src, /runLatentClassMA\.addEventListener\("click", \(\) => \{\s*refuseUnvalidated\(dom.exportStatus, "runLatentClassMA"\)/);
  assert.equal(document.getElementById('runMixtureSubgroup').disabled, true);
  const expected = JSON.stringify(new page.MixtureModelSubgroup().identifySubgroups(two, v));
  const min = readFileSync(new URL('../app.min.js', import.meta.url), 'utf8');
  const hash = createHash('sha256').update(src.replace(/\r\n/g, '\n')).digest('hex');
  assert.ok(min.includes(`app.js sha256=${hash}`));
  vm.runInContext(min, page);
  assert.equal(JSON.stringify(new page.MixtureModelSubgroup().identifySubgroups(two, v)), expected);
  assert.equal(Array.from(new page.LatentClassMetaAnalysis().fit(two, v).classAssignments).join(''), '0000011111');
  const standalone = readFileSync(new URL('../nma-studio-standalone.html', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  assert.ok(standalone.includes(min.replace(/\r\n/g, '\n')));
  const submission = readFileSync(new URL('../Submission/app.js', import.meta.url), 'utf8').replace(/\r\n/g, '\n');
  for (const name of ['MixtureModelSubgroup', 'LatentClassMetaAnalysis']) {
    assert.equal(classSource(name, submission), classSource(name).replace(/\r\n/g, '\n'));
  }
});
