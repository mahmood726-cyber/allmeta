import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';

const require = createRequire(import.meta.url);
const E = require('../../../../quantile-ma/pool-medians.js');
const root = new URL('../../../../', import.meta.url);

// Recording DOM for the real panel, with a VM watchdog for synchronous tick loops.
function panel(data, interval = 'normal', method = 'mm', tau = 'REML') {
  const els = new Map();
  function element(tag = 'div') {
    return { tagName: tag.toUpperCase(), style: {}, attrs: {}, children: [], value: '', textContent: '',
      setAttribute(k, v) { this.attrs[k] = String(v); }, getAttribute(k) { return this.attrs[k] ?? null; },
      append(...nodes) { this.children.push(...nodes); }, replaceChildren(...nodes) { this.children = nodes; },
      addEventListener() {} };
  }
  const el = id => { if (!els.has(id)) els.set(id, element()); return els.get(id); };
  const document = { readyState: 'complete', getElementById: el,
    createElement: element, createElementNS: (_, tag) => element(tag) };
  const ctx = vm.createContext({ document });
  for (const file of ['shared/upper-tail.js', 'shared/ma-core.js', 'quantile-ma/pool-medians.js']) {
    vm.runInContext(readFileSync(new URL(file, root), 'utf8'), ctx, { timeout: 1000 });
  }
  for (const [id, value] of Object.entries({ 'pm-data': data, 'pm-method': method, 'pm-level': '0.95',
    'pm-interval': interval, 'pm-cdmodel': 'RE', 'pm-estimand': 'median_g1', 'pm-tau': tau })) el(id).value = value;
  vm.runInContext('AlmPoolMedians.panel.calculate()', ctx, { timeout: 1000 });
  return { el, result: ctx.AlmPoolMedians.panel.last(),
    calculate: () => vm.runInContext('AlmPoolMedians.panel.calculate()', ctx, { timeout: 1000 }),
    last: () => ctx.AlmPoolMedians.panel.last() };
}

for (const sep of ['\t', ';']) {
  test(`digit-comma-digit study labels are preserved with separator ${JSON.stringify(sep)}`, () => {
    const data = ['study', 'med'].join(sep) + '\nSmith 2019,2020' + sep + '4\nJones' + sep + '6';
    const rows = E.parse(data).rows;
    assert.equal(rows[0].label, 'Smith 2019,2020');
    assert.equal(E.analyse(rows, { method: 'mm' }).est, 5);
    const { el, result } = panel(data);
    assert.equal(result.est, 5);
    assert.equal(el('pm-status').textContent, 'Calculated for 2 studies.');
    assert.match(E.csv(result), /study,"Smith 2019,2020",4,/);
  });

  test(`decimal commas in numeric columns remain refused with separator ${JSON.stringify(sep)}`, () => {
    assert.throws(() => E.parse('med' + sep + 'study\n4,5' + sep + 'Smith 2019,2020\n6' + sep + 'Jones'),
      e => e.refusal === true && /line 2.*comma between digits/.test(e.message));
  });
}

const survivalOverflow = 'study,med,med.ci.lb,med.ci.ub,med.ci.level\n' +
  'A,1e160,9.999999999e159,1.0000000001e160,0.95\n' +
  'B,2e160,1.9999999999e160,2.0000000001e160,0.95';

test('survival pooling refuses non-finite fits from finite study estimates and variances', () => {
  const rows = E.parse(survivalOverflow).rows;
  const studies = E.survivalStudies(rows, 'median_g1');
  assert.ok([...studies.yi, ...studies.vi].every(Number.isFinite));
  const refused = e => e.refusal === true && /survival.*numerical range/i.test(e.message);
  assert.throws(() => E.survival(rows, 'median_g1', 'DL', 0.95), refused);
  assert.throws(() => E.analyse(rows, { method: 'wald', estimand: 'median_g1', tau: 'DL' }), refused);
});

test('survival overflow clears prior results and disables download', () => {
  const p = panel(E.EXAMPLES.survival, 'normal', 'wald', 'DL');
  assert.ok(p.result);
  assert.equal(p.el('pm-csv').disabled, false);
  p.el('pm-data').value = survivalOverflow;
  assert.equal(p.calculate(), null);
  assert.equal(p.last(), null);
  assert.match(p.el('pm-status').textContent, /Not calculated:.*survival.*numerical range/i);
  assert.equal(p.el('pm-out').hidden, true);
  assert.equal(p.el('pm-csv').disabled, true);
});

for (const median of [1e16, -1e16, 0]) {
  test(`identical medians at ${median} have finite SVG coordinates`, () => {
    const { el, result } = panel(`med\n${median}\n${median}`);
    assert.equal(result.est, median);
    const points = el('pm-svg').children.filter(n => n.tagName === 'CIRCLE');
    assert.equal(points.length, 2);
    for (const p of points) {
      const x = Number(p.attrs.cx);
      assert.ok(Number.isFinite(x) && x >= 150 && x <= 580, `invalid study coordinate: ${p.attrs.cx}`);
    }
    for (const node of el('pm-svg').children) {
      assert.doesNotMatch(JSON.stringify(node.attrs), /NaN|Infinity/);
    }
  });
}

test('plot terminates for adjacent floating-point medians with finite advancing ticks', () => {
  const { el } = panel('med\n1\n1.0000000000000002');
  assert.equal(el('pm-status').textContent, 'Calculated for 2 studies.');
  const nodes = el('pm-svg').children;
  assert.ok(nodes.length < 100, `unbounded SVG: ${nodes.length}`);
  const ticks = nodes.filter(n => n.tagName === 'TEXT' && n.attrs['text-anchor'] === 'middle' && n.attrs['font-size'] === '10');
  assert.ok(ticks.length > 0);
  ticks.forEach((t, i) => {
    const x = Number(t.attrs.x);
    assert.ok(Number.isFinite(x) && x >= 150 && x <= 580);
    if (i) assert.ok(x > Number(ticks[i - 1].attrs.x), 'tick coordinates must advance');
  });
});

const good = { label: 'B', med: 6, q1: 3, q3: 9, n: 100 };
for (const [name, bad, reason] of [
  ['reversed quartiles', { med: 5, q1: 8, q3: 2, n: 100 }, /q1.*median.*q3/i],
  ['median outside quartiles', { med: 10, q1: 2, q3: 8, n: 100 }, /q1.*median.*q3/i],
  ['reversed limits', { medCiLb: 8, medCiUb: 2, alpha1: 0.025, alpha2: 0.025 }, /lower.*upper/i],
  ['tails summing above one', { medCiLb: 2, medCiUb: 8, alpha1: 0.8, alpha2: 0.8 }, /alpha.*sum/i],
  ['negative tail', { medCiLb: 2, medCiUb: 8, alpha1: -0.1, alpha2: 0.025 }, /alpha.*sum/i],
  ['tails summing to one', { medCiLb: 2, medCiUb: 8, alpha1: 0.2, alpha2: 0.8 }, /alpha.*sum/i],
]) {
  test(`confidence distributions refuse ${name} before variance computation`, () => {
    for (const cdModel of ['FE', 'RE']) {
      assert.throws(() => E.analyse([{ ...bad, label: 'A' }, good], { method: 'cd', cdModel }),
        e => e.refusal === true && /Row 1 \(A\)/.test(e.message) && reason.test(e.message));
    }
  });
}

for (const label of ['B', '']) {
  test(`TSV preserves empty terminal n and label ${JSON.stringify(label)}`, () => {
    const tsv = `study\tmed\tn\nA\t5\t100\n${label}\t6\t`;
    const d = E.parse(tsv);
    assert.deepEqual(d.rows, E.parse(tsv.replaceAll('\t', ',')).rows);
    assert.equal(d.rows[1].n, null);
    assert.equal(E.analyse(d.rows, { method: 'mm' }).est, 5.5);
    assert.throws(() => E.analyse(d.rows, { method: 'wm' }), /no sample size/);
  });
}

const tied = 'med\n3.5\n3.5\n3.5\n3.5\n3.5\n3.5';
test('exact interval note states the continuous-distribution benchmark and ties caveat', () => {
  const r = E.analyse(E.parse(tied).rows, { method: 'mm', interval: 'exact' });
  assert.equal(r.lb, 3.5); assert.equal(r.ub, 3.5); assert.equal(r.R.ub, 3.5);
  assert.equal(r.coverage, 0.96875); assert.equal(r.exact.rCoverage, 0.875);
  assert.match(r.notes.join(' '), /continuous.*benchmark/i);
  assert.match(r.notes.join(' '), /ties.*discrete.*100%/i);
});

test('both exact coverage rows in CSV carry the distribution assumption', () => {
  const r = E.analyse(E.parse(tied).rows, { method: 'mm', interval: 'exact' });
  const rows = E.csv(r).split('\n').filter(l => l.startsWith('result,"coverage'));
  assert.equal(rows.length, 2);
  for (const row of rows) assert.match(row, /continuous.*benchmark.*ties.*discrete/i);
});

test('both exact coverage values in the panel are labeled as continuous benchmarks', () => {
  const { el } = panel(tied, 'exact');
  for (const key of ['coverage', 'r.coverage']) {
    const row = el('pm-body').children.find(tr => tr.children[1].attrs['data-key'] === key);
    assert.match(row.children.map(n => n.textContent).join(' '), /continuous.*benchmark/i);
  }
});

for (const sep of [',', ';', '\t']) {
  test(`hash-prefixed study labels survive parsing and pooling with separator ${JSON.stringify(sep)}`, () => {
    const data = ['study,med', '#1,100', 'B,2', '# note', 'C,4'].join('\n').replaceAll(',', sep);
    const { el, result } = panel(data);
    assert.equal(result.k, 3);
    assert.equal(result.est, 4);
    assert.equal(result.labels[0], '#1');
    assert.equal(el('pm-status').textContent, 'Calculated for 3 studies.');
    assert.match(E.csv(result), /study,"#1",100,/);
  });
}

for (const [method, data] of [
  ['mm', 'study,med\nA,10'],
  ['wm', 'study,med,n\nA,10,20'],
  ['cd', E.EXAMPLES.quartiles],
  ['wald', E.EXAMPLES.survival],
]) {
  test(`${method} CSV labels nominal confidence as nominal`, () => {
    const r = E.analyse(E.parse(data).rows, { method });
    assert.match(E.csv(r), /result,"nominal coverage of the interval",0\.95,/);
    assert.doesNotMatch(E.csv(r), /result,"coverage of the interval",0\.95,/);
  });
}

test('single-study CSV preserves the insufficient-studies warning shown on screen', () => {
  const { el, result } = panel('study,med\nA,10');
  assert.equal(result.lb, 10);
  assert.equal(result.ub, 10);
  const warning = el('pm-notes').children.find(n => /cannot have the stated coverage/.test(n.textContent)).textContent;
  assert.match(warning, /With 1 study/);
  assert.ok(E.csv(result).includes(warning), 'download must carry the displayed coverage warning');
});

test('overflowing differences of finite medians are refused before pooling', () => {
  const rows = E.parse('study,med,med.g2,n,n.g2\nA,1e308,-1e308,10,10\nB,1e308,-1e308,10,10').rows;
  for (const method of ['mm', 'wm']) {
    assert.throws(() => E.analyse(rows, { method }),
      e => e.refusal === true && /Row 1 \(A\).*numerical range/.test(e.message));
  }
});

test('overflowing median differences cannot be displayed or downloaded', () => {
  const { el, result } = panel('study,med,med.g2\nA,1e308,-1e308\nB,1e308,-1e308');
  assert.equal(result, null);
  assert.match(el('pm-status').textContent, /Not calculated:.*numerical range/);
  assert.equal(el('pm-out').hidden, true);
  assert.equal(el('pm-csv').disabled, true);
});

for (const method of ['mm', 'wm']) {
  for (const column of ['sd', 'sd.g1', 'sd.g2', 'med.var']) {
    test(`${method} accepts zero ${column} when pooling medians`, () => {
      const groups = column === 'sd.g2' ? ',med.g2,n.g2' : '';
      const extra = groups ? ',0,10' : '';
      const data = `study,med,n,${column}${groups}\nA,0,20,0${extra}\nB,2,30,1${extra}\nC,4,40,2${extra}`;
      const { el, result } = panel(data, 'normal', method);
      assert.ok(result, el('pm-status').textContent);
      assert.equal(result.est, 2);
      assert.equal(el('pm-status').textContent, 'Calculated for 3 studies.');
      assert.equal(el('pm-csv').disabled, false);
    });
  }
}

for (const column of ['sd', 'sd.g2', 'med.var']) {
  test(`negative ${column} remains invalid`, () => {
    assert.throws(() => E.parse(`med,${column}\n1,-1`),
      e => e.refusal === true && /line 2:/.test(e.message));
  });
}

for (const cdModel of ['FE', 'RE']) {
  test(`${cdModel} refuses zero variance at calculation, not parsing`, () => {
    for (const data of ['study,mean,sd,n\nA,0,0,20\nB,2,1,30',
      'study,med,med.var\nA,0,0\nB,2,1']) {
      const rows = E.parse(data).rows;
      assert.throws(() => E.analyse(rows, { method: 'cd', cdModel }),
        e => e.refusal === true && /Row 1 \(A\): the variance/.test(e.message));
    }
  });
}

for (const interval of ['normal', 'exact']) {
  test(`${interval} weighted medians refuse overflowing weight totals`, () => {
    for (const data of ['med,n\n1,1e308\n2,1e308', 'med,n\n1,1e308\n1,1e308',
      'med,n,med.g2,n.g2\n1,1e308,0,1e308\n2,10,0,10']) {
      assert.throws(() => E.analyse(E.parse(data).rows, { method: 'wm', interval, level: 0.5 }),
        e => e.refusal === true && /weight.*numerical range/i.test(e.message));
    }
  });
}

test('overflowing weights cannot be displayed or downloaded', () => {
  const { el, result } = panel('med,n\n1,1e308\n2,1e308', 'normal', 'wm');
  assert.equal(result, null);
  assert.match(el('pm-status').textContent, /Not calculated:.*weight.*numerical range/i);
  assert.equal(el('pm-out').hidden, true);
  assert.equal(el('pm-csv').disabled, true);
});
