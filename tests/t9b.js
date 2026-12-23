const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});const p=await ctx.newPage();
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('.srow');
await p.route('**/api/shop/scan',r=>r.fulfill({status:502,contentType:'application/json',body:JSON.stringify({error:"Couldn't read the photo (test)."})}));
await p.setInputFiles('#shopPick',process.argv[2]+'/label.jpg');
await p.waitForSelector('#toast.show');console.log('toast:',await p.textContent('#toast'));
console.log('busy hidden:',await p.locator('#busy').isHidden());await b.close();})();
