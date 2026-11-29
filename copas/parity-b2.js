/* Advanced copas settings. No numerical implementation or default is replaced. */
(function (root, factory) {
  'use strict';
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else { root.CopasParityB2 = api; api.mount(root); }
})(typeof window === 'object' ? window : globalThis, function () {
  'use strict';
  const keys = ['nlevels', 'levels', 'slope', 'left', 'rho_bound'];
  const numeric = /^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i;
  function number(value, name) {
    const s = String(value).trim();
    if (!numeric.test(s) || !Number.isFinite(Number(s)))
      throw new Error(name + ': enter a finite number, with no trailing text.');
    return Number(s);
  }
  function parseSettings(raw) {
    const out = {};
    for (const key of keys) {
      if (raw[key] === undefined || String(raw[key]).trim() === '') continue;
      const s = String(raw[key]).trim();
      if (key === 'left') {
        if (s === 'auto') continue;
        if (s !== 'true' && s !== 'false') throw new Error('left: choose Automatic, Left or Right.');
        out.left = s === 'true';
      } else if (key === 'levels') {
        out.levels = s.split(',').map(v => number(v, 'levels'));
      } else {
        const n = number(s, key === 'rho_bound' ? 'rho.bound' : key);
        if (key === 'nlevels' && (!Number.isSafeInteger(n) || n < 1))
          throw new Error('nlevels: enter a positive integer.');
        if (key === 'rho_bound' && !(n > 0 && n < 1))
          throw new Error('rho.bound: enter a number strictly between 0 and 1; 1 makes the correlation singular.');
        out[key] = n;
      }
    }
    return out;
  }
  function describe(settings, ngrid) {
    return (ngrid * ngrid) + ' profile fits on the contour grid, plus orthogonal-line fits. ' +
      (settings.levels ? 'Explicit levels take precedence over nlevels. ' : 'nlevels is an approximate contour count (R pretty breaks). ') +
      'Levels outside the fitted effect range produce no contour. Blank fields use the existing defaults. Press Fit to apply changes.';
  }
  function rString(value) {
    // JSON escapes quotes, backslashes and control characters using syntax R accepts.
    return JSON.stringify(String(value)).replace(/\u2028/g, '\\u2028').replace(/\u2029/g, '\\u2029');
  }
  function rScript(o, metadata) {
    metadata = metadata || {};
    const vec = a => 'c(' + a.map(v => number(v, 'R export')).join(', ') + ')';
    const args = ['ngrid = ' + number(o.ngrid, 'ngrid'),
      'level.ma = ' + number(o.level_ma, 'level.ma'), 'sign.rsb = ' + number(o.sign_rsb, 'sign.rsb')];
    for (const key of keys) {
      const v = o[key];
      if (v === undefined || v === null) continue;
      args.push(key.replace('_', '.') + ' = ' + (key === 'levels' ? vec(v) :
        key === 'left' ? (v ? 'TRUE' : 'FALSE') : number(v, key)));
    }
    for (const key of ['gamma0_range','gamma1_range'])
      if (o[key]) args.push(key.replace('_','.') + ' = ' + vec(o[key]));
    for (const key of ['title','complab','outclab'])
      if (metadata[key]) args.push(key + ' = ' + rString(metadata[key]));
    const labels = metadata.labels || o.TE.map((_, i) => 'Study ' + (i + 1));
    return '# Copas advanced settings: target metasens 1.5-3\n' +
      '# Run in an R environment with meta and metasens already installed.\n' +
      '# Exported inputs/settings, not a claim of bit-identical optimisers.\n' +
      'stopifnot(as.character(packageVersion("metasens")) == "1.5.3")\n' +
      'TE <- ' + vec(o.TE) + '\nseTE <- ' + vec(o.seTE) + '\n' +
      'studlab <- c(' + labels.map(rString).join(', ') + ')\n' +
      'm <- meta::metagen(TE, seTE, studlab = studlab, sm = "GEN", method.tau = ' +
      rString(metadata.method_tau || 'REML') + ', hakn = FALSE)\n' +
      'fit <- metasens::copas(m, ' + args.join(', ') + ', backtransf = FALSE)\n' +
      'summary(fit)\nprint(fit)\nplot(fit)\nsessionInfo()\n';
  }
  function mount(win) {
    const doc = win.document, host = doc.getElementById('copas-b2');
    if (!host || !win.AlmCopasCore) return;
    host.innerHTML = '<details><summary>Advanced Copas settings</summary>' +
      '<p class="hint">These settings affect the fitted sensitivity analysis, not just its appearance.</p>' +
      '<label>Approximate contour count (nlevels)<input id="b2-nlevels" type="text" inputmode="numeric" placeholder="10 (default)"></label>' +
      '<label>Explicit contour effects (levels)<input id="b2-levels" type="text" placeholder="Comma-separated effects, e.g. 0.1, 0.2, 0.3"></label>' +
      '<label>Orthogonal-line slope<input id="b2-slope" type="text" placeholder="Automatic"></label>' +
      '<label>Missing studies (left)<select id="b2-left" class="par-select"><option value="auto">Automatic (Egger regression)</option><option value="true">Left</option><option value="false">Right</option></select></label>' +
      '<label>Correlation bound (rho.bound)<input id="b2-rho_bound" type="text" inputmode="decimal" placeholder="0.9999 (default)"></label>' +
      '<button id="b2-reset" type="button">Use default advanced settings</button></details>' +
      '<p id="b2-message" role="status" aria-live="polite" class="note"></p>' +
      '<button id="b2-export" type="button" disabled>Download fitted R script</button>';
    const message = doc.getElementById('b2-message'), download = doc.getElementById('b2-export');
    let candidate = null, snapshot = null;
    const raw = () => Object.fromEntries(keys.map(k => [k, doc.getElementById('b2-' + k).value]));
    function validate() {
      try {
        const settings = parseSettings(raw());
        message.textContent = describe(settings, Number(doc.getElementById('opt-ngrid').value));
        message.dataset.state = 'valid';
        return settings;
      } catch (e) {
        message.textContent = 'Cannot fit: ' + e.message;
        message.dataset.state = 'invalid';
        return null;
      }
    }
    function invalidate() {
      candidate = null; snapshot = null; download.disabled = true;
      validate();
    }
    keys.forEach(k => {
      const input = doc.getElementById('b2-' + k);
      input.addEventListener('input', invalidate);
      input.addEventListener('change', invalidate);
    });
    doc.getElementById('b2-reset').addEventListener('click', function () {
      keys.forEach(k => { doc.getElementById('b2-' + k).value = k === 'left' ? 'auto' : ''; });
      invalidate();
    });
    doc.getElementById('btn-run').addEventListener('click', function (event) {
      if (!validate()) { event.stopImmediatePropagation(); event.preventDefault(); }
    }, true);
    // A local adapter: the underlying engine is called once with unchanged defaults.
    // Defined explicit hook arguments continue to override panel settings.
    const original = win.AlmCopasCore.copas;
    win.AlmCopasCore.copas = function (options) {
      const settings = validate();
      const isPageFit = doc.getElementById('par-panel').dataset.state === 'fitting';
      if (isPageFit) { candidate = null; snapshot = null; download.disabled = true; }
      if (!settings) return {refused:'advanced-settings-invalid', k:options.TE.length};
      const merged = Object.assign({}, options);
      for (const key of keys) if (merged[key] === undefined && settings[key] !== undefined) merged[key] = settings[key];
      const result = original.call(this, merged);
      if (isPageFit && result && !result.refused) candidate = {options:merged, result:result};
      return result;
    };
    // Observe the page's existing lifecycle, so exports never use edited, unfitted inputs.
    new win.MutationObserver(function () {
      const panel = doc.getElementById('par-panel');
      if (panel.dataset.state !== 'fitted') {
        snapshot = null; download.disabled = true;
        if (message.dataset.state === 'invalid' && panel.dataset.state === 'refused')
          doc.getElementById('summary').textContent = message.textContent;
        return;
      }
      const data = win._almLastCopas && win._almLastCopas();
      const parity = win.__almCopasParity && win.__almCopasParity();
      if (!candidate || !data || !parity) return;
      if (data.ngrid !== candidate.result.ngrid || !Object.is(data.slope, candidate.result.slope)) return;
      const meta = Object.assign({}, parity.titles, {method_tau:parity.options.method_tau,
        labels:parity.labels.map(r => r.label)});
      snapshot = rScript(candidate.options, meta);
      download.disabled = false;
      message.textContent = 'Fitted advanced settings recorded. ' + describe(parseSettings(raw()), data.ngrid);
    }).observe(doc.getElementById('par-panel'), {attributes:true, attributeFilter:['data-state']});
    doc.addEventListener('input', function (e) {
      if (!host.contains(e.target)) { candidate = null; snapshot = null; download.disabled = true; }
    });
    doc.addEventListener('change', function (e) {
      if (!host.contains(e.target)) { candidate = null; snapshot = null; download.disabled = true; }
    });
    download.addEventListener('click', function () {
      if (!snapshot) return;
      const url = win.URL.createObjectURL(new win.Blob([snapshot], {type:'text/plain;charset=utf-8'}));
      const a = doc.createElement('a'); a.href = url; a.download = 'copas-fitted-settings.R';
      doc.body.appendChild(a); a.click(); a.remove();
      win.setTimeout(() => win.URL.revokeObjectURL(url), 1000);
    });
    validate();
  }
  return {parseSettings, describe, rScript, mount};
});
