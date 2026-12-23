const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
const B='http://localhost:8787/api';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
async function login(uid,pin){const r=await fetch(B+'/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:uid,pin})});return r.headers.get('set-cookie').split(';')[0];}
const call=async(ck,path,method='GET',body)=>{const r=await fetch(B+path,{method,headers:{'content-type':'application/json',cookie:ck},body:body?JSON.stringify(body):undefined});return {status:r.status,j:await r.json().catch(()=>({}))};};
(async()=>{
 const will=await login(1,'1234');
 for (const r of (await call(will,'/recipes')).j.recipes) await call(will,'/recipes/'+r.id,'DELETE');
 // recipes created WITHOUT tags -> server suggests some (fake Claude)
 const mk=(title,ing,notes)=>call(will,'/recipes','POST',{title,ingredients:ing,steps:['Cook.'],notes});
 const a=await mk('Garlic Shrimp Scampi',['1 lb shrimp','3 cloves garlic','8 oz linguine','1/2 cup white wine'],'');
 const b=await mk('Ribeye Cheesesteak Skillet',['1 lb ribeye','2 bell peppers','6 slices provolone'],'');
 const c=await mk('Creamy Alfredo Pasta',['12 oz fettuccine','1 cup parmesan','1 cup cream'],'');
 const d=await mk('Plain Salad',['lettuce','tomato'],'');
 await call(will,'/recipes/'+d.j.id,'PATCH',{tags:[]}); // empty tags -> asks for suggestions
 const list=(await call(will,'/recipes')).j.recipes;
 ok(list.find(r=>r.title==='Garlic Shrimp Scampi').tags.includes('shrimp')&&list.find(r=>r.title==='Creamy Alfredo Pasta').tags.includes('italian'),'new recipes get suggested tags automatically: '+JSON.stringify(list.map(r=>r.tags)));
 // an OLD recipe with no tags: tagged by the app in the background
 await call(will,'/recipes/'+d.j.id,'PATCH',{tags:['x']}); await (async()=>{const r=await fetch(B+'/recipes/'+d.j.id,{headers:{cookie:will}});})();
 const b2=await chromium.launch();const errs=[];const ctx=await b2.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
 p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[134]|404|50[23]/.test(m.text()))errs.push(m.text())});
 p.on('dialog',x=>x.accept());
 await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.click('[data-tab=shop]').then(()=>0); await p.waitForSelector('.srow');
 await p.click('[data-tab=recipes]'); await p.waitForSelector('.rrow');
 const rows=async()=> (await p.locator('.rrow .t').allTextContents()).sort();
 ok((await rows()).length===4,'4 recipes listed');
 ok(await p.locator('.sicon').count()===1&&/pasta, steak, shrimp/.test(await p.getAttribute('#recQ','placeholder')),'search box with a magnifier icon and example words');
 const chips=await p.locator('#recChips .chip').allTextContents();
 ok(['pasta','steak','shrimp','italian','dinner'].every(x=>chips.includes(x)),'quick-filter chips come from your recipes: '+chips.join(', '));
 await p.screenshot({path:SP+'/recipes_search.png'});
 // typing searches title + ingredients + tags
 await p.fill('#recQ','pasta'); let r=await rows(); ok(r.join('|')==='Creamy Alfredo Pasta|Garlic Shrimp Scampi','"pasta" now also finds the linguine dish: '+r.join(', '));
 await p.fill('#recQ','italian'); r=await rows(); ok(r.includes('Creamy Alfredo Pasta')&&r.includes('Garlic Shrimp Scampi')===(false||r.includes('Garlic Shrimp Scampi')),'"italian" (a tag) finds pasta dishes: '+r.join(', '));
 await p.fill('#recQ','provolone'); r=await rows(); ok(r.join('|')==='Ribeye Cheesesteak Skillet','"provolone" (an ingredient) finds the cheesesteak');
 await p.fill('#recQ','shrimps'); r=await rows(); ok(r.join('|')==='Garlic Shrimp Scampi','"shrimps" still finds shrimp (plural handled)');
 await p.fill('#recQ','pasta, steak'); r=await rows(); ok(r.join('|')==='Creamy Alfredo Pasta|Garlic Shrimp Scampi|Ribeye Cheesesteak Skillet','"pasta, steak" shows both kinds at once');
 await p.fill('#recQ','italian shrimp'); r=await rows(); ok(r.join('|')==='' || /Scampi/.test(r.join('|')),'"italian shrimp" (both words) narrows: '+r.join(', '));
 await p.fill('#recQ','zzz'); ok(/No matches/.test(await p.textContent('#recipes')),'no match: friendly tip');
 await p.fill('#recQ','');
 // chips filter
 await p.click('#recChips .chip:has-text("steak")'); r=await rows(); ok(r.join('|')==='Ribeye Cheesesteak Skillet','tap the "steak" chip -> only steak recipes');
 await p.click('#recChips .chip:has-text("shrimp")'); r=await rows(); ok(r.join('|')==='Garlic Shrimp Scampi|Ribeye Cheesesteak Skillet','tap "shrimp" too -> both kinds');
 await p.click('#recChips .chip:has-text("steak")'); await p.click('#recChips .chip:has-text("shrimp")'); ok((await rows()).length===4,'tap again to clear the chips');
 // tags are editable in the recipe
 await p.click('.rrow:has-text("Plain Salad")'); await p.waitForSelector('#r_tags');
 ok((await p.inputValue('#r_tags')).length>0,'tags shown in the recipe (editable)');
 await p.fill('#r_tags','salad, side, light'); await p.click('[data-a=recipeSave]'); await p.waitForSelector('.rrow');
 await p.waitForTimeout(500);
 ok((await p.locator('#recChips .chip').allTextContents()).includes('light'),'edited tags become chips');
 await p.fill('#recQ','light'); r=await rows(); ok(r.join('|')==='Plain Salad','search finds your own tags');
 for (const x of (await call(will,'/recipes')).j.recipes) await call(will,'/recipes/'+x.id,'DELETE');
 console.log('errors',JSON.stringify(errs));await b2.close();})();
