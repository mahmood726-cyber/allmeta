"""Offline regeneration with installed dependencies; --full reruns both rounds.

Raw outputs and a new per-run manifest go to scratch/artifacts. The committed
historical manifest is never refreshed implicitly. Verification fails on drift
from the reviewed first-round sources or reports; no historical claims are edited.
"""
import argparse
import concurrent.futures
import importlib.util
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys

D = Path(__file__).resolve().parent
ROOT = D.parents[1]
sys.dont_write_bytecode = True
spec = importlib.util.spec_from_file_location('legacy_runner', D/'runs/run_all.py')
legacy = importlib.util.module_from_spec(spec)
spec.loader.exec_module(legacy)


def save(path, obj):
    path.write_text(json.dumps(obj, ensure_ascii=False, indent=2)+'\n', encoding='utf-8')


def main():
    ap = argparse.ArgumentParser(__doc__)
    ap.add_argument('--rscript', default=os.environ.get('RSCRIPT', 'Rscript'))
    ap.add_argument('--output-dir', '--raw-dir', type=Path, default=ROOT/'.codex-scratch/r-coverage-raw')
    ap.add_argument('--full', action='store_true', help='Regenerate inventory evidence and both execution rounds')
    ap.add_argument('--playwright-module', default='playwright')
    ap.add_argument('--pages', nargs='+', help='Development rerun; reports require the full selection')
    ap.add_argument('--summarize-only', action='store_true')
    args = ap.parse_args()
    if args.full and (args.pages or args.summarize_only):
        ap.error('--full cannot be combined with a partial or summarize-only run')
    os.chdir(ROOT)
    bundle = args.output_dir.resolve()
    if args.full and bundle.exists() and any(bundle.iterdir()):
        raise SystemExit('Full regeneration requires an empty output directory; never reuse stale raw files')
    raw = bundle/'round2'
    if args.summarize_only:
        if not raw.is_dir():
            raise SystemExit('Missing read-only round-two raw directory: '+str(raw))
    else:
        raw.mkdir(parents=True, exist_ok=True)
    os.environ['PYTHONDONTWRITEBYTECODE'] = '1'
    os.environ['LC_ALL'] = 'C'
    r = Path(shutil.which(args.rscript) or args.rscript)
    if (r.parent/'x64'/r.name).exists():
        r = r.parent/'x64'/r.name
    if (not args.summarize_only and not r.is_file()) or not shutil.which('node'):
        raise SystemExit('Preflight: installed Rscript and node are required; no installs performed')
    if args.full:
        import hashlib
        # Historical source claims remain immutable: capture the actual checkout
        # separately so the full verifier can reject a stale report/source pairing.
        runs = bundle/'runs'
        runs.mkdir(parents=True)
        os.environ['R_COVERAGE_RAW_DIR'] = str(runs)
        subprocess.run([sys.executable, D/'inventory.py', '--output-dir', bundle], check=True)
        prov = json.loads((D/'provenance.json').read_text(encoding='utf-8'))
        save(runs/'regenerated-sources.json', {
            'head': subprocess.check_output(['git','rev-parse','HEAD'], text=True).strip(),
            'source_sha256': {f: hashlib.sha256((ROOT/f).read_bytes()).hexdigest() for f in prov['source_sha256']}})
        subprocess.run([sys.executable, D/'runs/run_all.py', '--rscript', r,
                        '--playwright-module', args.playwright_module], check=True)
    config = json.loads(subprocess.check_output(['node','-e',
        "console.log(JSON.stringify(require('./validation/r-coverage/runs/round2-node.cjs').configs))"], text=True))
    order = json.loads((D/'selection.json').read_text(encoding='utf-8'))['ranked_candidates']
    selected = [x['page'] for x in order if x['page'] in config and not x['page'].startswith(('dta-', 'hsroc'))]
    selected += [x['page'] for x in order if x['page'] in config and x['page'].startswith(('dta-', 'hsroc'))]
    pages = args.pages or selected
    if not set(pages) <= set(selected):
        raise SystemExit('Unknown requested page')
    history = []
    if not args.summarize_only:
        preflight = legacy.run([r,'--vanilla',D/'runs/preflight.R',raw/'environment.json'],60)
        if preflight.get('exit_code') != 0:
            raise RuntimeError(preflight)
        # Page cases run in selection order. Each numerical call has a VM deadline.
        for p in pages:
            result = legacy.run(['node',D/'runs/round2-node.cjs',p,raw],360)
            if result.get('exit_code') != 0:
                raise RuntimeError({'page':p, 'transport_failure':result})
            history.append({'page':p,'node_exit':0})
            print(p,'Node completed',flush=True)
            progress = ROOT/'.codex-scratch/r-coverage/PROGRESS.md'
            progress.parent.mkdir(parents=True,exist_ok=True)
            progress.write_text('# Progress\n\nNode pages completed this invocation: '+', '.join(x['page'] for x in history)+
                '\n\nNext: R attempts, formula adjudication, compact reports and verification.\n'
                '\n| Component | Static | Dynamic |\n|---|---|---|\n| Fixtures | Synthetic boundary vectors and configurations | Page engine outputs |\n| References | Named R methods and formulas | Installed-package results |\n',encoding='utf-8')
        # Independent R processes, no agents. Keep matrices/deadlines bounded.
        def run_r(p):
            src = raw/(p+'-page.json'); dest = raw/(p+'-r.json')
            dest.unlink(missing_ok=True)
            result = legacy.run([r,'--vanilla',D/'runs/round2-reference.R',src,dest],100)
            save(raw/(p+'-R-execution.json'),result)
            done = json.loads(dest.read_text(encoding='utf-8')) if dest.exists() else []
            ids = {x['case'] for x in done}
            for case in json.loads(src.read_text(encoding='utf-8'))['results']:
                if case['case'] in ids:
                    continue
                tmp = raw/(p+'-'+case['case']+'-retry.json')
                tmp.unlink(missing_ok=True)
                rerun = legacy.run([r,'--vanilla',D/'runs/round2-reference.R',src,tmp,case['case']],35)
                save(raw/(p+'-'+case['case']+'-R-execution.json'),rerun)
                if rerun.get('exit_code')==0:
                    done.extend(json.loads(tmp.read_text(encoding='utf-8')))
                else:
                    done.append({'page':p,'case':case['case'],'raw':{'result':{'error':rerun.get('error','R process failed: '+rerun.get('stderr','')[-800:])}},'execution':{'timeout_s':rerun.get('timeout_s'),'exit_code':rerun.get('exit_code')}})
            save(dest,done)
            return p,result.get('exit_code'),len(done)
        with concurrent.futures.ThreadPoolExecutor(max_workers=3) as pool:
            for p,code,n in pool.map(run_r,pages):
                print(p,'R completed',n,'records; initial exit',code,flush=True)
                with (ROOT/'.codex-scratch/r-coverage/PROGRESS.md').open('a',encoding='utf-8') as progress:
                    progress.write('\nR completed: '+p+' ('+str(n)+' recorded configurations).')
        save(raw/'execution.json',history)
    from round2_report import summarize
    summarize(raw,selected,config)
    subprocess.run([sys.executable,D/'build_report.py'],check=True)
    if args.full:
        from artifacts import write_manifest
        # Prefix round-two records to keep both rounds in runs/*.json without collisions.
        for source in sorted(raw.glob('*.json')):
            shutil.copyfile(source, bundle/'runs'/('round2-'+source.name))
        write_manifest(bundle, bundle/'raw-manifest.json')
        print('Both rounds regenerated. Verify with verify.py --full --raw-dir <output-dir> --manifest <output-dir>/raw-manifest.json')
        return
    subprocess.run([sys.executable,D/'verify.py','--reports'],check=True)


if __name__ == '__main__':
    main()
