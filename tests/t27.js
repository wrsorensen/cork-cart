const { chromium } = require('playwright');
const SP = process.argv[2];
const B='http://localhost:8787/api';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
async function login(uid,pin){const r=await fetch(B+'/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:uid,pin})});return r.headers.get('set-cookie').split(';')[0];}
const call=async(ck,path,method='GET',body)=>{const r=await fetch(B+path,{method,headers:{'content-type':'application/json',cookie:ck},body:body?JSON.stringify(body):undefined});return {status:r.status,j:await r.json().catch(()=>({}))};};
(async()=>{
 const will=await login(1,'1234'), aly=await login(2,'5678');
 for (const r of (await call(will,'/recipes')).j.recipes) await call(will,'/recipes/'+r.id,'DELETE');
 const mk=async(t)=>{const r=await call(will,'/recipes','POST',{title:t,ingredients:['x'],steps:['y'],tags:['dinner']}); await new Promise(z=>setTimeout(z,20)); return r.j.id;};
 const a=await mk('Alpha Tacos'), b=await mk('Bravo Pasta'), c=await mk('Charlie Soup'); // newest first: Charlie, Bravo, Alpha
 const browser=await chromium.launch();const errs=[];const ctx=await browser.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
 p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[134]|404|50[23]/.test(m.text()))errs.push(m.text())});
 await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.waitForSelector('#tabs:not([hidden])');
 await p.click('[data-tab=recipes]'); await p.waitForSelector('.rrow');
 const order=async()=> (await p.locator('.rrow .t').allTextContents()).join('|');
 ok(await order()==='Charlie Soup|Bravo Pasta|Alpha Tacos','before starring: newest first');
 ok(await p.locator('.starbtn').count()===3&&await p.locator('[data-a=recStarFilter]').count()===0,'every row has a star; no "Starred" chip until something is starred');
 // star the OLDEST one: it jumps to the top without opening the recipe
 await p.locator('.rrow:has-text("Alpha Tacos") .starbtn').click(); await p.waitForTimeout(400);
 ok(await order()==='Alpha Tacos|Charlie Soup|Bravo Pasta','starring "Alpha Tacos" moves it to the top, instantly');
 ok(await p.locator('.sheet').count()===0,'tapping the star does not open the recipe');
 ok(await p.locator('.rrow:has-text("Alpha Tacos") .starbtn.on').count()===1,'star shows as filled');
 await p.screenshot({path:SP+'/star_list.png'});
 // saved on the server, shared, and does not change the "edited" order of the others
 const sv=(await call(aly,'/recipes')).j.recipes;
 ok(sv[0].title==='Alpha Tacos'&&sv[0].starred===1&&sv.slice(1).map(r=>r.title).join('|')==='Charlie Soup|Bravo Pasta','server keeps it: the other phone sees the same order');
 // a second star: both on top, newest-edited first among them
 await p.locator('.rrow:has-text("Bravo Pasta") .starbtn').click(); await p.waitForTimeout(400);
 ok(await order()==='Bravo Pasta|Alpha Tacos|Charlie Soup','two starred recipes sit on top (most recently edited first), then the rest');
 // filter chip
 ok(await p.locator('[data-a=recStarFilter]').count()===1,'"★ Starred" chip appears once something is starred');
 await p.click('[data-a=recStarFilter]'); ok(await order()==='Bravo Pasta|Alpha Tacos','"★ Starred" shows only the starred recipes');
 await p.click('[data-a=recStarFilter]'); ok((await p.locator('.rrow').count())===3,'tap the chip again: everything is back');
 // survives a full reload
 await p.reload(); await p.waitForSelector('#tabs:not([hidden])'); await p.click('[data-tab=recipes]'); await p.waitForSelector('.rrow');
 ok(await order()==='Bravo Pasta|Alpha Tacos|Charlie Soup','after a full reload: still starred and on top');
 // star inside the recipe
 await p.click('.rrow:has-text("Charlie Soup")'); await p.waitForSelector('#r_star');
 await p.click('#r_star'); await p.waitForSelector('#r_star.on'); await p.click('[data-a=closeSheet]'); await p.waitForTimeout(600);
 await p.reload(); await p.waitForSelector('#tabs:not([hidden])'); await p.click('[data-tab=recipes]'); await p.waitForSelector('.rrow');
 ok((await order()).startsWith('Charlie Soup')||(await p.locator('.rrow:has-text("Charlie Soup") .starbtn.on').count())===1,'the star inside the recipe works too (Charlie is now starred)');
 // unstar all -> chip disappears
 for (const t of ['Alpha Tacos','Bravo Pasta','Charlie Soup']) { await p.locator(`.rrow:has-text("${t}") .starbtn.on`).click(); await p.waitForTimeout(250); }
 ok(await p.locator('[data-a=recStarFilter]').count()===0&&await order()==='Charlie Soup|Bravo Pasta|Alpha Tacos','unstarring everything: chip hides, order returns to newest first');
 for (const r of (await call(will,'/recipes')).j.recipes) await call(will,'/recipes/'+r.id,'DELETE');
 console.log('errors',JSON.stringify(errs));await browser.close();})();
