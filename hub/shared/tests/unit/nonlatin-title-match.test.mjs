// Title matching kept only a-z and 0-9, so unrelated titles in other scripts that share a Latin
// word or a number looked identical. search/ then dropped one of the two records, and the shared
// reviewer-file merge (shared/sr-collab-v1.js) put a decision on the wrong record.
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import vm from 'node:vm';

const root = new URL('../../../../', import.meta.url);
const html = readFileSync(new URL('search/index.html', root), 'utf8');
const start = html.indexOf('    function clean(s, cap)'), end = html.indexOf('    // ======== query expansion');
assert.ok(start > 0 && end > start, 'dedup code markers');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedup = dedup; this.normTitle = normTitle;', ctx);
const Collab = createRequire(import.meta.url)(fileURLToPath(new URL('shared/sr-collab-v1.js', root)));

const kept = titles => ctx.dedup(titles.map((title, i) => ({ source: ['EuropePMC', 'Crossref'][i], title, year: '2020', doi: '', authors: [] }))).filter(r => !r.dup).length;
const landed = (title, incoming) => {
  const records = [{ id: 'mine', title }];
  Collab.mergeReviewerFiles(records, [{ reviewer: 'r1', decisions: [{ id: 'other', title: incoming, d: 'exclude' }] }]);
  return !!records[0].r1;
};

const different = [
  ['糖尿病患者に対するSGLT2阻害薬の有効性 COVID-19', '高血圧患者に対する運動療法の安全性 SGLT2 COVID-19'],
  ['Эффективность метформина при COVID-19', 'Безопасность ивермектина при COVID-19'],
  ['糖尿病患者的二甲双胍治疗 2019', '高血压患者的运动疗法 2019'],
  ['Μετφορμίνη στον διαβήτη τύπου 2', 'Στατίνες στη στεφανιαία νόσο 2'],
  ['मधुमेह में मेटफॉर्मिन 2020', 'उच्च रक्तचाप में व्यायाम 2020'],
];
for (const [a, b] of different) {
  test(`different studies stay apart: ${a}`, () => {
    assert.equal(kept([a, b]), 2, 'search dedup');
    assert.equal(landed(a, b), false, 'reviewer decision');
  });
}

test('the same non-Latin title still matches', () => {
  for (const [a, b] of [
    ['糖尿病患者に対するSGLT2阻害薬の有効性', '糖尿病患者に対するSGLT2阻害薬の有効性。'],
    ['Эффективность метформина при COVID-19', 'ЭФФЕКТИВНОСТЬ МЕТФОРМИНА ПРИ COVID-19.'],
  ]) {
    assert.equal(kept([a, b]), 1);
    assert.equal(landed(a, b), true);
  }
});

test('control: plain English titles are normalised exactly as before', () => {
  const old = t => t.toLowerCase().replace(/[^a-z0-9 ]+/g, ' ');
  for (const t of ['Dapagliflozin in Patients with Heart Failure: 10-mg dose (DAPA-HF)', 'Low-dose vs. high-dose aspirin; a 2x2 trial']) {
    assert.equal(Collab.normTitle(t), old(t).split(/\s+/).filter(Boolean).join(' '));
    assert.equal(ctx.normTitle(t), ctx.normTitle(old(t)));
  }
});

test('accents and trade marks do not split one record in two', () => {
  assert.equal(kept(['Vestibular training in Ménière disease', 'Vestibular training in Meniere disease']), 1);
  assert.equal(kept(['Effect of Botox™ on spasticity', 'Effect of Botox on spasticity']), 1);
});
