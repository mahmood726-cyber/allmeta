/* Numeric alternative to the effect-modifier graphic; values remain on its analysis scale. */
(function(g){
  "use strict";
  function esc(s) { return String(s).replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;"); }
  function table(rows, log, modname) {
    return '<p class="hint">The vertical dashed line marks the target; its point and solid interval show the transported mean and confidence interval. Plot and table use the analysis scale' + (log ? ' (log ratios), even when result cards are back-transformed' : '') + '.</p>'
      + '<details><summary>Plot data table</summary><table><caption>Plot data (analysis scale)</caption><thead><tr><th scope="col">Study</th><th scope="col">' + esc(modname) + '</th><th scope="col">Effect</th><th scope="col">SE</th></tr></thead><tbody>'
      + rows.map(function(d){return '<tr><th scope="row">'+esc(d.label)+'</th><td>'+d.x+'</td><td>'+d.est+'</td><td>'+d.se+'</td></tr>';}).join('') + '</tbody></table></details>';
  }
  var api={table:table}; g.AlmTransportPlot=api;
  if(typeof module!=="undefined" && module.exports) module.exports=api;
})(typeof window!=="undefined" ? window : globalThis);
