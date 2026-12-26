// transitivity: (1) a treatment label that is also a JavaScript object property ("constructor", "__proto__") made the
// screen throw, so the page kept the PREVIOUS table; (2) a modifier with a node mean of 0 (0% diabetes in one node,
// 100% in another) was shown as "na" with no range, and the verdict still said transitivity is plausible;
// (3) a representativeness row with both values but no scale (target mean 0, no SD) was shown as "missing".
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const page = () => loadPage('transitivity/index.html', { shared: ['shared/transitivity-v1.js'], pick: s => /assessTransitivity/.test(s) });
function screen(p, transit, rep = '') { p.el('f-transit').value = transit; p.el('f-rep').value = rep; p.fire('btn-run'); return { t: text(p.el('transit-out').innerHTML), r: text(p.el('rep-out').innerHTML) }; }

for (const name of ['constructor', '__proto__', 'toString', 'hasOwnProperty'])
  test(`a node called ${name} is screened like any other label`, () => {
    const p = page();
    p.fire('btn-example');
    const plain = screen(p, 'trial,node,age\na,P,50\nb,X,70').t;
    p.fire('btn-example');
    const { t } = screen(p, `trial,node,age\na,${name},50\nb,X,70`);
    assert.equal(t, plain.replace(' P ', ` ${name} `));
  });

test('0% against 100%: the range is shown and the verdict names the modifier it could not screen', () => {
  const { t } = screen(page(), 'trial,node,% diabetes,age\na,P,0,50\nb,P,0,51\nc,X,100,50\nd,X,100,52');
  assert.match(t, /Not screened, judge from the node means: % diabetes \(range 100\)/);
  assert.match(t, /% diabetes 0\.00 100\.00 range 100\.00/);
  assert.match(t, /age 50\.50 51\.00 CV 0\.007/, 'the screened modifier is unchanged');
});

test('only unscreenable modifiers: not reported as missing data', () => {
  const p = page(), { t } = screen(p, 'trial,node,% diabetes\na,P,0\nc,X,100');
  assert.match(t, /^No modifier could be screened\. Not screened/);
  assert.doesNotMatch(t, /Not enough node-level data/);
  assert.equal(p.ctx.__almTransitivity.judgements().modifiers[0].screenNumbers.range, 100, 'the export carries the range too');
});

test('a modifier that is 0 in every node has no difference to report', () => {
  const { t } = screen(page(), 'trial,node,% diabetes,age\na,P,0,50\nb,X,0,51');
  assert.doesNotMatch(t, /Not screened/);
});

test('all modifiers screened: the verdict is the same sentence as before', () => {
  const { t } = screen(page(), 'trial,node,age\na,P,50\nb,X,51');
  assert.match(t, /^No assessed modifier varies substantially .* may still differ\)\. Modifier/);
});

test('representativeness: a given difference without a scale is shown, not called missing', () => {
  const { r } = screen(page(), '', 'change score,2,0\nage,50,51,10');
  assert.doesNotMatch(r, /missing/);
  assert.match(r, /Not assessed: change score \(difference 2\)/);
  assert.match(r, /change score 2 0 \+2\.00 \(over, no scale: add the target SD\) na/);
});
