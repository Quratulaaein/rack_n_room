import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,rm,readFile,writeFile} from 'node:fs/promises';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {Readable} from 'node:stream';
import {makeApp} from '../server/app.mjs';
import {getCatalog} from '../server/catalog.mjs';
function request(server,url,{method='GET',headers={},body=''}={}) {
  const req=Object.assign(Readable.from([Buffer.from(body)]),{method,headers,url});
  return new Promise((resolve,reject)=>{
    const res={writeHead(status,headers){this.status=status;this.headers=headers;},
      end(bytes=''){const data=Buffer.from(bytes).toString();resolve({status:this.status,data,json:()=>JSON.parse(data)});}};
    req.on('error',reject);server.emit('request',req,res);
  });
}
test('runtime secrets and source dotfiles stay private; a live setup starts without fictional offers',async()=>{
  const app=makeApp({DATA_MODE:'live',SERPAPI_KEY:'shopping-secret',VENDOR_ADMIN_TOKEN:'shop-token'});
  const info=await request(app,'/runtime.json');assert.equal(info.json().shoppingEnabled,true);assert.doesNotMatch(info.data,/shopping-secret|shop-token/);
  for(const route of ['/.env','/%2eenv','/server/app.mjs','/../.env'])assert.equal((await request(app,route)).status,404);
  assert.deepEqual((await request(app,'/api/catalog')).json().offers,[]);
  const staticDemo=await request(app,'/catalog.json');assert.equal(staticDemo.status,404);
  assert.equal((await request(app,'/')).status,200);
});
test('feed expiry, stock and live route through merchant loader',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'cs-feed-'));t.after(()=>rm(dir,{recursive:true,force:true}));const f=join(dir,'feed.json');
  const data=JSON.parse(await readFile(new URL('../docs/merchant-feed.example.json',import.meta.url)));
  const env={DATA_MODE:'live',MERCHANT_FEED_FILE:f};await writeFile(f,JSON.stringify(data));assert.equal((await getCatalog(env)).expired,true);assert.equal((await getCatalog(env)).offers.length,0);
  data.checkedAt=new Date(Date.now()-10000).toISOString();data.validUntil=new Date(Date.now()+60000).toISOString();await writeFile(f,JSON.stringify(data));
  assert.equal((await request(makeApp(env),'/api/catalog')).json().offers.length,2);
  data.offers.push(data.offers[0]);await writeFile(f,JSON.stringify(data));await assert.rejects(getCatalog(env));
});
test('approved posts survive restart, concurrent writes stay present, expired or unknown product is rejected',async t=>{
  const dir=await mkdtemp(join(tmpdir(),'cs-shop-'));t.after(()=>rm(dir,{recursive:true,force:true}));
  const env={STATE_DIR:dir,DATA_MODE:'demo',VENDOR_ADMIN_TOKEN:'test-secret'},app=makeApp(env);
  const ad={productId:'sony-black',shop:'Example',address:'Test shop address',phone:'+919999999999',lat:12,lng:77,pricePaise:305000,expires:'2099-12-31',whatsapp:true};
  const post=(body,auth)=>request(app,'/api/vendor-offers',{method:'POST',headers:{authorization:auth},body:JSON.stringify(body)});
  assert.equal((await post(ad,'wrong')).status,401);
  assert.equal((await post({...ad,productId:'unknown'},'Bearer test-secret')).status,400);
  assert.equal((await post({...ad,expires:'2010-01-01'},'Bearer test-secret')).status,400);
  const responses=await Promise.all([post(ad,'Bearer test-secret'),post({...ad,shop:'Other'},'Bearer test-secret')]);
  assert.ok(responses.every(r=>r.status===201));assert.notEqual(responses[0].json().id,responses[1].json().id);
  const ads=(await request(makeApp(env),'/api/vendor-offers')).json();assert.equal(ads.length,2);assert.ok(ads.every(a=>a.whatsapp));
  assert.equal((await request(makeApp({...env,DATA_MODE:'live'}),'/api/vendor-offers')).json().length,0);
});
test('shopping lookup works in live mode with mocked provider, uses cache, and reports a missing key',async()=>{
  let n=0;const mock=async()=>{n++;return {ok:true,json:async()=>({shopping_results:[{title:'Brand 1m Cable',immersive_product_page_token:'select1'}]})};};
  const app=makeApp({DATA_MODE:'live',SERPAPI_KEY:'test'},mock);
  for(let j=0;j<2;j++){const r=await request(app,'/api/search?q=cable');assert.equal(r.status,200);assert.equal(r.json()[0].token,'select1');}
  assert.equal(n,1);assert.equal((await request(makeApp({DATA_MODE:'demo'}),'/api/search?q=cable')).status,503);
});
test('try-on requires consent, keeps the provider ID private and only polls handles created here',async()=>{
  const png='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAQAAAAFCAIAAADtz9qMAAAAFElEQVR42mNkYGhggAEmBiRAJAcAIIYAir2NeFcAAAAASUVORK5CYII=';
  let calls=0;const provider=async url=>{calls++;return Response.json(url.endsWith('/run')?{id:'upstream-job'}:{id:'upstream-job',status:'completed',output:[png]});};
  const app=makeApp({FASHN_API_KEY:'secret-model',TRYON_ACCESS_CODE:'access'},provider),headers={'content-type':'application/json','x-tryon-code':'access'};
  const args={person:png,garment:png,consent:true};const post=(data,head)=>request(app,'/api/try-on',{method:'POST',headers:head||headers,body:JSON.stringify(data)});
  assert.equal((await post(args,{'content-type':'application/json'})).status,401);assert.equal((await post({...args,consent:false})).status,400);
  assert.equal((await post(args,{...headers,origin:'https://other.example',host:'example.test'})).status,403);assert.equal(calls,0);
  const info=await request(app,'/runtime.json');assert.ok(info.json().tryOnEnabled);assert.doesNotMatch(info.data,/secret-model|"access"/);
  const job=await post(args);assert.equal(job.status,202);assert.notEqual(job.json().id,'upstream-job');
  assert.equal((await request(app,'/api/try-on/upstream-job')).status,404);const result=await request(app,'/api/try-on/'+job.json().id);
  assert.equal(result.json().image,png);assert.equal(calls,2);
  const off=makeApp({FASHN_API_KEY:'secret',HOST:'0.0.0.0'},provider);
  assert.equal((await request(off,'/runtime.json')).json().tryOnEnabled,false);
});
