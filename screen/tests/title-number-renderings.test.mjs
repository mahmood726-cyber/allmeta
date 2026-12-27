// Run from the repository root: node --test screen/tests/title-number-renderings.test.mjs
// One title, written differently by two databases, is still one title. Main merges these pairs and the
// title-number gate must too: a dash used as a minus ("–20", "‐20"), PubMed's "10(9)/L" for a lost
// superscript, "+/-" for "±", a spaced minus, "phase III" for "phase 3", and a comma or a space between
// two numbers. Numbers that differ under every reading still block the merge.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const html = readFileSync(new URL('../index.html', import.meta.url), 'utf8');
const start = html.indexOf('    // ---- dedup math'), end = html.indexOf('    function runDedup()');
const ctx = vm.createContext({});
vm.runInContext(html.slice(start, end) + '\nthis.dedupCore = dedupCore;', ctx);
const R = (id, title) => ({ id, title, authors: ['Smith J'], year: '2020', doi: '' });
const dups = (a, b, filler) => {
  const recs = [R('a', a), R('b', b)];
  if (filler) for (let i = 0; i < 70; i++) recs.push({ id: 'z' + i, title: 'Unrelated filler record number ' + 'abcdefghij'[i % 10] + ' about topic ' + 'klmnopqrst'[(i / 10) | 0], authors: ['Filler F'], year: '1999', doi: '' });
  ctx.dedupCore(recs, {});
  return recs.slice(0, 2).map(r => r.dup ? r.dupOf : '-').join(' ');
};
const sub = (t, s) => t.replace('%s', s);

for (const filler of [false, true]) {
  const path = filler ? ' (blocked path)' : '';
  test('an en dash, em dash, hyphen or figure dash used as a minus is a minus' + path, () => {
    const t = 'Effects of storage at %s °C on vaccine potency and stability in clinical practice';
    for (const dash of ['–', '—', '‐', '‑', '‒', '−']) assert.equal(dups(sub(t, dash + '20'), sub(t, '-20'), filler), '- a', 'U+' + dash.charCodeAt(0).toString(16));
    assert.equal(dups(sub(t, '–20'), sub(t, '20'), filler), '- -');
    assert.equal(dups(sub(t, '–20'), sub(t, '-80'), filler), '- -');
    const l = 'Change in LDL cholesterol of %s mmol/L and vascular events: a meta-analysis of statin trials';
    assert.equal(dups(sub(l, '-1.0'), sub(l, '–1.0'), filler), '- a');
    assert.equal(dups(sub(l, '–1.0'), sub(l, '–1.5'), filler), '- -');
  });
  test('a dash between two numbers is a range, not a sign' + path, () => {
    assert.equal(dups('Mortality trends in adults aged 18–65 years, 1990–2019: a systematic analysis',
      'Mortality trends in adults aged 18-65 years, 1990-2019: a systematic analysis', filler), '- a');
    assert.equal(dups('Mortality trends in adults aged 18–65 years, 1990–2019: a systematic analysis',
      'Mortality trends in adults aged 18–75 years, 1990–2019: a systematic analysis', filler), '- -');
  });
  test('a power of ten written "10(9)", "10^9", "10⁹" or "109" is one number' + path, () => {
    const t = 'Platelet count below 50 × %s/L and bleeding risk in adults with immune thrombocytopenia';
    for (const form of ['109', '10⁹', '10^9', '10(^9)', '10 (9)']) assert.equal(dups(sub(t, '10(9)'), sub(t, form), filler), '- a', form);
    assert.equal(dups(sub(t, '10(9)'), sub(t, '10(6)'), filler), '- -');
    assert.equal(dups(sub(t, '10(9)'), sub(t, '109').replace('50', '20'), filler), '- -');
    const n = 'Detection of circulating tumour DNA at a variant allele fraction of %s in early breast cancer';
    assert.equal(dups(sub(n, '10(-4)'), sub(n, '10⁻⁴'), filler), '- a');
    assert.equal(dups(sub(n, '10(-4)'), sub(n, '10(-6)'), filler), '- -');
  });
  test('"+/-" is "±", not a minus' + path, () => {
    const t = 'Blood pressure lowering by 10 %s mm Hg in adults with resistant hypertension: a cohort';
    assert.equal(dups(sub(t, '+/-5'), sub(t, '±5'), filler), '- a');
    assert.equal(dups(sub(t, '+/- 5'), sub(t, '± 5'), filler), '- a');
    assert.equal(dups(sub(t, '+/-5'), sub(t, '±8'), filler), '- -');
  });
  test('a minus written with a space before its number is still that minus' + path, () => {
    const l = 'Change in LDL cholesterol of %s mmol/L and vascular events: a meta-analysis of statin trials';
    assert.equal(dups(sub(l, '-1.0'), sub(l, '- 1.0'), filler), '- a');
    assert.equal(dups(sub(l, '−1.0'), sub(l, '– 1.0'), filler), '- a');
    assert.equal(dups(sub(l, '- 1.0'), sub(l, '-1.5'), filler), '- -');
    const b = 'Bone mineral density T-score below %s and fracture risk in postmenopausal women: a cohort';
    assert.equal(dups(sub(b, '-2.5'), sub(b, '- 2.5'), filler), '- a');
    assert.equal(dups('Long-term outcomes of the SPRINT trial -5 year follow-up of intensive blood pressure control',
      'Long-term outcomes of the SPRINT trial - 5 year follow-up of intensive blood pressure control', filler), '- a');
    assert.equal(dups('Omega-3 fatty acids and cardiovascular outcomes in adults with type 2 diabetes mellitus',
      'Omega -3 fatty acids and cardiovascular outcomes in adults with type 2 diabetes mellitus', filler), '- a');
    assert.equal(dups('Omega-3 fatty acids and cardiovascular outcomes in adults with type 2 diabetes mellitus',
      'Omega -6 fatty acids and cardiovascular outcomes in adults with type 2 diabetes mellitus', filler), '- -');
  });
  test('"phase III" is "phase 3"' + path, () => {
    const t = 'Dapagliflozin in type 2 diabetes: 52-week results of a phase %s trial';
    assert.equal(dups(sub(t, '3'), sub(t, 'III'), filler), '- a');
    assert.equal(dups(sub(t, '2/3'), sub(t, 'II/III'), filler), '- a');
    assert.equal(dups(sub(t, '2b'), sub(t, 'IIb'), filler), '- a');
    assert.equal(dups(sub(t, '2'), sub(t, 'III'), filler), '- -');
    assert.equal(dups(sub(t, '3'), sub(t, 'III').replace('52', '26'), filler), '- -');
  });
  test('a comma or a space between two numbers may separate them' + path, () => {
    const d = 'Effect of %s-dihydroxyvitamin D3 on bone density in postmenopausal women with osteoporosis';
    assert.equal(dups(sub(d, '1,25'), sub(d, '1, 25'), filler), '- a');
    assert.equal(dups(sub(d, '1,25'), sub(d, '1, 24'), filler), '- -');
    const c = 'A comparison of %s and 40 mg atorvastatin in adults with hypercholesterolaemia: a trial';
    assert.equal(dups(sub(c, '10, 20'), sub(c, '10,20'), filler), '- a');
    assert.equal(dups(sub(c, '10, 20'), sub(c, '10,80'), filler), '- -');
    const p = 'Phase %s mg dose-finding study of drug X in adults with rheumatoid arthritis and anaemia';
    assert.equal(dups(sub(p, '2 100'), sub(p, '2, 100'), filler), '- a');
    assert.equal(dups(sub(p, '2 100'), sub(p, '2, 200'), filler), '- -');
    assert.equal(dups(sub(p, '2 100'), sub(p, '3, 100'), filler), '- -');
  });
  test('a fraction written with spaces around its slash is that fraction' + path, () => {
    const t = 'Weekly dulaglutide %s mg and glycaemic control in adults with type 2 diabetes: a randomised trial';
    assert.equal(dups(sub(t, '1 / 2'), sub(t, '0.5'), filler), '- a');
    assert.equal(dups(sub(t, '1 / 2'), sub(t, '1/2'), filler), '- a');
    assert.equal(dups(sub(t, '5 / 160'), sub(t, '5/160'), filler), '- a');
    assert.equal(dups(sub(t, '1 / 4'), sub(t, '0.5'), filler), '- -');
    assert.equal(dups(sub(t, '5 / 160'), sub(t, '10 / 320'), filler), '- -');
  });
  test('"6 -12 months" may be the range 6 to 12' + path, () => {
    const t = 'Weight regain at %s months after stopping semaglutide in adults with obesity: a cohort study';
    assert.equal(dups(sub(t, '6 -12'), sub(t, '6-12'), filler), '- a');
    assert.equal(dups(sub(t, '6 -12'), sub(t, '6-24'), filler), '- -');
  });
}
