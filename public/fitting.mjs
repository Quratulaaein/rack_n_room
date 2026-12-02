import {defaults,normalizePose,boundedSize,poseAt,setMark,mediaType,cutoutPath,drawFrame} from './fitting-core.mjs';
const el=id=>document.getElementById(id),canvas=el('canvas'),ctx=canvas.getContext('2d');
const sampleScenes={wear:'./fitting-assets/fitting-person.jpg',room:'./fitting-assets/fitting-room.jpg'};
let catalog=[],runtime={},mode='wear',item=null,scene=null,cutout=null,sceneURL='',cutoutURL='',sceneKind='',usingSample=false;
let pose={...defaults.wear},marks=[],drag=null,sceneVersion=0,productVersion=0,animation=0,aiVersion=0,busy=false;
const status=s=>{el('fitStatus').textContent=s;};
const read=async url=>{const r=await fetch(url,{cache:'no-store'});if(!r.ok)throw Error('The catalogue could not be loaded.');return r.json();};
const video=()=>sceneKind==='video'?scene:null;
function syncPose(){el('size').value=Math.round(pose.width*100);el('sizeOut').value=el('size').value+'%';el('angle').value=Math.round(pose.angle);el('angleOut').value=el('angle').value+'°';}
function paint(){if(!scene){ctx.clearRect(0,0,canvas.width,canvas.height);return;}if(video()&&scene.readyState<2)return;drawFrame(ctx,scene,cutout,pose,canvas.width,canvas.height);}
function frame(){const v=video();if(!v)return;if(marks.length)pose=poseAt(marks,v.currentTime,pose);syncPose();paint();el('time').value=v.currentTime;el('clock').value=v.currentTime.toFixed(1)+' s';}
function loop(){frame();if(video()&&!scene.paused&&!scene.ended)animation=requestAnimationFrame(loop);}
function stop(){cancelAnimationFrame(animation);if(video()&&!scene.paused)scene.pause();el('play').textContent='Play';}
function clearMarks(){marks=[];el('markCount').textContent='0 positions';el('clearMarks').disabled=true;}
function invalidateAI(){aiVersion++;busy=false;el('aiStatus').textContent='';el('aiResult').hidden=true;el('rendered').removeAttribute('src');el('saveAI').removeAttribute('href');el('consent').checked=false;buttons();}
function buttons(){
  const ready=!!(cutout&&scene);el('save').disabled=!ready;el('size').disabled=!cutout;el('angle').disabled=!cutout;
  el('ai').hidden=!(runtime.tryOnEnabled&&mode==='wear');el('accessWrap').hidden=!runtime.tryOnCodeRequired;el('generate').disabled=!ready||!el('consent').checked||busy;
}
function loadImage(src){return new Promise((resolve,reject)=>{const img=new Image();img.onload=()=>resolve(img);img.onerror=()=>reject(Error('This image could not be decoded. Try a PNG or JPEG.'));img.src=src;});}
function loadVideo(src){return new Promise((resolve,reject)=>{const v=document.createElement('video');v.muted=true;v.playsInline=true;v.preload='auto';
  const end=()=>{v.onloadeddata=null;v.onerror=null;};v.onloadeddata=()=>{end();if(!Number.isFinite(v.duration)||v.duration<=0){v.removeAttribute('src');v.load();reject(Error('This video has no seekable duration. Try an MP4 recording.'));}else resolve(v);};
  v.onerror=()=>{end();reject(Error('This browser could not decode the video. Try an MP4 (H.264) or WebM.'));};v.src=src;});}
function disposeScene(){stop();if(video()){scene.onseeked=scene.onended=scene.onpause=null;scene.removeAttribute('src');scene.load();}
  if(sceneURL)URL.revokeObjectURL(sceneURL);sceneURL='';scene=null;sceneKind='';}
function initialPose(){return {...(usingSample&&item?.preview?.placement?item.preview.placement:defaults[mode])};}
async function changeScene(file=null){
  const version=++sceneVersion;let url='';let next=null;
  try{const kind=file?mediaType(file):'image';if(file)url=URL.createObjectURL(file);
    next=kind==='video'?await loadVideo(url):await loadImage(url||sampleScenes[mode]);if(version!==sceneVersion){if(next.tagName==='VIDEO'){next.removeAttribute('src');next.load();}return;}
    const size=boundedSize(next.videoWidth||next.naturalWidth,next.videoHeight||next.naturalHeight);
    disposeScene();scene=next;sceneKind=kind;sceneURL=url;url='';usingSample=!file;canvas.width=size.width;canvas.height=size.height;
    invalidateAI();clearMarks();pose=initialPose();syncPose();el('timeline').hidden=kind!=='video';el('sourceLabel').textContent=file?(kind==='video'?'Your video':'Your photo'):'Sample scene';
    if(kind==='video'){el('time').max=scene.duration;el('time').value='0';el('clock').value='0.0 s';scene.onseeked=frame;scene.onended=()=>{stop();frame();};scene.onpause=()=>{el('play').textContent='Play';};}
    paint();buttons();status(file?'Media opened in this tab.':'');
  }catch(e){if(version===sceneVersion)status(e.message);}finally{if(url)URL.revokeObjectURL(url);}
}
async function changeCutout(src,file=null){
  const version=++productVersion;let url='';
  try{if(file){mediaType(file,'cutout');url=URL.createObjectURL(file);}
    const image=src||url?await loadImage(url||src):null;if(version!==productVersion)return;
    if(cutoutURL)URL.revokeObjectURL(cutoutURL);cutout=image;cutoutURL=url;url='';
    invalidateAI();stop();clearMarks();pose=initialPose();syncPose();paint();buttons();
    if(file){el('variantText').textContent='Your product image · '+file.name;status('Your product image is ready to position.');}
    if(!image)status('Choose a product image to preview this item. A transparent cutout works best.');
  }catch(e){if(version===productVersion)status(e.message);}finally{if(url)URL.revokeObjectURL(url);}
}
function configureItem(id){
  item=catalog.find(x=>x.id===id)||null;
  el('studiotitle').textContent=item?.title||'Your product';el('variantText').textContent=item?.variant||'Use a product photo you have permission to preview.';
  const cmp=el('compareProduct');cmp.hidden=!item;if(item)cmp.href='./index.html?product='+encodeURIComponent(item.id);
  // Clear the outgoing product immediately so a retailer image cannot be mislabelled while loading.
  if(cutoutURL){URL.revokeObjectURL(cutoutURL);cutoutURL='';}cutout=null;invalidateAI();stop();clearMarks();paint();
  return changeCutout(cutoutPath(item?.preview?.asset));
}
function switchMode(next,requested=null){
  mode=next;status('');el('wear').setAttribute('aria-pressed',String(mode==='wear'));el('room').setAttribute('aria-pressed',String(mode==='room'));
  const select=el('product');select.replaceChildren();
  const options=catalog.filter(p=>p.preview?.kind===mode&&cutoutPath(p.preview?.asset));
  if(requested&&!options.some(p=>p.id===requested.id))options.unshift(requested);
  for(const p of options)select.add(new Option(p.title+' · '+p.variant,p.id));
  select.add(new Option('My own product image',''));select.value=requested?.id||options[0]?.id||'';
  ++sceneVersion;disposeScene();usingSample=true;el('sourceLabel').textContent='Sample scene';el('timeline').hidden=true;el('sceneFile').value=el('cutfile').value='';
  configureItem(select.value);changeScene();
}
function edit(p){stop();pose=normalizePose(p);syncPose();paint();}
function pointer(ev){const r=canvas.getBoundingClientRect();return {x:(ev.clientX-r.left)/r.width,y:(ev.clientY-r.top)/r.height};}
canvas.addEventListener('pointerdown',ev=>{if(!cutout||!scene||ev.button!==0)return;stop();const p=pointer(ev);drag={id:ev.pointerId,dx:p.x-pose.x,dy:p.y-pose.y};canvas.setPointerCapture(ev.pointerId);canvas.focus();});
canvas.addEventListener('pointermove',ev=>{if(!drag||drag.id!==ev.pointerId)return;const p=pointer(ev);edit({...pose,x:p.x-drag.dx,y:p.y-drag.dy});});
for(const event of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(event,()=>{drag=null;});
canvas.addEventListener('keydown',ev=>{const step=ev.shiftKey ? .025 : .005;const m={ArrowLeft:[-step,0],ArrowRight:[step,0],ArrowUp:[0,-step],ArrowDown:[0,step]}[ev.key];if(m&&cutout){ev.preventDefault();edit({...pose,x:pose.x+m[0],y:pose.y+m[1]});}});
el('size').oninput=()=>edit({...pose,width:Number(el('size').value)/100});el('angle').oninput=()=>edit({...pose,angle:Number(el('angle').value)});
el('reset').onclick=()=>edit(initialPose());el('sample').onclick=()=>{el('sceneFile').value='';changeScene();};
el('sceneFile').onchange=e=>{if(e.target.files[0])changeScene(e.target.files[0]);e.target.value='';};
el('cutfile').onchange=e=>{if(e.target.files[0])changeCutout('',e.target.files[0]);e.target.value='';};
el('product').onchange=e=>{status('');configureItem(e.target.value);};
el('wear').onclick=()=>{if(mode!=='wear')switchMode('wear');};el('room').onclick=()=>{if(mode!=='room')switchMode('room');};
el('play').onclick=async()=>{const v=video();if(!v)return;if(!v.paused){stop();return;}
  try{if(v.ended)v.currentTime=0;await v.play();if(video()!==v)return;el('play').textContent='Pause';loop();}catch{status('This browser could not play the video. Try a different format.');}};
el('time').oninput=()=>{const v=video();if(v){stop();v.currentTime=Number(el('time').value);el('clock').value=v.currentTime.toFixed(1)+' s';}};
el('markpos').onclick=()=>{const v=video();if(!v||!cutout)return;stop();try{marks=setMark(marks,v.currentTime,pose);el('markCount').textContent=marks.length+' position'+(marks.length===1?'':'s');el('clearMarks').disabled=false;status('Placement saved at '+v.currentTime.toFixed(1)+' s.');}catch(e){status(e.message);}};
el('clearMarks').onclick=()=>{clearMarks();status('Video positions cleared.');};
el('save').onclick=()=>{if(!scene||!cutout)return;if(video()?.seeking){status('Let the selected frame finish loading, then save.');return;}stop();paint();canvas.toBlob(blob=>{if(!blob){status('Could not save the preview.');return;}const url=URL.createObjectURL(blob),a=document.createElement('a');a.href=url;a.download='Rack-n-Room-'+mode+'-preview.png';document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);},'image/png');};
function still(source,w,h){const size=boundedSize(w,h,1024),c=document.createElement('canvas');c.width=size.width;c.height=size.height;const cx=c.getContext('2d');cx.fillStyle='white';cx.fillRect(0,0,c.width,c.height);cx.drawImage(source,0,0,c.width,c.height);return c.toDataURL('image/jpeg',0.86);}
el('consent').onchange=buttons;
el('generate').onclick=async()=>{
  if(runtime.tryOnCodeRequired&&!el('accessCode').value.trim()){el('aiStatus').textContent='Enter the access code from the demo operator.';return;}
  if(!runtime.tryOnEnabled||mode!=='wear'||!scene||!cutout||!el('consent').checked||busy)return;
  stop();const run=++aiVersion;busy=true;buttons();el('aiResult').hidden=true;el('aiStatus').textContent='Generating a still garment preview…';
  try{
    const person=still(scene,scene.videoWidth||scene.naturalWidth,scene.videoHeight||scene.naturalHeight),garment=still(cutout,cutout.naturalWidth,cutout.naturalHeight);
    const r=await fetch('/api/try-on',{method:'POST',headers:{'Content-Type':'application/json',...(runtime.tryOnCodeRequired?{'X-Tryon-Code':el('accessCode').value.trim()}:{})},body:JSON.stringify({person,garment,consent:true})});const job=await r.json();if(!r.ok)throw Error(job.error||'Could not start the try-on.');
    for(let i=0;i<90;i++){
      await new Promise(done=>setTimeout(done,2000));if(run!==aiVersion)return;
      let data;try{data=await read('/api/try-on/'+encodeURIComponent(job.id));}catch{if(i<89)continue;throw Error('Could not retrieve the generated try-on.');}if(run!==aiVersion)return;
      if(data.state==='failed')throw Error('The provider could not generate this try-on. Try a clear front-facing photo and a flat product image.');
      if(data.state==='completed'){el('rendered').src=data.image;el('saveAI').href=data.image;el('aiResult').hidden=false;el('aiStatus').textContent='Your generated still is ready.';return;}
    }throw Error('The provider has not finished within three minutes. Try again later.');
  }catch(e){if(run===aiVersion)el('aiStatus').textContent=e.message;}finally{if(run===aiVersion){busy=false;buttons();}}
};
async function init(){
  try{runtime=await read('./runtime.json');const c=await read(runtime.server?'/api/catalog':'./catalog.json');catalog=c.products||[];}
  catch{status('The catalogue is unavailable. You can still preview your own product image.');}
  const q=new URLSearchParams(location.search),requested=catalog.find(p=>p.id===q.get('product'));
  switchMode(requested?.preview?.kind||(q.get('mode')==='room'?'room':'wear'),requested);buttons();
}
init();
