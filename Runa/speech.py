from foundation import *

def pcm(job,src,track,a,b):
    with job.pipe(['-ss',a,'-i',src['path'],'-t',b-a,'-map',f'0:a:{track}','-vn','-ac',1,'-ar',16000,'-f','s16le','-']) as pipe:
        chunks=[]
        while data:=pipe.read(65536):
            job.check()
            chunks.append(data)
        return np.frombuffer(b''.join(chunks),np.int16).astype('f')/32768

def align(words,audio,left):
    n=len(audio)//320
    if not n:return words
    levels=10*np.log10(1e-10+(audio[:n*320].reshape(n,320)**2).mean(axis=1))
    for i,w in enumerate(words):
        x,y=round((w['s']-left)*50),round((w['e']-left)*50)
        if y<=x+4:continue
        end=round((words[i+1]['s']-left)*50) if i+1<len(words) else y
        local=levels[max(0,x-45):min(n,y+45)]
        if not len(local):continue
        floor=max(-55,min(-36,float(np.percentile(local,85))-13))
        voice=np.flatnonzero(levels[x:y]>floor)
        if len(voice)>2 and voice[0]>=5:
            w['s']=round(left+(x+int(voice[0])-1)*.02,3)
        if len(voice)>2 and y-x-int(voice[-1])>=7:
            w['e']=round(left+(x+int(voice[-1])+2)*.02,3)
        if end-y>28 and len(voice)<4 and i+1<len(words):
            v=np.flatnonzero(levels[max(y,end-30):end]>floor)
            if len(v)>=4:
                w['s']=round(left+(end-31+int(v[0]))*.02,3)
                w['e']=round(left+end*.02,3)
    return words

def normalize_words(words,custom=''):
    import re
    mapping={'финрейт':'винрейт','бкб':'БКБ','хп':'HP','тп':'ТП','рошан':'Рошан','аегис':'Аегис','шейкер':'Шейкер','морф':'Морф','инвокер':'Инвокер','спектра':'Спектра','пудж':'Пудж','мидлейн':'мидлейн','байбэк':'байбек','рампейдж':'Rampage'}
    for line in custom.splitlines():
        a,sep,b=line.partition('=')
        if sep and a.strip() and b.strip():mapping[a.strip().casefold()]=b.strip()
    result=[]
    for i,raw in enumerate(words):
        w=dict(raw)
        text=w['t']
        key=text.strip('.,?!…:;').casefold()
        nearby=' '.join(z['t'] for z in words[max(0,i-3):i+4]).lower()
        replacement=mapping.get(key)
        if not replacement and key=='тавр' and re.search('бить|сломать|пушить',nearby):replacement='Тавер'
        if not replacement and key=='скилл' and 'залутал' in nearby:replacement='килл'
        if replacement:w['t']=replacement+text[len(key):]
        if result:
            prev=result[-1]
            if (text.startswith('-') or (text.startswith(',') and text[1:].isdigit() and prev['t'].isdigit())) and w['s']-prev['e']<.18:
                prev['t']+=text;prev['e']=max(prev['e'],w['e']);continue
            if prev['e']>w['s']:
                prev['e']=max(prev['s']+.01,w['s'])
                w['s']=prev['e']
        if w['e']>w['s']:result.append(w)
    return result

def transcribe(job,src,cache,a,b,mic=0,model='small',device='auto'):
    if not src['audio']:return []
    result=[]
    engine=None
    for start in range(int(a),int(np.ceil(b)),180):
        end=min(start+180,b)
        p=cache/f'ru3-{mic}-{model}-{start}-{end:.2f}.json'
        if p.exists():
            q=p.with_suffix('.aligned')
            if not q.exists():
                left=max(0,start-2)
                save(q,align(read(p),pcm(job,src,mic,left,min(src['duration'],end+2)),left))
            result+=read(q)
            continue
        import faster_whisper as fw
        job.report('Русская речь · загрузка модели',33+39*(start-a)/(b-a))
        path=str(ROOT/'models'/model)
        left=max(0,start-2)
        audio=pcm(job,src,mic,left,min(src['duration'],end+2))
        if not len(audio):continue
        while True:
            try:
                if engine is None:
                    import ctranslate2
                    gpu=device=='cuda' or (device=='auto' and ctranslate2.get_cuda_device_count()>0)
                    engine=fw.WhisperModel(path,device='cuda' if gpu else 'cpu',compute_type='float16' if gpu else 'int8',cpu_threads=max(1,min(6,(os.cpu_count() or 4)//2)),local_files_only=True)
                words=[]
                segments,_=engine.transcribe(audio,language='ru',beam_size=3,temperature=0,word_timestamps=True,
                    vad_filter=True,vad_parameters=dict(threshold=.32 if model=="turbo" else .5,min_silence_duration_ms=520,speech_pad_ms=230),
                    condition_on_previous_text=False,hallucination_silence_threshold=1.5,
                    hotwords='Дота Рошан байбек БКБ мид керри саппорт ульт Морф Аегис тимфайт тавер ТП Шард блинк Линза смок фарм')
                for s in segments:
                    job.report('Речь · '+model+' / '+('GPU' if gpu else 'CPU'),33+39*min(1,(left+s.end-a)/(b-a)))
                    if s.avg_logprob < -1.08 or s.compression_ratio>2.3 or (s.no_speech_prob>.73 and s.avg_logprob<-.65):continue
                    for w in s.words or []:
                        t=w.word.strip()
                        x,y=round(w.start+left,3),round(w.end+left,3)
                        if not t or not start<=(x+y)/2<end or w.probability<.045:continue
                        if y-x>1.5:x=y-min(1.3,len(t)*.12)
                        x=max(a,round(x,3))
                        y=min(b,max(y,x+.055))
                        if words and words[-1]['t']==t and words[-1]['e']>=y:continue
                        words.append(dict(s=x,e=round(y,3),t=t,p=round(w.probability,3)))
                break
            except RuntimeError:
                if device!='auto' or not gpu:raise
                engine=None
                device='cpu'
        save(p,words)
        result+=align(words,audio,left)
        save(p.with_suffix('.aligned'),words)
    return result


