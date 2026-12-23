const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();
for (const scheme of ['dark','light']) {
  const ctx=await b.newContext({colorScheme:scheme,viewport:{width:390,height:700},deviceScaleFactor:2,hasTouch:true,isMobile:true});const p=await ctx.newPage();
  await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.click('[data-tab=shop]').then(()=>0); await p.waitForSelector('.srow');
  const l=await (await ctx.request.get('http://localhost:8787/api/lists')).json();
  await ctx.request.post('http://localhost:8787/api/shop/bulk',{data:{list_id:l.shop[0].id,recipe_title:'Skillet Chicken & Rice',items:[{name:'Rice',qty:'2 cups',notes:'2 cups cooked rice'},{name:'Chicken thighs',qty:'1 lb'}]}});
  await p.reload(); await p.waitForSelector('.rtag'); await p.locator('.srow:has(.rtag)').first().scrollIntoViewIfNeeded();
  await p.screenshot({path:process.argv[2]+'/contrast_'+scheme+'.png'});
  const color=await p.locator('.rtag').first().evaluate(e=>getComputedStyle(e).color); console.log(scheme,'rtag color',color);
  await ctx.request.post('http://localhost:8787/api/shop/remove-recipe',{data:{list_id:l.shop[0].id,recipe_title:'Skillet Chicken & Rice'}});
  await ctx.close();}
await b.close();})();
