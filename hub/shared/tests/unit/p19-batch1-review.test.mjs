// P19 parity batch 1, review fixes (lane p19fix). (1) A failed fit must not leave the previous run's table headers
// (level label, z/p columns) above empty tables: clearResults restores the page's static default headers.
// (2) README "Statistical scope" must describe what the page does at zero residual df and with a preset tau.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../../../../component-nma/index.html', import.meta.url), 'utf8');
const readme = readFileSync(new URL('../../../../component-nma/README.md', import.meta.url), 'utf8');
const staticHead = id => html.match(new RegExp(`<tr id="${id}">(.*?)</tr>`))[1];

function page() {
  const s = html.indexOf('    // Cycle 7.1'), e = html.indexOf('    document.getElementById("src").addEventListener');
  assert.ok(s >= 0 && e > s, 'page wiring extraction markers');
  const stub = () => ({ value: '', innerHTML: '', textContent: '', checked: false, hidden: false, children: [],
    setAttribute() {}, replaceChildren() { this.children = []; }, appendChild(c) { this.children.push(c); } });
  const els = new Map();
  const document = { getElementById: id => { if (!els.has(id)) els.set(id, stub()); return els.get(id); }, createElement: stub };
  const window = {};
  vm.runInContext(html.slice(s, e), vm.createContext({ document, window }));
  document.getElementById('inactive').value = 'control';
  return { document, window, set: (id, v) => Object.assign(document.getElementById(id), v) };
}
const GOOD = 'a | control | -2 | .1\nb | control | 1 | .2\na+b | control | 3 | .3\na | b | 2 | .15\nb | control | -.5 | .25';

test('static default headers are the origin/main markup', () => {
  assert.equal(staticHead('comp-head'), '<th>Component</th><th>Effect</th><th>SE</th><th>95% CI</th>');
  assert.equal(staticHead('int-head'), '<th>Intervention</th><th>Effect</th><th>95% CI</th>');
});

for (const [what, bad, controls] of [
  ['too few contrasts', 'a | control | -2 | .1', {}],
  ['non-identifiable design', 'a+b | control | -2 | .1\na+b | control | -1 | .2', {}],
  ['invalid confidence level', GOOD, { level: { value: '1.5' } }],
  ['invalid preset tau', GOOD, { 'tau-preset': { value: '-1' } }],
]) {
  test(`failed fit (${what}) restores default headers after a 90%/z/p run`, () => {
    const p = page();
    p.set('level', { value: '0.9' }); p.set('show-tests', { checked: true });
    p.window.__almCnmaLoad(GOOD);
    assert.ok(p.window._almLastCnma(), 'first fit succeeds');
    assert.match(p.document.getElementById('comp-head').innerHTML, /90% CI.*<th>z<\/th><th>p<\/th>/);
    p.set('level', { value: '0.9' });
    for (const [id, v] of Object.entries(controls)) p.set(id, v);
    p.window.__almCnmaLoad(bad);
    assert.equal(p.window._almLastCnma(), null, 'fit refused');
    assert.equal(p.document.getElementById('comp-body').innerHTML, '');
    assert.equal(p.document.getElementById('comp-head').innerHTML, staticHead('comp-head'));
    assert.equal(p.document.getElementById('int-head').innerHTML, staticHead('int-head'));
  });
}

test('README statistical scope matches zero-df and preset-tau behaviour', () => {
  const scope = readme.slice(readme.indexOf('## Statistical scope'));
  assert.ok(!/Zero residual df gives null tau2\s+and sampling-variance effect intervals/.test(scope), 'outdated sentence removed');
  const flat = scope.replace(/\s+/g, ' ');
  assert.ok(flat.includes('With zero residual df, Q is 0 and its p-value and I-squared are null (heterogeneity is not estimable).'), flat);
  assert.ok(flat.includes('Without a preset, tau and tau2 are then null and the intervals use sampling variances;'), flat);
  assert.ok(flat.includes('with a preset tau, tau is the preset value and tau2 its square, as in netmeta, and the random-effects weights use it.'), flat);
  // the page does what the README says
  const sat = 'a | control | 0.3 | 0.1\nb | control | -0.2 | 0.2';
  const p = page(); p.window.__almCnmaLoad(sat);
  const r0 = JSON.parse(JSON.stringify(p.window._almLastCnma()));
  assert.deepEqual([r0.df, r0.Q, r0.pval_Q, r0.I2, r0.tau, r0.tau2], [0, 0, null, null, null, null]);
  assert.equal(r0.components.a.se, 0.1);
  const q = page(); q.set('tau-preset', { value: '0.5' }); q.window.__almCnmaLoad(sat);
  const r1 = JSON.parse(JSON.stringify(q.window._almLastCnma()));
  assert.deepEqual([r1.df, r1.pval_Q, r1.I2, r1.tau, r1.tau2], [0, null, null, 0.5, 0.25]);
  assert.ok(Math.abs(r1.components.a.se - Math.sqrt(0.01 + 0.25)) < 1e-12, 'preset tau enters the weights');
});
