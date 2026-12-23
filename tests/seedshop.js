const B='http://localhost:8787/api';
async function call(path,method,body,cookie){const r=await fetch(B+path,{method,headers:{'content-type':'application/json',...(cookie?{cookie}:{})},body:body?JSON.stringify(body):undefined});const sc=r.headers.get('set-cookie');return {j:await r.json(),cookie:sc?sc.split(';')[0]:null};}
(async()=>{
 const l=await call('/login','POST',{userId:1,pin:'1234'}); const lists=await call('/lists','GET',null,l.cookie); const id=lists.j.shop[0].id;
 for (const n of ['Strawberries','Garlic','Bacon','Bell peppers','Salmon fillets','Shampoo','Sparkling water','Naan','Cucumber','Watermelon','Laundry detergent','Ground beef','Sourdough','Olive oil']) await call('/shop','POST',{list_id:id,name:n},l.cookie);
 console.log('ok',id);
})();
