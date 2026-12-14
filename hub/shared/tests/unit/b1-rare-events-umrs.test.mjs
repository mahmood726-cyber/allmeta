// rare-events-glmm: metafor's UM.RS model (random study intercepts + random treatment effect, Laplace) fitted
// in the browser by rare-events-glmm/umrs.js, against metafor 4.8-0 / lme4 2.0-1 (fixtures/rare-events-umrs-reference.json,
// built by _umrs_gen.mjs from the page's fixtures and metadat 2x2 datasets).
//   node --test hub/shared/tests/unit/b1-rare-events-umrs.test.mjs
//
// The reference is metafor run with a tight glmer control (bobyqa, rhoend 1e-10, PIRLS tolPwrss 1e-12 or the first
// of 1e-11, 1e-10, 1e-9 at which glmer fits): with lme4's default PIRLS tolerance (1e-7) the reported log-likelihood
// is not the converged Laplace value and its finite-difference Hessian, hence metafor's SE, moves by up to ~1e-2.
// Against metafor's defaults the page is checked to reach at least R's log-likelihood and to agree loosely.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, '../../../..');
const require = createRequire(import.meta.url);
const modPath = path.join(root, 'rare-events-glmm/umrs.js');
const REF = JSON.parse(fs.readFileSync(path.join(here, '../fixtures/rare-events-umrs-reference.json'), 'utf8'));
const load = () => require(modPath);
const rowsOf = (c) => c.ai.map((a, i) => ({ label: 's' + (i + 1), events_T: a, n_T: a + c.bi[i], events_C: c.ci[i], n_C: c.ci[i] + c.di[i] }));
const rel = (a, b) => Math.abs(a - b) / Math.max(1, Math.abs(b));
const FIELDS = ['beta', 'se', 'zval', 'ci_lb', 'ci_ub', 'tau2', 'sigma2', 'I2', 'H2', 'll', 'AIC', 'BIC', 'AICc', 'QE_LRT', 'dev', 'QE_Wld'];
const fits = new Map();
const pageFit = (c) => { if (!fits.has(c.id)) fits.set(c.id, load().fit(rowsOf(c))); return fits.get(c.id); };

test('reference covers at least 15 datasets, mostly real (metadat)', () => {
  assert.ok(REF.cases.length >= 15, String(REF.cases.length));
  assert.ok(REF.cases.filter((c) => !c.id.startsWith('app_')).length >= 15);
  assert.equal(REF.provenance.metafor, '4.8.0');
});

test('module and panel are present (fail-first: absent on main)', () => {
  assert.ok(fs.existsSync(modPath), 'rare-events-glmm/umrs.js');
  const html = fs.readFileSync(path.join(root, 'rare-events-glmm/index.html'), 'utf8');
  assert.match(html, /<script src="umrs\.js"><\/script>/);
  assert.equal(typeof load().fit, 'function');
});

test('UM.RS matches tightly converged metafor on every dataset (5e-5 relative; most far closer)', () => {
  let worst = { d: 0 }, n = 0;
  for (const c of REF.cases) {
    const R = c.tight;
    if (R.error) continue;
    const p = pageFit(c);
    assert.equal(p.k, R.k, c.id + ' k');
    if (R.QE_df != null) assert.equal(p.QE_df, R.QE_df, c.id + ' QE df');
    for (const f of FIELDS) {
      if (R[f] == null) continue;                               // R's saturated fit failed
      let d = rel(p[f], R[f]), tol = 5e-5;
      if (f === 'QE_Wld') {
        // Where glmer could not run the saturated model's PIRLS to 1e-12 (bcg, cannon2006: 1e-11), R's own
        // finite-difference Hessian is noisier; the page's Wald statistic is stable to 1e-8 under its step size.
        if (c.direct_tight.QE.tolPwrss > 1e-12) tol = 2e-3;
        // With an infinite study log OR, R's value depends on where glmer stopped that coefficient (near +/-30, where
        // its term has vanished, or, in app_double_zero with the tight control, near 66 with a compensating
        // coefficient): the page's limit must equal at least one of R's two runs.
        if (p.QE_Wld_note && !c.default.error) d = Math.min(d, rel(p[f], c.default[f]));
      }
      assert.ok(d <= tol, `${c.id} ${f}: page ${p[f]} R ${R[f]} (rel ${d})`);
      if (d > worst.d) worst = { d, id: c.id, f };
      n++;
    }
    // p-values: relative agreement (they span 1e-40..1)
    for (const [pf, zf] of [['pval', 'zval'], ['QEp_LRT', 'QE_LRT'], ['QEp_Wld', 'QE_Wld']]) {
      if (p[pf] == null || R[pf] == null) continue;
      // the R run whose statistic is nearer the page's (see QE_Wld above)
      const Rp = c.default.error || c.default[zf] == null || rel(p[zf], R[zf]) <= rel(p[zf], c.default[zf]) ? R : c.default;
      assert.ok(Math.abs(p[pf] - Rp[pf]) <= 1e-3 * Rp[pf] + 1e-12, `${c.id} ${pf}: page ${p[pf]} R ${Rp[pf]} (${zf})`);
    }
    // estimate, SE and tau2 are reported at the R-check tolerance shown on the page
    assert.ok(Math.abs(p.ci_lb - (p.beta - 1.959963984540054 * p.se)) < 1e-12);
  }
  assert.ok(n > 300, String(n));
  console.log('max relative difference', worst);
});

test('QE.Wld is the limit, and says so, exactly when a treatment arm has no events or only events', () => {
  let n = 0;
  for (const c of REF.cases) {
    const p = pageFit(c), sep = c.ai.some((a, i) => (a === 0 || c.bi[i] === 0) && !((a === 0 && c.ci[i] === 0) || (c.bi[i] === 0 && c.di[i] === 0)));
    assert.ok(Number.isFinite(p.QE_Wld), c.id);
    assert.equal(!!p.QE_Wld_note, sep, c.id);
    if (sep) { assert.match(p.QE_Wld_note, /^Limit as the infinite log OR/); n++; }
  }
  assert.ok(n >= 10, String(n));
});

test('page log-likelihood is never below glmer\'s (default or tight); default metafor agrees loosely', () => {
  let maxB = 0, maxSe = 0;
  for (const c of REF.cases) {
    const p = pageFit(c);
    for (const w of ['default', 'tight']) if (!c[w].error) assert.ok(p.ll >= c[w].ll - 1e-9, `${c.id} ${w}: ${p.ll} < ${c[w].ll}`);
    const D = c.default;
    if (D.error) continue;
    maxB = Math.max(maxB, Math.abs(p.beta - D.beta));
    // metafor's default SE can be far off when lme4's noisy Hessian is accepted (app_heterogeneous: 0.0039 vs 0.584)
    if (c.id !== 'app_heterogeneous') maxSe = Math.max(maxSe, rel(p.se, D.se));
  }
  assert.ok(maxB < 2e-2, String(maxB));
  assert.ok(maxSe < 2e-2, String(maxSe));
  const h = REF.cases.find((c) => c.id === 'app_heterogeneous');
  assert.ok(h.default.se < 0.01 && Math.abs(pageFit(h).se - h.tight.se) < 1e-5, 'R default SE collapse is a glmer artefact');
});

test('objective and vcov at R\'s own (tight) parameters equal lme4\'s', () => {
  const U = load();
  let n = 0;
  for (const c of REF.cases) {
    const D = c.direct_tight && c.direct_tight.ML;
    if (!D || D.error) continue;
    const rows = rowsOf(c), gp = [D.theta[0], D.theta[1], D.fixef[0], D.fixef[1]];
    assert.ok(Math.abs(-U._objective('ML', rows, gp) / 2 - D.ll) < 1e-6 * Math.max(1, Math.abs(D.ll)), c.id + ' logLik');
    // RX regime: identical formula; Hessian regime: finite differences on both sides
    const singular = D.theta.some((t) => t < 1e-4), V = U._vcov('ML', rows, gp, null, 2);
    assert.equal(V.method === 'RX', singular || !D.hess, c.id + ' regime');
    assert.ok(rel(Math.sqrt(V.V[0][0]), Math.sqrt(D.vcov_rx ? (V.method === 'RX' ? D.vcov_rx : D.vcov)[0][0] : NaN)) < 1e-4, c.id + ' se');
    n++;
  }
  assert.ok(n >= 15);
});

test('refuses what metafor cannot fit: one study, complete separation, invalid counts', () => {
  const U = load();
  assert.throws(() => U.fit([{ label: 'a', events_T: 1, n_T: 10, events_C: 2, n_C: 10 }]), /at least 2 studies/);
  assert.throws(() => U.fit([{ label: 'a', events_T: 0, n_T: 10, events_C: 2, n_C: 10 }, { label: 'b', events_T: 0, n_T: 12, events_C: 1, n_C: 9 }]), /separation/);
  assert.throws(() => U.fit([{ label: 'a', events_T: 11, n_T: 10, events_C: 2, n_C: 10 }, { label: 'b', events_T: 1, n_T: 12, events_C: 1, n_C: 9 }]), /Row 1/);
  // drop00 studies are named, not fitted
  const r = U.fit([{ label: 'z', events_T: 0, n_T: 10, events_C: 0, n_C: 10 }, { label: 'a', events_T: 2, n_T: 30, events_C: 6, n_C: 31 }, { label: 'b', events_T: 3, n_T: 40, events_C: 5, n_C: 38 }]);
  assert.deepEqual(r.dropped, ['z']); assert.equal(r.k, 2);
});

test('R script carries the inputs, the call and the page values', () => {
  const U = load(), c = REF.cases.find((x) => x.id === 'app_default'), p = pageFit(c), s = U.rScript(rowsOf(c), p);
  assert.match(s, /ai <- c\(0, 2, 0, 1, 3, 0, 2, 1\)/);
  assert.match(s, /model = "UM\.RS"/);
  assert.ok(s.includes(p.beta.toPrecision(15)));
});

test('panel: fits on request, shows the module values as text, clears on input change', () => {
  class El {
    constructor(tag) { this.tag = tag; this.children = []; this.attrs = {}; this.events = {}; this.style = {}; this.textContent = ''; this.value = ''; }
    set innerHTML(v) { throw Error('no innerHTML for user text'); }
    appendChild(e) { this.children.push(e); return e; }
    replaceChildren() { this.children = []; }
    setAttribute(k, v) { this.attrs[k] = v; }
    addEventListener(k, f) { this.events[k] = f; }
  }
  const body = new El('body'), c = REF.cases.find((x) => x.id === 'app_eltrombopag');
  const src = new El('textarea'); src.value = rowsOf(c).map((r) => ['<b>' + r.label, r.events_T, r.n_T, r.events_C, r.n_C].join(', ')).join('\n');
  const document = { body, readyState: 'complete', createElement: (t) => new El(t), getElementById: (id) => (id === 'src' ? src : null) };
  const window = { document, AlmStats: require(path.join(root, 'shared/stats-qt.js')) };
  vm.runInNewContext(fs.readFileSync(modPath, 'utf8'), { window, Blob: class {}, URL: {}, setTimeout });
  const all = (e) => [e, ...e.children.flatMap(all)], find = (p) => all(body).find(p);
  const details = find((e) => e.tag === 'details');
  details.open = true; details.events.toggle();
  assert.equal(find((e) => e.tag === 'textarea').value, src.value);
  find((e) => e.textContent === 'Fit UM.RS').events.click();
  const last = window.__almLastRareUMRS(), ref = pageFit(c);
  assert.ok(last && Math.abs(last.beta - ref.beta) < 1e-12);
  const cells = all(body).filter((e) => e.tag === 'td').map((e) => e.textContent);
  assert.ok(cells.includes(ref.beta.toFixed(4)) && cells.includes(ref.se.toFixed(4)), cells.join('|'));
  assert.match(find((e) => e.tag === 'pre').textContent, /rma\.glmm\(.*model = "UM\.RS"\)/);
  src.events.input();
  assert.equal(window.__almLastRareUMRS(), null);
  assert.ok(!all(body).some((e) => e.tag === 'td'));
});
