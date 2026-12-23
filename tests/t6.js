const { chromium } = require('playwright');
const SP = process.argv[2];
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
(async()=>{const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:800},hasTouch:true,isMobile:true});const p=await ctx.newPage();
p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[13]|404/.test(m.text()))errs.push(m.text())});
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('#tabs:not([hidden])');await p.click('[data-tab=wine]');await p.waitForSelector('#wineQ');
ok((await p.getAttribute('#wineQ','placeholder'))==='Search or scan a bottle…','one combined search + scan bar');
ok(await p.locator('.scanbtn').count()===0,'big Scan button removed');
ok((await p.locator('.seg button').allTextContents()).join()==='Rated,To Try','tabs: Rated, To Try');
await p.screenshot({path:SP+'/bar.png'});
// scan hit -> verdict first
await p.setInputFiles('#scanCam',SP+'/label.jpg');await p.waitForSelector('.cropper');await p.click('[data-c=full]');await p.waitForSelector('.vbig');
const v=(await p.locator('.vbig').first().textContent());
ok(/Avoid/.test(v),'verdict leads with: '+v.trim());
ok(await p.locator('.ratebar').count()===0,'no rating buttons on a match (already have an answer)');
ok(await p.locator('[data-a=notSame]').count()===1,'"Not the same bottle?" offered');
await p.screenshot({path:SP+'/verdict.png'});
await p.click('.verdict [data-a=openWine]');await p.waitForSelector('.ratebar [data-a=rate]');ok(true,'Open it/Rate it opens the existing bottle');
await p.click('[data-a=closeSheet]');
// not same -> new form
await p.setInputFiles('#scanInput',SP+'/label.jpg');await p.waitForSelector('.cropper');await p.click('[data-c=full]');await p.waitForSelector('[data-a=notSame]');
await p.click('[data-a=notSame]');await p.waitForSelector('[data-a=saveNewRated]');ok(true,'Not the same -> new-bottle form with rating buttons');
await p.click('[data-a=closeSheet]');
// search spans both tabs
await p.click('[data-a=wineSeg][data-k=wishlist]');
await p.fill('#wineQ','malbec');
const n=await p.locator('.wine').count();
ok(n>=1,'typing on To Try tab still finds rated bottles ('+n+' hits)');
await p.fill('#wineQ','');
// fresh + unread via route interception
await p.route('**/api/wines/scan',r=>r.fulfill({json:{photo_key:'11111111-1111-1111-1111-111111111111.jpg',draft:{category:'wine',name:'Brand New Pinot',producer:'Zed',vintage:2019,varietal:'Pinot Noir',region:'Oregon',country:'USA'},matches:[],warning:null}}));
await p.setInputFiles('#scanInput',SP+'/label.jpg');await p.waitForSelector('.cropper');await p.click('[data-c=full]');await p.waitForSelector('.vbig');
ok(/Haven't seen this one/.test(await p.locator('.vbig').first().textContent()),'new bottle says "Haven\'t seen this one"');
ok((await p.textContent('.sheet h2'))==='Zed Brand New Pinot 2019','default name = producer + name + year');
ok(!(await p.locator('#w_details').evaluate(e=>e.open)),'Details collapsed');
await p.screenshot({path:SP+'/fresh.png'});
await p.click('[data-a=saveNewStatus]');await p.waitForSelector('.seg button.on:has-text("To Try")');
await p.waitForSelector('.wine:has-text("Brand New Pinot")');ok(true,'Add to To Try saved it');
await p.unroute('**/api/wines/scan');
await p.route('**/api/wines/scan',r=>r.fulfill({json:{photo_key:'22222222-2222-2222-2222-222222222222.jpg',draft:{},matches:[],warning:"Couldn't read the label. Fill in the details by hand."}}));
await p.setInputFiles('#scanInput',SP+'/label.jpg');await p.waitForSelector('.cropper');await p.click('[data-c=full]');await p.waitForSelector('.warnbox');
ok(await p.locator('#w_name').isVisible(),'unreadable label: Details open so you can type the name');
console.log('errors',JSON.stringify(errs));await b.close();})();
