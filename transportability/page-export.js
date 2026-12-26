/* Export the analysed data and complete engine result; never rerun or round them. */
(function(g){
  "use strict";
  function record(state) {
    if (!state.__lastTransport || !state.__lastTransportInput) return null;
    return JSON.parse(JSON.stringify({schema:"allmeta-transportability-v1",input:state.__lastTransportInput,
      result:state.__lastTransport,rVerification:state.__lastRVerify || null}));
  }
  var api={record:record};
  if(typeof module!=="undefined" && module.exports) module.exports=api;
  if(g.document) g.document.getElementById("btn-json").addEventListener("click",function(){
    var data=record(g), status=g.document.getElementById("export-status");
    if(!data){status.textContent="Run a valid analysis before exporting.";return;}
    var url=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)+"\n"],{type:"application/json"}));
    var a=g.document.createElement("a");a.href=url;a.download="transportability-result.json";
    g.document.body.appendChild(a);a.click();a.remove();
    setTimeout(function(){URL.revokeObjectURL(url);},60000);
    status.textContent="Downloaded analysed inputs, full result and current R receipt (if available).";
  });
})(typeof window!=="undefined" ? window : globalThis);
