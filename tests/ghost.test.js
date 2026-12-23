import {it, expect, describe} from 'vitest';
import {Race, courses, readTime, storeTime} from '../src/rally/race.js';
import {Recorder, loadGhost, validRun, positionAt} from '../src/rally/ghost.js';
import {SessionPerformance} from '../src/meta/frameMeter.js';

function drive(course, hz=60, miss=-1) {
  const race = new Race(course), trace = new Recorder(course);
  while (!race.done) {
    const target = race.next === miss ? -6 : course.targets[race.next];
    const event = race.advance(1 / hz, {steer: (target - race.offset) * 1.55, boost: true});
    trace.capture(race, event);
  }
  return {race, ghost: trace.finish(race)};
}
const storage = () => {
  const map = new Map();
  return {getItem: k => map.get(k), setItem: (k, v) => map.set(k, v)};
};

describe.each(courses)('Replay on $id', c => {
  it('persists a single best time and replay, isolated by course', () => {
    const {race, ghost} = drive(c), s = storage();
    expect(ghost).toBeTruthy();
    expect(ghost.splits.at(-1)).toBe(race.total);
    expect(JSON.stringify(ghost).length).toBeLessThan(30000);
    expect(storeTime(s, c, race.total, ghost)).toBe(true);
    expect(storeTime(s, c, race.total + 1, {})).toBe(false);
    expect(loadGhost(s, c, readTime(s, c))).toEqual(ghost);
    expect(loadGhost(s, c, race.total + 1)).toBeNull();
    expect(validRun(ghost, {...c, gap:c.gap + 1}, race.total)).toBe(false);
    expect(loadGhost(s, courses.find(v => v.id !== c.id), race.total)).toBeNull();
  });
  it('interpolates in metres without affecting the original driving line', () => {
    const {ghost} = drive(c, 30);
    const [a,b] = ghost.points.slice(4,6);
    expect(positionAt(ghost, (a[0]+b[0])/2000).distance).toBeCloseTo((a[1]+b[1])/200, 5);
    expect(positionAt(ghost, 0).distance).toBe(0);
    expect(positionAt(ghost, 200)).toBeNull();
    expect(positionAt(ghost, -1)).toBeNull();
  });
  it('scores missed gates on the clock while replaying actual road distance', () => {
    const {ghost,race} = drive(c, 60, 0);
    expect(race.penalty).toBe(2);
    expect(ghost.splits[0]).toBeGreaterThan(2 + c.gap/39);
    expect(ghost.points.at(-1)[0]/1000).toBeCloseTo(race.total - 2, 2);
    expect(positionAt(ghost, race.total)).toBeNull();
  });
  it('rejects corrupt, foreign and oversized replays', () => {
    const {ghost,race} = drive(c);
    for (const patch of [{v:2},{splits:[]},{points:[[0,0,0],[0,1,9]]},{points: Array(1201).fill([0,0,0])},
      {points:[...ghost.points.slice(0,-1),[110000,1,644]]}]) {
      expect(validRun({...ghost,...patch},c,race.total)).toBe(false);
    }
  });
});
it('leaves previous time-only saves playable and protects future versions', () => {
  const c = courses[0], s = storage();
  storeTime(s,c,45);
  expect(readTime(s,c)).toBe(45);
  expect(loadGhost(s,c,45)).toBeNull();
  s.setItem('octafall.rally.v1.' + c.id, JSON.stringify({time:45, version:1, ghost:{v:2}}));
  expect(storeTime(s,c,40)).toBe(false);
  expect(readTime(s,c)).toBe(45);
  expect(loadGhost({getItem(){throw Error('no storage')}}, c, 45)).toBeNull();
});
it('does not save an unqualified or incomplete run', () => {
  const race = new Race(courses[0]), trace = new Recorder(race.course);
  expect(trace.finish(race)).toBeNull();
  while(!race.done) trace.capture(race, race.advance(.1));
  expect(trace.finish(race)).toBeNull();
});
it('splits agree at 30 and 120 Hz under the same throttle', () => {
  const low=drive(courses[0],30), high=drive(courses[0],120);
  low.ghost.splits.forEach((s,i)=>expect(s).toBeCloseTo(high.ghost.splits[i],1));
});
it('separates modes, excludes breaks, reports long frames and resets', () => {
  const meter = new SessionPerformance();
  for(let i=0;i<31;i++)meter.frame('match', 20*i);
  meter.frame(null, 630);
  meter.frame('match',1200);
  meter.frame('match',1300);
  for(let i=0;i<700;i++)meter.frame('race', 2000+40*i);
  expect(meter.snapshot('demo')).toEqual({
    version:'demo',
    match:{samples:31, seconds:.7, fps:44.3, p95ms:20, over50ms:1},
    race:{samples:600, seconds:24, fps:25, p95ms:40, over50ms:0}
  });
  meter.reset();
  expect(meter.summary('race')).toEqual({samples:0});
  expect(meter.summary('match')).toEqual({samples:0});
});
