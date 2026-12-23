import {describe,it,expect} from 'vitest';
import {Season,tasks,checkpoint,pads} from '../src/meta/season.js';
import {FrameMeter} from '../src/meta/frameMeter.js';
import {chooseTactic,steering} from '../src/ai/tactics.js';
import {SafeZone} from '../src/zone/zone.js';
import {buildMap} from '../src/world/mapData.js';
import {resolveXZ} from '../src/world/collision.js';
import {Bot} from '../src/ai/bot.js';
import {Player} from '../src/player/player.js';
import {courses} from '../src/rally/race.js';
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k),setItem:(k,s)=>m.set(k,s)}};
describe('Tower Call campaign',()=>{
 it('references all and only the three rally courses',()=>expect(tasks.slice(2,5).map(([id])=>id)).toEqual(courses.map(c=>c.id)));
 it('ignores repeats and unknown ids',()=>{const s=new Season();s.award('coffee');expect(s.award('coffee')).toBe(false);expect(s.award('extra')).toBe(false);expect(s.count).toBe(1)});
 it('opens exactly one colour per two stamps',()=>{const s=new Season();for(let i=0;i<6;i++){s.award(tasks[i][0]);expect(s.wear(Math.floor((i+1)/2))).toBe(true);expect(s.wear(Math.floor((i+1)/2)+1)).toBe(false)}expect(s.epilogue).toBe(true)});
 it('restores stamps and colour and leaves legacy XP alone',()=>{const db=mem();db.setItem('octafall_profile_v1','{"xp":441}');const s=new Season(db);s.award('fort');s.award('signal');s.wear(1);const r=new Season(db);expect([r.count,r.dye]).toEqual([2,1]);expect(db.getItem('octafall_profile_v1')).toBe('{"xp":441}')});
 it('rejects a forged locked colour and invalid stamps',()=>{const s=new Season({getItem:()=>JSON.stringify({v:1,ids:['signal','signal','bad'],dye:3})});expect([s.count,s.dye]).toEqual([1,0])});
 it('does not overwrite newer save formats',()=>{const db=mem();db.setItem('octafall.season.1','{"v":2}');const s=new Season(db);s.award('fort');expect(db.getItem('octafall.season.1')).toBe('{"v":2}')});
 it('continues with blocked storage',()=>{const s=new Season({getItem(){throw Error()},setItem(){throw Error()}});expect(s.award('mirfa')).toBe(true);expect(s.saved).toBe(false)});
 it('requires each location in order, on the ground',()=>{expect(checkpoint(0,{...pads[1],y:0})).toBe(0);expect(checkpoint(0,{...pads[0],y:5})).toBe(0);let n=0;for(const p of pads)n=checkpoint(n,{...p,y:0});expect(n).toBe(3);expect(checkpoint(n,{...pads[2],y:0})).toBe(3)});
 it('has a continuous collision-free route from the well',()=>{const m=buildMap();for(let x=-158;x<=-134;x+=.25){const p={x,z:-166};resolveXZ(p,.42,m.colliders,0,1.8);expect(p).toEqual({x,z:-166})}});
});
describe('rivals',()=>{
 const tactic=(role,distance,health=1,reloading=false)=>chooseTactic({health,reloading,distance,role});
 it('assigns distinct moves to each role',()=>expect(['scout','flanker','guard'].map(role=>tactic(role,17))).toEqual(['push','flank','hold']));
 it('prioritises survival during reload or low health',()=>expect([tactic('guard',15,.3),tactic('scout',16,1,true)]).toEqual(['cover','cover']));
 it('backs off at close range',()=>expect(tactic('scout',3)).toBe('withdraw'));
 it('a distant flanker closes in instead of orbiting',()=>{expect(steering('flank',20,0,1).x).toBeGreaterThan(.3);expect(steering('flank',9,0,1).x).toBeLessThan(.1)});
 it('keeps fighting at the edge of the ring instead of freezing there',()=>{const zone=new SafeZone({x:0,z:0});zone.radius=9;const b=new Bot({x:0,z:8,name:'a'});let shots=0;const p=new Player({x:0,z:-4});for(let i=0;i<90;i++)b.update(.04,{player:p,colliders:[{x:0,z:7,hw:4.5,hd:.4,top:1.2,bottom:0}],zone,onShoot(){shots++}});expect(shots).toBeGreaterThan(3)});
 it('flanking sides are mirrored without exceeding speed limits',()=>{const a=steering('flank',9,0,1),b=steering('flank',9,0,-1);expect(a.z).toBe(-b.z);expect(Math.hypot(a.x,a.z)).toBeLessThanOrEqual(1)});
 it('makes no NaN when actors coincide',()=>expect(Number.isFinite(steering('cover',0,0,1).x)).toBe(true));
 it('cannot fire at a previously visible rival through a wall',()=>{const b=new Bot({x:0,z:0,name:'a'});b.rival=new Bot({x:0,z:-8,name:'b'});b.scanIn=1;b.sightTimer=2;let shots=0;b.update(.04,{player:null,colliders:[{x:0,z:-4,hw:4,hd:.5,top:4,bottom:0}],onShootBot(){shots++}});expect(b.rival).toBeNull();expect(shots).toBe(0)});
 it('stops firing when escaping the zone',()=>{const b=new Bot({x:0,z:0,name:'a'});let shots=0;const p=new Player({x:0,z:-9});for(let i=0;i<45;i++)b.update(.04,{player:p,colliders:[],zone:{cfg:{},isOutside:()=>true,safePoint:()=>({x:20,z:0}),damageFor:()=>0},onShoot(){shots++}});expect(b.state).toBe('flee');expect(shots).toBe(0)});
});
describe('frame sampling',()=>{
 it('requires 30 frames and ignores a background break',()=>{const m=new FrameMeter();for(let i=0;i<22;i++)m.frame('race',i*20);expect(m.report()).toBe('');m.frame(null,1110);for(let i=0;i<11;i++)m.frame('match',20000+i*20);expect(m.report()).toBe('50 FPS · P95 20 ms · 31')});
 it('uses a bounded 600-sample window',()=>{const m=new FrameMeter();for(let i=0;i<860;i++)m.frame('match',i*40);expect(m.report()).toBe('25 FPS · P95 40 ms · 600')});
});
