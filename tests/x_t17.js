const { chromium } = require('playwright');
const SP = process.argv[2];
const B='http://localhost:8787/api';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
async function login(uid,pin){const r=await fetch(B+'/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:uid,pin})});return r.headers.get('set-cookie').split(';')[0];}
const call=async(ck,path,method='GET',body)=>{const r=await fetch(B+path,{method,headers:{'content-type':'application/json',cookie:ck},body:body?JSON.stringify(body):undefined});return {status:r.status,j:await r.json().catch(()=>({}))};};
(async()=>{
 // clean slate for this test
 const will=await login(1,'1234'), aly=await login(2,'5678');
 for (const ck of [will,aly]) for (const d of (await call(ck,'/dislikes')).j.dislikes) await call(ck,'/dislikes/'+d.id,'DELETE');
 for (const r of (await call(will,'/recipes')).j.recipes) await call(will,'/recipes/'+r.id,'DELETE');
 await call(aly,'/dislikes','POST',{item:'mushrooms'});
 const rec=await call(will,'/recipes','POST',{title:'Stroganoff Test',ingredients:['1 lb beef','1 cup light sour cream','8 oz sliced mushrooms','2 cups egg noodles','Milk'],steps:['Cook.']});
 const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
 p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[134]|404|50[23]/.test(m.text()))errs.push(m.text())});
 await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.click('[data-tab=shop]').then(()=>0); await p.waitForSelector('.srow');
 // matching rules (in the page itself)
 const m=await p.evaluate(()=>[
   nlMatches('1 cup light sour cream','sour cream'), nlMatches('Sour Cream','sour cream'), nlMatches('8 oz cream cheese','sour cream'),
   nlMatches('hamburger buns','ham'), nlMatches('2 tomatoes','tomato'), nlMatches('green olives','olive'), nlMatches('Cilantro, chopped','cilantro'), nlMatches('crema','sour cream')]);
 ok(JSON.stringify(m)===JSON.stringify([true,true,false,false,true,true,true,false]),'word matching: sour cream yes; cream cheese no; ham vs hamburger no; tomatoes/olives yes ('+m.join(',')+')');
 // profile = menu: my no list
 await p.click('#who'); await p.waitForSelector('#nl_new');
 ok(/Cork & Cart v\d+\.\d+\.\d+/.test(await p.textContent('.sheet')),'profile sheet shows version + My no list');
 ok(/Alysha's no list/.test(await p.textContent('.sheet'))&&/mushrooms/.test(await p.textContent('.sheet')),"Alysha's no list is visible (read-only)");
 await p.fill('#nl_new','sour cream'); await p.press('#nl_new','Enter'); await p.waitForSelector('.nlrow:has-text("sour cream")');
 await p.fill('#nl_new','cilantro'); await p.press('#nl_new','Enter'); await p.waitForSelector('.nlrow:has-text("cilantro")');
 await p.click('.nlrow:has-text("cilantro") .ibtn'); await p.waitForFunction(()=>!document.querySelector('#nl_list').textContent.includes('cilantro')&&document.querySelectorAll('.nlrow').length===1);
 ok(true,'add + remove items on my no list');
 await p.screenshot({path:SP+'/nolist_profile.png'});
 // cannot delete someone else's
 const aid=(await call(aly,'/dislikes')).j.dislikes[0].id; await call(will,'/dislikes/'+aid,'DELETE');
 ok((await call(aly,'/dislikes')).j.dislikes.some(d=>d.id===aid),"can't delete another person's entries");
 await p.click('[data-a=closeSheet]');
 // recipe editor warns
 await p.click('[data-tab=recipes]'); await p.waitForSelector('.rrow:has-text("Stroganoff")'); await p.click('.rrow:has-text("Stroganoff")'); await p.waitForSelector('#r_ing');
 const w=await p.textContent('#r_nowarn'); ok(/sour cream \(Will\)/.test(w)&&/mushrooms \(Alysha\)/.test(w),'editor warns: '+w.trim());
 await p.fill('#r_ing','1 lb beef\nMilk'); ok((await p.textContent('#r_nowarn')).trim()==='','warning clears when the ingredients change');
 await p.fill('#r_ing','1 lb beef\n1 cup light sour cream\n8 oz sliced mushrooms\n2 cups egg noodles\nMilk');
 // picker
 await p.click('[data-a=recipeShop]'); await p.waitForSelector('#overlay .pickrow');
 const rows=await p.locator('#overlay .pickrow').evaluateAll(r=>r.map(x=>({n:x.querySelector('.sn').value,c:x.querySelector('input[type=checkbox]').checked,w:(x.querySelector('.nowarn')||{}).textContent||''})));
 const sc=rows.find(r=>/sour cream/i.test(r.n)), mu=rows.find(r=>/mushroom/i.test(r.n)), beef=rows.find(r=>/beef/i.test(r.n));
 ok(sc.c===false&&/You don't like this/.test(sc.w),'sour cream (my own no list): unticked + "You don\'t like this"');
 ok(mu.c===false&&/Alysha doesn't like this/.test(mu.w),'mushrooms: unticked + "Alysha doesn\'t like this"');
 ok(beef.c===true&&beef.w==='','beef: normal, ticked, no warning');
 await p.screenshot({path:SP+'/nolist_picker.png'});
 // swap
 await p.locator('#overlay .pickrow:has-text("Sour cream") [data-a=swapIngredient]').click(); await p.waitForSelector('[data-a=useSwap]');
 ok(await p.locator('[data-a=useSwap]').count()===3,'3 swap suggestions offered');
 await p.screenshot({path:SP+'/nolist_swap.png'});
 await p.click('[data-a=useSwap][data-name="Greek Yogurt"]');
 const sw=await p.locator('#overlay .pickrow:has(.nowarn:has-text("Swapped"))').evaluate(x=>({n:x.querySelector('.sn').value,c:x.querySelector('input[type=checkbox]').checked,q:x.querySelector('.sq').value,line:x.querySelector('.scanrow').dataset.line}));
 ok(sw.n==='Greek Yogurt'&&sw.c===true&&sw.q==='1 cup','swap applied: Greek Yogurt, ticked, amount kept ('+sw.q+')');
 await p.click('[data-a=addIngredients]'); await p.waitForSelector('#toast.show');
 const lists=(await call(will,'/lists')).j; const items=(await call(will,'/shop/'+lists.shop[0].id)).j.items.filter(i=>i.recipe_title==='Stroganoff Test');
 ok(items.some(i=>i.name==='Greek Yogurt'&&/swapped to Greek Yogurt/.test(i.notes))&&!items.some(i=>/sour cream/i.test(i.name))&&!items.some(i=>/mushroom/i.test(i.name)),'list got Greek Yogurt (note keeps the original); sour cream + mushrooms not added ('+items.map(i=>i.name).join(', ')+')');
 // cleanup
 await call(will,'/shop/remove-recipe','POST',{list_id:lists.shop[0].id,recipe_title:'Stroganoff Test'});
 await call(will,'/recipes/'+rec.j.id,'DELETE');
 for (const ck of [will,aly]) for (const d of (await call(ck,'/dislikes')).j.dislikes) await call(ck,'/dislikes/'+d.id,'DELETE');
 console.log('errors',JSON.stringify(errs));await b.close();})();
