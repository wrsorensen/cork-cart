const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
(async()=>{const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[13]|404|50[23]/.test(m.text()))errs.push(m.text())});
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('.srow');
// 1) photo of the product itself -> own photo kept
let before=await p.locator('.srow').count();
await p.setInputFiles('#shopCam',SP+'/label.jpg');await p.waitForSelector('#p_name');
ok((await p.inputValue('#p_name'))==='Pineapple Juice','product photo -> "Pineapple Juice"');
ok(await p.locator('.sheet img.photo').count()===1 && !/borrowed/i.test(await p.textContent('.sheet')),'your own photo is kept (not "borrowed")');
await p.fill('#p_name','Pineapple Juice Card Test'); await p.click('[data-a=addPhotoItem]');
await p.waitForFunction((n)=>document.querySelectorAll('.srow').length===n+1,before);
const row=p.locator('.srow:has(.sname:has-text("Pineapple Juice Card Test"))');
ok(await row.locator('.ibtn').count()===0,'row stays clean (no extra buttons)');
// tap the whole row (on the right side, not the name) -> card
const tapRow=async()=>{await row.scrollIntoViewIfNeeded();await p.waitForTimeout(200);const bb=await row.boundingBox();await p.mouse.click(bb.x+bb.width-30,bb.y+bb.height/2);};
await tapRow();
await p.waitForSelector('#e_notes');
ok(await p.locator('.sheet img.photo').count()===1,'row tap opens card with the photo');
const href=await p.locator('a.hebl').getAttribute('href');
ok(href==='https://www.heb.com/search?q=Pineapple%20Juice%20Card%20Test','H-E-B link built from the item name: '+href);
ok(await p.locator('a.hebl').getAttribute('target')==='_blank','link opens outside the app');
await p.fill('#e_notes','the yellow carton, not the blue'); await p.click('[data-a=saveShop]'); await p.waitForFunction(()=>!document.querySelector('.sheet'));
await p.waitForTimeout(300); await tapRow(); await p.waitForSelector('#e_notes');
ok((await p.inputValue('#e_notes'))==='the yellow carton, not the blue','notes saved and shown again');
await p.screenshot({path:SP+'/card.png'});
await p.click('[data-a=delShop]'); await p.waitForFunction((n)=>document.querySelectorAll('.srow').length===n,before);
// check circle still just toggles
await p.click('.srow:first-child .check'); await p.waitForTimeout(400);
ok(await p.locator('.sheet').count()===0,'tapping the check circle toggles without opening the card');
await p.click('.srow.done .check'); await p.waitForTimeout(400);
// 2) barcode-only photo -> borrowed picture + OFF name
before=await p.locator('.srow').count();
await p.setInputFiles('#shopCam',SP+'/barcode.jpg');await p.waitForSelector('#p_name');
ok((await p.inputValue('#p_name'))==='Jalapeno Slices'&&(await p.inputValue('#p_name'))!=='Pickles','barcode photo -> name read from the borrowed picture ("Jalapeno Slices"), NOT the generic word "Pickles"');
ok(/borrowed from Open Food Facts/.test(await p.textContent('.sheet')),'says the picture is borrowed');
const src=await p.locator('.sheet img.photo').getAttribute('src');
const img=await ctx.request.get('http://localhost:8787'+src); const len=(await img.body()).length;
ok(img.status()===200 && len===fs.statSync(SP+'/borrowed.jpg').size,'picture is the borrowed product image, NOT the barcode photo ('+len+' bytes)');
await p.screenshot({path:SP+'/borrowed.png'});
await p.fill('#p_name','Pineapple Juice Borrowed'); await p.click('[data-a=addPhotoItem]');
await p.waitForFunction((n)=>document.querySelectorAll('.srow').length===n+1,before);
// 3) barcode not in the database -> no picture, warning, name to type
await p.setInputFiles('#shopCam',SP+'/barcode_unknown.jpg');await p.waitForSelector('#p_name');
ok(await p.locator('.sheet img.photo').count()===0,'unknown barcode: no picture (barcode photo is not kept)');
ok(/Couldn't find a picture/.test(await p.textContent('.warnbox')),'unknown barcode: clear message');
ok((await p.inputValue('#p_name'))==='','unknown barcode: name left blank to type');
await p.click('[data-a=closeSheet]');
// cleanup the borrowed test item
await p.click('.srow:has(.sname:has-text("Pineapple Juice Borrowed"))'); await p.waitForSelector('[data-a=delShop]'); await p.click('[data-a=delShop]');
console.log('errors',JSON.stringify(errs));await b.close();})();
