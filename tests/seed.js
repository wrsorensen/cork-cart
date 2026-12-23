const B='http://localhost:8787/api';
async function call(path,method,body,cookie){const r=await fetch(B+path,{method,headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});const sc=r.headers.get('set-cookie');return {j:await r.json(),cookie:sc?sc.split(';')[0]:null,status:r.status};}
(async()=>{
 const w=await call('/setup','POST',{code:'test-setup-code-123',name:'Will',pin:'1234'});
 const a=await call('/setup','POST',{code:'test-setup-code-123',name:'Alysha',pin:'5678'});
 const m=await call('/wines','POST',{name:'Malbec Reserva',producer:'Bodega Test',vintage:2021,varietal:'Malbec',notes:'smooth, buy again',rating:'great',status:'tried'},w.cookie);
 await call(`/wines/${m.j.id}/rating`,'PUT',{rating:'no'},a.cookie);
 await call('/wines','POST',{name:'Portillo Pinot',producer:'Portillo',status:'wishlist'},w.cookie);
 await call('/wines','POST',{name:'Sunny Rose',producer:'Sun Co',status:'tried',rating:'good'},w.cookie);
 console.log('seeded',w.status,a.status,m.j);
})();
