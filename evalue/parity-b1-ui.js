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
      out.textContent = JSON.stringify(window.EValueParity.bundle(fun,args), null, 2);
    } catch (e) { out.textContent = 'Input error: '+e.message; }
  });
})();
