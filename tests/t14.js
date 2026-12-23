const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
const API='http://localhost:8787/api/photo/';
(async()=>{const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[13]|404|50[23]/.test(m.text()))errs.push(m.text())});
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('.srow');
const borrowedSize=fs.statSync(SP+'/borrowed.jpg').size;
// 1) can with a readable barcode in frame (your tomato sauce case)
await p.setInputFiles('#shopCam',SP+'/can_barcode.jpg');await p.waitForSelector('#p_name');
ok((await p.inputValue('#p_name'))==='Tomato Sauce','can + barcode photo: name "Tomato Sauce"');
const src1=await p.locator('.sheet img.photo').getAttribute('src');
const r1=await ctx.request.get('http://localhost:8787'+src1); const n1=(await r1.body()).length;
ok(n1===borrowedSize,'readable barcode -> the borrowed product picture, NOT your photo ('+n1+' vs your photo '+fs.statSync(SP+'/can_barcode.jpg').size+' bytes)');
await p.screenshot({path:SP+'/v12_borrowed.png'});
// 2) Remove photo
const key1=src1.split('/').pop();
await p.click('[data-a=removePhoto]'); await p.waitForFunction(()=>!document.querySelector('#p_photo'));
await p.waitForTimeout(300);
ok((await ctx.request.get(API+key1)).status()===404,'Remove photo: picture deleted from storage');
await p.fill('#p_name','Tomato Sauce NoPic'); await p.click('[data-a=addPhotoItem]'); await p.waitForFunction(()=>!document.querySelector('.sheet'));
await p.waitForSelector('.srow:has-text("Tomato Sauce NoPic")');
const row=p.locator('.srow:has(.sname:has-text("Tomato Sauce NoPic"))'); await row.scrollIntoViewIfNeeded(); await row.click();
await p.waitForSelector('#e_notes'); ok(await p.locator('.sheet img.photo').count()===0,'item added without a photo');
await p.click('[data-a=delShop]'); await p.waitForFunction(()=>!document.querySelector('.sheet'));
// 3) cancel -> unused picture cleaned up
await p.setInputFiles('#shopCam',SP+'/barcode.jpg');await p.waitForSelector('#p_name');
const key2=(await p.locator('.sheet img.photo').getAttribute('src')).split('/').pop();
ok((await ctx.request.get(API+key2)).status()===200,'scan stores the picture while the sheet is open');
await p.click('[data-a=closeSheet]'); await p.waitForTimeout(500);
ok((await ctx.request.get(API+key2)).status()===404,'closing without adding deletes the unused picture');
// 4) added item keeps its picture; delete endpoint refuses attached photos
await p.setInputFiles('#shopCam',SP+'/barcode.jpg');await p.waitForSelector('#p_name');
const key3=(await p.locator('.sheet img.photo').getAttribute('src')).split('/').pop();
await p.fill('#p_name','Pineapple Juice Keep'); await p.click('[data-a=addPhotoItem]'); await p.waitForFunction(()=>!document.querySelector('.sheet'));
await p.waitForTimeout(500);
ok((await ctx.request.get(API+key3)).status()===200,'added item keeps its picture');
const del=await ctx.request.delete(API+key3); const dj=await del.json();
ok(dj.deleted===false && (await ctx.request.get(API+key3)).status()===200,'photo delete is refused while attached to an item');
// 5) front of product (no barcode) still keeps your own photo
await p.setInputFiles('#shopCam',SP+'/label.jpg');await p.waitForSelector('#p_name');
const key4=(await p.locator('.sheet img.photo').getAttribute('src')).split('/').pop();
const n4=(await (await ctx.request.get(API+key4)).body()).length;
ok(!/borrowed/i.test(await p.textContent('.sheet')) && n4!==borrowedSize,'front-of-product photo: your own photo is kept');
await p.click('[data-a=closeSheet]');
// cleanup
await p.fill('#addName','x'); await p.fill('#addName','');
const k=p.locator('.srow:has(.sname:has-text("Pineapple Juice Keep"))'); await k.scrollIntoViewIfNeeded(); await k.click(); await p.waitForSelector('[data-a=delShop]'); await p.click('[data-a=delShop]');
console.log('errors',JSON.stringify(errs));await b.close();})();
