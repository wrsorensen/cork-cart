const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:700},hasTouch:true,isMobile:true});const p=await ctx.newPage();
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.waitForSelector('#tabs:not([hidden])');
await p.click('[data-tab=recipes]'); await p.waitForSelector('.rrow');
await p.waitForFunction(()=>document.querySelectorAll('#recChips .chip').length>0,null,{timeout:15000}).catch(()=>{});
const chips=await p.locator('#recChips .chip').allTextContents();
console.log((chips.includes('shrimp')?'PASS':'FAIL'),'an older recipe with no tags got tagged in the background; chips:',chips.join(', '));
await b.close();})();
