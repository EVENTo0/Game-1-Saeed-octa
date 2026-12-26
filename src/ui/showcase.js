import * as T from 'three';
import {buildSaeed,buildOcta} from '../player/characters.js';
import {ProceduralAnimator} from '../player/animator.js';
import {wearHat} from '../player/hats.js';
import {buildWeaponModel} from '../weapons/weaponModels.js';

// A poster painted once at startup. Animated 3D actors and airborne dust are
// rendered by the game's existing WebGL renderer.
function panorama(){
 const canvas=document.createElement('canvas');canvas.width=1920;canvas.height=1080;
 const c=canvas.getContext('2d');
 const fill=(color)=>{c.fillStyle=color;c.fill()};
 const gradient=(colors)=>{const g=c.createLinearGradient(0,0,0,1080);for(const [p,col] of colors)g.addColorStop(p,col);return g};
 c.fillStyle=gradient([[0,'#060a2c'],[.24,'#20307f'],[.44,'#7a4fa8'],[.58,'#f0877f'],[1,'#1a1a52']]);
 c.fillRect(0,0,1920,1080);
 let seed=16;
 const rand=()=>((seed=Math.imul(seed,16807)>>>0)/4294967296);
 const disc=(x,y,r,col)=>{c.beginPath();c.arc(x,y,r,0,Math.PI*2);fill(col)};
 for(let i=0;i<270;i++)disc(1920*rand(),360*rand(),rand()*1.75,'#ffeaca9c');
 // the star the game is named for, and its smaller siblings
 const glow=c.createRadialGradient(560,470,10,560,470,560);
 glow.addColorStop(0,'#ffe9b8ee');glow.addColorStop(.18,'#ffb07a99');glow.addColorStop(1,'#ff7a6a00');
 c.fillStyle=glow;c.fillRect(0,0,1300,1080);
 const meteor=(x,y,len,w,alpha)=>{
  c.save();c.translate(x,y);c.rotate(-.62);
  const g=c.createLinearGradient(0,0,len,0);g.addColorStop(0,`rgba(255,246,214,${alpha})`);g.addColorStop(.3,`rgba(255,190,120,${alpha*.55})`);g.addColorStop(1,'rgba(120,140,255,0)');
  c.beginPath();c.moveTo(0,-w);c.quadraticCurveTo(len*.4,-w*.7,len,0);c.quadraticCurveTo(len*.4,w*.7,0,w);c.arc(0,0,w,Math.PI/2,Math.PI*1.5);fill(g);
  c.restore();disc(x,y,w*1.05,`rgba(255,252,236,${alpha})`);
 };
 meteor(560,470,980,46,1);
 for(const [x,y,l,w] of [[210,170,230,6],[930,300,260,7],[1420,150,300,8],[1660,330,190,5],[1230,90,170,4]])meteor(x,y,l,w,.85);
 for(let i=0;i<18;i++){
  const x=rand()*1800,y=200+rand()*310;
  c.beginPath();c.moveTo(x,y);c.lineTo(x+rand()*355,y-10);c.lineTo(x+72,y+4);fill('#c9b4ff30');
 }
 for(let i=0;i<3;i++){
  c.beginPath();c.moveTo(0,1080);
  for(let x=-50;x<2070;x+=40)c.lineTo(x,565+i*66+56*Math.sin(x*.012+i)+61*rand());
  c.lineTo(2020,1080);fill(['#7d4f94','#4d3a86','#2c2c70'][i]);
 }
 const tower=(x,y,w,h,col)=>{
  c.fillStyle=col;c.fillRect(x-w/2,y-h,w,h);
  for(let j=0;j<5;j++)c.fillRect(x-w*.5+j*w*.217,y-h-w*.14,w*.132,w*.16);
  c.fillStyle='#1b133962';c.fillRect(x,y-h,w*.5,h);
  c.fillStyle='#ffb766';
  for(let j=-1;j<=1;j++)c.fillRect(x+w*.28*j,y-h*.82,w*.052,w*.15);
 };
 c.fillStyle='#2a2766';c.fillRect(722,631,540,202);
 for(let i=0;i<19;i++)c.fillRect(722+i*29,616,17,25);
 tower(782,786,82,238,'#2f2b6c');tower(1075,807,96,321,'#292a66');tower(1225,813,69,242,'#262560');
 c.beginPath();c.moveTo(1075,486);c.lineTo(1075,348);c.lineTo(1079,348);c.lineTo(1079,486);fill('#432047');
 c.beginPath();c.moveTo(1077,347);c.bezierCurveTo(1150,320,1157,382,1228,345);c.quadraticCurveTo(1192,412,1077,392);fill('#f33b65');
 function palm(x,y,k){
  c.save();c.translate(x,y);c.scale(k,k);
  c.beginPath();c.moveTo(-15,0);c.quadraticCurveTo(-43,-120,10,-265);c.quadraticCurveTo(-14,-105,17,0);fill('#231737');
  c.translate(9,-263);
  for(let i=0;i<11;i++){
   c.rotate(.575);c.beginPath();c.moveTo(0,0);
   c.bezierCurveTo(20,-44,128,-19,148,48);
   for(let j=9;j>=1;j--){c.lineTo(j*14,30*Math.sin((j-4)/4));c.lineTo(j*14-9,30*Math.sin((j-4)/4)+18)}
   fill('#231737');
  }
  c.restore();
 }
 palm(126,837,1.27);palm(273,834,.72);palm(1370,776,.78);palm(1450,795,1.18);
 for(const [y,a,b,col] of [[758,-141,202,'#252463'],[820,68,-175,'#161a4a'],[912,-90,-53,'#0b1033']]){
  c.beginPath();c.moveTo(-10,1100);c.lineTo(-10,y);c.bezierCurveTo(725,y+a,1180,y+b,1950,y-12);c.lineTo(1950,1100);fill(col);
 }
 for(let j=0;j<3;j++){
  const x=185+j*92,y=235-j%2*67;
  c.beginPath();c.moveTo(x-41,y-12);c.quadraticCurveTo(x-13,y-9,x,y+13);c.quadraticCurveTo(x+13,y-5,x+41,y-9);c.quadraticCurveTo(x+7,y+6,x,y+23);fill('#341a45');
 }
 const tex=new T.CanvasTexture(canvas);tex.colorSpace=T.SRGBColorSpace;return tex;
}
export class Showcase{
 constructor(){
  this.scene=new T.Scene();this.scene.background=panorama();
  this.cam=new T.PerspectiveCamera(31,1,.1,80);
  this.octa=buildOcta();this.scene.add(this.octa.root);
  this.scene.add(new T.HemisphereLight(0xfff1fa,0x9884ef,1.85));
  for(const [x,y,z,col,intensity] of [[3,5,4,0xffd9b0,2.9],[-3,1,-2,0xff8a5a,4.2],[-2,1,2,0x7fa8ff,2.3]]){
   const l=new T.DirectionalLight(col,intensity);l.position.set(x,y,z);this.scene.add(l);
  }
  const dots=[];
  for(let i=0;i<90;i++)dots.push(Math.sin(i*192)*4,Math.cos(i*73)*2,Math.sin(i*43)*.8);
  const geo=new T.BufferGeometry();geo.setAttribute('position',new T.Float32BufferAttribute(dots,3));
  this.dust=new T.Points(geo,new T.PointsMaterial({color:0xffc351,size:.014,transparent:true,opacity:.77}));
  this.scene.add(this.dust);
  const platform=new T.Mesh(new T.CylinderGeometry(.94,.99,.11,64),new T.MeshStandardMaterial({color:0x171233,metalness:.32}));
  platform.position.y=-.06;this.scene.add(platform);this.base=platform;
  for(const r of [.65,.86]){
   const border=new T.Mesh(new T.TorusGeometry(r,.009,6,70),new T.MeshBasicMaterial({color:r<.7?0x3ff0dc:0xffc36b}));
   border.rotation.x=-Math.PI/2;border.position.y=.065;platform.add(border);
  }
  this.time=0;this.spin=0;
 }
 /** Wardrobe choices; `pose` plays only while one is being tried on. */
 setLook(look,pose=null){
  this.pose=pose;wearHat(this.octa,look.hat);
  if(this.wrap!==look.wrap){this.wrap=look.wrap;if(this.gun){this.gun.root.removeFromParent();this.gun.dispose();this.gun=buildWeaponModel('OCTA_AR',look.wrap);this.hero?.rig.weaponSocket.add(this.gun.root)}}
 }
 draw(renderer,dt,skin,dye,splash,rtl){
  if(!this.hero||this.skin!==skin){
   if(this.hero){this.scene.remove(this.hero.root);this.hero.dispose()}
   this.skin=skin;this.hero=buildSaeed(skin);this.scene.add(this.hero.root);
   this.gun??=buildWeaponModel('OCTA_AR',this.wrap??null);this.hero.rig.weaponSocket.add(this.gun.root);this.anim=new ProceduralAnimator(this.hero.rig);
  }
  this.time+=dt;const t=this.time,a=innerWidth/innerHeight;
  const cam=this.cam,hero=this.hero.root,r=this.hero.rig;
  const z=splash?2.44:4.85;
  cam.aspect=a;cam.position.set(0,splash?1.49:1.24,z);
  cam.lookAt(0,splash?1.36:1.02,0);cam.updateProjectionMatrix();
  const x=splash?(rtl?-1:1)*a*z*.087:this.side?(rtl?-1:1)*a*z*.105:0;
  hero.position.x=x;this.base.position.x=x;
  this.spin*=Math.exp(-dt*1.8);
  hero.rotation.y=(rtl?.31:-.31)+.10*Math.sin(.74*t)+this.spin;
  this.anim.play(this.pose?'Victory':'Idle');this.gun.root.visible=!this.pose;
  this.anim.update(dt,{speed:0,armed:true,pose:this.pose});
  r.head.rotation.y+=.2*Math.sin(1.1*t)-hero.rotation.y*.25;
  r.spine.rotation.z=.02*Math.sin(1.9*t);
  const o=this.octa.root;
  this.octa.materials[0].color.setHex(dye);
  o.position.set(x+(rtl?-1:1)*(splash?.49:.52),1.53+.075*Math.sin(2*t),.14);
  o.rotation.y=rtl?.39:-.39;o.rotation.z=.135*Math.sin(2.2*t);o.scale.setScalar(splash?.66:.6);
  this.octa.rig.tentacles.forEach((v,i)=>{v.rotation.x=Math.sin(t*3+i)*.36;v.rotation.z=Math.cos(t*3+i)*.34});
  this.dust.position.y=1+.4*Math.sin(t*.2);this.dust.rotation.z=t*.043;
  renderer.render(this.scene,cam);
 }
}
