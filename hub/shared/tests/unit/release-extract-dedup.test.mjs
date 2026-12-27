// Two faults found on main before the release: the extractor's sample size, and a delimited export read as comma text.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const page = (name) => readFileSync(new URL(`../../../../${name}/index.html`, import.meta.url), 'utf8');
const cut = (html, from, to) => { const a = html.indexOf(from), b = html.indexOf(to); assert.ok(a > 0 && b > a, from); return html.slice(a, b); };
const x = vm.createContext({});
vm.runInContext(cut(page('extract'), '    function num(s)', '    // ---- event counts') + '\nthis.f = extractSampleSizes;', x);
const read = (t) => { const r = x.f(t); return [r.total, [...r.perArm]]; };

test('places and years are not the sample size', () => {
  assert.deepEqual(read('5,432 women were screened using HPV testing; 12 clinics were recruited.'), [5432, []]);
  assert.deepEqual(read('5,432 women were screened using HPV testing; 3 clinics were recruited.'), [5432, []]);
  assert.deepEqual(read('5,432 women were screened; women from 2019 were included.'), [5432, []]);
});

test('"screened for study eligibility" is a screening count', () => {
  assert.deepEqual(read('Patients (n=600) were screened for study eligibility; 412 patients were randomized.'), [412, []]);
});

test('two arm counts and no total: the total is their sum', () => {
  assert.deepEqual(read('120 randomized in arm A (drug) vs 120.'), [240, [120, 120]]);
  assert.deepEqual(read('120 patients were randomized to arm A and followed for 12 months vs 118 in arm B.'), [238, [120, 118]]);
});

test('numbers that are not arms are not added', () => {
  for (const t of ['120 patients were randomized to arm A between 2015 and 2018.',
    '120 patients were randomized to arm A, with mean ages of 60 and 62.',
    '120 patients were assigned to group A and treated on days 1, 8 and 15.',
    '100 patients were randomized to arm A, 100 to arm B and 100 to arm C.',
    '120 patients were randomized to arm A vs 120 to arm B, and 120 to arm C.',
    '80 patients were randomized to arm B and received 5 mg versus 10.']) {
    assert.ok([null, 80, 100, 120].includes(read(t)[0]), t + ' -> ' + read(t)[0]);
    assert.deepEqual(read(t)[1], [], t);
  }
  assert.deepEqual(read('Patients (n=600) were assessed for trial eligibility; 412 were randomized.'), [412, []]);
});

test('controls: a written total is kept', () => {
  assert.deepEqual(read('240 patients were enrolled; 120 randomized to arm A and 120 to arm B.'), [240, []]);
  assert.deepEqual(read('In all 2019 patients were randomized.'), [2019, []]);
});

const d = vm.createContext({});
const dedup = page('citation-dedup');
vm.runInContext(cut(dedup, '    function parseInput(text, format)', '    // Header synonyms') +
  cut(dedup, '    const CSV_HEADER_ALIASES', '    const LEARNED_W') + '\nthis.f = parseInput;', d);

test('a delimited export with a header in another language is refused, not read line by line', () => {
  for (const s of [';', '\t', '|']) {
    const text = ['id;Titel;Autoren;Jahr', '1;Aspirin trial;Smith, J.;2019', '2;Aspirin trial;Smith, J.;2019'].join('\n').replaceAll(';', s);
    assert.throws(() => d.f(text, 'csv'), /delimited/, JSON.stringify(s));
  }
  assert.throws(() => d.f('Nr;Titel;Autor;Erschienen\n1;Aspirin trial;Smith, J.;2019', 'csv'), /semicolon-delimited/);
});

test('control: comma text is still read, with or without a header', () => {
  assert.equal(d.f('id,title,authors,year\n1,"Aspirin; a; trial",Smith,2019', 'csv').length, 1);
  assert.equal(d.f('1,Aspirin trial; the B; C study,Smith,2019', 'csv').length, 1);
});
