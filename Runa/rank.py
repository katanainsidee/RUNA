from foundation import *
import re,collections,math,bisect
from features import sound,scan,follow
from speech import transcribe,normalize_words
from meaning import similarities

DEFAULT=dict(weights=[100,100,100],minimum=14,maximum=55,threshold=76,limit=8,before=3,after=2,model='turbo',device='auto',mic=0,game=0)
TERMS=r'\b(?:морф|бкб|аегис|байбек|рашан|рошан|трон|тп\b|тавер|ульт|башн|хп|hp|ловкост|слот|откач|перекач|фарм|крип|дамаг|блинк|лейн|лини|саппорт|керри|мид|кнопк|маны|билд|файт|драфт|геро|урон|прокач|предмет|скилл|смок|вард|ганг|пачк|перс|ранг|рейтинг|войд|шейкер|чена|магнус|манту)'
CAUSE=r'потому|поэтому|так как|за сч[её]т|из-за|профит|получаем|для того|в итоге|значит|иначе|чтобы|если |главное|по сути|смысл|допустим|скорее всего'
ADVICE=r'стоит |брать|почему|объясн|вопрос|зачем|надо|нужно|нельзя|лучше|нужен|ошиб|покуп|совет|правильн|важно|вместо|смотрит[еь]|не стоит|всегда|никогда|думаю|знаете|запомни'
STORY=r'как-то раз|однажды|помню|была история|недавно|вчера|в прошл|представьте|на самом деле|раньше'
LAUGH=r'ха(?:[ -]?ха)+|ахах|ору\b|прикол|рж[ау]|угар|рофл|смешн|клоун|анекдот|мем\b|комеди|цирк|шутк'
SURPRISE=r'как так|да ладно|серь[её]зно|что (?:ты|я|он|это)|ты ч[её]|не понял|не может|ничего себе|зачем|какого|как это|нифига|чуть не|в смысле|боже|кто же знал|неужели|случайно|не туда|капец|жесть|охрен|не в том|ебать|офиг|акт[её]р|динозавр'
PLAY=r'убил|спас|сейв|камб[эе]|килл|рампа|трипл|дабл|ульт|выжил|затащ|развал|вайп|минус|побед|разнес|байбе|залетел|забрал|драка|файт|рп\b|сдох|умира|умер|живу|бежим|держи|давай|бь[её]м'
def norm(x):
    return re.findall(r'[\wё]+',x.lower())
def groups(words):
    block=[]
    for w in words:
        if block:
            gap=w['s']-block[-1]['e']
            if gap>2.65 or w['e']-block[0]['s']>32 or (gap>1.7 and block[-1]['e']-block[0]['s']>15):
                yield block
                block=[]
        block.append(w)
    if block:yield block

class Context:
    def __init__(self,a,b,V,G,M,words):
        self.a,self.b,self.w=a,b,words
        self.semantic={}
        self.times=[w['s'] for w in words]
        n=len(V)
        self.v=np.array(V)
        def feature(arr,i,default=0):
            x=np.full(n,default,dtype=float)
            if arr:x[:len(arr)]=np.array(arr)[:n,i]
            return x
        def robust(x):
            low,high=np.percentile(x,[52,97])
            return np.clip((x-low)/max(.001,high-low),0,1.3)
        self.sound=robust(feature(G,0,-85))
        self.raw=feature(M,0,-85)
        self.voice=robust(self.raw)
        pitch=feature(M,1)
        self.pitch=pitch
        self.visual=.45*robust(self.v[:,0])+.55*robust(self.v[:,1])
        self.events=np.where(self.v[:,2:4].sum(axis=1)>0)[0]/2+a
        self.has_hud=len(self.events)>3 and self.v[:,6:9].sum()>0
        self.energy=self.visual*.64+self.sound*.36
        self.gaps=[(l['e'],r['s']) for l,r in zip(words,words[1:]) if r['s']-l['e']>.34]
    def ix(self,t):return max(0,min(len(self.v)-1,int((t-self.a)*2)))
    def at(self,x,y):return slice(self.ix(x),self.ix(y)+1)
    def candidates(self):
        for t in self.events:yield t,t,t
        # Sustained peaks can be saves without a kill.
        avg=np.convolve(self.energy,np.ones(10)/10,mode='same')
        for i in range(8,len(avg)-8):
            if avg[i]>.46 and avg[i]>=avg[i-8:i+9].max():
                t=i/2+self.a
                yield t,t,t
        for g in groups(self.w):
            if len(g)>=4:
                x,y=g[0]['s'],g[-1]['e']
                yield (x+y)/2,x,y
    def bounds(self,x,y,t,s,cat):
        a,b=self.a,self.b
        length=min(b-a,s['maximum'])
        if cat==0:
            near=[z for z in self.events if abs(t-z)<6]
            left,right=min([t-2]+near)-2,max([t+1]+near)+.8
        else:
            left,right=x,y
            for l,h in self.gaps:
                if 0<=l-y<7 and h-l>1.8:
                    right=l
                    break
        L=max(a,left-s['before']);R=min(b,right+s['after'])
        if R-L<s['minimum']:
            extra=(s['minimum']-(R-L))/2
            L-=extra;R+=extra
        def snap(pos,begin):
            opts=[]
            for l,r in self.gaps:
                pt=max(l+.14,min(r-.16,pos))
                if abs(pt-pos)<=6.4 and (pt<=left if begin else pt>=right):
                    cost=abs(pt-pos)+self.energy[self.ix(pt)]*.82
                    if cat!=0 and (left-h>1 if begin else l-right>1):cost+=3
                    if cat!=0 and r-l<1.3:cost+=2
                    opts.append((cost,pt))
            if opts:return min(opts)[1]
            for w in self.w:
                if w['s']<=pos<=w['e']:return w['s']-.1 if begin else w['e']+.1
            return pos
        L,R=snap(L,True),snap(R,False)
        if R-L>length:
            L=max(L,min(R-length,(left+right-length)/2)); R=L+length
        D=min(length,max(s['minimum'],R-L))
        L=max(a,min(L,b-D))
        R=L+D
        # Prefer word boundaries even under a strict duration cap.
        for w in self.w:
            if w['s']<L<w['e'] and R-w['e']>s['minimum']+.08:L=w['e']+.06
            if w['s']<R<w['e'] and w['s']-L>s['minimum']+.08:R=w['s']-.06
        return round(L,3),round(R,3)
    def score(self,t,x,y,s):
        fight=x==y
        ws=self.w[bisect.bisect_left(self.times,t-6 if fight else x-.01):bisect.bisect_left(self.times,t+7 if fight else y)]
        text=' '.join(w['t'] for w in ws)
        z=text.lower()
        count=lambda rx:len(re.findall(rx,z))
        n=len(ws)
        confidence=np.mean([w['p'] for w in ws]) if ws else 0
        if not fight and (confidence<.37 or len(set(norm(z)))<4):return
        span=self.at(x-3,y+3)
        P=self.pitch[span]; P=P[P>0]
        inflect=min(1,np.std(P)/54) if len(P)>3 else 0
        voice=min(1,np.percentile(self.voice[span],85)) if n else 0
        emphasis=.45*inflect+.55*voice
        near=self.at(t-4,t+4)
        visual=min(1,np.percentile(self.visual[near],78))
        game=min(1,np.percentile(self.sound[near],78))
        kills=int(self.v[near,2:4].sum())
        wider=int(self.v[self.at(t-7,t+7),2:4].sum())
        terms=count(TERMS); advice=count(ADVICE); cause=count(CAUSE); story=count(STORY)
        tokens=norm(z)
        rep=max([v for k,v in collections.Counter(tokens).items() if len(k)>=5 and k not in ('потому','просто','короче','который','вообще','сейчас','этого','вроде','знаю','можно','надо','очень')]+[0])
        echo=len([p for p,v in collections.Counter(zip(tokens,tokens[1:])).items() if v>1 and sum(map(len,p))>7])
        fun=count(LAUGH); surprise=count(SURPRISE)
        action=''
        signals={}
        neighbors=[w for w in self.w[bisect.bisect_left(self.times,x-7):bisect.bisect_right(self.times,y+8)]]
        context=' '.join(w['t'] for w in neighbors).casefold()
        setup=bool(re.search(r'настрои|настро[йе]|донат|микрофон|модерац|зву[кч]|подписывай|описани[ие]|ссылк|стримлаб|вебк[ау]|автомод',context))
        pay=bool(re.search(r'выжил|успел|убил|спас|забрал|хорош|залутал|камб[эе]к|затащ|получаем|сработал|отбил|выиграл|пронесло|спасибо',context))
        if fight:
            zone=self.v[self.at(t-6,t+6)]
            hp=zone[:,9]
            changes=zone[:,6:9].sum(axis=0)
            involved=changes.sum()>0
            dying=any(hp[i-1]>.015 and np.max(hp[i:i+3])<.015 for i in range(1,len(hp)-2))
            rescue=any(.015<hp[i]<.14 and hp[i+3:i+9].max()>.39 and min(hp[i:i+4])>.01 for i in range(len(hp)-8))
            personal=bool(changes[0] or changes[2])
            after=self.v[self.at(t,t+5),9]
            survived=bool(len(after)>2 and np.median(after[-3:])>.1 and not dying)
            # Ignore a single-frame HUD switch or disappearing bar.
            rescue=bool(rescue and survived and np.count_nonzero((hp>.01)&(hp<.15))>=2 and not zone[:,10].any())
            if (not kills and not (count(PLAY) and n>=3 and visual>.57) and not rescue) or visual<.21:return
            if kills<2 and not rescue and not count(PLAY) and wider<3 and not (involved and wider>1):return
            cat=0
            value=23+visual*24+game*12+min(3,kills)*8+min(3,wider-kills)*3+min(2,count(PLAY))*6+emphasis*8
            if not kills:value-=4
            if not count(PLAY) and wider<3:value-=10
            reason=(f'Изменений счёта за 14 с — {wider}' if wider else 'Всплеск движения и эффектов')+(' и реакция на бой' if count(PLAY) else ', активная сцена')
            if self.has_hud and not involved and not rescue and np.ptp(hp)<.16:value-=13
            if involved and not dying:
                value+=min(12,6+3*int(changes[0])+int(changes[2]))
                reason+=' · изменилась личная статистика'
                action='Участие в серии убийств' if wider>=2 else 'Момент игрока в бою'
            if rescue and count(PLAY):
                value+=9
                reason+=' · восстановление после низкого HP'
                action='На грани гибели'
            if dying and involved:
                reason+=' · резкая потеря HP'
                action='Реакция на тимфайт' if n>=4 else 'Тимфайт с потерями'
                if wider<3:value-=13
            signals=dict(personal=personal,survived=survived,rescue=rescue,death=bool(dying),payoff=pay,chain=wider>=3,reaction=bool(n>=4 and count(PLAY)))
            if dying:value-=7 if n>=4 and count(PLAY) else 15
            if not involved and not pay and (np.ptp(hp)<.12 or np.median(after[-3:])<.025):value-=9
            if personal and survived:value+=4
            if pay and involved:value+=5
            if rescue and visual>.55 and (pay or count(PLAY)):
                value=max(value,74+visual*8+pay*5)
                action='Уход на низком здоровье'
            # The HUD may show a selected ally while the streamer is dead.
            # Global score changes alone cannot prove personal involvement.
            sustained_damage=bool(survived and np.min(hp)>.02 and hp.max()-np.median(hp[-3:])>.21 and not zone[:,10].any())
            if not involved and not rescue and not count(PLAY) and not pay and not sustained_damage:
                value-=11
                reason+=' · личное участие не подтверждено'
            if not n and not involved and wider<3:return
        else:
            info=14+min(n,32)*.68+min(4,terms)*4+min(2,cause)*10+min(2,advice)*7+min(2,story)*9+confidence*7
            if n<12 or not (cause or advice or story) or (not terms and not story):info-=29
            if not cause and story and terms and n>=16:info+=12
            if not advice and cause<2 and not story:info-=11
            if 'не придумал' in z or 'записыва' in z:info-=17
            if not cause and not story and advice<2:info-=12
            joke=22+min(2,fun)*15+min(2,surprise)*10+min(2,max(0,rep-1))*8+min(2,echo)*9+emphasis*15+min(1,n/13)*9+min(2,count(r'[!?]'))*4
            if not (fun or surprise or echo or rep>=3) or n<6:joke-=30
            if cause>1 and not (fun or surprise):joke-=22
            if re.search(r'рофл\w* (сбор|билд)|не придумал',z):joke-=37
            if not fun and not echo and rep<=2 and surprise<2:joke-=6
            semantic=self.semantic.get(x)
            if semantic is not None:
                # Rank against ordinary commentary as a negative example, then
                # require an independent signal for a joke or a coherent argument.
                battle,lesson,humor,idle=semantic
                info+=np.clip(60*(lesson-idle)+16*(lesson-humor),-16,12)
                joke+=np.clip(52*(humor-idle)+12*(humor-lesson),-16,11)
                if lesson>.48 and lesson-idle>.06 and n>=14 and terms:
                    info=max(info,47+min(18,n*.45)+min(12,(lesson-idle)*63))
                if humor>.54 and humor-idle>.06 and n>=9 and (surprise or fun or echo):
                    joke=max(joke,44+min(15,(humor-idle)*80)+emphasis*14)
            literal_laugh=bool(re.search(r'ха[ -]?ха|ахах|ору |рж[ау]|угар|смешно',z))
            comic_repeat=bool(rep>=3 and (echo or surprise) and count(PLAY))
            shopping=bool(re.search(r'купить|покупа|предмет|сборк|билд|слот|скидк',z))
            if shopping and not literal_laugh and not surprise>=2:
                joke-=20
            if setup and not literal_laugh: joke-=27;info-=12
            if not (literal_laugh or comic_repeat or surprise>=2 or (fun and surprise)):joke-=17
            if len(set(tokens))<n*.43 and not comic_repeat:joke-=12
            decision=bool(re.search(r'брать|покупа|скипнул|бер[еуё]т|собира|прокач|качать|билд|взял|брал',z))
            rationale=bool(re.search(r'эконом|выгод|позволя|чтобы|потому|профит|вместо|раньше|за сч[её]т|понял идею',z))
            if decision and rationale and terms>=2 and n>=18 and confidence>.52 and not setup:
                info=max(info,75+min(5,terms)+min(4,cause))
                cause=max(1,cause)
            if advice and cause and terms>=2 and n>=17:info+=5
            if cause and not (pay or advice or story or terms>=2):info-=15
            if confidence<.56:info-=9;joke-=9
            signals=dict(payoff=pay,laughter=literal_laugh,repetition=comic_repeat,reasoning=bool(cause and terms),story=bool(story),reaction=bool(surprise))
            if info>=joke:
                cat=1;value=info
                reason='Объяснение решения' if cause else ('История из игры' if story else 'Разбор игровой ситуации')
            else:
                cat=2;value=joke
                reason='Повтор и интонационный акцент' if echo or rep>2 else ('Шутка или смех' if fun else 'Неожиданная реакция в диалоге')
            reason+=' · «'+text[:76].rstrip()+('…' if len(text)>76 else '')+'»'
        if value<35 or s['weights'][cat]<=0:return
        L,R=self.bounds(x,y,t,s,cat)
        peak=self.ix(t)
        if fight:
            peak=int(near.start+np.argmax(self.energy[near]))
        event=max(L,min(R,self.a+peak/2))
        return dict(start=L,end=R,peak=round(event,3),focus=[round(float(self.v[peak,4]/384),3),round(float(self.v[peak,5]/216),3)],cat=cat,
            signals=signals,score=min(99,round(value)),reason=reason,quote=text,action=action,base=round(value,2))
def personalize(rows,feedback):
    samples=[v for v in feedback.values() if v.get('vote')]
    for r in rows:
        features={k for k,v in r['signals'].items() if v}
        total=weight=0
        for example in samples:
            if example['cat']!=r['cat']:continue
            other=set(example['features'])
            sim=len(features & other)/max(1,len(features | other))
            total+=sim*example['vote'];weight+=sim
        adjustment=round(8*total/(3+weight))
        if adjustment:
            r['base']+=adjustment
            r['score']=max(0,min(99,r['score']+adjustment))
            r['reason']+=f' · по вашим оценкам {adjustment:+d}'

def choose(rows,s):
    res=[]
    pool=sorted(rows,key=lambda x:x['base']*s['weights'][x['cat']],reverse=True)
    # Competing categories get a chance only above the quality threshold.
    first=[]
    if s['limit']>=3 and pool:
        for x in pool:
            if x['score']>=s['threshold'] and x['base']*s['weights'][x['cat']]>=.8*pool[0]['base']*s['weights'][pool[0]['cat']] and all(y['cat']!=x['cat'] for y in first):first.append(x)
    for r in first+pool:
        if r['score']<s['threshold'] or s['weights'][r['cat']]<=0:continue
        dup=False
        for o in res:
            overlap=min(o['end'],r['end'])-max(o['start'],r['start'])
            if overlap>min(o['end']-o['start'],r['end']-r['start'])*.22 or abs(o['peak']-r['peak'])<9:dup=True
            A,B=set(norm(o['quote'])),set(norm(r['quote']))
            if len(A)>7 and len(A&B)>.78*len(A|B):dup=True
        if not dup:res.append(r)
        if len(res)>=s['limit']:break
    return res

def analyze(job,src,s,a=0,b=None,review=None):
    s={**DEFAULT,**s}
    testing=b is not None
    if not b:b=src['duration']
    if b-a<s['minimum'] or s['minimum']>s['maximum']:raise ValueError('Проверьте длину фрагмента и границы клипа')
    cache=DATA/src['id'];cache.mkdir(exist_ok=True)
    job.report('Чтение записи',0)
    V=scan(job,src,cache,a,b)
    G=sound(job,src,cache,a,b,s['game'])
    M=G if s['mic']==s['game'] else sound(job,src,cache,a,b,s['mic'])
    W=transcribe(job,src,cache,a,b,s['mic'],s['model'],s['device'])
    W=normalize_words(W,s.get('dictionary',''))
    job.report('Поиск кандидатов',73)
    ctx=Context(a,b,V,G,M,W)
    candidates=list(ctx.candidates())
    if any(s['weights'][1:]):
        ctx.semantic=similarities(job,cache,[q for q in groups(W) if len(q)>=4])
    rows=[]
    for i,c in enumerate(candidates):
        if i%10==0:job.report('Проверка контекста',81+8*i/len(candidates))
        row=ctx.score(*c,s)
        if row:rows.append(row)
    # Compare overlapping windows before applying the threshold. A nearby
    # camera jump should not outrank a confirmed event on the same fight.
    for r in rows:
        if r['cat']!=0:continue
        region=ctx.v[ctx.at(r['peak']-3,r['peak']+4)]
        if len(region)<4:continue
        hp=region[:,9]
        if np.max(hp[:4])>.12 and np.median(hp[-4:])<.015 and not r['signals']['death']:
            r['base']-=10;r['score']=max(0,r['score']-10)
            r['signals']['death']=True
    personalize(rows,s.get('feedback',{}))
    if review:rows=review(job,src,choose(rows,{**s,'threshold':45,'limit':min(18,s['limit']*2)}),W,s)
    job.report('Границы и повторы',98)
    clips=choose(rows,s)
    for r in clips:
        r['id']=src['id']+'-'+str(round(r['peak']*1000))
        r['source']=src['id']
        r['words']=[w for w in W if r['start']-45<w['s']<r['end']+45]
        r['quiet']=[]
        r['wave']=[round(float(v),1) for v in ctx.raw[ctx.at(r['start'],r['end'])]]
        r['track']=follow(job,src,cache,r) if r['cat']==0 else []
        for l,h in ctx.gaps:
            if r['start']-10<l<h<r['end']+10 and h-l>1.55:
                gap=ctx.at(l+.4,h-.4)
                if ctx.energy[gap].max()<.46 and not ctx.v[gap,2:4].sum() and np.mean(ctx.raw[gap])<np.median(ctx.raw)-1:
                    r['quiet'].append([l,h])
    result=dict(clips=clips,count=len(candidates),wordCount=len(W))
    if testing:
        for r in clips:r['id']='test-'+str(a)+'-'+str(b)+'-'+r['id']
        if b-a<=300:
            result['manual']=dict(id=f"cut-{src['id']}-{a}-{b}",source=src['id'],start=a,end=b,
                peak=(a+b)/2,cat=3,score=None,reason='Фрагмент выбран вручную',words=W,quiet=[])
    return result



