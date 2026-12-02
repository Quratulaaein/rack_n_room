import {readFile} from 'node:fs/promises';
import {cutoutPath} from '../public/fitting-core.mjs';
import {safeLink} from '../public/core.mjs';
export const publicDir=new URL('../public/',import.meta.url);
const money=value=>Number.isSafeInteger(value)&&value>=0&&value<=1e10;
const validId=s=>typeof s==='string'&&/^[a-zA-Z0-9_-]{1,100}$/.test(s)&&!Object.hasOwn(Object.prototype,s);
const validPin=s=>/^[1-9]\d{5}$/.test(s);
function must(test,hint){if(!test)throw Error('Merchant feed: '+hint);}
export async function getCatalog(env) {
  const mode=env.DATA_MODE||'demo';
  if(mode==='demo')return JSON.parse(await readFile(new URL('catalog.json',publicDir),'utf8'));
  if(mode!=='live')throw Error('Set DATA_MODE to demo or live.');
  if(!env.MERCHANT_FEED_FILE)return {mode,products:[],merchants:{},offers:[],pins:{},localOffers:[]};
  const data=JSON.parse(await readFile(env.MERCHANT_FEED_FILE,'utf8'));
  must(Array.isArray(data.products)&&Array.isArray(data.offers)&&data.merchants&&typeof data.merchants==='object','expected products, offers and merchants.');
  must(data.currency==='INR','currency must be INR.');
  const checked=Date.parse(data.checkedAt),exp=Date.parse(data.validUntil);
  must(Number.isFinite(checked)&&checked<=Date.now()&&Number.isFinite(exp)&&exp>checked,'supply valid checkedAt and validUntil dates.');
  const ids=new Set();
  for(const p of data.products){
    must(validId(p.id)&&!ids.has(p.id)&&typeof p.title==='string'&&p.title.trim()&&typeof p.variant==='string'&&p.variant.trim(),'unique product id, title and exact variant required.');
    ids.add(p.id);must(!p.aliases||Array.isArray(p.aliases)&&p.aliases.every(a=>typeof a==='string'),'aliases must be strings.');
    if(p.preview){
      must(['wear','room'].includes(p.preview.kind)&&cutoutPath(p.preview.asset),'supply a local fitting-assets PNG or WebP and wear/room type.');
      const point=p.preview.placement;
      must(!point||[point.x,point.y,point.width,point.angle].every(Number.isFinite)&&point.x>=0&&point.x<=1&&point.y>=0&&point.y<=1&&point.width>=0.05&&point.width<=1.65&&Math.abs(point.angle)<=180,'invalid preview placement.');
    }
    must(!p.links||Array.isArray(p.links)&&p.links.every(safeLink),'provide complete product URLs.');
  }
  for(const [id,m] of Object.entries(data.merchants)){
    must(validId(id)&&m&&typeof m.name==='string'&&m.name.trim()&&Array.isArray(m.pins)&&m.pins.length&&m.pins.every(p=>p==='*'||validPin(p)),'invalid merchant identity or PIN coverage.');
    must((m.shippingPaise===null||money(m.shippingPaise))&&(m.freeFromPaise==null||money(m.freeFromPaise))&&money(m.discountFromPaise??0)&&money(m.discountPaise??0),'invalid delivery or discount rule.');
  }
  const keys=new Set();
  for(const o of data.offers){
    const k=JSON.stringify([o.merchantId,o.productId]);
    must(ids.has(o.productId)&&Object.hasOwn(data.merchants,o.merchantId)&&!keys.has(k)&&money(o.pricePaise)&&o.pricePaise>0&&Number.isSafeInteger(o.stock)&&o.stock>=0&&safeLink(o.url),'invalid or duplicate product offer.');
    keys.add(k);
  }
  const pins=data.pins||{};
  for(const [pin,p] of Object.entries(pins))must(validPin(pin)&&Number.isFinite(p.lat)&&Math.abs(p.lat)<=90&&Number.isFinite(p.lng)&&Math.abs(p.lng)<=180&&typeof p.label==='string','invalid PIN coordinates.');
  return {mode,products:data.products,merchants:data.merchants,pins,offers:exp>Date.now()?data.offers:[],localOffers:[],checkedAt:data.checkedAt,validUntil:data.validUntil,expired:exp<=Date.now()};
}
