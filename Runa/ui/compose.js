'use strict';
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x)), copy=o=>structuredClone(o);
const layer=(x,y,w,h,crop,fit='cover',show=true)=>({x,y,w,h,crop,fit,show,opacity:100,radius:0,border:0,line:'#c1f87d'});
const defaults={
 game:layer(0,477,1080,760,[0,0,1,1],'contain'),
 hud:layer(34,331,1012,100,[.275,0,.45,.042],'contain'),
 belt:layer(35,1410,1010,190,[.23,.84,.54,.16],'contain'),
 cam:{...layer(80,90,920,490,[0,0,.26,.26],'cover',false),radius:30,border:4},
 embedded:false,camSource:'',camOffset:0,
 title:{mode:'phrase',censor:false,show:true,x:68,y:1180,w:838,h:170,size:72,font:'Arial Black',color:'#ffffff',active:'#c1f87d',stroke:9,line:'#101216',bounce:17,shift:0},
 tracking:72,zoom:7,fade:.18,trim:50,blur:36,dim:55,gameTrack:0,micTrack:0,gv:100,mv:100,width:1080,fps:60,quality:18
};
function factory(){
 const full=copy(defaults),focus=copy(defaults),story=copy(defaults);
 Object.assign(focus.game,{y:325,h:867,fit:'cover',crop:[0,.052,1,.781]});
 Object.assign(focus.hud,{y:205});
 focus.title.y=1200;focus.zoom=10;
 Object.assign(story.game,{y:528,h:890,fit:'cover'});
 Object.assign(story.title,{y:252,h:215,size:93,font:'Impact',active:'#ffe985'});
 story.hud.show=false;story.zoom=3;story.trim=85;
 return {'Весь кадр':full,'Ближе к бою':focus,'Крупные субтитры':story}
}
const layerKeys=['game','hud','belt','cam','title'];
function plans(r,c){
 let p=r.start,out=[];
 if(c.trim>0&&r.cat===1)for(let [l,h] of r.quiet){
    const keep=1.5-c.trim*.009;
    if(h-l<keep+.73||l<=p||h>=r.end||l<r.peak&&r.peak<h)continue;
    out.push([p,l+keep*.5]);p=h-keep*.5;
 }
 out.push([p,r.end]);
 for(const [a,b] of r.cuts||[]){
  out=out.flatMap(([l,h])=>[[l,Math.min(h,a)],[Math.max(b,l),h]]).filter(([l,h])=>h-l>=.12)
 }
 return out.length?out:[[r.start,r.end]];
}
function timeline(r,c,t){
 const sections=plans(r,c);let duration=0,pos=0;
 for(let [a,b] of sections){pos+=clamp(t-a,0,b-a);duration+=b-a}
 return {sections,duration,pos};
}
function phrase(words){
 let out=[],g=[];
 for(let w of words){
    if(!w.t.trim())continue;
    const prev=g.at(-1);
    if(prev&&(w.s-prev.e>.52||g.length>=4||g.map(x=>x.t).join(' ').length+w.t.length>21||/[!?…]$/.test(prev.t))){out.push(g);g=[]}
    g.push(w)
 }
 if(g.length)out.push(g);
 return out
}
function drawText(ctx,u,t,words){
 let group=phrase(words).find(q=>t>=q[0].s&&t<q.at(-1).e+.09);
 if(!group)return;
 if(u.mode==='build')group=group.filter(w=>w.s<=t);
 if(u.mode==='word')group=group.filter(w=>w.s<=t).slice(-1);
 if(u.censor)group=group.map(w=>({...w,t:w.t.replace(/(^|[^а-яё])(бля[дт]|хуй|хуя|еба|пизд|нахуй|сука)[а-яё]*/gi,(_,p)=>p+'***')}));

 ctx.save();
 ctx.font='900 '+u.size+'px "'+u.font+'", Arial, sans-serif';
 ctx.textBaseline='middle';ctx.textAlign='center';ctx.lineJoin='round';
 const widths=group.map(x=>ctx.measureText(x.t).width);
 const gap=u.size*.26,total=widths.reduce((a,b)=>a+b)+gap*(widths.length-1);
 const scale=Math.min(1,u.w/(total+u.stroke*2),u.h/(u.size*1.35));
 ctx.translate(u.x+u.w/2,u.y+u.h/2);ctx.scale(scale,scale);
 let x=-total/2;
 group.forEach((w,i)=>{
    const d=t-w.s,active=t>=w.s&&t<(group[i+1]?.s??w.e+.09);
    const jump=u.bounce/100*(d>=0&&d<.3?Math.sin(d/.3*Math.PI)*Math.exp(-3*d):0);
    ctx.save();ctx.translate(x+widths[i]/2,-jump*u.size*.74);ctx.scale(1+jump,1+jump);
    ctx.strokeStyle=u.line;ctx.lineWidth=u.stroke*2;
    if(u.stroke)ctx.strokeText(w.t,0,0);
    ctx.fillStyle=active?u.active:u.color;ctx.fillText(w.t,0,0);ctx.restore();
    x+=widths[i]+gap
 });
 ctx.restore()
}
const scratch=document.createElement('canvas');scratch.width=108;scratch.height=192;
function imageSize(s){return [s.videoWidth||s.displayWidth||s.naturalWidth,s.videoHeight||s.displayHeight||s.naturalHeight]}
function drawLayer(ctx,img,l,c,z=1,focus=[.5,.5],camera=false){
 if(!l.show||!img)return;
 const [iw,ih]=imageSize(img);if(!iw)return;
 let [ax,ay,aw,ah]=l.crop;
 let {x,y,w,h}=l;
 let scale=(l.fit==='cover'?Math.max:Math.min)(w/(aw*iw),h/(ah*ih))*z;
 let W=aw*iw*scale,H=ah*ih*scale;
 const position=(span,len,center)=>len<=span?(span-len)/2:clamp(span/2-len*center,span-len,0);
 let X=x+position(w,W,focus[0]),Y=y+position(h,H,focus[1]);
 let rect=[Math.max(x,X),Math.max(y,Y),Math.min(w,W),Math.min(h,H)];
 ctx.save();ctx.globalAlpha=l.opacity/100;ctx.beginPath();
 ctx.roundRect(...rect,l.radius);ctx.clip();
 ctx.drawImage(img,ax*iw,ay*ih,aw*iw,ah*ih,X,Y,W,H);
 if(c.embedded&&!camera){
   const [u,v,p,q]=c.cam.crop;
   ctx.fillStyle='#111418';ctx.fillRect(X+(u-ax)*iw*scale-1,Y+(v-ay)*ih*scale-1,p*iw*scale+2,q*ih*scale+2)
 }
 if(l.border){ctx.strokeStyle=l.line;ctx.lineWidth=l.border*2;ctx.stroke()}
 ctx.restore()
}
function composition(ctx,src,cam,t,r,c){
 const scale=ctx.canvas.width/1080;
 ctx.save();ctx.setTransform(scale,0,0,scale,0,0);
 ctx.fillStyle='#0c1012';ctx.fillRect(0,0,1080,1920);
 if(!imageSize(src)[0]){ctx.restore();return}
 if(c.blur>0){
    const g=scratch.getContext('2d');g.fillStyle='#101216';g.fillRect(0,0,108,192);
    g.save();g.scale(.1,.1);drawLayer(g,src,layer(0,0,1080,1920,[0,0,1,1]),c);g.restore();
    ctx.save();ctx.filter='blur('+(c.blur*scale)+'px)';ctx.drawImage(scratch,-120,-176,1320,2272);ctx.restore();
    ctx.fillStyle='rgba(5,8,14,'+c.dim/100+')';ctx.fillRect(0,0,1080,1920);
 }
 const dt=t-r.peak;
 let zoom=1+c.zoom/100*Math.exp(-dt*dt/1.05);
 const keys=r.keys||[];
 if(keys.length){
  const next=keys.find(k=>k[0]>=t)||keys.at(-1),prev=keys.findLast(k=>k[0]<=t)||keys[0];
  zoom=1+(prev[1]+(next[1]-prev[1])*clamp((t-prev[0])/(next[0]-prev[0]||1),0,1))/100
 }
 const f=(r.focus||[.5,.5]).map(x=>.5+(x-.5)*Math.min(1,(zoom-1)*8));
 if(c.tracking&&r.track?.length&&c.game.fit==='cover'){
    let u=clamp((t-r.track[0][0])*4,0,r.track.length-1),i=Math.floor(u);
    const a=r.track[i],b=r.track[Math.min(i+1,r.track.length-1)];
    for(let k=0;k<2;k++){
      const target=(a[k+1]+(b[k+1]-a[k+1])*(u-i)-c.game.crop[k])/c.game.crop[k+2];
      f[k]+=(clamp(target,.19,.81)-f[k])*c.tracking/100
    }
 }
 drawLayer(ctx,src,c.game,c,zoom,f);
 drawLayer(ctx,src,c.hud,c);
 drawLayer(ctx,src,c.belt,c);
 if(c.cam.show)drawLayer(ctx,c.camSource?cam:src,c.cam,c,1,[.5,.5],true);
 if(c.title.show)drawText(ctx,c.title,t-c.title.shift/1000,r.words);
 if(c.fade>0){
    let edge=Math.min(t-r.start,r.end-t);
    for(const [a,b] of plans(r,c))if(t>=a&&t<=b)edge=Math.min(edge,a!==r.start?(t-a)*3:99,b!==r.end?(b-t)*3:99);
    ctx.globalAlpha=clamp(1-edge/c.fade,0,1);ctx.fillStyle='#050608';ctx.fillRect(0,0,1080,1920)
 }
 ctx.restore()
}
async function encodeClip(r,c,wsport,onFinish){
 const width=+c.width,height=width*16/9,fps=+c.fps;
 const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
 const ctx=canvas.getContext('2d',{alpha:false});
 const config={codec:'avc1.64002a',width,height,framerate:fps,bitrate:Math.round(c.quality*1e6*width/1080*Math.sqrt(fps/60)),avc:{format:'annexb'},latencyMode:'realtime'};
 if(!window.VideoEncoder||!(await VideoEncoder.isConfigSupported(config)).supported)throw Error('Для H.264 запустите RUNA в актуальном Edge или Chrome.');
 let sections=plans(r,c),idx=0,frame=0,info,pics=[],error;
 const socket=new WebSocket('ws://127.0.0.1:'+wsport+'/'+location.pathname.split('/')[1]);
 socket.binaryType='arraybuffer';
 const encoder=new VideoEncoder({output:chunk=>{if(socket.readyState===1){const data=new Uint8Array(chunk.byteLength);chunk.copyTo(data);socket.send(data)}},error:e=>{error=e; if(socket.readyState===1)socket.send(e.message)}});
 encoder.configure(config);
 return new Promise((resolve,reject)=>{
  socket.onopen=()=>socket.send(JSON.stringify({id:r.source,cam:c.cam.show?c.camSource:'',spans:sections,cfg:{...c,game:c.gameTrack,mic:c.micTrack}}));
  socket.onclose=()=>{if(encoder.state!=='closed')encoder.close();reject(error||Error('Соединение с рендером закрыто'))};
  socket.onmessage=async({data})=>{
    try{
      if(error)throw error;
      if(data==='flush'){await encoder.flush();socket.send('ok');return}
      if(typeof data==='string'){
       const msg=JSON.parse(data);
       if(msg.error)throw Error(msg.error);
       if(msg.path){resolve(msg.path);socket.close();return}
       info=msg;return
      }
      const [codedWidth,codedHeight]=info.sizes[pics.length];
      pics.push(new VideoFrame(data,{format:'I420',codedWidth,codedHeight,timestamp:Math.round(frame*1e6/fps),colorSpace:{matrix:'bt709',primaries:'bt709',transfer:'bt709',fullRange:false}}));
      if(pics.length<info.sizes.length)return;
      let time=frame/fps;
      for(let [a,b] of sections){if(time<b-a){time+=a;break}time-=b-a}
      composition(ctx,pics[0],pics[1],time,r,c);
      pics.forEach(v=>v.close());pics=[];
      const vf=new VideoFrame(canvas,{timestamp:Math.round(frame*1e6/fps),duration:Math.round(1e6/fps)});
      encoder.encode(vf,{keyFrame:frame%(fps*2)===0});vf.close();
      frame++;if(encoder.encodeQueueSize>8)await encoder.flush();
      socket.send('ok')
    }catch(e){error=e;reject(e);if(socket.readyState===1)socket.send(e.message);socket.close()}
  }
 })
}

