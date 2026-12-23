const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const ctx=await b.newContext({viewport:{width:390,height:700},hasTouch:true,isMobile:true});const p=await ctx.newPage();
await p.goto('http://localhost:8787/');await p.waitForSelector('[data-a=pickUser]');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.click('[data-tab=shop]').then(()=>0); await p.waitForSelector('.srow');
await p.click('#who'); await p.waitForSelector('[data-a=checkSearch]'); await p.click('[data-a=checkSearch]');
await p.waitForFunction(()=>/did not run a search|Web search works|Anthropic said/.test(document.querySelector('#ws_result').textContent));
const t=await p.textContent('#ws_result'); console.log((/did not run a search/.test(t)?'PASS':'FAIL'),'check button reports plainly against the fake Claude (no search ran):',t.trim().slice(0,90));
await b.close();})();
