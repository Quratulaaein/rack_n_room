import test from 'node:test';
import assert from 'node:assert/strict';
import {access,readFile} from 'node:fs/promises';
import {setMark,poseAt,boundedSize,mediaType,drawFrame,cutoutPath} from '../public/fitting-core.mjs';

test('keyframes interpolate position, scale and shortest rotation, replace a mark at the same moment',()=>{
  const a={x:.2,y:.2,width:.3,angle:170},b={x:.8,y:.8,width:.7,angle:-170};
  let marks=setMark([],2,b);marks=setMark(marks,0,a);
  assert.deepEqual(poseAt(marks,-1,b),a);assert.deepEqual(poseAt(marks,4,a),b);
  const m=poseAt(marks,1,a);assert.equal(m.x,.5);assert.equal(m.width,.5);assert.equal(Math.abs(m.angle),180);
  assert.equal(setMark(marks,2.01,a).length,2);assert.deepEqual(poseAt([],1,a),a);
});
test('local media rejects unsupported types, oversized files and remote product references',()=>{
  const f=(type,size)=>({type,size});assert.equal(mediaType(f('video/mp4',1024)),'video');assert.equal(mediaType(f('image/png',99),'cutout'),'image');
  assert.throws(()=>mediaType(f('video/webm',150),'cutout'));assert.throws(()=>mediaType(f('image/svg+xml',99)));assert.throws(()=>mediaType(f('video/mp4',101*1024**2)));
  assert.equal(cutoutPath('https://bad.test/x.png'),'');assert.equal(cutoutPath('fitting-assets/../x.png'),'');
  assert.deepEqual(boundedSize(2160,3840),{width:810,height:1440});assert.throws(()=>boundedSize(1,0));
});
test('compositor maps the product centre and size onto the original aspect ratio for preview and PNG',()=>{
  const calls=[];const ctx=new Proxy({},{get:(_,name)=>(...args)=>calls.push([name,...args])});
  const scene={},shirt={naturalWidth:600,naturalHeight:450};
  drawFrame(ctx,scene,shirt,{x:.4,y:.5,width:.25,angle:90},1000,800);
  assert.deepEqual(calls[1],['drawImage',scene,0,0,1000,800]);
  assert.deepEqual(calls[3],['translate',400,400]);assert.deepEqual(calls[4],['rotate',Math.PI/2]);
  assert.deepEqual(calls[5],['drawImage',shirt,-125,-93.75,250,187.5]);
});
test('both featured exact variants have local cutouts and comparable illustrative store offers',async()=>{
  const root=new URL('../public/',import.meta.url),catalog=JSON.parse(await readFile(new URL('catalog.json',root)));
  for(const [id,kind] of [['studio-crew-navy-m','wear'],['cove-chair-ochre','room']]){
    const p=catalog.products.find(row=>row.id===id);assert.equal(p.preview.kind,kind);
    await access(new URL(cutoutPath(p.preview.asset),root));assert.equal(catalog.offers.filter(row=>row.productId===id).length,2);
  }
});
