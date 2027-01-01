"""Local smoke test. Never prints paths, file names or quotations."""
import sys
from pathlib import Path
sys.path.insert(0,str(Path(__file__).parent/'Runa'))
from rank import analyze,Job,inspect_file

def verify(src,a,b):
    run=lambda:analyze(Job(),src,{},a,b)
    result=run()
    clips=result['clips']
    assert len(clips)<=8
    for i,clip in enumerate(clips):
        l,r=clip['start'],clip['end']
        assert a<=l<=clip['peak']<=r<=b+.001
        assert 13.99<=r-l<=55.01
        assert 76<=clip['score']<=100
        assert all(w['s']<w['e'] for w in clip['words'])
        assert all(abs(clip['peak']-x['peak'])>=9 for x in clips[:i])
    assert clips==run()['clips'],'Cached analysis differs'
    print('Candidates',result['count'],'selected',len(clips),'categories',[x['cat'] for x in clips])
if __name__=='__main__':
    source=inspect_file(sys.argv[1])
    start=float(sys.argv[2]) if len(sys.argv)>2 else 0
    end=min(float(sys.argv[3]),source['duration']) if len(sys.argv)>3 else source['duration']
    verify(source,start,end)

