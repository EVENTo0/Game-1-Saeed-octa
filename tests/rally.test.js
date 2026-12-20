import {it,expect,describe} from 'vitest';
import {Race,courses,readTime,storeTime} from '../src/rally/race.js';
const store=()=>{const map=new Map();return {getItem:k=>map.get(k),setItem:(k,v)=>map.set(k,v)}};
function drive(course,rate,auto){
  const race=new Race(course),events=[];
  for(let i=0;i<rate*90&&!race.done;i++){
    const steer=auto?(course.targets[race.next]-race.offset)*1.55:0;
    const ev=race.advance(1/rate,{steer,boost:auto});
    if(ev) events.push(ev);
  }
  return {race,events};
}
describe.each(courses)('$id',course=>{
  it('cannot qualify hands-free and charges two seconds per miss',()=>{
    const {race,events}=drive(course,30,false);
    expect(race.done).toBe(true);
    expect(race.qualified).toBe(false);
    expect(race.penalty).toBe(events.filter(e=>!e.hit).length*2);
  });
  it('allows every gate and gold on one run, locks results at finish',()=>{
    const {race,events}=drive(course,60,true);
    expect(race.medal).toBe(3);
    expect(race.hits).toBe(course.targets.length);
    expect(events.map(e=>e.gate)).toEqual(course.targets.map((_,i)=>i+1));
    const total=race.total;
    expect(race.advance(0.2)).toBeNull();
    expect(race.total).toBe(total);
  });
  it('agrees at 30 and 120 Hz',()=>{
    expect(drive(course,30,true).race.total).toBeCloseTo(drive(course,120,true).race.total,1);
  });
  it('stores improvements only and keeps records separate',()=>{
    const s=store();
    expect(storeTime(s,course,47)).toBe(true);
    expect(storeTime(s,course,48)).toBe(false);
    expect(storeTime(s,course,45)).toBe(true);
    expect(readTime(s,course)).toBe(45);
    expect(readTime(s,courses.find(c=>c!==course))).toBeNull();
  });
});
it('clamps steering and does not consume boost while braking',()=>{
 const r=new Race(courses[0]);
 for(let i=0;i<25;i++)r.advance(.1,{steer:1,brake:true,boost:true});
 expect(r.fuel).toBe(50);expect(r.speed).toBe(11);expect(r.offset).toBe(6.4);
});
it('ignores unsupported records and blocked storage without throwing',()=>{
 const c=courses[0];const s={getItem:()=>'{"version":2,"time":20}',setItem:()=>{throw Error()}};
 expect(readTime(s,c)).toBeNull();expect(storeTime(s,c,31)).toBe(false);
 expect(readTime(null,c)).toBeNull();expect(storeTime(null,c,20)).toBe(false);
});

it('preserves the best existing time when storage is read-only or corrupt',()=>{
 const c=courses[0];
 const s={getItem:()=>'{"version":1,"time":42}',setItem:()=>{throw new Error('quota')}};
 expect(storeTime(s,c,30)).toBe(false);
 expect(readTime(s,c)).toBe(42);
 expect(readTime({getItem:()=>'{bad'},c)).toBeNull();
 expect(readTime({getItem:()=>'{"version":1,"time":1}'},c)).toBeNull();
});
it('ignores invalid timestamps and caps time after an interrupted frame',()=>{
 const r=new Race(courses[1]);
 for(const dt of [-1,0,NaN,Infinity])expect(r.advance(dt)).toBeNull();
 expect(r.distance).toBe(0);
 r.advance(60);
 expect(r.time).toBeCloseTo(.25,6);
 expect(r.next).toBe(0);
});
