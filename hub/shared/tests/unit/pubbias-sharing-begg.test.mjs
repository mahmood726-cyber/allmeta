import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const root = new URL('../../../../', import.meta.url);
const html = fs.readFileSync(new URL('pubbias-tests/index.html', root), 'utf8');
const engine = vm.createContext({});
vm.runInContext(html.slice(html.indexOf('    function pnorm('), html.indexOf('    // REML slope sign')), engine);
const rows = (effects) => effects.map((te, i) => ({te, se: [.1,.15,.2,.12,.3,.25][i]}));
function undefinedBegg(data) {
  const r = engine.beggMazumdar(data);
  assert.ok(Number.isNaN(r.tau));
  assert.ok(Number.isNaN(r.p));
}
test('Begg: equal nonzero effects are undefined in both row orders (defect)', () => {
  const data = rows(Array(6).fill(.2));
  undefinedBegg(data); undefinedBegg(data.reverse());
});
test('Begg: zero effects also need an undefined p-value (defect)', () => undefinedBegg(rows(Array(6).fill(0))));
test('Begg: numerically equal residuals are undefined (defect)', () => {
  undefinedBegg(rows([.2,.2+1e-15,.2,.2-1e-15,.2,.2]));
});
test('Begg: pb-tiny tied-variance reference remains unchanged (control)', () => {
  const r = engine.beggMazumdar([[.55,.08],[.48,.10],[.70,.15],[.60,.09],[.30,.07],[.75,.20],[.52,.08],[.65,.12],[.45,.17],[.58,.10]].map(([te,se])=>({te,se})));
  assert.ok(Math.abs(r.tau - .4319297483313) < 1e-9);
  assert.ok(Math.abs(r.p - .0866808449466936) < 1e-9);
});
function verdict(t) {
  const c = vm.createContext({tests:[t], body:{innerHTML:''}, fmt:String, fmtP:String, rows:[], smallK:()=>''});
  vm.runInContext(html.slice(html.indexOf('      for (var ii = 0; ii < tests.length; ii++)'), html.indexOf('      // Egger-on-binary caveat')), c);
  return c.body.innerHTML;
}
test('Begg: undefined result has no significance verdict (defect)', () => {
  const s=verdict(engine.beggMazumdar(rows(Array(6).fill(0))));
  assert.match(s, /undefined/); assert.doesNotMatch(s, /no evidence|evidence of/);
});
test('Begg: defined significant and nonsignificant verdicts (control)', () => {
  assert.match(verdict({statistic:2,p:.01}), /^(?!.*no evidence).*evidence of small-study effects/);
  assert.match(verdict({statistic:0,p:.5}), /no evidence/);
});
test('Begg: too few studies remain undefined (control)', () => undefinedBegg([{te:.2,se:.1}]));
test('Begg: numerical partial ties use the same groups for tau and p (defect)', () => {
  const data=[{te:.2,se:.1},{te:.2,se:.1},{te:.5,se:.2},{te:.7,se:.3},{te:-.2,se:.4}];
  const expected=engine.beggMazumdar(data);
  data[1].te+=1e-15;
  const actual=engine.beggMazumdar(data);
  assert.ok(Math.abs(actual.tau-expected.tau)<1e-12);
  assert.ok(Math.abs(actual.p-expected.p)<1e-12);
});

test('Begg: constant effects remain undefined with small SEs or a large offset (defect)', () => {
  for (const [effect, scale] of [[.2, 1e-4], [2e6, 1]]) {
    const data = rows(Array(6).fill(effect)).map(r => ({te:r.te, se:r.se * scale}));
    undefinedBegg(data);
    undefinedBegg(data.reverse());
  }
});

test('Begg: nonconstant effects retain their ranks when effect and SE units change (control)', () => {
  const data = rows([.55, .48, .70, .60, .30, .75]);
  const expected = engine.beggMazumdar(data);
  assert.ok(Number.isFinite(expected.tau));
  assert.ok(Number.isFinite(expected.p));
  for (const scale of [1e-4, 1e4]) {
    const actual = engine.beggMazumdar(data.map(r => ({te:r.te * scale, se:r.se * scale})));
    assert.equal(actual.tau, expected.tau);
    assert.equal(actual.p, expected.p);
  }
});
