const { chromium } = require('playwright');
const B='http://localhost:8787';
const call=async(p,m='GET',b,c)=>{const r=await fetch(B+p,{method:m,headers:{'content-type':'application/json',...(c?{cookie:c}:{})},body:b?JSON.stringify(b):undefined});const sc=r.headers.get('set-cookie');return {j:await r.json().catch(()=>({})),ck:sc&&sc.split(';')[0]}};
(async()=>{
 const a=(await call('/api/login','POST',{userId:2,pin:'5678'})).ck;
 const br=await chromium.launch();const p=await (await br.newContext({viewport:{width:390,height:780}})).newPage();
 p.on('request',q=>{if(q.url().includes('/api/chat'))console.log('REQ',q.method(),q.url().slice(-12),q.postData()||'')});
 await p.goto(B+'/');await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
 await p.waitForSelector('.fchat');await p.click('.fchat');await p.waitForSelector('#chatFeed');await p.waitForTimeout(500);
 await p.click('.sheet [data-a=closeSheet]');await p.waitForTimeout(500);await call('/api/chat','POST',{body:'while closed'},a);await p.waitForSelector('.fabbub',{timeout:12000});await p.click('.fchat');await p.waitForSelector('#chatFeed');await p.waitForTimeout(500);
 console.log('open',await p.evaluate(()=>S.chatOpen));
 await call('/api/chat','POST',{body:'x'+Date.now()},a);
 for(let i=0;i<4;i++){await p.waitForTimeout(3000);console.log(i,await p.evaluate(()=>[S.chatOpen,S.chat.at(-1).id,S.chatLastRead,document.querySelector('#chatFeed').textContent.slice(-30)]));}
 await br.close();
})();
