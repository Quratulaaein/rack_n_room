// Store all monetary values in integer paise. Arithmetic never uses display strings.
export const rupees = paise => "₹" + (paise / 100).toLocaleString("en-IN", {maximumFractionDigits:2});
export const safeLink = value => {
  try { const u = new URL(value); return ["https:","http:"].includes(u.protocol) && !u.username && !u.password ? u.href : ""; }
  catch { return ""; }
};
export function distanceKm(a,b) {
  const rad=x=>x*Math.PI/180, dLat=rad(b.lat-a.lat), dLon=rad(b.lng-a.lng);
  const h=Math.sin(dLat/2)**2+Math.cos(rad(a.lat))*Math.cos(rad(b.lat))*Math.sin(dLon/2)**2;
  return 6371*2*Math.asin(Math.sqrt(Math.min(1,h)));
}
export function normalizeAd(payload, now=new Date()) {
  if (!payload || typeof payload!=="object") throw Error("Supply the shop and offer details.");
  const field=(key,min,max)=>{const v=typeof payload[key]==="string"?payload[key].trim():"";
    if(v.length<min||v.length>max) throw Error("Check the "+key+" field.");return v;};
  const productId=field("productId",1,250),shop=field("shop",2,90),address=field("address",4,200);
  let phone=field("phone",10,25).replace(/[\s().-]/g,"");
  if(/^[6-9]\d{9}$/.test(phone)) phone="+91"+phone;
  if(!/^\+[1-9]\d{9,14}$/.test(phone))throw Error("Use a public business phone number with a country code.");
  const pricePaise=payload.pricePaise;
  if(!Number.isSafeInteger(pricePaise)||pricePaise<=0||pricePaise>1e10)throw Error("Enter a positive price in rupees.");
  const lat=payload.lat,lng=payload.lng;
  if(!Number.isFinite(lat)||Math.abs(lat)>90||!Number.isFinite(lng)||Math.abs(lng)>180)throw Error("Enter valid shop coordinates.");
  const expires=field("expires",10,10),dt=new Date(expires+"T00:00:00Z");
  if(!/^\d{4}-\d{2}-\d{2}$/.test(expires)||!Number.isFinite(dt.getTime())||dt.toISOString().slice(0,10)!==expires||expires<now.toISOString().slice(0,10))throw Error("The offer needs a valid current or future expiry date.");
  const sourceUrl=payload.sourceUrl?safeLink(payload.sourceUrl):"";
  if(payload.sourceUrl&&!sourceUrl)throw Error("Use an http or https advertisement link.");
  return {productId,shop,address,phone,whatsapp:payload.whatsapp===true,pricePaise,lat,lng,expires,sourceUrl};
}
export function eligibleAds(ads, point, radius=10, now=new Date()) {
  if(!point)return [];
  const today=now.toISOString().slice(0,10);
  return ads.filter(a=>a.expires>=today&&Number.isSafeInteger(a.pricePaise)&&a.pricePaise>0)
    .map(a=>({...a,km:distanceKm(point,a)})).filter(a=>a.km<=radius)
    .sort((a,b)=>a.pricePaise-b.pricePaise||a.km-b.km);
}
export function shippingAndDiscount(merch, subtotal) {
  if(!Number.isSafeInteger(merch.shippingPaise))return null;
  const free=Number.isSafeInteger(merch.freeFromPaise)&&subtotal>=merch.freeFromPaise;
  const discount=merch.discountFromPaise>0&&subtotal>=merch.discountFromPaise?Math.min(subtotal,merch.discountPaise||0):0;
  return {shipping:free?0:merch.shippingPaise,discount};
}
export function availableOffers(catalog, pin, ads=[]) {
  const offers=catalog.offers.filter(o=>{
    const m=catalog.merchants[o.merchantId];
    return m&&o.stock>0&&Number.isSafeInteger(o.pricePaise)&&o.pricePaise>0&&(m.pins.includes("*")||m.pins.includes(pin));
  }).map(o=>({...o,name:catalog.merchants[o.merchantId].name,pickup:false,policy:catalog.merchants[o.merchantId]}));
  const nearby=new Map();
  for(const ad of ads) {
    const merchantId="pickup:"+JSON.stringify([ad.shop.trim().toLowerCase(),ad.phone,ad.lat,ad.lng]);
    const key=JSON.stringify([merchantId,ad.productId]);
    if(nearby.has(key)&&nearby.get(key).pricePaise<=ad.pricePaise)continue;
    nearby.set(key,{productId:ad.productId,merchantId,pricePaise:ad.pricePaise,name:ad.shop,stock:1,pickup:true,ad,
      policy:{name:ad.shop,shippingPaise:0,freeFromPaise:0},url:ad.sourceUrl||""});
  }
  return offers.concat([...nearby.values()]);
}
export function findProducts(products,query) {
  let term=query.toLowerCase().trim();
  if(/^https?:\/\//i.test(term)){
    const link=safeLink(query);if(!link)return [];
    const direct=products.filter(p=>(p.links||[]).some(l=>safeLink(l)===link));
    if(direct.length)return direct;
    const u=new URL(link);try{term=decodeURIComponent(u.pathname+" "+[...u.searchParams.values()].join(" ")).toLowerCase();}catch{return [];}
    return products.filter(p=>p.aliases?.length&&p.aliases.every(a=>term.replace(/[^a-z0-9]/g,"").includes(a.replace(/[^a-z0-9]/gi,"").toLowerCase())));
  }
  const words=term.split(/\s+/).filter(Boolean);
  return products.filter(p=>words.every(w=>(p.title+" "+p.variant+" "+p.category+" "+(p.aliases||[]).join(" ")).toLowerCase().includes(w)));
}
// Enumerate nondecreasing offer indices for identical units, avoiding symmetric allocations.
export function optimize(lines, pool, limit=250000) {
  if(!lines.length)return {single:null,best:null,evaluated:0};
  const seen=new Set();let units=0;
  const groups=lines.map(l=>{
    if(seen.has(l.id)||!Number.isInteger(l.qty)||l.qty<1||l.qty>8)throw Error("Invalid basket quantity or duplicate item.");
    seen.add(l.id);units+=l.qty;
    return {...l,options:pool.filter(o=>o.productId===l.id&&o.stock>0&&Number.isSafeInteger(o.policy.shippingPaise))};
  });
  if(units>8)throw Error("The prototype compares up to 8 units per basket.");
  if(groups.some(g=>!g.options.length))return {best:null,single:null,evaluated:0};
  let best=null,single=null,evaluated=0,steps=0;
  const chosen=[];
  function better(a,b){return !b||a.total<b.total||(a.total===b.total&&a.orders.length<b.orders.length);}
  function evaluate(){
    if(++evaluated>limit)throw Error("This basket has too many possible combinations. Reduce the quantity or number of items.");
    const stores=new Map();
    for(const {offer,qty} of chosen){
      let m=stores.get(offer.merchantId);
      if(!m){m={merchantId:offer.merchantId,name:offer.name,pickup:offer.pickup,policy:offer.policy,subtotal:0,lines:[]};stores.set(offer.merchantId,m);}
      m.subtotal+=offer.pricePaise*qty;m.lines.push({productId:offer.productId,qty,unit:offer.pricePaise,url:offer.url,linkType:offer.linkType||"store"});
    }
    const orders=[...stores.values()].map(({policy,...m})=>{
      const {shipping,discount}=shippingAndDiscount(policy,m.subtotal);return {...m,shipping,discount,total:m.subtotal+shipping-discount};
    });
    const plan={total:orders.reduce((a,m)=>a+m.total,0),orders};
    if(better(plan,best))best=plan;if(orders.length===1&&better(plan,single))single=plan;
  }
  function visit(group,start,left){
    if(++steps>limit*12)throw Error("Too many combinations. Try a smaller basket.");
    if(group===groups.length){evaluate();return;}
    const g=groups[group];
    if(!left){visit(group+1,0,groups[group+1]?.qty||0);return;}
    for(let j=start;j<g.options.length;j++){
      const offer=g.options[j];
      for(let qty=1;qty<=Math.min(left,offer.stock);qty++){
        chosen.push({offer,qty});visit(group,j+1,left-qty);chosen.pop();
      }
    }
  }
  visit(0,0,groups[0].qty);return {best,single,evaluated};
}
