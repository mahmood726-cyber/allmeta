/* p-curve page, "Snapshot hybrid" panel (#alm-snapshot): one original study published because it was significant and
 * one replication. Reads the panel's own fields, runs AlmSnapshot.snapshot (puniform::snapshot and snapshot_naive)
 * and AlmSnapshot.requiredN (puniform::req_ni_r next to the exact sample size), and shows the tables, the R code and
 * a CSV download. Results clear whenever an input of the panel changes. */
(function () {
  'use strict';
  const S = window.AlmSnapshot, el = (id) => document.getElementById(id);
  if (!S || !el('alm-snapshot')) return;
  const NUM = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
  const FIELDS = { COR: [['r', 'r', 'the correlation'], ['n', 'n', 'the sample size']],
    MD: [['m1', 'm1', 'the mean of group 1'], ['sd1', 'sd1', 'the standard deviation of group 1'], ['n1', 'n1', 'the size of group 1'], ['m2', 'm2', 'the mean of group 2'], ['sd2', 'sd2', 'the standard deviation of group 2'], ['n2', 'n2', 'the size of group 2']],
    MDT: [['t', 't', 'the t value'], ['tn1', 'n1', 'the size of group 1'], ['tn2', 'n2', 'the size of group 2']] };
  const ALL = ['snap-measure', 'snap-alpha', 'snap-pprob', 'snap-pow'];
  for (const who of ['o', 'r']) for (const m of Object.keys(FIELDS)) for (const f of FIELDS[m]) ALL.push('snap-' + who + '-' + f[0]);
  let snapState = null, reqState = null, shownKey = null;

  const fmt = (v) => v === undefined || v === null || Number.isNaN(v) ? 'no answer' : v !== 0 && (Math.abs(v) >= 1e6 || Math.abs(v) < 1e-4) ? v.toExponential(4) : String(Number(v.toPrecision(5)));
  const fmtP = (v) => !Number.isFinite(v) ? 'no answer' : v === 0 ? '0' : v < 1e-4 ? v.toExponential(2) : v > 1 - 1e-4 && v < 1 ? '> 0.9999' : v.toFixed(4);
  const inputKey = () => ALL.map((id) => el(id).value).join('\u0001');
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

  function readNumber(id, what) {
    const t = el(id).value.trim();
    if (t === '') throw Error('Enter ' + what + '.');
    if (/^[+-]?\d+,\d+$/.test(t)) throw Error('"' + t + '" (' + what + ') looks like a decimal comma. Use a decimal point.');
    if (!NUM.test(t)) throw Error('"' + t + '" is not a number (' + what + ').');
    return Number(t);
  }
  function readStudy(who, measure) {
    const name = who === 'o' ? 'Original study: ' : 'Replication: ', s = {};
    for (const f of FIELDS[measure]) s[f[1]] = readNumber('snap-' + who + '-' + f[0], name + f[2]);
    return s;
  }
  function between01(id, what, example) {
    const v = readNumber(id, what);
    if (!(v > 0 && v < 1)) throw Error(what.charAt(0).toUpperCase() + what.slice(1) + ' must be between 0 and 1 (for example ' + example + ').');
    return v;
  }
  function showFields() {
    const m = el('snap-measure').value;
    for (const d of el('alm-snapshot').querySelectorAll('.snap-fields[data-measure]')) d.hidden = d.getAttribute('data-measure') !== m;
  }
  function setStatus(id, msg, refused) { el(id).textContent = msg; el(id).classList.toggle('snap-refused', !!refused); }
  function clearSnap(msg, refused) { snapState = null; el('snap-out').hidden = true; setStatus('snap-status', msg || 'Not calculated.', refused); el('snap-csv').disabled = !reqState; }
  function clearReq(msg, refused) { reqState = null; el('snap-req-out').hidden = true; setStatus('snap-req-status', msg || 'Not calculated.', refused); el('snap-csv').disabled = !snapState; }
  function notes(wrapId, listId, items) {
    el(wrapId).hidden = !items.length;
    el(listId).innerHTML = items.map((t) => '<li>' + esc(t) + '</li>').join('');
  }
  const effectName = (m, te, i) => m === 'COR' ? 'r = ' + [0, 0.1, 0.3, 0.5][i] + ' (Fisher z ' + fmt(te[i]) + ')' : 'd = ' + te[i];

  function run() {
    let o;
    try {
      const measure = el('snap-measure').value;
      o = { measure, original: readStudy('o', measure), replication: readStudy('r', measure), alpha: between01('snap-alpha', 'the significance level', '0.05') };
      const r = S.snapshot(o);
      snapState = { o, r }; shownKey = inputKey();
      el('snap-body').innerHTML = r.names.map((nm, i) => '<tr data-row="' + r.labels[i] + '"><th scope="row">' + nm + '</th><td>' + esc(effectName(measure, r.trueEffects, i)) + '</td><td data-key="p" data-value="' + r.p[i] + '">' + fmtP(r.p[i]) + '</td><td data-key="naive" data-value="' + r.naive[i] + '">' + fmtP(r.naive[i]) + '</td></tr>').join('');
      el('snap-es-head').textContent = measure === 'COR' ? 'Effect (Fisher z)' : 'Effect (Hedges g)';
      el('snap-studies-body').innerHTML = ['Original study', 'Replication'].map((nm, i) => '<tr><th scope="row">' + nm + '</th><td>' + fmt(r.yi[i]) + '</td><td>' + fmt(r.vi[i]) + '</td><td>' + fmt(r.zval[i]) + '</td><td>' + (i === 0 ? fmt(r.ycv) : 'not selected') + '</td></tr>').join('');
      notes('snap-notes-wrap', 'snap-notes', r.notes);
      el('snap-rcall').textContent = S.rScript({ measure, original: o.original, replication: o.replication, alpha: o.alpha });
      el('snap-out').hidden = false; el('snap-csv').disabled = false;
      const best = r.p.indexOf(Math.max.apply(null, r.p));
      setStatus('snap-status', 'Snapshot calculated. Most probable true effect: ' + r.names[best].toLowerCase() + ' (' + fmtP(r.p[best]) + ').' + (r.notes.length && !r.aboveCut ? ' Read the note below before using it.' : ''), false);
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      clearSnap('Not calculated: ' + e.message, true);
    }
  }
  const cellN = (v) => (v === null ? 'no answer (NA)' : esc(String(v)));
  function runReq() {
    try {
      const measure = el('snap-measure').value;
      const o = { measure, original: readStudy('o', measure), alpha: between01('snap-alpha', 'the significance level', '0.05'),
        desPprob: between01('snap-pprob', 'the probability to reach', '0.75'), desPow: between01('snap-pow', 'the power', '0.8') };
      setStatus('snap-req-status', 'Calculating…', false);
      const q = S.requiredN(o);
      reqState = { o, q }; shownKey = inputKey();
      el('snap-req-body').innerHTML = q.names.map((nm, i) => {
        const ew = q.exact.withOriginal[i], en = q.exact.without[i];
        const dip = (e) => (e.monotone ? '' : e.stayN ? ' (then dips; ' + e.stayN + ' to stay above)' : ' (then dips)');
        const stay = (e) => (e && e.stayN ? ' data-stay="' + e.stayN + '"' : '');
        const pw = (v) => '<td data-key="power" data-value="' + (v === null ? '' : v) + '">' + (v === null ? '' : fmtP(v)) + '</td>';
        return '<tr data-row="' + q.labels[i] + '"><th scope="row">' + nm + ' (' + esc(measure === 'COR' ? 'r = ' + [0, 0.1, 0.3, 0.5][i] : 'd = ' + q.trueEffects[i]) + ')</th><td data-key="r-with">' + cellN(q.r.withOriginal[i]) + '</td><td data-key="exact-with"' + stay(ew) + '>' + (ew ? esc(ew.text) + dip(ew) : 'not given') + '</td>'
          + pw(q.rPower.withOriginal[i]) + '<td data-key="r-without">' + cellN(q.r.without[i]) + '</td><td data-key="exact-without"' + stay(en) + '>' + esc(en.text) + dip(en) + '</td>' + pw(q.rPower.without[i]) + '</tr>';
      }).join('');
      notes('snap-req-notes-wrap', 'snap-req-notes', q.notes);
      el('snap-req-rcall').textContent = S.rScript({ measure, original: o.original, alpha: o.alpha, desPprob: o.desPprob, desPow: o.desPow });
      el('snap-req-out').hidden = false; el('snap-csv').disabled = false;
      setStatus('snap-req-status', 'Sample sizes calculated for a probability above ' + o.desPprob + ' with power ' + o.desPow + '.' + (q.original.significant ? '' : ' The original study is not significant, so only the replication-alone columns are given.'), false);
    } catch (e) {
      if (!(e instanceof Error)) throw e;
      clearReq('Not calculated: ' + e.message, true);
    }
  }
  function stale() {
    showFields();
    if ((snapState || reqState) && inputKey() !== shownKey) { clearSnap('Inputs changed: press Calculate probabilities.'); clearReq('Inputs changed: press Calculate sample size.'); }
  }
  function download() {
    if (!snapState && !reqState) return;
    const text = S.toCSV(snapState && snapState.r, reqState && reqState.q);
    const url = URL.createObjectURL(new Blob([text], { type: 'text/csv' })), a = document.createElement('a');
    a.href = url; a.download = 'snapshot-hybrid.csv'; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  for (const id of ALL) { el(id).addEventListener('input', stale); el(id).addEventListener('change', stale); }
  // values restored or reset by the page (autosave, reset, undo) arrive without input events
  for (const ev of ['click', 'change']) document.addEventListener(ev, () => setTimeout(stale, 0), true);
  el('snap-run').addEventListener('click', run);
  el('snap-req-run').addEventListener('click', runReq);
  el('snap-csv').addEventListener('click', download);
  showFields(); setTimeout(showFields, 0); window.addEventListener('load', showFields);
})();
