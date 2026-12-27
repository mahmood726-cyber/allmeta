(function (root) {
  'use strict';
  var VERSION = 'p27-workflow-1.0.0';
  var fields = ['alpha','K','timing','spend','param','sided','fut','fparam','bind','power','sd','nmax','alts','comb','ssr','cp','smin','smax','th1','iter','seed'];
  var enums = {spend:['obf','pocock','landemets','hsd'], sided:['1','2'], fut:['none','obf','pocock','landemets','hsd'], bind:['0','1'], comb:['inverseNormal','groupSequential'], ssr:['0','1']};
  var names = {alpha:'Alpha',K:'Looks (K)',timing:'Information fractions',spend:'Efficacy spending',param:'Efficacy spending parameter',sided:'Test',fut:'Futility spending',fparam:'Futility spending parameter',bind:'Futility bound',power:'Power',sd:'Standard deviation',nmax:'Planned total N',alts:'Mean differences',comb:'Test statistic',ssr:'Sample-size re-estimation',cp:'Target conditional power',smin:'Min stage size',smax:'Max stage size',th1:'Assumed effect for SSR',iter:'Simulated trials',seed:'Seed'};
  function number(raw, name) {
    var s = String(raw).trim();
    if (s.indexOf(',') >= 0) throw new Error(name + ': decimal-comma input is refused; use a decimal point.');
    if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?$/.test(s) || !Number.isFinite(Number(s)))
      throw new Error(name + ': enter a finite number; empty values and trailing text are refused.');
    return Number(s);
  }
  function list(raw, name) {
    // Same tokens and numbers as origin/main's numList (split on [,;\s]+, empty cells dropped, Number()), so every
    // list the page accepted before is accepted with identical values; only the refusal message is more specific.
    var out = [];
    String(raw).split(/\r?\n/).forEach(function (line, i) {
      line.split(/[,;\s]+/).filter(function (x) { return x !== ''; }).forEach(function (v, j) {
        var x = Number(v);
        if (!Number.isFinite(x)) throw new Error(name + ', line ' + (i + 1) + ', value ' + (j + 1) + ': "' + v.slice(0, 20) + '" is not a finite number.' + hint(raw));
        out.push(x);
      });
    });
    return out;
  }
  // Advisory only: appended to a refusal the page makes anyway, never a reason to refuse.
  function hint(raw) {
    return /\d,\d/.test(raw) && /;|\t/.test(raw) ? ' Commas and semicolons both separate values here; if you used decimal commas, use decimal points.' : '';
  }
  function validateField(id, raw) {
    var name = names[id];
    if (enums[id]) {
      if (enums[id].indexOf(raw) < 0) throw new Error(name + ': choose ' + enums[id].join(', ') + '.');
      return;
    }
    if ((id === 'timing' || id === 'th1') && raw === '') return;
    if (id === 'timing' || id === 'alts') { list(raw, name); return; }
    var n = number(raw, name);
    var range = {alpha:[0.0001,0.4],K:[1,10],power:[0.5,0.99],iter:[100,1000000],seed:[0,4294967295]}[id];
    if (range && (n < range[0] || n > range[1])) throw new Error(name + ': outside the allowed range ' + range.join(' to ') + '.');
    if (['K','iter','seed'].indexOf(id) >= 0 && !Number.isInteger(n)) throw new Error(name + ': enter a whole number.');
    if (['sd','nmax','smin','smax'].indexOf(id) >= 0 && !(n > 0)) throw new Error(name + ': must be above zero.');
    if (id === 'cp' && !(n > 0 && n < 1)) throw new Error(name + ': must be strictly between 0 and 1.');
  }
  // Deliberately bounded schema: field,value, one record per physical line.
  // Quoted commas and doubled quotes are accepted; multiline quoted cells are refused.
  function parseSettings(text) {
    if (text.length > 65536) throw new Error('Settings CSV is too large (maximum 64 KiB).');
    var lines = text.replace(/^\uFEFF/, '').replace(/\r\n/g,'\n').split('\n');
    while (lines.length && lines[lines.length - 1] === '') lines.pop();
    if (lines.shift() !== 'field,value') throw new Error('CSV line 1: expected the header field,value.');
    var result = {};
    lines.forEach(function (line, i) {
      var at = 'CSV line ' + (i + 2) + ': ';
      var m = /^([^,\"]+),(?:"((?:[^"]|"")*)"|([^",]*))$/.exec(line);
      if (!m) throw new Error(at + 'expected two cells; quote lists containing commas. Multiline cells are not supported.');
      var id = m[1].trim(), value = (m[2] === undefined ? m[3] : m[2].replace(/""/g,'"')).trim();
      if (fields.indexOf(id) < 0) throw new Error(at + 'unknown field ' + id + '.');
      if (Object.prototype.hasOwnProperty.call(result, id)) throw new Error(at + 'duplicate field ' + id + '.');
      try { validateField(id, value); } catch (e) { throw new Error(at + id + ': ' + e.message); }
      // Native number inputs reject some valid numeric spellings (e.g. +4 or 5.).
      // Normalize validated scalar cells without changing their numeric value.
      result[id] = !enums[id] && ['timing','alts','th1'].indexOf(id) < 0 ? String(Number(value)) : value;
    });
    if (!Object.keys(result).length) throw new Error('CSV line 2: provide at least one setting.');
    return result;
  }
  function clone(value) {
    return JSON.parse(JSON.stringify(value, function (_, v) { return typeof v === 'number' && !Number.isFinite(v) ? String(v) : v; }));
  }
  function snapshot(inputs, settings, rows, build) {
    return clone({ schema:'Ahmadmeta.gsdesign.results.v1', versions:{workflow:VERSION,app:build || null,
      buildIdentity: build && build.sha && !/^0+$/.test(build.sha) ? 'deployed commit' : 'local build: commit identity unavailable',
      referencePackages:'gsDesign 3.11.0; rpact 4.4.0 (reference targets, not executed by this export)'},
      encoding:'Non-finite numbers are strings NaN, Infinity or -Infinity, never silently null.',
      inputs:inputs, settings:settings, results:{boundaries:Array.from(rows),design:rows.design,simulation:null} });
  }
  async function bundle(value) {
    if (!value) throw new Error('Compute valid boundaries before exporting.');
    if (!root.crypto || !root.crypto.subtle) throw new Error('SHA-256 is unavailable here. Open the app on localhost or HTTPS to export checksummed results.');
    var payload = clone(value), nonFinite = [];
    // Scan only results: user-entered text that happens to say "NaN" is not a result.
    // Values are already encoded by clone(); paths use JSON Pointer escaping.
    function visit(v, path) {
      if (v && typeof v === 'object') Object.keys(v).forEach(function (k) {
        visit(v[k], path + '/' + k.replace(/~/g,'~0').replace(/\//g,'~1'));
      });
      else if (v === 'NaN' || v === 'Infinity' || v === '-Infinity') nonFinite.push({path:path,value:v});
    }
    visit(payload.results, '/results');
    payload.diagnostics = {nonFiniteResults:nonFinite,
      note:'Encoded non-finite result values, located by JSON Pointer. These may represent absent bounds or undefined conditional summaries; this list does not assess statistical validity.'};
    var bytes = new TextEncoder().encode(JSON.stringify(payload));
    var hash = await root.crypto.subtle.digest('SHA-256', bytes);
    return {payload:payload,checksum:{algorithm:'SHA-256',serialization:'UTF-8 JSON.stringify(payload), no whitespace',
      value:Array.from(new Uint8Array(hash)).map(function (v) { return v.toString(16).padStart(2,'0'); }).join('')}};
  }
  function quote(s) { return '"' + String(s).replace(/"/g,'""') + '"'; }
  function csv(b) {
    var rows = ['path,json_value'];
    function visit(v,p) {
      if (v && typeof v === 'object' && Object.keys(v).length) Object.keys(v).forEach(function (k) { visit(v[k],p ? p+'.'+k : k); });
      else rows.push(quote(p) + ',' + quote(JSON.stringify(v)));
    }
    visit(b,''); return rows.join('\r\n') + '\r\n';
  }
  function download(text, filename, type) {
    var url = URL.createObjectURL(new Blob([text],{type:type+';charset=utf-8'})), a = document.createElement('a');
    a.href = url; a.download = filename; document.body.appendChild(a); a.click();
    setTimeout(function () { document.body.removeChild(a); URL.revokeObjectURL(url); },0);
  }
  function bind(read, apply) {
    var $ = function (id) { return document.getElementById(id); }, generation = 0;
    function status(t) { $('workflow-status').textContent = t; }
    function importText(text) {
      var values = parseSettings(text); apply(values);
      status('Settings imported. Review the fields, then Compute boundaries; previous results have been withdrawn.');
    }
    $('settings-apply').addEventListener('click',function () {
      generation++;
      try { importText($('settings-paste').value); } catch (e) { status(e.message); }
    });
    fields.forEach(function (id) { ['input','change'].forEach(function (event) { $(id).addEventListener(event,function () { generation++; status(''); }); }); });
    $('settings-file').addEventListener('change',async function () {
      var mine = ++generation, file = $('settings-file').files[0]; if (!file) return;
      try {
        if (file.size > 65536) throw new Error('Settings CSV is too large (maximum 64 KiB).');
        var text = await file.text();
        if (mine !== generation) { status('File import discarded because settings changed while reading. Select the file again.'); return; }
        importText(text);
      } catch (e) { status(e.message); }
      finally { $('settings-file').value = ''; }
    });
    $('settings-save').addEventListener('click',function () {
      try {
        var values = read(), text = 'field,value\r\n'+fields.map(function (id) { return id+','+quote(values[id]); }).join('\r\n')+'\r\n';
        parseSettings(text); // Refuse invalid/formula-like text before writing a spreadsheet input file.
        download(text,'gsdesign-settings.csv','text/csv');
        status('Settings CSV downloaded; this is an input template, not evidence of a computed result.');
      } catch (e) { status(e.message); }
    });
    ['json','csv'].forEach(function (format) { $('export-'+format).addEventListener('click',async function () {
      var saved = root._almGSDExport;
      try {
        var b = await bundle(saved);
        if (saved !== root._almGSDExport) throw new Error('Results changed during export. Recompute and export again.');
        download(format === 'json' ? JSON.stringify(b,null,2)+'\n' : csv(b),'gsdesign-results.'+format,format === 'json' ? 'application/json' : 'text/csv');
        status('Downloaded '+format.toUpperCase()+' with inputs, settings, complete computed results, versions and SHA-256 checksum.');
      } catch (e) { status(e.message); }
    }); });
  }
  var api = {version:VERSION,fields:fields,number:number,list:list,hint:hint,validateField:validateField,parseSettings:parseSettings,clone:clone,snapshot:snapshot,bundle:bundle,csv:csv,bind:bind};
  root.GSDWorkflow = api;
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
})(typeof window !== 'undefined' ? window : globalThis);
