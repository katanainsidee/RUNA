'use strict';
const layerNames={game:'Игра',hud:'Счёт',belt:'Панель героя',cam:'Веб-камера',title:'Субтитры',sound:'Звук',star:'Эффекты',down:'Экспорт'};
let drag=null,histTimer,writeTimer,cropDrag=null;
function snapshot(e){return copy({c:e.c,r:e.r})}
function mark(){if(!editor)return;const e=editor;e.undo.push(snapshot(e));if(e.undo.length>60)e.undo.shift();e.redo=[]}
function saveEdit(e=editor){
 if(!e)return;clearTimeout(writeTimer);
 if(e.clean){delete db.edits[e.r.id]}else{
 const {start,end,words,cuts,keys}=e.r;db.edits[e.r.id]=copy({start,end,words,cuts,keys,design:e.c})}
 persist('edits')
}
function edited(refresh=false){
 const e=editor;e.clean=false;clearTimeout(writeTimer);writeTimer=setTimeout(()=>saveEdit(e),350);
 if(refresh){renderInspector();layers();loadMedia(e,e.t)}
 draw();updateBar()
}
function restore(from,to){
 const e=editor;if(!e[from].length)return;
 e[to].push(snapshot(e));Object.assign(e,e[from].pop());edited(true)
}
act.undo=()=>restore('undo','redo');act.redo=()=>restore('redo','undo');
act.clearEdit=()=>{
 const e=editor;if(!confirm('Сбросить индивидуальные правки этого клипа?'))return;
 mark();e.r=copy(e.original);e.c=valid(e.r);e.clean=true;saveEdit();renderInspector();layers();loadMedia(e,e.r.peak)
};
function stopEditor(){
 const e=editor;if(!e)return;
 if(!e.clean)saveEdit(e);cancelAnimationFrame(e.frame);
 for(let v of [e.video,e.camera,...e.audio]){v.pause();v.removeAttribute('src');v.load()}
 if(e.audioCtx)e.audioCtx.close();
 editor=null;drag=null
}
function elementVideo(){let v=document.createElement('video');v.preload='auto';v.muted=true;v.playsInline=true;return v}
async function openEditor(r){
 const original=copy(r),ed=db.edits[r.id],rec=srcOf(r.source);
 const e=editor={original,r:{...copy(r),...copy(ed||{})},s:rec,video:elementVideo(),camera:elementVideo(),audio:[],c:valid(r,ed?.design),clean:!ed,selected:'game',undo:[],redo:[],frame:0,t:r.peak,safe:'none',busy:false,gen:0,loaded:false};
 e.t=clamp(r.peak,e.r.start+.1,e.r.end-.1);
 main.innerHTML='<header class="editbar"><div class="line">'+btn('exitEdit','','back','plain','К нарезкам')+'<h2>Редактор</h2>'+badge(r.cat)+'<small>'+esc(rec.name)+'</small></div><div class="line">'+btn('undo','','undo','plain','Отменить · Ctrl + Z')+btn('redo','','redo','plain','Вернуть · Ctrl + Y')+btn('clearEdit','','reset','plain','Сбросить клип')+btn('cover','','title','','Обложка и описание')+btn('applyAll','Для всех','grid','')+btn('export','Экспорт','down','primary')+'</div></header>'+
 '<div class="studio"><aside class="tools"><h4>Слои</h4><div id="layers"></div><h4>Монтаж</h4><div id="tools"></div><div class="why"><div class="line">'+(r.score==null?'':icon('star',16)+r.score+' / 100')+'</div>'+esc(r.reason)+'</div></aside>'+
 '<div class="stage"><div class="safe line">'+icon('shield',17)+'<select id="safe">'+opt([['none','Безопасные зоны'],['tiktok','TikTok'],['shorts','Shorts'],['reels','Reels']],e.safe)+'</select>'+btn('fullscreen','','hud','plain','На весь экран')+btn('full','','eye','plain','Скрыть рамки')+'</div><div class="canvasarea"><canvas id="canvas" width="720" height="1280"></canvas><div id="loading">Загрузка кадра…</div></div>'+
 '<div class="transport"><div class="row">'+btn('play','','play','circle','Пробел')+'<span id="time"></span><small id="duration"></small>'+btn('sample','5 сек','play','','Тест эффекта у события')+'</div><canvas id="wave" width="1000" height="70"></canvas><input id="seek"  type="range" min="0" step=".001"><div class="row trim"><label>От <input id="left"></label>'+btn('at:left','','back','plain','Начать с курсора')+btn('at:right','','arrow','plain','Закончить на курсоре')+'<label>До <input id="right"></label></div></div></div>'+
 '<aside class="inspector"></aside></div>';
 e.canvas=$('#canvas');e.ctx=e.canvas.getContext('2d',{alpha:false});
 $('#safe').onchange=ev=>{e.safe=ev.target.value;draw()};
 $('#wave').onpointerdown=ev=>{
   pause();const r=e.r;let x=pos(ev,$('#wave'))[0];seek(r.start+x*(r.end-r.start))
 };
 $('#seek').oninput=ev=>{pause();seek(+ev.target.value)};
 for(const id of ['left','right'])$('#'+id).onchange=ev=>trim(id,numtime(ev.target.value));
 e.canvas.onpointerdown=grab;e.canvas.onpointermove=move;e.canvas.onpointerup=drop;e.canvas.onpointercancel=drop;
 e.canvas.onwheel=event=>{
   if(!layerKeys.includes(e.selected))return;event.preventDefault();
   const l=e.c[e.selected];if(!l.show)return;
   if(!e.wheel)mark();clearTimeout(e.wheel);e.wheel=setTimeout(()=>e.wheel=0,300);
   const ratio=Math.exp(-event.deltaY*.001),w=clamp(l.w*ratio,60,2160),h=clamp(l.h*ratio,35,3840);
   l.x+=(l.w-w)/2;l.y+=(l.h-h)/2;l.w=w;l.h=h;edited();renderInspector()
 };
 e.video.onseeked=()=>{if(editor===e)draw()};e.camera.onseeked=e.video.onseeked;
 layers();renderInspector();updateBar();await loadMedia(e,e.t)
}
function mediaURL(id,file){return 'media?id='+id+'&file='+file}
async function loadMedia(e,t,force=false){
 const c=e.c,tracks=[...new Set([c.gameTrack,c.micTrack])];
 const camera=c.cam.show?c.camSource:'';
 const key=[...tracks,camera,c.camOffset,force||e.forced].join('/');
 if(e.loaded&&key===e.key&&t>=e.min&&t<e.max){syncSound(e);if(t!==e.t)seek(t);draw();return}
 pause();const gen=++e.gen;e.busy=true;e.loaded=false;$('#loading').hidden=false;
 try{
  const [p,q]=await Promise.all([api('preview',{id:e.s.id,time:t,tracks,force:force||e.forced}),camera?api('preview',{id:camera,time:Math.max(0,t+c.camOffset),tracks:[]}):null]);
  if(e!==editor||gen!==e.gen)return;
  e.base=p.time;e.audioOffset=p.offset;e.camBase=q?.time||0;
  e.min=Math.max(p.offset,q&&q.video!=='original'?q.time-c.camOffset:0);
  e.max=Math.min(p.until,q&&q.video!=='original'?q.until-c.camOffset:Infinity);
  for(let a of e.audio){a.pause();a.removeAttribute('src')}e.audio=[];
  e.video.src=mediaURL(e.s.id,p.video);
  if(q)e.camera.src=mediaURL(camera,q.video);
  for(let file of p.audio)if(file!=='original')e.audio.push(new Audio(mediaURL(e.s.id,file)));
  const media=[e.video,...e.audio,...(q?[e.camera]:[])];
  await Promise.all(media.map(v=>new Promise((res,rej)=>{
    if(v.readyState>=1)return res();
    v.onloadedmetadata=res;v.onerror=()=>rej(Error('Ошибка воспроизведения видео или звука'))
  })));
  if(e!==editor||gen!==e.gen)return;
  e.busy=false;e.loaded=true;e.key=key;
  e.video.muted=!p.audio.includes('original');syncSound(e);seek(t);$('#loading').hidden=true
 }catch(ex){
  if(e!==editor||gen!==e.gen)return;
  if(!force){e.forced=true;return loadMedia(e,t,true)}
  $('#loading').textContent=ex.message;toast(ex.message)
 }
}
function syncSound(e){
 const c=e.c;
 const gain=(v,vol)=>{
    if(vol>100&&!v._node){
      if(!e.audioCtx)e.audioCtx=new AudioContext();
      v._node=e.audioCtx.createGain();e.audioCtx.createMediaElementSource(v).connect(v._node).connect(e.audioCtx.destination)
    }
    if(v._node){v.volume=1;v._node.gain.value=vol/100}else v.volume=vol/100
 };
 gain(e.video,c.gv);e.audio.forEach((v,i)=>gain(v,i?c.mv:c.gv))
}
function sync(e,hard=false){
 const follow=(v,t)=>{if(hard||Math.abs(v.currentTime-t)>.12)v.currentTime=clamp(t,0,v.duration||1e9)};
 for(const a of e.audio)follow(a,e.t-e.audioOffset);
 if(e.c.cam.show&&e.c.camSource)follow(e.camera,e.t+e.c.camOffset-e.camBase)
}
function seek(t){
 const e=editor;if(!e||!e.loaded)return;
 e.t=clamp(t,e.r.start,e.r.end);
 if(e.t<e.min||e.t>e.max){loadMedia(e,e.t);return}
 e.video.currentTime=Math.max(0,e.t-e.base);sync(e,true);updateBar();draw()
}
function updateBar(){
 const e=editor;if(!e)return;const r=e.r,s=$('#seek');
 s.min=r.start;s.max=r.end;s.value=e.t;
 s.style.setProperty('--pos',(e.t-r.start)/(r.end-r.start)*100+'%');
 $('#time').textContent=tc(e.t,true);
 const wave=$('#wave'),g=wave.getContext('2d'),X=t=>(t-r.start)*1000/(r.end-r.start);
 g.clearRect(0,0,1000,70);
 g.fillStyle='#748192';
 const samples=r.wave||[];
 for(let i=0;i<samples.length;i++){
   const h=clamp(60+samples[i],1,48);g.fillRect(X(e.original.start+i*.5),30-h/2,Math.max(1,X(r.start+.5)-2),h)
 }
 g.fillStyle='#9ecb79';for(const w of r.words)g.fillRect(X(w.s),57,Math.max(1,X(w.e)-X(w.s)-1),10);
 g.fillStyle='#ec885a99';for(const [a,b] of r.cuts||[])g.fillRect(X(a),0,X(b)-X(a),70);
 g.fillStyle='#bc92ff';for(const [t] of r.keys||[])g.fillRect(X(t)-5,0,10,15)
 g.fillStyle='#fff';g.fillRect(X(e.t),0,3,70);
 const info=timeline(r,e.c,e.t);$('#duration').textContent=info.duration.toFixed(1)+' с · '+e.c.fps+' FPS';
 for(const id of ['left','right'])if(document.activeElement!==$('#'+id))$('#'+id).value=tc(id==='left'?r.start:r.end,true)
}
function pause(){
 const e=editor;if(!e)return;cancelAnimationFrame(e.frame);
 for(const v of [e.video,e.camera,...e.audio])v.pause();
 $('#main [data-act="play"]').innerHTML=icon('play');e.until=null
}
async function play(until){
 const e=editor;if(!e.loaded)return;
 if(!e.video.paused){pause();return}
 if(e.t>=e.r.end-.04)seek(e.r.start);
 e.until=until||e.r.end;sync(e,true);if(e.audioCtx)await e.audioCtx.resume();
 const vids=[e.video,...e.audio];if(e.c.cam.show&&e.c.camSource)vids.push(e.camera);
 try{await Promise.all(vids.map(v=>v.play()))}catch(ex){pause();throw ex}
 $('#main [data-act="play"]').innerHTML=icon('pause');
 function tick(){
   if(e!==editor||!e.until)return;
   e.t=e.video.currentTime+e.base;
  if(e.t>=e.until||e.video.ended){const target=e.until;pause();seek(target);return}
   if(e.t>e.max-.2&&e.max<e.r.end-.1){loadMedia(e,e.max+.05).then(()=>play());return}
   for(let [a,b] of plans(e.r,e.c))if(e.t<a-.01){seek(a);break}else if(e.t<b)break;
   sync(e);draw();updateBar();e.frame=requestAnimationFrame(tick)
 }
 tick()
}
act.play=()=>play();act.sample=()=>{let e=editor;pause();seek(clamp(e.r.peak-2.5,e.r.start,e.r.end-5));return play(e.t+5)};
act.cutStart=()=>{editor.cutAt=editor.t;renderInspector()};
act.cutEnd=()=>{
 const e=editor,r=e.r,a=e.cutAt,b=e.t;
 if(a==null||b-a<.15||a-r.start<.15||r.end-b<.15||(r.cuts||[]).some(([x,y])=>a<y&&b>x))throw Error('Выберите непересекающийся интервал внутри клипа');
 mark();(r.cuts??=[]).push([a,b]);e.cutAt=null;edited();renderInspector()
};
act.resetCuts=()=>{mark();editor.r.cuts=[];editor.cutAt=null;edited();renderInspector()};
act.keyAdd=()=>{mark();const r=editor.r,t=+editor.t.toFixed(3);r.keys=[...(r.keys||[]).filter(k=>k[0]!==t),[t,clamp(+$('#keyScale').value,0,90)]].sort((a,b)=>a[0]-b[0]);edited();renderInspector()};
act.keyClear=()=>{mark();editor.r.keys=[];edited();renderInspector()};
act.fullscreen=()=>document.fullscreenElement?document.exitFullscreen():$('.stage').requestFullscreen();
act.full=()=>{editor.noGuides=!editor.noGuides;draw()};
act.applyAll=()=>{
 const c=copy(editor.c);
 db.prefs.design=c;db.prefs.analysis.game=c.gameTrack;db.prefs.analysis.mic=c.micTrack;
 persist('prefs');toast('Шаблон применён ко всем клипам без индивидуальных правок')
};
act.cover=()=>{
 const e=editor;pause();
 const r=e.r,snippet=r.words.filter(w=>w.s>=r.start&&w.s<r.end).map(w=>w.t).join(' ').slice(0,200);
 modal('Обложка и описание','<div class="coverbox"><canvas width="1080" height="1920" id="poster"></canvas><div><label>Заголовок<input id="headline" maxlength="64" value="'+esc(r.cat===3?'Момент из Dota 2':heading(r))+'"></label><label>Описание<textarea id="post">'+esc((snippet||r.reason)+'\n\n#Dota2 #Дота2')+'</textarea></label>'+btn('copyPost','Копировать текст','save')+'</div></div>',btn('saveCover','Скачать PNG','down','primary'));
 const paint=()=>{
 const g=$('#poster').getContext('2d'),c=copy(e.c);c.fade=0;c.title.show=false;
 composition(g,e.video,e.camera,e.t,r,c);
 g.font='900 70px "Segoe UI"';g.textAlign='center';g.fillStyle='#101317ee';
 const lines=[];let line='';
 for(let w of $('#headline').value.split(' ')){if(line&&g.measureText(line+' '+w).width>902){lines.push(line);line=''}line+=(line?' ':'')+w}
 lines.push(line);
 const y=520-lines.length*82;
 g.fillRect(44,y-76,992,lines.length*82+38);
 lines.forEach((v,i)=>{g.fillStyle=i===0?'#c1f87d':'white';g.fillText(v,540,y+i*82,910)})
 };
 $('#headline').oninput=paint;paint()
};
act.copyPost=async()=>{await navigator.clipboard.writeText($('#headline').value+'\\n\\n'+$('#post').value);$('#post').select()};
act.saveCover=()=>{
 const link=document.createElement('a');link.download='RUNA-'+Math.floor(editor.t)+'.png';link.href=$('#poster').toDataURL();link.click()
};
act.export=()=>{pause();return launch(copy(editor.r),copy(editor.c))};
act.exitEdit=()=>go(fromTest?'process':'clips');
function trim(id,t){
 const e=editor;if(!Number.isFinite(t))return;mark();pause();
 const r=e.r;
 if(id==='left')r.start=clamp(t,Math.max(0,e.original.start-45),r.end-.5);
 else r.end=clamp(t,r.start+.5,Math.min(e.s.duration,e.original.end+45));
 if(document.activeElement?.blur)document.activeElement.blur();
 seek(e.t);edited();renderInspector()
}
act.at=id=>trim(id,editor.t);
function draw(){
 const e=editor;if(!e||e.video.readyState<2)return;
 const g=e.ctx;
 composition(g,e.video,e.camera,e.t,e.r,e.c);
 g.save();g.scale(e.canvas.width/1080,e.canvas.width/1080);
 if(!e.noGuides){
   if(e.safe!=='none'){
    const [x,y,w,h]={tiktok:[65,160,804,1350],shorts:[52,148,848,1406],reels:[62,218,814,1290]}[e.safe];
    g.fillStyle='rgba(12,13,16,.47)';g.beginPath();g.rect(0,0,1080,1920);g.rect(x,y,w,h);g.fill('evenodd');
    g.strokeStyle='#ffcb73';g.lineWidth=3;g.setLineDash([17,14]);g.strokeRect(x,y,w,h);g.setLineDash([])
   }
   const l=e.c[e.selected];if(l?.show){
    g.strokeStyle='#c1f87d';g.lineWidth=4;g.strokeRect(l.x,l.y,l.w,l.h);g.fillStyle='#c1f87d';
    for(let x of [l.x,l.x+l.w])for(let y of [l.y,l.y+l.h])g.fillRect(clamp(x-14,0,1052),clamp(y-14,0,1892),28,28);
   }
   if(drag){
     g.strokeStyle='#e2fdd3';g.lineWidth=2;g.setLineDash([12,10]);
     g.beginPath();g.moveTo(540,0);g.lineTo(540,1920);g.moveTo(0,960);g.lineTo(1080,960);g.stroke()
   }
 }
 g.restore()
}
const pos=(ev,el)=>{const rect=el.getBoundingClientRect();return [(ev.clientX-rect.x)/rect.width,(ev.clientY-rect.y)/rect.height]};
function grab(ev){
 const e=editor;let [x,y]=pos(ev,e.canvas);x*=1080;y*=1920;
 let key=e.selected,l=e.c[key],corner;
 if(l?.show&&Math.min(Math.abs(l.x-x),Math.abs(l.x+l.w-x))<44&&Math.min(Math.abs(l.y-y),Math.abs(l.y+l.h-y))<44)corner=[x<l.x+l.w/2,y<l.y+l.h/2];
 else{
   key=layerKeys.slice().reverse().find(k=>{const p=e.c[k];return p.show&&x>=p.x&&x<=p.x+p.w&&y>=p.y&&y<=p.y+p.h});
   if(!key)return;
   l=e.c[key]
 }
 mark();e.noGuides=false;e.selected=key;drag={x,y,corner,l:copy(l)};e.canvas.setPointerCapture(ev.pointerId);layers();renderInspector();draw()
}
function move(ev){
 if(!drag)return;
 const e=editor,{l,corner}=drag,v=e.c[e.selected];
 let [x,y]=pos(ev,e.canvas),dx=x*1080-drag.x,dy=y*1920-drag.y;
 const snap=(n,arr)=>ev.altKey?n:(arr.find(k=>Math.abs(k-n)<18)??n);
 if(corner){
  v.w=clamp(snap(l.w+(corner[0]?-dx:dx),[1080,540]),60,2160);
  v.h=clamp(ev.shiftKey?l.h*v.w/l.w:snap(l.h+(corner[1]?-dy:dy),[1920,960]),35,3840);
  v.x=corner[0]?l.x+l.w-v.w:l.x;v.y=corner[1]?l.y+l.h-v.h:l.y
 }else{
  v.x=clamp(snap(l.x+dx,[0,540-v.w/2,1080-v.w]),35-v.w,1045);
  v.y=clamp(snap(l.y+dy,[0,960-v.h/2,1920-v.h]),35-v.h,1885)
 }
 for(let k of ['x','y','w','h']){let el=$('[data-key="'+e.selected+'.'+k+'"]');if(el)el.value=Math.round(v[k])}
 draw()
}
function drop(){if(drag){drag=null;edited();renderInspector()}}
function layers(){
 const e=editor;
 const tool=k=>'<div class="tool '+(e.selected===k?'on':'')+'">'+btn('layer:'+k,layerNames[k],k,'plain')+(layerKeys.includes(k)?btn('visible:'+k,'','eye','plain '+(e.c[k].show?'':'faint'),'Видимость'):'')+'</div>';
 $('#layers').innerHTML=layerKeys.map(tool).join('');$('#tools').innerHTML=['sound','star','down'].map(tool).join('')
}
act.layer=k=>{editor.selected=k;editor.noGuides=false;layers();renderInspector();draw()};
act.visible=k=>{mark();let e=editor;e.c[k].show=!e.c[k].show;e.selected=k;edited(true)};
const readK=(o,k)=>k.split('.').reduce((a,b)=>a[b],o);
function put(o,k,v){let a=k.split('.'),key=a.pop();a.reduce((b,c)=>b[c],o)[key]=v}
function ctrl(k,label,min,max,step=1,kind='range',choices=null){
 const val=readK(editor.c,k),t=' data-key="'+k+'"';
 let field=choices?'<select'+t+'>'+opt(choices,val)+'</select>':'<input type="'+kind+'"'+t+(kind==='checkbox'?(val?' checked':''):' value="'+esc(kind==='number'?Math.round(val*1000)/1000:val)+'"')+(min!=null?' min="'+min+'" max="'+max+'" step="'+step+'"':'')+'>';
 return '<div class="ctrl '+(kind==='number'?'compact':'')+'"><div class="row"><span>'+label+'</span>'+(kind==='range'&&!choices?'<output>'+val+'</output>':'')+btn('reset:'+k,'','reset','mini','Сбросить')+'</div>'+field+'</div>'
}
function setCamera(id){
 mark();const c=editor.c;c.camSource=id;c.cam.show=true;c.embedded=!id;
 c.cam.crop=id?[0,0,1,1]:[0,0,.26,.26];edited(true)
}
act.reset=k=>{
 const e=editor;mark();put(e.c,k,copy(readK(defaults,k)));edited(true)
};
act.cameraPreset=which=>{
 mark();const c=editor.c,l=c.cam;
 const [x,y,w,h]=({top:[0,0,1080,575],bottom:[0,1345,1080,575],corner:[650,120,380,313],over:[40,460,410,343]})[which];
 Object.assign(l,{show:true,x,y,w,h});
 if(which==='top'){Object.assign(c.game,{y:630,h:820});c.hud.y=560;c.belt.y=1510;c.title.y=1270}
 if(which==='bottom'){Object.assign(c.game,{y:210,h:790});c.hud.y=115;c.belt.y=1090;c.title.y=900}
 if(['corner','over'].includes(which)){for(let k of ['game','hud','belt','title'])Object.assign(c[k],{y:defaults[k].y,h:defaults[k].h})}
 edited(true)
};
function renderInspector(){
 const e=editor,k=e.selected,c=e.c,l=c[k];
 const R=(name,label,min,max,step=1)=>ctrl(k+'.'+name,label,min,max,step);
 const sel=(key,label,values)=>ctrl(key,label,null,null,1,'',values);
 const color=(key,label)=>ctrl(key,label,null,null,1,'color');
 let out='';
 if(layerKeys.includes(k)){
   out+=ctrl(k+'.show',k==='cam'?'С веб-камерой':'Показывать слой',null,null,1,'checkbox');
   if(k==='cam'){
    out+='<div class="pair">'+[['top','Сверху'],['bottom','Снизу'],['corner','В углу'],['over','Поверх игры']].map(([a,b])=>btn('cameraPreset:'+a,b)).join('')+'</div>';
    out+=sel('camSource','Источник',[['','Область записи'],...(db.cams||[]).map(x=>[x.id,x.name])])+btn('pick:cam','Отдельное видео','plus','wide');
    if(c.camSource)out+=ctrl('camOffset','Смещение камеры, с',-43200,43200,.01,'number');
    else out+=ctrl('embedded','Скрыть исходную область',null,null,1,'checkbox')+'<p>Выделите встроенную камеру. Её место в игре закроет тёмная маска.</p>'
   }
   if(k!=='title')out+=btn('crop','Выделить область','crop','wide')+sel(k+'.fit','Масштаб', [['contain','Вместить целиком'],['cover','Заполнить область']]);
   out+='<div class="pair">'+['x','y','w','h'].map((a,i)=>ctrl(k+'.'+a,['X','Y','Ширина','Высота'][i],i<2?-3840:30,3840,1,'number')).join('')+'</div>';
   if(k==='title'){
    out+=sel('title.mode','Появление',[['phrase','Фраза'],['word','По слову'],['build','Нарастание']])+ctrl('title.censor','Скрывать мат в тексте',null,null,1,'checkbox')+sel('title.font','Шрифт',['Arial Black','Segoe UI','Arial','Impact','Verdana','Georgia','Tahoma','Trebuchet MS','Consolas'])+R('size','Размер',24,154)+'<div class="trio">'+color('title.color','Текст')+color('title.active','Акцент')+color('title.line','Контур')+'</div>'+R('stroke','Обводка',0,20)+R('bounce','Bounce · %',0,48)+R('shift','Сдвиг, мс',-2000,2000,10)+'<h4>Тайминг · жёлтым отмечены сомнения</h4><div class="words">'+e.r.words.map((w,i)=>w.s>=e.r.start&&w.s<e.r.end?'<div class="word '+(w.p<.55?'uncertain':'')+'">'+btn('word:'+i,'','play','mini','Перейти')+'<input data-w="'+i+'" data-item="t" value="'+esc(w.t)+'"><input data-w="'+i+'" data-item="s" type="number" step=".01" value="'+w.s+'"><input data-w="'+i+'" data-item="e" type="number" step=".01" value="'+w.e+'"></div>':'').join('')+'</div>'+btn('addword','Слово у курсора','plus','wide')
   }else out+=R('opacity','Непрозрачность',0,100)+R('radius','Скругление',0,240)+R('border','Рамка',0,32)+color(k+'.line','Цвет рамки')
 }else if(k==='sound'){
   const tracks=e.s.audio.map((n,i)=>[i,(i+1)+' · '+n]);
   out=tracks.length?sel('gameTrack','Игра',tracks)+sel('micTrack','Микрофон',tracks)+ctrl('gv',c.gameTrack===c.micTrack?'Общая громкость, %':'Громкость игры, %',0,200)+(c.gameTrack!==c.micTrack?ctrl('mv','Громкость голоса, %',0,200):'<p>Одна дорожка. Раздельная регулировка доступна при разных источниках.</p>'):'<p>В записи нет аудио.</p>'
 }else if(k==='star'){
   out='<h4>Монтаж по курсору</h4><div class="pair">'+btn('cutStart',e.cutAt==null?'Отметить от':tc(e.cutAt,true))+btn('cutEnd','Вырезать до')+'</div>'+btn('resetCuts','Вернуть все отрезки','reset','wide')+'<p>Красным отмечены вырезы. Клик по шкале перемещает курсор.</p><div class="line"><input id="keyScale" type="number" min="0" max="90" value="15">'+btn('keyAdd','Зум, %','plus')+'</div><p>'+(e.r.keys||[]).map(([t,v])=>tc(t,true)+' · '+v+'%').join(' / ')+'</p>'+btn('keyClear','Убрать ключи зума','reset','wide')+ctrl('tracking','Слежение за HP, %',0,100)+'<p>Для новых хайлайтов в режиме «Заполнить область». Возможен переход к союзнику.</p>'+ctrl('zoom','Зум в момент события, %',0,38)+ctrl('fade','Затемнение на стыках, с',0,1,.05)+ctrl('trim','Удаление пауз, %',0,100)+'<p>Только тихие паузы в разборах, без активных сцен. В юморе и хайлайтах паузы сохраняются.</p>'+ctrl('blur','Размытие фона',0,90)+ctrl('dim','Затемнение фона',0,100)
 }else{
   out=sel('width','Размер',[[1080,'1080 × 1920'],[720,'720 × 1280'],[540,'540 × 960']])+sel('fps','FPS',[24,25,30,50,60])+sel('quality','Качество',[[10,'Компактное'],[18,'Высокое'],[32,'Максимум']])+btn('pick:out','Папка экспорта','records','wide')+'<p>'+esc(db.exportPath)+'</p>'
 }
 $('.inspector').innerHTML=presetButtons()+'<div class="row"><h2>'+layerNames[k]+'</h2>'+btn('resetLayer','','reset','plain','Сбросить раздел')+'</div>'+out;
 presetEvents();
 $$('[data-key]').forEach(x=>{
   x.onfocus=()=>{x.dataset.began=''};
   x.oninput=()=>{
     const key=x.dataset.key;
     if(key==='camSource'){setCamera(x.value);return}
     if(!x.dataset.began){mark();x.dataset.began='yes'}
     let v=x.type==='checkbox'?x.checked:x.value;
     if(typeof readK(c,key)==='number'){if(x.value==='')return;v=+v;if(x.min)v=Math.max(+x.min,v);if(x.max)v=Math.min(+x.max,v)}
     put(c,key,v);
     if(x.type==='range')x.parentElement.querySelector('output').value=v;
     if(['gv','mv'].includes(key))syncSound(e);edited()
   };
   x.onchange=()=>{x.dataset.began='';if(x.dataset.key==='camSource')return;
     if(x.type==='checkbox'||x.tagName==='SELECT'||x.dataset.key==='camOffset')edited(true);
     if(x.type==='number')x.value=readK(c,x.dataset.key)
   }
 });
 $$('[data-w]').forEach(x=>{
    x.onfocus=()=>mark();
    x.oninput=()=>{const w=e.r.words[x.dataset.w],key=x.dataset.item;
      if(key==='t')w.t=x.value;
      else if(x.value!=='')w[key]=key==='s'?clamp(+x.value,0,w.e-.01):clamp(+x.value,w.s+.01,e.s.duration);
      edited()
    };
    x.onchange=()=>{if(x.dataset.item!=='t'){e.r.words.sort((a,b)=>a.s-b.s);renderInspector()}}
 })
}
act.resetLayer=()=>{
 mark();const e=editor,k=e.selected;
 const keys={sound:['gameTrack','micTrack','gv','mv'],star:['tracking','zoom','fade','trim','blur','dim'],down:['fps','quality','width'],cam:['cam','camSource','embedded','camOffset']}[k]||[k];
 for(const key of keys)e.c[key]=copy(defaults[key]);edited(true)
};
act.word=i=>{pause();seek(editor.r.words[i].s+.02)};
act.addword=()=>{mark();let e=editor;e.r.words.push({s:+e.t.toFixed(2),e:+(e.t+.35).toFixed(2),t:'Слово',p:1});e.r.words.sort((a,b)=>a.s-b.s);edited();renderInspector()};
act.crop=()=>{
 const e=editor;pause();const p=e.c[e.selected];
 const media=e.selected==='cam'&&e.c.camSource?e.camera:e.video;
 if(media.readyState<2){
  if(!e.loaded&&!e.busy)throw Error('Кадр недоступен');
  media.addEventListener('loadeddata',()=>{if(editor===e&&!dialog.open)act.crop()},{once:true});return
 }
 const [w,h]=imageSize(media);let rect=copy(p.crop);
 modal('Область источника','<p>Обведите мышью нужную часть исходного кадра.</p><canvas id="crop" width="'+w+'" height="'+h+'"></canvas>',btn('whole','Весь кадр')+btn('accept','Применить','ok','primary'));
 const el=$('#crop'),g=el.getContext('2d');
 function show(){
  g.drawImage(media,0,0,w,h);g.fillStyle='#07090ac5';
  const [x,y,a,b]=rect.map((v,i)=>v*(i%2?h:w));g.beginPath();g.rect(0,0,w,h);g.rect(x,y,a,b);g.fill('evenodd');g.strokeStyle='#c1f87d';g.lineWidth=w/340;g.strokeRect(x,y,a,b)
 }
 show();el.onpointerdown=ev=>{cropDrag=pos(ev,el);el.setPointerCapture(ev.pointerId)};
 el.onpointermove=ev=>{
  if(!cropDrag)return;const [x,y]=pos(ev,el).map(v=>clamp(v,0,1)),[a,b]=cropDrag;
  rect=[Math.min(x,a),Math.min(y,b),Math.abs(a-x),Math.abs(b-y)];show()
 };
 el.onpointerup=()=>cropDrag=null;
 act.whole=()=>{rect=[0,0,1,1];show()};
 act.accept=()=>{if(rect[2]<.01||rect[3]<.01)throw Error('Область слишком мала');mark();p.crop=rect;if(e.selected==='cam'&&!e.c.camSource)e.c.embedded=rect[2]*rect[3]<.8;dialog.close();edited();draw()}
};
document.addEventListener('keydown',ev=>{
 if(!editor||dialog.open||['INPUT','SELECT','TEXTAREA'].includes(ev.target.tagName))return;
 if(ev.code==='Space'){ev.preventDefault();play()}
 if(ev.ctrlKey&&ev.code==='KeyZ'){ev.preventDefault();act.undo()}
 if(ev.ctrlKey&&ev.code==='KeyY'){ev.preventDefault();act.redo()}
 if(ev.key==='ArrowRight'||ev.key==='ArrowLeft'){ev.preventDefault();pause();seek(editor.t+(ev.key==='ArrowRight'?1:-1)*(ev.shiftKey?1:1/editor.c.fps))}
});

