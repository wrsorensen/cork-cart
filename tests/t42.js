const { chromium } = require('playwright');
const B='http://localhost:8787';let fails=0;const ok=(c,m)=>{console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const call=async(p,m='GET',b,c)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(c?{cookie:c}:{})},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');return {s:r.status,j:await r.json().catch(()=>({})),ck:sc&&sc.split(';')[0]}};
const pad=n=>String(n).padStart(2,'0');
(async()=>{
 const w=(await call('/api/login','POST',{userId:1,pin:'1234'})).ck,a=(await call('/api/login','POST',{userId:2,pin:'5678'})).ck;
 const t=new Date();const td=`${t.getFullYear()}-${pad(t.getMonth()+1)}-${pad(t.getDate())}`;
 await call('/api/water/total','PUT',{day:td,total:40},w);await call('/api/water/total','PUT',{day:td,total:64},a);
 await call('/api/push/prefs','PUT',{nudges:true,quiet:false},a);await call('/api/push/prefs','PUT',{nudges:true,quiet:false},w);
 const br=await chromium.launch();
 for(const scheme of ['light','dark']){
  await call('/api/chat','GET',null,w); // noop
  const last=(await call('/api/chat','GET',null,w)).j.messages.at(-1);await call('/api/chat/read','POST',{id:last?last.id:0},w);
  await call('/api/chat','POST',{body:'See you at 6 🍷'},a); // unread for Will
  await call('/api/chat','POST',{body:'Bring the good cheese'},a);
  const ctx=await br.newContext({colorScheme:scheme,viewport:{width:390,height:780},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});
  const p=await ctx.newPage();const errs=[];p.on('request',q=>{if(q.url().includes('chat/read'))console.log('REQ',q.postData())});p.on('pageerror',x=>errs.push(x.message));
  await p.goto(B+'/');await p.waitForSelector('[data-a=pickUser]');
  await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
  await p.waitForSelector('.fwater');await p.waitForTimeout(1000);
  // layout
  const order=await p.$$eval('main#view > div > *',e=>e.map(x=>x.querySelector('b')?.textContent||x.className.split(' ')[2]||x.className));
  const ys=await p.evaluate(()=>['#homeCal','#homeTodo','#homeWater'].map(s=>document.querySelector(s).getBoundingClientRect().top));
  ok(ys[0]<ys[1]&&ys[1]<ys[2],'order: Coming up, To-Do, then the water line');
  ok(!(await p.$('.wnudge'))&&!(await p.$('.chatcard')),'old 👋 icon and chat card are gone');
  ok((await p.textContent('#homeWater')).includes('Will 40/96')&&(await p.textContent('#homeWater')).includes('Alysha 64/96'),'slim water line shows both: '+(await p.textContent('#homeWater')).replace(/\s+/g,' '));
  const hh=await p.$eval('#homeWater .wcard',e=>e.getBoundingClientRect().height);ok(hh<70,'water line is slim ('+Math.round(hh)+'px)');
  // fabs
  const nav=await p.$eval('#tabs',e=>e.getBoundingClientRect().top);
  const fw=await p.$eval('.fwater',e=>{const r=e.getBoundingClientRect();return {b:r.bottom,r:r.right,w:r.width}});
  const fc=await p.$eval('.fchat',e=>{const r=e.getBoundingClientRect();return {b:r.bottom,w:r.width,t:r.top}});
  ok(fw.b<=nav-8&&fw.r<=390,'water button sits above the tab bar, inside the screen');
  ok(fc.b<fw.b&&fw.w>=56&&fc.w>=56,'chat button above water button; both 56px+ tap targets');
  ok((await p.$eval('.fwater',e=>e.style.getPropertyValue("--p")))==='42','water halo = 40/96 = 42%');
  // unread
  ok((await p.textContent('.fbadge'))==='2','badge shows 2 unread');
  ok((await p.textContent('.fabbub')).includes('Bring the good cheese')&&(await p.textContent('.fabbub')).includes('+1'),'bubble previews newest + "+1"');
  await p.screenshot({path:process.argv[2]+`/v170_home_${scheme}.png`});
  // water screen
  await p.click('.fwater');await p.waitForSelector('#wScreen .wring');
  ok((await p.textContent('.wring-c b'))==='40','water screen: ring total 40');
  ok((await p.$$('#wScreen .wline')).length===2,'both people listed');
  await p.screenshot({path:process.argv[2]+`/v170_water_${scheme}.png`});
  await p.click('[data-d="8"]');await p.waitForTimeout(600);ok((await p.textContent('.wring-c b'))==='48','+8 oz -> 48');
  await p.click('[data-d="-8"]');await p.waitForTimeout(600);ok((await p.textContent('.wring-c b'))==='40','-8 -> 40 (fix any time)');
  await p.fill('#wAdjIn','100');await p.click('[data-a=wAdjSet]');await p.waitForTimeout(600);
  ok((await p.textContent('.wring-c')).includes('100')&&await p.$('.wr-fg.done')!==null,'100 oz: ring full and green');
  await p.fill('#wAdjIn','40');await p.click('[data-a=wAdjSet]');await p.waitForTimeout(600);
  ok((await p.$eval('#homeWater',e=>e.textContent)).includes('Will 40/96'),'Home line updated behind the screen');
  await call('/api/chat','GET',null,w);
  await call('/api/push/prefs','PUT',{nudges:true,quiet:false},a);
  await p.evaluate(()=>0);
  await p.click('.wnudges [data-a=nudge]');await p.waitForTimeout(800);
  const tt=await p.textContent('#toast');ok(/Nudged|just nudged|Left a nudge/.test(tt),'nudge from the water screen: '+tt);
  await p.click('[data-a=waterGoal]');await p.waitForSelector('#w_goal');ok(await p.isVisible('#w_goal'),'"Change my daily goal" opens Profile with Water goal open');
  await p.click('.sheet [data-a=closeSheet]');await p.waitForTimeout(300);
  // chat sheet
  await p.click('.fchat');await p.waitForSelector('#chatFeed .cmsg');
  ok((await p.$$('#chatFeed .cmsg')).length>=3,'chat feed shows history');
  await p.waitForTimeout(500);
  await p.click('.sheet [data-a=closeSheet]');await p.waitForTimeout(500);
  ok(!(await p.$('.fbadge'))&&!(await p.$('.fabbub')),'after opening chat: badge and bubble are gone');
  // arrives while Home is open
  await call('/api/chat','POST',{body:'new while you watch'},a);
  await p.waitForSelector('.fabbub',{timeout:12000});
  ok((await p.textContent('.fabbub')).includes('new while you watch')&&(await p.textContent('.fbadge'))==='1','new message pops up on Home by itself within one refresh');
  // live while chat open
  await p.click('.fchat');await p.waitForSelector('#chatFeed');await p.waitForTimeout(400);
  await call('/api/chat','POST',{body:'arrives inside open chat'},a);
  await p.waitForFunction(()=>document.querySelector('#chatFeed')?.textContent.includes('arrives inside open chat'),{timeout:12000});
  ok(true,'message appears inside the open chat on its own');
  await p.waitForTimeout(8000);
  const cj=(await call('/api/chat','GET',null,w)).j;const un=cj.unread;if(un)console.log('DBG',await p.evaluate(()=>[S.chatOpen,S.chatLastRead,S.chat.at(-1).id,!!document.querySelector('#chatFeed'),document.hidden]),cj.last_read,JSON.stringify(cj.messages.slice(-3).map(m=>[m.id,m.user_id,m.body])));ok(un===0,'and is marked read: unread='+un);
  // send + emoji
  await p.click('[data-a=chatEmojiToggle]');await p.click('[data-e="🍷"]');ok((await p.inputValue('#chatIn'))==='🍷','emoji inserts');
  await p.fill('#chatIn','On my way 🍕');await p.click('.chatsend');await p.waitForTimeout(800);
  ok((await p.textContent('#chatFeed')).includes('On my way'),'sent message shows in feed');
  ok(await p.$('#chatFeed .cmsg.nudge')!==null,'nudge entries show in the feed');
  await p.screenshot({path:process.argv[2]+`/v170_chat_${scheme}.png`});
  await p.click('.sheet [data-a=closeSheet]');await p.waitForTimeout(300);
  // other tabs
  await p.click('[data-tab=shop]');await p.waitForTimeout(400);ok(await p.$eval('#fabs',e=>e.hidden),'buttons hidden on Shop');
  await p.click('[data-tab=calendar]');await p.waitForTimeout(300);ok(await p.$eval('#fabs',e=>e.hidden),'hidden on Calendar');
  await p.click('[data-tab=home]');await p.waitForTimeout(500);ok(!(await p.$eval('#fabs',e=>e.hidden)),'back on Home');
  ok(errs.length===0,'no page errors '+errs.join('|'));await ctx.close();
 }
 await br.close();console.log(fails?fails+' FAILED':'ALL PASS');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
