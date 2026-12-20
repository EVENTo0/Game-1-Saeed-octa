import {configureGraphics} from './browser-profile.mjs';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';

// Mobile run on Mirfa. The driver can only see the HUD. Hold turbo with
// one finger and add/remove the second finger as the bearing changes.
mkdirSync('checks',{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
 const page=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:760,height:360},deviceScaleFactor:1,offline:true});
 const errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 page.setDefaultTimeout(60000);
 const tap=id=>page.locator('#'+id).tap();
 await configureGraphics(page);
  await page.goto(pathToFileURL(resolve('dist-single/saeed-royale.html')).href);
 await tap('splash');await tap('story-skip');await tap('btn-rally');await tap('rr-other');
 assert.equal(await page.textContent('#rr-title'),'غروب المرفأ');
 await tap('rr-start');
 const cdp=await page.context().newCDPSession(page);
 const touch=(type,...touchPoints)=>cdp.send('Input.dispatchTouchEvent',{type,touchPoints});
 const point=async (key,id)=>{
  const {x,y,width,height}=await page.locator('#rr-'+key).boundingBox();
  return {x:x+width/2,y:y+height/2,id};
 };
 const boost=await point('boost',1);
 const sides={'←':await point('left',2),'→':await point('right',2)};
 await touch('touchStart',boost);
 let held,fast=false,dual=false,snap=false;
 const end=Date.now()+210000;
 while(Date.now()<end){
  const [phase,guide,speed,count,pressed]=await page.evaluate(()=>[
   document.querySelector('#rr-root').dataset.phase,document.querySelector('#rr-guide').textContent,
   Number(document.querySelector('#rr-speed').textContent),parseInt(document.querySelector('#rr-gates').textContent),
   document.querySelectorAll('[data-drive].pressed').length]);
  if(phase==='result')break;
  fast ||= speed>110;
  dual ||= pressed===2;
  const next=sides[guide[0]];
  if(held!==next){
   if(held)await touch('touchEnd',held);
   if(next)await touch('touchStart',next);
   held=next;
   console.log(guide,count,await page.locator('[data-drive].pressed').evaluateAll(els=>els.map(el=>el.id).join(',')));
  }
  if(!snap && !held && count>=2 && parseInt(guide.slice(1))<26){
   await page.screenshot({path:'checks/mirfa-run.png'});snap=true;
  }
  await page.waitForTimeout(45);
 }
 await touch('touchEnd');
 await page.screenshot({path:'checks/mirfa-finish.png'});
 console.log('MIRFA',await page.textContent('#rr-title'),await page.textContent('#rr-summary'));
 assert.ok(fast && dual);console.log('PASS two simultaneous touches and acceleration above 110 km/h');
 assert.ok((await page.textContent('#rr-record')).includes('رقم شخصي جديد'));
 console.log('PASS Mirfa completed by touch with a valid time');
 assert.deepEqual(errors,[]);console.log('PASS no page or console errors');
}finally{await browser.close()}
