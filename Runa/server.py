from foundation import *
from http.server import BaseHTTPRequestHandler,ThreadingHTTPServer
import urllib.parse,webbrowser,traceback,secrets,ctypes,logging,re,mimetypes
from rank import DEFAULT,analyze
from media import reviewer,deliver,preview,thumb
from websockets.sync.server import serve
TOKEN=secrets.token_urlsafe(27)
LIB=DATA/'library.json'
lock=threading.RLock()
state=read(LIB,dict(records=[],results={},edits={},presets={},prefs={},folder='',auto=False))
if '--test' in sys.argv:
    LIB=DATA/'test-library.json'
job=Job()
job.status='idle';job.kind='';job.message='';job.test=None
last=time.time()
def commit():
    with lock:save(LIB,state)
def getsrc(id):
    rec=next((x for x in state['records']+state.get('cams',[]) if x['id']==id),None)
    if not rec or not Path(rec['path']).is_file():raise ValueError('Файл недоступен. Проверьте путь к записи.')
    if identify(rec['path'])!=id:raise ValueError('Файл изменился. Импортируйте запись заново.')
    return rec
def add(path,cam=False):
    if Path(path).suffix.lower() not in ['.mp4','.mkv','.mov','.m4v']:raise ValueError('Выберите MP4 или MKV')
    rec=inspect_file(path)
    with lock:
        dest=state.setdefault('cams' if cam else 'records',[])
        if rec['id'] not in [r['id'] for r in dest]:
            dest.insert(0,rec)
            commit()
    return rec
def pick(kind):
    import tkinter as tk
    from tkinter import filedialog
    root=tk.Tk()
    root.withdraw()
    root.attributes('-topmost',True)
    opts=dict(parent=root,title='RUNA • Выберите папку' if kind in ('folder','out') else 'RUNA • Импорт видео')
    try:
        if kind in ('folder','out'):return filedialog.askdirectory(**opts)
        return list(filedialog.askopenfilenames(**opts,filetypes=[('Видео','*.mp4 *.mkv *.mov *.m4v')]))
    finally:root.destroy()

def stable(p):
    if p.suffix.lower() not in ('.mkv','.mp4') or time.time()-p.stat().st_mtime<45:return False
    if os.name=='nt':
        import _winapi
        try:
            h=_winapi.CreateFile(str(p),0x80000000,1,0,3,128,0)
            _winapi.CloseHandle(h)
        except OSError:return False
    return True

def busy():
    try:
        tasks=subprocess.check_output([os.path.join(os.environ['SystemRoot'],'System32','tasklist.exe'),'/fo','csv','/nh'],creationflags=FLAGS,timeout=10,stderr=subprocess.DEVNULL).lower()
        return any(x in tasks for x in [b'"dota2.exe"',b'"obs64.exe"',b'"obs32.exe"'])
    except Exception:return True

def queue(d):
    src=getsrc(d['id'])
    if d.get('test') or d.get('remote'):raise ValueError('Тесты и API доступны только при ручном запуске')
    task=dict(id=src['id'],config=d['config'],name=src['name'])
    with lock:
        q=state.setdefault('queue',[])
        if task not in q:q.append(task)
        commit()
    wake.set()

def schedule():
    while True:
        with lock:
            q=state.get('queue',[])
            if q and job.status!='running' and not (q[0].get('automatic') and busy()):
                try:start(q[0],True)
                except Exception as exc:
                    logging.exception('Queue')
                    job.status='error';job.message=str(exc)
                    q.pop(0);commit()
        time.sleep(1)

def previews(clean=False):
    size=0
    for p in DATA.glob('*/*'):
        if re.fullmatch('[a-f0-9]{16}',p.parent.name) and re.fullmatch(r'(view-\d+\.mp4|track-\d+-\d+\.m4a|thumb-[0-9.]+\.jpg)',p.name):
            try:
                size+=p.stat().st_size
                if clean:p.unlink()
            except OSError:continue
    return size

def watch():
    while True:
        try:
            directory=state.get('folder')
            if directory and Path(directory).is_dir():
                known={r['id'] for r in state['records']}
                for p in sorted(Path(directory).iterdir(),key=lambda x:x.stat().st_mtime,reverse=True):
                    if stable(p) and identify(p) not in known and identify(p) not in state.get('hidden',[]):
                        try:
                            r=add(p)
                            if r['mtime']>state.get('watchStart',time.time()) and state.get('auto'):
                                with lock:
                                    state.setdefault('pending',[]).append(r['id'])
                                    commit()
                        except Exception:logging.exception('OBS')
                if state.get('pending') and state.get('auto') and not state.get('queue') and job.status!='running' and not busy():
                    data=dict(id=state['pending'][0],config=state['prefs'].get('analysis',{}))
                    start(dict(data,automatic=True))
                    with lock:
                        state['pending'].pop(0);commit()
        except Exception:logging.exception('Folder')
        for _ in range(15):
            if wake.wait(1):wake.clear();break
wake=threading.Event()
def begin(kind,name):
    global job
    with lock:
        if job.status=='running':raise ValueError('Уже выполняется задача')
        job=Job();job.status='running';job.kind=kind;job.message=name;job.test=None
        return job
def fail(j,e):
    if isinstance(e,Cancelled) or j.cancel:
        j.status='cancelled';j.message='Задача отменена'
    else:
        j.message=str(e) or type(e).__name__
        j.status='error'
        logging.exception('Job')
def start(d,queued=False):
    src=getsrc(d['id']); test=d.get('test')
    s={**DEFAULT,**d['config']}
    if s['model'] not in ('turbo','small'):raise ValueError('Модель не найдена')
    for key in ('mic','game'):
        if not 0<=s[key]<len(src['audio']):s[key]=0
    s['feedback']=state.get('feedback',{})
    check=reviewer(d['remote']) if d.get('remote') else None
    j=begin('test' if test else 'analysis',src['name'])
    j.queued=queued or not (test or check)
    j.started=time.time()
    if not queued and not test and not check:
        with lock:
            state.setdefault('queue',[]).insert(0,dict(id=src['id'],name=src['name'],config=d['config'],automatic=d.get('automatic',False)))
            commit()
        queued=True
    def worker():
        error=None
        try:
            r=analyze(j,src,s,*(test or []),review=check)
            j.check()
            if test:j.test=r
            else:
                with lock:
                    previous=state['results'].get(src['id'],{}).get('clips',[])
                    current={v['id'] for v in r['clips']}
                    kept=[v for v in previous if v['id'] not in current and (v['id'] in state['edits'] or v['id'] in state.get('labels',{}))]
                    r['clips'].extend(kept)
                    state['results'][src['id']]=r;commit()
            j.message='Найдено клипов — '+str(len(r['clips']))
            j.progress=100
        except Exception as e:
            error=e
            logging.exception('Analysis')
        finally:
            with lock:
                try:
                    if queued:
                        if state.get('queue') and state['queue'][0]['id']==src['id']:state['queue'].pop(0)
                        commit()
                except Exception as exc:error=exc
                if error:fail(j,error)
                else:j.status='done'
    threading.Thread(target=worker,daemon=True).start()

def diagnostics():
    import sqlite3
    return dict(version='2.0 RC1',cores=os.cpu_count(),free=round(shutil.disk_usage(ROOT).free/2**30,1),
                models=[name for name in ('turbo','small','meaning') if (ROOT/'models'/name).is_dir()],
                ffmpeg=Path(FF).is_file(),sqlite=sqlite3.sqlite_version)

def search(d):
    import sqlite3
    q=re.findall(r'\w+',d['text'].casefold())[:8]
    if not q:return []
    db=sqlite3.connect(DATA/'phrases.sqlite')
    try:
        db.execute("CREATE VIRTUAL TABLE IF NOT EXISTS phrases USING fts5(source UNINDEXED, file UNINDEXED, stamp UNINDEXED, at UNINDEXED, text)")
        ids=[]
        for rec in state['records']:
            ident=rec['id']
            if not re.fullmatch('[a-f0-9]{16}',ident):continue
            ids.append(ident)
            for path in (DATA/ident).glob('ru*.aligned'):
                stamp=str(path.stat().st_mtime_ns)
                key=ident+'/'+path.name
                if db.execute('SELECT 1 FROM phrases WHERE file=? AND stamp=? LIMIT 1',(key,stamp)).fetchone():continue
                db.execute('DELETE FROM phrases WHERE file=?',(key,))
                words=read(path)
                db.executemany('INSERT INTO phrases VALUES(?,?,?,?,?)',[(ident,key,stamp,w['s'],' '.join(x['t'] for x in words[i:i+22])) for i,w in enumerate(words) if i%13==0])
        db.commit()
        hits=[]
        for ident,t,text in db.execute('SELECT source,at,text FROM phrases WHERE phrases MATCH ? ORDER BY rank LIMIT 300',(' AND '.join('"'+x+'"*' for x in q),)):
            if ident in ids and not any(h['id']==ident and abs(h['t']-t)<9 for h in hits):hits.append(dict(id=ident,t=t,text=text))
            if len(hits)>=35:break
        return hits
    finally:db.close()

def action(op,d):
    global last
    last=time.time()
    if op=='diagnostics':return diagnostics()
    if op=='search':return search(d)
    if op=='state':
        with lock:return dict(**state,defaults=DEFAULT,ws=wsport,exportPath=state.get('out') or str(ROOT/'Экспорт'))
    if op=='queue':queue(d);return {}
    if op=='clearQueue':
        with lock:
            state['queue']=state.get('queue',[])[:1] if job.status=='running' and getattr(job,'queued',False) else []
            commit()
        return {}
    if op=='cache':
        if job.status=='running':raise ValueError('Дождитесь окончания обработки')
        return dict(mb=round(previews(d.get('clean'))/1048576,1))
    if op=='status':
        return dict(**vars(job),waiting=[item['name'] for item in state.get('queue',[])],records=len(state['records']),pending=len(state.get('pending',[])))
    if op=='control':
        if d['mode']=='cancel':job.cancel=True
        else:job.paused=not job.paused
    elif op=='pick':
        kind=d['kind'];chosen=pick(kind)
        if not chosen:return {}
        if kind in ('folder','out'):
            with lock:
                state[kind]=chosen
                if kind=='folder':
                    state.update(pending=[],watchStart=time.time(),hidden=[],auto=True)
                    wake.set()
                commit()
            return dict(path=chosen)
        return dict(items=[add(path,kind=='cam') for path in chosen])
    elif op=='import':return add(d['path'].strip().strip('"'))
    elif op=='start':
        with lock:
            if job.status=='running' or state.get('queue'):queue(d)
            else:start(d)
    elif op=='preview':return preview(getsrc(d['id']),d['time'],d['tracks'],d.get('force',False))
    elif op=='remove':
        with lock:
            if any(q['id']==d['id'] for q in state.get('queue',[])):raise ValueError('Запись в очереди')
            state['records']=[r for r in state['records'] if r['id']!=d['id']]
            state.setdefault('hidden',[]).append(d['id'])
            state['results'].pop(d['id'],None)
            state['pending']=[x for x in state.get('pending',[]) if x!=d['id']]
            commit()
    elif op=='save':
        with lock:
            for k in ('presets','edits','prefs','auto','folder','feedback','labels'):
                if k in d:
                    if k=='folder' and d[k]!='':raise ValueError()
                    state[k]=d[k]
            if not state['folder']:state['pending']=[]
            commit()
    elif op=='reveal':
        p=Path(state.get('out') or ROOT/'Экспорт')
        p.mkdir(exist_ok=True,parents=True)
        subprocess.Popen(['explorer.exe',str(p)],creationflags=FLAGS)
    else:raise ValueError(op)
    return {}

class Handler(BaseHTTPRequestHandler):
    def log_message(self,*a):pass
    def headers_out(self,mime,n,status=200,extra={}):
        self.send_response(status)
        self.send_header('Content-Type',mime)
        self.send_header('Content-Length',str(n))
        self.send_header('Cache-Control','no-store')
        self.send_header('Referrer-Policy','no-referrer')
        self.send_header('X-Frame-Options','DENY')
        self.send_header('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self' ws://127.0.0.1:"+str(wsport)+"; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'")
        for k,v in extra.items():self.send_header(k,str(v))
        self.end_headers()
    def emit(self,obj,status=200):
        b=json.dumps(obj,ensure_ascii=False).encode()
        self.headers_out('application/json; charset=utf-8',len(b),status)
        self.wfile.write(b)
    def parse(self):
        if self.headers.get('Host')!=host or not self.path.startswith('/'+TOKEN+'/'):raise ValueError('Недоступно')
        return urllib.parse.urlsplit(self.path[len(TOKEN)+2:])
    def do_POST(self):
        try:
            q=self.parse()
            if self.headers.get('Origin') not in [None,'http://'+host] or self.headers.get('X-Runa')!='1':raise ValueError('Доступ запрещён')
            n=int(self.headers.get('Content-Length','0'))
            if not 0<n<16000000:raise ValueError('Размер запроса')
            self.emit(action(q.path,json.loads(self.rfile.read(n))))
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
        except Exception as e:self.emit(dict(error=str(e)),400)
    def do_GET(self):
        try:
            q=self.parse()
            args=dict(urllib.parse.parse_qsl(q.query))
            if q.path=='thumbnail':
                src=getsrc(args['id'])
                t=min(src['duration']-.01,max(0,float(args['t'])))
                cache=DATA/src['id'];cache.mkdir(exist_ok=True)
                file=cache/f'thumb-{t:.2f}.jpg'
                if not file.exists():file.write_bytes(thumb(src,t))
            elif q.path=='media':
                src=getsrc(args['id']);name=args['file']
                if name=='original':file=Path(src['path'])
                elif re.fullmatch(r'(view-\d+\.mp4|track-\d+-\d+\.m4a)',name):file=DATA/src['id']/name
                else:raise ValueError()
            elif q.path in ['','index.html','ui.js','style.css','compose.js','editor.js','logo.svg']:file=ROOT/'ui'/(q.path or 'index.html')
            else:return self.send_error(404)
            length=file.stat().st_size
            header=self.headers.get('Range','')
            match=re.match(r'bytes=(\d+)-(\d*)',header)
            mime={'.js':'text/javascript','.m4a':'audio/mp4','.mp4':'video/mp4'}.get(file.suffix.lower(),mimetypes.guess_type(str(file))[0] or 'application/octet-stream')
            l,r=0,length-1
            extra={'Accept-Ranges':'bytes'}
            if match:
                l=int(match[1]);r=min(r,int(match[2] or r))
                if l>r:return self.send_error(416)
                extra['Content-Range']=f'bytes {l}-{r}/{length}'
            with file.open('rb') as f:
                self.headers_out(mime,r-l+1,206 if match else 200,extra)
                f.seek(l);n=r-l+1
                while n>0:
                    buf=f.read(min(n,256*1024))
                    if not buf:break
                    self.wfile.write(buf);n-=len(buf)
        except (BrokenPipeError,ConnectionResetError,ConnectionAbortedError):pass
        except Exception:self.send_error(404)
def render(ws):
    if ws.request.path!='/'+TOKEN:return
    j=None
    try:
        d=json.loads(ws.recv(timeout=20))
        src=getsrc(d['id']);cam=getsrc(d['cam']) if d.get('cam') else None
        j=begin('export',src['name'])
        out=deliver(ws,j,src,cam,d['cfg'],d['spans'],Path(state.get('out') or ROOT/'Экспорт'))
        j.message=out;j.progress=100;j.status='done'
        ws.send(json.dumps(dict(path=out)))
    except Exception as e:
        if j:fail(j,e)
        with contextlib.suppress(Exception):ws.send(json.dumps(dict(error=j.message if j else str(e))))
def browser(url):
    for base,name in [('ProgramFiles(x86)','Microsoft/Edge/Application/msedge.exe'),('ProgramFiles','Google/Chrome/Application/chrome.exe'),('ProgramFiles','Microsoft/Edge/Application/msedge.exe')]:
        exe=Path(os.environ.get(base,''))/name
        if exe.exists():
            subprocess.Popen([str(exe),'--app='+url,'--window-size=1440,940','--no-first-run','--disable-background-timer-throttling','--user-data-dir='+str(DATA/'window')],creationflags=FLAGS)
            return
    webbrowser.open(url)
def main():
    global wsport,host,last
    logging.basicConfig(filename=DATA/'log.txt',encoding='utf-8',level=logging.WARNING)
    testing='--test' in sys.argv
    if not testing:
        import msvcrt
        handle=(DATA/'lock').open('a+b')
        handle.seek(0)
        try:msvcrt.locking(handle.fileno(),msvcrt.LK_NBLCK,1)
        except OSError:
            existing=read(DATA/'session.json',{}).get('url','')
            if re.fullmatch(r'http://127\.0\.0\.1:\d+/[\w-]+/',existing):browser(existing)
            return
    http=ThreadingHTTPServer(('127.0.0.1',0),Handler)
    host='127.0.0.1:'+str(http.server_port)
    ws=serve(render,'127.0.0.1',0,origins=['http://'+host],compression=None,max_size=32*1024**2,ping_interval=None)
    wsport=ws.socket.getsockname()[1]
    url='http://'+host+'/'+TOKEN+'/'
    threading.Thread(target=ws.serve_forever,daemon=True).start()
    threading.Thread(target=http.serve_forever,daemon=True).start()
    if not testing:
        threading.Thread(target=schedule,daemon=True).start()
        threading.Thread(target=watch,daemon=True).start()
    save(DATA/('test.json' if testing else 'session.json'),dict(url=url))
    last=time.time()
    if not testing:browser(url)
    while testing or time.time()-last<110 or job.status=='running':
        if not testing and time.time()-last>120 and job.paused:job.cancel=True
        time.sleep(2)

if __name__=='__main__':
    try:main()
    except Exception as e:
        (DATA/'startup.txt').write_text(traceback.format_exc(),encoding='utf-8')
        if '--test' in sys.argv:raise
        ctypes.windll.user32.MessageBoxW(0,str(e),'RUNA',16)

