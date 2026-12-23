const { chromium } = require('playwright');
const SP = process.argv[2];
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
(async()=>{const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:2,hasTouch:true,isMobile:true});const p=await ctx.newPage();
p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[13]|404/.test(m.text()))errs.push(m.text())});
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('.srow');
const rows=await p.locator('.srow').count(); const h=(await p.locator('.srow').first().boundingBox()).height;
ok(rows>=15,'rows rendered: '+rows); ok(h<=46,'row height '+Math.round(h)+'px (was ~66)');
const m={};for(const r of await p.locator('.srow').all()){const t=(await r.locator('.sname').textContent()).trim();m[t]=await r.locator('.sico').getAttribute('class');}
ok(!/none/.test(m['Pineapple juice']),'Pineapple juice has an icon'); ok(!/none/.test(m['Toilet paper']),'Toilet paper has an icon');
console.log('no icon match:', Object.entries(m).filter(([k,v])=>/none/.test(v)).map(([k])=>k).join(', ')||'(none)');
await p.screenshot({path:SP+'/list.png'});
// check one off, then edit icon
await p.click('.srow:has-text("Milk") .check'); await p.waitForSelector('.srow.done');
await p.click('.srow:has-text("Paprika") .sname'); await p.click('details.fold summary:has-text("Icon")'); await p.waitForSelector('#e_icons');
await p.click('#e_icons [data-k=pepper]'); await p.click('[data-a=saveShop]');
await p.waitForFunction(()=>!document.querySelector('.sheet'));
await p.waitForTimeout(500);
const svg=await p.locator('.srow:has-text("Paprika") .sico').innerHTML();
ok(/img/.test(svg),'picked icon saved on Paprika');
await p.click('.srow:has-text("Paprika") .sname'); await p.click('details.fold summary:has-text("Icon")'); await p.waitForSelector('#e_icons .iopt.on[data-k=pepper]'); ok(true,'icon choice persisted after reopen');
await p.screenshot({path:SP+'/picker.png'});
await p.click('[data-a=closeBackdrop]',{position:{x:5,y:5}});
console.log('errors',JSON.stringify(errs));await b.close();})();
