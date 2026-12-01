/* netmatrix-style summaries of supplied numeric comparison metadata. */
(function(root) {
  'use strict';
  const api=root.NmaParity=root.NmaParity || {};
  api.metadata=function({labels,rows,func='mode',ties='first',levels,valueLabels}) {
    if (!Array.isArray(labels) || labels.length<2) throw new Error('Label row 1: supply at least two treatment names');
    const index=new Map();
    labels.forEach((v,i) => {
      if (typeof v!=='string' || !v.trim() || index.has(v)) throw new Error(`Label row ${i+1}: invalid or duplicate value ${v}`);
      index.set(v,i);
    });
    if (!['mode','min','max','mean','median','sum'].includes(func)) throw new Error(`Function value ${func}: use mode, min, max, mean, median or sum`);
    if (!['first','last'].includes(ties)) throw new Error(`Tie value ${ties}: use first or last (deterministic)`);
    if (levels !== undefined && (!Array.isArray(levels) || new Set(levels).size!==levels.length || levels.some(v => typeof v!=='number' || !Number.isFinite(v))))
      throw new Error(`Levels value ${JSON.stringify(levels)}: expected distinct numeric codes`);
    if (valueLabels !== undefined && (!levels || !Array.isArray(valueLabels) || valueLabels.length!==levels.length))
      throw new Error(`Category labels value ${JSON.stringify(valueLabels)}: must match levels`);
    if (!Array.isArray(rows)) throw new Error('Metadata row 1: expected an array of comparisons');
    const groups=labels.map(() => labels.map(() => []));
    rows.forEach((r,k) => {
      if (!r || !index.has(r.from) || !index.has(r.to)) throw new Error(`Metadata row ${k+1}: unknown treatment value ${JSON.stringify(r)}`);
      if (r.from===r.to) throw new Error(`Metadata row ${k+1}: self-comparison value ${r.from}`);
      if (r.value===null) return; // R netmatrix excludes missing metadata.
      if (typeof r.value!=='number' || !Number.isFinite(r.value)) throw new Error(`Metadata row ${k+1}: invalid numeric value ${r.value}`);
      const i=index.get(r.from),j=index.get(r.to);
      groups[i][j].push(r.value);groups[j][i].push(r.value);
    });
    function aggregate(a) {
      if (!a.length) return null;
      a.sort((a,b) => a-b);
      let value;
      if(func==='min') value=a[0];
      if(func==='max') value=a.at(-1);
      if(func==='sum' || func==='mean') value=a.reduce((s,v) => s+v,0)/(func==='mean' ? a.length : 1);
      if(func==='median') value=(a[Math.floor((a.length-1)/2)]+a[Math.floor(a.length/2)])/2;
      if(func==='mode') {
        const counts=new Map();a.forEach(v => counts.set(v,(counts.get(v)||0)+1));
        const max=Math.max(...counts.values());
        const candidates=[...counts.keys()].filter(v => counts.get(v)===max);
        value=ties==='first' ? candidates[0] : candidates.at(-1);
      }
      if(levels) {
        const position=levels.indexOf(value);
        return position<0 ? null : (valueLabels || levels)[position];
      }
      return value;
    }
    return {labels:[...labels],values:groups.map(row => row.map(aggregate)),aggregation:func,ties,
      warning:'NA denotes no non-missing metadata or an unmapped category. Mode ties use the smallest (first) or largest (last) code; no random tie selection.'};
  };
  if(root.NmaParityUI) root.NmaParityUI.add('Pairwise metadata matrix',
    'Enter labels and rows with from, to and numeric value (null means missing). Choose func: mode, min, max, mean, median or sum; ties: first or last. Optional levels and valueLabels map numeric codes to text. This summarises supplied metadata without fitting a network.',
    {labels:['A','B','C'],rows:[{from:'A',to:'B',value:2},{from:'B',to:'A',value:4},{from:'B',to:'C',value:8}],func:'mode',ties:'first'},api.metadata);
})(globalThis);
