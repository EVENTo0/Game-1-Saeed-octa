import assert from 'node:assert/strict';
import {mkdirSync} from 'node:fs';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {configureGraphics} from './browser-profile.mjs';

mkdirSync('checks', {recursive:true});
const browser = await chromium.launch({
  executablePath:process.env.CHROMIUM_PATH,
  args:['--enable-unsafe-swiftshader','--disable-dev-shm-usage']
});
try {
  const page = await browser.newPage({
    isMobile:true, hasTouch:true, viewport:{width:812,height:375},
    deviceScaleFactor:1, offline:true, reducedMotion:'reduce'
  });
  page.setDefaultTimeout(90000);
  const errors = [];
  page.on('pageerror', e=>errors.push(e.message));
  page.on('console', m=>{ if(m.type()==='error')errors.push(m.text()); });
  const tap = id => page.locator('#'+id).tap();
  const shot = name => page.screenshot({path:'checks/oasis-'+name+'.png'});
  const pass = text => console.log('PASS',text);
  await configureGraphics(page);
  await page.goto(pathToFileURL(resolve('dist-single/octafall.html')).href);
  await tap('splash');
  for (let i=0; i<5; i++) {
    await page.waitForFunction(panel=>{
      const g=globalThis.OCTAFALL.game, k=g.cinematic;
      return k?.panel===panel && k.elapsed>0 && g.cam.camera.view?.offsetX>0;
    },i);
    const state = await page.evaluate(()=>{
      const g=globalThis.OCTAFALL.game, r=document.querySelector('#story-next').getBoundingClientRect();
      return [g.storyDallah.visible, g.mansour.pot.visible, g.lootView.group.visible,
        g.cam.camera.position.distanceTo(g.cinematic.from)<1e-6,
        r.top>=0 && r.bottom<=innerHeight && r.left>=0 && r.right<=innerWidth];
    });
    assert.deepEqual(state,[i===2,i===0,false,true,true]);
    if(i!==1)await shot('panel'+(i+1));
    await tap('story-next');
  }
  pass('Arabic story frames, readable actions and reduced motion');
  await page.waitForFunction(()=>globalThis.OCTAFALL.game.player.inPlane);
  await page.waitForFunction(()=>{
    const p=globalThis.OCTAFALL.game.player;
    return !p.inPlane && !p.dropping && p.grounded;
  },null,{timeout:240000});
  const landing=await page.evaluate(()=>{
    const g=globalThis.OCTAFALL.game,p=g.player.pos,goal=g.map.spawns.coffeeDrop;
    return [g.locationAt(p.x,p.z)?.id,Math.hypot(p.x-goal.x,p.z-goal.z),
      g.cam.camera.view.enabled, g.lootView.group.visible, g.quest.state];
  });
  assert.equal(landing[0],'village');
  assert.ok(landing[1]<4, JSON.stringify(landing));
  assert.deepEqual(landing.slice(2),[false,true,'find']);
  pass('automatic landing and restored gameplay camera, '+landing[1].toFixed(2)+' m off target');
  // Isolate the inventory and handoff from random combat. The route above is unassisted.
  await page.evaluate(()=>{
    const g=globalThis.OCTAFALL.game,p=g.player;
    g.freezeBots=true;
    const item=g.quest.item;
    Object.assign(p.pos,{x:item.x,y:0,z:item.z});
  });
  await page.waitForFunction(()=>globalThis.OCTAFALL.game.quest.state==='carry');
  pass('automatic pickup switches the objective');
  const airborne = await page.evaluate(()=>{
    const g=globalThis.OCTAFALL.game,p=g.player,m=g.map.spawns.npcMansour;
    p.inventory.armor=0;p.health.value=65;p.inventory.grenades=0;p.inventory.medkits=0;
    // Approach from north of the well, outside the loose medkit's pickup radius.
    Object.assign(p.pos,{x:m.x+.25,y:4,z:m.z-3.5});
    p.vel.y=0;p.grounded=false;
    return new Promise(resolve=>requestAnimationFrame(()=>resolve([g.quest.state,p.grounded])));
  });
  assert.deepEqual(airborne,['carry',false]);
  await page.waitForFunction(()=>globalThis.OCTAFALL.game.quest.state==='done');
  const result=await page.evaluate(()=>{
    const g=globalThis.OCTAFALL.game,p=g.player;
    return [g.mansour.pot.visible,g.stats.coffee,p.health.value,p.inventory.armor,p.inventory.grenades,p.inventory.medkits];
  });
  assert.deepEqual(result,[true,true,100,40,2,1]);
  pass('Mansour waits for touchdown, then returns health, armour, grenades and a kit');
  await shot('thanks');
  await tap('btn-pause');await tap('btn-pause-settings');await tap('perf-open');
  assert.ok((await page.textContent('#perf-match')).includes('FPS'));
  assert.ok(!(await page.textContent('#perf-race')).includes('FPS'));
  assert.equal(await page.textContent('#perf-heading'),'قياس الأداء');
  await shot('meter');await tap('perf-close');await tap('btn-settings-back');await tap('btn-quit');
  pass('battle times stay separate from race times in Arabic');
  await tap('btn-season');
  assert.equal(await page.textContent('#progress33'),'1 / 6');
  await tap('home33');await tap('lang-en');await tap('btn-story');
  await page.waitForFunction(()=>globalThis.OCTAFALL.game.cam.camera.view?.offsetX<0);
  await shot('english');await tap('story-skip');
  pass('season stamp and mirrored English dialogue');
  await page.setViewportSize({width:802,height:292});
  await tap('btn-rally');
  const clipped=await page.evaluate(()=>['rr-start','rr-other','rr-exit'].filter(id=>{
    const r=document.getElementById(id).getBoundingClientRect();
    return r.top<0 || r.bottom>innerHeight || r.left<0 || r.right>innerWidth;
  }));
  await shot('compact');
  assert.deepEqual(clipped,[]);
  assert.deepEqual(errors,[]);
  pass('compact landscape race options and no runtime errors');
} finally {await browser.close();}
