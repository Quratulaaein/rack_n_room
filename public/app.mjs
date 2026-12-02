import {rupees,safeLink,availableOffers,eligibleAds,findProducts,optimize,shippingAndDiscount,normalizeAd} from './core.mjs';
const $=id=>document.getElementById(id);
function node(tag,cls,txt){const n=document.createElement(tag);if(cls)n.className=cls;if(txt!==undefined)n.textContent=txt;return n;}
function external(label,url){const n=node('a','',label);n.href=safeLink(url);n.target='_blank';n.rel='noopener noreferrer';return n;}
function button(label,cls,click){const n=node('button',cls,label);n.type='button';n.addEventListener('click',click);return n;}
function saved(k,fallback){try{return JSON.parse(localStorage.getItem(k))??fallback;}catch{return fallback;}}
function store(k,v){try{localStorage.setItem(k,JSON.stringify(v));}catch{/* A memory-only cart still works. */}}
async function api(url){const r=await fetch(url,{cache:'no-store'});const a=await r.json();if(!r.ok)throw Error(a.error||'Request failed.');return a;}
let runtime,catalog,posted=[],basket=[],pin='',point=null,place='',productId='',planType='mixed',timer,geoRequest=0,searchRequest=0;
const byId=id=>catalog.products.find(p=>p.id===id);
const cartKey=()=>'cartscout:basket:'+runtime.mode;
const unitCount=()=>basket.reduce((n,l)=>n+l.qty,0);
function announce(s){$('notice').textContent=s;clearTimeout(timer);timer=setTimeout(()=>$('notice').textContent='',3400);}
function displayPlace(){$('place').textContent=place;$('cartLoc').textContent=place+' · Pickup within '+$('radius').value+' km';}
function ads(){
  const local=saved('cartscout:vendor-demo:v1',[]);
  const draft=runtime.vendorEnabled||runtime.mode==='live'||!Array.isArray(local)?[]:local.flatMap(a=>{try{return [{...normalizeAd(a),id:String(a.id),preview:true}];}catch{return [];}});
  return eligibleAds([...(catalog.localOffers||[]),...posted,...draft],point,Number($('radius').value))
    .filter(a=>byId(a.productId));
}
function adBody(a){
  const d=node('div','localcard');
  d.append(node('strong','',a.shop),node('span','money',rupees(a.pricePaise)),node('p','hint',a.km.toFixed(1)+' km away · '+a.address));
  if(a.fixture){d.append(node('p','hint','Illustrative shop · Contact preview: +91 ••••• ••142'));return d;}
  d.append(node('p','hint',(a.preview?'Browser preview':'Vendor-posted offer')+' · Valid through '+a.expires+' UTC'));
  const call=node('a','',a.phone);call.href='tel:'+a.phone;d.append(call);
  if(a.whatsapp)d.append(external('WhatsApp','https://wa.me/'+a.phone.replace(/\D/g,'')));
  d.append(external('Directions','https://www.google.com/maps/search/?api=1&query='+a.lat+','+a.lng));
  if(safeLink(a.sourceUrl))d.append(external('View ad',a.sourceUrl));
  return d;
}
function renderProduct(){
  const p=byId(productId);$('productArea').hidden=!p;if(!p)return;
  $('category').textContent=p.category||'Exact product';$('productTitle').textContent=p.title;$('variant').textContent=p.variant;
  $('previewProduct').href='./fitting.html?product='+encodeURIComponent(p.id)+(p.preview?.kind==='wear'?'':'&mode=room');
  $('previewProduct').textContent=p.preview?.kind==='wear'?'Try it on':p.preview?.kind==='room'?'See in my room':'Preview with my image';
  const listed=availableOffers(catalog,pin).filter(o=>o.productId===p.id).map(o=>{const quote=shippingAndDiscount(o.policy,o.pricePaise);
    return {...o,quote,total:quote?o.pricePaise+quote.shipping-quote.discount:null};}).sort((a,b)=>(a.total??Infinity)-(b.total??Infinity)||a.pricePaise-b.pricePaise);
  $('offersN').textContent=listed.length+' '+(listed.length===1?'store':'stores');$('offers').replaceChildren();
  if(!listed.length)$('offers').append(node('p','empty','No eligible in-stock online offer for this variant and PIN.'));
  for(const [i,o] of listed.entries()){
    const row=node('div','offrow'),mid=node('div'),title=node('strong','',o.name);
    if(i===0&&o.total!==null)title.append(node('span','bestlabel','Lowest delivered'));
    const badge=node('span','storelogo',o.name.slice(0,1));
    mid.append(title,node('span','subline',rupees(o.pricePaise)+' item · '+(o.quote?(o.quote.shipping?rupees(o.quote.shipping)+' delivery':'Free delivery')+(o.quote.discount?' · '+rupees(o.quote.discount)+' discount':''):'Delivery unconfirmed')));
    const end=node('div','right');end.append(node('div','money',o.total===null?'—':rupees(o.total)));
    if(safeLink(o.url))end.append(external(o.linkType==='search'?'Search store':'View offer',o.url));row.append(badge,mid,end);$('offers').append(row);
  }
  const offers=ads().filter(a=>a.productId===p.id),loc=$('localOffers');loc.replaceChildren();
  if(!offers.length)loc.append(node('p','empty',point?'No active matching shop ads within this radius.':'Set your PIN or share your location to see nearby pickup ads.'));
  for(const a of offers)loc.append(adBody(a));
  $('add').disabled=unitCount()>=8;
}
function selectProduct(id){productId=id;const u=new URL(location.href);u.searchParams.set('product',id);history.replaceState(null,'',u);renderProduct();}
function showMatches(q){
  const matches=findProducts(catalog.products,q),panel=$('matches');panel.hidden=false;panel.replaceChildren();
  panel.append(node('p','',matches.length?'Choose the exact model and variant.':'No matching product in the cart catalogue.'));
  for(const p of matches)panel.append(button(p.title+' · '+p.variant,'choice',()=>{selectProduct(p.id);panel.hidden=true;}));
  if(matches.length===1&&!/^https?:\/\//i.test(q)){selectProduct(matches[0].id);panel.firstChild.textContent='Matched one exact catalogue variant.';}
  if(runtime.shoppingEnabled&&q)panel.append(button('Search live shopping listings','outline',()=>runDiscovery(q)));
}
async function runDiscovery(q){
  const request=++searchRequest,box=$('liveResults');box.hidden=false;box.textContent='Searching live online listings…';
  try{const items=await api('/api/search?q='+encodeURIComponent(q));if(request!==searchRequest)return;
    box.replaceChildren(node('p','',items.length?'Choose a listing group and confirm its model and variant.':'No provider listing groups returned.'));
    for(const item of items)box.append(button(item.title,'choice',()=>liveSellers(item)));
  }catch(e){if(request===searchRequest)box.textContent=e.message;}
}
async function liveSellers(item){
  const request=++searchRequest,box=$('liveResults');box.textContent='Loading sellers…';
  try{const group=await api('/api/sellers?token='+encodeURIComponent(item.token));if(request!==searchRequest)return;
    box.replaceChildren(node('h3','',group.title),node('p','hint','Live discovery · Checked '+new Date(group.checkedAt).toLocaleString('en-IN')+'. Confirm variant, stock and PIN at checkout. Whole-cart comparisons use merchant feeds with basket delivery rules.'));
    const rank=o=>o.stock==='unavailable'?3:o.totalPaise===null?2:o.stock==='available'?0:1;
    const rows=[...group.offers].sort((a,b)=>rank(a)-rank(b)||(a.totalPaise??Infinity)-(b.totalPaise??Infinity)||a.pricePaise-b.pricePaise);
    if(!rows.length)box.append(node('p','hint','No INR seller offers returned for this group.'));
    for(const o of rows){const d=node('div','offrow');d.append(node('span','storelogo',o.merchant.slice(0,1)));const mid=node('div');
      mid.append(node('strong','',o.merchant),node('span','subline',rupees(o.pricePaise)+' item · '+(o.shippingPaise===null?'Delivery unconfirmed':rupees(o.shippingPaise)+' delivery')+' · Stock '+o.stock));
      const end=node('div','right');end.append(node('div','money',o.totalPaise===null?'Total unknown':rupees(o.totalPaise)),external('View listing',o.url));d.append(mid,end);box.append(d);}
    box.append(button('Return to live results','outline',()=>runDiscovery($('query').value.trim())));
  }catch(e){if(request===searchRequest)box.textContent=e.message;}
}
function changeQty(id,diff){
  let item=basket.find(x=>x.id===id);if(diff>0&&unitCount()>=8){announce('The prototype supports up to eight units.');return;}
  if(item)item.qty+=diff;else if(diff>0)basket.push({id,qty:diff});basket=basket.filter(l=>l.qty>0);store(cartKey(),basket);render();
}
function renderCart(){
  const items=$('items'),plans=$('plans'),detail=$('breakdown');items.replaceChildren();plans.replaceChildren();detail.replaceChildren();$('basketCount').textContent=unitCount()+' units';
  if(!basket.length){items.append(node('div','empty','Your shopping list is empty. Find a product to add.'));return;}
  for(const l of basket){const p=byId(l.id),row=node('div','basketrow'),mid=node('div');mid.append(node('strong','',p.title),node('span','subline',p.variant));
    const qty=node('div','qty'),minus=button('−','',()=>changeQty(l.id,-1)),plus=button('+','',()=>changeQty(l.id,1));minus.setAttribute('aria-label','Remove one '+p.title);plus.setAttribute('aria-label','Add one '+p.title);plus.disabled=unitCount()>=8;
    qty.append(minus,node('span','',String(l.qty)),plus);row.append(mid,qty);items.append(row);}
  try{
    const online=optimize(basket,availableOffers(catalog,pin)),withPickup=$('includePickup').checked;
    const choices=[['single','One online store',online.single],['split','Best online plan',online.best]];
    if(withPickup)choices.push(['mixed','Online + pickup',optimize(basket,availableOffers(catalog,pin,ads())).best]);
    if(!choices.some(([id,,v])=>id===planType&&v))planType=[...choices].reverse().find(([, ,v])=>v)?.[0]||'split';
    for(const [id,label,plan] of choices){const b=button('','plan',()=>{planType=id;renderCart();});b.disabled=!plan;b.setAttribute('aria-pressed',String(id===planType));
      b.append(node('small','',label),node('span','money',plan?rupees(plan.total):'Unavailable'));
      if(plan)b.append(node('span','hint',plan.orders.length+' store'+(plan.orders.length===1?'':'s')+(plan.orders.some(o=>o.pickup)?' · Pickup included':' · Delivery included')));plans.append(b);}
    const selected=choices.find(([id])=>id===planType)?.[2];if(!selected){detail.append(node('p','empty','No plan covers every unit. Check quantity, offer coverage or delivery rules.'));return;}
    if(online.single&&selected.total<online.single.total)detail.append(node('p','',rupees(online.single.total-selected.total)+' saved compared with the cheapest single online store.'));
    for(const o of selected.orders){const card=node('article','order'),h=node('h3','',o.name);h.append(node('span','money',rupees(o.total)));card.append(h);
      const list=node('ul');for(const l of o.lines){const p=byId(l.productId),li=node('li','',l.qty+' × '+p.title+' ('+p.variant+') · '+rupees(l.unit*l.qty)+' ');
        if(safeLink(l.url))li.append(external(l.linkType==='search'?'Search store':'View offer',l.url));list.append(li);}
      card.append(list,node('p','hint','Items '+rupees(o.subtotal)+' · '+(o.pickup?'Pickup '+rupees(0):'Delivery '+rupees(o.shipping))+(o.discount?' · Discount −'+rupees(o.discount):'')));
      if(o.pickup){const matching=availableOffers(catalog,pin,ads()).find(a=>a.merchantId===o.merchantId);if(matching)card.append(adBody(matching.ad));}detail.append(card);}
  }catch(e){detail.append(node('p','empty',e.message));}
}
function render(){const inCart=location.hash==='#cart';$('cart').hidden=!inCart;$('compare').hidden=inCart;$('count').textContent=unitCount();
  $('navCart').removeAttribute('aria-current');$('navCompare').removeAttribute('aria-current');$(inCart?'navCart':'navCompare').setAttribute('aria-current','page');displayPlace();if(inCart)renderCart();else renderProduct();}
async function setPin(value){
  const run=++geoRequest;pin=value;point=catalog.pins?.[pin]||null;place=point?point.label+' · PIN '+pin:'PIN '+pin;$('locationStatus').textContent='';render();
  if(!point&&runtime.geoEnabled){try{const data=await api('/api/geocode?pin='+pin);if(run!==geoRequest)return;point=data;place=data.label+' · Location by Google Maps';}
    catch(e){if(run===geoRequest)$('locationStatus').textContent=e.message;}}
  else if(!point)$('locationStatus').textContent='Pickup distance needs a known PIN or your device location. Online delivery uses the PIN you entered.';
  if(run===geoRequest)render();
}
async function start(){
  runtime=await api('./runtime.json');catalog=await api(runtime.server?'/api/catalog':'./catalog.json');
  $('mode').textContent=runtime.mode==='demo'?'Interactive demo · Illustrative prices':'Live mode · Merchant feeds and connected providers';
  if(runtime.server){posted=await api('/api/vendor-offers');}
  const initial=runtime.mode==='demo'?['sony-black','logitech-m185','usb-c-cable'].filter(id=>byId(id)).map(id=>({id,qty:1})):[];
  const old=saved(cartKey(),initial),seen=new Set();let total=0;
  basket=Array.isArray(old)?old.filter(l=>{if(!l||!byId(l.id)||seen.has(l.id)||!Number.isInteger(l.qty)||l.qty<=0||total+l.qty>8)return false;total+=l.qty;seen.add(l.id);return true;}):initial;
  const param=new URLSearchParams(location.search).get('product');productId=byId(param)?param:catalog.products[0]?.id||'';
  pin=runtime.mode==='demo'?'560001':Object.keys(catalog.pins||{})[0]||'';$('pin').value=pin;point=catalog.pins?.[pin]||null;
  place=point?point.label+' · PIN '+pin:'Set an Indian PIN';render();
  if(catalog.checkedAt&&!catalog.expired){$('mode').textContent+=' · Feed checked '+new Date(catalog.checkedAt).toLocaleString('en-IN');}
  if(catalog.expired){$('locationStatus').textContent='The merchant feed has expired. Refresh the file to restore online cart offers.';}
  if(!catalog.products.length){$('matches').hidden=false;$('matches').textContent=runtime.shoppingEnabled?'Search for a model to discover live online listings. Load a merchant feed to enable cart and local offers.':'Load a merchant feed or configure a shopping provider in .env to find products.';}
  $('searchForm').onsubmit=e=>{e.preventDefault();++searchRequest;$('liveResults').hidden=true;const q=$('query').value.trim();showMatches(q);if(q&&runtime.shoppingEnabled&&!findProducts(catalog.products,q).length)runDiscovery(q);};
  $('pinForm').onsubmit=e=>{e.preventDefault();setPin($('pin').value.trim());};
  $('radius').onchange=render;$('includePickup').onchange=render;
  $('locate').onclick=()=>{if(!navigator.geolocation){$('locationStatus').textContent='Device location is unavailable. Enter a PIN.';return;}
    const run=++geoRequest;navigator.geolocation.getCurrentPosition(v=>{if(run!==geoRequest)return;point={lat:v.coords.latitude,lng:v.coords.longitude};place='Device location for pickup'+(pin?' · Delivery PIN '+pin:'');$('locationStatus').textContent='';render();},()=>{if(run===geoRequest)$('locationStatus').textContent='Device location was unavailable. Enter your PIN to compare nearby shops.';},{timeout:8000});};
  $('add').onclick=()=>{changeQty(productId,1);announce('Added to your cart.');};addEventListener('hashchange',render);
}
start().catch(()=>{$('mode').textContent='Unable to load';$('locationStatus').textContent='Rack n Room could not load its catalogue. Check the server and refresh this page.';});
