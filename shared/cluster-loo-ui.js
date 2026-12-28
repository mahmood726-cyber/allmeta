/* One refit per tick, as on crossed-ma; new inputs cancel the old run and exports. */
(function (root) {
  'use strict';
  function esc(x) { return String(x).replace(/[&<>"']/g, function (c) { return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]; }); }
  function fmt(x) { return Number.isFinite(x) ? Number(x.toPrecision(6)).toString() : ''; }
  function csvCell(x) {
    if (typeof x === 'number') return String(x);
    var s = String(x == null ? '' : x);
    if (/^[=+\-@\t\r\n]/.test(s)) s = "'" + s;
    return '"' + s.replace(/"/g, '""') + '"';
  }
  function mount(opts) {
    var host = document.getElementById(opts.target), isML = opts.model === 'REML';
    if (!host) return null;
    host.innerHTML = '<h2>Leave one study (cluster) out</h2>' +
      '<p id="loo-method">Fit the main model first, then remove all rows of each study in turn.</p>' +
      '<div style="display:flex;flex-wrap:wrap;gap:.5rem"><button type="button" class="secondary" id="btn-loo" disabled>Run leave-one-cluster-out</button>' +
      '<button type="button" class="secondary" id="btn-loo-csv" disabled>Download cluster-out table (CSV)</button></div>' +
      '<p id="loo-progress" role="status" aria-live="polite"></p>' +
      '<p style="font-size:.85rem">Reference checks: a 19-effect, eight-cluster teaching fixture, with every cluster omitted; ' +
      (isML ? 'metafor rma.mv nested REML.' : 'robumeta CORR/HIER with CR2 inference, with and without a moderator or fixed centring.') +
      ' Absolute agreement within 1e-4. <a href="https://github.com/mahmood726-cyber/allmeta/blob/main/docs/package-2a-cluster-loo.md" rel="noopener">Inputs and scope</a>.</p>' +
      '<div id="loo" role="region" tabindex="0" aria-label="Leave-one-cluster-out results" style="overflow-x:auto;max-width:100%"></div>' +
      (isML ? '<svg id="loo-forest" style="display:none" role="img" aria-label="Leave-one-study-out pooled estimates and 95% confidence intervals" hidden></svg><div id="loo-plot-download" hidden></div>' : '');
    var el = function (id) { return document.getElementById(id); };
    var generation = 0, state = null, csv = null, plotMounted = false;
    function reset() {
      generation++; state = null; csv = null;
      el('btn-loo').disabled = el('btn-loo-csv').disabled = true;
      el('loo').innerHTML = ''; el('loo-progress').textContent = '';
      el('loo-method').textContent = 'Fit the main model first, then remove all rows of each study in turn.';
      if (isML) { el('loo-forest').innerHTML = ''; el('loo-forest').hidden = true; el('loo-forest').style.display = 'none'; el('loo-plot-download').hidden = true; }
    }
    function set(s) {
      reset(); state = s; el('btn-loo').disabled = false;
      el('loo-method').textContent = isML
        ? 'Refits the main nested REML model with independent sampling errors and 95% normal intervals. Both variance components are re-estimated. This does not run the separate MoM, likelihood or correlated-effects panels.'
        : 'Refits the selected ' + s.model + ' working model with CR2 standard errors and 95% Satterthwaite t intervals; variance components are re-estimated.' +
          (s.model === 'CORR' ? ' Working correlation stays at ' + s.rho + '.' : '') +
          ' Predictors and full-data centring stay fixed so each coefficient retains the same meaning.';
    }
    function coefficients(d) {
      if (isML) return [{ name:'Pooled effect', estimate:d.fit.mu, se:d.fit.se, lower:d.fit.ciLo, upper:d.fit.ciHi, df:'', between:d.fit.sigma2Between, within:d.fit.sigma2Within }];
      return d.summary.map(function (s, j) { return {name:state.names[j],estimate:s.estimate,se:s.se,lower:s.ci_lo,upper:s.ci_hi,df:s.df,between:d.fit.tau2,within:state.model === 'HIER' ? d.fit.omega2 : ''}; });
    }
    function plot(records) {
      // Mount only on demand: preserve the main plot helper's IDs/autosave keys.
      if (!plotMounted && root.alm && root.alm.plotExport) {
        root.alm.plotExport({target:'#loo-plot-download',basename:opts.basename+'-leave-one-cluster-out',
          plots:[{id:'loo-forest',name:'Study deletions',getSvg:function () { return csv ? el('loo-forest') : null; }}]});
        plotMounted = true;
      }
      var good = records.filter(function (d) { return d.fit; });
      var cs = good.map(function (d) { return coefficients(d)[0]; });
      var lo = Math.min.apply(null, cs.map(function (c) { return c.lower; })), hi = Math.max.apply(null, cs.map(function (c) { return c.upper; }));
      var pad = (hi - lo) * 0.08 || 0.1; lo -= pad; hi += pad;
      var x = function (v) { return 155 + 415 * (v - lo) / (hi - lo); }, H = 45 + good.length * 26;
      var svg = el('loo-forest'); svg.setAttribute('viewBox', '0 0 600 ' + H);
      var html = '<title>Study deletions: nested REML pooled effect and 95% normal CI</title>';
      good.forEach(function (d, i) {
        var c = cs[i], y = 21 + i * 26, label = d.full ? 'Full data' : 'Without ' + d.left;
        html += '<text x="5" y="' + (y + 4) + '" fill="currentColor" font-size="11"><title>' + esc(label) + '</title>' + esc(label.length > 23 ? label.slice(0,20) + '…' : label) + '</text>' +
          '<line x1="' + x(c.lower) + '" x2="' + x(c.upper) + '" y1="' + y + '" y2="' + y + '" stroke="currentColor"/>' +
          '<circle cx="' + x(c.estimate) + '" cy="' + y + '" r="3" fill="currentColor"/>';
      });
      for (var j = 0; j <= 4; j++) {
        var v = lo + (hi-lo)*j/4;
        html += '<text x="' + x(v) + '" y="' + (H-6) + '" fill="currentColor" font-size="11" text-anchor="middle">' + esc(fmt(v)) + '</text>';
      }
      svg.innerHTML = html; svg.hidden = false; svg.style.display = 'block'; el('loo-plot-download').hidden = false;
    }
    function render(done) {
      var records = [{full:true,left:'Full data',rows:0,fit:state.fit,summary:state.summary}].concat(done);
      var headers = ['Left out','Rows removed','Coefficient','Estimate','SE','95% CI','df',isML?'Between-study variance':'Between-cluster tau²',isML?'Within-study variance':'Within-cluster omega²','Status'];
      var out = [['status','left_out','rows_removed','coefficient','estimate','se','lower','upper','df','tau2_between','tau2_within','message']];
      var html = '<table id="tbl-loo"><caption>Full-data fit and model refitted after each whole-study deletion</caption><thead><tr>' + headers.map(function (h) { return '<th scope="col">' + esc(h) + '</th>'; }).join('') + '</tr></thead><tbody>';
      records.forEach(function (d) {
        if (d.error) {
          html += '<tr><th scope="row">' + esc(d.left) + '</th><td>' + d.rows + '</td><td colspan="8">Refused — ' + esc(d.error) + '</td></tr>';
          out.push(['refused',d.left,d.rows,'','','','','','','','',d.error]); return;
        }
        coefficients(d).forEach(function (c) {
          var status = d.full ? 'full' : 'ok';
          html += '<tr><th scope="row">' + esc(d.left) + '</th>' + [d.rows,c.name,fmt(c.estimate),fmt(c.se),fmt(c.lower)+' to '+fmt(c.upper),fmt(c.df),fmt(c.between),fmt(c.within),status].map(function (v) { return '<td>' + esc(v) + '</td>'; }).join('') + '</tr>';
          out.push([status,d.left,d.rows,c.name,c.estimate,c.se,c.lower,c.upper,c.df,c.between,c.within,'']);
        });
      });
      el('loo').innerHTML = html + '</tbody></table>';
      csv = out.map(function (r) { return r.map(csvCell).join(','); }).join('\r\n') + '\r\n';
      var failed = done.filter(function (d) { return d.error; }).length;
      el('loo-progress').textContent = done.length + ' deletions checked; ' + failed + ' refused. Refused deletions remain in the table and CSV.' +
        (isML ? ' The plot shows estimable fits only.' : ' Interpret intervals with df < 4 cautiously.');
      el('btn-loo-csv').disabled = false; el('btn-loo').disabled = false;
      if (isML) plot(records);
    }
    el('btn-loo').addEventListener('click', function () {
      if (!state) return;
      var mine = ++generation, s = state, done = [];
      var keys = isML ? s.rows.map(function (r) { return String(r.cluster); }) :
        root.AlmRVE._reductions.rFactorLevels(s.rows.map(function (r) { return r.cluster; })).map(function (x) { return x.group; });
      var values = Array.from(new Set(keys));
      csv = null; el('btn-loo').disabled = el('btn-loo-csv').disabled = true; el('loo').innerHTML = '';
      if (isML) { el('loo-forest').hidden = true; el('loo-forest').style.display = 'none'; el('loo-plot-download').hidden = true; }
      (function next() {
        if (mine !== generation) return;
        if (done.length === values.length) { render(done); return; }
        el('loo-progress').textContent = 'Refitting deletion ' + (done.length+1) + ' of ' + values.length + '…';
        done.push(isML ? root.AlmClusterLoo.multilevel(s.rows,values[done.length]) : root.AlmClusterLoo.rve(s.rows,values[done.length],s));
        setTimeout(next,0);
      })();
    });
    el('btn-loo-csv').addEventListener('click', function () {
      if (!csv) return;
      var url = URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'})), a = document.createElement('a');
      a.href = url; a.download = opts.basename + '-leave-one-cluster-out.csv'; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(function () { URL.revokeObjectURL(url); },1000);
    });
    (opts.watch || []).forEach(function (id) { ['input','change'].forEach(function (event) { el(id).addEventListener(event,reset); }); });
    return {reset:reset,set:set};
  }
  root.AlmClusterLooUI = {mount:mount};
})(window);
