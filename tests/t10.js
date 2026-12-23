const { chromium } = require('playwright');
const SP = process.argv[2];
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
(async()=>{const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[13]|404|50[23]/.test(m.text()))errs.push(m.text())});
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('.srow');
const before=await p.locator('.srow').count();
await p.setInputFiles('#shopCam',SP+'/label.jpg');await p.waitForSelector('#p_name');
ok((await p.inputValue('#p_name'))==='Pineapple Juice','photo -> short name "Pineapple Juice"');
ok(await p.locator('.sheet img.photo').count()===1,'photo preview shown');
ok(await p.locator('.scanrow, .sheet input[type=checkbox]').count()===0,'one item only (no multi-item list)');
await p.screenshot({path:SP+'/photo_sheet.png'});
await p.fill('#p_qty','2'); await p.click('[data-a=addPhotoItem]');
await p.waitForFunction(()=>!document.querySelector('.sheet'));
await p.waitForFunction((n)=>document.querySelectorAll('.srow').length===n+1,before);
const row=p.locator('.srow:has(.sname:has-text("Pineapple Juice"))').last();
ok((await row.locator('.sname').textContent()).includes('Pineapple Juice'),'added as "Pineapple Juice"');
ok(await row.locator('[data-a=viewPhoto]').count()===1,'row has the photo icon');
const key=await row.locator('[data-a=viewPhoto]').getAttribute('data-k');
await p.screenshot({path:SP+'/photo_row.png'});
await row.locator('[data-a=viewPhoto]').click(); await p.waitForSelector('.photo.big');
const r1=await ctx.request.get('http://localhost:8787/api/photo/'+key); ok(r1.status()===200,'photo served to a signed-in user (200)');
await p.click('[data-a=closeSheet]');
// unsigned-in cannot read it
const anon=await (await b.newContext()).request.get('http://localhost:8787/api/photo/'+key); ok(anon.status()===401,'photo hidden from signed-out visitors (401)');
// delete item removes photo
await row.locator('.sname').click(); await p.waitForSelector('[data-a=delShop]'); await p.click('[data-a=delShop]');
await p.waitForFunction((n)=>document.querySelectorAll('.srow').length===n,before);
const r2=await ctx.request.get('http://localhost:8787/api/photo/'+key); ok(r2.status()===404,'deleting the item deletes its photo (404)');
// read failure: still lets you type a name + keeps photo
await p.route('**/api/shop/scan',r=>r.fulfill({json:{kind:'unknown',name:null,note:null,photo_key:'33333333-3333-3333-3333-333333333333.jpg',warning:"Couldn't read the photo (test). Type the name."}}));
await p.setInputFiles('#shopPick',SP+'/label.jpg');await p.waitForSelector('#p_name');
ok(/Type the name/.test(await p.textContent('.warnbox'))&&(await p.inputValue('#p_name'))==='','unreadable photo -> warning + empty name to type');
await p.click('[data-a=addPhotoItem]'); await p.waitForSelector('#toast.show'); ok(/name/.test(await p.textContent('#toast')),'blank name is refused');
console.log('errors',JSON.stringify(errs));await b.close();})();
