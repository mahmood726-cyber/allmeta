/* Hop distances for an undirected comparison network; separate from model estimates. */
(function(root) {
  'use strict';
  const api=root.NmaParity=root.NmaParity || {};
  api.distance=function({labels,edges}) {
    if (!Array.isArray(labels) || labels.length<2) throw new Error('Label row 1: supply at least two treatment names');
    const index=new Map();
    labels.forEach((v,i) => {
      if (typeof v!=='string' || !v.trim() || index.has(v)) throw new Error(`Label row ${i+1}: invalid or duplicate value ${v}`);
      index.set(v,i);
    });
    if (!Array.isArray(edges)) throw new Error('Edge row 1: supply an array of [from,to] pairs');
    const values=labels.map((_,i) => labels.map((_,j) => i===j ? 0 : Infinity));
    edges.forEach((edge,k) => {
      if (!Array.isArray(edge) || edge.length!==2) throw new Error(`Edge row ${k+1}: expected [from,to], received ${JSON.stringify(edge)}`);
      edge.forEach(v => {if (!index.has(v)) throw new Error(`Edge row ${k+1}: unknown treatment value ${v}`);});
      const [i,j]=edge.map(v => index.get(v));
      if (i===j) throw new Error(`Edge row ${k+1}: self-comparison value ${edge[0]}`);
      values[i][j]=values[j][i]=1;
    });
    for(let k=0;k<labels.length;k++) for(let i=0;i<labels.length;i++) for(let j=0;j<labels.length;j++)
      values[i][j]=Math.min(values[i][j],values[i][k]+values[k][j]);
    return {labels:[...labels],values,warning:values.some(row => row.includes(Infinity)) ? 'Disconnected treatments: Infinity means no comparison path, not a very large finite distance.' : ''};
  };
  if(root.NmaParityUI) root.NmaParityUI.add('Network distance matrix',
    'Enter treatment labels and undirected [from,to] comparison edges. Distances count comparison steps, not weights. Repeated edges count once. Include isolated treatments in labels. No model fit is required.',
    {labels:['A','B','C','D'],edges:[['A','B'],['B','C']]},api.distance);
})(globalThis);
