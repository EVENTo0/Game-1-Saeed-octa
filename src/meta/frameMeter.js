// Keep no personal or device identifiers. Use wall times before simulation clamping.
export class FrameMeter {
 constructor(){ this.samples=[];this.cursor=0;this.last=null }
 frame(mode,now){
  if(!mode || this.mode!==mode || this.last==null){
   this.mode=mode;this.last=mode?now:null;return;
  }
  const t=now-this.last;this.last=now;
  if(t>0&&t<2000){this.samples[this.cursor]=t;this.cursor=(this.cursor+1)%600}
 }
 report(){
  if(this.samples.length<30)return '';
  const a=[...this.samples].sort((x,y)=>x-y);
  return Math.round(1000*a.length/a.reduce((s,v)=>s+v,0))+' FPS · P95 '+Math.round(a[Math.ceil(.95*a.length)-1])+' ms · '+a.length;
 }
}

// A rolling window per mode. Pausing breaks the interval, not the session.
// Store only timings in memory and expose aggregates on demand.
export class SessionPerformance {
  constructor() { this.reset(); }
  reset() {
    this.windows = { match: new FrameMeter(), race: new FrameMeter() };
  }
  frame(mode, now) {
    this.windows.match.frame(mode === 'match' ? mode : null, now);
    this.windows.race.frame(mode === 'race' ? mode : null, now);
  }
  summary(mode) {
    const sorted = [...this.windows[mode].samples].sort((a, b) => a - b);
    const n = sorted.length;
    if (n < 30) return { samples: n };
    const sum = sorted.reduce((total, value) => total + value, 0);
    return {
      samples: n, seconds: +(sum / 1000).toFixed(2),
      fps: +(1000 * n / sum).toFixed(1),
      p95ms: +sorted[Math.ceil(.95 * n) - 1].toFixed(1),
      over50ms: sorted.filter(t => t > 50).length
    };
  }
  snapshot(version) {
    return { version, match: this.summary('match'), race: this.summary('race') };
  }
}
