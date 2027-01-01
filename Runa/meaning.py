"""Local sentence embeddings for comparison with editorial criteria."""
from foundation import *

ANCHORS=[
 [
  'Я его убил, а сейчас ещё одного заберём, они все мертвы!',
  'Спасли на последних очках здоровья и перевернули драку.',
  'Мы проигрывали, но выиграли этот тимфайт и снесли трон.',
  'Лови его, давай, помогай, бей, убегай, я живой!',
  'Врывается в пятерых и даёт идеальный ульт.'
 ],
 [
  'Почему так выгоднее? Сейчас расскажу, как правильно играть в этой ситуации.',
  'Если врагов не видно на карте, туда опасно идти, могут убить.',
  'Надо было сделать по-другому, это была моя ошибка, и вот почему.',
  'Этот предмет стоит брать, потому что он даёт больше урона и здоровья.',
  'За счёт этой способности можно получить важное преимущество.',
  'Мне кажется, этого героя сейчас недооценивают, я объясню почему.',
  'Со мной однажды произошла интересная история, я помню чем она закончилась.'
 ],
 [
  'Вы это видели? Я сейчас умру со смеху, что он творит!',
  'Я-то думал, он нас спасёт, а он опять сам умер. Вот это гений!',
  'Ну да, отличный план, надёжный как швейцарские часы, что могло пойти не так?',
  'Серьёзно, вот так просто взял и умер? Какой же это цирк.',
  'Он делает это снова и снова, мне уже смешно, да что это такое?',
  'Стоп, это что сейчас было? Я вообще не туда нажал!'
 ],
 [
  'Всем привет, подписывайтесь на канал, ссылка в описании, начинаем ролик.',
  'Я пока не знаю, что делать, ещё не придумал, посмотрим.',
  'Иду в лес, бью крипов, потом куплю предмет, всё нормально.',
  'Сейчас, подожди немного, да, нет, я не знаю, ну ладно.',
  'Кто у нас в миде? Где саппорт? Куда он пошёл?',
  'Да блин, надоело, всё ужасно, не хочу так больше играть.'
 ]]
def similarities(job,cache,groups):
    if not groups:return {}
    texts=[' '.join(w['t'] for w in block) for block in groups]
    key=hashlib.sha256(json.dumps([ANCHORS,texts]).encode()).hexdigest()[:20]
    path=cache/f'meaning-{key}.json'
    if not path.exists():
        import onnxruntime as rt
        from tokenizers import Tokenizer
        p=ROOT/'models/meaning'
        tok=Tokenizer.from_file(str(p/'tokenizer.json'))
        tok.enable_truncation(max_length=128)
        tok.enable_padding(pad_id=1,pad_token='<pad>')
        opt=rt.SessionOptions()
        opt.intra_op_num_threads=min(4,os.cpu_count() or 2)
        opt.inter_op_num_threads=1
        net=rt.InferenceSession(str(p/'model.onnx'),sess_options=opt,providers=['CPUExecutionProvider'])
        def encode(values):
            toked=tok.encode_batch(values)
            inputs={k:np.array([getattr(v,attr) for v in toked],np.int64) for k,attr in [('input_ids','ids'),('attention_mask','attention_mask'),('token_type_ids','type_ids')]}
            v=net.run(None,inputs)[0]
            x=(v*inputs['attention_mask'][:,:,None]).sum(axis=1)
            return x/np.maximum(np.linalg.norm(x,axis=1,keepdims=True),1e-8)
        refs=encode(sum(ANCHORS,[]))
        values=[]
        for i in range(0,len(texts),12):
            job.report('Смысл реплик · MiniLM',74+7*i/len(texts))
            sim=encode(texts[i:i+12])@refs.T
            cuts=np.cumsum([len(x) for x in ANCHORS])[:-1]
            cols=[]
            for section in np.split(sim,cuts,axis=1):
                best=np.sort(section,axis=1)[:,-2:]
                cols.append(best[:,1]*.72+best[:,0]*.28)
            values.extend(np.stack(cols,axis=1).round(4).tolist())
        save(path,values)
    return {g[0]['s']:np.array(v) for g,v in zip(groups,read(path))}

