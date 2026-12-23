const { chromium } = require('playwright');
const SP = process.argv[2];
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:844},hasTouch:true,isMobile:true});const p=await ctx.newPage();
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
await p.waitForSelector('.srow');
for (const f of ['label.jpg','barcode.jpg']) { await p.setInputFiles('#shopCam',SP+'/'+f);await p.waitForSelector('#p_name');console.log(f,'->name:',JSON.stringify(await p.inputValue('#p_name')),'img:',await p.locator('.sheet img.photo').count()); await p.click('[data-a=closeSheet]'); }
await b.close();})();
