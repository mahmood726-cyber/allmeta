// cross-design: a header that names the third column as a standard error must not have the SEs used as variances.
// Runs the shipped page (cross-design/index.html) through its own textarea and Run button in the page-vm helper.
import test from 'node:test';
import assert from 'node:assert/strict';
import { loadPage, text } from './helpers/page-vm.mjs';

const ROWS = [['RCT 1', -0.35, 0.020, 'rct'], ['RCT 2', -0.28, 0.025, 'rct'], ['RCT 3', -0.41, 0.018, 'rct'],
  ['Obs A', -0.55, 0.014, 'obs'], ['Obs B', -0.60, 0.010, 'obs'], ['Obs C', -0.48, 0.012, 'obs']];
const body = sq => ROWS.map(([l, y, v, d]) => `${l}, ${y}, ${sq ? Math.sqrt(v) : v}, ${d}`).join('\n');
function run(src) {
  const p = loadPage('cross-design/index.html', { shared: ['shared/ma-core.js', 'shared/cross-design.js'] });
  p.el('src').value = src;
  p.fire('btn-run');
  return { table: text(p.el('qs:#results tbody').innerHTML), r: p.el('r-script').textContent };
}
const numbers = t => (t.replace(/Line \d+ names.*$/s, '').match(/-?\d+\.\d+/g) || []).slice(0, 12).join(' ');

for (const name of ['se', 'sei', 'seTE', 'SE', 'std.err', 'stderr', 'se_logOR']) {
  test(`header "label, yi, ${name}, design": the column is read as SE (same results as the variances), and the page says so`, () => {
    const asVar = run(body(false));
    const asSe = run(`label, yi, ${name}, design\n` + body(true));
    assert.equal(numbers(asSe.table), numbers(asVar.table));
    assert.match(asSe.table, /read as standard errors and squared to variances/);
  });
}

test('the R script of an SE-header input carries variances', () => {
  const asSe = run('label, yi, se, design\n' + body(true));
  const vi = asSe.r.match(/vi <- c\(([^)]*)\)/)[1].split(',').map(Number);
  ROWS.forEach(([, , v], i) => assert.ok(Math.abs(vi[i] - v) < 1e-12, `vi[${i}] = ${vi[i]}, expected ${v}`));
});

test('a variance header, or no header, is read as before, without the SE note', () => {
  const plain = run(body(false));
  for (const h of ['label, yi, vi, design', 'study, TE, var, design', 'label, yi, variance, design']) {
    const r = run(h + '\n' + body(false));
    assert.equal(numbers(r.table), numbers(plain.table), h);
    assert.doesNotMatch(r.table, /read as standard errors/);
  }
  assert.doesNotMatch(plain.table, /read as standard errors/);
});

// Second check (26 Dec 2026): a squared SE is a variance. Reading "se_squared" as an SE squared it a second time.
for (const h of ['label, yi, se_squared, design', 'label, yi, SE_sq, design', 'label, yi, se2, design',
  // the squared mark inside the name, not only at its end
  'label,y_o1,se_squared_o1,design', 'label, logOR, SE_sq_logOR, design', 'label, y1, se_sq1, design', 'label, yi, squared_se, design', 'label, yi, SE^2, design']) {
  test(`header "${h}": already a variance, so it is not squared again`, () => {
    const r = run(h + '\n' + body(false));
    assert.equal(numbers(r.table), numbers(run(body(false)).table));
    assert.doesNotMatch(r.table, /read as standard errors/);
  });
}

for (const h of ['label, logOR, selogOR, design', 'label, logOR, SE(logOR), design', 'label, logRR, SE (log RR), design', 'label, y2, se2, design', 'label, y_o1, se_o1, design']) {
  test(`header "${h}": the column is read as SE`, () => {
    const r = run(h + '\n' + body(true));
    assert.equal(numbers(r.table), numbers(run(body(false)).table));
    assert.match(r.table, /read as standard errors and squared to variances/);
  });
}

test('se_squared_o1 with variance 0.04: SE 0.1 and an interval that includes zero (it was SE 0.02, 0.061 to 0.139)', () => {
  const t = run('label,y_o1,se_squared_o1,design\nA,0.1,0.04,rct\nB,0.1,0.04,rct\nC,0.1,0.04,obs\nD,0.1,0.04,obs').table;
  assert.match(t, /-0\.096/); assert.match(t, /0\.296/); assert.doesNotMatch(t, /0\.061/);
});
