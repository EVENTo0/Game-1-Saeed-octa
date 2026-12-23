// Course coordinates are metres along the route and metres from its centreline.
export const courses = [
  {id:'liwa', ar:'كثبان ليوا', en:'Liwa Dunes', targets:[0,-3,4,1,-4,3,4,0], gap:85, width:2.85, gold:26, min:5},
  {id:'mirfa',ar:'غروب المرفأ',en:'Mirfa Sunset',targets:[0,4,-4,3,-2,-4,4,1,-4,3,-3,0],gap:75,width:2.6,gold:35,min:8},
  {id:'fort',ar:'ليل الحصن',en:'Midnight Fort',targets:[0,4,-3,4,-4,-1,4,0,-4,4,-3,3,-4,0],gap:70,width:2.45,gold:36,min:10}
];
const clamp=(v,l,h)=>Math.min(h,Math.max(l,v));
export const formatTime=t=>Math.max(0,t).toFixed(2);
export function routeX(d,id) {
  if(id==='fort')return 14*Math.sin(d/40)+5*Math.sin(d/23);
  return id==='liwa'? 12*Math.sin(d/50)+6*Math.sin(d/29) : 16*Math.sin(d/41)-9*Math.sin(d/28);
}
export const heightAt=d=>1.7*Math.sin(d/33)+0.6*Math.sin(d/20);
export function readTime(storage,course) {
  try {
    const v=JSON.parse(storage?.getItem('octafall.rally.v1.'+course.id)??'null');
    if(v?.version===1 && Number.isFinite(v.time) && v.time>=course.targets.length*course.gap/39 && v.time<500)
      return v.time;
  } catch { /* storage is optional */ }
  return null;
}
export function storeTime(storage,course,time,ghost){
  try{
    const key='octafall.rally.v1.'+course.id;
    const raw=storage?.getItem(key);
    if (raw) {
      const old = JSON.parse(raw);
      if (old?.version !== 1 || (old.ghost && old.ghost.v !== 1)) return false;
    }
    if(!storage || time >= (readTime(storage,course)??Infinity)) return false;
    storage.setItem(key,JSON.stringify({version:1,time,ghost}));
    return readTime(storage,course)===time;
  }catch{return false;}
}
export class Race {
  constructor(course){
    this.course=course;
    this.length=course.targets.length*course.gap;
    this.distance=this.offset=this.vx=this.speed=this.time=this.next=this.hits=this.penalty=this.streak=0;
    this.fuel=50;
    this.boost=false;
    this.done=false;
  }
  get total(){return this.time+this.penalty}
  get qualified(){return this.done && this.hits>=this.course.min}
  get medal(){
    if(!this.qualified) return 0;
    return this.total<=this.course.gold && this.hits===this.course.targets.length ? 3 :
      this.total<=this.course.gold+5 ? 2 : 1;
  }
  advance(dt,{steer=0,boost=false,brake=false}={}){
    if(this.done||!Number.isFinite(dt)||dt<=0) return null;
    let event=null;
    // Bound substeps so a slow render cannot skip a gate or change the speed curve.
    for(let left=Math.min(dt,0.25);left>1e-9&&!this.done;){
      const h=Math.min(left,1/120);
      left-=h;
      this.boost=boost && this.fuel>0 && !brake;
      if(this.boost) this.fuel=Math.max(0,this.fuel-31*h);
      const cruise=brake?11:this.boost?38:26;
      const acceleration=brake?30:16;
      this.speed+=clamp(cruise-this.speed,-acceleration*h,acceleration*h);
      this.vx+=(clamp(steer,-1,1)*Math.min(9,this.speed*0.48)-this.vx)*(1-Math.exp(-11*h));
      this.offset=clamp(this.offset+this.vx*h,-6.4,6.4);
      if(Math.abs(this.offset)>=6.4)this.vx=0;
      const travel=this.speed*h;
      this.time+=Math.min(h,(this.length-this.distance)/Math.max(this.speed,0.01));
      this.distance=Math.min(this.length,this.distance+travel);
      const {targets,gap,width}=this.course;
      if(this.distance>=(this.next+1)*gap){
        const gapToCentre=Math.abs(this.offset-targets[this.next]);
        const hit=gapToCentre<=width;
        const perfect=gapToCentre<0.95;
        if(hit){
          this.hits++;
          this.streak++;
          this.fuel=Math.min(100,this.fuel+(perfect?44:26));
        }else{
          this.streak=0;
          this.penalty+=2;
          this.speed*=0.69;
        }
        this.next++;
        this.done=this.next===targets.length;
        // Interpolate the crossing within this physics step, independent of render FPS.
        const passed = this.distance - this.next * gap;
        const crossing = this.time - passed / (travel / h);
        event={hit,perfect,gate:this.next,total:crossing+this.penalty};
      }
    }
    return event;
  }
}
