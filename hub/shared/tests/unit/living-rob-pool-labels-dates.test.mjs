// living-rob-pool: a RoB 2 rating written "some concerns" (its official wording) or a ROBINS-I "serious" got
// weight 1 - 0 (as if low risk) with nothing said; a date the browser cannot read silently removed the study from
// every snapshot (or crashed the automatic snapshots, leaving the earlier table up); and a snapshot after one with
// fewer than 2 studies showed a change of 0.0000. Expected numbers: R 4.6.0 / metafor 5.2.1 (script in each test).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..', '..', '..');
const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');

function open(src, snaps) {
  const els = {};
  const mk = () => ({ value: '', innerHTML: '', textContent: '', on: {}, insertAdjacentHTML(_, h) { this.innerHTML += h; },
    addEventListener(t, f) { this.on[t] = f; } });
  const el = (id) => (els[id] ||= mk());
  const document = { getElementById: el, querySelector: el, readyState: 'complete' };
  const ctx = vm.createContext({ document, console, Date, Math, isFinite, JSON });
  ctx.window = ctx;
  vm.runInContext(read('shared/ma-core.js'), ctx);
  vm.runInContext(read('shared/living-rob-pool.js'), ctx);
  const html = read('living-rob-pool/index.html');
  el('src').value = html.match(/<textarea id="src"[^>]*>([\s\S]*?)<\/textarea>/)[1];
  vm.runInContext(html.match(/<script>\s*\(function \(\) \{\s*"use strict";([\s\S]*?)<\/script>/)[0].replace(/^<script>|<\/script>$/g, ''), ctx);
  const run = (s, sn) => { el('src').value = s; el('f-snaps').value = sn || ''; el('btn-run').on.click(); return { body: el('#series tbody').innerHTML, svg: el('plot-host').innerHTML }; };
  return src === undefined ? run : run(src, snaps);
}
const rows = (html) => [...html.matchAll(/<tr>(.*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<td[^>]*>(.*?)<\/td>/g)].map((c) => c[1]));
const H = 'yi,vi,published_date,rob_history\n';
const two = '-0.30,0.010,2021-01-15,2021-01-15|low\n-0.10,0.020,2021-02-01,2021-02-01|';

// R: y <- c(-.3,-.1); v <- c(.01,.02); f <- rma(y, v, method = "PM"); w <- c(1, .75) / (v + f$tau2)
//    rma(y, v, weights = w, tau2 = f$tau2)  ->  estimate -0.237921 (se 0.097709); weights c(1, 1) give -0.224989
for (const label of ['some concerns', 'Some Concerns', 'some-concerns', 'some', 'moderate']) {
  test('"' + label + '" is down-weighted as some concerns (R: -0.2379)', () => {
    const r = rows(open(H + two + label, '2022-01-01').body)[0];
    assert.equal(r[2], '-0.2379');
  });
}
// R: w <- c(1, .5) / (v + f$tau2)  ->  -0.253838 (se 0.101056)
for (const label of ['serious', 'high', 'High risk']) {
  test('"' + label + '" is down-weighted as high (R: -0.2538)', () => {
    assert.equal(rows(open(H + two + label, '2022-01-01').body)[0][2], '-0.2538');
  });
}

for (const [what, text, snaps, line] of [
  ['an unknown RoB rating', H + two + 'some concern', '2022-01-01', /study 2: RoB rating "some concern"/],
  ['a day-first publication date', H + '-0.30,0.010,15/01/2021,2021-01-15|low\n-0.10,0.020,2021-02-01,2021-02-01|low', '', /study 1: published date "15\/01\/2021"/],
  ['an impossible rating date', H + '-0.30,0.010,2021-01-15,2021-13-15|low\n-0.10,0.020,2021-02-01,2021-02-01|low', '', /study 1: RoB rating date "2021-13-15"/],
  ['a snapshot that is not a date', H + two + 'low', '2022-01-01, Q3 2022', /Q3 2022/],
]) test(what + ' is named and nothing is pooled', () => {
  const run = open();
  run(H + two + 'low', '2022-01-01');
  const out = run(text, snaps);
  assert.equal(rows(out.body).length, 1);
  assert.match(out.body, line);
  assert.doesNotMatch(out.body, /-0\.2[0-9]{3}/);
  assert.equal(out.svg, '');
});

test('a snapshot after one with fewer than 2 studies has no change, not 0.0000', () => {
  const r = rows(open(H + two + 'low', '2021-01-20, 2021-03-01, 2021-06-01').body);
  assert.equal(r[1][r[1].length - 1], '—');
  assert.equal(r[2][r[2].length - 1], '0.0000');
});

test('too few studies clears the earlier plot', () => {
  const run = open();
  assert.notEqual(run(H + two + 'low', '2021-03-01, 2021-06-01').svg, '');
  assert.equal(run(H + '-0.30,0.010,2021-01-15,2021-01-15|low', '').svg, '');
});

// A row parse() drops (yi "NA") used to take the next study's place in the check, so that study was not checked.
const NA = H + 'NA,0.010,2021-01-15,2021-01-15|low\n';
for (const [what, text, snaps] of [
  ['an unknown rating after a row without numbers', NA + '-0.30,0.010,2021-01-15,2021-01-15|some concern\n-0.10,0.020,2021-02-01,2021-02-01|low', '2022-01-01'],
  ['an impossible date after a row without numbers', NA + '-0.30,0.010,2021-01-15,2021-13-15|high\n-0.10,0.020,2021-02-01,2021-02-01|low', '2022-01-01'],
  ['an impossible date after a row without numbers (automatic snapshots)', NA + '-0.30,0.010,2021-01-15,2021-13-15|high\n-0.10,0.020,2021-02-01,2021-02-01|low', ''],
]) test(what + ' is refused at the row without numbers (main refuses non-finite rows)', () => {
  const run = open();
  run(H + two + 'low', '2022-01-01');
  const out = run(text, snaps);
  assert.equal(rows(out.body).length, 1);
  assert.match(out.body, /study 1: yi and vi must be finite/);
  assert.doesNotMatch(out.body, /-0\.[12][0-9]{3}/);
  assert.equal(out.svg, '');
});

test('a custom bias map keyed as on main ("some concerns") still applies (as main: -0.2379)', () => {
  const c = vm.createContext({ console, Math, isFinite, Date, JSON }); c.window = c;
  vm.runInContext(read('shared/ma-core.js'), c); vm.runInContext(read('shared/living-rob-pool.js'), c);
  const L = c.AlmLivingRoB;
  const rs = [{ yi: -0.3, vi: 0.01, published_date: '2021-01-15', rob_history: [{ date: '2021-01-15', rob: 'low' }] },
              { yi: -0.1, vi: 0.02, published_date: '2021-02-01', rob_history: [{ date: '2021-02-01', rob: 'some concerns' }] }];
  const s = L._poolSnapshot(rs, '2022-01-01', { biasMap: { low: 0, 'some concerns': 0.25 } });
  assert.equal(s.mu.toFixed(4), '-0.2379');
  assert.equal(L.biasFromRob('Some Concerns', { low: 0, 'some concerns': 0.25 }), 0.25);
  assert.equal(L.biasFromRob('some_concerns', { low: 0, 'some concerns': 0.25 }), 0.25);
});
