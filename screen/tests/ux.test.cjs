// Synthetic inputs exercise the first-run/interoperability helpers; they are not research evidence.
const {test} = require('node:test');
const assert = require('node:assert/strict');
const UX = require('../ux.js');

test('AI-ranking gate counts up to two relevant and two irrelevant labels', () => {
  assert.equal(UX.gate([]).text, 'Label 2 relevant and 2 irrelevant to start AI ranking: 0/2, 0/2.');
  const partial = UX.gate([1, null, 0, 0, 0]);
  assert.equal(partial.met, false);
  assert.equal(partial.text, 'Label 2 relevant and 2 irrelevant to start AI ranking: 1/2, 2/2.');
  const met = UX.gate([1, 1, 0, 0, 0]);
  assert.equal(met.met, true);
  assert.equal(met.inc, 2); assert.equal(met.exc, 3);
});

test('progress counts irrelevant decisions since the most recent relevant one, in decision-time order', () => {
  const p = UX.progress([
    {d: 'exclude', at: '2026-01-01T00:00:05Z'},
    {d: 'include', at: '2026-01-01T00:00:02Z'},
    {d: 'exclude', at: '2026-01-01T00:00:03Z'},
    {d: 'maybe', at: '2026-01-01T00:00:04Z'},
    {d: '', at: ''},
    {d: 'include', at: '2026-01-01T00:00:01Z'}
  ]);
  assert.deepEqual([p.screened, p.relevant, p.irrelevant, p.maybe, p.sinceLastRelevant, p.anyRelevant, p.untimed],
    [5, 2, 2, 1, 2, true, 0]);
  // A newer include resets the run; untimed (imported) decisions are ordered first.
  const q = UX.progress([{d: 'include', at: ''}, {d: 'exclude', at: ''}, {d: 'exclude', at: '2026-01-01T00:00:01Z'}]);
  assert.equal(q.sinceLastRelevant, 2); assert.equal(q.untimed, 2);
  const none = UX.progress([{d: 'exclude', at: '2026-01-01T00:00:01Z'}]);
  assert.equal(none.anyRelevant, false);
});

test('ASReview label columns and values are recognised; other values are treated as unseen', () => {
  for (const name of ['included', 'label_included', 'final_included', 'asreview_label', 'Label', 'include'])
    assert.notEqual(UX.labelColumn(['title', 'abstract', name]), -1, name);
  assert.equal(UX.labelColumn(['title', 'abstract', 'labels']), -1);
  assert.equal(UX.labelColumn(['asreview_label', 'included']), 0, 'asreview_label wins');
  assert.deepEqual(['1', '0', '', '1.0', ' 0 ', '-1', 'RCT', null].map(UX.parseLabel), [1, 0, null, 1, 0, null, null, null]);
  assert.equal(UX.risNoteLabel('ASReview_relevant'), 1);
  assert.equal(UX.risNoteLabel('some note; ASReview_irrelevant'), 0);
  assert.equal(UX.risNoteLabel('ASReview_not_seen'), null);
  assert.equal(UX.risNoteLabel('relevant'), null);
});

test('ASReview CSV export uses recognised columns, 1/0/blank labels and neutralises formulas', () => {
  const csv = UX.asreviewCSV([
    {title: 'A', abstract: 'x', authors: ['Doe J', 'Roe K'], year: '2020', journal: 'J', doi: '10.1/a', d: 'include'},
    {title: '=HYPERLINK("bad")', abstract: '', authors: [], year: '', journal: '', doi: '', d: 'exclude'},
    {title: 'C', abstract: '', authors: [], year: '', journal: '', doi: '', d: 'maybe'},
    {title: 'D', abstract: '', d: ''}
  ], r => r.d).split('\n');
  assert.equal(csv[0], '"title","abstract","authors","year","journal","doi","included"');
  assert.equal(csv[1], '"A","x","Doe J; Roe K","2020","J","10.1/a","1"');
  assert.ok(csv[2].startsWith('"\'=HYPERLINK(""bad"")"') && csv[2].endsWith(',"0"'));
  assert.ok(csv[3].endsWith(',""'), 'maybe exports as unlabelled');
  assert.ok(csv[4].endsWith(',""'));
});

test('detected format names follow the import parser order', () => {
  assert.equal(UX.formatName('TY  - JOUR\nTI  - x\nER  - ', 'a.txt'), 'RIS');
  assert.equal(UX.formatName('PMID- 1\nTI  - x', 'a.txt'), 'PubMed/MEDLINE (nbib)');
  assert.equal(UX.formatName('﻿[{"title":"x"}]', 'a.json'), 'JSON');
  assert.equal(UX.formatName('title,abstract\nx,y', 'a.csv'), 'CSV');
  assert.equal(UX.formatName('anything', 'export.ris'), 'RIS');
});

// Codex verdict on #147 (8c01e352): turning on semantic ranking with automatic retraining off clears every
// score (hybrid-ui.js refresh) and changes the hybrid status line, without a screen-state event. The strip
// kept saying "AI ranking is current" with its update button hidden. Runs ux-ui.js against DOM stand-ins.
test('strip stops saying the ranking is current once the hybrid ranker discards its scores', () => {
  const fs = require('node:fs'), path = require('node:path'), vm = require('node:vm');
  const els = new Map(), observers = [];
  const el = id => { if (!els.has(id)) els.set(id, {id, textContent: '', hidden: false, disabled: false, checked: false, value: '',
    handlers: {}, addEventListener(t, f) { this.handlers[t] = f; }, click() { if (this.handlers.click) this.handlers.click(); }, dispatchEvent() {}}); return els.get(id); };
  const records = ['include', 'include', 'exclude', 'exclude', '', ''].map((d, i) => ({id: 'r' + i, d, hybridScore: 0.5}));
  const state = {records, mode: 'single', stage: 'ta', sort: 'hybrid', hybrid: {auto: false, run: {version: 1}}};
  const window = {ScreenUX: UX, ScreenWorkflow: {stageData: r => ({r1: {d: r.d, at: ''}})},
    ScreenBridge: {state: () => state, eligible: () => records, label: r => r.d === 'include' ? 1 : r.d === 'exclude' ? 0 : null, save() {}, render() {}},
    MutationObserver: class { constructor(fn) { observers.push(fn); } observe() {} }, addEventListener() {}};
  const context = {window, MutationObserver: window.MutationObserver, document: {getElementById: el}, Event: class {}};
  vm.runInNewContext(fs.readFileSync(path.resolve(__dirname, '../ux-ui.js'), 'utf8'), context);
  assert.match(el('ux-gate').textContent, /^AI ranking is current/);
  assert.equal(el('ux-start-ai').hidden, true);
  // hybrid-ui.js: $('hy-semantic').onchange -> refresh() nulls the scores and marks the run stale, then
  // message('hy-status', 'Ranking settings changed; retrain.'). No training is running.
  records.forEach(r => { r.hybridScore = null; }); state.hybrid.run.stale = true;
  el('hy-status').textContent = 'Ranking settings changed; retrain.';
  assert.equal(observers.length, 1);
  observers[0]();
  assert.doesNotMatch(el('ux-gate').textContent, /AI ranking is current/);
  assert.match(el('ux-gate').textContent, /out of date/);
  assert.equal(el('ux-start-ai').hidden, false);
  assert.equal(el('ux-start-ai').disabled, false);
  assert.equal(el('ux-start-ai').textContent, 'Update AI ranking');
});
