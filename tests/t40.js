const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const c=await b.newContext({viewport:{width:390,height:780},hasTouch:true,isMobile:true});const p=await c.newPage();const errs=[];p.on('pageerror',e=>errs.push(e.message));
await p.goto('http://localhost:8787/');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');await p.waitForSelector('.wline');
const st=()=>p.evaluate(()=>({tab:document.body.dataset.tab,size:getComputedStyle(document.body,'::before').backgroundSize,card:getComputedStyle(document.querySelector('.wcard')||document.body).backgroundColor}));
console.log('home',JSON.stringify(await st()));
for(const t of ['shop','recipes','wine','calendar','home']){await p.click(`[data-tab=${t}]`);await p.waitForTimeout(500);const s=await p.evaluate(()=>({tab:document.body.dataset.tab,size:getComputedStyle(document.body,'::before').backgroundSize,pos:getComputedStyle(document.body,'::before').backgroundPosition}));console.log(t,JSON.stringify(s));}
await p.click('[data-a=openTodo]');await p.waitForTimeout(500);console.log('todo',await p.evaluate(()=>document.body.dataset.tab+' '+getComputedStyle(document.body,'::before').backgroundSize));
console.log('errors',errs);await b.close()})();
