// Requirements for the Dataset rates plot panel (gsdesign/dataset-plot.js). Bar heights are the entered counts;
// no number here is an R reference. rpact layout parity is a separate, held oracle test.
'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { open, snapshot } = require('./page-harness.cjs');
const fs = require('node:fs');
const path = require('node:path');
const engine = () => require('../dataset-plot.js');
const help = 'stage,group,n,events\n1,1,8,3\n1,2,11,8\n2,1,10,5\n2,2,13,10\n3,1,9,5\n3,2,12,12\n4,1,11,6\n4,2,13,12';
const clone = x => JSON.parse(JSON.stringify(x));
function descendants(el) { return [el, ...el.children.flatMap(descendants)]; }
// Layout REQUIREMENT (not an rpact parity claim): within each stage, one slot per group, in group order,
// equal widths, non-overlapping, inside (stage - 0.5, stage + 0.5) and centred on the stage; an absent
// (NA) pair keeps its slot.
function assertSlots(m) {
  for (let s = 1; s <= m.stages; s++) {
    const rows = m.rows.filter(r => r.stage === s);
    assert.deepEqual(rows.map(r => r.group), Array.from({ length: m.groups }, (_, i) => i + 1), `stage ${s} groups`);
    const w = rows[0].xmax - rows[0].xmin;
    assert.ok(w > 0);
    rows.forEach((r, i) => {
      assert.ok(Math.abs((r.xmax - r.xmin) - w) < 1e-12, 'equal widths');
      assert.ok(Math.abs(r.x - (r.xmin + r.xmax) / 2) < 1e-12, 'x is the slot centre');
      assert.ok(r.xmin > s - 0.5 && r.xmax < s + 0.5, `stage ${s} slot inside its stage`);
      if (i) assert.ok(r.xmin >= rows[i - 1].xmax - 1e-12, 'slots do not overlap and keep group order');
    });
    assert.ok(Math.abs((rows[0].xmin + rows[rows.length - 1].xmax) / 2 - s) < 1e-12, `stage ${s} centred`);
  }
}

test('rates are stage-specific sample-size and event bars, not cumulative counts or proportions', () => {
  const m = engine().compute(help);
  assert.equal(m.kind, 'rates');
  assert.equal(m.stages, 4); assert.equal(m.groups, 2);
  assert.deepEqual(m.rows.map(r => r.sampleSize), [8,11,10,13,9,12,11,13]);
  assert.deepEqual(m.rows.map(r => r.events), [3,8,5,10,5,12,6,12]);
  assert.deepEqual(m.rows.map(r => r.stage), [1,1,2,2,3,3,4,4]);
  assert.deepEqual(m.rows.map(r => r.group), [1,2,1,2,1,2,1,2]);
  assertSlots(m);
});

test('one group supports zero/all events and uses stage centres', () => {
  const m = engine().compute('stage,group,n,events\n1,1,10,0\n2,1,20,20');
  assert.equal(m.groups, 1);
  assert.deepEqual(m.rows.map(r => r.x), [1,2]);
  assert.deepEqual(m.rows.map(r => r.events), [0,20]);
});

test('unordered valid rows are keyed by stage/group; BOM and CRLF are accepted', () => {
  const rows = help.split('\n');
  assert.deepEqual(engine().compute('\uFEFF' + [rows[0], ...rows.slice(1).reverse()].join('\r\n') + '\r\n'), engine().compute(help));
});

test('invalid or ambiguous counts are refused with row/field context', () => {
  for (const [row, re] of [
    ['1,1,10,11', /line 2.*events.*sample size/i],
    ['1,1,0,0', /line 2.*n/i],
    ['1,1,10,-1', /line 2.*events/i],
    ['1,1,10,1.5', /line 2.*events.*whole/i],
    ['1,1,10.5,1', /line 2.*n.*whole/i],
    // Fractional counts are refused, never truncated.
    ['1,1,10.5,2.5', /line 2.*n.*whole/i],
    ['1,1,,1', /line 2.*n/i],
    ['1,1,10,', /line 2.*events/i],
    ['1,1,1e309,1', /line 2.*n/i],
    ['1,1,NaN,1', /line 2.*n/i],
    ['1,1,Infinity,1', /line 2.*n/i],
    ['1,1,0x10,1', /line 2.*n/i],
    ['1,1,1000000001,1', /line 2.*n/i],
    ['1,1,10,2junk', /line 2.*events/i],
    ['1,1,10,1,5', /line 2.*four/i],
    ['1;1;10;1', /line 2.*four/i],
    ['1,1,10,<svg onload=alert(1)>', /line 2.*events/i]
  ]) assert.throws(() => engine().compute('stage,group,n,events\n' + row), re, row);
});

test('duplicate, missing, noncontiguous or excessive stage/group rows are refused', () => {
  for (const [text, re] of [
    ['1,1,10,1\n1,1,10,2', /duplicate/i],
    ['1,1,10,1\n2,1,10,2\n2,2,10,2', /stage 1.*group 2/i],
    ['2,1,10,1', /stage 1/i],
    ['1,2,10,1', /group 1/i],
    ['1,21,10,1', /group/i],
    ['21,1,10,1', /stage/i],
    ['1,1,10,1\n\n2,1,10,1', /line 3/i]
  ]) assert.throws(() => engine().compute('stage,group,n,events\n' + text), re);
  assert.throws(() => engine().compute(''), /header/i);
  assert.throws(() => engine().compute('stage,group,n,events'), /row/i);
  assert.throws(() => engine().compute('x'.repeat(65537)), /64 KiB/);
});

test('means and survival inputs are explicitly refused rather than reinterpreted as rates', () => {
  assert.throws(() => engine().compute('stage,group,n,mean,sd\n1,1,20,1,2'), /means.*not supported/i);
  assert.throws(() => engine().compute('stage,events,logRanks\n1,20,1'), /survival.*not supported/i);
});

test('multi-arm rates retain absent group slots and render NA as absent, never zero', async () => {
  const csv = 'stage,group,n,events\n1,1,23,15\n1,2,25,19\n1,3,22,12\n2,1,25,12\n2,2,NA,NA\n2,3,29,13';
  const m = engine().compute(csv);
  assert.equal(m.groups, 3);
  assertSlots(m);
  assert.equal(m.rows[4].sampleSize, null); assert.equal(m.rows[4].events, null);
  const p = open(); await p.set('dataset-data', csv); await p.els['dataset-run'].click();
  assert.equal(p.els['dataset-results'].hidden, false);
  const bars = descendants(p.els['dataset-plot']).filter(e => e.tagName === 'rect');
  assert.equal(bars.length, 10);
  assert.ok(bars.every(b => !(b.getAttribute('data-stage') === '2' && b.getAttribute('data-group') === '2')));
  assert.deepEqual(p.els['dataset-table-body'].children[4].children.map(c => c.textContent), ['2','2','NA','NA']);
  assert.match(p.els['dataset-plot'].textContent, /NA/);
  assert.match(engine().buildR(csv), /n2 = c\(25, NA\)/);
  assert.match(engine().buildR(csv), /events2 = c\(19, NA\)/);
  assert.match(engine().buildR(csv), /n3 = c\(22, 29\)/);
});

test('missing multi-arm counts must be explicit paired NA with observed stages and groups', () => {
  const prefix = 'stage,group,n,events\n1,1,10,2\n1,2,11,3\n1,3,12,4\n2,1,10,1\n2,2,11,2\n';
  for (const row of ['2,3,NA,2', '2,3,12,NA', '2,3,,', '2,3,NaN,NaN']) {
    assert.throws(() => engine().compute(prefix + row), /line 7/i, row);
  }
  assert.throws(() => engine().compute('stage,group,n,events\n1,1,10,2\n1,2,11,3\n1,3,NA,NA'), /group 3.*observed/i);
  assert.throws(() => engine().compute(prefix.replace('2,1,10,1','2,1,NA,NA').replace('2,2,11,2','2,2,NA,NA') + '2,3,NA,NA'), /stage 2.*observed/i);
  assert.throws(() => engine().compute('stage,group,n,events\n1,1,10,2\n2,1,NA,NA'), /NA.*three/i);
});

test('20 groups by 20 stages preserve every count and readable group slots', async () => {
  const rows = [];
  for (let s = 1; s <= 20; s++) for (let g = 1; g <= 20; g++) rows.push(`${s},${g},${100 + g + s},${g + s}`);
  const csv = 'stage,group,n,events\n' + rows.join('\n');
  const m = engine().compute(csv);
  assert.equal(m.rows.length, 400); assert.equal(m.groups, 20); assert.equal(m.stages, 20);
  assert.deepEqual([m.rows[399].sampleSize,m.rows[399].events], [140,40]);
  assertSlots(m);
  const p = open(); await p.set('dataset-data', csv); await p.els['dataset-run'].click();
  assert.equal(p.els['dataset-table-body'].children.length, 400);
  const bars = descendants(p.els['dataset-plot']).filter(e => e.tagName === 'rect');
  assert.equal(bars.length, 800);
  assert.ok(Number(bars[0].getAttribute('width')) >= 24, 'group labels need visible slots');
  assert.match(engine().buildR(csv), /n20 = c\(121, 122/);
});

test('page plots every rate row as SVG bars and exposes the same numbers in a labelled table', async () => {
  const p = open();
  assert.ok(p.els['dataset-data'], 'dataset controls must be present');
  p.els['dataset-data'].value = help;
  await p.els['dataset-run'].click();
  assert.equal(p.els['dataset-results'].hidden, false);
  assert.equal(p.els['dataset-table-body'].children.length, 8);
  const svg = p.els['dataset-plot'];
  assert.equal(svg.getAttribute('role'), 'img');
  assert.equal(svg.getAttribute('aria-labelledby'), 'dataset-plot-title dataset-plot-desc');
  const bars = descendants(svg).filter(e => e.tagName === 'rect');
  assert.equal(bars.length, 16);
  assert.deepEqual(bars.map(e => Number(e.getAttribute('data-value'))), [8,3,11,8,10,5,13,10,9,5,12,12,11,6,13,12]);
  for (const r of bars) for (const key of ['x','y','width','height']) assert.ok(Number.isFinite(Number(r.getAttribute(key))));
  assert.match(svg.textContent, /Stage/); assert.match(svg.textContent, /Count/);
  assert.match(p.els['dataset-status'].textContent, /8.*rows/i);
  assert.equal(p.els['dataset-status'].getAttribute('role'), 'status');
  assert.equal(p.els['dataset-status'].getAttribute('aria-live'), 'polite');
});

test('invalid input and edits remove previous plot/table/export; malicious text is never HTML', async () => {
  const p = open();
  p.els['dataset-data'].value = help; await p.els['dataset-run'].click();
  await p.set('dataset-data', 'stage,group,n,events\n1,1,10,<img src=x onerror=alert(1)>');
  assert.equal(p.els['dataset-results'].hidden, true);
  assert.equal(p.els['dataset-table-body'].children.length, 0);
  assert.equal(p.els['dataset-plot'].children.length, 0);
  assert.equal(p.els['dataset-rscript'].disabled, true);
  await p.els['dataset-run'].click();
  assert.equal(p.els['dataset-data'].getAttribute('aria-invalid'), 'true');
  assert.match(p.els['dataset-status'].textContent, /line 2.*events/i);
  assert.ok(!p.els['dataset-status'].textContent.includes('<img'));
  assert.equal(p.els['dataset-results'].hidden, true);
  await p.els['dataset-rscript'].click();
  assert.match(p.els['dataset-status'].textContent, /plot.*valid/i);
});

test('example and R download reconstruct the entered counts for rpact::plot, without installation or computed outputs', async () => {
  const p = open(); await p.els['dataset-example'].click();
  assert.equal(p.els['dataset-data'].value, help);
  assert.equal(p.els['dataset-results'].hidden, true);
  await p.els['dataset-run'].click();
  assert.equal(p.els['dataset-rscript'].disabled, false);
  const script = engine().buildR(help);
  assert.match(script, /rpact::getDataset\(/);
  assert.match(script, /n1 = c\(8, 10, 9, 11\)/);
  assert.match(script, /events2 = c\(8, 10, 12, 12\)/);
  assert.match(script, /plot\(dataset/);
  assert.doesNotMatch(script, /install\.packages|page\s*<-|eval\(parse/);
  assert.match(engine().buildR('stage,group,n,events\n1,1,10,2'), /n = c\(10\)/);
  await p.els['dataset-rscript'].click();
  assert.match(p.els['dataset-status'].textContent, /downloaded/i);
});

test('dataset actions leave all existing defaults, output text, SVG and seeded simulation unchanged', async () => {
  const p = open(); await p.els.simrun.click();
  const expected = JSON.parse(fs.readFileSync(path.join(__dirname, 'default-before.json'), 'utf8'));
  assert.deepEqual(snapshot(p), expected);
  const design = p.context._almLastGSD;
  const exported = clone(p.context._almGSDExport);
  await p.els['dataset-example'].click(); await p.els['dataset-run'].click();
  assert.deepEqual(snapshot(p), expected);
  await p.set('dataset-data', 'bad'); await p.els['dataset-run'].click();
  assert.deepEqual(snapshot(p), expected);
  assert.equal(p.context._almLastGSD, design);
  assert.deepEqual(clone(p.context._almGSDExport), exported);
});

test('renderer never parses user text as HTML (no innerHTML, insertAdjacentHTML or eval)', () => {
  const js = fs.readFileSync(path.join(__dirname, '..', 'dataset-plot.js'), 'utf8');
  assert.doesNotMatch(js, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/);
});
