const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
const B='http://localhost:8787/api';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
async function login(uid,pin){const r=await fetch(B+'/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:uid,pin})});return r.headers.get('set-cookie').split(';')[0];}
const call=async(ck,path,method='GET',body)=>{const r=await fetch(B+path,{method,headers:{'content-type':'application/json',cookie:ck},body:body?JSON.stringify(body):undefined});return {status:r.status,j:await r.json().catch(()=>({}))};};
const CAPTION='🔥 EASY TACOS 🌮\n📌 1 lb ground beef\n📌 1 packet taco seasoning\n📌 8 taco shells\nBrown the beef, fill shells 😋\n#tacos #easydinner follow @someone link in bio';
(async()=>{
 const will=await login(1,'1234');
 for (const r of (await call(will,'/recipes')).j.recipes) await call(will,'/recipes/'+r.id,'DELETE');
 const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
 p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[134]|404|50[23]/.test(m.text()))errs.push(m.text())});
 p.on('dialog',d=>d.accept());
 await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.waitForSelector('.srow');
 const lines=()=>fs.readFileSync(SP+'/mock.log','utf8').split('\n').filter(l=>l.startsWith('READ'));
 // A) caption pasted in the Add a recipe screen, with a link we cannot read
 await p.click('[data-tab=recipes]'); await p.click('[data-a=addRecipe]'); await p.waitForSelector('#r_text');
 ok(await p.locator('#r_text').isVisible(),'Add a recipe has a caption/recipe text box');
 await p.fill('#r_url','http://127.0.0.1:8797/blocked'); await p.fill('#r_text',CAPTION);
 const before=lines().length; await p.click('[data-a=recipeRead]'); await p.waitForSelector('#r_title');
 ok((await p.inputValue('#r_title'))==='Caption Tacos'&&(await p.inputValue('#r_ing')).split('\n').length===3&&(await p.inputValue('#r_steps')).split('\n').length===2,'caption cleaned into a name + 3 ingredients + 2 steps');
 const sent=lines().slice(before).join(' ');
 ok(/EASY TACOS/.test(sent)&&/#tacos/.test(sent),'the full pasted text (hashtags, emojis and all) is sent for cleaning: '+sent.slice(0,70));
 ok(/Couldn't read that link/.test(await p.textContent('.warnbox')),'blocked link still shows its friendly warning');
 await p.click('[data-a=closeSheet]'); await p.waitForTimeout(300);
 // B) link only, cannot be read: tip + paste button inside the recipe
 await p.click('[data-a=addRecipe]'); await p.fill('#r_url','http://127.0.0.1:8797/blocked'); await p.click('[data-a=recipeRead]'); await p.waitForSelector('#r_title');
 ok(/Tip: if the ingredients are written under the video/.test(await p.textContent('.sheet')),'unreadable link, no ingredients: tip points to Paste');
 ok(await p.locator('[data-a=recipePaste]').count()===1,'"Paste a caption or ingredient list" button in the recipe');
 await p.fill('#r_title','Reel Tacos'); await p.click('[data-a=recipePaste]'); await p.waitForSelector('#paste_text');
 await p.fill('#paste_text',CAPTION); await p.click('[data-a=recipePasteGo]'); await p.waitForFunction(()=>!document.getElementById('overlay'));
 ok((await p.inputValue('#r_ing')).split('\n').join('|')==='1 lb ground beef|1 packet taco seasoning|8 taco shells','paste -> clean ingredient list in the recipe');
 ok((await p.inputValue('#r_title'))==='Reel Tacos','your own title is kept (not overwritten)');
 await p.screenshot({path:SP+'/paste_done.png'});
 // C) replacing existing ingredients asks first
 let asked=false; p.removeAllListeners('dialog'); p.on('dialog',d=>{asked=/Replace the current/.test(d.message());d.dismiss();});
 await p.fill('#r_ing','2 cups something else'); await p.click('[data-a=recipePaste]'); await p.fill('#paste_text',CAPTION); await p.click('[data-a=recipePasteGo]'); await p.waitForTimeout(800);
 ok(asked&&(await p.inputValue('#r_ing'))==='2 cups something else','existing ingredients: asks before replacing; Cancel keeps them');
 // D) text with no recipe
 p.removeAllListeners('dialog'); p.on('dialog',d=>d.accept());
 await p.fill('#paste_text','NO RECIPE HERE just a funny cat video'); await p.click('[data-a=recipePasteGo]'); await p.waitForFunction(()=>/No recipe found|Couldn't find a recipe/.test(document.getElementById('paste_msg').textContent));
 ok(true,'no recipe in the text: clear message, nothing changed: '+(await p.textContent('#paste_msg')).trim());
 ok((await p.inputValue('#r_ing'))==='2 cups something else','nothing changed after the "no recipe" result');
 await p.click('[data-a=closeOverlay]');
 // E) save keeps it
 await p.fill('#r_ing','1 lb ground beef\n8 taco shells'); await p.click('[data-a=recipeSave]'); await p.waitForSelector('.rrow:has-text("Reel Tacos")');
 // F) text-only add (no link, no screenshot)
 await p.click('[data-a=addRecipe]'); await p.fill('#r_text',CAPTION); await p.click('[data-a=recipeRead]'); await p.waitForSelector('#r_title');
 ok((await p.inputValue('#r_title'))==='Caption Tacos','text-only works (no link or screenshot needed)');
 await p.click('[data-a=closeSheet]');
 for (const r of (await call(will,'/recipes')).j.recipes) await call(will,'/recipes/'+r.id,'DELETE');
 console.log('errors',JSON.stringify(errs));await b.close();})();
