// Further netsplit / decomp.design output (plus-netsplit.js): structural and algebraic checks.
// Run from the repository root:  node nma-inconsistency/tests/netsplit-more.mjs
// Exit status 1 on any failure. R parity is checked separately (netsplit-more-parity.mjs and
// the browser comparison in the lane's preregistered archive).
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import assert from 'node:assert/strict';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const engineSrc = [...html.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)].map(m => m[1]).find(s => s.includes('function fitNMA('));
let moduleSrc = null;
try { moduleSrc = readFileSync(new URL('../plus-netsplit.js', import.meta.url), 'utf8'); } catch { /* reported by the first test */ }

function page(withModule = true) {
  const els = new Map();
  for (const id of ['src', 'f-model', 'btn-run', 'ns-body', 'ns-plot', 'dbt', 'plus-ns-more']) {
    let h = '';
    els.set(id, { value: id === 'f-model' ? 'FE' : '', get innerHTML() { return h; }, set innerHTML(v) { h = String(v); },
      get textContent() { return h; }, set textContent(v) { h = String(v); }, setAttribute() {}, addEventListener() {} });
  }
  const c = { document: { getElementById: id => els.get(id) } }; c.window = c;
  vm.createContext(c);
  els.get('src').value = 'A,B,0.1,0.2\nB,C,0.2,0.2\nA,C,0.5,0.3';
  vm.runInContext(engineSrc, c);
  if (withModule) vm.runInContext(moduleSrc, c);
  const load = (text, model = 'FE') => { els.get('f-model').value = model; els.get('src').value = text; c.run(); return withModule ? c.AlmIncoNetsplit.refresh() : null; };
  return { c, els, load };
}
const tests = [];
const test = (name, fn) => tests.push([name, fn]);
const close = (a, b, t, what) => assert.ok(Math.abs(a - b) <= t * Math.max(1, Math.abs(b)), `${what}: ${a} vs ${b}`);
const EX = `A,B,-0.30,0.10\nA,B,-0.32,0.08\nA,B,-0.28,0.09\nA,C,-0.20,0.12\nA,C,-0.22,0.10\nB,C,0.10,0.11\nB,C,0.08,0.13\nA,D,-0.50,0.15\nB,D,-0.25,0.18\nC,D,-0.35,0.14\nA,D,-0.48,0.14`;
const MULTI = `A,B,0.30,0.20,s1\nA,C,0.50,0.22,s1\nB,C,0.20,0.21,s1\nA,B,0.25,0.15,s2\nB,C,0.15,0.18,s3\nA,C,0.60,0.25,s4\nA,D,0.10,0.2,s5\nC,D,-0.4,0.2,s6\nB,D,-0.1,0.3,s7`;

test('page loads plus-netsplit.js and has its mount inside the plus panel', () => {
  assert.ok(moduleSrc, 'plus-netsplit.js missing');
  assert.match(html, /<script src="plus-netsplit\.js"><\/script>/);
  const plus = html.slice(html.indexOf('<section id="alm-plus"'), html.indexOf('</section>', html.indexOf('id="alm-plus-validate"')));
  assert.match(plus, /id="plus-ns-more"/, 'mount must sit inside #alm-plus (outside the pinned page-text template)');
});
for (const model of ['FE', 'DL', 'PM']) test(`two-arm ${model}: back-calculation identities, CIs, decomposition, I²`, () => {
  const { c, load } = page();
  const s = load(EX, model);
  assert.equal(s.status, 'ok', s.reason);
  assert.ok(s.splits.length > 0);
  for (const r of s.splits) {
    const P = r.prop;
    assert.ok(P > 0 && P < 1, 'proportion in (0,1)');
    close(r.network.mean, P * r.direct.mean + (1 - P) * r.indirect.mean, 1e-9, 'network = P direct + (1-P) indirect');
    close(r.network.se ** 2, P * r.direct.se ** 2, 1e-9, 'Var(network) = P Var(direct)');
    for (const part of ['network', 'direct', 'indirect', 'diff']) {
      close(r[part].lower, r[part].mean - c.Z975 * r[part].se, 1e-12, part + ' lower');
      close(r[part].upper, r[part].mean + c.Z975 * r[part].se, 1e-12, part + ' upper');
    }
    close(r.diff.mean, r.direct.mean - r.indirect.mean, 1e-12, 'difference');
  }
  const d = s.decomp;
  close(d.total.Q, d.within.Q + d.between.Q, 1e-9, 'Q total = within + between');
  assert.equal(d.total.df, d.within.df + d.between.df);
  close(s.designs.reduce((a, x) => a + x.contribution, 0), d.between.Q, 1e-9, 'design contributions add to between Q');
  if (model !== 'FE') close(s.designs.reduce((a, x) => a + x.contributionModel, 0), c._almLastInco().dbt.Q, 1e-9, 'contributions at model tau2 add to the displayed global Q');
  close(s.het.I2, Math.max(0, (s.het.Q - s.het.df) / s.het.Q), 1e-12, 'I2');
  assert.ok(s.het.lower <= s.het.I2 && s.het.I2 <= s.het.upper, 'I2 inside its CI');
  close(s.het.tau2, c._almLastInco().tau2, 0, 'tau2 = displayed model tau2');
});
test('multi-arm network: state ok, identities hold, contributions add up', () => {
  const { load } = page();
  const s = load(MULTI, 'FE');
  assert.equal(s.status, 'ok', s.reason);
  close(s.decomp.total.Q, s.decomp.within.Q + s.decomp.between.Q, 1e-9, 'Q total = within + between');
  close(s.designs.reduce((a, x) => a + x.contribution, 0), s.decomp.between.Q, 1e-9, 'contributions');
  assert.ok(s.designs.some(x => x.design.length === 3), 'three-arm design listed');
});
// R values: netmeta 3.7-0 $I2/$lower.I2/$upper.I2 (p16par lane reference37.json; netmeta examples + seeded synthetic).
// The Q <= df + 1 cases failed the first browser comparison (upper bound built on H = sqrt(Q/df) < 1 instead of max(1, H)).
for (const [label, Q, df, I2, lo, hi] of [
  ['smokingcessation full (Q > k)', 202.618871212978, 23, 0.886486387658215, 0.844033078583257, 0.917384147421545],
  ['Woods2010 full (Q <= k)', 0.568837027106027, 2, 0, 0, 0.895979935249104],
  ['synth2-16 (Q <= k)', 1.31628080374488, 7, 0, 0, 0.675780566278814],
  // df = 1 (k = 2), review P1; netmeta 3.7-0 / meta 8.5-0 values from lane evid2.txt.
  ['triangle df 1, Q > k', 21.3333333333333, 1, 0.953125, 0.861380783561143, 0.98414891036432],
  ['two studies df 1, Q > k', 8, 1, 0.875, 0.513684666828433, 0.967870640849221],
  ['two studies df 1, Q <= k (R: CI NA)', 1.5, 1, 0.333333333333333, null, null],
  ['two studies df 1, Q < 1 (R: CI NA)', 0.125, 1, 0, null, null],
]) test(`I² and CI match netmeta: ${label}`, () => {
  const { c } = page();
  const r = c.AlmIncoNetsplit.i2(Q, df, c.Z975);
  close(r.I2, I2, 1e-9, 'I2');
  if (lo === null) { assert.equal(r.lower, null, 'lower NA as in R'); assert.equal(r.upper, null, 'upper NA as in R'); }
  else { close(r.lower, lo, 1e-9, 'lower'); close(r.upper, hi, 1e-9, 'upper'); }
});
// Two-treatment network (review P2.5): netmeta sets Q.inconsistency to NA and decomp.design() returns nothing
// (lane evidence adv2trt.txt / evid2.txt). The panel shows the between-designs part as "not applicable", never 0.00.
const NETMETA_2TRT_Q = 1.06609808102345; // netmeta 3.7-0 $Q on this input (adv2trt.txt)
test('two-treatment network: between-designs part is not applicable (netmeta Q.inconsistency NA)', () => {
  const { els, load } = page();
  const s = load('A,B,0.1,0.2,s1\nA,B,0.3,0.25,s2\nA,B,-0.1,0.3,s3', 'FE');
  assert.equal(s.status, 'ok', s.reason);
  assert.equal(s.splits.length, 0);
  assert.equal(s.decomp.between.Q, null); assert.equal(s.decomp.between.df, 0); assert.equal(s.decomp.between.p, null);
  close(s.decomp.total.Q, NETMETA_2TRT_Q, 1e-9, 'total = netmeta Q');
  const h = els.get('plus-ns-more').innerHTML;
  assert.match(h, /<th scope="row">Between designs<\/th><td>not applicable<\/td>/);
  assert.match(h, /Two treatments: there is one design, so the between-designs part is not applicable\./);
  assert.ok(!/No closed loop/.test(h));
});
// Review P2.4: the only loop is inside a three-arm study; between-designs df is 0 but a loop exists.
test('loop only inside a multi-arm study: caption does not claim there is no closed loop', () => {
  const { els, load } = page();
  const s = load('A,B,0.3,0.2,s1\nA,C,0.5,0.22,s1\nB,C,0.2,0.21,s1\nA,D,0.1,0.2,s2\nA,D,0.2,0.2,s3', 'FE');
  assert.equal(s.status, 'ok', s.reason);
  assert.equal(s.decomp.between.df, 0);
  const h = els.get('plus-ns-more').innerHTML;
  assert.ok(!/No closed loop/.test(h), 'must not say there is no closed loop');
  assert.match(h, /The between-designs part has 0 df, so it is not testable\./);
});
// Advantage over R (section 7): decomp.design() prints Q.inc.design as an unsorted per-contrast vector with no
// summary (evid2.txt, smokingcessation). The panel names the designs that carry most of the between-designs Q,
// with their shares, and says so in words when the global test is significant.
test('designs driving the between-designs Q are named with their shares', () => {
  const { els, load } = page();
  const s = load(EX, 'FE');
  const box = els.get('plus-ns-more').innerHTML;
  const m = /<p id="plus-ns-drivers">([^<]*)<\/p>/.exec(box);
  assert.ok(m, 'drivers sentence missing');
  const total = s.decomp.between.Q, sorted = [...s.designs].sort((a, b) => b.contribution - a.contribution);
  const top = sorted[0];
  assert.ok(m[1].includes(`${top.design.join(':')} ${(100 * top.contribution / total).toFixed(1)}%`), m[1]);
  let cum = 0, named = 0;
  for (const d of sorted) { if (named >= 3 || (named > 0 && cum >= 0.8 * total)) break; cum += d.contribution; named++; }
  assert.equal((m[1].match(/%/g) || []).length, named, 'names designs up to 80% of Q (max 3)');
});
test('drivers sentence warns when the global test is significant, and is absent without loops', () => {
  const sig = 'A,B,0.0,0.1,s1\nB,C,0.0,0.1,s2\nA,C,1.5,0.1,s3\nA,B,0.05,0.1,s4\nB,C,0.02,0.1,s5';
  const a = page(); const s = a.load(sig, 'FE');
  assert.ok(s.decomp.between.p < 0.05);
  assert.match(a.els.get('plus-ns-more').innerHTML, /<p id="plus-ns-drivers">[^<]*design-by-treatment test is significant at 0\.05[^<]*<\/p>/);
  const c = page(); c.load('A,B,0.1,0.2,s1\nB,C,0.2,0.2,s2\nC,D,0.1,0.2,s3', 'FE');
  assert.ok(!/plus-ns-drivers/.test(c.els.get('plus-ns-more').innerHTML), 'no loop: no drivers sentence');
});
test('refused input shows no numbers', () => {
  const { els, load } = page();
  const s = load('A,B,0.1,0.2\nB,C,0.2,0.2');
  assert.equal(s.status, 'unavailable');
  assert.match(els.get('plus-ns-more').innerHTML, /^<p class="plus-sub">Not available: /);
});
test('edited input that was not re-run is not described', () => {
  const { c, els, load } = page();
  load(EX);
  els.get('src').value = EX.replace('-0.30', '-0.90');
  assert.equal(c.AlmIncoNetsplit.refresh().status, 'unavailable');
});
test('labels are escaped', () => {
  const { els, load } = page();
  const s = load('"<b>x</b>",B,0.1,0.2\nB,C,0.2,0.2\n"<b>x</b>",C,0.5,0.3');
  assert.equal(s.status, 'ok');
  assert.ok(!els.get('plus-ns-more').innerHTML.includes('<b>x'), 'raw markup');
  assert.ok(els.get('plus-ns-more').innerHTML.includes('&lt;b&gt;x'));
});
test('validated regions and exported state are identical with and without the module', () => {
  for (const [text, model] of [[EX, 'FE'], [EX, 'DL'], [EX, 'PM'], [MULTI, 'DL'], ['A,B,1,1', 'FE']]) {
    const a = page(true), b = page(false);
    a.load(text, model); b.load(text, model);
    for (const id of ['ns-body', 'dbt', 'ns-plot']) assert.equal(a.els.get(id).innerHTML, b.els.get(id).innerHTML, id);
    assert.equal(JSON.stringify(a.c._almLastInco()), JSON.stringify(b.c._almLastInco()), 'exported state');
  }
});
let failed = 0;
for (const [name, fn] of tests) {
  try { fn(); console.log('ok   ' + name); } catch (e) { failed++; console.log('FAIL ' + name + '\n     ' + String(e && e.message || e).split('\n')[0]); }
}
console.log(`${tests.length - failed}/${tests.length} passed`);
process.exit(failed ? 1 : 0);
