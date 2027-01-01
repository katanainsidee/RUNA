from pathlib import Path
import sys,os,subprocess,json,time,threading,hashlib,shutil,contextlib
ROOT=Path(__file__).resolve().parent
DATA=ROOT/'data'
DATA.mkdir(exist_ok=True)
sys.path.insert(0,str(ROOT/'lib'))
os.environ.update(OMP_NUM_THREADS='4',OPENBLAS_NUM_THREADS='1',HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1')
_dll=[]
for folder in [ROOT/'lib/nvidia/cublas/bin',ROOT/'lib/ctranslate2',ROOT/'bin']:
    if folder.exists():
        os.environ['PATH']=str(folder)+os.pathsep+os.environ.get('PATH','')
        if os.name=='nt': _dll.append(os.add_dll_directory(str(folder)))
import av
import numpy as np
FF=str(ROOT/'bin/ffmpeg.exe')
FLAGS=getattr(subprocess,'CREATE_NO_WINDOW',0)
def save(p,obj):
    tmp=p.with_suffix('.tmp')
    tmp.write_text(json.dumps(obj,ensure_ascii=False,allow_nan=False),encoding='utf-8')
    os.replace(tmp,p)
def read(p,default=None):
    if p.is_file():return json.loads(p.read_text(encoding='utf-8'))
    return default
def identify(p):
    p=Path(p).resolve()
    st=p.stat()
    return hashlib.sha256(f'{p}:{st.st_size}:{st.st_mtime_ns}'.encode()).hexdigest()[:16]
def inspect_file(p):
    p=Path(p).resolve()
    with av.open(str(p)) as c:
        v=c.streams.video[0]
        dur=float(c.duration/av.time_base if c.duration else (v.duration or 0)*v.time_base)
        if dur<=0:raise ValueError('Не удалось определить длительность. Запись завершена?')
        return dict(id=identify(p),path=str(p),name=p.name,duration=dur,width=v.width,height=v.height,
            fps=round(float(v.average_rate or v.guessed_rate or 30),3),codec=v.codec_context.name,
            audio=[a.metadata.get('title',f'Дорожка {i+1}') for i,a in enumerate(c.streams.audio)],
            size=p.stat().st_size,mtime=p.stat().st_mtime)
class Cancelled(Exception):pass
class Job:
    def __init__(self):
        self.cancel=False
        self.paused=False
        self.stage=''
        self.progress=0
    def check(self):
        while self.paused and not self.cancel:time.sleep(.12)
        if self.cancel:raise Cancelled()
    def report(self,stage,v):
        self.stage=stage
        self.progress=round(v,1)
        self.check()
    @contextlib.contextmanager
    def pipe(self,args):
        proc=subprocess.Popen([FF,'-nostdin','-v','error',*map(str,args)],stdout=subprocess.PIPE,stderr=subprocess.DEVNULL,creationflags=FLAGS)
        try:
            yield proc.stdout
            if proc.wait()!=0:raise ValueError('FFmpeg не смог декодировать файл')
        finally:
            if proc.poll() is None:proc.kill()
            proc.stdout.close()
            proc.wait()

