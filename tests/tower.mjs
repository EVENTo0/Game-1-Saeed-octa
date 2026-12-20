import {configureGraphics} from './browser-profile.mjs';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdirSync} from 'node:fs';
import assert from 'node:assert/strict';
mkdirSync('checks',{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']});
try{
 const p=await browser.newPage({isMobile:true,hasTouch:true,viewport:{width:802,height:292},deviceScaleFactor:1,offline:true});
 const errors=[];p.on('pageerror',e=>errors.push(e.message));p.on('console',m=>{if(m.type()==='error')errors.push(m.text())});
 const tap=id=>p.locator('#'+id).tap(),shot=id=>p.screenshot({path:'checks/'+id+'.png'});
 const pass=s=>console.log('PASS',s);
 p.setDefaultTimeout(65000);
 await configureGraphics(p);
  await p.goto(pathToFileURL(resolve('dist-single/saeed-royale.html')).href);
 await p.waitForTimeout(900);await shot('boot');
 await tap('trailer33');await p.waitForSelector('#filmTitles');
 await p.waitForFunction(()=>document.querySelector('#filmTitles').dataset.id==='1');await shot('teaser');
 await tap('stopFilm');await p.waitForSelector('#splash:not(.hidden)');pass('trailer runs and skips to splash');
 await tap('splash');await tap('story-skip');await p.waitForTimeout(700);await shot('short');
 for(const id of ['btn-play','btn-season','btn-story','lang-en','btn-rally']){
  const el=await p.locator('#'+id).boundingBox();
  assert.ok(el.y>=0 && el.y+el.height<=292,id+' cut off');
 }
 pass('short landscape action buttons');
 await p.setViewportSize({width:840,height:390});
 await tap('btn-season');await p.waitForTimeout(420);await shot('book');
 assert.equal(await p.locator('#tasks33 button').count(),6);pass('six playable season objectives');
 assert.ok(await p.locator('#dye-1').isDisabled());pass('locked colour unavailable before earning');
 await tap('task-signal');
 await p.waitForFunction(()=>document.querySelector('#quest-text').textContent.includes('بلورات'));
 await shot('signal');pass('crystals objective visible');
 await p.keyboard.down('w');
 await p.waitForFunction(()=>document.querySelector('#call33').textContent.includes('درب الإشارات'),null,{timeout:115000});
 await p.keyboard.up('w');
 await shot('earned');pass('three world crystals collected by walking');
 await tap('btn-pause');await tap('btn-quit');
 await tap('btn-season');assert.equal(await p.textContent('#progress33'),'1 / 6');
 await p.reload();await tap('splash');await tap('btn-season');
 assert.ok(await p.locator('#task-signal').evaluate(e=>e.classList.contains('earned')));pass('stamp survives reload');
 await tap('home33');await tap('btn-story');
 for(let i=0;i<4;i++)await tap('story-next');
 await shot('choice');await tap('story-night');
 assert.equal(await p.textContent('#rr-title'),'ليل الحصن');pass('story fork enters night race');
 await tap('rr-start');let held=null;
 const until=Date.now()+210000;let snap=false;
 while(Date.now()<until){
  const [phase,guide,count]=await p.evaluate(()=>[document.getElementById('rr-root').dataset.phase,document.getElementById('rr-guide').textContent,document.getElementById('rr-gates').textContent]);
  if(phase==='result')break;
  const next=guide.startsWith('←')?'ArrowLeft':guide.startsWith('→')?'ArrowRight':null;
  if(next!==held){if(held)await p.keyboard.up(held);if(next)await p.keyboard.down(next);held=next}
  if(!snap&&!held&&parseInt(count)>=1&&parseInt(guide.slice(1))<26){await shot('night');snap=true}
  await p.waitForTimeout(36);
 }
 if(held)await p.keyboard.up(held);
 console.log('FORT',await p.textContent('#rr-title'),await p.textContent('#rr-summary'));
 assert.ok((await p.textContent('#rr-record')).includes('ختم'));pass('qualified at Midnight Fort');
 await tap('rr-exit');await tap('btn-season');await tap('dye-1');await shot('new-colour');
 assert.equal(await p.getAttribute('#dye-1','aria-pressed'),'true');pass('second stamp unlocks and equips teal');
 await p.reload();await tap('splash');await tap('btn-season');
 assert.equal(await p.getAttribute('#dye-1','aria-pressed'),'true');pass('equipped colour persists');
 await tap('home33');await tap('lang-en');await tap('btn-season');await shot('book-en');
 assert.equal(await p.textContent('#progress33'),'2 / 6');pass('language switch retains progress');
 assert.deepEqual(errors,[]);pass('no runtime errors');
}finally{await browser.close()}
