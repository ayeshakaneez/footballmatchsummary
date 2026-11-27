from pathlib import Path
import shutil, subprocess, sys
root=Path(__file__).resolve().parents[1]
destination=Path(r"C:\Users\DELL\Desktop\Final_Footy_Ai").resolve()
assert destination == Path(r"C:\Users\DELL\Desktop\Final_Footy_Ai")
destination.mkdir(exist_ok=True)
for source in root.iterdir():
    if source.name in {'.git','.venv','upstream','backend-source.zip'}: continue
    target=destination/source.name
    if source.is_dir(): shutil.copytree(source,target,dirs_exist_ok=True,ignore=shutil.ignore_patterns('__pycache__'))
    else: shutil.copy2(source,target)
if '--environment' in sys.argv:
    subprocess.run([sys.executable,'-m','venv','--system-site-packages',str(destination/'.venv')],check=True)
    shutil.copytree(root/'.venv/Lib/site-packages',destination/'.venv/Lib/site-packages',dirs_exist_ok=True)
print('Installed project at',destination)
