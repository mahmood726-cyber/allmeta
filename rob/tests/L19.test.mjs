import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read = p => readFileSync(new URL('../../'+p, import.meta.url),'utf8');
import Record from '../RobRecord.js';
test('assessment record preserves all provenance in an independent copy',()=>{const st={id:'x',label:'Trial',text:'Methods',answers:{D1:{'1.1':'Y'}},suggestion:{support:{D1:'Methods'}},override:{D1:'high'},confirmed:{D1:true}};const out=Record.snapshot([st],'engine-version');assert.equal(out._schema,'rob-record-v1');assert.equal(out.engine,'engine-version');assert.deepEqual(out.studies,[st]);out.studies[0].text='Changed';assert.equal(st.text,'Methods');});
test('synthesis download is after the storage catch',()=>{const html=read('rob/index.html');assert.match(html,/catch \(e\) \{ toast\("Could not write the RoB envelope; downloading a copy\."\); \}\s*downloadBlob/);});
