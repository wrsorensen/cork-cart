const { chromium } = require('playwright');
const fs = require('fs');
const SP = process.argv[2];
const ok=(c,m)=>{console.log((c?'PASS ':'FAIL ')+m); if(!c) process.exitCode=1;};
const PH='http://localhost:8787/api/photo/';
(async()=>{const b=await chromium.launch();const errs=[];const ctx=await b.newContext({viewport:{width:390,height:844},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});const p=await ctx.newPage();
p.on('pageerror',e=>errs.push(e.message));p.on('console',m=>{if(m.type()==='error'&&!/40[134]|404|50[23]/.test(m.text()))errs.push(m.text())});
p.on('dialog',d=>d.accept());
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('.srow');
ok((await p.locator('#tabs button').allTextContents()).map(x=>x.replace(/[^A-Za-z-]/g,'')).join()==='Shop,Recipes,Wine,To-Do','tab order: Shop, Recipes, Wine, To-Do');
await p.click('[data-tab=recipes]'); await p.waitForSelector('#recQ');
ok(/No recipes yet/.test(await p.textContent('#recipes')),'empty state');
// --- 2 screenshots -> read
await p.click('[data-a=addRecipe]'); await p.waitForSelector('#r_files',{state:'attached'});
await p.setInputFiles('#r_files',[SP+'/label.jpg',SP+'/can_barcode.jpg']); await p.waitForFunction(()=>document.querySelectorAll('#r_thumbs .th').length===2);
ok(true,'two screenshots added as thumbnails');
const keys=await p.locator('#r_thumbs img').evaluateAll(l=>l.map(i=>i.getAttribute('src').split('/').pop()));
await p.click('[data-a=recipeRead]'); await p.waitForSelector('#r_title');
ok((await p.inputValue('#r_title'))==='Test Chili (2 pages)','read BOTH screenshots (title proves the model got 2 images)');
ok((await p.inputValue('#r_ing')).split('\n').length===5,'5 ingredients, one per line');
ok(await p.locator('#r_cover img').count()===1 && await p.locator('#r_thumbs .th').count()===2,'cover picture + both screenshots kept');
await p.screenshot({path:SP+'/rec_editor.png'});
await p.click('[data-a=recipeSave]'); await p.waitForSelector('.rrow');
ok((await p.textContent('.rrow .t'))==='Test Chili (2 pages)' && /background-image/.test(await p.getAttribute('.rrow .rth','style')),'saved: row with title + picture');
// --- ingredients -> shopping, tagged
await p.click('.rrow'); await p.waitForSelector('#r_ing');
await p.click('[data-a=recipeShop]'); await p.waitForSelector('#overlay .scanrow');
const parsed=await p.locator('#overlay .scanrow').evaluateAll(r=>r.map(x=>[x.querySelector('.sn').value,x.querySelector('.sq').value,x.querySelector('input[type=checkbox]').checked]));
console.log('  parsed:',JSON.stringify(parsed));
ok(parsed[0][0]==='All-purpose flour'&&parsed[0][1]==='2 cups','"2 cups all-purpose flour" -> All-purpose flour / 2 cups');
ok(parsed[2][0]==='Garlic'&&parsed[2][1]==='3 cloves','"3 cloves garlic, minced" -> Garlic / 3 cloves');
ok(parsed[4][0]==='Kidney beans'&&/14 oz/.test(parsed[4][1]),'"1 (14 oz) can kidney beans" -> Kidney beans / 1 (14 oz) can');
ok(parsed[3][2]===false,'Milk already on the list -> unticked');
await p.locator('#overlay .scanrow').nth(1).locator('input[type=checkbox]').check(); await p.locator('#overlay .scanrow').nth(2).locator('input[type=checkbox]').check(); // beef + garlic are already on my test list: tick them on purpose
await p.screenshot({path:SP+'/rec_picker.png'});
ok(await p.locator('#sheetRoot .sheet').count()===1,'recipe editor still open underneath (edits are safe)');
await p.click('[data-a=addIngredients]'); await p.waitForSelector('#toast.show');
await p.click('[data-a=closeSheet]'); 
await p.click('[data-tab=shop]'); await p.waitForSelector('.srow .rtag');
const tagged=await p.locator('.srow:has(.rtag)').count();
ok(tagged===4,'4 items on the list say "for Test Chili (2 pages)" ('+tagged+')');
ok(/for Test Chili/.test(await p.locator('.rtag').first().textContent()),'tag text visible on the row');
await p.screenshot({path:SP+'/rec_shoplist.png'});
// check one off, then "changed my mind"
await p.locator('.srow:has(.rtag):has-text("Garlic") .check').click(); await p.waitForTimeout(500);
await p.locator('.srow:has(.rtag):has-text("Ground beef") .sname').click(); await p.waitForSelector('[data-a=removeRecipeItems]');
await p.screenshot({path:SP+'/rec_card.png'});
await p.click('[data-a=removeRecipeItems]'); await p.waitForFunction(()=>!document.querySelector('.sheet'));
await p.waitForTimeout(600);
const left=await p.locator('.srow:has(.rtag)').allTextContents();
ok(left.length===1&&/Garlic/.test(left[0]),'removed the unchecked recipe items; the one already in the cart (Garlic) stays');
await p.locator('.srow.done:has-text("Garlic") .sname').click(); await p.waitForSelector('[data-a=delShop]'); await p.click('[data-a=delShop]'); await p.waitForTimeout(400);
// --- link with a real recipe page
await p.click('[data-tab=recipes]'); await p.click('[data-a=addRecipe]'); await p.waitForSelector('#r_url');
await p.fill('#r_url','http://127.0.0.1:8797/good'); await p.click('[data-a=recipeRead]'); await p.waitForSelector('#r_title');
ok((await p.inputValue('#r_title'))==='Skillet Chicken & Rice','link: recipe name read from the page');
ok((await p.inputValue('#r_ing')).split('\n').length===5 && (await p.inputValue('#r_steps')).split('\n').length===3,'link: 5 ingredients, 3 steps (incl. grouped steps)');
const cover=await p.locator('#r_cover img').getAttribute('src'); const cb=(await (await ctx.request.get('http://localhost:8787'+cover)).body()).length;
ok(cb===fs.statSync(SP+'/borrowed.jpg').size,'link: dish picture saved as the cover');
ok(await p.locator('#r_open').isVisible(),'link: "Open original" shown');
await p.click('[data-a=recipeSave]'); await p.waitForSelector('.rrow:has-text("Skillet")');
// --- og-only link
await p.click('[data-a=addRecipe]'); await p.fill('#r_url','http://127.0.0.1:8797/ogonly'); await p.click('[data-a=recipeRead]'); await p.waitForSelector('#r_title');
ok(/readable recipe/.test(await p.textContent('.warnbox'))&&(await p.inputValue('#r_title'))==='Cool Pasta Reel'&&(await p.inputValue('#r_ing'))==='','og-only link: title + picture, honest warning, nothing invented');
await p.click('[data-a=closeSheet]'); await p.waitForTimeout(400);
// --- blocked (social-style) link + 1 screenshot
await p.click('[data-a=addRecipe]'); await p.fill('#r_url','http://127.0.0.1:8797/blocked'); await p.setInputFiles('#r_files',[SP+'/label.jpg']); await p.waitForFunction(()=>document.querySelectorAll('#r_thumbs .th').length===1);
const k1=(await p.locator('#r_thumbs img').getAttribute('src')).split('/').pop();
await p.click('[data-a=recipeRead]'); await p.waitForSelector('#r_title');
const w=await p.textContent('.warnbox'); ok(/Couldn't read that link/.test(w)&&/cut off/.test(w),'blocked link: friendly warning + "looks cut off" note kept');
ok((await p.inputValue('#r_title'))==='Test Chili (1 pages)','blocked link: still read from the screenshot');
await p.click('[data-a=closeSheet]'); await p.waitForTimeout(600);
ok((await ctx.request.get(PH+k1)).status()===404,'closing without saving deletes the uploaded screenshot');
// --- remove a screenshot in the add sheet
await p.click('[data-a=addRecipe]'); await p.setInputFiles('#r_files',[SP+'/label.jpg']); await p.waitForFunction(()=>document.querySelectorAll('#r_thumbs .th').length===1);
const k2=(await p.locator('#r_thumbs img').getAttribute('src')).split('/').pop();
await p.click('#r_thumbs .x'); await p.waitForTimeout(500);
ok(await p.locator('#r_thumbs .th').count()===0&&(await ctx.request.get(PH+k2)).status()===404,'✕ on a screenshot removes and deletes it');
await p.click('[data-a=closeSheet]');
// --- delete recipe -> photos deleted
const before=(await ctx.request.get(PH+keys[0])).status(); 
await p.click('.rrow:has-text("Test Chili")'); await p.waitForSelector('[data-a=recipeDelete]'); await p.click('[data-a=recipeDelete]'); await p.waitForTimeout(700);
ok(before===200&&(await ctx.request.get(PH+keys[0])).status()===404&&(await ctx.request.get(PH+keys[1])).status()===404,'deleting a recipe deletes its screenshots');
// cleanup other test recipes
for (const name of ['Skillet']) { const r=p.locator(`.rrow:has-text("${name}")`); if(await r.count()){ await r.first().click(); await p.waitForSelector('[data-a=recipeDelete]'); await p.click('[data-a=recipeDelete]'); await p.waitForTimeout(500);} }
// --- Android share target
const man=await (await ctx.request.get('http://localhost:8787/manifest.webmanifest')).json();
ok(man.share_target&&man.share_target.params.url==='url','manifest has the Android share target');
const p2=await ctx.newPage(); await p2.goto('http://localhost:8787/?title=Yum&text='+encodeURIComponent('Look at this https://example.com/r/42 so good'));
await p2.waitForSelector('#r_url'); ok((await p2.inputValue('#r_url'))==='https://example.com/r/42','Share menu: add sheet opens with the link already filled in');
ok(!/title=/.test(p2.url()),'address bar cleaned after sharing');
console.log('errors',JSON.stringify(errs));await b.close();})();
