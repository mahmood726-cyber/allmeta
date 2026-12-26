/* All outputs are opt-in and appended below the existing page. No fit state is read or written. */
(function(root) {
  'use strict';
  if (typeof document === 'undefined') return;
  let section;
  function element(tag,text,parent) {
    const e=document.createElement(tag);
    if (text !== undefined) e.textContent=text;
    if (parent) parent.appendChild(e);
    return e;
  }
  function serialise(value) {
    return JSON.stringify(value,(k,v) => typeof v === 'number' && !Number.isFinite(v) ? String(v) : v,2);
  }
  root.NmaParityUI={add(title,description,example,calculate) {
    if (!section) {
      section=element('section',undefined,document.body);
      section.setAttribute('aria-label','Optional R parity utilities');
      section.id='nma-parity-utilities';
    }
    const details=element('details',undefined,section);
    element('summary',title,details);
    element('p',description,details);
    const label=element('label','Input JSON (independent of the current analysis)',details);
    const input=element('textarea',undefined,label);
    input.rows=8; input.cols=65; input.placeholder=serialise(example);
    const demo=element('button','Load synthetic demonstration',details); demo.type='button';
    demo.addEventListener('click',() => {input.value=serialise(example);});
    const run=element('button','Calculate',details); run.type='button';
    const output=element('div',undefined,details); output.setAttribute('aria-live','polite');
    run.addEventListener('click',() => {
      output.replaceChildren();
      try {
        const result=calculate(JSON.parse(input.value));
        if(result.warning) element('p',result.warning,output);
        const table=element('table',undefined,output);
        element('caption',title,table);
        const header=element('tr',undefined,element('thead',undefined,table));
        element('th','Row',header).scope='col';
        result.labels.forEach(v => {element('th',v,header).scope='col';});
        const body=element('tbody',undefined,table);
        result.values.forEach((row,i) => {
          const tr=element('tr',undefined,body);
          element('th',String((result.rows || result.labels)[i]),tr).scope='row';
          row.forEach(v => element('td',v===null ? 'NA (no comparison)' : String(v),tr));
        });
        const exportLabel=element('label','Result JSON (copy to export; Infinity denotes an unreachable distance or non-finite basis value)',output);
        const json=element('textarea',undefined,exportLabel); json.readOnly=true; json.rows=10; json.cols=65; json.value=serialise(result);
      } catch(e) { element('p',`Cannot calculate: ${e.message}`,output); }
    });
  }};
})(globalThis);
