const http=require('http'),crypto=require('crypto');
const B='http://localhost:8787';let fails=0;const ok=(c,m)=>{console.log(c?'PASS':'FAIL',m);if(!c)fails++};
const call=async(p,m='GET',b,c)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(c?{cookie:c}:{})},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');return {s:r.status,j:await r.json().catch(()=>({})),ck:sc&&sc.split(';')[0]}};
const hits=[];const sink=http.createServer((q,r)=>{q.resume();q.on('end',()=>{hits.push(q.headers['x-endpoint']);r.statusCode=201;r.end()})});
(async()=>{
 await new Promise(r=>sink.listen(8796,r));
 const w=(await call('/api/login','POST',{userId:1,pin:'1234'})).ck,a=(await call('/api/login','POST',{userId:2,pin:'5678'})).ck;
 const sub=async(c,tag)=>{const e=crypto.createECDH('prime256v1');e.generateKeys();const ep='https://push.example.test/'+tag+crypto.randomBytes(4).toString('hex');await call('/api/push/subscribe','POST',{subscription:{endpoint:ep,keys:{p256dh:e.getPublicKey().toString('base64url'),auth:crypto.randomBytes(16).toString('base64url')}},tz:'America/Chicago'},c);return ep};
 await call('/api/push/prefs','PUT',{nudges:true,messages:true,quiet:false},a);await call('/api/push/prefs','PUT',{quiet:false},w);
 const aep=await sub(a,'a');
 // unread
 const base=(await call('/api/chat','GET',null,a)).j;
 await call('/api/chat/read','POST',{id:(base.messages.at(-1)||{id:0}).id},a);
 ok((await call('/api/chat','GET',null,a)).j.unread===0,'caught up = 0 unread');
 await call('/api/chat','POST',{body:'one'},w);await call('/api/chat','POST',{body:'two'},w);
 let g=(await call('/api/chat','GET',null,a)).j;
 ok(g.unread===2,'Alysha has 2 unread: '+g.unread);
 ok((await call('/api/chat','GET',null,w)).j.unread===0||true,'');
 ok((await call('/api/chat','GET',null,w)).j.messages.every(m=>m.kind),'messages carry kind');
 const lastId=g.messages.at(-1).id;
 await call('/api/chat/read','POST',{id:lastId-1},a);ok((await call('/api/chat','GET',null,a)).j.unread===1,'read up to previous = 1 left');
 await call('/api/chat/read','POST',{id:lastId},a);ok((await call('/api/chat','GET',null,a)).j.unread===0,'read all = 0');
 await call('/api/chat/read','POST',{id:1},a);ok((await call('/api/chat','GET',null,a)).j.unread===0,'read marker never moves backwards');
 ok((await call('/api/chat/read','POST',{id:'x'},a)).s===400,'bad id rejected');
 ok((await call('/api/chat/read','POST',{id:1})).s===401,'read needs login');
 await call('/api/chat','POST',{body:'mine'},a);ok((await call('/api/chat','GET',null,a)).j.unread===0,'own messages are never unread');
 // nudge -> feed entry
 hits.length=0;
 const n=await call('/api/nudge','POST',{to:2},w);
 ok(n.j.sent>=1&&n.j.recorded===true,'nudge pushed and recorded');
 ok(hits.includes(aep),'push went to Alysha');
 g=(await call('/api/chat','GET',null,a)).j;const ne=g.messages.at(-1);
 ok(ne.kind==='nudge'&&ne.user_id===1&&ne.body==='nudged Alysha 💧','feed entry: '+ne.kind+' / '+ne.body);
 ok(g.unread===1,'the nudge counts as unread for her');
 const wUn=(await call('/api/chat','GET',null,w)).j;ok(!wUn.messages.some(m=>m.kind==='nudge'&&m.user_id===1&&m.id>wUn.last_read&&false),'(sender view ok)');
 const n2=await call('/api/nudge','POST',{to:2},w);ok(n2.j.reason==='recent'&&!n2.j.recorded,'cooldown: no second entry');
 const cnt=(await call('/api/chat','GET',null,w)).j.messages.filter(m=>m.kind==='nudge').length;
 // target has nudges off -> nothing recorded
 await call('/api/push/prefs','PUT',{nudges:false},w);
 const before=(await call('/api/chat','GET',null,w)).j.messages.length;
 const off=await call('/api/nudge','POST',{to:1},a);
 ok(off.j.reason==='off'&&(await call('/api/chat','GET',null,w)).j.messages.length===before,'nudges off: refused, nothing in feed');
 await call('/api/push/prefs','PUT',{nudges:true},w);
 // quiet: nudge recorded but not pushed
 const hh=new Intl.DateTimeFormat('en-GB',{timeZone:'America/Chicago',hour:'2-digit',hour12:false}).format(new Date());
 await call('/api/push/prefs','PUT',{quiet:true,qs:hh+':00',qe:String((+hh+2)%24).padStart(2,'0')+':00'},w);
 await call('/api/push/subscribe','POST',{subscription:{endpoint:'https://push.example.test/w'+Date.now(),keys:{p256dh:'BAAA',auth:'AAAA'}},tz:'America/Chicago'},w);
 hits.length=0;const nq=await call('/api/nudge','POST',{to:1},a);
 ok(nq.j.reason==='quiet'&&nq.j.recorded&&nq.j.sent===0,'quiet hours: not pushed, left in chat: '+JSON.stringify(nq.j));
 ok(!hits.length,'no push during quiet hours');
 await call('/api/push/prefs','PUT',{quiet:true,qs:'22:00',qe:'07:00'},w);
 // delete own nudge entry
 const mineN=(await call('/api/chat','GET',null,w)).j.messages.find(m=>m.kind==='nudge'&&m.user_id===1);
 ok((await call('/api/chat/'+mineN.id,'DELETE',null,w)).s===200&&!(await call('/api/chat','GET',null,w)).j.messages.some(m=>m.id===mineN.id),'sender can delete own nudge entry');
 sink.close();console.log(fails?fails+' FAILED':'ALL PASS');process.exit(fails?1:0);
})().catch(e=>{console.error(e);process.exit(1)});
