import {createServer} from 'node:http';
import {readFile,writeFile,rename,mkdir} from 'node:fs/promises';
import {resolve,join,extname,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {randomUUID,createHash,timingSafeEqual} from 'node:crypto';
import {getCatalog,publicDir} from './catalog.mjs';
import {normalizeAd} from '../public/core.mjs';
import {startTryOn,pollTryOn} from './tryon-provider.mjs';
import {discoverProducts,sellerOffers,geocodePin} from './providers.mjs';

const mime={'.html':'text/html; charset=utf-8','.css':'text/css','.mjs':'text/javascript','.json':'application/json','.png':'image/png','.jpg':'image/jpeg','.jpeg':'image/jpeg','.webp':'image/webp','.svg':'image/svg+xml','.ico':'image/x-icon'};
const error=(status,message)=>Object.assign(new Error(message),{status});
const hash=t=>createHash('sha256').update(t).digest();
export function makeApp(env=process.env, fetchImpl=fetch) {
  const mode=env.DATA_MODE||'demo';
  const state=join(resolve(env.STATE_DIR||'.state'),mode+'-vendors.json');
  let pending=Promise.resolve();
  const cached=new Map(), recent=[];
  const tryJobs=new Map(),tryStarts=[];
  const fitAllowed=req=>Boolean(env.FASHN_API_KEY)&&(Boolean(env.TRYON_ACCESS_CODE)||['127.0.0.1','::1','::ffff:127.0.0.1'].includes(req.socket?.remoteAddress)&&['127.0.0.1','::1','localhost'].includes(env.HOST||'127.0.0.1'));
  async function loadAds(){try{return JSON.parse(await readFile(state,'utf8'));}catch(e){if(e.code==='ENOENT')return [];throw e;}}
  function addAd(ad){
    const write=pending.then(async()=>{
      const ads=await loadAds();ads.push(ad);await mkdir(dirname(state),{recursive:true});
      const tmp=state+'.'+randomUUID();await writeFile(tmp,JSON.stringify(ads),{mode:0o600});await rename(tmp,state);
    });
    pending=write.catch(()=>{});return write;
  }
  async function provider(key,call) {
    const now=Date.now();
    if(cached.get(key)?.until>now)return cached.get(key).data;
    while(recent.length&&now-recent[0]>=60000)recent.shift();
    if(recent.length>=30)throw error(429,'Provider request limit reached. Try again in a minute.');
    recent.push(now);
    let data;try{data=await call();}catch(e){throw error(502,e.message);}
    if(cached.size>=160)cached.delete(cached.keys().next().value);
    cached.set(key,{until:now+300000,data});return data;
  }
  return createServer(async(req,res)=>{
    const json=(s,data)=>{res.writeHead(s,{'Content-Type':'application/json','Cache-Control':'no-store','X-Content-Type-Options':'nosniff'});res.end(JSON.stringify(data));};
    try{
      const u=new URL(req.url,'http://localhost'),p=u.pathname;
      if(p==='/runtime.json'&&req.method==='GET')return json(200,{server:true,mode,tryOnEnabled:fitAllowed(req),tryOnCodeRequired:Boolean(env.TRYON_ACCESS_CODE),vendorEnabled:Boolean(env.VENDOR_ADMIN_TOKEN),shoppingEnabled:!!env.SERPAPI_KEY&&mode==='live',geoEnabled:!!env.GOOGLE_MAPS_API_KEY&&mode==='live'});
      if(p==='/api/try-on'||p.startsWith('/api/try-on/')){
        if(!fitAllowed(req))throw error(503,'The optional garment renderer is unavailable on this server.');
        const now=Date.now();for(const [key,v] of tryJobs)if(v.until<=now)tryJobs.delete(key);
        if(p==='/api/try-on'){
          if(req.method!=='POST')throw error(405,'Use POST to start a try-on.');
          if(env.TRYON_ACCESS_CODE&&!timingSafeEqual(hash(req.headers['x-tryon-code']||''),hash(env.TRYON_ACCESS_CODE)))throw error(401,'Enter the operator access code.');
          if(!/^application\/json(?:;|$)/i.test(req.headers['content-type']||''))throw error(415,'Send a JSON request.');
          if(req.headers.origin){let originHost;try{originHost=new URL(req.headers.origin).host;}catch{}if(originHost!==req.headers.host)throw error(403,'Use the fitting room on this server.');}
          let size=0;const parts=[];for await(const bytes of req){size+=bytes.length;if(size>5700000)throw error(413,'The image upload exceeds the size limit.');parts.push(bytes);}
          let body;try{body=JSON.parse(Buffer.concat(parts).toString());}catch{throw error(400,'Invalid JSON.');}
          if(!body||body.consent!==true)throw error(400,'Confirm permission to send the two images.');
          while(tryStarts.length&&now-tryStarts[0]>=3600000)tryStarts.shift();
          if(tryStarts.length>=8)throw error(429,'The hourly demo limit has been reached.');
          tryStarts.push(now);
          let upstream;try{upstream=await startTryOn({person:body.person,garment:body.garment,apiKey:env.FASHN_API_KEY,fetchImpl});}catch(e){throw error(400,e.message);}
          const id=randomUUID();tryJobs.set(id,{upstream,until:now+15*60000});return json(202,{id});
        }
        if(req.method!=='GET')throw error(405,'Use GET to check a try-on.');
        const job=tryJobs.get(p.slice('/api/try-on/'.length));if(!job)throw error(404,'This preview link is invalid or expired.');
        let result;try{result=await pollTryOn({id:job.upstream,apiKey:env.FASHN_API_KEY,fetchImpl});}catch(e){throw error(502,e.message);}
        return json(200,result);
      }
      if(p==='/api/catalog'&&req.method==='GET')return json(200,await getCatalog(env));
      if(p==='/api/vendor-offers'){
        if(req.method==='GET')return json(200,(await loadAds()).filter(a=>a.expires>=new Date().toISOString().slice(0,10)));
        if(req.method!=='POST')throw error(405,'Use GET or POST.');
        if(!env.VENDOR_ADMIN_TOKEN)throw error(403,'Set VENDOR_ADMIN_TOKEN on the server to publish offers.');
        if(!timingSafeEqual(hash(req.headers.authorization||''),hash('Bearer '+env.VENDOR_ADMIN_TOKEN)))throw error(401,'Check the posting token.');
        let body='';for await(const b of req){if(Buffer.byteLength(body)+b.length>16000)throw error(413,'Offer is too large.');body+=b.toString();}
        const c=await getCatalog(env);let ad;try{ad=normalizeAd(JSON.parse(body));}catch(e){throw error(400,e.message);}
        if(!c.products.some(x=>x.id===ad.productId))throw error(400,'Select an exact catalog product.');
        ad={...ad,id:randomUUID(),checkedAt:new Date().toISOString()};await addAd(ad);return json(201,{id:ad.id});
      }
      if(req.method!=='GET'&&req.method!=='HEAD')throw error(405,'Unsupported method.');
      if(['/api/geocode','/api/search','/api/sellers'].includes(p)){
        const geo=p==='/api/geocode',credential=geo?env.GOOGLE_MAPS_API_KEY:env.SERPAPI_KEY;
        if(mode!=='live'||!credential)throw error(503,'Configure this provider in .env and set DATA_MODE=live.');
        const v=(u.searchParams.get(geo?'pin':p==='/api/search'?'q':'token')||'').trim();
        if(!v||v.length>(p==='/api/sellers'?32768:240)||(geo&&!/^[1-9]\d{5}$/.test(v)))throw error(400,'Invalid lookup.');
        const fn=geo?geocodePin:p==='/api/search'?discoverProducts:sellerOffers;
        return json(200,await provider(p+'|'+v,()=>fn(v,{apiKey:credential,fetchImpl})));
      }
      if(p==='/catalog.json'&&mode==='live')throw error(404,'Page not found.');
      const rel=decodeURIComponent(p==='/'?'index.html':p.slice(1));
      if(!rel||rel.split('/').some(v=>!v||v.startsWith('.')||v.includes('\\'))||!Object.hasOwn(mime,extname(rel)))throw error(404,'Page not found.');
      let data;try{data=await readFile(join(fileURLToPath(publicDir),rel));}catch{throw error(404,'Page not found.');}
      res.writeHead(200,{'Content-Type':mime[extname(rel)],'X-Content-Type-Options':'nosniff'});res.end(req.method==='HEAD'?undefined:data);
    }catch(e){json(e.status||500,{error:e.status?e.message:'Could not complete this request. Check the server configuration and merchant feed.'});}
  });
}
if(process.argv[1]&&resolve(process.argv[1])===fileURLToPath(import.meta.url)){
  await getCatalog(process.env);
  const port=Number(process.env.PORT||3000),host=process.env.HOST||'127.0.0.1';
  makeApp().listen(port,host,()=>console.log('Rack n Room is running at http://'+host+':'+port));
}
