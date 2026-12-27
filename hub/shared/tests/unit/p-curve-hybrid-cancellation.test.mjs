// p-curve page, hybrid method (AlmPuniStar.hybrid): the estimate must solve sum(q_i) = k / 2 also when one study is
// very far above the others.
//
// Class: extreme inputs (a very large z). Found while checking the page against fault classes seen in
// publication-bias R packages (puniform: precision lost in products and sums of conditional probabilities).
//
// With an original study at z = 15 and a replication near zero, q of the original is about 1e-16 at the root and q of
// the replication is 1 - 1e-16. Added as doubles the sum is exactly 1 over a whole stretch of effects (for z = 17.5:
// from 1.27 to 1.86), so a root finder on "sum(q) - k/2" stops anywhere on that stretch. The equation itself has one
// root: for two studies q_original = 1 - q_replication, and both sides are small numbers known to full relative
// accuracy (the complement of a conditional probability is P(y_cv < Y <= y) / P(Y > y_cv); of a replication, P(Y <= y)).
//
// Reference: written here, independent of the page: its own normal tail (Taylor series of erf below 2, continued
// fraction in logs above), every q above 1/2 entered as its complement, the whole numbers summed apart, bisection to
// neighbouring doubles. puniform 0.2.8 gives 0.875 for the z = 17.5 pair (its bisection stops on the same stretch).
import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const P = require(join(root, 'p-curve', 'puni-star.js'));

const LOG_SQRT_2PI = 0.5 * Math.log(2 * Math.PI);
function erfSeries(x) { let sum = 0, term = x; for (let n = 0; n < 200; n++) { sum += term / (2 * n + 1); term *= -x * x / (n + 1); if (Math.abs(term) < 1e-20 * Math.abs(sum)) break; } return 2 / Math.sqrt(Math.PI) * sum; }
function logQ(u) {                       // log P(Z > u); below -2 it is log(1 - tiny), kept as log1p(-tiny)
  if (u < -2) return Math.log1p(-Math.exp(logQ(-u)));
  if (u <= 2) return Math.log(0.5 * (1 - erfSeries(u / Math.SQRT2)));
  let f = 0; for (let n = 400; n >= 1; n--) f = n / (u + f);
  return -0.5 * u * u - LOG_SQRT_2PI - Math.log(u + f);
}
const ZCV = (() => { let lo = 1, hi = 3; for (let i = 0; i < 200; i++) { const m = 0.5 * (lo + hi); if (logQ(m) > Math.log(0.025)) lo = m; else hi = m; } return 0.5 * (lo + hi); })();
// sum(q) - target without cancellation
function excess(yi, vi, conv, mu, target) {
  let small = 0, big = 0, nBig = 0;
  yi.forEach((y, i) => {
    const s = Math.sqrt(vi[i]), u = (y - mu) / s;
    let q, c;
    if (conv[i]) { const l = logQ(u) - logQ(ZCV - mu / s); q = Math.exp(l); c = -Math.expm1(l); } else { q = Math.exp(logQ(u)); c = Math.exp(logQ(-u)); }
    if (q <= 0.5) small += q; else { big += c; nBig++; }
  });
  return (nBig - target) + small - big;
}
function exactRoot(yi, vi, conv, target) {
  const w = Math.sqrt(Math.max(...vi)), f = (m) => excess(yi, vi, conv, m, target);
  let lo = Math.min(...yi) - w, hi = Math.max(...yi) + w; while (f(lo) > 0) lo -= 4 * (hi - lo); while (f(hi) < 0) hi += 4 * (hi - lo);
  for (let i = 0; i < 300; i++) { const m = 0.5 * (lo + hi); if (f(m) > 0) hi = m; else lo = m; }
  return 0.5 * (lo + hi);
}
const rel = (a, b, floor) => Math.abs(a - b) / Math.max(floor, Math.abs(b));

test('the reference solves the equation: for two studies q(original) equals 1 - q(replication) at its root', () => {
  const mu = exactRoot([3.5, 0.1], [0.04, 0.02], [1, 0], 1);
  assert.ok(Math.abs(mu - 1.5083261119704) < 1e-12, String(mu));
  const lq = logQ((3.5 - mu) / 0.2) - logQ(ZCV - mu / 0.2), lc = logQ(-(0.1 - mu) / Math.sqrt(0.02));   // log q1 and log(1 - q2)
  assert.ok(Math.abs(lq - lc) < 1e-9, `${lq} ${lc}`);
  assert.ok(Math.abs(ZCV - 1.959963984540054) < 1e-13);
});

test('one original and one replication: the hybrid estimate is the root for an original at z = 4 up to z = 25', () => {
  const rows = [];
  for (const yo of [0.8, 1.2, 1.6, 2.0, 2.4, 3.0, 3.5, 5.0]) {
    const yi = [yo, 0.1], vi = [0.04, 0.02], conv = [1, 0], h = P.hybrid(yi, vi, conv, {}), x = exactRoot(yi, vi, conv, 1);
    rows.push({ z: yo / 0.2, page: h.hybrid.est, exact: x, rel: rel(h.hybrid.est, x, 0.2) });
  }
  assert.ok(rows.every((r) => Number.isFinite(r.rel)), JSON.stringify(rows));   // NaN never compares as worst
  const worst = rows.reduce((a, r) => (r.rel > a.rel ? r : a));
  assert.ok(worst.rel < 1e-9, `original at z = ${worst.z}: page ${worst.page}, root ${worst.exact}`);
});

test('the same with the effects mirrored (side left), four studies, and hybrid^0 / hybrid^R taking the same estimate', () => {
  const yi = [3.5, 0.1], vi = [0.04, 0.02], conv = [1, 0], x = exactRoot(yi, vi, conv, 1);
  const left = P.hybrid(yi.map((y) => -y), vi, conv, { side: 'left' });
  assert.ok(rel(left.hybrid.est, -x, 0.2) < 1e-9, `${left.hybrid.est} ${-x}`);
  const right = P.hybrid(yi, vi, conv, {});
  assert.equal(right.hybrid0.est, right.hybrid.est); assert.equal(right.hybridR.est, right.hybrid.est);
  const y4 = [3.0, 2.6, 0.1, 0.05], v4 = [0.04, 0.03, 0.02, 0.02], c4 = [1, 1, 0, 0], h4 = P.hybrid(y4, v4, c4, {}), x4 = exactRoot(y4, v4, c4, 2);
  assert.ok(rel(h4.hybrid.est, x4, 0.2) < 1e-9, `four studies: page ${h4.hybrid.est}, root ${x4}`);
});

test('the limits (targets that are not whole numbers) and ordinary data are unchanged by the cancellation-free sum', () => {
  const cv = P._cvIrwin(2);
  for (const yo of [0.8, 2.0, 3.5]) {
    const yi = [yo, 0.1], vi = [0.04, 0.02], conv = [1, 0], h = P.hybrid(yi, vi, conv, {});
    assert.ok(rel(h.hybrid.lower, exactRoot(yi, vi, conv, cv), 0.2) < 1e-11 && rel(h.hybrid.upper, exactRoot(yi, vi, conv, 2 - cv), 0.2) < 1e-11, String(yo));
    assert.ok(h.hybrid.lower < h.hybrid.est && h.hybrid.est < h.hybrid.upper);
  }
  const yi = [0.61, 0.80, 0.52, 0.95, 0.12, 0.05, 0.20], vi = [0.05, 0.09, 0.04, 0.10, 0.02, 0.03, 0.015], conv = [1, 1, 1, 1, 0, 0, 0], h = P.hybrid(yi, vi, conv, {});
  assert.ok(rel(h.hybrid.est, exactRoot(yi, vi, conv, 3.5), 0.3) < 1e-12);
});

// Log-scale root for the pairs whose tail probabilities are below the smallest double (z = 75: about 1e-415).
function logRoot(yi, vi, conv) {        // k originals and k replications: sum of the originals' q = sum of 1 - q of the replications
  const lse = (a) => { const m = Math.max(...a); return m + Math.log(a.reduce((t, x) => t + Math.exp(x - m), 0)); };
  const f = (mu) => {
    const o = [], r = [];
    yi.forEach((y, i) => { const s = Math.sqrt(vi[i]), u = (y - mu) / s; if (conv[i]) o.push(logQ(u) - logQ(ZCV - mu / s)); else r.push(logQ(-u)); });
    return lse(o) - lse(r);
  };
  let lo = Math.max(...yi.filter((_, i) => !conv[i])), hi = Math.min(...yi.filter((_, i) => conv[i]));
  for (let i = 0; i < 300; i++) { const m = 0.5 * (lo + hi); if (f(m) > 0) hi = m; else lo = m; }
  return 0.5 * (lo + hi);
}
test('an original at z = 50 to 500: the tail probabilities underflow and the estimate is still the root', () => {
  // 6.2718 for z = 75 was also found in 80-digit arithmetic; the page gave 5.8909 without a warning.
  assert.ok(Math.abs(P.hybrid([15, 0.1], [0.04, 0.02], [1, 0], {}).hybrid.est - 6.2718) < 5e-5);
  for (const [yi, vi, conv] of [
    [[10, 0.1], [0.04, 0.02], [1, 0]], [[15, 0.1], [0.04, 0.02], [1, 0]], [[40, 0.1], [0.04, 0.02], [1, 0]], [[100, 0.1], [0.04, 0.02], [1, 0]],
    [[15, 14, 0.1, 0.05], [0.04, 0.03, 0.02, 0.02], [1, 1, 0, 0]]]) {
    const est = P.hybrid(yi, vi, conv, {}).hybrid.est, x = logRoot(yi, vi, conv);
    assert.ok(rel(est, x, 0.2) < 1e-9, `${JSON.stringify(yi)}: page ${est}, root ${x}`);
  }
});
