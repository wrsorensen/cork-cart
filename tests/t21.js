const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
const B='http://localhost:8787/api';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
async function login(uid,pin){const r=await fetch(B+'/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:uid,pin})});return r.headers.get('set-cookie').split(';')[0];}
const call=async(ck,path,method='GET',body)=>{const r=await fetch(B+path,{method,headers:{'content-type':'application/json',cookie:ck},body:body?JSON.stringify(body):undefined});return {status:r.status,j:await r.json().catch(()=>({}))};};
const finds=()=>fs.readFileSync(SP+'/mock.log','utf8').split('\n').filter(l=>l.startsWith('FIND')).length;
(async()=>{
 const will=await login(1,'1234'), aly=await login(2,'5678');
 for (const r of (await call(will,'/recipes')).j.recipes) await call(will,'/recipes/'+r.id,'DELETE');
 const rec=await call(will,'/recipes','POST',{title:'Philly Cheesesteak Skillet',notes:'ribeye, provolone, peppers',ingredients:[],steps:[]});
 const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
 p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[134]|404|50[23]/.test(m.text()))errs.push(m.text())});
 p.on('dialog',d=>d.accept());
 const open=async()=>{await p.click('[data-tab=recipes]'); await p.waitForSelector('.rrow'); await p.click('.rrow:has-text("Philly")'); await p.waitForSelector('#r_ing');};
 await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.waitForSelector('.srow');
 await open();
 ok((await p.textContent('#r_findbtn')).includes('Find a similar recipe online'),'before any search: "Find a similar recipe online"');
 // 1) first search -> results saved automatically
 const n0=finds(); await p.click('#r_findbtn'); await p.waitForSelector('#overlay .fcard'); const n1=finds();
 ok(n1-n0===2 && await p.locator('#overlay .fcard').count()===1,'first search ran (1 candidate)');
 ok(await p.locator('a.glink').count()===1&&await p.locator('[data-a=clearFound]').count()===1,'"Search Google for more" + "Clear these results" at the bottom');
 // 2) close WITHOUT choosing, leave the recipe, come back
 await p.click('[data-a=closeOverlay]'); ok((await p.textContent('#r_findbtn')).includes('Similar recipes (1 saved)'),'button now says "Similar recipes (1 saved)"');
 await p.click('[data-a=closeSheet]'); await open();
 ok((await p.textContent('#r_findbtn')).includes('Similar recipes (1 saved)'),'closed and reopened: results are still there');
 const n2=finds(); await p.click('#r_findbtn'); await p.waitForSelector('#overlay .fcard');
 ok(finds()===n2 && await p.locator('#overlay .fcard').count()===1,'reopening shows the saved result instantly (no new search, no new cost)');
 // 3) "Find another" is now a ready-made Google search (free)
 ok(await p.locator('[data-a=findAnother]').count()===0,'no paid "Find another recipe" button any more');
 const g=await p.locator('a.glink').getAttribute('href');
 ok(/^https:\/\/www\.google\.com\/search\?q=/.test(g)&&/philly%20cheesesteak%20skillet%20ribeye%20provolone%20peppers/.test(g)&&/recipe/.test(g),'"Search Google for more" opens a pre-filled search from the clues: '+decodeURIComponent(g.split('q=')[1]));
 ok(await p.locator('a.glink').getAttribute('target')==='_blank','opens outside the app');
 ok(/Other searches to try:/.test(await p.textContent('#overlay')),'other query ideas listed as links');
 await p.screenshot({path:SP+'/finder2.png'});
 // 4) persisted on the server; Alysha sees it too
 const srv=(await call(aly,'/recipes/'+rec.j.id)).j.recipe.suggestions;
 ok(srv&&srv.candidates.length===1&&srv.found_at>0,"saved on the server: the other phone sees the results");
 // 5) browser reload still has them
 await p.reload(); await p.waitForSelector('#tabs:not([hidden])'); await open();
 ok((await p.textContent('#r_findbtn')).includes('(1 saved)'),'after a full reload: still "(1 saved)"');
 // 6) use a saved one
 await p.click('#r_findbtn'); await p.waitForSelector('#overlay .fcard'); await p.locator('#overlay .fcard').first().locator('[data-a=useFound]').click(); await p.waitForFunction(()=>!document.getElementById('overlay'));
 ok((await p.inputValue('#r_ing')).split('\n').length===5,'"Use this recipe" works from the saved list (5 ingredients)');
 // 7) clear
 await p.click('#r_findbtn'); await p.waitForSelector('[data-a=clearFound]'); await p.click('[data-a=clearFound]'); await p.waitForTimeout(500);
 ok((await p.textContent('#r_findbtn')).includes('Find a similar recipe online')&&(await call(will,'/recipes/'+rec.j.id)).j.recipe.suggestions===null,'Clear removes them (button resets, server cleared)');
 await p.click('[data-a=closeSheet]');
 // 8) unsaved NEW recipe: results are kept when you tap save
 await p.click('[data-a=addRecipe]'); await p.click('[data-a=recipeManual]'); await p.waitForSelector('#r_title');
 await p.fill('#r_title','Fresh Idea Skillet'); await p.fill('#r_notes','ribeye provolone'); await p.click('#r_findbtn'); await p.waitForSelector('#overlay .fcard');
 ok(/Tap ✓ to save the recipe/.test(await p.textContent('#overlay')),'unsaved recipe: tells you to tap ✓ to keep the results');
 await p.click('[data-a=closeOverlay]'); await p.click('[data-a=recipeSave]'); await p.waitForSelector('.rrow:has-text("Fresh Idea")');
 const fresh=(await call(will,'/recipes')).j.recipes.find(r=>r.title==='Fresh Idea Skillet');
 ok((await call(will,'/recipes/'+fresh.id)).j.recipe.suggestions?.candidates?.length===1,'new recipe saved together with its results');
 for (const r of (await call(will,'/recipes')).j.recipes) await call(will,'/recipes/'+r.id,'DELETE');
 console.log('errors',JSON.stringify(errs));await b.close();})();
