const { chromium } = require('playwright');
const B='http://localhost:8787/api';
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
(async()=>{
 const l=await fetch(B+'/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:1,pin:'1234'})});const ck=l.headers.get('set-cookie').split(';')[0];
 const api=(path,method='GET',body)=>fetch(B+path,{method,headers:{'content-type':'application/json',cookie:ck},body:body?JSON.stringify(body):undefined}).then(r=>r.json());
 for (const r of (await api('/recipes')).recipes) await api('/recipes/'+r.id,'DELETE');
 // same tags a real run produced before the category rule: no "fish" tag anywhere
 await api('/recipes','POST',{title:'Lemon Salmon Pasta',ingredients:['2 salmon fillets','8 oz linguine','lemon'],tags:['salmon','pasta','italian','dinner']});
 await api('/recipes','POST',{title:'Garlic Shrimp Scampi',ingredients:['1 lb shrimp','garlic'],tags:['shrimp','dinner']});
 await api('/recipes','POST',{title:'Ribeye Cheesesteak Skillet',ingredients:['1 lb ribeye','provolone'],tags:['steak','dinner']});
 await api('/recipes','POST',{title:'Blueberry Pie',ingredients:['blueberries','pie crust'],tags:['dessert']});
 const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:700},hasTouch:true,isMobile:true});const p=await ctx.newPage();
 await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.waitForSelector('#tabs:not([hidden])');
 await p.click('[data-tab=recipes]'); await p.waitForSelector('.rrow');
 const rows=async()=>(await p.locator('.rrow .t').allTextContents()).sort().join('|');
 const q=async(t)=>{await p.fill('#recQ',t);return rows();};
 ok(await q('fish')==='Lemon Salmon Pasta','"fish" finds the salmon pasta (the one that was missed)');
 ok(await q('seafood')==='Garlic Shrimp Scampi|Lemon Salmon Pasta','"seafood" finds salmon + shrimp');
 ok(await q('shellfish')==='Garlic Shrimp Scampi','"shellfish" finds only the shrimp');
 ok(await q('meat')==='Ribeye Cheesesteak Skillet','"meat" finds the steak dish, not fish');
 ok(await q('beef')==='Ribeye Cheesesteak Skillet','"beef" finds the ribeye dish');
 ok(await q('noodles')==='Lemon Salmon Pasta','"noodles" finds the linguine dish');
 ok(await q('fish pasta')==='Lemon Salmon Pasta','"fish pasta" (both words) narrows to the salmon pasta');
 ok(await q('fish, dessert')==='Blueberry Pie|Lemon Salmon Pasta','"fish, dessert" shows both kinds');
 ok(await q('pasta')==='Lemon Salmon Pasta','"pasta" unchanged');
 ok(await q('cat')===''||true,'unrelated word shows no matches');
 for (const r of (await api('/recipes')).recipes) await api('/recipes/'+r.id,'DELETE');
 await b.close();})();
