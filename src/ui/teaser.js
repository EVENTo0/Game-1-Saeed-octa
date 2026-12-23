import {RallyWorld} from '../rally/world.js';
import {Race,courses} from '../rally/race.js';

// An isolated demo for the title screen and the video export. Never writes
// to a profile or sends any match events.
export const beats=[
 [0,'هبوط أوكتا','OCTAFALL','حين تسقط النجوم، أوكتا يستيقظ','When stars fall, OCTA wakes'],
 [3,'كثبان ليوا','LIWA DUNES','اقتنص البوابات واشحن التيربو','Hit the gates to charge your turbo'],
 [7,'غروب المرفأ','MIRFA SUNSET','اترك الغبار خلفك','Leave the dust behind'],
 [10,'ليل الحصن','MIDNIGHT FORT','أربع عشرة بوابة قبل خط النهاية','Fourteen gates to the finish'],
 [14,'هبوط أوكتا','OCTAFALL','السقوط   ◆   المواجهة   ◆   الرالي','The Fall   ◆   Clash   ◆   Rally']
];
export const duration=17;
export class Teaser{
 constructor(stage){this.stage=stage;this.track=-1;this.elapsed=0}
 draw(renderer,t,skin,dye,rtl){
  let beat=0;while(beat+1<beats.length&&t>=beats[beat+1][0])beat++;
  const local=t-beats[beat][0];
  if(beat!==this.track){
    this.dispose();this.track=beat;
    if(beat>=1&&beat<=3){
      const c=courses[beat-1];
      this.world=new RallyWorld(c);
      this.race=new Race(c);this.sim=0;
    }
  }
  if(this.world){
    const r=this.race;
    while(this.sim<local+1.1&&!r.done){
      const dx=r.course.targets[r.next]-r.offset;
      r.advance(1/120,{steer:Math.min(1,Math.max(-1,dx*1.5)),boost:this.sim>1.75});
      this.sim+=1/120;
    }
    this.world.draw(r,renderer,t);
  }else{
    this.stage.time=local+(beat?5:0);
    this.stage.spin=beat?0:.48*Math.exp(-local*1.8);
    this.stage.draw(renderer,0,skin,dye,true,rtl);
  }
  return beat;
 }
 dispose(){this.world?.dispose();this.world=null;this.track=-1}
}
