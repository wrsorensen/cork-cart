const { chromium } = require('playwright');
(async()=>{const b=await chromium.launch();const c=await b.newContext({colorScheme:'light',viewport:{width:390,height:700}});const p=await c.newPage();
await p.goto('http://localhost:8787/');await p.waitForTimeout(800);
const bg=()=>p.evaluate(()=>getComputedStyle(document.body,'::before').backgroundImage.split('/').pop().replace(/["')]/g,''));
console.log('light ->',await bg());
await p.emulateMedia({colorScheme:'dark'});await p.waitForTimeout(300);console.log('switch to dark, no reload ->',await bg());
await p.emulateMedia({colorScheme:'light'});await p.waitForTimeout(300);console.log('switch back to light, no reload ->',await bg());
await b.close()})();
