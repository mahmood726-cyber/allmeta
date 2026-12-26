import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { page } from './p17-review-harness.mjs';
const require = createRequire(import.meta.url);
const D = require('../../../../correlation-ma/dep-core.js');
const M = require('../../../../correlation-ma/mod-core.js');
const studies = [.1,.2,.15,.25].map((r,i) => ({label:`e${i}`,r,n:50+10*i,study:i<2?'one':'other'}));
const data = studies.map(s => `${s.label},${s.r},${s.n}`).join('\n');
const ids = name => studies.map((s,i) => `${s.label},${i<2?name:'other'}`).join('\n');

for (const name of ['toString', 'constructor', 'hasOwnProperty', '__proto__']) {
  test(`dependent engine treats ${name} as a study ID`, () => {
    const reference = D.analyse(studies);
    const fit = D.analyse(studies.map(s => ({...s,study:s.study==='one'?name:s.study})));
    assert.equal(fit.clusters, 2);
    assert.equal(fit.se, reference.se);
    assert.equal(fit.mu, reference.mu);
    assert.deepEqual(fit.perStudy, [{study:name,count:2},{study:'other',count:2}]);
  });
  test(`dependent panel replaces a previous result when the study ID becomes ${name}`, () => {
    const p = page(); p.input('f-data', data); p.input('alm-dep-ids', ids('one'));
    assert.ok(p.window._almCorrDep());
    p.input('alm-dep-ids', ids(name));
    assert.equal(p.window._almCorrDep().studies[0].study, name);
    assert.match(p.node('alm-dep-out').innerHTML, /k = 4 correlations from 2 studies/);
  });
  test(`moderator and dependent matching accept the unique label ${name}`, () => {
    const p = page(), labelled = studies.map((s,i) => ({...s,label:i===0?name:s.label}));
    p.input('f-data', labelled.map(s => `${s.label},${s.r},${s.n}`).join('\n'));
    p.input('alm-mod-vals', labelled.map((s,i) => `${s.label},${i+1}`).join('\n'));
    assert.ok(p.window._almCorrMod(), p.node('alm-mod-notice').innerHTML);
    p.input('alm-dep-ids', labelled.map(s => `${s.label},${s.study}`).join('\n'));
    assert.ok(p.window._almCorrDep(), p.node('alm-dep-notice').innerHTML);
  });
}

test('prototype-named labels remain own map entries and duplicates are rejected', () => {
  for (const parse of [D.parseStudyIds, M.parseModerator]) {
    const parsed = parse('__proto__, A\n__proto__, B\ntoString, C');
    assert.equal(Object.hasOwn(parsed.map, '__proto__'), true);
    assert.equal(parsed.map.__proto__, 'A');
    assert.equal(parsed.rejected.length, 1);
    assert.match(parsed.rejected[0].reason, /already given on line 1/);
  }
});

test('a dependent fit exception clears the previous display and export state', () => {
  const p = page(); p.input('f-data', data); p.input('alm-dep-ids', ids('one'));
  assert.ok(p.window._almCorrDep());
  p.window.AlmCorrDep.analyse = () => { throw new Error('fit failed <unsafe>'); };
  assert.doesNotThrow(() => p.input('alm-dep-ids', ids('two')));
  assert.equal(p.window._almCorrDep(), null);
  assert.doesNotMatch(p.node('alm-dep-out').innerHTML, /pooled r/);
  assert.match(p.node('alm-dep-out').innerHTML, /fit failed &lt;unsafe&gt;/);
  assert.deepEqual(Object.keys(p.exports.get('correlation-ma-dependent').getResults()), []);
});
