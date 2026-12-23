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
 const rec=await call(will,'/recipes','POST',{title:'Philly Cheesesteak Skillet',source_url:'https://www.facebook.com/reel/123456789',notes:'ribeye, provolone, peppers + onions, no bread',ingredients:[],steps:[]});
 const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
 p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[134]|404|50[23]/.test(m.text()))errs.push(m.text())});
 p.on('dialog',d=>d.accept());
 await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.waitForSelector('.srow');
 await p.click('[data-tab=recipes]'); await p.waitForSelector('.rrow:has-text("Philly")'); await p.click('.rrow:has-text("Philly")'); await p.waitForSelector('#r_ing');
 ok(await p.locator('[data-a=recipeFind]').count()===1,'"Find a similar recipe online" button in the recipe');
 const before=fs.readFileSync(SP+'/mock.log','utf8').split('\n').filter(l=>l.startsWith('FIND')).length;
 await p.click('[data-a=recipeFind]'); await p.waitForSelector('#overlay .fcard');
 const mock=fs.readFileSync(SP+'/mock.log','utf8').split('\n').filter(l=>l.startsWith('FIND')).slice(before);
 ok(mock.length===2 && /messages=1/.test(mock[0]) && /messages=2/.test(mock[1]),'long search handled: server continued after a pause_turn ('+mock.length+' calls)');
 ok(/web_search_2026/.test(mock[0]),'uses the web search tool: '+(mock[0].match(/tool=\S+/)||[''])[0]);
 const clue=mock[mock.length-1];
 ok(/Philly Cheesesteak Skillet/.test(clue)&&/ribeye, provolone/.test(clue)&&/facebook\.com/.test(clue),'all clues sent: title + notes + original link words');
 ok(await p.locator('#overlay .fcard').count()===1,'only the readable recipe is offered (unreadable ones dropped)');
 const t=await p.textContent('#overlay');
 ok(/Very close/.test(t)&&/uses chicken, not ribeye/.test(t)&&/one-pan skillet/.test(t),'shows how close + what matches + what differs');
 ok(/similar<\/b> recipes|similar recipes found online, not the exact one/.test(await p.innerHTML('#overlay'))&&/Searched for:.*philly cheesesteak skillet ribeye/.test(t),'says it is similar, not exact + shows what it searched for');
 ok(/couldn't import automatically/i.test(t),'unreadable pages listed as links only');
 await p.screenshot({path:SP+'/finder.png'});
 // nothing changed yet
 ok((await p.inputValue('#r_ing'))==='','nothing changed until you pick one');
 await p.click('[data-a=useFound]'); await p.waitForFunction(()=>!document.getElementById('overlay'));
 const ing=(await p.inputValue('#r_ing')).split('\n'), steps=(await p.inputValue('#r_steps')).split('\n');
 ok(ing.length===5&&steps.length===3,'ingredients + steps imported from the chosen page (5 / 3)');
 ok((await p.inputValue('#r_src'))==='http://127.0.0.1:8797/good','link now points to the recipe page used');
 const notes=await p.inputValue('#r_notes');
 ok(/ribeye, provolone/.test(notes)&&/Similar recipe from Test Kitchen \(not the exact one from the original post: https:\/\/www\.facebook\.com\/reel\/123456789\)/.test(notes),'notes keep your words + label it similar, keep the original link');
 ok(await p.locator('#r_cover img').count()===1,'dish picture added as the cover');
 await p.click('[data-a=recipeSave]'); await p.waitForSelector('.rrow:has-text("Philly")');
 const saved=(await call(will,'/recipes/'+rec.j.id)).j.recipe;
 ok(saved.ingredients.length===5&&saved.source_url==='http://127.0.0.1:8797/good'&&saved.photos.length===1,'saved to the recipe');
 // existing content -> asks before replacing
 await p.click('.rrow:has-text("Philly")'); await p.waitForSelector('#r_ing');
 let asked=false; p.removeAllListeners('dialog'); p.on('dialog',d=>{asked=/Replace/.test(d.message());d.dismiss();});
 await p.click('[data-a=recipeFind]'); await p.waitForSelector('#overlay .fcard'); await p.click('[data-a=useFound]'); await p.waitForTimeout(800);
 ok(asked&&(await p.inputValue('#r_ing')).split('\n').length===5&&await p.locator('#overlay').count()===1,'asks before replacing existing ingredients; Cancel changes nothing');
 // nothing-to-search guard
 await p.click('[data-a=closeOverlay]'); await p.click('[data-a=closeSheet]');
 await p.click('[data-a=addRecipe]'); await p.click('[data-a=recipeManual]'); await p.waitForSelector('#r_title'); await p.click('[data-a=recipeFind]'); await p.waitForSelector('#toast.show');
 ok(/Add a name/.test(await p.textContent('#toast')),'empty recipe: asks for a clue first (no wasted search)');
 // failure path
 await p.fill('#r_title','Test Failure'); await p.route('**/api/recipes/find',r=>r.fulfill({status:502,contentType:'application/json',body:JSON.stringify({error:"Couldn't search (test)."})}));
 await p.click('[data-a=recipeFind]'); await p.waitForFunction(()=>/Couldn't search/.test(document.getElementById('toast').textContent)); ok(true,'search failure shows a friendly message');
 await call(will,'/recipes/'+rec.j.id,'DELETE');
 console.log('errors',JSON.stringify(errs));await b.close();})();
