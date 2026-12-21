// Regressions for PR #1179. The review's numeric arrays are synthetic inputs.
// Execute the real page script with a small DOM adapter; downloads are captured in memory.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const M = require('../../../../shared/metaplus.js');
const htmlURL = new URL('../../../../metaplus-ma/index.html', import.meta.url);
const html = readFileSync(htmlURL, 'utf8');
const plain = value => JSON.parse(JSON.stringify(value));
const close = (a, b, message) => assert.ok(Math.abs(a - b) < 1e-6, `${message}: ${a} vs ${b}`);

function page() {
  const elements = new Map(), downloads = [];
  function el(id) {
    if (!elements.has(id)) elements.set(id, { value: '', innerHTML: '', textContent: '', listeners: {},
      addEventListener(event, fn) { this.listeners[event] = fn; },
      click() { return this.listeners.click.call(this); } });
    return elements.get(id);
  }
  el('f-data').value = 'not yet entered'; // prevent automatic initial fitting
  el('f-random').value = 'normal'; el('f-level').value = '0.95';
  const context = vm.createContext({ document: { getElementById: el, addEventListener() {} },
    setTimeout, clearTimeout, console });
  context.window = context;
  context.alm = { analysisLifecycle: fn => fn };
  for (const match of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script>/g)) {
    const src = /src="([^"]+)"/.exec(match[1]);
    if (src && /(?:^|\/)metaplus\.js$/.test(src[1])) context.AlmMetaplus = M;
    else if (src && /(?:page-kit|build-info)\.js$/.test(src[1])) {
      vm.runInContext(readFileSync(new URL(src[1], htmlURL), 'utf8'), context);
    } else if (!src && match[2].includes('var EXAMPLES')) vm.runInContext(match[2], context);
  }
  context.AlmPageKit.download = (name, text) => downloads.push({ name, text });
  return { el, context, downloads,
    example(name, random = 'normal') {
      el('f-random').value = random; el('f-example').value = name;
      el('f-example').listeners.change.call(el('f-example'));
      assert.ok(context.__almMetaplus, el('input-issues').innerHTML + el('result').innerHTML);
      return context.__almMetaplus;
    },
    run() { return el('btn-run').click(); },
    json() { el('btn-json').click(); return JSON.parse(downloads.at(-1).text); }
  };
}

test('bootstrap rejects a fractional seed instead of silently truncating it', () => {
  const p = page(); p.example('outlier', 'mixture');
  p.el('f-boot').value = '99'; p.el('f-seed').value = '1.5';
  p.el('btn-boot').click();
  assert.equal(p.el('boot-result').textContent, 'The seed must be a whole number.');
});

test('coincident mixture components are unclassified in the page and exports in either unit', () => {
  const p = page();
  for (const scale of [1, 10]) {
    p.el('f-random').value = 'mixture';
    p.el('f-data').value = ['study,yi,sei', ...[-1, 1, -1, 1, -1, 1, -1, 1]
      .map((v, i) => `Synthetic ${i + 1},${v * scale},${.5 * scale}`)].join('\n');
    assert.equal(p.run(), true);
    assert.equal(p.context.__almMetaplus.res.outlierProb, null);
    assert.match(p.el('result').innerHTML, /components coincide/i);
    assert.match(p.el('result').innerHTML, /not identifiable/i);
    assert.doesNotMatch(p.el('studies').innerHTML, /Outlier probability/);
    assert.doesNotMatch(p.el('plot').innerHTML, /drawn open|fill="none"/);
    const json = p.json();
    assert.equal(json.outlierProbability, null);
    assert.equal(json.parameters.at(-1), null, 'do not export an arbitrary logit as an estimate');
    const csv = p.context.__almMetaplusExports.csv().trim().split('\r\n');
    assert.equal(csv.find(l => l.startsWith('variance,outlier_probability')).split(',')[2], '');
    for (const row of csv.filter(l => l.startsWith('study,'))) assert.equal(row.split(',')[6], '');
  }
});

const y = [-0.394, -1.222, 2.399, 0.904, 1.382, 0.145, 0.042, 0.964];
const se = [0.18, 1.539, 1.147, 1.394, 0.888, 0.018, 0.334, 1.923];

test('normal fit compares the exact zero-variance optimum with interior modes', () => {
  const m = M.fit(y, se);
  const mu = y.reduce((s, v, i) => s + v / se[i] ** 2, 0) / se.reduce((s, v) => s + 1 / v ** 2, 0);
  const ll = y.reduce((s, v, i) => s - (Math.log(2 * Math.PI * se[i] ** 2) + (v - mu) ** 2 / se[i] ** 2) / 2, 0);
  close(m.coef[0], mu, 'inverse-variance mean');
  assert.equal(m.tau2, 0);
  close(m.ll, ll, 'boundary log likelihood');
  // Independent base-R dnorm + optimize null likelihood, not copied engine output.
  close(M.lrtZero(m, 0).p, 0.47784161232746430, 'LRT p');
  close(M.profileLL(m, 0, mu).ll, ll, 'profile at the MLE');
  for (const random of ['t-dist', 'mixture']) {
    assert.ok(M.fit(y, se, { random }).ll >= ll - 1e-6, `${random} includes the normal boundary`);
  }
});

test('normal zero-variance comparison refits free coefficients with a fixed moderator', () => {
  const x = y.map((_, i) => i), slope = 0.25;
  const shifted = y.map((v, i) => v + slope * x[i]);
  const d = M.design(shifted, se, [x]);
  const fit = M._minimise('normal', d, [[0, slope, 0.04]], { j: 1, value: slope });
  close(fit.par[0], 0.14044902254844913, 'free intercept at boundary');
  assert.equal(fit.par[1], slope);
  assert.equal(fit.par[2], 0);
});

test('renaming BCG latitude to constructor preserves its observations and coefficient', () => {
  const p = page(), original = p.example('bcgmod');
  p.el('f-data').value = p.el('f-data').value.replace('ablat', 'constructor');
  assert.equal(p.run(), true);
  const renamed = p.context.__almMetaplus;
  assert.deepEqual(plain(renamed.inp.names), ['constructor']);
  assert.deepEqual(plain(renamed.inp.mods), plain(original.inp.mods));
  assert.equal(renamed.res.rows.length, 2);
  close(renamed.res.rows[1].est, original.res.rows[1].est, 'slope');
  close(renamed.res.model.ll, original.res.model.ll, 'likelihood');
});

test('low-df t results identify location and squared scale, and disclose undefined moments', () => {
  const p = page(), result = p.example('outlier', 't-dist');
  assert.ok(1 / result.res.model.vinv < 1, 'example has neither finite mean nor variance');
  const output = p.el('result').innerHTML;
  assert.match(output, /Location/);
  assert.match(output, /squared t scale/);
  assert.match(output, /Between-study variance[\s\S]*not finite/i);
  assert.match(output, /population mean does not exist/i);
  assert.doesNotMatch(p.el('plot').innerHTML, />Mean |<desc[^>]*>Mean /);
  const csv = p.context.__almMetaplusExports.csv();
  assert.match(csv, /coefficient,location,/);
  assert.match(csv, /scale,tau2,/);
  assert.equal(p.json().coefficients[0].name, 'location');
});

test('JSON contains ordered moderator columns and observations sufficient to refit BCG', () => {
  const p = page(), result = p.example('bcgmod'), exported = p.json();
  assert.deepEqual(exported.moderatorNames, ['ablat']);
  const mods = exported.moderatorNames.map((_, j) => exported.studies.map(s => s.moderators[j]));
  assert.deepEqual(mods, plain(result.inp.mods));
  const refit = M.fit(exported.studies.map(s => s.yi), exported.studies.map(s => s.sei), { random: exported.random, X: mods });
  refit.par.forEach((v, j) => close(v, exported.parameters[j], `parameter ${j}`));
  close(refit.ll, exported.logLik, 'round-trip likelihood');
});

test('JSON includes the actual build identity and explicit empty moderators for an intercept-only fit', () => {
  const p = page(); p.example('outlier');
  const exported = p.json();
  assert.ok(exported.producedBy, 'producedBy is required');
  assert.deepEqual(exported.producedBy, require('../../../../shared/build-info.js'));
  assert.deepEqual(exported.moderatorNames, []);
  assert.ok(exported.studies.every(s => Array.isArray(s.moderators) && s.moderators.length === 0));
});

test('page accepts the engine minimum of three normal, four t, and five mixture studies', () => {
  for (const [random, n] of [['normal', 3], ['t-dist', 4], ['mixture', 5]]) {
    const p = page(); p.el('f-random').value = random;
    p.el('f-data').value = 'study,yi,sei\n' + Array.from({ length: n }, (_, i) => `Synthetic ${i},${i / 10},0.2`).join('\n');
    assert.equal(p.run(), true, `${random}: ${p.el('input-issues').innerHTML}`);
    assert.equal(p.context.__almMetaplus.res.model.k, n);
    p.el('f-data').value = p.el('f-data').value.split('\n').slice(0, -1).join('\n');
    assert.equal(p.run(), false, `${random} must still reject one fewer study`);
  }
});

test('R export makes the reserved moderator NA_complex_ syntactically valid', (t) => {
  const p = page(); p.example('bcgmod');
  p.el('f-data').value = p.el('f-data').value.replace('ablat', 'NA_complex_');
  assert.equal(p.run(), true);
  const script = p.context.__almMetaplusExports.rScript();
  assert.match(script, /NA_complex_\. = c\(/);
  assert.match(script, /c\("NA_complex_\."\)/);
  const r = spawnSync(process.env.RSCRIPT || 'Rscript', ['--vanilla', '-e', 'parse(file("stdin"))'], { input: script, encoding: 'utf8' });
  if (r.error?.code === 'ENOENT') return t.skip('Rscript unavailable; set RSCRIPT to run the parse check');
  assert.equal(r.status, 0, String(r.error || r.stderr));
});

for (const level of [.9, .95, .99]) test(`R export preserves the fitted confidence level ${level}`, () => {
  const p = page();
  p.el('f-level').value = String(level);
  const result = p.example('outlier', 'normal');
  if (level === .9) {
    // Independent base-R dnorm/optimize/uniroot profile likelihood, review stress example.
    close(result.res.rows[0].lb, .09343202735756985, '90% lower limit');
    close(result.res.rows[0].ub, .8326289317693879, '90% upper limit');
  }
  // Export the completed analysis even if a control has since changed.
  p.el('f-level').value = '0.8';
  p.el('btn-r').click();
  const script = p.downloads.at(-1).text;
  assert.match(script, new RegExp(`confint\\(fit\\$profile, level = ${String(level).replace('.', '\\.')}\\)`));
  assert.match(script, new RegExp(`profile ${Math.round(level * 100)}% interval`));
});
