'use strict';
const $=q=>document.querySelector(q), $$=q=>[...document.querySelectorAll(q)];
const esc=s=>String(s??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[x]);
const icons={
 records:'M3 5h7l2 3h9v12H3z M3 9h18',process:'M12 3a9 9 0 1 1-7.8 4.5 M12 7v5l3 2 M3 3v5h5',clips:'m3 8 18-3-1-3L2 5l1 3v13h18V9H3M7 5l3 3m4-5 3 3 M10 13l5 2.5L10 18z',settings:'M4 6h7m4 0h5M4 12h2m4 0h10M4 18h10m4 0h2M11 4v4M7 10v4m9 2v4',editor:'M3 6h18v13H3z M8 3v18m8-18v18M3 12h5m8 0h5',plus:'M12 5v14M5 12h14',play:'M7 4v16l13-8Z',pause:'M8 5v14m8-14v14',down:'M12 3v12m-5-5 5 5 5-5M4 16v5h16v-5',upload:'M12 16V4M7 9l5-5 5 5M4 15v5h16v-5',arrow:'M5 12h14m-6-6 6 6-6 6',back:'M19 12H5m7-7-7 7 7 7',close:'m6 6 12 12M6 18 18 6',ok:'m4 12 5 5L20 6',save:'M5 3h12l4 4v14H3V3z M8 3v6h8V3M8 20v-6h8v6',check:'M21 12a9 9 0 1 1-9-9m-4 9 4 4 9-11',fire:'M13 2 4 14h7l-1 8 10-13h-8z',talk:'M4 4h16v13H9l-5 4zm4 5h8m-8 4h5',laugh:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M8 14q4 5 8 0M9 9v1m6-1v1',undo:'M9 5l-6 6 6 6M3 11h11q7 0 7 8',redo:'M15 5l6 6-6 6M21 11H10q-7 0-7 8',reset:'M4 10a8 8 0 1 1 2 8M4 4v6h6',eye:'M2 12Q12 -3 22 12 12 27 2 12ZM15 12a3 3 0 1 1-6 0 3 3 0 1 1 6 0',cam:'M3 6h12v12H3zm12 4 6-3v10l-6-3',title:'M4 7V4h16v3M12 4v16m-4 0h8',hud:'M3 9V4h5m8 0h5v5M3 15v5h5m8 0h5v-5M8 12h8m-4-4v8',belt:'M3 7h18v10H3zm6 0v10m6-10v10',game:'M3 4h18v13H3zm9 13v3m-5 0h10',sort:'M7 4v16m-4-4 4 4 4-4m6 4V4m-4 4 4-4 4 4',shield:'m12 3 8 3v6q0 5-8 9-8-4-8-9V6z M8 12l3 3 5-6',clock:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2',star:'m12 2 3 7 7 3-7 3-3 7-3-7-7-3 7-3z',crop:'M6 3v15h15M3 6h15v15',sound:'M3 9h4l5-4v14l-5-4H3zm13 0q3 3 0 6m3-9q6 6 0 12',grid:'M4 4h6v6H4zm10 0h6v6h-6zM4 14h6v6H4zm10 0h6v6h-6z'};
const icon=(k,s=18)=>'<svg width="'+s+'" height="'+s+'" viewBox="0 0 24 24" fill="'+(k==='play'?'currentColor':'none')+'" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round"><path d="'+icons[k]+'"/></svg>';
const btn=(a,txt='',ic='',cls='',title='')=>'<button type="button" class="'+cls+'" data-act="'+a+'" title="'+esc(title||txt)+'">'+(ic?icon(ic):'')+esc(txt)+'</button>';
const opt=(values,v)=>values.map(x=>{let [val,txt]=Array.isArray(x)?x:[x,x];return '<option value="'+esc(val)+'" '+(String(val)===String(v)?'selected':'')+'>'+esc(txt)+'</option>'}).join('');
const tc=(x,ms=false)=>{x=Math.max(0,+x||0);const fmt=v=>String(Math.floor(v)).padStart(2,'0');return (x>=3600?fmt(x/3600)+':':'')+fmt(x/60%60)+':'+fmt(x%60)+(ms?'.'+String(Math.floor(x%1*100)).padStart(2,'0'):'')};
const numtime=x=>x.split(':').reduce((a,b)=>a*60+Number(b),0);
const names=['Хайлайты','Разборы','Юмор'],cats=['Хайлайт','Разбор','Юмор'],types=['fire','talk','laugh'];
const badge=n=>'<span class="badge cat'+n+'">'+icon(types[n],15)+cats[n]+'</span>';
const toast=(text,ms=4300)=>{let el=$('.toast');el.hidden=false;el.textContent=text;clearTimeout(el.timer);el.timer=setTimeout(()=>el.hidden=true,ms)};
async function api(action,body={}){
 const res=await fetch(action,{method:'POST',headers:{'Content-Type':'application/json','X-Runa':'1'},body:JSON.stringify(body)});
 let v=await res.json();if(!res.ok)throw Error(v.error||'Ошибка запроса');return v
}
const act={};let db,page='clips',statusNow={},filter=-1,sort='score',source='',activeId='',ready=false,fromTest=false,remoteKey='',editor=null,saveChain=Promise.resolve();
const main=$('#main'),dialog=$('#dialog');
const all=()=>Object.values(db.results).flatMap(x=>x.clips);
cats.push('Фрагмент');types.push('crop');
const row=id=>[...(statusNow.test?.clips||[]),...all(),statusNow.test?.manual].find(r=>r&&r.id===id);
const srcOf=id=>db.records.find(r=>r.id===id);
const valid=(r,cfg)=>{const s=srcOf(r.source);let c=copy(cfg||db.prefs.design);for(let k of ['gameTrack','micTrack'])if(c[k]>=s.audio.length)c[k]=0;return c};
function persist(...keys){
 const patch=copy(Object.fromEntries(keys.map(k=>[k,db[k]])));
 saveChain=saveChain.then(()=>api('save',patch)).catch(e=>toast(e.message));return saveChain
}
async function load(){
 await saveChain;db=await api('state');
 db.prefs.analysis={...db.defaults,...db.prefs.analysis};db.prefs.design={...copy(defaults),...db.prefs.design};
 if(!activeId&&all().length)activeId=all()[0].id;
 if(source&&!srcOf(source))source='';
}
function nav(){
 const links=[['records','Записи'],['process','Обработка'],['clips','Нарезки'],['editor','Редактор'],['settings','Настройки']];
 $('#rail').innerHTML='<div class="brand"><img src="logo.svg">RUNA</div><nav>'+links.map(([k,t])=>'<button class="'+(page===k?'current':'')+'" data-act="page:'+k+'">'+icon(k,20)+t+(k==='clips'?'<em>'+all().length+'</em>':k==='process'&&statusNow.status==='running'?'<i class="live"></i>':'')+'</button>').join('')+'</nav><div class="foot">'+icon('shield',19)+'<div>Локальный режим<small>На этом компьютере</small></div></div>';
}
async function go(where){
 if(editor)stopEditor();
 if(where==='editor'&&!row(activeId)){where='clips';toast('Выберите нарезку или фрагмент записи')}
 if(where==='editor'&&!srcOf(row(activeId).source)){where='records';toast('Импортируйте запись повторно')}
 page=where;document.body.classList.toggle('editing',where==='editor');nav();main.scrollTop=0;
 if(where==='editor'){await openEditor(row(activeId));return}
 ({clips:showClips,process:showProcess,records:showRecords,settings:showSettings})[where]()
}
act.page=go;
const title=(t,controls='')=>'<header><h1>'+t+'</h1><div class="line">'+controls+'</div></header>';
const importBtn=()=>btn('pick:record','Добавить запись','plus','primary');
const thumb=(id,t)=>'thumbnail?id='+id+'&t='+t;
function heading(r){
 if(r.cat===0){
  if(r.action)return r.action;
  const changes=r.reason.match(/за 14 с — (\d+)/);
  if(changes)return 'Тимфайт · '+changes[1]+' изменения счёта'
 }
 if(r.cat===1){
  if(/хп/i.test(r.quote)&&/ловкост/i.test(r.quote))return 'Как перевести здоровье в ловкость';
  if(/бить|тавер/i.test(r.quote)&&/на карте/i.test(r.quote))return 'Когда опасно бить башню';
 }
 if(r.cat===2){
  const parts=r.quote.match(/(\b[^ ]+|[а-яё]{4,})[,!]? ([а-яё]{3,})[,!]? \1[,!]? \2/iu);
  if(parts)return '«'+parts[0]+'…»'
 }
 const n=(r.cat===0?r.quote:r.quote.replace(/^([а-яё]{1,2}|ну|так|вот|окей|просто)[, ]+/i,'')).trim();
 if(r.cat===0&&!n)return r.reason.split(',')[0].replace('Изменений счёта за 14 с — ','Тимфайт · смена счёта ×');
 const ws=n.split(' ');let start=ws.findIndex(x=>/^(потому|главное|прилетел|почему|если|нельзя|когда|хочется)/i.test(x));
 if(start>0&&ws.length-start>4&&start>3)ws.splice(0,start);
 let h=ws.slice(0,8).join(' ').replace(/ -/g,'-').replace(/[,.:]$/,'');
 return h?h[0].toUpperCase()+h.slice(1)+(ws.length>8?'…':''):cats[r.cat]
}
act.vote=id=>{
 const r=row(id),v=db.feedback?.[id]||{};
 modal('Оценить момент','<p>'+esc(r.reason)+'</p><select id="vote">'+opt([[0,'Без оценки'],[1,'Хороший момент'],[2,'Отличный момент'],[-1,'Неинтересно'],[-2,'Совсем не подходит']],v.vote||0)+'</select> <select id="because">'+opt(['Без причины','Обычная ситуация','Нет контекста','Повтор','Слишком длинно','Ошибка субтитров','Неудачные границы','Нет реакции'],v.reason)+'</select><p>Оценка влияет на похожие моменты при следующем анализе. Причина сохраняется для просмотра.</p>',btn('rate:'+id,'Сохранить','ok','primary'))
};
act.rate=id=>{
 const r=row(id);db.feedback??={};db.feedback[id]={vote:+$('#vote').value,cat:r.cat,features:Object.keys(r.signals||{}).filter(k=>r.signals[k]),reason:$('#because').value};
 persist('feedback');dialog.close();if(page==='clips')showClips()
};
let shelf='',batch=new Set();
act.markClip=id=>{batch.has(id)?batch.delete(id):batch.add(id);showClips()};
act.setLabel=id=>{
 modal('Состояние клипа','<select id="tag">'+opt([['','Без метки'],'Избранное','Архив','Опубликовано','Корзина'],db.labels?.[id]||'')+'</select>',btn('saveLabel:'+id,'Сохранить','ok','primary'))
};
act.saveLabel=id=>{db.labels??={};if($('#tag').value)db.labels[id]=$('#tag').value;else delete db.labels[id];persist('labels');dialog.close();showClips()};
act.batch=async()=>{
 if(!batch.size)return toast('Выберите клипы галочками на карточках');
 const ids=[...batch];if(!confirm('Экспортировать выбранные клипы ('+ids.length+')?'))return;
 const items=ids.filter(id=>row(id)).map(id=>{const r=row(id),e=db.edits[id];return [copy({...r,...e}),valid(r,e?.design)]});
 for(const [r,c] of items){await launch(r,c);batch.delete(r.id)}
};
act.find=()=>{
 modal('Поиск по расшифровкам','<input id="query" placeholder="Слова из стрима"><div id="hits"></div>',btn('search','Найти','talk','primary'));
 $('#query').onkeydown=ev=>{if(ev.key==='Enter')act.search()};$('#query').focus()
};
act.search=async()=>{
 const hits=await api('search',{text:$('#query').value});
 $('#hits').innerHTML=hits.map(x=>'<button data-act="hit:'+x.id+':'+x.t+'">'+tc(x.t)+' · '+esc(srcOf(x.id)?.name)+'<br>'+esc(x.text)+'</button>').join('')||'<p>Совпадений нет</p>'
};
act.hit=(id,t)=>{dialog.close();act.test(id);$('#a').value=tc(Math.max(0,+t-6));$('#b').value=tc(Math.min(srcOf(id).duration,+t+32))};
function card(r){
 const edit=db.edits[r.id],l=edit?.start??r.start,b=edit?.end??r.end;
 return '<article class="card" data-act="edit:'+r.id+'" tabindex="0" title="'+esc(r.reason)+'"><div class="shot"><img loading="lazy" src="'+thumb(r.source,r.peak)+'"><div class="score">'+icon('star',15)+r.score+'</div><button class="pickclip '+(batch.has(r.id)?'picked':'')+'" title="Выбрать для экспорта" data-act="markClip:'+r.id+'">'+icon('ok',15)+'</button><div class="runtime">'+tc(b-l)+'</div><span class="hoverplay" data-act="watch:'+r.id+'" title="Смотреть с начала">'+icon('play',22)+'</span></div><div class="body"><div class="meta">'+badge(r.cat)+'<small>'+tc(l)+' – '+tc(b)+'</small></div><h3>'+esc(heading(r))+'</h3><div class="cardbottom"><small>'+esc(db.labels?.[r.id]||srcOf(r.source)?.name||'')+'</small>'+btn('setLabel:'+r.id,'','records','plain','Метка клипа')+''+btn('vote:'+r.id,db.feedback?.[r.id]?.vote>0?'♥':db.feedback?.[r.id]?.vote<0?'−':'♡','','plain','Оценить момент')+btn('quick:'+r.id,'','down','plain','Экспортировать MP4')+'</div></div></article>'
}
const empty=(text,desc,action)=>'<div class="empty">'+icon('clips',38)+'<h2>'+esc(text)+'</h2><p>'+esc(desc)+'</p>'+action+'</div>';
function sourceSelect(){return '<select id="source">'+opt([['','Все записи'],...db.records.map(s=>[s.id,s.name])],source)+'</select>'}
function showClips(){
 let selected=all().filter(r=>(!source||r.source===source)&&(shelf?db.labels?.[r.id]===shelf:!['Корзина','Архив'].includes(db.labels?.[r.id])));
 const sorted=selected.filter(r=>filter<0||filter===r.cat).sort((a,b)=>sort==='score'?b.score-a.score:a.start-b.start);
 main.innerHTML=title('Нарезки',btn('find','','talk','','Поиск по речи')+btn('batch',String(batch.size),'down','','Экспортировать выбранные')+sourceSelect()+importBtn())+'<select id="shelf">'+opt([['','Активные'],'Избранное','Архив','Опубликовано','Корзина'],shelf)+'</select>'+
 '<div class="bar"><div class="tabs">'+['Все',...names].map((t,i)=>'<button data-act="filter:'+(i-1)+'" class="'+(filter===i-1?'active':'')+'">'+t+' <span>'+selected.filter(r=>!i||r.cat===i-1).length+'</span></button>').join('')+'</div><label class="sorting">'+icon('sort',16)+'<select id="sort">'+opt([['score','По оценке'],['time','По времени']],sort)+'</select></label></div>'+
 (sorted.length?'<div class="grid">'+sorted.map(card).join('')+'</div>':empty('Нет подходящих нарезок',selected.length?'Выберите другую категорию':'Добавьте запись и запустите анализ',btn('page:records','К записям','records','primary')));
 $('#shelf').onchange=e=>{shelf=e.target.value;showClips()};$('#source').onchange=e=>{source=e.target.value;showClips()};$('#sort').onchange=e=>{sort=e.target.value;showClips()}
}
act.filter=x=>{filter=+x;showClips()};
act.edit=async id=>{activeId=id;fromTest=id.startsWith('test-')||id.startsWith('cut-');await go('editor')};
act.watch=async id=>{
 await act.edit(id);
 if(editor?.loaded){editor.noGuides=true;seek(editor.r.start);await play()}
};
act.quick=async id=>{const r=row(id),e=db.edits[id];await launch({...r,...e},valid(r,e?.design))};
function showRecords(){
 main.innerHTML=title('Записи',btn('pick:folder','Папка OBS','records')+importBtn())+
 '<section class="obs line">'+icon('records',21)+'<div class="grow"><b>'+esc(db.folder||'Папка OBS не выбрана')+'</b><small>'+(db.folder?'Новые записи появятся после завершения записи':'Выберите папку для автоматического обнаружения файлов MP4 и MKV')+'</small></div>'+(db.folder?'<label title="Для новых файлов после закрытия OBS и Dota 2"><input type="checkbox" id="auto" '+(db.auto?'checked':'')+'> Автоанализ после игры</label>'+btn('unwatch','','close','plain','Отключить папку'):'')+'</section>'+
 '<form class="path line"><input class="grow" id="path" placeholder="Или вставьте путь к файлу MP4 / MKV"><button type="submit">Импорт</button></form>'+
 (db.records.length?'<div class="stack">'+db.records.map(s=>'<section class="rec"><img loading="lazy" src="'+thumb(s.id,Math.min(s.duration*.48,780))+'"><div class="grow"><h3>'+esc(s.name)+'</h3><small>'+tc(s.duration)+'　 ·　'+s.height+'p　 ·　'+Math.round(s.fps)+' FPS　 ·　'+(s.size/1073741824).toFixed(2)+' ГБ</small>'+(db.results[s.id]?'<button class="link" data-act="of:'+s.id+'">'+db.results[s.id].clips.length+' нарезок '+icon('arrow',14)+'</button>':'')+'</div>'+btn('test:'+s.id,'Фрагмент','crop')+btn('start:'+s.id,'Анализ','play','primary')+btn('remove:'+s.id,'','close','plain','Убрать из списка')+'</section>').join('')+'</div>':empty('Добавьте первую запись','Анализ работает с файлами OBS на диске',importBtn()));
 $('.path').onsubmit=async e=>{e.preventDefault();await api('import',{path:$('#path').value});await load();nav();showRecords()};
 if($('#auto'))$('#auto').onchange=e=>{db.auto=e.target.checked;persist('auto')};
}
act.of=id=>{source=id;filter=-1;go('clips')};
act.unwatch=()=>{db.folder='';db.auto=false;persist('folder','auto');showRecords()};
act.remove=async id=>{if(confirm('Убрать запись и её нарезки из библиотеки? Файл на диске останется.')){await api('remove',{id});await load();nav();showRecords()}};
act.pick=async kind=>{
 let d=await api('pick',{kind});if(!d.items&&!d.path)return;
 await load();if(kind==='cam'){setCamera(d.items[0].id);return}
 if(kind==='out'){if(editor)renderInspector();else showSettings();return}
 await go('records')
};
function modal(h,body,ok){
 dialog.innerHTML='<header><h2>'+esc(h)+'</h2>'+btn('dismiss','','close','plain','Закрыть')+'</header><div class="dialogbody">'+body+'</div><div class="line end">'+btn('dismiss','Отмена')+ok+'</div>';dialog.showModal()
}
act.dismiss=()=>dialog.close();
act.test=id=>{
 const s=srcOf(id),ini=Math.min(120,s.duration);
 modal('Тестовый анализ','<p>'+esc(s.name)+' · '+tc(s.duration)+'</p><div class="pair"><label>Начало<input id="a" value="00:00"></label><label>Конец<input id="b" value="'+tc(ini)+'"></label></div><div class="hint">Время в формате ЧЧ:ММ:СС. Результаты теста не заменят основной анализ.</div>',btn('trial:'+id,'Проверить','play','primary'))
};
act.trial=async id=>{
 const a=numtime($('#a').value),b=numtime($('#b').value);
 if(!(a>=0&&b<=srcOf(id).duration+.01&&b-a>=db.prefs.analysis.minimum))throw Error('Проверьте границы фрагмента');
 dialog.close();await startJob(id,[a,b])
};
act.start=id=>startJob(id);
async function startJob(id,test){
 const d={id,test,config:db.prefs.analysis};
 if(db.prefs.remote){
   if(!confirm('Передать на '+db.prefs.url+' по 3 уменьшенных кадра и короткий текст каждого кандидата (до 18 эпизодов)? Полная запись и звук не передаются. API может взимать плату.'))return;
   d.remote={url:db.prefs.url,model:db.prefs.remoteModel,key:remoteKey,consent:true}
 }
 await api('start',d);statusNow=await api('status');if(statusNow.status==='done')await load();await go('process')
}
function progressPanel(j){
 const on=j.status==='running',done=j.status==='done',exp=j.kind==='export';
 const title=on?(j.paused?'Приостановлено':j.stage||'Подготовка'):done?(exp?'Экспорт завершён':'Анализ завершён'):j.status==='error'?'Ошибка обработки':'Обработка остановлена';
 return '<section class="job"><div class="row"><h2>'+esc(title)+'</h2><b>'+j.progress+'%</b></div><p>'+esc(j.message)+(on&&j.started?' · '+tc(Date.now()/1000-j.started):'')+'</p><div class="progress"><div style="width:'+j.progress+'%"></div></div><div class="steps">'+(exp?[[1,'Композиция'],[97,'Звук'],[100,'MP4']]:[[1,'Видео'],[27,'Звук'],[33,'Речь'],[73,'Отбор'],[98,'Границы']]).map(([v,t])=>'<span class="'+(j.progress>=v?'lit':'')+'">'+t+'</span>').join('')+'</div><div class="line">'+(on?btn('control:pause',j.paused?'Продолжить':'Пауза',j.paused?'play':'pause')+btn('control:cancel','Отменить','close'):done?(exp?btn('reveal','Открыть папку','records','primary'):!j.test?btn('page:clips','Нарезки','clips','primary'):''):btn('page:records','К записям','records'))+'</div></section>'
}
function showProcess(){
 let j=statusNow;main.innerHTML=title('Обработка')+(j.status==='idle'?empty('Нет активных задач','Выберите запись для анализа',btn('page:records','Записи','records','primary')):progressPanel(j))+(j.pending?'<p>Ожидают закрытия OBS и Dota 2 — '+j.pending+'</p>':'')+(j.test?'<h2>Тест · '+j.test.clips.length+' из '+j.test.count+' кандидатов</h2><div class="grid">'+j.test.clips.map(card).join('')+'</div>':'')
 if(j.waiting?.length){
  const next=j.waiting.map(n=>'<p>'+esc(n)+'</p>').join('');
  $('.job')?.insertAdjacentHTML('afterend','<section><div class="row"><h2>Очередь · '+j.waiting.length+'</h2>'+btn('clearQueue','Очистить ожидающие')+'</div>'+next+'</section>')
 }
 if(j.test?.manual){
  const action=document.createElement('div');action.className='line testbar';
  action.innerHTML=btn('edit:'+j.test.manual.id,'Открыть весь фрагмент','editor')+'<small>'+tc(j.test.manual.start)+' – '+tc(j.test.manual.end)+'</small>';
  $('.job').after(action)
 }
}
act.control=async mode=>{await api('control',{mode});await poll()};
act.clearQueue=async()=>{await api('clearQueue');await poll();showProcess()};
act.diagnostics=async()=>{
 const d=await api('diagnostics');
 modal('RUNA '+d.version,'<p>Потоки CPU · '+d.cores+'<br>Свободно · '+d.free+' ГБ<br>Модели · '+d.models.join(', ')+'<br>FFmpeg · '+(d.ffmpeg?'OK':'отсутствует')+'<br>SQLite · '+d.sqlite+'</p><a style="color:var(--green)" target="_blank" rel="noopener noreferrer" href="https://github.com/katanainsidee/RUNA/releases">Версии на GitHub</a>',btn('dismiss','Готово','ok','primary'))
};
act.cache=async()=>{let {mb}=await api('cache');if(confirm('Удалить предпросмотры и миниатюры ('+mb+' МБ)? Анализ и оригиналы сохранятся.')){await api('cache',{clean:true});toast('Очистка завершена')}};
act.reveal=()=>api('reveal');
async function poll(){
 if(!ready)return;
 let last=statusNow;statusNow=await api('status');
 let changed=last.status!==statusNow.status||last.records!==statusNow.records||last.started!==statusNow.started||last.waiting?.length!==statusNow.waiting?.length;
 if(changed){
  await load();nav();if(page==='records'&&!$('#path')?.value)showRecords();if(page==='clips')showClips();
  if(statusNow.status==='error')toast(statusNow.message,8500);
  if(statusNow.status==='done'&&page!=='process')toast(statusNow.message)
 }
 if(page==='process'&&(changed||statusNow.status==='running'||last.pending!==statusNow.pending))showProcess()
}
async function launch(r,c){
 if(statusNow.status==='running')throw Error('Дождитесь завершения активной задачи');
 await go('process');main.innerHTML=title('Обработка')+'<p>Запуск кодировщика…</p>';
 try{await encodeClip(r,c,db.ws)}finally{await poll();showProcess()}
}
function presetButtons(){return '<div class="line presets"><select id="preset">'+opt([['','Пресеты'],...Object.keys(factory()),...Object.keys(db.presets)],editor?'':db.prefs.active||'')+'</select>'+btn('presetSave','','save','','Сохранить именованный пресет')+btn('presetRemove','','close','plain','Удалить пресет')+'</div>'}
function presetEvents(){
 $('#preset').onchange=e=>{
  const n=e.target.value,p=db.presets[n]||(factory()[n]&&{design:{...factory()[n],gameTrack:db.prefs.analysis.game,micTrack:db.prefs.analysis.mic},analysis:db.prefs.analysis});if(!p)return;
  if(editor){mark();editor.c=valid(editor.r,p.design);edited(true);return}
  Object.assign(db.prefs,{active:n,analysis:copy(p.analysis),design:copy(p.design)});persist('prefs');showSettings();toast('Пресет применён ко всем клипам без индивидуальных правок')
 }
}
act.presetRemove=()=>{const n=$('#preset').value;if(n in factory())return toast('Встроенный пресет');if(n&&confirm('Удалить пресет «'+n+'»?')){delete db.presets[n];db.prefs.active='';persist('presets','prefs');if(editor)renderInspector();else showSettings()}};
act.presetSave=()=>modal('Сохранить пресет','<label>Название<input id="newName" maxlength="64" placeholder="Мой стиль" value="'+esc(db.prefs.active||'')+'"></label><p>Параметры отбора, монтажа, звука и экспорта.</p>',btn('makePreset','Сохранить','save','primary'));
act.makePreset=()=>{
 const n=$('#newName').value.trim();if(!n||n in factory())throw Error('Укажите другое название');
 if(db.presets[n]&&!confirm('Обновить этот пресет?'))return;
 const style=editor?.c||db.prefs.design;
 db.presets[n]=copy({analysis:{...db.prefs.analysis,game:style.gameTrack,mic:style.micTrack},design:style});
 if(!editor)db.prefs.active=n;persist('presets','prefs');dialog.close();if(editor)renderInspector();else showSettings()
};
function field(label,key,v,choices,min,max,step=1){
 const tag=' data-pref="'+key+'"';
 return '<label class="field">'+label+(choices?'<select'+tag+'>'+opt(choices,v)+'</select>':'<input type="number"'+tag+' value="'+v+'" min="'+min+'" max="'+max+'" step="'+step+'">')+'</label>'
}
function outputs(c){
 return field('Разрешение','d.width',c.width,[[1080,'1080 × 1920'],[720,'720 × 1280'],[540,'540 × 960']])+field('Кадров в секунду','d.fps',c.fps,[24,25,30,50,60])+field('Качество','d.quality',c.quality,[[10,'Компактное'],[18,'Высокое'],[32,'Максимум']])
}
act.dictionary=()=>modal('Словарь Dota 2','<p>Одна замена на строку. Применяется при следующем анализе по кэшу.</p><textarea id="dictionary" placeholder="ошибка=исправление">'+esc(db.prefs.analysis.dictionary||'')+'</textarea>',btn('dictSave','Сохранить','save','primary'));
act.dictSave=()=>{db.prefs.analysis.dictionary=$('#dictionary').value;persist('prefs');dialog.close()};
function showSettings(){
 const s=db.prefs.analysis,d=db.prefs.design,p=db.prefs;
 main.innerHTML=title('Настройки',btn('diagnostics','2.0 RC1')+btn('cache','Кэш')+presetButtons())+'<div class="settings"><div class="stack"><section><h2>Отбор моментов</h2>'+names.map((n,i)=>'<div class="weight">'+icon(types[i])+n+'<input data-pref="w.'+i+'" type="range" min="0" max="200" step="5" value="'+s.weights[i]+'"><output>'+(s.weights[i]||'Выкл')+(s.weights[i]?'%':'')+'</output></div>').join('')+'<p>Приоритет 0 отключает категорию.</p><div class="pair">'+[['Мин. длина, с','minimum',3,300],['Макс. длина, с','maximum',4,300],['Порог оценки','threshold',0,100],['Лимит клипов','limit',1,100],['До события, с','before',0,45],['После события, с','after',0,45]].map(([l,k,a,b])=>field(l,'a.'+k,s[k],null,a,b)).join('')+'</div></section><section><h2>Распознавание речи</h2>'+btn('dictionary','Словарь замен','talk')+''+field('Faster-Whisper','a.model',s.model,[['turbo','Large v3 Turbo'],['small','Small']])+field('Устройство','a.device',s.device,[['auto','Автоматически'],['cpu','CPU · INT8'],['cuda','NVIDIA · FP16']])+'<p>Язык — русский. Распознавание выполняется на компьютере.</p></section></div><div class="stack"><section><h2>Монтаж и экспорт</h2>'+outputs(d)+'<div class="pair">'+field('Дорожка игры','track.game',s.game+1,null,1,16)+field('Микрофон','track.mic',s.mic+1,null,1,16)+'</div><p>Для общего звука выберите одну и ту же дорожку.</p><div class="line">'+btn('page:editor','Настроить на клипе','editor')+btn('pick:out','Папка','records')+'</div><small class="pathhint">'+esc(db.exportPath)+'</small></section><section><h2>Дополнительная оценка</h2><label><input id="remote" type="checkbox" '+(p.remote?'checked':'')+'> Мультимодальный API</label><p>Только по подтверждению при ручном запуске. Совместимый формат Chat Completions, три кадра и фрагмент текста на эпизод.</p>'+(p.remote?'<label>Адрес<input id="apiurl" value="'+esc(p.url)+'" placeholder="https://…/v1/chat/completions"></label><label>Модель<input id="apimodel" value="'+esc(p.remoteModel)+'"></label><label>Ключ до закрытия окна<input type="password" autocomplete="off" id="apikey" value="'+esc(remoteKey)+'"></label>':'')+'</section>'+btn('restorePrefs','Сбросить настройки','reset')+'</div></div>';
 presetEvents();
 $$('[data-pref]').forEach(x=>{x.oninput=()=>{if(x.type==='range')x.nextElementSibling.textContent=+x.value?x.value+'%':'Выкл'};
 x.onchange=()=>{
   let [g,k]=x.dataset.pref.split('.'),target={d,a:s,w:s.weights,track:s}[g],v=x.value;
   if(x.type==='number'||x.type==='range')x.value=v=clamp(+v,+x.min,+x.max);
   target[k]=typeof target[k]==='number'?+v:v;
   if(g==='track'){s[k]=v-1;d[k+'Track']=v-1}
   p.active='';$('#preset').value='';persist('prefs')
 }});
 $('#remote').onchange=e=>{p.remote=e.target.checked;persist('prefs');showSettings()};
 if(p.remote){$('#apiurl').onchange=e=>{p.url=e.target.value;persist('prefs')};$('#apimodel').onchange=e=>{p.remoteModel=e.target.value;persist('prefs')};$('#apikey').oninput=e=>remoteKey=e.target.value}
}
act.restorePrefs=async()=>{if(confirm('Вернуть стандартные настройки? Именованные пресеты сохранятся.')){db.prefs={};await persist('prefs');await load();showSettings()}};
document.addEventListener('click',async e=>{
 const target=e.target.closest('[data-act]');if(!target)return;
 const [n,...args]=target.dataset.act.split(':');
 try{await act[n](...args)}catch(ex){toast(ex.message);console.error(ex)}
});
document.addEventListener('keydown',e=>{if(e.key==='Enter'&&e.target.matches('article'))e.target.click()});
window.addEventListener('unhandledrejection',e=>toast(e.reason?.message||'Ошибка'));
window.addEventListener('DOMContentLoaded',async()=>{await load();statusNow=await api('status');ready=true;await go(all().length?'clips':'records');setInterval(()=>poll().catch(()=>{}),950)});


