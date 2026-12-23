const { chromium } = require('playwright');
const SP = process.argv[2];
(async()=>{const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[13]|404/.test(m.text()))errs.push(m.text())});
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.screenshot({path:SP+'/s_login.png'});
await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('.srow');await p.screenshot({path:SP+'/s_shop.png'});
await p.click('[data-tab=todo]');await p.waitForSelector('#addName');
for (const t of ['Take out trash','Call the vet']) { await p.fill('#addName',t); await p.press('#addName','Enter'); await p.waitForSelector('.row .t:has-text("'+t+'")'); }
await p.screenshot({path:SP+'/s_todo.png'});
await p.click('[data-tab=wine]');await p.waitForSelector('.wine');await p.screenshot({path:SP+'/s_wine.png'});
await p.click('.wine');await p.waitForSelector('.ratebar');await p.screenshot({path:SP+'/s_sheet.png'});
console.log('errors',JSON.stringify(errs));await b.close();})();
