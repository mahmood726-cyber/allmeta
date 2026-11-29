'use strict';
// Statistics input mode, binomial tests and power estimate:   node --test p-curve/tests/stat_mode.test.cjs
// The page's own scripts (pcurve-ext.js, pcurve-ext-ui.js, inline, rcheck.js) run verbatim on a DOM stub.
// Every expected number below is hand-derived, a published closed form, or a property; none comes from another program.
// Closed forms used (b = df2/2 = 1 makes the incomplete beta elementary, I_x(a,1) = x^a):
//   F(df1,2) noncentral: P(F > f) = 1 - x^a exp(-l*y/2), a = df1/2, x = df1 f/(df1 f + 2), y = 1 - x
//     so c_.05 has x^a = .95 and l_w = 2 ln(.95/(1-w)) / (1 - .95^(1/a))
//   noncentral chi2(1): two normal tails; chi2(3): two normal tails + [phi(r-d) - phi(r+d)]/d, r = sqrt x, d = sqrt l
//   t(1): p = (2/pi) atan(1/t);  t(2): p = 1 - t/sqrt(2+t^2);  r(2): p = 1 - |r|;  chi2(2): exp(-x/2);  F(2,m): (1+2f/m)^(-m/2)
const { test } = require('node:test');
const assert = require('node:assert');
const fs = require('fs'), path = require('path'), vm = require('vm');
const DIR = path.join(__dirname, '..');
const html = fs.readFileSync(path.join(DIR, 'index.html'), 'utf8');

function makePage(opts) {
  const els = {};
  function makeEl(id) {
    const listeners = {}, attrs = {};
    return { id, value: '', innerHTML: '', textContent: '', style: {}, children: [], disabled: false, hidden: false, attrs,
      addEventListener(t, f) { (listeners[t] = listeners[t] || []).push(f); },
      fire(t) { (listeners[t] || []).forEach(f => f({ type: t, target: this })); }, click() { this.fire('click'); },
      setAttribute(k, v) { attrs[k] = String(v); }, getAttribute(k) { return k in attrs ? attrs[k] : null; },
      removeAttribute(k) { delete attrs[k]; }, appendChild() {}, querySelector() { return null; }, querySelectorAll() { return []; } };
  }
  const document = { readyState: 'complete', getElementById(id) { return els[id] || (els[id] = makeEl(id)); },
    querySelector() { return null; }, querySelectorAll() { return []; }, addEventListener() {}, createElement: () => makeEl(''),
    body: makeEl('body'), head: makeEl('head') };
  const ctx = vm.createContext({ document, console, location: { hash: '' }, setTimeout: () => 0, clearTimeout() {} });
  vm.runInContext('var window = this;', ctx);
  document.getElementById('test').value = 'z';
  document.getElementById('df').value = '100';
  if (!(opts && opts.noExt)) for (const f of ['pcurve-ext.js', 'pcurve-ext-ui.js']) vm.runInContext(fs.readFileSync(path.join(DIR, f), 'utf8'), ctx, { filename: f });
  for (const m of ((opts && opts.html) || html).matchAll(/<script>([\s\S]*?)<\/script>/g)) vm.runInContext(m[1], ctx);
  if (!(opts && opts.noExt)) vm.runInContext(fs.readFileSync(path.join(DIR, 'pcurve-signed.js'), 'utf8'), ctx, { filename: 'pcurve-signed.js' });   // after the inline script, as index.html loads it
  vm.runInContext(fs.readFileSync(path.join(DIR, 'rcheck.js'), 'utf8'), ctx);
  const $ = id => document.getElementById(id);
  return { ctx, $, E: ctx.PCurveEngine,
    run(text, mode, df) { $('src').value = text; $('test').value = mode || 'stat'; $('df').value = String(df == null ? 100 : df); $('btn-run').click(); return ctx._almLastPcurve(); } };
}
let PAGE, PAGE_ERR;
try { PAGE = makePage(); } catch (e) { PAGE_ERR = e; }
function P() { if (PAGE_ERR) throw PAGE_ERR; return PAGE; }
const E = () => P().E;
const plain = x => JSON.parse(JSON.stringify(x));
function near(a, b, tol, msg) { assert.ok(typeof a === 'number' && Math.abs(a - b) <= (tol || 1e-12) * Math.max(1, Math.abs(b)), `${msg || ''} got ${a} want ${b}`); }
function nearRel(a, b, tol, msg) { assert.ok(Math.abs(a / b - 1) <= tol, `${msg || ''} got ${a} want ${b}`); }
const phi = x => Math.exp(-x * x / 2) / Math.sqrt(2 * Math.PI);
const p1 = line => { const r = E().parseStats(line); assert.ok(r.entries && r.entries.length === 1, line + ' ' + JSON.stringify(r.refusal)); return r.entries[0]; };
const line = f => `F(2,2)=${f}`;                                   // p = 1/(1+f), x = f/(f+1), a = 1

test('p-values per family: closed forms (relative)', () => {
  for (const t of [13, 100, 1e5, 1e200]) nearRel(p1(`t(1)=${t}`).p, 2 / Math.PI * Math.atan(1 / t), 1e-13, 't(1)');
  for (const t of [1, 4.4, 30]) { const s = Math.sqrt(2 + t * t); nearRel(p1(`t(2)=${t}`).p, 2 / (s * (s + t)), 1e-13, 't(2)'); }
  for (const r of [0.1, 0.5, 0.75, 0.96875]) nearRel(p1(`r(2)=${-r}`).p, 1 - r, 1e-13, 'r(2)');
  for (const x of [1, 6, 50, 1000]) nearRel(p1(`chi2(2)=${x}`).p, Math.exp(-x / 2), 3e-13, 'chi2(2)');
  for (const x of [1, 12, 80]) nearRel(p1(`chi2(4)=${x}`).p, Math.exp(-x / 2) * (1 + x / 2), 1e-13, 'chi2(4)');
  for (const m of [1, 3, 10, 40, 1000, 1000000]) for (const f of [0.5, 3, 12]) nearRel(p1(`F(2,${m})=${f}`).p, Math.exp(-m / 2 * Math.log1p(2 * f / m)), 5e-13, `F(2,${m})`);
  for (const d of [1, 2, 5, 50]) nearRel(p1(`F(${d},2)=30`).p, -Math.expm1(-d / 2 * Math.log1p(2 / (d * 30))), 1e-13, `F(${d},2)`);
  assert.strictEqual(p1('p=.0123 +').p, 0.0123);
  for (const s of ['z=0', 't(5)=0', 'r(7)=0', 'F(1,9)=0', 'chi2(1)=0', 'p=1', 'F(3,9)=0', 'chi2(4)=0', 'z=-0', 'F(1,9)=-0']) assert.strictEqual(p1(s).p, 1, s);
});

test('identities: t(m) = F(1,m)=t^2; r(m); chi2(1)=z^2 (C6, C7)', () => {
  for (const m of [1, 7, 30, 200, 1000000]) for (const t of [2.5, 4]) nearRel(p1(`t(${m})=${t}`).p, p1(`F(1,${m})=${t * t}`).p, 1e-12);
  nearRel(p1('r(10)=.6').p, p1(`t(10)=${0.6 * Math.sqrt(10 / 0.64)}`).p, 1e-12);
  for (const z of [1, 2.5, 6]) nearRel(p1(`chi2(1)=${z * z}`).p, p1(`z=${z}`).p, 1e-12);
});

test('grammar: accepted forms, entry fields', () => {
  const r = E().parseStats('  Z = -2.5 \r\n\r\nT( 40 )=2.6\nf(1 , 30) = 8.1 +\nCHI2(3)=9\nχ2(1)=7.2 -\nχ²(1)=4e0 +\nR(50)=.45\nP = .01 -\nt(007)=3.');
  assert.strictEqual(r.refusal, null, JSON.stringify(r.refusal));
  assert.deepStrictEqual(plain(r.entries.map(e => [e.line, e.kind, e.df1, e.df2, e.stat, e.dir, e.sign])), [
    [1, 'z', null, null, -2.5, null, -1], [3, 't', 1, 40, 2.6, null, 1], [4, 'F', 1, 30, 8.1, '+', 1], [5, 'chi2', 3, null, 9, null, null],
    [6, 'chi2', 1, null, 7.2, '-', -1], [7, 'chi2', 1, null, 4, '+', 1], [8, 'r', 1, 50, 0.45, null, 1], [9, 'p', null, null, 0.01, '-', -1], [10, 't', 1, 7, 3, null, 1]]);
  near(r.entries[0].signed_z, -2.5, 1e-12); assert.strictEqual(r.entries[3].signed_z, null);
  assert.strictEqual(p1('F(1,9)=4').sign, null); assert.strictEqual(p1('F(1,9)=0').sign, 0); assert.strictEqual(p1('p=1').signed_z, 0);
  assert.strictEqual(p1('F(3,9)=0').sign, null); assert.strictEqual(p1('chi2(3)=0').sign, null);
});

const REFUSE = [['t(0)=2', 'E_DF'], ['t(-3)=2', 'E_DF'], ['t(2.5)=2', 'E_DF'], ['t()=2', 'E_DF'], ['t(1e7)=2', 'E_DF'], ['F(2)=5', 'E_DF'],
  ['F(2.5,10)=5', 'E_DF'], ['F(0,10)=5', 'E_DF'], ['F(2,0)=5', 'E_DF'], ['F(1,10)=-1', 'E_NEG'], ['chi2(1)=-2', 'E_NEG'], ['chi2(1.5)=3', 'E_DF'],
  ['r(10)=1', 'E_R'], ['r(10)=-1.2', 'E_R'], ['r(0)=.3', 'E_DF'], ['p=0', 'E_P'], ['p=1.2', 'E_P'], ['p=-.01', 'E_P'], ['p<.05', 'E_SYNTAX'],
  ['t(20)>2', 'E_SYNTAX'], ['t(20)=2 one-tailed', 'E_SYNTAX'], ['z=1.9 1t', 'E_SYNTAX'], ['t(20)=2.1 +', 'E_DIR_REDUNDANT'], ['r(20)=.5 -', 'E_DIR_REDUNDANT'],
  ['F(2,40)=5 +', 'E_DIR_NONE'], ['chi2(3)=9 -', 'E_DIR_NONE'], ['z=1,9', 'E_SYNTAX'], ['z=NaN', 'E_SYNTAX'], ['p=4e-324', 'E_TINY'],
  // further forms fixed by the grammar text
  ['p=1e-400', 'E_P'], ['z=1e999', 'E_NUM'], ['r(5)=1e999', 'E_NUM'], ['t(1000001)=2', 'E_DF'], ['t(3,4)=2', 'E_DF'], ['t=2', 'E_SYNTAX'], ['z(3)=2', 'E_SYNTAX'],
  ['p=.01+', 'E_SYNTAX'], ['z=2.5 + +', 'E_SYNTAX'], ['z=2 one-sided', 'E_SYNTAX'], ['t(2.5)=x', 'E_SYNTAX'], ['t(2.5)=1e999', 'E_DF'], ['z=40', 'E_TINY'],
  ['F(2,10)=-1 +', 'E_NEG'], ['z=2.5 −', 'E_SYNTAX'], ['z =2.5', 'E_SYNTAX'], ['q=2', 'E_SYNTAX'], ['r(5)=-1 +', 'E_R'], ['p=1e-400 +', 'E_P'], ['chi2(+3)=4', 'E_DF']];
for (const [s, code] of REFUSE) test('refused: ' + JSON.stringify(s) + ' -> ' + code, () => {
  const pg = P(); assert.ok(pg.run('z=2.5\nz=3\nz=2.2'));
  assert.strictEqual(pg.run('z=2.5\nz=3\n' + s + '\nz=2.2'), null);
  const ref = plain(pg.ctx._almPcurveRefusal());
  assert.deepStrictEqual(ref.lines, [{ line: 3, code, text: s.trim() }]);
  assert.deepStrictEqual(ref.codes, [code]);
  for (const b of ['tests-body', 'pu-body', 'binpow-body', 'sig-body', 'star-body', 'plot']) assert.strictEqual(pg.$(b).innerHTML, '', b + ' not emptied');
  assert.match(pg.$('refusal-list').innerHTML, new RegExp(`<li data-line="3" data-code="${code}">`));
});

test('refused: empty, 5001 lines, several bad lines, CRLF with a bad last line', () => {
  const pg = P();
  for (const t of ['', ' \t\r\n\n']) { assert.strictEqual(pg.run(t), null); assert.deepStrictEqual(plain(pg.ctx._almPcurveRefusal()), { lines: [], codes: ['E_EMPTY'] }); }
  assert.strictEqual(pg.run(Array(5001).fill('z=2.5').join('\n')), null);
  assert.deepStrictEqual(Array.from(pg.ctx._almPcurveRefusal().codes), ['E_MANY']);
  assert.strictEqual(pg.run('p=0\nz=3\nt(0)=1\r\nbad <b>'), null);
  assert.deepStrictEqual(plain(pg.ctx._almPcurveRefusal().lines), [{ line: 1, code: 'E_P', text: 'p=0' }, { line: 3, code: 'E_DF', text: 't(0)=1' }, { line: 4, code: 'E_SYNTAX', text: 'bad <b>' }]);
  assert.ok(!/<b>/.test(pg.$('refusal-list').innerHTML), 'user text must be escaped');
  assert.strictEqual(pg.run('z=2.5\r\nz=3\r\np=2'), null); assert.strictEqual(pg.ctx._almPcurveRefusal().lines[0].line, 3);
  assert.ok(pg.run('z=2.5\r\nz=3\r\nz=2.2\r\n')); assert.strictEqual(pg.ctx._almPcurveRefusal(), null); assert.strictEqual(pg.$('refusal-list').innerHTML, '');
});

test('noncentral F upper tail: df2 = 2 closed form, all df1 and lambda', () => {
  for (const d1 of [1, 2, 3, 5, 50, 1000]) for (const f of [0.3, 3, 19, 400]) for (const l of [0, 0.1, 1, 5, 20, 100, 3000, 1e5]) {
    const a = d1 / 2, y = 1 / (1 + d1 * f / 2), want = -Math.expm1(-a * Math.log1p(2 / (d1 * f)) - l * y / 2);
    near(E().ncFUpper(f, d1, 2, l), want, 1e-12, `F(${d1},2) f=${f} l=${l}`);
  }
});

test('noncentral F upper tail: df2 = 4 closed form', () => {
  // I_x(a,2) = x^a (1 + a y); averaging over a + J, J ~ Poisson(l/2): x^a exp(-l y/2) (1 + y(a + l x/2))
  for (const d1 of [1, 3, 8]) for (const f of [1, 6, 30]) for (const l of [0, 2, 30]) {
    const a = d1 / 2, r = d1 * f / 4, x = r / (1 + r), y = 1 / (1 + r);
    near(E().ncFUpper(f, d1, 4, l), 1 - Math.pow(x, a) * Math.exp(-l * y / 2) * (1 + y * (a + l * x / 2)), 1e-13, `F(${d1},4)`);
  }
});

test('noncentral chi2 upper tail: df 1 and 3 closed forms; central df 2; central df 1e6 near its mean', () => {
  const N = (x, lo) => E().pnormR(x, lo);
  for (const x of [0.5, 3.84, 20, 60]) for (const l of [0.01, 1, 7, 50, 900]) {
    const r = Math.sqrt(x), d = Math.sqrt(l), two = N(r - d, false) + N(-r - d, true);
    near(E().ncChi2Upper(x, 1, l), two, 1e-14); near(E().ncChi2Upper(x, 3, l), two + (phi(r - d) - phi(r + d)) / d, 2e-13, `x=${x} l=${l}`);
  }
  near(E().ncChi2Upper(6, 2, 0), Math.exp(-3), 1e-15);
  near(E().ncChi2Upper(1e6, 1e6, 0), 0.5 - 1 / (3 * Math.sqrt(Math.PI * 1e6)), 1e-8);   // skewness expansion of Q(n/2, n/2)
});

test('lambdaForPower: closed forms', () => {
  for (const d1 of [1, 2, 5, 50]) for (const w of [0.051, 1 / 3, 0.5, 0.99])
    nearRel(E().lambdaForPower({ kind: 'F', df1: d1, df2: 2 }, w), 2 * Math.log(0.95 / (1 - w)) / -Math.expm1(Math.log(0.95) / (d1 / 2)), w < 0.06 ? 5e-12 : 1e-12, `F(${d1},2) w=${w}`);
  const d = Math.sqrt(E().lambdaForPower({ kind: 'z' }, 0.99)), d0 = 1.959963984540054 + 2.3263478740408408;   // one tail; the far tail P(Z < -c-d0) shifts d by -tail/phi(2.326...)
  near(d, d0 - E().pnormR(-1.959963984540054 - d0, true) / phi(2.3263478740408408), 1e-12);
  near(E().lambdaForPower({ kind: 'chi2', df1: 1 }, 0.4), E().lambdaForPower({ kind: 'p' }, 0.4), 1e-13);
  near(E().lambdaForPower({ kind: 't', df1: 1, df2: 2 }, 0.7), E().lambdaForPower({ kind: 'F', df1: 1, df2: 2 }, 0.7), 1e-14);
  assert.strictEqual(E().lambdaForPower({ kind: 'F', df1: 1000000, df2: 1 }, 0.99), null);   // above 1e9
});

test('poisbinCdf: hand values', () => {
  near(E().poisbinCdf(1, [0.2, 0.5, 0.9]), 0.45, 1e-15); near(E().poisbinCdf(0, [0.2, 0.5, 0.9]), 0.04, 1e-15);
  assert.strictEqual(E().poisbinCdf(3, [0.2, 0.5, 0.9]), 1); near(E().poisbinCdf(2, [0.5, 0.5, 0.5]), 7 / 8, 1e-15); assert.strictEqual(E().poisbinCdf(0, []), 1);
});

test('p-curve block on F(2,2) results: every quantity from the closed form', () => {
  const F = [25, 30, 45, 109, 1000], r = P().run(F.map(line).join('\n')), ps = F.map(f => 1 / (1 + f));
  const q = v => E().qnormR(v, true), N = v => E().pnormR(v, true), st = a => a.reduce((s, v) => s + q(v), 0) / Math.sqrt(a.length);
  assert.strictEqual(r.mode, 'stat'); assert.strictEqual(r.k, 5); assert.strictEqual(r.k_half, 3); assert.strictEqual(r.n_entries, 5); assert.strictEqual(r.n_nonsig, 0);
  r.p_used.forEach((p, i) => nearRel(p, ps[i], 1e-13)); assert.strictEqual(r.ncp33, null);
  const half = ps.filter(p => p < 0.025);
  near(r.skew_full_z, st(ps.map(p => 20 * p)), 1e-12); near(r.skew_half_z, st(half.map(p => 40 * p)), 1e-12);
  const fc = -2 * ps.reduce((s, p) => s + Math.log(p / 0.05), 0); near(r.fisher_chisq, fc, 1e-12);
  let t = 1, s = 0; for (let i = 0; i < 5; i++) { s += t; t *= fc / 2 / (i + 1); } near(r.fisher_p, Math.exp(-fc / 2) * s, 1e-12);
  // S at upper-tail central p: y = p, so S = 1 - (1-p) exp(-l p/2), and l_w = 2 ln(.95/(1-w))/.05
  const lw = w => 2 * Math.log(0.95 / (1 - w)) / 0.05, S = (p, w) => 1 - (1 - p) * Math.exp(-lw(w) * p / 2);
  r.lambda33.forEach(l => nearRel(l, lw(1 / 3), 1e-12));
  const zf = st(ps.map(p => 1 - S(p, 1 / 3) * 3));
  near(r.flat_full_z, zf, 1e-11); near(r.flat_full_p, N(zf), 1e-11);
  near(r.flat_half_z, st(half.map(p => 1 - S(p, 1 / 3) / S(0.025, 1 / 3))), 1e-11);
  const pi = 3 * S(0.025, 1 / 3); r.binom_pi33.forEach(v => near(v, pi, 1e-12));
  assert.strictEqual(r.binom_k25, 3); near(r.binom_share, 0.6); near(r.binom_exp33, pi, 1e-12); near(r.binom_skew_p, 16 / 32, 1e-15);
  near(r.binom_flat_p, [1, 5, 10, 10].reduce((a, c, j) => a + c * pi ** j * (1 - pi) ** (5 - j), 0), 1e-12);
  const g = w => st(ps.map(p => 1 - S(p, w) / w)), grid = [0.051]; for (let i = 6; i <= 99; i++) grid.push(i / 100);
  assert.strictEqual(r.power_grid_g.length, 95); grid.forEach((w, i) => near(r.power_grid_g[i], g(w), 1e-10, 'g ' + w));
  near(r.power_g051, g(0.051), 1e-10); near(r.power_g99, g(0.99), 1e-10);
  let b = 0; grid.forEach((w, i) => { if (Math.abs(g(w)) < Math.abs(g(grid[b]))) b = i; }); assert.strictEqual(r.power_hat, b === 0 ? 0.05 : grid[b]);
  const bound = pc => { if (N(g(0.051)) <= pc) return 0.05; if (N(g(0.99)) >= pc) return 0.99; let lo = 0.0501, hi = 0.99; for (let i = 0; i < 200; i++) { const m = (lo + hi) / 2; if (g(m) > q(pc)) lo = m; else hi = m; } return (lo + hi) / 2; };
  near(r.power_lb, bound(0.95), 1e-9); near(r.power_ub, bound(0.05), 1e-9); assert.ok(r.power_lb <= r.power_hat && r.power_hat <= r.power_ub);
  const c = [0.01, 0.02, 0.03, 0.04].map(p => S(p, 1 / 3)), ex = [3 * c[0], 3 * (c[1] - c[0]), 3 * (c[2] - c[1]), 3 * (c[3] - c[2]), 3 * (1 / 3 - c[3])].map(v => 100 * v);
  ex.forEach((v, i) => near(r.plot_expected33[i], v, 1e-11)); assert.deepStrictEqual(Array.from(r.plot_observed), [40, 0, 20, 40, 0]);
});

test('mixed families average the expected curve and keep their own lambda', () => {
  const r = P().run('F(2,2)=30\nz=2.5\nF(5,2)=60'), lam = e => E().lambdaForPower(e, 1 / 3);
  nearRel(r.lambda33[0], 2 * Math.log(0.95 * 1.5) / 0.05, 1e-11); near(r.lambda33[1], lam({ kind: 'z' }), 1e-14); near(r.lambda33[2], lam({ kind: 'F', df1: 5, df2: 2 }), 1e-14);
  near(r.binom_exp33, (r.binom_pi33[0] + r.binom_pi33[1] + r.binom_pi33[2]) / 3, 1e-15);
  const solo = ['F(2,2)=30', 'z=2.5', 'F(5,2)=60'].map(t => P().run([t, t, t].join('\n')).plot_expected33);
  for (let j = 0; j < 5; j++) near(r.plot_expected33[j], (solo[0][j] + solo[1][j] + solo[2][j]) / 3, 1e-12);
});

test('boundaries: p = .05, .025 exactly; no significant half', () => {
  let r = P().run('p=.05 +\np=.01 +\np=.02 +\np=.03 +'); assert.strictEqual(r.k, 3); assert.strictEqual(r.n_nonsig, 1);
  r = P().run('p=.025 +\np=.01 +\np=.02 +\np=.03 +'); assert.strictEqual(r.binom_k25, 2); assert.strictEqual(r.k_half, 2); near(r.binom_skew_p, 11 / 16, 1e-15);
  r = P().run('p=.0455 +\np=.047 +\np=.048 +\np=.049 +\np=.0499 +');
  assert.strictEqual(r.binom_k25, 0); assert.strictEqual(r.binom_skew_p, 1); assert.strictEqual(r.skew_half_z, null); assert.strictEqual(r.flat_half_p, null);
  near(r.binom_flat_p, Math.pow(1 - r.binom_pi33[0], 5), 1e-13); assert.strictEqual(r.power_hat, 0.05);
  r = P().run('p=.01 +\np=.01 +\np=.01 +'); near(r.binom_skew_p, 1 / 8, 1e-15); assert.strictEqual(r.binom_flat_p, 1);
});

test('C2: pp_i(.5) = (i-.5)/5 gives g(.5) = 0 and power_hat .50', () => {
  const d = Math.sqrt(E().lambdaForPower({ kind: 'z' }, 0.5)), N = E().pnormR, S = z => N(z - d, false) + N(-z - d, true);
  const zs = [1, 2, 3, 4, 5].map(i => { let lo = 1.9, hi = 12; for (let k = 0; k < 200; k++) { const m = (lo + hi) / 2; if (S(m) / 0.5 > 1 - (i - 0.5) / 5) lo = m; else hi = m; } return (lo + hi) / 2; });
  const r = P().run(zs.map(z => 'z=' + z).join('\n')); assert.strictEqual(r.power_hat, 0.5); assert.ok(Math.abs(r.power_grid_g[45]) < 1e-12);
});

test('power extremes: very strong evidence gives .99 for estimate and both bounds; codes empty', () => {
  const r = P().run(Array(5).fill('p=1e-12 +').join('\n')); assert.deepStrictEqual([r.power_hat, r.power_lb, r.power_ub], [0.99, 0.99, 0.99]); assert.deepStrictEqual(Array.from(r.power_codes), []);
});

test('POWER_NO_NCP nulls the power block only', () => {
  // F(1e6,1)=400: p ~ P(chi2_1 < 1/400) = .0399 (significant, not < .025); lambda for 99% power ~ 254e6 * 6.6 > 1e9
  const r = P().run('F(1000000,1)=400\nz=2.5\nz=3');
  assert.deepStrictEqual(Array.from(r.power_codes), ['POWER_NO_NCP']); for (const k of ['power_hat', 'power_lb', 'power_ub', 'power_g051', 'power_g99', 'power_grid_g']) assert.strictEqual(r[k], null, k);
  assert.strictEqual(r.k, 3); assert.strictEqual(r.binom_k25, 2); assert.ok(r.binom_flat_p > 0 && r.lambda33[0] > 0 && Number.isFinite(r.flat_full_z));
});

test('K_LT_3: p-curve, binomial and power null; export non-null', () => {
  const pg = P(), r = pg.run('z=2.5\nz=3\nz=1'); assert.ok(r); assert.deepStrictEqual([r.pcurve_status.ok, r.pcurve_status.code], [false, 'K_LT_3']);
  for (const k of ['fisher_p', 'skew_full_z', 'flat_full_z', 'binom_k25', 'binom_skew_p', 'power_hat', 'lambda33']) assert.strictEqual(r[k], null, k);
  assert.strictEqual(r.pu_status.code, 'KSIG_LT_3'); assert.strictEqual(pg.$('tests-body').attrs['data-refused'], 'K_LT_3'); assert.strictEqual(pg.$('binpow-body').attrs['data-refused'], 'K_LT_3');
  assert.ok(!/data-q/.test(pg.$('tests-body').innerHTML + pg.$('binpow-body').innerHTML + pg.$('pu-body').innerHTML));
  assert.ok(pg.run('z=2.5\nz=3\nz=2.2')); assert.ok(!('data-refused' in pg.$('tests-body').attrs));
});

test('signs: eligibility codes, counts, opposite direction; p-uniform on signed significant results', () => {
  const pg = P(); let r = pg.run('z=2.5\nz=3\nt(30)=2.4\nF(3,40)=6\nF(1,30)=8');
  for (const s of ['pu_status', 'pb_status', 'star_status']) assert.deepStrictEqual(plain(r[s]), { ok: false, code: 'S_NO_SIGN_DF', counts: { S_NO_SIGN_DF: 1, S_NO_DIR: 1 } });
  assert.strictEqual(r.pcurve_status.ok, true); assert.strictEqual(r.pu_est, null); assert.strictEqual(pg.$('pu-body').attrs['data-refused'], 'S_NO_SIGN_DF');
  assert.strictEqual(pg.$('sig-body').attrs['data-refused'], 'S_NO_SIGN_DF'); assert.strictEqual(pg.$('star-body').attrs['data-refused'], 'S_NO_SIGN_DF');
  assert.match(pg.$('signed-note').innerHTML, /S_NO_SIGN_DF/);
  r = pg.run('z=2.5\nz=3\np=.2'); assert.strictEqual(r.pu_status.code, 'S_NO_DIR');
  r = pg.run('F(1,30)=8 -\nt(40)=2.6\nr(50)=.45\nchi2(1)=7 +\np=.004 +\nz=-1.2'); assert.strictEqual(r.n_sig_opposite, 1); assert.strictEqual(r.pu_status.ok, true); assert.strictEqual(r.k, 5);
  const z = r.entries.filter(e => e.p < 0.05 && e.sign > 0).map(e => e.signed_z), pu = E().puniformP(z); assert.strictEqual(r.pu_est, pu.est); assert.strictEqual(r.pu_pval0, pu.pval0); assert.strictEqual(r.pu_status.counts.ksig, 4);
  r = pg.run('z=-2.5\nz=-3\nz=-2.2\nz=.4'); assert.strictEqual(r.n_sig_opposite, 3); assert.strictEqual(r.pu_status.code, 'KSIG_LT_3'); assert.strictEqual(r.k, 3);
});

test('footer: states what the page computes, and only that', () => {
  // Requirement: a reader must be able to trust the Methods text. It once said the binomial tests and the power estimate were
  // "not computed" while the page displayed them, so check the statements against the page's behaviour, not one spelling.
  const foot = html.split(/\r?\n/).find(l => l.includes('a key to the file-drawer')).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');
  const r = P().run('z=2.5\nz=3\nz=2.2'), panel = P().$('binpow-body').innerHTML;
  assert.ok(Number.isFinite(r.binom_skew_p) && Number.isFinite(r.power_hat)); assert.match(panel, /90%/);
  assert.ok(!/(binomial tests|power estimate)[^.]*\bnot computed/i.test(foot.replace(/4\.x/g, '4x')), 'footer denies a displayed result');
  for (const re of [/binomial tests/i, /average power estimate/i, /90% interval/i, /statistics input mode/i]) assert.match(foot, re);
  assert.ok(!Object.keys(r).some(q => q.startsWith('ext_')));
  // HELD (H3, lane pcx2): the page now computes p-uniform* (pcurve-signed.js), so this held footer sentence is inaccurate about
  // p-uniform*; its wording awaits Mahmood's decision and stays byte-identical until then.
  assert.match(foot, /p-uniform\* and half-curve binomial results are not part of this page/);
});

// Far tails: the reference is the Poisson mixture summed in logarithms, central tails as finite sums (no engine code):
//   chi2(2m): P(X > x) = P(Pois(x/2) <= m - 1);  F(2a, 2b): P(F > f) = sum_{i<a} y^b x^i (b)_i / i!, x = a f/(a f + b)
const lse = v => { const m = Math.max(...v); return m + Math.log(v.reduce((s, q) => s + Math.exp(q - m), 0)); };
function lnMix(lnU0, lnInc, lambda, n) {                             // ln sum_j Pois(j; lambda/2) U(j); ln U(j+1) = ln(U(j) + inc(j))
  const mu = lambda / 2, out = []; let u = lnU0, w = -mu;
  for (let j = 0; j < n; j++) { out.push(w + Math.min(0, u)); const d = lnInc(j); u = Math.max(u, d) + Math.log1p(Math.exp(-Math.abs(u - d))); w += Math.log(mu / (j + 1)); }
  return lse(out);
}
const LF = [0]; for (let i = 1; i < 20000; i++) LF[i] = LF[i - 1] + Math.log(i);
const lnChi2 = (x, df, l) => { const h = x / 2, m = df / 2, t = i => -h + i * Math.log(h) - LF[i]; return lnMix(lse(Array.from({ length: m }, (_, i) => t(i))), j => t(m + j), l, 8000); };
const lnF = (f, d1, d2, l) => { const a = d1 / 2, b = d2 / 2, lx = -Math.log1p(b / (a * f)), ly = -Math.log1p(a * f / b), t = i => b * ly + i * lx + LF[b + i - 1] - LF[b - 1] - LF[i];
  return lnMix(lse(Array.from({ length: a }, (_, i) => t(i))), j => t(a + j), l, 8000); };
test('noncentral tails far out: never 0 or inaccurate where the value is a normal double', () => {
  for (const [x, df, l] of [[5000, 2, 2000], [1500, 4, 1000], [1600, 2, 1000], [1600, 4, 1000.01], [3000, 2, 900], [1490, 2, 50], [1480, 2, 1000], [8000, 6, 4000], [1500, 2, 1], [1600, 2, 4], [6000, 100, 1500]]) {
    const want = lnChi2(x, df, l), got = E().ncChi2Upper(x, df, l);
    if (want > -708) assert.ok(Math.abs(Math.log(got) - want) < 1e-10, `chi2 ${x},${df},${l}: ${got} want exp(${want})`);
  }
  for (const [f, d1, d2, l] of [[900, 2, 4000, 1000], [1600, 2, 4000, 2500], [700, 4, 10000, 1100],[20, 2, 2000, 1000], [5, 2, 2000, 1500], [1.2, 2000, 20000, 100], [8, 4, 2000, 3000], [3, 2, 40, 10]]) {
    const want = lnF(f, d1, d2, l), got = E().ncFUpper(f, d1, d2, l);
    if (want > -708) assert.ok(Math.abs(Math.log(got) - want) < 1e-10, `F ${f},${d1},${d2},${l}: ${got} want exp(${want})`);
  }
  for (const [x, l] of [[1500, 1000], [1600, 1000], [1480, 1000]]) {   // chi2(3), closed form
    const r = Math.sqrt(x), d = Math.sqrt(l), N = E().pnormR; nearRel(E().ncChi2Upper(x, 3, l), N(r - d, false) + N(-r - d, true) + (phi(r - d) - phi(r + d)) / d, 1e-11);
  }
});
test('far tails of absurd arguments end, with 0 (the value is below the smallest double)', () => {
  const run = code => vm.runInContext(code, P().ctx, { timeout: 5000 });       // a hang is a failure
  for (const c of ['ncChi2Upper(1e20,2,1)', 'ncChi2Upper(1e300,3,1500)', 'ncChi2Upper(1e6,2,1e-3)', 'ncFUpper(1e300,2,1000000,1)', 'ncFUpper(1e20,3,5000,2000)']) assert.strictEqual(run('PCurveEngine.' + c), 0, c);
});
test('page path with subnormal p: finite, and the same as at the smallest normal p (clipped)', () => {
  for (const [a, b] of [['z=38', 'z=37'], ['chi2(3)=1440', 'chi2(3)=1400'], ['chi2(2)=1430', 'chi2(2)=1400'], ['p=5e-320', 'p=1e-300']]) {
    const A = P().run(`${a}\n${a}\nz=2.2`), B = P().run(`${b}\n${b}\nz=2.2`); assert.ok(A && B, a + ' refused');
    assert.ok(A.entries[0].p > 0 && A.entries[0].p < 2.2250738585072014e-308, `${a} p=${A.entries[0].p}`);
    for (const q of ['skew_full_z', 'flat_full_z', 'flat_full_p', 'flat_half_z', 'binom_flat_p', 'power_hat', 'power_lb', 'power_ub']) { assert.ok(Number.isFinite(A[q]) || B[q] === null, `${a} ${q} ${A[q]}`); if (B[q] !== null) near(A[q], B[q], 1e-12, `${a} ${q}`); }
  }
});

test('hooks: publication-bias test and p-uniform* are computed by pcurve-signed.js (values: signed.test.cjs)', () => {
  const r = P().run('z=2.5\nz=3\nz=2.2'); assert.strictEqual(r.pb_status.ok, true); assert.strictEqual(r.star_status.ok, true);
  assert.strictEqual(typeof E().pubBiasP, 'function'); assert.strictEqual(typeof E().puniStarML, 'function'); assert.ok(Number.isFinite(r.star_est) && Number.isFinite(r.pb_p));
});

test('C8: order invariance', () => {
  const t = ['F(1,30)=8.1 +', 't(40)=2.6', 'r(50)=.45', 'chi2(1)=7.2 +', 'z=2.9', 't(25)=3.4', 'F(3,60)=5.5', 'z=2.2'], a = P().run(t.join('\n')), b = P().run(t.slice().reverse().join('\n'));
  for (const k of ['skew_full_z', 'flat_full_z', 'flat_half_z', 'binom_flat_p', 'binom_skew_p', 'power_lb', 'power_ub', 'power_hat', 'fisher_p']) near(a[k], b[k], 1e-11, k);
  a.lambda33.forEach((l, i) => near(l, b.lambda33[b.lambda33.length - 1 - i], 1e-15));
});

test('half-curve binomial is an allmeta extension: only with the flag, labelled, p = .0125 not counted', () => {
  const pg = P(), T = 'p=.0125 +\np=.01 +\np=.002 +\np=.02 +'; let r = pg.run(T); assert.ok(!Object.keys(r).some(k => k.startsWith('ext_'))); assert.ok(!/ext_binom/.test(pg.$('binpow-body').innerHTML));
  pg.ctx.__almPcurveExt = true;
  try {
    r = pg.run(T); assert.strictEqual(r.ext_binom_kh, 4); assert.strictEqual(r.ext_binom_kq, 2); near(r.ext_binom_half_skew_p, 11 / 16, 1e-15);
    const N = E().pnormR, d = Math.sqrt(r.lambda33[0]), S = a => { const z = E().qnormR(a / 2, false); return N(z - d, false) + N(-z - d, true); }, pi = S(0.0125) / S(0.025);
    near(r.ext_binom_half_flat_p, (1 - pi) ** 4 + 4 * pi * (1 - pi) ** 3 + 6 * pi * pi * (1 - pi) ** 2, 1e-13); assert.match(pg.$('binpow-body').innerHTML, /allmeta extension/);
    r = pg.run('p=.03 +\np=.04 +\np=.045 +'); assert.strictEqual(r.ext_binom_half_skew_p, null); assert.strictEqual(r.ext_binom_half_flat_p, null); assert.strictEqual(r.ext_binom_kh, 0);
    r = pg.run('.01 .02 .03', 'z'); assert.strictEqual(r.ext_binom_kh, 2);
  } finally { delete pg.ctx.__almPcurveExt; }
});

// Frozen baseline of the G0 sample (default + 1,905 legacy configurations): sha256 of what the BASE page df30cf53 exports (float64
// bits, keys, order) and displays, made by fixtures/make-g0-baseline.cjs from that commit. The comparison with noExt below runs today's
// inline scripts on both sides, so it cannot see a change they share; this one can.
test('G0: legacy exports and displays equal the frozen base page (df30cf53)', () => {
  const g0 = require('./fixtures/make-g0-baseline.cjs'), want = JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', 'g0-baseline.json'), 'utf8'));
  const got = g0.capture(makePage(), want.keys); assert.strictEqual(got.n, 1906); assert.strictEqual(got.refused, want.refused);
  const bad = Object.keys(want.each).filter(id => got.each[id] !== want.each[id]); assert.deepStrictEqual(bad.slice(0, 5), [], `${bad.length} configurations differ from base`);
  assert.strictEqual(got.sha256, want.sha256);
  const broken = html.replace('R.skew_half_p = kh ? pnormR(R.skew_half_z) : NaN', 'R.skew_half_p = kh ? pnormR(R.skew_half_z) * (1 + 4.5e-16) : NaN'); assert.notStrictEqual(broken, html);
  assert.notStrictEqual(g0.capture(makePage({ html: broken }), want.keys, 40).each[g0.configs()[0].id], want.each[g0.configs()[0].id], 'a planted 2-ulp change must be seen');
});

test('legacy z and t: existing keys first and identical to the page without the extension; B and P appended', () => {
  const bare = makePage({ noExt: true }), pg = P();
  for (const [mode, df] of [['z', 100], ['t', 1], ['t', 30], ['t', 5000000]]) for (const t of ['0.001 0.003 0.002 0.008 0.012 0.004 x 0.2', '1e-300 .03 .049999']) {
    const a = bare.run(t, mode, df), b = pg.run(t, mode, df), ka = Object.keys(a);
    assert.deepStrictEqual(Object.keys(b).slice(0, ka.length), ka); for (const k of ka) assert.strictEqual(JSON.stringify(b[k]), JSON.stringify(a[k]), k);
    for (const id of ['tests-body', 'pu-body', 'plot', 'input-note']) assert.strictEqual(pg.$(id).innerHTML, bare.$(id).innerHTML, id);
    assert.deepStrictEqual(Object.keys(b).slice(ka.length), ['binom_k25', 'binom_share', 'binom_exp33', 'binom_pi33', 'binom_skew_p', 'binom_flat_p', 'lambda33', 'power_hat', 'power_lb', 'power_ub', 'power_g051', 'power_g99', 'power_grid_g', 'power_codes']);
    if (df < 1e6) near(Math.sqrt(b.lambda33[0]), a.ncp33, 1e-9, 'lambda33 = ncp33^2');
    assert.ok(b.power_hat >= 0.05 && b.power_hat <= 0.99 && b.binom_flat_p > 0);
  }
  assert.strictEqual(pg.run('.01', 'z'), null); assert.ok(!/data-q/.test(pg.$('binpow-body').innerHTML), 'stale binomial/power panel');
});

test('legacy results equal the same data entered as p= lines', () => {
  const a = P().run('0.001 0.003 0.02 0.04', 'z'), b = P().run('p=0.001\np=0.003\np=0.02\np=0.04');
  for (const k of ['binom_skew_p', 'binom_flat_p', 'power_hat', 'power_lb', 'power_ub', 'skew_full_z', 'fisher_p', 'binom_exp33']) near(a[k], b[k], 1e-12, k);
  near(a.flat_full_z, b.flat_full_z, 1e-11);
});

test('display: formatted export, 90% label, no "4.06"', () => {
  const pg = P(), r = pg.run('F(2,2)=25\nF(2,2)=30\nF(2,2)=99\nz=3'), h = pg.$('binpow-body').innerHTML;
  const cell = q => (new RegExp(`data-q="${q}">([^<]*)<`).exec(h) || [])[1];
  assert.strictEqual(cell('binom_k25'), String(r.binom_k25)); for (const q of ['binom_share', 'binom_exp33', 'binom_skew_p', 'binom_flat_p', 'power_lb', 'power_ub']) assert.strictEqual(cell(q), r[q].toFixed(3), q);
  assert.strictEqual(cell('power_hat'), r.power_hat.toFixed(2));
  assert.match(h, /90%/); assert.ok(!/95%/.test(h)); assert.ok(!/4\.06/.test(html));
  const t = pg.$('tests-body').innerHTML; for (const q of ['fisher_chisq', 'fisher_p', 'skew_full_z', 'skew_full_p', 'flat_full_z', 'flat_full_p']) assert.match(t, new RegExp(`data-q="${q}"`));
  assert.match(html, /halved p/); assert.match(html, /<option value="stat">/);
});

test('state: df disabled in stat mode; snapshot/restore', () => {
  const pg = P(); pg.run('z=2.5\nz=3\nz=2.2'); assert.strictEqual(pg.$('df').disabled, true);
  const snap = plain(pg.ctx.__almSnapshot()); assert.deepStrictEqual(snap, { data: 'z=2.5\nz=3\nz=2.2', family: 'stat' });
  pg.run('.01 .02 .03', 'z'); assert.strictEqual(pg.$('df').disabled, false); assert.deepStrictEqual(plain(pg.ctx.__almSnapshot()), { data: '.01 .02 .03' });
  pg.ctx.__almRestore(snap); assert.strictEqual(pg.$('test').value, 'stat'); assert.strictEqual(pg.ctx._almLastPcurve().mode, 'stat');
  pg.ctx.__almRestore({ data: '.01 .02 .03' }); assert.strictEqual(pg.$('test').value, 'z'); assert.strictEqual(pg.ctx._almLastPcurve().k, 3); assert.ok(!('mode' in pg.ctx._almLastPcurve()));
  pg.$('test').value = 'stat'; pg.$('test').fire('change'); assert.strictEqual(pg.$('df').disabled, true); pg.ctx.__almRestore({}); assert.deepStrictEqual(Array.from(pg.ctx._almPcurveRefusal().codes), ['E_EMPTY']);
  pg.run('.01', 'z'); assert.strictEqual(pg.ctx._almPcurveRefusal(), null);
});

test('without the extension scripts the statistics mode is refused, not analysed as p-values', () => {
  const bare = makePage({ noExt: true }); assert.strictEqual(bare.run('.01 .02 .03', 'stat'), null);
});

test('F12: binomial and power of 200000 legacy p-values; 5000 stat lines', () => {
  const r = P().ctx.PCurveExtEngine.analyzeLegacy(Array.from({ length: 200000 }, (_, i) => 0.0001 + (i % 400) * 0.0001), null); assert.ok(r.binom_pi33.length === 200000 && r.binom_flat_p !== null && r.power_hat !== null);   // engine only: the page itself spends ~1 min on its existing p-uniform at this size (covered by lim2_inputs)
  const s = P().run(Array.from({ length: 5000 }, (_, i) => 'z=' + (2 + (i % 100) / 50)).join('\n')); assert.strictEqual(s.n_entries, 5000);
});

test('R script: legacy carries B and P rows; stat script carries the statistics', () => {
  const pg = P(); pg.run('0.001 0.003 0.002 0.04', 'z'); let s = pg.ctx.PCurveRCheck.buildScript(pg.ctx._almLastPcurve()); for (const q of ['binom_k25', 'binom_flat_p', 'power_hat', 'power_lb', 'power_ub']) assert.match(s, new RegExp(`page <- c\\([\\s\\S]*${q} = `));
  pg.run('F(1,30)=8.1 +\nt(40)=2.6\nr(50)=.45\nchi2(1)=7.2 +\nz=-2.9\np=.5 -'); s = pg.ctx.PCurveRCheck.buildScript(pg.ctx._almLastPcurve());
  assert.match(s, /^kind <- c\("F", "t", "r", "chi2", "z", "p"\)/m); assert.match(s, /^df2 <- c\(30, 40, 50, NA, NA, NA\)/m); assert.match(s, /^stat <- c\(8\.1, 2\.6, 0\.45, 7\.2, -2\.9, 0\.5\)/m);
  pg.run('z=2.5'); assert.throws(() => pg.ctx.PCurveRCheck.buildScript(pg.ctx._almLastPcurve()), /at least 3/);
});

// AMENDMENT_1 (27 Nov 2026) M2: the retained tails q = 1 - pp are exported beside pp; M9: E_MANY counts physical lines.
test('AMENDMENT_1 M2: q_* exported; Stouffer of the smaller tail of the exported pp/q reproduces flat_*_z', () => {
  const pg = P(); const A = pg.run('F(1,30)=8.1 +\nt(40)=2.6\nr(50)=.45\nchi2(1)=7.2 +\nz=2.9\nt(25)=3.4\nF(1,60)=5.5 +\nz=2.2');
  for (const h of ['skew_full', 'skew_half', 'flat_full', 'flat_half']) { assert.ok(Array.isArray(A['q_' + h]) && A['q_' + h].length === A['pp_' + h].length, h);
    A['q_' + h].forEach((q, i) => near(q + A['pp_' + h][i], 1, 1e-15, h)); }
  const qn = pg.ctx.PCurveEngine.qnormR;
  for (const h of ['full', 'half']) { const pp = A['pp_flat_' + h], q = A['q_flat_' + h];
    const z = pp.map((v, i) => q[i] <= v ? qn(Math.max(q[i], Math.pow(2, -52)), false) : qn(Math.max(v, 2.2e-16), true)).reduce((a, b) => a + b, 0) / Math.sqrt(pp.length);
    assert.strictEqual(z, A['flat_' + h + '_z'], h); }
});
test('AMENDMENT_1 M9: more than 5,000 physical lines is E_MANY even when some are blank', () => {
  // p=1 lines: if accepted they are non-significant, so the analysis stays cheap (a 5,000-result power search exhausted memory on the test machine)
  // 5,001 physical lines of which 4,999 are non-blank (blank lines in the middle, so no final empty piece is dropped)
  const pg = P(); const t = Array(4998).fill('p=1').concat(['', '', 'p=1']).join('\n');
  assert.strictEqual(pg.run(t), null); assert.deepStrictEqual(Array.from(pg.ctx._almPcurveRefusal().codes), ['E_MANY']);
  assert.ok(pg.run(Array(5000).fill('p=1').join('\n') + '\n'), 'a final newline is not a line');
});
