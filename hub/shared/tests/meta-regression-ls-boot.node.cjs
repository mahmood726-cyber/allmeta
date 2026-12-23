// Bootstrap test of a scale coefficient (validation/location-scale-bootstrap/ls-boot.js) against metafor 5.2-1, R 4.6.0:
// f <- rma(y, v, scale = ~ x + w, method = "ML"); anova(f, rma(y, v, scale = ~ w, method = "ML")); anova(f, rma(y, v, scale = ~ x, method = "ML"))
const test = require('node:test'), assert = require('node:assert/strict'), path = require('node:path');
const L = require(path.join(__dirname, '../../../validation/location-scale-bootstrap/ls-boot.js'));
const y = [1.235825376, 0.3745229347, -0.8370363229, -0.3607976109, 0.08485077518, 0.8138472049, 0.1649535822, 0.4826967035, -0.3137602452, 0.4616035145, 0.7671225648, -0.208455556, 0.1855461984, 0.3681138205, 0.3334017222, 0.233297748, 0.1044099483, -0.2093412093, 0.410284314, 0.2666454488];
const v = [0.07327672374, 0.07194163721, 0.05834156508, 0.07269287776, 0.04624529937, 0.05653386707, 0.08316347181, 0.04749068403, 0.1104653092, 0.02907328949, 0.07297473937, 0.03253653756, 0.1199457879, 0.104598156, 0.04872123715, 0.0698480119, 0.03597675226, 0.06142932633, 0.1086990662, 0.03475330033];
const x = [3.285285953, -0.3782673154, -2.378225092, -0.7349136967, -0.3998404601, -1.00362217, 0.01699346351, 0.1332248826, 0.9606504672, 1.506274879, -0.8780821157, 0.1768812834, -0.3649891189, -0.9120854846, -1.396264272, 0.3419704194, 0.8398615712, 1.697416485, 0.02268504832, -0.6600512923];
const w = [0.262064143, -0.3868649697, 0.1785317201, -0.00473125959, -0.08676063316, 0.4449518148, 0.8359154128, 0.1332440075, 0.6932897494, 0.3316141094, 1.109515493, 0.3924784158, -0.2299187887, -1.244421991, -1.510931719, -2.447840109, 0.7820475233, 2.116722316, -0.754599553, -1.574573106];
const X = y.map(() => [1]), Z = x.map((a, i) => [1, a, w[i]]);
const near = (a, b, tol) => assert.ok(Math.abs(a - b) < tol, `${a} against ${b}`);

test('scale coefficients and likelihood-ratio statistics equal metafor', () => {
  const f = L.fit(y, v, X, Z);
  [-2.2059670307, -0.1436375255, 1.0881960020].forEach((a, j) => near(f.alpha[j], a, 1e-4));
  near(f.beta[0], 0.2616888639, 1e-5);
  near(L.lr(y, v, X, Z, 1), 0.19059211, 1e-6);
  near(L.lr(y, v, X, Z, 2), 2.94593525, 1e-6);
});

test('the bootstrap test is reproducible, never zero, and invariant to the units of the moderator', () => {
  const o = { B: 199, seed: 5 }, a = L.test(y, v, X, Z, 2, o), Z2 = Z.map((z) => [1, 100 + 10 * z[1], 2020 + 5 * z[2]]);
  assert.equal(a.p, L.test(y, v, X, Z, 2, o).p);
  assert.ok(a.p >= 1 / 200 && a.p <= 1);
  const b = L.test(y, v, X, Z2, 2, o);
  near(b.lr, a.lr, 1e-5); near(b.estimate * 5, a.estimate, 1e-3); near(b.p, a.p, 0.011);
});

test('the interval holds the values whose likelihood ratio is below the bootstrap cut-off', () => {
  const i = L.interval(y, v, X, Z, 2, { B: 199, seed: 5 });
  assert.ok(i.lower < i.estimate && i.estimate < i.upper);
  assert.ok(i.cut > 3.0 && i.cut < 8);
  near(L.lr(y, v, X, Z, 2, i.lower), i.cut, 1e-3); near(L.lr(y, v, X, Z, 2, i.upper), i.cut, 1e-3);
});

test('refusals', () => {
  assert.throws(() => L.fit(y.slice(0, 4), v.slice(0, 4), X.slice(0, 4), Z.slice(0, 4)), /Too few studies/);
  assert.throws(() => L.fit(y, v, X, Z.map((z) => [1, 3, z[2]])), /does not vary/);
  assert.throws(() => L.fit(y, v.map((a, i) => (i ? a : 0)), X, Z), /positive variance/);
});
