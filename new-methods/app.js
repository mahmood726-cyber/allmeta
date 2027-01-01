(function () {
  'use strict';
  const { TABS } = NewMethods, states = new Map();
  let active = TABS[0].id, methods;
  const $ = id => document.getElementById(id);
  function el(tag, text, attrs = {}) {
    const e = document.createElement(tag);
    if (text !== undefined) e.textContent = text;
    for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v);
    return e;
  }
  function format(value) {
    if (value === null) return 'Not estimable';
    if (typeof value !== 'number') return String(value);
    if (Number.isInteger(value)) return String(value);
    if (value !== 0 && Math.abs(value) < .000001) return value.toExponential(6);
    return value.toFixed(9).replace(/0+$/, '').replace(/\.$/, '');
  }
  function refreshMethods() { if (methods) methods.refresh(); }
  function clear(state, message) {
    if (state.worker) { state.worker.terminate(); state.worker = null; }
    state.result = null;
    state.body.replaceChildren(); state.notes.replaceChildren();
    state.run.disabled = false; state.cancel.hidden = true;
    state.status.textContent = message;
    state.exports.querySelectorAll('button').forEach(b => { b.disabled = true; });
    refreshMethods();
  }
  function select(id, focus = false) {
    const old = states.get(active);
    if (old && old.worker) clear(old, 'Run cancelled when switching methods.');
    active = id;
    for (const [key, s] of states) {
      const chosen = key === id;
      s.tab.setAttribute('aria-selected', String(chosen)); s.tab.tabIndex = chosen ? 0 : -1; s.panel.hidden = !chosen;
    }
    if (focus) states.get(id).tab.focus();
    refreshMethods();
  }
  function start(tab, state) {
    clear(state, 'Running locally… You can cancel or change the inputs.');
    const settings = {};
    for (const s of tab.settings || []) settings[s.id] = s.type === 'checkbox' ? $(tab.id + '-' + s.id).checked : $(tab.id + '-' + s.id).value;
    state.run.disabled = true; state.cancel.hidden = false;
    try {
      const worker = new Worker('worker.js'); state.worker = worker;
      worker.onmessage = ({ data }) => {
        if (state.worker !== worker) return;
        worker.terminate(); state.worker = null; state.run.disabled = false; state.cancel.hidden = true;
        if (data.error) { clear(state, 'Input or calculation refused: ' + data.error); return; }
        const result = data.result;
        result.build = { ...AlmBuildInfo }; state.result = result;
        for (const r of result.rows) {
          const tr = el('tr', undefined, { 'data-key': r.key });
          tr.append(el('th', r.label, { scope: 'row' }), el('td', format(r.value))); state.body.append(tr);
        }
        for (const note of result.notes) state.notes.append(el('li', note));
        state.status.textContent = 'Complete. Results reflect the current input and settings.';
        state.exports.querySelectorAll('button').forEach(b => { b.disabled = false; });
        refreshMethods();
      };
      worker.onerror = event => {
        event.preventDefault();
        // A terminated worker can deliver a queued loading error. It must not
        // clear a newer run or overwrite an input-change/cancellation message.
        if (state.worker !== worker) return;
        clear(state, 'Calculation could not start. Serve the local repository over HTTP so the worker can load; no internet is needed.');
      };
      worker.postMessage({ id: tab.id, text: state.input.value, settings });
    } catch (error) { clear(state, 'Calculation could not start: ' + error.message); }
  }
  for (const [i, tab] of TABS.entries()) {
    const prefix = tab.id;
    const button = el('button', (i + 1) + '. ' + tab.title, { type: 'button', id: 'tab-' + prefix, role: 'tab', 'aria-controls': 'panel-' + prefix, 'aria-selected': String(i === 0), tabindex: i === 0 ? '0' : '-1' });
    button.addEventListener('click', () => select(prefix)); $('tabs').append(button);
    button.addEventListener('keydown', e => {
      const step = { ArrowRight: 1, ArrowLeft: -1, Home: -i, End: TABS.length - 1 - i }[e.key];
      if (step === undefined) return;
      e.preventDefault(); select(TABS[(i + step + TABS.length) % TABS.length].id, true);
    });
    const panel = el('section', undefined, { id: 'panel-' + prefix, class: 'panel', role: 'tabpanel', 'aria-labelledby': button.id }); panel.hidden = i !== 0;
    panel.append(el('h2', tab.title), el('p', tab.description));
    const limits = el('aside', undefined, { class: 'limits', 'aria-labelledby': 'limits-title-' + prefix });
    limits.append(el('h3', 'Limits', { id: 'limits-title-' + prefix }), el('p', tab.limits)); panel.append(limits);
    const workspace = el('div', undefined, { class: 'workspace' }), inputSide = el('div'), outputSide = el('div'); workspace.append(inputSide, outputSide); panel.append(workspace);
    inputSide.append(el('label', 'Paste CSV / tab-separated data', { for: prefix + '-data' }));
    const input = el('textarea', '', { id: prefix + '-data', spellcheck: 'false', 'aria-describedby': prefix + '-columns' });
    inputSide.append(input, el('p', 'Header: ' + tab.columns.map(c => c.name + (c.optional ? ' (optional)' : '')).join(', ') + '. CSV, tabs or semicolons; decimal point required. Blank required cells are refused. Limit: 2000 rows / 100,000 characters.', { id: prefix + '-columns', class: 'hint' }), el('p', tab.source, { class: 'hint' }));
    for (const s of tab.settings || []) {
      const id = prefix + '-' + s.id, label = el('label', s.label, { for: id });
      const control = el('input', undefined, { id, type: s.type });
      if (s.type === 'checkbox') control.checked = s.value;
      else { control.value = s.value; if (s.type === 'number') { control.min = s.min; control.max = s.max; control.step = s.step === undefined ? (s.integer === false ? 'any' : '1') : s.step; } }
      inputSide.append(label, control);
    }
    const actions = el('div', undefined, { class: 'actions' });
    const example = el('button', 'Load example', { type: 'button' }), run = el('button', 'Run', { type: 'button', class: 'primary' }), cancel = el('button', 'Cancel', { type: 'button' }); cancel.hidden = true;
    actions.append(example, run, cancel); inputSide.append(actions);
    const status = el('p', 'Load an example or paste data, then Run.', { role: 'status', 'aria-live': 'polite', class: 'status' });
    inputSide.append(status);
    const table = el('table'); table.append(el('caption', tab.title + ' results'));
    const head = el('thead'), tr = el('tr'); tr.append(el('th', 'Quantity', { scope: 'col' }), el('th', 'Value', { scope: 'col' })); head.append(tr);
    const body = el('tbody'); table.append(head, body);
    const notes = el('ul'), exports = el('div', undefined, { id: prefix + '-exports', 'aria-label': tab.title + ' exports' }); outputSide.append(table, notes, exports);
    $('panels').append(panel);
    const state = { tab: button, panel, input, run, cancel, body, notes, status, exports, result: null, worker: null }; states.set(prefix, state);
    alm.resultsExport({ target: exports, basename: 'new-methods-' + prefix, title: tab.title + ' (draft)', methods: () => state.result ? state.result.method + ' Limits: ' + tab.limits : '', getResults: () => state.result });
    exports.querySelectorAll('button').forEach(b => { b.disabled = true; });
    panel.addEventListener('input', e => { if (e.target.matches('input, textarea')) clear(state, 'Inputs changed. Run again to update results.'); });
    panel.addEventListener('change', e => { if (e.target.matches('input, textarea')) clear(state, 'Inputs changed. Run again to update results.'); });
    example.addEventListener('click', () => {
      input.value = tab.example;
      for (const s of tab.settings || []) { const c = $(prefix + '-' + s.id); if (s.type === 'checkbox') c.checked = s.value; else c.value = s.value; }
      input.dispatchEvent(new Event('input', { bubbles: true })); state.status.textContent = 'Example loaded. Run to calculate.';
    });
    run.addEventListener('click', () => start(tab, state)); cancel.addEventListener('click', () => clear(state, 'Run cancelled. No result is available.'));
  }
  methods = AlmMethodsPanel.mount({ container: $('methods-panel'), page: 'new-methods', filename: 'new-methods-text', getSpec() {
    const r = states.get(active).result;
    if (!r) return { blocked: 'Run the current method first. No completed result is available.' };
    return { extraMethods: [r.method, 'Limits: ' + r.limits], resultsText: r.rows.map(x => x.label + ': ' + format(x.value)).join('; ') + '.', coveredByExtra: ['number of studies', 'effect measure', 'model (', 'how heterogeneity'] };
  } });
  AlmAutosave.install({ appKey: 'new-methods', selectors: ['#panels textarea', '#panels input'] });
  const b = AlmBuildInfo;
  $('build-info').textContent = 'Build: ' + b.version + (/^0+$/.test(b.sha) ? ' · local draft; no deployed commit stamp' : ' · ' + b.shortSha);
})();
