import os, subprocess, sys
from pathlib import Path
sys.stdout.reconfigure(encoding='utf-8')
root=Path(__file__).resolve().parents[2]
os.environ['TEMP']=os.environ['TMP']=str(root/'.codex-scratch/fxC/tmp')
name=sys.argv[1]
log=root/'.codex-scratch/fxC'/name
with log.open('w',encoding='utf-8') as stream:
    r=subprocess.run(sys.argv[2:],cwd=root,stdout=stream,stderr=subprocess.STDOUT)
print(log.read_text(encoding='utf-8',errors='replace')[-9000:])
sys.exit(r.returncode)
