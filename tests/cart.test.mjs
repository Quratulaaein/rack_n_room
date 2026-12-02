import test from 'node:test';
import assert from 'node:assert/strict';
import {getCatalog} from '../server/catalog.mjs';
import {eligibleAds,availableOffers,optimize,shippingAndDiscount,findProducts,normalizeAd} from '../public/core.mjs';
const c=await getCatalog({DATA_MODE:'demo'});
const lines=['sony-black','logitech-m185','usb-c-cable'].map(id=>({id,qty:1}));
test('one store, split delivery and mixed pickup reproduce the pitch to the paise',()=>{
  const offers=availableOffers(c,'560001'),local=eligibleAds(c.localOffers,c.pins['560001']);
  assert.equal(local.length,1);
  const plans=optimize(lines,offers);
  assert.equal(plans.single.total,469700);assert.equal(plans.best.total,464600);
  assert.equal(plans.best.orders.find(o=>o.merchantId==='amazon').shipping,4900);
  assert.equal(optimize(lines,availableOffers(c,'560001',local)).best.total,449700);
});
test('quantity splits respect inventory, basket discounts and uncertainty',()=>{
  const mk=(id,stock,pricePaise,shippingPaise)=>({productId:'x',merchantId:id,name:id,stock,pricePaise,policy:{shippingPaise}});
  const offers=[mk('a',1,100,20),mk('b',3,200,10),mk('unknown',9,1,null)];
  const p=optimize([{id:'x',qty:3}],offers);assert.equal(p.best.total,530);assert.equal(p.single.total,610);
  assert.equal(optimize([{id:'x',qty:5}],offers).best,null);
  assert.deepEqual(shippingAndDiscount({shippingPaise:50,freeFromPaise:500,discountFromPaise:900,discountPaise:100},1000),{shipping:0,discount:100});
  assert.throws(()=>optimize([{id:'x',qty:9}],offers));assert.throws(()=>optimize([{id:'x',qty:3}],offers,1));
});
test('nearby, expiry, exact product and PIN filters',()=>{
  const current=eligibleAds([...c.localOffers,{...c.localOffers[0],expires:'2000-01-01'}],c.pins['110001'],3);
  assert.deepEqual(current.map(o=>o.id),['demo-delhi']);
  assert.equal(findProducts(c.products,'sony black')[0].id,'sony-black');
  assert.equal(findProducts(c.products,'https://example.in/sony/wh-ch520/blue')[0].id,'sony-blue');
  assert.equal(findProducts(c.products,'https://example.in/x/123').length,0);
  const sample={offers:[{productId:'x',merchantId:'a',stock:3,pricePaise:1}],merchants:{a:{pins:['110001'],name:'Shop',shippingPaise:0}}};
  assert.equal(availableOffers(sample,'560001').length,0);
});
test('same shop is grouped for pickup and repeated ads cannot duplicate its single unit',()=>{
  const a=c.localOffers[0],both=[a,{...a,id:'different',pricePaise:a.pricePaise+10},{...a,id:'usb',productId:'usb-c-cable',pricePaise:20000}];
  const only=availableOffers(c,'560001',both).filter(o=>o.pickup);
  assert.equal(only.length,2);assert.equal(optimize([{id:'sony-black',qty:2}],only).best,null);
  assert.equal(optimize([{id:'sony-black',qty:1},{id:'usb-c-cable',qty:1}],only).single.total,375000);
});
test('local contacts and URLs require valid publishable values',()=>{
  const ad={productId:'a',shop:'Local shop',lat:12,lng:77,address:'Market Rd',phone:'+91 98765 43210',whatsapp:true,pricePaise:38000,expires:'2099-12-31'};
  assert.equal(normalizeAd(ad).phone,'+919876543210');assert.equal(normalizeAd(ad).whatsapp,true);
  assert.throws(()=>normalizeAd({...ad,expires:'2099-02-30'}));assert.throws(()=>normalizeAd({...ad,sourceUrl:'javascript:alert(1)'}));
});
