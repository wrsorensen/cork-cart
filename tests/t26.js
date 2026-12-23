const { chromium } = require('playwright');
const SP = process.argv[2];
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
(async()=>{const b=await chromium.launch();
 // ---- DEV copy (port 8788): first-time setup works on its own empty database
 let ctx=await b.newContext({viewport:{width:390,height:700},deviceScaleFactor:2,hasTouch:true,isMobile:true});let p=await ctx.newPage();const errs=[];
 p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[134]|404|50[23]/.test(m.text()))errs.push(m.text())});
 await p.goto('http://localhost:8788/'); await p.waitForSelector('#a_code');
 ok(await p.title()==='Cork & Cart DEV','dev: browser tab title says DEV');
 await p.fill('#a_code','test-setup-code-123'); await p.fill('#a_name','Will'); await p.fill('#a_pin','1234'); await p.fill('#a_pin2','1234'); await p.click('[data-a=doSetup]');
 await p.waitForSelector('#tabs:not([hidden])');
 ok(await p.locator('#top .devbadge').count()===1&&/DEV/.test(await p.textContent('#top h1')),'dev: DEV badge in the header');
 const bg=await p.locator('#top').evaluate(e=>getComputedStyle(e).backgroundColor); ok(bg==='rgb(29, 78, 137)','dev: header is blue (not the final app\'s wine red): '+bg);
 await p.fill('#addName','Dev test milk'); await p.press('#addName','Enter'); await p.waitForSelector('.srow:has-text("Dev test milk")');
 await p.screenshot({path:SP+'/dev_header.png'});
 await p.click('#who'); await p.waitForSelector('.sheet'); ok(/DEV \(test copy\)/.test(await p.textContent('.sheet')),'dev: profile says "DEV (test copy)"');
 // ---- the two copies keep separate data
 const devItems=await (await ctx.request.get('http://localhost:8788/api/lists')).status();
 ctx=await b.newContext({viewport:{width:390,height:700},deviceScaleFactor:2,hasTouch:true,isMobile:true}); p=await ctx.newPage();
 await p.goto('http://localhost:8787/'); await p.waitForSelector('[data-a=pickUser]'); await p.click('[data-a=pickUser]:has-text("Will")'); await p.fill('#a_pin','1234'); await p.click('[data-a=doLogin]'); await p.waitForSelector('.srow');
 ok(await p.title()==='Cork & Cart','final: normal title');
 ok(await p.locator('.devbadge').count()===0,'final: NO dev badge');
 const bg2=await p.locator('#top').evaluate(e=>getComputedStyle(e).backgroundColor); ok(bg2!=='rgb(29, 78, 137)','final: header keeps the wine-red look: '+bg2);
 ok(await p.locator('.srow:has-text("Dev test milk")').count()===0,'final data does NOT contain what was added on dev (separate databases)');
 await p.screenshot({path:SP+'/final_header.png'});
 console.log('errors',JSON.stringify(errs));await b.close();})();
