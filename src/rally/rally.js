import {Recorder, loadGhost, positionAt} from './ghost.js';
import {Race,courses,readTime,storeTime,formatTime} from './race.js';
import {RallyWorld} from './world.js';
const $=id=>document.getElementById('rr-'+id);
const keys={KeyA:'left',ArrowLeft:'left',KeyD:'right',ArrowRight:'right',ArrowDown:'brake',KeyS:'brake',Space:'boost',ArrowUp:'boost'};
const copy=(ar,en,rtl)=>rtl?ar:en;
export class Rally {
  constructor(game,i18n,audio,storage,leave){
    this.game=game;this.lang=i18n;this.audio=audio;this.storage=storage;this.leave=leave;
    this.phase='off';this.controls=new Map();this.index=0;this.memory=new Map();
    this.replays = new Map();
    this.ghostEnabled = true;
    $('ghost').onclick = () => {
      this.ghostEnabled = !this.ghostEnabled;
      this.ghostLabel();
    };
    $('start').onclick=()=>this.start();
    $('exit').onclick=()=>this.close();
    $('other').onclick=()=>this.select((this.index+1)%courses.length);
    $('pause').onclick=()=>this.pause();
    for(const el of document.querySelectorAll('[data-drive]')){
      el.onpointerdown=e=>{
        if(this.phase!=='drive')return;
        e.preventDefault();el.setPointerCapture(e.pointerId);
        this.press(e.pointerId,el.dataset.drive);
      };
      el.onpointerup=el.onpointercancel=el.onlostpointercapture=e=>this.release(e.pointerId);
      el.oncontextmenu=e=>e.preventDefault();
    }
    addEventListener('keydown',e=>{
      if(this.phase==='off')return;
      if(e.code==='Escape'){
        e.preventDefault();
        if(!e.repeat)this.phase==='drive'?this.pause():this.phase==='pause'?this.start():this.close();
      }else if(this.phase==='drive' && keys[e.code]){
        e.preventDefault();this.press(e.code,keys[e.code]);
      }else if(this.phase!=='drive' && e.repeat && ['Space','Enter'].includes(e.code))e.preventDefault();
    });
    addEventListener('keyup',e=>this.release(e.code));
    addEventListener('blur',()=>this.pause());
    document.addEventListener('visibilitychange',()=>{if(document.hidden)this.pause()});
    game.events.on('gl:lost',()=>this.pause());
  }
  text(a,b){return copy(a,b,this.lang.rtl)}
  press(id,action){this.controls.set(id,action);$(action).classList.add('pressed')}
  release(id){
    const action=this.controls.get(id);
    this.controls.delete(id);
    if(action&&![...this.controls.values()].includes(action))$(action).classList.remove('pressed');
  }
  clear(){
    for(const id of this.controls.keys())this.release(id);
    if(this.engine){this.engine.stop();this.engine.disconnect();this.gain.disconnect();this.engine=null}
  }
  open(){
    this.ratio=this.game.renderer.getPixelRatio();
    this.game.renderer.setPixelRatio(Math.min(1,this.ratio));
    $('root').classList.remove('hidden');
    $('left').ariaLabel=this.text('يسار','Left');$('right').ariaLabel=this.text('يمين','Right');
    $('pause').ariaLabel=this.text('إيقاف مؤقت','Pause');
    $('brake').textContent=this.text('فرامل','BRAKE');
    $('boost').textContent=this.text('تيربو','TURBO');
    $('exit').textContent=this.text('الرئيسية','Lobby');
    this.select(this.index);
  }
  ghostLabel() {
    const btn = $('ghost');
    btn.hidden = !this.ghost;
    $('ghost-help').hidden = !!this.ghost || this.phase === 'pause';
    btn.setAttribute('aria-pressed', String(this.ghostEnabled));
    btn.textContent = this.ghostEnabled ?
      this.text('✓ سباق الظل · مفعّل', '✓ Ghost race · On') :
      this.text('سباق الظل · متوقف', 'Ghost race · Off');
  }
  select(i){
    this.index=i;this.course=courses[i];
    this.clock=0;this.world?.dispose();this.world=new RallyWorld(this.course);
    this.race=new Race(this.course);
    const saved = readTime(this.storage, this.course);
    const session = this.memory.get(this.course.id);
    if (saved && (!session || saved < session)) {
      this.memory.delete(this.course.id);
      this.replays.delete(this.course.id);
    }
    this.ghost = this.replays.get(this.course.id) ?? loadGhost(this.storage, this.course, saved);
    this.show('intro');
  }
  show(phase){
    this.phase=phase;
    this.clear();this.dirty=true;
    $('root').dataset.phase=phase;
    const r=this.race,c=this.course,n=c.targets.length;
    const best=this.memory.get(c.id)??readTime(this.storage,c);
    const alt=courses[(this.index+1)%courses.length];
    const name=o=>this.text(o.ar,o.en);
    const numeric=v=>this.lang.rtl?'\u2066'+v+'\u2069':v;
    const secs=t=>numeric(formatTime(t)+' '+this.text('ث','s'));
    const tally=numeric(r.hits+' / '+n);
    $('ghost-help').textContent = best ?
      this.text('اكسر رقمك لتحفظ مسار الظل.', 'Beat your record to save a ghost.') :
      this.text('تأهّل لتسابق ظلّك في الجولة التالية.', 'Qualify to race your ghost next time.');
    $('other').hidden=phase==='pause';
    $('other').textContent=this.text('المسار الآخر · ','Switch · ')+name(alt);
    $('kicker').textContent=this.text('رالي الظفرة','AL DHAFRA RALLY')+'   /   0'+(this.index+1);
    $('title').textContent=name(c);
    $('record').textContent=this.text('أفضل زمن  ','Personal best  ')+(best?secs(best):'—');
    $('start').textContent=this.text('انطلق','START');
    $('summary').textContent=this.text('مرّ عبر '+c.min+' بوابات من '+n+' على الأقل. تفويت بوابة يضيف ثانيتين.','Clear '+c.min+' of '+n+' gates. Miss one and add 2 seconds.');
    $('instruction').textContent=this.text('التسارع تلقائي. وجّه بالأسهم واشحن التيربو بعبور البوابات.','Auto throttle. Steer with arrows, brake with ↓ and boost with Space.');
    $('target').textContent=this.text('ذهبية  ·  كل البوابات خلال '+c.gold+' ث','GOLD  ·  All gates in '+c.gold+' s');
    if(phase==='pause'){
      $('title').textContent=this.text('توقّف مؤقت','Paused');
      $('start').textContent=this.text('تابع السباق','Resume');
      $('summary').textContent=name(c)+' · '+tally+' · '+secs(r.total);
    }else if(phase==='result'){
      const medal=[this.text('حاول مجددًا','Try again'),this.text('برونزية','BRONZE'),this.text('فضية','SILVER'),this.text('ذهبية','GOLD')][r.medal];
      $('title').textContent=medal+' · '+secs(r.total);
      $('summary').textContent=this.text('البوابات ','Gates ')+tally+'  ·  '+this.text('الجزاء ','Penalty ')+numeric('+'+r.penalty+' '+this.text('ث','s'));
      $('instruction').textContent=r.qualified?this.text('زمن القيادة ','Driving time ')+secs(r.time):this.text('اعبر '+c.min+' بوابات على الأقل للتأهل.','Clear at least '+c.min+' gates to qualify.');
      if (r.qualified && this.ghostEnabled && this.lastSplit != null) {
        $('instruction').textContent += '  ·  ' + $('split').textContent;
      }
      $('start').textContent=this.text('أعد السباق','Retry');
      const otherTab = readTime(this.storage, c);
      if (otherTab && (!best || otherTab < best)) {
        this.memory.delete(c.id);
        this.replays.delete(c.id);
        this.ghost = loadGhost(this.storage, c, otherTab);
        $('record').textContent = this.text('أفضل زمن  ', 'Personal best  ') + secs(otherTab);
      }
      if (r.qualified && r.total < Math.min(best ?? Infinity, otherTab ?? Infinity)) {
        this.memory.set(c.id,r.total);
        this.ghost = this.recorder.finish(r);
        this.replays.set(c.id, this.ghost);
        const saved=storeTime(this.storage,c,r.total,this.ghost);
        $('record').textContent=this.text('رقم شخصي جديد','New personal best')+(saved?'':this.text(' · لهذه الجلسة',' · this session'));
      }
      if(r.qualified){
        this.audio.victory();
        if(this.onFinish?.(c.id))$('record').textContent+=this.text(' · ختم جديد',' · New stamp');
      }else this.audio.defeat();
    }
    this.ghostLabel();
    $('card').scrollTop = 0;
    $('start').focus({preventScroll:true});
  }
  start(){
    if(this.phase==='off'||this.phase==='drive')return;
    if (this.phase !== 'pause') {
      this.race = new Race(this.course);
      this.recorder = new Recorder(this.course);
      this.lastSplit = null;
    }
    $('split').hidden = true;
    if (this.ghost && this.ghostEnabled) {
      $('split').textContent = this.text('◈ سباق الظل', '◈ Ghost race');
      $('split').dataset.lead = '';
      $('split').hidden = false;
      if (this.lastSplit != null) this.displaySplit(this.lastSplit);
    }
    this.countdown=this.phase==='pause'?1:2.4;
    $('notice').dataset.miss='false';
    this.clock=0;this.cue=0;this.phase='drive';
    $('root').dataset.phase='drive';$('start').blur();
    this.audio.unlock();
    if(this.audio.ctx&&this.audio.master){
      this.engine=this.audio.ctx.createOscillator();this.engine.type='triangle';
      this.gain=this.audio.ctx.createGain();this.gain.gain.value=.065;
      this.engine.frequency.value=54;
      this.engine.connect(this.gain);this.gain.connect(this.audio.master);this.engine.start();
    }
  }
  pause(){if(this.phase==='drive')this.show('pause')}
  close(){
    this.phase='off';this.clear();
    this.game.renderer.setPixelRatio(this.ratio);
    this.world.dispose();this.world=null;
    $('root').classList.add('hidden');this.leave();
  }
  displaySplit(seconds) {
    const delta = Math.round(seconds * 100) / 100;
    const label = delta === 0 ? this.text('تعادل','Level') :
      delta < 0 ? this.text('أسرع','Ahead') : this.text('أبطأ','Behind');
    $('split').dataset.lead = delta === 0 ? '' : String(delta < 0);
    $('split').textContent = '◈ ' + label + ' ' + formatTime(Math.abs(delta)) + this.text(' ث', ' s');
  }
  frame(dt){
    if(this.game.contextLost || (!this.dirty&&this.phase!=='drive'))return;
    this.dirty=false;
    const r=this.race,c=this.course;
    if(this.phase==='drive'){
      this.clock+=dt;this.cue-=dt;
      const actions=new Set(this.controls.values());
      if(this.countdown>0){
        const old=Math.ceil(this.countdown);
        this.countdown-=dt;
        if(old!==Math.ceil(this.countdown))this.audio._blip(this.countdown<=0?880:440,.1);
        $('notice').textContent=this.countdown<=0?this.text('انطلق','GO'):String(Math.ceil(this.countdown));
        this.cue=.52;
      }else{
        const e=r.advance(dt,{steer:Number(actions.has('right'))-Number(actions.has('left')),brake:actions.has('brake'),boost:actions.has('boost')});
        this.recorder.capture(r, e);
        if(e){
          if (this.ghost) {
            this.lastSplit = e.total - this.ghost.splits[e.gate - 1];
            if (this.ghostEnabled) this.displaySplit(this.lastSplit);
          }
          if(e.hit)this.audio.pickup();else this.audio.hurt();
          $('notice').textContent=e.perfect?this.text('مثالي  +44','Perfect  +44'):e.hit?this.text('تيربو  +26','Turbo  +26'):this.text('فاتتك البوابة  +2 ث','Missed  +2 s');
          $('notice').dataset.miss=String(!e.hit);this.cue=.86;
        }
      }
      if(this.engine)this.engine.frequency.setTargetAtTime(48+r.speed*3.15,this.audio.ctx.currentTime,.06);
      $('notice').hidden=this.cue<=0;
      $('time').textContent=formatTime(r.total);
      $('speed').textContent=String(Math.round(r.speed*3.6));
      $('progress').style.transform='scaleX('+r.distance/r.length+')';
      $('fuel').style.transform='scaleX('+r.fuel/100+')';
      $('gates').textContent=r.hits+' / '+c.targets.length;
      const offset=c.targets[r.next]-r.offset;
      $('guide').textContent=(Math.abs(offset)<c.width*.78?'↑':offset<0?'←':'→')+'  '+Math.ceil((r.next+1)*c.gap-r.distance)+' m';
      $('guide').classList.toggle('aligned',Math.abs(offset)<=c.width);
      if(r.done)this.show('result');
    }
    const rival = this.phase === 'drive' && this.ghostEnabled ? positionAt(this.ghost, r.time) : null;
    // The pinned route card changes sides when switching language.
    const side = this.phase !== 'drive' && innerWidth > 560 ? (this.lang.rtl ? 1 : -1) : 0;
    this.world.draw(r, this.game.renderer, this.clock || 0, rival, side);
  }
}
