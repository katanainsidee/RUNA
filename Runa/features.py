from foundation import *
import cv2
cv2.setNumThreads(2)

def follow(job,src,cache,r):
    a,b=r['start'],r['end']
    path=cache/f'camera2-{a}-{b}.json'
    if path.exists():return read(path)
    points=[]
    center=np.array([.5,.5])
    prev=center.copy()
    # Find narrow saturated HP bars, excluding the HUD. Prefer continuous
    # tracks surrounded by a dark border over isolated green spell particles.
    with job.pipe(['-ss',a,'-threads',4,'-i',src['path'],'-t',b-a,'-an','-vf','fps=4,scale=768:432','-pix_fmt','bgr24','-f','rawvideo','-']) as pipe:
        while buf:=pipe.read(768*432*3):
            job.check()
            if len(buf)!=768*432*3:break
            frame=np.frombuffer(buf,np.uint8).reshape(432,768,3)
            hsv=cv2.cvtColor(frame,cv2.COLOR_BGR2HSV)
            binary=cv2.inRange(hsv,(31,132,142),(85,255,255))
            binary=cv2.morphologyEx(binary,cv2.MORPH_CLOSE,np.ones((1,4),np.uint8))
            options=[]
            for x,y,w,h,area in cv2.connectedComponentsWithStats(binary)[2][1:]:
                if not(27<y<339 and 11<=w<=52 and 2<=h<=7 and area>.54*w*h):continue
                if np.mean(hsv[y+h:y+h+3,x:x+w,2])>115:continue
                loc=np.array([(x+20)/768,(y+35)/432])
                cost=np.linalg.norm(loc-prev)+.55*np.linalg.norm(loc-center)+max(0,30-w)*.008
                if cost<.62:options.append((cost,loc))
            target=min(options,key=lambda o:o[0])[1] if options else center
            prev=prev+np.clip((target-prev)*(.46 if options else .13),-.055,.055)
            points.append([round(a+len(points)*.25,3),*prev.round(4).tolist(),bool(options)])
    save(path,points)
    return points

def scan(job,src,cache,a,b):
    path=cache/f'vision5-{a:.2f}-{b:.2f}.json'
    if path.exists():return read(path)
    vf='[0:v]fps=2,split[m][q];[m]scale=384:216:flags=fast_bilinear[lo];[q]scale=1920:1080:flags=fast_bilinear,split[score][stat];[score]crop=384:44:768:0[bar];[stat]crop=384:20:0:60[kda];[lo][bar][kda]vstack=inputs=3'
    data=[]; states=[None,None]; changes=[-50,-50]
    for mode in [['-hwaccel','cuda'],[]]:
        try:
            prev=None
            stats=[]
            with job.pipe([*mode,'-ss',a,'-threads','4','-i',src['path'],'-t',b-a,'-filter_complex',vf,'-an','-pix_fmt','bgr24','-f','rawvideo','-']) as p:
                while raw:=p.read(384*280*3):
                    if len(raw)<384*280*3:break
                    f=np.frombuffer(raw,'uint8').reshape((280,384,3))
                    t=a+len(data)/2
                    if len(data)%8==0:job.report('Движение и счёт матча',1+25*(t-a)/(b-a))
                    zone=f[19:174,48:336]
                    grey=cv2.cvtColor(zone,cv2.COLOR_BGR2GRAY)
                    diff=cv2.absdiff(grey,prev) if prev is not None else grey*0
                    prev=grey
                    motion=diff.mean()
                    flare=np.mean((grey>180)&(diff>38))
                    x,y=144,77
                    if flare>.001:
                        yy,xx=np.where((grey>180)&(diff>38))
                        x,y=int(xx.mean()),int(yy.mean())
                    bar=cv2.cvtColor(f[216:],cv2.COLOR_BGR2GRAY)
                    votes=[]
                    for i,c in enumerate([119,265]):
                        binary=bar[11:29,c-14:c+14]>180
                        n=binary.sum()
                        vote=0
                        if 19<n<235 and binary[:2].sum()<8 and binary[-1].sum()<5:
                            if states[i] is not None and np.count_nonzero(binary^states[i])>27 and t-changes[i]>=1:
                                vote=1
                                changes[i]=t
                            states[i]=binary
                        else:states[i]=None
                        votes.append(vote)
                    # The HUD is sampled separately at 1080p to preserve the strokes of K/D/A digits.
                    kda=bar[48:63,76:154]>179
                    stats.append(kda if 75<kda.sum()<365 else None)
                    hp=f[204:208,141:227,:].astype(float)
                    health=float(np.mean((hp[:,:,1]>90)&(hp[:,:,1]-hp[:,:,2]>18)))
                    dead=float(np.mean((hp[:,:,2]-hp[:,:,1]>23)&(hp[:,:,1]<95)))>.42
                    data.append([round(float(motion),2),round(float(flare)*1000,2),*votes,x+48,y+19,0,0,0,round(health,2),int(dead)])
            if not data:raise ValueError('Нет видеокадров')
            break
        except ValueError:
            if not mode:raise
            data.clear(); states=[None,None];changes=[-50,-50]
    for j in range(3,len(data)-4):
        if not (data[j][2] or data[j][3]):continue
        left=[k for k in stats[j-3:j] if k is not None]
        right=[k for k in stats[j+1:j+4] if k is not None]
        if min(len(left),len(right))<2:continue
        change=(np.mean(left,axis=0)>.5)^(np.mean(right,axis=0)>.5)
        for i,(l,r) in enumerate([(0,15),(24,39),(48,64)]):
            if change[:,l:r].sum()>=14:data[j][6+i]=1
    save(path,data)
    return data

def sound(job,src,cache,a,b,track):
    path=cache/f'levels2-{track}-{a:.2f}-{b:.2f}.json'
    if path.exists():return read(path)
    out=[]
    if src['audio']:
        with job.pipe(['-ss',a,'-i',src['path'],'-t',b-a,'-map',f'0:a:{track}','-vn','-ac',1,'-ar',16000,'-f','s16le','-']) as p:
            while raw:=p.read(16000):
                x=np.frombuffer(raw,np.int16).astype('f')/32768
                rms=float(10*np.log10(1e-10+(x*x).mean()))
                # Direction and spread of fundamental frequency across voiced windows.
                pitches=[]
                if rms>-55:
                    for k in range(0,len(x)-639,1600):
                        v=x[k:k+640]
                        v=v-v.mean()
                        ac=np.correlate(v,v,'full')[639:]
                        lag=45+np.argmax(ac[45:227])
                        if ac[lag]>.38*ac[0]:pitches.append(16000/lag)
                out.append([round(rms,2),round(float(np.median(pitches)),1) if pitches else 0])
                if len(out)%32==0:job.report('Звук и интонация',27+5*len(out)/2/(b-a))
    save(path,out)
    return out

