// Contrast + screenshots for Home. Text color vs the real background under it (text hidden, so we sample what is behind the glyphs).
const { chromium } = require('playwright');
const B='http://localhost:8787';
const lum=(r,g,b)=>{const f=v=>{v/=255;return v<=.03928?v/12.92:Math.pow((v+.055)/1.055,2.4)};return .2126*f(r)+.7152*f(g)+.0722*f(b)};
(async()=>{const br=await chromium.launch();
for(const [w,h,name] of [[390,780,'phone'],[412,915,'tall']])for(const scheme of ['light','dark']){
 const ctx=await br.newContext({colorScheme:scheme,viewport:{width:w,height:h},deviceScaleFactor:1,hasTouch:true,isMobile:true});
 const p=await ctx.newPage();
 await p.goto(B+'/');await p.waitForSelector('[data-a=pickUser]');
 await p.click('[data-a=pickUser]:has-text("Will")');await p.fill('#a_pin','1234');await p.click('[data-a=doLogin]');
 await p.waitForSelector('.wline');if(process.env.GLASS)await p.addStyleTag({content:'body[data-tab=home]{--glass:'+process.env.GLASS+'% !important}'});await p.waitForTimeout(1200);
 await p.screenshot({path:process.argv[2]+`/home_${name}_${scheme}_${process.env.GLASS||'x'}.png`});
 // collect text boxes + colors
 const items=await p.evaluate(()=>{const out=[];const w=document.createTreeWalker(document.querySelector('main#view'),NodeFilter.SHOW_TEXT);let n;while(n=w.nextNode()){const t=n.textContent.trim();if(!t)continue;const el=n.parentElement;if(el.closest('.btn,.wnudge,.ibtn'))continue;const r=document.createRange();r.selectNodeContents(n);const b=r.getBoundingClientRect();if(b.width<4||b.height<4||b.bottom<0)continue;const c=getComputedStyle(el).color.match(/[\d.]+/g).map(Number);out.push({t:t.slice(0,20),x:b.x,y:b.y,w:b.width,h:b.height,c,fs:parseFloat(getComputedStyle(el).fontSize)});}return out});
 await p.addStyleTag({content:'main#view *{color:transparent !important;text-shadow:none !important;} main#view .wbar i,main#view .wtick,main#view .btn,main#view .wnudge{visibility:hidden}'});
 await p.waitForTimeout(200);
 const shot=await p.screenshot({fullPage:false});
 const {PNG}=require('pngjs');const png=PNG.sync.read(shot);
 const res=[];
 for(const it of items){ if(it.y+it.h>h) continue; const vals=[];
  for(let yy=Math.floor(it.y);yy<Math.ceil(it.y+it.h);yy+=2)for(let xx=Math.floor(it.x);xx<Math.ceil(it.x+it.w);xx+=3){if(xx<0||xx>=png.width)continue;const i=(yy*png.width+xx)*4;vals.push(lum(png.data[i],png.data[i+1],png.data[i+2]));}
  if(!vals.length)continue; vals.sort((a,b)=>a-b);
  const Lt=lum(...it.c); // worst case: the bg luminance that gives lowest contrast
  const cr=(bl)=>{const a=Math.max(Lt,bl),b=Math.min(Lt,bl);return (a+.05)/(b+.05)};
  const worst=Math.min(cr(vals[0]),cr(vals[vals.length-1]),cr(vals[Math.floor(vals.length/2)]));
  res.push({t:it.t,cr:worst,fs:it.fs});}
 res.sort((a,b)=>a.cr-b.cr);const crs=res.map(r=>r.cr);
 console.log(`${name} ${scheme}: texts=${res.length} min=${crs[0].toFixed(1)} p5=${crs[Math.floor(crs.length*.05)].toFixed(1)} median=${crs[Math.floor(crs.length/2)].toFixed(1)} | lowest:`,res.slice(0,3).map(r=>`${r.t}(${r.cr.toFixed(1)})`).join(', '));
 await ctx.close();}
await br.close()})();
