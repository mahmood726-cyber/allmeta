// Pairwise Pro (Truthcert1 production page and the served Pairwiseai bundle).
//  - "Translate" card: the number for a harmful effect was labelled "NNT", so RR 2 and RR 0.5 read alike. The R
//    package dmetar 0.1.1 has the same fault (NNT() from raw events uses the absolute difference). meta::nnt()
//    gives a negative value for harm.
//  - Python and Stata exports of the bundle: yi, vi and SE were cut to 4 decimals, so the variance of a large trial
//    became 0 and the script divided by zero; the Python script printed exp() of a risk or mean difference; and
//    P(benefit) was the lower tail also where higher is better.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, '../../../..');
const REF = JSON.parse(fs.readFileSync(path.join(HERE, 'rbug-dmmv-r-reference.json'), 'utf8'));
const BUNDLE = 'Pairwiseai/TruthCert-PairwisePro-v1.0-bundle.html';
const PAGES = ['Truthcert1/TruthCert-PairwisePro-v1.0-production.html', BUNDLE];
const read = f => fs.readFileSync(path.join(ROOT, f), 'utf8').replace(/\r\n/g, '\n');

// The text of a top-level function: from its head to the first later "}" at the start of a line.
function cut(src, name) {
  const i = src.indexOf(`\nfunction ${name}(`);
  if (i < 0) return '';
  return src.slice(i + 1, src.indexOf('\n}', i) + 2);
}

function translateCard(page, measure, theta, cer, direction) {
  const src = read(page), box = { innerHTML: '' };
  const c = vm.createContext({
    Math, isFinite, parseFloat, pnorm: () => 0.5, showToast() {},
    AppState: { results: { measure, direction, pooled: { theta, se: 0.1 } } },
    document: { getElementById: id => (id === 'clinicalCER' ? { value: String(cer) } : box) },
  });
  vm.runInContext(cut(src, 'clinicalTranslation') + '\n' + cut(src, 'resultHigherIsBetter') + '\n' + cut(src, 'runClinicalTranslation') + '\nrunClinicalTranslation();', c);
  const m = /<strong>(NN[^<]*):<\/strong> ([^<]*)</.exec(box.innerHTML);
  return { label: m[1], value: Number(m[2]) };
}

for (const page of PAGES) {
  for (const r of REF.nnt) {
    test(`${path.dirname(page)} Translate card: ${r.measure} ${r.effect} at a control risk of ${r.cer} is ${r.nnt < 0 ? 'NNH' : 'NNT'}`, () => {
      const theta = r.measure === 'RD' ? r.effect : Math.log(r.effect);
      const got = translateCard(page, r.measure, theta, r.cer);
      assert.equal(got.value, Math.round(Math.abs(r.nnt)));
      assert.equal(got.label, r.nnt < 0 ? 'NNH (harm)' : 'NNT');
    });
  }
}

// "Compute Clinical" card of the same page: its label and number.
function clinicalCard(page, measure, theta, cer, direction) {
  const src = read(page), box = { innerHTML: '' };
  const c = vm.createContext({
    Math, isFinite, parseFloat, console: { log() {}, error() {} }, showToast() {}, event: undefined,
    AppState: { results: { measure, direction, pooled: { theta, se: 0.1 } } },
    document: { getElementById: id => (id === 'clinicalCER' ? { value: String(cer) } : box) },
  });
  vm.runInContext(cut(src, 'resultHigherIsBetter') + '\n' + cut(src, 'computeClinical') + '\ncomputeClinical();', c);
  return /stat-card__label">(NN[^<]*)</.exec(box.innerHTML)[1];
}

for (const page of PAGES) {
  test(`${path.dirname(page)} NNT cards: with "higher is better", more events are the benefit`, () => {
    // Response 20% on control: OR/RR 2 and RD +0.1 mean more responders; 0.5 and -0.1 mean fewer.
    for (const [measure, more, fewer] of [['OR', Math.log(2), Math.log(0.5)], ['RR', Math.log(2), Math.log(0.5)], ['RD', 0.1, -0.1]]) {
      for (const [direction, theta, benefit] of [['higher', more, true], ['higher', fewer, false], ['lower', more, false], ['lower', fewer, true], [undefined, fewer, true]]) {
        const what = `${measure} ${theta} ${direction}`;
        assert.equal(translateCard(page, measure, theta, 0.2, direction).label, benefit ? 'NNT' : 'NNH (harm)', what);
        assert.equal(clinicalCard(page, measure, theta, 0.2, direction), benefit ? 'NNT (benefit)' : 'NNH (harm)', what);
      }
    }
  });
}

function exporter() {
  const src = read(BUNDLE);
  const c = vm.createContext({ Math, Date, JSON });
  vm.runInContext(['isRatioBasedMeasure', 'rExportPyBackTransform', 'generatePythonCode', 'generateStataCode'].map(n => cut(src, n)).join('\n'), c);
  return c;
}
// Risk differences of dat.bcg (metadat) and R: rma(yi, vi, method = "DL").
const T = [[4, 119, 11, 128], [6, 300, 29, 274], [3, 228, 11, 209], [62, 13536, 248, 12619], [33, 5036, 47, 5761],
  [180, 1361, 372, 1079], [8, 2537, 10, 619], [505, 87886, 499, 87892], [29, 7470, 45, 7232], [17, 1699, 65, 1600],
  [186, 50448, 141, 27197], [5, 2493, 3, 2338], [27, 16886, 29, 17825]];
const BCG = { measure: 'RD', yi: [], vi: [] };
for (const [a, b, c, d] of T) {
  const p1 = a / (a + b), p2 = c / (c + d);
  BCG.yi.push(p1 - p2); BCG.vi.push(p1 * (1 - p1) / (a + b) + p2 * (1 - p2) / (c + d));
}
const RD_DL = { mu: -7.05526356609550e-3, se: 1.56339020718952e-3, tau2: 1.87347499331202e-5, I2: 95.6596235198583 };

function dl(y, v) {
  const w = v.map(x => 1 / x), s = a => a.reduce((p, q) => p + q, 0);
  const sw = s(w), fe = s(w.map((x, i) => x * y[i])) / sw, Q = s(w.map((x, i) => x * (y[i] - fe) ** 2)), k = y.length;
  const tau2 = Math.max(0, (Q - (k - 1)) / (sw - s(w.map(x => x * x)) / sw));
  const wr = v.map(x => 1 / (x + tau2)), swr = s(wr);
  return { mu: s(wr.map((x, i) => x * y[i])) / swr, se: Math.sqrt(1 / swr), tau2, I2: 100 * (Q - (k - 1)) / Q };
}
const same = (got) => { for (const key of Object.keys(RD_DL)) assert.ok(Math.abs(got[key] / RD_DL[key] - 1) < 1e-9, `${key}: ${got[key]}, R ${RD_DL[key]}`); };

test('Pairwiseai Python export: the data give metafor\'s DL result for risk differences of large trials', () => {
  const py = exporter().generatePythonCode(BCG);
  const arr = name => JSON.parse(new RegExp(`^${name} = np\\.array\\((\\[.*\\])\\)$`, 'm').exec(py)[1]);
  assert.ok(arr('vi').every(v => v > 0));
  same(dl(arr('yi'), arr('vi')));
});

test('Pairwiseai Stata export: the data rows give the same result, read as doubles', () => {
  const st = exporter().generateStataCode(BCG);
  assert.match(st, /^input str40 study double yi double sei$/m);
  assert.match(st, /^gen double vi = sei\^2$/m);
  const rows = st.split('\nend\n')[0].split('double sei\n')[1].split('\n').map(l => l.split('" ')[1].split(' ').map(Number));
  same(dl(rows.map(r => r[0]), rows.map(r => r[1] ** 2)));
});

test('Pairwiseai Python export: exp() only for a ratio measure', () => {
  const c = exporter(), d = m => c.generatePythonCode({ measure: m, yi: [0.1, 0.2], vi: [0.01, 0.02] });
  for (const m of ['OR', 'RR', 'HR']) assert.match(d(m), new RegExp(`^bt = np\\.exp\\n[^]*print\\(f"${m}: \\{bt\\(theta_re\\)`, 'm'));
  for (const m of ['RD', 'MD', 'SMD']) assert.doesNotMatch(d(m), /np\.exp|log scale/);
});

test('Pairwiseai Python and Stata exports: P(benefit) follows the direction of benefit', () => {
  const c = exporter(), r = direction => ({ measure: 'SMD', direction, yi: [0.4, 0.5], vi: [0.01, 0.02] });
  const py = d => /^P_benefit = .*$/m.exec(c.generatePythonCode(r(d)))[0], st = d => /^local P_benefit = .*$/m.exec(c.generateStataCode(r(d)))[0];
  assert.match(py('lower'), /norm\.cdf\(0, loc=theta_re/); assert.match(py('higher'), /norm\.sf\(0, loc=theta_re/);
  assert.equal(st('lower'), "local P_benefit = normal((0 - `theta') / `se')");
  assert.equal(st('higher'), "local P_benefit = normal((`theta' - 0) / `se')");
});
