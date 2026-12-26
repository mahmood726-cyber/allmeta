(function () {
  'use strict';
  const byId = id => document.getElementById(id);
  // A result must not stay on screen beside inputs it was not calculated from.
  byId('parity-panel').addEventListener('input', function () {
    const out = byId('parity-output');
    if (out.textContent) out.textContent = 'Inputs changed since the last result. Press the button above to calculate again.';
  });
  byId('parity-run').addEventListener('click', function () {
    const out = byId('parity-output');
    out.textContent = '';
    try {
      const args = {};
      const fun = byId('parity-function').value;
      const fields = fun === 'twoXtwoRR' ? ['n11','n10','n01','n00','alpha'] : fun === 'evalues.RD' ? ['n11','n10','n01','n00','alpha','true','grid'] : ['est','lo','hi','true'];
      for (const name of fields) {
        const input = byId('parity-'+name), raw = input.value.trim();
        if (input.validity && input.validity.badInput) throw new RangeError(name+': invalid number');
        if (raw !== '') {
          const n = Number(raw);
          if (!Number.isFinite(n)) throw new RangeError(name+'='+raw+': expected a finite number');
          args[name] = n;
        }
      }
      args.rare = byId('parity-rare').checked;
      const report = window.EValueParity.bundle(fun,args);
      // EValue calculates with inputs that no data can give, and the parity result above keeps its answer: say so.
      const warnings = [];
      if (fun === 'twoXtwoRR' && ['n11','n10','n01','n00'].some(k => args[k] < 0))
        warnings.push('A count is below 0, which is impossible. R still calculates; do not use this result.');
      if (fun === 'twoXtwoRR' && args.alpha != null && !(args.alpha > 0 && args.alpha < 1))
        warnings.push('alpha='+args.alpha+' is not between 0 and 1, so the limits are not a confidence interval.');
      if (fun !== 'twoXtwoRR' && fun !== 'evalues.RD') for (const k of ['lo','hi','true']) if (args[k] < 0)
        warnings.push(k+'='+args[k]+' is below 0, which a ratio cannot be. If it is on the log scale, enter its exponential. Do not use this result.');
      if (warnings.length) report.warnings = warnings;
      out.textContent = JSON.stringify(report, null, 2);
    } catch (e) { out.textContent = 'Input error: '+e.message; }
  });
})();
