const { chromium } = require('playwright');
const B='http://localhost:8787/api';
(async()=>{
 const l=await fetch(B+'/login',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({userId:1,pin:'1234'})});const ck=l.headers.get('set-cookie').split(';')[0];
 const post=(path,body)=>fetch(B+path,{method:'POST',headers:{'content-type':'application/json',cookie:ck},body:JSON.stringify(body)}).then(r=>r.json());
 await post('/recipes',{title:'Old Shrimp Tacos',ingredients:['1 lb shrimp','tortillas'],tags:['x']});
 console.log('created');
})();
