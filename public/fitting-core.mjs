// Placement is normalized to the full source frame so preview and export share the same geometry.
export const clamp=(v,min,max)=>Math.min(max,Math.max(min,v));
export const defaults={wear:{x:0.5,y:0.56,width:0.48,angle:0},room:{x:0.57,y:0.67,width:0.37,angle:0}};
export function normalizePose(p){
  return {x:clamp(p.x,0,1),y:clamp(p.y,0,1),width:clamp(p.width,0.05,1.65),angle:clamp(p.angle,-180,180)};
}
export function boundedSize(w,h,max=1440){
  if(!Number.isFinite(w)||!Number.isFinite(h)||w<1||h<1)throw Error('This file has no readable frame.');
  const scale=Math.min(1,max/Math.max(w,h));return {width:Math.max(1,Math.round(w*scale)),height:Math.max(1,Math.round(h*scale))};
}
export function setMark(marks,time,pose) {
  const rest=marks.filter(m=>Math.abs(m.time-time)>0.05);
  if(rest.length>=30)throw Error('You can mark up to 30 positions in one video.');
  return [...rest,{time,...normalizePose(pose)}].sort((a,b)=>a.time-b.time);
}
export function poseAt(marks,time,fallback) {
  if(!marks.length)return {...fallback};
  const next=marks.findIndex(m=>m.time>=time);
  if(next===0||next===-1){const {time:_,...p}=marks[next===0?0:marks.length-1];return p;}
  const a=marks[next-1],b=marks[next],t=(time-a.time)/(b.time-a.time),mix=(v,w)=>v+(w-v)*t;
  const shortAngle=((b.angle-a.angle+540)%360)-180;
  let angle=(a.angle+shortAngle*t+540)%360-180;
  return {x:mix(a.x,b.x),y:mix(a.y,b.y),width:mix(a.width,b.width),angle};
}
export function mediaType(file,role='scene'){
  if(!file||!Number.isFinite(file.size)||file.size<=0)throw Error('Choose a non-empty image or video.');
  const image=['image/jpeg','image/png','image/webp'].includes(file.type);
  const video=role==='scene'&&['video/mp4','video/webm','video/quicktime'].includes(file.type);
  if(!image&&!video)throw Error(role==='scene'?'Choose a JPEG, PNG, WebP, MP4, WebM or supported MOV.':'Choose a PNG, JPEG or WebP product image.');
  if(file.size>(video?100:20)*1024*1024)throw Error(video?'Choose a video smaller than 100 MB.':'Choose an image smaller than 20 MB.');
  return video?'video':'image';
}
export function cutoutPath(value) {
  return typeof value==='string'&&/^fitting-assets\/[a-z\d_-]+\.(png|webp)$/i.test(value)?'./'+value:'';
}
export function drawFrame(ctx,scene,cutout,pose,width,height){
  ctx.clearRect(0,0,width,height);ctx.drawImage(scene,0,0,width,height);
  if(!cutout)return;
  const w=width*pose.width,h=w*cutout.naturalHeight/cutout.naturalWidth;
  ctx.save();ctx.translate(pose.x*width,pose.y*height);ctx.rotate(pose.angle*Math.PI/180);ctx.drawImage(cutout,-w/2,-h/2,w,h);ctx.restore();
}
