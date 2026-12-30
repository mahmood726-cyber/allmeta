/* Page adapters only. Statistical calculations stay in the existing shared libraries.
 * To add a method after its library lands, add ONE entry to TABS. The page,
 * worker, parser, settings form, results table and exports consume this registry.
 */
(function (root) {
  'use strict';
  const number = (name, optional = false) => ({ name, type: 'number', optional });
  const string = name => ({ name, type: 'string' });
  const setting = (id, label, value, min, max) => ({ id, label, value, min, max, type: 'number' });
  const row = (key, label, value) => ({ key, label, value });
  const INFLUENCE_LABEL = {
    psi: 'averaged studentized residual (psi)', mdffits: 'change in pooled effects (MDFFITS)', phi: 'tau² without / with this design (phi)',
    xi: 'I² without / with this design (xi)', W: 'Wald statistic, this design against the rest (W)', pWald: 'Wald p-value'
  };
  const interval = (prefix, label, r, estimate = 'est') => [
    row(prefix, label, r[estimate]), row(prefix + '_lo', label + ': 95% lower limit', r.lo),
    row(prefix + '_hi', label + ': 95% upper limit', r.hi)
  ];
  function integer(value, name, min, max) {
    if (!Number.isSafeInteger(value) || value < min || value > max) throw new Error(name + ' must be an integer from ' + min + ' to ' + max + '.');
    return value;
  }
  function positive(value, name) {
    if (!Number.isFinite(value) || value <= 0) throw new Error(name + ' must be finite and positive.');
  }
  function madeNetwork() {
    // Same made-up recipe as the library unit test; no paper table or trial IDs.
    const rows = ['study,trt,d,n'];
    function add(name, a, b, p0, oa, ob, n) {
      for (const [trt, odds] of [[a, oa], [b, ob]]) rows.push([name, trt, Math.round(n * p0 * odds / (p0 * odds + 1 - p0)), n].join(','));
    }
    for (let i = 0; i < 3; i++) {
      add('AP' + i, 'A', 'P', .10 + .01 * i, .7, 1, 2000 + 300 * i);
      add('BP' + i, 'B', 'P', .10 + .01 * i, .8, 1, 2000 + 300 * i);
      add('CP' + i, 'C', 'P', .10 + .01 * i, .9, 1, 2000 + 300 * i);
    }
    for (let i = 0; i < 2; i++) add('AB' + i, 'A', 'B', .10 + .01 * i, .7, .8, 2200 + 100 * i);
    for (let i = 0; i < 2; i++) add('BC' + i, 'B', 'C', .10 + .01 * i, 2.4, .9, 2500 + 200 * i);
    return rows.join('\n');
  }
  const TABS = [
    {
      id: 'ce-meta', title: 'Cost-effectiveness', libraryScript: '../shared/ce-meta.js',
      columns: [number('dC'), number('dE'), number('N')],
      example: 'dC,dE,N\n-100,0.05,50\n-250,0.04,80\n40,-0.01,60\n-10,0.02,120\n-300,0.08,45\n60,0,70',
      source: 'Made-up six-study fixture from the library unit test. No paper table.',
      description: 'Bang cost-effectiveness pooling: dC is incremental cost, dE is incremental effectiveness, N is study sample size. Harmonise effectiveness units as well as currency and year before pooling. This tab uses the Ratio method (scenario 1).',
      limits: 'costs in one currency and year; ICER arc is approximate; Ratio method needs N; 3+ studies; quadrant counts are descriptive.',
      settings: [setting('B', 'ICER arc resamples', 1000, 100, 10000), setting('seed', 'Random seed', 20261230, 0, 4294967295)],
      run(data, opts, libs) {
        data.forEach(s => integer(s.N, 'N', 1, Number.MAX_SAFE_INTEGER));
        const r = libs.AlmCeMeta.ceMeta(data, { ...opts, arc: true });
        const rows = [row('studies', 'Studies', r.M), ...interval('cost', 'Pooled cost difference', r.cost),
          ...interval('effectiveness', 'Pooled effectiveness difference', r.effectiveness), row('icer', 'ICER (cost / effectiveness)', r.icer),
          row('arc_cb', 'Approximate ICER arc: clockwise slope', r.arc.cb), row('arc_cb_quadrant', 'Clockwise quadrant', r.arc.cbQuadrant),
          row('arc_ccb', 'Approximate ICER arc: counterclockwise slope', r.arc.ccb), row('arc_ccb_quadrant', 'Counterclockwise quadrant', r.arc.ccbQuadrant)];
        for (const [q, count] of Object.entries(r.quadrants)) rows.push(row('quadrant_' + q, 'Studies in quadrant ' + q + ' (descriptive)', count));
        return { rows, raw: r, method: 'Ratio pooling (scenario 1), t intervals; approximate bootstrap ICER arc. B=' + opts.B + ', seed=' + opts.seed + '.',
          notes: r.denominatorNearZero ? ['Pooled effectiveness is near zero: the ICER is unstable or undefined.'] : [] };
      }
    },
    {
      id: 'poisson-tte', title: 'Poisson time-to-event', libraryScript: '../shared/poisson-tte.js',
      columns: [number('d1'), number('d0'), number('b', true), number('se', true), number('p1', true), number('p0', true)],
      example: 'd1,d0,b,se,p1,p0\n10,40,' + Math.log(.25) + ',' + Math.sqrt(.125) + ',,\n60,60,0,' + Math.sqrt(2 / 60) + ',,',
      source: 'White et al., CC BY 4.0 hypothetical Table 1 example; source and printed targets: validation/poisson-tte/RESULTS.md in the repository. Values also appear in the existing library unit test.',
      description: 'White aggregate time-to-event approximation. d1/d0 are treatment/control event counts; b is the log hazard ratio, se its standard error. Single-zero rows need positive person-times p1/p0 instead of b/se. Double-zero rows are excluded and counted below.',
      limits: 'common-effect only; arms with zero events use person-time; all-zero arm refused; base R glm on the same pseudo-data gives the same fit, so this is convenience not a new estimator.',
      settings: [{ id: 'weighted', label: 'Use SE-based weights', type: 'checkbox', value: false }],
      run(data, opts, libs) {
        for (const s of data) {
          integer(s.d1, 'd1', 0, Number.MAX_SAFE_INTEGER); integer(s.d0, 'd0', 0, Number.MAX_SAFE_INTEGER);
          if (s.d1 + s.d0 === 0) continue;
          if (s.d1 === 0 || s.d0 === 0) { positive(s.p1, 'p1'); positive(s.p0, 'p0'); }
          else { if (!Number.isFinite(s.b)) throw new Error('Positive-event rows need finite b.'); if (opts.weighted) positive(s.se, 'se'); }
        }
        const r = libs.AlmPoissonTTE.poissonTTE(data, opts);
        return { rows: [...interval('log_ratio', 'Common log hazard ratio', r), row('se', 'Standard error', r.se), row('studies', 'Studies used', r.k), row('excluded', 'Double-zero studies excluded', data.length - r.k)], raw: r,
          method: 'Common-effect Poisson pseudo-data fit, ' + (opts.weighted ? 'SE-weighted' : 'unweighted') + ', with a normal 95% interval.', notes: [] };
      }
    },
    {
      id: 'nma-design-influence', title: 'NMA design influence', libraryScript: '../shared/nma-design-influence.js',
      columns: [string('study'), string('trt'), number('d'), number('n')], example: madeNetwork(),
      source: 'Made-up network recipe from the library unit test, with an inflated B versus C design. No paper table.',
      description: 'Sasaki & Noma binary-outcome network diagnostics. One arm per row: study label, treatment label, events d, total n. B=0 gives descriptive influence measures and chi-square Wald p-values only. Enter B≥2000 to compute bootstrap O-values; this may take several minutes. The page labels O-values from 0.04 through 0.06 as borderline (a display convention, not a new test).',
      limits: 'needs a connected network; bootstrap B≥2000 for stable O-values; bridge designs skipped; borderline O-values (≈0.05) must be shown as borderline; tau² for one-study designs is set to 0.',
      settings: [{ id: 'ref', label: 'Reference treatment', type: 'text', value: 'P' }, setting('B', 'Bootstrap resamples (0 or at least 2000)', 0, 0, 10000), setting('seed', 'Random seed', 1, 0, 4294967295)],
      run(data, opts, libs) {
        if (opts.B > 0 && opts.B < 2000) throw new Error('Use B=0 or B≥2000.');
        const grouped = new Map();
        for (const s of data) {
          integer(s.n, 'n', 1, Number.MAX_SAFE_INTEGER); integer(s.d, 'd', 0, s.n);
          if (!grouped.has(s.study)) grouped.set(s.study, { study: s.study, arms: [] });
          grouped.get(s.study).arms.push({ trt: s.trt, d: s.d, n: s.n });
        }
        const studies = [...grouped.values()], net = libs.AlmNmaDesignInfluence._buildNetwork(studies, opts.ref);
        if (net.dropped.length) throw new Error('The network must be connected; disconnected studies: ' + net.dropped.join(', '));
        const r = libs.AlmNmaDesignInfluence.nmaDesignInfluence(studies, opts);
        const rows = [row('studies', 'Studies', studies.length), row('tau', 'Network tau (log OR scale)', r.tau), row('i2', 'Network I² (fraction)', r.i2)];
        const notes = opts.B === 0 ? ['B=0: no bootstrap O-values were computed. Wald p-values are chi-square approximations.'] : [];
        const zero = studies.filter(st => st.arms.some(x => x.d === 0 || x.d === x.n)).map(st => st.study);
        if (zero.length) notes.push('0.5 was added to the events and non-events of each arm with no events, or with events in everyone, in: ' + zero.join(', ') + '.');
        for (const m of r.mu) rows.push(row('logOR_' + m.trt, m.trt + ' versus ' + r.ref + ': pooled log OR', m.logOR));
        r.designs.forEach((d, i) => {
          if (d.skipped) { rows.push(row('design_' + i + '_skipped', d.design + ': skipped', d.skipped)); return; }
          for (const k of ['psi', 'mdffits', 'phi', 'xi', 'W', 'pWald']) rows.push(row('design_' + i + '_' + k, d.design + ': ' + INFLUENCE_LABEL[k], d[k]));
          if (d.O) {
            rows.push(row('design_' + i + '_B', d.design + ': usable bootstrap replicates', d.B));
            if (d.B < opts.B) notes.push(d.design + ': only ' + d.B + ' of ' + opts.B + ' bootstrap replicates were usable.');
            for (const [k, v] of Object.entries(d.O)) rows.push(row('design_' + i + '_O_' + k, d.design + ': bootstrap O-value, ' + INFLUENCE_LABEL[k] + (isBorderline(v) ? ' — borderline' : ''), v));
          }
        });
        notes.push('Undefined phi/xi (0/0 when the full network has no heterogeneity) and their O-values are shown as not estimable.');
        return { rows, raw: r, method: 'Leave-one-design-out random-effects NMA on log ORs; REML, common tau² and correlation 0.5. Reference=' + r.ref + ', B=' + opts.B + ', seed=' + opts.seed + '.', notes };
      }
    },
    {
      id: 'fiducial-re', title: 'Fiducial few-study CI', libraryScript: '../shared/fiducial-re.js',
      columns: [number('y'), number('v')], example: 'y,v\n0.1,0.04\n0.5,0.02\n-0.3,0.09\n0.9,0.05\n0.2,0.03\n0.4,0.1',
      source: 'Made-up six-study effects and variances from the library unit test. No paper table.',
      description: 'Duan et al. normal-normal random-effects fiducial interval with known within-study variances. y is the effect on a common approximately normal scale, v its variance (not its standard error). Only the fiducial method is offered here.',
      limits: '3+ studies (two-study example NOT reproduced: do not offer k=2); estimate is the median.',
      settings: [setting('B', 'Fiducial draws', 20000, 2000, 200000), setting('seed', 'Random seed', 5, 0, 4294967295)],
      run(data, opts, libs) {
        if (data.length < 3) throw new Error('Fiducial intervals on this page require 3+ studies; k=2 is not offered.');
        data.forEach(s => positive(s.v, 'v'));
        const r = libs.AlmFiducialRE.fiducialCI(data.map(s => s.y), data.map(s => s.v), opts);
        return { rows: [row('studies', 'Studies', r.k), ...interval('median', 'Fiducial median', r, 'estimate'), row('tau2_median', 'Fiducial tau² median', r.tau2Median)], raw: r,
          method: 'Normal-normal fiducial simulation, median estimate and equal-tail 95% interval. B=' + opts.B + ', seed=' + opts.seed + '.', notes: ['Seeded Monte Carlo limits; these are not a reproduction of the two-study paper example.'] };
      }
    },
    {
      id: 'surrogate-roc', title: 'Surrogate ROC / AUC', libraryScript: '../shared/surrogate-roc.js',
      columns: [number('y'), number('d')], example: 'y,d\n1,0\n2,1\n3,0\n4,1\n5,0\n6,1',
      source: 'Made-up hand-calculation fixture from the library unit test: six of nine positive-negative pairs are correctly ordered. No Table S2 data.',
      description: 'Zhu surrogate-threshold use of ROC analysis. y is the surrogate treatment effect oriented so larger means more benefit (for HR use −log(HR) or 1−HR). d=1 means significant improvement in the final outcome; d=0 otherwise. The threshold uses the smallest observed value maximising Youden J. AUC ignores effect magnitude; avoid highly imbalanced data.',
      limits: 'pROC already gives AUC/CI/Youden, only the surrogate-threshold use is new; Table S2 data not shipped.',
      settings: [setting('R', 'Repeated half-splits', 1000, 100, 10000), setting('seed', 'Random seed', 20261230, 0, 4294967295)],
      run(data, opts, libs) {
        data.forEach(s => integer(s.d, 'd', 0, 1));
        const y = data.map(s => s.y), d = data.map(s => s.d), r = libs.AlmSurrogateRoc.rocAuc(y, d), split = libs.AlmSurrogateRoc.splitValidation(y, d, opts);
        const rows = [...interval('auc', 'AUC', r, 'auc'), row('ste', 'Observed Youden surrogate threshold', r.ste),
          row('sensitivity', 'In-sample sensitivity', r.sensitivity), row('specificity', 'In-sample specificity', r.specificity), row('splits', 'Usable half-splits', split.R)];
        for (const k of ['sensitivity', 'specificity', 'accuracy', 'ste']) {
          rows.push(row('split_' + k, 'Split ' + k + ': median', split[k]), row('split_' + k + '_lo', 'Split ' + k + ': 2.5th percentile', split.interval[k][0]), row('split_' + k + '_hi', 'Split ' + k + ': 97.5th percentile', split.interval[k][1]));
        }
        return { rows, raw: { roc: r, split }, method: 'Mann–Whitney AUC with DeLong normal 95% limits clipped to [0,1]; observed Youden threshold. Repeated half-splits: R=' + opts.R + ', seed=' + opts.seed + '. Split ranges are empirical percentiles, not confidence intervals.',
          notes: ['Splits lacking either class in either half are skipped; ' + split.R + ' of ' + opts.R + ' used.', ...(r.intervalUsable ? [] : ['The DeLong interval has zero width and is not usable.'])] };
      }
    }
  ];
  function isBorderline(v) { return Number.isFinite(v) && v >= .04 && v <= .06; }
  // Strict CSV / TSV / semicolon parser, including quoted labels and escaped quotes.
  // Blanks are not converted to zero and rows are never silently discarded.
  function parse(text, tab) {
    text = text.replace(/^\uFEFF/, '').replace(/[\r\n]+$/, '');
    if (!text.trim()) throw new Error('Paste data with a header, or load the example.');
    if (text.length > 100000) throw new Error('Input is limited to 100,000 characters on this draft page.');
    const first = text.split(/\r?\n/)[0], sep = first.includes('\t') ? '\t' : first.includes(';') ? ';' : ',';
    const lines = []; let cells = [], cell = '', quoted = false, closed = false;
    for (let i = 0; i <= text.length; i++) {
      const c = i === text.length ? '\n' : text[i];
      if (quoted) {
        if (c === '"' && text[i + 1] === '"') { cell += '"'; i++; }
        else if (c === '"') { quoted = false; closed = true; }
        else cell += c;
      } else if (c === sep || c === '\n') {
        cells.push(cell.trim()); cell = ''; closed = false;
        if (c === '\n') { lines.push(cells); cells = []; }
      } else if (c === '"') {
        if (cell.trim() || closed) throw new Error('Misplaced quote in input.');
        cell = ''; quoted = true;
      } else if (c !== '\r') {
        if (closed && c.trim()) throw new Error('Unexpected text after a closing quote.');
        cell += c;
      }
    }
    if (quoted) throw new Error('Unclosed quote in input.');
    const header = lines.shift();
    if (new Set(header).size !== header.length || header.some(h => !tab.columns.some(c => c.name === h))) throw new Error('Use the listed column names exactly, with no duplicates or extra columns.');
    for (const c of tab.columns) if (!c.optional && !header.includes(c.name)) throw new Error('Missing column: ' + c.name);
    if (!lines.length || lines.length > 2000) throw new Error('Provide between 1 and 2000 data rows.');
    return lines.map((cells, i) => {
      if (cells.length !== header.length) throw new Error('Row ' + (i + 2) + ': wrong number of columns.');
      const out = {};
      for (const c of tab.columns) {
        const value = cells[header.indexOf(c.name)];
        if (value === undefined || value === '') {
          if (!c.optional) throw new Error('Row ' + (i + 2) + ': missing ' + c.name + '.');
          continue;
        }
        if (c.type === 'number') {
          if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i.test(value) || !Number.isFinite(Number(value))) throw new Error('Row ' + (i + 2) + ': ' + c.name + ' must be a finite number.');
          out[c.name] = Number(value);
        } else out[c.name] = value;
      }
      return out;
    });
  }
  function options(tab, supplied = {}) {
    const out = {};
    for (const s of tab.settings || []) {
      const v = supplied[s.id] === undefined ? s.value : supplied[s.id];
      if (s.type === 'number') {
        if (String(v).trim() === '') throw new Error(s.label + ' is required.');
        const n = Number(v);
        if (s.integer === false) {
          if (!Number.isFinite(n) || n < s.min || n > s.max) throw new Error(s.label + ' must be finite and between ' + s.min + ' and ' + s.max + '.');
          out[s.id] = n;
        } else out[s.id] = integer(n, s.label, s.min, s.max);
      } else if (s.type === 'checkbox') out[s.id] = v === true;
      else { out[s.id] = String(v).trim(); if (!out[s.id]) throw new Error(s.label + ' is required.'); }
    }
    return out;
  }
  function compute(id, text, supplied, libs = root) {
    const tab = TABS.find(t => t.id === id);
    if (!tab) throw new Error('Unknown method.');
    const data = parse(text, tab), opts = options(tab, supplied), result = tab.run(data, opts, libs);
    // JSON has no NaN/Infinity; keep undefined estimates explicitly null everywhere.
    return JSON.parse(JSON.stringify({ schema: 'new-methods-v1', id, title: tab.title, input: data, settings: opts, limits: tab.limits, ...result }, (_, v) => typeof v === 'number' && !Number.isFinite(v) ? null : v));
  }
  const api = { TABS, parse, options, compute, isBorderline };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.NewMethods = api;
})(globalThis);
