// heterogeneity/het-convert-panel.js against R: heterometa 0.5 higgins() and the formulas of Higgins & Thompson (2002)
// written out in base R (heterogeneity/validate/het-convert-reference.R, .json).
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const H = require(join(root, 'heterogeneity', 'het-convert-panel.js'));
const ref = JSON.parse(readFileSync(join(root, 'heterogeneity', 'validate', 'het-convert-reference.json'), 'utf8'));
const nn = (x) => (x === 'NaN' || x === null ? NaN : x === 'Inf' ? Infinity : x === '-Inf' ? -Infinity : x);
const rel = (a, b) => { a = nn(a); b = nn(b); if (a === b || (Number.isNaN(a) && Number.isNaN(b))) return 0; return Math.abs(a - b) / Math.max(Math.abs(a), Math.abs(b), 1e-300); };
const MAP = { Q: 'Q', p: 'p', H: 'H', 'H.ll': 'Hlower', 'H.ul': 'Hupper', I2: 'I2', 'I2.ll': 'I2lower', 'I2.ul': 'I2upper' };
const args = (a) => ({ k: a.k, level: a.conflevel / 100, Q: a.Q, I2: a.I2, p: a.pval });

test('reference: 1,082 higgins() calls from heterometa 0.5 (from Q, from I2, from p; 2 to 200 studies; 90, 95, 99 percent)', () => {
  assert.equal(ref.calls.length, 1082); assert.equal(ref.quirks.length, 18); assert.match(ref.provenance.versions.heterometa, /^0\.5/);
  assert.equal(ref.calls.filter((c) => c.args.Q !== undefined).length, 422); assert.equal(ref.calls.filter((c) => c.args.I2 !== undefined).length, 300); assert.equal(ref.calls.filter((c) => c.args.pval !== undefined).length, 360);
  assert.ok(ref.calls.every((c) => c.r && !c.error));
});

test('Q, p, H, I2 and all four limits equal higgins() and the written-out formulas in every call', () => {
  let worst = 0, worstP = 0, na = 0;
  for (const c of ref.calls) {
    const r = H.convert(args(c.args));
    for (const [theirs, mine] of Object.entries(MAP)) for (const src of [c.r, c.own]) {
      const d = rel(r[mine], src[theirs]); if (theirs === 'p') worstP = Math.max(worstP, d); else worst = Math.max(worst, d);
      assert.ok(d < 1e-9, `${JSON.stringify(c.args)} ${theirs}: ${r[mine]} vs ${src[theirs]}`);
    }
    if (Number.isNaN(r.Hlower)) { na++; assert.equal(c.args.k, 2); assert.equal(c.r['H.ll'], null); assert.match(r.notes.join(' '), /no standard error/); }
    assert.equal(r.rule, r.Q > c.args.k ? 'Q > k' : 'Q <= k');
  }
  assert.ok(worst < 2e-12, String(worst)); assert.ok(worstP < 1e-10, String(worstP)); assert.ok(na > 20, String(na));
});

test('the five meta-analyses of Higgins and Thompson (2002), as listed in ?higgins', () => {
  const ex = ref.calls.filter((c) => c.example); assert.equal(ex.length, 5);
  const shown = ex.map((c) => { const r = H.convert(args(c.args)); return [r.H.toFixed(2), r.Hlower.toFixed(2), r.Hupper.toFixed(2), Math.round(100 * r.I2), Math.round(100 * r.I2lower), Math.round(100 * r.I2upper)].join(' '); });
  // ?higgins quotes the paper's second row as H 1.19 (1, 1.64), I2 20 (0, 65) and remarks that 20 is probably a misprint for 29;
  // the formula, in R and here, gives an upper limit of 1.69 for H, which is the value that matches the 65.
  assert.deepEqual(shown, ['1.00 1.00 1.34 0 0 45', '1.19 1.00 1.69 29 0 65', '2.13 1.71 2.64 78 66 86', '2.63 1.90 3.65 86 72 92', '8.07 6.08 10.72 98 97 99']);
});

test('the three routes agree: I2 and the p-value of a Q lead back to the same Q, H and interval', () => {
  for (const [Q, k] of [[152.233, 13], [30, 10], [12.5, 8], [81.5, 19], [3.2, 2], [400, 200]]) {
    const a = H.convert({ Q, k }), b = H.convert({ I2: 100 * a.I2, k }), c = H.convert({ p: a.p, k });
    assert.ok(rel(b.Q, a.Q) < 1e-12 && rel(c.Q, a.Q) < 1e-9, `${Q} ${k}: ${b.Q} ${c.Q}`); assert.ok(rel(c.Hupper, a.Hupper) < 1e-9 && rel(b.I2lower, a.I2lower) < 1e-10);
  }
  // chi-square quantile against R's qchisq, down to p = 1e-300
  for (const c of ref.calls.filter((q) => q.Qfromp !== undefined)) assert.ok(rel(H._qchisqUpper(c.args.pval, c.args.k - 1), c.Qfromp) < 1e-11, JSON.stringify(c.args));
  assert.ok(Math.abs(H._qnorm(0.975) - 1.959963984540054) < 1e-15); const far = ref.calls.find((c) => c.args.Q === 152.233 && c.args.k === 13 && c.args.conflevel === 95);
  assert.ok(far.own.p < 1e-25 && rel(H._pchisqUpper(152.233, 12), far.own.p) < 1e-11);
});

test('how higgins() reads unusual arguments, pinned from R; the page is unambiguous instead', () => {
  const q = (a) => ref.quirks.find((c) => JSON.stringify(c.args) === JSON.stringify(a));
  // an I2 of 1 or less is read as a proportion: 0.5 means 50%, and 1 fails
  assert.ok(Math.abs(q({ I2: 0.5, k: 10 }).r.I2 - 0.5) < 1e-12); assert.equal(q({ I2: 1, k: 10 }).r.I2, null);
  assert.ok(Math.abs(H.convert({ I2: 0.5, k: 10 }).I2 - 0.005) < 1e-15); assert.ok(Math.abs(H.convert({ I2: 1, k: 10 }).I2 - 0.01) < 1e-15);
  // ... but in a vector with a value above 1 the same 0.5 is read as 0.5%
  assert.ok(Math.abs(ref.vector['I2.out'][0] - 0.005) < 1e-12 && Math.abs(ref.vector['I2.out'][1] - 0.5) < 1e-12);
  // conflevel = 0.95 is read as alpha = 0.95: a 5% interval, no message
  const narrow = q({ I2: 50, k: 10, conflevel: 0.95 }), usual = q({ I2: 50, k: 10, conflevel: 0.05 });
  assert.equal(narrow.warnings, undefined); assert.ok(narrow.r['H.ul'] - narrow.r['H.ll'] < 0.04); assert.ok(usual.r['H.ul'] > 2);
  const mine = H.convert({ I2: 50, k: 10, level: 0.95 }); assert.ok(rel(mine.Hupper, usual.r['H.ul']) < 1e-12 && rel(mine.Hlower, usual.r['H.ll']) < 1e-12);
  // I2 = 100 and p = 0: R returns NA or NaN; the page refuses with the reason
  assert.equal(q({ I2: 100, k: 10 }).r.H, null); assert.equal(q({ pval: 0, k: 5 }).r['H.ll'], 'NaN');
  assert.throws(() => H.convert({ I2: 100, k: 10 }), (e) => e.refusal === true && /infinite Q/.test(e.message));
  assert.throws(() => H.convert({ p: 0, k: 5 }), (e) => e.refusal === true && /infinite Q/.test(e.message));
  // a missing k is not caught by higgins() (its check assigns with ">-"): it stops with an unrelated error
  assert.match(q({ Q: 30 }).error, /differing number of rows/);
  // a number of studies that is not whole is accepted by R
  assert.equal(q({ Q: 30, k: 10.5 }).r.df, 9.5); assert.throws(() => H.convert({ Q: 30, k: 10.5 }), (e) => e.refusal === true);
});

test('bad input is refused with a reason; notes explain I2 = 0 and Q below its degrees of freedom; R call carries the options', () => {
  for (const o of [{ Q: 5 }, { Q: 5, k: 1 }, { Q: -1, k: 5 }, { Q: Infinity, k: 5 }, { I2: 120, k: 5 }, { I2: -5, k: 5 }, { p: 1.2, k: 5 }, { p: -0.1, k: 5 }, { k: 5 }, { Q: 5, I2: 10, k: 5 }, { Q: NaN, k: 5 }, { Q: 5, k: 5, level: 1 }, { Q: '5', k: 5 }])
    assert.throws(() => H.convert(o), (e) => e.refusal === true, JSON.stringify(o));
  assert.match(H.convert({ I2: 0, k: 10 }).notes.join(' '), /only says that Q was at most 9/);
  const low = H.convert({ Q: 3, k: 10 }); assert.equal(low.H, 1); assert.equal(low.I2, 0); assert.match(low.notes.join(' '), /below its degrees of freedom/);
  assert.match(low.notes.join(' '), /τ² cannot be recovered/);
  assert.match(H.rCall({ Q: 152.233, k: 13 }), /higgins\(Q = 152\.233, k = 13\)/);
  assert.match(H.rCall({ I2: 0.5, k: 13, level: 0.9 }), /higgins\(Q = 12\.0603015075376\d*, k = 13, conflevel = 90\)[\s\S]*reads an I2 of 1 or less as a proportion/);
  assert.match(H.rCall({ p: 0.001, k: 7, level: 0.99 }), /higgins\(pval = 0\.001, k = 7, conflevel = 99\)/);
});

test('rCall: an I2 of 1% or less is sent to higgins() as the Q it implies, because higgins() would read it as a proportion', () => {
  const k = 10, I2 = 0.8, Q = (k - 1) / (1 - I2 / 100);
  const code = H.rCall({ I2, k });
  assert.ok(!/higgins\(I2/.test(code), code);
  assert.match(code, /higgins\(Q = /);
  const q = Number(code.match(/higgins\(Q = ([0-9.e+-]+)/)[1]);
  assert.ok(Math.abs(q - Q) / Q < 1e-15, `${q} vs ${Q}`);
  assert.match(code, /I2 of 0\.8%/);
  // larger I2 values keep the plain I2 form
  assert.match(H.rCall({ I2: 40, k }), /higgins\(I2 = 40, k = 10\)/);
});

test('a p-value just below 1 gives the Q of the lower tail, not a quarter of it', () => {
  const eps = 1 - 0.9999999999999999;                       // 1.1102230246251565e-16, exact
  const r = H.convert({ p: 0.9999999999999999, k: 2 });     // df = 1: P(chi-square(1) <= q) = erf(sqrt(q / 2)) = 2 sqrt(q / (2 pi)) for small q
  const expected = Math.PI * eps * eps / 2;
  assert.ok(Math.abs(r.Q - expected) / expected < 1e-6, `${r.Q} vs ${expected}`);
  const r3 = H.convert({ p: 0.9999999999999999, k: 3 });    // df = 2: P(chi-square(2) <= q) = 1 - exp(-q/2) = q/2
  assert.ok(Math.abs(r3.Q - 2 * eps) / (2 * eps) < 1e-6, `${r3.Q}`);
});
