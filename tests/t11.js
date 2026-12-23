const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:500},deviceScaleFactor:2,hasTouch:true,isMobile:true});const p=await ctx.newPage();
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('.srow');await p.setInputFiles('#shopCam',process.argv[2]+'/label.jpg');await p.waitForSelector('#p_name');
await p.fill('#p_name','Pineapple Juice Shot');await p.click('[data-a=addPhotoItem]');await p.waitForFunction(()=>!document.querySelector('.sheet'));
const row=p.locator('.srow:has(.sname:has-text("Pineapple Juice Shot"))');await row.scrollIntoViewIfNeeded();await p.waitForTimeout(400);
await p.screenshot({path:process.argv[2]+'/photo_row2.png'});
await row.locator('.sname').click();await p.waitForSelector('[data-a=delShop]');await p.click('[data-a=delShop]');await b.close();})();
