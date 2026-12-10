/* Optional dosresmeta::fracpol basis utility; does not change the fitted model. */
(function (root) {
  'use strict';
  const api = root.NmaParity = root.NmaParity || {};
  function roundEven(x) {
    const lo = Math.floor(x), f = x - lo;
    return f === 0.5 ? lo + (lo % 2) : Math.round(x);
  }
  api.fracpol = function ({x, p = [1, 1], shift, scale, scaling = true}) {
    if (!Array.isArray(x) || !x.length) throw new Error('Dose row 1: supply a nonempty numeric x array');
    x.forEach((v,i) => { if (typeof v !== 'number' || !Number.isFinite(v)) throw new Error(`Dose row ${i+1}: invalid value ${v}`); });
    if (!Array.isArray(p) || p.length !== 2 || p.some(v => typeof v !== 'number' || !Number.isFinite(v)))
      throw new Error(`Powers: expected two finite values, received ${JSON.stringify(p)}`);
    if (typeof scaling !== 'boolean') throw new Error(`Scaling value ${scaling}: expected true or false`);
    if (scaling) {
      if (shift === undefined) {
        shift = 0;
        const min = Math.min(...x);
        if (min <= 0) {
          const sorted = [...x].sort((a,b) => a-b);
          const gaps = sorted.slice(1).map((v,i) => v-sorted[i]).filter(v => v>0);
          shift = Math.ceil((Math.min(...gaps)-min)*10)/10;
        }
      } else if (typeof shift !== 'number' || !Number.isFinite(shift)) throw new Error(`Shift value ${shift}: expected a finite number`);
      if (scale === undefined) {
        const mean = x.reduce((s,v) => s+v+shift,0)/x.length;
        const log = Math.log10(mean);
        scale = 10 ** (Math.sign(log)*roundEven(Math.abs(log)));
      } else if (typeof scale !== 'number' || !Number.isFinite(scale)) throw new Error(`Scale value ${scale}: expected a finite number`);
    } else { shift=0; scale=1; }
    const values=x.map((v,i) => {
      const z=(v+shift)/scale;
      if (!(z>0)) throw new Error(`Dose row ${i+1}: value ${v} gives nonpositive or undefined transformed dose (shift ${shift}, scale ${scale})`);
      const a=p[0]===0 ? Math.log(z) : z**p[0];
      let b=p[1]===0 ? Math.log(z) : z**p[1];
      if (p[0]===p[1]) b*=Math.log(z);
      return [a,b];
    });
    return {labels:['Basis 1','Basis 2'],rows:x,values,powers:p,scaling:[shift,scale],
      warning:values.flat().every(Number.isFinite) ? '' : 'Non-finite basis values; inspect scale and powers before fitting.'};
  };
  if (root.NmaParityUI) root.NmaParityUI.add('Fractional polynomial powers and scaling',
    'Compute a two-column basis only (no model refit). Enter x doses, two p powers, optional shift and scale, and scaling true/false. Omitted shift/scale use dosresmeta automatic scaling.',
    {x:[0,1,10],p:[0.5,0.5],scaling:true},api.fracpol);
})(globalThis);
