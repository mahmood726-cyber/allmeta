"""Bounded continuation, preserving already recorded R results; no fabricated completion."""
import json,sys
from pathlib import Path
from run_all import run
D=Path(__file__).resolve().parent
r=sys.argv[1]
out=json.loads((D/'pubbias-tests-r.json').read_text())
seen={(x['case'],x['method']) for x in out}
history=[]
for c in json.loads((D/'inputs.json').read_text())['cases']:
 if 'pages' in c:continue
 for method in ['egger','begg','trimfill','thompson']:
  if (c['id'],method) in seen:continue
  if c['id']=='large1000' and method=='trimfill':
   result={'error':'The original R process exceeded the audit bound and was stopped by its verified PID; no R estimate returned.'}
   item={'case':c['id'],'method':method,'raw':{'result':result},'scaled':{'result':result}}
  else:
   execution=run([r,D/'pubbias-reference.R',D,c['id'],method],60);history.append(execution)
   if execution.get('exit_code')==0:item=json.loads((D/f"pubbias-{c['id']}-{method}-r.json").read_text())[0]
   else:item={'case':c['id'],'method':method,'raw':{'result':{'error':execution.get('error','R failed')}},'scaled':{'result':{'error':'not completed'}},'execution':execution}
  out.append(item)
  (D/'pubbias-tests-r.json').write_text(json.dumps(out,indent=2)+'\n',encoding='utf-8')
  (D/'pubbias-continuation.json').write_text(json.dumps(history,indent=2)+'\n',encoding='utf-8')
  print(c['id'],method,'recorded',flush=True)
