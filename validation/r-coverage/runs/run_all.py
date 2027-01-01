"""Offline reproduction entry point. Requires installed R packages and Playwright; never installs anything."""
import argparse,json,os,subprocess,sys,time
from pathlib import Path
ROOT=Path(__file__).resolve().parents[3];S=Path(__file__).resolve().parent;D=Path(os.environ.get('R_COVERAGE_RAW_DIR',str(S)))

def run(cmd,timeout=120):
    start=time.monotonic()
    p=subprocess.Popen([str(x) for x in cmd],cwd=ROOT,stdout=subprocess.PIPE,stderr=subprocess.PIPE,text=True,encoding='utf-8',errors='replace')
    try:
        stdout,stderr=p.communicate(timeout=timeout)
        return {'command':[str(x) for x in cmd],'exit_code':p.returncode,'elapsed_s':time.monotonic()-start,'stdout':stdout,'stderr':stderr}
    except subprocess.TimeoutExpired:
        # Target only this audit's process tree, never global process-name cleanup.
        try:
            import psutil
            parent=psutil.Process(p.pid)
            for child in parent.children(recursive=True):child.kill()
            parent.kill()
        except (ImportError,ProcessLookupError):p.kill()
        stdout,stderr=p.communicate()
        return {'command':[str(x) for x in cmd],'timeout_s':timeout,'error':'R execution exceeded the per-case deadline','stdout':stdout,'stderr':stderr}

def main():
    ap=argparse.ArgumentParser();ap.add_argument('--rscript',type=Path,required=True);ap.add_argument('--playwright-module',required=True);ap.add_argument('--hunt-dir',type=Path);args=ap.parse_args()
    os.chdir(ROOT);os.environ['PLAYWRIGHT_MODULE']=args.playwright_module;os.environ['PYTHONDONTWRITEBYTECODE']='1'
    r=args.rscript
    # Prefer the native Windows executable over the spawning launcher, so timeout termination is reliable.
    native=r.parent/'x64'/r.name
    if native.exists():r=native
    history=[]
    def step(cmd,timeout=120,required=True):
        result=run(cmd,timeout);history.append(result);(D/'reproduction-execution.json').write_text(json.dumps(history,indent=2)+'\n',encoding='utf-8')
        print(Path(str(cmd[1])).name,result.get('exit_code',result.get('error')),flush=True)
        if required and result.get('exit_code')!=0:raise RuntimeError(result)
        return result
    D.mkdir(parents=True,exist_ok=True)
    if args.hunt_dir:step([sys.executable,S.parent/'inventory.py','--hunt-dir',args.hunt_dir,'--output-dir',D.parent],600)
    (D/'inputs.json').write_bytes(subprocess.check_output(['node',S/'fixtures.cjs']))
    step([r,S/'preflight.R',D/'environment.json'])
    step([r,S/'reference.R',D],180)
    selection=json.loads((S.parent/'selection.json').read_text())
    for page in selection['selected']+selection.get('supplementary_pages',[]):step(['node',S/'page-runner.cjs',page],180)
    pubbias=[]
    for c in json.loads((D/'inputs.json').read_text(encoding='utf-8'))['cases']:
        if 'pages' in c:continue
        for method in ['egger','begg','trimfill','thompson']:
            result=step([r,S/'pubbias-reference.R',D,c['id'],method],60,False)
            if result.get('exit_code')==0:pubbias+=json.loads((D/f"pubbias-{c['id']}-{method}-r.json").read_text(encoding='utf-8'))
            else:pubbias.append({'case':c['id'],'method':method,'raw':{'result':{'error':result.get('error','R failed')}},'scaled':{'result':{'error':'not completed'}},'execution':result})
    (D/'pubbias-tests-r.json').write_text(json.dumps(pubbias,indent=2)+'\n',encoding='utf-8')
    step([r,S/'pubbias-formula.R',D])
    step([r,S/'pubbias-default.R',D])
    step([sys.executable,S/'pubbias-formula-checks.py'])
    step([r,S/'specialized-reference.R',D,'regression'],120)
    rare=[]
    for c in json.loads((D/'rare-events-glmm-inputs.json').read_text()):
        result=step([r,S/'specialized-reference.R',D,c['id']],60,False)
        if result.get('exit_code')==0:rare+=json.loads((D/('rare-'+c['id']+'-r.json')).read_text())
        else:rare.append({'case':c['id'],'method':'UM.FS' if c['id'] in ['tiny_binary','dominant_binary'] else 'CM.EL','result':{'error':result.get('error','R failed')},'execution':result})
    (D/'rare-events-glmm-r.json').write_text(json.dumps(rare,indent=2)+'\n',encoding='utf-8')
    for c in json.loads((D/'multi-outcome-ma-page.json').read_text()):
        result=step([r,S/'joint-reference.R',D,c['case']],60,False)
        if result.get('exit_code')!=0:(D/('joint-'+c['case']+'-r.json')).write_text(json.dumps({'case':c['case'],'result':{'error':result.get('error','R failed')}},indent=2)+'\n',encoding='utf-8')
    for script in ['formula-checks.R','augment-p-values.R']:step([r,S/script])
    for script in ['joint-formula-checks.py','compare.py','compare-joint.py']:step([sys.executable,S/script])

if __name__=='__main__':main()
