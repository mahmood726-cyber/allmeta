import {test} from 'node:test';
import assert from 'node:assert/strict';
import zlib from 'node:zlib';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);
const I=require('../../../../shared/file-import.js'), A=require('../../../../shared/analyse-my-data.js'); globalThis.AlmMaCore=require('../../../../shared/ma-core.js');
const crc=(b)=>{let c,t=[];for(let n=0;n<256;n++){c=n;for(let k=0;k<8;k++)c=c&1?0xedb88320^(c>>>1):c>>>1;t[n]=c>>>0;}let x=0xffffffff;for(const v of b)x=t[(x^v)&255]^(x>>>8);return (x^0xffffffff)>>>0;};
function zip(files,{deflate=true,flag=0}={}){ // files: {name: string}
  const parts=[],cd=[];let off=0;
  for(const [name,txt] of Object.entries(files)){
    const raw=Buffer.from(txt),data=deflate?zlib.deflateRawSync(raw):raw,nm=Buffer.from(name),h=Buffer.alloc(30);
    h.writeUInt32LE(0x04034b50,0);h.writeUInt16LE(20,4);h.writeUInt16LE(flag,6);h.writeUInt16LE(deflate?8:0,8);h.writeUInt32LE(crc(raw),14);h.writeUInt32LE(data.length,18);h.writeUInt32LE(raw.length,22);h.writeUInt16LE(nm.length,26);
    parts.push(h,nm,data);
    const c=Buffer.alloc(46);c.writeUInt32LE(0x02014b50,0);c.writeUInt16LE(20,4);c.writeUInt16LE(20,6);c.writeUInt16LE(flag,8);c.writeUInt16LE(deflate?8:0,10);c.writeUInt32LE(crc(raw),16);c.writeUInt32LE(data.length,20);c.writeUInt32LE(raw.length,24);c.writeUInt16LE(nm.length,28);c.writeUInt32LE(off,42);
    cd.push(c,nm);off+=30+nm.length+data.length;
  }
  const cdb=Buffer.concat(cd),e=Buffer.alloc(22);e.writeUInt32LE(0x06054b50,0);e.writeUInt16LE(cd.length/2,8);e.writeUInt16LE(cd.length/2,10);e.writeUInt32LE(cdb.length,12);e.writeUInt32LE(off,16);
  return new Uint8Array(Buffer.concat([...parts,cdb,e]));
}
const strs=['study','yi','sei','Alpha & Beta <1>','Gamma'];
const sheet=`<?xml version="1.0"?><worksheet><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="B1" t="s"><v>1</v></c><c r="C1" t="s"><v>2</v></c></row>
<row r="2"><c r="A2" t="s"><v>3</v></c><c r="B2"><v>0.3</v></c><c r="C2"><v>0.1</v></c></row>
<row r="3"><c r="A3" t="s"><v>4</v></c><c r="B3"><v>0.1</v></c><c r="C3"><v>0.15</v></c></row>
<row r="4"><c r="A4" t="inlineStr"><is><t>Delta</t></is></c><c r="B4"><v>0.45</v></c><c r="C4"/><c r="D4"><v>9</v></c></row>
<row r="5"><c r="A5" t="s"><v>3</v></c><c r="B5"><v>0.2</v></c><c r="C5"><v>0.2</v></c></row>
</sheetData></worksheet>`;
const xlsx=(o)=>zip({'[Content_Types].xml':'<Types/>','xl/workbook.xml':'<workbook><sheets><sheet name="Data &amp; more" sheetId="1" r:id="rId7"/><sheet name="Other" sheetId="2" r:id="rId8"/></sheets></workbook>',
  'xl/_rels/workbook.xml.rels':'<Relationships><Relationship Id="rId7" Type="x" Target="worksheets/sheet3.xml"/><Relationship Id="rId8" Type="x" Target="worksheets/sheet1.xml"/></Relationships>',
  'xl/sharedStrings.xml':'<sst>'+strs.map(s=>'<si><t>'+s.replace(/&/g,'&amp;').replace(/</g,'&lt;')+'</t></si>').join('')+'</sst>','xl/worksheets/sheet3.xml':sheet,'xl/worksheets/sheet1.xml':'<worksheet><sheetData><row r="1"><c r="A1"><v>1</v></c></row></sheetData></worksheet>'},o);

for(const deflate of [true,false]) test('xlsx ('+(deflate?'deflate':'stored')+'): the first sheet by the workbook order is read, strings/inline/blank cells/XML entities handled, and the table analyses',async()=>{
  const r=await I.fromBytes('x.xlsx',xlsx({deflate}));
  const lines=r.text.split('\n'); assert.equal(lines[0],'study\tyi\tsei\t'); assert.equal(lines[1],'Alpha & Beta <1>\t0.3\t0.1\t'); assert.equal(lines[3],'Delta\t0.45\t\t9');
  assert.match(r.notes[0],/Data & more/); assert.match(r.notes[0],/2 sheets/);
  const t=A.parseTable(r.text),d=A.detect(t); assert.equal(d.type,'effect-se'); const fx=A.toEffects(t,d,{});
  assert.equal(fx.studies.length,3); assert.equal(fx.dropped.length,1); assert.equal(fx.dropped[0].label,'Delta'); // blank SE row is reported, not guessed
});
test('refusals: legacy .xls, password flag, a non-xlsx zip, damaged data',async()=>{
  await assert.rejects(I.fromBytes('a.xls',new Uint8Array([1,2,3])),/\.xls/);
  await assert.rejects(I.fromBytes('a.xlsx',xlsx({flag:1})),/password/);
  await assert.rejects(I.fromBytes('a.xlsx',zip({'a.txt':'hi'})),/not an Excel/);
  await assert.rejects(I.fromBytes('a.xlsx',new Uint8Array([0x50,0x4b,1,2,3])),/Not a zip|damaged/);
});
const rm5=`<?xml version="1.0"?><COCHRANE_REVIEW><STUDIES><STUDY ID="STD-A" NAME="Aronson 1948"/><STUDY ID="STD-B" NAME="Ferguson &amp; Simes 1949"/><STUDY ID="STD-C" NAME="Rosenthal 1960"/></STUDIES>
<COMPARISON><DICH_OUTCOME><NAME>Tuberculosis</NAME><DICH_DATA STUDY_ID="STD-A" EVENTS_1="4" TOTAL_1="123" EVENTS_2="11" TOTAL_2="139"/><DICH_DATA STUDY_ID="STD-B" EVENTS_1="6" TOTAL_1="306" EVENTS_2="29" TOTAL_2="303"/><DICH_DATA STUDY_ID="STD-C" EVENTS_1="3" TOTAL_1="231" EVENTS_2="11" TOTAL_2="220"/></DICH_OUTCOME>
<CONT_OUTCOME><NAME>Weight</NAME><CONT_DATA STUDY_ID="STD-A" MEAN_1="10" SD_1="2" TOTAL_1="20" MEAN_2="8" SD_2="2" TOTAL_2="20"/><CONT_DATA STUDY_ID="STD-B" MEAN_1="9" SD_1="3" TOTAL_1="30" MEAN_2="8.5" SD_2="3" TOTAL_2="30"/></CONT_OUTCOME></COMPARISON></COCHRANE_REVIEW>`;
test('RevMan: dichotomous outcome becomes the page table (names decoded) and reproduces the three BCG rows; continuous outcome listed too',()=>{
  const r=I.rm5ToText(rm5); assert.equal(r.outcomes.length,2); assert.equal(r.outcomes[0].kind,'binary'); assert.equal(r.outcomes[1].kind,'continuous');
  const t=A.parseTable(r.text),d=A.detect(t); assert.equal(d.type,'binary'); const fx=A.toEffects(t,d,{measure:'OR'});
  assert.deepEqual(fx.studies.map(s=>s.label),['Aronson 1948','Ferguson & Simes 1949','Rosenthal 1960']);
  const e=A._escalcBinary(4,119,11,128,'OR'); assert.ok(Math.abs(fx.studies[0].yi-e.yi)<1e-12);
  const t2=A.parseTable(r.outcomes[1].text),d2=A.detect(t2); assert.equal(d2.type,'continuous');
  assert.match(r.notes[0],/treatment group/);
});
test('RevMan refusals: not a RevMan file, no usable outcome',()=>{
  assert.throws(()=>I.rm5ToText('<html/>'),/RevMan/); assert.throws(()=>I.rm5ToText('<COCHRANE_REVIEW><COMPARISON><IV_OUTCOME/></COMPARISON></COCHRANE_REVIEW>'),/No dichotomous or continuous/);
});
// Real workbooks written by two independent programs (openpyxl 3.1.5; LibreOffice "Calc MS Excel 2007 XML"), BCG trials, 13 rows.
import fs from 'node:fs';
for(const f of ['bcg-openpyxl.xlsx','bcg-libreoffice.xlsx']) test('real workbook '+f+' is read to exactly the BCG table and pools to the metafor result (RR REML -0.7145)',async()=>{
  const r=await I.fromBytes(f,new Uint8Array(fs.readFileSync(new URL('../fixtures/import/'+f,import.meta.url))));
  const EX=require('../../../../analyse-my-data/examples.js'); assert.equal(r.text,EX['binary-bcg'].text.trim().split('\n').map(l=>l.split(',').join('\t')).join('\n'));
  const t=A.parseTable(r.text),d=A.detect(t),fx=A.toEffects(t,d,{measure:'RR'}),an=A.analyse(fx,{knha:false});
  assert.equal(an.k,13); assert.ok(Math.abs(an.mu+0.7145)<5e-5);
});
