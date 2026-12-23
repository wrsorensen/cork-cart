const B='http://localhost:8787';
const call=async(p,m='GET',b,c)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(c?{cookie:c}:{})},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');return {j:await r.json().catch(()=>({})),ck:sc&&sc.split(';')[0]}};
(async()=>{
 const w=(await call('/api/login','POST',{userId:1,pin:'1234'})).ck, a=(await call('/api/login','POST',{userId:2,pin:'5678'})).ck;
 // make Alysha quiet all day (00:00-23:59) and have a phone
 await call('/api/push/subscribe','POST',{subscription:{endpoint:'https://x.test/q'+Date.now(),keys:{p256dh:'BAAA',auth:'AAAA'}},tz:'America/Chicago'},a);
 await call('/api/push/prefs','PUT',{quiet:true,qs:'00:00',qe:'23:59',nudges:true},a);
 const r=await call('/api/nudge','POST',{to:2},w); console.log('quiet nudge ->',JSON.stringify(r.j));
 await call('/api/push/prefs','PUT',{quiet:false,nudges:false},a);
 console.log('off nudge ->',JSON.stringify((await call('/api/nudge','POST',{to:2},w)).j));
 await call('/api/push/prefs','PUT',{nudges:true,quiet:true,qs:'22:00',qe:'07:00'},a);
})();
