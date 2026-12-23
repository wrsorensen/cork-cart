const http=require('http'),crypto=require('crypto');const { chromium } = require('playwright');
const B='http://localhost:8787';let fails=0;const ok=(c,m)=>{console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const call=async(p,m='GET',b,c)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(c?{cookie:c}:{})},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');return {s:r.status,j:await r.json().catch(()=>({})),ck:sc&&sc.split(';')[0]}};
const hits=[];const sink=http.createServer((q,r)=>{q.resume();q.on('end',()=>{hits.push(q.headers['x-endpoint']);r.statusCode=201;r.end()})});
(async()=>{
 await new Promise(r=>sink.listen(8796,r));
 const w=(await call('/api/login','POST',{userId:1,pin:'1234'})).ck,a=(await call('/api/login','POST',{userId:2,pin:'5678'})).ck;
 ok((await call('/api/chat')).s===401,'chat needs login');
 ok((await call('/api/chat','POST',{body:'x'})).s===401,'cannot post logged out');
 ok((await call('/api/chat','POST',{body:'   '},w)).s===400,'empty rejected');
 // Alysha phone, quiet off
 const ep='https://push.example.test/alysha-chat-'+crypto.randomBytes(4).toString('hex');
 const e=crypto.createECDH('prime256v1');e.generateKeys();
 await call('/api/push/subscribe','POST',{subscription:{endpoint:ep,keys:{p256dh:e.getPublicKey().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}},tz:'America/Chicago'},a);
 await call('/api/push/prefs','PUT',{messages:true,quiet:false},a);
 hits.length=0;
 const r1=await call('/api/chat','POST',{body:'Lunch is in the fridge 🥪 '+'x'.repeat(600)},w);
 ok(r1.s===200,'send ok');
 ok(hits.includes(ep),'push sent to Alysha on send');
 const l=(await call('/api/chat','GET',null,a)).j.messages;const m=l[l.length-1];
 ok(m.body.length===500&&m.body.startsWith('Lunch is in the fridge 🥪'),'saved, emoji intact, capped at 500: '+m.body.length);
 hits.length=0;await call('/api/chat','POST',{body:'self'},a);
 ok(!hits.includes(ep),'sender does not get own push');
 await call('/api/push/prefs','PUT',{messages:false},a);hits.length=0;
 await call('/api/chat','POST',{body:'hello'},w);ok(!hits.includes(ep),'Messages switch off = no push');
 await call('/api/push/prefs','PUT',{messages:true},a);
 const now=new Date();const hh=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Chicago',hour:'2-digit',hour12:false}).format(now);
 await call('/api/push/prefs','PUT',{quiet:true,qs:hh+':00',qe:String((+hh+2)%24).padStart(2,'0')+':00'},a);hits.length=0;
 const rq=await call('/api/chat','POST',{body:'quiet one'},w);ok(rq.s===200&&!hits.includes(ep),'quiet hours: message saved, no push');
 await call('/api/push/prefs','PUT',{quiet:true,qs:'22:00',qe:'07:00'},a);
 // delete rules
 ok((await call('/api/chat/'+r1.j.id,'DELETE',null,a)).s===200&&(await call('/api/chat','GET',null,a)).j.messages.some(x=>x.id===r1.j.id),"Alysha cannot delete Will's message");
 ok((await call('/api/chat/'+r1.j.id,'DELETE',null,w)).s===200&&!(await call('/api/chat','GET',null,w)).j.messages.some(x=>x.id===r1.j.id),'author can delete own');
 // 7-day purge via cron: insert old row through scheduled run
 // (old row inserted by SQL outside; checked separately)
 // UI
 const br=await chromium.launch();
 for(const scheme of ['light','dark']){
  const ctx=await br.newContext({colorScheme:scheme,viewport:{width:390,height:780},deviceScaleFactor:1.5,hasTouch:true,isMobile:true});
  const p=await ctx.newPage();const errs=[];p.on('pageerror',x=>errs.push(x.message));
  await p.goto(B+'/');await p.waitForSelector('[data-a=pickUser]');
  await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
  await p.waitForSelector('#chatIn');await p.waitForTimeout(800);
  ok((await p.$$('#chatList .cmsg')).length<=3&&(await p.$$('#chatList .cmsg')).length>=1,'card shows up to 3 messages');
  await p.click('[data-a=chatEmojiToggle]');await p.click('[data-e="🍷"]');
  ok((await p.inputValue('#chatIn'))==='🍷','emoji inserted');
  await p.fill('#chatIn','Pick up wine 🍷');
  await p.screenshot({path:process.argv[2]+`/chat_home_${scheme}.png`});
  await p.waitForTimeout(7000); // a refresh cycle must not wipe typing
  ok((await p.inputValue('#chatIn'))==='Pick up wine 🍷','typing survives the 6s refresh');
  await p.click('.chatsend');await p.waitForTimeout(700);
  ok((await p.inputValue('#chatIn'))==='','input clears after send');
  ok((await p.textContent('#chatList')).includes('Pick up wine'),'sent message appears on card');
  await p.click('[data-a=openChat]');await p.waitForSelector('.sheet .cmsg');
  await p.screenshot({path:process.argv[2]+`/chat_sheet_${scheme}.png`});
  const n=(await p.$$('.sheet .cmsg')).length;await p.click('.sheet .cdel');await p.waitForTimeout(500);
  ok((await p.$$('.sheet .cmsg')).length===n-1,'delete in history sheet works');
  ok(errs.length===0,'no page errors '+errs.join('|'));await ctx.close();
 }
 await br.close();sink.close();console.log(fails?fails+' FAILED':'ALL PASS');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
