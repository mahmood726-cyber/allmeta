// Lane mpl (metaplus 1.0-10 audit, 24 Dec 2026): the mixture engines of nma-dose-response-app share the fault class
// found in metaplus's mixture start values (an EM step that does not update, fixed start values in absolute units).
//   window.MixtureModelSubgroup.identifySubgroups: the BIC that chooses the number of components is computed from
//     responsibilities that sum to 1 for every study, so it is nParams * log(n) for any data and 1 component always
//     wins; tau is fixed at 0.1 and the component means start at (i + 0.5) / k, in the units of the effects, so
//     effects x 100 or + 50 give NaN and then "Cannot read properties of null".
//   window.LatentClassMetaAnalysis.fit: the same fixed start (class means inside 0..1, tau 0.1): effects + 50 give
//     NaN means and class -1 for every study.
//   The "Detect Classes" button (index.html id runLatentClassMA) has no handler: app.js looks for id runLatentClass.
// Neither engine is reachable from an enabled control today (runMixtureSubgroup is refused as unvalidated), so no
// page number changes; the two classes are exported on window. No R reference exists for either class.
// These tests FAIL on main. Decision needed: remove the two classes and the dead button, or repair them.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const src = readFileSync(new URL('nma-dose-response-app/app.js', root), 'utf8');
function classSource(name) {
  const i = src.indexOf(`class ${name} {`); assert.ok(i >= 0, `${name} not found`);
  let d = 0, j = src.indexOf('{', i);
  for (; j < src.length; j++) { if (src[j] === '{') d++; else if (src[j] === '}' && --d === 0) break; }
  return src.slice(i, j + 1);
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
